import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, transcribeAudioFile } from "../services/api";

export type STTMode = "live" | "accurate";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface UseSTTOptions {
  isAuthenticated: boolean;
  guestTrialUsed: boolean;
  getAuthToken: () => Promise<string | null>;
  onGuestTrialUsed: () => void;
  onAuthRequired: () => void;
  onToast: (type: "info" | "warning" | "error", message: string) => void;
}

const MAX_AUDIO_FILE_BYTES = 20 * 1024 * 1024; // 20 MB

function getSpeechRecognitionConstructor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function getSupportedMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "audio/webm";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

export function useSTT({
  isAuthenticated,
  guestTrialUsed,
  getAuthToken,
  onGuestTrialUsed,
  onAuthRequired,
  onToast,
}: UseSTTOptions) {
  const [mode, setMode] = useState<STTMode>("live");
  const [language, setLanguage] = useState("en-US");
  const [finalTranscript, setFinalTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [inputLevel, setInputLevel] = useState(0);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const isListeningRef = useRef(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const analyserCtxRef = useRef<AudioContext | null>(null);
  const meterRafRef = useRef<number | null>(null);

  const liveSupported = Boolean(getSpeechRecognitionConstructor());

  const stopMeterAndStream = useCallback(() => {
    if (meterRafRef.current !== null) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (analyserCtxRef.current) {
      analyserCtxRef.current.close().catch(() => {});
      analyserCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setInputLevel(0);
  }, []);

  const startMeter = useCallback((stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      analyserCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const update = () => {
        if (!isListeningRef.current) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const val = (data[i] - 128) / 128;
          sum += val * val;
        }
        const rms = Math.sqrt(sum / data.length);
        setInputLevel(Math.min(1, rms * 3.5));
        meterRafRef.current = requestAnimationFrame(update);
      };
      meterRafRef.current = requestAnimationFrame(update);
    } catch {
      // Ignore if AudioContext fails
    }
  }, []);

  const stopRecording = useCallback(() => {
    isListeningRef.current = false;
    setIsRecording(false);
    setInterimTranscript("");

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    } else {
      stopMeterAndStream();
    }
  }, [stopMeterAndStream]);

  useEffect(() => {
    return () => {
      stopRecording();
    };
  }, [stopRecording]);

  const transcribeBlob = useCallback(
    async (blob: Blob, mimeType: string) => {
      if (!isAuthenticated && guestTrialUsed) {
        onAuthRequired();
        return;
      }

      if (blob.size > MAX_AUDIO_FILE_BYTES) {
        onToast("error", "Audio file exceeds the 20 MB limit.");
        return;
      }
      setIsTranscribing(true);
      try {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const res = String(reader.result || "");
            const commaIdx = res.indexOf(",");
            resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
          };
          reader.onerror = () => reject(new Error("Failed to read audio file."));
          reader.readAsDataURL(blob);
        });

        const authToken = await getAuthToken();
        const runId = `stt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const transcript = await transcribeAudioFile({
          audioBase64: base64,
          mimeType: mimeType || blob.type || "audio/webm",
          runId,
          authToken,
        });

        if (!isAuthenticated) {
          onGuestTrialUsed();
        }

        if (!transcript) {
          onToast("info", "No speech was detected in this audio.");
          return;
        }

        setFinalTranscript((prev) =>
          prev.trim() ? `${prev.trim()}\n\n${transcript}` : transcript
        );
      } catch (err) {
        if (err instanceof ApiError && (err.code === "AUTH_REQUIRED" || err.status === 401)) {
          onGuestTrialUsed();
          onAuthRequired();
          return;
        }
        const msg =
          err instanceof ApiError
            ? err.message
            : "Transcription failed. Check your connection and try again.";
        onToast("error", msg);
      } finally {
        setIsTranscribing(false);
      }
    },
    [
      getAuthToken,
      guestTrialUsed,
      isAuthenticated,
      onAuthRequired,
      onGuestTrialUsed,
      onToast,
    ]
  );

  const startRecording = useCallback(async () => {
    if (isRecording) {
      stopRecording();
      return;
    }

    if (!isAuthenticated && guestTrialUsed) {
      onAuthRequired();
      return;
    }

    setPermissionDenied(false);

    if (mode === "live") {
      const RecognitionCtor = getSpeechRecognitionConstructor();
      if (!RecognitionCtor) {
        onToast(
          "warning",
          "Live dictation is not supported in this browser. Try High-accuracy transcription instead."
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        isListeningRef.current = true;
        setIsRecording(true);
        setElapsedSeconds(0);
        startMeter(stream);
      } catch (err) {
        const name = err instanceof Error ? err.name : "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          setPermissionDenied(true);
          onToast("error", "Microphone access was denied.");
        } else {
          onToast("error", "Could not access microphone.");
        }
        return;
      }

      if (!isAuthenticated) {
        onGuestTrialUsed();
      }

      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((s) => s + 1);
      }, 1000);

      const startRecognitionInstance = () => {
        if (!isListeningRef.current) return;
        const rec = new RecognitionCtor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = language === "auto" ? "en-US" : language;

        rec.onresult = (event: SpeechRecognitionEventLike) => {
          let finalAddition = "";
          let interim = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const result = event.results[i];
            const text = result[0]?.transcript || "";
            if (result.isFinal) {
              finalAddition += text;
            } else {
              interim += text;
            }
          }
          if (finalAddition) {
            setFinalTranscript((prev) => {
              const spacer = prev && !/\s$/.test(prev) ? " " : "";
              return prev + spacer + finalAddition.trim();
            });
          }
          setInterimTranscript(interim);
        };

        rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
          if (event.error === "not-allowed" || event.error === "service-not-allowed") {
            setPermissionDenied(true);
            stopRecording();
            onToast("error", "Microphone permission denied for speech recognition.");
          } else if (event.error !== "no-speech" && event.error !== "aborted") {
            onToast("warning", `Dictation paused (${event.error}).`);
          }
        };

        rec.onend = () => {
          if (isListeningRef.current) {
            try {
              rec.start();
            } catch {
              // Ignore rapid restart error
            }
          } else {
            stopMeterAndStream();
          }
        };

        recognitionRef.current = rec;
        try {
          rec.start();
        } catch {
          stopRecording();
        }
      };

      startRecognitionInstance();
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onToast("error", "Audio recording is not supported in this browser. Upload an audio file instead.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      isListeningRef.current = true;
      setIsRecording(true);
      setElapsedSeconds(0);
      audioChunksRef.current = [];
      startMeter(stream);

      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((s) => s + 1);
      }, 1000);

      const mimeType = getSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || "audio/webm";
        const recordedBlob = new Blob(audioChunksRef.current, { type: finalMime });
        audioChunksRef.current = [];
        stopMeterAndStream();
        if (recordedBlob.size > 0) {
          transcribeBlob(recordedBlob, finalMime);
        }
      };

      recorder.start(250);
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setPermissionDenied(true);
        onToast("error", "Microphone access was denied.");
      } else {
        onToast("error", "Could not start microphone recording.");
      }
      stopMeterAndStream();
    }
  }, [
    guestTrialUsed,
    isAuthenticated,
    isRecording,
    language,
    mode,
    onAuthRequired,
    onGuestTrialUsed,
    onToast,
    startMeter,
    stopMeterAndStream,
    stopRecording,
    transcribeBlob,
  ]);

  const handleFileUpload = useCallback(
    async (file: File) => {
      if (!isAuthenticated && guestTrialUsed) {
        onAuthRequired();
        return;
      }
      if (file.size > MAX_AUDIO_FILE_BYTES) {
        onToast("error", "Audio file is larger than 20 MB.");
        return;
      }
      await transcribeBlob(file, file.type || "audio/mpeg");
    },
    [guestTrialUsed, isAuthenticated, onAuthRequired, onToast, transcribeBlob]
  );

  const clearTranscript = useCallback(() => {
    setFinalTranscript("");
    setInterimTranscript("");
  }, []);

  return {
    mode,
    setMode,
    language,
    setLanguage,
    finalTranscript,
    setFinalTranscript,
    interimTranscript,
    isRecording,
    isTranscribing,
    elapsedSeconds,
    inputLevel,
    permissionDenied,
    liveSupported,
    startRecording,
    stopRecording,
    handleFileUpload,
    clearTranscript,
  };
}

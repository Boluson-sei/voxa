import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, generateTtsChunk } from "../services/api";
import {
  GenerationProgress,
  GenerationReceipt,
  VoicePersona,
} from "../types/voxa";
import {
  buildStyleInstruction,
  chunkText,
  computeHash,
  concatenatePcmToWav,
  estimateSpeechSeconds,
  extractPcmFromBase64,
  getBrowserSpeechProfile,
  splitIntoSentences,
  yieldToMain,
} from "../utils/audio";

interface CachedGeneration {
  blob: Blob;
  durationSeconds: number;
  fileSizeBytes: number;
  chunksTotal: number;
  personaStyle: string;
}

interface UseTTSOptions {
  onToast: (type: "info" | "warning" | "error", message: string) => void;
  onSaveHistory: (entry: {
    fullText: string;
    voiceId: string;
    voiceName: string;
    characters: number;
    durationSeconds: number;
    speed: number;
    language: string;
    styleNotes: string;
  }) => void;
}

const MAX_RETRIES = 3;
const RETRY_DELAYS_MS = [1000, 2000, 4000];

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function useTTS({ onToast, onSaveHistory }: UseTTSOptions) {
  const [progress, setProgress] = useState<GenerationProgress>({
    status: "idle",
    completedChunks: 0,
    totalChunks: 0,
    percent: 0,
    statusMessage: "",
  });
  const [receipt, setReceipt] = useState<GenerationReceipt | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [previewPlayingId, setPreviewPlayingId] = useState<string | null>(null);
  const [browserSpeaking, setBrowserSpeaking] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const resultCacheRef = useRef<Map<string, CachedGeneration>>(new Map());
  const sampleCacheRef = useRef<Map<string, Blob>>(new Map());
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);
  const sampleObjectUrlRef = useRef<string | null>(null);
  const activeReceiptUrlRef = useRef<string | null>(null);
  const browserCancelRef = useRef(false);

  // Cleanup URLs and speechSynthesis on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (activeReceiptUrlRef.current) URL.revokeObjectURL(activeReceiptUrlRef.current);
      if (sampleObjectUrlRef.current) URL.revokeObjectURL(sampleObjectUrlRef.current);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopBrowserSpeech = useCallback(() => {
    browserCancelRef.current = true;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setBrowserSpeaking(false);
  }, []);

  const speakWithBrowserFallback = useCallback(
    (text: string, persona: VoicePersona, speed: number) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        onToast("error", "Browser speech synthesis is not supported on this device.");
        return;
      }

      stopBrowserSpeech();
      browserCancelRef.current = false;

      const sentences = splitIntoSentences(text);
      if (sentences.length === 0) return;

      const profile = getBrowserSpeechProfile(persona);
      const voices = window.speechSynthesis.getVoices();
      const preferredVoice =
        voices.find((v) =>
          persona.gender === "Female"
            ? /female|samantha|victoria|karen|zira|google uk english female/i.test(v.name)
            : /male|daniel|alex|david|mark|google uk english male/i.test(v.name)
        ) || voices[0];

      let index = 0;
      setBrowserSpeaking(true);

      const speakNext = () => {
        if (browserCancelRef.current || index >= sentences.length) {
          setBrowserSpeaking(false);
          return;
        }
        const utterance = new SpeechSynthesisUtterance(sentences[index]);
        if (preferredVoice) utterance.voice = preferredVoice;
        utterance.pitch = profile.pitch;
        utterance.rate = Math.min(2, Math.max(0.5, profile.rate * speed));
        utterance.onend = () => {
          index += 1;
          speakNext();
        };
        utterance.onerror = () => {
          setBrowserSpeaking(false);
        };
        window.speechSynthesis.speak(utterance);
      };

      speakNext();
    },
    [onToast, stopBrowserSpeech]
  );

  const generate = useCallback(
    async (params: {
      text: string;
      persona: VoicePersona;
      speed: number;
      language: string;
      styleNotes: string;
    }) => {
      const trimmed = params.text.trim();
      if (!trimmed) {
        onToast("warning", "Enter or paste some text before generating.");
        return;
      }

      // Cancel any ongoing work
      abortControllerRef.current?.abort();
      stopBrowserSpeech();

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const styleInstruction = buildStyleInstruction(
        params.persona,
        params.speed,
        params.language,
        params.styleNotes
      );
      const chunks = chunkText(trimmed);
      const cacheKey = computeHash(
        `${params.persona.id}|${styleInstruction}|${params.speed}|${trimmed}`
      );

      // Instant hit from in-memory cache
      const cached = resultCacheRef.current.get(cacheKey);
      if (cached) {
        if (activeReceiptUrlRef.current) {
          URL.revokeObjectURL(activeReceiptUrlRef.current);
        }
        const audioUrl = URL.createObjectURL(cached.blob);
        activeReceiptUrlRef.current = audioUrl;

        const cachedReceipt: GenerationReceipt = {
          id: `${Date.now()}`,
          voiceId: params.persona.id,
          voiceName: params.persona.name,
          personaStyle: styleInstruction,
          characters: trimmed.length,
          chunksCompleted: cached.chunksTotal,
          chunksTotal: cached.chunksTotal,
          durationSeconds: cached.durationSeconds,
          fileSizeBytes: cached.fileSizeBytes,
          generatedAt: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          }),
          audioUrl,
          mode: "gemini",
          text: trimmed,
          speed: params.speed,
          language: params.language,
          styleNotes: params.styleNotes,
        };
        setReceipt(cachedReceipt);
        setProgress({
          status: "done",
          completedChunks: cached.chunksTotal,
          totalChunks: cached.chunksTotal,
          percent: 100,
          statusMessage: "Loaded from session cache",
        });
        onSaveHistory({
          fullText: trimmed,
          voiceId: params.persona.id,
          voiceName: params.persona.name,
          characters: trimmed.length,
          durationSeconds: cached.durationSeconds,
          speed: params.speed,
          language: params.language,
          styleNotes: params.styleNotes,
        });
        return;
      }

      setProgress({
        status: "generating",
        completedChunks: 0,
        totalChunks: chunks.length,
        percent: 0,
        statusMessage: `Chunk 1 of ${chunks.length}`,
      });

      const pcmChunks: Uint8Array[] = [];
      let wasCancelled = false;
      let fatalError: ApiError | null = null;

      for (let i = 0; i < chunks.length; i++) {
        if (controller.signal.aborted) {
          wasCancelled = true;
          break;
        }

        setProgress({
          status: "generating",
          completedChunks: i,
          totalChunks: chunks.length,
          percent: Math.round((i / chunks.length) * 100),
          statusMessage: `Chunk ${i + 1} of ${chunks.length}`,
        });

        let chunkSuccess = false;
        let lastErr: ApiError | null = null;

        for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
          if (controller.signal.aborted) {
            wasCancelled = true;
            break;
          }

          try {
            const res = await generateTtsChunk({
              text: chunks[i],
              baseVoice: params.persona.baseVoice,
              style: styleInstruction,
              signal: controller.signal,
            });
            const pcm = extractPcmFromBase64(res.audioBase64);
            pcmChunks.push(pcm);
            chunkSuccess = true;
            break;
          } catch (err) {
            if (err instanceof DOMException && err.name === "AbortError") {
              wasCancelled = true;
              break;
            }

            const apiErr =
              err instanceof ApiError
                ? err
                : new ApiError(500, "NETWORK_ERROR", "Network connection failed.");
            lastErr = apiErr;

            // Non-retryable errors: missing API key, invalid key, content blocked
            if (
              apiErr.code === "NO_API_KEY" ||
              apiErr.code === "API_KEY_ERROR" ||
              apiErr.code === "CONTENT_BLOCKED" ||
              apiErr.code === "INVALID_INPUT" ||
              apiErr.code === "MODEL_NOT_FOUND"
            ) {
              break;
            }

            if (attempt < MAX_RETRIES) {
              const isQuota = apiErr.status === 429 || apiErr.code === "QUOTA_EXCEEDED";
              const msg = isQuota
                ? "The free quota is busy. Retrying…"
                : `Chunk ${i + 1} interrupted. Retrying…`;
              setProgress((prev) => ({
                ...prev,
                status: "retrying",
                statusMessage: msg,
              }));
              if (isQuota) {
                onToast("warning", "The free quota is busy. Retrying…");
              }
              try {
                await sleep(RETRY_DELAYS_MS[attempt], controller.signal);
              } catch {
                wasCancelled = true;
                break;
              }
            }
          }
        }

        if (wasCancelled) break;

        if (!chunkSuccess) {
          fatalError = lastErr;
          break;
        }

        // Yield between chunks so the UI never freezes
        await yieldToMain();
      }

      if (wasCancelled) {
        if (pcmChunks.length > 0) {
          await yieldToMain();
          const { blob, durationSeconds } = concatenatePcmToWav(pcmChunks);
          if (activeReceiptUrlRef.current) {
            URL.revokeObjectURL(activeReceiptUrlRef.current);
          }
          const audioUrl = URL.createObjectURL(blob);
          activeReceiptUrlRef.current = audioUrl;

          setReceipt({
            id: `${Date.now()}`,
            voiceId: params.persona.id,
            voiceName: params.persona.name,
            personaStyle: styleInstruction,
            characters: trimmed.length,
            chunksCompleted: pcmChunks.length,
            chunksTotal: chunks.length,
            durationSeconds,
            fileSizeBytes: blob.size,
            generatedAt: new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            }),
            audioUrl,
            mode: "gemini",
            cancelled: true,
            text: trimmed,
            speed: params.speed,
            language: params.language,
            styleNotes: params.styleNotes,
          });
          setProgress({
            status: "cancelled",
            completedChunks: pcmChunks.length,
            totalChunks: chunks.length,
            percent: Math.round((pcmChunks.length / chunks.length) * 100),
            statusMessage: `Cancelled after ${pcmChunks.length} of ${chunks.length} chunks — partial audio ready`,
          });
          onToast("info", `Generation cancelled. ${pcmChunks.length} completed chunks are ready to play.`);
        } else {
          setProgress({
            status: "cancelled",
            completedChunks: 0,
            totalChunks: chunks.length,
            percent: 0,
            statusMessage: "Generation cancelled",
          });
          onToast("info", "Generation cancelled.");
        }
        return;
      }

      if (fatalError) {
        if (fatalError.code === "CONTENT_BLOCKED") {
          setProgress({
            status: "error",
            completedChunks: pcmChunks.length,
            totalChunks: chunks.length,
            percent: Math.round((pcmChunks.length / chunks.length) * 100),
            statusMessage: fatalError.message,
          });
          onToast("error", fatalError.message);
          return;
        }

        // Fallback to Basic mode (browser voices) when API key is missing or TTS permanently fails
        if (pcmChunks.length === 0) {
          const estSeconds = estimateSpeechSeconds(trimmed.length, params.speed);
          setReceipt({
            id: `${Date.now()}`,
            voiceId: params.persona.id,
            voiceName: params.persona.name,
            personaStyle: styleInstruction,
            characters: trimmed.length,
            chunksCompleted: 0,
            chunksTotal: chunks.length,
            durationSeconds: estSeconds,
            fileSizeBytes: 0,
            generatedAt: new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            }),
            audioUrl: null,
            mode: "browser-fallback",
            text: trimmed,
            speed: params.speed,
            language: params.language,
            styleNotes: params.styleNotes,
          });
          setProgress({
            status: "done",
            completedChunks: 0,
            totalChunks: chunks.length,
            percent: 100,
            statusMessage: "Basic mode (browser voices)",
          });
          onToast(
            "warning",
            `${fatalError.message} Switched to Basic mode (browser voices).`
          );
          speakWithBrowserFallback(trimmed, params.persona, params.speed);
          return;
        }

        // If some chunks succeeded before error, let user play partial WAV
        await yieldToMain();
        const { blob, durationSeconds } = concatenatePcmToWav(pcmChunks);
        if (activeReceiptUrlRef.current) {
          URL.revokeObjectURL(activeReceiptUrlRef.current);
        }
        const audioUrl = URL.createObjectURL(blob);
        activeReceiptUrlRef.current = audioUrl;
        setReceipt({
          id: `${Date.now()}`,
          voiceId: params.persona.id,
          voiceName: params.persona.name,
          personaStyle: styleInstruction,
          characters: trimmed.length,
          chunksCompleted: pcmChunks.length,
          chunksTotal: chunks.length,
          durationSeconds,
          fileSizeBytes: blob.size,
          generatedAt: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          }),
          audioUrl,
          mode: "gemini",
          cancelled: true,
          text: trimmed,
          speed: params.speed,
          language: params.language,
          styleNotes: params.styleNotes,
        });
        setProgress({
          status: "error",
          completedChunks: pcmChunks.length,
          totalChunks: chunks.length,
          percent: Math.round((pcmChunks.length / chunks.length) * 100),
          statusMessage: `${fatalError.message} Partial audio (${pcmChunks.length}/${chunks.length} chunks) preserved.`,
        });
        onToast("error", fatalError.message);
        return;
      }

      // All chunks succeeded! Join off-block with yield and build final WAV
      await yieldToMain();
      const { blob, durationSeconds } = concatenatePcmToWav(pcmChunks);

      resultCacheRef.current.set(cacheKey, {
        blob,
        durationSeconds,
        fileSizeBytes: blob.size,
        chunksTotal: chunks.length,
        personaStyle: styleInstruction,
      });

      if (activeReceiptUrlRef.current) {
        URL.revokeObjectURL(activeReceiptUrlRef.current);
      }
      const audioUrl = URL.createObjectURL(blob);
      activeReceiptUrlRef.current = audioUrl;

      setReceipt({
        id: `${Date.now()}`,
        voiceId: params.persona.id,
        voiceName: params.persona.name,
        personaStyle: styleInstruction,
        characters: trimmed.length,
        chunksCompleted: chunks.length,
        chunksTotal: chunks.length,
        durationSeconds,
        fileSizeBytes: blob.size,
        generatedAt: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
        audioUrl,
        mode: "gemini",
        text: trimmed,
        speed: params.speed,
        language: params.language,
        styleNotes: params.styleNotes,
      });
      setProgress({
        status: "done",
        completedChunks: chunks.length,
        totalChunks: chunks.length,
        percent: 100,
        statusMessage: "Audio ready",
      });

      onSaveHistory({
        fullText: trimmed,
        voiceId: params.persona.id,
        voiceName: params.persona.name,
        characters: trimmed.length,
        durationSeconds,
        speed: params.speed,
        language: params.language,
        styleNotes: params.styleNotes,
      });
    },
    [onSaveHistory, onToast, speakWithBrowserFallback, stopBrowserSpeech]
  );

  const cancel = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const stopSamplePreview = useCallback(() => {
    if (sampleAudioRef.current) {
      sampleAudioRef.current.pause();
      sampleAudioRef.current = null;
    }
    if (sampleObjectUrlRef.current) {
      URL.revokeObjectURL(sampleObjectUrlRef.current);
      sampleObjectUrlRef.current = null;
    }
    setPreviewPlayingId(null);
  }, []);

  const playVoiceSample = useCallback(
    async (persona: VoicePersona) => {
      // Toggle off if already playing this voice sample
      if (previewPlayingId === persona.id) {
        stopSamplePreview();
        return;
      }

      stopSamplePreview();
      stopBrowserSpeech();

      const playBlob = (blob: Blob) => {
        const url = URL.createObjectURL(blob);
        sampleObjectUrlRef.current = url;
        const audio = new Audio(url);
        sampleAudioRef.current = audio;
        setPreviewPlayingId(persona.id);
        audio.onended = () => {
          setPreviewPlayingId(null);
        };
        audio.onerror = () => {
          setPreviewPlayingId(null);
        };
        audio.play().catch(() => {
          setPreviewPlayingId(null);
        });
      };

      const cachedBlob = sampleCacheRef.current.get(persona.id);
      if (cachedBlob) {
        playBlob(cachedBlob);
        return;
      }

      setPreviewLoadingId(persona.id);
      try {
        const sampleLine = `Hi, I'm ${persona.name}. This is how I sound.`;
        const res = await generateTtsChunk({
          text: sampleLine,
          baseVoice: persona.baseVoice,
          style: persona.style,
        });
        const pcm = extractPcmFromBase64(res.audioBase64);
        const { blob } = concatenatePcmToWav([pcm]);
        sampleCacheRef.current.set(persona.id, blob);
        playBlob(blob);
      } catch (err) {
        const msg =
          err instanceof ApiError
            ? err.message
            : "Could not load voice sample. Playing browser preview.";
        onToast("info", msg);
        speakWithBrowserFallback(
          `Hi, I'm ${persona.name}. This is how I sound.`,
          persona,
          1
        );
      } finally {
        setPreviewLoadingId(null);
      }
    },
    [onToast, previewPlayingId, speakWithBrowserFallback, stopBrowserSpeech, stopSamplePreview]
  );

  return {
    progress,
    receipt,
    generate,
    cancel,
    playVoiceSample,
    previewLoadingId,
    previewPlayingId,
    browserSpeaking,
    speakWithBrowserFallback,
    stopBrowserSpeech,
  };
}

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
  isAuthenticated: boolean;
  guestTrialUsed: boolean;
  getAuthToken: () => Promise<string | null>;
  onGuestTrialUsed: () => void;
  onAuthRequired: () => void;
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

const MAX_RETRIES = 2;
const RETRY_DELAYS_MS = [2000, 5000];
const SAMPLE_RETRY_DELAYS_MS = [2000];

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

async function sleepWithCountdown(
  ms: number,
  signal: AbortSignal | undefined,
  onTick: (remainingSec: number) => void
): Promise<void> {
  const endAt = Date.now() + ms;
  while (true) {
    const remainingMs = endAt - Date.now();
    if (remainingMs <= 0) return;
    onTick(Math.max(1, Math.ceil(remainingMs / 1000)));
    await sleep(Math.min(1000, remainingMs), signal);
  }
}

export function useTTS({
  isAuthenticated,
  guestTrialUsed,
  getAuthToken,
  onGuestTrialUsed,
  onAuthRequired,
  onToast,
  onSaveHistory,
}: UseTTSOptions) {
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
  const sampleAbortRef = useRef<AbortController | null>(null);
  const resultCacheRef = useRef<Map<string, CachedGeneration>>(new Map());
  const sampleCacheRef = useRef<Map<string, Blob>>(new Map());
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);
  const sampleObjectUrlRef = useRef<string | null>(null);
  const activeReceiptUrlRef = useRef<string | null>(null);
  const browserCancelRef = useRef(false);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      sampleAbortRef.current?.abort();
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
    (text: string, persona: VoicePersona, speed: number, onEnd?: () => void) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        onToast("error", "Browser speech synthesis is not supported on this device.");
        onEnd?.();
        return;
      }

      stopBrowserSpeech();
      browserCancelRef.current = false;

      const sentences = splitIntoSentences(text);
      if (sentences.length === 0) {
        onEnd?.();
        return;
      }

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
          onEnd?.();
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
          onEnd?.();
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

      // Enforce one-time guest limit before starting a new generation
      if (!isAuthenticated && guestTrialUsed) {
        onAuthRequired();
        return;
      }

      abortControllerRef.current?.abort();
      sampleAbortRef.current?.abort();
      stopBrowserSpeech();

      const controller = new AbortController();
      abortControllerRef.current = controller;
      const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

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
        if (!isAuthenticated) {
          onGuestTrialUsed();
        }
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

      const authToken = await getAuthToken();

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

        if (i > 0) {
          try {
            await sleep(400, controller.signal);
          } catch {
            wasCancelled = true;
            break;
          }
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
              runId,
              isSample: false,
              isFinalChunk: i === chunks.length - 1,
              authToken,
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

            if (
              apiErr.code === "AUTH_REQUIRED" ||
              apiErr.status === 401 ||
              apiErr.code === "NO_API_KEY" ||
              apiErr.code === "API_KEY_ERROR" ||
              apiErr.code === "DAILY_QUOTA_EXCEEDED" ||
              apiErr.code === "CONTENT_BLOCKED" ||
              apiErr.code === "INVALID_INPUT" ||
              apiErr.code === "MODEL_NOT_FOUND"
            ) {
              break;
            }

            const isQuota = apiErr.status === 429 || apiErr.code === "QUOTA_EXCEEDED";
            if (isQuota && apiErr.retryAfterSeconds && apiErr.retryAfterSeconds > 20) {
              break;
            }

            if (attempt < MAX_RETRIES) {
              const waitMs =
                isQuota && apiErr.retryAfterSeconds && apiErr.retryAfterSeconds <= 20
                  ? Math.max(2000, apiErr.retryAfterSeconds * 1000 + 500)
                  : RETRY_DELAYS_MS[attempt];

              if (isQuota && attempt === 0) {
                onToast(
                  "info",
                  `Rate limit cooling down — retrying chunk ${i + 1} of ${chunks.length}.`
                );
              }
              try {
                await sleepWithCountdown(waitMs, controller.signal, (sec) => {
                  setProgress((prev) => ({
                    ...prev,
                    status: "retrying",
                    statusMessage: isQuota
                      ? `Rate limit cooling down — retrying chunk ${i + 1}/${chunks.length} in ${sec}s…`
                      : `Chunk ${i + 1} interrupted — retrying in ${sec}s…`,
                  }));
                });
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

        await yieldToMain();
      }

      if (wasCancelled) {
        if (pcmChunks.length > 0) {
          if (!isAuthenticated) onGuestTrialUsed();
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
            statusMessage: `Cancelled after ${pcmChunks.length} of ${chunks.length} chunks — partial .WAV ready`,
          });
          onToast("info", `Generation cancelled. ${pcmChunks.length} completed chunks are ready to play and download.`);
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
        if (fatalError.code === "AUTH_REQUIRED" || fatalError.status === 401) {
          onGuestTrialUsed();
          setProgress({
            status: "idle",
            completedChunks: 0,
            totalChunks: 0,
            percent: 0,
            statusMessage: "",
          });
          onAuthRequired();
          return;
        }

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

        if (pcmChunks.length === 0) {
          const shouldFallbackToBrowser =
            fatalError.code === "NO_API_KEY" ||
            fatalError.code === "API_KEY_ERROR" ||
            fatalError.code === "DAILY_QUOTA_EXCEEDED" ||
            fatalError.code === "QUOTA_EXCEEDED";

          if (shouldFallbackToBrowser) {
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
            const isQuotaLimit =
              fatalError.code === "DAILY_QUOTA_EXCEEDED" ||
              fatalError.code === "QUOTA_EXCEEDED";
            const notice = isQuotaLimit
              ? "Gemini free-tier daily TTS limit reached — playing browser preview. Select a billed key in Settings > Secrets (or retry after reset) for .WAV export."
              : `${fatalError.message} Playing browser preview.`;
            setProgress({
              status: "done",
              completedChunks: 0,
              totalChunks: chunks.length,
              percent: 100,
              statusMessage: isQuotaLimit
                ? "Playing browser preview (Gemini free daily TTS limit reached)"
                : `${fatalError.message} Playing browser preview.`,
            });
            onToast("warning", notice);
            speakWithBrowserFallback(trimmed, params.persona, params.speed);
            return;
          }

          setProgress({
            status: "error",
            completedChunks: 0,
            totalChunks: chunks.length,
            percent: 0,
            statusMessage: `${fatalError.message} Click Generate voice to retry.`,
          });
          onToast("error", fatalError.message);
          return;
        }

        if (!isAuthenticated) onGuestTrialUsed();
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
          statusMessage: `${fatalError.message} Partial .WAV (${pcmChunks.length}/${chunks.length} chunks) ready to download.`,
        });
        onToast("error", fatalError.message);
        return;
      }

      if (!isAuthenticated) {
        onGuestTrialUsed();
      }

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
    [
      getAuthToken,
      guestTrialUsed,
      isAuthenticated,
      onAuthRequired,
      onGuestTrialUsed,
      onSaveHistory,
      onToast,
      speakWithBrowserFallback,
      stopBrowserSpeech,
    ]
  );

  const cancel = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const stopSamplePreview = useCallback(() => {
    sampleAbortRef.current?.abort();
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
      if (previewPlayingId === persona.id) {
        stopSamplePreview();
        stopBrowserSpeech();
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

      const controller = new AbortController();
      sampleAbortRef.current = controller;
      setPreviewLoadingId(persona.id);

      const sampleLine = `Hi, I'm ${persona.name}. This is how I sound.`;
      const sampleStyle = buildStyleInstruction(persona, 1, "auto", "");
      const authToken = await getAuthToken();

      try {
        let lastErr: ApiError | null = null;
        for (let attempt = 0; attempt <= SAMPLE_RETRY_DELAYS_MS.length; attempt++) {
          if (controller.signal.aborted) return;
          try {
            const res = await generateTtsChunk({
              text: sampleLine,
              baseVoice: persona.baseVoice,
              style: sampleStyle,
              isSample: true,
              authToken,
              signal: controller.signal,
            });
            const pcm = extractPcmFromBase64(res.audioBase64);
            const { blob } = concatenatePcmToWav([pcm]);
            sampleCacheRef.current.set(persona.id, blob);
            playBlob(blob);
            return;
          } catch (err) {
            if (err instanceof DOMException && err.name === "AbortError") {
              return;
            }
            const apiErr =
              err instanceof ApiError
                ? err
                : new ApiError(500, "NETWORK_ERROR", "Network connection failed.");
            lastErr = apiErr;
            const isQuota =
              apiErr.status === 429 || apiErr.code === "QUOTA_EXCEEDED";
            if (
              apiErr.code === "AUTH_REQUIRED" ||
              apiErr.status === 401 ||
              apiErr.code === "NO_API_KEY" ||
              apiErr.code === "API_KEY_ERROR" ||
              apiErr.code === "DAILY_QUOTA_EXCEEDED" ||
              (isQuota && (apiErr.retryAfterSeconds ?? 99) > 10)
            ) {
              break;
            }
            if (attempt < SAMPLE_RETRY_DELAYS_MS.length) {
              const waitMs =
                isQuota && apiErr.retryAfterSeconds && apiErr.retryAfterSeconds <= 10
                  ? Math.max(1500, apiErr.retryAfterSeconds * 1000 + 400)
                  : SAMPLE_RETRY_DELAYS_MS[attempt];
              await sleep(waitMs, controller.signal);
            }
          }
        }

        if (lastErr?.code === "AUTH_REQUIRED" || lastErr?.status === 401) {
          onAuthRequired();
        } else if (lastErr?.code === "CONTENT_BLOCKED") {
          onToast("error", lastErr.message);
        } else if (lastErr) {
          const isKeyError =
            lastErr.code === "NO_API_KEY" || lastErr.code === "API_KEY_ERROR";
          const isQuotaError =
            lastErr.code === "DAILY_QUOTA_EXCEEDED" ||
            lastErr.code === "QUOTA_EXCEEDED" ||
            lastErr.status === 429;
          onToast(
            isKeyError ? "warning" : "info",
            isKeyError
              ? `API key unavailable — playing browser preview for ${persona.name}.`
              : isQuotaError
              ? `Free AI voice quota reached — playing browser preview for ${persona.name}. Add a billed key in Settings > Secrets for full AI previews.`
              : `Audio service temporarily unavailable — playing browser preview for ${persona.name}.`
          );
          setPreviewPlayingId(persona.id);
          speakWithBrowserFallback(sampleLine, persona, 1, () => {
            setPreviewPlayingId((curr) => (curr === persona.id ? null : curr));
          });
        }
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          onToast("error", "Could not load voice sample. Please try again.");
        }
      } finally {
        setPreviewLoadingId((curr) => (curr === persona.id ? null : curr));
      }
    },
    [
      getAuthToken,
      onAuthRequired,
      onToast,
      previewPlayingId,
      speakWithBrowserFallback,
      stopBrowserSpeech,
      stopSamplePreview,
    ]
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

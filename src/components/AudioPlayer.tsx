import {
  Check,
  Copy,
  Download,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { GenerationReceipt } from "../types/voxa";
import { formatDuration } from "../utils/audio";

interface AudioPlayerProps {
  receipt: GenerationReceipt;
  browserSpeaking: boolean;
  onStopBrowserSpeech: () => void;
  onReplayBrowserSpeech: () => void;
  onRegenerate: () => void;
  onToast: (type: "info" | "warning" | "error", message: string) => void;
}

const SPEED_PRESETS = [0.75, 1, 1.25, 1.5];

export const AudioPlayer: React.FC<AudioPlayerProps> = ({
  receipt,
  browserSpeaking,
  onStopBrowserSpeech,
  onReplayBrowserSpeech,
  onRegenerate,
  onToast,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceConnectedRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(receipt.durationSeconds || 0);
  const [playbackRate, setPlaybackRate] = useState(receipt.speed || 1);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  const isFallback = receipt.mode === "browser-fallback";

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(receipt.durationSeconds || 0);
    setPlaybackRate(receipt.speed || 1);
    const audio = audioRef.current;
    if (audio && receipt.audioUrl) {
      audio.pause();
      audio.load();
      audio.playbackRate = receipt.speed || 1;
    }
  }, [receipt.id, receipt.audioUrl, receipt.durationSeconds, receipt.speed]);

  const drawWaveform = useCallback(
    (active: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (
        rect.width > 0 &&
        (canvas.width !== Math.floor(rect.width * dpr) ||
          canvas.height !== Math.floor(rect.height * dpr))
      ) {
        canvas.width = Math.floor(rect.width * dpr);
        canvas.height = Math.floor(rect.height * dpr);
      }

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const styles = getComputedStyle(document.documentElement);
      const signalColor = styles.getPropertyValue("--signal").trim() || "#E2A857";
      const accentColor = styles.getPropertyValue("--accent").trim() || "#EAE6DF";
      const mutedColor = styles.getPropertyValue("--border-strong").trim() || "#343A43";

      const barCount = 52;
      const gap = Math.max(2 * dpr, w * 0.007);
      const barWidth = Math.max(2 * dpr, (w - gap * (barCount - 1)) / barCount);

      let freqData: Uint8Array<ArrayBuffer> | null = null;
      if (active && analyserRef.current) {
        freqData = new Uint8Array(analyserRef.current.frequencyBinCount);
        analyserRef.current.getByteFrequencyData(freqData);
      }

      const gradient = ctx.createLinearGradient(0, 0, w, 0);
      gradient.addColorStop(0, signalColor);
      gradient.addColorStop(1, accentColor);

      const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;

      for (let i = 0; i < barCount; i++) {
        let level = 0.16 + 0.14 * Math.sin(i * 0.65);
        if (freqData && freqData.length > 0) {
          const bin = Math.min(
            freqData.length - 1,
            Math.floor((i / barCount) * (freqData.length * 0.65))
          );
          level = Math.max(0.12, freqData[bin] / 255);
        } else if (active && isFallback) {
          level = 0.25 + 0.55 * Math.abs(Math.sin(Date.now() * 0.008 + i * 0.55));
        }

        const barHeight = Math.max(3 * dpr, level * (h * 0.85));
        const x = i * (barWidth + gap);
        const y = (h - barHeight) / 2;

        const barProgress = i / barCount;
        ctx.fillStyle =
          active || barProgress <= progressRatio ? gradient : mutedColor;

        ctx.fillRect(x, y, barWidth, barHeight);
      }
    },
    [currentTime, duration, isFallback]
  );

  useEffect(() => {
    const active = isPlaying || (isFallback && browserSpeaking);
    if (!active) {
      drawWaveform(false);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const loop = () => {
      drawWaveform(true);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [browserSpeaking, drawWaveform, isFallback, isPlaying]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const ensureAnalyserConnected = () => {
    const audio = audioRef.current;
    if (!audio || sourceConnectedRef.current) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = audioCtxRef.current || new AudioCtx();
      audioCtxRef.current = ctx;
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      analyserRef.current = analyser;
      sourceConnectedRef.current = true;
    } catch {
      // Fallback safely
    }
  };

  const togglePlay = async () => {
    if (isFallback) {
      if (browserSpeaking) {
        onStopBrowserSpeech();
      } else {
        onReplayBrowserSpeech();
      }
      return;
    }

    const audio = audioRef.current;
    if (!audio || !receipt.audioUrl) return;

    if (audio.paused) {
      ensureAnalyserConnected();
      if (audioCtxRef.current?.state === "suspended") {
        await audioCtxRef.current.resume().catch(() => {});
      }
      audio.playbackRate = playbackRate;
      await audio.play().catch(() => {
        onToast("error", "Playback could not start.");
      });
    } else {
      audio.pause();
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextTime = Number(e.target.value);
    setCurrentTime(nextTime);
    if (audioRef.current) {
      audioRef.current.currentTime = nextTime;
    }
  };

  const handleSpeedChange = (nextSpeed: number) => {
    setPlaybackRate(nextSpeed);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextSpeed;
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    setVolume(val);
    setMuted(val === 0);
    if (audioRef.current) {
      audioRef.current.volume = val;
      audioRef.current.muted = val === 0;
    }
  };

  const toggleMute = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (audioRef.current) {
      audioRef.current.muted = nextMuted;
    }
  };

  const handleDownloadWav = () => {
    if (!receipt.audioUrl || isFallback) return;
    const link = document.createElement("a");
    link.href = receipt.audioUrl;
    const safeVoice = receipt.voiceName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    link.download = `voxa-${safeVoice}-${Date.now()}.wav`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyShareText = async () => {
    const summary = `Voiced with Voxa (${receipt.voiceName} · ${receipt.characters.toLocaleString()} chars · ${formatDuration(receipt.durationSeconds)}):\n\n${receipt.text}`;
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 1800);
      onToast("info", "Copied share text to clipboard.");
    } catch {
      onToast("error", "Clipboard permission unavailable.");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.code === "Space" && e.target === e.currentTarget) {
      e.preventDefault();
      togglePlay();
    }
  };

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label="Audio player. Press Space to play or pause."
      className="border-t border-[var(--border)] bg-[var(--panel-2)] p-4 focus-visible:outline-2 focus-visible:outline-[var(--signal)]"
    >
      {receipt.audioUrl && (
        <audio
          ref={audioRef}
          src={receipt.audioUrl}
          preload="metadata"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
          }}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
            e.currentTarget.playbackRate = playbackRate;
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        />
      )}

      {/* Architectural rectangular waveform */}
      <div className="mb-3 rounded-[6px] border border-[var(--border)] bg-[var(--panel)] px-3 py-2">
        <canvas
          ref={canvasRef}
          className="h-11 w-full block"
          aria-hidden="true"
        />
      </div>

      {/* Transport + scrubber */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={
            isFallback
              ? browserSpeaking
                ? "Stop browser speech"
                : "Play browser speech"
              : isPlaying
              ? "Pause audio"
              : "Play audio"
          }
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] bg-[var(--signal)] text-[#08090A] transition-transform hover:scale-[1.03] active:scale-[0.98]"
        >
          {isFallback ? (
            browserSpeaking ? (
              <Square className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 fill-current ml-0.5" />
            )
          ) : isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="h-4 w-4 fill-current ml-0.5" />
          )}
        </button>

        <div className="flex flex-1 flex-col gap-1 min-w-0">
          <input
            type="range"
            min={0}
            max={Math.max(duration, 0.1)}
            step={0.05}
            value={Math.min(currentTime, duration || 0)}
            disabled={isFallback}
            onChange={handleSeek}
            aria-label="Audio playback position"
            className="voxa-range w-full disabled:opacity-40"
          />
          <div className="flex items-center justify-between font-mono text-xs text-[var(--muted)]">
            <span>{formatDuration(currentTime)}</span>
            <span>{formatDuration(duration)}</span>
          </div>
        </div>
      </div>

      {/* Speed, Volume, and Action buttons */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center rounded-[8px] border border-[var(--border)] bg-[var(--panel)] p-0.5">
            {SPEED_PRESETS.map((rate) => (
              <button
                key={rate}
                type="button"
                disabled={isFallback}
                onClick={() => handleSpeedChange(rate)}
                className={`rounded-[6px] px-2.5 py-1 font-mono text-xs transition-colors whitespace-nowrap shrink-0 ${
                  Math.abs(playbackRate - rate) < 0.02
                    ? "bg-[var(--accent)] text-[var(--accent-ink)] font-semibold"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                } disabled:opacity-40`}
              >
                {rate}x
              </button>
            ))}
          </div>

          {!isFallback && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? "Unmute audio" : "Mute audio"}
                className="flex h-9 w-9 items-center justify-center rounded-[8px] text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text)] transition-colors"
              >
                {muted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={handleVolumeChange}
                aria-label="Volume"
                className="voxa-range w-20"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadWav}
            disabled={isFallback || !receipt.audioUrl}
            title={
              isFallback
                ? "Download is disabled in Basic mode because browser speech synthesis cannot be exported as a WAV file."
                : "Download merged WAV audio"
            }
            className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Download .WAV
          </button>

          <button
            type="button"
            onClick={handleCopyShareText}
            className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--panel)] px-3.5 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--border-strong)] whitespace-nowrap shrink-0"
          >
            {copiedShare ? (
              <Check className="h-3.5 w-3.5 text-[var(--signal)]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            Copy share text
          </button>

          <button
            type="button"
            onClick={onRegenerate}
            className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--panel)] px-3.5 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--border-strong)] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Regenerate
          </button>
        </div>
      </div>

      {isFallback && (
        <p className="mt-2.5 text-xs text-[var(--warning)]">
          Browser preview active (Gemini free-tier daily TTS limit reached). Click Regenerate after quota reset or select a billed Gemini key in Settings &gt; Secrets to export .WAV.
        </p>
      )}
    </div>
  );
};

import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Download,
  FileAudio,
  Loader2,
  Mic,
  Square,
  Trash2,
  Upload,
} from "lucide-react";
import React, { useRef, useState } from "react";
import { LANGUAGE_OPTIONS, MAX_TEXT_LENGTH } from "../constants/voices";
import { STTMode, useSTT } from "../hooks/useSTT";
import { formatDuration } from "../utils/audio";
import { GoogleLogoIcon } from "./Overlays";

interface VoiceToTextTabProps {
  isAuthenticated: boolean;
  guestTrialUsed: boolean;
  signingIn: boolean;
  getAuthToken: () => Promise<string | null>;
  onGuestTrialUsed: () => void;
  onAuthRequired: () => void;
  onSignInWithGmail: () => Promise<boolean>;
  onSendToTTS: (text: string) => void;
  onToast: (type: "info" | "warning" | "error", message: string) => void;
}

export const VoiceToTextTab: React.FC<VoiceToTextTabProps> = ({
  isAuthenticated,
  guestTrialUsed,
  signingIn,
  getAuthToken,
  onGuestTrialUsed,
  onAuthRequired,
  onSignInWithGmail,
  onSendToTTS,
  onToast,
}) => {
  const {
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
  } = useSTT({
    isAuthenticated,
    guestTrialUsed,
    getAuthToken,
    onGuestTrialUsed,
    onAuthRequired,
    onToast,
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [copied, setCopied] = useState(false);

  const sttLanguages = LANGUAGE_OPTIONS.filter((l) => l.sttSupported);
  const fullText = finalTranscript;
  const trialBlocked = !isAuthenticated && guestTrialUsed;

  const handleModeSwitch = (nextMode: STTMode) => {
    if (isRecording) stopRecording();
    setMode(nextMode);
  };

  const handleCopy = async () => {
    if (!fullText.trim()) return;
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      onToast("info", "Transcript copied to clipboard.");
    } catch {
      onToast("error", "Clipboard permission unavailable.");
    }
  };

  const handleDownloadTxt = () => {
    if (!fullText.trim()) return;
    const blob = new Blob([fullText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `voxa-transcript-${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleReadAloud = () => {
    if (!fullText.trim()) return;
    if (fullText.length > MAX_TEXT_LENGTH) {
      onToast("warning", "Transcript trimmed to 20,000 characters for voice generation.");
      onSendToTTS(fullText.slice(0, MAX_TEXT_LENGTH));
      return;
    }
    onSendToTTS(fullText);
  };

  const onFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    handleFileUpload(file);
  };

  const meterBars = 16;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border)]">
      {/* LEFT PANE (5 cols): Capture Deck */}
      <div className="lg:col-span-5 flex flex-col justify-between bg-[var(--panel-2)]">
        <div className="p-4 border-b border-[var(--border)] space-y-3">
          <div
            role="tablist"
            aria-label="Speech to text mode"
            className="grid grid-cols-2 rounded-[8px] border border-[var(--border)] bg-[var(--panel)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "live"}
              onClick={() => handleModeSwitch("live")}
              className={`h-9 rounded-[6px] px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === "live"
                  ? "bg-[var(--accent)] text-[var(--accent-ink)] font-semibold"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              Live dictation
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "accurate"}
              onClick={() => handleModeSwitch("accurate")}
              className={`h-9 rounded-[6px] px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === "accurate"
                  ? "bg-[var(--accent)] text-[var(--accent-ink)] font-semibold"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              High-accuracy
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label htmlFor="stt-language" className="text-xs text-[var(--muted)]">
              Spoken language
            </label>
            <select
              id="stt-language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              disabled={isRecording}
              className="h-9 rounded-[8px] border border-[var(--border)] bg-[var(--panel)] px-2.5 text-xs text-[var(--text)] disabled:opacity-50"
            >
              {sttLanguages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center text-center p-6 sm:p-8 gap-5 flex-1">
          {trialBlocked ? (
            <div className="w-full rounded-[8px] border border-[var(--signal)]/50 bg-[var(--panel)] p-4 text-left space-y-3">
              <div className="space-y-1">
                <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--signal)]">
                  Free guest session claimed
                </p>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  Sign in with your Gmail account to continue dictating and transcribing audio for free.
                </p>
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={onSignInWithGmail}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[8px] bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {signingIn ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <GoogleLogoIcon className="h-4 w-4" />
                )}
                <span>{signingIn ? "Signing in…" : "Sign in with Gmail"}</span>
              </button>
            </div>
          ) : (
            !isAuthenticated && (
              <p className="w-full rounded-[8px] border border-[var(--border)] bg-[var(--panel)] px-3 py-2 font-mono text-[11px] text-[var(--muted)] text-left">
                1 free guest run available · Gmail login unlocks unlimited free use
              </p>
            )
          )}

          {mode === "live" && !liveSupported && (
            <div className="w-full rounded-[8px] border border-[var(--warning)]/40 bg-[var(--panel)] p-3 text-xs text-[var(--text)] text-left">
              Live dictation is unavailable in this browser. Switch to{" "}
              <button
                type="button"
                onClick={() => handleModeSwitch("accurate")}
                className="font-semibold text-[var(--signal)] underline"
              >
                High-accuracy
              </button>{" "}
              to record or upload audio.
            </div>
          )}

          {permissionDenied && (
            <div
              role="alert"
              className="w-full flex items-start gap-2.5 rounded-[8px] border border-[var(--danger)]/40 bg-[var(--panel)] p-3 text-xs text-left"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--danger)] mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-[var(--text)]">
                  Microphone access blocked
                </p>
                <p className="text-[var(--muted)] leading-relaxed">
                  Open site permissions in your browser address bar, set Microphone to Allow, and retry—or upload an audio file below.
                </p>
              </div>
            </div>
          )}

          <div className="relative flex items-center justify-center my-2">
            {isRecording && (
              <span
                aria-hidden="true"
                className="voxa-mic-ring absolute inset-0 rounded-full border-2 border-[var(--signal)]"
              />
            )}
            <button
              type="button"
              onClick={isRecording ? stopRecording : startRecording}
              disabled={isTranscribing}
              aria-label={isRecording ? "Stop recording" : "Start recording"}
              className={`relative z-10 flex h-20 w-20 items-center justify-center rounded-full border transition-transform hover:scale-[1.03] active:scale-[0.97] disabled:opacity-50 ${
                isRecording
                  ? "border-[var(--danger)] bg-[var(--danger)] text-white"
                  : "border-[var(--signal)] bg-[var(--signal)] text-[#08090A]"
              }`}
            >
              {isRecording ? (
                <Square className="h-7 w-7 fill-current" />
              ) : (
                <Mic className="h-7 w-7" />
              )}
            </button>
          </div>

          <div className="space-y-1">
            <div className="font-mono text-xl font-medium text-[var(--text)]">
              {isTranscribing ? "Transcribing ••••••" : formatDuration(elapsedSeconds)}
            </div>
            <p className="text-xs text-[var(--muted)] max-w-xs">
              {isTranscribing
                ? "Running verbatim audio transcription"
                : isRecording
                ? mode === "live"
                  ? "Continuous capture active"
                  : "Recording audio — click stop to transcribe"
                : mode === "live"
                ? "Click microphone for continuous browser dictation"
                : "Record microphone audio or upload up to 20 MB"}
            </p>
          </div>

          {/* Input level meter */}
          <div
            aria-hidden="true"
            className="flex h-6 items-end justify-center gap-1"
          >
            {Array.from({ length: meterBars }).map((_, idx) => {
              const threshold = (idx + 1) / meterBars;
              const active = isRecording && inputLevel >= threshold * 0.7;
              const barHeight = active ? 8 + Math.round(inputLevel * 16) : 4;
              return (
                <span
                  key={idx}
                  className={`w-1.5 transition-all duration-75 ${
                    active ? "bg-[var(--signal)]" : "bg-[var(--border-strong)]"
                  }`}
                  style={{ height: `${barHeight}px` }}
                />
              );
            })}
          </div>
        </div>

        {mode === "accurate" && (
          <div className="border-t border-[var(--border)] bg-[var(--panel)] p-4">
            <input
              ref={fileInputRef}
              type="file"
              accept=".mp3,.wav,.m4a,.webm,.ogg,.flac,audio/*"
              onChange={onFileSelected}
              className="sr-only"
              aria-label="Upload audio file for transcription"
            />
            <button
              type="button"
              disabled={isRecording || isTranscribing}
              onClick={() => fileInputRef.current?.click()}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--panel-2)] px-4 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--signal)] disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload audio file</span>
              <span className="font-mono text-[11px] text-[var(--muted)]">
                · 20 MB max
              </span>
            </button>
          </div>
        )}
      </div>

      {/* RIGHT PANE (7 cols): Transcript Sheet */}
      <div className="lg:col-span-7 flex flex-col bg-[var(--panel)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--panel-2)] px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
            <FileAudio className="h-3.5 w-3.5" />
            <span>Transcript sheet</span>
            <span className="font-mono">
              · {fullText.length.toLocaleString()} chars
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={handleCopy}
              disabled={!fullText.trim()}
              className="inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--panel)] disabled:opacity-40"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[var(--signal)]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copy
            </button>
            <button
              type="button"
              onClick={handleDownloadTxt}
              disabled={!fullText.trim()}
              className="inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--panel)] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Download .txt
            </button>
            <button
              type="button"
              onClick={clearTranscript}
              disabled={!fullText.trim() && !interimTranscript}
              className="inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--danger)] disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
        </div>

        <div className="flex-1 p-4 sm:p-5">
          {isTranscribing && !fullText ? (
            <div className="space-y-3 py-2">
              <div className="h-4 w-3/4 rounded-[4px] voxa-shimmer" />
              <div className="h-4 w-5/6 rounded-[4px] voxa-shimmer" />
              <div className="h-4 w-2/3 rounded-[4px] voxa-shimmer" />
            </div>
          ) : (
            <>
              <label htmlFor="stt-transcript" className="sr-only">
                Editable transcript
              </label>
              <textarea
                id="stt-transcript"
                value={finalTranscript}
                onChange={(e) => setFinalTranscript(e.target.value)}
                placeholder="Your transcribed speech appears here. Edit freely before copying or sending it back to Text to voice…"
                className="min-h-[260px] w-full resize-none bg-transparent text-[15px] leading-relaxed text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none"
              />
              {interimTranscript && (
                <p
                  aria-live="polite"
                  className="mt-3 border-t border-[var(--border)] pt-3 text-sm italic text-[var(--muted)]"
                >
                  {interimTranscript}
                </p>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-[var(--border)] bg-[var(--panel)] px-4 py-3.5">
          <button
            type="button"
            disabled={!fullText.trim()}
            onClick={handleReadAloud}
            className="inline-flex h-11 items-center gap-2 rounded-[8px] bg-[var(--accent)] px-5 text-xs sm:text-sm font-semibold text-[var(--accent-ink)] transition-opacity hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            Read it aloud
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

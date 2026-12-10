import {
  ChevronDown,
  ClipboardPaste,
  FileText,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import {
  AVATAR_COLOR_STYLES,
  LANGUAGE_OPTIONS,
  MAX_TEXT_LENGTH,
  SAMPLE_SCRIPTS,
} from "../constants/voices";
import { GenerationProgress, GenerationReceipt, VoicePersona } from "../types/voxa";
import { estimateSpeechSeconds, formatEstimateLabel } from "../utils/audio";
import { AudioPlayer } from "./AudioPlayer";
import { GoogleLogoIcon, ModalSheet } from "./Overlays";
import { ReceiptCard } from "./ReceiptCard";
import { VoicePicker } from "./VoicePicker";

interface TextToVoiceTabProps {
  text: string;
  onTextChange: (next: string) => void;
  selectedVoice: VoicePersona;
  onSelectVoice: (persona: VoicePersona) => void;
  speed: number;
  onSpeedChange: (speed: number) => void;
  language: string;
  onLanguageChange: (lang: string) => void;
  styleNotes: string;
  onStyleNotesChange: (notes: string) => void;
  favorites: string[];
  onToggleFavorite: (voiceId: string) => void;
  progress: GenerationProgress;
  receipt: GenerationReceipt | null;
  previewLoadingId: string | null;
  previewPlayingId: string | null;
  browserSpeaking: boolean;
  isAuthenticated: boolean;
  guestTrialUsed: boolean;
  signingIn: boolean;
  onSignInWithGmail: () => Promise<boolean>;
  onGenerate: () => void;
  onCancel: () => void;
  onPlaySample: (persona: VoicePersona) => void;
  onStopBrowserSpeech: () => void;
  onReplayBrowserSpeech: () => void;
  onToast: (type: "info" | "warning" | "error", message: string) => void;
}

export const TextToVoiceTab: React.FC<TextToVoiceTabProps> = ({
  text,
  onTextChange,
  selectedVoice,
  onSelectVoice,
  speed,
  onSpeedChange,
  language,
  onLanguageChange,
  styleNotes,
  onStyleNotesChange,
  favorites,
  onToggleFavorite,
  progress,
  receipt,
  previewLoadingId,
  previewPlayingId,
  browserSpeaking,
  isAuthenticated,
  guestTrialUsed,
  signingIn,
  onSignInWithGmail,
  onGenerate,
  onCancel,
  onPlaySample,
  onStopBrowserSpeech,
  onReplayBrowserSpeech,
  onToast,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [sampleIdx, setSampleIdx] = useState(0);

  const isGenerating =
    progress.status === "generating" || progress.status === "retrying";

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(260, Math.min(el.scrollHeight, 520))}px`;
  }, [text]);

  const applyLimitedText = (incoming: string, notifyIfTrimmed: boolean) => {
    if (incoming.length > MAX_TEXT_LENGTH) {
      onTextChange(incoming.slice(0, MAX_TEXT_LENGTH));
      if (notifyIfTrimmed) {
        onToast("warning", "Trimmed to 20,000 characters");
      }
      return;
    }
    onTextChange(incoming);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData.getData("text");
    if (!pasted) return;
    const el = e.currentTarget;
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const combined = text.slice(0, start) + pasted + text.slice(end);
    if (combined.length > MAX_TEXT_LENGTH) {
      e.preventDefault();
      applyLimitedText(combined, true);
    }
  };

  const handleUploadTxt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const content = await file.text();
      if (!content.trim()) {
        onToast("warning", "The selected text file is empty.");
        return;
      }
      applyLimitedText(content, true);
      if (content.length <= MAX_TEXT_LENGTH) {
        onToast("info", `Loaded ${file.name} (${content.length.toLocaleString()} chars).`);
      }
    } catch {
      onToast("error", "Could not read that text file.");
    }
  };

  const handleClipboardPaste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip) {
        onToast("info", "Clipboard is empty.");
        return;
      }
      applyLimitedText(clip, true);
    } catch {
      onToast("warning", "Clipboard access blocked by browser. Paste directly into the box.");
    }
  };

  const handleSampleText = () => {
    const nextScript = SAMPLE_SCRIPTS[sampleIdx % SAMPLE_SCRIPTS.length];
    setSampleIdx((i) => i + 1);
    onTextChange(nextScript);
  };

  const ratio = text.length / MAX_TEXT_LENGTH;
  const barColor =
    ratio >= 1
      ? "bg-[var(--danger)]"
      : ratio >= 0.9
      ? "bg-[var(--warning)]"
      : "bg-[var(--signal)]";

  const estSeconds = estimateSpeechSeconds(text.trim().length, speed);
  const avatarStyle = AVATAR_COLOR_STYLES[selectedVoice.avatarColor];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border)]">
      {/* LEFT PANE (58%): Flush Script Composer, Parameter Strip, Execution Receipt, Waveform Deck */}
      <div className="lg:col-span-7 flex flex-col">
        {/* Mobile voice selector trigger */}
        <div className="lg:hidden p-3 border-b border-[var(--border)] bg-[var(--panel-2)]">
          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            className="flex h-11 w-full items-center justify-between rounded-[8px] border border-[var(--border)] bg-[var(--panel)] px-3 text-left transition-colors hover:border-[var(--signal)]"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] font-mono text-xs font-semibold"
                style={{
                  backgroundColor: avatarStyle.bg,
                  color: avatarStyle.text,
                }}
              >
                {selectedVoice.name.charAt(0)}
              </span>
              <span className="truncate text-sm font-medium text-[var(--text)]">
                Voice: {selectedVoice.name}
              </span>
              <span className="text-xs text-[var(--muted)] truncate">
                · {selectedVoice.category}
              </span>
            </div>
            <ChevronDown className="h-4 w-4 shrink-0 text-[var(--muted)]" />
          </button>
        </div>

        {/* Script toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--panel-2)] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,text/plain"
              onChange={handleUploadTxt}
              className="sr-only"
              aria-label="Upload .txt file"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload .txt
            </button>
            <button
              type="button"
              onClick={handleClipboardPaste}
              className="inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              Paste
            </button>
            <button
              type="button"
              onClick={handleSampleText}
              className="inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0"
            >
              <FileText className="h-3.5 w-3.5" />
              Sample text
            </button>
          </div>

          {text.length > 0 && (
            <button
              type="button"
              onClick={() => onTextChange("")}
              className="inline-flex h-8 items-center gap-1 rounded-[6px] px-2.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--danger)] transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>

        {/* Main editor */}
        <div className="relative flex-1 bg-[var(--panel)]">
          <label htmlFor="tts-editor" className="sr-only">
            Script text to convert to speech
          </label>
          <textarea
            id="tts-editor"
            ref={textareaRef}
            value={text}
            maxLength={MAX_TEXT_LENGTH}
            onPaste={handlePaste}
            onChange={(e) => applyLimitedText(e.target.value, true)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                onGenerate();
              }
            }}
            placeholder="Type or paste up to 20,000 characters…"
            className="w-full min-h-[260px] resize-none bg-transparent p-4 sm:p-5 text-[15px] leading-relaxed text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none"
          />
        </div>

        {/* Live capacity readout + 2px progress line */}
        <div className="border-t border-[var(--border)] bg-[var(--panel)] px-4 py-2">
          <div className="flex items-center justify-between gap-3 font-mono text-xs">
            <span
              className={
                ratio >= 1
                  ? "text-[var(--danger)]"
                  : ratio >= 0.9
                  ? "text-[var(--warning)]"
                  : "text-[var(--muted)]"
              }
            >
              {text.length.toLocaleString()} / {MAX_TEXT_LENGTH.toLocaleString()}
            </span>
            <span className="text-[var(--muted)]">
              {formatEstimateLabel(estSeconds)}
            </span>
          </div>
          <div className="mt-1.5 h-[2px] w-full overflow-hidden bg-[var(--panel-2)]">
            <div
              className={`h-full transition-all duration-150 ${barColor}`}
              style={{ width: `${Math.min(100, ratio * 100)}%` }}
            />
          </div>
        </div>

        {/* Flush 3-column parameter strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border)] border-t border-[var(--border)] bg-[var(--panel-2)]">
          <div className="px-4 py-3">
            <div className="flex items-center justify-between text-xs mb-2">
              <label htmlFor="tts-speed" className="text-[var(--muted)]">
                Speed
              </label>
              <span className="font-mono text-[var(--text)]">
                {speed.toFixed(2)}x
              </span>
            </div>
            <input
              id="tts-speed"
              type="range"
              min={0.75}
              max={1.5}
              step={0.05}
              value={speed}
              onChange={(e) => onSpeedChange(Number(e.target.value))}
              className="voxa-range w-full"
            />
          </div>

          <div className="px-4 py-3">
            <label
              htmlFor="tts-language"
              className="block text-xs text-[var(--muted)] mb-1"
            >
              Language
            </label>
            <select
              id="tts-language"
              value={language}
              onChange={(e) => onLanguageChange(e.target.value)}
              className="w-full bg-transparent text-sm text-[var(--text)] focus:outline-none"
            >
              {LANGUAGE_OPTIONS.map((lang) => (
                <option
                  key={lang.code}
                  value={lang.code}
                  className="bg-[var(--panel)] text-[var(--text)]"
                >
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <div className="px-4 py-3">
            <label
              htmlFor="tts-style-notes"
              className="block text-xs text-[var(--muted)] mb-1"
            >
              Style notes
            </label>
            <input
              id="tts-style-notes"
              type="text"
              value={styleNotes}
              maxLength={120}
              onChange={(e) => onStyleNotesChange(e.target.value)}
              placeholder="e.g. excited, whisper"
              className="w-full bg-transparent text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none"
            />
          </div>
        </div>

        {/* Trial Status Notice when guest run is claimed */}
        {!isAuthenticated && guestTrialUsed && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--panel-2)] px-4 py-3">
            <div className="space-y-0.5 min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--signal)]">
                Free guest run claimed
              </p>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Sign in with your Gmail account to continue generating and downloading WAV files for free.
              </p>
            </div>
            <button
              type="button"
              disabled={signingIn}
              onClick={onSignInWithGmail}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--panel)] px-3.5 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--signal)] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {signingIn ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <GoogleLogoIcon className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{signingIn ? "Signing in…" : "Sign in with Gmail"}</span>
            </button>
          </div>
        )}

        {/* Execution Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--panel)] px-4 py-3.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
            <span
              className="h-2 w-2 rounded-[2px] bg-[var(--signal)] shrink-0"
              aria-hidden="true"
            />
            <span>
              Voice:{" "}
              <strong className="font-semibold text-[var(--text)]">
                {selectedVoice.name}
              </strong>
            </span>
            <span className="hidden sm:inline font-mono text-[11px]">
              · Ctrl/Cmd+Enter
            </span>
            {!isAuthenticated && !guestTrialUsed && (
              <span className="font-mono text-[11px] text-[var(--signal)]">
                · 1 free guest run
              </span>
            )}
          </div>

          {!isAuthenticated && guestTrialUsed ? (
            <button
              type="button"
              onClick={onSignInWithGmail}
              disabled={signingIn}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-[8px] bg-[var(--accent)] px-5 text-xs sm:text-sm font-semibold text-[var(--accent-ink)] transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 w-full sm:w-auto"
            >
              {signingIn ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <GoogleLogoIcon className="h-4 w-4" />
              )}
              <span>
                {signingIn ? "Signing in…" : "Sign in with Gmail to continue"}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onGenerate}
              disabled={isGenerating}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-[8px] bg-[var(--accent)] px-5 text-xs sm:text-sm font-semibold text-[var(--accent-ink)] transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 w-full sm:w-auto"
            >
              <Sparkles className="h-4 w-4" />
              {isGenerating ? "Generating voice…" : "Generate voice"}
            </button>
          )}
        </div>

        {/* Receipt & Audio Player */}
        <ReceiptCard
          progress={progress}
          receipt={receipt}
          selectedVoice={selectedVoice}
          charCount={text.trim().length}
          onCancel={onCancel}
        />

        {receipt && (
          <AudioPlayer
            receipt={receipt}
            browserSpeaking={browserSpeaking}
            onStopBrowserSpeech={onStopBrowserSpeech}
            onReplayBrowserSpeech={onReplayBrowserSpeech}
            onRegenerate={onGenerate}
            onToast={onToast}
          />
        )}
      </div>

      {/* RIGHT PANE (42%): Voice Book */}
      <div className="hidden lg:block lg:col-span-5">
        <VoicePicker
          selectedVoiceId={selectedVoice.id}
          favorites={favorites}
          previewLoadingId={previewLoadingId}
          previewPlayingId={previewPlayingId}
          onSelectVoice={onSelectVoice}
          onToggleFavorite={onToggleFavorite}
          onPlaySample={onPlaySample}
        />
      </div>

      {/* Mobile Bottom Sheet for Voice Picker */}
      <ModalSheet
        open={mobileSheetOpen}
        title="Voice book"
        onClose={() => setMobileSheetOpen(false)}
        bottomSheetOnMobile
      >
        <VoicePicker
          selectedVoiceId={selectedVoice.id}
          favorites={favorites}
          previewLoadingId={previewLoadingId}
          previewPlayingId={previewPlayingId}
          onSelectVoice={(persona) => {
            onSelectVoice(persona);
            setMobileSheetOpen(false);
          }}
          onToggleFavorite={onToggleFavorite}
          onPlaySample={onPlaySample}
          compactMobile
        />
      </ModalSheet>
    </div>
  );
};

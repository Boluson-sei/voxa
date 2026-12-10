import React from "react";
import { GenerationProgress, GenerationReceipt, VoicePersona } from "../types/voxa";
import { formatBytes, formatDuration } from "../utils/audio";

interface ReceiptCardProps {
  progress: GenerationProgress;
  receipt: GenerationReceipt | null;
  selectedVoice: VoicePersona;
  charCount: number;
  onCancel: () => void;
}

export const ReceiptCard: React.FC<ReceiptCardProps> = ({
  progress,
  receipt,
  selectedVoice,
  charCount,
  onCancel,
}) => {
  const isBusy = progress.status === "generating" || progress.status === "retrying";

  if (!isBusy && !receipt && progress.status === "idle") {
    return null;
  }

  const rows: Array<{ label: string; value: string; masked?: boolean }> = [
    {
      label: "Voice",
      value: receipt ? receipt.voiceName : selectedVoice.name,
    },
    {
      label: "Persona style",
      value: receipt ? receipt.personaStyle : selectedVoice.style,
    },
    {
      label: "Characters",
      value: receipt
        ? receipt.characters.toLocaleString()
        : charCount.toLocaleString(),
    },
    {
      label: "Chunks",
      value: isBusy
        ? `${progress.completedChunks} / ${progress.totalChunks || "•"}`
        : receipt
        ? receipt.mode === "browser-fallback"
          ? "Browser stream"
          : `${receipt.chunksCompleted} / ${receipt.chunksTotal}`
        : "••••••",
      masked: isBusy && progress.totalChunks === 0,
    },
    {
      label: "Duration",
      value: isBusy
        ? "••••••"
        : receipt
        ? formatDuration(receipt.durationSeconds)
        : "••••••",
      masked: isBusy,
    },
    {
      label: "File size",
      value: isBusy
        ? "••••••"
        : receipt
        ? receipt.mode === "browser-fallback"
          ? "N/A (basic)"
          : formatBytes(receipt.fileSizeBytes)
        : "••••••",
      masked: isBusy,
    },
    {
      label: "Generated at",
      value: isBusy ? "••••••" : receipt ? receipt.generatedAt : "••••••",
      masked: isBusy,
    },
  ];

  return (
    <div className="border-t border-[var(--border)] bg-[var(--panel)] p-4">
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
        <div>
          <h3 className="text-xs font-semibold text-[var(--muted)]">
            Execution receipt
          </h3>
          {progress.statusMessage && (
            <p
              aria-live="polite"
              className={`mt-1 text-xs ${
                progress.status === "error"
                  ? "text-[var(--danger)]"
                  : progress.status === "retrying" || progress.status === "cancelled"
                  ? "text-[var(--warning)]"
                  : "text-[var(--text)]"
              }`}
            >
              {progress.statusMessage}
            </p>
          )}
        </div>

        {isBusy && (
          <button
            type="button"
            onClick={onCancel}
            className="h-9 rounded-[8px] border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)] whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
        )}
      </div>

      {isBusy && (
        <div className="py-3 border-b border-[var(--border)]">
          <div className="flex items-center justify-between font-mono text-xs text-[var(--muted)] mb-1.5">
            <span>{progress.statusMessage}</span>
            <span className="text-[var(--signal)]">{progress.percent}%</span>
          </div>
          <div className="h-1 w-full overflow-hidden bg-[var(--panel-2)]">
            <div
              className="h-full bg-[var(--signal)] transition-all duration-200"
              style={{ width: `${Math.max(4, progress.percent)}%` }}
            />
          </div>
        </div>
      )}

      <dl className="divide-y divide-[var(--border)] font-mono text-xs">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-baseline justify-between gap-4 py-2"
          >
            <dt className="shrink-0 text-[var(--muted)]">{row.label}</dt>
            <dd
              className={`text-right truncate ${
                row.masked
                  ? "voxa-shimmer rounded-[4px] px-1.5 text-[var(--muted)] tracking-widest"
                  : "text-[var(--text)]"
              }`}
              title={row.value}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
};

import { Clock, FileUp, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import React, { useState } from "react";
import { HistoryItem } from "../types/voxa";
import { formatDuration } from "../utils/audio";
import { ModalSheet } from "./Overlays";

interface HistoryTabProps {
  items: HistoryItem[];
  onLoadText: (item: HistoryItem) => void;
  onRegenerate: (item: HistoryItem) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

export const HistoryTab: React.FC<HistoryTabProps> = ({
  items,
  onLoadText,
  onRegenerate,
  onDelete,
  onClearAll,
}) => {
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  return (
    <div className="divide-y divide-[var(--border)]">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--panel-2)] px-4 py-3">
        <div className="flex items-start gap-2.5 text-xs text-[var(--muted)]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--signal)] mt-0.5" />
          <span>
            Your text is sent to Google&apos;s Gemini API to create the audio. Voxa does not keep it on any server. Only your last 20 entries are saved locally in this browser.
          </span>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--panel)] px-3 text-xs font-medium text-[var(--danger)] transition-colors hover:border-[var(--danger)] whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear all history
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="py-16 px-6 text-center bg-[var(--panel)]">
          <Clock className="mx-auto h-7 w-7 text-[var(--muted)]" />
          <h3 className="mt-3 text-sm font-semibold text-[var(--text)]">
            No generations saved yet
          </h3>
          <p className="mt-1 text-xs text-[var(--muted)] max-w-md mx-auto">
            Generate speech in the Text to voice tab to keep quick access to your scripts, voice settings, and character counts here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border)] bg-[var(--panel)]">
          {items.map((item) => {
            const dateStr = new Date(item.createdAt).toLocaleString([], {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            });

            return (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-4 py-3.5 hover:bg-[var(--panel-2)]/60 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-[var(--muted)]">
                    <span className="font-sans font-semibold text-[var(--text)]">
                      {item.voiceName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{dateStr}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.characters.toLocaleString()} chars</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(item.durationSeconds)}</span>
                  </div>
                  <p className="text-sm text-[var(--text)] line-clamp-2">
                    {item.textPreview}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onLoadText(item)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--signal)] transition-colors whitespace-nowrap"
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    Load text
                  </button>
                  <button
                    type="button"
                    onClick={() => onRegenerate(item)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-ink)] hover:opacity-90 transition-opacity whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Regenerate
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    aria-label={`Delete history item from ${dateStr}`}
                    className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--border)] bg-[var(--panel-2)] text-[var(--muted)] hover:border-[var(--danger)] hover:text-[var(--danger)] transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ModalSheet
        open={confirmClearOpen}
        title="Clear all history?"
        onClose={() => setConfirmClearOpen(false)}
      >
        <p className="text-sm text-[var(--muted)] leading-relaxed">
          This removes all {items.length} saved scripts from this browser&apos;s local storage. This action cannot be undone.
        </p>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmClearOpen(false)}
            className="h-10 rounded-[8px] border border-[var(--border)] bg-[var(--panel-2)] px-4 text-xs font-medium text-[var(--text)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onClearAll();
              setConfirmClearOpen(false);
            }}
            className="h-10 rounded-[8px] bg-[var(--danger)] px-4 text-xs font-semibold text-white"
          >
            Clear history
          </button>
        </div>
      </ModalSheet>
    </div>
  );
};

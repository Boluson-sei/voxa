import { AlertCircle, AlertTriangle, Info, X } from "lucide-react";
import React, { useEffect } from "react";
import { LANGUAGE_OPTIONS, VOICE_PERSONAS } from "../constants/voices";
import { ThemePreference, ToastItem, VoxaSettings } from "../types/voxa";

export const ToastContainer: React.FC<{
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2 pointer-events-none"
    >
      {toasts.map((t) => {
        const Icon =
          t.type === "error"
            ? AlertCircle
            : t.type === "warning"
            ? AlertTriangle
            : Info;
        const iconColor =
          t.type === "error"
            ? "text-[var(--danger)]"
            : t.type === "warning"
            ? "text-[var(--warning)]"
            : "text-[var(--signal)]";

        return (
          <div
            key={t.id}
            role="status"
            className="pointer-events-auto flex items-start gap-2.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--panel)] px-3.5 py-3 shadow-lg"
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
            <p className="text-xs leading-relaxed text-[var(--text)] flex-1">
              {t.message}
            </p>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--muted)] hover:text-[var(--text)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export const ModalSheet: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  bottomSheetOnMobile?: boolean;
  children: React.ReactNode;
}> = ({ open, title, onClose, bottomSheetOnMobile = false, children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className={`fixed inset-0 z-50 flex ${
        bottomSheetOnMobile
          ? "items-end sm:items-center justify-center"
          : "items-center justify-center p-4"
      }`}
    >
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 w-full border border-[var(--border-strong)] bg-[var(--panel)] ${
          bottomSheetOnMobile
            ? "rounded-t-[14px] sm:rounded-[10px] sm:max-w-lg max-h-[85vh] overflow-hidden"
            : "rounded-[10px] max-w-md p-5"
        }`}
      >
        <div
          className={`flex items-center justify-between gap-3 border-b border-[var(--border)] ${
            bottomSheetOnMobile ? "px-4 py-3" : "pb-3 mb-4"
          }`}
        >
          <h2 className="text-sm font-semibold text-[var(--text)]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--muted)] hover:bg-[var(--panel-2)] hover:text-[var(--text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const SettingsPopover: React.FC<{
  open: boolean;
  settings: VoxaSettings;
  onUpdate: (patch: Partial<VoxaSettings>) => void;
  onClose: () => void;
}> = ({ open, settings, onUpdate, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, open]);

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-40"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-label="Studio settings"
        className="absolute right-0 top-12 z-50 w-80 rounded-[10px] border border-[var(--border-strong)] bg-[var(--panel)] p-4 shadow-xl"
      >
        <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-[var(--border)]">
          <span className="text-xs font-semibold text-[var(--text)]">
            Studio defaults
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--muted)] hover:text-[var(--text)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="space-y-3.5 text-xs">
          <div>
            <label
              htmlFor="settings-default-voice"
              className="block mb-1.5 text-[var(--muted)]"
            >
              Default voice
            </label>
            <select
              id="settings-default-voice"
              value={settings.defaultVoiceId}
              onChange={(e) => onUpdate({ defaultVoiceId: e.target.value })}
              className="h-9 w-full rounded-[8px] border border-[var(--border)] bg-[var(--panel-2)] px-2.5 text-xs text-[var(--text)]"
            >
              {VOICE_PERSONAS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.category})
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="settings-default-speed"
                className="text-[var(--muted)]"
              >
                Default speed
              </label>
              <span className="font-mono text-[var(--text)]">
                {settings.defaultSpeed.toFixed(2)}x
              </span>
            </div>
            <input
              id="settings-default-speed"
              type="range"
              min={0.75}
              max={1.5}
              step={0.05}
              value={settings.defaultSpeed}
              onChange={(e) =>
                onUpdate({ defaultSpeed: Number(e.target.value) })
              }
              className="voxa-range w-full"
            />
          </div>

          <div>
            <label
              htmlFor="settings-default-lang"
              className="block mb-1.5 text-[var(--muted)]"
            >
              Default language
            </label>
            <select
              id="settings-default-lang"
              value={settings.defaultLanguage}
              onChange={(e) => onUpdate({ defaultLanguage: e.target.value })}
              className="h-9 w-full rounded-[8px] border border-[var(--border)] bg-[var(--panel-2)] px-2.5 text-xs text-[var(--text)]"
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block mb-1.5 text-[var(--muted)]">Theme</span>
            <div className="grid grid-cols-3 gap-1 rounded-[8px] border border-[var(--border)] bg-[var(--panel-2)] p-1">
              {(["dark", "light", "system"] as ThemePreference[]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onUpdate({ theme: opt })}
                  className={`h-7 rounded-[6px] capitalize text-xs font-medium transition-colors ${
                    settings.theme === opt
                      ? "bg-[var(--accent)] text-[var(--accent-ink)] font-semibold"
                      : "text-[var(--muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

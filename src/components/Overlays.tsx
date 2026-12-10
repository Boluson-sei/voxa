import { AlertCircle, AlertTriangle, ExternalLink, Info, Loader2, X } from "lucide-react";
import React, { useEffect } from "react";
import { LANGUAGE_OPTIONS, VOICE_PERSONAS } from "../constants/voices";
import { ThemePreference, ToastItem, VoxaSettings } from "../types/voxa";

export const GoogleLogoIcon: React.FC<{ className?: string }> = ({ className = "h-4 w-4" }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#EA4335"
      d="M12 10.2v3.9h5.45c-.24 1.25-.96 2.31-2.04 3.02l3.3 2.56c1.92-1.77 3.03-4.38 3.03-7.48 0-.72-.06-1.41-.19-2.08H12z"
    />
    <path
      fill="#4285F4"
      d="M12 22c2.75 0 5.06-.91 6.74-2.46l-3.3-2.56c-.91.61-2.08.98-3.44.98-2.64 0-4.88-1.78-5.68-4.18H2.91v2.63C4.58 19.72 8.03 22 12 22z"
    />
    <path
      fill="#FBBC05"
      d="M6.32 13.78A5.99 5.99 0 0 1 6 12c0-.62.11-1.22.32-1.78V7.59H2.91A9.99 9.99 0 0 0 2 12c0 1.61.39 3.14 1.07 4.41l3.25-2.63z"
    />
    <path
      fill="#34A853"
      d="M12 6.04c1.5 0 2.84.52 3.9 1.53l2.92-2.92C17.05 2.99 14.74 2 12 2 8.03 2 4.58 4.28 2.91 7.59l3.41 2.63C7.12 7.82 9.36 6.04 12 6.04z"
    />
  </svg>
);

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

export const GmailAuthModal: React.FC<{
  open: boolean;
  signingIn: boolean;
  authError: string | null;
  guestTrialUsed: boolean;
  onSignIn: () => Promise<boolean>;
  onClose: () => void;
}> = ({ open, signingIn, authError, guestTrialUsed, onSignIn, onClose }) => {
  const isEmbedded =
    typeof window !== "undefined" && window.self !== window.top;
  const currentUrl =
    typeof window !== "undefined" ? window.location.href : "#";

  return (
    <ModalSheet
      open={open}
      title="Continue for free with Gmail"
      onClose={onClose}
    >
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-[var(--muted)]">
          {guestTrialUsed ? (
            <>
              You have used your{" "}
              <strong className="text-[var(--text)]">1 free guest session</strong>.
              Sign in with your Gmail account to continue generating voices,
              downloading WAV files, and transcribing audio for free.
            </>
          ) : (
            <>
              Sign in with your Gmail account for unlimited free voice
              generations, WAV downloads, and audio transcriptions.
            </>
          )}
        </p>

        {authError && (
          <div
            role="alert"
            className="rounded-[8px] border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-3 space-y-2"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" />
              <p className="text-xs leading-relaxed text-[var(--text)]">
                {authError}
              </p>
            </div>
            {(isEmbedded ||
              authError.toLowerCase().includes("new tab") ||
              authError.toLowerCase().includes("popup")) && (
              <a
                href={currentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-[var(--border-strong)] bg-[var(--panel)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--signal)] transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5 text-[var(--signal)]" />
                <span>Open Voxa in new tab</span>
              </a>
            )}
          </div>
        )}

        <dl className="divide-y divide-[var(--border)] rounded-[8px] border border-[var(--border)] bg-[var(--panel-2)] px-3.5 font-mono text-xs">
          <div className="flex items-center justify-between py-2">
            <dt className="text-[var(--muted)]">Price after login</dt>
            <dd className="text-[var(--signal)]">Free · $0</dd>
          </div>
          <div className="flex items-center justify-between py-2">
            <dt className="text-[var(--muted)]">Voice roster</dt>
            <dd className="text-[var(--text)]">All 64 personas</dd>
          </div>
          <div className="flex items-center justify-between py-2">
            <dt className="text-[var(--muted)]">Max submission</dt>
            <dd className="text-[var(--text)]">20,000 chars · WAV</dd>
          </div>
        </dl>

        <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="h-10 w-full sm:w-auto rounded-[8px] border border-[var(--border)] bg-[var(--panel-2)] px-4 text-xs font-medium text-[var(--text)]"
          >
            Not now
          </button>
          <button
            type="button"
            disabled={signingIn}
            onClick={async () => {
              const ok = await onSignIn();
              if (ok) onClose();
            }}
            className="inline-flex h-10 w-full sm:w-auto items-center justify-center gap-2 rounded-[8px] bg-[var(--accent)] px-5 text-xs font-semibold text-[var(--accent-ink)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {signingIn ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <GoogleLogoIcon className="h-4 w-4" />
            )}
            <span>
              {signingIn
                ? "Signing in…"
                : authError
                ? "Retry Gmail sign-in"
                : "Sign in with Gmail"}
            </span>
          </button>
        </div>
      </div>
    </ModalSheet>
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

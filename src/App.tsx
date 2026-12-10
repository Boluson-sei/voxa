import { Loader2, Moon, Pause, Play, Settings, Sun } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { HistoryTab } from "./components/HistoryTab";
import { SettingsPopover, ToastContainer } from "./components/Overlays";
import { ShowcaseAndInfo } from "./components/ShowcaseAndInfo";
import { TextToVoiceTab } from "./components/TextToVoiceTab";
import { VoiceToTextTab } from "./components/VoiceToTextTab";
import { VOICE_PERSONAS } from "./constants/voices";
import { useHistory } from "./hooks/useHistory";
import { useSettings } from "./hooks/useSettings";
import { useTTS } from "./hooks/useTTS";
import { HistoryItem, StudioTab, ToastItem, VoicePersona } from "./types/voxa";

const HERO_AUDITION_IDS = ["marcus", "amara", "narrator"];

export default function App() {
  const { settings, updateSettings, toggleThemeQuick, favorites, toggleFavorite } =
    useSettings();
  const { items: historyItems, addHistoryItem, deleteHistoryItem, clearHistory } =
    useHistory();

  const [activeTab, setActiveTab] = useState<StudioTab>("tts");
  const [text, setText] = useState("");
  const [selectedVoiceId, setSelectedVoiceId] = useState(settings.defaultVoiceId);
  const [speed, setSpeed] = useState(settings.defaultSpeed);
  const [language, setLanguage] = useState(settings.defaultLanguage);
  const [styleNotes, setStyleNotes] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isLightTheme, setIsLightTheme] = useState(false);

  useEffect(() => {
    const sync = () => {
      setIsLightTheme(document.documentElement.classList.contains("light"));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, [settings.theme]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (type: "info" | "warning" | "error", message: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 4500);
    },
    [dismissToast]
  );

  const selectedVoice: VoicePersona =
    VOICE_PERSONAS.find((v) => v.id === selectedVoiceId) || VOICE_PERSONAS[0];

  const {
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
  } = useTTS({
    onToast: addToast,
    onSaveHistory: addHistoryItem,
  });

  const handleGenerate = useCallback(() => {
    generate({
      text,
      persona: selectedVoice,
      speed,
      language,
      styleNotes,
    });
  }, [generate, language, selectedVoice, speed, styleNotes, text]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleLoadHistory = (item: HistoryItem, regenerateNow: boolean) => {
    const voice =
      VOICE_PERSONAS.find((v) => v.id === item.voiceId) || selectedVoice;
    setText(item.fullText);
    setSelectedVoiceId(voice.id);
    setSpeed(item.speed || 1);
    setLanguage(item.language || "auto");
    setStyleNotes(item.styleNotes || "");
    setActiveTab("tts");
    scrollToSection("studio");

    if (regenerateNow) {
      generate({
        text: item.fullText,
        persona: voice,
        speed: item.speed || 1,
        language: item.language || "auto",
        styleNotes: item.styleNotes || "",
      });
    } else {
      addToast("info", `Loaded script for ${voice.name}.`);
    }
  };

  const handleSendSttToTts = (transcript: string) => {
    setText(transcript);
    setActiveTab("tts");
    scrollToSection("studio");
    addToast("info", "Transcript loaded into Text to voice.");
  };

  const handleUseShowcaseVoice = (persona: VoicePersona) => {
    setSelectedVoiceId(persona.id);
    setActiveTab("tts");
    scrollToSection("studio");
    addToast("info", `Selected ${persona.name} in studio.`);
  };

  const heroAuditionVoices = HERO_AUDITION_IDS.map((id) =>
    VOICE_PERSONAS.find((v) => v.id === id)
  ).filter((v): v is VoicePersona => Boolean(v));

  return (
    <div className="relative min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Architectural coordinate grid backdrop behind hero */}
      <div
        aria-hidden="true"
        className="voxa-grid-bg pointer-events-none fixed inset-x-0 top-0 h-[440px] opacity-40"
      />

      {/* Sticky Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6">
          {/* Zone 1: Custom geometric monolith mark + single-line wordmark */}
          <a
            href="#"
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[var(--text)] whitespace-nowrap shrink-0"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 22 22"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect
                x="1"
                y="1"
                width="20"
                height="20"
                rx="4"
                stroke="var(--border-strong)"
                strokeWidth="1.25"
              />
              <rect x="5" y="8" width="2.5" height="6" fill="var(--text)" />
              <rect x="9.75" y="5" width="2.5" height="12" fill="var(--signal)" />
              <rect x="14.5" y="7" width="2.5" height="8" fill="var(--text)" />
            </svg>
            <span>Voxa</span>
          </a>

          {/* Zone 2: Clean single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm text-[var(--muted)]"
          >
            <a
              href="#studio"
              className="hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0"
            >
              Studio
            </a>
            <a
              href="#voices"
              className="hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0"
            >
              Voices
            </a>
            <a
              href="#how-it-works"
              className="hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
            <a
              href="#faq"
              className="hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0"
            >
              FAQ
            </a>
          </nav>

          {/* Zone 3: Theme, Settings, and Primary CTA */}
          <div className="relative flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleThemeQuick}
              aria-label={isLightTheme ? "Switch to dark theme" : "Switch to light theme"}
              className="flex h-10 w-10 items-center justify-center rounded-[8px] border border-[var(--border)] bg-[var(--panel)] text-[var(--muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)] transition-colors shrink-0"
            >
              {isLightTheme ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen((o) => !o)}
              aria-label="Open studio settings"
              aria-expanded={settingsOpen}
              className="flex h-10 w-10 items-center justify-center rounded-[8px] border border-[var(--border)] bg-[var(--panel)] text-[var(--muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)] transition-colors shrink-0"
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => scrollToSection("studio")}
              className="inline-flex h-10 items-center justify-center rounded-[8px] bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
            >
              Open studio
            </button>

            <SettingsPopover
              open={settingsOpen}
              settings={settings}
              onUpdate={(patch) => {
                updateSettings(patch);
                if (patch.defaultVoiceId) setSelectedVoiceId(patch.defaultVoiceId);
                if (typeof patch.defaultSpeed === "number") setSpeed(patch.defaultSpeed);
                if (patch.defaultLanguage) setLanguage(patch.defaultLanguage);
              }}
              onClose={() => setSettingsOpen(false)}
            />
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* Asymmetric Editorial Hero + Private Acoustic Spec Ledger */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-12 pb-10 sm:pt-16 sm:pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-between gap-6">
              <div>
                <p className="font-mono text-xs text-[var(--muted)] mb-3">
                  Free · No sign-up · Browser-local history
                </p>
                <h1
                  className="font-display max-w-2xl text-4xl sm:text-5xl font-semibold tracking-[-0.03em] leading-[1.06] text-[var(--text)]"
                  style={{ textWrap: "balance" }}
                >
                  Turn text into voice, and{" "}
                  <span className="text-[var(--signal)] underline decoration-[var(--signal)]/40 decoration-2 underline-offset-4">
                    voice
                  </span>{" "}
                  back into text.
                </h1>

                <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--muted)]">
                  64 voices for men, women, youth, children and elders. Submit up to 20,000 characters at once and export a single continuous WAV file.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => scrollToSection("studio")}
                  className="inline-flex h-11 items-center justify-center rounded-[8px] bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-ink)] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
                >
                  Open studio
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection("voices")}
                  className="inline-flex h-11 items-center justify-center rounded-[8px] border border-[var(--border)] bg-[var(--panel)] px-5 text-sm font-medium text-[var(--text)] transition-colors hover:border-[var(--signal)] whitespace-nowrap shrink-0"
                >
                  Hear the voices
                </button>
              </div>
            </div>

            {/* Right: Architectural Spec Ledger + Quick Audition */}
            <div className="lg:col-span-5 rounded-[10px] border border-[var(--border)] bg-[var(--panel)] flex flex-col justify-between overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--border)] bg-[var(--panel-2)]">
                <span className="font-mono text-xs text-[var(--muted)]">
                  Acoustic specification
                </span>
                <span className="font-mono text-xs text-[var(--signal)]">
                  24 kHz · 16-bit
                </span>
              </div>

              <dl className="divide-y divide-[var(--border)] px-4 font-mono text-xs">
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-[var(--muted)]">Max submission</dt>
                  <dd className="text-[var(--text)]">20,000 chars</dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-[var(--muted)]">Voice roster</dt>
                  <dd className="text-[var(--text)]">64 personas</dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-[var(--muted)]">Chunk stitching</dt>
                  <dd className="text-[var(--text)]">Sequential · 250 ms gap</dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-[var(--muted)]">Server retention</dt>
                  <dd className="text-[var(--muted)] tracking-widest">None ·•••••</dd>
                </div>
              </dl>

              <div className="border-t border-[var(--border)] bg-[var(--panel-2)] px-4 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-[var(--muted)] shrink-0">
                    Quick audition
                  </span>
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {heroAuditionVoices.map((v) => {
                      const isLoading = previewLoadingId === v.id;
                      const isPlaying = previewPlayingId === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => playVoiceSample(v)}
                          disabled={isLoading}
                          className={`inline-flex h-7 items-center gap-1.5 rounded-[6px] border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            isPlaying
                              ? "border-[var(--signal)] bg-[var(--signal)] text-[#08090A]"
                              : "border-[var(--border)] bg-[var(--panel)] text-[var(--text)] hover:border-[var(--signal)]"
                          }`}
                        >
                          {isLoading ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : isPlaying ? (
                            <Pause className="h-3 w-3 fill-current" />
                          ) : (
                            <Play className="h-3 w-3 fill-current" />
                          )}
                          <span>{v.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Studio Execution Desk */}
        <section id="studio" className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--panel)] overflow-hidden">
            {/* Desk Header Rail */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--panel-2)] px-4 py-3">
              <div
                role="tablist"
                aria-label="Voxa studio modes"
                className="inline-flex flex-wrap rounded-[8px] border border-[var(--border)] bg-[var(--panel)] p-1"
              >
                {(
                  [
                    { id: "tts", label: "Text to voice" },
                    { id: "stt", label: "Voice to text" },
                    {
                      id: "history",
                      label:
                        historyItems.length > 0
                          ? `History (${historyItems.length})`
                          : "History",
                    },
                  ] as const
                ).map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveTab(tab.id)}
                      className={`h-8 rounded-[6px] px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? "bg-[var(--accent)] text-[var(--accent-ink)] font-semibold"
                          : "text-[var(--muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="font-mono text-xs text-[var(--muted)] hidden sm:flex items-center gap-2">
                {activeTab === "tts" ? (
                  <>
                    <span>{selectedVoice.name}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedVoice.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--signal)]">WAV 24 kHz</span>
                  </>
                ) : activeTab === "stt" ? (
                  <span>Live dictation & verbatim transcription</span>
                ) : (
                  <span>Browser localStorage · Max 20</span>
                )}
              </div>
            </div>

            {activeTab === "tts" && (
              <TextToVoiceTab
                text={text}
                onTextChange={setText}
                selectedVoice={selectedVoice}
                onSelectVoice={(p) => setSelectedVoiceId(p.id)}
                speed={speed}
                onSpeedChange={setSpeed}
                language={language}
                onLanguageChange={setLanguage}
                styleNotes={styleNotes}
                onStyleNotesChange={setStyleNotes}
                favorites={favorites}
                onToggleFavorite={toggleFavorite}
                progress={progress}
                receipt={receipt}
                previewLoadingId={previewLoadingId}
                previewPlayingId={previewPlayingId}
                browserSpeaking={browserSpeaking}
                onGenerate={handleGenerate}
                onCancel={cancel}
                onPlaySample={playVoiceSample}
                onStopBrowserSpeech={stopBrowserSpeech}
                onReplayBrowserSpeech={() =>
                  receipt &&
                  speakWithBrowserFallback(receipt.text, selectedVoice, speed)
                }
                onToast={addToast}
              />
            )}

            {activeTab === "stt" && (
              <VoiceToTextTab
                onSendToTTS={handleSendSttToTts}
                onToast={addToast}
              />
            )}

            {activeTab === "history" && (
              <HistoryTab
                items={historyItems}
                onLoadText={(item) => handleLoadHistory(item, false)}
                onRegenerate={(item) => handleLoadHistory(item, true)}
                onDelete={deleteHistoryItem}
                onClearAll={clearHistory}
              />
            )}
          </div>
        </section>

        {/* Showcase, Workflow, FAQ, Footer */}
        <ShowcaseAndInfo
          previewLoadingId={previewLoadingId}
          previewPlayingId={previewPlayingId}
          onPlaySample={playVoiceSample}
          onUseInStudio={handleUseShowcaseVoice}
        />
      </main>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

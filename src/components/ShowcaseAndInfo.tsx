import { ChevronDown, Loader2, Pause, Play } from "lucide-react";
import React, { useState } from "react";
import { AVATAR_COLOR_STYLES, VOICE_PERSONAS } from "../constants/voices";
import { VoicePersona } from "../types/voxa";

interface ShowcaseAndInfoProps {
  previewLoadingId: string | null;
  previewPlayingId: string | null;
  onPlaySample: (persona: VoicePersona) => void;
  onUseInStudio: (persona: VoicePersona) => void;
}

const SHOWCASE_IDS = [
  "marcus",
  "amara",
  "oliver",
  "emma",
  "kofi",
  "timmy",
  "grandma-rose",
  "narrator",
  "zuri",
  "professor-hale",
  "ada",
  "robot",
];

const HOW_STEPS = [
  {
    num: "01",
    title: "Write",
    desc: "Type, paste, or upload a .txt script up to 20,000 characters in a single submission.",
    receipt: [
      { k: "Input", v: "18,420 chars" },
      { k: "Est. audio", v: "≈ 20 min" },
    ],
  },
  {
    num: "02",
    title: "Pick a voice",
    desc: "Select from 64 distinct personas spanning men, women, youth, children, elders, and characters.",
    receipt: [
      { k: "Persona", v: "Amara · Women" },
      { k: "Accent", v: "Nigerian English" },
    ],
  },
  {
    num: "03",
    title: "Generate",
    desc: "Long scripts split at paragraph and sentence boundaries and synthesize sequentially with retry safety.",
    receipt: [
      { k: "Chunks", v: "8 / 8 complete" },
      { k: "Gap", v: "250 ms" },
    ],
  },
  {
    num: "04",
    title: "Download",
    desc: "All PCM chunks join inside your browser into one seamless 24 kHz 16-bit WAV file.",
    receipt: [
      { k: "Format", v: "WAV · 24 kHz" },
      { k: "Export", v: "Direct .WAV" },
    ],
  },
];

const FAQ_ITEMS = [
  {
    q: "Is it free?",
    a: "Yes. You get 1 free guest session with no sign-up required, and after that you can sign in with your Gmail account to continue generating voices, downloading WAV files, and transcribing audio for free.",
  },
  {
    q: "Is my text stored?",
    a: "Voxa does not store your full scripts or audio files on our server. Your text is sent to Google's Gemini API solely to generate speech or transcribe audio, and your recent 20-item script history lives in your browser's localStorage.",
  },
  {
    q: "What is the character limit?",
    a: "You can submit up to 20,000 characters at once—roughly 20 minutes of spoken audio. Voxa splits long scripts into ~2,500-character chunks sequentially and joins them into one continuous WAV file.",
  },
  {
    q: "Which languages are supported?",
    a: "You can choose Auto-detect or select from English (US, UK, Nigeria, India, Australia), French, Spanish, German, Portuguese, Italian, Arabic, Hindi, Japanese, Korean, Chinese, Swahili, Yoruba, Igbo, and Hausa.",
  },
  {
    q: "Can I use the audio commercially?",
    a: "Generated audio is AI-generated speech produced via Google's Gemini API. Commercial use is permitted only in accordance with Google's Gemini API Terms of Service and Generative AI Prohibited Use Policy. Never use AI voices to impersonate real people.",
  },
];

export const ShowcaseAndInfo: React.FC<ShowcaseAndInfoProps> = ({
  previewLoadingId,
  previewPlayingId,
  onPlaySample,
  onUseInStudio,
}) => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const featured = SHOWCASE_IDS.map((id) =>
    VOICE_PERSONAS.find((v) => v.id === id)
  ).filter((v): v is VoicePersona => Boolean(v));

  return (
    <>
      {/* Voices Showcase Strip */}
      <section id="voices" className="mx-auto max-w-6xl px-4 sm:px-6 pt-20">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-4 mb-5 border-b border-[var(--border)]">
          <div>
            <p className="font-mono text-xs text-[var(--signal)]">
              Voice roster
            </p>
            <h2 className="font-display mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text)]">
              64 distinct personas, ready to audition
            </h2>
          </div>
          <p className="font-mono text-xs text-[var(--muted)]">
            Men · Women · Youth · Children · Elders · Characters
          </p>
        </div>

        <div className="flex gap-3 overflow-x-auto pb-3 snap-x">
          {featured.map((persona) => {
            const avatar = AVATAR_COLOR_STYLES[persona.avatarColor];
            const isLoading = previewLoadingId === persona.id;
            const isPlaying = previewPlayingId === persona.id;

            return (
              <div
                key={persona.id}
                className="snap-start flex w-64 shrink-0 flex-col justify-between rounded-[10px] border border-[var(--border)] bg-[var(--panel)] p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] font-mono text-xs font-semibold"
                        style={{
                          backgroundColor: avatar.bg,
                          color: avatar.text,
                          boxShadow: `inset 0 0 0 1px ${avatar.ring}`,
                        }}
                        aria-hidden="true"
                      >
                        {persona.name.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-[var(--text)]">
                          {persona.name}
                        </div>
                        <div className="text-xs text-[var(--muted)]">
                          {persona.category} · {persona.gender}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onPlaySample(persona)}
                      disabled={isLoading}
                      aria-label={
                        isPlaying
                          ? `Stop sample for ${persona.name}`
                          : `Play sample for ${persona.name}`
                      }
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border transition-colors ${
                        isPlaying
                          ? "border-[var(--signal)] bg-[var(--signal)] text-[#08090A]"
                          : "border-[var(--border)] bg-[var(--panel-2)] text-[var(--text)] hover:border-[var(--signal)]"
                      }`}
                    >
                      {isLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : isPlaying ? (
                        <Pause className="h-3.5 w-3.5 fill-current" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                      )}
                    </button>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-[var(--muted)] line-clamp-2">
                    {persona.style}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onUseInStudio(persona)}
                  className="mt-4 h-9 w-full rounded-[6px] border border-[var(--border)] bg-[var(--panel-2)] text-xs font-medium text-[var(--text)] hover:border-[var(--signal)] transition-colors"
                >
                  Load in desk
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* How it works — unified architectural specification matrix */}
      <section id="how-it-works" className="mx-auto max-w-6xl px-4 sm:px-6 pt-20">
        <div className="mb-6">
          <p className="font-mono text-xs text-[var(--signal)]">
            Workflow
          </p>
          <h2 className="font-display mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text)]">
            Built for long-form scripts, step by step
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 rounded-[10px] border border-[var(--border)] bg-[var(--panel)] divide-y sm:divide-y-0 sm:divide-x divide-[var(--border)] overflow-hidden">
          {HOW_STEPS.map((step) => (
            <div
              key={step.num}
              className="flex flex-col justify-between p-5"
            >
              <div>
                <span className="font-mono text-xs text-[var(--signal)]">
                  {step.num}
                </span>
                <h3 className="font-display mt-2 text-base font-semibold text-[var(--text)]">
                  {step.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">
                  {step.desc}
                </p>
              </div>

              <dl className="mt-6 divide-y divide-[var(--border)] border-t border-[var(--border)] pt-2 font-mono text-[11px]">
                {step.receipt.map((row) => (
                  <div
                    key={row.k}
                    className="flex items-center justify-between gap-2 py-1.5"
                  >
                    <dt className="text-[var(--muted)]">{row.k}</dt>
                    <dd className="text-[var(--text)]">{row.v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ Accordion */}
      <section id="faq" className="mx-auto max-w-6xl px-4 sm:px-6 pt-20 pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-4">
            <p className="font-mono text-xs text-[var(--signal)]">
              Documentation
            </p>
            <h2 className="font-display mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text)]">
              Frequently asked questions
            </h2>
            <p className="mt-2 text-sm text-[var(--muted)] leading-relaxed">
              Clear answers on pricing, privacy, chunk limits, languages, and usage terms.
            </p>
          </div>

          <div className="lg:col-span-8 divide-y divide-[var(--border)] rounded-[10px] border border-[var(--border)] bg-[var(--panel)] overflow-hidden">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-[var(--panel-2)]"
                  >
                    <span className="text-sm font-medium text-[var(--text)]">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform duration-200 ${
                        isOpen ? "rotate-180 text-[var(--signal)]" : ""
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-sm leading-relaxed text-[var(--muted)]">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--panel)]">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-4 sm:px-6 py-8">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded-[4px] border border-[var(--signal)]"
                aria-hidden="true"
              >
                <span className="h-2 w-1 bg-[var(--signal)]" />
              </span>
              <span className="font-display text-sm font-semibold text-[var(--text)]">
                Voxa
              </span>
            </div>
            <p className="text-xs text-[var(--muted)]">
              AI-generated voices. Do not use to impersonate real people.
            </p>
          </div>

          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-5 text-xs text-[var(--muted)]"
          >
            <a href="#studio" className="hover:text-[var(--text)] transition-colors">
              Studio
            </a>
            <a href="#voices" className="hover:text-[var(--text)] transition-colors">
              Voices
            </a>
            <a href="#how-it-works" className="hover:text-[var(--text)] transition-colors">
              Workflow
            </a>
            <a href="#faq" className="hover:text-[var(--text)] transition-colors">
              FAQ
            </a>
          </nav>
        </div>
      </footer>
    </>
  );
};

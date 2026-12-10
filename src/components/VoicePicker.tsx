import { Loader2, Pause, Play, Search, Star } from "lucide-react";
import React, { useMemo, useState } from "react";
import { AVATAR_COLOR_STYLES, VOICE_PERSONAS } from "../constants/voices";
import { VoiceCategory, VoicePersona } from "../types/voxa";

export type VoiceFilter =
  | "All"
  | "Male"
  | "Female"
  | VoiceCategory
  | "Favorites";

const FILTER_OPTIONS: VoiceFilter[] = [
  "All",
  "Male",
  "Female",
  "Youth",
  "Children",
  "Elders",
  "Characters",
  "Favorites",
];

interface VoicePickerProps {
  selectedVoiceId: string;
  favorites: string[];
  previewLoadingId: string | null;
  previewPlayingId: string | null;
  onSelectVoice: (persona: VoicePersona) => void;
  onToggleFavorite: (voiceId: string) => void;
  onPlaySample: (persona: VoicePersona) => void;
  compactMobile?: boolean;
}

export const VoicePicker: React.FC<VoicePickerProps> = ({
  selectedVoiceId,
  favorites,
  previewLoadingId,
  previewPlayingId,
  onSelectVoice,
  onToggleFavorite,
  onPlaySample,
  compactMobile = false,
}) => {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<VoiceFilter>("All");

  const filteredVoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return VOICE_PERSONAS.filter((v) => {
      if (filter === "Male" && v.gender !== "Male") return false;
      if (filter === "Female" && v.gender !== "Female") return false;
      if (filter === "Favorites" && !favorites.includes(v.id)) return false;
      if (
        filter !== "All" &&
        filter !== "Male" &&
        filter !== "Female" &&
        filter !== "Favorites" &&
        v.category !== filter
      ) {
        return false;
      }

      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.style.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q)
      );
    });
  }, [favorites, filter, search]);

  return (
    <div className="flex flex-col h-full">
      {/* Header bar */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border)] bg-[var(--panel)]">
        <span className="text-xs font-semibold text-[var(--muted)]">
          Voice book
        </span>
        <span className="font-mono text-xs text-[var(--muted)]">
          {filteredVoices.length === VOICE_PERSONAS.length
            ? `${VOICE_PERSONAS.length} voices`
            : `${filteredVoices.length} / ${VOICE_PERSONAS.length} voices`}
        </span>
      </div>

      {/* Search + Filter matrix */}
      <div className="p-3 border-b border-[var(--border)] bg-[var(--panel-2)] space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name, accent, or delivery…"
            aria-label="Search voices"
            className="h-10 w-full rounded-[8px] border border-[var(--border)] bg-[var(--panel)] pl-9 pr-3 text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--signal)] focus:outline-none"
          />
        </div>

        <div
          role="group"
          aria-label="Filter voices"
          className="flex flex-wrap gap-1"
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => setFilter(opt)}
                aria-pressed={active}
                className={`h-7 rounded-[6px] px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? "bg-[var(--accent)] text-[var(--accent-ink)] font-semibold"
                    : "border border-[var(--border)] bg-[var(--panel)] text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable 2-column matrix */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 overflow-y-auto bg-[var(--panel)] ${
          compactMobile ? "max-h-[55vh]" : "max-h-[580px]"
        }`}
      >
        {filteredVoices.length === 0 ? (
          <div className="col-span-full rounded-[8px] border border-[var(--border)] bg-[var(--panel-2)] p-6 text-center">
            <p className="text-sm text-[var(--text)]">No matching voices</p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {filter === "Favorites"
                ? "Star any voice card to pin it to Favorites."
                : "Clear your search or choose another category."}
            </p>
          </div>
        ) : (
          filteredVoices.map((persona) => {
            const isSelected = persona.id === selectedVoiceId;
            const isFav = favorites.includes(persona.id);
            const isLoading = previewLoadingId === persona.id;
            const isPlaying = previewPlayingId === persona.id;
            const avatar = AVATAR_COLOR_STYLES[persona.avatarColor];
            const genderSymbol = persona.gender === "Female" ? "♀" : "♂";

            return (
              <div
                key={persona.id}
                onClick={() => onSelectVoice(persona)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectVoice(persona);
                  }
                }}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`Select voice ${persona.name}, ${persona.style}`}
                className={`group flex flex-col justify-between rounded-[8px] border bg-[var(--panel-2)] p-2.5 text-left transition-all cursor-pointer ${
                  isSelected
                    ? "voxa-selected-glow"
                    : "border-[var(--border)] hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] font-mono text-xs font-semibold"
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
                      <div className="flex items-center gap-1">
                        <span className="truncate text-[13px] font-semibold text-[var(--text)]">
                          {persona.name}
                        </span>
                        <span
                          className="text-[11px] text-[var(--muted)] shrink-0"
                          title={persona.gender}
                          aria-hidden="true"
                        >
                          {genderSymbol}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--muted)] truncate">
                        {persona.category} · {persona.gender}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(persona.id);
                      }}
                      aria-label={
                        isFav
                          ? `Remove ${persona.name} from favorites`
                          : `Add ${persona.name} to favorites`
                      }
                      className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--signal)] transition-colors"
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          isFav ? "fill-[var(--signal)] text-[var(--signal)]" : ""
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlaySample(persona);
                      }}
                      disabled={isLoading}
                      aria-label={
                        isPlaying
                          ? `Stop sample for ${persona.name}`
                          : `Play sample for ${persona.name}`
                      }
                      className={`flex h-7 w-7 items-center justify-center rounded-[6px] border transition-colors ${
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
                        <Play className="h-3 w-3 fill-current ml-0.5" />
                      )}
                    </button>
                  </div>
                </div>

                <p className="mt-2 line-clamp-1 text-[11px] text-[var(--muted)]">
                  {persona.style}
                </p>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

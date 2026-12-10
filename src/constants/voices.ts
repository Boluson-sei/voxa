import { AvatarColorToken, LanguageOption, VoicePersona } from "../types/voxa";

export const MAX_TEXT_LENGTH = 20_000;
export const CHUNK_CHAR_LIMIT = 4_000;
export const SAMPLE_PREVIEW_MAX_HISTORY = 20;

const AVATAR_PALETTE: AvatarColorToken[] = [
  "ice",
  "violet",
  "amber",
  "coral",
  "teal",
  "rose",
];

export const AVATAR_COLOR_STYLES: Record<
  AvatarColorToken,
  { bg: string; text: string; ring: string }
> = {
  ice: {
    bg: "rgba(155, 168, 184, 0.14)",
    text: "#B8C4D4",
    ring: "rgba(155, 168, 184, 0.32)",
  },
  violet: {
    bg: "rgba(196, 176, 106, 0.15)",
    text: "#D9C782",
    ring: "rgba(196, 176, 106, 0.32)",
  },
  amber: {
    bg: "rgba(226, 168, 87, 0.16)",
    text: "#E2A857",
    ring: "rgba(226, 168, 87, 0.36)",
  },
  coral: {
    bg: "rgba(217, 127, 84, 0.16)",
    text: "#E59872",
    ring: "rgba(217, 127, 84, 0.34)",
  },
  teal: {
    bg: "rgba(234, 230, 223, 0.10)",
    text: "#DED9CE",
    ring: "rgba(234, 230, 223, 0.25)",
  },
  rose: {
    bg: "rgba(212, 122, 139, 0.16)",
    text: "#E092A1",
    ring: "rgba(212, 122, 139, 0.32)",
  },
};

function colorForIndex(index: number): AvatarColorToken {
  return AVATAR_PALETTE[index % AVATAR_PALETTE.length];
}

const RAW_PERSONAS: Array<Omit<VoicePersona, "id" | "avatarColor">> = [
  // MEN (12)
  { name: "Marcus", category: "Men", gender: "Male", baseVoice: "Charon", style: "a deep, calm, reassuring baritone" },
  { name: "Daniel", category: "Men", gender: "Male", baseVoice: "Orus", style: "a firm, confident, professional man" },
  { name: "James", category: "Men", gender: "Male", baseVoice: "Algenib", style: "a warm, slightly gravelly storyteller" },
  { name: "Oliver", category: "Men", gender: "Male", baseVoice: "Puck", style: "an upbeat, friendly young British man" },
  { name: "Samuel", category: "Men", gender: "Male", baseVoice: "Iapetus", style: "a clear, easy-going man" },
  { name: "Victor", category: "Men", gender: "Male", baseVoice: "Rasalgethi", style: "an informative, authoritative presenter" },
  { name: "Henry", category: "Men", gender: "Male", baseVoice: "Alnilam", style: "a steady, trustworthy news reader" },
  { name: "Isaac", category: "Men", gender: "Male", baseVoice: "Schedar", style: "a relaxed, even-toned man" },
  { name: "Leo", category: "Men", gender: "Male", baseVoice: "Achird", style: "a friendly, approachable man" },
  { name: "Adrian", category: "Men", gender: "Male", baseVoice: "Algieba", style: "a smooth, polished man" },
  { name: "Ethan", category: "Men", gender: "Male", baseVoice: "Zubenelgenubi", style: "a casual, conversational man" },
  { name: "Kwame", category: "Men", gender: "Male", baseVoice: "Sadaltager", style: "a knowledgeable, warm man with a West African English accent" },

  // WOMEN (12)
  { name: "Emma", category: "Women", gender: "Female", baseVoice: "Kore", style: "a firm, clear, professional woman" },
  { name: "Sophia", category: "Women", gender: "Female", baseVoice: "Zephyr", style: "a bright, energetic woman" },
  { name: "Grace", category: "Women", gender: "Female", baseVoice: "Leda", style: "a youthful, composed woman" },
  { name: "Amara", category: "Women", gender: "Female", baseVoice: "Aoede", style: "a breezy, natural woman with a Nigerian English accent" },
  { name: "Chloe", category: "Women", gender: "Female", baseVoice: "Callirrhoe", style: "an easy-going, friendly woman" },
  { name: "Nora", category: "Women", gender: "Female", baseVoice: "Autonoe", style: "a bright, warm woman" },
  { name: "Isabel", category: "Women", gender: "Female", baseVoice: "Despina", style: "a smooth, polished woman" },
  { name: "Zainab", category: "Women", gender: "Female", baseVoice: "Erinome", style: "a clear, educational teacher" },
  { name: "Hannah", category: "Women", gender: "Female", baseVoice: "Laomedeia", style: "an upbeat, lively woman" },
  { name: "Layla", category: "Women", gender: "Female", baseVoice: "Achernar", style: "a soft, gentle woman" },
  { name: "Maya", category: "Women", gender: "Female", baseVoice: "Vindemiatrix", style: "a gentle, calm woman" },
  { name: "Clara", category: "Women", gender: "Female", baseVoice: "Sulafat", style: "a warm, persuasive woman" },

  // YOUTH (12)
  { name: "Jayden", category: "Youth", gender: "Male", baseVoice: "Fenrir", style: "an excitable teenage boy" },
  { name: "Kofi", category: "Youth", gender: "Male", baseVoice: "Puck", style: "a cheerful young man in his early twenties with a Ghanaian accent" },
  { name: "Mason", category: "Youth", gender: "Male", baseVoice: "Enceladus", style: "a breathy, laid-back teenage boy" },
  { name: "Tyler", category: "Youth", gender: "Male", baseVoice: "Umbriel", style: "an easy-going young man" },
  { name: "Dante", category: "Youth", gender: "Male", baseVoice: "Algenib", style: "a confident young man in his twenties" },
  { name: "Ravi", category: "Youth", gender: "Male", baseVoice: "Iapetus", style: "a curious, friendly young man with an Indian English accent" },
  { name: "Ava", category: "Youth", gender: "Female", baseVoice: "Zephyr", style: "a lively teenage girl" },
  { name: "Zuri", category: "Youth", gender: "Female", baseVoice: "Aoede", style: "a bubbly young woman in her early twenties" },
  { name: "Lily", category: "Youth", gender: "Female", baseVoice: "Leda", style: "a sweet, youthful teenage girl" },
  { name: "Tara", category: "Youth", gender: "Female", baseVoice: "Callirrhoe", style: "a relaxed young woman" },
  { name: "Mia", category: "Youth", gender: "Female", baseVoice: "Autonoe", style: "a cheerful, curious teenage girl" },
  { name: "Ife", category: "Youth", gender: "Female", baseVoice: "Kore", style: "a confident young Nigerian woman" },

  // CHILDREN (12)
  { name: "Timmy", category: "Children", gender: "Male", baseVoice: "Puck", style: "a playful young boy around 7 years old, high-pitched and excited" },
  { name: "Obi", category: "Children", gender: "Male", baseVoice: "Fenrir", style: "an energetic 8-year-old boy" },
  { name: "Sammy", category: "Children", gender: "Male", baseVoice: "Umbriel", style: "a shy, gentle 6-year-old boy" },
  { name: "Benji", category: "Children", gender: "Male", baseVoice: "Achird", style: "a cheerful 9-year-old boy" },
  { name: "Max", category: "Children", gender: "Male", baseVoice: "Algenib", style: "a curious 10-year-old boy" },
  { name: "Tobi", category: "Children", gender: "Male", baseVoice: "Orus", style: "a polite, bright 8-year-old Nigerian boy" },
  { name: "Lucy", category: "Children", gender: "Female", baseVoice: "Leda", style: "a sweet little girl around 6 years old, high-pitched" },
  { name: "Ada", category: "Children", gender: "Female", baseVoice: "Zephyr", style: "a bright, talkative 8-year-old girl" },
  { name: "Daisy", category: "Children", gender: "Female", baseVoice: "Aoede", style: "a giggly 7-year-old girl" },
  { name: "Nia", category: "Children", gender: "Female", baseVoice: "Autonoe", style: "a gentle, thoughtful 9-year-old girl" },
  { name: "Rosie", category: "Children", gender: "Female", baseVoice: "Callirrhoe", style: "a cheerful 10-year-old girl" },
  { name: "Tolu", category: "Children", gender: "Female", baseVoice: "Kore", style: "a confident 9-year-old Nigerian girl" },

  // ELDERS (8)
  { name: "Grandpa Joe", category: "Elders", gender: "Male", baseVoice: "Charon", style: "a very old, slow, kind grandfather" },
  { name: "Mr. Okafor", category: "Elders", gender: "Male", baseVoice: "Gacrux", style: "a dignified elderly man, slow and wise" },
  { name: "Professor Hale", category: "Elders", gender: "Male", baseVoice: "Rasalgethi", style: "an elderly professor, thoughtful and precise" },
  { name: "Old Sam", category: "Elders", gender: "Male", baseVoice: "Algieba", style: "a rough, weathered old man" },
  { name: "Grandma Rose", category: "Elders", gender: "Female", baseVoice: "Gacrux", style: "a warm, slow, loving grandmother" },
  { name: "Mama Ngozi", category: "Elders", gender: "Female", baseVoice: "Sulafat", style: "an elderly Nigerian mother, warm and wise" },
  { name: "Mrs. Bell", category: "Elders", gender: "Female", baseVoice: "Vindemiatrix", style: "a gentle, elderly woman" },
  { name: "Aunt Edith", category: "Elders", gender: "Female", baseVoice: "Despina", style: "a kind, chatty older woman" },

  // CHARACTERS (8)
  { name: "Robot", category: "Characters", gender: "Male", baseVoice: "Orus", style: "a flat, monotone robot with precise, mechanical delivery" },
  { name: "Giant", category: "Characters", gender: "Male", baseVoice: "Charon", style: "a huge, booming, slow giant" },
  { name: "Narrator", category: "Characters", gender: "Male", baseVoice: "Schedar", style: "a cinematic audiobook narrator" },
  { name: "Announcer", category: "Characters", gender: "Male", baseVoice: "Puck", style: "an energetic radio and sports announcer" },
  { name: "Fairy", category: "Characters", gender: "Female", baseVoice: "Zephyr", style: "a tiny, sparkling fairy, light and airy" },
  { name: "Storyteller", category: "Characters", gender: "Female", baseVoice: "Gacrux", style: "a mysterious bedtime storyteller, soft and slow" },
  { name: "Villain", category: "Characters", gender: "Male", baseVoice: "Fenrir", style: "a smooth, sinister villain, low and menacing" },
  { name: "Pixie", category: "Characters", gender: "Female", baseVoice: "Aoede", style: "a mischievous, quick pixie" },
];

export const VOICE_PERSONAS: VoicePersona[] = RAW_PERSONAS.map((persona, index) => ({
  ...persona,
  id: persona.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
  avatarColor: colorForIndex(index),
}));

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: "auto", label: "Auto-detect", promptName: "the language of the text", sttSupported: false },
  { code: "en-US", label: "English (US)", promptName: "American English", sttSupported: true },
  { code: "en-GB", label: "English (UK)", promptName: "British English", sttSupported: true },
  { code: "en-NG", label: "English (Nigeria)", promptName: "Nigerian English", sttSupported: true },
  { code: "en-IN", label: "English (India)", promptName: "Indian English", sttSupported: true },
  { code: "en-AU", label: "English (Australia)", promptName: "Australian English", sttSupported: true },
  { code: "fr-FR", label: "French", promptName: "French", sttSupported: true },
  { code: "es-ES", label: "Spanish", promptName: "Spanish", sttSupported: true },
  { code: "de-DE", label: "German", promptName: "German", sttSupported: true },
  { code: "pt-BR", label: "Portuguese", promptName: "Portuguese", sttSupported: true },
  { code: "it-IT", label: "Italian", promptName: "Italian", sttSupported: true },
  { code: "ar-SA", label: "Arabic", promptName: "Arabic", sttSupported: true },
  { code: "hi-IN", label: "Hindi", promptName: "Hindi", sttSupported: true },
  { code: "ja-JP", label: "Japanese", promptName: "Japanese", sttSupported: true },
  { code: "ko-KR", label: "Korean", promptName: "Korean", sttSupported: true },
  { code: "zh-CN", label: "Chinese", promptName: "Mandarin Chinese", sttSupported: true },
  { code: "sw-KE", label: "Swahili", promptName: "Swahili", sttSupported: true },
  { code: "yo-NG", label: "Yoruba", promptName: "Yoruba", sttSupported: true },
  { code: "ig-NG", label: "Igbo", promptName: "Igbo", sttSupported: true },
  { code: "ha-NG", label: "Hausa", promptName: "Hausa", sttSupported: true },
];

export const SAMPLE_SCRIPTS: string[] = [
  "Welcome to Voxa. Every word carries rhythm, pace, and intention. Whether you are narrating a long-form documentary, prototyping a podcast episode, or giving life to characters in a story, you can paste up to twenty thousand characters here and listen to it as one seamless recording.",
  "Quarter-end summary: latency across European relays dropped by fourteen percent following the Tuesday routing change, while throughput held steady through peak market open. Next week we will audit cold-start recovery across the secondary nodes and finalize the migration schedule.",
  "Once upon a quiet rainy evening, Maya opened the brass compass her grandfather had left on the study desk. The needle did not point north; instead, it hummed softly and pointed toward the attic stairs.",
];

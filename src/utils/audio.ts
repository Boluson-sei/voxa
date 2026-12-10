import { CHUNK_CHAR_LIMIT, LANGUAGE_OPTIONS } from "../constants/voices";
import { VoicePersona } from "../types/voxa";

export const SAMPLE_RATE = 24_000;
export const CHANNELS = 1;
export const BITS_PER_SAMPLE = 16;

/**
 * Normalizes line breaks and collapses redundant spaces inside paragraphs
 * while keeping paragraph boundaries intact for natural TTS pausing.
 */
export function normalizeTextForTTS(input: string): string {
  return input
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((para) => para.replace(/[ \t\n]+/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Splits normalized text into sequential chunks of at most ~2,500 chars:
 * paragraph boundaries -> sentence boundaries (. ! ? 。！？) -> commas -> words -> mid-word.
 */
export function chunkText(rawText: string, maxChars = CHUNK_CHAR_LIMIT): string[] {
  const normalized = normalizeTextForTTS(rawText);
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const paragraphs = normalized.split(/\n\n+/);
  const chunks: string[] = [];
  let current = "";

  const pushCurrent = () => {
    const trimmed = current.trim();
    if (trimmed) chunks.push(trimmed);
    current = "";
  };

  const appendSegment = (segment: string, separator: string) => {
    const clean = segment.trim();
    if (!clean) return;

    if (!current) {
      if (clean.length <= maxChars) {
        current = clean;
      } else {
        splitOversizedSegment(clean);
      }
      return;
    }

    if (current.length + separator.length + clean.length <= maxChars) {
      current += separator + clean;
    } else {
      pushCurrent();
      if (clean.length <= maxChars) {
        current = clean;
      } else {
        splitOversizedSegment(clean);
      }
    }
  };

  const splitByDelimiters = (text: string, regex: RegExp): string[] => {
    const parts: string[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const end = match.index + match[0].length;
      const slice = text.slice(lastIndex, end).trim();
      if (slice) parts.push(slice);
      lastIndex = end;
    }
    const tail = text.slice(lastIndex).trim();
    if (tail) parts.push(tail);
    return parts;
  };

  const splitOversizedSegment = (segment: string) => {
    // 1. Try sentence boundaries (. ! ? 。！？)
    const sentences = splitByDelimiters(segment, /[.!?。！？]+(?=\s|$)/g);
    if (sentences.length > 1) {
      for (const sentence of sentences) {
        if (sentence.length <= maxChars) {
          appendSegment(sentence, " ");
        } else {
          splitByCommasOrWords(sentence);
        }
      }
      return;
    }
    splitByCommasOrWords(segment);
  };

  const splitByCommasOrWords = (segment: string) => {
    // 2. Try comma / semicolon boundaries
    const clauses = splitByDelimiters(segment, /[,;，；、]+(?=\s|$)/g);
    if (clauses.length > 1) {
      for (const clause of clauses) {
        if (clause.length <= maxChars) {
          appendSegment(clause, " ");
        } else {
          splitByWords(clause);
        }
      }
      return;
    }
    splitByWords(segment);
  };

  const splitByWords = (segment: string) => {
    // 3. Word boundaries, and mid-word only as last resort
    const words = segment.split(/\s+/);
    for (const word of words) {
      if (word.length <= maxChars) {
        appendSegment(word, " ");
      } else {
        pushCurrent();
        for (let i = 0; i < word.length; i += maxChars) {
          chunks.push(word.slice(i, i + maxChars));
        }
      }
    }
  };

  for (const para of paragraphs) {
    appendSegment(para, "\n\n");
  }
  pushCurrent();

  return chunks;
}

/**
 * Decodes base64 audio from Gemini TTS.
 * Handles both complete WAV files (stripping the RIFF header cleanly) and raw PCM bytes.
 */
export function extractPcmFromBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  // Check for RIFF/WAVE header ('R','I','F','F' ... 'W','A','V','E')
  if (
    bytes.length > 44 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45
  ) {
    // Walk subchunks to find 'data' chunk offset reliably
    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const id =
        String.fromCharCode(bytes[offset]) +
        String.fromCharCode(bytes[offset + 1]) +
        String.fromCharCode(bytes[offset + 2]) +
        String.fromCharCode(bytes[offset + 3]);
      const chunkSize =
        bytes[offset + 4] |
        (bytes[offset + 5] << 8) |
        (bytes[offset + 6] << 16) |
        (bytes[offset + 7] << 24);
      if (id === "data") {
        const dataStart = offset + 8;
        const dataEnd =
          chunkSize > 0 && dataStart + chunkSize <= bytes.length
            ? dataStart + chunkSize
            : bytes.length;
        return bytes.slice(dataStart, dataEnd);
      }
      if (chunkSize < 0) break;
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    return bytes.slice(44);
  }

  return bytes;
}

/**
 * Concatenates raw 16-bit LE mono 24kHz PCM chunks with 250ms silence between chunks
 * and wraps the result in a standard 44-byte WAV header.
 */
export function concatenatePcmToWav(
  pcmChunks: Uint8Array[],
  sampleRate = SAMPLE_RATE,
  silenceMs = 250
): { blob: Blob; durationSeconds: number } {
  const bytesPerSample = BITS_PER_SAMPLE / 8;
  const silenceSamples = Math.floor((sampleRate * silenceMs) / 1000);
  const silenceBytes = silenceSamples * CHANNELS * bytesPerSample;

  let totalPcmBytes = 0;
  for (let i = 0; i < pcmChunks.length; i++) {
    totalPcmBytes += pcmChunks[i].byteLength;
    if (i < pcmChunks.length - 1) {
      totalPcmBytes += silenceBytes;
    }
  }

  // Ensure even byte length for 16-bit PCM
  const wavBuffer = new ArrayBuffer(44 + totalPcmBytes);
  const view = new DataView(wavBuffer);
  const out = new Uint8Array(wavBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  const byteRate = sampleRate * CHANNELS * bytesPerSample;
  const blockAlign = CHANNELS * bytesPerSample;

  writeString(0, "RIFF");
  view.setUint32(4, 36 + totalPcmBytes, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true); // PCM format chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, CHANNELS, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, BITS_PER_SAMPLE, true);
  writeString(36, "data");
  view.setUint32(40, totalPcmBytes, true);

  let writeOffset = 44;
  for (let i = 0; i < pcmChunks.length; i++) {
    out.set(pcmChunks[i], writeOffset);
    writeOffset += pcmChunks[i].byteLength;
    if (i < pcmChunks.length - 1) {
      // ArrayBuffer is already zero-initialized for silence
      writeOffset += silenceBytes;
    }
  }

  const durationSeconds = totalPcmBytes / byteRate;
  return {
    blob: new Blob([wavBuffer], { type: "audio/wav" }),
    durationSeconds,
  };
}

export function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

export function computeHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

export function buildStyleInstruction(
  persona: VoicePersona,
  speed: number,
  languageCode: string,
  styleNotes: string
): string {
  const parts: string[] = [
    `Perform in character as ${persona.name}, ${persona.style}`,
  ];

  if (speed <= 0.85) {
    parts.push("spoken at a slow, unhurried pace");
  } else if (speed >= 1.25) {
    parts.push("spoken at a brisk, energetic pace");
  } else if (speed > 1.08) {
    parts.push("spoken slightly faster than normal");
  }

  const lang = LANGUAGE_OPTIONS.find((l) => l.code === languageCode);
  if (lang && lang.code !== "auto") {
    parts.push(`in ${lang.promptName}`);
  }

  if (styleNotes.trim()) {
    parts.push(styleNotes.trim());
  }

  return parts.join(", ");
}

export function estimateSpeechSeconds(charCount: number, speed = 1): number {
  if (charCount <= 0) return 0;
  const baseSeconds = charCount / 15;
  return Math.max(1, Math.round(baseSeconds / Math.max(0.5, speed)));
}

export function formatEstimateLabel(seconds: number): string {
  if (seconds <= 0) return "≈ 0 sec";
  if (seconds < 60) return `≈ ${seconds} sec`;
  const mins = Math.round(seconds / 60);
  return `≈ ${mins} min`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getBrowserSpeechProfile(persona: VoicePersona): {
  pitch: number;
  rate: number;
} {
  if (persona.category === "Children") {
    return { pitch: 1.75, rate: 1.05 };
  }
  if (persona.category === "Elders") {
    return { pitch: 0.72, rate: 0.86 };
  }
  if (persona.category === "Youth") {
    return { pitch: persona.gender === "Female" ? 1.2 : 1.05, rate: 1.05 };
  }
  if (persona.id === "robot") return { pitch: 0.85, rate: 0.95 };
  if (persona.id === "giant") return { pitch: 0.55, rate: 0.78 };
  if (persona.id === "fairy" || persona.id === "pixie") return { pitch: 1.85, rate: 1.12 };
  if (persona.gender === "Female") return { pitch: 1.12, rate: 1.0 };
  return { pitch: 0.9, rate: 0.98 };
}

export function splitIntoSentences(text: string): string[] {
  const normalized = normalizeTextForTTS(text);
  if (!normalized) return [];
  const parts = normalized.match(/[^.!?。！？\n]+[.!?。！？\n]*/g);
  return (parts ?? [normalized]).map((s) => s.trim()).filter(Boolean);
}

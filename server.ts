import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

// Keep model IDs in one place at the top of the file so they are easy to change.
export const TTS_MODEL = "gemini-3.8-flash-lite-tts";
export const STT_MODEL = "gemini-3.5-transcribe";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_STT_BASE64_LENGTH = Math.ceil((20 * 1024 * 1024 * 4) / 3) + 1024; // ~20 MB binary

// Shared Gemini clients (created once at module scope).
function getApiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === "MY_GEMINI_API_KEY") return undefined;
  return key;
}

const apiKey = getApiKey();

const ai = apiKey
  ? new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    })
  : null;

// speechMetadata and speechConfig require v1beta on @google/genai >= 3.0.0.
const ttsAi = apiKey
  ? new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    })
  : null;

function classifyGeminiError(err: unknown): { status: number; code: string; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? "Unknown error");
  const lower = raw.toLowerCase();

  if (
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  ) {
    return {
      status: 429,
      code: "QUOTA_EXCEEDED",
      message: "The free quota is busy. Retrying…",
    };
  }

  if (
    lower.includes("api_key_invalid") ||
    lower.includes("permission_denied") ||
    lower.includes("403") ||
    lower.includes("api key")
  ) {
    return {
      status: 403,
      code: "API_KEY_ERROR",
      message: "Gemini API key is missing or invalid. Check Settings > Secrets.",
    };
  }

  if (lower.includes("safety") || lower.includes("blocked") || lower.includes("prohibited")) {
    return {
      status: 422,
      code: "CONTENT_BLOCKED",
      message: "This input could not be processed due to content safety filters.",
    };
  }

  if (lower.includes("not_found") || lower.includes("404")) {
    return {
      status: 404,
      code: "MODEL_NOT_FOUND",
      message: `Model not available (${TTS_MODEL} / ${STT_MODEL}). Check server model constants.`,
    };
  }

  return {
    status: 500,
    code: "UPSTREAM_ERROR",
    message: "Audio service encountered a temporary error. Please try again.",
  };
}

async function startServer() {
  const app = express();
  app.set("trust proxy", true);

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(getApiKey()),
      ttsModel: TTS_MODEL,
      sttModel: STT_MODEL,
    });
  });

  app.post("/api/tts", express.json({ limit: "1mb" }), async (req, res) => {
    if (!ttsAi) {
      return res.status(503).json({
        error: "NO_API_KEY",
        message: "Gemini API key is not configured.",
      });
    }

    const { text, baseVoice, style } = (req.body ?? {}) as {
      text?: unknown;
      baseVoice?: unknown;
      style?: unknown;
    };

    if (typeof text !== "string" || !text.trim()) {
      return res.status(400).json({
        error: "INVALID_INPUT",
        message: "Text chunk cannot be empty.",
      });
    }

    if (text.length > 5000) {
      return res.status(400).json({
        error: "CHUNK_TOO_LARGE",
        message: "Individual TTS chunk exceeds 5,000 characters.",
      });
    }

    if (typeof baseVoice !== "string" || !baseVoice.trim()) {
      return res.status(400).json({
        error: "INVALID_VOICE",
        message: "A valid voice name is required.",
      });
    }

    const cleanStyle = typeof style === "string" ? style.trim().slice(0, 500) : "";

    let clientAborted = false;
    req.on("close", () => {
      clientAborted = true;
    });

    try {
      const response = await ttsAi.models.generateContent({
        model: TTS_MODEL,
        contents: [
          {
            role: "user",
            parts: [
              {
                text,
                ...(cleanStyle ? { speechMetadata: { style: cleanStyle } } : {}),
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: baseVoice.trim() },
            },
          },
        },
      });

      if (clientAborted) return;

      const candidate = response.candidates?.[0];
      const part = candidate?.content?.parts?.find((p) => p.inlineData?.data);
      const inlineData = part?.inlineData;

      if (!inlineData?.data) {
        if (candidate?.finishReason && String(candidate.finishReason).includes("SAFETY")) {
          return res.status(422).json({
            error: "CONTENT_BLOCKED",
            message: "This text could not be voiced due to content filters.",
          });
        }
        return res.status(502).json({
          error: "EMPTY_AUDIO",
          message: "No audio data was returned for this chunk.",
        });
      }

      return res.json({
        audioBase64: inlineData.data,
        mimeType: inlineData.mimeType || "audio/wav",
      });
    } catch (err) {
      if (clientAborted) return;
      const mapped = classifyGeminiError(err);
      return res.status(mapped.status).json({
        error: mapped.code,
        message: mapped.message,
      });
    }
  });

  app.post("/api/stt", express.json({ limit: "30mb" }), async (req, res) => {
    if (!ai) {
      return res.status(503).json({
        error: "NO_API_KEY",
        message: "Gemini API key is not configured.",
      });
    }

    const { audioBase64, mimeType } = (req.body ?? {}) as {
      audioBase64?: unknown;
      mimeType?: unknown;
    };

    if (typeof audioBase64 !== "string" || !audioBase64.trim()) {
      return res.status(400).json({
        error: "INVALID_AUDIO",
        message: "Audio data is required for transcription.",
      });
    }

    if (audioBase64.length > MAX_STT_BASE64_LENGTH) {
      return res.status(413).json({
        error: "FILE_TOO_LARGE",
        message: "Audio file exceeds the 20 MB limit.",
      });
    }

    const safeMime =
      typeof mimeType === "string" && /^(audio|video)\/[a-zA-Z0-9.+_-]+/.test(mimeType)
        ? mimeType.split(";")[0].trim()
        : "audio/webm";

    try {
      const response = await ai.models.generateContent({
        model: STT_MODEL,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: audioBase64,
              },
            },
            {
              text: "Transcribe this audio verbatim. Keep the original language. Add punctuation and paragraph breaks. Do not summarize. If there are multiple speakers, label them Speaker 1, Speaker 2.",
            },
          ],
        },
      });

      const transcript = (response.text ?? "").trim();
      return res.json({ transcript });
    } catch (err) {
      const mapped = classifyGeminiError(err);
      return res.status(mapped.status).json({
        error: mapped.code,
        message: mapped.message,
      });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build not found");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Voxa server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

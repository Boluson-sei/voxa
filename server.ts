import "dotenv/config";
import crypto from "crypto";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

// Keep model IDs in one place at the top of the file so they are easy to change.
export const TTS_MODEL = "gemini-3.8-flash-lite-tts";
export const TTS_FALLBACK_MODEL = "gemini-3.8-flash-tts";
export const STT_MODEL = "gemini-3.5-transcribe";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_STT_BASE64_LENGTH = Math.ceil((20 * 1024 * 1024 * 4) / 3) + 1024; // ~20 MB binary
const GUEST_TRIAL_COOKIE = "voxa_guest_trial";
const MAX_GUEST_SAMPLE_PREVIEWS = 12;

// Ephemeral fallback signing key when SESSION_SECRET is unset (never hardcoded, not stored in .env.example).
const TRIAL_HMAC_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString("hex");

// Load Firebase projectId for ID token verification (requires zero IAM roles).
function loadFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve(__dirname, "firebase-applet-config.json");
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, "utf8")) as { projectId?: string };
    if (!raw.projectId || raw.projectId === "remixed-project-id") return null;
    return raw.projectId;
  } catch {
    return null;
  }
}

const firebaseProjectId = loadFirebaseProjectId();
const adminAuth = firebaseProjectId
  ? getAuth(
      getApps().length
        ? getApp()
        : initializeApp({ projectId: firebaseProjectId })
    )
  : null;

interface GuestTrialState {
  activeRunId: string | null;
  trialUsed: boolean;
  sampleCount: number;
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function signTrialState(state: GuestTrialState): string {
  const payload = Buffer.from(JSON.stringify(state)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", TRIAL_HMAC_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifyTrialCookie(req: express.Request): GuestTrialState {
  const defaultState: GuestTrialState = {
    activeRunId: null,
    trialUsed: false,
    sampleCount: 0,
  };
  try {
    const cookies = parseCookies(req.headers.cookie);
    const raw = cookies[GUEST_TRIAL_COOKIE];
    if (!raw) return defaultState;
    const dotIdx = raw.indexOf(".");
    if (dotIdx <= 0) return defaultState;
    const payload = raw.slice(0, dotIdx);
    const sig = raw.slice(dotIdx + 1);
    const expectedSig = crypto
      .createHmac("sha256", TRIAL_HMAC_SECRET)
      .update(payload)
      .digest("base64url");

    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return defaultState;
    }

    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as Partial<GuestTrialState>;
    return {
      activeRunId: typeof parsed.activeRunId === "string" ? parsed.activeRunId : null,
      trialUsed: Boolean(parsed.trialUsed),
      sampleCount: typeof parsed.sampleCount === "number" ? parsed.sampleCount : 0,
    };
  } catch {
    return defaultState;
  }
}

function writeTrialCookie(req: express.Request, res: express.Response, state: GuestTrialState) {
  const token = signTrialState(state);
  const isHttps =
    req.secure ||
    req.headers["x-forwarded-proto"] === "https";
  const maxAge = 60 * 60 * 24 * 365; // 1 year
  const attrs = [
    `${GUEST_TRIAL_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${maxAge}`,
    "HttpOnly",
    isHttps ? "SameSite=None; Secure; Partitioned" : "SameSite=Lax",
  ];
  res.setHeader("Set-Cookie", attrs.join("; "));
}

interface VerifiedUser {
  uid: string;
  email: string | null;
}

async function verifyBearerUser(req: express.Request): Promise<VerifiedUser | null> {
  if (!adminAuth) return null;
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.uid) return null;
    return {
      uid: decoded.uid,
      email: decoded.email ?? null,
    };
  } catch {
    return null;
  }
}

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

function parseRetryAfterMs(err: unknown): number {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const jsonRetryMatch = raw.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (jsonRetryMatch) {
    return Math.max(1000, Math.ceil(parseFloat(jsonRetryMatch[1]) * 1000));
  }
  const textRetryMatch = raw.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
  if (textRetryMatch) {
    return Math.max(1000, Math.ceil(parseFloat(textRetryMatch[1]) * 1000));
  }
  return 20_000;
}

function classifyGeminiError(err: unknown): {
  status: number;
  code: string;
  message: string;
  retryAfterSeconds?: number;
} {
  const raw = err instanceof Error ? err.message : String(err ?? "Unknown error");
  const lower = raw.toLowerCase();

  if (
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  ) {
    const retryAfterSeconds = Math.max(2, Math.ceil(parseRetryAfterMs(err) / 1000));
    return {
      status: 429,
      code: "QUOTA_EXCEEDED",
      message: `Free quota is cooling down. Auto-retrying in ${retryAfterSeconds}s…`,
      retryAfterSeconds,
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

const sampleTtsCache = new Map<string, { audioBase64: string; mimeType: string }>();
const MAX_SAMPLE_CACHE_ENTRIES = 160;
const DISK_SAMPLE_CACHE_DIR = "/tmp/voxa-sample-cache";

try {
  fs.mkdirSync(DISK_SAMPLE_CACHE_DIR, { recursive: true });
} catch {
  // Ignore if /tmp is read-only
}

function getCachedSample(cacheKey: string): { audioBase64: string; mimeType: string } | null {
  if (!cacheKey) return null;
  const mem = sampleTtsCache.get(cacheKey);
  if (mem) return mem;
  try {
    const hash = crypto.createHash("sha256").update(cacheKey).digest("hex").slice(0, 24);
    const filePath = path.join(DISK_SAMPLE_CACHE_DIR, `${hash}.json`);
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as {
        audioBase64?: string;
        mimeType?: string;
      };
      if (parsed.audioBase64) {
        const entry = {
          audioBase64: parsed.audioBase64,
          mimeType: parsed.mimeType || "audio/wav",
        };
        sampleTtsCache.set(cacheKey, entry);
        return entry;
      }
    }
  } catch {
    // Ignore disk cache errors
  }
  return null;
}

function setCachedSample(cacheKey: string, payload: { audioBase64: string; mimeType: string }) {
  if (!cacheKey) return;
  if (sampleTtsCache.size >= MAX_SAMPLE_CACHE_ENTRIES) {
    const oldestKey = sampleTtsCache.keys().next().value;
    if (oldestKey) sampleTtsCache.delete(oldestKey);
  }
  sampleTtsCache.set(cacheKey, payload);
  try {
    const hash = crypto.createHash("sha256").update(cacheKey).digest("hex").slice(0, 24);
    const filePath = path.join(DISK_SAMPLE_CACHE_DIR, `${hash}.json`);
    fs.writeFileSync(filePath, JSON.stringify(payload), "utf8");
  } catch {
    // Ignore disk cache write errors
  }
}

const ttsModelCooldownUntil: Record<string, number> = {
  [TTS_MODEL]: 0,
  [TTS_FALLBACK_MODEL]: 0,
};

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callSingleTtsModel(params: {
  model: string;
  text: string;
  voiceName: string;
  style: string;
}) {
  if (!ttsAi) throw new Error("NO_API_KEY");
  const { model, text, voiceName, style } = params;

  const invoke = async (useStyleMetadata: boolean) => {
    const response = await ttsAi.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            {
              text,
              ...(useStyleMetadata && style ? { speechMetadata: { style } } : {}),
            },
          ],
        },
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });
    const candidate = response.candidates?.[0];
    const part = candidate?.content?.parts?.find((p) => p.inlineData?.data);
    const inlineData = part?.inlineData;
    return { candidate, inlineData };
  };

  try {
    const first = await invoke(true);
    if (first.inlineData?.data) return first;
    // Retry once without speechMetadata if model returned empty audio (unless blocked by safety)
    if (
      first.candidate?.finishReason &&
      String(first.candidate.finishReason).includes("SAFETY")
    ) {
      return first;
    }
    if (style) {
      return await invoke(false);
    }
    return first;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? "");
    if (
      style &&
      msg.toLowerCase().includes("invalid_argument") &&
      msg.toLowerCase().includes("speechmetadata")
    ) {
      return await invoke(false);
    }
    throw err;
  }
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

  app.get("/api/trial-status", async (req, res) => {
    const user = await verifyBearerUser(req);
    if (user) {
      return res.json({
        authenticated: true,
        email: user.email,
        trialUsed: false,
        remainingFreeRuns: null,
      });
    }
    const state = verifyTrialCookie(req);
    const used = state.trialUsed || Boolean(state.activeRunId);
    return res.json({
      authenticated: false,
      email: null,
      trialUsed: used,
      remainingFreeRuns: used ? 0 : 1,
    });
  });

  app.post("/api/tts", express.json({ limit: "1mb" }), async (req, res) => {
    if (!ttsAi) {
      return res.status(503).json({
        error: "NO_API_KEY",
        message: "Gemini API key is not configured.",
      });
    }

    const { text, baseVoice, style, runId, isSample, isFinalChunk } = (req.body ?? {}) as {
      text?: unknown;
      baseVoice?: unknown;
      style?: unknown;
      runId?: unknown;
      isSample?: unknown;
      isFinalChunk?: unknown;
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

    const user = await verifyBearerUser(req);
    const sampleRequest = isSample === true && text.length <= 140;
    const cleanRunId =
      typeof runId === "string" && runId.trim() ? runId.trim().slice(0, 64) : "default-run";
    const guestState = verifyTrialCookie(req);

    if (!user) {
      if (sampleRequest) {
        if (guestState.sampleCount >= MAX_GUEST_SAMPLE_PREVIEWS) {
          return res.status(401).json({
            error: "AUTH_REQUIRED",
            message: "Sign in with your Gmail account to keep auditioning and generating voices for free.",
          });
        }
      } else {
        const isSameActiveRun =
          !guestState.trialUsed &&
          guestState.activeRunId !== null &&
          guestState.activeRunId === cleanRunId;
        const canStartFirstRun =
          !guestState.trialUsed && guestState.activeRunId === null;

        if (!canStartFirstRun && !isSameActiveRun) {
          if (!guestState.trialUsed && guestState.activeRunId !== null) {
            writeTrialCookie(req, res, { ...guestState, trialUsed: true });
          }
          return res.status(401).json({
            error: "AUTH_REQUIRED",
            message: "You have used your 1 free guest run. Sign in with Gmail to continue using Voxa for free.",
          });
        }
      }
    }

    const cleanVoice = baseVoice.trim();
    const cleanStyle = typeof style === "string" ? style.trim().slice(0, 500) : "";
    const isShortSample = text.length <= 200;
    const sampleCacheKey = isShortSample
      ? `${TTS_MODEL}|${cleanVoice}|${cleanStyle}|${text}`
      : "";

    const cachedSample = getCachedSample(sampleCacheKey);
    if (cachedSample) {
      if (!user) {
        if (sampleRequest) {
          writeTrialCookie(req, res, {
            ...guestState,
            sampleCount: guestState.sampleCount + 1,
          });
        } else {
          writeTrialCookie(req, res, {
            ...guestState,
            activeRunId: cleanRunId,
            trialUsed: isFinalChunk === true ? true : guestState.trialUsed,
          });
        }
      }
      return res.json(cachedSample);
    }

    let clientAborted = false;
    res.on("close", () => {
      if (!res.writableFinished) {
        clientAborted = true;
      }
    });

    try {
      const models = [TTS_MODEL, TTS_FALLBACK_MODEL];
      const now = Date.now();
      // Prefer whichever model is not currently in cooldown
      const orderedModels = [...models].sort(
        (a, b) => (ttsModelCooldownUntil[a] || 0) - (ttsModelCooldownUntil[b] || 0)
      );

      let lastErr: unknown = null;
      let result: Awaited<ReturnType<typeof callSingleTtsModel>> | null = null;

      // If all models are in cooldown, wait briefly server-side if <= 14s, otherwise return 429 with exact retryAfterSeconds
      const soonestReadyAt = ttsModelCooldownUntil[orderedModels[0]] || 0;
      const waitNeededMs = soonestReadyAt - now;
      if (waitNeededMs > 0) {
        if (waitNeededMs <= 14_000) {
          await sleepMs(waitNeededMs + 250);
          if (clientAborted) return;
        } else {
          const retryAfterSeconds = Math.ceil(waitNeededMs / 1000);
          return res.status(429).json({
            error: "QUOTA_EXCEEDED",
            retryAfterSeconds,
            message: `Free quota is cooling down. Auto-retrying in ${retryAfterSeconds}s…`,
          });
        }
      }

      for (const model of orderedModels) {
        if (clientAborted) return;
        if ((ttsModelCooldownUntil[model] || 0) > Date.now()) {
          continue;
        }
        try {
          result = await callSingleTtsModel({
            model,
            text,
            voiceName: cleanVoice,
            style: cleanStyle,
          });
          ttsModelCooldownUntil[model] = 0;
          break;
        } catch (err) {
          lastErr = err;
          const mapped = classifyGeminiError(err);
          if (mapped.code === "QUOTA_EXCEEDED") {
            const cooldownMs = parseRetryAfterMs(err);
            ttsModelCooldownUntil[model] = Date.now() + cooldownMs;
            continue;
          }
          throw err;
        }
      }

      if (clientAborted) return;

      if (!result) {
        if (lastErr) {
          const mapped = classifyGeminiError(lastErr);
          const nextReady = Math.min(
            ttsModelCooldownUntil[TTS_MODEL] || Date.now() + 15_000,
            ttsModelCooldownUntil[TTS_FALLBACK_MODEL] || Date.now() + 15_000
          );
          const retryAfterSeconds = Math.max(
            2,
            Math.ceil((nextReady - Date.now()) / 1000)
          );
          return res.status(mapped.status).json({
            error: mapped.code,
            retryAfterSeconds: mapped.code === "QUOTA_EXCEEDED" ? retryAfterSeconds : undefined,
            message:
              mapped.code === "QUOTA_EXCEEDED"
                ? `Free quota is cooling down. Auto-retrying in ${retryAfterSeconds}s…`
                : mapped.message,
          });
        }
        return res.status(502).json({
          error: "EMPTY_AUDIO",
          message: "No audio data was returned for this chunk.",
        });
      }

      const { candidate, inlineData } = result;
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

      const payload = {
        audioBase64: inlineData.data,
        mimeType: inlineData.mimeType || "audio/wav",
      };

      if (sampleCacheKey) {
        setCachedSample(sampleCacheKey, payload);
      }

      if (!user) {
        if (sampleRequest) {
          writeTrialCookie(req, res, {
            ...guestState,
            sampleCount: guestState.sampleCount + 1,
          });
        } else {
          writeTrialCookie(req, res, {
            ...guestState,
            activeRunId: cleanRunId,
            trialUsed: isFinalChunk === true ? true : guestState.trialUsed,
          });
        }
      }

      return res.json(payload);
    } catch (err) {
      if (clientAborted) return;
      console.error("[/api/tts] error:", err);
      const mapped = classifyGeminiError(err);
      return res.status(mapped.status).json({
        error: mapped.code,
        retryAfterSeconds: mapped.retryAfterSeconds,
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

    const { audioBase64, mimeType, runId } = (req.body ?? {}) as {
      audioBase64?: unknown;
      mimeType?: unknown;
      runId?: unknown;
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

    const user = await verifyBearerUser(req);
    const guestState = verifyTrialCookie(req);
    if (!user) {
      if (guestState.trialUsed || guestState.activeRunId !== null) {
        return res.status(401).json({
          error: "AUTH_REQUIRED",
          message: "You have used your 1 free guest run. Sign in with Gmail to continue using Voxa for free.",
        });
      }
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

      if (!user) {
        const cleanRunId =
          typeof runId === "string" && runId.trim() ? runId.trim().slice(0, 64) : "stt-run";
        writeTrialCookie(req, res, {
          ...guestState,
          activeRunId: cleanRunId,
          trialUsed: true,
        });
      }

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

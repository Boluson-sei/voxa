import crypto from "crypto";
import fs from "fs";
import type { IncomingMessage, ServerResponse } from "http";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth, type Auth as AdminAuth } from "firebase-admin/auth";

export const TTS_MODEL = "gemini-3.8-flash-lite-tts";
export const TTS_FALLBACK_MODEL = "gemini-3.8-flash-tts";
export const STT_MODEL = "gemini-3.5-transcribe";

const MAX_STT_BASE64_LENGTH = Math.ceil((20 * 1024 * 1024 * 4) / 3) + 1024;
const GUEST_TRIAL_COOKIE = "voxa_guest_trial";
const MAX_GUEST_SAMPLE_PREVIEWS = 12;

export type NodeLikeRequest = IncomingMessage & {
  body?: unknown;
  secure?: boolean;
};

function getBaseDir(): string {
  try {
    if (typeof import.meta !== "undefined" && typeof import.meta.url === "string") {
      return path.dirname(fileURLToPath(import.meta.url));
    }
  } catch {
    // Fall back to process.cwd() in CJS-bundled environments
  }
  return process.cwd();
}

export function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

async function readJsonBody(
  req: NodeLikeRequest,
  maxBytes: number
): Promise<Record<string, unknown>> {
  if (req.body !== undefined) {
    if (typeof req.body === "string") {
      try {
        const parsed = JSON.parse(req.body);
        return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
      } catch {
        return {};
      }
    }
    if (Buffer.isBuffer(req.body)) {
      try {
        const parsed = JSON.parse(req.body.toString("utf8"));
        return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
      } catch {
        return {};
      }
    }
    if (typeof req.body === "object" && req.body !== null) {
      return req.body as Record<string, unknown>;
    }
    return {};
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on("data", (chunk: Buffer | string) => {
      const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      total += buf.length;
      if (total > maxBytes) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });

    req.on("error", (err) => {
      reject(err);
    });
  });
}

let cachedProjectId: string | null | undefined;
function loadFirebaseProjectId(): string | null {
  if (cachedProjectId !== undefined) return cachedProjectId;

  const envId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim();
  if (envId && envId !== "remixed-project-id") {
    cachedProjectId = envId;
    return cachedProjectId;
  }

  const baseDir = getBaseDir();
  const candidates = [
    path.resolve(process.cwd(), "firebase-applet-config.json"),
    path.resolve(baseDir, "..", "firebase-applet-config.json"),
    path.resolve(baseDir, "firebase-applet-config.json"),
  ];

  for (const configPath of candidates) {
    try {
      if (!fs.existsSync(configPath)) continue;
      const raw = JSON.parse(fs.readFileSync(configPath, "utf8")) as {
        projectId?: string;
      };
      if (raw.projectId && raw.projectId !== "remixed-project-id") {
        cachedProjectId = raw.projectId;
        return cachedProjectId;
      }
    } catch {
      // Continue checking candidates
    }
  }
  cachedProjectId = null;
  return null;
}

let cachedAdminAuth: AdminAuth | null | undefined;
function getAdminAuth(): AdminAuth | null {
  if (cachedAdminAuth !== undefined) return cachedAdminAuth;
  const projectId = loadFirebaseProjectId();
  if (!projectId) {
    cachedAdminAuth = null;
    return null;
  }
  try {
    const app = getApps().length ? getApp() : initializeApp({ projectId });
    cachedAdminAuth = getAuth(app);
  } catch (err) {
    console.error("[voxaApi] Failed to initialize Firebase Admin Auth:", err);
    cachedAdminAuth = null;
  }
  return cachedAdminAuth;
}

function getTrialHmacSecret(): string {
  const explicit = process.env.SESSION_SECRET?.trim();
  if (explicit) return explicit;
  const projectId = loadFirebaseProjectId() || "default";
  const seed = `${process.env.GEMINI_API_KEY?.trim() || "voxa"}|${projectId}|voxa-trial-cookie`;
  return crypto.createHash("sha256").update(seed).digest("hex");
}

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
  const secret = getTrialHmacSecret();
  const payload = Buffer.from(JSON.stringify(state)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifyTrialCookie(req: NodeLikeRequest): GuestTrialState {
  const defaultState: GuestTrialState = {
    activeRunId: null,
    trialUsed: false,
    sampleCount: 0,
  };
  try {
    const cookieHeader = Array.isArray(req.headers.cookie)
      ? req.headers.cookie.join("; ")
      : req.headers.cookie;
    const cookies = parseCookies(cookieHeader);
    const raw = cookies[GUEST_TRIAL_COOKIE];
    if (!raw) return defaultState;
    const dotIdx = raw.indexOf(".");
    if (dotIdx <= 0) return defaultState;
    const payload = raw.slice(0, dotIdx);
    const sig = raw.slice(dotIdx + 1);
    const secret = getTrialHmacSecret();
    const expectedSig = crypto
      .createHmac("sha256", secret)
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

function writeTrialCookie(
  req: NodeLikeRequest,
  res: ServerResponse,
  state: GuestTrialState
): void {
  const token = signTrialState(state);
  const protoHeader = req.headers["x-forwarded-proto"];
  const proto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader;
  const isHttps = Boolean(req.secure) || proto === "https";
  const maxAge = 60 * 60 * 24 * 365;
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

async function verifyBearerUser(req: NodeLikeRequest): Promise<VerifiedUser | null> {
  const adminAuth = getAdminAuth();
  if (!adminAuth) return null;
  const rawAuth = req.headers.authorization;
  const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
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

function getApiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === "MY_GEMINI_API_KEY") return undefined;
  return key;
}

let cachedClientsKey: string | undefined;
let cachedAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;

function getGeminiClients(): { ai: GoogleGenAI | null; ttsAi: GoogleGenAI | null } {
  const key = getApiKey();
  if (!key) {
    return { ai: null, ttsAi: null };
  }
  if (cachedClientsKey === key && cachedAi && cachedTtsAi) {
    return { ai: cachedAi, ttsAi: cachedTtsAi };
  }
  cachedClientsKey = key;
  cachedAi = new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  cachedTtsAi = new GoogleGenAI({
    apiKey: key,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  return { ai: cachedAi, ttsAi: cachedTtsAi };
}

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
  return 15_000;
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
    const isDailyLimit =
      lower.includes("perday") ||
      lower.includes("per day") ||
      retryAfterSeconds > 90;

    if (isDailyLimit) {
      return {
        status: 429,
        code: "DAILY_QUOTA_EXCEEDED",
        message:
          "Gemini free-tier daily TTS quota is exhausted. Add a billed key in Settings > Secrets (or Vercel Environment Variables) or try again after daily reset.",
      };
    }

    return {
      status: 429,
      code: "QUOTA_EXCEEDED",
      message: `Gemini TTS rate limit reached. Please wait ${retryAfterSeconds}s and try again.`,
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
      message: "Gemini API key is missing or invalid. Check GEMINI_API_KEY configuration.",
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

function setCachedSample(cacheKey: string, payload: { audioBase64: string; mimeType: string }): void {
  if (!cacheKey) return;
  if (sampleTtsCache.size >= MAX_SAMPLE_CACHE_ENTRIES) {
    const oldestKey = sampleTtsCache.keys().next().value;
    if (oldestKey) sampleTtsCache.delete(oldestKey);
  }
  sampleTtsCache.set(cacheKey, payload);
  try {
    if (!fs.existsSync(DISK_SAMPLE_CACHE_DIR)) {
      fs.mkdirSync(DISK_SAMPLE_CACHE_DIR, { recursive: true });
    }
    const hash = crypto.createHash("sha256").update(cacheKey).digest("hex").slice(0, 24);
    const filePath = path.join(DISK_SAMPLE_CACHE_DIR, `${hash}.json`);
    fs.writeFileSync(filePath, JSON.stringify(payload), "utf8");
  } catch {
    // Ignore disk cache write errors
  }
}

async function callSingleTtsModel(params: {
  ttsAi: GoogleGenAI;
  model: string;
  text: string;
  voiceName: string;
  style: string;
}) {
  const { ttsAi, model, text, voiceName, style } = params;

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

export function handleHealth(req: NodeLikeRequest, res: ServerResponse): void {
  if (req.method && req.method !== "GET") {
    res.setHeader("Allow", "GET");
    sendJson(res, 405, { error: "METHOD_NOT_ALLOWED", message: "Use GET." });
    return;
  }
  sendJson(res, 200, {
    ok: true,
    hasApiKey: Boolean(getApiKey()),
    ttsModel: TTS_MODEL,
    sttModel: STT_MODEL,
  });
}

export async function handleTrialStatus(
  req: NodeLikeRequest,
  res: ServerResponse
): Promise<void> {
  if (req.method && req.method !== "GET") {
    res.setHeader("Allow", "GET");
    sendJson(res, 405, { error: "METHOD_NOT_ALLOWED", message: "Use GET." });
    return;
  }
  const user = await verifyBearerUser(req);
  if (user) {
    sendJson(res, 200, {
      authenticated: true,
      email: user.email,
      trialUsed: false,
      remainingFreeRuns: null,
    });
    return;
  }
  const state = verifyTrialCookie(req);
  const used = state.trialUsed || Boolean(state.activeRunId);
  sendJson(res, 200, {
    authenticated: false,
    email: null,
    trialUsed: used,
    remainingFreeRuns: used ? 0 : 1,
  });
}

export async function handleTts(
  req: NodeLikeRequest,
  res: ServerResponse
): Promise<void> {
  if (req.method && req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendJson(res, 405, { error: "METHOD_NOT_ALLOWED", message: "Use POST." });
    return;
  }

  const { ttsAi } = getGeminiClients();
  if (!ttsAi) {
    sendJson(res, 503, {
      error: "NO_API_KEY",
      message: "Gemini API key is not configured.",
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req, 1024 * 1024);
  } catch (err) {
    if (err instanceof Error && err.message === "BODY_TOO_LARGE") {
      sendJson(res, 413, {
        error: "PAYLOAD_TOO_LARGE",
        message: "Request body exceeds 1 MB.",
      });
      return;
    }
    sendJson(res, 400, {
      error: "INVALID_JSON",
      message: "Invalid request payload.",
    });
    return;
  }

  const { text, baseVoice, style, runId, isSample, isFinalChunk } = body;

  if (typeof text !== "string" || !text.trim()) {
    sendJson(res, 400, {
      error: "INVALID_INPUT",
      message: "Text chunk cannot be empty.",
    });
    return;
  }

  if (text.length > 5000) {
    sendJson(res, 400, {
      error: "CHUNK_TOO_LARGE",
      message: "Individual TTS chunk exceeds 5,000 characters.",
    });
    return;
  }

  if (typeof baseVoice !== "string" || !baseVoice.trim()) {
    sendJson(res, 400, {
      error: "INVALID_VOICE",
      message: "A valid voice name is required.",
    });
    return;
  }

  const user = await verifyBearerUser(req);
  const sampleRequest = isSample === true && text.length <= 140;
  const cleanRunId =
    typeof runId === "string" && runId.trim() ? runId.trim().slice(0, 64) : "default-run";
  const guestState = verifyTrialCookie(req);

  if (!user) {
    if (sampleRequest) {
      if (guestState.sampleCount >= MAX_GUEST_SAMPLE_PREVIEWS) {
        sendJson(res, 401, {
          error: "AUTH_REQUIRED",
          message:
            "Sign in with your Gmail account to keep auditioning and generating voices for free.",
        });
        return;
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
        sendJson(res, 401, {
          error: "AUTH_REQUIRED",
          message:
            "You have used your 1 free guest run. Sign in with Gmail to continue using Voxa for free.",
        });
        return;
      }
    }
  }

  const cleanVoice = baseVoice.trim();
  const cleanStyle = typeof style === "string" ? style.trim().slice(0, 500) : "";
  const isCacheableShort = text.length <= 500;
  const sampleCacheKey = isCacheableShort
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
    sendJson(res, 200, cachedSample);
    return;
  }

  let clientAborted = false;
  res.on("close", () => {
    if (!res.writableFinished) {
      clientAborted = true;
    }
  });

  try {
    const models = [TTS_MODEL, TTS_FALLBACK_MODEL];
    let lastErr: unknown = null;
    let result: Awaited<ReturnType<typeof callSingleTtsModel>> | null = null;

    for (const model of models) {
      if (clientAborted) return;
      try {
        const attempt = await callSingleTtsModel({
          ttsAi,
          model,
          text,
          voiceName: cleanVoice,
          style: cleanStyle,
        });
        if (attempt.inlineData?.data) {
          result = attempt;
          break;
        }
        if (
          attempt.candidate?.finishReason &&
          String(attempt.candidate.finishReason).includes("SAFETY")
        ) {
          result = attempt;
          break;
        }
        result = attempt;
      } catch (err) {
        lastErr = err;
        const mapped = classifyGeminiError(err);
        if (
          mapped.code === "QUOTA_EXCEEDED" ||
          mapped.code === "DAILY_QUOTA_EXCEEDED" ||
          mapped.status >= 500
        ) {
          continue;
        }
        throw err;
      }
    }

    if (clientAborted) return;

    if (!result?.inlineData?.data) {
      if (lastErr) {
        const mapped = classifyGeminiError(lastErr);
        sendJson(res, mapped.status, {
          error: mapped.code,
          retryAfterSeconds: mapped.retryAfterSeconds,
          message: mapped.message,
        });
        return;
      }
      if (
        result?.candidate?.finishReason &&
        String(result.candidate.finishReason).includes("SAFETY")
      ) {
        sendJson(res, 422, {
          error: "CONTENT_BLOCKED",
          message: "This text could not be voiced due to content filters.",
        });
        return;
      }
      sendJson(res, 502, {
        error: "EMPTY_AUDIO",
        message: "No audio data was returned for this chunk.",
      });
      return;
    }

    const audioBase64 = result.inlineData.data;
    const payload = {
      audioBase64,
      mimeType: result.inlineData.mimeType || "audio/wav",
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

    sendJson(res, 200, payload);
  } catch (err) {
    if (clientAborted) return;
    console.error("[/api/tts] error:", err);
    const mapped = classifyGeminiError(err);
    sendJson(res, mapped.status, {
      error: mapped.code,
      retryAfterSeconds: mapped.retryAfterSeconds,
      message: mapped.message,
    });
  }
}

export async function handleStt(
  req: NodeLikeRequest,
  res: ServerResponse
): Promise<void> {
  if (req.method && req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendJson(res, 405, { error: "METHOD_NOT_ALLOWED", message: "Use POST." });
    return;
  }

  const { ai } = getGeminiClients();
  if (!ai) {
    sendJson(res, 503, {
      error: "NO_API_KEY",
      message: "Gemini API key is not configured.",
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req, 30 * 1024 * 1024);
  } catch (err) {
    if (err instanceof Error && err.message === "BODY_TOO_LARGE") {
      sendJson(res, 413, {
        error: "FILE_TOO_LARGE",
        message: "Audio file exceeds the upload limit.",
      });
      return;
    }
    sendJson(res, 400, {
      error: "INVALID_JSON",
      message: "Invalid request payload.",
    });
    return;
  }

  const { audioBase64, mimeType, runId } = body;

  if (typeof audioBase64 !== "string" || !audioBase64.trim()) {
    sendJson(res, 400, {
      error: "INVALID_AUDIO",
      message: "Audio data is required for transcription.",
    });
    return;
  }

  if (audioBase64.length > MAX_STT_BASE64_LENGTH) {
    sendJson(res, 413, {
      error: "FILE_TOO_LARGE",
      message: "Audio file exceeds the 20 MB limit.",
    });
    return;
  }

  const user = await verifyBearerUser(req);
  const guestState = verifyTrialCookie(req);
  if (!user) {
    if (guestState.trialUsed || guestState.activeRunId !== null) {
      sendJson(res, 401, {
        error: "AUTH_REQUIRED",
        message:
          "You have used your 1 free guest run. Sign in with Gmail to continue using Voxa for free.",
      });
      return;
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
    sendJson(res, 200, { transcript });
  } catch (err) {
    const mapped = classifyGeminiError(err);
    sendJson(res, mapped.status, {
      error: mapped.code,
      message: mapped.message,
    });
  }
}

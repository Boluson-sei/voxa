export class ApiError extends Error {
  status: number;
  code: string;
  retryAfterSeconds?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    retryAfterSeconds?: number
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface HealthResponse {
  ok: boolean;
  hasApiKey: boolean;
  ttsModel: string;
  sttModel: string;
}

export interface TrialStatusResponse {
  authenticated: boolean;
  email: string | null;
  trialUsed: boolean;
  remainingFreeRuns: number | null;
}

export async function checkApiHealth(): Promise<HealthResponse> {
  const res = await fetch("/api/health", { credentials: "include" });
  if (!res.ok) {
    throw new ApiError(res.status, "HEALTH_ERROR", "Unable to reach Voxa audio service.");
  }
  return (await res.json()) as HealthResponse;
}

export async function fetchTrialStatus(
  authToken?: string | null
): Promise<TrialStatusResponse> {
  const headers: Record<string, string> = {};
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const res = await fetch("/api/trial-status", {
    headers,
    credentials: "include",
  });
  if (!res.ok) {
    return {
      authenticated: Boolean(authToken),
      email: null,
      trialUsed: false,
      remainingFreeRuns: authToken ? null : 1,
    };
  }
  return (await res.json()) as TrialStatusResponse;
}

export async function generateTtsChunk(params: {
  text: string;
  baseVoice: string;
  style: string;
  runId?: string;
  isSample?: boolean;
  isFinalChunk?: boolean;
  authToken?: string | null;
  signal?: AbortSignal;
}): Promise<{ audioBase64: string; mimeType: string }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (params.authToken) {
    headers.Authorization = `Bearer ${params.authToken}`;
  }

  const res = await fetch("/api/tts", {
    method: "POST",
    headers,
    credentials: "include",
    body: JSON.stringify({
      text: params.text,
      baseVoice: params.baseVoice,
      style: params.style,
      runId: params.runId,
      isSample: params.isSample,
      isFinalChunk: params.isFinalChunk,
    }),
    signal: params.signal,
  });

  const rawText = await res.text();
  let payload: {
    audioBase64?: string;
    mimeType?: string;
    error?: string;
    message?: string;
    retryAfterSeconds?: number;
  } = {};

  if (rawText) {
    try {
      payload = JSON.parse(rawText);
    } catch {
      payload = {};
    }
  }

  if (!res.ok || !payload.audioBase64) {
    const fallbackMsg =
      res.status >= 500
        ? `Audio server temporarily busy (HTTP ${res.status}). Retrying…`
        : "Speech generation failed.";
    throw new ApiError(
      res.status,
      payload.error || (res.status === 429 ? "QUOTA_EXCEEDED" : "TTS_ERROR"),
      payload.message || fallbackMsg,
      typeof payload.retryAfterSeconds === "number"
        ? payload.retryAfterSeconds
        : undefined
    );
  }

  return {
    audioBase64: payload.audioBase64,
    mimeType: payload.mimeType || "audio/wav",
  };
}

export async function transcribeAudioFile(params: {
  audioBase64: string;
  mimeType: string;
  runId?: string;
  authToken?: string | null;
  signal?: AbortSignal;
}): Promise<string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (params.authToken) {
    headers.Authorization = `Bearer ${params.authToken}`;
  }

  const res = await fetch("/api/stt", {
    method: "POST",
    headers,
    credentials: "include",
    body: JSON.stringify({
      audioBase64: params.audioBase64,
      mimeType: params.mimeType,
      runId: params.runId,
    }),
    signal: params.signal,
  });

  const payload = (await res.json().catch(() => ({}))) as {
    transcript?: string;
    error?: string;
    message?: string;
  };

  if (!res.ok) {
    const fallbackMsg =
      res.status === 413
        ? "Audio upload exceeds the serverless size limit (~3 MB). Record a shorter clip or upload a smaller MP3."
        : "Audio transcription failed.";
    throw new ApiError(
      res.status,
      payload.error || (res.status === 413 ? "FILE_TOO_LARGE" : "STT_ERROR"),
      payload.message || fallbackMsg
    );
  }

  return payload.transcript ?? "";
}

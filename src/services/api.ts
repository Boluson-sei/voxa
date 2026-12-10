export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export interface HealthResponse {
  ok: boolean;
  hasApiKey: boolean;
  ttsModel: string;
  sttModel: string;
}

export async function checkApiHealth(): Promise<HealthResponse> {
  const res = await fetch("/api/health");
  if (!res.ok) {
    throw new ApiError(res.status, "HEALTH_ERROR", "Unable to reach Voxa audio service.");
  }
  return (await res.json()) as HealthResponse;
}

export async function generateTtsChunk(params: {
  text: string;
  baseVoice: string;
  style: string;
  signal?: AbortSignal;
}): Promise<{ audioBase64: string; mimeType: string }> {
  const res = await fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: params.text,
      baseVoice: params.baseVoice,
      style: params.style,
    }),
    signal: params.signal,
  });

  const payload = (await res.json().catch(() => ({}))) as {
    audioBase64?: string;
    mimeType?: string;
    error?: string;
    message?: string;
  };

  if (!res.ok || !payload.audioBase64) {
    throw new ApiError(
      res.status,
      payload.error || "TTS_ERROR",
      payload.message || "Speech generation failed."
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
  signal?: AbortSignal;
}): Promise<string> {
  const res = await fetch("/api/stt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      audioBase64: params.audioBase64,
      mimeType: params.mimeType,
    }),
    signal: params.signal,
  });

  const payload = (await res.json().catch(() => ({}))) as {
    transcript?: string;
    error?: string;
    message?: string;
  };

  if (!res.ok) {
    throw new ApiError(
      res.status,
      payload.error || "STT_ERROR",
      payload.message || "Audio transcription failed."
    );
  }

  return payload.transcript ?? "";
}

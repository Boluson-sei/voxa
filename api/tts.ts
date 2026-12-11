import { handleTts, sendJson, type NodeLikeRequest } from "../lib/voxaApi.js";
import type { ServerResponse } from "http";

export default async function handler(req: NodeLikeRequest, res: ServerResponse) {
  try {
    await handleTts(req, res);
  } catch (err) {
    console.error("[api/tts] unhandled:", err);
    sendJson(res, 500, { error: "INTERNAL_ERROR", message: "Speech generation failed." });
  }
}

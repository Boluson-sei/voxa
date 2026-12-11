import { handleStt, sendJson, type NodeLikeRequest } from "../lib/voxaApi.js";
import type { ServerResponse } from "http";

export default async function handler(req: NodeLikeRequest, res: ServerResponse) {
  try {
    await handleStt(req, res);
  } catch (err) {
    console.error("[api/stt] unhandled:", err);
    sendJson(res, 500, { error: "INTERNAL_ERROR", message: "Audio transcription failed." });
  }
}

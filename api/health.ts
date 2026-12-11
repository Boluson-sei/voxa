import { handleHealth, sendJson, type NodeLikeRequest } from "../lib/voxaApi.js";
import type { ServerResponse } from "http";

export default function handler(req: NodeLikeRequest, res: ServerResponse) {
  try {
    return handleHealth(req, res);
  } catch (err) {
    console.error("[api/health] unhandled:", err);
    sendJson(res, 500, { error: "INTERNAL_ERROR", message: "Health check failed." });
  }
}

import { handleTrialStatus, sendJson, type NodeLikeRequest } from "../lib/voxaApi.js";
import type { ServerResponse } from "http";

export default async function handler(req: NodeLikeRequest, res: ServerResponse) {
  try {
    await handleTrialStatus(req, res);
  } catch (err) {
    console.error("[api/trial-status] unhandled:", err);
    sendJson(res, 500, { error: "INTERNAL_ERROR", message: "Trial status check failed." });
  }
}

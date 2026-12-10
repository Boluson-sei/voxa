import { handleTrialStatus, type NodeLikeRequest } from "../lib/voxaApi.ts";
import type { ServerResponse } from "http";

export default function handler(req: NodeLikeRequest, res: ServerResponse) {
  return handleTrialStatus(req, res);
}

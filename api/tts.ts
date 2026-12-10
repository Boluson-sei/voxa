import { handleTts, type NodeLikeRequest } from "../lib/voxaApi.ts";
import type { ServerResponse } from "http";

export default function handler(req: NodeLikeRequest, res: ServerResponse) {
  return handleTts(req, res);
}

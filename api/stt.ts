import { handleStt, type NodeLikeRequest } from "../lib/voxaApi.ts";
import type { ServerResponse } from "http";

export default function handler(req: NodeLikeRequest, res: ServerResponse) {
  return handleStt(req, res);
}

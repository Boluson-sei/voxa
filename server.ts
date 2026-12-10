import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  handleHealth,
  handleStt,
  handleTrialStatus,
  handleTts,
  STT_MODEL,
  TTS_FALLBACK_MODEL,
  TTS_MODEL,
} from "./lib/voxaApi.ts";

export { STT_MODEL, TTS_FALLBACK_MODEL, TTS_MODEL };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();
  app.set("trust proxy", true);

  app.get("/api/health", (req, res) => handleHealth(req, res));
  app.get("/api/trial-status", (req, res) => {
    void handleTrialStatus(req, res);
  });
  app.post("/api/tts", express.json({ limit: "1mb" }), (req, res) => {
    void handleTts(req, res);
  });
  app.post("/api/stt", express.json({ limit: "30mb" }), (req, res) => {
    void handleStt(req, res);
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build not found");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Voxa server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

import express, { Application, NextFunction, Request, Response } from "express";
import http from "http";
import { Server } from "socket.io";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import fs from "fs";
import multer from "multer";

import practiceRoutes from "./src/routes/practiceRoutes";
import { setupInterviewSocket } from "./src/sockets/interviewSocket";
import { isGeminiConfigured } from "./ai/config/gemini.config";
import { isSarvamConfigured } from "./src/services/practiceStore";

dotenv.config();

if (!isGeminiConfigured()) {
  console.warn(
    "[HireGenie] GEMINI_API_KEY is not set — AI interview generation & evaluation require a Gemini API key."
  );
}
if (!isSarvamConfigured()) {
  console.info(
    "[HireGenie] SARVAM_API_KEY is not set — using browser Web Speech & text input fallback."
  );
}

const app: Application = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

const PORT = Number(process.env.PORT || 3000);
const HOST = "0.0.0.0";
const allowedOrigins = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(",").map((value) => value.trim()).filter(Boolean)
  : null;
const corsOrigin = allowedOrigins && allowedOrigins.length > 0 ? allowedOrigins : true;

app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self)");
  next();
});

app.use(cors({ origin: corsOrigin, credentials: false }));
app.use(express.json({ limit: "2mb" }));

app.use("/api/practice", practiceRoutes);

app.get("/api/health", (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: "HireGenie Practice Studio API is running.",
    geminiConfigured: isGeminiConfigured(),
    sarvamConfigured: isSarvamConfigured(),
  });
});

// Serve built React frontend from frontend/dist
const frontendDist = path.resolve(process.cwd(), "frontend", "dist");
if (fs.existsSync(frontendDist)) {
  app.use(
    express.static(frontendDist, {
      maxAge: "1h",
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(".html")) {
          res.setHeader("Cache-Control", "no-cache");
        }
      },
    })
  );
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (
      req.method === "GET" &&
      !req.path.startsWith("/api") &&
      !req.path.startsWith("/socket.io")
    ) {
      return res.sendFile(path.join(frontendDist, "index.html"));
    }
    next();
  });
}

// Multer & API error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ success: false, message: err.message });
  }
  const msg = err?.message || "";
  if (
    msg.includes("Resume must be") ||
    msg.includes("Job description file must be")
  ) {
    return res.status(400).json({ success: false, message: msg });
  }
  console.error("Unhandled server error:", err);
  return res.status(500).json({ success: false, message: "Request failed. Please try again." });
});

const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 1e6,
  cors: {
    origin: corsOrigin,
    methods: ["GET", "POST"],
    credentials: false,
  },
});

setupInterviewSocket(io);

server.listen(PORT, HOST, () => {
  console.log(`HireGenie Practice Studio running on http://${HOST}:${PORT}`);
});

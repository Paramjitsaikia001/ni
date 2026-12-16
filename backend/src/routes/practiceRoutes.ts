import { NextFunction, Request, Response, Router } from "express";
import multer from "multer";
import path from "path";
import {
  completePractice,
  extractJobDescription,
  getCapabilities,
  getPracticeById,
  restorePractice,
  startPractice,
  submitPracticeAnswer,
} from "../controllers/practiceController";

const router = Router();

function createRateLimiter(options: { windowMs: number; maxRequests: number; label: string }) {
  const hits = new Map<string, number[]>();
  const MAX_TRACKED_IPS = 2000;

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const clientIp = req.ip || req.socket.remoteAddress || "unknown";

    if (hits.size > MAX_TRACKED_IPS) {
      for (const [ip, timestamps] of hits.entries()) {
        if (timestamps.every((ts) => ts <= cutoff)) {
          hits.delete(ip);
        }
      }
    }

    const recent = (hits.get(clientIp) || []).filter((ts) => ts > cutoff);
    if (recent.length >= options.maxRequests) {
      res.status(429).json({
        success: false,
        message: `Too many ${options.label} requests. Please wait a minute and try again.`,
      });
      return;
    }

    recent.push(now);
    hits.set(clientIp, recent);
    next();
  };
}

const aiLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 25,
  label: "AI studio",
});

const sessionLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 90,
  label: "session",
});

const uploadFields = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (file.fieldname === "resume") {
      if (ext === ".pdf" || file.mimetype === "application/pdf") {
        cb(null, true);
      } else {
        cb(new Error("Resume must be a PDF file."));
      }
      return;
    }

    if (file.fieldname === "jobDescriptionFile" || file.fieldname === "file") {
      const allowedExt = ext === ".pdf" || ext === ".txt" || ext === ".md";
      const allowedMime =
        file.mimetype === "application/pdf" || file.mimetype.startsWith("text/");
      if (allowedExt || allowedMime) {
        cb(null, true);
      } else {
        cb(new Error("Job description file must be PDF, TXT, or MD."));
      }
      return;
    }

    cb(null, false);
  },
});

router.get("/capabilities", getCapabilities);
router.post("/extract-jd", aiLimiter, uploadFields.single("file"), extractJobDescription);
router.post(
  "/start",
  aiLimiter,
  uploadFields.fields([
    { name: "resume", maxCount: 1 },
    { name: "jobDescriptionFile", maxCount: 1 },
  ]),
  startPractice
);
router.get("/:id", sessionLimiter, getPracticeById);
router.post("/:id/restore", sessionLimiter, restorePractice);
router.post("/:id/answer", aiLimiter, submitPracticeAnswer);
router.post("/:id/complete", sessionLimiter, completePractice);

export default router;

import { Request, Response } from "express";
import { generateInterviewSetup } from "../../ai/chain/generateInterviewSetup.chain";
import { evaluateAnswer } from "../../ai/chain/evaluateAnswer.chain";
import { isGeminiConfigured } from "../../ai/config/gemini.config";
import { sarvamTTS, SarvamAuthError } from "../../ai/chain/sarvamTTS.chain";
import { speechToText } from "../../ai/chain/sarvamSTT.chain";
import {
  completePracticeSession,
  createPracticeSession,
  DocumentExtractionError,
  extractDocumentText,
  getPracticeSession,
  isSarvamConfigured,
  isValidSessionId,
  markSarvamUnavailable,
  PracticeMode,
  recordPracticeAnswer,
  restorePracticeSession,
  sanitizeFileName,
} from "../services/practiceStore";

const ENDING_MESSAGES = [
  "Thank you for your time. Your practice interview is complete — let's review your scorecard.",
  "That concludes all questions. Great effort today — your detailed feedback report is ready.",
  "We've reached the end of this mock interview. You can review each answer and score now.",
];

function extractErrorMessage(err: unknown, fallback: string): { status: number; message: string } {
  if (err instanceof DocumentExtractionError) {
    return { status: 400, message: err.message };
  }

  const anyErr = err as Record<string, unknown> | null;
  const rawMsg = String(anyErr?.detailedMessage || anyErr?.message || "");
  const code = Number(anyErr?.status || anyErr?.statusCode || 0);

  if (rawMsg.includes("GEMINI_API_KEY is not configured")) {
    return { status: 503, message: rawMsg };
  }
  if (
    code === 401 ||
    code === 403 ||
    rawMsg.includes("PERMISSION_DENIED") ||
    rawMsg.includes("API_KEY_INVALID")
  ) {
    return {
      status: 502,
      message:
        "Gemini API key was rejected. Please verify your GEMINI_API_KEY in Settings > Secrets or .env.",
    };
  }
  if (code === 429 || rawMsg.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "Gemini API rate limit reached. Please wait a moment and try again.",
    };
  }
  if (rawMsg.includes("Could not generate interview questions")) {
    return { status: 502, message: rawMsg };
  }
  if (code === 400) {
    const safeDetail = rawMsg.replace(/key=[^&\s]+/gi, "key=[redacted]").slice(0, 240);
    return {
      status: 502,
      message: safeDetail || "The AI service rejected the request format. Please check your inputs and try again.",
    };
  }

  return { status: 500, message: fallback };
}

export const getCapabilities = (_req: Request, res: Response): void => {
  res.status(200).json({
    success: true,
    geminiConfigured: isGeminiConfigured(),
    sarvamConfigured: isSarvamConfigured(),
  });
};

export const extractJobDescription = async (req: Request, res: Response): Promise<void> => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({
        success: false,
        message: "Please attach a PDF, TXT, or MD job description file.",
      });
      return;
    }

    const text = await extractDocumentText(file.buffer, file.mimetype, file.originalname);
    res.status(200).json({
      success: true,
      fileName: sanitizeFileName(file.originalname, "job-description.txt"),
      text,
    });
  } catch (error) {
    const { status, message } = extractErrorMessage(
      error,
      "Could not read job description file."
    );
    res.status(status === 500 ? 400 : status).json({ success: false, message });
  }
};

export const startPractice = async (req: Request, res: Response): Promise<void> => {
  try {
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const resumeFile = files?.resume?.[0];
    const jdFile = files?.jobDescriptionFile?.[0];

    if (!resumeFile) {
      res.status(400).json({ success: false, message: "Please upload your resume as a PDF file." });
      return;
    }

    let jobDescriptionRaw =
      typeof req.body.jobDescriptionText === "string"
        ? req.body.jobDescriptionText.trim().slice(0, 25000)
        : "";

    if (jobDescriptionRaw.length < 25 && jdFile) {
      const extractedJd = await extractDocumentText(
        jdFile.buffer,
        jdFile.mimetype,
        jdFile.originalname
      );
      if (extractedJd) {
        jobDescriptionRaw = extractedJd;
      }
    }

    if (!jobDescriptionRaw || jobDescriptionRaw.length < 25) {
      res.status(400).json({
        success: false,
        message:
          "Please provide a job description (at least 25 characters) by pasting text or uploading a PDF/TXT file.",
      });
      return;
    }

    const resumeRaw = await extractDocumentText(
      resumeFile.buffer,
      resumeFile.mimetype,
      resumeFile.originalname
    );

    const candidateName =
      typeof req.body.candidateName === "string"
        ? req.body.candidateName.trim().slice(0, 80)
        : "";
    const parsedYoe = Number(req.body.yearsOfExperience ?? 0);
    const yearsOfExperience = Number.isFinite(parsedYoe)
      ? Math.max(0, Math.min(60, parsedYoe))
      : 0;
    const mode: PracticeMode = req.body.mode === "text" ? "text" : "voice";

    const setup = await generateInterviewSetup(
      candidateName,
      yearsOfExperience,
      resumeRaw,
      jobDescriptionRaw
    );

    const session = createPracticeSession({
      mode,
      candidateName,
      yearsOfExperience,
      jobDescriptionRaw,
      parsedJobDescription: setup.parsedJobDescription,
      resumeFileName: resumeFile.originalname || "resume.pdf",
      resumeRaw,
      parsedResume: setup.parsedResume,
      questions: setup.questions,
    });

    res.status(201).json({
      success: true,
      session,
    });
  } catch (error) {
    console.error("Practice start error:", error);
    const { status, message } = extractErrorMessage(
      error,
      "Failed to generate interview questions. Please check your PDF and try again."
    );
    res.status(status).json({ success: false, message });
  }
};

export const getPracticeById = (req: Request, res: Response): void => {
  const id = String(req.params.id || "");
  if (!isValidSessionId(id)) {
    res.status(400).json({ success: false, message: "Invalid session ID." });
    return;
  }
  const session = getPracticeSession(id);
  if (!session) {
    res.status(404).json({ success: false, message: "Practice session not found." });
    return;
  }
  res.status(200).json({ success: true, session });
};

export const restorePractice = (req: Request, res: Response): void => {
  try {
    const id = String(req.params.id || "");
    if (!isValidSessionId(id)) {
      res.status(400).json({ success: false, message: "Invalid session ID." });
      return;
    }

    const incoming = req.body?.session as Record<string, unknown> | undefined;
    if (!incoming || incoming.id !== id) {
      res.status(400).json({ success: false, message: "Invalid session restore payload." });
      return;
    }
    const session = restorePracticeSession(incoming);
    res.status(200).json({ success: true, session });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Could not restore session.";
    res.status(400).json({ success: false, message: msg });
  }
};

export const submitPracticeAnswer = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    if (!isValidSessionId(id)) {
      res.status(400).json({ success: false, message: "Invalid session ID." });
      return;
    }

    const session = getPracticeSession(id);
    if (!session) {
      res.status(404).json({ success: false, message: "Practice session not found." });
      return;
    }

    let transcript =
      typeof req.body.answer === "string"
        ? req.body.answer.trim().slice(0, 12000)
        : typeof req.body.transcript === "string"
          ? req.body.transcript.trim().slice(0, 12000)
          : "";

    const audioBase64 =
      typeof req.body.audioBase64 === "string" && req.body.audioBase64.length <= 1_000_000
        ? req.body.audioBase64
        : undefined;
    const mimeType =
      typeof req.body.mimeType === "string" ? req.body.mimeType.slice(0, 64) : "audio/webm";

    if (!transcript && audioBase64 && isSarvamConfigured()) {
      try {
        const buffer = Buffer.from(audioBase64, "base64");
        transcript = (await speechToText(buffer, mimeType)).trim().slice(0, 12000);
      } catch (err) {
        if (err instanceof SarvamAuthError) {
          markSarvamUnavailable("invalid SARVAM_API_KEY");
        }
      }
    }

    if (!transcript) {
      res.status(400).json({
        success: false,
        message: "No answer text was captured. Please speak clearly or type your response.",
      });
      return;
    }

    const currentIndex = session.answers.length;
    if (currentIndex >= session.questions.length) {
      res.status(200).json({
        success: true,
        isCompleted: true,
        nextQuestion: null,
        endMessage: ENDING_MESSAGES[0],
        session,
      });
      return;
    }

    const currentQuestion = session.questions[currentIndex];
    const evaluation = await evaluateAnswer(currentQuestion, transcript);

    const updated = recordPracticeAnswer(id, {
      questionIndex: currentIndex,
      question: currentQuestion,
      transcript,
      score: evaluation.score,
      feedback: evaluation.feedback,
    });

    if (!updated) {
      res.status(404).json({ success: false, message: "Practice session not found." });
      return;
    }

    const isCompleted = updated.answers.length >= updated.questions.length;
    const nextQuestion = !isCompleted ? updated.questions[updated.answers.length] : null;
    const endMessage = isCompleted
      ? ENDING_MESSAGES[Math.floor(Math.random() * ENDING_MESSAGES.length)]
      : null;

    let feedbackAudio: string | undefined;
    let questionAudio: string | undefined;

    if (isSarvamConfigured()) {
      try {
        const fbBuf = await sarvamTTS(evaluation.feedback);
        feedbackAudio = fbBuf.toString("base64");
      } catch (err) {
        if (err instanceof SarvamAuthError) {
          markSarvamUnavailable("invalid SARVAM_API_KEY");
        }
      }

      const nextSpoken = nextQuestion || endMessage;
      if (nextSpoken && isSarvamConfigured()) {
        try {
          const qBuf = await sarvamTTS(nextSpoken);
          questionAudio = qBuf.toString("base64");
        } catch (err) {
          if (err instanceof SarvamAuthError) {
            markSarvamUnavailable("invalid SARVAM_API_KEY");
          }
        }
      }
    }

    res.status(200).json({
      success: true,
      answerRecord: updated.answers[updated.answers.length - 1],
      nextQuestion,
      endMessage,
      isCompleted,
      feedbackAudio,
      questionAudio,
      session: updated,
    });
  } catch (error) {
    console.error("Submit answer error:", error);
    const { status, message } = extractErrorMessage(error, "Failed to evaluate answer.");
    res.status(status).json({ success: false, message });
  }
};

export const completePractice = (req: Request, res: Response): void => {
  const id = String(req.params.id || "");
  if (!isValidSessionId(id)) {
    res.status(400).json({ success: false, message: "Invalid session ID." });
    return;
  }
  const session = completePracticeSession(id);
  if (!session) {
    res.status(404).json({ success: false, message: "Practice session not found." });
    return;
  }
  res.status(200).json({ success: true, session });
};

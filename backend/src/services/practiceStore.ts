import crypto from "crypto";
import path from "path";
import pdfParse from "pdf-parse";
import { WebPDFLoader } from "@langchain/community/document_loaders/web/pdf";
import { z } from "zod";
import {
  extractPdfTextWithGemini,
  isGeminiConfigured,
} from "../../ai/config/gemini.config";
import type {
  ParsedJobDescriptionSetup,
  ParsedResumeSetup,
} from "../../ai/chain/generateInterviewSetup.chain";

export type PracticeMode = "voice" | "text";

export interface PracticeAnswerRecord {
  questionIndex: number;
  question: string;
  transcript: string;
  score: number;
  feedback: string;
  answeredAt: string;
}

export interface PracticeSession {
  id: string;
  createdAt: string;
  completedAt: string | null;
  status: "in-progress" | "completed";
  mode: PracticeMode;
  candidate: {
    name: string;
    yearsOfExperience: number;
  };
  jobDescription: {
    title: string;
    rawText: string;
    parsed: ParsedJobDescriptionSetup;
  };
  resume: {
    fileName: string;
    rawText: string;
    parsed: ParsedResumeSetup;
  };
  questions: string[];
  answers: PracticeAnswerRecord[];
  overallScore: number | null;
}

export class DocumentExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentExtractionError";
  }
}

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const sessions = new Map<string, { session: PracticeSession; lastAccessedAt: number }>();
const MAX_SESSIONS = 200;
const SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
const MAX_STORED_TEXT_CHARS = 25000;

export function isValidSessionId(id: string): boolean {
  return UUID_REGEX.test(id);
}

let sarvamAuthDisabled = false;

export function markSarvamUnavailable(reason?: string): void {
  if (!sarvamAuthDisabled) {
    sarvamAuthDisabled = true;
    console.warn(
      `[HireGenie] Sarvam voice disabled (${reason || "auth error"}); using browser Web Speech & text fallback.`
    );
  }
}

export function isSarvamConfigured(): boolean {
  if (sarvamAuthDisabled) return false;
  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key || key.length < 10) return false;
  if (/^(your_|my_|test_|dummy|placeholder|changeme|undefined|null|<)/i.test(key)) {
    return false;
  }
  return true;
}

export function sanitizeFileName(name: string, fallback = "document.pdf"): string {
  const base = path.basename(String(name || "")).replace(/[\x00-\x1f<>:"/\\|?*]/g, "_").trim();
  return (base || fallback).slice(0, 120);
}

function purgeExpiredSessions(now = Date.now()): void {
  for (const [key, entry] of sessions.entries()) {
    if (now - entry.lastAccessedAt > SESSION_TTL_MS) {
      sessions.delete(key);
    }
  }
}

function cleanExtractedText(raw: string): string {
  return raw
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function hasPdfMagicHeader(buffer: Buffer): boolean {
  const headerSlice = buffer.subarray(0, Math.min(1024, buffer.length)).toString("latin1");
  return headerSlice.includes("%PDF-");
}

function looksLikeBinaryGarbage(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, Math.min(4096, buffer.length));
  let controlCount = 0;
  for (const byte of sample) {
    if (byte === 0 || (byte < 32 && byte !== 9 && byte !== 10 && byte !== 13)) {
      controlCount += 1;
    }
  }
  return sample.length > 0 && controlCount / sample.length > 0.05;
}

export async function extractDocumentText(
  buffer: Buffer,
  mimetype: string,
  originalName: string
): Promise<string> {
  if (!buffer || buffer.length === 0) {
    throw new DocumentExtractionError("Uploaded file is empty.");
  }

  const lowerName = (originalName || "").toLowerCase();
  const isPdf =
    mimetype === "application/pdf" ||
    lowerName.endsWith(".pdf") ||
    hasPdfMagicHeader(buffer);

  if (isPdf) {
    if (!hasPdfMagicHeader(buffer)) {
      throw new DocumentExtractionError(
        "The uploaded file does not appear to be a valid PDF document."
      );
    }

    let extracted = "";

    // Stage 1: Modern pdf.js parser via WebPDFLoader
    try {
      const blob = new Blob([new Uint8Array(buffer)], { type: "application/pdf" });
      const loader = new WebPDFLoader(blob, { splitPages: true });
      const docs = await loader.load();
      extracted = cleanExtractedText(docs.map((d) => d.pageContent).join("\n"));
    } catch {
      extracted = "";
    }

    // Stage 2: Legacy pdf-parse fallback
    if (extracted.length < 20) {
      try {
        const parsed = await pdfParse(buffer);
        const candidate = cleanExtractedText(parsed.text || "");
        if (candidate.length > extracted.length) {
          extracted = candidate;
        }
      } catch {
        // Continue to Stage 3 if available
      }
    }

    // Stage 3: Gemini multimodal PDF OCR/extraction fallback for scanned/outlined PDFs
    if (extracted.length < 20 && isGeminiConfigured() && buffer.length <= 8 * 1024 * 1024) {
      try {
        const geminiText = await extractPdfTextWithGemini(buffer.toString("base64"));
        const candidate = cleanExtractedText(geminiText);
        if (candidate.length > extracted.length) {
          extracted = candidate;
        }
      } catch {
        // Fall through to validation error
      }
    }

    if (!extracted || extracted.length < 10) {
      throw new DocumentExtractionError(
        "No readable text could be extracted from this PDF. Please upload a text-based PDF or paste the content directly."
      );
    }

    return extracted.slice(0, MAX_STORED_TEXT_CHARS);
  }

  const isText =
    mimetype.startsWith("text/") ||
    lowerName.endsWith(".txt") ||
    lowerName.endsWith(".md");

  if (isText) {
    if (looksLikeBinaryGarbage(buffer)) {
      throw new DocumentExtractionError(
        "The uploaded text file contains binary data and could not be read as UTF-8 text."
      );
    }
    const cleaned = cleanExtractedText(buffer.toString("utf-8"));
    if (!cleaned) {
      throw new DocumentExtractionError("The uploaded text file is empty.");
    }
    return cleaned.slice(0, MAX_STORED_TEXT_CHARS);
  }

  throw new DocumentExtractionError(
    "Unsupported file format. Please upload a PDF, TXT, or MD file."
  );
}

function computeOverallScore(answers: PracticeAnswerRecord[]): number | null {
  if (answers.length === 0) return null;
  const total = answers.reduce((sum, item) => sum + item.score, 0);
  return Math.round((total / answers.length) * 10) / 10;
}

export function createPracticeSession(params: {
  mode: PracticeMode;
  candidateName: string;
  yearsOfExperience: number;
  jobDescriptionRaw: string;
  parsedJobDescription: ParsedJobDescriptionSetup;
  resumeFileName: string;
  resumeRaw: string;
  parsedResume: ParsedResumeSetup;
  questions: string[];
}): PracticeSession {
  const now = Date.now();
  purgeExpiredSessions(now);

  if (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (oldestKey) sessions.delete(oldestKey);
  }

  const id = crypto.randomUUID();
  const inferredTitle =
    params.parsedJobDescription.jobTitle?.trim().slice(0, 120) || "Custom Practice Role";

  const session: PracticeSession = {
    id,
    createdAt: new Date(now).toISOString(),
    completedAt: null,
    status: "in-progress",
    mode: params.mode,
    candidate: {
      name:
        (params.candidateName.trim() || params.parsedResume.name || "Candidate").slice(0, 80),
      yearsOfExperience: Number.isFinite(params.yearsOfExperience)
        ? Math.max(0, Math.min(60, params.yearsOfExperience))
        : 0,
    },
    jobDescription: {
      title: inferredTitle,
      rawText: params.jobDescriptionRaw.slice(0, MAX_STORED_TEXT_CHARS),
      parsed: params.parsedJobDescription,
    },
    resume: {
      fileName: sanitizeFileName(params.resumeFileName, "resume.pdf"),
      rawText: params.resumeRaw.slice(0, MAX_STORED_TEXT_CHARS),
      parsed: params.parsedResume,
    },
    questions: params.questions.slice(0, 10),
    answers: [],
    overallScore: null,
  };

  sessions.set(id, { session, lastAccessedAt: now });
  return session;
}

export function getPracticeSession(id: string): PracticeSession | null {
  if (!isValidSessionId(id)) return null;
  purgeExpiredSessions();
  const entry = sessions.get(id);
  if (!entry) return null;
  entry.lastAccessedAt = Date.now();
  return entry.session;
}

const RestoreSessionSchema = z.object({
  id: z.string().regex(UUID_REGEX),
  createdAt: z.string().max(64).optional(),
  completedAt: z.string().max(64).nullable().optional(),
  status: z.enum(["in-progress", "completed"]).optional(),
  mode: z.enum(["voice", "text"]).optional(),
  candidate: z
    .object({
      name: z.string().max(80).optional(),
      yearsOfExperience: z.number().min(0).max(60).optional(),
    })
    .optional(),
  jobDescription: z
    .object({
      title: z.string().max(120).optional(),
      rawText: z.string().max(MAX_STORED_TEXT_CHARS).optional(),
      parsed: z
        .object({
          jobTitle: z.string().max(120).nullable().optional(),
          requiredSkills: z.array(z.string().max(80)).max(25).optional(),
          preferredSkills: z.array(z.string().max(80)).max(25).optional(),
          experienceRequired: z.string().max(80).nullable().optional(),
          technologies: z.array(z.string().max(80)).max(25).optional(),
          responsibilities: z.array(z.string().max(300)).max(25).optional(),
        })
        .optional(),
    })
    .optional(),
  resume: z
    .object({
      fileName: z.string().max(120).optional(),
      rawText: z.string().max(MAX_STORED_TEXT_CHARS).optional(),
      parsed: z
        .object({
          name: z.string().max(80).nullable().optional(),
          email: z.string().max(120).nullable().optional(),
          skills: z.array(z.string().max(80)).max(25).optional(),
          experienceYears: z.string().max(40).nullable().optional(),
          projects: z
            .array(
              z.object({
                name: z.string().max(120),
                technologies: z.array(z.string().max(60)).max(12),
              })
            )
            .max(10)
            .optional(),
          education: z.string().max(200).nullable().optional(),
        })
        .optional(),
    })
    .optional(),
  questions: z.array(z.string().min(1).max(1000)).min(1).max(10),
  answers: z
    .array(
      z.object({
        questionIndex: z.number().int().min(0).max(9),
        question: z.string().max(1000),
        transcript: z.string().max(12000),
        score: z.number().min(1).max(10),
        feedback: z.string().max(500),
        answeredAt: z.string().max(64).optional(),
      })
    )
    .max(10)
    .optional(),
});

export function restorePracticeSession(rawInput: unknown): PracticeSession {
  const parsedResult = RestoreSessionSchema.safeParse(rawInput);
  if (!parsedResult.success) {
    throw new Error("Invalid session payload for restore.");
  }

  const input = parsedResult.data;
  const now = Date.now();
  purgeExpiredSessions(now);

  const existing = sessions.get(input.id);
  if (existing) {
    existing.lastAccessedAt = now;
    return existing.session;
  }

  if (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (oldestKey) sessions.delete(oldestKey);
  }

  const answers: PracticeAnswerRecord[] = (input.answers || []).map((a) => ({
    questionIndex: a.questionIndex,
    question: a.question,
    transcript: a.transcript,
    score: Math.round(a.score),
    feedback: a.feedback,
    answeredAt: a.answeredAt || new Date(now).toISOString(),
  }));

  const isComplete =
    input.status === "completed" || answers.length >= input.questions.length;

  const normalized: PracticeSession = {
    id: input.id,
    createdAt: input.createdAt || new Date(now).toISOString(),
    completedAt: isComplete ? input.completedAt || new Date(now).toISOString() : null,
    status: isComplete ? "completed" : "in-progress",
    mode: input.mode || "voice",
    candidate: {
      name: input.candidate?.name?.trim() || "Candidate",
      yearsOfExperience: input.candidate?.yearsOfExperience ?? 0,
    },
    jobDescription: {
      title: input.jobDescription?.title?.trim() || "Custom Practice Role",
      rawText: input.jobDescription?.rawText || "",
      parsed: {
        jobTitle: input.jobDescription?.parsed?.jobTitle ?? null,
        requiredSkills: input.jobDescription?.parsed?.requiredSkills ?? [],
        preferredSkills: input.jobDescription?.parsed?.preferredSkills ?? [],
        experienceRequired: input.jobDescription?.parsed?.experienceRequired ?? null,
        technologies: input.jobDescription?.parsed?.technologies ?? [],
        responsibilities: input.jobDescription?.parsed?.responsibilities ?? [],
      },
    },
    resume: {
      fileName: sanitizeFileName(input.resume?.fileName || "resume.pdf"),
      rawText: input.resume?.rawText || "",
      parsed: {
        name: input.resume?.parsed?.name ?? null,
        email: input.resume?.parsed?.email ?? null,
        skills: input.resume?.parsed?.skills ?? [],
        experienceYears: input.resume?.parsed?.experienceYears ?? null,
        projects: input.resume?.parsed?.projects ?? [],
        education: input.resume?.parsed?.education ?? null,
      },
    },
    questions: input.questions,
    answers,
    overallScore: computeOverallScore(answers),
  };

  sessions.set(normalized.id, { session: normalized, lastAccessedAt: now });
  return normalized;
}

export function recordPracticeAnswer(
  id: string,
  entry: Omit<PracticeAnswerRecord, "answeredAt">
): PracticeSession | null {
  if (!isValidSessionId(id)) return null;
  const wrapper = sessions.get(id);
  if (!wrapper) return null;
  wrapper.lastAccessedAt = Date.now();
  const session = wrapper.session;

  const existingIndex = session.answers.findIndex(
    (a) => a.questionIndex === entry.questionIndex
  );
  const record: PracticeAnswerRecord = {
    ...entry,
    answeredAt: new Date().toISOString(),
  };

  if (existingIndex >= 0) {
    session.answers[existingIndex] = record;
  } else {
    session.answers.push(record);
  }

  session.overallScore = computeOverallScore(session.answers);

  if (session.answers.length >= session.questions.length) {
    session.status = "completed";
    session.completedAt = session.completedAt || new Date().toISOString();
  }

  return session;
}

export function completePracticeSession(id: string): PracticeSession | null {
  if (!isValidSessionId(id)) return null;
  const wrapper = sessions.get(id);
  if (!wrapper) return null;
  wrapper.lastAccessedAt = Date.now();
  const session = wrapper.session;
  session.status = "completed";
  session.completedAt = session.completedAt || new Date().toISOString();
  session.overallScore = computeOverallScore(session.answers);
  return session;
}

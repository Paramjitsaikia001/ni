import type {
  PracticeAnswerRecord,
  PracticeCapabilities,
  PracticeSession,
} from "../types/practice";

function isLocalLoopbackUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

export function resolveApiBase(): string {
  const configured = import.meta.env.VITE_BACKEND_ENDPOINT?.trim();
  if (!configured) return "/api";
  if (isLocalLoopbackUrl(configured)) return "/api";
  return configured.replace(/\/+$/, "");
}

export function resolveSocketEndpoint(): string {
  const configured = import.meta.env.VITE_BACKEND_SOCKET?.trim();
  if (!configured || isLocalLoopbackUrl(configured)) {
    return window.location.origin;
  }
  return configured.replace(/\/+$/, "");
}

export const API_BASE = resolveApiBase();

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    throw new Error(`Server returned an unexpected response (${res.status}).`);
  }
  if (!res.ok || data?.success === false) {
    const msg = typeof data?.message === "string" ? data.message : undefined;
    throw new Error(msg || `Request failed (${res.status}).`);
  }
  return data as T;
}

export async function fetchCapabilities(): Promise<PracticeCapabilities> {
  const res = await fetch(`${API_BASE}/practice/capabilities`);
  const data = await parseJsonResponse<{
    geminiConfigured: boolean;
    sarvamConfigured: boolean;
  }>(res);
  return {
    geminiConfigured: Boolean(data.geminiConfigured),
    sarvamConfigured: Boolean(data.sarvamConfigured),
  };
}

export async function extractJobDescriptionFile(
  file: File
): Promise<{ fileName: string; text: string }> {
  const body = new FormData();
  body.append("file", file);

  const res = await fetch(`${API_BASE}/practice/extract-jd`, {
    method: "POST",
    body,
  });

  const data = await parseJsonResponse<{ fileName: string; text: string }>(res);
  return { fileName: data.fileName, text: data.text };
}

export async function startPracticeSession(formData: FormData): Promise<PracticeSession> {
  const res = await fetch(`${API_BASE}/practice/start`, {
    method: "POST",
    body: formData,
  });

  const data = await parseJsonResponse<{ session: PracticeSession }>(res);
  return data.session;
}

export async function fetchPracticeSession(id: string): Promise<PracticeSession> {
  const res = await fetch(`${API_BASE}/practice/${encodeURIComponent(id)}`);
  const data = await parseJsonResponse<{ session: PracticeSession }>(res);
  return data.session;
}

export async function restorePracticeSessionOnServer(
  session: PracticeSession
): Promise<PracticeSession> {
  const res = await fetch(`${API_BASE}/practice/${encodeURIComponent(session.id)}/restore`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session }),
  });
  const data = await parseJsonResponse<{ session: PracticeSession }>(res);
  return data.session;
}

export async function submitPracticeAnswerRest(
  id: string,
  payload: { answer?: string; audioBase64?: string; mimeType?: string }
): Promise<{
  answerRecord?: PracticeAnswerRecord;
  nextQuestion: string | null;
  endMessage: string | null;
  isCompleted: boolean;
  feedbackAudio?: string;
  questionAudio?: string;
  session: PracticeSession;
}> {
  const res = await fetch(`${API_BASE}/practice/${encodeURIComponent(id)}/answer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res);
}

export async function completePracticeSessionRest(id: string): Promise<PracticeSession> {
  const res = await fetch(`${API_BASE}/practice/${encodeURIComponent(id)}/complete`, {
    method: "POST",
  });
  const data = await parseJsonResponse<{ session: PracticeSession }>(res);
  return data.session;
}
import type { PracticeSession } from "../types/practice";

const SESSIONS_KEY = "hiregenie_practice_sessions_v1";

function safeReadAll(): PracticeSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function safeWriteAll(sessions: PracticeSession[]): void {
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions.slice(0, 50)));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function listLocalSessions(): PracticeSession[] {
  return safeReadAll().sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function getLocalSession(id: string): PracticeSession | null {
  return safeReadAll().find((s) => s.id === id) ?? null;
}

export function saveLocalSession(session: PracticeSession): void {
  const all = safeReadAll();
  const idx = all.findIndex((s) => s.id === session.id);
  if (idx >= 0) {
    all[idx] = session;
  } else {
    all.unshift(session);
  }
  safeWriteAll(all);
}

export function deleteLocalSession(id: string): void {
  const filtered = safeReadAll().filter((s) => s.id !== id);
  safeWriteAll(filtered);
}

export function clearLocalSessions(): void {
  try {
    localStorage.removeItem(SESSIONS_KEY);
  } catch {
    // no-op
  }
}

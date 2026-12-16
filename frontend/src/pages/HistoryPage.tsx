import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Search, Trash2 } from "lucide-react";
import Navbar from "../components/LandingPage/Navbar";
import { Button } from "../components/ui/button";
import {
  clearLocalSessions,
  deleteLocalSession,
  listLocalSessions,
} from "../lib/practiceStorage";
import type { PracticeSession } from "../types/practice";

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export default function HistoryPage() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<PracticeSession[]>(() => listLocalSessions());
  const [query, setQuery] = useState("");

  function handleDelete(id: string) {
    deleteLocalSession(id);
    setSessions(listLocalSessions());
  }

  function handleClearAll() {
    clearLocalSessions();
    setSessions([]);
  }

  const filtered = sessions.filter((s) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      s.jobDescription.title.toLowerCase().includes(q) ||
      s.resume.fileName.toLowerCase().includes(q) ||
      s.candidate.name.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />

      <main className="pt-28 pb-20">
        <div className="apex-container max-w-5xl space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-mono tracking-wider uppercase text-primary mb-2">
                Local History
              </p>
              <h1 className="apex-section-title mb-1">Practice Sessions</h1>
              <p className="text-sm text-muted-foreground">
                Saved directly in your browser. No database or account required.
              </p>
            </div>

            <div className="flex items-center gap-3">
              {sessions.length > 0 && (
                <Button variant="outline" onClick={handleClearAll}>
                  Clear All
                </Button>
              )}
              <Button onClick={() => navigate("/practice")} className="gap-2">
                <Plus className="w-4 h-4" />
                New Practice
              </Button>
            </div>
          </div>

          {sessions.length > 0 && (
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by role, resume filename, or name..."
                className="w-full rounded-xl border border-border bg-card pl-10 pr-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-primary/50"
              />
            </div>
          )}

          {sessions.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card p-12 text-center space-y-4">
              <h2 className="text-lg font-semibold text-secondary-foreground">
                No practice sessions yet
              </h2>
              <p className="text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
                Upload a custom job description and your resume PDF to run your first AI mock
                interview. Results and transcripts will appear here automatically.
              </p>
              <Button onClick={() => navigate("/practice")} className="gap-2">
                Start First Practice
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card p-10 text-center space-y-2">
              <p className="text-sm text-muted-foreground">
                No sessions match "{query}".
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-card divide-y divide-border overflow-hidden">
              {filtered.map((s) => (
                <div
                  key={s.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-secondary/20 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <h3 className="text-base font-medium text-secondary-foreground truncate">
                      {s.jobDescription.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground font-mono">
                      <span>{formatDate(s.createdAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{s.resume.fileName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{s.mode === "voice" ? "Voice + Text" : "Text"}</span>
                      <span aria-hidden="true">·</span>
                      <span>{s.status === "completed" ? "Completed" : "In progress"}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-5 shrink-0">
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-sm font-semibold text-primary">
                        {s.overallScore !== null ? `${s.overallScore.toFixed(1)} / 10` : "—"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {s.answers.length}/{s.questions.length} answered
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {s.status === "in-progress" && s.answers.length < s.questions.length && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate(`/interview/${s.id}`)}
                        >
                          Resume
                        </Button>
                      )}
                      <Button
                        size="sm"
                        onClick={() => navigate(`/results/${s.id}`)}
                      >
                        View Debrief
                      </Button>
                      <button
                        type="button"
                        onClick={() => handleDelete(s.id)}
                        aria-label={`Delete ${s.jobDescription.title}`}
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-secondary transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

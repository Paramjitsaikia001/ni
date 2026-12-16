import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, RotateCcw } from "lucide-react";
import Navbar from "../components/LandingPage/Navbar";
import { Button } from "../components/ui/button";
import { fetchPracticeSession } from "../lib/api";
import { getLocalSession, saveLocalSession } from "../lib/practiceStorage";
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

export default function ResultsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [session, setSession] = useState<PracticeSession | null>(() =>
    id ? getLocalSession(id) : null
  );
  const [loading, setLoading] = useState(!session);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    const hasLocal = Boolean(getLocalSession(id));

    fetchPracticeSession(id)
      .then((remote) => {
        setSession(remote);
        saveLocalSession(remote);
        setLoading(false);
      })
      .catch((err) => {
        if (!hasLocal) {
          setError(err instanceof Error ? err.message : "Session not found.");
          setLoading(false);
        }
      });
  }, [id]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <Navbar />
        <main className="pt-28 pb-20 apex-container max-w-4xl">
          <p className="text-sm text-muted-foreground">Loading session report...</p>
        </main>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <Navbar />
        <main className="pt-28 pb-20 apex-container max-w-4xl space-y-6">
          <h1 className="apex-section-title">Session not found</h1>
          <p className="text-sm text-muted-foreground">
            {error || "This interview session could not be found in local history."}
          </p>
          <Button onClick={() => navigate("/practice")}>Start New Practice</Button>
        </main>
      </div>
    );
  }

  const answeredCount = session.answers.length;
  const totalQuestions = session.questions.length;
  const scoreDisplay =
    session.overallScore !== null ? `${session.overallScore.toFixed(1)} / 10` : "—";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />

      <main className="pt-28 pb-20">
        <div className="apex-container max-w-4xl space-y-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Link
              to="/history"
              className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-secondary-foreground transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              All Sessions
            </Link>

            <div className="flex items-center gap-3">
              {session.status === "in-progress" && answeredCount < totalQuestions && (
                <Button
                  variant="outline"
                  onClick={() => navigate(`/interview/${session.id}`)}
                >
                  Resume Interview
                </Button>
              )}
              <Button onClick={() => navigate("/practice")} className="gap-2">
                <RotateCcw className="w-4 h-4" />
                Practice Again
              </Button>
            </div>
          </div>

          {/* Summary Header */}
          <section className="rounded-2xl border border-border bg-card p-6 md:p-8 space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground font-mono">
                  <span>{formatDate(session.createdAt)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{session.mode === "voice" ? "Voice + Text" : "Text Mode"}</span>
                  <span aria-hidden="true">·</span>
                  <span>{session.resume.fileName}</span>
                </div>
                <h1 className="font-head text-3xl md:text-4xl text-secondary-foreground text-balance">
                  {session.jobDescription.title}
                </h1>
                <p className="text-sm text-muted-foreground">
                  Candidate: {session.candidate.name} · {session.candidate.yearsOfExperience}{" "}
                  {session.candidate.yearsOfExperience === 1 ? "year" : "years"} experience
                </p>
              </div>

              <div className="flex items-baseline gap-8 border-t md:border-t-0 pt-4 md:pt-0 border-border">
                <div>
                  <div className="text-xs text-muted-foreground mb-1">Average Score</div>
                  <div className="font-mono tabular-nums text-3xl font-semibold text-primary">
                    {scoreDisplay}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground mb-1">Completed</div>
                  <div className="font-mono tabular-nums text-3xl font-semibold text-secondary-foreground">
                    {answeredCount}/{totalQuestions}
                  </div>
                </div>
              </div>
            </div>

            {(session.jobDescription.parsed.requiredSkills.length > 0 ||
              session.resume.parsed.skills.length > 0) && (
              <div className="pt-5 border-t border-border grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                {session.jobDescription.parsed.requiredSkills.length > 0 && (
                  <div>
                    <span className="font-medium text-secondary-foreground block mb-1">
                      JD Focus Areas
                    </span>
                    <p className="text-muted-foreground leading-relaxed">
                      {session.jobDescription.parsed.requiredSkills.slice(0, 8).join(" · ")}
                    </p>
                  </div>
                )}
                {session.resume.parsed.skills.length > 0 && (
                  <div>
                    <span className="font-medium text-secondary-foreground block mb-1">
                      Detected Resume Skills
                    </span>
                    <p className="text-muted-foreground leading-relaxed">
                      {session.resume.parsed.skills.slice(0, 8).join(" · ")}
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Question-by-Question Debrief */}
          <section className="space-y-4">
            <h2 className="text-lg font-semibold text-secondary-foreground">
              Question-by-Question Debrief
            </h2>

            {answeredCount === 0 ? (
              <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-3">
                <p className="text-sm text-muted-foreground">
                  No questions were answered yet in this session.
                </p>
                <Button onClick={() => navigate(`/interview/${session.id}`)}>
                  Enter Interview Room
                </Button>
              </div>
            ) : (
              <div className="rounded-2xl border border-border bg-card divide-y divide-border">
                {session.answers.map((ans) => (
                  <div key={ans.questionIndex} className="p-6 md:p-7 space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <span className="text-xs font-mono tabular-nums text-primary">
                          Question {ans.questionIndex + 1} of {totalQuestions}
                        </span>
                        <h3 className="text-base font-medium text-secondary-foreground leading-relaxed">
                          {ans.question}
                        </h3>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className="font-mono tabular-nums text-lg font-semibold text-secondary-foreground">
                          {ans.score}/10
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-xs font-medium text-muted-foreground block">
                        Your Response
                      </span>
                      <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">
                        {ans.transcript}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-border/60 space-y-1">
                      <span className="text-xs font-medium text-accent block">
                        Interviewer Feedback
                      </span>
                      <p className="text-sm text-muted-foreground leading-relaxed">
                        {ans.feedback}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

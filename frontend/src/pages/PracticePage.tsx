import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  FileText,
  Loader2,
  Mic,
  MessageSquare,
  Upload,
  X,
} from "lucide-react";
import Navbar from "../components/LandingPage/Navbar";
import { Button } from "../components/ui/button";
import {
  extractJobDescriptionFile,
  fetchCapabilities,
  startPracticeSession,
} from "../lib/api";
import { saveLocalSession } from "../lib/practiceStorage";
import type { PracticeCapabilities, PracticeMode } from "../types/practice";

type JdInputTab = "paste" | "upload";

const SAMPLE_JD = `Senior Full-Stack Software Engineer

We are looking for an engineer experienced in building production web applications with TypeScript, React, and Node.js.

Responsibilities:
- Design resilient REST and real-time WebSocket APIs with strong input validation and error handling.
- Architect responsive, accessible React interfaces and manage complex client state cleanly.
- Profile and optimize database queries, caching strategies, and frontend bundle performance.
- Collaborate on code reviews, automated testing, and incremental system design improvements.

Requirements:
- 3+ years of experience with TypeScript, React, and Node.js (Express or similar).
- Solid understanding of relational or document data modeling, HTTP caching, and authentication flows.
- Experience debugging production performance bottlenecks and writing maintainable tests.`;

export default function PracticePage() {
  const navigate = useNavigate();

  const [jdTab, setJdTab] = useState<JdInputTab>("paste");
  const [jdText, setJdText] = useState("");
  const [jdFile, setJdFile] = useState<File | null>(null);
  const [extractingJd, setExtractingJd] = useState(false);
  const [jdDragActive, setJdDragActive] = useState(false);

  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [resumeDragActive, setResumeDragActive] = useState(false);

  const [candidateName, setCandidateName] = useState("");
  const [yearsOfExperience, setYearsOfExperience] = useState("2");
  const [mode, setMode] = useState<PracticeMode>("voice");

  const [capabilities, setCapabilities] = useState<PracticeCapabilities | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const jdFileInputRef = useRef<HTMLInputElement>(null);
  const resumeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchCapabilities()
      .then(setCapabilities)
      .catch(() => {
        // Ignore capability probe error; start endpoint still reports exact error if any
      });
  }, []);

  async function handleJdFilePicked(file: File) {
    setError(null);
    const lower = file.name.toLowerCase();
    const valid =
      file.type === "application/pdf" ||
      file.type.startsWith("text/") ||
      lower.endsWith(".pdf") ||
      lower.endsWith(".txt") ||
      lower.endsWith(".md");

    if (!valid) {
      setError("Job description file must be a PDF, TXT, or MD file.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("Job description file must be under 10 MB.");
      return;
    }

    setJdFile(file);
    setExtractingJd(true);
    try {
      const extracted = await extractJobDescriptionFile(file);
      setJdText(extracted.text);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not extract text from JD file."
      );
      setJdFile(null);
    } finally {
      setExtractingJd(false);
    }
  }

  function handleResumePicked(file: File) {
    setError(null);
    const isPdf =
      file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setError("Resume must be a PDF file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Resume PDF must be under 10 MB.");
      return;
    }
    setResumeFile(file);
  }

  async function handleStartInterview() {
    setError(null);

    const trimmedJd = jdText.trim();
    if (trimmedJd.length < 25 && !jdFile) {
      setError(
        "Please paste a job description (at least 25 characters) or upload a JD PDF/TXT file."
      );
      return;
    }
    if (!resumeFile) {
      setError("Please upload your resume PDF before starting.");
      return;
    }
    const parsedYoe = Number(yearsOfExperience);
    if (Number.isNaN(parsedYoe) || parsedYoe < 0 || parsedYoe > 60) {
      setError("Please enter a valid number of years of experience.");
      return;
    }

    setSubmitting(true);
    try {
      const body = new FormData();
      body.append("resume", resumeFile, resumeFile.name);
      if (trimmedJd) {
        body.append("jobDescriptionText", trimmedJd);
      }
      if (jdFile) {
        body.append("jobDescriptionFile", jdFile, jdFile.name);
      }
      if (candidateName.trim()) {
        body.append("candidateName", candidateName.trim());
      }
      body.append("yearsOfExperience", String(parsedYoe));
      body.append("mode", mode);

      const session = await startPracticeSession(body);
      saveLocalSession(session);
      navigate(`/interview/${session.id}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to generate interview setup. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const jdWordCount = jdText.trim() ? jdText.trim().split(/\s+/).length : 0;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />

      <main className="pt-28 pb-20">
        <div className="apex-container max-w-6xl">
          <div className="mb-10 max-w-2xl">
            <p className="text-xs font-mono tracking-wider uppercase text-primary mb-3">
              Practice Studio
            </p>
            <h1 className="apex-section-title text-balance">
              Set up your mock interview
            </h1>
            <p className="text-base text-muted-foreground leading-relaxed">
              Provide the job description you are targeting and your resume PDF.
              HireGenie builds five tailored questions and scores every response locally.
            </p>
          </div>

          {capabilities && !capabilities.geminiConfigured && (
            <div className="mb-8 rounded-xl border border-primary/30 bg-card px-5 py-4 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-primary shrink-0 mt-0.5" />
              <div className="text-sm leading-relaxed">
                <p className="font-medium text-secondary-foreground">
                  Gemini API key required for question generation
                </p>
                <p className="text-muted-foreground mt-0.5">
                  Configure <span className="font-mono text-foreground">GEMINI_API_KEY</span> in
                  your environment before starting a session.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Column: Job Description */}
            <section className="lg:col-span-7 rounded-2xl border border-border bg-card p-6 md:p-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-secondary-foreground">
                    Target Job Description
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Paste text directly or upload a PDF/TXT job specification
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="Job description input mode"
                  className="inline-flex items-center gap-1 p-1 rounded-lg bg-secondary border border-border"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={jdTab === "paste"}
                    onClick={() => setJdTab("paste")}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      jdTab === "paste"
                        ? "bg-card text-secondary-foreground"
                        : "text-muted-foreground hover:text-secondary-foreground"
                    }`}
                  >
                    Paste Text
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={jdTab === "upload"}
                    onClick={() => setJdTab("upload")}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      jdTab === "upload"
                        ? "bg-card text-secondary-foreground"
                        : "text-muted-foreground hover:text-secondary-foreground"
                    }`}
                  >
                    Upload PDF / TXT
                  </button>
                </div>
              </div>

              {jdTab === "upload" && (
                <div>
                  <input
                    ref={jdFileInputRef}
                    type="file"
                    accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                    className="hidden"
                    onChange={(e: ChangeEvent<HTMLInputElement>) => {
                      const picked = e.target.files?.[0];
                      e.target.value = "";
                      if (picked) void handleJdFilePicked(picked);
                    }}
                  />

                  {jdFile ? (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-secondary/40 px-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <FileText className="w-4 h-4 text-primary shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-secondary-foreground truncate">
                            {jdFile.name}
                          </p>
                          <p className="text-xs text-muted-foreground font-mono tabular-nums">
                            {extractingJd
                              ? "Extracting text..."
                              : `${(jdFile.size / 1024).toFixed(1)} KB · Extracted into editor`}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setJdFile(null)}
                        aria-label="Remove job description file"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-secondary transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div
                      onClick={() => jdFileInputRef.current?.click()}
                      onDragOver={(e: DragEvent<HTMLDivElement>) => {
                        e.preventDefault();
                        setJdDragActive(true);
                      }}
                      onDragLeave={() => setJdDragActive(false)}
                      onDrop={(e: DragEvent<HTMLDivElement>) => {
                        e.preventDefault();
                        setJdDragActive(false);
                        const dropped = e.dataTransfer.files[0];
                        if (dropped) void handleJdFilePicked(dropped);
                      }}
                      className={`rounded-xl border-2 border-dashed px-6 py-7 flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
                        jdDragActive
                          ? "border-primary/60 bg-primary/5"
                          : "border-border bg-secondary/20 hover:border-primary/40"
                      }`}
                    >
                      <Upload className="w-5 h-5 text-muted-foreground mb-2" />
                      <p className="text-sm font-medium text-secondary-foreground">
                        Drop job description file or click to browse
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        PDF, TXT, or MD · Max 10 MB
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <label htmlFor="jd-textarea" className="font-medium text-foreground">
                    {jdTab === "upload" ? "Extracted Job Description (editable)" : "Job Description"}
                  </label>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setJdText(SAMPLE_JD);
                      }}
                      className="text-primary hover:underline whitespace-nowrap"
                    >
                      Load Sample JD
                    </button>
                    {jdText && (
                      <button
                        type="button"
                        onClick={() => {
                          setJdText("");
                          setJdFile(null);
                        }}
                        className="text-muted-foreground hover:text-foreground whitespace-nowrap"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  id="jd-textarea"
                  value={jdText}
                  onChange={(e) => setJdText(e.target.value)}
                  rows={12}
                  placeholder="Paste the role title, responsibilities, required tech stack, and qualifications..."
                  className="w-full rounded-xl border border-border bg-secondary/30 px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground/60 leading-relaxed outline-none focus:border-primary/50 focus:bg-secondary/50 transition-colors resize-y"
                />

                <div className="flex items-center justify-between text-xs text-muted-foreground font-mono tabular-nums">
                  <span>{jdWordCount} words · {jdText.trim().length} characters</span>
                  <span>Minimum 25 characters</span>
                </div>
              </div>
            </section>

            {/* Right Column: Resume + Session Options */}
            <section className="lg:col-span-5 rounded-2xl border border-border bg-card p-6 md:p-8 space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-secondary-foreground">
                  Your Resume & Settings
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Processed in memory for this session — never uploaded to third-party storage
                </p>
              </div>

              {/* Resume Upload */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-foreground block">
                  Resume (PDF)
                </label>
                <input
                  ref={resumeInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    const picked = e.target.files?.[0];
                    e.target.value = "";
                    if (picked) handleResumePicked(picked);
                  }}
                />

                {resumeFile ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-secondary/40 px-4 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <FileText className="w-4 h-4 text-primary shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-secondary-foreground truncate">
                          {resumeFile.name}
                        </p>
                        <p className="text-xs text-muted-foreground font-mono tabular-nums">
                          {(resumeFile.size / 1024 / 1024).toFixed(2)} MB · PDF
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setResumeFile(null)}
                      aria-label="Remove resume file"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-secondary transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div
                    onClick={() => resumeInputRef.current?.click()}
                    onDragOver={(e: DragEvent<HTMLDivElement>) => {
                      e.preventDefault();
                      setResumeDragActive(true);
                    }}
                    onDragLeave={() => setResumeDragActive(false)}
                    onDrop={(e: DragEvent<HTMLDivElement>) => {
                      e.preventDefault();
                      setResumeDragActive(false);
                      const dropped = e.dataTransfer.files[0];
                      if (dropped) handleResumePicked(dropped);
                    }}
                    className={`rounded-xl border-2 border-dashed px-6 py-8 flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
                      resumeDragActive
                        ? "border-primary/60 bg-primary/5"
                        : "border-border bg-secondary/20 hover:border-primary/40"
                    }`}
                  >
                    <Upload className="w-5 h-5 text-muted-foreground mb-2" />
                    <p className="text-sm font-medium text-secondary-foreground">
                      Drop your resume PDF or click to browse
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      PDF only · Max 10 MB
                    </p>
                  </div>
                )}
              </div>

              {/* Candidate Context */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="candidate-name"
                    className="text-xs font-medium text-foreground block"
                  >
                    Your Name (optional)
                  </label>
                  <input
                    id="candidate-name"
                    type="text"
                    value={candidateName}
                    onChange={(e) => setCandidateName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full rounded-xl border border-border bg-secondary/30 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-primary/50 transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="years-exp"
                    className="text-xs font-medium text-foreground block"
                  >
                    Years of Experience
                  </label>
                  <input
                    id="years-exp"
                    type="number"
                    min={0}
                    max={60}
                    value={yearsOfExperience}
                    onChange={(e) => setYearsOfExperience(e.target.value)}
                    className="w-full rounded-xl border border-border bg-secondary/30 px-3.5 py-2.5 text-sm font-mono tabular-nums text-foreground outline-none focus:border-primary/50 transition-colors"
                  />
                </div>
              </div>

              {/* Interview Mode */}
              <div className="space-y-2">
                <span className="text-xs font-medium text-foreground block">
                  Interview Mode
                </span>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-secondary border border-border">
                  <button
                    type="button"
                    onClick={() => setMode("voice")}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      mode === "voice"
                        ? "bg-card text-secondary-foreground"
                        : "text-muted-foreground hover:text-secondary-foreground"
                    }`}
                  >
                    <Mic className="w-3.5 h-3.5" />
                    Voice + Transcript
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("text")}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      mode === "text"
                        ? "bg-card text-secondary-foreground"
                        : "text-muted-foreground hover:text-secondary-foreground"
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Text Focus
                  </button>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {capabilities?.sarvamConfigured
                    ? "Sarvam neural voice is enabled, with browser speech and text composer always ready."
                    : "Uses browser Speech synthesis & dictation with a live text composer fallback."}
                </p>
              </div>

              {error && (
                <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 flex items-start gap-2.5 text-sm text-destructive">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="pt-2 border-t border-border">
                <Button
                  type="button"
                  size="lg"
                  onClick={handleStartInterview}
                  disabled={submitting || extractingJd}
                  className="w-full h-12 rounded-xl text-sm font-semibold gap-2"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Analyzing JD & Resume…
                    </>
                  ) : (
                    <>
                      Generate & Start Interview
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </Button>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}

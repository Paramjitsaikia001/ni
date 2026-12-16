import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { io, type Socket } from "socket.io-client";
import {
  AlertCircle,
  Captions,
  CaptionsOff,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Button } from "../components/ui/button";
import AIOrb from "../components/interviewPage/aiWindow";
import UserVideo from "../components/interviewPage/userWindow";
import TranscriptEntry from "../components/interviewPage/TranscriptEntry";
import { useSarvamSTT } from "../hooks/useSarvamSTT";
import {
  completePracticeSessionRest,
  fetchPracticeSession,
  resolveSocketEndpoint,
  restorePracticeSessionOnServer,
  submitPracticeAnswerRest,
} from "../lib/api";
import { getLocalSession, saveLocalSession } from "../lib/practiceStorage";
import type { PracticeSession } from "../types/practice";
import type { SessionPhase, Speaker, TranscriptLine } from "../utils/types";

const SOCKET_ENDPOINT = resolveSocketEndpoint();

function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const m = Math.floor(safe / 60)
    .toString()
    .padStart(2, "0");
  const s = (safe % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

function phaseLabel(phase: SessionPhase): string {
  switch (phase) {
    case "connecting":
      return "Connecting";
    case "ai-speaking":
      return "Interviewer speaking";
    case "user-recording":
      return "Your turn";
    case "processing":
      return "Evaluating answer";
    case "ended":
      return "Completed";
  }
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface SpeechRecognitionResultEventLike {
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

export default function InterviewPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [session, setSession] = useState<PracticeSession | null>(() =>
    id ? getLocalSession(id) : null
  );
  const [sessionError, setSessionError] = useState<string | null>(() =>
    id ? null : "Missing practice session ID."
  );
  const [sessionReady, setSessionReady] = useState(false);

  const [phase, setPhase] = useState<SessionPhase>("connecting");
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [answerInput, setAnswerInput] = useState("");
  const [isCaption, setIsCaption] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState(false);
  const [micAvailable, setMicAvailable] = useState(false);
  const [sttStatus, setSttStatus] = useState<"connected" | "connecting" | "offline">("connecting");
  const [socketInstance, setSocketInstance] = useState<Socket | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const transcriptRef = useRef<HTMLDivElement>(null);
  const sessionStartRef = useRef<number>(0);
  const speakerMutedRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const answerInputRef = useRef("");
  const dictationBaseRef = useRef("");
  const finalAudioRef = useRef<{ audioBase64: string; mimeType: string } | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const speechDoneTimerRef = useRef<number | null>(null);
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const submitTimeoutRef = useRef<number | null>(null);
  const isFeedbackSpeakingRef = useRef(false);
  const queuedQuestionRef = useRef<(() => void) | null>(null);
  const phaseRef = useRef<SessionPhase>("connecting");

  useEffect(() => {
    speakerMutedRef.current = speakerMuted;
  }, [speakerMuted]);

  useEffect(() => {
    answerInputRef.current = answerInput;
  }, [answerInput]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    sessionStartRef.current = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - sessionStartRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    transcriptRef.current?.scrollTo({
      top: transcriptRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [transcript]);

  const addLine = useCallback((speaker: Speaker, text: string) => {
    const start = sessionStartRef.current;
    const secs = start > 0 ? Math.floor((Date.now() - start) / 1000) : 0;
    setTranscript((prev) => [...prev, { speaker, text, time: formatTime(secs) }]);
  }, []);

  const stopBrowserRecognition = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // no-op
      }
      recognitionRef.current = null;
    }
  }, []);

  const startBrowserRecognition = useCallback(() => {
    const SpeechRec =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;

    if (typeof SpeechRec !== "function") return;
    stopBrowserRecognition();
    dictationBaseRef.current = answerInputRef.current.trim();

    try {
      const rec = new (SpeechRec as new () => BrowserSpeechRecognition)();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";
      rec.onresult = (event) => {
        let spoken = "";
        for (let i = 0; i < event.results.length; i += 1) {
          spoken += `${event.results[i][0]?.transcript || ""} `;
        }
        const cleaned = spoken.trim();
        if (cleaned) {
          const base = dictationBaseRef.current;
          setAnswerInput(base ? `${base} ${cleaned}` : cleaned);
        }
      };
      rec.onerror = () => {
        // Silently allow typed input if speech recognition hits browser limits
      };
      rec.start();
      recognitionRef.current = rec;
    } catch {
      // Browser speech recognition unsupported or blocked
    }
  }, [stopBrowserRecognition]);

  const { isListening: isSarvamListening, start: startSarvam, stop: stopSarvam } = useSarvamSTT(
    socketInstance,
    id ?? null,
    stream,
    {
      silenceDurationMs: 120000,
      isMicMuted: isMuted,
      minRecordingMs: 5000,
      minSpeechMs: 1200,
      minAudioBytes: 2500,
      noSpeechTimeoutMs: 120000,
      maxRecordingMs: 120000,
      onFinalAudio: (audioBase64, mimeType) => {
        finalAudioRef.current = { audioBase64, mimeType };
      },
    }
  );

  // Hydrate session from localStorage or server (and restore on server if needed)
  useEffect(() => {
    if (!id) return;

    let cancelled = false;

    async function loadSession() {
      const local = getLocalSession(id!);
      try {
        const remote = await fetchPracticeSession(id!);
        if (!cancelled) {
          setSession(remote);
          saveLocalSession(remote);
          setSessionReady(true);
        }
      } catch {
        if (local) {
          try {
            const restored = await restorePracticeSessionOnServer(local);
            if (!cancelled) {
              setSession(restored);
              saveLocalSession(restored);
              setSessionReady(true);
            }
          } catch {
            if (!cancelled) {
              setSession(local);
              setSessionReady(true);
            }
          }
        } else if (!cancelled) {
          setSessionError("Practice session not found. Please start a new session.");
        }
      }
    }

    void loadSession();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const sessionMode = session?.mode;

  // Setup camera & microphone when in voice mode (never fatally blocks if denied)
  useEffect(() => {
    if (!sessionReady || sessionMode !== "voice") return;

    let active = true;

    navigator.mediaDevices
      ?.getUserMedia({ video: true, audio: true })
      .then((ms) => {
        if (!active) {
          ms.getTracks().forEach((t) => t.stop());
          return;
        }
        setStream(ms);
        setMicAvailable(ms.getAudioTracks().length > 0);
      })
      .catch(() => {
        if (!active) return;
        setCameraError(true);
        navigator.mediaDevices
          ?.getUserMedia({ audio: true })
          .then((ms) => {
            if (!active) {
              ms.getTracks().forEach((t) => t.stop());
              return;
            }
            setStream(ms);
            setMicAvailable(ms.getAudioTracks().length > 0);
          })
          .catch(() => {
            if (!active) return;
            setMicAvailable(false);
          });
      });

    return () => {
      active = false;
    };
  }, [sessionReady, sessionMode]);

  useEffect(() => {
    stream?.getAudioTracks().forEach((t) => {
      t.enabled = !isMuted;
    });
    if (isMuted) {
      stopBrowserRecognition();
    }
  }, [isMuted, stopBrowserRecognition, stream]);

  useEffect(() => {
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
      }
      window.speechSynthesis?.cancel();
      stopBrowserRecognition();
      stopSarvam({ emitFinal: false });
      if (speechDoneTimerRef.current) window.clearTimeout(speechDoneTimerRef.current);
      if (autoAdvanceTimerRef.current) window.clearTimeout(autoAdvanceTimerRef.current);
      if (submitTimeoutRef.current) window.clearTimeout(submitTimeoutRef.current);
    };
  }, [stream, stopBrowserRecognition, stopSarvam]);

  const beginUserTurn = useCallback(() => {
    setPhase("user-recording");
    isSubmittingRef.current = false;
    setIsSubmitting(false);
    finalAudioRef.current = null;

    if (session?.mode === "voice" && micAvailable && !isMuted) {
      if (sttStatus === "connected") {
        void startSarvam();
      } else {
        startBrowserRecognition();
      }
    }
  }, [isMuted, micAvailable, session?.mode, startBrowserRecognition, startSarvam, sttStatus]);

  useEffect(() => {
    if (
      sttStatus === "offline" &&
      phase === "user-recording" &&
      session?.mode === "voice" &&
      micAvailable &&
      !isMuted
    ) {
      stopSarvam({ emitFinal: false });
      startBrowserRecognition();
    }
  }, [isMuted, micAvailable, phase, session?.mode, startBrowserRecognition, stopSarvam, sttStatus]);

  const speakOrPlay = useCallback(
    (text: string, base64Audio: string | undefined, onDone: () => void) => {
      if (speechDoneTimerRef.current) {
        window.clearTimeout(speechDoneTimerRef.current);
        speechDoneTimerRef.current = null;
      }
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
      }

      if (speakerMutedRef.current) {
        onDone();
        return;
      }

      if (base64Audio) {
        try {
          const audio = new Audio(`data:audio/mp3;base64,${base64Audio}`);
          activeAudioRef.current = audio;
          let finished = false;
          const finish = () => {
            if (finished) return;
            finished = true;
            if (activeAudioRef.current === audio) {
              activeAudioRef.current = null;
            }
            onDone();
          };
          audio.onended = finish;
          audio.onerror = finish;
          audio.play().catch(finish);
          return;
        } catch {
          // Fall through to browser speechSynthesis
        }
      }

      if ("speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.rate = 0.98;
          let finished = false;
          const finish = () => {
            if (finished) return;
            finished = true;
            if (speechDoneTimerRef.current) {
              window.clearTimeout(speechDoneTimerRef.current);
              speechDoneTimerRef.current = null;
            }
            onDone();
          };
          utterance.onend = finish;
          utterance.onerror = finish;
          speechDoneTimerRef.current = window.setTimeout(
            finish,
            Math.max(2200, Math.min(12000, text.length * 65))
          );
          window.speechSynthesis.speak(utterance);
          return;
        } catch {
          // Fallback immediately
        }
      }

      onDone();
    },
    []
  );

  const navigateToResults = useCallback(async () => {
    if (!id) return;
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    window.speechSynthesis?.cancel();
    stopBrowserRecognition();
    stopSarvam({ emitFinal: false });
    stream?.getTracks().forEach((t) => t.stop());
    setPhase("ended");

    try {
      const completed = await completePracticeSessionRest(id);
      saveLocalSession(completed);
    } catch {
      const local = getLocalSession(id);
      if (local) {
        saveLocalSession({
          ...local,
          status: "completed",
          completedAt: local.completedAt || new Date().toISOString(),
        });
      }
    }

    navigate(`/results/${id}`);
  }, [id, navigate, stopBrowserRecognition, stopSarvam, stream]);

  // Keep latest callbacks in refs so Socket.IO connection stays stable across UI/mic state changes
  const addLineRef = useRef(addLine);
  const beginUserTurnRef = useRef(beginUserTurn);
  const navigateToResultsRef = useRef(navigateToResults);
  const speakOrPlayRef = useRef(speakOrPlay);

  useEffect(() => {
    addLineRef.current = addLine;
    beginUserTurnRef.current = beginUserTurn;
    navigateToResultsRef.current = navigateToResults;
    speakOrPlayRef.current = speakOrPlay;
  }, [addLine, beginUserTurn, navigateToResults, speakOrPlay]);

  // Connect Socket.IO once session is ready (depends ONLY on id and sessionReady)
  useEffect(() => {
    if (!sessionReady || !id) return;

    const socket = io(SOCKET_ENDPOINT, {
      transports: ["websocket", "polling"],
    });

    const playQuestionPayload = (payload: {
      question: string;
      audio?: string;
      isEnd?: boolean;
    }) => {
      if (submitTimeoutRef.current) {
        window.clearTimeout(submitTimeoutRef.current);
        submitTimeoutRef.current = null;
      }
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      addLineRef.current("AI", payload.question);
      setPhase("ai-speaking");

      speakOrPlayRef.current(payload.question, payload.audio, () => {
        if (payload.isEnd) {
          autoAdvanceTimerRef.current = window.setTimeout(() => {
            void navigateToResultsRef.current();
          }, 1200);
        } else {
          beginUserTurnRef.current();
        }
      });
    };

    socket.on("connect", () => {
      setSocketInstance(socket);
      socket.emit("join_interview", id);
    });

    socket.on("stt_status", (status: "connected" | "connecting" | "offline") => {
      setSttStatus(status);
    });

    socket.on(
      "ai_question",
      (payload: { question: string; audio?: string; isEnd?: boolean }) => {
        if (!payload?.question) return;
        if (isFeedbackSpeakingRef.current) {
          queuedQuestionRef.current = () => playQuestionPayload(payload);
          return;
        }
        playQuestionPayload(payload);
      }
    );

    socket.on("ai_feedback", (payload: { feedback: string; audio?: string }) => {
      if (!payload?.feedback) return;
      if (submitTimeoutRef.current) {
        window.clearTimeout(submitTimeoutRef.current);
        submitTimeoutRef.current = null;
      }
      addLineRef.current("AI", payload.feedback);
      setPhase("ai-speaking");
      isFeedbackSpeakingRef.current = true;
      speakOrPlayRef.current(payload.feedback, payload.audio, () => {
        isFeedbackSpeakingRef.current = false;
        const nextFn = queuedQuestionRef.current;
        queuedQuestionRef.current = null;
        if (nextFn) nextFn();
      });
    });

    socket.on("partial_transcript", (data: { text: string }) => {
      if (data?.text) setAnswerInput(data.text);
    });

    socket.on("final_transcript", (text: string) => {
      if (text) setAnswerInput(text);
    });

    socket.on("stt_transcript", (text: string) => {
      if (text) setAnswerInput(text);
    });

    socket.on(
      "answer_evaluated",
      (payload: { session?: PracticeSession }) => {
        if (payload?.session) {
          setSession(payload.session);
          saveLocalSession(payload.session);
        }
      }
    );

    socket.on("ai_error", (payload: { message?: string }) => {
      if (submitTimeoutRef.current) {
        window.clearTimeout(submitTimeoutRef.current);
        submitTimeoutRef.current = null;
      }
      isFeedbackSpeakingRef.current = false;
      queuedQuestionRef.current = null;
      setError(payload?.message || "Interview server encountered an error.");
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setPhase("user-recording");
    });

    socket.on("disconnect", () => {
      setSttStatus("offline");
      if (phaseRef.current === "processing") {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
        setPhase("user-recording");
        setError("Connection dropped while evaluating. Your text is preserved — please submit again.");
      }
    });

    return () => {
      isFeedbackSpeakingRef.current = false;
      queuedQuestionRef.current = null;
      socket.disconnect();
      setSocketInstance(null);
    };
  }, [id, sessionReady]);

  const handleSubmitAnswer = useCallback(async () => {
    if (!id || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setError(null);

    stopBrowserRecognition();
    if (sttStatus === "connected") {
      stopSarvam({ emitFinal: true });
      await new Promise((r) => setTimeout(r, 300));
    } else {
      stopSarvam({ emitFinal: false });
    }

    const typedAnswer = answerInputRef.current.trim();
    const audioPayload = finalAudioRef.current;

    if (!typedAnswer && !audioPayload?.audioBase64) {
      setError("Please speak your response or type an answer before submitting.");
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      return;
    }

    if (typedAnswer) {
      addLine("User", typedAnswer);
    }
    setAnswerInput("");
    setPhase("processing");

    if (socketInstance && socketInstance.connected) {
      if (submitTimeoutRef.current) {
        window.clearTimeout(submitTimeoutRef.current);
      }
      submitTimeoutRef.current = window.setTimeout(() => {
        if (isSubmittingRef.current) {
          isSubmittingRef.current = false;
          setIsSubmitting(false);
          setPhase("user-recording");
          setError("Evaluation timed out. Please try submitting your answer again.");
        }
      }, 35000);

      socketInstance.emit("send_answer", {
        interviewId: id,
        answer: typedAnswer || undefined,
        audioBase64: audioPayload?.audioBase64,
        mimeType: audioPayload?.mimeType,
      });
      finalAudioRef.current = null;
      return;
    }

    // REST fallback if socket is unavailable
    try {
      const result = await submitPracticeAnswerRest(id, {
        answer: typedAnswer || undefined,
        audioBase64: audioPayload?.audioBase64,
        mimeType: audioPayload?.mimeType,
      });
      finalAudioRef.current = null;
      isSubmittingRef.current = false;
      setIsSubmitting(false);

      if (result.session) {
        setSession(result.session);
        saveLocalSession(result.session);
      }

      const advanceAfterFeedback = () => {
        if (result.isCompleted) {
          const endMsg = result.endMessage || "Interview complete. Opening your debrief report.";
          addLine("AI", endMsg);
          setPhase("ai-speaking");
          speakOrPlay(endMsg, result.questionAudio, () => {
            void navigateToResults();
          });
        } else if (result.nextQuestion) {
          addLine("AI", result.nextQuestion);
          setPhase("ai-speaking");
          speakOrPlay(result.nextQuestion, result.questionAudio, () => {
            beginUserTurn();
          });
        }
      };

      if (result.answerRecord?.feedback) {
        addLine("AI", result.answerRecord.feedback);
        setPhase("ai-speaking");
        speakOrPlay(result.answerRecord.feedback, result.feedbackAudio, advanceAfterFeedback);
      } else {
        advanceAfterFeedback();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit answer.");
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setPhase("user-recording");
    }
  }, [
    addLine,
    beginUserTurn,
    id,
    navigateToResults,
    socketInstance,
    speakOrPlay,
    stopBrowserRecognition,
    stopSarvam,
    sttStatus,
  ]);

  if (sessionError) {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-border bg-card p-8 text-center space-y-4">
          <h1 className="font-head text-2xl text-secondary-foreground">
            Session Unavailable
          </h1>
          <p className="text-sm text-muted-foreground">{sessionError}</p>
          <Button onClick={() => navigate("/practice")}>Return to Practice Studio</Button>
        </div>
      </div>
    );
  }

  const totalQuestions = session?.questions.length || 5;
  const currentQuestionNumber = Math.min(
    (session?.answers.length ?? 0) + 1,
    totalQuestions
  );
  const currentAiLine =
    [...transcript].reverse().find((t) => t.speaker === "AI")?.text ||
    session?.questions[session.answers.length] ||
    "Preparing your first question...";

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {error && (
        <div className="fixed top-0 inset-x-0 z-50 flex items-center gap-2 bg-destructive text-destructive-foreground text-sm px-6 py-3">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
          <button
            type="button"
            className="ml-auto underline text-xs"
            onClick={() => setError(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Session Header */}
      <header className="border-b border-border bg-card/60 px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-secondary-foreground truncate">
              {session?.jobDescription.title || "Mock Interview"}
            </h1>
            <p className="text-xs text-muted-foreground font-mono">
              {session?.mode === "voice" ? "Voice + Text" : "Text Mode"} · {phaseLabel(phase)}
            </p>
          </div>

          <div className="flex items-center gap-6 text-xs font-mono tabular-nums text-muted-foreground">
            <span>
              Question {currentQuestionNumber} of {totalQuestions}
            </span>
            <span>{formatTime(elapsedSeconds)}</span>
          </div>
        </div>
      </header>

      {/* Main Stage */}
      <main className="flex-1 px-6 py-6 max-w-7xl w-full mx-auto flex flex-col gap-5">
        <div
          className={`grid grid-cols-1 ${
            isCaption ? "lg:grid-cols-3" : "lg:grid-cols-2"
          } gap-5 flex-1 min-h-[420px]`}
        >
          {/* AI Interviewer Panel */}
          <section className="rounded-2xl border border-border bg-card p-6 flex flex-col items-center justify-center text-center gap-5">
            <AIOrb phase={phase} />
            <div className="max-w-md space-y-2">
              <p className="text-xs font-mono uppercase tracking-wider text-primary">
                {phaseLabel(phase)}
              </p>
              <p className="text-sm md:text-base text-secondary-foreground leading-relaxed">
                {currentAiLine}
              </p>
            </div>
          </section>

          {/* Candidate Video + Answer Input Panel */}
          <section className="flex flex-col gap-4">
            <div className="flex-1 min-h-[220px]">
              <UserVideo
                stream={stream}
                isMuted={isMuted}
                cameraError={cameraError}
                phase={phase}
                isSarvamListening={isSarvamListening}
                sttStatus={sttStatus}
                mode={session?.mode || "voice"}
              />
            </div>

            <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <label htmlFor="answer-composer" className="font-medium text-foreground">
                  Your Answer {micAvailable && session?.mode === "voice" ? "(dictated or typed)" : "(typed)"}
                </label>
                <span className="font-mono tabular-nums">
                  {answerInput.trim().length} chars
                </span>
              </div>

              <textarea
                id="answer-composer"
                rows={3}
                value={answerInput}
                onChange={(e) => setAnswerInput(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    void handleSubmitAnswer();
                  }
                }}
                placeholder={
                  phase === "user-recording"
                    ? "Speak into your microphone or type your response here (Ctrl+Enter to submit)..."
                    : "Wait for the interviewer to finish speaking, or draft notes here..."
                }
                className="w-full rounded-xl border border-border bg-secondary/30 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-primary/50 resize-none"
              />

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">
                  {session?.mode === "voice" && !micAvailable
                    ? "Microphone unavailable — type your answer to continue."
                    : "Press Ctrl+Enter or click Submit Answer when ready."}
                </span>
                <Button
                  type="button"
                  size="sm"
                  disabled={isSubmitting || phase === "processing" || phase === "connecting"}
                  onClick={() => void handleSubmitAnswer()}
                  className="gap-1.5 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  {isSubmitting ? "Evaluating..." : "Submit Answer"}
                </Button>
              </div>
            </div>
          </section>

          {/* Transcript Drawer */}
          {isCaption && (
            <section className="rounded-2xl border border-border bg-card flex flex-col overflow-hidden max-h-[540px]">
              <div className="px-5 py-3.5 border-b border-border flex items-center justify-between shrink-0">
                <span className="text-xs font-mono uppercase tracking-wider text-primary">
                  Transcript
                </span>
                <span className="text-xs font-mono tabular-nums text-muted-foreground">
                  {transcript.length} turns
                </span>
              </div>

              <div
                ref={transcriptRef}
                className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
              >
                {transcript.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-8">
                    Conversation transcript will appear here as the interview progresses.
                  </p>
                ) : (
                  transcript.map((entry, idx) => (
                    <TranscriptEntry
                      key={idx}
                      {...entry}
                      isLatest={idx === transcript.length - 1}
                    />
                  ))
                )}
              </div>
            </section>
          )}
        </div>

        {/* Bottom Control Dock */}
        <div className="rounded-2xl border border-border bg-card px-5 py-3.5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setIsCaption((c) => !c)}
            className="h-10 px-3.5 rounded-xl border border-border bg-secondary text-xs font-medium text-secondary-foreground flex items-center gap-2 hover:border-primary/40 transition-colors"
          >
            {isCaption ? <CaptionsOff className="w-4 h-4" /> : <Captions className="w-4 h-4" />}
            {isCaption ? "Hide Transcript" : "Show Transcript"}
          </button>

          {session?.mode === "voice" && (
            <button
              type="button"
              disabled={!micAvailable}
              onClick={() => setIsMuted((m) => !m)}
              className={`h-10 px-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 transition-colors disabled:opacity-50 ${
                isMuted
                  ? "border-destructive/40 bg-destructive/15 text-destructive"
                  : "border-border bg-secondary text-secondary-foreground hover:border-primary/40"
              }`}
            >
              {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {isMuted ? "Mic Muted" : "Mic Active"}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSpeakerMuted((m) => {
                if (!m) {
                  if (activeAudioRef.current) {
                    activeAudioRef.current.pause();
                    activeAudioRef.current = null;
                  }
                  window.speechSynthesis?.cancel();
                }
                return !m;
              });
            }}
            className={`h-10 px-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 transition-colors ${
              speakerMuted
                ? "border-destructive/40 bg-destructive/15 text-destructive"
                : "border-border bg-secondary text-secondary-foreground hover:border-primary/40"
            }`}
          >
            {speakerMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            {speakerMuted ? "Speaker Muted" : "Speaker On"}
          </button>

          <Button
            type="button"
            variant="destructive"
            onClick={() => setShowEndConfirm(true)}
            className="gap-2 rounded-xl"
          >
            <PhoneOff className="w-4 h-4" />
            End & View Report
          </Button>
        </div>
      </main>

      {/* End Confirm Modal */}
      {showEndConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
          <div className="rounded-2xl border border-border bg-card p-7 max-w-sm w-full space-y-5">
            <div className="space-y-2 text-center">
              <h2 className="text-lg font-semibold text-secondary-foreground">
                End practice interview?
              </h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Your answered questions and feedback are saved locally. You can review your
                debrief scorecard right away.
              </p>
            </div>
            <div className="flex gap-3">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => setShowEndConfirm(false)}
              >
                Continue
              </Button>
              <Button
                variant="destructive"
                className="flex-1"
                onClick={() => void navigateToResults()}
              >
                View Report
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

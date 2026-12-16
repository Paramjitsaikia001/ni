import { Server, Socket } from "socket.io";
import crypto from "crypto";
import { evaluateAnswer } from "../../ai/chain/evaluateAnswer.chain";
import { sarvamTTS, SarvamAuthError } from "../../ai/chain/sarvamTTS.chain";
import { speechToText } from "../../ai/chain/sarvamSTT.chain";
import {
  getPracticeSession,
  isSarvamConfigured,
  isValidSessionId,
  markSarvamUnavailable,
  recordPracticeAnswer,
} from "../services/practiceStore";

const ENDING_MESSAGES = [
  "Thank you for your time. Your practice interview is now complete.",
  "That concludes the interview. Let's review your detailed feedback scorecard.",
  "We have finished all five questions. Great effort today!",
];

export const setupInterviewSocket = (io: Server) => {
  io.on("connection", (socket: Socket) => {
    let audioChunks: Buffer[] = [];
    let audioChunksBytes = 0;
    let bufferedMimeType = "audio/webm";
    let lastFinalStt: { audioHash: string; transcript: string } | null = null;
    let pendingFinalStt: { audioHash: string; promise: Promise<string> } | null = null;
    let isEvaluating = false;
    let lastAnswerAt = 0;

    socket.on("join_interview", async (sessionId: string) => {
      if (typeof sessionId !== "string" || !isValidSessionId(sessionId.trim())) {
        socket.emit("ai_error", { message: "Invalid session id." });
        return;
      }

      const cleanId = sessionId.trim();
      const session = getPracticeSession(cleanId);
      if (!session) {
        socket.emit("ai_error", {
          message:
            "Practice session not found on server. Please return to the studio or restore from local history.",
        });
        return;
      }

      socket.data.interviewId = cleanId;
      socket.join(cleanId);

      socket.emit("stt_status", isSarvamConfigured() ? "connected" : "offline");

      if (session.answers.length >= session.questions.length) {
        socket.emit("ai_question", {
          question: ENDING_MESSAGES[0],
          questionIndex: session.questions.length,
          totalQuestions: session.questions.length,
          isEnd: true,
        });
        return;
      }

      const currentIndex = session.answers.length;
      const qText = session.questions[currentIndex] || "";

      if (isSarvamConfigured()) {
        try {
          const audioBuffer = await sarvamTTS(qText);
          socket.emit("ai_question", {
            question: qText,
            questionIndex: currentIndex,
            totalQuestions: session.questions.length,
            audio: audioBuffer.toString("base64"),
          });
          return;
        } catch (err) {
          if (err instanceof SarvamAuthError) {
            markSarvamUnavailable("invalid SARVAM_API_KEY");
            socket.emit("stt_status", "offline");
          } else {
            console.warn("Sarvam TTS error at join, falling back to browser speech");
          }
        }
      }

      socket.emit("ai_question", {
        question: qText,
        questionIndex: currentIndex,
        totalQuestions: session.questions.length,
      });
    });

    socket.on(
      "audio_chunk",
      async (data: { interviewId: string; audio: string; mimeType?: string }) => {
        const { interviewId, audio, mimeType } = data || {};
        if (
          !interviewId ||
          socket.data.interviewId !== String(interviewId) ||
          typeof audio !== "string"
        ) {
          return;
        }

        const chunkBuffer = Buffer.from(audio, "base64");
        if (audioChunksBytes + chunkBuffer.length > 1_000_000) {
          audioChunks = [];
          audioChunksBytes = 0;
          socket.emit("stt_error", { error: "Audio payload exceeds session limit." });
          return;
        }
        audioChunks.push(chunkBuffer);
        audioChunksBytes += chunkBuffer.length;
        if (typeof mimeType === "string" && mimeType.length <= 64) {
          bufferedMimeType = mimeType;
        }
      }
    );

    socket.on(
      "final_answer",
      async (data: { interviewId: string; audioBase64?: string; mimeType?: string }) => {
        const { interviewId, audioBase64, mimeType } = data || {};
        if (
          !interviewId ||
          socket.data.interviewId !== String(interviewId) ||
          (audioBase64 && (typeof audioBase64 !== "string" || audioBase64.length > 1_000_000))
        ) {
          socket.emit("stt_error", { error: "Invalid interviewId for final_answer." });
          return;
        }

        if (!isSarvamConfigured()) {
          audioChunks = [];
          audioChunksBytes = 0;
          socket.emit("stt_status", "offline");
          return;
        }

        try {
          const finalBuffer = audioBase64
            ? Buffer.from(audioBase64, "base64")
            : audioChunks.length > 0
              ? Buffer.concat(audioChunks)
              : Buffer.alloc(0);
          const finalMimeType =
            typeof mimeType === "string" && mimeType.length <= 64
              ? mimeType
              : bufferedMimeType || "audio/webm";
          const finalAudioHash = crypto
            .createHash("sha256")
            .update(finalBuffer)
            .digest("hex");

          audioChunks = [];
          audioChunksBytes = 0;
          bufferedMimeType = "audio/webm";

          const finalSttPromise = (async () => {
            if (finalBuffer.length > 0) {
              return await speechToText(finalBuffer, finalMimeType);
            }
            return "";
          })();

          pendingFinalStt = {
            audioHash: finalAudioHash,
            promise: finalSttPromise,
          };

          const finalText = await finalSttPromise;
          lastFinalStt = {
            audioHash: finalAudioHash,
            transcript: finalText || "",
          };
          pendingFinalStt = null;

          socket.emit("final_transcript", finalText);
          socket.emit("stt_transcript", finalText);
        } catch (err) {
          pendingFinalStt = null;
          if (err instanceof SarvamAuthError) {
            markSarvamUnavailable("invalid SARVAM_API_KEY");
            socket.emit("stt_status", "offline");
          } else {
            console.warn("Final STT fallback triggered:", err instanceof Error ? err.message : "unknown error");
            socket.emit("stt_error", {
              error: "Speech-to-text unavailable; falling back to text/browser speech.",
            });
          }
        } finally {
          audioChunks = [];
          audioChunksBytes = 0;
        }
      }
    );

    socket.on(
      "send_answer",
      async (data: {
        interviewId: string;
        answer?: string;
        transcript?: string;
        audioBase64?: string;
        mimeType?: string;
      }) => {
        const { interviewId, audioBase64, mimeType } = data || {};
        if (
          !interviewId ||
          socket.data.interviewId !== String(interviewId) ||
          (audioBase64 && (typeof audioBase64 !== "string" || audioBase64.length > 1_000_000))
        ) {
          socket.emit("ai_error", { message: "Invalid interview payload." });
          return;
        }

        const now = Date.now();
        if (isEvaluating || now - lastAnswerAt < 400) {
          socket.emit("ai_error", {
            message: "Your previous answer is still being evaluated. Please wait a moment.",
          });
          return;
        }

        isEvaluating = true;
        lastAnswerAt = now;

        let transcript = String(data.transcript || data.answer || "")
          .trim()
          .slice(0, 12000);

        try {
          socket.emit("ai_thinking");

          if (audioBase64 && isSarvamConfigured()) {
            try {
              const buffer = Buffer.from(audioBase64, "base64");
              const audioHash = crypto.createHash("sha256").update(buffer).digest("hex");
              const canReuse = lastFinalStt?.audioHash === audioHash;
              const canAwait = pendingFinalStt?.audioHash === audioHash;

              if (canReuse && lastFinalStt?.transcript) {
                transcript = lastFinalStt.transcript.slice(0, 12000);
              } else if (canAwait && pendingFinalStt) {
                const pendingText = await pendingFinalStt.promise;
                if (pendingText) transcript = pendingText.slice(0, 12000);
              } else if (!transcript) {
                const safeMime =
                  typeof mimeType === "string" && mimeType.length <= 64
                    ? mimeType
                    : "audio/webm";
                const sttText = await speechToText(buffer, safeMime);
                if (sttText) transcript = sttText.slice(0, 12000);
              }
            } catch (err) {
              if (err instanceof SarvamAuthError) {
                markSarvamUnavailable("invalid SARVAM_API_KEY");
                socket.emit("stt_status", "offline");
              } else {
                console.warn("Sarvam STT fallback triggered:", err instanceof Error ? err.message : "unknown error");
              }
            }
          }

          const session = getPracticeSession(interviewId);
          if (!session) {
            socket.emit("ai_error", { message: "Interview session not found." });
            return;
          }

          const currentIndex = session.answers.length;
          if (currentIndex >= session.questions.length) {
            socket.emit("ai_question", {
              question: ENDING_MESSAGES[0],
              questionIndex: session.questions.length,
              totalQuestions: session.questions.length,
              isEnd: true,
            });
            return;
          }

          const currentQuestion = session.questions[currentIndex] || "";

          if (!transcript) {
            const retryText =
              "I could not catch a response. Please speak again or type your answer in the box below.";
            socket.emit("ai_feedback", { feedback: retryText });
            socket.emit("ai_question", {
              question: currentQuestion,
              questionIndex: currentIndex,
              totalQuestions: session.questions.length,
            });
            return;
          }

          socket.emit("user_transcript", { text: transcript });

          const evaluation = await evaluateAnswer(currentQuestion, transcript);
          const updated = recordPracticeAnswer(interviewId, {
            questionIndex: currentIndex,
            question: currentQuestion,
            transcript,
            score: evaluation.score,
            feedback: evaluation.feedback,
          });

          if (!updated) {
            socket.emit("ai_error", { message: "Session expired." });
            return;
          }

          socket.emit("answer_evaluated", {
            questionIndex: currentIndex,
            question: currentQuestion,
            transcript,
            score: evaluation.score,
            feedback: evaluation.feedback,
            session: updated,
          });

          const isCompleted = updated.answers.length >= updated.questions.length;
          const nextIndex = updated.answers.length;
          const nextQuestionText = !isCompleted ? updated.questions[nextIndex] : "";

          if (!isCompleted && nextQuestionText) {
            let feedbackAudio: string | undefined;
            let questionAudio: string | undefined;

            if (isSarvamConfigured()) {
              try {
                feedbackAudio = (await sarvamTTS(evaluation.feedback)).toString("base64");
              } catch {
                // fallback to browser speech
              }
            }

            io.to(interviewId).emit("ai_feedback", {
              feedback: evaluation.feedback,
              score: evaluation.score,
              ...(feedbackAudio ? { audio: feedbackAudio } : {}),
            });

            if (feedbackAudio) {
              const delayMs = Math.max(1800, evaluation.feedback.length * 38);
              await new Promise((res) => setTimeout(res, delayMs));
            }

            if (isSarvamConfigured()) {
              try {
                questionAudio = (await sarvamTTS(nextQuestionText)).toString("base64");
              } catch {
                // fallback to browser speech
              }
            }

            io.to(interviewId).emit("ai_question", {
              question: nextQuestionText,
              questionIndex: nextIndex,
              totalQuestions: updated.questions.length,
              ...(questionAudio ? { audio: questionAudio } : {}),
            });
          } else {
            const randomEndMessage =
              ENDING_MESSAGES[Math.floor(Math.random() * ENDING_MESSAGES.length)];

            let feedbackAudio: string | undefined;
            let endAudio: string | undefined;

            if (isSarvamConfigured()) {
              try {
                feedbackAudio = (await sarvamTTS(evaluation.feedback)).toString("base64");
              } catch {
                // fallback
              }
            }

            io.to(interviewId).emit("ai_feedback", {
              feedback: evaluation.feedback,
              score: evaluation.score,
              ...(feedbackAudio ? { audio: feedbackAudio } : {}),
            });

            if (feedbackAudio) {
              const delayMs = Math.max(1800, evaluation.feedback.length * 38);
              await new Promise((res) => setTimeout(res, delayMs));
            }

            if (isSarvamConfigured()) {
              try {
                endAudio = (await sarvamTTS(randomEndMessage)).toString("base64");
              } catch {
                // fallback
              }
            }

            io.to(interviewId).emit("ai_question", {
              question: randomEndMessage,
              questionIndex: updated.questions.length,
              totalQuestions: updated.questions.length,
              ...(endAudio ? { audio: endAudio } : {}),
              isEnd: true,
            });
          }
        } catch (error: any) {
          console.error("Socket AI Error:", error);
          const msg = String(error?.message || "");
          const safeMessage = msg.includes("GEMINI_API_KEY")
            ? msg
            : "Failed to evaluate answer. Please try submitting again.";
          socket.emit("ai_error", { message: safeMessage });
        } finally {
          isEvaluating = false;
        }
      }
    );

    socket.on("disconnect", () => {
      audioChunks = [];
      audioChunksBytes = 0;
    });
  });
};

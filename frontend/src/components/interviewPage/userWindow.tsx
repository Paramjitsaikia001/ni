import { useRef, useEffect } from "react";
import type { SessionPhase } from "../../utils/types";

function UserVideo({
  stream,
  cameraError,
  phase,
  mode = "voice",
}: {
  stream: MediaStream | null;
  isMuted: boolean;
  cameraError: boolean;
  phase: SessionPhase;
  isSarvamListening: boolean;
  sttStatus: "connected" | "connecting" | "offline";
  mode?: "voice" | "text";
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const isRecording = phase === "user-recording";
  const hasVideo =
    mode === "voice" && !!stream && stream.getVideoTracks().length > 0 && !cameraError;

  useEffect(() => {
    if (videoRef.current && stream) videoRef.current.srcObject = stream;
  }, [stream]);

  return (
    <div
      className="relative w-full h-full min-h-[240px] rounded-2xl overflow-hidden border bg-card transition-colors duration-200"
      style={{
        borderColor: isRecording ? "hsl(var(--gold)/0.5)" : "hsl(var(--border))",
      }}
    >
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        className={`absolute inset-0 w-full h-full object-cover scale-x-[-1] transition-opacity duration-300 ${
          hasVideo ? "opacity-100" : "opacity-0"
        }`}
      />

      {!hasVideo && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-secondary/20">
          <div className="w-20 h-20 rounded-full border border-border bg-card flex items-center justify-center">
            <svg viewBox="0 0 64 64" fill="none" className="w-12 h-12">
              <circle cx="32" cy="22" r="10" fill="hsl(var(--muted-foreground)/0.35)" />
              <path
                d="M12 54c0-11 9-20 20-20s20 9 20 20"
                stroke="hsl(var(--muted-foreground)/0.35)"
                strokeWidth="2"
                fill="hsl(var(--muted-foreground)/0.15)"
              />
            </svg>
          </div>
          <p className="text-xs text-muted-foreground font-mono">
            {mode === "text"
              ? "Text Focus Mode"
              : cameraError
                ? "Audio / Text Mode"
                : "Connecting camera..."}
          </p>
        </div>
      )}

      <div className="absolute bottom-0 left-0 right-0 px-4 py-3 flex items-center justify-between bg-linear-to-t from-background/85 to-transparent">
        <span className="text-xs text-secondary-foreground font-mono">
          {isRecording
            ? mode === "text"
              ? "Ready for your written answer"
              : "Listening..."
            : "Candidate"}
        </span>
      </div>
    </div>
  );
}

export default UserVideo;

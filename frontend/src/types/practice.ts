export type PracticeMode = "voice" | "text";

export interface PracticeAnswerRecord {
  questionIndex: number;
  question: string;
  transcript: string;
  score: number;
  feedback: string;
  answeredAt: string;
}

export interface ParsedJobDescriptionSetup {
  jobTitle: string | null;
  requiredSkills: string[];
  preferredSkills: string[];
  experienceRequired: string | null;
  technologies: string[];
  responsibilities: string[];
}

export interface ParsedResumeSetup {
  name: string | null;
  email: string | null;
  skills: string[];
  experienceYears: string | null;
  projects: Array<{ name: string; technologies: string[] }>;
  education: string | null;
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

export interface PracticeCapabilities {
  geminiConfigured: boolean;
  sarvamConfigured: boolean;
}

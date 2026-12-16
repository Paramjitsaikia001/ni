import "dotenv/config";
import { GoogleGenAI } from "@google/genai";

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function isUsableApiKey(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed.length < 15) return undefined;
  if (/^(your_|my_|test_|dummy|placeholder|changeme|undefined|null|<)/i.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export function getGeminiApiKey(): string | undefined {
  return (
    isUsableApiKey(process.env.GEMINI_API_KEY) ||
    isUsableApiKey(process.env.GOOGLE_API_KEY)
  );
}

export function isGeminiConfigured(): boolean {
  return Boolean(getGeminiApiKey());
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets or .env."
    );
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

function extractTextFromInteraction(interaction: any): string {
  if (typeof interaction?.output_text === "string" && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  if (Array.isArray(interaction?.steps)) {
    const parts: string[] = [];
    for (const step of interaction.steps) {
      if (step?.type === "model_output" && Array.isArray(step?.content)) {
        for (const block of step.content) {
          if (block?.type === "text" && typeof block.text === "string") {
            parts.push(block.text);
          }
        }
      }
    }
    const joined = parts.join("").trim();
    if (joined) return joined;
  }
  return "";
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
  }
  return trimmed;
}

export async function generateStructuredJson<T>(params: {
  input: string;
  systemInstruction?: string;
  schema: Record<string, unknown>;
  thinkingLevel?: "low" | "medium" | "high";
  retries?: number;
}): Promise<T> {
  const {
    input,
    systemInstruction,
    schema,
    thinkingLevel = "low",
    retries = 2,
  } = params;

  const ai = getGeminiClient();

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        input,
        ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
        generation_config: { thinking_level: thinkingLevel },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema,
        },
        store: false,
      });

      const rawText = stripJsonCodeFences(extractTextFromInteraction(interaction));
      if (!rawText) {
        throw new Error("Gemini returned an empty response.");
      }

      return JSON.parse(rawText) as T;
    } catch (err: any) {
      lastError = err;
      const status = Number(err?.status || err?.statusCode || 0);
      const bodyStr = typeof err?.body === "string" ? err.body : "";
      const detail =
        err?.error?.message ||
        bodyStr ||
        (err?.data$ ? JSON.stringify(err.data$) : "") ||
        err?.message ||
        "";
      console.error("[Gemini] generateStructuredJson error:", status, detail.slice(0, 600));
      const isNonRetryable = status === 400 || status === 401 || status === 403 || status === 404;
      if (isNonRetryable || attempt === retries) {
        if (detail && err && typeof err === "object") {
          err.detailedMessage = detail;
        }
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000 * Math.pow(2, attempt)));
    }
  }

  throw lastError;
}

export async function extractPdfTextWithGemini(pdfBase64: string): Promise<string> {
  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: "gemini-4-hydrogen",
    input: [
      {
        type: "document",
        mime_type: "application/pdf",
        data: pdfBase64,
      },
      {
        type: "text",
        text: "Extract and return only the readable plain text from this PDF document verbatim, preserving logical sections and bullet points. Do not add commentary or markdown fences.",
      },
    ],
    generation_config: { thinking_level: "low" },
    store: false,
  });

  return extractTextFromInteraction(interaction);
}

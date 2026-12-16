import axios, { type AxiosResponse } from "axios";

export class SarvamAuthError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "SarvamAuthError";
    this.status = status;
  }
}

export async function sarvamTTS(text: string): Promise<Buffer> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) {
    throw new SarvamAuthError(401, "SARVAM_API_KEY is missing.");
  }

  const response: AxiosResponse<ArrayBuffer> = await axios.post(
    "https://api.sarvam.ai/text-to-speech",
    {
      text,
      voice: "bulbul:v3",
      output_format: "mp3",
      language_code: "en-IN",
    },
    {
      headers: {
        "api-subscription-key": apiKey,
        "Content-Type": "application/json",
      },
      responseType: "arraybuffer",
      timeout: 15000,
      validateStatus: () => true,
    }
  );

  const contentType = String(response.headers["content-type"] || "");

  if (response.status >= 400 || contentType.includes("application/json")) {
    const textBody = Buffer.from(response.data).toString("utf-8");
    try {
      const json = JSON.parse(textBody);
      if (response.status === 200 && json.audios && json.audios.length > 0) {
        return Buffer.from(json.audios[0], "base64");
      }
    } catch {
      // Fall through to error handling
    }

    if (response.status === 401 || response.status === 403) {
      throw new SarvamAuthError(
        response.status,
        "Sarvam TTS credentials were rejected."
      );
    }

    throw new Error(`Sarvam TTS failed (${response.status}).`);
  }

  return Buffer.from(response.data);
}
# HireGenie

HireGenie is an open-source, zero-login AI mock interview practice studio. Fork the repository, upload your own Job Description (paste text or upload a `.pdf` / `.txt` file) and Resume PDF, and practice a tailored 5-question interview in voice or text mode.

## Features

- **Zero Login & Zero Database Setup**: Runs out of the box with an in-memory session store and browser `localStorage` debrief history.
- **Custom Job Description + Resume PDF**: Paste any JD or upload a `.pdf` / `.txt` / `.md` file alongside your resume PDF.
- **Tailored AI Questioning & Evaluation**: Powered by Google Gemini (`@google/genai`) to generate 5 role-specific questions and score each answer (`1–10`) with concise feedback.
- **Automatic Voice & Text Fallbacks**: Supports Sarvam AI neural TTS/STT when `SARVAM_API_KEY` is provided, and automatically falls back to browser Web Speech synthesis/recognition plus an always-available text answer composer when only `GEMINI_API_KEY` is set.

## Quick Start (For Contributors & Forkers)

1. Install dependencies:

   ```sh
   npm install
   ```

2. Configure your environment (`GEMINI_API_KEY` is the only required key):

   ```sh
   cp .env.example .env
   ```

   Set `GEMINI_API_KEY` in `.env` (or in your hosting environment secrets). Optionally set `SARVAM_API_KEY` for Sarvam neural voice TTS/STT.

3. Run in development or production:

   ```sh
   npm run dev
   ```

   Open `http://localhost:3000`, click **Start Practice**, supply a Job Description and Resume PDF, and begin your interview.

## Scripts

- `npm run dev` — Builds the frontend and starts the Express + Socket.IO server on port `3000`
- `npm run build` — Type-checks and builds both `frontend` and `backend`
- `npm run lint` — Runs ESLint across the frontend workspace

## License

Released under the MIT License; see [LICENSE](LICENSE).

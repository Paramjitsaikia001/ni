# HireGine

HireGine is an experimental AI-assisted job application and interview application. It includes job listings, candidate applications with PDF resumes, AI-generated interview questions, speech transcription, spoken prompts, and interview feedback.

> **Status:** early-stage project. This repository is not production-ready. Do not use it with real candidate data or expose it to the public internet without a security and privacy review.

## Architecture

- `frontend/`: React 19, TypeScript, Vite, React Router, and React Query.
- `backend/`: Express 5 REST API, Socket.IO interview server, TypeScript, and Mongoose.
- MongoDB stores users, job postings, applications, questions, answers, and scores.
- Google Gemini/LangChain generates interview setup and evaluates answers.
- Sarvam provides speech-to-text and text-to-speech.
- Cloudinary stores uploaded resume documents.

Candidate flow: sign up and log in → browse a job → submit a PDF → backend extracts resume text and generates interview questions → browser joins a protected Socket.IO session → speech and answers are processed and saved.

## Requirements

- Node.js 20 or newer
- MongoDB instance
- Google Gemini API key
- Sarvam API key
- Cloudinary account

These external services may incur charges and process personal information. Review their terms, data retention, and regional processing options before use.

## Local development

```sh
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
cd backend && npm ci
cd ../frontend && npm ci
```

Fill in backend credentials in `backend/.env`, then run the API and frontend in separate terminals:

```sh
cd backend && npm run dev
cd frontend && npm run dev
```

The API defaults to `http://localhost:30000`; Vite defaults to `http://localhost:5173`.

## Configuration

See `backend/.env.example` and `frontend/.env.example`. Backend secrets are server-side only. Variables prefixed with `VITE_` are embedded into the public browser bundle and must never contain secrets.

For production, set a unique `JWT_SECRET` of at least 32 characters, set `NODE_ENV=production`, configure `CORS_ORIGINS` with exact trusted origins, and use managed secrets rather than committed env files.

## Available scripts

Backend: `npm run dev`, `npm run build`, `npm start`. The backend test command is not yet a meaningful automated suite.

Frontend: `npm run dev`, `npm run build`, `npm run lint`, `npm run preview`.

## Security and privacy limitations

The software is experimental. Do not use it to make employment decisions without appropriate human review, fairness assessment, consent, and legal review. The current AI scoring is not validated for hiring decisions. Resume text, audio, transcripts, and scores are sensitive personal data; retention and deletion workflows are incomplete. Recruiter account provisioning is not implemented as a secure product flow.

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md). See [CONTRIBUTING.md](CONTRIBUTING.md) before submitting changes.

## License

Released under the MIT License; see [LICENSE](LICENSE).

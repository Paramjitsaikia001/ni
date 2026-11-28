# Contributing

Thanks for considering a contribution. Please open an issue before large changes so the scope can be discussed.

## Development setup

1. Install Node.js 20 or newer and MongoDB.
2. Copy `backend/.env.example` to `backend/.env` and configure the required services.
3. Copy `frontend/.env.example` to `frontend/.env`.
4. Install dependencies with `npm ci` in both `backend` and `frontend`.
5. Start the API with `npm run dev` in `backend` and Vite with `npm run dev` in `frontend`.

## Pull requests

- Keep changes focused and explain user-visible behavior and security impact.
- Do not commit credentials, candidate data, audio, resumes, or generated files.
- Run the backend build, frontend build, and frontend lint before submitting.
- Add or update automated tests for behavior changes as the project test suite matures.

## Reporting security issues

Do not file exploitable vulnerabilities in public issues. Follow [SECURITY.md](SECURITY.md).

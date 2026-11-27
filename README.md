# CineMind AI

CineMind AI is a full-stack screenplay analysis workspace built with React, TypeScript, Tailwind CSS, FastAPI, and the Gemini API.

## Features

- Single-user workspace that opens directly to Home without account setup
- PDF and DOCX screenplay extraction
- Pasted screenplay analysis
- Structured, objective vs. subjective screenplay findings
- Cinematic dashboard, screenplay library, comparison, and tool workspaces
- Configurable Gemini provider
- PostgreSQL development configuration
- Loading, validation, and backend error states

## Requirements

- Node.js 20+
- Python 3.11+
- PostgreSQL 16 (optional for the initial API, but configured as the development database)
- A Gemini API key

## Install

```bash
cd cinemind-ai

# Frontend
cd frontend
npm install
cd ..

# Backend
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Add `GEMINI_API_KEY=your-key` to `backend/.env`. Never place API keys in frontend code.

Optional PostgreSQL:

```bash
docker compose up -d postgres
```

## Run

Terminal 1:

```bash
cd cinemind-ai/backend
source .venv/bin/activate
uvicorn app.main:app --reload
```

Terminal 2:

```bash
cd cinemind-ai/frontend
npm run dev
```

Open `http://localhost:5173`.

API documentation is available at `http://localhost:8000/docs`.

## Testing

```bash
cd cinemind-ai/frontend
npm run build
```

The `/api/health` endpoint reports provider configuration. If no API key is set, analysis requests return a clear `503` configuration instruction rather than fake results.

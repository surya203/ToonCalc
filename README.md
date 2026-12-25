# ToonCalc MVP

ToonCalc is a cute, funny kids' cartoon/anime calculator. **Momo**, a reactive chibi mascot, changes mood and talks back with speech-bubble quips as you tap numbers. Silly easter eggs fire on special answers (over 9000, divide-by-zero KABOOM, 42, lucky 7, and more). Three themed fun buttons sit on the keypad:

- **Power Level** — turns the current number into a cartoon power rank
- **Snack Split** — shares snacks among friends
- **Magic Dice** — rolls 1–6 and multiplies the current number

The repo is split into three folders:

| Folder | What it is |
|---|---|
| `backend/` | Express API on port **8001** (`/api/health`, `/api/calculate`, `/api/fun-function`) |
| `frontend/` | Zero-dependency HTML/CSS/JS UI on port **5173** |
| `tests/` | Pytest API + Playwright UI suite |

## Prerequisites

- Node.js 18+ and npm (backend and frontend)
- Python 3 with `venv` (full `tests/` suite)

## Run the backend

```bash
cd backend
npm install
npm start
```

The API listens on `http://localhost:8001` (binds `0.0.0.0`). Override the port with `PORT=...`.

Backend unit tests (no running server required):

```bash
cd backend
npm install
npm test
```

## Run the frontend

Start the backend first, then in a second terminal:

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173`. No `npm install` is needed — the frontend has zero dependencies. Override with `PORT=...` and `BACKEND_URL=...` if the API is not on `http://localhost:8001`.

## Run the tests

With **both** servers running:

```bash
cd tests
./run_tests.sh all
```

Modes: `api`, `ui`, or `all`. The runner uses `tests/.venv` when present, otherwise it creates one from `requirements.txt`. Override targets with `API_BASE_URL` and `FRONTEND_URL`. Logs and screenshots go to `tests/artifacts/`.

See `tests/TEST_PLAN.md` for the full case list.

## API snapshot

- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/calculate` `{ "expression": "6*7" }` → `{ result, display, quip, mood, easterEgg }`
- `POST /api/fun-function` `{ "fn": "power_level" | "snack_split" | "magic_dice", "value": 25 }` → `{ result, display, quip, mood, badge }`

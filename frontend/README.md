# ToonCalc MVP — Frontend

Cute, funny kids' cartoon calculator. Zero dependencies (plain HTML/CSS/JS + a tiny Node static server).

## Run

```bash
cd /workspace/funny-calc-mvp/frontend
npm run dev
```

Then open http://localhost:5173 (server binds 0.0.0.0:5173). No `npm install` needed.
Alternatives: `npm start`, or `node server.mjs`. Override with `PORT=...` / `BACKEND_URL=...`.

## Backend

Calls `http://localhost:8001` directly from the browser:
- `POST /api/calculate` `{ "expression": "6*7" }` → `{ result, display, quip, mood, easterEgg }`
- `POST /api/fun-function` `{ "fn": "power_level" | "snack_split" | "magic_dice", "value": 25 }` → `{ result, display, quip, mood, badge }`

`×`/`÷` are sent as `*`/`/` (backend accepts both). `%` is expanded to `/100` because the backend parser rejects `%`.
If the direct call fails (e.g. CORS), the app retries through this server's same-origin proxy `/api/*` → backend.
If the backend is unreachable, a built-in offline brain computes results with kid-friendly quips, moods, easter eggs and badges.
The pill on the display shows **Live brain 🧠** or **Pocket brain 🎒**.

## Files
- `index.html` — layout, inline SVG chibi mascot "Momo" with all mood faces
- `styles.css` — candy pastel theme, squishy 3D buttons, mood animations
- `app.js` — calculator logic, keyboard, API + fallback, sounds (Web Audio), confetti
- `server.mjs` — static server on 5173 + optional API proxy

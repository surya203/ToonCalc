# ToonCalc MVP — Test Plan

Cute Funny Kids Cartoon/Anime Calculator ("ToonCalc MVP").

## 1. Scope
Verify the MVP contract for the backend API and the frontend UI:

| Component | Default URL | Override |
|---|---|---|
| Backend API | `http://localhost:8001` | `API_BASE_URL` |
| Frontend UI | `http://localhost:5173` | `FRONTEND_URL` |

Out of scope for MVP: performance/load, cross-browser matrix (Chrome only), accessibility audit beyond basic readability/tap-target checks, sound output.

## 2. Contract under test
- `GET /api/health` → 200.
- `POST /api/calculate` body `{ "expression": "..." }` → `{ result, display, quip, mood, easterEgg }`.
- `POST /api/fun-function` body `{ "fn": "power_level"|"snack_split"|"magic_dice", "value": number }` → `{ result, display, quip, mood, badge }`.
- UI: digits, `+`, `-`, `×`, `÷`, `=`, `.`, clear (C/AC), backspace (⌫), and fun buttons ⚡ Power Level, 🍕 Snack Split, 🎲 Magic Dice; mascot with mood reactions; speech-bubble quips; kid-friendly responsive layout.

Observed implementation notes (used only to avoid false failures, not to weaken the contract):
- Backend returns `easterEgg` as a string id (`over_9000`, `ninja_vanish`, `black_hole`, `answer_42`, …) or `null`. Result 0 legitimately returns `ninja_vanish`, so "no easter egg" checks assert specifically that the **over-9000** egg is not set.
- Invalid input returns HTTP 400 with the full schema (`display: "Huh?!"`, dizzy mood).
- Divide by zero returns HTTP 200, `result: null`, `display: "KABOOM!"`.
- Fun semantics: `power_level` → `abs(value)` + rank badge; `snack_split` → `value / friends` (default 4 friends, optional `friends`); `magic_dice` → roll 1..6, `result = value × roll`.

## 3. Test environment
- Python 3.13, pytest 9, requests, Playwright (Python) driving system Google Chrome 157 headless (`BROWSER_CHANNEL`).
- Dependencies live in `tests/.venv` (created from `requirements.txt`).

## 4. API test cases (`test_api.py`, 99 cases)
| ID | Area | Cases | Expected |
|---|---|---|---|
| API-H1..H3 | Health | 200 status, readable body, unknown route not 5xx | Healthy, no crash |
| API-C1 | Math accuracy | 23 expressions: `+`, `-`, `*`/`×`, `/`/`÷`, decimals (0.1+0.2, 1.5+2.25, 7/2, 1/3), precedence (2+3*4=14, (2+3)*4=20, 10-2*3=4), negatives, whitespace, bare numbers | 200, schema valid, numeric result equals expected (±1e-6) |
| API-C2 | Result 0 | 4-4 | result 0, over-9000 egg not set |
| API-C3 | Display | 6*7 | display contains 42 |
| API-E1 | Divide by zero | 1/0, 5÷0, 0/0, 8/(4-4) | not 5xx, no NaN, non-empty funny quip, cartoon gag shown (e.g. KABOOM) |
| API-E2 | > 9000 egg | 9001, 9000+1, 100*100, 9000.5 | correct result and easter egg active / "over 9000" quip |
| API-E3 | Not > 9000 | 9000, 8999, 42 | over-9000 egg not set |
| API-E4 | Invalid input | "", abc, 2++, 5+, *3, 1..2+3, (2+3, 2+3), 1/2/ | not 5xx, JSON, friendly message, no NaN/undefined leak |
| API-E5 | Bad requests | missing expression, non-string expression, malformed JSON, huge numbers | not 5xx |
| API-E6 | Format | JSON content-type, mood present | as specified |
| API-F1 | Fun schema | 3 fns × values 1, 5, 12, 9001 | 200, keys result/display/quip/mood/badge, non-empty quip & mood |
| API-F2 | Fun edge values | 3 fns × 0, -3, 0.5, 1e6 | not 5xx, no NaN/undefined |
| API-F3 | Magic Dice | 15 rolls of value 6 | roll ∈ 1..6, result = 6×roll, more than one distinct roll |
| API-F4 | Snack Split | 12 snacks; friends=3; friends=0 | share ≥ 0 and ≤ total; 12/3 = 4; friends=0 handled without NaN/Infinity |
| API-F5 | Power Level | 5, 0, -3, 9001; over-9000 reference | result = abs(value), badge awarded, 9001 references over-9000 gag |
| API-F6 | Invalid fun input | invalid fn ("" , fly, POWER_LEVELS, "snack split", 42, null), missing fn, invalid value (abc, null, list, object), missing value | not 5xx, message returned |

## 5. UI test cases (`test_ui.py`, 35 cases)
Locators are resilient: visible clickable elements matched by text (`×`/`*`/`x`, `÷`/`/`, `−`/`-`, C/AC/Clear, ⌫/DEL/Backspace) with aria-label/title/data-* fallbacks; fun buttons by text or `data-fn`.

| ID | Area | Cases | Expected |
|---|---|---|---|
| UI-L1 | Load | page loads | body has content |
| UI-L2 | Keys | digits 0–9, + - × ÷ = ., C, ⌫ | all present |
| UI-L3 | Fun buttons | Power Level, Snack Split, Magic Dice | all present |
| UI-L4 | Mascot | desktop | mascot and speech bubble visible |
| UI-L5 | Overflow | desktop 1280×800, mobile 390×844 | no horizontal overflow |
| UI-L6 | Mobile | 390×844 | mascot, bubble, core keys visible |
| UI-L7 | Kid-friendly | tap targets ≥ 36px, display font ≥ 20px | readable, tappable |
| UI-L8 | Errors | console/page errors on load | none |
| UI-M1 | Math | 12+30, 50-8, 6×7, 84÷2, 1.5+2.25, 0.1+0.2, 7÷2, 9-9, 3-10 | display shows correct result |
| UI-M2 | Result 0 | 4-4 | shows 0 |
| UI-M3 | Clear | 123 → C | display 0/empty |
| UI-M4 | Backspace | 123 → ⌫ | display 12 |
| UI-M5 | Chaining | 2+3= then +5= | 10 |
| UI-M6 | Mobile math | 6×7 on mobile | 42 |
| UI-E1 | Divide by zero | 8÷0= | cartoon gag (KABOOM / quip), no NaN, no errors |
| UI-E2 | > 9000 | 9000+1= | shows 9001 and anime egg (quip/mood/badge/visual change) |
| UI-E3 | Invalid input | stray operators, =, typed letters | no NaN/undefined, no errors, 2+2 still works |
| UI-F1 | Fun functions | each of 3 fun buttons after entering 6 | display or quip changes, quip shown, no NaN, no errors |
| UI-F2 | Magic Dice | dice result | sensible small number |
| UI-F3 | Mascot mood | normal result vs divide by zero | mood (`data-mood`) or quip changes |
| UI-F4 | Session errors | full session incl. all fun buttons | no console/page errors |

Screenshots of key states are saved to `tests/artifacts/` (initial desktop/mobile, each math case, divide-by-zero, over-9000, result 0, invalid input, each fun function, mascot reactions).

## 6. Pass/fail criteria
- **Pass:** every API and UI test passes; no HTTP 5xx on any input; no uncaught page errors or console errors; math results exact within 1e-6.
- **Fail:** any incorrect result, missing response field, crash/5xx, missing key or fun button, gag/easter egg missing, mascot/speech bubble not visible, horizontal overflow, or console/page errors.
- **Blocked:** runner exits 3 if a required server is unreachable (tests themselves skip rather than error when run directly via pytest).

## 7. How to run
```bash
cd /workspace/funny-calc-mvp/tests
./run_tests.sh all        # or: api | ui
API_BASE_URL=http://localhost:8001 FRONTEND_URL=http://localhost:5173 ./run_tests.sh all
```
Logs: `artifacts/api.log`, `artifacts/ui.log`.

## 8. Latest staging run (25 Dec 2026, IST)
- API: 99/99 passed against the running backend on :8001.
- UI: 35/35 passed against the running frontend on :5173 (backend live).

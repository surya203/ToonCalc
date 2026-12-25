// ToonCalc MVP frontend logic
// Tries the live backend at http://localhost:8001 first, then a same-origin proxy
// (/api/* on this server), then a local offline brain so the app always works.

const BACKEND = "http://localhost:8001";
const MOODS = ["idle", "happy", "amazed", "dizzy", "silly", "hero"];

const $ = (sel) => document.querySelector(sel);
const els = {
  display: $("#display"),
  history: $("#history"),
  quip: $("#quip"),
  speech: $("#speech"),
  badge: $("#badge"),
  mascotWrap: $("#mascotWrap"),
  mascot: $("#mascot"),
  modePill: $("#modePill"),
  modeText: $("#modeText"),
  screen: $("#screen"),
  soundToggle: $("#soundToggle"),
  confetti: $("#confetti"),
};

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */
const state = {
  expr: "",          // expression being typed, with × ÷ - + symbols
  current: "0",      // number currently being typed / shown big
  justEvaluated: false,
  lastResultText: "",
  busy: false,
  sound: true,
};

try {
  const saved = localStorage.getItem("tooncalc-sound");
  if (saved !== null) state.sound = saved === "on";
} catch {}

/* ------------------------------------------------------------------ */
/* Sounds (Web Audio API, synthesized)                                 */
/* ------------------------------------------------------------------ */
let audioCtx = null;
function ctx() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
  }
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  return audioCtx;
}

function tone({ freq = 440, to = null, dur = 0.12, type = "sine", gain = 0.18, delay = 0 }) {
  const ac = ctx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.03);
}

const sfx = {
  digit(d = 0) { tone({ freq: 520 + d * 35, to: 760 + d * 35, dur: 0.09, type: "sine", gain: 0.16 }); },
  op() { tone({ freq: 660, to: 880, dur: 0.1, type: "triangle", gain: 0.16 }); tone({ freq: 990, dur: 0.08, type: "triangle", gain: 0.08, delay: 0.06 }); },
  pop() { tone({ freq: 300, to: 900, dur: 0.07, type: "square", gain: 0.07 }); },
  clear() { tone({ freq: 700, to: 220, dur: 0.18, type: "triangle", gain: 0.14 }); },
  back() { tone({ freq: 480, to: 360, dur: 0.08, type: "sine", gain: 0.14 }); },
  chime() { [784, 988, 1319].forEach((f, i) => tone({ freq: f, dur: 0.22, type: "sine", gain: 0.14, delay: i * 0.08 })); },
  boing() {
    tone({ freq: 180, to: 520, dur: 0.18, type: "sawtooth", gain: 0.08 });
    tone({ freq: 520, to: 160, dur: 0.28, type: "sawtooth", gain: 0.08, delay: 0.16 });
  },
  dizzy() { [400, 350, 300, 260].forEach((f, i) => tone({ freq: f, to: f * 0.8, dur: 0.14, type: "triangle", gain: 0.12, delay: i * 0.1 })); },
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, dur: 0.18, type: "square", gain: 0.07, delay: i * 0.11 }));
    [1047, 1319, 1568].forEach((f, i) => tone({ freq: f, dur: 0.5, type: "triangle", gain: 0.1, delay: 0.46 + i * 0.03 }));
  },
  fun() { [600, 800, 1000, 800, 1200].forEach((f, i) => tone({ freq: f, dur: 0.09, type: "triangle", gain: 0.12, delay: i * 0.05 })); },
};
function play(name, arg) {
  if (!state.sound) return;
  try { sfx[name]?.(arg); } catch {}
}

function renderSoundToggle() {
  els.soundToggle.setAttribute("aria-pressed", String(state.sound));
  els.soundToggle.querySelector(".sound-icon").textContent = state.sound ? "🔊" : "🔇";
  els.soundToggle.querySelector(".sound-label").textContent = state.sound ? "Sound ON" : "Sound OFF";
}
els.soundToggle.addEventListener("click", () => {
  state.sound = !state.sound;
  try { localStorage.setItem("tooncalc-sound", state.sound ? "on" : "off"); } catch {}
  renderSoundToggle();
  if (state.sound) { ctx(); play("chime"); }
});

/* ------------------------------------------------------------------ */
/* Mascot, bubble, badge, confetti                                     */
/* ------------------------------------------------------------------ */
function setMood(mood) {
  const m = MOODS.includes(mood) ? mood : "idle";
  els.mascotWrap.dataset.mood = m;
  els.mascot.setAttribute("aria-label", `Momo the calculator mascot, feeling ${m}`);
  els.mascotWrap.classList.remove("react");
  void els.mascotWrap.offsetWidth;
  els.mascotWrap.classList.add("react");
}

function say(text) {
  els.quip.textContent = text || "…";
  els.speech.classList.remove("pop");
  void els.speech.offsetWidth;
  els.speech.classList.add("pop");
}

function badgeLabel(v) {
  if (v === null || v === undefined || v === false || v === "") return "";
  if (v === true) return "Easter Egg!";
  if (typeof v === "object") return String(v.label ?? v.name ?? v.title ?? v.text ?? "Special!");
  return String(v);
}

function showBadge(text) {
  if (!text) { els.badge.hidden = true; return; }
  const label = /^[a-z0-9]+(_[a-z0-9]+)+$/i.test(text)
    ? text.split("_") .join(" ").replace(/\b\w/g, (ch) => ch.toUpperCase())
    : text;
  const pretty = /[\p{Extended_Pictographic}]/u.test(label) ? label : `🏅 ${label}`;
  els.badge.textContent = pretty;
  els.badge.hidden = false;
  els.badge.style.animation = "none";
  void els.badge.offsetWidth;
  els.badge.style.animation = "";
}

/* confetti */
const confetti = (() => {
  const canvas = els.confetti;
  const c = canvas.getContext("2d");
  let parts = [];
  let raf = 0;
  const colors = ["#ff8fc7", "#8fd8ff", "#ffe27a", "#9bf0c8", "#c9b6ff", "#ffb08a", "#ff5d8f"];
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  addEventListener("resize", resize);
  resize();
  function frame() {
    c.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter((p) => p.life > 0 && p.y < innerHeight + 40);
    for (const p of parts) {
      p.vy += 0.18;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      p.life -= 1;
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.globalAlpha = Math.min(1, p.life / 30);
      c.fillStyle = p.color;
      if (p.shape === 0) c.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.66);
      else if (p.shape === 1) { c.beginPath(); c.arc(0, 0, p.s / 2, 0, Math.PI * 2); c.fill(); }
      else { // star
        c.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? p.s * 0.25 : p.s * 0.55;
          const a = (Math.PI / 5) * i - Math.PI / 2;
          c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        c.closePath(); c.fill();
      }
      c.restore();
    }
    if (parts.length) raf = requestAnimationFrame(frame);
    else { raf = 0; c.clearRect(0, 0, innerWidth, innerHeight); }
  }
  return function burst(count = 120) {
    const rect = els.mascotWrap.getBoundingClientRect();
    const ox = rect.left + rect.width / 2;
    const oy = rect.top + rect.height / 2;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 4 + Math.random() * 9;
      parts.push({
        x: ox, y: oy,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 5,
        s: 7 + Math.random() * 8,
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4,
        color: colors[i % colors.length], shape: i % 3, life: 110 + Math.random() * 50,
      });
    }
    if (!raf) raf = requestAnimationFrame(frame);
  };
})();

/* ------------------------------------------------------------------ */
/* Mode indicator                                                      */
/* ------------------------------------------------------------------ */
function setMode(mode) {
  els.modePill.dataset.mode = mode;
  els.modeText.textContent =
    mode === "live" ? "Live brain 🧠" : mode === "offline" ? "Pocket brain 🎒" : "Checking brain…";
  els.modePill.title =
    mode === "live" ? "Answers come from the ToonCalc backend (localhost:8001)"
    : mode === "offline" ? "Backend offline — using the built-in offline brain"
    : "Checking backend";
}

/* ------------------------------------------------------------------ */
/* Display helpers                                                     */
/* ------------------------------------------------------------------ */
function pretty(expr) {
  return expr.replace(/-/g, "−");
}

function render() {
  els.display.textContent = state.current;
  const len = state.current.length;
  els.display.style.fontSize =
    len > 26 ? "clamp(16px, 4.4vw, 22px)"
    : len > 18 ? "clamp(19px, 5.2vw, 26px)"
    : len > 12 ? "clamp(24px, 6.4vw, 32px)"
    : len > 8 ? "clamp(30px, 8vw, 42px)"
    : "";
}

function setHistory(text) {
  els.history.textContent = text ? pretty(text) : "\u00a0";
}

function bump() {
  els.display.classList.remove("bump");
  void els.display.offsetWidth;
  els.display.classList.add("bump");
}

function shake() {
  els.screen.classList.remove("shake");
  void els.screen.offsetWidth;
  els.screen.classList.add("shake");
}

const isOp = (ch) => ["+", "-", "×", "÷"].includes(ch);

function lastNumberToken() {
  const m = state.expr.match(/(\d*\.?\d+)$/);
  return m ? m[1] : "";
}

/* ------------------------------------------------------------------ */
/* Keypad actions                                                      */
/* ------------------------------------------------------------------ */
function inputDigit(d) {
  play("digit", Number(d));
  if (state.justEvaluated) { state.expr = ""; state.justEvaluated = false; setHistory(""); showBadge(""); }
  const tok = lastNumberToken();
  if (tok === "0") {
    // replace a lone leading zero
    state.expr = state.expr.slice(0, -1) + d;
  } else {
    if (tok.replace(".", "").length >= 12) return;
    state.expr += d;
  }
  state.current = lastNumberToken() || d;
  render();
}

function inputDot() {
  play("pop");
  if (state.justEvaluated) { state.expr = ""; state.justEvaluated = false; setHistory(""); showBadge(""); }
  const tok = lastNumberToken();
  if (tok.includes(".")) return;
  state.expr += tok === "" ? "0." : ".";
  state.current = lastNumberToken();
  render();
}

function inputOp(op) {
  play("op");
  if (state.justEvaluated) {
    // continue from the previous result if it's a plain number
    const prev = state.lastResultText;
    state.expr = /^-?\d*\.?\d+$/.test(prev) ? prev : "";
    state.justEvaluated = false;
    showBadge("");
  }
  if (state.expr === "") {
    if (op === "-") { state.expr = "-"; state.current = "-"; setHistory(state.expr); render(); return; }
    state.expr = "0";
  }
  const last = state.expr.slice(-1);
  if (isOp(last)) {
    if (op === "-" && (last === "×" || last === "÷")) state.expr += "-"; // allow 6×-2
    else state.expr = state.expr.replace(/[×÷+-]+$/, "") + op;
  } else if (last === ".") {
    state.expr = state.expr.slice(0, -1) + op;
  } else {
    state.expr += op;
  }
  setHistory(state.expr);
}

function inputPercent() {
  play("op");
  if (state.justEvaluated) {
    const prev = state.lastResultText;
    state.expr = /^-?\d*\.?\d+$/.test(prev) ? prev : "";
    state.justEvaluated = false;
  }
  const last = state.expr.slice(-1);
  if (!last || isOp(last) || last === "%" || last === ".") return;
  state.expr += "%";
  setHistory(state.expr);
}

function backspace() {
  play("back");
  if (state.justEvaluated) { clearAll(false); return; }
  if (!state.expr) return;
  state.expr = state.expr.slice(0, -1);
  const tok = lastNumberToken();
  state.current = tok || (state.expr ? state.expr : "0");
  if (!tok && state.expr) state.current = state.expr;
  setHistory(/[+\-×÷%]/.test(state.expr) ? state.expr : "");
  render();
}

function clearAll(sound = true) {
  if (sound) play("clear");
  state.expr = "";
  state.current = "0";
  state.justEvaluated = false;
  state.lastResultText = "";
  setHistory("");
  showBadge("");
  render();
  setMood("idle");
  say("All clean! ✨ What shall we calculate next?");
}

/* ------------------------------------------------------------------ */
/* API + fallback                                                      */
/* ------------------------------------------------------------------ */
async function postJson(url, body, timeoutMs) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  return res;
}

async function readBody(res) {
  const text = await res.text();
  try { return JSON.parse(text); } catch { return { detail: text }; }
}

// Returns { data, live: true } or { live: false, error?: data }
async function callBackend(path, body) {
  // 1) direct call to backend
  try {
    const res = await postJson(BACKEND + path, body, 4000);
    const data = await readBody(res);
    if (res.ok) return { live: true, data };
    if (res.status < 500) return { live: true, data, httpError: res.status };
    // 5xx -> fall through
  } catch {
    // network error / CORS / timeout -> try proxy
  }
  // 2) same-origin proxy (helps if the backend is up but lacks CORS headers)
  try {
    const res = await postJson(path, body, 4000);
    if (res.headers.get("x-tooncalc-proxy") === "backend") {
      const data = await readBody(res);
      if (res.ok) return { live: true, data };
      if (res.status < 500) return { live: true, data, httpError: res.status };
    }
  } catch {}
  return { live: false };
}

async function pingBackend() {
  for (const url of [BACKEND + "/api/calculate", "/api/calculate"]) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expression: "1+1" }),
        signal: AbortSignal.timeout(2500),
      });
      if (url.startsWith("/") && res.headers.get("x-tooncalc-proxy") !== "backend") continue;
      if (res.status < 500) return true;
    } catch {}
  }
  return false;
}

/* Expand postfix % into /100 so the backend (which has no % operator) understands it. */
function expandPercent(expr) {
  let s = expr;
  let guard = 0;
  while (s.includes("%") && guard++ < 20) {
    s = s.replace(/(\d*\.?\d+)%/, "($1/100)");
    if (/%/.test(s) && !/\d%/.test(s)) s = s.replace(/%/g, "");
  }
  return s;
}

/* ---------------- local math engine ---------------- */
function tokenize(src) {
  const s = src.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/\s+/g, "");
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/[\d.]/.test(ch)) {
      let j = i;
      while (j < s.length && /[\d.]/.test(s[j])) j++;
      const num = s.slice(i, j);
      if ((num.match(/\./g) || []).length > 1 || num === ".") throw new Error("bad number");
      tokens.push({ t: "num", v: parseFloat(num) });
      i = j;
    } else if ("+-*/%()".includes(ch)) {
      tokens.push({ t: ch });
      i++;
    } else {
      throw new Error("bad char");
    }
  }
  return tokens;
}

function evaluate(src) {
  const tokens = tokenize(src);
  let p = 0;
  const peek = () => tokens[p];
  const eat = (t) => { if (peek() && peek().t === t) { p++; return true; } return false; };

  function primary() {
    if (eat("(")) {
      const v = expr();
      if (!eat(")")) throw new Error("missing )");
      return v;
    }
    const tk = peek();
    if (tk && tk.t === "num") { p++; return tk.v; }
    throw new Error("expected number");
  }
  function postfix() {
    let v = primary();
    while (eat("%")) v = v / 100;
    return v;
  }
  function unary() {
    if (eat("-")) return -unary();
    if (eat("+")) return unary();
    return postfix();
  }
  function term() {
    let v = unary();
    for (;;) {
      if (eat("*")) v *= unary();
      else if (eat("/")) {
        const d = unary();
        if (d === 0) { const e = new Error("div0"); e.code = "div0"; throw e; }
        v /= d;
      } else return v;
    }
  }
  function expr() {
    let v = term();
    for (;;) {
      if (eat("+")) v += term();
      else if (eat("-")) v -= term();
      else return v;
    }
  }
  const v = expr();
  if (p !== tokens.length) throw new Error("trailing");
  if (!Number.isFinite(v)) { const e = new Error("overflow"); e.code = "overflow"; throw e; }
  return v;
}

function formatNumber(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return String(n);
  const r = Math.round((n + Number.EPSILON) * 1e10) / 1e10;
  if (Math.abs(r) >= 1e15) return r.toExponential(6);
  return String(r);
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function localCalculate(expression) {
  let value;
  try {
    value = evaluate(expandPercent(expression));
  } catch (err) {
    if (err.code === "div0") {
      return { result: null, display: "∞?!", quip: pick([
        "Whoa! Dividing by zero makes the universe hiccup! 🌀",
        "Zero can't share! Even pizza refuses to be split into zero slices. 🍕",
        "Oopsie! Divide by zero sent my brain spinning! @.@"]), mood: "dizzy", easterEgg: null, error: true };
    }
    if (err.code === "overflow") {
      return { result: null, display: "Too big!", quip: "That number is bigger than my imagination! 🤯", mood: "amazed", easterEgg: null, error: true };
    }
    return { result: null, display: "Hmm?", quip: "Hmm, that math looks a bit wiggly. Try again! 🤔", mood: "silly", easterEgg: null, error: true };
  }
  const display = formatNumber(value);
  const r = Math.round(value * 1e10) / 1e10;

  // easter eggs
  if (r === 42) return { result: value, display, quip: "42! The Answer to Life, the Universe, and Everything! 🌌", mood: "hero", easterEgg: "The Answer: 42" };
  if (Math.abs(r) >= 9000) return { result: value, display, quip: "IT'S OVER 9000!! 💥 Power levels are off the charts!", mood: "hero", easterEgg: "Over 9000!" };
  if (r === 100) return { result: value, display, quip: "100! Perfect score! Gold star for you! ⭐", mood: "amazed", easterEgg: "Perfect 100" };
  if (r === 0) return { result: value, display, quip: "Zero! A big round donut of nothing! 🍩", mood: "silly", easterEgg: "Donut Zero" };
  if (r === 7) return { result: value, display, quip: "Lucky number 7! Make a wish! 🍀", mood: "happy", easterEgg: "Lucky 7" };
  if (Math.abs(r - 3.1415926536) < 1e-6) return { result: value, display, quip: "Pi! Time for a yummy slice! 🥧", mood: "happy", easterEgg: "Pi Day" };
  if (r === 69 || r === 123 || r === 1234) return { result: value, display, quip: `${display}! Look at those numbers lining up! 😄`, mood: "silly", easterEgg: null };

  if (r < 0) return { result: value, display, quip: pick([
    `${display}? That's below zero — brrr, chilly math! 🥶`,
    "Negative numbers! We're counting backwards like a rocket launch! 🚀"]), mood: "silly", easterEgg: null };
  if (!Number.isInteger(r)) return { result: value, display, quip: pick([
    `${display}! Ooh, a number with sprinkles on it! ✨`,
    "Decimals! Tiny pieces of numbers, like cookie crumbs! 🍪"]), mood: "happy", easterEgg: null };
  if (r >= 1000) return { result: value, display, quip: pick([
    `${display}! Whoa, that's a HUGE number! 🤩`,
    "Gigantic! My eyes turned into stars! ⭐"]), mood: "amazed", easterEgg: null };
  return { result: value, display, quip: pick([
    `Ta-da! It's ${display}! 🎉`,
    `${display}! Easy-peasy lemon squeezy! 🍋`,
    `The answer is ${display}! You're a math wizard! 🧙`,
    `Boop! ${display}! High five! ✋`]), mood: "happy", easterEgg: null };
}

function localFun(fn, value) {
  const v = Number(value) || 0;
  if (fn === "power_level") {
    const level = Math.round(Math.abs(v) * 100 + (Math.abs(v) % 7) * 13 + Math.floor(Math.random() * 50));
    if (level > 9000) return { result: level, display: String(level), quip: `Power level ${level}... IT'S OVER 9000!!! 💥⚡`, mood: "hero", badge: "⚡ Super Saiyan" };
    if (level > 3000) return { result: level, display: String(level), quip: `Power level ${level}! You're glowing with energy! ✨`, mood: "amazed", badge: "⚡ Energy Hero" };
    return { result: level, display: String(level), quip: `Power level ${level}! Keep training, little champion! 💪`, mood: "happy", badge: level > 1000 ? "⚡ Rising Star" : null };
  }
  if (fn === "snack_split") {
    if (v === 0) return { result: 0, display: "0", quip: "Zero snacks?! The snack monster is sad. 😢", mood: "dizzy", badge: null };
    const friends = pick([2, 3, 4]);
    const each = v / friends;
    const eachText = formatNumber(each);
    return { result: each, display: eachText, quip: `${formatNumber(v)} snacks split between ${friends} hungry buddies = ${eachText} each! Yum! 🍕`, mood: Number.isInteger(each) ? "happy" : "silly", badge: Number.isInteger(each) ? "🍕 Fair Sharer" : null };
  }
  if (fn === "magic_dice") {
    const sides = Number.isInteger(v) && v >= 2 && v <= 100 ? v : 6;
    const roll = 1 + Math.floor(Math.random() * sides);
    if (roll === sides) return { result: roll, display: String(roll), quip: `🎲 Rolled a ${roll} on a ${sides}-sided dice — MAX ROLL! Legendary! 🏆`, mood: "hero", badge: "🎲 Dice Legend" };
    if (roll === 1) return { result: roll, display: "1", quip: "🎲 Rolled a 1! Oopsie, the dice is being silly. Try again!", mood: "silly", badge: null };
    return { result: roll, display: String(roll), quip: `🎲 The magic dice rolled a ${roll}! Abraca-number! ✨`, mood: "amazed", badge: null };
  }
  return { result: v, display: formatNumber(v), quip: "Unknown magic trick!", mood: "silly", badge: null };
}

/* ------------------------------------------------------------------ */
/* Applying responses                                                  */
/* ------------------------------------------------------------------ */
function errorMessage(data) {
  if (!data) return "";
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data.detail)) return data.detail.map((d) => d.msg || "").filter(Boolean).join(", ");
  if (typeof data.error === "string") return data.error;
  if (typeof data.message === "string") return data.message;
  return "";
}

function applyResponse(data, { historyText }) {
  const mood = MOODS.includes(data?.mood) ? data.mood : "happy";
  let shown;
  if (data?.display !== undefined && data?.display !== null && data.display !== "") shown = String(data.display);
  else if (data?.result !== undefined && data?.result !== null) shown = typeof data.result === "number" ? formatNumber(data.result) : String(data.result);
  else shown = "Hmm?";

  state.current = shown;
  state.lastResultText = data?.result !== undefined && data?.result !== null ? String(data.result) : shown;
  state.justEvaluated = true;
  state.expr = "";
  setHistory(historyText);
  render();
  bump();

  setMood(mood);
  say(data?.quip || `Ta-da! ${shown}`);

  const egg = badgeLabel(data?.easterEgg);
  const badge = badgeLabel(data?.badge) || egg;
  showBadge(badge);
  if (egg) els.badge.dataset.easterEgg = String(typeof data.easterEgg === "object" ? egg : data.easterEgg);
  else delete els.badge.dataset.easterEgg;
  els.badge.classList.toggle("easter-egg", Boolean(egg));

  if (badge) {
    confetti(mood === "hero" ? 170 : 120);
    play("fanfare");
  } else if (mood === "dizzy") {
    shake();
    play("dizzy");
  } else if (mood === "silly") {
    play("boing");
  } else if (mood === "hero") {
    confetti(140);
    play("fanfare");
  } else {
    play("chime");
  }
}

function showLocalProblem(msg, quip) {
  state.current = msg;
  render();
  shake();
  setMood("silly");
  say(quip);
  play("boing");
}

/* ------------------------------------------------------------------ */
/* Equals & fun functions                                              */
/* ------------------------------------------------------------------ */
function currentNumericValue() {
  // Prefer the numeric result; otherwise evaluate what's typed; otherwise the shown number.
  const candidates = [];
  if (state.justEvaluated) candidates.push(state.lastResultText);
  if (state.expr) {
    try { candidates.push(evaluate(state.expr)); } catch {}
  }
  candidates.push(state.current, lastNumberToken());
  for (const c of candidates) {
    if (c === "" || c === null || c === undefined) continue;
    const n = Number(String(c).replace(/−/g, "-"));
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

async function pressEquals() {
  if (state.busy) return;
  let expr = state.expr;
  if (state.justEvaluated && !expr) {
    play("pop");
    return;
  }
  if (!expr) {
    play("pop");
    say("Type some numbers first, silly! 😄");
    setMood("silly");
    return;
  }
  // trim trailing operators / dangling dot
  expr = expr.replace(/[×÷+\-.]+$/, "");
  if (!expr || expr === "-") {
    showLocalProblem("Hmm?", "That equation needs more numbers! 🧮");
    return;
  }
  play("pop");
  state.busy = true;
  const apiExpr = expandPercent(expr.replace(/×/g, "*").replace(/÷/g, "/"));
  try {
    const r = await callBackend("/api/calculate", { expression: apiExpr });
    if (r.live && (!r.httpError || (r.data && typeof r.data === "object" && (r.data.quip || r.data.display)))) {
      // Live backend answered (including its own cartoon error responses, e.g. 400 "Huh?!").
      setMode("live");
      applyResponse(r.data, { historyText: `${expr} =` });
    } else if (r.live) {
      setMode("live");
      applyResponse(localCalculate(expr), { historyText: `${expr} =` });
    } else {
      setMode("offline");
      applyResponse(localCalculate(expr), { historyText: `${expr} =` });
    }
  } finally {
    state.busy = false;
  }
}

const FUN_LABELS = { power_level: "⚡ Power Level", snack_split: "🍕 Snack Split", magic_dice: "🎲 Magic Dice" };

async function pressFun(fn) {
  if (state.busy) return;
  play("fun");
  const value = currentNumericValue();
  const baseText = formatNumber(value);
  state.busy = true;
  try {
    const r = await callBackend("/api/fun-function", { fn, value });
    const historyText = `${FUN_LABELS[fn] || fn}(${baseText})`;
    if (r.live && (!r.httpError || (r.data && typeof r.data === "object" && (r.data.quip || r.data.display)))) {
      setMode("live");
      applyResponse(r.data, { historyText });
    } else if (r.live) {
      setMode("live");
      applyResponse(localFun(fn, value), { historyText });
    } else {
      setMode("offline");
      applyResponse(localFun(fn, value), { historyText });
    }
  } finally {
    state.busy = false;
  }
}

/* ------------------------------------------------------------------ */
/* Input wiring                                                        */
/* ------------------------------------------------------------------ */
function flashKey(btn) {
  if (!btn) return;
  btn.classList.add("pressed");
  setTimeout(() => btn.classList.remove("pressed"), 130);
}

document.querySelector(".calc").addEventListener("click", (e) => {
  const btn = e.target.closest("button.key");
  if (!btn) return;
  ctx(); // unlock audio on user gesture
  if (btn.dataset.digit !== undefined) inputDigit(btn.dataset.digit);
  else if (btn.dataset.op) inputOp(btn.dataset.op);
  else if (btn.dataset.fn) pressFun(btn.dataset.fn);
  else if (btn.dataset.action === "dot") inputDot();
  else if (btn.dataset.action === "percent") inputPercent();
  else if (btn.dataset.action === "back") backspace();
  else if (btn.dataset.action === "clear") clearAll();
  else if (btn.dataset.action === "equals") pressEquals();
});

function keyButtonFor(k) {
  if (/^\d$/.test(k)) return document.querySelector(`[data-digit="${k}"]`);
  if (k === ".") return document.querySelector('[data-action="dot"]');
  if (k === "%") return document.querySelector('[data-action="percent"]');
  if (k === "+") return document.querySelector('[data-op="+"]');
  if (k === "-") return document.querySelector('[data-op="-"]');
  if (k === "*" || k === "x" || k === "X" || k === "×") return document.querySelector('[data-op="×"]');
  if (k === "/" || k === "÷") return document.querySelector('[data-op="÷"]');
  if (k === "Enter" || k === "=") return document.querySelector('[data-action="equals"]');
  if (k === "Backspace") return document.querySelector('[data-action="back"]');
  if (k === "Escape" || k === "c" || k === "C" || k === "Delete") return document.querySelector('[data-action="clear"]');
  return null;
}

window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  const btn = keyButtonFor(k);
  if (!btn) return;
  if (k === "Enter" && document.activeElement === els.soundToggle) return;
  if (k === "/" || k === "Backspace" || k === "Enter") e.preventDefault();
  ctx();
  flashKey(btn);
  btn.click();
});

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */
renderSoundToggle();
render();
setHistory("");
setMood("idle");

pingBackend().then((ok) => setMode(ok ? "live" : "offline"));
// re-check occasionally so the indicator follows the backend coming up/down
setInterval(() => { if (!state.busy) pingBackend().then((ok) => setMode(ok ? "live" : "offline")); }, 15000);

// expose for debugging / tests
window.ToonCalc = { state, localCalculate, localFun, evaluate };

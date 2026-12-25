const express = require("express");
const cors = require("cors");
const { evaluate } = require("./parser");

const app = express();
const PORT = Number(process.env.PORT) || 8001;

app.use(cors({ origin: "*", methods: ["GET", "POST", "OPTIONS"], allowedHeaders: ["Content-Type"] }));
app.options("*", cors({ origin: "*", methods: ["GET", "POST", "OPTIONS"], allowedHeaders: ["Content-Type"] }));
app.use(express.json({ limit: "10kb" }));

const MOODS = ["happy", "amazed", "dizzy", "silly", "hero"];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function fmt(n) {
  if (Number.isInteger(n)) return String(n);
  return String(Math.round(n * 1e6) / 1e6);
}

const DEFAULT_QUIPS = [
  "Ta-da! Your calculator sidekick did the math! ✨",
  "Boop boop! Numbers crunched with cartoon sparkle! 🌟",
  "Math magic complete! High five, hero! 🙌",
  "Beep-boop! The toon brain says that's the answer! 🤖",
  "Zoom! Solved faster than a speeding anime protagonist! 💨",
];

function describeResult(value) {
  const display = fmt(value);
  if (value === 0) {
    return { display: "0", quip: "Poof! The ninja vanished with your answer... just kidding, it's zero! 🥷💨", mood: "silly", easterEgg: "ninja_vanish" };
  }
  if (value === 42) {
    return { display, quip: "42! The Answer to Life, the Universe, and Everything... according to a very wise cartoon dolphin! 🐬", mood: "amazed", easterEgg: "answer_42" };
  }
  if (value === 100) {
    return { display, quip: "100! Perfect score! Gold star sticker for you! ⭐💯", mood: "amazed", easterEgg: "perfect_100" };
  }
  if (value === 777) {
    return { display, quip: "777! Triple lucky sevens! Jackpot, lucky charm! 🎰🍀", mood: "amazed", easterEgg: "lucky_777" };
  }
  if (value === 7) {
    return { display, quip: "Lucky number 7! The dragon balls are glowing! 🐉", mood: "happy", easterEgg: "lucky_7" };
  }
  if (value > 9000) {
    return { display, quip: "IT'S OVER 9000! Your power level is breaking the scanner! 💥🦸", mood: "hero", easterEgg: "over_9000" };
  }
  if (Math.abs(value) >= 1e12) {
    return { display, quip: "Whoa, that's a GIGANTIC number! Even the giant robot is impressed! 🤖🏔️", mood: "amazed", easterEgg: "huge_number" };
  }
  if (value < 0) {
    return { display, quip: "Brrr! You went below zero into the topsy-turvy upside-down land! 🙃❄️", mood: "silly", easterEgg: "negative_flip" };
  }
  if (!Number.isInteger(value)) {
    return { display, quip: "Ooh, a decimal! You sliced the number like a pizza ninja! 🍕🥷", mood: "silly", easterEgg: "decimal_slice" };
  }
  return { display, quip: pick(DEFAULT_QUIPS), mood: "happy", easterEgg: null };
}

function invalidCalc(res, message, quip) {
  return res.status(400).json({
    error: message,
    result: null,
    display: "Huh?!",
    quip: quip || "Hmm, my cartoon brain got tangled! Try something like 12+8. 🤔",
    mood: "dizzy",
    easterEgg: null,
  });
}

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

app.post("/api/calculate", (req, res) => {
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) return invalidCalc(res, "request body must be a JSON object");
  const { expression } = body;
  if (expression === undefined || expression === null) return invalidCalc(res, "expression is required");
  if (typeof expression !== "string") return invalidCalc(res, "expression must be a string");

  const r = evaluate(expression);
  if (!r.ok) {
    if (r.code === "div_zero") {
      return res.json({
        result: null,
        display: "KABOOM!",
        quip: "KABOOM! You divided by zero and opened a cartoon black hole! Everything got sucked in! 🕳️💥",
        mood: "dizzy",
        easterEgg: "black_hole",
      });
    }
    if (r.code === "empty") return invalidCalc(res, "expression is empty", "You didn't type anything! My buttons are lonely. 🥺");
    if (r.code === "too_long") return invalidCalc(res, r.error, "Whoa, that's a super-long expression! My tiny toon brain needs a nap. 😴");
    if (r.code === "huge_exponent") return invalidCalc(res, r.error, "That exponent is bigger than a mountain! Let's keep it under 100. 🏔️");
    if (r.code === "overflow") return invalidCalc(res, r.error, "That answer is so huge it flew off into space! 🚀");
    return invalidCalc(res, r.error || "invalid expression");
  }
  const d = describeResult(r.value);
  return res.json({ result: r.value, display: d.display, quip: d.quip, mood: d.mood, easterEgg: d.easterEgg });
});

function badFun(res, message, quip) {
  return res.status(400).json({
    error: message,
    result: null,
    display: "Huh?!",
    quip: quip || "Oops! Check your fun-function inputs, hero! 🤔",
    mood: "dizzy",
    badge: "Confused Calculator",
  });
}

function powerLevel(value) {
  const p = Math.abs(value);
  let title, badge, mood, quip;
  if (p === 0) { title = "Sleepy Pebble"; badge = "😴 Sleepy Pebble"; mood = "silly"; quip = "Power level... zero?! Are you napping, little hero? Wake up and power up! 😴"; }
  else if (p < 10) { title = "Tiny Sprout"; badge = "🌱 Tiny Sprout"; mood = "happy"; quip = `Power level ${fmt(p)}! A tiny sprout of energy, but every hero starts small! 🌱`; }
  else if (p < 100) { title = "Rookie Ninja"; badge = "🥷 Rookie Ninja"; mood = "happy"; quip = `Power level ${fmt(p)}! Rookie ninja in training, keep practicing those flips! 🥷`; }
  else if (p < 1000) { title = "Cartoon Captain"; badge = "🦸 Cartoon Captain"; mood = "happy"; quip = `Power level ${fmt(p)}! Cartoon Captain reporting for snack duty! 🦸`; }
  else if (p <= 9000) { title = "Super Saiyan Sidekick"; badge = "⚡ Super Saiyan Sidekick"; mood = "amazed"; quip = `Power level ${fmt(p)}! Your hair is starting to glow... amazing! ⚡`; }
  else if (p < 1e6) { title = "Over 9000 Legend"; badge = "💥 Over 9000 Legend"; mood = "hero"; quip = `IT'S OVER 9000! Power level ${fmt(p)}! The scanner just exploded! 💥`; }
  else { title = "Galactic Toon Titan"; badge = "🌌 Galactic Toon Titan"; mood = "hero"; quip = `Power level ${fmt(p)}! A Galactic Toon Titan shakes the whole universe! 🌌`; }
  if (value < 0) quip += " (Psst... negative power? You're powering up in reverse! 🙃)";
  return { result: p, display: `Power Level: ${fmt(p)} — ${title}`, quip, mood, badge };
}

function snackSplit(value, friends) {
  const each = Math.round((value / friends) * 1e6) / 1e6;
  const whole = Math.floor(value / friends);
  const leftover = Math.round((value - whole * friends) * 1e6) / 1e6;
  let quip = `Snack time! ${fmt(value)} treats split among ${fmt(friends)} friends = ${fmt(each)} each! 🍕🍬`;
  if (leftover > 0 && Number.isInteger(value) && Number.isInteger(friends)) {
    quip += ` And ${fmt(leftover)} left over for the hungry cartoon dog! 🐶`;
  }
  if (value < 0) quip = "Negative snacks?! Did someone eat snacks that don't exist? Silly! 🙃";
  return {
    result: each,
    display: `${fmt(each)} each`,
    quip,
    mood: value < 0 ? "silly" : "happy",
    badge: "🍕 Snack Splitter",
  };
}

function magicDice(value) {
  const roll = Math.floor(Math.random() * 6) + 1;
  const bonus = Math.round(value * roll * 100) / 100;
  const faces = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
  const quips = {
    1: "Rolled a 1! The dice tripped over its own shoes! 🤭",
    2: "Rolled a 2! Double trouble, double giggles! 😄",
    3: "Rolled a 3! Three cheers for you! 🎉",
    4: "Rolled a 4! A lucky square of cartoon cheese! 🧀",
    5: "Rolled a 5! High five from the magic dice! ✋",
    6: "Rolled a 6! SUPER roll! The dice is doing a victory dance! 💃",
  };
  return {
    result: bonus,
    display: `${faces[roll - 1]} Rolled ${roll} → ${fmt(bonus)}`,
    quip: `${quips[roll]} Magic bonus: ${fmt(value)} × ${roll} = ${fmt(bonus)}! 🎲✨`,
    mood: roll === 6 ? "amazed" : "silly",
    badge: roll === 6 ? "🎲 Super Roller" : "🎲 Magic Dice Roller",
    roll,
  };
}

app.post("/api/fun-function", (req, res) => {
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) return badFun(res, "request body must be a JSON object");
  const { fn, value } = body;
  let { friends } = body;
  if (typeof fn !== "string" || !["power_level", "snack_split", "magic_dice"].includes(fn)) {
    return badFun(res, "unknown fn: must be one of power_level, snack_split, magic_dice");
  }
  if (typeof value !== "number" || !Number.isFinite(value)) return badFun(res, "value must be a finite number");
  if (Math.abs(value) > 1e12) return badFun(res, "value is too large (max absolute value 1e12)");

  if (fn === "power_level") return res.json(powerLevel(value));
  if (fn === "magic_dice") return res.json(magicDice(value));

  // snack_split
  if (friends === undefined || friends === null) friends = 4;
  if (typeof friends !== "number" || !Number.isFinite(friends)) return badFun(res, "friends must be a finite number");
  if (friends <= 0) return badFun(res, "friends must be greater than 0", "Zero friends to share with? Invite some cartoon buddies first! 🧸");
  if (friends > 1e9) return badFun(res, "friends is too large");
  return res.json(snackSplit(value, friends));
});

app.use((req, res) => res.status(404).json({ error: "not found", result: null, display: "Huh?!", quip: "That page ran off to cartoon land! 🏃", mood: "dizzy", easterEgg: null }));

// JSON parse errors etc.
app.use((err, req, res, next) => {
  if (err && (err.type === "entity.parse.failed" || err.type === "entity.too.large" || err instanceof SyntaxError)) {
    return res.status(400).json({ error: "invalid JSON body", result: null, display: "Huh?!", quip: "That message got scrambled like anime noodles! 🍜", mood: "dizzy", easterEgg: null });
  }
  console.error(err);
  return res.status(500).json({ error: "internal server error" });
});

if (require.main === module) {
  app.listen(PORT, "0.0.0.0", () => console.log(`ToonCalc backend listening on port ${PORT}`));
}

module.exports = { app, MOODS };

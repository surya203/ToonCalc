const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { app } = require("./server");
const { evaluate } = require("./parser");

let server, base;
before(async () => {
  await new Promise((r) => { server = app.listen(0, "127.0.0.1", r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function post(path, body, raw) {
  const res = await fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: raw !== undefined ? raw : JSON.stringify(body),
  });
  return { status: res.status, headers: res.headers, json: await res.json() };
}
const calc = (expression) => post("/api/calculate", { expression });
const MOODS = ["happy", "amazed", "dizzy", "silly", "hero"];

function checkCalcShape(j) {
  for (const k of ["result", "display", "quip", "mood", "easterEgg"]) assert.ok(k in j, `missing ${k}`);
  assert.ok(MOODS.includes(j.mood), `bad mood ${j.mood}`);
  assert.equal(typeof j.display, "string");
  assert.equal(typeof j.quip, "string");
}

test("GET /api/health", async () => {
  const res = await fetch(base + "/api/health");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "ok" });
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
});

test("CORS headers on POST", async () => {
  const r = await calc("1+1");
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
});

test("CORS preflight OPTIONS", async () => {
  for (const p of ["/api/calculate", "/api/fun-function"]) {
    const res = await fetch(base + p, {
      method: "OPTIONS",
      headers: { Origin: "http://example.com", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "Content-Type" },
    });
    assert.ok([200, 204].includes(res.status));
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    const methods = res.headers.get("access-control-allow-methods") || "";
    for (const m of ["GET", "POST", "OPTIONS"]) assert.ok(methods.includes(m), `methods missing ${m}`);
    assert.match(res.headers.get("access-control-allow-headers") || "", /Content-Type/i);
  }
});

const arith = [
  ["12+8", 20], ["12 + 8", 20], ["20-5", 15], ["6*7", 42 - 0 === 42 ? 42 : 42], ["6×7", 42], ["84÷4", 21],
  ["10−3", 7], ["2+3*4", 14], ["(2+3)*4", 20], ["((1+2)*(3+4))", 21], ["-5+3", -2], ["--5", 5],
  ["+7", 7], ["3*-2", -6], ["3*−2", -6], [".5+.25", 0.75], ["1.5*2", 3], ["0.1+0.2", 0.3],
  ["100/8", 12.5], ["2^10", 1024], ["2**3", 8], ["2^3^2", 512], ["-2^2", -4], ["2^-3", 0.125],
  ["  9   ÷   3  ", 3], ["-(3+4)*2", -14], ["7/2", 3.5],
];
for (const [expr, expected] of arith) {
  test(`calculate "${expr}" = ${expected}`, async () => {
    const r = await calc(expr);
    assert.equal(r.status, 200);
    checkCalcShape(r.json);
    assert.equal(r.json.result, expected);
  });
}

test("regular result default quip", async () => {
  const r = await calc("12+8");
  assert.equal(r.json.display, "20");
  assert.equal(r.json.mood, "happy");
  assert.equal(r.json.easterEgg, null);
  assert.ok(r.json.quip.length > 0);
});

test("divide by zero -> black hole", async () => {
  for (const e of ["5/0", "5÷0", "1/(3-3)", "0/0", "8/0+1"]) {
    const r = await calc(e);
    assert.equal(r.status, 200, e);
    assert.equal(r.json.result, null);
    assert.equal(r.json.display, "KABOOM!");
    assert.equal(r.json.mood, "dizzy");
    assert.equal(r.json.easterEgg, "black_hole");
    assert.match(r.json.quip, /black hole/i);
  }
});

test("over 9000 -> hero", async () => {
  for (const e of ["9001", "100*100", "9000+1"]) {
    const r = await calc(e);
    assert.equal(r.json.easterEgg, "over_9000", e);
    assert.equal(r.json.mood, "hero");
    assert.match(r.json.quip, /OVER 9000/);
  }
  const r = await calc("9000");
  assert.notEqual(r.json.easterEgg, "over_9000");
});

test("zero -> ninja vanish", async () => {
  for (const e of ["5-5", "0", "0*99", "-0", "0.0"]) {
    const r = await calc(e);
    assert.equal(r.json.result, 0, e);
    assert.equal(r.json.easterEgg, "ninja_vanish", e);
    assert.equal(r.json.mood, "silly");
    assert.match(r.json.quip, /ninja/i);
  }
});

test("easter eggs 42, 100, 777, 7", async () => {
  const cases = [["40+2", 42, "answer_42"], ["50+50", 100, "perfect_100"], ["700+77", 777, "lucky_777"], ["3+4", 7, "lucky_7"]];
  for (const [e, v, egg] of cases) {
    const r = await calc(e);
    assert.equal(r.json.result, v);
    assert.equal(r.json.easterEgg, egg);
  }
});

test("negative easter egg", async () => {
  const r = await calc("3-10");
  assert.equal(r.json.result, -7);
  assert.equal(r.json.easterEgg, "negative_flip");
  assert.equal(r.json.mood, "silly");
});

test("decimal easter egg", async () => {
  const r = await calc("5/2");
  assert.equal(r.json.result, 2.5);
  assert.equal(r.json.display, "2.5");
  assert.equal(r.json.easterEgg, "decimal_slice");
});

test("huge negative number easter egg", async () => {
  const r = await calc("-999999999999999");
  assert.equal(r.json.easterEgg, "huge_number");
});

const invalid = ["", "   ", "abc", "2+", "(2+3", "2+3)", "*5", "2 3", "1..2", "5/0/(", "()", "2^^3", "2+", "((", ")", "5 % 2", "1,000"];
for (const e of invalid) {
  test(`invalid expression ${JSON.stringify(e)} -> 400`, async () => {
    const r = await calc(e);
    assert.equal(r.status, 400);
    assert.equal(typeof r.json.error, "string");
    assert.equal(r.json.result, null);
    assert.equal(r.json.display, "Huh?!");
    assert.equal(r.json.mood, "dizzy");
    assert.equal(r.json.easterEgg, null);
  });
}

const injections = [
  "process.exit(1)", "require('fs')", "1;console.log(1)", "__proto__", "constructor",
  "global.process.mainModule", "alert(1)", "1+1; DROP TABLE", "`ls`", "eval(1)",
  "(()=>1)()", "1+Math.random()", "import('fs')", "this", "2**3;process.exit()",
];
for (const e of injections) {
  test(`injection rejected ${JSON.stringify(e)}`, async () => {
    const r = await calc(e);
    assert.equal(r.status, 400);
    assert.equal(r.json.result, null);
  });
}

test("overly long expression rejected", async () => {
  const r = await calc("1+".repeat(150) + "1");
  assert.equal(r.status, 400);
  assert.match(r.json.error, /too long/);
});

test("huge exponent rejected", async () => {
  for (const e of ["9^9^9", "2^101", "10^1000", "2^-500"]) {
    const r = await calc(e);
    assert.equal(r.status, 400, e);
  }
});

test("overflow result rejected", async () => {
  const r = await calc("999999999999999*999999999999999");
  assert.equal(r.status, 400);
});

test("deep nesting does not crash", async () => {
  const r = await calc("(".repeat(90) + "1" + ")".repeat(90));
  assert.ok([200, 400].includes(r.status));
  const h = await fetch(base + "/api/health");
  assert.equal(h.status, 200);
});

test("missing / non-string expression, bad JSON", async () => {
  for (const body of [{}, { expression: 5 }, { expression: null }, { expression: ["1+1"] }, []]) {
    const r = await post("/api/calculate", body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.json.display, "Huh?!");
  }
  const r = await post("/api/calculate", null, "{bad json");
  assert.equal(r.status, 400);
  assert.equal(r.json.error, "invalid JSON body");
});

test("parser unit: no eval usage in source", () => {
  const fs = require("fs");
  for (const f of ["parser.js", "server.js"]) {
    const src = fs.readFileSync(require("path").join(__dirname, f), "utf8");
    assert.doesNotMatch(src, /\beval\s*\(/);
    assert.doesNotMatch(src, /new\s+Function\s*\(/);
  }
});

test("parser unit: direct", () => {
  assert.deepEqual(evaluate("2+2"), { ok: true, value: 4 });
  assert.equal(evaluate("1/0").code, "div_zero");
});

// fun-function
function checkFunShape(j) {
  for (const k of ["result", "display", "quip", "mood", "badge"]) assert.ok(k in j, `missing ${k}`);
  assert.equal(typeof j.result, "number");
  assert.ok(MOODS.includes(j.mood), `bad mood ${j.mood}`);
}

test("power_level tiers", async () => {
  const cases = [[0, "silly"], [5, "happy"], [50, "happy"], [500, "happy"], [5000, "amazed"], [9001, "hero"], [5000000, "hero"]];
  for (const [v, mood] of cases) {
    const r = await post("/api/fun-function", { fn: "power_level", value: v });
    assert.equal(r.status, 200);
    checkFunShape(r.json);
    assert.equal(r.json.result, v);
    assert.equal(r.json.mood, mood, String(v));
    assert.ok(r.json.badge.length > 0);
  }
  const neg = await post("/api/fun-function", { fn: "power_level", value: -50 });
  assert.equal(neg.json.result, 50);
  assert.match(neg.json.quip, /reverse/i);
  const big = await post("/api/fun-function", { fn: "power_level", value: 12000 });
  assert.match(big.json.quip, /OVER 9000/);
});

test("snack_split default friends = 4", async () => {
  const r = await post("/api/fun-function", { fn: "snack_split", value: 12 });
  assert.equal(r.status, 200);
  checkFunShape(r.json);
  assert.equal(r.json.result, 3);
  assert.match(r.json.quip, /4 friends/);
});

test("snack_split custom friends", async () => {
  const r = await post("/api/fun-function", { fn: "snack_split", value: 10, friends: 3 });
  assert.equal(r.status, 200);
  assert.equal(r.json.result, 3.333333);
  assert.match(r.json.quip, /3 friends/);
  assert.match(r.json.quip, /left over/);
  const r2 = await post("/api/fun-function", { fn: "snack_split", value: 7, friends: 2 });
  assert.equal(r2.json.result, 3.5);
});

test("snack_split friends <= 0 -> 400", async () => {
  for (const f of [0, -3]) {
    const r = await post("/api/fun-function", { fn: "snack_split", value: 10, friends: f });
    assert.equal(r.status, 400);
    assert.equal(typeof r.json.error, "string");
  }
  const r = await post("/api/fun-function", { fn: "snack_split", value: 10, friends: "two" });
  assert.equal(r.status, 400);
});

test("magic_dice", async () => {
  for (let i = 0; i < 30; i++) {
    const r = await post("/api/fun-function", { fn: "magic_dice", value: 5 });
    assert.equal(r.status, 200);
    checkFunShape(r.json);
    assert.ok(r.json.roll >= 1 && r.json.roll <= 6);
    assert.equal(r.json.result, 5 * r.json.roll);
  }
  const z = await post("/api/fun-function", { fn: "magic_dice", value: 0 });
  assert.equal(z.json.result, 0);
});

test("fun-function validation", async () => {
  const bad = [
    { fn: "unknown", value: 1 }, { value: 1 }, { fn: "power_level" }, { fn: "power_level", value: "5" },
    { fn: "magic_dice", value: null }, { fn: 5, value: 1 }, { fn: "snack_split", value: "10" },
  ];
  for (const b of bad) {
    const r = await post("/api/fun-function", b);
    assert.equal(r.status, 400, JSON.stringify(b));
    assert.equal(typeof r.json.error, "string");
  }
});

test("unknown route -> 404 JSON", async () => {
  const res = await fetch(base + "/api/nope");
  assert.equal(res.status, 404);
});

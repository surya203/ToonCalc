// Safe recursive-descent math parser. Never executes the input as code.
const MAX_LEN = 200;
const MAX_EXPONENT = 100;
const MAX_ABS_RESULT = 1e15;

class ParseError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code || "invalid";
  }
}

function normalize(src) {
  return src
    .replace(/[\u00d7\u2715\u2716\u22c5]/g, "*") // × ✕ ✖ ⋅
    .replace(/[\u00f7\u2215]/g, "/") // ÷ ∕
    .replace(/[\u2212\u2013\u2014]/g, "-") // − – —
    .replace(/\u002b/g, "+")
    .replace(/\*\*/g, "^");
}

function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i;
      let dots = 0;
      while (j < src.length && /[0-9.]/.test(src[j])) {
        if (src[j] === ".") dots++;
        j++;
      }
      const text = src.slice(i, j);
      if (dots > 1 || text === ".") throw new ParseError(`Hmm, "${text}" isn't a number I know!`);
      tokens.push({ type: "num", value: Number(text) });
      i = j;
      continue;
    }
    if ("+-*/^()".includes(c)) {
      tokens.push({ type: c });
      i++;
      continue;
    }
    throw new ParseError(`Oops! "${c}" isn't a math symbol I can use.`);
  }
  return tokens;
}

function parse(tokens) {
  let pos = 0;
  let sawDivZero = false;
  const peek = () => tokens[pos];
  const eat = (t) => {
    if (peek() && peek().type === t) { pos++; return true; }
    return false;
  };

  function expression() {
    let left = term();
    while (peek() && (peek().type === "+" || peek().type === "-")) {
      const op = tokens[pos++].type;
      const right = term();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }
  function term() {
    let left = unary();
    while (peek() && (peek().type === "*" || peek().type === "/")) {
      const op = tokens[pos++].type;
      const right = unary();
      if (op === "/") {
        if (right === 0) { sawDivZero = true; left = 0; }
        else left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }
  function unary() {
    if (eat("+")) return unary();
    if (eat("-")) return -unary();
    return power();
  }
  function power() {
    const base = primary();
    if (eat("^")) {
      const exp = unary(); // right-associative, allows 2^-3
      if (Math.abs(exp) > MAX_EXPONENT) throw new ParseError("Whoa, that exponent is way too huge!", "huge_exponent");
      const v = Math.pow(base, exp);
      if (Number.isNaN(v)) throw new ParseError("That power gives a mystery number I can't show!");
      return v;
    }
    return base;
  }
  function primary() {
    const t = peek();
    if (!t) throw new ParseError("The expression ends too early!");
    if (t.type === "num") { pos++; return t.value; }
    if (t.type === "(") {
      pos++;
      const v = expression();
      if (!eat(")")) throw new ParseError("A parenthesis is missing its buddy ')'!");
      return v;
    }
    throw new ParseError(`Unexpected "${t.type}" in the expression!`);
  }

  const result = expression();
  if (pos < tokens.length) throw new ParseError(`Unexpected "${tokens[pos].type}" in the expression!`);
  // Syntax errors take precedence; only a fully valid expression reports division by zero.
  if (sawDivZero) throw new ParseError("Division by zero", "div_zero");
  return result;
}

/**
 * Evaluate an expression safely.
 * Returns { ok: true, value } | { ok: false, code: "div_zero" } | { ok: false, code, error }
 */
function evaluate(expression) {
  if (typeof expression !== "string") return { ok: false, code: "invalid", error: "expression must be a string" };
  if (expression.trim() === "") return { ok: false, code: "empty", error: "expression is empty" };
  if (expression.length > MAX_LEN) return { ok: false, code: "too_long", error: `expression is too long (max ${MAX_LEN} characters)` };
  try {
    const tokens = tokenize(normalize(expression));
    if (tokens.length === 0) return { ok: false, code: "empty", error: "expression is empty" };
    const value = parse(tokens);
    if (!Number.isFinite(value) || Math.abs(value) > MAX_ABS_RESULT) {
      return { ok: false, code: "overflow", error: "result is too enormous for this little calculator" };
    }
    // Clean floating point noise and -0
    let v = Math.round(value * 1e10) / 1e10;
    if (Object.is(v, -0)) v = 0;
    return { ok: true, value: v };
  } catch (e) {
    if (e instanceof ParseError) {
      if (e.code === "div_zero") return { ok: false, code: "div_zero" };
      return { ok: false, code: e.code, error: e.message };
    }
    return { ok: false, code: "invalid", error: "invalid expression" };
  }
}

module.exports = { evaluate, MAX_LEN, MAX_EXPONENT };

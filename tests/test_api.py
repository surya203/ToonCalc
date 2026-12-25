"""ToonCalc MVP - backend API tests.

Run:  API_BASE_URL=http://localhost:8001 pytest test_api.py -v
Tests skip (not fail) when the backend is not reachable.
"""
import math

import pytest
import requests

from conftest import (
    API_BASE_URL,
    assert_calc_schema,
    assert_fun_schema,
    calculate,
    egg_active,
    fun,
    result_number,
    text_of,
)

pytestmark = pytest.mark.api

GAG_WORDS = (
    "zero", "0", "oops", "nope", "can't", "cannot", "infinity", "infinite", "∞", "boom",
    "whoa", "uh", "divide", "impossible", "magic", "black hole", "no ", "don't", "not",
)
ERROR_WORDS = (
    "oops", "hmm", "huh", "invalid", "error", "try", "again", "what", "confus", "nope",
    "whoops", "uh", "can't", "cannot", "not", "?", "wrong", "silly", "mix",
)


def _json(resp):
    try:
        return resp.json()
    except ValueError:
        pytest.fail(f"Response is not JSON (status {resp.status_code}): {resp.text[:300]!r}")


# ---------------------------------------------------------------- health
class TestHealth:
    def test_health_returns_200(self, api):
        r = api.get(f"{API_BASE_URL}/api/health", timeout=5)
        assert r.status_code == 200, f"/api/health -> {r.status_code}: {r.text[:200]}"

    def test_health_body_is_readable(self, api):
        r = api.get(f"{API_BASE_URL}/api/health", timeout=5)
        assert r.text.strip(), "health body is empty"
        if "json" in r.headers.get("content-type", ""):
            body = r.json()
            assert isinstance(body, (dict, list, str)), body

    def test_unknown_route_is_not_server_error(self, api):
        r = api.get(f"{API_BASE_URL}/api/does-not-exist", timeout=5)
        assert r.status_code < 500, f"unknown route caused {r.status_code}"


# ---------------------------------------------------------------- calculate: accuracy
ACCURACY = [
    ("2+3", 5),
    ("10-4", 6),
    ("6*7", 42),
    ("6×7", 42),
    ("20/4", 5),
    ("20÷4", 5),
    ("0+0", 0),
    ("7+0", 7),
    ("9*1", 9),
    ("100-100", 0),
    ("3-10", -7),
    ("1.5+2.25", 3.75),
    ("0.1+0.2", 0.3),
    ("2.5*4", 10),
    ("7/2", 3.5),
    ("1/3", 1 / 3),
    ("2+3*4", 14),
    ("(2+3)*4", 20),
    ("10-2*3", 4),
    (" 8 + 2 ", 10),
    ("123", 123),
    ("12.5", 12.5),
    ("999*9", 8991),
]


class TestCalculateAccuracy:
    @pytest.mark.parametrize("expr,expected", ACCURACY, ids=[e.strip() for e, _ in ACCURACY])
    def test_math_accuracy(self, api, expr, expected):
        r = calculate(api, expr)
        assert r.status_code == 200, f"{expr!r} -> {r.status_code}: {r.text[:300]}"
        body = _json(r)
        assert_calc_schema(body)
        got = result_number(body)
        assert got is not None, f"{expr!r}: could not read a numeric result from {body}"
        assert math.isclose(got, expected, rel_tol=1e-6, abs_tol=1e-6), (
            f"{expr!r}: expected {expected}, got {got} ({body})")

    def test_result_zero(self, api):
        body = _json(calculate(api, "4-4"))
        assert_calc_schema(body)
        assert result_number(body) == 0, f"4-4 should be 0: {body}"
        assert body["easterEgg"] != "over_9000", f"0 should not trigger the >9000 easter egg: {body}"

    def test_normal_result_has_no_over_9000_easter_egg(self, api):
        body = _json(calculate(api, "2+2"))
        assert body.get("easterEgg") != "over_9000", f"2+2 should not trigger the over-9000 egg: {body}"

    def test_display_shows_result(self, api):
        body = _json(calculate(api, "6*7"))
        assert "42" in str(body["display"]), f"display should contain 42: {body}"


# ---------------------------------------------------------------- calculate: edge cases
class TestCalculateEdgeCases:
    @pytest.mark.parametrize("expr", ["1/0", "5÷0", "0/0", "8/(4-4)"])
    def test_divide_by_zero_cartoon_gag(self, api, expr):
        r = calculate(api, expr)
        assert r.status_code < 500, f"{expr!r} caused server error {r.status_code}: {r.text[:300]}"
        body = _json(r)
        for k in ("display", "quip"):
            assert k in body, f"{expr!r}: missing {k}: {body}"
        shown = text_of(body, "display", "result").lower()
        assert "nan" not in shown, f"{expr!r}: shows NaN: {body}"
        quip = str(body.get("quip", "")).strip()
        assert quip, f"{expr!r}: divide-by-zero should come with a funny quip: {body}"
        combined = (shown + " " + quip).lower()
        numeric = result_number(body)
        assert numeric is None or not math.isfinite(numeric) or any(w in combined for w in GAG_WORDS), (
            f"{expr!r}: divide-by-zero should show a cartoon gag, got {body}")
        if numeric is not None and math.isfinite(numeric):
            # A finite number is only acceptable if it is clearly not presented as the answer.
            assert any(w in combined for w in GAG_WORDS), f"{expr!r}: looks like a normal answer: {body}"

    @pytest.mark.parametrize("expr,expected", [("9001", 9001), ("9000+1", 9001), ("100*100", 10000), ("9000.5", 9000.5)])
    def test_over_9000_anime_easter_egg(self, api, expr, expected):
        r = calculate(api, expr)
        assert r.status_code == 200, f"{expr!r} -> {r.status_code}"
        body = _json(r)
        assert_calc_schema(body)
        assert math.isclose(result_number(body), expected, rel_tol=1e-9), body
        combined = text_of(body, "quip", "display", "easterEgg").lower()
        assert egg_active(body["easterEgg"]) or "9000" in combined or "over nine" in combined, (
            f"{expr!r} (> 9000) should trigger the anime easter egg: {body}")

    @pytest.mark.parametrize("expr", ["9000", "8999", "42"])
    def test_not_over_9000_no_easter_egg(self, api, expr):
        body = _json(calculate(api, expr))
        assert body.get("easterEgg") != "over_9000", f"{expr} is not > 9000, over-9000 egg should be off: {body}"
        assert "over 9000" not in str(body.get("quip", "")).lower(), f"{expr}: quip claims over 9000: {body}"

    @pytest.mark.parametrize("expr", ["", "abc", "2++", "5+", "*3", "1..2+3", "(2+3", "2+3)", "1/2/"])
    def test_invalid_expression_handled_gracefully(self, api, expr):
        r = calculate(api, expr)
        assert r.status_code < 500, f"invalid {expr!r} caused server error {r.status_code}: {r.text[:300]}"
        body = _json(r)
        if r.status_code == 200:
            msg = text_of(body, "display", "quip").strip()
            assert msg, f"invalid {expr!r}: no message shown: {body}"
            assert "undefined" not in msg.lower() and "nan" not in msg.lower().split(), (
                f"invalid {expr!r}: leaks undefined/NaN: {body}")
        else:
            assert 400 <= r.status_code < 500, f"invalid {expr!r} -> {r.status_code}"

    def test_missing_expression_field(self, api):
        r = api.post(f"{API_BASE_URL}/api/calculate", json={}, timeout=10)
        assert r.status_code < 500, f"missing expression caused {r.status_code}: {r.text[:300]}"

    def test_non_string_expression(self, api):
        r = api.post(f"{API_BASE_URL}/api/calculate", json={"expression": 123}, timeout=10)
        assert r.status_code < 500, f"numeric expression caused {r.status_code}: {r.text[:300]}"

    def test_malformed_json_body(self, api):
        r = requests.post(f"{API_BASE_URL}/api/calculate", data="{not json",
                          headers={"Content-Type": "application/json"}, timeout=10)
        assert r.status_code < 500, f"malformed JSON caused {r.status_code}: {r.text[:300]}"

    def test_very_large_expression_no_crash(self, api):
        r = calculate(api, "9" * 20 + "+" + "9" * 20)
        assert r.status_code < 500, f"large numbers caused {r.status_code}"

    def test_calculate_response_is_json(self, api):
        r = calculate(api, "1+1")
        assert "json" in r.headers.get("content-type", ""), r.headers.get("content-type")

    def test_mood_is_present_on_success(self, api):
        body = _json(calculate(api, "3+4"))
        assert isinstance(body.get("mood"), str) and body["mood"].strip(), body


# ---------------------------------------------------------------- fun functions
FUN_FNS = ["power_level", "snack_split", "magic_dice"]


class TestFunFunctions:
    @pytest.mark.parametrize("fn", FUN_FNS)
    @pytest.mark.parametrize("value", [1, 5, 12, 9001])
    def test_fun_function_schema(self, api, fn, value):
        r = fun(api, fn, value)
        assert r.status_code == 200, f"{fn}({value}) -> {r.status_code}: {r.text[:300]}"
        body = _json(r)
        assert_fun_schema(body)
        assert body["result"] is not None or str(body["display"]).strip(), f"{fn}({value}) gave no result: {body}"

    @pytest.mark.parametrize("fn", FUN_FNS)
    @pytest.mark.parametrize("value", [0, -3, 0.5, 1_000_000])
    def test_fun_function_edge_values_no_crash(self, api, fn, value):
        r = fun(api, fn, value)
        assert r.status_code < 500, f"{fn}({value}) caused {r.status_code}: {r.text[:300]}"
        body = _json(r)
        blob = text_of(body, "result", "display").lower()
        assert "nan" not in blob and "undefined" not in blob, f"{fn}({value}) leaks NaN/undefined: {body}"

    def test_magic_dice_is_dice_like(self, api):
        """Contract doesn't define dice semantics; current backend rolls 1..6 and returns value*roll."""
        seen_rolls = set()
        for _ in range(15):
            body = _json(fun(api, "magic_dice", 6))
            assert_fun_schema(body)
            n = result_number(body)
            assert n is not None, f"magic_dice gave no numeric result: {body}"
            if "roll" in body:
                roll = body["roll"]
                assert isinstance(roll, int) and 1 <= roll <= 6, f"roll should be 1..6: {body}"
                seen_rolls.add(roll)
                assert math.isclose(n, 6 * roll), f"magic_dice(6) result should be 6*roll: {body}"
            else:
                assert 1 <= n <= 36 or n == 6, f"magic_dice(6) unexpected result {n}: {body}"
        if seen_rolls:
            assert len(seen_rolls) > 1, f"magic_dice returned the same roll 15 times: {seen_rolls}"

    def test_snack_split_shares_evenly(self, api):
        """Backend default: split among 4 friends, result = value / 4."""
        body = _json(fun(api, "snack_split", 12))
        n = result_number(body)
        assert n is not None and n >= 0, f"snack_split should give a non-negative share: {body}"
        assert n <= 12, f"each share should not exceed the total: {body}"
        r = fun(api, None, payload={"fn": "snack_split", "value": 12, "friends": 3})
        assert r.status_code < 500
        if r.status_code == 200:
            n3 = result_number(r.json())
            assert n3 is None or math.isclose(n3, 4), f"12 snacks / 3 friends should be 4: {r.json()}"

    def test_snack_split_zero_friends_handled(self, api):
        r = fun(api, None, payload={"fn": "snack_split", "value": 12, "friends": 0})
        assert r.status_code < 500, f"friends=0 caused {r.status_code}"
        blob = r.text.lower()
        assert "nan" not in blob and "infinity" not in blob, f"friends=0 leaks NaN/Infinity: {r.text[:300]}"

    @pytest.mark.parametrize("value,expected", [(5, 5), (0, 0), (-3, 3), (9001, 9001)])
    def test_power_level_value(self, api, value, expected):
        """Backend: power level = abs(value), with a rank badge."""
        body = _json(fun(api, "power_level", value))
        n = result_number(body)
        assert n is not None and math.isclose(n, expected), f"power_level({value}) expected {expected}: {body}"
        assert str(body.get("badge") or "").strip(), f"power_level should award a badge: {body}"

    def test_power_level_over_9000_reference(self, api):
        body = _json(fun(api, "power_level", 9001))
        assert_fun_schema(body)
        combined = text_of(body, "quip", "display", "badge").lower()
        assert "9000" in combined or "legend" in combined or "over" in combined, (
            f"power_level 9001 should reference the over-9000 gag: {body}")

    @pytest.mark.parametrize("fn", ["", "fly", "POWER_LEVELS", "snack split", 42, None])
    def test_invalid_fn_handled(self, api, fn):
        r = fun(api, fn, 5)
        assert r.status_code < 500, f"invalid fn {fn!r} caused {r.status_code}: {r.text[:300]}"
        if r.status_code == 200:
            body = _json(r)
            assert str(body.get("quip", "")).strip() or str(body.get("display", "")).strip(), (
                f"invalid fn {fn!r} returned 200 with no message: {body}")

    def test_missing_fn(self, api):
        r = fun(api, None, payload={"value": 5})
        assert r.status_code < 500, f"missing fn caused {r.status_code}"

    @pytest.mark.parametrize("value", ["abc", None, [1], {"a": 1}])
    def test_invalid_value_handled(self, api, value):
        r = fun(api, "power_level", value)
        assert r.status_code < 500, f"power_level value={value!r} caused {r.status_code}: {r.text[:300]}"

    def test_missing_value(self, api):
        r = fun(api, None, payload={"fn": "magic_dice"})
        assert r.status_code < 500, f"missing value caused {r.status_code}"

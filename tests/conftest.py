"""Shared fixtures/helpers for the ToonCalc MVP test suite."""
import os
import re
import pathlib

import pytest
import requests

API_BASE_URL = os.environ.get("API_BASE_URL", "http://localhost:8001").rstrip("/")
FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:5173").rstrip("/")
ARTIFACTS = pathlib.Path(__file__).parent / "artifacts"
ARTIFACTS.mkdir(exist_ok=True)

CALC_KEYS = {"result", "display", "quip", "mood", "easterEgg"}
FUN_KEYS = {"result", "display", "quip", "mood", "badge"}


def pytest_report_header(config):
    return [f"ToonCalc API_BASE_URL={API_BASE_URL}", f"ToonCalc FRONTEND_URL={FRONTEND_URL}"]


@pytest.fixture(scope="session")
def api():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    try:
        s.get(f"{API_BASE_URL}/api/health", timeout=3)
    except requests.RequestException as exc:
        pytest.skip(f"Backend not reachable at {API_BASE_URL}: {exc.__class__.__name__}")
    return s


def calculate(api, expression):
    return api.post(f"{API_BASE_URL}/api/calculate", json={"expression": expression}, timeout=10)


def fun(api, fn, value=None, payload=None):
    body = payload if payload is not None else {"fn": fn, "value": value}
    return api.post(f"{API_BASE_URL}/api/fun-function", json=body, timeout=10)


def as_number(value):
    """Coerce a result/display value to float, or None."""
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        s = value.strip().replace(",", "")
        m = re.search(r"-?\d+(?:\.\d+)?", s)
        if m and re.fullmatch(r"\s*=?\s*-?\d+(?:\.\d+)?\s*", s):
            return float(m.group())
    return None


def result_number(body):
    """Prefer 'result', fall back to 'display'."""
    n = as_number(body.get("result"))
    if n is None:
        n = as_number(body.get("display"))
    return n


def text_of(body, *keys):
    return " ".join(str(body.get(k, "")) for k in keys if body.get(k) is not None)


def assert_calc_schema(body):
    missing = CALC_KEYS - set(body)
    assert not missing, f"calculate response missing keys {sorted(missing)}: {body}"
    assert isinstance(body["display"], (str, int, float)), f"display should be string/number: {body}"
    assert isinstance(body["quip"], str) and body["quip"].strip(), f"quip should be a non-empty string: {body}"
    assert isinstance(body["mood"], str) and body["mood"].strip(), f"mood should be a non-empty string: {body}"
    assert isinstance(body["easterEgg"], (bool, str, dict)) or body["easterEgg"] is None, (
        f"easterEgg should be bool/str/object/null: {body}")


def assert_fun_schema(body):
    missing = FUN_KEYS - set(body)
    assert not missing, f"fun-function response missing keys {sorted(missing)}: {body}"
    assert isinstance(body["quip"], str) and body["quip"].strip(), f"quip should be a non-empty string: {body}"
    assert isinstance(body["mood"], str) and body["mood"].strip(), f"mood should be a non-empty string: {body}"
    badge = body["badge"]
    assert badge is None or isinstance(badge, (str, dict, bool)), f"badge should be str/object/bool/null: {body}"


def egg_active(value):
    if value is None or value is False:
        return False
    if isinstance(value, str):
        return value.strip().lower() not in ("", "false", "none", "null", "0")
    return bool(value)

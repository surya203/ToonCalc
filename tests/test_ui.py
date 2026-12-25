"""ToonCalc MVP - frontend UI end-to-end tests (pytest + Playwright, system Chrome).

Run:  FRONTEND_URL=http://localhost:5173 pytest test_ui.py -v
Screenshots of key states are saved to tests/artifacts/.
Tests skip (not fail) when the frontend is not reachable.
"""
import os
import re
import urllib.request

import pytest
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

from conftest import ARTIFACTS, FRONTEND_URL

pytestmark = pytest.mark.ui

DESKTOP = {"width": 1280, "height": 800}
MOBILE = {"width": 390, "height": 844}

KEYS = {
    "0": r"^\s*0\s*$", "1": r"^\s*1\s*$", "2": r"^\s*2\s*$", "3": r"^\s*3\s*$",
    "4": r"^\s*4\s*$", "5": r"^\s*5\s*$", "6": r"^\s*6\s*$", "7": r"^\s*7\s*$",
    "8": r"^\s*8\s*$", "9": r"^\s*9\s*$",
    "+": r"^\s*(\+|＋|➕|plus|add)\s*$",
    "-": r"^\s*(-|−|–|➖|minus|subtract)\s*$",
    "*": r"^\s*(×|✕|✖|x|\*|✖️|multiply|times)\s*$",
    "/": r"^\s*(÷|➗|/|÷|divide)\s*$",
    "=": r"^\s*(=|＝|equals?)\s*$",
    ".": r"^\s*(\.|．|,|dot|decimal|point)\s*$",
    "C": r"^\s*(C|AC|CE|clear|all clear|reset|🧹.*)\s*$",
    "BS": r"^\s*(⌫|←|⬅|⇦|DEL|delete|backspace|back|<-|⌫.*)\s*$",
}
ARIA = {
    "+": r"plus|add", "-": r"minus|subtract", "*": r"multiply|times", "/": r"divide",
    "=": r"equal", ".": r"decimal|dot|point", "C": r"clear|reset", "BS": r"backspace|delete",
}
FUN = {
    "power_level": r"power\s*level",
    "snack_split": r"snack\s*split",
    "magic_dice": r"magic\s*dice",
}
CLICKABLE = "button, [role=button], input[type=button], input[type=submit], a, .btn, .key, .button"


def _reachable(url):
    try:
        with urllib.request.urlopen(url, timeout=3) as r:
            return r.status < 500
    except Exception:
        return False


@pytest.fixture(scope="session")
def browser():
    if not _reachable(FRONTEND_URL):
        pytest.skip(f"Frontend not reachable at {FRONTEND_URL}")
    with sync_playwright() as p:
        launch_kwargs = {"headless": True}
        channel = os.environ.get("BROWSER_CHANNEL", "chrome")
        try:
            b = p.chromium.launch(channel=channel, **launch_kwargs)
        except Exception:
            b = p.chromium.launch(**launch_kwargs)
        yield b
        b.close()


class App:
    def __init__(self, page, errors):
        self.page = page
        self.errors = errors

    # ---------- locating
    def _candidates(self):
        return self.page.locator(CLICKABLE)

    def find_key(self, key):
        pat = re.compile(KEYS[key], re.I)
        loc = self._candidates()
        n = loc.count()
        for i in range(n):
            el = loc.nth(i)
            try:
                if not el.is_visible():
                    continue
                label = (el.inner_text() or "").strip()
                if not label:
                    label = (el.get_attribute("value") or "").strip()
                if pat.match(label):
                    return el
            except Exception:
                continue
        # aria-label / title / data-* fallbacks
        names = [key] if key.isdigit() else []
        aria = ARIA.get(key)
        for i in range(n):
            el = loc.nth(i)
            try:
                if not el.is_visible():
                    continue
                attrs = " ".join(filter(None, [
                    el.get_attribute("aria-label"), el.get_attribute("title"),
                    el.get_attribute("data-key"), el.get_attribute("data-value"),
                    el.get_attribute("data-testid"),
                ]))
                if not attrs:
                    continue
                if key.isdigit():
                    if re.search(rf"(^|\D){key}(\D|$)", attrs) and not re.search(r"power|snack|dice", attrs, re.I):
                        txt = (el.inner_text() or "").strip()
                        if txt == key or not txt:
                            return el
                elif aria and re.search(aria, attrs, re.I):
                    return el
                elif key == "C" and re.search(r"\bclear\b", attrs, re.I):
                    return el
            except Exception:
                continue
        return None

    def press(self, key):
        el = self.find_key(key)
        assert el is not None, f"Could not find calculator key {key!r} on the page"
        el.click()
        self.page.wait_for_timeout(120)

    def type_seq(self, seq):
        """seq is a list of keys, e.g. ['1','2','+','3','=']."""
        for k in seq:
            self.press(k)

    def find_fun(self, fn):
        pat = re.compile(FUN[fn], re.I)
        loc = self._candidates()
        for i in range(loc.count()):
            el = loc.nth(i)
            try:
                if not el.is_visible():
                    continue
                blob = " ".join(filter(None, [el.inner_text(), el.get_attribute("aria-label"),
                                              el.get_attribute("title"), el.get_attribute("data-fn")]))
                if pat.search(blob.replace("_", " ")):
                    return el
            except Exception:
                continue
        alt = self.page.get_by_text(pat)
        for i in range(alt.count()):
            if alt.nth(i).is_visible():
                return alt.nth(i)
        return None

    def press_fun(self, fn):
        el = self.find_fun(fn)
        assert el is not None, f"Could not find fun button {fn!r}"
        el.click()
        self.page.wait_for_timeout(400)

    def clear(self):
        el = self.find_key("C")
        if el is not None:
            el.click()
            self.page.wait_for_timeout(150)
        else:
            self.page.reload()
            self.page.wait_for_load_state("networkidle")

    # ---------- reading
    def display_text(self):
        sels = [
            "[data-testid*=display i]", "[data-testid*=screen i]", "#display", "#screen",
            ".display", ".screen", "[class*=display i]", "[class*=screen i]",
            "output", "[role=status]", "input[readonly]", ".calculator input",
        ]
        for s in sels:
            loc = self.page.locator(s)
            for i in range(min(loc.count(), 5)):
                el = loc.nth(i)
                try:
                    if not el.is_visible():
                        continue
                    tag = el.evaluate("e => e.tagName.toLowerCase()")
                    txt = el.input_value() if tag in ("input", "textarea") else el.inner_text()
                    if txt is not None and txt.strip() != "":
                        return txt.strip()
                except Exception:
                    continue
        return ""

    def body_text(self):
        return self.page.locator("body").inner_text()

    def quip_text(self):
        sels = [
            "[data-testid*=quip i]", "[data-testid*=speech i]", "[data-testid*=bubble i]",
            "[class*=speech i]", "[class*=bubble i]", "[class*=quip i]", "[aria-live]",
        ]
        for s in sels:
            loc = self.page.locator(s)
            for i in range(min(loc.count(), 5)):
                el = loc.nth(i)
                try:
                    if el.is_visible() and el.inner_text().strip():
                        return el.inner_text().strip()
                except Exception:
                    continue
        return ""

    def mood(self):
        sels = ["[data-mood]", "[data-testid*=mascot i]", "[class*=mascot i]", "[id*=mascot i]",
                "img[alt*=mascot i]", "[class*=character i]"]
        for s in sels:
            loc = self.page.locator(s)
            for i in range(min(loc.count(), 5)):
                el = loc.nth(i)
                try:
                    info = el.evaluate(
                        "e => [e.getAttribute('data-mood'), e.className && e.className.toString(), "
                        "e.getAttribute('alt'), e.getAttribute('src'), e.textContent].join('|')")
                    return s + "::" + (info or "")
                except Exception:
                    continue
        return ""

    def mascot_visible(self):
        sels = ["[data-testid*=mascot i]", "[class*=mascot i]", "[id*=mascot i]", "img[alt*=mascot i]",
                "[class*=character i]", "[aria-label*=mascot i]", "svg[class*=mascot i]", "canvas"]
        for s in sels:
            loc = self.page.locator(s)
            for i in range(min(loc.count(), 5)):
                try:
                    if loc.nth(i).is_visible():
                        box = loc.nth(i).bounding_box()
                        if box and box["width"] > 10 and box["height"] > 10:
                            return True
                except Exception:
                    continue
        return False

    def bubble_visible(self):
        sels = ["[data-testid*=quip i]", "[data-testid*=speech i]", "[data-testid*=bubble i]",
                "[class*=speech i]", "[class*=bubble i]", "[class*=quip i]", "[aria-live]"]
        for s in sels:
            loc = self.page.locator(s)
            for i in range(min(loc.count(), 5)):
                try:
                    if loc.nth(i).is_visible():
                        return True
                except Exception:
                    continue
        return False

    def shot(self, name):
        self.page.screenshot(path=str(ARTIFACTS / f"{name}.png"), full_page=True)

    def numbers_in_display(self):
        return re.findall(r"-?\d+(?:\.\d+)?", self.display_text().replace(",", ""))


def _open(browser, viewport):
    ctx = browser.new_context(viewport=viewport)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.on("console", lambda m: errors.append(f"console.error: {m.text}") if m.type == "error" else None)
    page.goto(FRONTEND_URL, wait_until="networkidle", timeout=20000)
    return ctx, App(page, errors)


@pytest.fixture
def app(browser):
    ctx, a = _open(browser, DESKTOP)
    yield a
    ctx.close()


@pytest.fixture
def mobile_app(browser):
    ctx, a = _open(browser, MOBILE)
    yield a
    ctx.close()


def _shows_number(app, expected, tol=1e-6):
    txt = app.display_text()
    nums = [float(n) for n in re.findall(r"-?\d+(?:\.\d+)?", txt.replace(",", ""))]
    if "-" in txt and nums and not any(abs(n - expected) <= tol for n in nums):
        nums += [-n for n in nums]
    # repeating decimals may be rounded in display
    return any(abs(n - expected) <= max(tol, 1e-3) for n in nums), txt


def _calc(app, seq):
    app.clear()
    app.type_seq(seq)
    app.page.wait_for_timeout(500)
    return app.display_text()


# ------------------------------------------------------------------ layout / load
class TestLayout:
    def test_page_loads_with_title_or_content(self, app):
        assert app.body_text().strip(), "page body is empty"
        app.shot("01_initial_desktop")

    def test_all_digit_and_operator_keys_present(self, app):
        missing = [k for k in ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "+", "-", "*", "/", "=", "."]
                   if app.find_key(k) is None]
        assert not missing, f"missing keys: {missing}"

    def test_clear_and_backspace_present(self, app):
        assert app.find_key("C") is not None, "clear (C/AC) button not found"
        assert app.find_key("BS") is not None, "backspace button not found"

    @pytest.mark.parametrize("fn", list(FUN))
    def test_fun_buttons_present(self, app, fn):
        assert app.find_fun(fn) is not None, f"fun button {fn} not found"

    def test_mascot_and_speech_bubble_visible_desktop(self, app):
        assert app.mascot_visible(), "mascot not visible on desktop"
        assert app.bubble_visible(), "speech bubble / quip not visible on desktop"

    def test_no_horizontal_overflow_desktop(self, app):
        overflow = app.page.evaluate(
            "() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert overflow <= 1, f"horizontal overflow of {overflow}px on desktop"

    def test_mobile_layout(self, mobile_app):
        a = mobile_app
        a.shot("02_initial_mobile")
        overflow = a.page.evaluate(
            "() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert overflow <= 1, f"horizontal overflow of {overflow}px on mobile"
        assert a.mascot_visible(), "mascot not visible on mobile"
        assert a.bubble_visible(), "speech bubble not visible on mobile"
        missing = [k for k in ["0", "5", "9", "+", "=", "C"] if a.find_key(k) is None]
        assert not missing, f"mobile missing keys: {missing}"

    def test_kid_friendly_tap_targets(self, app):
        small = []
        for k in ["0", "1", "5", "9", "+", "-", "*", "/", "="]:
            el = app.find_key(k)
            if el is None:
                continue
            box = el.bounding_box()
            if box and (box["width"] < 36 or box["height"] < 36):
                small.append((k, round(box["width"]), round(box["height"])))
        assert not small, f"keys smaller than 36px (hard for kids to tap): {small}"

    def test_display_text_is_readable(self, app):
        size = app.page.evaluate("""() => {
            const sels = ['[data-testid*=display i]', '#display', '.display', '[class*=display i]', 'output'];
            for (const s of sels) { const e = document.querySelector(s); if (e) return parseFloat(getComputedStyle(e).fontSize); }
            return null; }""")
        if size is not None:
            assert size >= 20, f"display font size {size}px is small for kids"

    def test_no_console_or_page_errors_on_load(self, app):
        app.page.wait_for_timeout(500)
        assert not app.errors, f"errors on load: {app.errors}"


# ------------------------------------------------------------------ math
UI_MATH = [
    (["1", "2", "+", "3", "0", "="], 42),
    (["5", "0", "-", "8", "="], 42),
    (["6", "*", "7", "="], 42),
    (["8", "4", "/", "2", "="], 42),
    (["1", ".", "5", "+", "2", ".", "2", "5", "="], 3.75),
    (["0", ".", "1", "+", "0", ".", "2", "="], 0.3),
    (["7", "/", "2", "="], 3.5),
    (["9", "-", "9", "="], 0),
    (["3", "-", "1", "0", "="], -7),
]


class TestMath:
    @pytest.mark.parametrize("seq,expected", UI_MATH, ids=["".join(s) for s, _ in UI_MATH])
    def test_basic_math(self, app, seq, expected):
        _calc(app, seq)
        ok, txt = _shows_number(app, expected)
        app.shot("math_" + "".join(seq).replace("*", "x").replace("/", "div").replace(".", "dot"))
        assert ok, f"{''.join(seq)} should show {expected}, display reads {txt!r}"

    def test_result_zero(self, app):
        _calc(app, ["4", "-", "4", "="])
        ok, txt = _shows_number(app, 0)
        app.shot("edge_result_zero")
        assert ok, f"4-4 should show 0, display reads {txt!r}"

    def test_clear_resets_display(self, app):
        app.clear()
        app.type_seq(["1", "2", "3"])
        app.press("C")
        txt = app.display_text()
        assert txt.strip() in ("0", "", "0."), f"after clear display should be 0/empty, got {txt!r}"

    def test_backspace_removes_last_digit(self, app):
        app.clear()
        app.type_seq(["1", "2", "3"])
        app.press("BS")
        txt = app.display_text()
        assert "12" in txt and "123" not in txt, f"after backspace on 123 expected 12, got {txt!r}"

    def test_chained_operations(self, app):
        _calc(app, ["2", "+", "3", "=", "+", "5", "="])
        ok, txt = _shows_number(app, 10)
        assert ok, f"2+3= then +5= should show 10, display reads {txt!r}"

    def test_mobile_math_works(self, mobile_app):
        _calc(mobile_app, ["6", "*", "7", "="])
        ok, txt = _shows_number(mobile_app, 42)
        mobile_app.shot("math_mobile_6x7")
        assert ok, f"mobile 6×7 should show 42, display reads {txt!r}"


# ------------------------------------------------------------------ edge cases
class TestEdgeCases:
    def test_divide_by_zero_cartoon_gag(self, app):
        app.clear()
        before_quip = app.quip_text()
        app.type_seq(["8", "/", "0", "="])
        app.page.wait_for_timeout(700)
        app.shot("edge_divide_by_zero")
        txt = (app.display_text() + " " + app.quip_text() + " " + app.body_text()).lower()
        assert "nan" not in txt.split() , f"divide by zero shows NaN: {app.display_text()!r}"
        gag = re.search(r"zero|oops|nope|∞|infinity|infinite|boom|whoa|can.?t|cannot|black hole|magic|impossible|uh", txt)
        disp = app.display_text().strip().lower()
        assert gag or disp in ("", "error"), (
            f"divide by zero should trigger a cartoon gag; display={app.display_text()!r}, quip={app.quip_text()!r}")
        assert not app.errors, f"errors after divide by zero: {app.errors}"

    def test_over_9000_easter_egg(self, app):
        app.clear()
        before = (app.quip_text(), app.mood(), app.body_text())
        app.type_seq(["9", "0", "0", "0", "+", "1", "="])
        app.page.wait_for_timeout(900)
        app.shot("edge_over_9000")
        ok, txt = _shows_number(app, 9001)
        body = app.body_text().lower()
        egg = re.search(r"9000|over nine|power level|it.?s over", body.replace("9001", ""))
        egg_el = app.page.locator("[data-easter-egg], [class*=easter i], [class*=egg i], [data-testid*=egg i]")
        visible_egg = any(egg_el.nth(i).is_visible() for i in range(min(egg_el.count(), 5)))
        changed = (app.quip_text(), app.mood()) != before[:2]
        assert ok, f"9000+1 should show 9001, display reads {txt!r}"
        assert egg or visible_egg or changed, "result > 9000 should trigger the anime easter egg (quip/mood/visual change)"

    def test_invalid_input_does_not_break(self, app):
        app.clear()
        # repeated operators / equals with nothing entered should not crash or show NaN/undefined
        for k in ["+", "*", "="]:
            el = app.find_key(k)
            if el is not None:
                el.click()
                app.page.wait_for_timeout(150)
        app.page.keyboard.type("abc")
        app.page.wait_for_timeout(300)
        app.shot("edge_invalid_input")
        txt = app.display_text().lower()
        assert "nan" not in txt and "undefined" not in txt, f"invalid input shows {app.display_text()!r}"
        assert not app.errors, f"errors after invalid input: {app.errors}"
        # calculator still usable afterwards
        _calc(app, ["2", "+", "2", "="])
        ok, txt = _shows_number(app, 4)
        assert ok, f"calculator unusable after invalid input; 2+2 shows {txt!r}"


# ------------------------------------------------------------------ fun functions & mascot
class TestFunAndMascot:
    @pytest.mark.parametrize("fn", list(FUN))
    def test_fun_function_produces_result_and_quip(self, app, fn):
        app.clear()
        app.type_seq(["6"])
        before_quip = app.quip_text()
        before_disp = app.display_text()
        app.press_fun(fn)
        app.page.wait_for_timeout(600)
        app.shot(f"fun_{fn}")
        after_quip = app.quip_text()
        body = app.body_text().lower()
        assert "nan" not in app.display_text().lower() and "undefined" not in body, f"{fn} shows NaN/undefined"
        assert after_quip.strip() or before_quip.strip(), f"{fn}: no speech bubble quip shown"
        changed = (after_quip != before_quip) or (app.display_text() != before_disp)
        assert changed, f"{fn}: neither display nor quip changed after pressing the fun button"
        assert not app.errors, f"errors after {fn}: {app.errors}"

    def test_magic_dice_shows_small_number(self, app):
        app.clear()
        app.press_fun("magic_dice")
        app.page.wait_for_timeout(800)
        nums = [float(n) for n in re.findall(r"\d+", app.display_text())]
        if nums:
            assert any(1 <= n <= 100 for n in nums), f"magic dice display unexpected: {app.display_text()!r}"

    def test_mascot_mood_reacts(self, app):
        app.clear()
        moods = {app.mood()}
        quips = {app.quip_text()}
        app.type_seq(["2", "+", "2", "="])
        app.page.wait_for_timeout(500)
        moods.add(app.mood()); quips.add(app.quip_text())
        app.type_seq(["/", "0", "="])
        app.page.wait_for_timeout(700)
        moods.add(app.mood()); quips.add(app.quip_text())
        app.shot("mascot_reactions")
        moods.discard("")
        quips.discard("")
        assert len(moods) > 1 or len(quips) > 1, (
            "mascot mood / speech bubble did not change across normal result and divide-by-zero")

    def test_no_errors_during_full_session(self, app):
        app.clear()
        app.type_seq(["7", "*", "8", "="])
        for fn in FUN:
            if app.find_fun(fn) is not None:
                app.press_fun(fn)
        app.clear()
        assert not app.errors, f"console/page errors during session: {app.errors}"

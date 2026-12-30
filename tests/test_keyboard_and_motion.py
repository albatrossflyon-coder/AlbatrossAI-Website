"""The contact window and phone menu work by keyboard, and motion stops when asked."""

import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSS = re.sub(r"/\*.*?\*/", "", (ROOT / "css/style.css").read_text(encoding="utf-8"), flags=re.S)
JS = (ROOT / "js/main.js").read_text(encoding="utf-8")


def tags(page):
    found = []
    parser = HTMLParser()
    parser.handle_starttag = lambda tag, attrs: found.append((tag, dict(attrs)))
    parser.feed((ROOT / page).read_text(encoding="utf-8"))
    return found


def one(**wanted):
    hits = [a for _, a in tags("index.html") if all(a.get(k.strip("_")) == v for k, v in wanted.items())]
    assert len(hits) == 1, (wanted, hits)
    return hits[0]


def test_contact_window_is_a_named_dialog():
    window = one(id="doorsOverlay")
    assert (window["role"], window["aria-modal"], window["aria-label"]) == ("dialog", "true", "Contact Chris")
    assert one(id="doorsClose")["aria-label"] == "Close"


def test_no_page_opens_the_window_from_its_html():
    for page in ROOT.glob("*.html"):
        for _, attrs in tags(page.name):
            assert "doorsOverlay" not in (attrs.get("onclick") or ""), page.name


def test_menu_button_points_to_the_menu():
    button = one(class_="hamburger")
    assert button["aria-expanded"] == "false"
    assert one(class_="nav-links")["id"] == button["aria-controls"]


def test_script_keeps_every_way_to_close_and_the_menu_state():
    assert "'Escape'" in JS
    assert "e.target === doorsOverlay" in JS  # a click beside the window still closes it
    assert JS.count("setMenu(") == 3  # the function, the button, the menu links
    assert "'aria-expanded'" in JS


def test_pictures_and_fade_in_stand_still_when_asked():
    assert "matchMedia('(prefers-reduced-motion: reduce)')" in JS
    assert "slide2 && !lessMotion" in JS
    assert "if (!lessMotion) document.querySelectorAll('.card" in JS


def test_every_endless_animation_stops_when_asked():
    start = CSS.index("@media (prefers-reduced-motion: reduce)")
    selectors, body = re.search(r"\{([^{}]*)\{([^{}]*)\}", CSS[start:]).groups()
    assert "animation: none" in body
    stopped = {s.strip() for s in selectors.split(",")}
    endless = {s.strip() for sel, rule in re.findall(r"([^{}]+)\{([^{}]*)\}", CSS[:start])
               if "infinite" in rule for s in sel.split(",")}
    assert endless and endless <= stopped, endless - stopped

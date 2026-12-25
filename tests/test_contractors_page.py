"""Proof for the contractor follow up and thank you offer page (card 1724).

The page must be a plain, honest offer: it writes follow ups and thank yous,
but it never sends anything, and it never buys a review.
"""
import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "contractors.html"
INDEX = ROOT / "index.html"
FORBIDDEN = ["guarantee", "automatic", "%"]


class _PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tags = []
        self.label_for = set()
        self.controls = {}
        self._in_label_for = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self.tags.append((tag, attrs))
        if tag == "label" and attrs.get("for"):
            self.label_for.add(attrs["for"])
        elif tag in ("input", "textarea", "select") and attrs.get("id"):
            self.controls[attrs["id"]] = (tag, attrs)


def read_page():
    assert PAGE.is_file(), "contractors.html is missing"
    return PAGE.read_text(encoding="utf-8")


def parse_page():
    parser = _PageParser()
    parser.feed(read_page())
    parser.close()
    return parser


def local_target(ref):
    """Resolve a local reference against the repo root. None means external."""
    if re.match(r"^[a-z][a-z0-9+.-]*:", ref, re.I) or ref.startswith("#"):
        return None
    ref = ref.split("#", 1)[0]
    if not ref:
        return None
    return (ROOT / ref).resolve()


def test_page_has_exactly_one_h1():
    assert len(re.findall(r"<h1\b", read_page(), re.I)) == 1


def test_every_link_and_picture_exists_and_every_picture_has_text():
    parser = parse_page()
    for tag, attrs in parser.tags:
        if tag in ("a", "link") and attrs.get("href"):
            target = local_target(attrs["href"])
            if target is not None:
                assert target.exists(), f"broken link: {attrs['href']}"
        elif tag == "img":
            assert attrs.get("alt", "").strip(), "picture with no text"
            target = local_target(attrs.get("src", ""))
            if target is not None:
                assert target.exists(), f"missing picture: {attrs.get('src')}"


def test_every_field_has_a_label():
    parser = parse_page()
    skip = {"hidden", "submit", "reset", "button", "image"}
    for control_id, (tag, attrs) in parser.controls.items():
        if attrs.get("type") in skip:
            continue
        assert control_id in parser.label_for or attrs.get("aria-label"), (
            f"<{tag} id={control_id!r}> has no label"
        )


def test_forbidden_words_are_absent():
    html = read_page().lower()
    for word in FORBIDDEN:
        assert word not in html, f"contractors.html must not contain: {word}"


def test_index_links_to_the_page():
    assert re.search(r'href=["\']contractors\.html["\']', INDEX.read_text(encoding="utf-8"))


def test_page_fits_a_360_wide_phone():
    html = read_page()
    assert re.search(r'<meta\s+name=["\']viewport["\']', html, re.I)
    for value in re.findall(r"(?:min-)?width\s*:\s*(\d+)px", html, re.I):
        assert int(value) <= 375, f"fixed width over 375: {value}px"
    for value in re.findall(r'\bwidth=["\']?(\d+)', html, re.I):
        assert int(value) <= 375, f"fixed width over 375: {value}px"


def test_offer_copy_is_complete():
    html = read_page()
    for line in (
        "after 3, 7 and 14 days",
        "Send us your list",
        "Get your page each morning",
        "You press send",
        "One fixed price, agreed before any work starts",
        "It never sends anything for you.",
        "never asks only happy customers",
        "never offers anything for a review",
    ):
        assert line in html, f"missing required copy: {line}"
    assert "@example.com" in html, "the example day page needs example.com addresses"


def test_request_button_opens_an_email_with_a_copy_box():
    html = read_page()
    assert "mailto:albatrossaionline@gmail.com" in html
    assert "encodeURIComponent(text)" in html
    assert 'id="text"' in html
    assert 'id="copy"' in html
    assert 'id="after" hidden' in html
    assert ".innerHTML" not in html


def test_no_long_dash():
    html = read_page()
    assert "\u2014" not in html, "contractors.html contains an em dash"
    assert "\u2013" not in html, "contractors.html contains an en dash"

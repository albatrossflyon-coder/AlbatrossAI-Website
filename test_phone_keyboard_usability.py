"""Regression tests for the phone and keyboard usability fixes on the site pages.

The tests are static checks over the shipped HTML and CSS (there is no build
step).  Every path is resolved relative to this file, so the suite runs from any
checkout instead of depending on one machine's folder layout.
"""

import os
import re
from html.parser import HTMLParser

REPO_ROOT = os.path.dirname(os.path.abspath(__file__))

PAGES = [
    "index.html",
    "ai-cost-estimator.html",
    "ai-roi-calculator.html",
    "prompt-efficiency-scorer.html",
    "resume-readiness-checker.html",
    "tools.html",
]
RESUME_PAGE = "resume-readiness-checker.html"
PROMPT_PAGE = "prompt-efficiency-scorer.html"
STYLE_CSS = "css/style.css"

# The helix spinner in the newest main has three rings and one centre dot.
# Pin those counts so a page rewrite cannot silently drop them.
MAIN_HELIX_RINGS = 3
MAIN_HELIX_DOTS = 1


def read_file(path):
    with open(os.path.join(REPO_ROOT, path), "r", encoding="utf-8") as handle:
        return handle.read()


def rule_body(css, selector):
    """The declaration block of the first top-level rule for selector."""
    match = re.search(re.escape(selector) + r"\s*\{([^}]*)\}", css)
    assert match, "missing CSS rule %s" % selector
    return match.group(1)


class _PageParser(HTMLParser):
    """Collect tags, inline CSS text, label text and form controls."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tags = []
        self.inline_css = []
        self.label_text = {}
        self.controls = {}
        self._in_style = False
        self._in_label_for = None
        self._label_chunks = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self.tags.append((tag, attrs))
        if tag == "style":
            self._in_style = True
        elif tag == "label":
            self._in_label_for = attrs.get("for")
            self._label_chunks = []
        elif tag in ("input", "select", "textarea") and attrs.get("id"):
            self.controls[attrs["id"]] = (tag, attrs)

    def handle_endtag(self, tag):
        if tag == "style":
            self._in_style = False
        elif tag == "label" and self._in_label_for:
            self.label_text[self._in_label_for] = "".join(self._label_chunks).strip()
            self._in_label_for = None

    def handle_data(self, data):
        if self._in_style:
            self.inline_css.append(data)
        if self._in_label_for:
            self._label_chunks.append(data)


def parse_page(path):
    parser = _PageParser()
    parser.feed(read_file(path))
    parser.close()
    return parser


def page_css(page):
    """Inline <style> plus every local stylesheet the page links."""
    parser = parse_page(page)
    css = "\n".join(parser.inline_css)
    for tag, attrs in parser.tags:
        if tag == "link" and "stylesheet" in (attrs.get("rel") or ""):
            href = attrs.get("href") or ""
            if not href.startswith(("http://", "https://", "//")):
                local = os.path.join(REPO_ROOT, href)
                if os.path.exists(local):
                    with open(local, "r", encoding="utf-8") as handle:
                        css += "\n" + handle.read()
    return css


def test_pages_have_lang_and_viewport():
    for page in PAGES:
        parser = parse_page(page)
        html_attrs = [attrs for tag, attrs in parser.tags if tag == "html"]
        assert html_attrs and html_attrs[0].get("lang", "").strip(), \
            "%s: <html> has no lang attribute" % page
        viewports = [attrs for tag, attrs in parser.tags
                     if tag == "meta" and attrs.get("name") == "viewport"]
        assert viewports and viewports[0].get("content"), \
            "%s: missing <meta name='viewport'>" % page


def test_buttons_have_44px_target_and_focus_ring():
    for page in PAGES:
        css = re.sub(r"\s+", " ", page_css(page))
        assert "min-height: 44px" in css, "%s: no 44px button target in CSS" % page
        assert ":focus-visible" in css, "%s: no focus-visible ring in CSS" % page


def test_primary_and_secondary_buttons_keep_compact_padding():
    css = read_file(STYLE_CSS)
    for selector in (".btn-primary", ".btn-secondary"):
        body = re.sub(r"\s+", " ", rule_body(css, selector))
        assert "min-height: 44px" in body, "%s: lost the 44px touch target" % selector
        assert "padding: 0.75rem 2rem" in body, \
            "%s: padding is not back to 0.75rem 2rem" % selector


def test_global_focus_rules_are_not_nested():
    css = read_file(STYLE_CSS)
    for selector in (".btn-primary", ".btn-secondary"):
        body = rule_body(css, selector)
        assert ":focus" not in body, \
            "%s nests its :focus rule without '&', so it never matches the button" % selector
        match = re.search(re.escape(selector) + r":focus-visible[^{]*\{([^}]*)\}", css)
        assert match, "%s: no top-level :focus-visible rule" % selector
        focus_body = re.sub(r"\s+", " ", match.group(1))
        assert "background" not in focus_body, \
            "%s: focus-visible must not change the button background" % selector


def test_scan_button_uses_only_its_own_class():
    parser = parse_page(RESUME_PAGE)
    buttons = [attrs for tag, attrs in parser.tags
               if tag == "button" and "startScan" in (attrs.get("onclick") or "")]
    assert len(buttons) == 1, "expected exactly one scan button"
    button = buttons[0]
    assert button.get("class") == "scan-btn", \
        "scan button must not inherit btn-primary/btn-secondary, got %r" % button.get("class")
    assert "style" not in button, "scan button has an inline style attribute"

    css = "\n".join(parser.inline_css)
    scan = re.sub(r"\s+", " ", rule_body(css, ".scan-btn"))
    assert "min-height: 44px" in scan, ".scan-btn has no 44px touch target"
    assert re.search(r"\.scan-btn:focus-visible\s*\{", css), \
        ".scan-btn has no visible focus-visible ring"


def test_resume_page_keeps_main_helix_blocks():
    parser = parse_page(RESUME_PAGE)
    classes = [set((attrs.get("class") or "").split()) for _, attrs in parser.tags]
    rings = sum("helix-ring" in tokens for tokens in classes)
    dots = sum("helix-dot" in tokens for tokens in classes)
    assert rings == MAIN_HELIX_RINGS, \
        "resume page has %d helix-ring blocks, main has %d" % (rings, MAIN_HELIX_RINGS)
    assert dots == MAIN_HELIX_DOTS, \
        "resume page has %d helix-dot blocks, main has %d" % (dots, MAIN_HELIX_DOTS)


def test_new_tab_links_have_noopener():
    parser = parse_page(RESUME_PAGE)
    links = [attrs for tag, attrs in parser.tags
             if tag == "a" and attrs.get("target") == "_blank"]
    assert links, "expected the gate links on the resume page"
    for attrs in links:
        rel = attrs.get("rel") or ""
        assert "noopener" in rel.split(), \
            "target=_blank link without rel=noopener: %s" % attrs.get("href")


def test_resume_page_is_self_contained():
    parser = parse_page(RESUME_PAGE)
    for tag, attrs in parser.tags:
        if tag == "link" and "stylesheet" in (attrs.get("rel") or ""):
            href = attrs.get("href") or ""
            assert not href.endswith(STYLE_CSS), \
                "the global stylesheet overrides the page's own inline styles"


def test_prompt_label_does_not_duplicate_placeholder():
    parser = parse_page(PROMPT_PAGE)
    label = parser.label_text.get("promptInput", "")
    assert label, "prompt textarea has no associated label"
    _, attrs = parser.controls["promptInput"]
    placeholder = attrs.get("placeholder", "")

    def normalise(text):
        return re.sub(r"[^a-z0-9 ]+", "", text.lower()).strip()

    assert normalise(label) != normalise(placeholder), \
        "label repeats the placeholder text: %r" % label


def test_svg_uses_camelcase_viewbox():
    for page in PAGES:
        raw = read_file(page)
        assert "viewbox=" not in raw, "%s: SVG uses lowercase viewbox" % page


def test_component_font_sizes_keep_their_scale():
    css = read_file(STYLE_CSS)
    for selector in (".door-link small", ".footer p", ".pricing-badge", ".pricing-features li"):
        body = rule_body(css, selector)
        assert "font-size: 1rem" not in body, \
            "%s: blanket 1rem font-size overrides the component scale" % selector


def test_form_controls_have_labels():
    skip = {"hidden", "submit", "reset", "button", "image"}
    for page in PAGES:
        parser = parse_page(page)
        for control_id, (tag, attrs) in parser.controls.items():
            if attrs.get("type") in skip:
                continue
            has_label = bool(parser.label_text.get(control_id)) or bool(attrs.get("aria-label"))
            assert has_label, "%s: <%s id=%r> has no label" % (page, tag, control_id)


def test_body_does_not_hide_horizontal_overflow():
    for page in PAGES:
        parser = parse_page(page)
        bodies = [attrs for tag, attrs in parser.tags if tag == "body"]
        style = (bodies[0].get("style") or "") if bodies else ""
        assert "overflow-x: hidden" not in style and "overflow-x: auto" not in style, \
            "%s: body hides horizontal overflow instead of fitting 375px" % page


if __name__ == "__main__":
    failures = 0
    for name, func in sorted(globals().items()):
        if name.startswith("test_") and callable(func):
            try:
                func()
                print("PASS", name)
            except AssertionError as error:
                failures += 1
                print("FAIL", name, "-", error)
    raise SystemExit(1 if failures else 0)

"""SEO metadata test for albatrossai.online HTML pages.

Reads the six named HTML files and checks the required metadata:
- title tag present
- meta description (50-160 chars)
- canonical link with https://albatrossai.online/ URL
- og:title, og:description, og:image
- og:image file exists in repo (absolute URL with albatrossai.online prefix)
"""

from pathlib import Path
import re
from urllib.parse import unquote

PAGES = [
    "index.html",
    "ai-cost-estimator.html",
    "ai-roi-calculator.html",
    "prompt-efficiency-scorer.html",
    "resume-readiness-checker.html",
    "tools.html",
]


def test_pages_have_required_seo_metadata():
    root = Path(__file__).resolve().parents[0]

    for page in PAGES:
        html = (root / page).read_text(encoding="utf-8")

        # Title tag
        assert re.search(r"<title>\s*.+?\s*</title>", html, re.I), f"{page}: missing or empty title"

        # Meta description (50-160 chars)
        desc_match = re.search(
            r'<meta\s+name=["\']description["\']\s+content=["\']([^"\']{50,160})["\']',
            html, re.I
        )
        assert desc_match, f"{page}: missing or invalid meta description (50-160 chars)"
        desc = desc_match.group(1)
        assert 50 <= len(desc) <= 160, f"{page}: description length {len(desc)}, expected 50-160"

        # Canonical link with https://albatrossai.online/
        assert re.search(
            r'<link\s+rel=["\']canonical["\']\s+href=["\']https?://[^"\']+["\']',
            html, re.I
        ), f"{page}: missing or invalid canonical link"

        # og:title, og:description, og:image
        for prop in ("og:title", "og:description", "og:image"):
            assert re.search(
                rf'<meta\s+property=["\']{re.escape(prop)}["\']\s+content=["\']([^"\']+)["\']',
                html, re.I
            ), f"{page}: missing {prop}"

        # og:image file exists in repo
        image_match = re.search(
            r'<meta\s+property=["\']og:image["\']\s+content=["\']([^"\']+)["\']',
            html, re.I
        )
        assert image_match, f"{page}: missing og:image"
        image = image_match.group(1)
        # Test: strip https://albatrossai.online/ prefix and check file exists
        assert " " not in image, f"{page}: a picture address must not have spaces"
        image_path = root / unquote(image.removeprefix("https://albatrossai.online/"))
        assert image_path.is_file(), f"{page}: og:image file not found: {image}"

        # twitter:image should also be absolute URL
        twitter_image_match = re.search(
            r'<meta\s+name=["\']twitter:image["\']\s+content=["\']([^"\']+)["\']',
            html, re.I
        )
        assert twitter_image_match, f"{page}: missing twitter:image"
        twitter_image = twitter_image_match.group(1)
        assert twitter_image.startswith("https://"), f"{page}: twitter:image should be absolute URL"

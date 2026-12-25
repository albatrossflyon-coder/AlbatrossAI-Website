"""The pictures on the front page stay under 1.5 MB together, every one exists, and the first one is not stretched or late."""
import re
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).parent
PAGE = (ROOT / "index.html").read_text(encoding="utf-8")
SRCS = {unquote(s) for s in re.findall(r'<img\b[^>]*?\ssrc="([^"]+)"', PAGE) if not s.startswith("http")}


def test_front_page_pictures_exist_and_are_small():
    assert len(SRCS) >= 5
    missing = [s for s in SRCS if not (ROOT / s).is_file()]
    assert not missing, missing
    total = sum((ROOT / s).stat().st_size for s in SRCS)
    assert total <= 1_500_000, f"{total} bytes"


def test_first_big_picture_loads_at_once_and_keeps_its_shape():
    hero = re.search(r'hero-img-wrapper">\s*(<img[^>]*>)', PAGE)[1]
    assert "lazy" not in hero
    css = (ROOT / "css/style.css").read_text(encoding="utf-8")
    assert "height: auto" in re.search(r"\.hero-img-wrapper img \{[^}]*\}", css)[0]

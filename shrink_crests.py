"""Make the small club crests used in lists. Run it after adding or changing a PNG in static/team-assets."""

from pathlib import Path

from PIL import Image

CRESTS = Path(__file__).parent / "static" / "team-assets"
SIZE = 128  # sharp at 32 pixels wide on a phone that draws four dots to a pixel


def shrink():
    (CRESTS / "small").mkdir(exist_ok=True)
    for path in sorted(CRESTS.glob("*.png")):
        with Image.open(path) as image:
            small = image.convert("RGBA").resize((SIZE, SIZE), Image.Resampling.LANCZOS)
            small.save(CRESTS / "small" / path.name, optimize=True)


if __name__ == "__main__":
    shrink()

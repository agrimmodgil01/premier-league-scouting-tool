"""Season settings shared with the dashboard, the Worker and Android. Edit them in dist/season.js."""
import json
from pathlib import Path

SEASON = json.loads((Path(__file__).resolve().parent / "dist" / "season.js").read_text(encoding="utf-8")
                    .strip().removeprefix("const seasonConfig = ").removesuffix(";"))

# The child's welcome line with their name. ichkil marks the Arabic, so the voice reads the name right.
import os
from pathlib import Path

from ichkil import Diacritizer

# The same lines as "welcome-name" in apps/web/src/features/child/utils/pet-lines.json (a test checks this)
WELCOME = {"ar": "أَهْلًا يَا {name}!", "en": "Welcome, {name}!"}

loaded = {}


def load_marker():
    """Loads ichkil from VOICE_MARKER_DIR (model.onnx and config.json), offline."""
    marker_dir = Path(os.environ.get("VOICE_MARKER_DIR", "models/ichkil"))
    loaded["marker"] = Diacritizer.from_file(marker_dir / "model.onnx")


def welcome_line(name, language):
    """The welcome with the name in it. In Arabic every letter gets its vowel mark."""
    line = WELCOME[language].format(name=name)
    if language == "ar":
        return loaded["marker"].diacritize(line)
    return line

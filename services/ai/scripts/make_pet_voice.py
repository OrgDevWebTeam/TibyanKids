# Makes takes of the pet's lines, or the Arabic planet's words or sentences, and a page to pick them.
import argparse
import html
import json
import shutil
import subprocess
from pathlib import Path

import soundfile
import torch
from chatterbox.mtl_tts import ChatterboxMultilingualTTS

REPOSITORY = Path(__file__).resolve().parents[3]
LINES_FILE = REPOSITORY / "apps" / "web" / "src" / "features" / "quran" / "pet-lines.json"
ITEMS_FILE = REPOSITORY / "packages" / "contracts" / "data" / "arabic_items.json"
VERSIONS = (("en", "en", "en"), ("ar-m", "ar", "ar_m"), ("ar-f", "ar", "ar_f"))
ITEM_FIELDS = {"words": ("word", "word"), "sentences": ("sentence", "sentence")}


def read_lines(only):
    """The spoken lines of pet-lines.json, or only those whose key starts with `only`.

    Lines with {name} are left out: the voice service says them for each child.
    """
    lines = json.loads(LINES_FILE.read_text(encoding="utf-8"))["lines"]
    spoken = [line for line in lines if line.get("spoken", True) and "{name}" not in line["en"]]
    return [line for line in spoken if line["key"].startswith(only)]


def read_items(kind, only):
    """The Arabic planet's words or sentences, each one clip (word-<code>, sentence-<code>), vowelled."""
    prefix, field = ITEM_FIELDS[kind]
    items = json.loads(ITEMS_FILE.read_text(encoding="utf-8"))[kind]
    clips = [{"key": f"{prefix}-{item['code']}", "text": f"{item[field]}."} for item in items]
    return [clip for clip in clips if clip["key"].startswith(only)]


def to_mp3(wav_path, mp3_path):
    """Converts one take to a small mono mp3 for the web app."""
    command = ["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav_path)]
    command += ["-ac", "1", "-ar", "24000", "-b:a", "64k", str(mp3_path)]
    subprocess.run(command, check=True)
    wav_path.unlink()


def make_takes(model, text, language, folder, takes):
    """Writes take-1.mp3 ... take-N.mp3 of one text into folder."""
    folder.mkdir(parents=True, exist_ok=True)
    for take in range(1, takes + 1):
        torch.manual_seed(take)
        audio = model.generate(text, language_id=language)
        wav_path = folder / f"take-{take}.wav"
        soundfile.write(wav_path, audio.squeeze(0).cpu().numpy(), model.sr, subtype="FLOAT")
        to_mp3(wav_path, folder / f"take-{take}.mp3")


def make_all(lines, out, takes):
    """Makes the takes of every line in every version; an Arabic text shared by both is made once."""
    model = ChatterboxMultilingualTTS.from_pretrained(device="cuda")
    for line in lines:
        for version, language, field in VERSIONS:
            folder = out / f"{version}-{line['key']}"
            twin = out / f"ar-m-{line['key']}"
            if version == "ar-f" and line["ar_f"] == line["ar_m"]:
                shutil.copytree(twin, folder, dirs_exist_ok=True)
            else:
                make_takes(model, line[field], language, folder, takes)
            print(folder.name, flush=True)


def make_items(items, out, takes):
    """Makes the takes of every word or sentence, in Arabic."""
    model = ChatterboxMultilingualTTS.from_pretrained(device="cuda")
    for item in items:
        make_takes(model, item["text"], "ar", out / item["key"], takes)
        print(item["key"], flush=True)


def review_row(name, text, direction, takes):
    """One table row of the review page: the clip's name, its text and a player per take."""
    players = ""
    for take in range(1, takes + 1):
        source = f"{name}/take-{take}.mp3"
        players += f'<div>{take} <audio controls preload="none" src="{source}"></audio></div>'
    return f'<tr><td>{name}</td><td dir="{direction}">{html.escape(text)}</td><td>{players}</td></tr>'


def write_review_page(lines, out, takes, items=()):
    """Writes review.html: every clip with its takes, to listen and pick one."""
    rows = ""
    for line in lines:
        for version, _, field in VERSIONS:
            direction = "ltr" if version == "en" else "rtl"
            rows += review_row(f"{version}-{line['key']}", line[field], direction, takes)
    for item in items:
        rows += review_row(item["key"], item["text"], "rtl", takes)

    style = "body{font:16px sans-serif}td{border-bottom:1px solid #ccc;padding:8px}"
    page = f'<!doctype html><meta charset="utf-8"><title>Pet voice takes</title><style>{style}</style>'
    page += f"<h1>Pet voice takes</h1><table>{rows}</table>"
    (out / "review.html").write_text(page, encoding="utf-8")


def main():
    """Reads the arguments, makes the takes and writes the review page."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path, help="folder for the takes (outside the repository)")
    parser.add_argument("--takes", type=int, default=3)
    parser.add_argument("--only", default="", help="only the clips whose key starts with this")
    kinds = parser.add_mutually_exclusive_group()
    kinds.add_argument("--words", action="store_const", const="words", dest="kind", help="the words instead")
    kinds.add_argument("--sentences", action="store_const", const="sentences", dest="kind")
    args = parser.parse_args()
    if args.kind:
        items = read_items(args.kind, args.only)
        make_items(items, args.out, args.takes)
        write_review_page([], args.out, args.takes, items)
        return
    lines = read_lines(args.only)
    make_all(lines, args.out, args.takes)
    write_review_page(lines, args.out, args.takes)


if __name__ == "__main__":
    main()

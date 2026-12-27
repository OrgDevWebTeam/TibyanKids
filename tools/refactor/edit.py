"""Replaces exact texts in a file; stops when a text is not there exactly once."""


def edit(path, *pairs):
    with open(path, encoding="utf8", newline="") as file:
        text = file.read().replace("\r\n", "\n")
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f"{path}: found {text.count(old)} times: {old[:80]!r}")
        text = text.replace(old, new)
    with open(path, "w", encoding="utf8", newline="\n") as file:
        file.write(text)


def between(path, start, end, new):
    """Replaces from `start` up to (not with) `end`."""
    with open(path, encoding="utf8", newline="") as file:
        text = file.read().replace("\r\n", "\n")
    if text.count(start) != 1:
        raise SystemExit(f"{path}: start found {text.count(start)} times: {start[:80]!r}")
    at = text.index(start)
    to = text.index(end, at)
    with open(path, "w", encoding="utf8", newline="\n") as file:
        file.write(text[:at] + new + text[to:])

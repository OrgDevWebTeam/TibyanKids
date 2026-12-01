# A-007 load test: N children recording at once against a running AI service (reference audio only).
import argparse
import io
import json
import sys
import threading
import time
import wave
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

import httpx
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.audio import SAMPLE_RATE  # noqa: E402
from app.evaluation import percentile  # noqa: E402
from benchmark_arabic_whisper import default_recordings_folder, word_clips  # noqa: E402

LEVELS = [1, 2, 4, 8]
ROUNDS = 25
API_LIMIT_SECONDS = 20.0
REQUEST_TIMEOUT_SECONDS = 120.0
KINDS = ["ayah", "word"]


def parse_arguments():
    """The service URL, the levels, the rounds, and where to save the numbers."""
    parser = argparse.ArgumentParser(description="A-007: several children recording at once")
    folder_help = "the 25 reference recordings, SSSAAA.mp3 (default: datasets/reference-recitation)"
    parser.add_argument("folder", type=Path, nargs="?", default=default_recordings_folder(), help=folder_help)
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--levels", type=int, nargs="+", default=LEVELS)
    parser.add_argument("--rounds", type=int, default=ROUNDS)
    parser.add_argument("--out", type=Path, help="JSON file for the numbers (default: beside the recordings)")
    return parser.parse_args()


def wav_bytes(samples):
    """16 kHz mono 16-bit WAV bytes of float samples, as a browser upload would be."""
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(SAMPLE_RATE)
        out.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
    return buffer.getvalue()


def ayah_requests(folder):
    """One request per reference recording: (kind, path, files, form data)."""
    requests = []
    for path in sorted(folder.glob("*.mp3")):
        form = {"attemptId": "load-test", "surah": str(int(path.stem[:3])), "ayah": str(int(path.stem[3:]))}
        form["level"] = "beginner"
        files = {"audio": (path.name, path.read_bytes(), "audio/mpeg")}
        requests.append(("ayah", "/v1/recitation/analyze", files, form))
    return requests


def word_requests(folder):
    """One request per word cut from the reference recordings, with its expected word."""
    requests = []
    for clip in word_clips(folder):
        files = {"audio": ("word.wav", wav_bytes(clip["samples"]), "audio/wav")}
        form = {"attemptId": "load-test", "expectedWord": clip["expected"]}
        requests.append(("word", "/v1/arabic/word", files, form))
    return requests


def pick_request(requests, child, round_number, children):
    """Child i in round r sends an ayah or a word, alternating, so every round mixes both kinds."""
    kind = KINDS[(child + round_number) % 2]
    of_kind = requests[kind]
    return of_kind[(round_number * children + child) % len(of_kind)]


def send(client, request, start):
    """Waits for the other children, sends one request, and returns (kind, seconds, status or error name)."""
    kind, path, files, form = request
    start.wait()
    started = time.perf_counter()
    try:
        status = client.post(path, files=files, data=form, timeout=REQUEST_TIMEOUT_SECONDS).status_code
    except httpx.HTTPError as error:
        status = type(error).__name__
    return kind, time.perf_counter() - started, status


def run_round(client, requests, children, round_number):
    """All children of one round send at the same moment; their (kind, seconds, status)."""
    start = threading.Barrier(children)
    with ThreadPoolExecutor(max_workers=children) as pool:
        futures = []
        for child in range(children):
            request = pick_request(requests, child, round_number, children)
            futures.append(pool.submit(send, client, request, start))
        return [future.result() for future in futures]


def summarise(timings):
    """Per kind: requests, p50 / p95 / max seconds, how many passed the API's 20 s, and failures."""
    summary = {}
    for kind in KINDS:
        seconds = [took for timing_kind, took, _ in timings if timing_kind == kind]
        failed = [status for timing_kind, _, status in timings if timing_kind == kind and status != 200]
        summary[kind] = {
            "requests": len(seconds),
            "p50": percentile(seconds, 0.5),
            "p95": percentile(seconds, 0.95),
            "max": round(max(seconds), 3) if seconds else None,
            "over20s": sum(1 for took in seconds if took > API_LIMIT_SECONDS),
            "failed": len(failed),
            "failures": sorted(str(status) for status in failed),
        }
    return summary


def print_table(results):
    """One line per level and kind."""
    header = ["children", "kind", "requests", "p50 s", "p95 s", "max s", ">20 s", "failed"]
    print(" ".join(f"{name:>8}" for name in header))
    for result in results:
        for kind in KINDS:
            row = result["summary"][kind]
            cells = [result["children"], kind, row["requests"], row["p50"], row["p95"], row["max"]]
            cells += [row["over20s"], row["failed"]]
            print(" ".join(f"{cell:>8}" for cell in cells))


def main():
    """Runs each level for the given rounds, saving the numbers after each level, then prints the table."""
    args = parse_arguments()
    if args.folder is None:
        sys.exit("Not inside the repository: give the folder of the reference recordings")
    requests = {"ayah": ayah_requests(args.folder), "word": word_requests(args.folder)}
    print(f"{len(requests['ayah'])} ayat and {len(requests['word'])} words from {args.folder}")

    client = httpx.Client(base_url=args.url)
    health = client.get("/health").json()
    report = {"date": date.today().isoformat(), "url": args.url, "rounds": args.rounds, "health": health}
    report["results"] = []
    out = args.out or args.folder.parent / f"load-test-{date.today().isoformat()}.json"
    for children in args.levels:
        print(f"{children} at once...", flush=True)
        timings = []
        for round_number in range(args.rounds):
            timings += run_round(client, requests, children, round_number)
        report["results"].append({"children": children, "summary": summarise(timings)})
        out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    print()
    print_table(report["results"])
    print(f"Numbers saved: {out}")


if __name__ == "__main__":
    main()

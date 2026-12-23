# Proposes word timings by CTC forced alignment: python scripts/align_word_timings.py <folder> <output.json>
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.adapters import muaalem  # noqa: E402
from app.alignment import word_frames, word_timings  # noqa: E402
from app.audio import SAMPLE_RATE, decode_audio  # noqa: E402
from app.reference import get_ayah  # noqa: E402


def main():
    """Aligns every prototype recording in the folder and writes the proposal."""
    if len(sys.argv) != 3:
        print("Usage: python scripts/align_word_timings.py <folder> <output.json>")
        sys.exit(1)
    folder, output = Path(sys.argv[1]), Path(sys.argv[2])
    model = muaalem.load_model()

    result = []
    for file in sorted(folder.glob("*.mp3")):
        surah, ayah_id = int(file.stem[:3]), int(file.stem[3:])
        ayah = get_ayah(surah, ayah_id)
        if ayah is None:
            print(f"{file.stem}: skipped, not one of the 25 prototype ayat")
            continue
        samples = decode_audio(file.read_bytes())
        total_ms = round(len(samples) / (SAMPLE_RATE / 1000))
        spans, frame_ms = word_frames(model, samples, ayah["text_uthmani"])
        times = word_timings(spans, frame_ms, total_ms)
        result.append(
            {
                "surah_id": surah,
                "ayah_id": ayah_id,
                "audio_file": file.name,
                "total_duration_ms": total_ms,
                "words": [
                    {"position": w["position"], "text": w["text"], "start_ms": start, "end_ms": end}
                    for w, (start, end) in zip(ayah["words"], times)
                ],
            }
        )
        shortest = min(end - start for start, end in times)
        print(f"{file.stem}: {len(times)} words, shortest {shortest} ms")

    output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Written: {output} ({len(result)} ayat). Listen to every word before using it.")


if __name__ == "__main__":
    main()

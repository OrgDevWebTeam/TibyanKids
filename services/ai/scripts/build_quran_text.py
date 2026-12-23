# Writes packages/contracts/data/quran_text.json, every ayah word by word: python scripts/build_quran_text.py
import json
import sys
from importlib.metadata import version
from pathlib import Path

import quran_transcript

OUTPUT = Path(__file__).resolve().parents[3] / "packages" / "contracts" / "data" / "quran_text.json"
SCRIPTS = Path(quran_transcript.__file__).parent / "quran-script"
WORD_MAP = SCRIPTS / "quran-uthmani-imlaey-map.json"
TANZIL_TEXT = SCRIPTS / "quran-uthmani-without-pause-sajda-hizb-marks.xml"

SURAH_NAMES_EN = [
    "Al-Fatiha", "Al-Baqarah", "Aal-Imran", "An-Nisa", "Al-Ma'idah", "Al-An'am", "Al-A'raf",
    "Al-Anfal", "At-Tawbah", "Yunus", "Hud", "Yusuf", "Ar-Ra'd", "Ibrahim", "Al-Hijr", "An-Nahl",
    "Al-Isra", "Al-Kahf", "Maryam", "Ta-Ha", "Al-Anbiya", "Al-Hajj", "Al-Mu'minun", "An-Nur",
    "Al-Furqan", "Ash-Shu'ara", "An-Naml", "Al-Qasas", "Al-Ankabut", "Ar-Rum", "Luqman", "As-Sajdah",
    "Al-Ahzab", "Saba", "Fatir", "Ya-Sin", "As-Saffat", "Sad", "Az-Zumar", "Ghafir", "Fussilat",
    "Ash-Shura", "Az-Zukhruf", "Ad-Dukhan", "Al-Jathiyah", "Al-Ahqaf", "Muhammad", "Al-Fath",
    "Al-Hujurat", "Qaf", "Adh-Dhariyat", "At-Tur", "An-Najm", "Al-Qamar", "Ar-Rahman", "Al-Waqi'ah",
    "Al-Hadid", "Al-Mujadilah", "Al-Hashr", "Al-Mumtahanah", "As-Saff", "Al-Jumu'ah",
    "Al-Munafiqun", "At-Taghabun", "At-Talaq", "At-Tahrim", "Al-Mulk", "Al-Qalam", "Al-Haqqah",
    "Al-Ma'arij", "Nuh", "Al-Jinn", "Al-Muzzammil", "Al-Muddaththir", "Al-Qiyamah", "Al-Insan",
    "Al-Mursalat", "An-Naba", "An-Nazi'at", "Abasa", "At-Takwir", "Al-Infitar", "Al-Mutaffifin",
    "Al-Inshiqaq", "Al-Buruj", "At-Tariq", "Al-A'la", "Al-Ghashiyah", "Al-Fajr", "Al-Balad",
    "Ash-Shams", "Al-Layl", "Ad-Duha", "Ash-Sharh", "At-Tin", "Al-Alaq", "Al-Qadr", "Al-Bayyinah",
    "Az-Zalzalah", "Al-Adiyat", "Al-Qari'ah", "At-Takathur", "Al-Asr", "Al-Humazah", "Al-Fil",
    "Quraysh", "Al-Ma'un", "Al-Kawthar", "Al-Kafirun", "An-Nasr", "Al-Masad", "Al-Ikhlas",
    "Al-Falaq", "An-Nas",
]


def tanzil_notice():
    """The Tanzil copyright block, word for word, as its terms ask for in every copy."""
    text = TANZIL_TEXT.read_text(encoding="utf-8")
    block = text[text.index("<!--") + len("<!--") : text.index("-->")]
    return [line.rstrip() for line in block.strip().splitlines()]


def surah_entry(surah):
    """One surah in the reference file's shape: its names and its ayat, word by word."""
    number = int(surah["@index"])
    ayahs = []
    for ayah in surah["aya"]:
        words = [
            {"position": position, "text": word["@uthmani"], "text_imlaei": word["@imlaey"]}
            for position, word in enumerate(ayah["rasm_map"], start=1)
        ]
        if " ".join(word["text"] for word in words) != ayah["@uthmani"]:
            raise ValueError(f"{number}:{ayah['@index']}: the words do not make the ayah")
        ayahs.append({"ayah_id": int(ayah["@index"]), "text_uthmani": ayah["@uthmani"], "words": words})
    return {
        "surah_id": number,
        "surah_name_ar": surah["@name"],
        "surah_name_en": SURAH_NAMES_EN[number - 1],
        "ayahs": ayahs,
    }


def main():
    """Reads quran-transcript's word map of the Tanzil text and writes the file."""
    with open(WORD_MAP, encoding="utf-8") as f:
        surahs = json.load(f)["quran"]["sura"]
    if len(surahs) != len(SURAH_NAMES_EN):
        print(f"Expected {len(SURAH_NAMES_EN)} surahs, found {len(surahs)}")
        sys.exit(1)
    data = {
        "source": (
            "Tanzil Quran Text (Uthmani, Version 1.1), https://tanzil.net, split into words with "
            f"the plain spelling of each by quran-transcript {version('quran-transcript')} (MIT)"
        ),
        "tanzil_notice": tanzil_notice(),
        "surahs": [surah_entry(surah) for surah in surahs],
    }
    with open(OUTPUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print(f"Wrote {OUTPUT}: {sum(len(s['ayahs']) for s in data['surahs'])} ayat")


if __name__ == "__main__":
    main()

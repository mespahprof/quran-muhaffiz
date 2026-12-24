"""
Build script to generate data/quran.json (114 Surahs / 6236 Ayahs)
from AlQuran Cloud API (quran-uthmani + quran-simple-clean).
"""

import json
import os
import re
import sys
import urllib.request

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTPUT_PATH = os.path.join(BASE_DIR, "data", "quran.json")

UTHMANI_URL = "https://api.alquran.cloud/v1/quran/quran-uthmani"
SIMPLE_URL = "https://api.alquran.cloud/v1/quran/quran-simple-clean"

BASMALAH_UTHMANI = "بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ"
BASMALAH_SIMPLE = "بسم الله الرحمن الرحيم"

# All 29 Surahs opening with Huroof Muqatta'at (plus 42:2 'عسق')
MUQATTAAT_ALTS = {
    (2, 1):  ["ألف لام ميم", "الف لام ميم"],
    (3, 1):  ["ألف لام ميم", "الف لام ميم"],
    (7, 1):  ["ألف لام ميم صاد", "الف لام ميم صاد"],
    (10, 1): ["ألف لام راء", "الف لام را", "الر"],
    (11, 1): ["ألف لام راء", "الف لام را", "الر"],
    (12, 1): ["ألف لام راء", "الف لام را", "الر"],
    (13, 1): ["ألف لام ميم راء", "الف لام ميم را", "المر"],
    (14, 1): ["ألف لام راء", "الف لام را", "الر"],
    (15, 1): ["ألف لام راء", "الف لام را", "الر"],
    (19, 1): ["كاف ها يا عين صاد", "كاف هاء ياء عين صاد"],
    (20, 1): ["طا ها", "طاء هاء", "طاها"],
    (26, 1): ["طا سين ميم", "طاء سين ميم"],
    (27, 1): ["طا سين", "طاء سين"],
    (28, 1): ["طا سين ميم", "طاء سين ميم"],
    (29, 1): ["ألف لام ميم", "الف لام ميم"],
    (30, 1): ["ألف لام ميم", "الف لام ميم"],
    (31, 1): ["ألف لام ميم", "الف لام ميم"],
    (32, 1): ["ألف لام ميم", "الف لام ميم"],
    (36, 1): ["ياسين", "يا سين"],
    (38, 1): ["صاد", "ص"],
    (40, 1): ["حا ميم", "حاء ميم"],
    (41, 1): ["حا ميم", "حاء ميم"],
    (42, 1): ["حا ميم", "حاء ميم"],
    (42, 2): ["عين سين قاف", "عسق"],
    (43, 1): ["حا ميم", "حاء ميم"],
    (44, 1): ["حا ميم", "حاء ميم"],
    (45, 1): ["حا ميم", "حاء ميم"],
    (46, 1): ["حا ميم", "حاء ميم"],
    (50, 1): ["قاف", "ق"],
    (68, 1): ["نون", "ن"],
}

# Remove diacritics, tatweel, pause marks, rub-el-hizb (۞), sajdah (۩), BOM
STRIP_MARKS = re.compile(
    r'[\ufeff\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200f\u200e]'
)
BASMALAH_PLAIN_PREFIX = re.compile(r'^بسم\s+الله\s+الرحمن\s+الرحيم\s*')
BASMALAH_UTHMANI_PREFIX = re.compile(
    r'^بِس[ْۡ]مِ\s+[ٱا]لل[ّ]?َ[ّ]?هِ\s+[ٱا]لر[ّ]?َح[ْۡ]مَٰنِ\s+[ٱا]لر[ّ]?َحِيمِ\s*'
)


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "QuranMuhaffizBuilder/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def clean_text_display(text: str) -> str:
    return text.replace("\ufeff", "").replace("\u200f", "").replace("\u200e", "").strip()


def strip_leading_basmalah_uthmani(text: str) -> str:
    text = clean_text_display(text)
    cleaned = BASMALAH_UTHMANI_PREFIX.sub("", text, count=1).strip()
    if cleaned != text:
        return cleaned
    # Fallback: match by word count if first 4 words normalize to basmalah
    words = text.split()
    if len(words) > 4:
        first4 = STRIP_MARKS.sub("", " ".join(words[:4]))
        first4 = first4.replace("ٱ", "ا")
        if first4 == BASMALAH_SIMPLE:
            return " ".join(words[4:]).strip()
    return text


def clean_compare_text(text: str) -> str:
    text = clean_text_display(text)
    text = STRIP_MARKS.sub("", text)
    text = text.replace("۞", "").replace("۩", "")
    text = re.sub(r"\s+", " ", text).strip()
    return text


def clean_surah_name(name: str) -> str:
    # AlQuran Cloud returns names like "سُورَةُ ٱلْفَاتِحَةِ" -> simplify nicely
    name = clean_text_display(name)
    name = STRIP_MARKS.sub("", name)
    name = name.replace("ٱ", "ا")
    name = re.sub(r"^سورة\s+", "", name).strip()
    return name


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    print("Fetching quran-uthmani ...")
    uthmani = fetch_json(UTHMANI_URL)["data"]["surahs"]
    print("Fetching quran-simple-clean ...")
    simple = fetch_json(SIMPLE_URL)["data"]["surahs"]

    assert len(uthmani) == 114 and len(simple) == 114, "Expected 114 surahs"

    surahs_out = {}
    total_ayahs = 0

    for u_surah, s_surah in zip(uthmani, simple):
        num = int(u_surah["number"])
        assert num == int(s_surah["number"])
        assert len(u_surah["ayahs"]) == len(s_surah["ayahs"])

        rev_en = u_surah.get("revelationType", "Meccan")
        revelation_type = "مكية" if rev_en == "Meccan" else "مدنية"
        basmalah = None if num in (1, 9) else BASMALAH_UTHMANI

        ayahs_out = []
        for u_ayah, s_ayah in zip(u_surah["ayahs"], s_surah["ayahs"]):
            a_num = int(u_ayah["numberInSurah"])
            u_text = clean_text_display(u_ayah["text"])
            s_text = clean_compare_text(s_ayah["text"])

            # Separate basmalah from ayah 1 for all surahs except Al-Fatiha (1) and At-Tawbah (9)
            if a_num == 1 and num not in (1, 9):
                u_text = strip_leading_basmalah_uthmani(u_text)
                s_text = BASMALAH_PLAIN_PREFIX.sub("", s_text, count=1).strip()

                # Extra safety check
                norm_u_start = STRIP_MARKS.sub("", u_text).replace("ٱ", "ا")
                if norm_u_start.startswith(BASMALAH_SIMPLE):
                    raise AssertionError(f"Basmalah still attached in Surah {num} ayah 1 (uthmani): {u_text}")
                if s_text.startswith(BASMALAH_SIMPLE):
                    raise AssertionError(f"Basmalah still attached in Surah {num} ayah 1 (compare): {s_text}")

            # Verify no forbidden symbols remain in compare_text
            assert "۞" not in s_text and "۩" not in s_text and "\ufeff" not in s_text

            ayah_obj = {
                "number": a_num,
                "text": u_text,
                "compare_text": s_text,
            }

            alts = MUQATTAAT_ALTS.get((num, a_num))
            if alts:
                ayah_obj["alt_compare_texts"] = alts

            ayahs_out.append(ayah_obj)
            total_ayahs += 1

        surahs_out[str(num)] = {
            "number": num,
            "name": clean_surah_name(u_surah["name"]),
            "name_en": u_surah["englishName"],
            "revelation_type": revelation_type,
            "ayah_count": len(ayahs_out),
            "basmalah": basmalah,
            "ayahs": ayahs_out,
        }

    # Strict religious & structural assertions
    assert len(surahs_out) == 114, f"Expected 114 surahs, got {len(surahs_out)}"
    assert total_ayahs == 6236, f"Expected 6236 ayahs, got {total_ayahs}"
    assert surahs_out["1"]["ayah_count"] == 7 and surahs_out["1"]["basmalah"] is None
    assert surahs_out["1"]["ayahs"][0]["compare_text"] == BASMALAH_SIMPLE
    assert surahs_out["9"]["ayah_count"] == 129 and surahs_out["9"]["basmalah"] is None
    assert surahs_out["2"]["ayah_count"] == 286 and surahs_out["2"]["basmalah"] is not None
    assert surahs_out["2"]["ayahs"][0]["compare_text"] == "الم"
    assert surahs_out["112"]["ayah_count"] == 4 and surahs_out["112"]["basmalah"] is not None
    assert surahs_out["113"]["ayah_count"] == 5 and surahs_out["113"]["basmalah"] is not None
    assert surahs_out["114"]["ayah_count"] == 6 and surahs_out["114"]["basmalah"] is not None

    os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)
    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(surahs_out, f, ensure_ascii=False, separators=(",", ":"))

    size_bytes = os.path.getsize(OUTPUT_PATH)
    print(f"SUCCESS: Wrote {OUTPUT_PATH}")
    print(f"Surahs: {len(surahs_out)}, Ayahs: {total_ayahs}, Size: {size_bytes / 1024:.1f} KB ({size_bytes / (1024 * 1024):.2f} MB)")
    print("Sample 1:1:", surahs_out["1"]["ayahs"][0]["compare_text"])
    print("Sample 2:1:", surahs_out["2"]["ayahs"][0]["text"], "|", surahs_out["2"]["ayahs"][0]["compare_text"], "|", surahs_out["2"]["ayahs"][0].get("alt_compare_texts"))
    print("Sample 9:1:", surahs_out["9"]["ayahs"][0]["compare_text"])
    print("Sample 36:1:", surahs_out["36"]["ayahs"][0]["text"], "|", surahs_out["36"]["ayahs"][0]["compare_text"], "|", surahs_out["36"]["ayahs"][0].get("alt_compare_texts"))


if __name__ == "__main__":
    main()

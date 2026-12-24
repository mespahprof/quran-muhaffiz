"""
تطبيق تحفيظ القرآن الكريم وتصحيح التلاوة
Quran Memorization & Recitation Correction App
Backend Server - Flask
"""

import os
import re
import difflib
import importlib.util
import tempfile
import logging
from flask import Flask, request, jsonify, render_template
from flask_cors import CORS

try:
    import requests
except ImportError:
    requests = None

# ─── Logging ─────────────────────────────────────────────────────────────────
logging.basicConfig(level=logging.INFO, format='%(asctime)s [%(levelname)s] %(message)s')
logger = logging.getLogger(__name__)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# ─── App Init ─────────────────────────────────────────────────────────────────
app = Flask(
    __name__,
    template_folder=os.path.join(BASE_DIR, 'templates'),
    static_folder=os.path.join(BASE_DIR, 'static')
)
CORS(app)
app.config['MAX_CONTENT_LENGTH'] = 25 * 1024 * 1024  # 25 MB max upload
application = app  # Vercel WSGI entry point alias

# ─── STT Configuration ───────────────────────────────────────────────────────
GROQ_API_URL = "https://api.groq.com/openai/v1/audio/transcriptions"
DEFAULT_GROQ_MODEL = "whisper-large-v3-turbo"

OPENAI_API_URL = "https://api.openai.com/v1/audio/transcriptions"
DEFAULT_OPENAI_MODEL = "whisper-1"


def _module_available(module_name: str) -> bool:
    """Check if a Python module is installed without importing it."""
    return importlib.util.find_spec(module_name) is not None


def get_stt_config() -> dict:
    """
    Determine available STT engines and the active engine for this environment.
    Priority: Groq Whisper API -> OpenAI Whisper API -> Local Whisper -> SpeechRecognition -> Browser Fallback.
    """
    groq_key = (os.environ.get("GROQ_API_KEY") or "").strip()
    openai_key = (os.environ.get("OPENAI_API_KEY") or "").strip()
    groq_model = (os.environ.get("GROQ_WHISPER_MODEL") or DEFAULT_GROQ_MODEL).strip()
    openai_model = (os.environ.get("OPENAI_WHISPER_MODEL") or DEFAULT_OPENAI_MODEL).strip()

    has_requests = requests is not None
    has_local_whisper = _module_available("whisper")
    has_local_sr = _module_available("speech_recognition")

    available_engines = []
    if groq_key and has_requests:
        available_engines.append("groq_whisper")
    if openai_key and has_requests:
        available_engines.append("openai_whisper")
    if has_local_whisper:
        available_engines.append("local_whisper")
    if has_local_sr:
        available_engines.append("local_sr")

    if (groq_key or openai_key) and has_requests:
        engine = "whisper_api"
        provider = "groq" if groq_key else "openai"
        model = groq_model if groq_key else openai_model
    elif has_local_whisper or has_local_sr:
        engine = "local_stt"
        provider = "local_whisper" if has_local_whisper else "local_sr"
        model = None
    else:
        engine = "browser_fallback"
        provider = "browser"
        model = None

    return {
        "engine": engine,
        "provider": provider,
        "model": model,
        "available_engines": available_engines,
        "has_server_stt": engine != "browser_fallback",
    }


# ─── Quran Data ───────────────────────────────────────────────────────────────
BASMALAH_TEXT = "بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ"

SURAHS = {
    1: {
        "name": "الفاتحة",
        "name_en": "Al-Fatiha",
        "basmalah": None,  # البسملة هي الآية رقم 1 في سورة الفاتحة
        "ayahs": [
            {
                "number": 1,
                "text": "بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ",
                "compare_text": "بسم الله الرحمن الرحيم",
            },
            {
                "number": 2,
                "text": "ٱلۡحَمۡدُ لِلَّهِ رَبِّ ٱلۡعَٰلَمِينَ",
                "compare_text": "الحمد لله رب العالمين",
            },
            {
                "number": 3,
                "text": "ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ",
                "compare_text": "الرحمن الرحيم",
            },
            {
                "number": 4,
                "text": "مَٰلِكِ يَوۡمِ ٱلدِّينِ",
                "compare_text": "مالك يوم الدين",
            },
            {
                "number": 5,
                "text": "إِيَّاكَ نَعۡبُدُ وَإِيَّاكَ نَسۡتَعِينُ",
                "compare_text": "إياك نعبد وإياك نستعين",
            },
            {
                "number": 6,
                "text": "ٱهۡدِنَا ٱلصِّرَٰطَ ٱلۡمُسۡتَقِيمَ",
                "compare_text": "اهدنا الصراط المستقيم",
            },
            {
                "number": 7,
                "text": "صِرَٰطَ ٱلَّذِينَ أَنۡعَمۡتَ عَلَيۡهِمۡ غَيۡرِ ٱلۡمَغۡضُوبِ عَلَيۡهِمۡ وَلَا ٱلضَّآلِّينَ",
                "compare_text": "صراط الذين أنعمت عليهم غير المغضوب عليهم ولا الضالين",
            },
        ]
    },
    2: {
        "name": "البقرة",
        "name_en": "Al-Baqarah",
        "basmalah": BASMALAH_TEXT,
        "ayahs": [
            {
                "number": 1,
                "text": "الٓمٓ",
                "compare_text": "الم",
                "alt_compare_texts": ["ألف لام ميم", "الف لام ميم"],
            },
            {
                "number": 2,
                "text": "ذَٰلِكَ ٱلۡكِتَٰبُ لَا رَيۡبَۛ فِيهِۛ هُدٗى لِّلۡمُتَّقِينَ",
                "compare_text": "ذلك الكتاب لا ريب فيه هدى للمتقين",
            },
            {
                "number": 3,
                "text": "ٱلَّذِينَ يُؤۡمِنُونَ بِٱلۡغَيۡبِ وَيُقِيمُونَ ٱلصَّلَوٰةَ وَمِمَّا رَزَقۡنَٰهُمۡ يُنفِقُونَ",
                "compare_text": "الذين يؤمنون بالغيب ويقيمون الصلاة ومما رزقناهم ينفقون",
            },
            {
                "number": 4,
                "text": "وَٱلَّذِينَ يُؤۡمِنُونَ بِمَآ أُنزِلَ إِلَيۡكَ وَمَآ أُنزِلَ مِن قَبۡلِكَ وَبِٱلۡأٓخِرَةِ هُمۡ يُوقِنُونَ",
                "compare_text": "والذين يؤمنون بما أنزل إليك وما أنزل من قبلك وبالآخرة هم يوقنون",
            },
        ]
    },
    112: {
        "name": "الإخلاص",
        "name_en": "Al-Ikhlas",
        "basmalah": BASMALAH_TEXT,
        "ayahs": [
            {
                "number": 1,
                "text": "قُلۡ هُوَ ٱللَّهُ أَحَدٌ",
                "compare_text": "قل هو الله أحد",
            },
            {
                "number": 2,
                "text": "ٱللَّهُ ٱلصَّمَدُ",
                "compare_text": "الله الصمد",
            },
            {
                "number": 3,
                "text": "لَمۡ يَلِدۡ وَلَمۡ يُولَدۡ",
                "compare_text": "لم يلد ولم يولد",
            },
            {
                "number": 4,
                "text": "وَلَمۡ يَكُن لَّهُۥ كُفُوًا أَحَدٌۢ",
                "compare_text": "ولم يكن له كفوا أحد",
            },
        ]
    },
    113: {
        "name": "الفلق",
        "name_en": "Al-Falaq",
        "basmalah": BASMALAH_TEXT,
        "ayahs": [
            {
                "number": 1,
                "text": "قُلۡ أَعُوذُ بِرَبِّ ٱلۡفَلَقِ",
                "compare_text": "قل أعوذ برب الفلق",
            },
            {
                "number": 2,
                "text": "مِن شَرِّ مَا خَلَقَ",
                "compare_text": "من شر ما خلق",
            },
            {
                "number": 3,
                "text": "وَمِن شَرِّ غَاسِقٍ إِذَا وَقَبَ",
                "compare_text": "ومن شر غاسق إذا وقب",
            },
            {
                "number": 4,
                "text": "وَمِن شَرِّ ٱلنَّفَّٰثَٰتِ فِي ٱلۡعُقَدِ",
                "compare_text": "ومن شر النفاثات في العقد",
            },
            {
                "number": 5,
                "text": "وَمِن شَرِّ حَاسِدٍ إِذَا حَسَدَ",
                "compare_text": "ومن شر حاسد إذا حسد",
            },
        ]
    },
    114: {
        "name": "الناس",
        "name_en": "An-Nas",
        "basmalah": BASMALAH_TEXT,
        "ayahs": [
            {
                "number": 1,
                "text": "قُلۡ أَعُوذُ بِرَبِّ ٱلنَّاسِ",
                "compare_text": "قل أعوذ برب الناس",
            },
            {
                "number": 2,
                "text": "مَلِكِ ٱلنَّاسِ",
                "compare_text": "ملك الناس",
            },
            {
                "number": 3,
                "text": "إِلَٰهِ ٱلنَّاسِ",
                "compare_text": "إله الناس",
            },
            {
                "number": 4,
                "text": "مِن شَرِّ ٱلۡوَسۡوَاسِ ٱلۡخَنَّاسِ",
                "compare_text": "من شر الوسواس الخناس",
            },
            {
                "number": 5,
                "text": "ٱلَّذِي يُوَسۡوِسُ فِي صُدُورِ ٱلنَّاسِ",
                "compare_text": "الذي يوسوس في صدور الناس",
            },
            {
                "number": 6,
                "text": "مِنَ ٱلۡجِنَّةِ وَٱلنَّاسِ",
                "compare_text": "من الجنة والناس",
            },
        ]
    },
}


def lookup_ayah(surah_number, ayah_number):
    """
    Search for an ayah in SURAHS by surah_number and ayah_number.
    Returns dict with text, compare_text, alt_compare_texts or None.
    """
    try:
        s_num = int(surah_number)
        a_num = int(ayah_number)
    except (TypeError, ValueError):
        return None

    surah = SURAHS.get(s_num)
    if not surah:
        return None

    for ayah in surah["ayahs"]:
        if ayah["number"] == a_num:
            return ayah
    return None


# ─── Text Normalization ───────────────────────────────────────────────────────

# Unicode ranges for Arabic diacritics (Tashkeel & Quranic annotations)
TASHKEEL = re.compile(
    r'[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED\u0640]'
)

# Map various Alef forms and similar letters to normalized forms
ALEF_NORMALIZE = str.maketrans({
    'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ٳ': 'ا',
    'ة': 'ه',  # Ta' Marbuta → Ha
    'ى': 'ي',  # Alef Maqsura → Ya
    'ؤ': 'و',  # Waw Hamza → Waw
    'ئ': 'ي',  # Ya Hamza → Ya
    'ء': '',   # Standalone Hamza
})

PUNCTUATION = re.compile(r'[،؟!.,؛:«»"\'\-\s]+')


def normalize_arabic(text: str) -> str:
    """
    تطبيع النص العربي لأغراض المقارنة:
    1. إزالة التشكيل (حركات، سكون، شدة، ألف خنجرية، علامات وقف)
    2. توحيد صور الألف والحروف المتعددة
    3. إزالة علامات الترقيم والمسافات الزائدة
    """
    if not text:
        return ""
    text = TASHKEEL.sub('', text)
    text = text.translate(ALEF_NORMALIZE)
    text = PUNCTUATION.sub(' ', text)
    return text.strip()


# ─── Comparison Logic ─────────────────────────────────────────────────────────

def _score_against_candidate(candidate_text: str, recited: str):
    """Score a recited string against a single normalized reference candidate."""
    cand_clean = normalize_arabic(candidate_text).split()
    recit_clean = normalize_arabic(recited).split()

    matcher = difflib.SequenceMatcher(
        None,
        ' '.join(cand_clean),
        ' '.join(recit_clean),
        autojunk=False
    )
    ratio = matcher.ratio()

    sm = difflib.SequenceMatcher(None, cand_clean, recit_clean, autojunk=False)
    matched_indices = set()
    for block in sm.get_matching_blocks():
        for i in range(block.size):
            matched_indices.add(block.a + i)

    return ratio, cand_clean, matched_indices


def compare_texts(
    original: str,
    recited: str,
    display_text: str = None,
    alt_compare_texts: list = None,
) -> dict:
    """
    مقارنة ذكية بين نص الآية الأصلية والنص المتلوّ.
    تُستخدم compare_text (الرسم الإملائي) للمقارنة الدقيقة مع إبقاء display_text (الرسم العثماني) للعرض والتلوين.
    """
    display = display_text if display_text else original
    display_words = display.split()

    # Best score against primary compare text
    best_ratio, orig_clean, matched_indices = _score_against_candidate(original, recited)

    # Check alternative spoken spellings (e.g. "ألف لام ميم" for "الٓمٓ")
    matched_alt = False
    if alt_compare_texts:
        for alt in alt_compare_texts:
            alt_ratio, _, _ = _score_against_candidate(alt, recited)
            if alt_ratio > best_ratio:
                best_ratio = alt_ratio
                matched_alt = True

    ratio = best_ratio

    # Build word-level highlight results using the Uthmani display words
    word_results = []
    if matched_alt and ratio >= 0.85:
        word_results = [{"word": word, "correct": True} for word in display_words]
    else:
        clean_idx = 0
        for word in display_words:
            clean_word = normalize_arabic(word)
            if not clean_word:
                word_results.append({"word": word, "correct": True})
                continue
            if len(orig_clean) == len([w for w in display_words if normalize_arabic(w)]):
                is_correct = clean_idx in matched_indices
            else:
                is_correct = ratio >= 0.85
            word_results.append({"word": word, "correct": is_correct})
            clean_idx += 1

    return {
        "ratio":        round(ratio, 4),
        "percentage":   round(ratio * 100, 1),
        "passed":       ratio >= 0.85,
        "word_results": word_results,
    }


def _build_comparison_response(result: dict, transcribed: str, engine: str = None, provider: str = None) -> dict:
    """Standardize the JSON response for both /process_audio and /api/compare."""
    return {
        "success":      True,
        "transcribed":  transcribed,
        "passed":       result["passed"],
        "percentage":   result["percentage"],
        "word_results": result["word_results"],
        "engine":       engine,
        "provider":     provider,
        "message":      "أحسنت! تلاوة صحيحة ✓" if result["passed"] else f"نسبة التطابق {result['percentage']}% — حاول مرة أخرى",
    }


# ─── Speech Recognition ───────────────────────────────────────────────────────

def _transcribe_with_whisper_api(
    audio_path: str,
    api_url: str,
    api_key: str,
    model: str,
    provider: str,
    original_filename: str = None,
    mimetype: str = None,
) -> dict:
    """Call Groq or OpenAI Whisper REST API directly using the original uploaded audio file."""
    if requests is None:
        return {
            "text": "",
            "engine": "whisper_api",
            "provider": provider,
            "error_type": "no_engine",
            "error_message": "مكتبة requests غير مثبّتة على السيرفر للاتصال بخدمة Whisper API.",
        }

    filename = original_filename or os.path.basename(audio_path) or "recording.webm"
    content_type = mimetype or "application/octet-stream"

    try:
        with open(audio_path, "rb") as f:
            resp = requests.post(
                api_url,
                headers={"Authorization": f"Bearer {api_key}"},
                files={"file": (filename, f, content_type)},
                data={
                    "model": model,
                    "language": "ar",
                    "response_format": "json",
                    "prompt": "بسم الله الرحمن الرحيم، تلاوة قرآنية عربية.",
                },
                timeout=30,
            )

        if resp.status_code in (401, 403):
            logger.error(f"{provider} Whisper API auth error: HTTP {resp.status_code}")
            return {
                "text": "",
                "engine": "whisper_api",
                "provider": provider,
                "error_type": "auth_error",
                "error_message": f"مفتاح API غير صالح أو غير مصرح به لخدمة {provider.upper()} Whisper.",
            }
        if resp.status_code == 429:
            logger.error(f"{provider} Whisper API rate limit: HTTP 429")
            return {
                "text": "",
                "engine": "whisper_api",
                "provider": provider,
                "error_type": "rate_limit",
                "error_message": f"تم تجاوز حد الطلبات المؤقت لخدمة {provider.upper()} Whisper. حاول بعد قليل.",
            }
        if not resp.ok:
            logger.error(f"{provider} Whisper API error: HTTP {resp.status_code} - {resp.text[:300]}")
            return {
                "text": "",
                "engine": "whisper_api",
                "provider": provider,
                "error_type": "api_error",
                "error_message": f"تعذّر التحويل عبر خدمة {provider.upper()} Whisper (خطأ {resp.status_code}).",
            }

        data = resp.json()
        text = (data.get("text") or "").strip()
        logger.info(f"{provider} Whisper API result: {text}")
        if not text:
            return {
                "text": "",
                "engine": "whisper_api",
                "provider": provider,
                "error_type": "unintelligible",
                "error_message": "لم يُلتقط كلام واضح في التسجيل. حاول التلاوة بصوت أوضح.",
            }
        return {
            "text": text,
            "engine": "whisper_api",
            "provider": provider,
            "error_type": None,
            "error_message": None,
        }

    except requests.exceptions.Timeout:
        logger.error(f"{provider} Whisper API timeout")
        return {
            "text": "",
            "engine": "whisper_api",
            "provider": provider,
            "error_type": "network_error",
            "error_message": f"انتهت مهلة الاتصال بخدمة {provider.upper()} Whisper. تحقّق من الاتصال وحاول مجدداً.",
        }
    except requests.exceptions.RequestException as e:
        logger.error(f"{provider} Whisper API network error: {e}")
        return {
            "text": "",
            "engine": "whisper_api",
            "provider": provider,
            "error_type": "network_error",
            "error_message": f"تعذّر الاتصال بخدمة {provider.upper()} Whisper عبر الشبكة.",
        }
    except ValueError as e:
        logger.error(f"{provider} Whisper API invalid JSON response: {e}")
        return {
            "text": "",
            "engine": "whisper_api",
            "provider": provider,
            "error_type": "api_error",
            "error_message": f"استجابة غير صالحة من خدمة {provider.upper()} Whisper.",
        }


def transcribe_audio(audio_path: str, original_filename: str = None, mimetype: str = None) -> dict:
    """
    تحويل الصوت إلى نص.
    الترتيب:
    1. Groq Whisper API (عند ضبط GROQ_API_KEY)
    2. OpenAI Whisper API (عند ضبط OPENAI_API_KEY)
    3. OpenAI Whisper المحلي (fallback محلي فقط)
    4. Google SpeechRecognition المحلي (fallback محلي فقط)
    """
    groq_key = (os.environ.get("GROQ_API_KEY") or "").strip()
    openai_key = (os.environ.get("OPENAI_API_KEY") or "").strip()
    groq_model = (os.environ.get("GROQ_WHISPER_MODEL") or DEFAULT_GROQ_MODEL).strip()
    openai_model = (os.environ.get("OPENAI_WHISPER_MODEL") or DEFAULT_OPENAI_MODEL).strip()

    # 1) Groq Whisper API
    if groq_key:
        logger.info(f"Using Groq Whisper API ({groq_model}) …")
        res = _transcribe_with_whisper_api(
            audio_path, GROQ_API_URL, groq_key, groq_model, "groq",
            original_filename=original_filename, mimetype=mimetype,
        )
        if res["text"] or not openai_key:
            return res
        logger.warning("Groq Whisper API failed, trying OpenAI Whisper API fallback …")

    # 2) OpenAI Whisper API
    if openai_key:
        logger.info(f"Using OpenAI Whisper API ({openai_model}) …")
        return _transcribe_with_whisper_api(
            audio_path, OPENAI_API_URL, openai_key, openai_model, "openai",
            original_filename=original_filename, mimetype=mimetype,
        )

    # 3) Local OpenAI Whisper (optional, local only)
    local_attempted = False
    last_local_error = None
    if _module_available("whisper"):
        local_attempted = True
        try:
            import whisper
            logger.info("Using local OpenAI Whisper for transcription …")
            model = whisper.load_model("small")
            result = model.transcribe(audio_path, language="ar", fp16=False)
            text = (result.get("text") or "").strip()
            logger.info(f"Local Whisper result: {text}")
            if text:
                return {
                    "text": text,
                    "engine": "local_stt",
                    "provider": "local_whisper",
                    "error_type": None,
                    "error_message": None,
                }
        except Exception as e:
            logger.error(f"Local Whisper error: {e}")
            last_local_error = f"تعذّر تشغيل نموذج Whisper المحلي: {e}"

    # 4) Local SpeechRecognition / Google STT (optional, local only)
    if _module_available("speech_recognition"):
        local_attempted = True
        try:
            import speech_recognition as sr
            logger.info("Using local SpeechRecognition (Google STT) …")
            recognizer = sr.Recognizer()
            with sr.AudioFile(audio_path) as source:
                audio_data = recognizer.record(source)
            text = recognizer.recognize_google(audio_data, language="ar-SA")
            logger.info(f"Google STT result: {text}")
            if text:
                return {
                    "text": text,
                    "engine": "local_stt",
                    "provider": "local_sr",
                    "error_type": None,
                    "error_message": None,
                }
        except Exception as e:
            err_name = type(e).__name__
            if err_name == "UnknownValueError":
                logger.warning("Google STT could not understand audio.")
                return {
                    "text": "",
                    "engine": "local_stt",
                    "provider": "local_sr",
                    "error_type": "unintelligible",
                    "error_message": "لم نتمكن من فهم الصوت. تأكد من وضوح التلاوة والميكروفون.",
                }
            if err_name == "RequestError":
                logger.error(f"Google STT network error: {e}")
                return {
                    "text": "",
                    "engine": "local_stt",
                    "provider": "local_sr",
                    "error_type": "network_error",
                    "error_message": "تعذّر الاتصال بخدمة التعرّف الصوتي عبر الشبكة.",
                }
            logger.error(f"Google STT error: {e}")
            last_local_error = f"خطأ في محرك التعرّف المحلي: {e}"

    if not local_attempted:
        return {
            "text": "",
            "engine": None,
            "provider": None,
            "error_type": "no_engine",
            "error_message": "لا يوجد محرك تحويل صوت إلى نص (STT) مفعّل على السيرفر. أضف GROQ_API_KEY أو OPENAI_API_KEY في متغيرات البيئة، أو استخدم تعرّف المتصفح.",
        }

    return {
        "text": "",
        "engine": "local_stt",
        "provider": None,
        "error_type": "api_error" if last_local_error else "unintelligible",
        "error_message": last_local_error or "لم نتمكن من فهم الصوت. تأكد من وضوح التلاوة والميكروفون.",
    }


# ─── Routes ───────────────────────────────────────────────────────────────────

@app.route('/')
def index():
    """الصفحة الرئيسية"""
    surah_list = [
        {"number": k, "name": v["name"], "ayah_count": len(v["ayahs"])}
        for k, v in SURAHS.items()
    ]
    return render_template('index.html', surah_list=surah_list)


@app.route('/api/config')
def api_config():
    """إرجاع حالة محرك التعرّف الصوتي النشط على السيرفر."""
    return jsonify(get_stt_config())


@app.route('/api/surah/<int:surah_number>')
def get_surah(surah_number: int):
    """إرجاع بيانات السورة"""
    if surah_number not in SURAHS:
        return jsonify({"error": "السورة غير موجودة"}), 404
    data = dict(SURAHS[surah_number])
    data["number"] = surah_number
    return jsonify(data)


@app.route('/api/audio/<int:surah_number>/<int:ayah_number>')
def get_audio_url(surah_number: int, ayah_number: int):
    """
    إرجاع رابط تلاوة الشيخ المنشاوي من API مجانية (EveryAyah).
    صيغة الرابط: https://everyayah.com/data/{القارئ}/{رقم_السورة_3خانات}{رقم_الآية_3خانات}.mp3
    """
    reciter = "Minshawy_Murattal_128kbps"
    s = str(surah_number).zfill(3)
    a = str(ayah_number).zfill(3)
    url = f"https://everyayah.com/data/{reciter}/{s}{a}.mp3"
    return jsonify({"url": url, "reciter": "الشيخ محمد صديق المنشاوي"})


@app.route('/api/compare', methods=['POST'])
def api_compare():
    """
    مقارنة نص مُفرَّغ (مثلاً من Web Speech API في المتصفح) مع الآية المطلوبة.
    يستقبل JSON: { surah_number, ayah_number, transcribed, (optional) ayah_text }
    """
    payload = request.get_json(silent=True) or {}
    transcribed = (payload.get("transcribed") or "").strip()
    surah_number = payload.get("surah_number")
    ayah_number = payload.get("ayah_number")
    fallback_text = (payload.get("ayah_text") or "").strip()

    if not transcribed:
        return jsonify({
            "success": False,
            "transcribed": "",
            "percentage": 0,
            "word_results": [],
            "message": "لم يُستقبل نص مسموع للمقارنة.",
        }), 400

    ayah = lookup_ayah(surah_number, ayah_number)
    if ayah:
        display_text = ayah["text"]
        compare_ref = ayah.get("compare_text") or display_text
        alt_texts = ayah.get("alt_compare_texts")
    elif fallback_text:
        display_text = fallback_text
        compare_ref = fallback_text
        alt_texts = None
    else:
        return jsonify({"error": "بيانات الآية غير موجودة"}), 404

    result = compare_texts(
        compare_ref,
        transcribed,
        display_text=display_text,
        alt_compare_texts=alt_texts,
    )
    return jsonify(_build_comparison_response(result, transcribed, engine="browser_fallback", provider="browser"))


@app.route('/process_audio', methods=['POST'])
def process_audio():
    """
    المسار الرئيسي لمعالجة الصوت المسجّل:
    1. استلام الملف الصوتي
    2. تحديد نص الآية من SURAHS (مع fallback لـ ayah_text)
    3. تحويل الصوت إلى نص (Whisper API أو المحركات المحلية)
    4. مقارنته بنص المقارنة الإملائي وإرجاع النتيجة
    """
    if 'audio' not in request.files:
        return jsonify({"error": "لم يُرسَل ملف صوتي"}), 400

    surah_number = request.form.get('surah_number')
    ayah_number = request.form.get('ayah_number')
    fallback_text = (request.form.get('ayah_text') or '').strip()

    ayah = lookup_ayah(surah_number, ayah_number)
    if ayah:
        display_text = ayah["text"]
        compare_ref = ayah.get("compare_text") or display_text
        alt_texts = ayah.get("alt_compare_texts")
    elif fallback_text:
        display_text = fallback_text
        compare_ref = fallback_text
        alt_texts = None
    else:
        return jsonify({"error": "نص الآية أو رقم السورة/الآية مفقود"}), 400

    audio_file = request.files['audio']
    logger.info(f"Received audio: {audio_file.filename}, mimetype: {audio_file.mimetype}")

    stt_config = get_stt_config()
    if not stt_config["has_server_stt"]:
        return jsonify({
            "success": False,
            "transcribed": "",
            "error_type": "no_engine",
            "message": "لا يوجد محرك تحويل صوت إلى نص (STT) مفعّل على السيرفر. أضف GROQ_API_KEY أو OPENAI_API_KEY أو استخدم تعرّف المتصفح.",
            "word_results": [],
            "percentage": 0,
        }), 503

    suffix = '.webm'
    if audio_file.filename and '.' in audio_file.filename:
        suffix = '.' + audio_file.filename.rsplit('.', 1)[-1].lower()

    tmp_path = None
    wav_path = None

    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            audio_file.save(tmp.name)
            tmp_path = tmp.name

        target_path = tmp_path
        # التحويل إلى WAV محلياً فقط إذا كان المحرك النشط محلياً (ليس Whisper API)
        if stt_config["engine"] == "local_stt" and not suffix.endswith('.wav'):
            try:
                from pydub import AudioSegment
                audio = AudioSegment.from_file(tmp_path)
                wav_path = tmp_path.rsplit('.', 1)[0] + '.wav'
                audio.export(wav_path, format='wav')
                target_path = wav_path
                logger.info(f"Converted to WAV for local STT: {wav_path}")
            except Exception as e:
                logger.warning(f"pydub conversion skipped: {e} — using original file")

        stt_result = transcribe_audio(
            target_path,
            original_filename=audio_file.filename,
            mimetype=audio_file.mimetype,
        )
        transcribed = stt_result["text"]
        logger.info(f"Transcribed text: '{transcribed}' (engine={stt_result['engine']}, error={stt_result['error_type']})")

        if not transcribed:
            status_code = 200 if stt_result["error_type"] == "unintelligible" else 502
            if stt_result["error_type"] == "no_engine":
                status_code = 503
            elif stt_result["error_type"] == "auth_error":
                status_code = 401
            elif stt_result["error_type"] == "rate_limit":
                status_code = 429

            return jsonify({
                "success": False,
                "transcribed": "",
                "error_type": stt_result["error_type"],
                "engine": stt_result["engine"],
                "provider": stt_result["provider"],
                "message": stt_result["error_message"] or "لم نتمكن من فهم الصوت. تأكد من وضوح التلاوة والميكروفون.",
                "word_results": [],
                "percentage": 0,
            }), status_code

        result = compare_texts(
            compare_ref,
            transcribed,
            display_text=display_text,
            alt_compare_texts=alt_texts,
        )
        logger.info(f"Comparison result: ratio={result['ratio']}, passed={result['passed']}")

        return jsonify(_build_comparison_response(
            result,
            transcribed,
            engine=stt_result["engine"],
            provider=stt_result["provider"],
        ))

    except Exception as e:
        logger.error(f"Error processing audio: {e}", exc_info=True)
        return jsonify({"error": f"خطأ في المعالجة على السيرفر: {str(e)}"}), 500

    finally:
        for path in {tmp_path, wav_path}:
            if path and os.path.exists(path):
                try:
                    os.unlink(path)
                except OSError:
                    pass


# ─── Main ─────────────────────────────────────────────────────────────────────

if __name__ == '__main__':
    cfg = get_stt_config()
    logger.info(f"🕌 تطبيق تحفيظ القرآن الكريم يعمل على http://localhost:5000 (engine={cfg['engine']}, provider={cfg['provider']})")
    app.run(debug=True, host='0.0.0.0', port=5000)

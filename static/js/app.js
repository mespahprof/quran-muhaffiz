/**
 * مُحَفِّظ — Frontend Application Logic
 * Quran Memorization & Recitation Correction App
 */

// ─── State ──────────────────────────────────────────────────────────────────
let currentSurah       = null;
let currentSurahNumber = null;
let currentAyahIdx     = 0;
let mediaRecorder      = null;
let speechRecognition  = null;
let audioChunks        = [];
let isRecording        = false;
let autoAdvanceTimer   = null;
let lastLoadedAudioKey = null;
let sessionCorrect     = 0;
let sessionErrors      = 0;
let sessionAttempts    = 0;
let sttConfig          = {
  engine: 'browser_fallback',
  provider: 'browser',
  available_engines: [],
  has_server_stt: false,
};

const tips = [
  "اجلس في مكان هادئ وقل أعوذ بالله من الشيطان الرجيم قبل البدء.",
  "رتّل القرآن ترتيلاً واضحاً ومجوّداً لتحصل على أفضل نتيجة.",
  "اضغط زر 'استمع' أولاً لتسمع تلاوة الشيخ ثم كرّرها بعده.",
  "إذا أخطأت في كلمة، حاول مرة أخرى مع التركيز على مخرج الحرف.",
  "التكرار هو مفتاح الحفظ — اهدف لتلاوة كل آية ثلاث مرات صحيحة.",
  "يمكنك التنقل بين الآيات بالنقر على النقاط في الأعلى.",
  "استخدم سماعات الرأس لتحسين جودة الصوت المسجّل.",
  "التجويد يساعد على الحفظ — انتبه للمدود والغنن.",
];

// ─── DOM Refs ────────────────────────────────────────────────────────────────
const surahSelect        = document.getElementById('surahSelect');
const surahNameEl        = document.getElementById('surahName');
const ayahCounterEl      = document.getElementById('ayahCounter');
const ayahTextDisplay    = document.getElementById('ayahTextDisplay');
const ayahNumberBadge    = document.getElementById('ayahNumberBadge');
const basmalahBanner     = document.getElementById('basmalahBanner');
const ayahDots           = document.getElementById('ayahDots');
const resultBadge        = document.getElementById('resultBadge');
const transcribedSection = document.getElementById('transcribedSection');
const transcribedText    = document.getElementById('transcribedText');
const matchSection       = document.getElementById('matchSection');
const matchPercent       = document.getElementById('matchPercent');
const matchBar           = document.getElementById('matchBar');
const statusText         = document.getElementById('statusText');
const micBtn             = document.getElementById('micBtn');
const micIcon            = document.getElementById('micIcon');
const stopIcon           = document.getElementById('stopIcon');
const waveform           = document.getElementById('waveform');
const retryBtn           = document.getElementById('retryBtn');
const sheikhAudio        = document.getElementById('sheikhAudio');
const sessionScoreEl     = document.getElementById('sessionScore');
const statCorrect        = document.getElementById('statCorrect');
const statErrors         = document.getElementById('statErrors');
const statAttempts       = document.getElementById('statAttempts');
const tipText            = document.getElementById('tipText');
const playBtn            = document.getElementById('playBtn');
const playBtnLabel       = document.getElementById('playBtnLabel');
const engineBadge        = document.getElementById('engineBadge');

// ─── Init ────────────────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  rotateTip();
  setInterval(rotateTip, 12000);
  createParticles();
  setupAudioEvents();
  await loadConfig();
  await loadSurah(parseInt(surahSelect.value, 10));
});

surahSelect.addEventListener('change', () => {
  loadSurah(parseInt(surahSelect.value, 10));
});

// ─── Load Server STT Config ──────────────────────────────────────────────────
async function loadConfig() {
  try {
    const resp = await fetch('/api/config');
    if (resp.ok) {
      sttConfig = await resp.json();
    }
  } catch (e) {
    console.warn('Could not fetch /api/config, using browser_fallback:', e);
  }
  updateEngineBadge();
}

function updateEngineBadge() {
  if (!engineBadge) return;
  engineBadge.classList.remove('hidden', 'engine-api', 'engine-local', 'engine-browser');

  if (sttConfig.engine === 'whisper_api') {
    const providerLabel = sttConfig.provider === 'groq' ? 'Groq Whisper' : 'Whisper API';
    engineBadge.textContent = providerLabel;
    engineBadge.classList.add('engine-api');
  } else if (sttConfig.engine === 'local_stt') {
    engineBadge.textContent = 'محلي';
    engineBadge.classList.add('engine-local');
  } else {
    engineBadge.textContent = 'تعرّف المتصفح';
    engineBadge.classList.add('engine-browser');
  }
}

// ─── Auto-advance Timer Helper ───────────────────────────────────────────────
function cancelAutoAdvance() {
  if (autoAdvanceTimer !== null) {
    clearTimeout(autoAdvanceTimer);
    autoAdvanceTimer = null;
  }
}

// ─── Load Surah ───────────────────────────────────────────────────────────────
async function loadSurah(surahNumber) {
  cancelAutoAdvance();
  stopSheikhAudio();
  setStatus('جاري تحميل السورة…');
  try {
    const resp = await fetch(`/api/surah/${surahNumber}`);
    if (!resp.ok) throw new Error('فشل تحميل السورة');
    currentSurah       = await resp.json();
    currentSurahNumber = currentSurah.number || surahNumber;
    currentAyahIdx     = 0;
    lastLoadedAudioKey = null;
    surahNameEl.textContent = `سورة ${currentSurah.name}`;
    updateBasmalah();
    buildDots();
    renderAyah();
    clearResult(false);
    setStatus('');
  } catch (e) {
    setStatus('❌ خطأ في تحميل السورة');
    console.error(e);
  }
}

function updateBasmalah() {
  if (!basmalahBanner || !currentSurah) return;
  if (currentSurah.basmalah) {
    basmalahBanner.textContent = currentSurah.basmalah;
    basmalahBanner.classList.remove('hidden');
  } else {
    basmalahBanner.textContent = '';
    basmalahBanner.classList.add('hidden');
  }
}

// ─── Render Ayah ─────────────────────────────────────────────────────────────
function renderAyah(wordResults = null) {
  if (!currentSurah) return;
  const ayah  = currentSurah.ayahs[currentAyahIdx];
  const total = currentSurah.ayahs.length;

  ayahNumberBadge.textContent = toArabicNum(ayah.number);
  ayahCounterEl.textContent   = `${toArabicNum(currentAyahIdx + 1)} / ${toArabicNum(total)}`;
  updateDots();

  ayahTextDisplay.innerHTML = '';
  const words = ayah.text.split(' ').filter(w => w.trim());

  if (wordResults && wordResults.length > 0) {
    wordResults.forEach((wr, i) => {
      const span = document.createElement('span');
      span.textContent = wr.word;
      span.className   = wr.correct ? 'word-correct' : 'word-incorrect';
      ayahTextDisplay.appendChild(span);
      if (i < wordResults.length - 1) {
        ayahTextDisplay.appendChild(document.createTextNode(' '));
      }
    });
  } else {
    words.forEach((word, i) => {
      const span = document.createElement('span');
      span.textContent = word;
      span.className   = 'word-normal';
      ayahTextDisplay.appendChild(span);
      if (i < words.length - 1) {
        ayahTextDisplay.appendChild(document.createTextNode(' '));
      }
    });
  }

  // لا نعيد تحميل الصوت عند إعادة تلوين الكلمات فقط
  const audioKey = `${currentSurahNumber}:${ayah.number}`;
  if (!wordResults && lastLoadedAudioKey !== audioKey) {
    loadSheikhAudio();
  }
}

// ─── Sheikh Audio ─────────────────────────────────────────────────────────────
function setPlayButtonState(state) {
  if (!playBtn) return;
  playBtn.classList.remove('opacity-50', 'opacity-70');
  if (state === 'loading') {
    playBtn.classList.add('opacity-70');
    if (playBtnLabel) playBtnLabel.textContent = 'تحميل…';
  } else if (state === 'playing') {
    playBtn.classList.add('opacity-50');
    if (playBtnLabel) playBtnLabel.textContent = 'جاري التشغيل';
  } else {
    if (playBtnLabel) playBtnLabel.textContent = 'استمع';
  }
}

function stopSheikhAudio() {
  if (!sheikhAudio) return;
  try {
    sheikhAudio.pause();
    sheikhAudio.currentTime = 0;
  } catch (e) { /* silent */ }
  setPlayButtonState('idle');
}

function setupAudioEvents() {
  if (!sheikhAudio) return;

  sheikhAudio.onplaying = () => {
    setPlayButtonState('playing');
  };

  sheikhAudio.onwaiting = () => {
    setPlayButtonState('loading');
  };

  sheikhAudio.onpause = () => {
    setPlayButtonState('idle');
  };

  sheikhAudio.onended = () => {
    setPlayButtonState('idle');
  };

  sheikhAudio.onerror = () => {
    setPlayButtonState('idle');
    setStatus('⚠️ تعذّر تحميل صوت الشيخ لهذه الآية. تحقّق من الاتصال أو حاول مجدداً.');
  };
}

async function loadSheikhAudio() {
  if (!currentSurah || currentSurahNumber === null) return;
  const ayah = currentSurah.ayahs[currentAyahIdx];
  const audioKey = `${currentSurahNumber}:${ayah.number}`;
  lastLoadedAudioKey = audioKey;

  try {
    const resp = await fetch(`/api/audio/${currentSurahNumber}/${ayah.number}`);
    if (!resp.ok) throw new Error('فشل جلب رابط الصوت');
    const data = await resp.json();
    // Ignore stale response if user switched ayah while fetching
    if (lastLoadedAudioKey !== audioKey) return;
    sheikhAudio.src = data.url;
    sheikhAudio.load();
    setPlayButtonState('idle');
  } catch (e) {
    lastLoadedAudioKey = null;
    setPlayButtonState('idle');
    console.warn('loadSheikhAudio failed:', e);
  }
}

async function playSheikhAudio() {
  if (!currentSurah) return;
  const ayah = currentSurah.ayahs[currentAyahIdx];
  const audioKey = `${currentSurahNumber}:${ayah.number}`;

  if (!sheikhAudio.src || lastLoadedAudioKey !== audioKey) {
    setPlayButtonState('loading');
    setStatus('جاري تجهيز تلاوة الشيخ…');
    await loadSheikhAudio();
  }

  if (!sheikhAudio.src) {
    setPlayButtonState('idle');
    setStatus('⚠️ تعذّر تجهيز رابط الصوت.');
    return;
  }

  try {
    setPlayButtonState('loading');
    sheikhAudio.currentTime = 0;
    await sheikhAudio.play();
    setStatus('');
  } catch (err) {
    setPlayButtonState('idle');
    setStatus('⚠️ تعذّر تشغيل الصوت. حاول الضغط مرة أخرى.');
    console.warn('Audio play error:', err);
  }
}

// ─── Recording ────────────────────────────────────────────────────────────────
async function toggleRecording() {
  if (isRecording) {
    stopRecording();
  } else {
    await startRecording();
  }
}

async function startRecording() {
  cancelAutoAdvance();
  stopSheikhAudio();
  clearResult();

  if (sttConfig.engine === 'browser_fallback') {
    startBrowserSpeechRecognition();
    return;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setStatus('❌ متصفحك لا يدعم تسجيل الصوت عبر الميكروفون.');
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    audioChunks  = [];

    const mimeType = getSupportedMimeType();
    mediaRecorder  = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);

    mediaRecorder.ondataavailable = e => {
      if (e.data.size > 0) audioChunks.push(e.data);
    };

    mediaRecorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      await submitAudio();
    };

    mediaRecorder.start(200);
    isRecording = true;
    setRecordingUI(true);
    setStatus('🎙️ جاري التسجيل… اتلُ الآية بوضوح');
  } catch (err) {
    console.error(err);
    setStatus('❌ تعذّر الوصول للميكروفون. تأكد من الإذن في المتصفح.');
  }
}

function stopRecording() {
  cancelAutoAdvance();
  if (sttConfig.engine === 'browser_fallback' && speechRecognition) {
    try {
      speechRecognition.stop();
    } catch (e) { /* silent */ }
    isRecording = false;
    setRecordingUI(false);
    showSpinner();
    return;
  }

  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop();
    isRecording = false;
    setRecordingUI(false);
    showSpinner();
  }
}

function getSupportedMimeType() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
  const types = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/ogg',
    'audio/mp4',
  ];
  return types.find(t => MediaRecorder.isTypeSupported(t)) || '';
}

function mimeTypeToExtension(mimeType) {
  const m = (mimeType || '').toLowerCase();
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('mp4') || m.includes('m4a')) return 'mp4';
  if (m.includes('wav')) return 'wav';
  return 'webm';
}

// ─── Browser Web Speech API Fallback ─────────────────────────────────────────
function startBrowserSpeechRecognition() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    setStatus('⚠️ متصفحك لا يدعم التعرّف الصوتي (Web Speech API). استخدم Chrome/Edge أو أضف GROQ_API_KEY على السيرفر.');
    return;
  }

  let finalTranscript = '';
  let hadError = false;

  speechRecognition = new SpeechRec();
  speechRecognition.lang = 'ar-SA';
  speechRecognition.interimResults = true;
  speechRecognition.continuous = true;
  speechRecognition.maxAlternatives = 1;

  speechRecognition.onstart = () => {
    isRecording = true;
    setRecordingUI(true);
    setStatus('🎙️ جاري الاستماع عبر المتصفح… اتلُ الآية بوضوح');
  };

  speechRecognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const t = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalTranscript += t + ' ';
      } else {
        interim += t;
      }
    }
    const preview = (finalTranscript + interim).trim();
    if (preview) {
      transcribedSection.classList.remove('hidden');
      transcribedText.textContent = `"${preview}"`;
    }
  };

  speechRecognition.onerror = (event) => {
    hadError = true;
    isRecording = false;
    setRecordingUI(false);
    hideSpinner();
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
      setStatus('❌ تعذّر الوصول للميكروفون. تأكد من الإذن في المتصفح.');
    } else if (event.error === 'network') {
      setStatus('❌ تعذّر الاتصال بخدمة التعرّف الصوتي في المتصفح (تحقّق من الإنترنت).');
    } else if (event.error === 'no-speech') {
      setStatus('⚠️ لم يُلتقط صوت. جرّب مرة أخرى.');
    } else {
      setStatus(`⚠️ خطأ في تعرّف المتصفح: ${event.error}`);
    }
  };

  speechRecognition.onend = async () => {
    isRecording = false;
    setRecordingUI(false);
    if (hadError) return;

    const text = finalTranscript.trim();
    if (!text) {
      hideSpinner();
      setStatus('⚠️ لم يُلتقط نص مسموع. حاول التلاوة بوضوح.');
      return;
    }

    await submitBrowserTranscript(text);
  };

  try {
    speechRecognition.start();
  } catch (err) {
    console.error(err);
    setStatus('❌ تعذّر بدء التعرّف الصوتي في المتصفح.');
  }
}

async function submitBrowserTranscript(transcribed) {
  if (!currentSurah) return;
  const ayah = currentSurah.ayahs[currentAyahIdx];

  sessionAttempts++;
  updateStats();
  showSpinner();

  try {
    const resp = await fetch('/api/compare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        surah_number: currentSurahNumber,
        ayah_number: ayah.number,
        ayah_text: ayah.text,
        transcribed,
      }),
    });
    const data = await resp.json();
    hideSpinner();

    if (!resp.ok || data.error) {
      showResultBadge(false, `❌ ${data.message || data.error || 'خطأ في مقارنة التلاوة'}`);
      return;
    }

    showAnalysisResult(data);
  } catch (e) {
    hideSpinner();
    setStatus('❌ خطأ في الاتصال بالسيرفر للمقارنة.');
    console.error(e);
  }
}

// ─── Submit Audio (Server STT) ───────────────────────────────────────────────
async function submitAudio() {
  if (!currentSurah) return;
  const ayah     = currentSurah.ayahs[currentAyahIdx];
  const mimeType = audioChunks[0]?.type || mediaRecorder?.mimeType || 'audio/webm';
  const rawBlob  = new Blob(audioChunks, { type: mimeType });

  if (rawBlob.size < 1000) {
    setStatus('⚠️ التسجيل قصير جداً. جرّب مرة أخرى.');
    hideSpinner();
    return;
  }

  let finalBlob = rawBlob;
  let filename  = `recording.${mimeTypeToExtension(mimeType)}`;

  // نحول إلى WAV فقط إذا كان المحرك النشط محلياً (local_stt).
  // أما Whisper API (Groq / OpenAI) فيستلم الملف الأصلي المضغوط مباشرةً لتقليل الحجم.
  if (sttConfig.engine === 'local_stt') {
    try {
      finalBlob = await convertBlobToWav(rawBlob);
      filename  = 'recording.wav';
    } catch (err) {
      console.warn('Using raw recorded blob:', err);
    }
  }

  const formData = new FormData();
  formData.append('audio',        finalBlob, filename);
  formData.append('surah_number', String(currentSurahNumber));
  formData.append('ayah_number',  String(ayah.number));
  formData.append('ayah_text',    ayah.text);

  sessionAttempts++;
  updateStats();

  try {
    const resp = await fetch('/process_audio', { method: 'POST', body: formData });
    let data = {};
    try {
      data = await resp.json();
    } catch {
      throw new Error(`HTTP ${resp.status}`);
    }
    hideSpinner();

    if (data.error) {
      showResultBadge(false, `❌ ${data.error}`);
      retryBtn.classList.remove('hidden');
      return;
    }

    if (!resp.ok || data.success === false) {
      const msg = data.message || 'تعذّر إكمال التحقق من التلاوة.';
      showResultBadge(false, `⚠️ ${msg}`);
      // لا نعتبر خطأ غياب المحرك أو مفتاح API خطأً في تلاوة المستخدم
      if (data.error_type && data.error_type !== 'unintelligible') {
        setStatus(msg);
      }
      retryBtn.classList.remove('hidden');
      return;
    }

    showAnalysisResult(data);
  } catch (e) {
    hideSpinner();
    setStatus('❌ خطأ في الاتصال بالسيرفر. تحقّق من الشبكة وحاول مجدداً.');
    console.error(e);
  }
}

// ─── Show Analysis Result ─────────────────────────────────────────────────────
function showAnalysisResult(data) {
  if (data.transcribed) {
    transcribedSection.classList.remove('hidden');
    transcribedText.textContent = `"${data.transcribed}"`;
  }

  if (data.word_results && data.word_results.length > 0) {
    renderAyah(data.word_results);
  }

  const pct = data.percentage || 0;
  matchSection.classList.remove('hidden');
  matchPercent.textContent  = `${pct}%`;
  matchBar.style.width      = `${Math.min(pct, 100)}%`;
  matchBar.style.background = pct >= 85
    ? 'linear-gradient(90deg, #059669, #34d399)'
    : pct >= 60
      ? 'linear-gradient(90deg, #d97706, #fbbf24)'
      : 'linear-gradient(90deg, #be123c, #fb7185)';

  if (data.passed) {
    sessionCorrect++;
    showResultBadge(true, data.message || '✅ أحسنت! تلاوة صحيحة');
    setStatus('');
    cancelAutoAdvance();
    autoAdvanceTimer = setTimeout(() => {
      autoAdvanceTimer = null;
      nextAyah();
    }, 2200);
  } else {
    sessionErrors++;
    showResultBadge(false, data.message || '❌ حاول مرة أخرى');
    retryBtn.classList.remove('hidden');
  }

  updateStats();
}

// ─── Navigation ───────────────────────────────────────────────────────────────
function nextAyah() {
  cancelAutoAdvance();
  if (!currentSurah) return;
  if (currentAyahIdx < currentSurah.ayahs.length - 1) {
    stopSheikhAudio();
    currentAyahIdx++;
    clearResult();
    renderAyah();
    setStatus('');
  } else {
    showResultBadge(true, '🎉 أتممت السورة! جزاك الله خيراً');
    setStatus('انتهيت من السورة!');
  }
}

function goToAyah(idx) {
  cancelAutoAdvance();
  stopSheikhAudio();
  currentAyahIdx = idx;
  clearResult();
  renderAyah();
  setStatus('');
}

// ─── Dots Navigation ──────────────────────────────────────────────────────────
function buildDots() {
  ayahDots.innerHTML = '';
  if (!currentSurah) return;
  currentSurah.ayahs.forEach((_, i) => {
    const dot     = document.createElement('div');
    dot.className = 'ayah-dot';
    dot.title     = `الآية ${i + 1}`;
    dot.onclick   = () => goToAyah(i);
    ayahDots.appendChild(dot);
  });
}

function updateDots() {
  const dots = ayahDots.querySelectorAll('.ayah-dot');
  dots.forEach((d, i) => {
    d.className = 'ayah-dot';
    if      (i === currentAyahIdx) d.classList.add('active');
    else if (i <  currentAyahIdx) d.classList.add('done');
  });
}

// ─── UI Helpers ───────────────────────────────────────────────────────────────
function showResultBadge(success, msg) {
  resultBadge.classList.remove('hidden');
  resultBadge.classList.add('flex');
  resultBadge.innerHTML = `
    <span class="result-badge ${success ? 'badge-success' : 'badge-error'}" style="animation:fadeIn 0.4s ease-out">
      ${msg}
    </span>`;
}

function clearResult(shouldRender = true) {
  resultBadge.classList.add('hidden');
  resultBadge.classList.remove('flex');
  resultBadge.innerHTML = '';
  transcribedSection.classList.add('hidden');
  matchSection.classList.add('hidden');
  retryBtn.classList.add('hidden');
  if (shouldRender && currentSurah) renderAyah();
}

function resetForRetry() {
  cancelAutoAdvance();
  clearResult();
  setStatus('جاهز للتسجيل مجدداً…');
}

function setRecordingUI(recording) {
  if (recording) {
    micBtn.classList.add('recording');
    micIcon.classList.add('hidden');
    stopIcon.classList.remove('hidden');
    waveform.classList.remove('hidden');
    waveform.classList.add('flex');
  } else {
    micBtn.classList.remove('recording');
    micIcon.classList.remove('hidden');
    stopIcon.classList.add('hidden');
    waveform.classList.add('hidden');
    waveform.classList.remove('flex');
  }
}

function showSpinner() {
  statusText.innerHTML = '<div class="spinner" style="margin:auto"></div>';
}

function hideSpinner() {
  statusText.innerHTML = '';
  setStatus('');
}

function setStatus(msg) {
  if (!msg) { statusText.textContent = ''; return; }
  statusText.textContent = msg;
}

// ─── Stats ────────────────────────────────────────────────────────────────────
function updateStats() {
  statCorrect.textContent  = sessionCorrect;
  statErrors.textContent   = sessionErrors;
  statAttempts.textContent = sessionAttempts;

  if (sessionAttempts > 0) {
    const pct = Math.round((sessionCorrect / sessionAttempts) * 100);
    sessionScoreEl.textContent = `${pct}%`;
    sessionScoreEl.className   = pct >= 70
      ? 'text-xl font-bold text-emerald-400'
      : 'text-xl font-bold text-amber-400';
  }
}

// ─── Arabic numerals ─────────────────────────────────────────────────────────
function toArabicNum(n) {
  return String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
}

// ─── Rotating tips ────────────────────────────────────────────────────────────
let tipIdx = 0;
function rotateTip() {
  if (!tipText) return;
  tipText.style.opacity = '0';
  tipText.style.transition = 'opacity 0.3s';
  setTimeout(() => {
    tipText.textContent      = tips[tipIdx % tips.length];
    tipText.style.opacity    = '1';
    tipText.style.transition = 'opacity 0.5s';
    tipIdx++;
  }, 300);
}

// ─── Floating particles ───────────────────────────────────────────────────────
function createParticles() {
  for (let i = 0; i < 18; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    p.style.left              = Math.random() * 100 + 'vw';
    p.style.animationDuration = (8 + Math.random() * 14) + 's';
    p.style.animationDelay    = (Math.random() * 10) + 's';
    p.style.opacity           = (0.2 + Math.random() * 0.4).toString();
    const size = (2 + Math.random() * 3) + 'px';
    p.style.width = p.style.height = size;
    document.body.appendChild(p);
  }
}

// ─── Client-side WAV Converter (Used only for local_stt when needed) ─────────
async function convertBlobToWav(blob) {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtxClass) return blob;

  const audioCtx = new AudioCtxClass();
  try {
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    return encodeAudioBufferToWav(audioBuffer);
  } finally {
    try {
      await audioCtx.close();
    } catch (e) { /* silent */ }
  }
}

function encodeAudioBufferToWav(audioBuffer) {
  const targetSampleRate = 16000;
  const channelData = audioBuffer.getChannelData(0);
  const ratio = audioBuffer.sampleRate / targetSampleRate;
  const newLength = Math.round(channelData.length / ratio);
  const samples = new Int16Array(newLength);

  for (let i = 0; i < newLength; i++) {
    const srcIndex = Math.min(Math.round(i * ratio), channelData.length - 1);
    let s = Math.max(-1, Math.min(1, channelData[srcIndex]));
    samples[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
  }

  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(view, 8, 'WAVE');

  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, targetSampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);

  writeString(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);

  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, samples[i], true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function writeString(view, offset, string) {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

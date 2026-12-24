/**
 * مُحَفِّظ — Frontend Application Logic
 * Quran Memorization & Recitation Correction App
 */

// ─── Storage Keys ────────────────────────────────────────────────────────────
const STORAGE_THEME      = 'muhaffiz_theme';
const STORAGE_SETTINGS   = 'muhaffiz_settings';
const STORAGE_LAST_POS   = 'muhaffiz_last_pos';
const STORAGE_MASTERED   = 'muhaffiz_mastered_ghaiban';
const STORAGE_PASSED_SES = 'muhaffiz_passed_ayahs';

// ─── State ──────────────────────────────────────────────────────────────────
let surahIndex           = [];
let activeSurahFilter    = 'all';
let currentSurah         = null;
let currentSurahNumber   = null;
let currentAyahIdx       = 0;

let mediaRecorder        = null;
let mediaStream          = null;
let speechRecognition    = null;
let audioChunks          = [];
let isRecording          = false;
let suppressUploadOnStop = false;

let autoAdvanceTimer     = null;
let autoRecordTimer      = null;
let continuousTestTimer  = null;
let audioManuallyPaused  = false;
let lastLoadedAudioKey   = null;

// VAD state
let vadAudioCtx          = null;
let vadAnalyser          = null;
let vadRafId             = null;
let vadNoSpeechTimer     = null;
let vadSilenceStart      = null;
let vadSpeechStart       = null;
let vadCalibStart        = 0;
let vadCalibSamples      = [];
let vadThreshold         = 0.03;
let vadHasSpoken         = false;

// Session & stats
let sessionCorrect       = 0;
let sessionErrors        = 0;
let sessionAttempts      = 0;
let passedAyahsMap       = loadJSON(STORAGE_PASSED_SES, {});
let masteredMap          = loadJSON(STORAGE_MASTERED, {});

// Mode & Hifz test tracking
let recitationMode       = 'talqeen'; // 'talqeen' | 'test'
let revealedHintCount    = 0;
let isAyahRevealed       = false;
let usedSheikhAudio      = false;
let usedHintWord         = false;
let usedFullReveal       = false;
let lastWordResults      = null;

let settings = Object.assign({
  autoAdvance: true,
  requirePassToAdvance: false,
  autoStopOnSilence: true,
  silenceDurationMs: 2500,
  autoRecordAfterPlay: false,
  continuousTest: false,
}, loadJSON(STORAGE_SETTINGS, {}));

let sttConfig = {
  engine: 'browser_fallback',
  provider: 'browser',
  available_engines: [],
  has_server_stt: false,
};

const tips = [
  "اجلس في مكان هادئ وقل أعوذ بالله من الشيطان الرجيم قبل البدء.",
  "رتّل القرآن ترتيلاً واضحاً ومجوّداً لتحصل على أفضل نتيجة.",
  "استخدم وضع التلقين للاستماع أولاً، ثم انتقل إلى اختبار الحفظ لتثبيت الآيات غيباً.",
  "إذا أخطأت في كلمة، حاول مرة أخرى مع التركيز على مخرج الحرف.",
  "التكرار هو مفتاح الحفظ — اهدف لتلاوة كل آية ثلاث مرات صحيحة.",
  "في السور الطويلة يمكنك القفز لأي آية مباشرةً من خانة «انتقل للآية».",
  "استخدم سماعات الرأس لتحسين جودة الصوت المسجّل ومنع التقاط الصدى.",
  "يمكنك التبديل بين المظهر الفاتح والداكن والتلقائي من الشريط العلوي.",
];

// ─── DOM Refs ────────────────────────────────────────────────────────────────
const engineBadge            = document.getElementById('engineBadge');
const themeIcon              = document.getElementById('themeIcon');
const themeLabel             = document.getElementById('themeLabel');
const headerSurahLabel       = document.getElementById('headerSurahLabel');
const surahNameEl            = document.getElementById('surahName');
const surahMetaEl            = document.getElementById('surahMeta');
const ayahCounterEl          = document.getElementById('ayahCounter');
const sessionScoreEl         = document.getElementById('sessionScore');

const modeTalqeenBtn         = document.getElementById('modeTalqeenBtn');
const modeTestBtn            = document.getElementById('modeTestBtn');
const masteredCountEl        = document.getElementById('masteredCount');
const ayahMasteredBadge      = document.getElementById('ayahMasteredBadge');

const ayahDots               = document.getElementById('ayahDots');
const ayahJumpBar            = document.getElementById('ayahJumpBar');
const surahProgressText      = document.getElementById('surahProgressText');
const surahProgressFill      = document.getElementById('surahProgressFill');
const ayahJumpInput          = document.getElementById('ayahJumpInput');

const basmalahBanner         = document.getElementById('basmalahBanner');
const ayahNumberBadge        = document.getElementById('ayahNumberBadge');
const ayahTextDisplay        = document.getElementById('ayahTextDisplay');
const testHelperBar          = document.getElementById('testHelperBar');
const toggleRevealLabel      = document.getElementById('toggleRevealLabel');

const transcribedSection     = document.getElementById('transcribedSection');
const transcribedText        = document.getElementById('transcribedText');
const resultBadge            = document.getElementById('resultBadge');
const matchSection           = document.getElementById('matchSection');
const matchPercent           = document.getElementById('matchPercent');
const matchBar               = document.getElementById('matchBar');

const waveform               = document.getElementById('waveform');
const silenceCountdown       = document.getElementById('silenceCountdown');
const statusText             = document.getElementById('statusText');

const prevBtn                = document.getElementById('prevBtn');
const nextBtn                = document.getElementById('nextBtn');
const playBtn                = document.getElementById('playBtn');
const playBtnLabel           = document.getElementById('playBtnLabel');
const micBtn                 = document.getElementById('micBtn');
const micIcon                = document.getElementById('micIcon');
const stopIcon               = document.getElementById('stopIcon');
const micLabel               = document.getElementById('micLabel');
const retryBtn               = document.getElementById('retryBtn');

const settingsPanel          = document.getElementById('settingsPanel');
const settingsChevron        = document.getElementById('settingsChevron');
const toggleAutoAdvance      = document.getElementById('toggleAutoAdvance');
const toggleRequirePass      = document.getElementById('toggleRequirePass');
const toggleAutoStopSilence  = document.getElementById('toggleAutoStopSilence');
const silenceDurationSelect  = document.getElementById('silenceDurationSelect');
const toggleAutoRecordPlay   = document.getElementById('toggleAutoRecordAfterPlay');
const toggleContinuousTest   = document.getElementById('toggleContinuousTest');

const statCorrect            = document.getElementById('statCorrect');
const statErrors             = document.getElementById('statErrors');
const statAttempts           = document.getElementById('statAttempts');
const tipText                = document.getElementById('tipText');

const surahModal             = document.getElementById('surahModal');
const surahSearchInput       = document.getElementById('surahSearchInput');
const surahListGrid          = document.getElementById('surahListGrid');

const sheikhAudio            = document.getElementById('sheikhAudio');

// ─── Init ────────────────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  initTheme();
  initSettingsUI();
  rotateTip();
  setInterval(rotateTip, 12000);
  createParticles();
  setupAudioEvents();
  setupModalEvents();
  setupJumpInputEvents();
  updateModeUI();

  await Promise.all([loadConfig(), loadSurahIndex()]);

  const savedPos = loadJSON(STORAGE_LAST_POS, null);
  const startSurah = (savedPos && savedPos.surah >= 1 && savedPos.surah <= 114) ? savedPos.surah : 1;
  const startAyahNum = (savedPos && savedPos.ayah >= 1) ? savedPos.ayah : 1;
  await loadSurah(startSurah, startAyahNum);
});

// ─── LocalStorage Helpers ────────────────────────────────────────────────────
function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) { /* ignore quota errors */ }
}

function saveLastPosition() {
  if (!currentSurah || !currentSurahNumber) return;
  const ayah = currentSurah.ayahs[currentAyahIdx];
  if (ayah) {
    saveJSON(STORAGE_LAST_POS, { surah: currentSurahNumber, ayah: ayah.number });
  }
}

// ─── Theme Manager (Auto / Light / Dark) ─────────────────────────────────────
function initTheme() {
  const pref = localStorage.getItem(STORAGE_THEME) || 'auto';
  applyTheme(pref);

  const mq = window.matchMedia('(prefers-color-scheme: light)');
  if (mq && mq.addEventListener) {
    mq.addEventListener('change', () => {
      if ((localStorage.getItem(STORAGE_THEME) || 'auto') === 'auto') {
        applyTheme('auto');
      }
    });
  }
}

function applyTheme(pref) {
  let resolved = pref;
  if (pref === 'auto') {
    resolved = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.setAttribute('data-theme-pref', pref);

  try { localStorage.setItem(STORAGE_THEME, pref); } catch (e) { /* ignore */ }

  if (themeIcon && themeLabel) {
    if (pref === 'light') {
      themeIcon.textContent = '☀️';
      themeLabel.textContent = 'فاتح';
    } else if (pref === 'dark') {
      themeIcon.textContent = '🌙';
      themeLabel.textContent = 'داكن';
    } else {
      themeIcon.textContent = '🌓';
      themeLabel.textContent = 'تلقائي';
    }
  }
}

function cycleTheme() {
  const current = localStorage.getItem(STORAGE_THEME) || 'auto';
  const next = current === 'auto' ? 'light' : current === 'light' ? 'dark' : 'auto';
  applyTheme(next);
}

// ─── Settings Panel & Toggles ────────────────────────────────────────────────
function initSettingsUI() {
  if (toggleAutoAdvance) toggleAutoAdvance.checked = !!settings.autoAdvance;
  if (toggleRequirePass) toggleRequirePass.checked = !!settings.requirePassToAdvance;
  if (toggleAutoStopSilence) toggleAutoStopSilence.checked = !!settings.autoStopOnSilence;
  if (silenceDurationSelect) silenceDurationSelect.value = String(settings.silenceDurationMs || 2500);
  if (toggleAutoRecordPlay) toggleAutoRecordPlay.checked = !!settings.autoRecordAfterPlay;
  if (toggleContinuousTest) toggleContinuousTest.checked = !!settings.continuousTest;

  if (toggleAutoAdvance) {
    toggleAutoAdvance.addEventListener('change', () => {
      settings.autoAdvance = toggleAutoAdvance.checked;
      saveJSON(STORAGE_SETTINGS, settings);
      if (!settings.autoAdvance) {
        cancelAutoAdvance();
        cancelContinuousTest();
        setStatus('تم إيقاف الانتقال التلقائي.');
      }
    });
  }

  if (toggleRequirePass) {
    toggleRequirePass.addEventListener('change', () => {
      settings.requirePassToAdvance = toggleRequirePass.checked;
      saveJSON(STORAGE_SETTINGS, settings);
      updateNavButtons();
      updateAyahNavUI();
    });
  }

  if (toggleAutoStopSilence) {
    toggleAutoStopSilence.addEventListener('change', () => {
      settings.autoStopOnSilence = toggleAutoStopSilence.checked;
      saveJSON(STORAGE_SETTINGS, settings);
    });
  }

  if (silenceDurationSelect) {
    silenceDurationSelect.addEventListener('change', () => {
      settings.silenceDurationMs = parseInt(silenceDurationSelect.value, 10) || 2500;
      saveJSON(STORAGE_SETTINGS, settings);
    });
  }

  if (toggleAutoRecordPlay) {
    toggleAutoRecordPlay.addEventListener('change', () => {
      settings.autoRecordAfterPlay = toggleAutoRecordPlay.checked;
      saveJSON(STORAGE_SETTINGS, settings);
      if (!settings.autoRecordAfterPlay) {
        cancelAutoRecord();
      }
    });
  }

  if (toggleContinuousTest) {
    toggleContinuousTest.addEventListener('change', () => {
      settings.continuousTest = toggleContinuousTest.checked;
      saveJSON(STORAGE_SETTINGS, settings);
      if (!settings.continuousTest) {
        cancelContinuousTest();
      }
    });
  }
}

function toggleSettingsPanel() {
  if (!settingsPanel) return;
  const isHidden = settingsPanel.classList.toggle('hidden');
  if (settingsChevron) {
    settingsChevron.style.transform = isHidden ? 'rotate(0deg)' : 'rotate(180deg)';
  }
}

// ─── Server Config ───────────────────────────────────────────────────────────
async function loadConfig() {
  try {
    const resp = await fetch('/api/config');
    if (resp.ok) sttConfig = await resp.json();
  } catch (e) {
    console.warn('Could not fetch /api/config, using browser_fallback:', e);
  }
  updateEngineBadge();
}

function updateEngineBadge() {
  if (!engineBadge) return;
  engineBadge.classList.remove('hidden', 'engine-api', 'engine-local', 'engine-browser');

  if (sttConfig.engine === 'whisper_api') {
    engineBadge.textContent = sttConfig.provider === 'groq' ? 'Groq Whisper' : 'Whisper API';
    engineBadge.classList.add('engine-api');
  } else if (sttConfig.engine === 'local_stt') {
    engineBadge.textContent = 'محلي';
    engineBadge.classList.add('engine-local');
  } else {
    engineBadge.textContent = 'تعرّف المتصفح';
    engineBadge.classList.add('engine-browser');
  }
}

// ─── Surah Index (114 Surahs Modal) ──────────────────────────────────────────
async function loadSurahIndex() {
  try {
    const resp = await fetch('/api/surahs');
    if (resp.ok) {
      surahIndex = await resp.json();
      renderSurahList();
    }
  } catch (e) {
    console.error('Failed to load surah index:', e);
  }
}

function setupModalEvents() {
  if (surahSearchInput) {
    surahSearchInput.addEventListener('input', () => renderSurahList());
  }
  if (surahModal) {
    surahModal.addEventListener('click', (e) => {
      if (e.target === surahModal) closeSurahModal();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && surahModal && !surahModal.classList.contains('hidden')) {
      closeSurahModal();
    }
  });
}

function openSurahModal() {
  if (!surahModal) return;
  surahModal.classList.remove('hidden');
  renderSurahList();
  setTimeout(() => { if (surahSearchInput) surahSearchInput.focus(); }, 60);
}

function closeSurahModal() {
  if (!surahModal) return;
  surahModal.classList.add('hidden');
}

function setSurahFilter(filter) {
  activeSurahFilter = filter;
  document.querySelectorAll('.filter-chip').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.filter === filter);
  });
  renderSurahList();
}

function normalizeSearchArabic(text) {
  return String(text || '')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱٳ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .trim();
}

function renderSurahList() {
  if (!surahListGrid) return;
  const query = normalizeSearchArabic(surahSearchInput ? surahSearchInput.value : '');

  const filtered = surahIndex.filter(s => {
    if (activeSurahFilter === 'مكية' && s.revelation_type !== 'مكية') return false;
    if (activeSurahFilter === 'مدنية' && s.revelation_type !== 'مدنية') return false;
    if (activeSurahFilter === 'juz30' && s.number < 78) return false;

    if (!query) return true;
    const normName = normalizeSearchArabic(s.name);
    const normEn = String(s.name_en || '').toLowerCase();
    return String(s.number) === query
      || String(s.number).includes(query)
      || normName.includes(query)
      || normEn.includes(query);
  });

  surahListGrid.innerHTML = '';
  if (filtered.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'col-span-full text-center t-muted py-8 text-sm';
    empty.textContent = 'لا توجد سور مطابقة للبحث.';
    surahListGrid.appendChild(empty);
    return;
  }

  filtered.forEach(s => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'surah-card-item' + (s.number === currentSurahNumber ? ' active' : '');
    btn.onclick = () => {
      closeSurahModal();
      loadSurah(s.number, 1);
    };
    const masteredCnt = getMasteredList(s.number).length;
    btn.innerHTML = `
      <div class="flex items-center gap-2.5 min-w-0">
        <span class="surah-num-pill">${toArabicNum(s.number)}</span>
        <div class="min-w-0">
          <div class="font-bold t-primary truncate">${s.name}</div>
          <div class="text-[11px] t-muted">${s.revelation_type} • ${toArabicNum(s.ayah_count)} آية</div>
        </div>
      </div>
      ${masteredCnt > 0 ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0" style="background:var(--accent-emerald-bg);color:var(--text-emerald);">✓ ${masteredCnt}</span>` : ''}
    `;
    surahListGrid.appendChild(btn);
  });
}

// ─── Timers Cancellation ─────────────────────────────────────────────────────
function cancelAutoAdvance() {
  if (autoAdvanceTimer !== null) {
    clearTimeout(autoAdvanceTimer);
    autoAdvanceTimer = null;
  }
}

function cancelAutoRecord() {
  if (autoRecordTimer !== null) {
    clearTimeout(autoRecordTimer);
    autoRecordTimer = null;
  }
}

function cancelContinuousTest() {
  if (continuousTestTimer !== null) {
    clearTimeout(continuousTestTimer);
    continuousTestTimer = null;
  }
}

function cancelAllAutoTimers() {
  cancelAutoAdvance();
  cancelAutoRecord();
  cancelContinuousTest();
}

// ─── Recitation Mode (Talqeen vs Hifz Test) ──────────────────────────────────
function setRecitationMode(mode) {
  if (recitationMode === mode) return;
  cancelAllAutoTimers();
  stopSheikhAudio();
  if (isRecording) stopRecording(true);

  recitationMode = mode;
  resetAyahAttemptFlags();
  updateModeUI();
  clearResult(false);
  renderAyah();
  setStatus(mode === 'test'
    ? 'وضع اختبار الحفظ: اقرأ الآية غيباً ثم اضغط الميكروفون للتقييم.'
    : 'وضع التلقين: استمع لتلاوة الشيخ ثم كرّرها.');
}

function updateModeUI() {
  if (modeTalqeenBtn) modeTalqeenBtn.classList.toggle('active', recitationMode === 'talqeen');
  if (modeTestBtn) modeTestBtn.classList.toggle('active', recitationMode === 'test');

  if (playBtnLabel) {
    playBtnLabel.textContent = recitationMode === 'test' ? 'تلميح صوتي' : 'استمع';
  }
  if (playBtn) {
    playBtn.classList.toggle('btn-gold', recitationMode === 'talqeen');
    playBtn.classList.toggle('btn-ghost', recitationMode === 'test');
  }
  if (micBtn) {
    micBtn.classList.toggle('test-focus', recitationMode === 'test' && !isRecording);
  }
  if (micLabel && !isRecording) {
    micLabel.textContent = recitationMode === 'test' ? 'ابدأ التسميع' : 'اضغط للتسجيل';
  }
}

function resetAyahAttemptFlags() {
  revealedHintCount = 0;
  isAyahRevealed    = false;
  usedSheikhAudio   = false;
  usedHintWord      = false;
  usedFullReveal    = false;
  lastWordResults   = null;
}

function revealNextHintWord() {
  if (!currentSurah) return;
  const ayah = currentSurah.ayahs[currentAyahIdx];
  const totalWords = ayah.text.split(' ').filter(w => w.trim()).length;
  if (revealedHintCount < totalWords) {
    revealedHintCount++;
    usedHintWord = true;
    renderAyah(lastWordResults);
  }
}

function toggleRevealAyah() {
  isAyahRevealed = !isAyahRevealed;
  if (isAyahRevealed) usedFullReveal = true;
  renderAyah(lastWordResults);
}

// ─── Mastered By Heart (Ghaiban) Tracking ────────────────────────────────────
function getMasteredList(surahNum) {
  const arr = masteredMap[String(surahNum)];
  return Array.isArray(arr) ? arr : [];
}

function isAyahMastered(surahNum, ayahNum) {
  return getMasteredList(surahNum).includes(ayahNum);
}

function markAyahMastered(surahNum, ayahNum) {
  const key = String(surahNum);
  const set = new Set(getMasteredList(surahNum));
  set.add(ayahNum);
  masteredMap[key] = Array.from(set);
  saveJSON(STORAGE_MASTERED, masteredMap);
  updateMasteredCounter();
}

function resetCurrentSurahMastered() {
  if (!currentSurahNumber) return;
  delete masteredMap[String(currentSurahNumber)];
  saveJSON(STORAGE_MASTERED, masteredMap);
  updateMasteredCounter();
  updateAyahNavUI();
  updateMasteredBadgeForCurrent();
  setStatus('تم تصفير سجل الإتقان غيباً لهذه السورة.');
}

function updateMasteredCounter() {
  if (!masteredCountEl || !currentSurah) return;
  const cnt = getMasteredList(currentSurahNumber).length;
  masteredCountEl.textContent = `${cnt} / ${currentSurah.ayahs.length}`;
}

function updateMasteredBadgeForCurrent() {
  if (!ayahMasteredBadge || !currentSurah) return;
  const ayah = currentSurah.ayahs[currentAyahIdx];
  const mastered = isAyahMastered(currentSurahNumber, ayah.number);
  ayahMasteredBadge.classList.toggle('hidden', !mastered);
}

function isAyahPassed(surahNum, ayahNum) {
  const key = `${surahNum}:${ayahNum}`;
  return !!passedAyahsMap[key] || isAyahMastered(surahNum, ayahNum);
}

function markAyahPassed(surahNum, ayahNum) {
  passedAyahsMap[`${surahNum}:${ayahNum}`] = true;
  saveJSON(STORAGE_PASSED_SES, passedAyahsMap);
}

// ─── Load Surah ───────────────────────────────────────────────────────────────
async function loadSurah(surahNumber, targetAyahNumber = 1) {
  cancelAllAutoTimers();
  stopSheikhAudio();
  if (isRecording) stopRecording(true);
  setStatus('جاري تحميل السورة…');

  try {
    const resp = await fetch(`/api/surah/${surahNumber}`);
    if (!resp.ok) throw new Error('فشل تحميل السورة');
    currentSurah       = await resp.json();
    currentSurahNumber = currentSurah.number || surahNumber;

    const foundIdx = currentSurah.ayahs.findIndex(a => a.number === targetAyahNumber);
    currentAyahIdx = foundIdx >= 0 ? foundIdx : 0;
    lastLoadedAudioKey = null;
    resetAyahAttemptFlags();

    headerSurahLabel.textContent = `${toArabicNum(currentSurahNumber)}. ${currentSurah.name}`;
    surahNameEl.textContent      = `سورة ${currentSurah.name}`;
    if (surahMetaEl) {
      surahMetaEl.textContent = `${currentSurah.revelation_type || ''} • ${toArabicNum(currentSurah.ayahs.length)} آية`;
    }

    updateBasmalah();
    updateMasteredCounter();
    buildAyahNavUI();
    clearResult(false);
    renderAyah();
    saveLastPosition();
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

  lastWordResults = wordResults;
  ayahNumberBadge.textContent = toArabicNum(ayah.number);
  ayahCounterEl.textContent   = `${toArabicNum(currentAyahIdx + 1)} / ${toArabicNum(total)}`;
  updateMasteredBadgeForCurrent();
  updateAyahNavUI();
  updateNavButtons();

  const shouldMask = recitationMode === 'test' && !isAyahRevealed && !wordResults;

  if (testHelperBar) {
    const showHelpers = recitationMode === 'test' && !wordResults;
    testHelperBar.classList.toggle('hidden', !showHelpers);
    if (toggleRevealLabel) {
      toggleRevealLabel.textContent = isAyahRevealed ? 'إخفاء الآية' : 'إظهار الآية';
    }
  }

  ayahTextDisplay.innerHTML = '';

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
    const words = ayah.text.split(' ').filter(w => w.trim());
    words.forEach((word, i) => {
      const span = document.createElement('span');
      span.textContent = word;
      if (shouldMask) {
        span.className = 'ayah-hidden-word' + (i < revealedHintCount ? ' revealed' : '');
      } else {
        span.className = 'word-normal';
      }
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
  playBtn.classList.remove('opacity-60');
  if (state === 'loading') {
    playBtn.classList.add('opacity-60');
    if (playBtnLabel) playBtnLabel.textContent = 'تحميل…';
  } else if (state === 'playing') {
    if (playBtnLabel) playBtnLabel.textContent = 'إيقاف مؤقت';
  } else {
    if (playBtnLabel) playBtnLabel.textContent = recitationMode === 'test' ? 'تلميح صوتي' : 'استمع';
  }
}

function stopSheikhAudio() {
  cancelAutoRecord();
  if (!sheikhAudio) return;
  audioManuallyPaused = true;
  try {
    sheikhAudio.pause();
    sheikhAudio.currentTime = 0;
  } catch (e) { /* silent */ }
  setPlayButtonState('idle');
}

function setupAudioEvents() {
  if (!sheikhAudio) return;

  sheikhAudio.onplaying = () => {
    audioManuallyPaused = false;
    setPlayButtonState('playing');
  };

  sheikhAudio.onwaiting = () => {
    setPlayButtonState('loading');
  };

  sheikhAudio.onpause = () => {
    if (!sheikhAudio.ended) {
      setPlayButtonState('idle');
    }
  };

  sheikhAudio.onended = () => {
    setPlayButtonState('idle');
    // التشغيل التلقائي للتسجيل بعد القارئ (في وضع التلقين فقط)
    if (settings.autoRecordAfterPlay && recitationMode === 'talqeen' && !audioManuallyPaused && !isRecording) {
      cancelAutoRecord();
      setStatus('سيبدأ التسجيل تلقائياً بعد لحظة… (اضغط المايك أو استمع للإلغاء)');
      autoRecordTimer = setTimeout(() => {
        autoRecordTimer = null;
        if (!isRecording && recitationMode === 'talqeen') {
          startRecording().catch(() => {
            setStatus('⚠️ تعذّر فتح الميكروفون تلقائياً. اضغط زر الميكروفون يدوياً.');
          });
        }
      }, 600);
    }
  };

  sheikhAudio.onerror = () => {
    setPlayButtonState('idle');
    cancelAutoRecord();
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
  cancelAutoRecord();
  cancelContinuousTest();
  if (!currentSurah) return;

  // Toggle pause if already playing
  if (!sheikhAudio.paused && !sheikhAudio.ended) {
    audioManuallyPaused = true;
    sheikhAudio.pause();
    setPlayButtonState('idle');
    return;
  }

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
    audioManuallyPaused = false;
    usedSheikhAudio = true;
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

// ─── Recording & VAD ─────────────────────────────────────────────────────────
async function toggleRecording() {
  if (isRecording) {
    stopRecording(false);
  } else {
    await startRecording();
  }
}

async function startRecording() {
  cancelAllAutoTimers();
  stopSheikhAudio();
  clearResult();
  suppressUploadOnStop = false;

  if (sttConfig.engine === 'browser_fallback') {
    startBrowserSpeechRecognition();
    return;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setStatus('❌ متصفحك لا يدعم تسجيل الصوت عبر الميكروفون.');
    return;
  }

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
    audioChunks = [];

    const mimeType = getSupportedMimeType();
    mediaRecorder = mimeType
      ? new MediaRecorder(mediaStream, { mimeType })
      : new MediaRecorder(mediaStream);

    mediaRecorder.ondataavailable = e => {
      if (e.data.size > 0) audioChunks.push(e.data);
    };

    mediaRecorder.onstop = async () => {
      cleanupAudioMonitoring();
      if (mediaStream) {
        mediaStream.getTracks().forEach(t => t.stop());
        mediaStream = null;
      }
      if (suppressUploadOnStop) {
        suppressUploadOnStop = false;
        hideSpinner();
        return;
      }
      await submitAudio();
    };

    mediaRecorder.start(200);
    isRecording = true;
    setRecordingUI(true);
    setStatus('🎙️ جاري التسجيل… اتلُ الآية بوضوح');

    startAudioMonitoring(mediaStream);
  } catch (err) {
    cleanupAudioMonitoring();
    console.error(err);
    setStatus('❌ تعذّر الوصول للميكروفون. تأكد من الإذن في المتصفح.');
  }
}

function stopRecording(discard = false) {
  cancelAllAutoTimers();
  suppressUploadOnStop = discard;

  if (sttConfig.engine === 'browser_fallback' && speechRecognition) {
    try { speechRecognition.stop(); } catch (e) { /* silent */ }
    isRecording = false;
    setRecordingUI(false);
    if (!discard) showSpinner();
    return;
  }

  cleanupAudioMonitoring();
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop();
    isRecording = false;
    setRecordingUI(false);
    if (!discard) showSpinner();
  }
}

// ─── Voice Activity Detection (Web Audio API) ────────────────────────────────
function startAudioMonitoring(stream) {
  const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtxClass) return;

  cleanupAudioMonitoring();

  try {
    vadAudioCtx = new AudioCtxClass();
    const source = vadAudioCtx.createMediaStreamSource(stream);
    vadAnalyser = vadAudioCtx.createAnalyser();
    vadAnalyser.fftSize = 512;
    source.connect(vadAnalyser);

    const dataArray = new Uint8Array(vadAnalyser.fftSize);
    const waveBars = waveform ? Array.from(waveform.querySelectorAll('.wave-bar')) : [];

    vadCalibStart = performance.now();
    vadCalibSamples = [];
    vadThreshold = 0.03;
    vadHasSpoken = false;
    vadSpeechStart = null;
    vadSilenceStart = null;

    // 12s initial no-speech timeout (only if autoStopOnSilence enabled)
    if (settings.autoStopOnSilence) {
      vadNoSpeechTimer = setTimeout(() => {
        if (isRecording && !vadHasSpoken) {
          stopRecording(true);
          setStatus('لم يُرصد صوت — اضغط الميكروفون وحاول مجدداً.');
        }
      }, 12000);
    }

    const tick = () => {
      if (!isRecording || !vadAnalyser) return;

      vadAnalyser.getByteTimeDomainData(dataArray);
      let sumSq = 0;
      for (let i = 0; i < dataArray.length; i++) {
        const v = (dataArray[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / dataArray.length);
      const now = performance.now();

      // Animate live waveform bars using mic RMS
      waveBars.forEach((bar, i) => {
        const weight = 1 - Math.abs(i - 4) * 0.14;
        const h = Math.max(6, Math.min(36, 6 + rms * 240 * weight));
        bar.style.height = `${h}px`;
      });

      // Calibrate ambient noise during first ~300ms
      if (now - vadCalibStart < 300) {
        vadCalibSamples.push(rms);
        if (vadCalibSamples.length > 0) {
          const avg = vadCalibSamples.reduce((a, b) => a + b, 0) / vadCalibSamples.length;
          vadThreshold = Math.max(0.018, Math.min(0.09, avg * 2.5 + 0.012));
        }
      } else if (settings.autoStopOnSilence) {
        if (rms > vadThreshold) {
          // Speech detected
          vadSilenceStart = null;
          hideSilenceCountdown();
          if (!vadHasSpoken) {
            if (vadSpeechStart === null) vadSpeechStart = now;
            if (now - vadSpeechStart >= 200) {
              vadHasSpoken = true;
              if (vadNoSpeechTimer) {
                clearTimeout(vadNoSpeechTimer);
                vadNoSpeechTimer = null;
              }
            }
          }
        } else {
          vadSpeechStart = null;
          if (vadHasSpoken) {
            if (vadSilenceStart === null) vadSilenceStart = now;
            const elapsed = now - vadSilenceStart;
            const limit = settings.silenceDurationMs || 2500;
            const remaining = Math.max(0, (limit - elapsed) / 1000);
            if (elapsed > 350) {
              showSilenceCountdown(`انتهى الصوت؟ إيقاف خلال ${remaining.toFixed(1)} ث…`);
            }
            if (elapsed >= limit) {
              hideSilenceCountdown();
              stopRecording(false);
              return;
            }
          }
        }
      }

      vadRafId = requestAnimationFrame(tick);
    };

    vadRafId = requestAnimationFrame(tick);
  } catch (err) {
    console.warn('VAD init skipped:', err);
    cleanupAudioMonitoring();
  }
}

function cleanupAudioMonitoring() {
  if (vadRafId !== null) {
    cancelAnimationFrame(vadRafId);
    vadRafId = null;
  }
  if (vadNoSpeechTimer !== null) {
    clearTimeout(vadNoSpeechTimer);
    vadNoSpeechTimer = null;
  }
  vadAnalyser = null;
  vadSilenceStart = null;
  vadSpeechStart = null;
  vadHasSpoken = false;
  hideSilenceCountdown();

  if (vadAudioCtx) {
    const ctx = vadAudioCtx;
    vadAudioCtx = null;
    try {
      ctx.close().catch(() => {});
    } catch (e) { /* silent */ }
  }
}

function showSilenceCountdown(text) {
  if (!silenceCountdown) return;
  silenceCountdown.textContent = text;
  silenceCountdown.classList.remove('hidden');
}

function hideSilenceCountdown() {
  if (!silenceCountdown) return;
  silenceCountdown.classList.add('hidden');
  silenceCountdown.textContent = '';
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
    if (hadError || suppressUploadOnStop) {
      suppressUploadOnStop = false;
      hideSpinner();
      return;
    }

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
  const ayah = currentSurah ? currentSurah.ayahs[currentAyahIdx] : null;

  if (data.transcribed) {
    transcribedSection.classList.remove('hidden');
    transcribedText.textContent = `"${data.transcribed}"`;
  }

  // Reveal ayah automatically after recitation evaluation with green/red highlight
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

  if (data.passed && ayah) {
    sessionCorrect++;
    markAyahPassed(currentSurahNumber, ayah.number);

    // Mastered by heart ONLY in test mode without Sheikh audio, hints, or full reveal
    const isMasteredNow = recitationMode === 'test' && !usedSheikhAudio && !usedHintWord && !usedFullReveal;
    if (isMasteredNow) {
      markAyahMastered(currentSurahNumber, ayah.number);
    }

    updateMasteredBadgeForCurrent();
    updateNavButtons();
    updateAyahNavUI();

    const baseMsg = data.message || '✅ أحسنت! تلاوة صحيحة';
    showResultBadge(true, isMasteredNow ? `${baseMsg} • مُتقَنة غيباً` : baseMsg);

    if (settings.autoAdvance) {
      const hasMore = currentAyahIdx < currentSurah.ayahs.length - 1;
      if (hasMore) {
        setStatus('سيتم الانتقال للآية التالية خلال لحظات…');
        cancelAutoAdvance();
        autoAdvanceTimer = setTimeout(() => {
          autoAdvanceTimer = null;
          const autoMic = recitationMode === 'test' && settings.continuousTest;
          nextAyah(autoMic);
        }, 2200);
      } else {
        setStatus('🎉 أتممت السورة! جزاك الله خيراً');
      }
    } else {
      setStatus('يمكنك مراجعة الآية أو الضغط على «التالية» للانتقال.');
    }
  } else {
    sessionErrors++;
    showResultBadge(false, data.message || '❌ حاول مرة أخرى');
    retryBtn.classList.remove('hidden');
  }

  updateStats();
}

// ─── Navigation ───────────────────────────────────────────────────────────────
function canNavigateTo(targetIdx) {
  if (!currentSurah) return false;
  if (targetIdx <= currentAyahIdx) return true; // الرجوع للخلف متاح دائماً
  if (!settings.requirePassToAdvance) return true;
  const currentAyah = currentSurah.ayahs[currentAyahIdx];
  return isAyahPassed(currentSurahNumber, currentAyah.number);
}

function prevAyah() {
  cancelAllAutoTimers();
  if (!currentSurah || currentAyahIdx <= 0) return;
  stopSheikhAudio();
  currentAyahIdx--;
  resetAyahAttemptFlags();
  clearResult(false);
  renderAyah();
  saveLastPosition();
  setStatus('');
}

function nextAyah(triggerContinuousMic = false) {
  cancelAutoAdvance();
  cancelAutoRecord();
  if (!currentSurah) return;

  if (currentAyahIdx >= currentSurah.ayahs.length - 1) {
    showResultBadge(true, '🎉 أتممت السورة! جزاك الله خيراً');
    setStatus('انتهيت من السورة!');
    return;
  }

  if (!canNavigateTo(currentAyahIdx + 1)) {
    setStatus('أتمّ تسميع الآية الحالية أولاً (≥85%) أو أوقف «إلزام التسميع» من الإعدادات.');
    return;
  }

  stopSheikhAudio();
  currentAyahIdx++;
  resetAyahAttemptFlags();
  clearResult(false);
  renderAyah();
  saveLastPosition();
  setStatus('');

  if (triggerContinuousMic && recitationMode === 'test' && settings.continuousTest) {
    cancelContinuousTest();
    setStatus('جلسة تسميع متصلة: سيفتح الميكروفون بعد لحظة…');
    continuousTestTimer = setTimeout(() => {
      continuousTestTimer = null;
      if (!isRecording && recitationMode === 'test' && settings.continuousTest) {
        startRecording().catch(() => {
          setStatus('⚠️ تعذّر فتح الميكروفون تلقائياً. اضغط زر الميكروفون يدوياً.');
        });
      }
    }, 700);
  }
}

function goToAyah(idx) {
  if (!currentSurah || idx < 0 || idx >= currentSurah.ayahs.length) return;
  if (!canNavigateTo(idx)) {
    setStatus('أتمّ تسميع الآية الحالية أولاً قبل القفز لآية قادمة.');
    return;
  }
  cancelAllAutoTimers();
  stopSheikhAudio();
  currentAyahIdx = idx;
  resetAyahAttemptFlags();
  clearResult(false);
  renderAyah();
  saveLastPosition();
  setStatus('');
}

function updateNavButtons() {
  if (!currentSurah) return;
  if (prevBtn) prevBtn.disabled = currentAyahIdx <= 0;
  if (nextBtn) {
    const isLast = currentAyahIdx >= currentSurah.ayahs.length - 1;
    const locked = !isLast && settings.requirePassToAdvance && !isAyahPassed(currentSurahNumber, currentSurah.ayahs[currentAyahIdx].number);
    nextBtn.disabled = isLast || locked;
  }
}

// ─── Smart Ayah Navigation (Dots <= 20, Jump Bar > 20) ──────────────────────
function buildAyahNavUI() {
  if (!currentSurah) return;
  const total = currentSurah.ayahs.length;

  if (total <= 20) {
    if (ayahDots) {
      ayahDots.classList.remove('hidden');
      ayahDots.innerHTML = '';
      currentSurah.ayahs.forEach((ayah, i) => {
        const dot = document.createElement('div');
        dot.className = 'ayah-dot';
        dot.title = `الآية ${ayah.number}`;
        dot.onclick = () => goToAyah(i);
        ayahDots.appendChild(dot);
      });
    }
    if (ayahJumpBar) ayahJumpBar.classList.add('hidden');
  } else {
    if (ayahDots) {
      ayahDots.classList.add('hidden');
      ayahDots.innerHTML = '';
    }
    if (ayahJumpBar) {
      ayahJumpBar.classList.remove('hidden');
      if (ayahJumpInput) {
        ayahJumpInput.min = '1';
        ayahJumpInput.max = String(total);
        ayahJumpInput.value = String(currentSurah.ayahs[currentAyahIdx].number);
      }
    }
  }
  updateAyahNavUI();
}

function updateAyahNavUI() {
  if (!currentSurah) return;
  const total = currentSurah.ayahs.length;

  if (total <= 20 && ayahDots) {
    const dots = ayahDots.querySelectorAll('.ayah-dot');
    dots.forEach((d, i) => {
      const aNum = currentSurah.ayahs[i].number;
      d.className = 'ayah-dot';
      if (i === currentAyahIdx) {
        d.classList.add('active');
      } else if (isAyahMastered(currentSurahNumber, aNum)) {
        d.classList.add('mastered');
      } else if (isAyahPassed(currentSurahNumber, aNum) || i < currentAyahIdx) {
        d.classList.add('done');
      }
      if (i > currentAyahIdx && settings.requirePassToAdvance && !isAyahPassed(currentSurahNumber, currentSurah.ayahs[currentAyahIdx].number)) {
        d.classList.add('locked');
      }
    });
  } else if (ayahJumpBar) {
    const pct = Math.round(((currentAyahIdx + 1) / total) * 100);
    if (surahProgressText) surahProgressText.textContent = `${pct}%`;
    if (surahProgressFill) surahProgressFill.style.width = `${pct}%`;
    if (ayahJumpInput) ayahJumpInput.value = String(currentSurah.ayahs[currentAyahIdx].number);
  }
}

function setupJumpInputEvents() {
  if (ayahJumpInput) {
    ayahJumpInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') jumpToInputAyah();
    });
  }
}

function jumpToInputAyah() {
  if (!currentSurah || !ayahJumpInput) return;
  const num = parseInt(ayahJumpInput.value, 10);
  if (isNaN(num) || num < 1 || num > currentSurah.ayahs.length) {
    setStatus(`أدخل رقم آية بين 1 و ${currentSurah.ayahs.length}.`);
    return;
  }
  const idx = currentSurah.ayahs.findIndex(a => a.number === num);
  if (idx >= 0) goToAyah(idx);
}

// ─── UI Helpers ───────────────────────────────────────────────────────────────
function showResultBadge(success, msg) {
  resultBadge.classList.remove('hidden');
  resultBadge.classList.add('flex');
  resultBadge.innerHTML = `
    <span class="result-badge ${success ? 'badge-success' : 'badge-error'} animate-fade-in">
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
  cancelAllAutoTimers();
  resetAyahAttemptFlags();
  clearResult();
  setStatus('جاهز للتسجيل مجدداً…');
}

function setRecordingUI(recording) {
  if (recording) {
    micBtn.classList.add('recording');
    micBtn.classList.remove('test-focus');
    micIcon.classList.add('hidden');
    stopIcon.classList.remove('hidden');
    waveform.classList.remove('hidden');
    waveform.classList.add('flex');
    if (micLabel) micLabel.textContent = 'اضغط للإيقاف';
  } else {
    micBtn.classList.remove('recording');
    micBtn.classList.toggle('test-focus', recitationMode === 'test');
    micIcon.classList.remove('hidden');
    stopIcon.classList.add('hidden');
    waveform.classList.add('hidden');
    waveform.classList.remove('flex');
    if (micLabel) micLabel.textContent = recitationMode === 'test' ? 'ابدأ التسميع' : 'اضغط للتسجيل';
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
  statusText.textContent = msg || '';
}

// ─── Stats ────────────────────────────────────────────────────────────────────
function updateStats() {
  statCorrect.textContent  = sessionCorrect;
  statErrors.textContent   = sessionErrors;
  statAttempts.textContent = sessionAttempts;

  if (sessionAttempts > 0) {
    const pct = Math.round((sessionCorrect / sessionAttempts) * 100);
    sessionScoreEl.textContent = `${pct}%`;
    sessionScoreEl.className = `text-lg sm:text-xl font-bold ${pct >= 70 ? 't-emerald' : 't-gold'}`;
  }
}

// ─── Arabic Numerals ─────────────────────────────────────────────────────────
function toArabicNum(n) {
  return String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
}

// ─── Rotating Tips ───────────────────────────────────────────────────────────
let tipIdx = 0;
function rotateTip() {
  if (!tipText) return;
  tipText.style.opacity = '0';
  tipText.style.transition = 'opacity 0.25s';
  setTimeout(() => {
    tipText.textContent = tips[tipIdx % tips.length];
    tipText.style.opacity = '1';
    tipText.style.transition = 'opacity 0.45s';
    tipIdx++;
  }, 250);
}

// ─── Floating Particles ──────────────────────────────────────────────────────
function createParticles() {
  for (let i = 0; i < 14; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    p.style.left              = Math.random() * 100 + 'vw';
    p.style.animationDuration = (10 + Math.random() * 14) + 's';
    p.style.animationDelay    = (Math.random() * 10) + 's';
    p.style.opacity           = (0.2 + Math.random() * 0.35).toString();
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
    try { await audioCtx.close(); } catch (e) { /* silent */ }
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

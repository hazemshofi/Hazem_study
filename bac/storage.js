// ==========================================================================
// Storage, Helpers, Copy-Paste Text Backup & Hybrid Cloud Sync Hooks
// ==========================================================================
window.AppStorage = (function () {
  'use strict';
  const CFG = window.APP_CONFIG;

  let suppressSyncEvents = false;

  function notifyDataChanged(reason) {
    if (suppressSyncEvents) return;
    try {
      window.dispatchEvent(new CustomEvent('studydata:changed', { detail: { reason: reason || 'update' } }));
    } catch (err) {
      // Fallback for older Android WebViews
      try {
        var ev = document.createEvent('Event');
        ev.initEvent('studydata:changed', true, true);
        window.dispatchEvent(ev);
      } catch (e2) {}
    }
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatDateKey(dateObj) {
    return `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())}`;
  }

  function parseDateKey(key) {
    const parts = String(key).split('-').map(Number);
    return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  }

  function dateKeyToUtcDay(key) {
    const parts = String(key).split('-').map(Number);
    return Math.floor(Date.UTC(parts[0] || 1970, (parts[1] || 1) - 1, parts[2] || 1) / 86400000);
  }

  function addDays(dateObj, delta) {
    const copy = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
    copy.setDate(copy.getDate() + delta);
    return copy;
  }

  function getTodayKey() { return formatDateKey(new Date()); }
  function getTomorrowKey() { return formatDateKey(addDays(new Date(), 1)); }

  function getCurrentTimeHHMM() {
    const now = new Date();
    return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  }

  function getLiveClockDisplay() {
    const now = new Date();
    const h24 = now.getHours();
    const m = pad2(now.getMinutes());
    const period = h24 >= 12 ? 'م' : 'ص';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return {
      hhmm: `${pad2(h24)}:${m}`,
      readable12: `${pad2(h12)}:${m} ${period}`
    };
  }

  function formatArabicFullDate(key) {
    const d = parseDateKey(key);
    return `${CFG.AR_DAYS[d.getDay()]}، ${d.getDate()} ${CFG.AR_MONTHS[d.getMonth()]}`;
  }

  function formatArabicShortDate(key) {
    const d = parseDateKey(key);
    return `${d.getDate()} ${CFG.AR_MONTHS[d.getMonth()]}`;
  }

  function timeToMinutes(hhmm) {
    if (!hhmm || typeof hhmm !== 'string' || !hhmm.includes(':')) return 0;
    const [h, m] = hhmm.split(':').map(Number);
    return ((isNaN(h) ? 0 : h) * 60) + (isNaN(m) ? 0 : m);
  }

  function formatDurationShort(totalMinutes) {
    const mins = Math.max(0, Math.round(totalMinutes || 0));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m} د`;
    if (m === 0) return `${h} س`;
    return `${h}س ${m}د`;
  }

  function formatDurationReadable(totalMinutes) {
    const mins = Math.max(0, Math.round(totalMinutes || 0));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0 && m === 0) return '0 دقيقة';
    if (h === 0) return `${m} دقيقة`;
    if (m === 0) return h === 1 ? 'ساعة واحدة' : (h === 2 ? 'ساعتين' : `${h} ساعات`);
    const hTxt = h === 1 ? 'ساعة' : (h === 2 ? 'ساعتين' : `${h} ساعات`);
    return `${hTxt} و${m} دقيقة`;
  }

  function escapeHTML(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function genId() {
    return 'g_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function hasBranches() {
    return Boolean(CFG.BRANCHES && typeof CFG.BRANCHES === 'object' && Object.keys(CFG.BRANCHES).length > 1);
  }

  function getBranchStorageKey() {
    return CFG.BRANCH_KEY || `${CFG.APP_ID || 'study_app'}_branch_v1`;
  }

  function loadBranchKey() {
    if (!hasBranches()) return null;
    const keys = Object.keys(CFG.BRANCHES);
    const def = CFG.DEFAULT_BRANCH && CFG.BRANCHES[CFG.DEFAULT_BRANCH] ? CFG.DEFAULT_BRANCH : keys[0];
    try {
      const saved = localStorage.getItem(getBranchStorageKey());
      if (saved && CFG.BRANCHES[saved]) return saved;
    } catch (err) {}
    return def;
  }

  let currentBranchKey = loadBranchKey();

  function syncActiveSubjects() {
    if (hasBranches() && currentBranchKey && CFG.BRANCHES[currentBranchKey]) {
      CFG.SUBJECTS = CFG.BRANCHES[currentBranchKey].subjects.slice();
    }
  }
  syncActiveSubjects();

  function getBranchKey() {
    return currentBranchKey;
  }

  function getBranchLabel() {
    if (!hasBranches() || !currentBranchKey || !CFG.BRANCHES[currentBranchKey]) return '';
    return CFG.BRANCHES[currentBranchKey].label || '';
  }

  function setBranch(branchKey) {
    if (!hasBranches() || !CFG.BRANCHES[branchKey]) return false;
    currentBranchKey = branchKey;
    try { localStorage.setItem(getBranchStorageKey(), branchKey); } catch (err) {}
    syncActiveSubjects();
    notifyDataChanged('branch');
    return true;
  }

  function getActiveSubjects() {
    syncActiveSubjects();
    return Array.isArray(CFG.SUBJECTS) ? CFG.SUBJECTS : [];
  }

  function getAllKnownSubjects() {
    const active = getActiveSubjects();
    if (!hasBranches()) return active;
    const seen = new Set();
    const list = [];
    active.forEach(s => {
      if (!seen.has(s.id)) { seen.add(s.id); list.push(s); }
    });
    Object.keys(CFG.BRANCHES).forEach(bk => {
      const subs = CFG.BRANCHES[bk].subjects || [];
      subs.forEach(s => {
        if (!seen.has(s.id)) { seen.add(s.id); list.push(s); }
      });
    });
    return list;
  }

  function getSubjectById(id) {
    const activeMatch = getActiveSubjects().find(s => s.id === id);
    if (activeMatch) return activeMatch;
    return getAllKnownSubjects().find(s => s.id === id) || null;
  }

  function clampProgress(val) {
    const num = Math.round(Number(val));
    if (isNaN(num)) return 0;
    return Math.max(0, Math.min(100, num));
  }

  function normalizeGoal(g) {
    if (!g || typeof g !== 'object') return null;
    const hasProg = typeof g.progress === 'number' && !isNaN(g.progress);
    const progress = hasProg ? clampProgress(g.progress) : (g.completed ? 100 : 0);
    return {
      id: typeof g.id === 'string' && g.id ? g.id : genId(),
      kind: g.kind === 'subject' ? 'subject' : 'general',
      subjectId: g.kind === 'subject' ? (g.subjectId || null) : null,
      title: String(g.title || '').trim(),
      progress: progress,
      completed: progress >= 100,
      carriedToTomorrow: Boolean(g.carriedToTomorrow && progress < 100)
    };
  }

  function createEmptyDay() {
    return { events: [], goals: [], note: '', verdict: null };
  }

  function normalizeDaysMap(rawDays) {
    const clean = {};
    if (!rawDays || typeof rawDays !== 'object') return clean;
    Object.keys(rawDays).forEach(k => {
      const d = rawDays[k];
      if (!d || typeof d !== 'object') return;
      const goals = Array.isArray(d.goals)
        ? d.goals.map(normalizeGoal).filter(x => x && x.title)
        : [];
      clean[k] = {
        events: Array.isArray(d.events) ? d.events : [],
        goals: goals,
        note: typeof d.note === 'string' ? d.note : '',
        verdict: d.verdict === 'success' || d.verdict === 'fail' ? d.verdict : null
      };
    });
    return clean;
  }

  let state = loadState();
  let timeInputMode = loadTimeMode();

  function loadState() {
    try {
      const raw = localStorage.getItem(CFG.STORAGE_KEY);
      if (!raw) return { days: {} };
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.days && typeof parsed.days === 'object') {
        return { days: normalizeDaysMap(parsed.days) };
      }
    } catch (err) {}
    return { days: {} };
  }

  function saveState() {
    try {
      localStorage.setItem(CFG.STORAGE_KEY, JSON.stringify(state));
    } catch (err) {}
    notifyDataChanged('days');
  }

  function getState() { return state; }

  function replaceDays(daysMap) {
    state = { days: normalizeDaysMap(daysMap) };
    saveState();
  }

  function clearAllData() {
    state = { days: {} };
    clearDeclineDismissal();
    clearExamCountdown();
    saveState();
  }

  function readDay(key) {
    const existing = state.days[key];
    if (!existing) return createEmptyDay();
    return {
      events: Array.isArray(existing.events) ? existing.events : [],
      goals: Array.isArray(existing.goals) ? existing.goals.map(normalizeGoal).filter(Boolean) : [],
      note: typeof existing.note === 'string' ? existing.note : '',
      verdict: existing.verdict === 'success' || existing.verdict === 'fail' ? existing.verdict : null
    };
  }

  function ensureDay(key) {
    if (!state.days[key]) state.days[key] = createEmptyDay();
    return state.days[key];
  }

  function loadTheme() {
    try {
      return localStorage.getItem(CFG.THEME_KEY) || 'dark-green';
    } catch (err) {
      return 'dark-green';
    }
  }

  function saveTheme(themeKey) {
    try { localStorage.setItem(CFG.THEME_KEY, themeKey); } catch (err) {}
  }

  function loadTimeMode() {
    try {
      return localStorage.getItem(CFG.TIME_MODE_KEY) === 'manual' ? 'manual' : 'auto';
    } catch (err) {
      return 'auto';
    }
  }

  function getTimeMode() { return timeInputMode; }

  function setTimeMode(mode) {
    timeInputMode = mode === 'manual' ? 'manual' : 'auto';
    try { localStorage.setItem(CFG.TIME_MODE_KEY, timeInputMode); } catch (err) {}
  }

  function isDeclineDismissedToday() {
    try { return localStorage.getItem(CFG.DECLINE_DISMISS_KEY) === getTodayKey(); } catch (err) { return false; }
  }

  function dismissDeclineForToday() {
    try { localStorage.setItem(CFG.DECLINE_DISMISS_KEY, getTodayKey()); } catch (err) {}
  }

  function clearDeclineDismissal() {
    try { localStorage.removeItem(CFG.DECLINE_DISMISS_KEY); } catch (err) {}
  }

  // Exam Countdown Storage (App-scoped)
  const EXAM_KEY = `${CFG.APP_ID || 'study_app'}_exam_countdown_v1`;

  function isValidDateKey(str) {
    return typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str.trim());
  }

  function loadExamCountdown() {
    try {
      const raw = localStorage.getItem(EXAM_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && isValidDateKey(parsed.date)) {
        return {
          date: parsed.date.trim(),
          label: String(parsed.label || '').trim().slice(0, 35)
        };
      }
    } catch (err) {}
    return null;
  }

  function saveExamCountdown(dateStr, labelStr) {
    if (!isValidDateKey(dateStr)) return false;
    const obj = {
      date: dateStr.trim(),
      label: String(labelStr || '').trim().slice(0, 35)
    };
    try { localStorage.setItem(EXAM_KEY, JSON.stringify(obj)); } catch (err) {}
    notifyDataChanged('exam');
    return true;
  }

  function clearExamCountdown() {
    try { localStorage.removeItem(EXAM_KEY); } catch (err) {}
    notifyDataChanged('exam');
  }

  // --- Cloud Backup Snapshot & Smart Merge (Hybrid Local + Cloud) ---
  function getCloudSnapshot() {
    return {
      appId: CFG.APP_ID,
      version: CFG.VERSION,
      branch: getBranchKey(),
      examCountdown: loadExamCountdown(),
      days: state.days
    };
  }

  function mergeDaysMaps(localDaysRaw, cloudDaysRaw) {
    const localDays = normalizeDaysMap(localDaysRaw);
    const cloudDays = normalizeDaysMap(cloudDaysRaw);
    const merged = {};
    const allKeys = new Set([...Object.keys(cloudDays), ...Object.keys(localDays)]);

    allKeys.forEach(k => {
      const l = localDays[k];
      const c = cloudDays[k];
      if (!l) { merged[k] = c; return; }
      if (!c) { merged[k] = l; return; }

      // Keep the richer events list
      const events = (l.events.length >= c.events.length) ? l.events : c.events;

      // Merge goals without duplicates, keeping highest progress
      const goals = c.goals.map(g => Object.assign({}, g));
      l.goals.forEach(lg => {
        const match = goals.find(cg =>
          cg.id === lg.id ||
          (cg.kind === lg.kind && cg.subjectId === lg.subjectId && cg.title === lg.title)
        );
        if (match) {
          const maxP = Math.max(clampProgress(match.progress), clampProgress(lg.progress));
          match.progress = maxP;
          match.completed = maxP >= 100;
          match.carriedToTomorrow = Boolean((match.carriedToTomorrow || lg.carriedToTomorrow) && maxP < 100);
        } else {
          goals.push(Object.assign({}, lg));
        }
      });

      let note = c.note || '';
      if (l.note && !note) {
        note = l.note;
      } else if (l.note && note && l.note !== note) {
        note = l.note.length >= note.length ? l.note : note;
      }

      const verdict = l.verdict || c.verdict || null;
      merged[k] = { events, goals, note, verdict };
    });

    return merged;
  }

  function applyCloudBackup(cloudBackup, mergeWithLocal) {
    if (!cloudBackup || typeof cloudBackup !== 'object') {
      return { restoredDays: 0, restoredGoals: 0 };
    }
    suppressSyncEvents = true;
    try {
      const localCount = Object.keys(state.days || {}).length;
      const incomingDays = cloudBackup.days && typeof cloudBackup.days === 'object' ? cloudBackup.days : {};
      const nextDays = (mergeWithLocal && localCount > 0)
        ? mergeDaysMaps(state.days, incomingDays)
        : normalizeDaysMap(incomingDays);

      state = { days: nextDays };
      try { localStorage.setItem(CFG.STORAGE_KEY, JSON.stringify(state)); } catch (err) {}

      if (cloudBackup.examCountdown && isValidDateKey(cloudBackup.examCountdown.date)) {
        const localExam = loadExamCountdown();
        if (!mergeWithLocal || !localExam) {
          try {
            localStorage.setItem(EXAM_KEY, JSON.stringify({
              date: cloudBackup.examCountdown.date.trim(),
              label: String(cloudBackup.examCountdown.label || '').trim().slice(0, 35)
            }));
          } catch (err) {}
        }
      }

      if (hasBranches() && typeof cloudBackup.branch === 'string' && CFG.BRANCHES[cloudBackup.branch]) {
        if (!mergeWithLocal || localCount === 0) {
          currentBranchKey = cloudBackup.branch;
          try { localStorage.setItem(getBranchStorageKey(), cloudBackup.branch); } catch (err) {}
          syncActiveSubjects();
        }
      }

      const keys = Object.keys(nextDays);
      let restoredGoals = 0;
      keys.forEach(k => { restoredGoals += nextDays[k].goals.length; });
      return { restoredDays: keys.length, restoredGoals };
    } finally {
      suppressSyncEvents = false;
    }
  }

  // Copy-Paste Backup & Restore
  function buildBackupText() {
    const payload = {
      app: CFG.APP_NAME,
      appId: CFG.APP_ID,
      version: CFG.VERSION,
      exportedAt: new Date().toISOString(),
      branch: getBranchKey(),
      examCountdown: loadExamCountdown(),
      days: state.days
    };
    return JSON.stringify(payload);
  }

  function parseBackupText(rawText) {
    const trimmed = String(rawText || '').trim();
    if (!trimmed) {
      return { ok: false, error: 'يرجى لصق نص النسخة الاحتياطية أولاً.' };
    }
    try {
      const parsed = JSON.parse(trimmed);
      const daysRaw = parsed && typeof parsed === 'object'
        ? (parsed.days && typeof parsed.days === 'object' ? parsed.days : null)
        : null;
      if (!daysRaw) {
        return { ok: false, error: 'النص لا يحتوي على بيانات صالحة للنسخة الاحتياطية.' };
      }
      const cleanDays = normalizeDaysMap(daysRaw);
      const keys = Object.keys(cleanDays);
      let goalsCount = 0;
      keys.forEach(k => { goalsCount += cleanDays[k].goals.length; });
      const rawExam = parsed.examCountdown;
      const examCountdown = (rawExam && typeof rawExam === 'object' && isValidDateKey(rawExam.date))
        ? { date: rawExam.date.trim(), label: String(rawExam.label || '').trim().slice(0, 35) }
        : null;
      const restoredBranch = (hasBranches() && typeof parsed.branch === 'string' && CFG.BRANCHES[parsed.branch])
        ? parsed.branch
        : null;
      return {
        ok: true,
        days: cleanDays,
        daysCount: keys.length,
        goalsCount: goalsCount,
        examCountdown: examCountdown,
        branch: restoredBranch
      };
    } catch (err) {
      return { ok: false, error: 'صيغة النص غير مكتملة أو غير صالحة. تأكد من نسخ النص كاملاً.' };
    }
  }

  function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch (err) {
      return false;
    }
  }

  return {
    pad2, formatDateKey, parseDateKey, dateKeyToUtcDay, addDays, getTodayKey, getTomorrowKey,
    getCurrentTimeHHMM, getLiveClockDisplay, formatArabicFullDate, formatArabicShortDate,
    timeToMinutes, formatDurationShort, formatDurationReadable, escapeHTML, genId,
    hasBranches, getBranchKey, getBranchLabel, setBranch, getActiveSubjects, getAllKnownSubjects,
    getSubjectById, clampProgress, normalizeGoal,
    getState, saveState, replaceDays, clearAllData, readDay, ensureDay,
    loadTheme, saveTheme, getTimeMode, setTimeMode,
    isDeclineDismissedToday, dismissDeclineForToday, clearDeclineDismissal,
    loadExamCountdown, saveExamCountdown, clearExamCountdown,
    getCloudSnapshot, applyCloudBackup,
    buildBackupText, parseBackupText, copyTextToClipboard
  };
})();

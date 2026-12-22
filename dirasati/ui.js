// ==========================================================================
// UI Rendering, Modals, Toasts & Interactive Components
// ==========================================================================
window.AppUI = (function () {
  'use strict';
  const CFG = window.APP_CONFIG;
  const ST = window.AppStorage;
  const AN = window.AppAnalytics;

  const uiState = {
    activeTab: 'today',
    selectedDateKey: ST.getTodayKey(),
    selectedWeekIdx: (new Date().getDay() + 1) % 7,
    quoteOffset: 0,
    declineQuoteOffset: 0,
    addingExtraSession: false,
    todayFormVisible: false,
    todayGoalType: 'subject',
    todayGoalSubject: CFG.SUBJECTS[0].id,
    tmrwGoalType: 'subject',
    tmrwGoalSubject: CFG.SUBJECTS[0].id,
    expandedPctGoalId: null,
    editingEventIdx: null,
    editingGoalCtx: null,
    confirmAction: null,
    shareScope: 'day'
  };

  const msgCounters = { start: 0, pause: 0, resume: 0, goalDone: 0, verdictSuccess: 0, verdictFail: 0, finish: 0 };
  let toastTimer = null;

  // --- Brand & Themes ---
  function initBranding() {
    const docT = document.getElementById('docTitle');
    const hdrT = document.getElementById('appHeaderTitle');
    const verB = document.getElementById('appVersionBadge');
    if (docT) docT.textContent = CFG.APP_NAME;
    if (hdrT) hdrT.textContent = CFG.APP_NAME;
    if (verB) verB.textContent = CFG.VERSION;

    const drop = document.getElementById('themeDropdown');
    drop.innerHTML = Object.keys(CFG.THEMES).map(key => {
      const th = CFG.THEMES[key];
      return `
        <button type="button" class="theme-option" data-theme-pick="${key}" role="menuitem">
          <span class="theme-opt-left">
            <span class="theme-swatch" style="background:${th.color}; border-color:${th.border};"></span>
            ${ST.escapeHTML(th.label)}
          </span>
          <span class="theme-check">✓</span>
        </button>
      `;
    }).join('');
  }

  function applyTheme(themeKey) {
    const valid = CFG.THEMES[themeKey] ? themeKey : 'dark-green';
    const th = CFG.THEMES[valid];
    document.documentElement.setAttribute('data-theme', valid);

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', th.meta);

    document.getElementById('currentThemeLabel').textContent = th.label;
    document.getElementById('currentThemeSwatch').style.background = th.color;

    document.querySelectorAll('.theme-option').forEach(opt => {
      const isAct = opt.dataset.themePick === valid;
      opt.classList.toggle('active', isAct);
      const check = opt.querySelector('.theme-check');
      if (check) check.style.visibility = isAct ? 'visible' : 'hidden';
    });

    ST.saveTheme(valid);
  }

  // --- Toast & Modals ---
  function showToast(kind, extra) {
    const toast = document.getElementById('motiveToast');
    const iconEl = document.getElementById('motiveIcon');
    const tagEl = document.getElementById('motiveTag');
    const msgEl = document.getElementById('motiveMsg');

    if (kind === 'start') {
      iconEl.textContent = '✨'; tagEl.textContent = 'بداية موفّقة';
      msgEl.textContent = CFG.MOTIVE_MESSAGES.start[msgCounters.start++ % CFG.MOTIVE_MESSAGES.start.length];
    } else if (kind === 'pause') {
      iconEl.textContent = '☕'; tagEl.textContent = 'استراحة قصيرة';
      msgEl.textContent = CFG.MOTIVE_MESSAGES.pause[msgCounters.pause++ % CFG.MOTIVE_MESSAGES.pause.length];
    } else if (kind === 'resume') {
      iconEl.textContent = '💪'; tagEl.textContent = 'عودة الأبطال';
      msgEl.textContent = CFG.MOTIVE_MESSAGES.resume[msgCounters.resume++ % CFG.MOTIVE_MESSAGES.resume.length];
    } else if (kind === 'finish') {
      const txt = ST.formatDurationReadable(extra || 0);
      const templates = [
        `أبدعت اليوم! أنجزت ${txt} من الدراسة الفعلية، كل دقيقة تقرّبك من حلمك.`,
        `فخور بالتزامك! ${txt} من الجدّ والتركيز تُسجّل اليوم في رصيد نجاحك.`
      ];
      iconEl.textContent = '🏆'; tagEl.textContent = 'أحسنت الإنهاء!';
      msgEl.textContent = templates[msgCounters.finish++ % templates.length];
    } else if (kind === 'goalDone') {
      iconEl.textContent = '🎯'; tagEl.textContent = 'إنجاز هدف';
      msgEl.textContent = CFG.MOTIVE_MESSAGES.goalDone[msgCounters.goalDone++ % CFG.MOTIVE_MESSAGES.goalDone.length];
    } else if (kind === 'verdictSuccess') {
      iconEl.textContent = '🌟'; tagEl.textContent = 'يوم ناجح';
      msgEl.textContent = CFG.MOTIVE_MESSAGES.verdictSuccess[msgCounters.verdictSuccess++ % CFG.MOTIVE_MESSAGES.verdictSuccess.length];
    } else if (kind === 'verdictFail') {
      iconEl.textContent = '🌱'; tagEl.textContent = 'فرصة جديدة غداً';
      msgEl.textContent = CFG.MOTIVE_MESSAGES.verdictFail[msgCounters.verdictFail++ % CFG.MOTIVE_MESSAGES.verdictFail.length];
    } else {
      iconEl.textContent = '✓'; tagEl.textContent = 'تنبيه';
      msgEl.textContent = String(extra || '');
    }

    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 5200);
  }

  function openConfirmModal(title, message, onConfirm) {
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmMessage').textContent = message;
    uiState.confirmAction = onConfirm;
    document.getElementById('confirmModal').classList.add('open');
  }

  function closeConfirmModal() {
    document.getElementById('confirmModal').classList.remove('open');
    uiState.confirmAction = null;
  }

  function openEditTimeModal(eventIdx) {
    const day = ST.readDay(uiState.selectedDateKey);
    const ev = day.events[eventIdx];
    if (!ev) return;
    const labels = {
      start: 'تعديل وقت بدء الدراسة',
      pause: 'تعديل وقت التوقف للاستراحة',
      resume: 'تعديل وقت متابعة الدراسة',
      end: 'تعديل وقت إنهاء الدراسة'
    };
    uiState.editingEventIdx = eventIdx;
    document.getElementById('editTimeTitle').textContent = labels[ev.type] || 'تعديل الوقت';
    document.getElementById('editTimeInput').value = ev.time;
    document.getElementById('editTimeModal').classList.add('open');
  }

  function closeEditTimeModal() {
    document.getElementById('editTimeModal').classList.remove('open');
    uiState.editingEventIdx = null;
  }

  function openEditGoalModal(dateKey, goalId) {
    const day = ST.readDay(dateKey);
    const goal = day.goals.find(g => g.id === goalId);
    if (!goal) return;
    uiState.editingGoalCtx = {
      dateKey,
      goalId,
      type: goal.kind === 'subject' ? 'subject' : 'general',
      subjectId: goal.subjectId || CFG.SUBJECTS[0].id
    };
    document.getElementById('editGoalTextInput').value = goal.title;
    syncEditGoalModalUI();
    document.getElementById('editGoalModal').classList.add('open');
  }

  function syncEditGoalModalUI() {
    if (!uiState.editingGoalCtx) return;
    document.querySelectorAll('[data-edit-type]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.editType === uiState.editingGoalCtx.type);
    });
    document.getElementById('editGoalSubjectsWrap').style.display =
      uiState.editingGoalCtx.type === 'subject' ? 'block' : 'none';

    const grid = document.getElementById('editGoalSubjectsGrid');
    grid.innerHTML = CFG.SUBJECTS.map(sub => `
      <button type="button" class="sub-pill ${uiState.editingGoalCtx.subjectId === sub.id ? 'active' : ''}" data-edit-sub="${sub.id}">
        <span class="sub-dot" style="background:${sub.dot};"></span>
        ${ST.escapeHTML(sub.name)}
      </button>
    `).join('');

    grid.querySelectorAll('[data-edit-sub]').forEach(btn => {
      btn.addEventListener('click', () => {
        uiState.editingGoalCtx.subjectId = btn.dataset.editSub;
        syncEditGoalModalUI();
      });
    });
  }

  function closeEditGoalModal() {
    document.getElementById('editGoalModal').classList.remove('open');
    uiState.editingGoalCtx = null;
  }

  // --- Helpers ---
  function updateLiveClockNodes() {
    const clk = ST.getLiveClockDisplay();
    document.querySelectorAll('[data-live-clock-hhmm]').forEach(el => { el.textContent = clk.hhmm; });
    document.querySelectorAll('[data-live-clock-readable]').forEach(el => { el.textContent = `(${clk.readable12})`; });
  }

  function buildLiveClockBarHTML() {
    const clk = ST.getLiveClockDisplay();
    return `
      <div class="live-clock-bar" aria-live="off">
        <div class="live-clock-left">
          <span class="live-dot" aria-hidden="true"></span>
          <span>متزامن مع الهاتف الآن</span>
        </div>
        <div class="live-clock-time-wrap">
          <span class="live-clock-digits" data-live-clock-hhmm>${clk.hhmm}</span>
          <span class="live-clock-period" data-live-clock-readable>(${clk.readable12})</span>
        </div>
      </div>
    `;
  }

  function buildManualTimeFieldHTML(inputId, labelText) {
    const nowHHMM = ST.getCurrentTimeHHMM();
    return `
      <div class="time-field-group">
        <label class="field-label" for="${inputId}">${ST.escapeHTML(labelText)}</label>
        <div class="time-input-row">
          <input type="time" class="time-input" id="${inputId}" value="${nowHHMM}" />
          <button type="button" class="now-sync-btn" data-reset-now="${inputId}" title="ضبط على وقت الهاتف الآن">الآن ↻</button>
        </div>
      </div>
    `;
  }

  function renderSubjectPills(containerId, activeSubId, onPick) {
    const el = document.getElementById(containerId);
    el.innerHTML = CFG.SUBJECTS.map(sub => `
      <button type="button" class="sub-pill ${activeSubId === sub.id ? 'active' : ''}" data-pick-sub="${sub.id}">
        <span class="sub-dot" style="background:${sub.dot};"></span>
        ${ST.escapeHTML(sub.name)}
      </button>
    `).join('');

    el.querySelectorAll('[data-pick-sub]').forEach(btn => {
      btn.addEventListener('click', () => onPick(btn.dataset.pickSub));
    });
  }

  // --- Decline Alerts ---
  function getCurrentDeclineQuote() {
    const d = ST.parseDateKey(ST.getTodayKey());
    const seed = Math.floor(d.getTime() / 86400000);
    const idx = (Math.abs(seed) + uiState.declineQuoteOffset) % CFG.DECLINE_RECOVERY_QUOTES.length;
    return CFG.DECLINE_RECOVERY_QUOTES[idx];
  }

  function renderDeclineAlerts() {
    const report = AN.evaluateLongTermDecline();
    const todayWrap = document.getElementById('todayDeclineAlertWrap');
    const weekWrap = document.getElementById('weekDeclineCardWrap');

    if (!report.triggered) {
      todayWrap.style.display = 'none'; todayWrap.innerHTML = '';
      weekWrap.style.display = 'none'; weekWrap.innerHTML = '';
      return;
    }

    const recoveryQuote = getCurrentDeclineQuote();

    if (ST.isDeclineDismissedToday()) {
      todayWrap.style.display = 'none'; todayWrap.innerHTML = '';
    } else {
      todayWrap.style.display = 'block';
      todayWrap.innerHTML = `
        <div class="decline-alert-card" role="region" aria-label="تنبيه انخفاض وتيرة الدراسة">
          <div class="decline-alert-top">
            <div class="decline-head-left">
              <div class="decline-icon" aria-hidden="true">🧭</div>
              <div>
                <div class="decline-title">تنبيه لطيف: تراجع في وتيرة دراستك مؤخراً</div>
                <div class="decline-sub">
                  متوسطك المعتاد ${ST.formatDurationShort(report.baselineAvg)}/يوم ← الأيام الأخيرة ${ST.formatDurationShort(report.recentAvg)}/يوم (تراجع ${report.dropPct}%)
                </div>
              </div>
            </div>
            <div class="decline-head-actions">
              <button type="button" class="quote-refresh-btn" id="todayDeclineRefreshBtn" title="رسالة دعم أخرى" style="width:30px;height:30px;font-size:0.95rem;">↻</button>
              <button type="button" class="modal-close-btn" id="todayDeclineDismissBtn" title="إخفاء لبقية اليوم">✕</button>
            </div>
          </div>
          <div class="decline-quote-box">
            <p class="decline-quote-text">${ST.escapeHTML(recoveryQuote)}</p>
          </div>
        </div>
      `;
      document.getElementById('todayDeclineRefreshBtn').addEventListener('click', () => {
        uiState.declineQuoteOffset++;
        renderDeclineAlerts();
      });
      document.getElementById('todayDeclineDismissBtn').addEventListener('click', () => {
        ST.dismissDeclineForToday();
        renderDeclineAlerts();
      });
    }

    weekWrap.style.display = 'block';
    weekWrap.innerHTML = `
      <div class="decline-alert-card" role="region" aria-label="تحليل التراجع طويل المدى">
        <div class="decline-alert-top">
          <div class="decline-head-left">
            <div class="decline-icon" aria-hidden="true">📉</div>
            <div>
              <div class="decline-title">تحليل المدى الطويل: انخفاض عن متوسطك المعتاد</div>
              <div class="decline-sub">بناءً على ${report.baselineDaysCount} أيام دراسة سابقة كخط أساس</div>
            </div>
          </div>
        </div>
        <div class="decline-stats-strip">
          <div class="decline-metric">
            <span class="decline-metric-val">${ST.formatDurationShort(report.baselineAvg)} / يوم</span>
            <span class="decline-metric-lbl">متوسطك المعتاد</span>
          </div>
          <div class="decline-metric">
            <span class="decline-metric-val">${ST.formatDurationShort(report.recentAvg)} / يوم</span>
            <span class="decline-metric-lbl">الأيام الأخيرة</span>
          </div>
          <div class="decline-metric is-drop">
            <span class="decline-metric-val">تراجع ${report.dropPct}%</span>
            <span class="decline-metric-lbl">فارق ${ST.formatDurationShort(report.diffMinutes)}</span>
          </div>
        </div>
        <div class="decline-quote-box">
          <p class="decline-quote-text">${ST.escapeHTML(recoveryQuote)}</p>
          <button type="button" class="quote-refresh-btn" id="weekDeclineRefreshBtn" title="عبارة تشجيعية أخرى">↻</button>
        </div>
      </div>
    `;
    document.getElementById('weekDeclineRefreshBtn').addEventListener('click', () => {
      uiState.declineQuoteOffset++;
      renderDeclineAlerts();
    });
  }

  // --- Tab 1: Today ---
  function renderDailyQuote() {
    const d = ST.parseDateKey(ST.getTodayKey());
    const daySeed = Math.floor(d.getTime() / 86400000);
    const idx = (Math.abs(daySeed) + uiState.quoteOffset) % CFG.DAILY_QUOTES.length;
    document.getElementById('dailyQuoteText').textContent = CFG.DAILY_QUOTES[idx];
  }

  function renderTodayTab() {
    renderDailyQuote();

    const mode = ST.getTimeMode();
    document.getElementById('modeAutoBtn').classList.toggle('active', mode === 'auto');
    document.getElementById('modeManualBtn').classList.toggle('active', mode === 'manual');

    const todayKey = ST.getTodayKey();
    const isToday = uiState.selectedDateKey === todayKey;
    const day = ST.readDay(uiState.selectedDateKey);
    const analysis = AN.analyzeTimeline(day.events);
    const gSummary = AN.computeGoalsSummary(day.goals);

    document.getElementById('selectedDateLabel').textContent =
      ST.formatArabicFullDate(uiState.selectedDateKey) + (isToday ? ' (اليوم)' : '');
    document.getElementById('jumpTodayBtn').style.display = isToday ? 'none' : 'inline-block';

    document.getElementById('statActual').textContent = ST.formatDurationShort(analysis.actualMinutes);
    document.getElementById('statSpan').textContent = ST.formatDurationShort(analysis.totalSpanMinutes);
    document.getElementById('statBreaks').textContent = ST.formatDurationShort(analysis.breakMinutes);

    renderLoggerControls(analysis);
    renderTimeline(day.events, analysis);
    renderTodayGoalFormUI();

    document.getElementById('todayGoalsCounter').textContent =
      `${gSummary.completedCount} / ${gSummary.total} • ${gSummary.avgPercent}%`;

    const dailyProgWrap = document.getElementById('todayDailyProgressWrap');
    if (gSummary.total > 0) {
      dailyProgWrap.innerHTML = `
        <div class="daily-progress-card">
          <div class="daily-progress-top">
            <span style="color:var(--accent-bright);">متوسط إنجاز اليوم: ${gSummary.avgPercent}%</span>
            <span style="color:var(--text-muted);">${gSummary.completedCount} / ${gSummary.total} مكتمل</span>
          </div>
          <div class="sub-prog-track">
            <div class="sub-prog-fill" style="width:${gSummary.avgPercent}%;"></div>
          </div>
        </div>
      `;
    } else {
      dailyProgWrap.innerHTML = '';
    }

    renderGroupedGoals('todayGoalsList', uiState.selectedDateKey, day.goals, true);

    document.getElementById('verdictSuccessBtn').classList.toggle('active-success', day.verdict === 'success');
    document.getElementById('verdictFailBtn').classList.toggle('active-fail', day.verdict === 'fail');

    const notesEl = document.getElementById('dailyNotesInput');
    if (document.activeElement !== notesEl) notesEl.value = day.note;
  }

  function renderLoggerControls(analysis) {
    const container = document.getElementById('loggerControlsContainer');
    const metaEl = document.getElementById('loggerStatusMeta');
    const isAuto = ST.getTimeMode() === 'auto';

    function resolveTime(inputId, emptyMsg) {
      if (isAuto) return ST.getCurrentTimeHHMM();
      const inp = document.getElementById(inputId);
      const val = inp ? inp.value : '';
      if (!val) { showToast('info', emptyMsg || 'يرجى تحديد الوقت أولاً'); return null; }
      return val;
    }

    if (analysis.status === 'idle') {
      metaEl.textContent = 'لم تبدأ بعد';
      container.innerHTML = `
        ${isAuto ? buildLiveClockBarHTML() : buildManualTimeFieldHTML('startStudyTimeInput', 'متى بدأت الدراسة؟')}
        <button type="button" class="btn btn-primary btn-full" id="btnStartStudy" style="margin-top:10px;">
          ${isAuto ? 'بدء الدراسة الآن' : 'بدء الدراسة'}
        </button>
      `;
      document.getElementById('btnStartStudy').addEventListener('click', () => {
        const t = resolveTime('startStudyTimeInput', 'يرجى تحديد ساعة البداية أولاً');
        if (!t) return;
        const d = ST.ensureDay(uiState.selectedDateKey);
        d.events.push({ type: 'start', time: t });
        uiState.addingExtraSession = false;
        ST.saveState();
        renderAll();
        showToast('start');
      });
    } else if (analysis.status === 'studying') {
      metaEl.textContent = 'قيد الدراسة';
      const startedAt = analysis.lastEvent ? analysis.lastEvent.time : '--:--';
      container.innerHTML = `
        <div class="state-banner studying">
          <span><span class="pulse-dot"></span>بدأت هذه الجلسة الساعة</span>
          <span class="phone-ltr" style="font-size:0.95rem;">${ST.escapeHTML(startedAt)}</span>
        </div>
        <div style="margin-top:10px;">
          ${isAuto ? buildLiveClockBarHTML() : buildManualTimeFieldHTML('stepEndOrPauseInput', 'أدخل وقت التوقف أو الإنهاء:')}
        </div>
        <div class="btn-row-2" style="margin-top:10px;">
          <button type="button" class="btn btn-warn" id="btnPauseStudy">${isAuto ? 'توقف للاستراحة الآن' : 'توقف (استراحة)'}</button>
          <button type="button" class="btn btn-primary" id="btnFinishStudy">${isAuto ? 'إنهاء الدراسة الآن' : 'إنهاء الدراسة'}</button>
        </div>
      `;
      document.getElementById('btnPauseStudy').addEventListener('click', () => {
        const t = resolveTime('stepEndOrPauseInput', 'يرجى إدخال وقت التوقف');
        if (!t) return;
        const d = ST.ensureDay(uiState.selectedDateKey);
        d.events.push({ type: 'pause', time: t });
        ST.saveState();
        renderAll();
        showToast('pause');
      });
      document.getElementById('btnFinishStudy').addEventListener('click', () => {
        const t = resolveTime('stepEndOrPauseInput', 'يرجى إدخال وقت الإنهاء');
        if (!t) return;
        const d = ST.ensureDay(uiState.selectedDateKey);
        d.events.push({ type: 'end', time: t });
        const updated = AN.analyzeTimeline(d.events);
        ST.saveState();
        renderAll();
        showToast('finish', updated.actualMinutes);
      });
    } else if (analysis.status === 'paused') {
      metaEl.textContent = 'في استراحة';
      const pausedAt = analysis.lastEvent ? analysis.lastEvent.time : '--:--';
      container.innerHTML = `
        <div class="state-banner paused">
          <span>متوقف للاستراحة منذ الساعة</span>
          <span class="phone-ltr" style="font-size:0.95rem;">${ST.escapeHTML(pausedAt)}</span>
        </div>
        <div style="margin-top:10px;">
          ${isAuto ? buildLiveClockBarHTML() : buildManualTimeFieldHTML('resumeStudyInput', 'متى عدت لمتابعة الدراسة؟')}
        </div>
        <button type="button" class="btn btn-primary btn-full" id="btnResumeStudy" style="margin-top:10px;">
          ${isAuto ? 'متابعة الدراسة الآن' : 'متابعة الدراسة'}
        </button>
        <button type="button" class="btn btn-secondary btn-full" id="btnEndAtLastPause" style="margin-top:8px;">
          إنهاء اليوم عند آخر توقف (${ST.escapeHTML(pausedAt)})
        </button>
      `;
      document.getElementById('btnResumeStudy').addEventListener('click', () => {
        const t = resolveTime('resumeStudyInput', 'يرجى إدخال وقت العودة للدراسة');
        if (!t) return;
        const d = ST.ensureDay(uiState.selectedDateKey);
        d.events.push({ type: 'resume', time: t });
        ST.saveState();
        renderAll();
        showToast('resume');
      });
      document.getElementById('btnEndAtLastPause').addEventListener('click', () => {
        const d = ST.ensureDay(uiState.selectedDateKey);
        if (d.events.length > 0 && d.events[d.events.length - 1].type === 'pause') {
          d.events[d.events.length - 1].type = 'end';
          const updated = AN.analyzeTimeline(d.events);
          ST.saveState();
          renderAll();
          showToast('finish', updated.actualMinutes);
        }
      });
    } else if (analysis.status === 'finished') {
      metaEl.textContent = 'انتهى اليوم ✓';
      const summaryText = `أنجزت ${ST.formatDurationShort(analysis.actualMinutes)} دراسة فعلية من أصل ${ST.formatDurationShort(analysis.totalSpanMinutes)}`;
      if (isAuto) {
        container.innerHTML = `
          <div class="state-banner finished"><span>✓ ${summaryText}</span></div>
          <div style="margin-top:10px;">${buildLiveClockBarHTML()}</div>
          <button type="button" class="btn btn-secondary btn-full" id="btnAutoExtraSession" style="margin-top:10px;">
            + بدء جلسة إضافية الآن
          </button>
        `;
        document.getElementById('btnAutoExtraSession').addEventListener('click', () => {
          const d = ST.ensureDay(uiState.selectedDateKey);
          d.events.push({ type: 'resume', time: ST.getCurrentTimeHHMM() });
          uiState.addingExtraSession = false;
          ST.saveState();
          renderAll();
          showToast('resume');
        });
      } else if (!uiState.addingExtraSession) {
        container.innerHTML = `
          <div class="state-banner finished"><span>✓ ${summaryText}</span></div>
          <button type="button" class="btn btn-secondary btn-full" id="btnShowExtraSession" style="margin-top:10px;">
            + بدء جلسة إضافية
          </button>
        `;
        document.getElementById('btnShowExtraSession').addEventListener('click', () => {
          uiState.addingExtraSession = true;
          renderTodayTab();
        });
      } else {
        container.innerHTML = `
          <div class="state-banner finished"><span>✓ ${summaryText}</span></div>
          <div style="margin-top:10px;">
            ${buildManualTimeFieldHTML('extraSessionTimeInput', 'ساعة بدء الجلسة الإضافية:')}
          </div>
          <div class="btn-row-2" style="margin-top:10px;">
            <button type="button" class="btn btn-primary" id="btnConfirmExtraSession">بدء الجلسة</button>
            <button type="button" class="btn btn-secondary" id="btnCancelExtraSession">إلغاء</button>
          </div>
        `;
        document.getElementById('btnConfirmExtraSession').addEventListener('click', () => {
          const t = resolveTime('extraSessionTimeInput', 'يرجى تحديد ساعة بدء الجلسة الإضافية');
          if (!t) return;
          const d = ST.ensureDay(uiState.selectedDateKey);
          d.events.push({ type: 'resume', time: t });
          uiState.addingExtraSession = false;
          ST.saveState();
          renderAll();
          showToast('resume');
        });
        document.getElementById('btnCancelExtraSession').addEventListener('click', () => {
          uiState.addingExtraSession = false;
          renderTodayTab();
        });
      }
    }

    container.querySelectorAll('[data-reset-now]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.resetNow);
        if (target) target.value = ST.getCurrentTimeHHMM();
      });
    });
  }

  function renderTimeline(events, analysis) {
    const wrap = document.getElementById('timelineContainer');
    if (!events || events.length === 0) { wrap.innerHTML = ''; return; }

    const segHTML = analysis.segments.map(seg => {
      if (seg.kind === 'break') {
        return `<div class="tl-break"><span>استراحة ${ST.formatDurationShort(seg.minutes)}</span></div>`;
      }
      if (seg.ongoing) {
        return `
          <div class="tl-session">
            <div class="tl-times">
              <button type="button" class="time-pill-btn" data-edit-ev="${seg.fromIdx}">${ST.escapeHTML(seg.fromTime)}</button>
              <span style="color:var(--text-muted);">←</span>
              <span style="color:var(--accent-bright); font-size:0.8rem;">مستمرة الآن...</span>
            </div>
            <span class="tl-duration">جلسة جارية</span>
          </div>
        `;
      }
      return `
        <div class="tl-session">
          <div class="tl-times">
            <button type="button" class="time-pill-btn" data-edit-ev="${seg.fromIdx}">${ST.escapeHTML(seg.fromTime)}</button>
            <span style="color:var(--text-muted);">←</span>
            <button type="button" class="time-pill-btn" data-edit-ev="${seg.toIdx}">${ST.escapeHTML(seg.toTime)}</button>
          </div>
          <span class="tl-duration">${ST.formatDurationShort(seg.minutes)}</span>
        </div>
      `;
    }).join('');

    wrap.innerHTML = `
      <div class="timeline-box">
        <div class="timeline-header">
          <span class="field-label">سجل الجلسات (اضغط على أي وقت لتعديله)</span>
          <div class="timeline-actions">
            <button type="button" class="btn btn-ghost" id="btnUndoEvent">تراجع</button>
            <button type="button" class="btn btn-ghost" id="btnResetTimeline" style="color:var(--danger);">إعادة ضبط</button>
          </div>
        </div>
        <div class="tl-list">${segHTML}</div>
      </div>
    `;

    wrap.querySelectorAll('[data-edit-ev]').forEach(btn => {
      btn.addEventListener('click', () => openEditTimeModal(Number(btn.dataset.editEv)));
    });

    document.getElementById('btnUndoEvent').addEventListener('click', () => {
      const d = ST.ensureDay(uiState.selectedDateKey);
      if (d.events.length > 0) {
        d.events.pop();
        uiState.addingExtraSession = false;
        ST.saveState();
        renderAll();
        showToast('info', 'تم التراجع عن آخر خطوة');
      }
    });

    document.getElementById('btnResetTimeline').addEventListener('click', () => {
      openConfirmModal(
        'إعادة ضبط توقيت اليوم',
        'سيتم مسح جميع جلسات وأوقات الدراسة المسجلة لهذا اليوم فقط، مع إبقاء الأهداف والملاحظات. هل تريد المتابعة؟',
        () => {
          const d = ST.ensureDay(uiState.selectedDateKey);
          d.events = [];
          uiState.addingExtraSession = false;
          ST.saveState();
          renderAll();
          showToast('info', 'تمت إعادة ضبط سجل توقيت اليوم');
        }
      );
    });
  }

  function renderTodayGoalFormUI() {
    document.getElementById('todayGoalForm').style.display = uiState.todayFormVisible ? 'flex' : 'none';
    document.getElementById('toggleTodayGoalFormBtn').style.display = uiState.todayFormVisible ? 'none' : 'inline-flex';

    document.querySelectorAll('[data-today-type]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.todayType === uiState.todayGoalType);
    });

    document.getElementById('todaySubjectsPickerWrap').style.display =
      uiState.todayGoalType === 'subject' ? 'block' : 'none';

    const inputEl = document.getElementById('todayGoalInput');
    inputEl.placeholder = uiState.todayGoalType === 'subject'
      ? 'اكتب ماذا ستنجز في هذه المادة...'
      : 'اكتب الهدف الخارجي (مثل: إبعاد الهاتف، ترتيب المكتب...)';

    if (uiState.todayGoalType === 'subject') {
      renderSubjectPills('todaySubjectsGrid', uiState.todayGoalSubject, (subId) => {
        uiState.todayGoalSubject = subId;
        renderTodayGoalFormUI();
      });
    }
  }

  function setGoalProgress(dateKey, goalId, nextVal) {
    const d = ST.ensureDay(dateKey);
    const found = d.goals.find(item => item.id === goalId);
    if (!found) return;
    const prev = ST.clampProgress(found.progress);
    const next = ST.clampProgress(nextVal);
    found.progress = next;
    found.completed = next >= 100;
    if (next >= 100) found.carriedToTomorrow = false;
    ST.saveState();
    renderAll();
    if (prev < 100 && next >= 100) showToast('goalDone');
  }

  function carryGoalToTomorrow(dateKey, goalId) {
    const tmrwKey = ST.getTomorrowKey();
    if (dateKey === tmrwKey) {
      showToast('info', 'هذه المهمة موجودة بالفعل في خطة الغد');
      return;
    }

    const srcDay = ST.ensureDay(dateKey);
    const idx = srcDay.goals.findIndex(item => item.id === goalId);
    if (idx === -1) return;

    const goal = srcDay.goals[idx];
    const pct = ST.clampProgress(goal.progress);
    if (pct >= 100) return;

    const cleanTitle = String(goal.title || '').trim();
    const isPartial = pct > 0 && pct < 100;
    const nextTitle = isPartial
      ? (cleanTitle.startsWith('إكمال: ') ? cleanTitle : `إكمال: ${cleanTitle}`)
      : cleanTitle;

    const tmrwDay = ST.ensureDay(tmrwKey);
    const alreadyExists = tmrwDay.goals.some(g =>
      g.kind === goal.kind &&
      g.subjectId === goal.subjectId &&
      String(g.title || '').trim() === nextTitle
    );

    if (alreadyExists) {
      if (isPartial) {
        goal.carriedToTomorrow = true;
        ST.saveState();
        renderAll();
      }
      showToast('info', 'هذه المهمة موجودة بالفعل في خطة الغد');
      return;
    }

    tmrwDay.goals.push({
      id: ST.genId(),
      kind: goal.kind === 'subject' ? 'subject' : 'general',
      subjectId: goal.kind === 'subject' ? (goal.subjectId || null) : null,
      title: nextTitle,
      progress: 0,
      completed: false,
      carriedToTomorrow: false
    });

    if (isPartial) {
      goal.carriedToTomorrow = true;
      if (uiState.expandedPctGoalId === goalId) uiState.expandedPctGoalId = null;
      ST.saveState();
      renderAll();
      showToast('info', 'تم نقل المتبقي إلى خطة الغد مع حفظ إنجازك اليوم ✓');
    } else {
      srcDay.goals.splice(idx, 1);
      if (uiState.expandedPctGoalId === goalId) uiState.expandedPctGoalId = null;
      ST.saveState();
      renderAll();
      showToast('info', 'تم نقل المهمة إلى خطة الغد ✓');
    }
  }

  function renderGroupedGoals(containerId, dateKey, goals, allowProgress) {
    const container = document.getElementById(containerId);
    if (!goals || goals.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          ${allowProgress
            ? 'لا توجد أهداف مضافة لهذا اليوم بعد. يمكنك إضافتها الآن أو التخطيط لها من تبويب "خطة الغد".'
            : 'لم تضف أي أهداف لخطة الغد بعد. ابدأ بكتابة أول هدف في الأعلى.'}
        </div>
      `;
      return;
    }

    const groups = [];
    ST.getAllKnownSubjects().forEach(sub => {
      const matched = goals.filter(g => g.kind === 'subject' && g.subjectId === sub.id);
      if (matched.length > 0) groups.push({ key: sub.id, name: sub.name, dot: sub.dot, items: matched });
    });
    const generals = goals.filter(g => g.kind !== 'subject' || !ST.getSubjectById(g.subjectId));
    if (generals.length > 0) {
      groups.push({ key: 'general', name: 'أهداف خارج المواد', dot: 'var(--text-muted)', items: generals });
    }

    container.innerHTML = `
      <div class="goal-groups">
        ${groups.map(grp => `
          <div class="goal-group">
            <div class="goal-group-head">
              <span class="goal-group-badge">
                <span class="sub-dot" style="background:${grp.dot};"></span>
                ${ST.escapeHTML(grp.name)}
              </span>
              <span>${grp.items.length}</span>
            </div>
            ${grp.items.map(g => {
              const pct = ST.clampProgress(g.progress);
              const isDone = pct >= 100;
              const isPartial = pct > 0 && pct < 100;
              const isExpanded = allowProgress && uiState.expandedPctGoalId === g.id;
              const pillCls = isDone ? 'complete' : (isPartial ? 'partial' : '');
              const canCarry = allowProgress && !isDone && dateKey !== ST.getTomorrowKey();
              const isCarried = Boolean(g.carriedToTomorrow && isPartial);
              return `
                <div class="goal-item ${allowProgress && isDone ? 'done' : ''}">
                  <div class="goal-item-row">
                    ${allowProgress ? `
                      <button type="button" class="goal-check" data-toggle-goal="${g.id}" aria-label="تبديل الإنجاز">
                        ${isDone ? '✓' : ''}
                      </button>
                    ` : `
                      <span class="sub-dot" style="background:${grp.dot}; width:8px; height:8px;"></span>
                    `}
                    <div class="goal-text" ${allowProgress ? `data-expand-pct="${g.id}"` : ''}>${ST.escapeHTML(g.title)}</div>
                    <div class="goal-actions">
                      ${allowProgress ? `
                        <button type="button" class="pct-pill-btn ${pillCls}" data-expand-pct="${g.id}" title="تحديد نسبة الإنجاز">
                          <span>${pct}%</span>
                          <span>${isExpanded ? '▴' : '▾'}</span>
                        </button>
                      ` : `
                        <button type="button" class="mini-icon-btn" data-edit-goal="${g.id}" title="تعديل">✎</button>
                      `}
                      ${canCarry ? `
                        <button type="button" class="carry-pill-btn ${isCarried ? 'carried' : ''}" data-carry-goal="${g.id}" title="${isCarried ? 'تم نقل المتبقي إلى خطة الغد' : 'نقل المتبقي إلى خطة الغد'}">
                          ${isCarried ? 'نُقل ✓' : 'للغد ←'}
                        </button>
                      ` : ''}
                      <button type="button" class="mini-icon-btn del" data-del-goal="${g.id}" title="حذف">✕</button>
                    </div>
                  </div>
                  ${allowProgress ? `
                    <div class="goal-mini-bar">
                      <div class="goal-mini-fill ${isPartial ? 'partial' : ''}" style="width:${pct}%;"></div>
                    </div>
                  ` : ''}
                  ${isExpanded ? `
                    <div class="goal-pct-panel">
                      <div class="pct-panel-head">
                        <span>نسبة إنجاز هذه المهمة</span>
                        <span class="pct-panel-val">${pct}%</span>
                      </div>
                      <div class="pct-slider-row">
                        <button type="button" class="pct-step-btn" data-step-pct="${g.id}" data-delta="-10">-10%</button>
                        <input type="range" min="0" max="100" step="5" value="${pct}" class="pct-range" data-range-pct="${g.id}" />
                        <button type="button" class="pct-step-btn" data-step-pct="${g.id}" data-delta="10">+10%</button>
                      </div>
                      <div class="pct-presets">
                        ${[0, 25, 50, 75, 100].map(v => `
                          <button type="button" class="pct-preset-btn ${pct === v ? 'active' : ''}" data-set-pct="${g.id}" data-val="${v}">${v}%</button>
                        `).join('')}
                      </div>
                      ${canCarry ? `
                        <button type="button" class="pct-carry-btn ${isCarried ? 'carried' : ''}" data-carry-goal="${g.id}">
                          ${isCarried
                            ? 'تم نقل المتبقي إلى خطة الغد ✓'
                            : (isPartial ? `نقل المتبقي (${100 - pct}%) إلى خطة الغد ←` : 'نقل المهمة إلى خطة الغد ←')}
                        </button>
                      ` : ''}
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        `).join('')}
      </div>
    `;

    if (allowProgress) {
      container.querySelectorAll('[data-toggle-goal]').forEach(el => {
        el.addEventListener('click', () => {
          const id = el.dataset.toggleGoal;
          const d = ST.readDay(dateKey);
          const found = d.goals.find(item => item.id === id);
          if (found) setGoalProgress(dateKey, id, found.progress >= 100 ? 0 : 100);
        });
      });

      container.querySelectorAll('[data-expand-pct]').forEach(el => {
        el.addEventListener('click', () => {
          const id = el.dataset.expandPct;
          uiState.expandedPctGoalId = uiState.expandedPctGoalId === id ? null : id;
          renderTodayTab();
        });
      });

      container.querySelectorAll('[data-step-pct]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.stepPct;
          const delta = Number(btn.dataset.delta);
          const d = ST.readDay(dateKey);
          const found = d.goals.find(item => item.id === id);
          if (found) setGoalProgress(dateKey, id, found.progress + delta);
        });
      });

      container.querySelectorAll('[data-range-pct]').forEach(rng => {
        rng.addEventListener('change', () => {
          setGoalProgress(dateKey, rng.dataset.rangePct, Number(rng.value));
        });
        rng.addEventListener('input', () => {
          const panel = rng.closest('.goal-pct-panel');
          if (panel) {
            const valEl = panel.querySelector('.pct-panel-val');
            if (valEl) valEl.textContent = `${rng.value}%`;
          }
        });
      });

      container.querySelectorAll('[data-set-pct]').forEach(btn => {
        btn.addEventListener('click', () => {
          setGoalProgress(dateKey, btn.dataset.setPct, Number(btn.dataset.val));
        });
      });

      container.querySelectorAll('[data-carry-goal]').forEach(btn => {
        btn.addEventListener('click', () => {
          carryGoalToTomorrow(dateKey, btn.dataset.carryGoal);
        });
      });
    }

    container.querySelectorAll('[data-edit-goal]').forEach(btn => {
      btn.addEventListener('click', () => openEditGoalModal(dateKey, btn.dataset.editGoal));
    });

    container.querySelectorAll('[data-del-goal]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.delGoal;
        const d = ST.ensureDay(dateKey);
        d.goals = d.goals.filter(item => item.id !== id);
        if (uiState.expandedPctGoalId === id) uiState.expandedPctGoalId = null;
        ST.saveState();
        renderAll();
      });
    });
  }

  // --- Tab 2: Tomorrow ---
  function renderTomorrowTab() {
    const tmrwKey = ST.getTomorrowKey();
    const tmrwDay = ST.readDay(tmrwKey);

    document.getElementById('tomorrowDateLabel').textContent = ST.formatArabicFullDate(tmrwKey);
    document.getElementById('tmrwGoalsCount').textContent = `${tmrwDay.goals.length} أهداف`;

    document.querySelectorAll('[data-tmrw-type]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tmrwType === uiState.tmrwGoalType);
    });

    document.getElementById('tmrwSubjectsPickerWrap').style.display =
      uiState.tmrwGoalType === 'subject' ? 'block' : 'none';

    document.getElementById('tmrwGoalInput').placeholder = uiState.tmrwGoalType === 'subject'
      ? 'اكتب الهدف الذي تريد إنجازه في هذه المادة غداً...'
      : 'اكتب هدفاً خارج المواد ليوم غد...';

    if (uiState.tmrwGoalType === 'subject') {
      renderSubjectPills('tmrwSubjectsGrid', uiState.tmrwGoalSubject, (subId) => {
        uiState.tmrwGoalSubject = subId;
        renderTomorrowTab();
      });
    }

    renderGroupedGoals('tmrwGoalsList', tmrwKey, tmrwDay.goals, false);
  }

  // --- Tab 3: Week ---
  function renderWeekTab() {
    const stats = AN.computeWeekStats();
    const trend = AN.computeTrend(stats.days);

    const card = document.getElementById('weekTrendCard');
    card.className = `card trend-card ${trend.status}`;
    document.getElementById('weekTrendBadge').textContent = trend.badge;
    document.getElementById('weekTrendDesc').textContent = trend.desc;

    const iconEl = document.getElementById('weekTrendIcon');
    if (trend.status === 'up') {
      iconEl.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--success)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>`;
    } else if (trend.status === 'down') {
      iconEl.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--danger)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"/><polyline points="17 18 23 18 23 12"/></svg>`;
    } else {
      iconEl.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>`;
    }

    document.getElementById('weekTotalHours').textContent = ST.formatDurationShort(stats.totalActual);
    document.getElementById('weekAvgDaily').textContent = ST.formatDurationShort(stats.avgDaily);
    document.getElementById('weekSuccessDays').textContent = `${stats.successDays} / 7`;

    renderWeekSVGChart(stats.days);
    renderWeekDayFocus(stats.days[uiState.selectedWeekIdx] || stats.days[0]);
    renderWeekSubjectBars(stats.subjectList);
  }

  function renderWeekSVGChart(days) {
    const W = 360, H = 196, padLeft = 18, padRight = 38, padTop = 18, padBottom = 34;
    const plotW = W - padLeft - padRight;
    const plotH = H - padTop - padBottom;
    const maxHrs = Math.max(...days.map(d => d.hours), 0);
    const maxY = maxHrs <= 4 ? 4 : Math.ceil(maxHrs / 2) * 2;

    const pts = days.map((d, i) => ({
      x: (W - padRight) - (i / 6) * plotW,
      y: padTop + plotH - (d.hours / maxY) * plotH,
      day: d,
      idx: i
    }));

    let gridSVG = '';
    for (let step = 0; step <= 4; step++) {
      const frac = step / 4;
      const y = padTop + plotH - frac * plotH;
      const val = Number((frac * maxY).toFixed(1));
      gridSVG += `
        <line x1="${padLeft}" y1="${y}" x2="${W - padRight}" y2="${y}" stroke="var(--border)" stroke-dasharray="${step === 0 ? '0' : '3 4'}" stroke-width="1" />
        <text x="${W - padRight + 7}" y="${y + 3.5}" fill="var(--text-muted)" font-size="10" font-weight="700" text-anchor="start">${val}س</text>
      `;
    }

    const linePoints = pts.map(p => `${p.x},${p.y}`).join(' ');
    const areaPoints = `${pts[0].x},${padTop + plotH} ${linePoints} ${pts[pts.length - 1].x},${padTop + plotH}`;

    let nodesSVG = '';
    pts.forEach(p => {
      const isSel = p.idx === uiState.selectedWeekIdx;
      let dotColor = 'var(--chart-neutral)';
      if (p.day.verdict === 'success') dotColor = 'var(--success)';
      else if (p.day.verdict === 'fail') dotColor = 'var(--danger)';

      nodesSVG += `
        <g data-week-dot="${p.idx}" style="cursor:pointer;">
          ${isSel ? `<line x1="${p.x}" y1="${padTop}" x2="${p.x}" y2="${padTop + plotH}" stroke="var(--accent-bright)" stroke-opacity="0.35" stroke-dasharray="3 3" stroke-width="1.5" />` : ''}
          <circle cx="${p.x}" cy="${p.y}" r="${isSel ? 6.5 : 4.8}" fill="${dotColor}" stroke="var(--bg-card)" stroke-width="2.2" />
          <circle cx="${p.x}" cy="${p.y}" r="18" fill="transparent" />
          <text x="${p.x}" y="${H - 10}" fill="${isSel ? 'var(--accent-bright)' : 'var(--text-secondary)'}" font-size="10.5" font-weight="${isSel ? '800' : '600'}" text-anchor="middle">${p.day.dayName}</text>
        </g>
      `;
    });

    const wrap = document.getElementById('weekChartWrap');
    wrap.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="خط بياني لساعات الدراسة">
        <defs>
          <linearGradient id="weekAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--accent-bright)" stop-opacity="0.24"/>
            <stop offset="100%" stop-color="var(--accent-bright)" stop-opacity="0.01"/>
          </linearGradient>
        </defs>
        ${gridSVG}
        <polygon points="${areaPoints}" fill="url(#weekAreaGrad)" />
        <polyline points="${linePoints}" fill="none" stroke="var(--accent-bright)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
        ${nodesSVG}
      </svg>
    `;

    wrap.querySelectorAll('[data-week-dot]').forEach(g => {
      g.addEventListener('click', () => {
        uiState.selectedWeekIdx = Number(g.dataset.weekDot);
        renderWeekTab();
      });
    });
  }

  function renderWeekDayFocus(day) {
    const bar = document.getElementById('weekDayFocusBar');
    if (!day) { bar.innerHTML = ''; return; }
    let verdictTxt = 'غير مقيّم';
    if (day.verdict === 'success') verdictTxt = 'نجحت ✓';
    else if (day.verdict === 'fail') verdictTxt = 'لم أنجح ✕';

    bar.innerHTML = `
      <div class="day-focus-info">
        <span class="day-focus-title">${day.dayName} — ${day.shortDate}</span>
        <span class="day-focus-sub">
          الدراسة: ${ST.formatDurationShort(day.actualMinutes)} • الأهداف: ${day.goalsDone}/${day.goalsTotal} (${day.goalsAvgPct}%) • ${verdictTxt}
        </span>
      </div>
      <button type="button" class="btn btn-ghost" id="openFocusedDayBtn">فتح اليوم</button>
    `;

    document.getElementById('openFocusedDayBtn').addEventListener('click', () => {
      uiState.selectedDateKey = day.key;
      uiState.addingExtraSession = false;
      switchTab('today');
    });
  }

  function renderWeekSubjectBars(subjectList) {
    const container = document.getElementById('weekSubjectBars');
    const meta = document.getElementById('weekSubjectsCount');

    if (!subjectList || subjectList.length === 0) {
      meta.textContent = '0 مواد';
      container.innerHTML = `<div class="empty-state">أضف أهدافاً لموادك خلال هذا الأسبوع لتظهر نسب الإنجاز هنا.</div>`;
      return;
    }

    meta.textContent = `${subjectList.length} تصنيفات`;
    container.innerHTML = `
      <div class="sub-progress-list">
        ${subjectList.map(item => `
          <div class="sub-prog-row">
            <div class="sub-prog-head">
              <span class="goal-group-badge">
                <span class="sub-dot" style="background:${item.dot};"></span>
                ${ST.escapeHTML(item.name)}
              </span>
              <span style="color:var(--text-secondary); font-variant-numeric:tabular-nums;">
                ${item.done} / ${item.total} (${item.avgPct}%)
              </span>
            </div>
            <div class="sub-prog-track">
              <div class="sub-prog-fill" style="width:${item.avgPct}%;"></div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  function switchTab(name) {
    uiState.activeTab = name;
    document.querySelectorAll('.tab-panel').forEach(p => {
      p.classList.toggle('active', p.id === `tab-${name}`);
    });
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === name);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    renderAll();
  }

  function formatArabicDaysCount(n) {
    const num = Math.max(0, Math.floor(Number(n) || 0));
    if (num === 0) return '0 أيام';
    if (num === 1) return 'يوم واحد';
    if (num === 2) return 'يومان';
    if (num <= 10) return `${num} أيام`;
    return `${num} يوماً`;
  }

  function renderStreakUI() {
    const info = AN.computeStreak();
    const todayBar = document.getElementById('todayStreakBar');
    const weekRow = document.getElementById('weekStreakRow');

    if (todayBar) {
      todayBar.className = 'streak-bar' +
        (info.currentStreak > 0 && info.studiedToday ? ' is-hot' : (info.atRisk ? ' is-risk' : ''));

      const flame = info.currentStreak > 0 ? '🔥' : '🌱';
      const mainTxt = info.currentStreak > 0
        ? `سلسلة الالتزام: ${formatArabicDaysCount(info.currentStreak)}`
        : 'سلسلة الالتزام: ابدأ اليوم!';
      const subTxt = info.bestStreak > 0
        ? `أطول سلسلة مسجّلة: ${formatArabicDaysCount(info.bestStreak)}`
        : 'سجّل أول جلسة دراسة لبدء سلسلتك';

      let pillCls = '';
      let pillTxt = 'بداية جديدة';
      if (info.studiedToday) {
        pillCls = 'ok';
        pillTxt = 'ثبتّ اليوم ✓';
      } else if (info.atRisk) {
        pillCls = 'risk';
        pillTxt = 'ادرس اليوم للحفاظ عليها';
      }

      todayBar.innerHTML = `
        <div class="streak-left">
          <div class="streak-flame" aria-hidden="true">${flame}</div>
          <div class="streak-info">
            <span class="streak-main">${mainTxt}</span>
            <span class="streak-sub">${subTxt}</span>
          </div>
        </div>
        <span class="streak-pill ${pillCls}">${pillTxt}</span>
      `;
    }

    if (weekRow) {
      weekRow.innerHTML = `
        <div class="week-streak-box ${info.currentStreak > 0 ? 'active-box' : ''}">
          <div class="streak-flame" aria-hidden="true">${info.currentStreak > 0 ? '🔥' : '🌱'}</div>
          <div class="streak-info">
            <span class="week-streak-val">${formatArabicDaysCount(info.currentStreak)}</span>
            <span class="week-streak-lbl">السلسلة الحالية</span>
          </div>
        </div>
        <div class="week-streak-box">
          <div class="streak-flame" aria-hidden="true">🏆</div>
          <div class="streak-info">
            <span class="week-streak-val">${formatArabicDaysCount(info.bestStreak)}</span>
            <span class="week-streak-lbl">أطول سلسلة التزام</span>
          </div>
        </div>
      `;
    }
  }

  function openExamDateModal() {
    const modal = document.getElementById('examDateModal');
    const labelInp = document.getElementById('examLabelInput');
    const dateInp = document.getElementById('examDateInput');
    const clearBtn = document.getElementById('clearExamDateBtn');
    if (!modal || !dateInp) return;

    const existing = ST.loadExamCountdown();
    if (existing) {
      if (labelInp) labelInp.value = existing.label || '';
      dateInp.value = existing.date || '';
      if (clearBtn) clearBtn.style.display = 'inline-flex';
    } else {
      if (labelInp) labelInp.value = '';
      dateInp.value = '';
      if (clearBtn) clearBtn.style.display = 'none';
    }
    modal.classList.add('open');
  }

  function closeExamDateModal() {
    const modal = document.getElementById('examDateModal');
    if (modal) modal.classList.remove('open');
  }

  function renderExamCountdownUI() {
    const bar = document.getElementById('examCountdownBar');
    if (!bar) return;

    const exam = ST.loadExamCountdown();
    if (!exam) {
      bar.className = 'exam-bar';
      bar.innerHTML = `
        <div class="exam-left">
          <div class="exam-icon" aria-hidden="true">⏳</div>
          <div class="exam-info">
            <span class="exam-main">العدّاد التنازلي للامتحان</span>
            <span class="exam-sub">حدّد موعد أول امتحان لمتابعة الأيام المتبقية</span>
          </div>
        </div>
        <div class="exam-right">
          <button type="button" class="exam-set-btn" id="openExamDateBtn">تحديد الموعد</button>
        </div>
      `;
      const btn = document.getElementById('openExamDateBtn');
      if (btn) btn.addEventListener('click', openExamDateModal);
      return;
    }

    const diff = ST.dateKeyToUtcDay(exam.date) - ST.dateKeyToUtcDay(ST.getTodayKey());
    const label = exam.label || 'أول امتحان';
    const fullDate = ST.formatArabicFullDate(exam.date);

    let cls = 'exam-bar';
    let icon = '⏳';
    let mainTxt = `متبقٍ لـ ${label}`;
    let subTxt = `الموعد: ${fullDate}`;
    let pillTxt = '';

    if (diff > 0) {
      if (diff <= 14) cls += ' is-soon';
      pillTxt = `بقي ${formatArabicDaysCount(diff)}`;
    } else if (diff === 0) {
      cls += ' is-today';
      icon = '🎯';
      mainTxt = `اليوم موعد ${label}!`;
      subTxt = 'توكّل على الله وبالتوفيق يا بطل 💪';
      pillTxt = 'اليوم!';
    } else {
      icon = '📅';
      mainTxt = `مضى موعد ${label}`;
      subTxt = `كان في ${fullDate}`;
      pillTxt = 'انتهى';
    }

    bar.className = cls;
    bar.innerHTML = `
      <div class="exam-left">
        <div class="exam-icon" aria-hidden="true">${icon}</div>
        <div class="exam-info">
          <span class="exam-main">${ST.escapeHTML(mainTxt)}</span>
          <span class="exam-sub">${ST.escapeHTML(subTxt)}</span>
        </div>
      </div>
      <div class="exam-right">
        <span class="exam-days-pill">${ST.escapeHTML(pillTxt)}</span>
        <button type="button" class="exam-set-btn" id="openExamDateBtn" title="تعديل موعد الامتحان">✎</button>
      </div>
    `;
    const btn = document.getElementById('openExamDateBtn');
    if (btn) btn.addEventListener('click', openExamDateModal);
  }

  function ensureValidSelectedSubjects() {
    const subs = ST.getActiveSubjects();
    if (!subs.length) return;
    if (!subs.some(s => s.id === uiState.todayGoalSubject)) {
      uiState.todayGoalSubject = subs[0].id;
    }
    if (!subs.some(s => s.id === uiState.tmrwGoalSubject)) {
      uiState.tmrwGoalSubject = subs[0].id;
    }
  }

  function renderBranchSwitcherUI() {
    const bar = document.getElementById('branchSwitcherBar');
    if (!bar) return;

    if (!ST.hasBranches()) {
      bar.style.display = 'none';
      bar.innerHTML = '';
      return;
    }

    const activeKey = ST.getBranchKey();
    const keys = Object.keys(CFG.BRANCHES);

    bar.style.display = 'flex';
    bar.innerHTML = `
      <div class="branch-left">
        <div class="branch-icon" aria-hidden="true">🎓</div>
        <span class="branch-label">الفرع الدراسي</span>
      </div>
      <div class="branch-pills" role="tablist" aria-label="اختر الفرع">
        ${keys.map(k => `
          <button type="button" class="branch-btn ${k === activeKey ? 'active' : ''}" data-pick-branch="${k}">
            ${ST.escapeHTML(CFG.BRANCHES[k].label)}
          </button>
        `).join('')}
      </div>
    `;

    bar.querySelectorAll('[data-pick-branch]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextBranch = btn.dataset.pickBranch;
        if (nextBranch === ST.getBranchKey()) return;
        if (ST.setBranch(nextBranch)) {
          ensureValidSelectedSubjects();
          renderAll();
          showToast('info', `تم التبديل إلى الفرع ال${ST.getBranchLabel()} ✓`);
        }
      });
    });
  }

  // --- Achievement Share Card (Today & Week) ---
  function getShareContext(scope) {
    const nick = (window.AppFirebase && typeof window.AppFirebase.getNickname === 'function')
      ? window.AppFirebase.getNickname()
      : '';
    const branchLabel = ST.getBranchLabel();
    const streak = AN.computeStreak();

    if (scope === 'week') {
      const stats = AN.computeWeekStats();
      const totalGoals = stats.subjectList.reduce((acc, s) => acc + s.total, 0);
      const doneGoals = stats.subjectList.reduce((acc, s) => acc + s.done, 0);
      const avgPct = totalGoals > 0
        ? Math.round(stats.subjectList.reduce((acc, s) => acc + (s.avgPct * s.total), 0) / totalGoals)
        : 0;
      const rangeStart = stats.days[0] ? stats.days[0].shortDate : '';
      const rangeEnd = stats.days[6] ? stats.days[6].shortDate : '';

      return {
        scope: 'week',
        badge: branchLabel ? `بكالوريا ${branchLabel} • أسبوعي` : 'ملخص الأسبوع',
        studentLine: nick ? `إنجاز ${nick} هذا الأسبوع ✨` : 'إنجازي الدراسي هذا الأسبوع ✨',
        dateLine: `${rangeStart} — ${rangeEnd}`,
        bigTime: ST.formatDurationReadable(stats.totalActual),
        bigLabel: 'إجمالي الدراسة الفعلية خلال الأسبوع',
        m1Val: ST.formatDurationShort(stats.avgDaily),
        m1Lbl: 'متوسط اليوم',
        m2Val: `${stats.successDays} / 7`,
        m2Lbl: 'أيام النجاح',
        m3Val: `${streak.currentStreak} 🔥`,
        m3Lbl: 'سلسلة الالتزام',
        goalsInfo: totalGoals > 0 ? `${doneGoals} من ${totalGoals} هدف (${avgPct}%)` : '',
        subjects: stats.subjectList.slice(0, 5).map(s => ({ name: s.name, dot: s.dot, pct: s.avgPct })),
        stamp: stats.totalActual > 0
          ? `أسبوع من الجدّ والاجتهاد • أطول سلسلة: ${formatArabicDaysCount(streak.bestStreak)}`
          : 'مستعد لأسبوع دراسي مليء بالإنجاز 💪'
      };
    }

    const dayKey = uiState.selectedDateKey || ST.getTodayKey();
    const day = ST.readDay(dayKey);
    const analysis = AN.analyzeTimeline(day.events);
    const gSummary = AN.computeGoalsSummary(day.goals);

    const subTotals = {};
    day.goals.forEach(g => {
      if (g.kind === 'subject' && g.subjectId) {
        const sub = ST.getSubjectById(g.subjectId);
        if (sub) {
          if (!subTotals[sub.id]) subTotals[sub.id] = { name: sub.name, dot: sub.dot, sum: 0, cnt: 0 };
          subTotals[sub.id].sum += ST.clampProgress(g.progress);
          subTotals[sub.id].cnt++;
        }
      }
    });
    const daySubs = Object.values(subTotals).slice(0, 5).map(x => ({
      name: x.name,
      dot: x.dot,
      pct: Math.round(x.sum / x.cnt)
    }));

    let stamp = 'كل دقيقة تركيز تقرّبك من حلمك ✨';
    if (day.verdict === 'success') stamp = 'راضٍ عن دراستي اليوم — يوم ناجح ✓';
    else if (day.verdict === 'fail') stamp = 'غداً يوم جديد وفرصة أقوى للانطلاق 🌱';
    else if (gSummary.total > 0 && gSummary.avgPercent === 100) stamp = 'أنجزت 100% من أهداف اليوم 🎯';

    return {
      scope: 'day',
      badge: branchLabel ? `بكالوريا ${branchLabel}` : 'إنجاز اليوم',
      studentLine: nick ? `إنجاز ${nick} اليوم ✨` : 'إنجازي الدراسي اليوم ✨',
      dateLine: ST.formatArabicFullDate(dayKey),
      bigTime: ST.formatDurationReadable(analysis.actualMinutes),
      bigLabel: 'الدراسة الفعلية الصافية',
      m1Val: gSummary.total > 0 ? `${gSummary.avgPercent}%` : '—',
      m1Lbl: 'نسبة الأهداف',
      m2Val: `${gSummary.completedCount} / ${gSummary.total}`,
      m2Lbl: 'أهداف مكتملة',
      m3Val: `${streak.currentStreak} 🔥`,
      m3Lbl: 'سلسلة الالتزام',
      goalsInfo: gSummary.total > 0 ? `${gSummary.completedCount} من ${gSummary.total} (${gSummary.avgPercent}%)` : '',
      subjects: daySubs,
      stamp: stamp
    };
  }

  function buildShareCardHTML(ctx) {
    return `
      <div class="ach-card">
        <div class="ach-top">
          <div class="ach-brand">
            <div class="brand-mark" aria-hidden="true" style="width:28px;height:28px;border-radius:8px;">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
                <polyline points="9 10 11 12 15 8"/>
              </svg>
            </div>
            <span class="ach-brand-name">${ST.escapeHTML(CFG.APP_NAME)}</span>
          </div>
          <span class="ach-badge">${ST.escapeHTML(ctx.badge)}</span>
        </div>

        <div class="ach-hero">
          <span class="ach-student">${ST.escapeHTML(ctx.studentLine)}</span>
          <span class="ach-date">${ST.escapeHTML(ctx.dateLine)}</span>
          <div class="ach-big-time">${ST.escapeHTML(ctx.bigTime)}</div>
          <span class="ach-big-lbl">${ST.escapeHTML(ctx.bigLabel)}</span>
        </div>

        <div class="ach-metrics">
          <div class="ach-metric">
            <span class="ach-metric-val">${ST.escapeHTML(ctx.m1Val)}</span>
            <span class="ach-metric-lbl">${ST.escapeHTML(ctx.m1Lbl)}</span>
          </div>
          <div class="ach-metric">
            <span class="ach-metric-val">${ST.escapeHTML(ctx.m2Val)}</span>
            <span class="ach-metric-lbl">${ST.escapeHTML(ctx.m2Lbl)}</span>
          </div>
          <div class="ach-metric">
            <span class="ach-metric-val">${ST.escapeHTML(ctx.m3Val)}</span>
            <span class="ach-metric-lbl">${ST.escapeHTML(ctx.m3Lbl)}</span>
          </div>
        </div>

        ${ctx.subjects.length > 0 ? `
          <div class="ach-subjects">
            ${ctx.subjects.map(s => `
              <span class="ach-sub-chip">
                <span class="sub-dot" style="background:${s.dot};width:7px;height:7px;"></span>
                ${ST.escapeHTML(s.name)} ${s.pct}%
              </span>
            `).join('')}
          </div>
        ` : ''}

        <div class="ach-stamp">${ST.escapeHTML(ctx.stamp)}</div>

        <div class="ach-footer">
          <span>إهداء من حازم ستور</span>
          <span class="phone-ltr">${ST.escapeHTML(CFG.CONTACT_PHONE)}</span>
        </div>
      </div>
    `;
  }

  function buildSharePlainText(scope) {
    const ctx = getShareContext(scope || uiState.shareScope);
    const lines = [
      `📚 ${ctx.studentLine}`,
      `📅 ${ctx.dateLine}`,
      `⏱️ ${ctx.bigLabel}: ${ctx.bigTime}`
    ];
    if (ctx.goalsInfo) {
      lines.push(`🎯 الأهداف: ${ctx.goalsInfo}`);
    }
    if (ctx.scope === 'week') {
      lines.push(`📊 متوسط اليوم: ${ctx.m1Val} | أيام النجاح: ${ctx.m2Val}`);
    }
    lines.push(`🔥 سلسلة الالتزام: ${formatArabicDaysCount(AN.computeStreak().currentStreak)}`);
    if (ctx.subjects.length > 0) {
      lines.push(`📖 المواد: ${ctx.subjects.map(s => `${s.name} (${s.pct}%)`).join(' • ')}`);
    }
    lines.push(`✨ ${ctx.stamp}`);
    lines.push('');
    lines.push(`عبر تطبيق «${CFG.APP_NAME}» — إهداء من حازم ستور`);
    lines.push(`📱 ${CFG.CONTACT_PHONE}`);
    return lines.join('\n');
  }

  function renderSharePreview() {
    document.querySelectorAll('[data-share-scope]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.shareScope === uiState.shareScope);
    });
    const ctx = getShareContext(uiState.shareScope);
    const cardHTML = buildShareCardHTML(ctx);
    const host = document.getElementById('shareCardPreviewHost');
    const cleanStage = document.getElementById('shareCleanStage');
    if (host) host.innerHTML = cardHTML;
    if (cleanStage) cleanStage.innerHTML = cardHTML;
  }

  function openShareModal(scope) {
    uiState.shareScope = scope === 'week' ? 'week' : 'day';
    renderSharePreview();
    const modal = document.getElementById('shareModal');
    if (modal) modal.classList.add('open');
  }

  function closeShareModal() {
    const modal = document.getElementById('shareModal');
    if (modal) modal.classList.remove('open');
  }

  function openCleanShareOverlay() {
    renderSharePreview();
    closeShareModal();
    const overlay = document.getElementById('shareCleanOverlay');
    if (overlay) overlay.classList.add('open');
  }

  function closeCleanShareOverlay() {
    const overlay = document.getElementById('shareCleanOverlay');
    if (overlay) overlay.classList.remove('open');
  }

  function renderAll() {
    ensureValidSelectedSubjects();
    renderDeclineAlerts();
    renderStreakUI();
    renderExamCountdownUI();
    renderBranchSwitcherUI();
    renderTodayTab();
    renderTomorrowTab();
    renderWeekTab();
  }

  return {
    uiState,
    initBranding,
    applyTheme,
    showToast,
    openConfirmModal,
    closeConfirmModal,
    closeEditTimeModal,
    closeEditGoalModal,
    openExamDateModal,
    closeExamDateModal,
    openShareModal,
    closeShareModal,
    renderSharePreview,
    buildSharePlainText,
    openCleanShareOverlay,
    closeCleanShareOverlay,
    syncEditGoalModalUI,
    updateLiveClockNodes,
    renderDailyQuote,
    renderTodayTab,
    renderTodayGoalFormUI,
    renderTomorrowTab,
    renderWeekTab,
    switchTab,
    renderAll
  };
})();

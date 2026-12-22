// ==========================================================================
// Main Application Controller & Event Bindings
// ==========================================================================
(function () {
  'use strict';
  const CFG = window.APP_CONFIG;
  const ST = window.AppStorage;
  const AN = window.AppAnalytics;
  const UI = window.AppUI;
  const S = UI.uiState;

  let notesSaveTimer = null;

  function openWhatsAppSuggestion(rawText) {
    const clean = String(rawText || '').trim();
    const message = clean
      ? `اقتراح لتطبيق ${CFG.APP_NAME}\n\n${clean}`
      : `مرحباً حازم ستور، لدي اقتراح لتطبيق ${CFG.APP_NAME}`;
    window.open(`https://wa.me/${CFG.WA_NUMBER}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  }

  function pickSub(index) {
    return CFG.SUBJECTS[index % CFG.SUBJECTS.length];
  }

  function fillDemoWeek() {
    const today = new Date();
    const satDate = AN.getWeekSaturday(today);
    const newDays = {};

    const schedules = [
      { idx: 0, verdict: 'success', note: 'بداية منظمة وهادئة للأسبوع.', p1: 100, p2: 100,
        events: [{ type:'start', time:'09:00' }, { type:'pause', time:'11:30' }, { type:'resume', time:'14:00' }, { type:'end', time:'16:00' }] },
      { idx: 1, verdict: 'fail', note: 'تشتت تركيزي بعد الظهر، سأبعد الهاتف غداً.', p1: 60, p2: 100,
        events: [{ type:'start', time:'10:00' }, { type:'pause', time:'12:00' }, { type:'resume', time:'16:00' }, { type:'end', time:'17:30' }] },
      { idx: 2, verdict: 'success', note: 'إنجاز ممتاز وتركيز عالٍ.', p1: 100, p2: 100,
        events: [{ type:'start', time:'08:00' }, { type:'pause', time:'10:30' }, { type:'resume', time:'13:00' }, { type:'pause', time:'15:30' }, { type:'resume', time:'17:00' }, { type:'end', time:'18:00' }] },
      { idx: 3, verdict: 'success', note: 'التركيز بدون هاتف ضاعف سرعة الفهم.', p1: 100, p2: 75,
        events: [{ type:'start', time:'07:30' }, { type:'pause', time:'10:00' }, { type:'resume', time:'12:30' }, { type:'pause', time:'15:00' }, { type:'resume', time:'17:30' }, { type:'end', time:'19:00' }] },
      { idx: 4, verdict: 'fail', note: 'أنجزت جزءاً جيداً وبقي القليل للغد.', p1: 100, p2: 45,
        events: [{ type:'start', time:'09:00' }, { type:'pause', time:'11:30' }, { type:'resume', time:'14:30' }, { type:'end', time:'17:00' }] },
      { idx: 5, verdict: 'success', note: '7 ساعات دراسة فعلية.. شعور رائع بالرضا!', p1: 100, p2: 100,
        events: [{ type:'start', time:'07:00' }, { type:'pause', time:'09:30' }, { type:'resume', time:'11:30' }, { type:'pause', time:'14:00' }, { type:'resume', time:'17:00' }, { type:'end', time:'19:00' }] },
      { idx: 6, verdict: 'success', note: 'بداية مباركة واستراحة منظمة.', p1: 100, p2: 80,
        events: [{ type:'start', time:'07:45' }, { type:'pause', time:'09:00' }, { type:'resume', time:'10:00' }, { type:'end', time:'11:30' }] }
    ];

    schedules.forEach((item, idx) => {
      const subA = pickSub(idx * 2);
      const subB = pickSub(idx * 2 + 1);
      const key = ST.formatDateKey(ST.addDays(satDate, item.idx));
      newDays[key] = {
        events: item.events,
        goals: [
          { id: ST.genId(), kind: 'subject', subjectId: subA.id, title: `مراجعة وحل تمارين ${subA.name}`, progress: item.p1, completed: item.p1 >= 100 },
          { id: ST.genId(), kind: 'subject', subjectId: subB.id, title: `تلخيص الدرس المقرر في ${subB.name}`, progress: item.p2, completed: item.p2 >= 100 }
        ],
        note: item.note,
        verdict: item.verdict
      };
    });

    const tmrwKey = ST.getTomorrowKey();
    const s1 = pickSub(0), s2 = pickSub(2);
    newDays[tmrwKey] = {
      events: [],
      goals: [
        { id: ST.genId(), kind: 'subject', subjectId: s1.id, title: `حل نموذج اختبار شامل في ${s1.name}`, progress: 0, completed: false },
        { id: ST.genId(), kind: 'subject', subjectId: s2.id, title: `مراجعة القواعد والتدريبات في ${s2.name}`, progress: 0, completed: false },
        { id: ST.genId(), kind: 'general', subjectId: null, title: 'النوم باكراً قبل الساعة 11 مساءً', progress: 0, completed: false }
      ],
      note: '',
      verdict: null
    };

    ST.replaceDays(newDays);
    ST.clearDeclineDismissal();
    S.selectedDateKey = ST.getTodayKey();
    S.selectedWeekIdx = (today.getDay() + 1) % 7;
    S.addingExtraSession = false;
    S.expandedPctGoalId = null;
    UI.renderAll();
    UI.showToast('info', 'تمت تعبئة المثال التجريبي للأسبوع وخطة الغد بنجاح');
  }

  function simulateLongTermDecline() {
    const today = new Date();
    const newDays = {};

    const strongSchedules = [
      [{ type:'start', time:'08:00' }, { type:'pause', time:'11:00' }, { type:'resume', time:'14:00' }, { type:'end', time:'16:30' }],
      [{ type:'start', time:'08:30' }, { type:'pause', time:'11:30' }, { type:'resume', time:'15:00' }, { type:'end', time:'18:00' }],
      [{ type:'start', time:'09:00' }, { type:'pause', time:'11:30' }, { type:'resume', time:'14:30' }, { type:'end', time:'17:00' }],
      [{ type:'start', time:'07:30' }, { type:'pause', time:'10:30' }, { type:'resume', time:'13:30' }, { type:'end', time:'16:15' }],
      [{ type:'start', time:'08:00' }, { type:'pause', time:'10:30' }, { type:'resume', time:'14:00' }, { type:'end', time:'17:00' }],
      [{ type:'start', time:'09:00' }, { type:'pause', time:'12:00' }, { type:'resume', time:'15:30' }, { type:'end', time:'18:00' }],
      [{ type:'start', time:'08:00' }, { type:'pause', time:'11:00' }, { type:'resume', time:'14:00' }, { type:'end', time:'16:00' }],
      [{ type:'start', time:'07:45' }, { type:'pause', time:'10:45' }, { type:'resume', time:'13:30' }, { type:'end', time:'16:30' }],
      [{ type:'start', time:'08:30' }, { type:'pause', time:'11:00' }, { type:'resume', time:'14:30' }, { type:'end', time:'17:30' }],
      [{ type:'start', time:'08:00' }, { type:'pause', time:'10:30' }, { type:'resume', time:'13:30' }, { type:'end', time:'16:15' }]
    ];

    for (let i = 0; i < 10; i++) {
      const key = ST.formatDateKey(ST.addDays(today, -15 + i));
      const sub = pickSub(i);
      newDays[key] = {
        events: strongSchedules[i],
        goals: [{ id: ST.genId(), kind: 'subject', subjectId: sub.id, title: `إنجاز خطة ${sub.name} بالكامل`, progress: 100, completed: true }],
        note: 'التزام ممتاز خلال مرحلة البناء.',
        verdict: 'success'
      };
    }

    const weakSchedules = [
      [{ type:'start', time:'16:00' }, { type:'end', time:'18:00' }],
      [{ type:'start', time:'17:00' }, { type:'end', time:'18:30' }],
      [],
      [{ type:'start', time:'15:00' }, { type:'end', time:'17:15' }],
      [{ type:'start', time:'18:00' }, { type:'end', time:'19:45' }]
    ];

    for (let j = 0; j < 5; j++) {
      const key = ST.formatDateKey(ST.addDays(today, -5 + j));
      const sub = pickSub(j);
      newDays[key] = {
        events: weakSchedules[j],
        goals: [{ id: ST.genId(), kind: 'subject', subjectId: sub.id, title: `مراجعة سريعة في ${sub.name}`, progress: weakSchedules[j].length ? 40 : 0, completed: false }],
        note: 'شعرت ببعض الفتور وتراجع التركيز مؤخراً.',
        verdict: 'fail'
      };
    }

    ST.replaceDays(newDays);
    ST.clearDeclineDismissal();
    S.selectedDateKey = ST.getTodayKey();
    S.selectedWeekIdx = (today.getDay() + 1) % 7;
    S.addingExtraSession = false;
    UI.renderAll();
    UI.showToast('info', 'تمت محاكاة الانخفاض طويل المدى — شاهد التنبيه في الأسبوع واليوم');
  }

  function bindEvents() {
    // Theme Dropdown
    const themeBtn = document.getElementById('themeToggleBtn');
    const themeDrop = document.getElementById('themeDropdown');

    themeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = themeDrop.classList.toggle('open');
      themeBtn.setAttribute('aria-expanded', String(open));
    });

    themeDrop.addEventListener('click', (e) => {
      const opt = e.target.closest('[data-theme-pick]');
      if (!opt) return;
      UI.applyTheme(opt.dataset.themePick);
      themeDrop.classList.remove('open');
      themeBtn.setAttribute('aria-expanded', 'false');
    });

    document.addEventListener('click', (e) => {
      if (!themeDrop.contains(e.target) && !themeBtn.contains(e.target)) {
        themeDrop.classList.remove('open');
        themeBtn.setAttribute('aria-expanded', 'false');
      }
    });

    // Time Mode Switcher
    document.querySelectorAll('[data-time-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.timeMode !== ST.getTimeMode()) {
          ST.setTimeMode(btn.dataset.timeMode);
          UI.renderTodayTab();
        }
      });
    });

    // Toast & Quote Refresh
    document.getElementById('closeMotiveBtn').addEventListener('click', () => {
      document.getElementById('motiveToast').classList.remove('show');
    });

    document.getElementById('refreshQuoteBtn').addEventListener('click', () => {
      S.quoteOffset++;
      UI.renderDailyQuote();
    });

    // Bottom Nav
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => UI.switchTab(btn.dataset.tab));
    });

    // Date Nav
    document.getElementById('prevDayBtn').addEventListener('click', () => {
      S.selectedDateKey = ST.formatDateKey(ST.addDays(ST.parseDateKey(S.selectedDateKey), -1));
      S.addingExtraSession = false; S.expandedPctGoalId = null;
      UI.renderTodayTab();
    });
    document.getElementById('nextDayBtn').addEventListener('click', () => {
      S.selectedDateKey = ST.formatDateKey(ST.addDays(ST.parseDateKey(S.selectedDateKey), 1));
      S.addingExtraSession = false; S.expandedPctGoalId = null;
      UI.renderTodayTab();
    });
    document.getElementById('jumpTodayBtn').addEventListener('click', () => {
      S.selectedDateKey = ST.getTodayKey();
      S.addingExtraSession = false; S.expandedPctGoalId = null;
      UI.renderTodayTab();
    });

    // Today Goal Form
    document.getElementById('toggleTodayGoalFormBtn').addEventListener('click', () => {
      S.todayFormVisible = true;
      UI.renderTodayGoalFormUI();
      document.getElementById('todayGoalInput').focus();
    });
    document.getElementById('cancelTodayGoalBtn').addEventListener('click', () => {
      S.todayFormVisible = false;
      document.getElementById('todayGoalInput').value = '';
      UI.renderTodayGoalFormUI();
    });
    document.querySelectorAll('[data-today-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        S.todayGoalType = btn.dataset.todayType;
        UI.renderTodayGoalFormUI();
      });
    });

    function addTodayGoal() {
      const inp = document.getElementById('todayGoalInput');
      const title = inp.value.trim();
      if (!title) { UI.showToast('info', 'يرجى كتابة نص الهدف أولاً'); inp.focus(); return; }
      const d = ST.ensureDay(S.selectedDateKey);
      d.goals.push({
        id: ST.genId(),
        kind: S.todayGoalType,
        subjectId: S.todayGoalType === 'subject' ? S.todayGoalSubject : null,
        title,
        progress: 0,
        completed: false
      });
      inp.value = '';
      S.todayFormVisible = false;
      ST.saveState();
      UI.renderAll();
    }
    document.getElementById('saveTodayGoalBtn').addEventListener('click', addTodayGoal);
    document.getElementById('todayGoalInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addTodayGoal(); });

    // Verdict
    document.getElementById('verdictSuccessBtn').addEventListener('click', () => {
      const d = ST.ensureDay(S.selectedDateKey);
      const next = d.verdict === 'success' ? null : 'success';
      d.verdict = next;
      ST.saveState();
      UI.renderAll();
      if (next === 'success') UI.showToast('verdictSuccess');
    });
    document.getElementById('verdictFailBtn').addEventListener('click', () => {
      const d = ST.ensureDay(S.selectedDateKey);
      const next = d.verdict === 'fail' ? null : 'fail';
      d.verdict = next;
      ST.saveState();
      UI.renderAll();
      if (next === 'fail') UI.showToast('verdictFail');
    });

    // Notes Auto-Save
    document.getElementById('dailyNotesInput').addEventListener('input', (e) => {
      const d = ST.ensureDay(S.selectedDateKey);
      d.note = e.target.value;
      ST.saveState();
      const meta = document.getElementById('notesSavedMeta');
      meta.textContent = 'تم الحفظ ✓';
      clearTimeout(notesSaveTimer);
      notesSaveTimer = setTimeout(() => { meta.textContent = ''; }, 1800);
    });

    // Tomorrow Goal Form
    document.querySelectorAll('[data-tmrw-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        S.tmrwGoalType = btn.dataset.tmrwType;
        UI.renderTomorrowTab();
      });
    });

    function addTomorrowGoal() {
      const inp = document.getElementById('tmrwGoalInput');
      const title = inp.value.trim();
      if (!title) { UI.showToast('info', 'اكتب الهدف الذي تريد إضافته لخطة الغد'); inp.focus(); return; }
      const d = ST.ensureDay(ST.getTomorrowKey());
      d.goals.push({
        id: ST.genId(),
        kind: S.tmrwGoalType,
        subjectId: S.tmrwGoalType === 'subject' ? S.tmrwGoalSubject : null,
        title,
        progress: 0,
        completed: false
      });
      inp.value = '';
      ST.saveState();
      UI.renderAll();
      UI.showToast('info', 'تمت إضافة الهدف إلى خطة الغد ✓');
    }
    document.getElementById('addTmrwGoalBtn').addEventListener('click', addTomorrowGoal);
    document.getElementById('tmrwGoalInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addTomorrowGoal(); });

    // Suggestions
    document.getElementById('weekSendSuggestWaBtn').addEventListener('click', () => {
      openWhatsAppSuggestion(document.getElementById('weekSuggestInput').value);
    });
    const suggestModal = document.getElementById('suggestModal');
    document.getElementById('openSuggestModalBtn').addEventListener('click', () => suggestModal.classList.add('open'));
    document.getElementById('closeSuggestBtn').addEventListener('click', () => suggestModal.classList.remove('open'));
    document.getElementById('modalSendSuggestWaBtn').addEventListener('click', () => {
      openWhatsAppSuggestion(document.getElementById('modalSuggestInput').value);
      suggestModal.classList.remove('open');
    });

    // Copy-Paste Backup Modal
    const backupModal = document.getElementById('backupModal');
    document.getElementById('openBackupModalBtn').addEventListener('click', () => {
      document.getElementById('restoreBackupTextarea').value = '';
      backupModal.classList.add('open');
    });
    document.getElementById('closeBackupModalBtn').addEventListener('click', () => backupModal.classList.remove('open'));

    document.getElementById('copyBackupTextBtn').addEventListener('click', () => {
      const text = ST.buildBackupText();
      ST.copyTextToClipboard(text).then(ok => {
        if (ok) {
          UI.showToast('info', 'تم نسخ نص النسخة الاحتياطية بنجاح ✓');
        } else {
          document.getElementById('restoreBackupTextarea').value = text;
          UI.showToast('info', 'تم وضع النص في المربع — يمكنك نسخه يدوياً');
        }
      });
    });

    document.getElementById('restoreBackupTextBtn').addEventListener('click', () => {
      const raw = document.getElementById('restoreBackupTextarea').value;
      const res = ST.parseBackupText(raw);
      if (!res.ok) { UI.showToast('info', res.error); return; }
      UI.openConfirmModal(
        'تأكيد استعادة النسخة الاحتياطية',
        `تم العثور على ${res.daysCount} يوم مسجّل و ${res.goalsCount} هدف. هل تريد استعادة هذه البيانات واستبدال البيانات الحالية؟`,
        () => {
          ST.replaceDays(res.days);
          if (res.examCountdown) {
            ST.saveExamCountdown(res.examCountdown.date, res.examCountdown.label);
          }
          if (res.branch) {
            ST.setBranch(res.branch);
          }
          ST.clearDeclineDismissal();
          S.addingExtraSession = false;
          S.expandedPctGoalId = null;
          backupModal.classList.remove('open');
          UI.renderAll();
          UI.showToast('info', `تمت استعادة بياناتك بنجاح (${res.daysCount} يوم و ${res.goalsCount} هدف) ✓`);
        }
      );
    });

    // Demo, Simulation & Clear
    document.getElementById('fillDemoBtn').addEventListener('click', () => {
      UI.openConfirmModal('تعبئة مثال تجريبي', 'سيتم تعبئة أيام الأسبوع بمثال واقعي (مع نسب مئوية للمهام) لمعاينة التطبيق. هل تريد المتابعة؟', fillDemoWeek);
    });
    document.getElementById('simDeclineBtn').addEventListener('click', () => {
      UI.openConfirmModal('محاكاة انخفاض طويل المدى', 'سيتم تعبئة 10 أيام قوية متبوعة بـ 5 أيام منخفضة لمعاينة رادار الانخفاض طويل المدى. هل تريد المتابعة؟', simulateLongTermDecline);
    });
    document.getElementById('clearAllBtn').addEventListener('click', () => {
      UI.openConfirmModal('مسح جميع البيانات', 'سيتم حذف جميع سجلات الدراسة والأهداف والملاحظات نهائياً من هذا الجهاز. هل أنت متأكد؟', () => {
        ST.clearAllData();
        S.addingExtraSession = false;
        S.expandedPctGoalId = null;
        UI.renderAll();
        UI.showToast('info', 'تم مسح جميع البيانات');
      });
    });

    // Edit Time Modal
    document.getElementById('closeEditTimeBtn').addEventListener('click', UI.closeEditTimeModal);
    document.getElementById('cancelEditTimeBtn').addEventListener('click', UI.closeEditTimeModal);
    document.getElementById('editTimeNowBtn').addEventListener('click', () => {
      document.getElementById('editTimeInput').value = ST.getCurrentTimeHHMM();
    });
    document.getElementById('saveEditTimeBtn').addEventListener('click', () => {
      const val = document.getElementById('editTimeInput').value;
      if (!val || S.editingEventIdx === null) return;
      const d = ST.ensureDay(S.selectedDateKey);
      if (d.events[S.editingEventIdx]) {
        d.events[S.editingEventIdx].time = val;
        ST.saveState();
        UI.renderAll();
        UI.showToast('info', 'تم تعديل الوقت بنجاح');
      }
      UI.closeEditTimeModal();
    });

    // Edit Goal Modal
    document.getElementById('closeEditGoalBtn').addEventListener('click', UI.closeEditGoalModal);
    document.getElementById('cancelEditGoalBtn').addEventListener('click', UI.closeEditGoalModal);
    document.querySelectorAll('[data-edit-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!S.editingGoalCtx) return;
        S.editingGoalCtx.type = btn.dataset.editType;
        UI.syncEditGoalModalUI();
      });
    });
    document.getElementById('saveEditGoalBtn').addEventListener('click', () => {
      if (!S.editingGoalCtx) return;
      const newTitle = document.getElementById('editGoalTextInput').value.trim();
      if (!newTitle) { UI.showToast('info', 'يرجى كتابة نص الهدف'); return; }
      const d = ST.ensureDay(S.editingGoalCtx.dateKey);
      const goal = d.goals.find(g => g.id === S.editingGoalCtx.goalId);
      if (goal) {
        goal.title = newTitle;
        goal.kind = S.editingGoalCtx.type;
        goal.subjectId = S.editingGoalCtx.type === 'subject' ? S.editingGoalCtx.subjectId : null;
        ST.saveState();
        UI.renderAll();
        UI.showToast('info', 'تم تعديل الهدف بنجاح');
      }
      UI.closeEditGoalModal();
    });

    // Confirm Modal
    document.getElementById('closeConfirmBtn').addEventListener('click', UI.closeConfirmModal);
    document.getElementById('confirmCancelBtn').addEventListener('click', UI.closeConfirmModal);
    document.getElementById('confirmOkBtn').addEventListener('click', () => {
      const fn = S.confirmAction;
      UI.closeConfirmModal();
      if (typeof fn === 'function') fn();
    });

    // Exam Countdown Modal (Phase 3.2)
    document.getElementById('closeExamDateBtn').addEventListener('click', UI.closeExamDateModal);
    document.getElementById('cancelExamDateBtn').addEventListener('click', UI.closeExamDateModal);
    document.getElementById('saveExamDateBtn').addEventListener('click', () => {
      const dateVal = document.getElementById('examDateInput').value;
      const labelVal = document.getElementById('examLabelInput').value;
      if (!dateVal) {
        UI.showToast('info', 'يرجى اختيار تاريخ الامتحان أولاً');
        return;
      }
      if (ST.saveExamCountdown(dateVal, labelVal)) {
        UI.closeExamDateModal();
        UI.renderAll();
        UI.showToast('info', 'تم حفظ موعد الامتحان بنجاح ⏳');
      }
    });
    document.getElementById('clearExamDateBtn').addEventListener('click', () => {
      ST.clearExamCountdown();
      UI.closeExamDateModal();
      UI.renderAll();
      UI.showToast('info', 'تمت إزالة العدّاد التنازلي');
    });

    // Achievement Share Card Modal (Phase 3.4)
    document.getElementById('openShareTodayBtn').addEventListener('click', () => UI.openShareModal('day'));
    document.getElementById('openShareWeekBtn').addEventListener('click', () => UI.openShareModal('week'));
    document.getElementById('closeShareModalBtn').addEventListener('click', UI.closeShareModal);

    document.querySelectorAll('[data-share-scope]').forEach(btn => {
      btn.addEventListener('click', () => {
        S.shareScope = btn.dataset.shareScope === 'week' ? 'week' : 'day';
        UI.renderSharePreview();
      });
    });

    document.getElementById('shareWhatsAppBtn').addEventListener('click', () => {
      const txt = UI.buildSharePlainText(S.shareScope);
      window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank', 'noopener,noreferrer');
    });

    document.getElementById('copyShareTextBtn').addEventListener('click', () => {
      const txt = UI.buildSharePlainText(S.shareScope);
      ST.copyTextToClipboard(txt).then(ok => {
        UI.showToast('info', ok ? 'تم نسخ نص إنجازك بنجاح — الصقه في واتساب ✓' : 'تعذر النسخ التلقائي');
      });
    });

    document.getElementById('openCleanShareBtn').addEventListener('click', UI.openCleanShareOverlay);
    document.getElementById('shareCleanOverlay').addEventListener('click', UI.closeCleanShareOverlay);

    // Services Modal
    const servicesModal = document.getElementById('servicesModal');
    document.getElementById('openServicesModalBtn').addEventListener('click', () => servicesModal.classList.add('open'));
    document.getElementById('closeServicesBtn').addEventListener('click', () => servicesModal.classList.remove('open'));

    // Backdrop Close
    document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
    });
  }

  // Boot
  UI.initBranding();
  UI.applyTheme(ST.loadTheme());
  bindEvents();
  UI.renderAll();
  setInterval(UI.updateLiveClockNodes, 1000);
})();

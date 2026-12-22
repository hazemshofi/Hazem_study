// ==========================================================================
// Analytics: Timeline Engine, Goal Percentages, Week Stats & Decline Radar
// ==========================================================================
window.AppAnalytics = (function () {
  'use strict';
  const CFG = window.APP_CONFIG;
  const ST = window.AppStorage;

  function analyzeTimeline(events) {
    const list = Array.isArray(events) ? events : [];
    if (list.length === 0) {
      return {
        status: 'idle',
        actualMinutes: 0,
        breakMinutes: 0,
        totalSpanMinutes: 0,
        segments: [],
        lastEvent: null
      };
    }

    const normalized = [];
    let dayOffset = 0;
    let prevAbs = null;

    for (let i = 0; i < list.length; i++) {
      const rawMins = ST.timeToMinutes(list[i].time);
      let abs = dayOffset + rawMins;
      if (prevAbs !== null && abs < prevAbs) {
        dayOffset += 1440;
        abs = dayOffset + rawMins;
      }
      normalized.push({ index: i, type: list[i].type, time: list[i].time, abs });
      prevAbs = abs;
    }

    const segments = [];
    let actualMinutes = 0;
    let breakMinutes = 0;
    let activeStudyStart = null;
    let activeBreakStart = null;

    for (let i = 0; i < normalized.length; i++) {
      const ev = normalized[i];
      if (ev.type === 'start' || ev.type === 'resume') {
        if (activeBreakStart !== null) {
          const dur = Math.max(0, ev.abs - activeBreakStart.abs);
          breakMinutes += dur;
          segments.push({
            kind: 'break',
            fromTime: activeBreakStart.time,
            toTime: ev.time,
            fromIdx: activeBreakStart.index,
            toIdx: ev.index,
            minutes: dur
          });
          activeBreakStart = null;
        }
        activeStudyStart = ev;
      } else if (ev.type === 'pause' || ev.type === 'end') {
        if (activeStudyStart !== null) {
          const dur = Math.max(0, ev.abs - activeStudyStart.abs);
          actualMinutes += dur;
          segments.push({
            kind: 'study',
            fromTime: activeStudyStart.time,
            toTime: ev.time,
            fromIdx: activeStudyStart.index,
            toIdx: ev.index,
            minutes: dur,
            ongoing: false
          });
          activeStudyStart = null;
        }
        activeBreakStart = ev;
      }
    }

    if (activeStudyStart !== null) {
      segments.push({
        kind: 'study',
        fromTime: activeStudyStart.time,
        toTime: null,
        fromIdx: activeStudyStart.index,
        toIdx: null,
        minutes: 0,
        ongoing: true
      });
    }

    const firstEv = normalized[0];
    const lastEv = normalized[normalized.length - 1];
    const totalSpanMinutes = normalized.length >= 2 ? Math.max(0, lastEv.abs - firstEv.abs) : 0;

    let status = 'idle';
    if (lastEv.type === 'start' || lastEv.type === 'resume') status = 'studying';
    else if (lastEv.type === 'pause') status = 'paused';
    else if (lastEv.type === 'end') status = 'finished';

    return { status, actualMinutes, breakMinutes, totalSpanMinutes, segments, lastEvent: lastEv };
  }

  function computeGoalsSummary(goals) {
    const list = Array.isArray(goals) ? goals : [];
    const total = list.length;
    if (total === 0) return { total: 0, completedCount: 0, avgPercent: 0 };
    let sumPct = 0;
    let completedCount = 0;
    list.forEach(g => {
      const p = ST.clampProgress(typeof g.progress === 'number' ? g.progress : (g.completed ? 100 : 0));
      sumPct += p;
      if (p >= 100) completedCount++;
    });
    return { total, completedCount, avgPercent: Math.round(sumPct / total) };
  }

  function getWeekSaturday(refDate) {
    const daysSinceSat = (refDate.getDay() + 1) % 7;
    return ST.addDays(refDate, -daysSinceSat);
  }

  function computeWeekStats() {
    const today = new Date();
    const satDate = getWeekSaturday(today);
    const days = [];

    let totalActual = 0;
    let activeDays = 0;
    let successDays = 0;

    const subMap = {};
    ST.getAllKnownSubjects().forEach(s => {
      subMap[s.id] = { id: s.id, name: s.name, dot: s.dot, total: 0, done: 0, pctSum: 0 };
    });
    const generalStat = { id: 'general', name: 'أهداف خارج المواد', dot: 'var(--text-muted)', total: 0, done: 0, pctSum: 0 };

    for (let i = 0; i < 7; i++) {
      const d = ST.addDays(satDate, i);
      const key = ST.formatDateKey(d);
      const day = ST.readDay(key);
      const analysis = analyzeTimeline(day.events);
      const gSummary = computeGoalsSummary(day.goals);

      totalActual += analysis.actualMinutes;
      if (analysis.actualMinutes > 0) activeDays++;
      if (day.verdict === 'success') successDays++;

      day.goals.forEach(g => {
        const p = ST.clampProgress(g.progress);
        const target = (g.kind === 'subject' && g.subjectId && subMap[g.subjectId]) ? subMap[g.subjectId] : generalStat;
        target.total++;
        target.pctSum += p;
        if (p >= 100) target.done++;
      });

      days.push({
        idx: i,
        key,
        dayName: CFG.AR_DAYS[d.getDay()],
        shortDate: ST.formatArabicShortDate(key),
        actualMinutes: analysis.actualMinutes,
        hours: Number((analysis.actualMinutes / 60).toFixed(2)),
        goalsTotal: gSummary.total,
        goalsDone: gSummary.completedCount,
        goalsAvgPct: gSummary.avgPercent,
        verdict: day.verdict
      });
    }

    const avgDaily = activeDays > 0 ? Math.round(totalActual / activeDays) : 0;
    const subjectList = [...Object.values(subMap), generalStat]
      .filter(x => x.total > 0)
      .map(x => ({
        id: x.id,
        name: x.name,
        dot: x.dot,
        total: x.total,
        done: x.done,
        avgPct: Math.round(x.pctSum / x.total)
      }));

    return { days, totalActual, avgDaily, successDays, subjectList };
  }

  function computeTrend(days) {
    const todayKey = ST.getTodayKey();
    const elapsed = days.filter(d => d.key <= todayKey);
    const logged = elapsed.filter(d => d.actualMinutes > 0);

    if (elapsed.length < 2 || logged.length < 2) {
      return {
        status: 'steady',
        badge: 'استقرار →',
        desc: 'سجّل يومين على الأقل هذا الأسبوع لمقارنة مستوى تطورك.'
      };
    }

    const mid = Math.floor(elapsed.length / 2);
    const firstHalf = elapsed.slice(0, mid);
    const secondHalf = elapsed.slice(mid);

    const avg1 = firstHalf.reduce((s, d) => s + d.actualMinutes, 0) / firstHalf.length;
    const avg2 = secondHalf.reduce((s, d) => s + d.actualMinutes, 0) / secondHalf.length;
    const diff = avg2 - avg1;

    if (diff >= 20) {
      return {
        status: 'up',
        badge: 'تحسّن ↑',
        desc: `متوسط دراستك ارتفع بمقدار ${ST.formatDurationShort(diff)} مقارنة ببداية الأسبوع.`
      };
    }
    if (diff <= -20) {
      return {
        status: 'down',
        badge: 'تراجع ↓',
        desc: `متوسط دراستك انخفض بمقدار ${ST.formatDurationShort(Math.abs(diff))} عن بداية الأسبوع.`
      };
    }
    return {
      status: 'steady',
      badge: 'استقرار →',
      desc: 'وتيرة دراستك متوازنة وثابتة خلال أيام هذا الأسبوع.'
    };
  }

  function evaluateLongTermDecline() {
    const today = new Date();
    const todayKey = ST.getTodayKey();
    const recentStartKey = ST.formatDateKey(ST.addDays(today, -5));
    const allDays = ST.getState().days || {};

    const baselineMinutesList = [];
    Object.keys(allDays).forEach(key => {
      if (key < recentStartKey) {
        const mins = analyzeTimeline(ST.readDay(key).events).actualMinutes;
        if (mins > 0) baselineMinutesList.push(mins);
      }
    });

    if (baselineMinutesList.length < 7) {
      return { triggered: false, reason: 'insufficient_baseline', baselineCount: baselineMinutesList.length };
    }

    const baselineAvg = baselineMinutesList.reduce((sum, v) => sum + v, 0) / baselineMinutesList.length;

    let recent5Sum = 0;
    for (let offset = -5; offset <= -1; offset++) {
      const k = ST.formatDateKey(ST.addDays(today, offset));
      recent5Sum += analyzeTimeline(ST.readDay(k).events).actualMinutes;
    }
    const recent5Avg = recent5Sum / 5;

    const todayMins = analyzeTimeline(ST.readDay(todayKey).events).actualMinutes;
    const recentAvg = todayMins > 0 ? Math.max(recent5Avg, (recent5Sum + todayMins) / 6) : recent5Avg;

    const diffMinutes = baselineAvg - recentAvg;
    const dropPct = baselineAvg > 0 ? Math.round((diffMinutes / baselineAvg) * 100) : 0;
    const triggered = dropPct >= 25 && diffMinutes >= 45;

    return {
      triggered,
      baselineAvg: Math.round(baselineAvg),
      recentAvg: Math.round(recentAvg),
      diffMinutes: Math.round(diffMinutes),
      dropPct,
      baselineDaysCount: baselineMinutesList.length
    };
  }

  function dateKeyToUtcDay(key) {
    const parts = String(key).split('-').map(Number);
    return Math.floor(Date.UTC(parts[0] || 1970, (parts[1] || 1) - 1, parts[2] || 1) / 86400000);
  }

  function computeStreak() {
    const today = new Date();
    const todayKey = ST.getTodayKey();
    const yesterdayKey = ST.formatDateKey(ST.addDays(today, -1));
    const allDays = ST.getState().days || {};

    const activeSet = new Set();
    Object.keys(allDays).forEach(key => {
      if (key <= todayKey) {
        const mins = analyzeTimeline(ST.readDay(key).events).actualMinutes;
        if (mins > 0) activeSet.add(key);
      }
    });

    const sortedKeys = Array.from(activeSet).sort();
    let bestStreak = 0;
    let run = 0;
    let prevDayNum = null;

    sortedKeys.forEach(k => {
      const dayNum = dateKeyToUtcDay(k);
      if (prevDayNum !== null && dayNum - prevDayNum === 1) {
        run++;
      } else {
        run = 1;
      }
      if (run > bestStreak) bestStreak = run;
      prevDayNum = dayNum;
    });

    const studiedToday = activeSet.has(todayKey);
    let currentStreak = 0;
    let atRisk = false;

    if (studiedToday) {
      let cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      while (activeSet.has(ST.formatDateKey(cursor))) {
        currentStreak++;
        cursor = ST.addDays(cursor, -1);
      }
    } else if (activeSet.has(yesterdayKey)) {
      atRisk = true;
      let cursor = ST.addDays(today, -1);
      while (activeSet.has(ST.formatDateKey(cursor))) {
        currentStreak++;
        cursor = ST.addDays(cursor, -1);
      }
    }

    return {
      currentStreak,
      bestStreak,
      studiedToday,
      atRisk,
      totalActiveDays: sortedKeys.length
    };
  }

  return {
    analyzeTimeline,
    computeGoalsSummary,
    getWeekSaturday,
    computeWeekStats,
    computeTrend,
    evaluateLongTermDecline,
    computeStreak
  };
})();

// ==========================================================================
// Hybrid Cloud Sync: Supabase + Cloudflare Worker + Telegram Bot Backend
// Offline-First (LocalStorage + Auto Cloud Sync) — Zero External Libraries
// ==========================================================================
window.AppCloud = (function () {
  'use strict';

  const CFG = window.APP_CONFIG;
  const ST = window.AppStorage;
  const AN = window.AppAnalytics;
  const UI = window.AppUI;

  const API_BASE = String(CFG.CLOUD_API_URL || '').replace(/\/+$/, '');
  const PREFIX = CFG.APP_ID || 'study_app';

  const KEYS = {
    deviceId: `${PREFIX}_cloud_device_id_v1`,
    nickname: `${PREFIX}_cloud_nickname_v1`,
    welcomed: `${PREFIX}_cloud_welcomed_v1`,
    phone: `${PREFIX}_cloud_phone_v1`,
    token: `${PREFIX}_cloud_token_v1`,
    lastSync: `${PREFIX}_cloud_last_sync_v1`,
    dirty: `${PREFIX}_cloud_dirty_v1`,
    dismissedAnn: `${PREFIX}_cloud_dismissed_ann_v1`
  };

  // Legacy Firebase keys for seamless one-time migration
  const LEGACY_KEYS = {
    deviceId: `${PREFIX}_fb_device_id_v1`,
    nickname: `${PREFIX}_fb_nickname_v1`,
    welcomed: `${PREFIX}_fb_welcomed_v1`,
    dismissedAnn: `${PREFIX}_fb_dismissed_ann_v1`
  };

  let syncDebounceTimer = null;
  let syncInFlight = false;
  let currentSyncStatus = 'idle'; // 'idle' | 'syncing' | 'synced' | 'offline' | 'pending' | 'error'

  function safeGet(k) {
    try { return localStorage.getItem(k); } catch (e) { return null; }
  }

  function safeSet(k, v) {
    try { localStorage.setItem(k, v); } catch (e) {}
  }

  function safeRemove(k) {
    try { localStorage.removeItem(k); } catch (e) {}
  }

  function migrateLegacyKeys() {
    if (!safeGet(KEYS.deviceId) && safeGet(LEGACY_KEYS.deviceId)) {
      safeSet(KEYS.deviceId, safeGet(LEGACY_KEYS.deviceId));
    }
    if (!safeGet(KEYS.nickname) && safeGet(LEGACY_KEYS.nickname)) {
      safeSet(KEYS.nickname, safeGet(LEGACY_KEYS.nickname));
    }
    if (!safeGet(KEYS.welcomed) && safeGet(LEGACY_KEYS.welcomed)) {
      safeSet(KEYS.welcomed, safeGet(LEGACY_KEYS.welcomed));
    }
    if (!safeGet(KEYS.dismissedAnn) && safeGet(LEGACY_KEYS.dismissedAnn)) {
      safeSet(KEYS.dismissedAnn, safeGet(LEGACY_KEYS.dismissedAnn));
    }
  }

  function isApiConfigured() {
    return Boolean(API_BASE && /^https?:\/\//i.test(API_BASE) && !API_BASE.includes('YOUR-STUDY-WORKER'));
  }

  function getOrCreateDeviceId() {
    let id = safeGet(KEYS.deviceId);
    if (!id) {
      const rand = Math.random().toString(36).slice(2, 9);
      id = `d_${Date.now().toString(36)}_${rand}`;
      safeSet(KEYS.deviceId, id);
    }
    return id;
  }

  function getNickname() {
    return String(safeGet(KEYS.nickname) || '').trim();
  }

  function setNickname(raw, skipSync) {
    const clean = String(raw || '').trim().slice(0, 30);
    safeSet(KEYS.nickname, clean);
    safeSet(KEYS.welcomed, '1');
    renderGreetingLabel();
    renderCloudBar();
    if (!skipSync) {
      markDirty();
      scheduleSync(400);
    }
  }

  function getLinkedPhone() {
    return String(safeGet(KEYS.phone) || '').trim();
  }

  function getSessionToken() {
    return String(safeGet(KEYS.token) || '').trim();
  }

  function isLoggedIn() {
    return Boolean(getLinkedPhone() && getSessionToken());
  }

  function normalizeArabicDigits(str) {
    return String(str || '')
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  }

  function normalizePhone(raw) {
    let s = normalizeArabicDigits(raw).replace(/[^\d+]/g, '');
    if (s.startsWith('+')) s = s.slice(1);
    if (s.startsWith('00')) s = s.slice(2);
    // Syrian local format: 09xxxxxxxx -> 9639xxxxxxxx
    if (/^09\d{8}$/.test(s)) s = '963' + s.slice(1);
    else if (/^9\d{8}$/.test(s)) s = '963' + s;
    return s;
  }

  function formatPhoneDisplay(phone) {
    const p = String(phone || '').trim();
    if (!p) return '';
    if (p.startsWith('963') && p.length === 12) return '0' + p.slice(3);
    return '+' + p;
  }

  function markDirty() {
    safeSet(KEYS.dirty, '1');
    if (currentSyncStatus !== 'syncing') {
      currentSyncStatus = (typeof navigator !== 'undefined' && navigator.onLine === false) ? 'offline' : 'pending';
      renderCloudBar();
    }
  }

  // --- Analytics Payload Builder ---
  function computeMetricsPayload(includeBackup) {
    const allDays = ST.getState().days || {};
    const todayKey = ST.getTodayKey();
    const todayMins = AN.analyzeTimeline(ST.readDay(todayKey).events).actualMinutes;
    const weekStats = AN.computeWeekStats();
    const weekStart = ST.formatDateKey(AN.getWeekSaturday(new Date()));
    const streak = AN.computeStreak();

    let totalMinutes = 0;
    let totalDaysLogged = 0;
    Object.keys(allDays).forEach(k => {
      const m = AN.analyzeTimeline(ST.readDay(k).events).actualMinutes;
      if (m > 0) {
        totalMinutes += m;
        totalDaysLogged++;
      }
    });

    const payload = {
      appId: CFG.APP_ID,
      deviceId: getOrCreateDeviceId(),
      token: getSessionToken() || null,
      nickname: getNickname() || 'مستخدم بدون اسم',
      branch: ST.getBranchKey() || null,
      version: CFG.VERSION,
      todayDate: todayKey,
      todayMinutes: Math.round(todayMins),
      weekStart: weekStart,
      weekMinutes: Math.round(weekStats.totalActual),
      totalMinutes: Math.round(totalMinutes),
      totalDaysLogged: totalDaysLogged,
      currentStreak: streak.currentStreak,
      bestStreak: streak.bestStreak
    };

    if (includeBackup) {
      const snap = ST.getCloudSnapshot();
      snap.nickname = getNickname();
      snap.updatedAt = new Date().toISOString();
      payload.backupJson = snap;
    }

    return payload;
  }

  // --- Cloud Sync Request ---
  function syncNow(options) {
    const opts = options || {};
    const manual = Boolean(opts.manual);
    const keepalive = Boolean(opts.keepalive);

    if (!isApiConfigured() || typeof fetch !== 'function') {
      if (manual && UI) UI.showToast('info', 'لم يتم تفعيل رابط السيرفر السحابي في config.js بعد');
      return Promise.resolve(false);
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      currentSyncStatus = 'offline';
      renderCloudBar();
      if (manual && UI) UI.showToast('info', 'لا يوجد إنترنت حالياً — بياناتك محفوظة محلياً وستتم المزامنة فور عودة الاتصال');
      return Promise.resolve(false);
    }
    if (syncInFlight && !keepalive) return Promise.resolve(false);

    syncInFlight = true;
    currentSyncStatus = 'syncing';
    renderCloudBar();

    const shouldSendBackup = Boolean(opts.forceBackup || manual || safeGet(KEYS.dirty) === '1' || !safeGet(KEYS.lastSync));
    const payload = computeMetricsPayload(shouldSendBackup);

    return fetch(`${API_BASE}/api/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: keepalive
    })
      .then(res => res.json().then(data => ({ status: res.status, ok: res.ok, data })).catch(() => ({ status: res.status, ok: false, data: null })))
      .then(result => {
        syncInFlight = false;
        if (result.ok && result.data && result.data.ok) {
          safeSet(KEYS.lastSync, new Date().toISOString());
          safeRemove(KEYS.dirty);
          currentSyncStatus = 'synced';
          renderCloudBar();
          if (manual && UI) {
            UI.showToast('info', isLoggedIn()
              ? 'تمت مزامنة بياناتك مع السحابة بنجاح ☁️✓'
              : 'تم تحديث الساعات سحابياً ✓ (اربط رقم هاتفك لحفظ نسختك عند تبديل الجهاز)');
          }
          return true;
        }

        // Token expired or PIN reset by admin
        if (result.status === 401 && result.data && result.data.code === 'INVALID_TOKEN') {
          safeRemove(KEYS.token);
          currentSyncStatus = 'error';
          renderCloudBar();
          if (manual && UI) UI.showToast('info', 'انتهت جلسة الحساب السحابي — يرجى إعادة تسجيل الدخول بالرقم والرمز');
          return false;
        }

        currentSyncStatus = 'pending';
        renderCloudBar();
        if (manual && UI) UI.showToast('info', 'تعذر الاتصال بالسيرفر الآن — بياناتك محفوظة محلياً بأمان');
        return false;
      })
      .catch(() => {
        syncInFlight = false;
        currentSyncStatus = (typeof navigator !== 'undefined' && navigator.onLine === false) ? 'offline' : 'pending';
        renderCloudBar();
        if (manual && UI) UI.showToast('info', 'تعذر الوصول للسيرفر — بياناتك محفوظة محلياً');
        return false;
      });
  }

  function scheduleSync(delayMs) {
    clearTimeout(syncDebounceTimer);
    syncDebounceTimer = setTimeout(() => {
      syncNow({ forceBackup: true });
    }, typeof delayMs === 'number' ? delayMs : 2800);
  }

  // --- Phone + PIN Auth (Auto Register or Login + Restore/Merge) ---
  function submitPhoneAuth(rawPhone, rawPin, rawNick) {
    if (!isApiConfigured()) {
      return Promise.resolve({ ok: false, error: 'لم يتم ضبط رابط السيرفر السحابي في الإعدادات بعد.' });
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.resolve({ ok: false, error: 'تحتاج إلى اتصال بالإنترنت لربط الحساب أو استعادة بياناتك.' });
    }

    const phone = normalizePhone(rawPhone);
    const pin = normalizeArabicDigits(rawPin).trim();
    const nick = String(rawNick || getNickname() || '').trim().slice(0, 30);

    if (!/^\d{8,15}$/.test(phone)) {
      return Promise.resolve({ ok: false, error: 'يرجى إدخال رقم هاتف صحيح (مثلاً: 0993369150).' });
    }
    if (pin.length < 4 || pin.length > 20) {
      return Promise.resolve({ ok: false, error: 'الرمز السري يجب أن يتكون من 4 أرقام أو أحرف على الأقل.' });
    }

    if (nick) {
      safeSet(KEYS.nickname, nick);
      safeSet(KEYS.welcomed, '1');
    }

    const body = computeMetricsPayload(true);
    body.phone = phone;
    body.pin = pin;
    body.nickname = nick || getNickname() || 'مستخدم بدون اسم';

    return fetch(`${API_BASE}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
      .then(res => res.json().then(data => ({ ok: res.ok, data })).catch(() => ({ ok: false, data: null })))
      .then(res => {
        if (!res.ok || !res.data || !res.data.ok) {
          return {
            ok: false,
            error: (res.data && res.data.error) || 'تعذر إتمام العملية، تأكد من الرقم والرمز وحاول مجدداً.'
          };
        }

        const d = res.data;
        safeSet(KEYS.phone, d.phone || phone);
        safeSet(KEYS.token, d.token);
        safeSet(KEYS.welcomed, '1');
        safeSet(KEYS.lastSync, new Date().toISOString());

        if (d.nickname && d.nickname !== 'مستخدم بدون اسم' && !nick) {
          safeSet(KEYS.nickname, d.nickname);
        }

        let restoredInfo = { restoredDays: 0, restoredGoals: 0 };
        if (d.mode === 'logged_in' && d.backup && typeof d.backup === 'object') {
          restoredInfo = ST.applyCloudBackup(d.backup, true);
          if (d.backup.nickname && !getNickname()) {
            safeSet(KEYS.nickname, String(d.backup.nickname).trim().slice(0, 30));
          }
          // Push merged state back so cloud has the combined result
          safeSet(KEYS.dirty, '1');
          scheduleSync(600);
        } else {
          safeRemove(KEYS.dirty);
        }

        currentSyncStatus = 'synced';
        renderGreetingLabel();
        renderCloudBar();
        if (UI && typeof UI.renderAll === 'function') UI.renderAll();

        return {
          ok: true,
          mode: d.mode,
          phone: d.phone || phone,
          restoredDays: restoredInfo.restoredDays,
          restoredGoals: restoredInfo.restoredGoals
        };
      })
      .catch(() => ({
        ok: false,
        error: 'تعذر الاتصال بالسيرفر السحابي. تحقق من اتصال الإنترنت.'
      }));
  }

  function logoutCloud() {
    safeRemove(KEYS.phone);
    safeRemove(KEYS.token);
    // Rotate deviceId so guest actions after logout never touch the previous account
    const rand = Math.random().toString(36).slice(2, 9);
    safeSet(KEYS.deviceId, `d_${Date.now().toString(36)}_${rand}`);
    currentSyncStatus = 'idle';
    renderCloudBar();
    if (UI) UI.showToast('info', 'تم تسجيل الخروج من الحساب السحابي (بياناتك المحلية ما زالت محفوظة)');
  }

  // --- Announcements via Cloudflare Worker + Supabase ---
  function getDismissedIds() {
    try {
      const raw = safeGet(KEYS.dismissedAnn);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function dismissAnnouncement(annId) {
    const list = getDismissedIds();
    if (!list.includes(annId)) {
      list.push(annId);
      safeSet(KEYS.dismissedAnn, JSON.stringify(list.slice(-30)));
    }
  }

  function renderAnnouncements(items) {
    const wrap = document.getElementById('firebaseAnnWrap');
    if (!wrap) return;

    if (!items || items.length === 0) {
      wrap.style.display = 'none';
      wrap.innerHTML = '';
      return;
    }

    wrap.style.display = 'block';
    wrap.innerHTML = `
      <div class="fb-ann-list">
        ${items.map(item => {
          const type = item.type === 'warn' ? 'warn' : (item.type === 'update' ? 'update' : 'info');
          const icon = type === 'update' ? '🚀' : (type === 'warn' ? '⚠️' : '📢');
          const id = String(item.id || `${item.title}_${item.body}`).slice(0, 60);
          const link = String(item.link || '').trim();
          const safeLink = /^https?:\/\//i.test(link) ? link : '';
          const linkLabel = String(item.linkLabel || item.link_label || (type === 'update' ? 'تحميل التحديث' : 'فتح الرابط')).trim();
          return `
            <div class="fb-ann-card type-${type}" role="region" aria-label="إشعار من التطبيق">
              <div class="fb-ann-top">
                <div class="fb-ann-head">
                  <div class="fb-ann-icon" aria-hidden="true">${icon}</div>
                  <div class="fb-ann-title">${ST.escapeHTML(item.title || 'إشعار جديد')}</div>
                </div>
                <button type="button" class="modal-close-btn" data-dismiss-ann="${ST.escapeHTML(id)}" aria-label="إغلاق الإشعار">✕</button>
              </div>
              ${item.body ? `<div class="fb-ann-body">${ST.escapeHTML(item.body)}</div>` : ''}
              ${safeLink ? `<a href="${ST.escapeHTML(safeLink)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary fb-ann-link">${ST.escapeHTML(linkLabel)}</a>` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;

    wrap.querySelectorAll('[data-dismiss-ann]').forEach(btn => {
      btn.addEventListener('click', () => {
        dismissAnnouncement(btn.dataset.dismissAnn);
        const remaining = items.filter(it => {
          const id = String(it.id || `${it.title}_${it.body}`).slice(0, 60);
          return id !== btn.dataset.dismissAnn;
        });
        renderAnnouncements(remaining);
      });
    });
  }

  function fetchAnnouncements() {
    if (!isApiConfigured() || typeof fetch !== 'function') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const url = `${API_BASE}/api/announcements?appId=${encodeURIComponent(CFG.APP_ID)}&version=${encodeURIComponent(CFG.VERSION)}`;
    fetch(url, { cache: 'no-store' })
      .then(res => (res && res.ok ? res.json() : null))
      .then(data => {
        if (!data || !Array.isArray(data.items)) return;
        const dismissed = getDismissedIds();
        const eligible = data.items.filter(item => {
          if (!item || typeof item !== 'object') return false;
          const id = String(item.id || `${item.title}_${item.body}`).slice(0, 60);
          return !dismissed.includes(id);
        });
        renderAnnouncements(eligible);
      })
      .catch(() => {
        // Offline or network blocked: fail silently
      });
  }

  // --- UI Renderers (Greeting + Cloud Status Bar + Modals) ---
  function renderGreetingLabel() {
    const labelEl = document.getElementById('dailyQuoteLabel');
    const editBtn = document.getElementById('editNicknameBtn');
    const nick = getNickname();
    if (labelEl) {
      labelEl.textContent = nick ? `همّة اليوم يا ${nick}` : 'همّة اليوم';
    }
    if (editBtn) {
      editBtn.textContent = nick ? 'تغيير الاسم ✎' : '+ اسمك';
    }
  }

  function formatLastSyncShort() {
    const iso = safeGet(KEYS.lastSync);
    if (!iso) return 'محفوظ محلياً';
    try {
      const d = new Date(iso);
      return `آخر مزامنة ${ST.pad2(d.getHours())}:${ST.pad2(d.getMinutes())}`;
    } catch (e) {
      return 'متزامن سحابياً';
    }
  }

  function renderCloudBar() {
    const bar = document.getElementById('cloudAccountBar');
    if (!bar) return;

    const linked = isLoggedIn();
    const phoneDisp = formatPhoneDisplay(getLinkedPhone());
    const offline = (typeof navigator !== 'undefined' && navigator.onLine === false);

    let dotCls = 'idle';
    let statusTxt = '';
    if (currentSyncStatus === 'syncing') {
      dotCls = 'syncing';
      statusTxt = 'جاري المزامنة السحابية...';
    } else if (offline || currentSyncStatus === 'offline') {
      dotCls = 'offline';
      statusTxt = 'محفوظ محلياً • سيتزامن عند توفر الإنترنت';
    } else if (currentSyncStatus === 'pending' || safeGet(KEYS.dirty) === '1') {
      dotCls = 'pending';
      statusTxt = 'بانتظار المزامنة السحابية';
    } else if (linked) {
      dotCls = 'synced';
      statusTxt = `محفوظ سحابياً و محلياً • ${formatLastSyncShort()}`;
    } else {
      dotCls = 'idle';
      statusTxt = 'احفظ دراستك وساعاتك سحابياً برقم هاتفك';
    }

    bar.className = 'cloud-bar' + (linked ? ' is-linked' : '');
    bar.innerHTML = `
      <div class="cloud-left">
        <div class="cloud-icon" aria-hidden="true">${linked ? '☁️' : '🔐'}</div>
        <div class="cloud-info">
          <span class="cloud-main">
            <span class="cloud-dot ${dotCls}" aria-hidden="true"></span>
            ${linked ? `الحساب السحابي (<span class="phone-ltr">${ST.escapeHTML(phoneDisp)}</span>)` : 'الحفظ السحابي غير مربوط بعد'}
          </span>
          <span class="cloud-sub">${ST.escapeHTML(statusTxt)}</span>
        </div>
      </div>
      <div class="cloud-right">
        ${linked ? `<button type="button" class="cloud-action-btn" id="cloudQuickSyncBtn" title="مزامنة الآن">↻</button>` : ''}
        <button type="button" class="cloud-action-btn ${linked ? '' : 'primary'}" id="openCloudAuthBtn">
          ${linked ? 'الحساب' : 'ربط برقمك'}
        </button>
      </div>
    `;

    const openBtn = document.getElementById('openCloudAuthBtn');
    if (openBtn) openBtn.addEventListener('click', openCloudAuthModal);

    const quickSyncBtn = document.getElementById('cloudQuickSyncBtn');
    if (quickSyncBtn) quickSyncBtn.addEventListener('click', () => syncNow({ manual: true, forceBackup: true }));
  }

  function openWelcomeModal(isEdit) {
    const modal = document.getElementById('welcomeNameModal');
    const titleEl = document.getElementById('welcomeNameTitle');
    const inp = document.getElementById('welcomeNameInput');
    const skipBtn = document.getElementById('skipWelcomeNameBtn');
    const saveBtn = document.getElementById('saveWelcomeNameBtn');
    if (!modal || !inp) return;

    if (titleEl) {
      titleEl.textContent = isEdit ? 'تعديل اسمك داخل التطبيق' : `أهلاً بك في ${CFG.APP_NAME}!`;
    }
    if (saveBtn) saveBtn.textContent = isEdit ? 'حفظ الاسم ✓' : 'حفظ والبدء ✨';
    if (skipBtn) skipBtn.textContent = isEdit ? 'إلغاء' : 'تخطي الآن';

    inp.value = getNickname();
    modal.classList.add('open');
  }

  function closeWelcomeModal() {
    const modal = document.getElementById('welcomeNameModal');
    if (modal) modal.classList.remove('open');
  }

  function openCloudAuthModal() {
    const modal = document.getElementById('cloudAuthModal');
    const formWrap = document.getElementById('cloudAuthFormWrap');
    const linkedWrap = document.getElementById('cloudLinkedInfoWrap');
    const errBox = document.getElementById('cloudAuthError');
    if (!modal) return;

    if (errBox) { errBox.style.display = 'none'; errBox.textContent = ''; }

    if (isLoggedIn()) {
      if (formWrap) formWrap.style.display = 'none';
      if (linkedWrap) linkedWrap.style.display = 'flex';
      const phoneEl = document.getElementById('cloudLinkedPhoneText');
      const syncEl = document.getElementById('cloudLinkedSyncText');
      if (phoneEl) phoneEl.textContent = formatPhoneDisplay(getLinkedPhone());
      if (syncEl) syncEl.textContent = formatLastSyncShort();
    } else {
      if (formWrap) formWrap.style.display = 'flex';
      if (linkedWrap) linkedWrap.style.display = 'none';
      const nickInp = document.getElementById('cloudNickInput');
      const pinInp = document.getElementById('cloudPinInput');
      if (nickInp) nickInp.value = getNickname();
      if (pinInp) pinInp.value = '';
    }
    modal.classList.add('open');
  }

  function closeCloudAuthModal() {
    const modal = document.getElementById('cloudAuthModal');
    if (modal) modal.classList.remove('open');
  }

  function bindModals() {
    // Welcome modal
    const saveBtn = document.getElementById('saveWelcomeNameBtn');
    const skipBtn = document.getElementById('skipWelcomeNameBtn');
    const closeBtn = document.getElementById('closeWelcomeNameBtn');
    const editBtn = document.getElementById('editNicknameBtn');
    const welcomeCloudBtn = document.getElementById('welcomeOpenCloudBtn');
    const inp = document.getElementById('welcomeNameInput');

    function handleSaveNick() {
      const val = inp ? inp.value.trim() : '';
      setNickname(val);
      closeWelcomeModal();
      if (val && UI && typeof UI.showToast === 'function') {
        UI.showToast('info', `أهلاً بك يا ${val}! بالتوفيق في دراستك ✨`);
      }
    }

    function handleSkipNick() {
      if (!safeGet(KEYS.welcomed)) {
        safeSet(KEYS.welcomed, '1');
        scheduleSync(300);
      }
      closeWelcomeModal();
    }

    if (saveBtn) saveBtn.addEventListener('click', handleSaveNick);
    if (skipBtn) skipBtn.addEventListener('click', handleSkipNick);
    if (closeBtn) closeBtn.addEventListener('click', handleSkipNick);
    if (editBtn) editBtn.addEventListener('click', () => openWelcomeModal(true));
    if (welcomeCloudBtn) {
      welcomeCloudBtn.addEventListener('click', () => {
        const val = inp ? inp.value.trim() : '';
        if (val) setNickname(val, true);
        closeWelcomeModal();
        openCloudAuthModal();
      });
    }
    if (inp) {
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleSaveNick(); });
    }

    // Cloud Auth Modal
    const closeCloudBtn = document.getElementById('closeCloudAuthBtn');
    const submitCloudBtn = document.getElementById('submitCloudAuthBtn');
    const togglePinBtn = document.getElementById('toggleCloudPinBtn');
    const pinInp = document.getElementById('cloudPinInput');
    const phoneInp = document.getElementById('cloudPhoneInput');
    const nickInp = document.getElementById('cloudNickInput');
    const errBox = document.getElementById('cloudAuthError');
    const syncNowModalBtn = document.getElementById('cloudModalSyncNowBtn');
    const logoutBtn = document.getElementById('cloudLogoutBtn');
    const utilCloudSyncBtn = document.getElementById('utilCloudSyncBtn');

    if (closeCloudBtn) closeCloudBtn.addEventListener('click', closeCloudAuthModal);

    if (togglePinBtn && pinInp) {
      togglePinBtn.addEventListener('click', () => {
        const isPass = pinInp.type === 'password';
        pinInp.type = isPass ? 'text' : 'password';
        togglePinBtn.textContent = isPass ? 'إخفاء' : 'إظهار';
      });
    }

    function handleCloudSubmit() {
      if (!submitCloudBtn) return;
      if (errBox) { errBox.style.display = 'none'; errBox.textContent = ''; }
      const origText = submitCloudBtn.textContent;
      submitCloudBtn.disabled = true;
      submitCloudBtn.textContent = 'جاري التحقق والحفظ...';

      submitPhoneAuth(
        phoneInp ? phoneInp.value : '',
        pinInp ? pinInp.value : '',
        nickInp ? nickInp.value : ''
      ).then(res => {
        submitCloudBtn.disabled = false;
        submitCloudBtn.textContent = origText;

        if (!res.ok) {
          if (errBox) {
            errBox.textContent = res.error;
            errBox.style.display = 'block';
          }
          return;
        }

        closeCloudAuthModal();
        if (UI) {
          if (res.mode === 'logged_in' && res.restoredDays > 0) {
            UI.showToast('info', `مرحباً بعودتك! تمت استعادة ${res.restoredDays} يوم و ${res.restoredGoals} هدف من السحابة ☁️✓`);
          } else if (res.mode === 'logged_in') {
            UI.showToast('info', 'تم تسجيل الدخول وربط حسابك السحابي بنجاح ☁️✓');
          } else {
            UI.showToast('info', 'تم إنشاء حسابك السحابي وحفظ بياناتك بنجاح ☁️✓');
          }
        }
      });
    }

    if (submitCloudBtn) submitCloudBtn.addEventListener('click', handleCloudSubmit);
    if (pinInp) {
      pinInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleCloudSubmit(); });
    }

    if (syncNowModalBtn) {
      syncNowModalBtn.addEventListener('click', () => {
        syncNow({ manual: true, forceBackup: true }).then(() => {
          const syncEl = document.getElementById('cloudLinkedSyncText');
          if (syncEl) syncEl.textContent = formatLastSyncShort();
        });
      });
    }

    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        closeCloudAuthModal();
        if (UI && typeof UI.openConfirmModal === 'function') {
          UI.openConfirmModal(
            'تسجيل الخروج من الحساب السحابي',
            'ستبقى بياناتك محفوظة محلياً على هذا الهاتف وفي السحابة بحسابك، ويمكنك الدخول مجدداً في أي وقت برقمك والرمز السري.',
            logoutCloud
          );
        } else {
          logoutCloud();
        }
      });
    }

    if (utilCloudSyncBtn) {
      utilCloudSyncBtn.addEventListener('click', () => {
        if (isLoggedIn()) syncNow({ manual: true, forceBackup: true });
        else openCloudAuthModal();
      });
    }
  }

  function init() {
    migrateLegacyKeys();
    getOrCreateDeviceId();
    renderGreetingLabel();
    renderCloudBar();
    bindModals();

    // Auto-sync on every local data modification (debounced)
    window.addEventListener('studydata:changed', () => {
      markDirty();
      scheduleSync(2800);
    });

    // Retry immediately when connection comes back
    window.addEventListener('online', () => {
      syncNow({ forceBackup: safeGet(KEYS.dirty) === '1' });
      fetchAnnouncements();
    });

    window.addEventListener('offline', () => {
      currentSyncStatus = 'offline';
      renderCloudBar();
    });

    // Flush pending sync when app moves to background
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && safeGet(KEYS.dirty) === '1') {
        syncNow({ forceBackup: true, keepalive: true });
      }
    });

    // Welcome prompt once on first install, then silent background sync + announcements
    if (!safeGet(KEYS.welcomed)) {
      setTimeout(() => openWelcomeModal(false), 450);
    } else {
      setTimeout(() => syncNow({ forceBackup: safeGet(KEYS.dirty) === '1' }), 600);
    }
    setTimeout(fetchAnnouncements, 800);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  const api = {
    getNickname,
    setNickname,
    isLoggedIn,
    getLinkedPhone,
    syncNow,
    fetchAnnouncements,
    openWelcomeModal,
    openCloudAuthModal,
    logoutCloud
  };

  // Backward-compatible alias so ui.js works with zero modifications
  window.AppFirebase = api;
  return api;
})();

/*!
 * GeoTrainer — связь с личным кабинетом nmchv.
 * Добавляет в кабинет ученика возможность привязать логин Геотренажёра к аккаунту
 * (email) личного кабинета и синхронизировать попытки в geotrainer_attempts.
 *
 * Подключается ПОСЛЕ auth.js и cabinet.js.
 */
(function () {
  'use strict';

  const ACCOUNT_URL = 'https://auaespbjskmbmaylnevr.supabase.co';
  const ACCOUNT_KEY = 'sb_publishable_LW6x33mJYfznN5VMzO0Qlg_bMpazVVC';
  const CABINET_URL = 'https://www.login.nmchv.ru/';

  if (typeof h !== 'function' || typeof TT !== 'function' || typeof rpc !== 'function') return;

  const tr = (ru, en) => { if (en && !Object.prototype.hasOwnProperty.call(DICT, ru)) DICT[ru] = en; return TT(ru); };
  const GA = window.GTAuth || null;
  const linkKey = () => (typeof USER !== 'undefined' && USER && USER.key) ? 'gt_account_link_' + USER.key : '';

  function readLink() {
    try { const k = linkKey(); return k ? JSON.parse(localStorage.getItem(k) || 'null') : null; } catch { return null; }
  }
  function writeLink(v) {
    try { const k = linkKey(); if (k) localStorage.setItem(k, JSON.stringify(v)); } catch {}
  }

  let sbp = null;
  async function getClient() {
    if (sbp) return sbp;
    sbp = (async () => {
      const mod = await import('https://esm.sh/@supabase/supabase-js@2');
      return mod.createClient(ACCOUNT_URL, ACCOUNT_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'gt-nmchv-account-auth' }
      });
    })().catch((e) => { sbp = null; throw e; });
    return sbp;
  }

  async function syncAttempts(client, legacyName) {
    if (typeof USER === 'undefined' || !USER || !Array.isArray(USER.attempts)) return 0;
    const attempts = USER.attempts.map((a) => {
      const o = (typeof clean === 'function') ? clean(a) : { ...a };
      delete o.pend;
      o.source_id = String(o.ts || '') + ':' + String(o.id || '');
      return o;
    });
    if (!attempts.length) return 0;
    const { data, error } = await client.rpc('sync_geotrainer_attempts', {
      p_legacy_name: legacyName || (USER && USER.name) || '',
      p_attempts: attempts
    });
    if (error) throw error;
    return data || attempts.length;
  }

  async function ensureLinkRecord(client, email) {
    if (!USER) throw new Error(tr('Сначала войдите в Геотренажёр.', 'Sign in to GeoTrainer first.'));
    const { data, error } = await client.rpc('link_geotrainer_account', {
      p_email: email,
      p_legacy_key: USER.key,
      p_legacy_name: USER.name
    });
    if (error) throw error;
    const info = { email: email.toLowerCase(), legacy_key: USER.key, legacy_name: USER.name, linked_at: data?.linked_at || new Date().toISOString() };
    writeLink(info);
    return info;
  }

  function statusLine(msg, ok) {
    return h('p', { className: ok ? 'gta-ok' : 'sub', role: 'status', style: 'min-height:1.2em;margin:8px 0 0' }, msg || '');
  }

  function buildCard() {
    if (typeof USER === 'undefined' || !USER) return null;
    const wrap = h('div', { className: 'gtc-card gta-acc' }, h('h3', {}, tr('Личный кабинет nmchv', 'nmchv account')), h('p', { className: 'sub' }, tr('Проверяем связь…', 'Checking link…')));

    const paint = (...kids) => { wrap.innerHTML = ''; wrap.append(h('h3', {}, tr('Личный кабинет nmchv', 'nmchv account')), ...kids); };

    async function renderLinked(sessionEmail, info) {
      const email = sessionEmail || info?.email || '';
      const msg = statusLine('');
      const syncBtn = h('button', { className: 'btn sm' }, tr('Синхронизировать сейчас', 'Sync now'));
      const unlinkBtn = h('button', { className: 'btn ghost sm' }, tr('Выйти из аккаунта nmchv', 'Sign out of nmchv account'));
      syncBtn.addEventListener('click', async () => {
        syncBtn.disabled = true;
        try {
          const client = await getClient();
          await ensureLinkRecord(client, email);
          const n = await syncAttempts(client, USER.name);
          msg.className = 'gta-ok'; msg.textContent = tr(`Синхронизировано попыток: ${n}. Данные доступны в личном кабинете.`, `Synced attempts: ${n}. Data is available in your nmchv account.`);
        } catch (e) {
          msg.className = 'badc'; msg.textContent = (e && e.message) || tr('Не удалось синхронизировать.', 'Sync failed.');
        } finally { syncBtn.disabled = false; }
      });
      unlinkBtn.addEventListener('click', async () => {
        unlinkBtn.disabled = true;
        try { const client = await getClient(); await client.auth.signOut(); } catch {}
        paint(h('p', { className: 'sub' }, tr('Сессия аккаунта nmchv на этом устройстве завершена. Привязка сохранена в личном кабинете.', 'nmchv account session ended on this device. The link remains in your account.')), h('div', { className: 'row' }, h('button', { className: 'btn ghost sm', on: { click: () => init() } }, tr('Назад', 'Back'))));
      });
      paint(
        h('p', { className: 'sub' }, tr(`Логин «${USER.name}» связан с ${email}. Вся статистика и попытки могут храниться в личном кабинете nmchv.`, `Login “${USER.name}” is linked to ${email}. Your stats and attempts can be stored in your nmchv account.`)),
        h('div', { className: 'row' }, syncBtn, unlinkBtn, h('a', { className: 'btn ghost sm', href: CABINET_URL, target: '_blank', rel: 'noopener noreferrer' }, tr('Открыть кабинет', 'Open account'))),
        msg
      );
      // авто-синхронизация при открытии
      try { const client = await getClient(); await syncAttempts(client, USER.name); } catch {}
    }

    function renderForm(errorMessage = '') {
      const msg = statusLine(errorMessage);
      if (errorMessage) msg.className = 'badc';
      const loginBtn = h('button', { className: 'btn sm', type: 'button', 'data-nmchv-sso': '' }, tr('Войти через аккаунт nmchv', 'Sign in with nmchv account'));
      paint(
        h('p', { className: 'sub' }, tr('Войдите в единый аккаунт nmchv. После входа текущий логин Геотренажёра будет связан с ним, а попытки смогут синхронизироваться между устройствами.', 'Sign in to your nmchv account. Your current GeoTrainer login will then be linked, and attempts can sync across devices.')),
        h('div', { className: 'row' }, loginBtn, h('a', { className: 'btn ghost sm', href: CABINET_URL, target: '_blank', rel: 'noopener noreferrer' }, tr('Открыть кабинет', 'Open account'))),
        msg
      );
    }

    async function init() {
      paint(h('p', { className: 'sub' }, tr('Проверяем связь…', 'Checking link…')));
      try {
        const client = await getClient();
        const { data } = await client.auth.getSession();
        const session = data && data.session;
        const info = readLink();
        if (session && session.user && session.user.email) {
          try {
            await ensureLinkRecord(client, session.user.email.toLowerCase());
          } catch (e) {
            const message = (e && e.message) || tr('Не удалось связать аккаунт.', 'Could not link the account.');
            return renderForm(message);
          }
          return renderLinked(session.user.email.toLowerCase(), readLink() || info);
        }
        renderForm();
      } catch {
        renderForm();
      }
    }

    init();
    return wrap;
  }

  // Встраиваем карточку в кабинет ученика (в buildCabinet вызывается GA.accountBlock()).
  const wrapOriginal = GA && GA.accountBlock;
  function combinedBlock() {
    const parts = [];
    if (typeof wrapOriginal === 'function') { const p = wrapOriginal(); if (p) parts.push(p); }
    const linkCard = buildCard(); if (linkCard) parts.push(linkCard);
    if (!parts.length) return null;
    if (parts.length === 1) return parts[0];
    const frag = document.createDocumentFragment();
    parts.forEach((p) => frag.append(p));
    // cabinet appends returned node; fragment appends children - better return a wrapper
    const container = h('div', { className: 'gta-account-blocks' });
    parts.forEach((p) => container.append(p));
    return container;
  }

  if (GA) {
    GA.accountBlock = combinedBlock;
  } else {
    window.GTAuth = { accountBlock: combinedBlock };
  }

  // Синхронизация после успешной отправки попыток (если есть сессия аккаунта)
  async function autoSync() {
    if (!USER) return;
    try {
      const client = await getClient();
      const { data } = await client.auth.getSession();
      if (data && data.session && data.session.user) {
        await ensureLinkRecord(client, data.session.user.email.toLowerCase());
        await syncAttempts(client, USER.name);
      }
    } catch {}
  }
  const sync0 = window.syncUser;
  if (typeof sync0 === 'function') {
    window.syncUser = async function () {
      const res = await sync0.apply(this, arguments);
      autoSync();
      return res;
    };
  }
  const push0 = window.pushPending;
  if (typeof push0 === 'function') {
    window.pushPending = async function () {
      const res = await push0.apply(this, arguments);
      if (res) autoSync();
      return res;
    };
  }

})();

// ==UserScript==
// @name         TornTweaks
// @namespace    torn-tweaks
// @version      1.4
// @description  Small Torn add-ons you can switch on or off: a targets-list icon, a live chain countdown and a city shop purchase counter. Press and hold (or right-click) the header icon for settings.
// @match        https://www.torn.com/*
// @run-at       document-end
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// ==/UserScript==

(function () {
  'use strict';

  // ---- storage -------------------------------------------------------------
  const hasGM = typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
  function load(slot) {
    try { return (hasGM ? GM_getValue(slot, '') : localStorage.getItem(slot)) || ''; } catch (e) { return ''; }
  }
  function save(slot, value) {
    try { if (hasGM) GM_setValue(slot, value); else localStorage.setItem(slot, value); } catch (e) {}
  }

  // ---- features ------------------------------------------------------------
  // To add a feature: list it here, then check settings.<id> where the feature draws itself.
  const FEATURES = [
    { id: 'targetIcon', label: 'Targets list icon', note: 'Header icon that opens your targets list' },
    { id: 'chainTimer', label: 'Chain timer', note: 'Countdown on the targets page (needs an API key)' },
    { id: 'shopCounter', label: 'Shop counter', note: 'Daily purchases left, on shop pages (needs its own log key)' },
  ];
  const SETTINGS_SLOT = 'tt_settings';
  const settings = {};
  FEATURES.forEach((f) => { settings[f.id] = true; });
  try {
    const saved = JSON.parse(load(SETTINGS_SLOT) || '{}');
    FEATURES.forEach((f) => { if (typeof saved[f.id] === 'boolean') settings[f.id] = saved[f.id]; });
  } catch (e) {}

  // ---- API key -------------------------------------------------------------
  // Nothing to edit here. Torn PDA supplies its own key; otherwise enter one in the settings panel.
  const PDA_KEY = '###PDA-APIKEY###';
  const HAS_PDA_KEY = !!PDA_KEY && !PDA_KEY.startsWith('###');
  const KEY_SLOT = 'tt_api_key';
  const resolveKey = () => (HAS_PDA_KEY ? PDA_KEY : load(KEY_SLOT));
  let API_KEY = resolveKey();

  // ---- targets-list shortcut (global header, every page) -------------------
  // A small target icon in the header row that opens your Torn targets list.
  const TARGETS_URL = 'https://www.torn.com/page.php?sid=list&type=targets';
  const linkIcon = document.createElement('a');
  linkIcon.href = TARGETS_URL;
  const svgWrap = (shapes) =>
    '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ' +
    'style="pointer-events:none;display:block">' + shapes + '</svg>';
  const TARGET_SVG = svgWrap('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>');
  const GEAR_SVG = svgWrap('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/>' +
    '<path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>');
  function dressIcon() {
    const on = settings.targetIcon;
    const label = on ? 'My targets (hold or right-click for TornTweaks settings)' : 'TornTweaks settings';
    linkIcon.innerHTML = on ? TARGET_SVG : GEAR_SVG;
    linkIcon.title = label;
    linkIcon.setAttribute('aria-label', label);
    linkIcon.dataset.st = ''; // restyle, so the size is applied to the new drawing
  }
  dressIcon();

  // Phone layout: sits in the header row just left of the magnifying glass.
  const LINK_TOP_PX = 2;        // distance from the top of the page
  const LINK_CENTER_PCT = 44;   // horizontal centre, as a % of screen width
  const LINK_BASE =
    'z-index:2147483646;margin:0;padding:0;width:30px;height:30px;display:flex;align-items:center;' +
    'justify-content:center;background:transparent;border:0;color:#aeaeae;cursor:pointer;text-decoration:none;' +
    '-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;';
  // The header can be pushed down by banners other scripts add at the top of the page (shop counter,
  // retribution list), so measure where it actually is instead of assuming it starts at the top.
  function phoneStyle() {
    const h = document.querySelector('#header-root') || document.querySelector('.header-wrapper-top');
    let top = LINK_TOP_PX, pos = 'absolute';
    if (h) {
      const r = h.getBoundingClientRect();
      let fixed = false;
      for (let e = h; e && e !== document.documentElement; e = e.parentElement) {
        if (getComputedStyle(e).position === 'fixed') { fixed = true; break; }
      }
      pos = fixed ? 'fixed' : 'absolute';
      top = Math.round(r.top + (fixed ? 0 : window.scrollY)) + LINK_TOP_PX;
    }
    return 'position:' + pos + ';top:' + top + 'px;left:calc(' + LINK_CENTER_PCT + '% - 15px);' + LINK_BASE;
  }

  // Desktop browsers: the icon sits at the right end of the "Information" bar in the left sidebar, so it takes
  // no extra space. Pages without that bar use the header toolbar, one slot to the right of the avatar.
  // Torn PDA keeps its place in the header.
  const SIDEBAR_MIN_WIDTH = 784;  // narrower windows use the phone layout, which has no sidebar
  const SIDEBAR_INSET_PX = 6;     // space between the icon and the right end of the bar
  const DESKTOP_GAP_PX = 49;      // header fallback: space between the avatar and the icon
  const DESKTOP_ICON_PX = 24;     // header fallback: drawn size, to match the other header icons
  // With @grant set, Tampermonkey sandboxes the script, so page globals are read through unsafeWindow.
  const pageWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  const isPDA = () => !!(pageWindow.flutter_inappwebview || window.flutter_inappwebview);
  function setIconSize(px) {
    const svg = linkIcon.firstElementChild;
    if (svg.getAttribute('width') !== String(px)) { svg.setAttribute('width', px); svg.setAttribute('height', px); }
  }
  // The "Information" bar is only located, to place the icon over it; nothing is read from it or added to it.
  let infoBar = null;
  function findInfoBar() {
    if (infoBar && infoBar.isConnected) return infoBar;
    const root = document.querySelector('#sidebarroot') || document.querySelector('#sidebar');
    let el = root && [...root.querySelectorAll('h1,h2,h3,h4,h5,div,span,p')].find(
      (e) => e.children.length === 0 && e.textContent.trim() === 'Information');
    while (el && el !== root && el.getBoundingClientRect().width < 150) el = el.parentElement;
    infoBar = el || null;
    return infoBar;
  }
  function overElement(el, leftOf, topOf) {
    let fixed = false;
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      if (getComputedStyle(e).position === 'fixed') { fixed = true; break; }
    }
    return 'position:' + (fixed ? 'fixed' : 'absolute') + ';top:' + Math.round(topOf + (fixed ? 0 : window.scrollY)) +
      'px;left:' + Math.round(leftOf + (fixed ? 0 : window.scrollX)) + 'px;' + LINK_BASE;
  }
  function linkStyle() {
    setIconSize(18);
    if (!isPDA() && window.innerWidth >= SIDEBAR_MIN_WIDTH) {
      const bar = findInfoBar();
      const b = bar && bar.getBoundingClientRect();
      if (b && b.width) return overElement(bar, b.right - 30 - SIDEBAR_INSET_PX, b.top + (b.height - 30) / 2);
    }
    const av = document.querySelector('ul.toolbar li.avatar');
    if (!av) return phoneStyle();
    const r = av.getBoundingClientRect();
    const gap = isPDA() ? 4 : DESKTOP_GAP_PX;
    if (!r.width || r.right + gap + 30 > window.innerWidth - 4) return phoneStyle();
    if (!isPDA()) setIconSize(DESKTOP_ICON_PX);
    return overElement(av, r.right + gap, r.top + (r.height - 30) / 2);
  }

  function ensureLink() {
    const host = document.body || document.documentElement;
    if (!host) return;
    if (linkIcon.parentNode !== host) host.appendChild(linkIcon);
    const st = linkStyle();
    if (linkIcon.dataset.st !== st) { linkIcon.style.cssText = st; linkIcon.dataset.st = st; }
  }
  ensureLink();
  document.addEventListener('DOMContentLoaded', ensureLink);
  window.addEventListener('load', ensureLink);
  window.addEventListener('resize', ensureLink);
  setInterval(ensureLink, 2000);

  // ---- chain timer on the targets page -------------------------------------
  // Shows how long your chain has left while you pick targets. On the phone layout Torn only shows the
  // chain time in a tap-tooltip, so the time comes from the API (user bars, chain part): one lookup every
  // CHAIN_POLL_MS, with the countdown ticking locally in between.
  const CHAIN_WARN_SECONDS = 60; // the timer turns red below this
  const CHAIN_POLL_MS = 6000;    // how often the API is asked
  const CHAIN_TOUCH_MS = 4000;   // a tap refreshes right away if the last lookup is older than this
  let chainDeadline = null;      // when the chain runs out (ms since 1970); null = no running chain
  let chainValue = '';           // e.g. "159/250"
  let chainState = 'loading';    // loading | ok | error
  let chainLastFetch = 0, chainFetching = false;
  const chainBox = document.createElement('div');
  chainBox.setAttribute('data-chain-timer', '1');
  chainBox.style.cssText =
    'position:fixed;bottom:14px;left:10px;z-index:2147483646;padding:6px 12px;' +
    'border-radius:14px;background:#1a1a1a;border:1px solid #555;font:bold 14px sans-serif;color:#fff;' +
    'white-space:nowrap;pointer-events:none;';
  function setChainKey(key) {
    save(KEY_SLOT, key);
    API_KEY = resolveKey();
    chainDeadline = null;
    chainValue = '';
    chainState = 'loading';
    chainLastFetch = 0;
    ensureChain();
  }
  // Opens Torn's "add new key" form pre-filled for the chain timer (user > bars).
  const CHAIN_KEY_URL = 'https://www.torn.com/preferences.php#tab=api?step=addNewKey&user=bars&title=TornTweaks';

  // ---- settings panel ------------------------------------------------------
  let panel = null;
  function closePanel() { if (panel) { panel.remove(); panel = null; } }
  function makeEl(tag, css, text) {
    const e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text) e.textContent = text;
    return e;
  }
  // One API key field: paste and Save, or Remove. A saved key is never shown back.
  function keyField(o) {
    const wrap = makeEl('div', 'margin-top:12px;border-top:1px solid #444;padding-top:10px;');
    wrap.appendChild(makeEl('div', 'font-weight:bold;', o.label));
    const state = makeEl('div', 'color:#999;font-size:12px;');
    wrap.appendChild(state);
    const show = (message) => { state.textContent = message || (o.hasKey() ? 'A key is saved' : 'No key saved'); };
    if (o.fixed) { show(o.fixed); return wrap; }
    const link = makeEl('a', 'display:inline-block;margin:4px 0;color:#8cf;font-size:12px;', 'Create this key on Torn');
    link.href = o.url;
    wrap.appendChild(link);
    const input = makeEl('input', 'display:block;width:100%;box-sizing:border-box;margin:2px 0;padding:6px 8px;background:#111;' +
      'color:#eee;border:1px solid #777;border-radius:6px;font:13px monospace;');
    input.type = 'password';
    input.id = o.id;
    input.placeholder = 'Paste the 16-character key';
    input.autocomplete = 'new-password'; // keeps the browser from filling in a site password
    input.spellcheck = false;
    wrap.appendChild(input);
    const submit = () => {
      const key = input.value.trim();
      if (!/^[A-Za-z0-9]{16}$/.test(key)) { show('That does not look like a Torn API key. Nothing was changed.'); return; }
      o.set(key);
      input.value = '';
      show('Key saved');
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    const saveKeyButton = makeEl('button', BUTTON_CSS, 'Save key');
    saveKeyButton.type = 'button';
    saveKeyButton.addEventListener('click', submit);
    const remove = makeEl('button', BUTTON_CSS, 'Remove key');
    remove.type = 'button';
    remove.addEventListener('click', () => { o.set(''); input.value = ''; show('Key removed'); });
    wrap.appendChild(saveKeyButton);
    wrap.appendChild(remove);
    show();
    return wrap;
  }
  const BUTTON_CSS = 'padding:6px 12px;margin:6px 8px 0 0;border-radius:6px;border:1px solid #666;' +
    'background:#333;color:#eee;cursor:pointer;';
  function openPanel() {
    closePanel();
    panel = makeEl('div', 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.6);display:flex;' +
      'align-items:center;justify-content:center;');
    panel.setAttribute('data-tt-panel', '1');
    panel.addEventListener('click', (e) => { if (e.target === panel) closePanel(); });
    const box = makeEl('div', 'width:min(320px,90vw);max-height:85vh;overflow:auto;box-sizing:border-box;padding:16px;' +
      'border-radius:10px;background:#222;border:1px solid #555;color:#eee;font:14px sans-serif;text-align:left;');
    box.appendChild(makeEl('div', 'font-weight:bold;font-size:16px;margin-bottom:8px;', 'TornTweaks settings'));
    FEATURES.forEach((f) => {
      const row = makeEl('label', 'display:flex;gap:10px;align-items:flex-start;padding:8px 0;cursor:pointer;');
      const tick = makeEl('input', 'width:18px;height:18px;margin:0;flex:none;appearance:auto;-webkit-appearance:checkbox;');
      tick.type = 'checkbox';
      tick.id = 'tt-' + f.id;
      tick.checked = settings[f.id];
      tick.addEventListener('change', () => {
        settings[f.id] = tick.checked;
        save(SETTINGS_SLOT, JSON.stringify(settings));
        dressIcon();
        ensureLink();
        chainLastFetch = 0;
        ensureChain();
        shopCounter.sync();
      });
      const words = makeEl('span');
      words.appendChild(makeEl('div', '', f.label));
      words.appendChild(makeEl('div', 'color:#999;font-size:12px;', f.note));
      row.appendChild(tick);
      row.appendChild(words);
      box.appendChild(row);
    });
    box.appendChild(keyField({
      id: 'tt-chain-key', label: 'Chain timer API key', url: CHAIN_KEY_URL,
      fixed: HAS_PDA_KEY ? 'Supplied by Torn PDA' : '',
      hasKey: () => !!API_KEY, set: setChainKey,
    }));
    box.appendChild(keyField({
      id: 'tt-shop-key', label: 'Shop counter API key (log access)', url: shopCounter.keyUrl,
      hasKey: shopCounter.hasKey, set: shopCounter.setKey,
    }));
    const done = makeEl('button', BUTTON_CSS, 'Close');
    done.type = 'button';
    done.addEventListener('click', closePanel);
    box.appendChild(done);
    panel.appendChild(box);
    (document.body || document.documentElement).appendChild(panel);
  }

  // Header icon: a normal tap opens the targets list. Press and hold, or right-click, opens settings.
  // With the targets icon switched off it shows a gear, and a normal tap opens settings.
  const HOLD_MS = 600;
  let pressedAt = 0, openedAt = 0;
  function openOnce() {
    if (Date.now() - openedAt < 1000) return; // one long press can fire both events below
    openPanel();
    openedAt = Date.now();
  }
  linkIcon.addEventListener('pointerdown', () => { pressedAt = Date.now(); });
  linkIcon.addEventListener('contextmenu', (e) => { e.preventDefault(); pressedAt = 0; openOnce(); });
  linkIcon.addEventListener('click', (e) => {
    const held = pressedAt && Date.now() - pressedAt >= HOLD_MS;
    pressedAt = 0;
    if (held || !settings.targetIcon) { e.preventDefault(); openOnce(); return; }
    if (Date.now() - openedAt < 1000) e.preventDefault();
  });
  function onTargetsPage() {
    return location.pathname.includes('page.php') && /[?&]sid=list/.test(location.search) && /[?&]type=targets/.test(location.search);
  }
  async function fetchChain() {
    if (chainFetching || !API_KEY || !settings.chainTimer) return;
    chainFetching = true;
    chainLastFetch = Date.now();
    const usedKey = API_KEY;
    try {
      // The API serves identical requests from a 30 second cache, so a changing `timestamp` makes each lookup fresh.
      const r = await fetch('https://api.torn.com/user/?selections=bars&key=' + usedKey + '&timestamp=' + Math.floor(Date.now() / 1000));
      const j = await r.json();
      const c = j && !j.error && (j.chain || (j.bars && j.bars.chain));
      if (usedKey !== API_KEY) {
        chainLastFetch = 0; // the key changed while waiting, so ask again
      } else if (!c) {
        chainState = 'error';
      } else {
        let left = +c.timeout || 0;
        if (!left && c.end) left = (+c.end) - Date.now() / 1000;
        chainDeadline = left > 0 ? Date.now() + left * 1000 : null;
        chainValue = chainDeadline && +c.current > 0 ? c.current + (+c.max > 0 ? '/' + c.max : '') : '';
        chainState = 'ok';
      }
    } catch (e) {
      chainState = 'error';
    }
    chainFetching = false;
  }
  function ensureChain() {
    if (!settings.chainTimer || !onTargetsPage()) { if (chainBox.parentNode) chainBox.remove(); return; }
    const host = document.body || document.documentElement;
    if (!host) return;
    if (chainBox.parentNode !== host) host.appendChild(chainBox);
    if (API_KEY && !chainFetching && Date.now() - chainLastFetch >= CHAIN_POLL_MS) fetchChain();
    const left = chainDeadline === null ? 0 : Math.ceil((chainDeadline - Date.now()) / 1000);
    let text, color = '#fff';
    if (!API_KEY) { text = 'Chain: no API key (right-click or hold the header icon)'; color = '#fc6'; }
    else if (left > 0) {
      const p2 = (n) => String(n).padStart(2, '0');
      text = 'Chain ' + (chainValue ? chainValue + ' · ' : '') + Math.floor(left / 60) + ':' + p2(left % 60);
      if (left < CHAIN_WARN_SECONDS) color = '#ff5b5b';
    }
    else if (chainState === 'loading') { text = 'Chain: …'; color = '#999'; }
    else if (chainState === 'error') { text = 'Chain: API error (right-click or hold the header icon)'; color = '#fc6'; }
    else { text = 'Chain: none'; color = '#999'; }
    if (chainBox.textContent !== text) chainBox.textContent = text;
    chainBox.style.color = color;
  }
  ensureChain();
  document.addEventListener('DOMContentLoaded', ensureChain);
  window.addEventListener('load', ensureChain);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { chainLastFetch = 0; ensureChain(); } });
  // Looking at the page again is when an out-of-date timer matters (e.g. someone just extended the chain), so a
  // tap or scroll asks for fresh data on the next tick.
  document.addEventListener('touchstart', () => { if (Date.now() - chainLastFetch > CHAIN_TOUCH_MS) chainLastFetch = 0; }, { passive: true });
  setInterval(ensureChain, 1000);

  // ---- shop counter ---------------------------------------------------------
  // On city shop pages, counts today's purchases from your Torn log (official API).
  const shopCounter = (function () {
    // ---- settings ----------------------------------------------------------
    const DAILY_CAP = 100;                          // city shop items allowed per Torn day
    const SHOP_PATH_RE = /\/(shops|bigalgunshop)\.php/i; // pages where the counter shows
    // Verified against a real log: city shop purchases are log type 4200 ("Item shop buy", category Shops).
    // Used whenever the key isn't allowed to list log types (a Shops-only custom key can't).
    const FALLBACK_TYPE_IDS = ['4200'];
    // Which log entries count as city shop purchases (matched on the log type's title).
    const SHOP_TITLE_RE = /shop|store|pharmacy|big al|bits ?'?n'? ?bobs|cyber ?force|docks|jewel|pawn|print works|super ?store|sweet|clothes|recycling/i;
    const BUY_RE = /bought|buy|purchas/i;
    const EXCLUDE_RE = /abroad|travel|foreign|overseas|market|bazaar|auction|sell|sold/i;
    const MIN_REFRESH_MS = 3000;                    // never hit the API more often than this
    const POLL_MS = 30000;                          // background refresh while the page is open

    // ---- API key -----------------------------------------------------------
    // Reading the log needs more access than a limited key gives, so the counter has its own key,
    // separate from the chain timer's. It asks once on a shop page and remembers it on this device.
    const KEY_SLOT = 'tt_log_key';
    // Opens Torn's "add new key" form with the right settings already filled in:
    // user > log, limited to the Shops log category (id 86), titled "ShopsKey".
    const KEY_URL = 'https://www.torn.com/preferences.php#tab=api?step=addNewKey&user=log&logIds=86&title=ShopsKey';
    let API_KEY = '';
    API_KEY = load(KEY_SLOT);
    function ensureKey() { return !!API_KEY; }
    function saveKey(k) {
      k = (k || '').trim();
      if (!k) return false;
      API_KEY = k;
      save(KEY_SLOT, API_KEY);
      return true;
    }

    // ---- time --------------------------------------------------------------
    // Torn's day starts at midnight Torn City Time, which is UTC.
    const nowSec = () => Math.floor(Date.now() / 1000);
    function resetTs(now) {
      const d = new Date(now * 1000);
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000;
    }
    function untilReset(now) {
      const s = resetTs(now) + 86400 - now;
      return Math.floor(s / 3600) + 'h ' + Math.floor((s % 3600) / 60) + 'm';
    }
    function tct(ts) {
      const d = new Date(ts * 1000);
      const p = (n) => String(n).padStart(2, '0');
      return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ' TCT';
    }

    // ---- API ---------------------------------------------------------------
    async function api(path, params) {
      const q = new URLSearchParams(Object.assign({}, params, { key: API_KEY }));
      const r = await fetch('https://api.torn.com/v2/' + path + '?' + q.toString());
      const j = await r.json();
      if (j && j.error) {
        const err = new Error(j.error.error || 'API error');
        err.code = j.error.code;
        throw err;
      }
      return j;
    }

    function isShopTitle(title) {
      return SHOP_TITLE_RE.test(title) && BUY_RE.test(title) && !EXCLUDE_RE.test(title);
    }

    // Ask Torn which log types exist (v2: { logtypes: [ {id, title} ] }) and keep
    // the ones that look like city shop purchases.
    let shopTypes = null; // { id: title } or null if none matched / lookup failed
    let allTypeCount = 0;
    let typesTried = false;   // a log-only custom key may not be allowed to list log types; don't keep retrying
    let learnedIds = [];      // shop log type ids learned from entries when the type list isn't available
    async function loadTypes() {
      if (shopTypes || typesTried) return shopTypes;
      typesTried = true;
      try {
        const j = await api('torn/logtypes', {});
        const list = Array.isArray(j.logtypes) ? j.logtypes : [];
        allTypeCount = list.length;
        const found = {};
        list.forEach((t) => { if (t && t.title && isShopTitle(t.title)) found[t.id] = t.title; });
        // The log's own name for city shop purchases is "Item shop buy": if that type exists, use only it.
        const exact = {};
        Object.keys(found).forEach((k) => { if (/^\s*item shop buy\s*$/i.test(found[k])) exact[k] = found[k]; });
        if (Object.keys(exact).length) { Object.keys(found).forEach((k) => delete found[k]); Object.assign(found, exact); }
        shopTypes = Object.keys(found).length ? found : null;
      } catch (e) {
        if (e.code === 2) throw e; // bad key: surface it
        shopTypes = null;
      }
      return shopTypes;
    }

    // Pull today's log entries (v2: { log: [ {id, timestamp, details:{id,title,category}, data, params} ] }),
    // paging back if there are many.
    async function loadLog(from, typeIds) {
      const entries = new Map();
      let to = nowSec();
      let incomplete = false;
      for (let page = 0; page < 10; page++) {
        const params = { from: from, to: to, limit: 100, timestamp: nowSec() };
        if (typeIds && typeIds.length) params.log = typeIds.join(',');
        const j = await api('user/log', params);
        const rows = Array.isArray(j.log) ? j.log : [];
        if (!rows.length) break;
        let minTs = Infinity, added = 0;
        rows.forEach((r) => {
          const key = String(r.id);
          if (!entries.has(key)) { entries.set(key, r); added++; }
          minTs = Math.min(minTs, +r.timestamp || Infinity);
        });
        if (rows.length < 100) break;
        if (!added || !(minTs > from)) { incomplete = !added || incomplete; break; }
        to = minTs; // same-second entries are de-duplicated by id
        if (page === 9) incomplete = true;
      }
      return { list: Array.from(entries.values()), incomplete };
    }

    // How many items one log entry represents (falls back to 1 if it doesn't say).
    const entryTitle = (e) => (e && e.details && e.details.title) || e.title || '';
    const entryTypeId = (e) => (e && e.details && e.details.id != null) ? e.details.id : e.log;
    function entryQty(e) {
      const d = e && e.data ? e.data : {};
      if (Array.isArray(d.items)) {
        const s = d.items.reduce((a, i) => a + (+(i && (i.qty || i.quantity || i.amount)) || 1), 0);
        return { n: s || 1, known: true };
      }
      const keys = ['quantity', 'qty', 'amount', 'items_bought', 'item_amount', 'count'];
      for (let i = 0; i < keys.length; i++) {
        if (+d[keys[i]] > 0) return { n: +d[keys[i]], known: true };
      }
      return { n: 1, known: false };
    }

    // ---- UI ----------------------------------------------------------------
    const banner = document.createElement('div');
    banner.style.cssText =
      'display:block;margin:4px auto;padding:5px 12px;background:#333;color:#ddd;max-width:92%;' +
      'border:1px solid #777;border-radius:14px;font:13px sans-serif;text-align:center;cursor:pointer;';
    const diag = document.createElement('div');
    diag.style.cssText =
      'display:none;margin:4px auto;padding:6px 10px;background:#1a1a1a;color:#bbb;max-width:92%;' +
      'border:1px solid #444;border-radius:6px;font:11px sans-serif;line-height:1.5;';
    banner.addEventListener('click', () => {
      if (!API_KEY) { showSetup(); return; }
      diag.style.display = diag.style.display === 'none' ? 'block' : 'none';
    });
    const diagText = document.createElement('div');
    const keyBtn = document.createElement('button');
    keyBtn.textContent = 'Change API key';
    keyBtn.style.cssText =
      'margin-top:6px;padding:2px 10px;background:#333;color:#ddd;border:1px solid #777;' +
      'border-radius:10px;font:11px sans-serif;';
    keyBtn.addEventListener('click', (e) => { e.stopPropagation(); showSetup(); });
    diag.appendChild(diagText);
    diag.appendChild(keyBtn);

    // Key setup panel: a shortcut to Torn's key form (pre-filled) plus a box to paste the key into.
    const setup = document.createElement('div');
    setup.style.cssText =
      'display:none;margin:4px auto;padding:8px 12px;background:#1a1a1a;color:#ddd;max-width:92%;' +
      'border:1px solid #9d9;border-radius:6px;font:12px sans-serif;line-height:1.6;text-align:center;';
    const setupMsg = document.createElement('div');
    setupMsg.textContent = 'The shop counter needs its own API key (it reads your log).';
    const setupLink = document.createElement('a');
    setupLink.href = KEY_URL;
    setupLink.textContent = '1. Create the key on Torn (settings pre-filled)';
    setupLink.style.cssText =
      'display:inline-block;margin:6px 0;padding:4px 12px;background:#2d5a2d;color:#fff;' +
      'border:1px solid #9d9;border-radius:12px;text-decoration:none;font:12px sans-serif;';
    const setupHint = document.createElement('div');
    setupHint.style.cssText = 'font-size:11px;color:#aaa;';
    setupHint.textContent = 'On that page press Create, copy the new key, then come back to a shop page and paste it below.';
    const keyInput = document.createElement('input');
    keyInput.type = 'text';
    keyInput.placeholder = '2. Paste your key here';
    keyInput.autocomplete = 'off';
    keyInput.setAttribute('autocapitalize', 'off');
    keyInput.setAttribute('autocorrect', 'off');
    keyInput.spellcheck = false;
    keyInput.style.cssText =
      'display:block;margin:6px auto;width:80%;max-width:320px;padding:4px 8px;background:#111;color:#eee;' +
      'border:1px solid #777;border-radius:6px;font:12px monospace;box-sizing:border-box;';
    const saveBtn = document.createElement('button');
    saveBtn.textContent = 'Save key';
    saveBtn.style.cssText =
      'margin:0 4px;padding:3px 14px;background:#333;color:#ddd;border:1px solid #9d9;border-radius:10px;font:12px sans-serif;';
    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = 'Cancel';
    cancelBtn.style.cssText =
      'margin:0 4px;padding:3px 14px;background:#333;color:#ddd;border:1px solid #777;border-radius:10px;font:12px sans-serif;';
    setup.appendChild(setupMsg);
    setup.appendChild(setupLink);
    setup.appendChild(setupHint);
    setup.appendChild(keyInput);
    setup.appendChild(saveBtn);
    setup.appendChild(cancelBtn);
    function showSetup() {
      if (setup.style.display === 'block') return; // already open: don't wipe a half-pasted key
      keyInput.value = '';
      cancelBtn.style.display = API_KEY ? 'inline-block' : 'none';
      setup.style.display = 'block';
    }
    function submitKey() {
      if (!saveKey(keyInput.value)) return;
      keyInput.value = '';
      setup.style.display = 'none';
      shopTypes = null; typesTried = false; learnedIds = [];
      banner.textContent = '🛒 Checking shop purchases…';
      refresh(true);
    }
    saveBtn.addEventListener('click', (e) => { e.stopPropagation(); submitKey(); });
    cancelBtn.addEventListener('click', (e) => { e.stopPropagation(); setup.style.display = 'none'; });
    keyInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitKey(); });

    // Used by the settings window; an empty key removes the saved one.
    function setKey(k) {
      API_KEY = k;
      save(KEY_SLOT, k);
      setup.style.display = 'none';
      diag.style.display = 'none';
      shopTypes = null; typesTried = false; learnedIds = [];
      if (started) { banner.textContent = '🛒 Checking shop purchases…'; refresh(true); }
    }

    function ensureUI() {
      const host = document.body || document.documentElement;
      if (!host) return;
      if (banner.parentNode !== host || host.firstChild !== banner) host.insertBefore(banner, host.firstChild);
      if (diag.parentNode !== host) host.insertBefore(diag, banner.nextSibling);
      if (setup.parentNode !== host) host.insertBefore(setup, diag.nextSibling);
      ensureLink(); // the banner pushes the header down, so move the header icon with it
    }
    function errorText(err) {
      if (err.code === 2) return 'API key not accepted - check it';
      if (err.code === 16) return 'Key needs access to user > log (custom key with that selection, or Full)';
      if (err.code === 5) return 'Rate limited - retrying shortly';
      return 'API error: ' + err.message;
    }

    function render(res) {
      const left = DAILY_CAP - res.total;
      let colour = '#9d9';
      if (left <= 10) colour = '#fc6';
      if (left <= 0) colour = '#f88';
      banner.style.borderColor = colour;
      banner.textContent = left > 0
        ? '🛒 Shop items today: ' + res.total + ' / ' + DAILY_CAP + ' · ' + left + ' left'
        : '🛒 Shop limit reached: ' + res.total + ' / ' + DAILY_CAP;

      const now = nowSec();
      const lines = [
        'Daily reset: 00:00 TCT (in ' + untilReset(now) + ')',
        'Matching log types: ' + (res.typeTitles.length ? res.typeTitles.length + ' types: ' + res.typeTitles.join(' | ') : 'type list not available to this key - using log type ' + FALLBACK_TYPE_IDS.join(', ') + ' ("Item shop buy")'),
        'Entries today: ' + res.count + ' · items counted: ' + res.total,
      ];
      if (res.unknownQty) lines.push(res.unknownQty + ' entr' + (res.unknownQty === 1 ? 'y' : 'ies') + " didn't state a quantity, counted as 1 each");
      if (res.incomplete) lines.push('Warning: more log entries than could be read - the count may be low');
      res.recent.forEach((e) => lines.push('• ' + tct(e.timestamp) + ' ' + (entryTitle(e) || ('log ' + entryTypeId(e)))));
      if (res.recent[0]) {
        let sample = '';
        try { sample = JSON.stringify(res.recent[0].data); } catch (x) {}
        lines.push('Sample entry data: ' + (sample || '{}').slice(0, 220));
      }
      if (!res.typeTitles.length && allTypeCount) lines.push('(' + allTypeCount + ' log types checked)');
      diagText.textContent = '';
      lines.forEach((l) => { const d = document.createElement('div'); d.textContent = l; diagText.appendChild(d); });
    }

    // Ask Torn what this key is allowed to do and show it in the details panel.
    let infoShown = false;
    async function showKeyInfo() {
      if (infoShown) return;
      infoShown = true;
      const d = document.createElement('div');
      d.textContent = 'Checking what this key can do…';
      diagText.appendChild(d);
      try {
        const j = await api('key/info', {});
        let t = JSON.stringify(j);
        if (API_KEY) t = t.split(API_KEY).join('(key hidden)');
        d.textContent = 'Key info: ' + t.slice(0, 700);
      } catch (e) {
        d.textContent = 'Key info unavailable: ' + e.message + (e.code != null ? ' (code ' + e.code + ')' : '');
      }
      setTimeout(() => { infoShown = false; }, 60000);
    }

    // ---- refresh -----------------------------------------------------------
    let busy = false, lastRun = 0, last = null;
    async function refresh(force) {
      if (!settings.shopCounter || busy || (!force && Date.now() - lastRun < MIN_REFRESH_MS)) return;
      if (!ensureKey()) { banner.textContent = '🛒 Add an API key to count shop items (tap here)'; showSetup(); return; }
      busy = true; lastRun = Date.now();
      try {
        const types = await loadTypes();
        const from = resetTs(nowSec());
        // Always ask for specific log types: a Shops-only key is refused if it asks for the whole log.
        const ids = types ? Object.keys(types) : (learnedIds.length ? learnedIds : FALLBACK_TYPE_IDS);
        const log = await loadLog(from, ids);
        const mine = log.list.filter((e) => {
          if ((+e.timestamp || 0) < from) return false;
          if (types) return Object.prototype.hasOwnProperty.call(types, String(entryTypeId(e)));
          return isShopTitle(entryTitle(e));
        });
        if (!types) mine.forEach((e) => { const id = String(entryTypeId(e)); if (learnedIds.indexOf(id) < 0) learnedIds.push(id); });
        let total = 0, unknownQty = 0;
        mine.forEach((e) => { const q = entryQty(e); total += q.n; if (!q.known) unknownQty++; });
        mine.sort((a, b) => b.timestamp - a.timestamp);
        last = {
          total, unknownQty, count: mine.length, incomplete: log.incomplete,
          typeTitles: types ? Object.keys(types).map((k) => types[k]) : [],
          viaTitles: !types,
          recent: mine.slice(0, 3),
        };
        render(last);
      } catch (err) {
        banner.textContent = '🛒 ' + errorText(err);
        diagText.textContent = 'Details: ' + err.message + (err.code != null ? ' (code ' + err.code + ')' : '');
        if (err.code === 2 || err.code === 16) diag.style.display = 'block'; // show the Change API key button
        if (err.code === 16) showKeyInfo();
      }
      busy = false;
    }

    // The counter only runs on shop pages: recognised by address, or by the
    // "Buy items" heading that every shop page has.
    function isShopPage() {
      if (SHOP_PATH_RE.test(location.pathname)) return true;
      // Fallback for shop pages at other addresses: an element whose whole text is
      // "Buy items" (not just text that mentions it, like a profile bio would).
      if (/profiles\.php|forums\.php|messages\.php|factions\.php/i.test(location.pathname)) return false;
      return [...document.querySelectorAll('h1,h2,h3,h4,h5,div,span,a')].some(
        (el) => el.children.length === 0 && el.textContent.trim().toLowerCase() === 'buy items'
      );
    }

    // Runs the counter while it is switched on and you are on a shop page; removes it when switched off.
    let started = false, uiTimer = null, pollTimer = null, waitTimer = null;
    // After any tap (e.g. Buy), re-check shortly: the log updates a moment after a purchase.
    const afterTap = () => {
      setTimeout(() => refresh(false), 2000);
      setTimeout(() => refresh(false), 5000);
    };
    function start() {
      if (started || !settings.shopCounter) return;
      started = true;
      ensureUI();
      uiTimer = setInterval(ensureUI, 2000);
      banner.textContent = '🛒 Checking shop purchases…';
      refresh(true);
      pollTimer = setInterval(() => { if (document.visibilityState !== 'hidden') refresh(false); }, POLL_MS);
      document.addEventListener('click', afterTap, true);
    }
    function stop() {
      started = false;
      clearInterval(uiTimer);
      clearInterval(pollTimer);
      document.removeEventListener('click', afterTap, true);
      [banner, diag, setup].forEach((el) => el.remove());
      ensureLink();
    }
    function sync() {
      clearInterval(waitTimer);
      if (!settings.shopCounter) { stop(); return; }
      if (isShopPage()) { start(); return; }
      let tries = 0;
      waitTimer = setInterval(() => {
        if (isShopPage()) { clearInterval(waitTimer); start(); }
        else if (++tries > 10) clearInterval(waitTimer);
      }, 1000);
    }
    sync();
    return { sync, setKey, keyUrl: KEY_URL, hasKey: () => !!API_KEY };
  })();
})();

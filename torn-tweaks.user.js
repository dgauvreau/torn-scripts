// ==UserScript==
// @name         TornTweaks
// @namespace    torn-tweaks
// @version      1.0
// @description  Small Torn add-ons you can switch on or off: a targets-list icon in the header and a live chain countdown. Press and hold (or right-click) the header icon for settings.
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

  // Desktop layout: in the header toolbar, one icon slot to the right of the avatar, which leaves the
  // slot next to the avatar free for other add-ons. Raise or lower DESKTOP_GAP_PX to slide the icon.
  // Torn PDA is left exactly as before.
  const DESKTOP_GAP_PX = 49;    // space between the avatar and the target icon
  const DESKTOP_ICON_PX = 24;   // drawn size, to match the other header icons
  // With @grant set, Tampermonkey sandboxes the script, so page globals are read through unsafeWindow.
  const pageWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  const isPDA = () => !!(pageWindow.flutter_inappwebview || window.flutter_inappwebview);
  function setIconSize(px) {
    const svg = linkIcon.firstElementChild;
    if (svg.getAttribute('width') !== String(px)) { svg.setAttribute('width', px); svg.setAttribute('height', px); }
  }
  function linkStyle() {
    setIconSize(18);
    const av = document.querySelector('ul.toolbar li.avatar');
    if (!av) return phoneStyle();
    const r = av.getBoundingClientRect();
    const gap = isPDA() ? 4 : DESKTOP_GAP_PX;
    if (!r.width || r.right + gap + 30 > window.innerWidth - 4) return phoneStyle();
    if (!isPDA()) setIconSize(DESKTOP_ICON_PX);
    let fixed = false;
    for (let e = av; e && e !== document.documentElement; e = e.parentElement) {
      if (getComputedStyle(e).position === 'fixed') { fixed = true; break; }
    }
    const top = Math.round(r.top + (r.height - 30) / 2) + (fixed ? 0 : window.scrollY);
    const left = Math.round(r.right + gap) + (fixed ? 0 : window.scrollX);
    return 'position:' + (fixed ? 'fixed' : 'absolute') + ';top:' + top + 'px;left:' + left + 'px;' + LINK_BASE;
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
  function askForKey() {
    const entry = prompt(
      'Torn API key for TornTweaks (16 characters).\n' +
      'Type CLEAR to remove the key you saved here.', '');
    if (entry === null) return;
    const key = entry.trim();
    if (!key) return;
    if (key.toUpperCase() === 'CLEAR') save(KEY_SLOT, '');
    else if (/^[A-Za-z0-9]{16}$/.test(key)) save(KEY_SLOT, key);
    else { alert('That does not look like a Torn API key. Nothing was changed.'); return; }
    API_KEY = resolveKey();
    chainDeadline = null;
    chainValue = '';
    chainState = 'loading';
    chainLastFetch = 0;
    ensureChain();
  }
  // ---- settings panel ------------------------------------------------------
  let panel = null;
  function closePanel() { if (panel) { panel.remove(); panel = null; } }
  function makeEl(tag, css, text) {
    const e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text) e.textContent = text;
    return e;
  }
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
      });
      const words = makeEl('span');
      words.appendChild(makeEl('div', '', f.label));
      words.appendChild(makeEl('div', 'color:#999;font-size:12px;', f.note));
      row.appendChild(tick);
      row.appendChild(words);
      box.appendChild(row);
    });
    const button = 'padding:7px 12px;margin:8px 8px 0 0;border-radius:6px;border:1px solid #666;' +
      'background:#333;color:#eee;cursor:pointer;';
    const status = () => (HAS_PDA_KEY ? 'API key: supplied by Torn PDA' : API_KEY ? 'API key: saved' : 'API key: not set');
    const keyLine = makeEl('div', 'margin-top:8px;color:#999;font-size:12px;', status());
    box.appendChild(keyLine);
    if (!HAS_PDA_KEY) {
      const keyButton = makeEl('button', button, 'Set API key');
      keyButton.type = 'button';
      keyButton.addEventListener('click', () => { askForKey(); keyLine.textContent = status(); });
      box.appendChild(keyButton);
    }
    const done = makeEl('button', button, 'Close');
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
    if (!API_KEY) { text = 'Chain: no API key (hold header icon to set one)'; color = '#fc6'; }
    else if (left > 0) {
      const p2 = (n) => String(n).padStart(2, '0');
      text = 'Chain ' + (chainValue ? chainValue + ' · ' : '') + Math.floor(left / 60) + ':' + p2(left % 60);
      if (left < CHAIN_WARN_SECONDS) color = '#ff5b5b';
    }
    else if (chainState === 'loading') { text = 'Chain: …'; color = '#999'; }
    else if (chainState === 'error') { text = 'Chain: API error (hold header icon to change key)'; color = '#fc6'; }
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
})();

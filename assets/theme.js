/* SoundCloud Neon — runtime injection (self-healing, runs on every document) */
(function () {
  'use strict';

  if (window.__SCN_BOOT__) return;
  window.__SCN_BOOT__ = true;

  var post = function (msg) {
    try { if (window.chrome && window.chrome.webview) window.chrome.webview.postMessage(msg); } catch (e) { }
  };

  function R() { return document.documentElement; }

  /* ---------- ambient layers ---------- */
  function ensureLayers() {
    var body = document.body;
    if (!body) return;

    if (!document.getElementById('scn-art-backdrop')) {
      var bg = document.createElement('div');
      bg.id = 'scn-art-backdrop';
      body.appendChild(bg);
    }
    if (!document.getElementById('scn-ambient')) {
      var amb = document.createElement('div');
      amb.id = 'scn-ambient';
      for (var k = 0; k < 3; k++) amb.appendChild(document.createElement('i'));
      body.appendChild(amb);
    }
  }

  /* ---------- mini equalizer on the player artwork ---------- */
  function ensureEq() {
    var av = document.querySelector('.playbackSoundBadge__avatar');
    if (!av || av.querySelector('.scn-eq')) return;
    var eq = document.createElement('span');
    eq.className = 'scn-eq';
    for (var i = 0; i < 4; i++) eq.appendChild(document.createElement('b'));
    av.appendChild(eq);
  }

  /* ---------- route ---------- */
  var STATIC = /^\/(discover|stream|search|upload|you|library|likes|playlists|settings|charts|pages|terms|imprint|jobs|creators|artists|pro|checkout|login|signup|logout|connect|notifications|messages|feed|insights|tracks|explore|genres|tags|popular)/i;

  function route() {
    var p = location.pathname;
    var seg = p.split('/').filter(Boolean);
    var type = 'other';
    if (p === '/' || /^\/discover/i.test(p)) type = 'home';
    else if (/^\/search/i.test(p)) type = 'search';
    else if (/^\/(you|library|likes|playlists|stream)/i.test(p)) type = 'library';
    else if (/^\/[^\/]+\/sets\//i.test(p)) type = 'playlist';
    else if (seg.length >= 2 && !STATIC.test(p)) type = 'track';
    else if (seg.length === 1 && !STATIC.test(p)) type = 'profile';
    var el = R();
    if (el && el.getAttribute('data-scn-route') !== type) el.setAttribute('data-scn-route', type);
    return type;
  }

  /* ---------- now playing ---------- */
  function bigArt(url) {
    if (!url) return '';
    return url.replace(/-(t\d+x\d+|badge|crop|large|small|mini|tiny|original)\.(jpg|jpeg|png|webp)/i, '-t500x500.$2');
  }

  function mediaArt() {
    try {
      var md = navigator.mediaSession && navigator.mediaSession.metadata;
      if (md && md.artwork && md.artwork.length) {
        for (var i = md.artwork.length - 1; i >= 0; i--) {
          if (md.artwork[i] && md.artwork[i].src) return md.artwork[i].src;
        }
      }
    } catch (e) { }
    return '';
  }

  function badge() {
    var el = document.querySelector('[class*="playbackSoundBadge"]');
    var out = { title: '', artist: '', art: '' };
    if (!el) return out;

    var t = el.querySelector('[class*="titleLink"]') || el.querySelector('a[title]');
    if (t) out.title = (t.getAttribute('title') || t.textContent || '').trim();

    var a = el.querySelector('[class*="lightLink"]');
    if (a) out.artist = (a.getAttribute('title') || a.textContent || '').trim();

    var av = el.querySelector('[class*="avatar"] span') || el.querySelector('[class*="avatar"] img');
    if (av) {
      if (av.tagName === 'IMG') out.art = av.getAttribute('src') || '';
      else {
        var m = (getComputedStyle(av).backgroundImage || '').match(/url\(["']?(.*?)["']?\)/);
        if (m && m[1]) out.art = m[1];
      }
    }
    return out;
  }

  function isPlaying() {
    try {
      if (navigator.mediaSession && navigator.mediaSession.playbackState === 'playing') return true;
      if (navigator.mediaSession && navigator.mediaSession.playbackState === 'paused') return false;
    } catch (e) { }
    var btn = document.querySelector('[class*="playControls"] [class*="play"]');
    if (btn) {
      var label = (btn.getAttribute('aria-label') || btn.getAttribute('title') || '').toLowerCase();
      if (label.indexOf('pause') >= 0 || label.indexOf('пауза') >= 0) return true;
      if (/(^|\s)(playing|isPlaying|m-playing)(\s|$)/.test(btn.className || '')) return true;
    }
    return false;
  }

  var lastSent = '';
  function updateState() {
    var type = route();
    var b = badge();
    var art = mediaArt();
    if (!art) art = b.art;
    art = bigArt(art);

    var title = b.title, artist = b.artist;

    try {
      var md = navigator.mediaSession && navigator.mediaSession.metadata;
      if (!title && md && md.title) title = md.title;
      if (!artist && md && md.artist) artist = md.artist;
    } catch (e) { }

    var el = R();
    if (!el) return;

    if (art) {
      el.style.setProperty('--scn-art', 'url("' + art + '")');
      el.classList.add('scn-has-art');
      var bd = document.getElementById('scn-art-backdrop');
      if (bd && bd.getAttribute('data-src') !== art) {
        bd.style.backgroundImage = 'url("' + art + '")';
        bd.setAttribute('data-src', art);
      }
    } else if (type !== 'track') {
      el.classList.remove('scn-has-art');
    }

    var playing = isPlaying();
    if (el) el.classList.toggle('scn-playing', playing);
    ensureEq();

    var payload = 'state|' + clean(title) + '|' + clean(artist) + '|' + (art ? '1' : '0') + '|' + (playing ? '1' : '0');
    if (payload !== lastSent) { lastSent = payload; post(payload); }
  }

  function clean(s) { return (s || '').replace(/[|\r\n\t]+/g, ' ').slice(0, 140); }

  /* ---------- scheduling / self healing ---------- */
  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; tick(); });
  }

  var observer = null, observedRoot = null;

  function ensureObserver() {
    var el = R();
    if (!el || el === observedRoot) return;
    if (observer) observer.disconnect();
    observedRoot = el;
    observer = new MutationObserver(schedule);
    observer.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'src'] });
  }

  function tick() {
    if (!document.body) return;
    try {
      var el = R();
      if (el && el.getAttribute('data-scn') !== '1') el.setAttribute('data-scn', '1');
      ensureObserver();
      ensureLayers();
      updateState();
    } catch (e) { }
  }

  tick();
  setInterval(tick, 800);
  window.addEventListener('popstate', schedule);
  window.addEventListener('hashchange', schedule);
  document.addEventListener('visibilitychange', schedule);

  /* expose for host-side re-application */
  window.__SCN_TICK__ = tick;
})();

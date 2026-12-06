/* SoundCloud Neon — runtime injection (self-healing, runs on every document) */
(function () {
  'use strict';

  if (window.__SCN_BOOT__) return;
  window.__SCN_BOOT__ = true;

  var post = function (msg) {
    try { if (window.chrome && window.chrome.webview) window.chrome.webview.postMessage(msg); } catch (e) { }
  };

  /* ============================================================
     LANGUAGE — Russian by default, English optional. Only our own
     additions (player tools, settings, home link) are translated;
     SoundCloud's page is left exactly as it ships.
     ============================================================ */
  var LANG_KEY = 'scn-lang-v1';
  var lang = 'ru';
  try { if (localStorage.getItem(LANG_KEY) === 'en') lang = 'en'; } catch (e) { }
  var STR = {
    ru: {
      home: 'Главная', homeTitle: 'На главную',
      expand: 'Плеер на весь экран', collapse: 'Свернуть плеер',
      gear: 'Эквалайзер и переходы',
      settingsTitle: 'Звук и переходы',
      settingsSub: 'Эквалайзер и плавная смена трека',
      low: 'Низкие', mid: 'Средние', high: 'Высокие',
      flat: 'Плоско', bass: 'Басы', vocal: 'Вокал', edm: 'Электро',
      crossfade: 'Плавный переход', off: 'выкл', secSuffix: ' с', db: 'дБ',
      hint: 'В конце трека звук плавно затухает, а следующий трек появляется с нарастанием. 0 — выключено.',
      reset: 'Сбросить', done: 'Готово', close: 'Закрыть', langLabel: 'Язык'
    },
    en: {
      home: 'Home', homeTitle: 'Go home',
      expand: 'Full-screen player', collapse: 'Collapse player',
      gear: 'Equalizer & transitions',
      settingsTitle: 'Sound & transitions',
      settingsSub: 'Equalizer and smooth track change',
      low: 'Bass', mid: 'Mid', high: 'Treble',
      flat: 'Flat', bass: 'Bass', vocal: 'Vocal', edm: 'EDM',
      crossfade: 'Smooth transition', off: 'off', secSuffix: ' s', db: 'dB',
      hint: 'At the end of a track the sound fades out and the next one fades in. 0 — off.',
      reset: 'Reset', done: 'Done', close: 'Close', langLabel: 'Language'
    }
  };
  function t(key) { return (STR[lang] && STR[lang][key]) || STR.ru[key] || key; }

  function applyLang() {
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) { }
    try { document.documentElement.lang = lang; } catch (e) { }
    var own = document.getElementById('scn-home-link');
    if (own) { own.title = t('homeTitle'); var sp = own.querySelector('span'); if (sp) sp.textContent = t('home'); }
    var labels = [['scn-expand', 'expand'], ['scn-gear', 'gear'], ['scn-collapse', 'collapse'], ['scn-home', 'homeTitle']];
    for (var i = 0; i < labels.length; i++) {
      var b = document.getElementById(labels[i][0]);
      if (b) { b.title = t(labels[i][1]); b.setAttribute('aria-label', t(labels[i][1])); }
    }
    if (document.getElementById('scn-settings')) rebuildSettings();
  }

  /* ============================================================
     AUDIO — 3-band equalizer + smooth end-of-track transition
     SoundCloud renders through Web Audio, so the only entry point is
     to wrap AudioContext and reroute every node that reaches the
     destination through a small filter chain. All of it is best
     effort: if the page changes shape, playback stays untouched.
     ============================================================ */
  var AUDIO_KEY = 'scn-audio-v1';
  var audioCfg = loadAudioCfg();
  var audio = { ctx: null, chain: null, fadeOut: false, fadeAt: 0, advancing: false, lastKey: '' };

  function clampDb(v) {
    v = Number(v);
    if (!isFinite(v)) return 0;
    return Math.max(-12, Math.min(12, Math.round(v)));
  }

  function loadAudioCfg() {
    var d = { bass: 0, mid: 0, treble: 0, crossfade: 0 };
    try {
      var raw = localStorage.getItem(AUDIO_KEY);
      if (raw) {
        var o = JSON.parse(raw) || {};
        d.bass = clampDb(o.bass);
        d.mid = clampDb(o.mid);
        d.treble = clampDb(o.treble);
        d.crossfade = Math.max(0, Math.min(12, Math.round(Number(o.crossfade) || 0)));
      }
    } catch (e) { }
    return d;
  }

  function saveAudioCfg() {
    try { localStorage.setItem(AUDIO_KEY, JSON.stringify(audioCfg)); } catch (e) { }
  }

  function installAudioHook() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || AC.__scnWrapped || !window.AudioNode) return;
      var proto = window.AudioNode.prototype;
      var origConnect = proto.connect;
      if (!proto.__scnConnect) {
        proto.connect = function (dest) {
          try {
            var ctx = this.context;
            if (dest && ctx && dest === ctx.destination && ctx.__scnChain && this !== ctx.__scnChain.master) {
              return origConnect.call(this, ctx.__scnChain.low);
            }
          } catch (e) { }
          return origConnect.apply(this, arguments);
        };
        proto.__scnConnect = true;
      }

      function chainFor(ctx) {
        if (!ctx) return null;
        if (ctx.__scnChain) return ctx.__scnChain;
        try {
          var low = ctx.createBiquadFilter();
          low.type = 'lowshelf';
          low.frequency.value = 120;
          var mid = ctx.createBiquadFilter();
          mid.type = 'peaking';
          mid.frequency.value = 1000;
          mid.Q.value = 0.9;
          var high = ctx.createBiquadFilter();
          high.type = 'highshelf';
          high.frequency.value = 7000;
          var limiter = ctx.createDynamicsCompressor();
          limiter.threshold.value = -1.5;
          limiter.knee.value = 0;
          limiter.ratio.value = 12;
          limiter.attack.value = 0.003;
          limiter.release.value = 0.25;
          var master = ctx.createGain();
          master.gain.value = 1;
          var analyser = null;
          low.connect(mid);
          mid.connect(high);
          high.connect(limiter);
          limiter.connect(master);
          try {
            analyser = ctx.createAnalyser();
            analyser.fftSize = 1024;
            analyser.smoothingTimeConstant = 0.82;
            origConnect.call(master, analyser);
            origConnect.call(analyser, ctx.destination);
          } catch (e) {
            analyser = null;
            origConnect.call(master, ctx.destination);
          }
          ctx.__scnChain = { low: low, mid: mid, high: high, limiter: limiter, master: master, analyser: analyser };
          audio.ctx = ctx;
          audio.chain = ctx.__scnChain;
          audio.analyser = analyser;
          applyEq();
        } catch (e) { }
        return ctx.__scnChain || null;
      }

      var Wrapped = new Proxy(AC, {
        construct: function (target, args) {
          var ctx = Reflect.construct(target, args, target);
          try { chainFor(ctx); } catch (e) { }
          return ctx;
        }
      });
      AC.__scnWrapped = true;
      try { window.AudioContext = Wrapped; } catch (e) { }
      try { if (window.webkitAudioContext === AC) window.webkitAudioContext = Wrapped; } catch (e) { }
    } catch (e) { }
  }

  function applyEq() {
    var c = audio.chain, ctx = audio.ctx;
    if (!c || !ctx) return;
    try {
      var t = ctx.currentTime;
      c.low.gain.setTargetAtTime(audioCfg.bass, t, 0.04);
      c.mid.gain.setTargetAtTime(audioCfg.mid, t, 0.04);
      c.high.gain.setTargetAtTime(audioCfg.treble, t, 0.04);
    } catch (e) { }
  }

  function setMaster(value, seconds) {
    var c = audio.chain, ctx = audio.ctx;
    if (!c || !ctx) return;
    try {
      var g = c.master.gain, t = ctx.currentTime;
      var target = Math.max(0.0001, Math.min(1, value));
      g.cancelScheduledValues(t);
      g.setValueAtTime(Math.max(0.0001, Math.min(1, g.value)), t);
      if (seconds > 0) g.linearRampToValueAtTime(target, t + seconds);
      else g.setValueAtTime(target, t);
    } catch (e) { }
  }

  /* Equal-power (cosine) fade used for the end-of-track transition. A linear
     ramp sounds like a dip in the middle; this keeps perceived loudness steady. */
  function fadeMaster(value, seconds) {
    var c = audio.chain, ctx = audio.ctx;
    if (!c || !ctx) return;
    try {
      var g = c.master.gain, t = ctx.currentTime;
      var from = Math.max(0.0001, Math.min(1, g.value));
      var target = Math.max(0.0001, Math.min(1, value));
      g.cancelScheduledValues(t);
      if (seconds <= 0) { g.setValueAtTime(target, t); return; }
      var n = 64, curve = new Float32Array(n);
      for (var i = 0; i < n; i++) {
        var x = i / (n - 1);
        var s = (1 - Math.cos(Math.PI * x)) / 2;
        curve[i] = Math.max(0.0001, from + (target - from) * s);
      }
      try { g.setValueCurveAtTime(curve, t, seconds); }
      catch (e) { g.setValueAtTime(from, t); g.linearRampToValueAtTime(target, t + seconds); }
    } catch (e) { }
  }

  function progress() {
    var w = document.querySelector('.playbackTimeline__progressWrapper');
    if (!w) return null;
    var now = parseFloat(w.getAttribute('aria-valuenow'));
    var max = parseFloat(w.getAttribute('aria-valuemax'));
    if (!isFinite(now) || !isFinite(max) || max <= 0) return null;
    return { now: now, max: max };
  }

  function trackKey() {
    var a = document.querySelector('.playbackSoundBadge__titleLink');
    if (!a) return '';
    return (a.getAttribute('href') || '') + '|' + (a.getAttribute('title') || '');
  }

  function canNext() {
    var b = document.querySelector('.playControls__next');
    if (!b || b.disabled) return false;
    if (b.getAttribute('aria-disabled') === 'true') return false;
    var cn = ' ' + (b.className || '') + ' ';
    if (cn.indexOf(' sc-button-disabled ') >= 0 || cn.indexOf(' disabled ') >= 0) return false;
    return true;
  }

  function tickAudio(playing) {
    var key = trackKey();
    if (key && audio.lastKey && key !== audio.lastKey) {
      var wasFading = audio.fadeOut;
      audio.lastKey = key;
      audio.fadeOut = false;
      audio.advancing = false;
      if (wasFading && audioCfg.crossfade > 0) {
        setMaster(0.0001, 0);
        fadeMaster(1, Math.min(audioCfg.crossfade, 4));
      } else {
        setMaster(1, 0.15);
      }
      return;
    }
    if (key) audio.lastKey = key;
    if (!audio.chain) return;

    if (audioCfg.crossfade <= 0) {
      if (audio.fadeOut) { audio.fadeOut = false; setMaster(1, 0.2); }
      return;
    }
    if (!playing) {
      if (audio.fadeOut) { audio.fadeOut = false; audio.advancing = false; setMaster(1, 0.2); }
      return;
    }

    var p = progress();
    if (!p) return;
    var remain = p.max - p.now;

    if (audio.advancing && p.now < 1.5) {
      // repeat-one restarts the same track, so the key does not change
      audio.fadeOut = false;
      audio.advancing = false;
      setMaster(0.0001, 0);
      fadeMaster(1, Math.min(audioCfg.crossfade, 4));
      return;
    }

    if (audio.fadeOut && Date.now() - audio.fadeAt > (audioCfg.crossfade + 3) * 1000) {
      audio.fadeOut = false;
      audio.advancing = false;
      setMaster(1, 0.4);
      return;
    }
    if (audio.fadeOut && remain > audioCfg.crossfade + 1.5) {
      audio.fadeOut = false;
      audio.advancing = false;
      setMaster(1, 0.25);
      return;
    }
    if (remain <= 0.25) return;

    if (!audio.fadeOut && remain <= audioCfg.crossfade && canNext()) {
      audio.fadeOut = true;
      audio.fadeAt = Date.now();
      audio.advancing = false;
      setMaster(1, 0);
      fadeMaster(0.0001, Math.min(audioCfg.crossfade, Math.max(0.6, remain)));
    }
    var swapAt = Math.max(0.25, Math.min(0.9, audioCfg.crossfade * 0.18));
    if (audio.fadeOut && !audio.advancing && remain <= swapAt && canNext()) {
      audio.advancing = true;
      try { document.querySelector('.playControls__next').click(); } catch (e) { }
    }
  }

  installAudioHook();
  window.__SCN_AUDIO__ = audio;
  window.__SCN_AUDIO_CFG__ = audioCfg;
  window.__SCN_APPLY_AUDIO__ = function () { saveAudioCfg(); applyEq(); };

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

  /* ---------- full-screen spectrum visualizer ---------- */
  var vizRaf = 0;
  function stopViz() {
    if (vizRaf) { cancelAnimationFrame(vizRaf); vizRaf = 0; }
  }

  function startViz() {
    if (vizRaf) return;
    var c = document.getElementById('scn-viz');
    var an = audio.analyser;
    if (!c || !an) return;
    var g = c.getContext('2d');
    if (!g) return;
    var data = new Uint8Array(an.frequencyBinCount);
    var bars = 72;
    function frame() {
      vizRaf = requestAnimationFrame(frame);
      if (!isFull() || !document.body.contains(c)) { stopViz(); return; }
      var cw = c.clientWidth, ch = c.clientHeight;
      if (!cw || !ch) return;
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      if (c.width !== Math.round(cw * dpr) || c.height !== Math.round(ch * dpr)) {
        c.width = Math.round(cw * dpr);
        c.height = Math.round(ch * dpr);
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, cw, ch);
      an.getByteFrequencyData(data);
      var grad = g.createLinearGradient(0, ch, 0, 0);
      grad.addColorStop(0, 'rgba(255, 61, 159, 0.92)');
      grad.addColorStop(0.55, 'rgba(190, 70, 255, 0.55)');
      grad.addColorStop(1, 'rgba(110, 160, 255, 0.18)');
      g.fillStyle = grad;
      var usable = Math.floor(data.length * 0.62);
      var step = usable / bars;
      var n = Math.max(1, Math.floor(step));
      var bw = cw / bars;
      for (var i = 0; i < bars; i++) {
        var sum = 0;
        var base = Math.floor(i * step);
        for (var j = 0; j < n; j++) sum += data[base + j] || 0;
        var v = sum / n / 255;
        var bh = Math.pow(v, 1.5) * ch;
        if (bh < 1.5) continue;
        g.fillRect(i * bw + bw * 0.16, ch - bh, bw * 0.68, bh);
      }
    }
    frame();
  }

  function ensureVisualizer() {
    var inner = document.querySelector('.playControls__inner');
    if (!inner) return;
    var c = document.getElementById('scn-viz');
    if (!c) {
      c = document.createElement('canvas');
      c.id = 'scn-viz';
      c.className = 'scn-viz';
      c.setAttribute('aria-hidden', 'true');
      inner.insertBefore(c, inner.firstChild);
    } else if (c.parentNode !== inner) {
      inner.insertBefore(c, inner.firstChild);
    }
    if (isFull()) startViz(); else stopViz();
  }

  /* ============================================================
     PLAYER UI — full-screen mode, sound settings, home link
     ============================================================ */
  var SCN_ICONS = {
    expand: '<svg viewBox="0 0 16 16"><path d="M6.2 2H2v4.2M9.8 2H14v4.2M6.2 14H2V9.8M9.8 14H14V9.8"/></svg>',
    gear: '<svg viewBox="0 0 16 16"><path d="M2 4h6M11 4h3M2 8h2M7 8h7M2 12h8M13 12h1"/><circle cx="9.5" cy="4" r="1.6"/><circle cx="5.5" cy="8" r="1.6"/><circle cx="11.5" cy="12" r="1.6"/></svg>',
    close: '<svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
    home: '<svg viewBox="0 0 16 16"><path d="M2.4 7.2 8 2.4l5.6 4.8V14H9.6v-3.8H6.4V14H2.4z"/></svg>'
  };
  var SCN_HOME_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.7 1.9 6.9v7.4h4.3V9.7h3.6v4.6h4.3V6.9z" fill="currentColor"/></svg>';

  function ensureHeaderHome() {
    var a = document.querySelector('.header__navMenu a[data-menu-name="home"]');
    if (!a) {
      var left = document.querySelector('.header__left');
      if (!left) return;
      a = document.getElementById('scn-home-link');
      if (!a) {
        a = document.createElement('a');
        a.id = 'scn-home-link';
        a.href = '/discover';
        a.title = t('homeTitle');
        a.className = 'scn-home-link';
        a.innerHTML = SCN_HOME_ICON + '<span>' + t('home') + '</span>';
        left.appendChild(a);
      }
    }
    if (!a.getAttribute('data-scn-home')) {
      a.setAttribute('data-scn-home', '1');
      a.insertAdjacentHTML('afterbegin', SCN_HOME_ICON);
    }
    var active = location.pathname === '/' || /^\/discover/i.test(location.pathname);
    a.classList.toggle('scn-home-active', active);
  }

  function scnBtn(id, cls, title, icon) {
    var b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.className = 'scn-pbtn ' + cls;
    b.title = title;
    b.setAttribute('aria-label', title);
    b.innerHTML = icon;
    return b;
  }

  function isFull() {
    return document.documentElement.classList.contains('scn-player-full');
  }

  function setFull(on) {
    var root = document.documentElement;
    if (!root) return;
    if (on) {
      var pc = document.querySelector('.playControls');
      if (!pc || !pc.classList.contains('m-visible')) return;
      root.classList.add('scn-player-full');
      closeSettings();
      ensureVisualizer();
    } else {
      root.classList.remove('scn-player-full');
      stopViz();
    }
  }

  function updateFullState() {
    if (!isFull()) { stopViz(); return; }
    var pc = document.querySelector('.playControls');
    if (!pc || !pc.classList.contains('m-visible')) { document.documentElement.classList.remove('scn-player-full'); stopViz(); }
  }

  function ensurePlayerUi() {
    var elements = document.querySelector('.playControls__elements');
    if (!elements) return;

    if (!document.getElementById('scn-expand')) {
      var expand = scnBtn('scn-expand', 'scn-expand', t('expand'), SCN_ICONS.expand);
      expand.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        setFull(!isFull());
      });
      elements.appendChild(expand);
    }

    if (!document.getElementById('scn-gear')) {
      var gear = scnBtn('scn-gear', 'scn-gear', t('gear'), SCN_ICONS.gear);
      gear.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        toggleSettings();
      });
      elements.appendChild(gear);
    }

    var inner = document.querySelector('.playControls__inner');
    if (inner && !document.getElementById('scn-collapse')) {
      var collapse = scnBtn('scn-collapse', 'scn-collapse', t('collapse'), SCN_ICONS.close);
      collapse.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        setFull(false);
      });
      inner.appendChild(collapse);

      var home = scnBtn('scn-home', 'scn-home', t('homeTitle'), SCN_ICONS.home);
      home.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        location.href = 'https://soundcloud.com/discover';
      });
      inner.appendChild(home);
    }

    ensureSettings();
  }

  function syncSettings() {
    var wrap = document.getElementById('scn-settings');
    if (!wrap) return;
    ['bass', 'mid', 'treble', 'crossfade'].forEach(function (band) {
      var inp = wrap.querySelector('input[data-band="' + band + '"]');
      var lab = wrap.querySelector('[data-val="' + band + '"]');
      if (inp) inp.value = String(audioCfg[band]);
      if (lab) {
        lab.textContent = band === 'crossfade'
          ? (audioCfg.crossfade > 0 ? audioCfg.crossfade + t('secSuffix') : t('off'))
          : (audioCfg[band] > 0 ? '+' : '') + audioCfg[band] + ' ' + t('db');
      }
    });
  }

  function settingsMarkup() {
    return '<div class="scn-settings__card" role="dialog" aria-modal="true" aria-label="' + t('settingsTitle') + '">' +
        '<div class="scn-settings__head"><div><b>' + t('settingsTitle') + '</b><span>' + t('settingsSub') + '</span></div>' +
        '<button type="button" class="scn-settings__x" data-scn-close aria-label="' + t('close') + '">×</button></div>' +
        '<div class="scn-settings__body">' +
          '<div class="scn-band"><label>' + t('low') + '</label><input type="range" min="-12" max="12" step="1" data-band="bass"><b data-val="bass">0 ' + t('db') + '</b></div>' +
          '<div class="scn-band"><label>' + t('mid') + '</label><input type="range" min="-12" max="12" step="1" data-band="mid"><b data-val="mid">0 ' + t('db') + '</b></div>' +
          '<div class="scn-band"><label>' + t('high') + '</label><input type="range" min="-12" max="12" step="1" data-band="treble"><b data-val="treble">0 ' + t('db') + '</b></div>' +
          '<div class="scn-presets">' +
            '<button type="button" data-preset="flat">' + t('flat') + '</button>' +
            '<button type="button" data-preset="bass">' + t('bass') + '</button>' +
            '<button type="button" data-preset="vocal">' + t('vocal') + '</button>' +
            '<button type="button" data-preset="edm">' + t('edm') + '</button>' +
          '</div>' +
          '<div class="scn-sep"></div>' +
          '<div class="scn-band scn-band--fade"><label>' + t('crossfade') + '</label><input type="range" min="0" max="12" step="1" data-band="crossfade"><b data-val="crossfade">' + t('off') + '</b></div>' +
          '<p class="scn-hint">' + t('hint') + '</p>' +
          '<div class="scn-lang"><span>' + t('langLabel') + '</span>' +
            '<button type="button" data-lang="ru"' + (lang === 'ru' ? ' class="m-on"' : '') + '>RU</button>' +
            '<button type="button" data-lang="en"' + (lang === 'en' ? ' class="m-on"' : '') + '>EN</button>' +
          '</div>' +
        '</div>' +
        '<div class="scn-settings__foot"><button type="button" class="scn-ghost" data-scn-reset>' + t('reset') + '</button>' +
        '<button type="button" class="scn-primary" data-scn-close>' + t('done') + '</button></div>' +
      '</div>';
  }

  function bindSettings(wrap) {
    wrap.addEventListener('keydown', function (e) { e.stopPropagation(); });
    wrap.addEventListener('click', function (e) {
      if (e.target === wrap) closeSettings();
    });
    var closers = wrap.querySelectorAll('[data-scn-close]');
    for (var i = 0; i < closers.length; i++) closers[i].addEventListener('click', closeSettings);

    var reset = wrap.querySelector('[data-scn-reset]');
    if (reset) reset.addEventListener('click', function () {
      audioCfg.bass = 0;
      audioCfg.mid = 0;
      audioCfg.treble = 0;
      audioCfg.crossfade = 0;
      saveAudioCfg();
      applyEq();
      setMaster(1, 0.2);
      syncSettings();
    });

    var ranges = wrap.querySelectorAll('input[data-band]');
    for (var r = 0; r < ranges.length; r++) {
      (function (inp) {
        inp.addEventListener('input', function () {
          var band = inp.getAttribute('data-band');
          var v = Number(inp.value) || 0;
          if (band === 'crossfade') {
            audioCfg.crossfade = Math.max(0, Math.min(12, Math.round(v)));
            if (audioCfg.crossfade <= 0) { audio.fadeOut = false; setMaster(1, 0.2); }
          } else {
            audioCfg[band] = clampDb(v);
            applyEq();
          }
          saveAudioCfg();
          syncSettings();
        });
      })(ranges[r]);
    }

    var presets = wrap.querySelectorAll('[data-preset]');
    for (var p = 0; p < presets.length; p++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var name = btn.getAttribute('data-preset');
          if (name === 'flat') { audioCfg.bass = 0; audioCfg.mid = 0; audioCfg.treble = 0; }
          else if (name === 'bass') { audioCfg.bass = 8; audioCfg.mid = 1; audioCfg.treble = -2; }
          else if (name === 'vocal') { audioCfg.bass = -2; audioCfg.mid = 5; audioCfg.treble = 2; }
          else if (name === 'edm') { audioCfg.bass = 6; audioCfg.mid = 0; audioCfg.treble = 5; }
          saveAudioCfg();
          applyEq();
          syncSettings();
        });
      })(presets[p]);
    }

    var langs = wrap.querySelectorAll('[data-lang]');
    for (var l = 0; l < langs.length; l++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var next = btn.getAttribute('data-lang');
          if (next !== 'ru' && next !== 'en') return;
          if (next !== lang) { lang = next; applyLang(); }
        });
      })(langs[l]);
    }

    syncSettings();
  }

  function ensureSettings() {
    if (document.getElementById('scn-settings') || !document.body) return;
    var wrap = document.createElement('div');
    wrap.id = 'scn-settings';
    wrap.className = 'scn-settings';
    wrap.innerHTML = settingsMarkup();
    document.body.appendChild(wrap);
    bindSettings(wrap);
  }

  function rebuildSettings() {
    var wrap = document.getElementById('scn-settings');
    var wasOpen = !!(wrap && wrap.classList.contains('m-open'));
    if (wrap) wrap.parentNode.removeChild(wrap);
    ensureSettings();
    if (wasOpen) {
      var fresh = document.getElementById('scn-settings');
      if (fresh) fresh.classList.add('m-open');
    }
  }

  function openSettings() {
    ensureSettings();
    var wrap = document.getElementById('scn-settings');
    if (!wrap) return;
    syncSettings();
    wrap.classList.add('m-open');
    document.documentElement.classList.add('scn-settings-open');
  }

  function closeSettings() {
    var wrap = document.getElementById('scn-settings');
    if (wrap) wrap.classList.remove('m-open');
    document.documentElement.classList.remove('scn-settings-open');
  }

  function toggleSettings() {
    var wrap = document.getElementById('scn-settings');
    if (wrap && wrap.classList.contains('m-open')) closeSettings();
    else openSettings();
  }

  window.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' && e.keyCode !== 27) return;
    var wrap = document.getElementById('scn-settings');
    if (wrap && wrap.classList.contains('m-open')) {
      closeSettings();
      e.stopPropagation();
      return;
    }
    if (isFull()) {
      setFull(false);
      e.stopPropagation();
    }
  }, true);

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
    tickAudio(playing);

    var payload = 'state|' + clean(title) + '|' + clean(artist) + '|' + (art ? '1' : '0') + '|' + (playing ? '1' : '0');
    if (payload !== lastSent) { lastSent = payload; post(payload); }
  }

  function clean(s) { return (s || '').replace(/[|\r\n\t]+/g, ' ').slice(0, 140); }

  /* ============================================================
     SESSION — remember the last page + scroll between launches.
     The host writes the URL to a file so the window can open straight
     on the right page; the scroll offset stays in localStorage.
     ============================================================ */
  var SESSION_KEY = 'scn-session-v1';
  var sessionLastPost = 0;
  function sessionData() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function saveSession(force) {
    var now = Date.now();
    if (!force && now - sessionLastPost < 900) return;
    sessionLastPost = now;
    var s = sessionData();
    s.url = location.href;
    s.scroll = s.scroll || {};
    s.scroll[location.pathname + location.search] = Math.round(window.scrollY || 0);
    s.at = now;
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) { }
    post('session|' + clean(location.href) + '|' + Math.round(window.scrollY || 0));
  }
  function restoreScroll() {
    var s = sessionData();
    var key = location.pathname + location.search;
    var y = s.scroll && s.scroll[key];
    if (!y || y < 40) return;
    var tries = 0;
    function attempt() {
      if (!document.body) return;
      var max = Math.max(0, (document.documentElement.scrollHeight || 0) - window.innerHeight);
      if (max < y - 5 && tries < 24) { tries++; setTimeout(attempt, 200); return; }
      try { window.scrollTo(0, Math.min(y, max)); } catch (e) { }
      if (tries < 8) { tries++; setTimeout(attempt, 320); }
    }
    setTimeout(attempt, 300);
  }
  window.addEventListener('scroll', function () { saveSession(false); }, { passive: true });
  window.addEventListener('pagehide', function () { saveSession(true); });
  window.addEventListener('beforeunload', function () { saveSession(true); });
  window.addEventListener('load', restoreScroll);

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
    observer.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'src', 'aria-valuenow'] });
  }

  var lastHref = '';
  function tick() {
    if (!document.body) return;
    try {
      var el = R();
      if (el && el.getAttribute('data-scn') !== '1') el.setAttribute('data-scn', '1');
      ensureObserver();
      ensureLayers();
      ensureHeaderHome();
      ensurePlayerUi();
      ensureVisualizer();
      updateFullState();
      updateState();
      if (location.href !== lastHref) {
        var first = !lastHref;
        lastHref = location.href;
        saveSession(true);
        if (!first) restoreScroll();
      }
    } catch (e) { }
  }

  applyLang();
  tick();
  restoreScroll();
  setInterval(tick, 800);
  // the transition needs a finer clock than the 800 ms UI tick
  setInterval(function () {
    if (audio.chain && audioCfg.crossfade > 0) { try { tickAudio(isPlaying()); } catch (e) { } }
  }, 180);
  window.addEventListener('popstate', schedule);
  window.addEventListener('hashchange', schedule);
  document.addEventListener('visibilitychange', schedule);

  /* expose for host-side re-application */
  window.__SCN_TICK__ = tick;
})();

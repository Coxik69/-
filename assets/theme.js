/* SoundCloud Neon — runtime injection (self-healing, runs on every document) */
(function ensureHls() {
  if (window.Hls) return;
  var s = document.createElement('script');
  // если файл лежит локально в assets/ — укажи путь, который реально доступен из WebView2:
  s.src = 'assets/hls.js';
  // если не хочешь возиться с путями — CDN:
  // s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.15/dist/hls.min.js';
  document.head.appendChild(s);
})();
(function () {
  'use strict';

  if (window.__SCN_BOOT__) return;
  window.__SCN_BOOT__ = true;

  var post = function (msg) {
    try { if (window.chrome && window.chrome.webview) window.chrome.webview.postMessage(msg); } catch (e) { }
  };

  /* ============================================================
     NATIVE MEDIA ELEMENT — SoundCloud creates its <audio> at runtime,
     so remember every element it plays. The crossfade needs the real
     element to line the two decks up after the hand-off.
     ============================================================ */
  var nativeEls = [];
  function keepMedia(el) {
    try {
      if (!el || String(el.tagName).toLowerCase() !== 'audio') return el;
      if (el.id === 'scn-deck-b') return el;
      if (nativeEls.indexOf(el) < 0) nativeEls.push(el);
    } catch (e) { }
    return el;
  }
  try {
    var origPlay = HTMLMediaElement.prototype.play;
    if (!HTMLMediaElement.prototype.__scnPlay) {
      HTMLMediaElement.prototype.play = function () {
        keepMedia(this);
        return origPlay.apply(this, arguments);
      };
      HTMLMediaElement.prototype.__scnPlay = true;
    }
  } catch (e) { }
  try {
    var OrigAudio = window.Audio;
    if (OrigAudio && !OrigAudio.__scnCtor) {
      var AudioWrap = function (src) {
        var el = src == null ? new OrigAudio() : new OrigAudio(src);
        keepMedia(el);
        return el;
      };
      AudioWrap.prototype = OrigAudio.prototype;
      AudioWrap.__scnCtor = true;
      window.Audio = AudioWrap;
    }
  } catch (e) { }
  function nativeMedia() {
    var best = null;
    for (var i = 0; i < nativeEls.length; i++) {
      var el = nativeEls[i];
      if (!el || el.id === 'scn-deck-b') continue;
      try {
        if (el.readyState >= 1 || el.duration > 0) {
          if (!best || (!el.paused && best.paused)) best = el;
        } else if (!best) best = el;
      } catch (e) { }
    }
    return best;
  }

  /* ============================================================
     NETWORK LOG — keep the recent api-v2 calls so the crossfade can
     learn which track the player itself is going to pick next.
     ============================================================ */
  var netLog = [];
  function logNet(url) {
    try {
      var s = String(url || '');
      if (s.indexOf('api-v2.soundcloud.com') < 0) return;
      if (netLog.length > 160) netLog.shift();
      netLog.push(s);
    } catch (e) { }
  }
  try {
    if (window.fetch && !window.fetch.__scnNet) {
      var origFetch = window.fetch;
      var wrappedFetch = function (input, init) {
        logNet(typeof input === 'string' ? input : (input && input.url));
        return origFetch.apply(this, arguments);
      };
      wrappedFetch.__scnNet = true;
      window.fetch = wrappedFetch;
    }
  } catch (e) { }
  try {
    if (window.XMLHttpRequest && !XMLHttpRequest.prototype.__scnNet) {
      var origOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (m, u) {
        logNet(u);
        return origOpen.apply(this, arguments);
      };
      XMLHttpRequest.prototype.__scnNet = true;
    }
  } catch (e) { }
  window.__SCN_NET__ = netLog;
  window.__SCN_NATIVE_ELS__ = nativeEls;   // <-- ДОБАВИТЬ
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
      eqTitle: 'Эквалайзер', eqSub: 'живая амплитудно-частотная кривая',
      fadeTitle: 'Переход между треками', fadeSub: 'отдельно затухание и нарастание',
      fadeOutLabel: 'Затухание', fadeInLabel: 'Нарастание',
      crossfade: 'Плавный переход', off: 'выкл', secSuffix: ' с', db: 'дБ',
      xfadeLabel: 'Наложение треков',
      xfadeSub: 'следующий трек входит поверх текущего',
      hint: 'Следующий трек подгружается заранее и звучит одновременно с уходящим: громкость перетекает без паузы. 0 — выключено.',
      hint2: 'Наложение идёт на двух деках через hls.js; если трек не успел подготовиться, переход откатывается к плавному затуханию без наложения.',
      reset: 'Сбросить', done: 'Готово', close: 'Закрыть', langLabel: 'Язык',
      stats: 'Статистика', statsTitle: 'Статистика прослушивания',
      statsSub: 'Время, артисты, треки и активность по дням',
      statTime: 'Время в музыке', statTracks: 'Треков', statArtists: 'Артистов', statPlays: 'Прослушиваний',
      topArtists: 'Топ артистов', topTracks: 'Топ треков', activity: 'Когда ты слушаешь',
      periodWeek: 'Неделя', periodMonth: 'Месяц', periodYear: 'Год', periodAll: 'Всё время',
      empty: 'Пока нет данных. Включи любой трек — статистика начнёт собираться сама.',
      clear: 'Очистить статистику', clearSure: 'Точно очистить?',
      less: 'меньше', more: 'больше', noData: 'нет прослушиваний',
      hourShort: 'ч', minShort: 'мин', dayShort: 'д', secShort: 'с'
    },
    en: {
      home: 'Home', homeTitle: 'Go home',
      expand: 'Full-screen player', collapse: 'Collapse player',
      gear: 'Equalizer & transitions',
      settingsTitle: 'Sound & transitions',
      settingsSub: 'Equalizer and smooth track change',
      low: 'Bass', mid: 'Mid', high: 'Treble',
      flat: 'Flat', bass: 'Bass', vocal: 'Vocal', edm: 'EDM',
      eqTitle: 'Equalizer', eqSub: 'live frequency response',
      fadeTitle: 'Track transition', fadeSub: 'fade-out and fade-in separately',
      fadeOutLabel: 'Fade out', fadeInLabel: 'Fade in',
      crossfade: 'Smooth transition', off: 'off', secSuffix: ' s', db: 'dB',
      xfadeLabel: 'Overlap tracks',
      xfadeSub: 'the next track rises over the current one',
      hint: 'The next track is preloaded and plays together with the outgoing one: volume flows over with no pause. 0 — off.',
      hint2: 'The overlap runs on two decks through hls.js; if the next track is not ready in time, the transition falls back to a gap-free fade.',
      reset: 'Reset', done: 'Done', close: 'Close', langLabel: 'Language',
      stats: 'Statistics', statsTitle: 'Listening statistics',
      statsSub: 'Time, artists, tracks and daily activity',
      statTime: 'Time in music', statTracks: 'Tracks', statArtists: 'Artists', statPlays: 'Plays',
      topArtists: 'Top artists', topTracks: 'Top tracks', activity: 'When you listen',
      periodWeek: 'Week', periodMonth: 'Month', periodYear: 'Year', periodAll: 'All time',
      empty: 'No data yet. Play any track — statistics start collecting automatically.',
      clear: 'Clear statistics', clearSure: 'Clear for sure?',
      less: 'less', more: 'more', noData: 'no listening',
      hourShort: 'h', minShort: 'min', dayShort: 'd', secShort: 's'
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
    var st = document.getElementById('scn-stats-link');
    if (st) { st.title = t('statsTitle'); st.setAttribute('aria-label', t('statsTitle')); var sp2 = st.querySelector('span'); if (sp2) sp2.textContent = t('stats'); }
    if (document.getElementById('scn-settings')) rebuildSettings();
    if (document.getElementById('scn-stats')) rebuildStats();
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
  var audio = { ctx: null, chain: null, fadeOut: false, fadeAt: 0, advancing: false, lastKey: '', simRemain: -1 };

  function clampDb(v) {
    v = Number(v);
    if (!isFinite(v)) return 0;
    return Math.max(-12, Math.min(12, Math.round(v)));
  }

  function clampSec(v) {
    v = Number(v);
    if (!isFinite(v)) return 0;
    return Math.max(0, Math.min(12, Math.round(v)));
  }

  function loadAudioCfg() {
    var d = { bass: 0, mid: 0, treble: 0, fadeOut: 4, fadeIn: 3, xfade: true };
    try {
      var raw = localStorage.getItem(AUDIO_KEY);
      if (raw) {
        var o = JSON.parse(raw) || {};
        d.xfade = o.xfade !== false;
        d.bass = clampDb(o.bass);
        d.mid = clampDb(o.mid);
        d.treble = clampDb(o.treble);
        var legacy = o.crossfade != null ? clampSec(o.crossfade) : null;
        d.fadeOut = o.fadeOut != null ? clampSec(o.fadeOut) : (legacy != null ? legacy : 4);
        d.fadeIn = o.fadeIn != null ? clampSec(o.fadeIn) : (legacy != null ? legacy : 3);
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
              return origConnect.call(this, ctx.__scnChain.nativeGain || ctx.__scnChain.low);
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
          var nativeGain = ctx.createGain();
          nativeGain.gain.value = 1;
          var analyser = null;
          nativeGain.connect(low);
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
          ctx.__scnChain = { low: low, mid: mid, high: high, limiter: limiter, master: master, nativeGain: nativeGain, analyser: analyser };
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
  // ============================================================
// DUAL DECK CROSSFADE v2 — агрессивный mute нативного плеера,
// корректный порядок play→ramp, предзагрузка деков.
// ============================================================
const DUAL_DECK = (function () {
  let ctx = null;
  let deckA = null, deckB = null;
  let activeDeck = 'A';
  let crossfadeSec = 6;
  let crossfadeTimer = null;
  let clientId = null;
  let muteGuardInstalled = false;
  let running = false; 

function getAudioContext() {
  if (ctx) return ctx;
  // Переиспользуем ctx SoundCloud, чтобы EQ, анализатор и лимитер применялись к декам
  if (window.__SCN_AUDIO__ && window.__SCN_AUDIO__.ctx) {
    ctx = window.__SCN_AUDIO__.ctx;
  } else {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  }
  const resume = () => { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); };
  document.addEventListener('click', resume, { passive: true });
  document.addEventListener('keydown', resume, { passive: true });
  return ctx;
}

  // ---------- MUTE GUARD ----------
  function isOurElement(el) {
    return !!(el && el.dataset && el.dataset.dualdeck === '1');
  }

  function sweepMute() {
    try {
      document.querySelectorAll('audio, video').forEach(el => {
        if (isOurElement(el)) return;
        try {
          if (!el.muted) el.muted = true;
          if (el.volume !== 0) el.volume = 0;
        } catch (e) {}
      });
    } catch (e) {}
  }

  function installMuteGuard() {
    if (muteGuardInstalled) return;
    muteGuardInstalled = true;

    // 1) Перехватываем play() — гасим любой не наш медиаэлемент ДО старта
    const origPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (!isOurElement(this)) {
        try { this.muted = true; this.volume = 0; } catch (e) {}
      }
      return origPlay.apply(this, arguments);
    };

    // 2) MutationObserver — гасим только что добавленные элементы
    try {
      const obs = new MutationObserver(muts => {
        for (const m of muts) {
          for (const node of m.addedNodes) {
            if (!node) continue;
            if (node.nodeName === 'AUDIO' || node.nodeName === 'VIDEO') {
              if (!isOurElement(node)) { try { node.muted = true; node.volume = 0; } catch (e) {} }
            } else if (node.querySelectorAll) {
              node.querySelectorAll('audio, video').forEach(el => {
                if (!isOurElement(el)) { try { el.muted = true; el.volume = 0; } catch (e) {} }
              });
            }
          }
        }
      });
      obs.observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) {}

    // 3) Периодическая зачистка (SoundCloud иногда сбрасывает muted)
    setInterval(sweepMute, 300);

    sweepMute();
  }
  // ---------- /MUTE GUARD ----------

  function getClientId() {
    if (clientId) return clientId;
    try {
      const h = window.__sc_hydration;
      if (h) for (const it of h) if (it && it.hydratable === 'apiClient' && it.data && it.data.id) { clientId = it.data.id; return clientId; }
    } catch (e) {}
    try {
      for (const s of document.querySelectorAll('script[src]')) {
        const m = s.src.match(/client_id=([a-zA-Z0-9]+)/);
        if (m) { clientId = m[1]; return clientId; }
      }
    } catch (e) {}
    try {
      for (const e of performance.getEntriesByType('resource')) {
        const m = e.name.match(/client_id=([a-zA-Z0-9]+)/);
        if (m) { clientId = m[1]; return clientId; }
      }
    } catch (e) {}
    return null;
  }

  function getCurrentTrackId() {
    try {
      const h = window.__sc_hydration;
      if (h) for (const it of h) if (it && it.hydratable === 'sound' && it.data && it.data.id) return it.data.id;
    } catch (e) {}
    return null;
  }

  async function getHlsUrl(trackId) {
    const cid = getClientId();
    if (!cid) throw new Error('client_id не найден');
    const url = 'https://api-v2.soundcloud.com/tracks/' + encodeURIComponent(trackId) + '/stream/hls?client_id=' + cid;
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) throw new Error('stream/hls ' + res.status);
    const data = await res.json();
    if (!data.url) throw new Error('нет HLS url');
    return data.url;
  }

  async function getNextTrackId(trackId) {
    const cid = getClientId();
    if (!cid) return null;
    const url = 'https://api-v2.soundcloud.com/tracks/' + encodeURIComponent(trackId) + '/related?client_id=' + cid + '&limit=10';
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) return null;
    const data = await res.json();
    const pool = (data.collection || []).filter(t => t && t.streamable && t.policy !== 'BLOCK');
    return pool.length ? pool[0].id : null;
  }

  function hardSetGain(gainNode, value) {
    const now = ctx.currentTime;
    if (gainNode.gain.cancelAndHoldAtTime) gainNode.gain.cancelAndHoldAtTime(now);
    else gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setValueAtTime(value, now);
  }

  function rampGain(gainNode, target, seconds) {
    const now = ctx.currentTime;
    if (gainNode.gain.cancelAndHoldAtTime) gainNode.gain.cancelAndHoldAtTime(now);
    else gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setValueAtTime(gainNode.gain.value, now);
    gainNode.gain.linearRampToValueAtTime(target, now + seconds);
  }

  async function makeDeck(name) {
    const audio = new Audio();
    audio.dataset.dualdeck = '1';     // помечаем ДО play() — mute guard не тронет
      try {
    const arr = window.__SCN_NATIVE_ELS__;
    if (Array.isArray(arr)) {
      const i = arr.indexOf(audio);
      if (i >= 0) arr.splice(i, 1);
    }
  } catch (e) {}
  audio.crossOrigin = 'anonymous';
    audio.preload = 'auto';
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const srcNode = ctx.createMediaElementSource(audio);
    srcNode.connect(gain).connect(ctx.destination);
    return { name, audio, gain, srcNode, hls: null, trackId: null };
  }

  async function loadIntoDeck(deck, trackId) {
    if (deck.hls) { try { deck.hls.destroy(); } catch (e) {} deck.hls = null; }
    deck.trackId = trackId;
    hardSetGain(deck.gain, 0);

    const hlsUrl = await getHlsUrl(trackId);

    if (window.Hls && window.Hls.isSupported()) {
      const hls = new window.Hls({ enableWorker: true, lowLatencyMode: false });
      hls.loadSource(hlsUrl);
      hls.attachMedia(deck.audio);
      deck.hls = hls;
      await new Promise((resolve, reject) => {
        const onParsed = () => { hls.off(window.Hls.Events.MANIFEST_PARSED, onParsed); resolve(); };
        hls.on(window.Hls.Events.MANIFEST_PARSED, onParsed);
        hls.on(window.Hls.Events.ERROR, (_e, d) => { if (d && d.fatal) reject(new Error('HLS fatal: ' + d.type)); });
      });
    } else {
      deck.audio.src = hlsUrl;
      await new Promise(r => deck.audio.addEventListener('loadedmetadata', r, { once: true }));
    }

    // Ждём готовности к воспроизведению, чтобы play() во время кроссфейда
    // резолвился мгновенно (иначе рамп уедет вперёд, и B стартует громко).
    if (deck.audio.readyState < 3) {
      await new Promise(resolve => {
        let done = false;
        const finish = () => { if (done) return; done = true; deck.audio.removeEventListener('canplay', finish); resolve(); };
        deck.audio.addEventListener('canplay', finish);
        setTimeout(finish, 8000);
      });
    }
  }

  function armCrossfade(from, to) {
    if (crossfadeTimer) { clearTimeout(crossfadeTimer); crossfadeTimer = null; }
    const tick = () => {
      if (!from.audio.duration || !isFinite(from.audio.duration)) {
        crossfadeTimer = setTimeout(tick, 250); return;
      }
      const remain = from.audio.duration - from.audio.currentTime;
      if (remain <= crossfadeSec + 0.15) {
        crossfadeTimer = null;
        startCrossfade(from, to);
      } else {
        crossfadeTimer = setTimeout(tick, 150);
      }
    };
    tick();
  }

  async function startCrossfade(from, to) {
    try {
      if (ctx.state === 'suspended') await ctx.resume();

      // ВАЖНО: сначала play, затем рампы. Иначе рамп успевает доехать
      // до 1, пока play() ещё ждёт буферизации.
      await to.audio.play();

      hardSetGain(to.gain, 0);            // гарантированно 0 в момент старта
      rampGain(from, 0, crossfadeSec);
      rampGain(to, 1, crossfadeSec);

      setTimeout(() => {
        try { from.audio.pause(); } catch (e) {}
        try { from.audio.currentTime = 0; } catch (e) {}
        hardSetGain(from.gain, 0);
        hardSetGain(to.gain, 1);
        activeDeck = (activeDeck === 'A') ? 'B' : 'A';
        console.log('[DualDeck] active =', activeDeck, 'track =', to.trackId);
        prepareNextCrossfade().catch(e => console.warn('[DualDeck] prep failed', e));
      }, crossfadeSec * 1000 + 150);
    } catch (e) {
      console.error('[DualDeck] crossfade error', e);
    }
  }

  async function prepareNextCrossfade() {
    const active = activeDeck === 'A' ? deckA : deckB;
    const idle   = activeDeck === 'A' ? deckB : deckA;
    if (!active.trackId) return;
    const nextId = await getNextTrackId(active.trackId);
    if (!nextId) { console.warn('[DualDeck] нет следующего трека'); return; }
    await loadIntoDeck(idle, nextId);
    armCrossfade(active, idle);
  }

  async function start() {
    if (running) { console.warn('[DualDeck] already running'); return; }
      crossfadeSec = Math.max(2, Math.min(
    audioCfg.fadeOut || 6,
    audioCfg.fadeIn || 6
  ));
  running = true;   
    window.__SCN_DUAL_DECK_ACTIVE__ = true;   // <-- ДОБАВИТЬ в начале
    getAudioContext();
    if (ctx.state === 'suspended') await ctx.resume();
    if (!window.Hls) throw new Error('hls.js не загружен');

    installMuteGuard();           // <-- ДО создания деков

    deckA = await makeDeck('A');
    deckB = await makeDeck('B');

    const curId = getCurrentTrackId();
    if (!curId) throw new Error('не удалось определить ID текущего трека');
    await loadIntoDeck(deckA, curId);

    sweepMute();                  // ещё одна зачистка на всякий случай
    hardSetGain(deckA.gain, 1);
    await deckA.audio.play();
    activeDeck = 'A';
    await prepareNextCrossfade();
    console.log('[DualDeck] started on track', curId);
  }

  function setCrossfadeSeconds(s) { crossfadeSec = Math.max(0.5, Number(s) || 6); }

  function stop() {
    running = false;
    window.__SCN_DUAL_DECK_ACTIVE__ = false;  // <-- ДОБАВИТЬ в начале
    if (crossfadeTimer) { clearTimeout(crossfadeTimer); crossfadeTimer = null; }
    [deckA, deckB].forEach(d => { try { d && d.audio.pause(); } catch (e) {} });
    // Возвращаем звук нативному плееру
    try {
      document.querySelectorAll('audio, video').forEach(el => {
        if (isOurElement(el)) return;
        try { el.muted = false; } catch (e) {}
      });
    } catch (e) {}
  }

  return {
    start, stop, setCrossfadeSeconds,
    _debug: () => ({
      running,
      activeDeck,
      clientId: getClientId(),
      deckA: deckA && { trackId: deckA.trackId, gain: deckA.gain.gain.value, t: deckA.audio.currentTime, d: deckA.audio.duration, paused: deckA.audio.paused },
      deckB: deckB && { trackId: deckB.trackId, gain: deckB.gain.gain.value, t: deckB.audio.currentTime, d: deckB.audio.duration, paused: deckB.audio.paused },
      crossfadeSec,
    }),
  };
})();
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

  function gainNode() {
    var c = audio.chain;
    return c ? (c.nativeGain || c.master) : null;
  }

  function setMaster(value, seconds) {
    var c = audio.chain, ctx = audio.ctx, node = gainNode();
    if (!c || !ctx || !node) return;
    try {
      var g = node.gain, t = ctx.currentTime;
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
    var c = audio.chain, ctx = audio.ctx, node = gainNode();
    if (!c || !ctx || !node) return;
    try {
      var g = node.gain, t = ctx.currentTime;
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

  /* ============================================================
     TWO-DECK CROSSFADE — the next track is resolved ahead of time,
     streamed through hls.js into a hidden <audio> deck and mixed
     with the native one, so both tracks really overlap.
     ============================================================ */
  var xf = {
    deck: null, hls: null, src: null, gain: null,
    next: null, forHref: '', ready: false, loading: false,
    active: false, phase: '', startedAt: 0, lastSeek: 0, overlap: 0,
    clientId: '', error: '', lastKey: ''
  };

  function scnCurrentHref() {
    var a = document.querySelector('.playbackSoundBadge__titleLink');
    var href = a ? (a.getAttribute('href') || '') : '';
    if (!href) return '';
    try { return new URL(href, location.href).href; } catch (e) { return href; }
  }

  function scnClientId() {
    if (xf.clientId) return xf.clientId;
    try {
      var h = window.__sc_hydration;
      if (h && h.length) {
        for (var i = 0; i < h.length; i++) {
          if (h[i] && h[i].hydratable === 'apiClient' && h[i].data && h[i].data.id) {
            xf.clientId = h[i].data.id;
            return xf.clientId;
          }
        }
      }
    } catch (e) { }
    try {
      var list = performance.getEntriesByType('resource');
      for (var k = list.length - 1; k >= 0; k--) {
        var m = /[?&]client_id=([A-Za-z0-9_-]+)/.exec(list[k].name || '');
        if (m) { xf.clientId = m[1]; break; }
      }
    } catch (e) { }
    return xf.clientId;
  }

  function scnApi(path) {
    var cid = scnClientId();
    if (!cid) return Promise.reject(new Error('no-client-id'));
    var sep = path.indexOf('?') >= 0 ? '&' : '?';
    return fetch('https://api-v2.soundcloud.com' + path + sep + 'client_id=' + encodeURIComponent(cid), { credentials: 'omit' })
      .then(function (r) { if (!r.ok) throw new Error('http-' + r.status); return r.json(); });
  }

  function scnAnonId() {
    if (xf.anon) return xf.anon;
    for (var i = netLog.length - 1; i >= 0; i--) {
      var m = /[?&]anon_user_id=(\d+)/.exec(netLog[i] || '');
      if (m) { xf.anon = m[1]; break; }
    }
    return xf.anon;
  }

  /* The player builds its queue from its own /related request, which carries
     the anonymous user id and cookies. Reuse that exact call so the track we
     buffer is the same one the native player will advance to. */
  function scnRelated(id) {
    var needle = '/tracks/' + id + '/related';
    for (var i = netLog.length - 1; i >= 0; i--) {
      var u = netLog[i] || '';
      if (u.indexOf(needle) >= 0 && u.indexOf('limit=10') >= 0) {
        return fetch(u, { credentials: 'include' })
          .then(function (r) { if (!r.ok) throw new Error('http-' + r.status); return r.json(); });
      }
    }
    var cid = scnClientId();
    var q = 'https://api-v2.soundcloud.com' + needle +
      '?limit=10&offset=0&linked_partitioning=1&app_locale=en&client_id=' + encodeURIComponent(cid);
    var anon = scnAnonId();
    if (anon) q += '&anon_user_id=' + anon;
    return fetch(q, { credentials: 'include' })
      .then(function (r) { if (!r.ok) throw new Error('http-' + r.status); return r.json(); });
  }

  function scnStreamUrl(track) {
    var trs = (track && track.media && track.media.transcodings) || [];
    var pick = null, i;
    for (i = 0; i < trs.length; i++) {
      if (trs[i] && trs[i].preset === 'aac_160k' && trs[i].format && trs[i].format.protocol === 'hls') { pick = trs[i]; break; }
    }
    if (!pick) {
      for (i = 0; i < trs.length; i++) {
        if (trs[i] && trs[i].format && trs[i].format.protocol === 'hls') { pick = trs[i]; break; }
      }
    }
    if (!pick) return Promise.reject(new Error('no-hls'));
    var cid = scnClientId();
    var u = pick.url + (pick.url.indexOf('?') >= 0 ? '&' : '?') + 'client_id=' + encodeURIComponent(cid);
    if (track.track_authorization) u += '&track_authorization=' + encodeURIComponent(track.track_authorization);
    return fetch(u, { credentials: 'omit' })
      .then(function (r) { if (!r.ok) throw new Error('http-' + r.status); return r.json(); })
      .then(function (j) { if (!j || !j.url) throw new Error('no-url'); return j.url; });
  }

  function scnEnsureDeck() {
    if (xf.deck) return xf.deck;
    var el = document.createElement('audio');
    el.id = 'scn-deck-b';
    el.preload = 'auto';
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-20px;bottom:-20px;';
    (document.body || document.documentElement).appendChild(el);
    el.addEventListener('canplay', function () { if (xf.next && xf.deck === el) xf.ready = true; });
    el.addEventListener('playing', function () { if (xf.active) xf.ready = true; });
    el.addEventListener('error', function () { xf.error = 'media-error'; });
    xf.deck = el;
    return el;
  }

  function scnWireDeck() {
    var ctx = audio.ctx, chain = audio.chain;
    if (!ctx || !chain || !xf.deck || xf.gain) return !!xf.gain;
    try {
      xf.src = ctx.createMediaElementSource(xf.deck);
      xf.gain = ctx.createGain();
      xf.gain.gain.value = 0.0001;
      xf.src.connect(xf.gain);
      xf.gain.connect(chain.low);
      audio.deckGain = xf.gain;
      return true;
    } catch (e) { xf.error = 'deck-graph'; xf.gain = null; xf.src = null; return false; }
  }

  function fadeDeck(value, seconds) {
    var ctx = audio.ctx;
    if (!ctx || !xf.gain) return;
    try {
      var g = xf.gain.gain, t = ctx.currentTime;
      var from = Math.max(0.0001, Math.min(1, g.value));
      var target = Math.max(0.0001, Math.min(1, value));
      g.cancelScheduledValues(t);
      if (seconds <= 0) { g.setValueAtTime(target, t); return; }
      var n = 48, curve = new Float32Array(n);
      for (var i = 0; i < n; i++) {
        var x = i / (n - 1);
        var s = (1 - Math.cos(Math.PI * x)) / 2;
        curve[i] = Math.max(0.0001, from + (target - from) * s);
      }
      try { g.setValueCurveAtTime(curve, t, seconds); }
      catch (e) { g.setValueAtTime(from, t); g.linearRampToValueAtTime(target, t + seconds); }
    } catch (e) { }
  }

  function scnHlsLoad(url) {
    var el = scnEnsureDeck();
    if (!window.Hls || !window.Hls.isSupported || !window.Hls.isSupported()) { xf.error = 'hls-unsupported'; return false; }
    try {
      if (!xf.hls) {
        xf.hls = new window.Hls({
          enableWorker: false,
          lowLatencyMode: false,
          backBufferLength: 20,
          maxBufferLength: 30,
          manifestLoadingTimeOut: 12000,
          fragLoadingTimeOut: 20000
        });
        xf.hls.attachMedia(el);
        xf.hls.on(window.Hls.Events.ERROR, function (ev, data) {
          if (data && data.fatal) xf.error = 'hls-' + (data.type || 'error');
        });
      }
      xf.ready = false;
      xf.hls.loadSource(url);
      return true;
    } catch (e) { xf.error = 'hls-load'; return false; }
  }

  /* Resolve the track that SoundCloud itself will play next and buffer it. */
  function scnPrepareNext() {
    if (!audioCfg.xfade || audioCfg.fadeIn <= 0 || audioCfg.fadeOut <= 0) return;
    var href = scnCurrentHref();
    if (!href || xf.forHref === href) return;
    xf.forHref = href;
    xf.next = null;
    xf.ready = false;
    xf.loading = true;
    xf.error = '';
    scnApi('/resolve?url=' + encodeURIComponent(href))
      .then(function (cur) {
        if (!cur || !cur.id) throw new Error('no-track');
        xf.curId = cur.id;
        return scnRelated(cur.id);
      })
      .then(function (r) {
        var nx = r && r.collection && r.collection[0];
        if (!nx) throw new Error('no-next');
        xf.next = {
          id: nx.id,
          permalink: nx.permalink_url || '',
          title: nx.title || '',
          artist: (nx.user && nx.user.username) || ''
        };
        return scnStreamUrl(nx);
      })
      .then(function (url) {
        if (!url || xf.forHref !== href) return;
        scnHlsLoad(url);
      })
      .then(null, function (e) { xf.error = String((e && e.message) || e); })
      .then(function () { xf.loading = false; });
  }

  function scnKeyIsNext(key) {
    if (!xf.next) return false;
    var href = String(key || '').split('|')[0];
    var want = xf.next.permalink || '';
    try { href = new URL(href, location.href).pathname.replace(/\/$/, ''); } catch (e) { }
    try { want = new URL(want, location.href).pathname.replace(/\/$/, ''); } catch (e) { }
    return !!href && !!want && (href === want || href.indexOf(want) >= 0 || want.indexOf(href) >= 0);
  }

  function scnStartXFade(remain, key) {
    var deck = scnEnsureDeck();
    if (!deck || !xf.next || !xf.ready) return false;
    scnWireDeck();
    if (!xf.gain) return false;
    var D = Math.min(audioCfg.fadeOut, audioCfg.fadeIn);
    if (D <= 0) return false;
    try {
      deck.pause();
      deck.currentTime = 0;
    } catch (e) { }
    fadeDeck(0.0001, 0);
    var pr = null;
    try { pr = deck.play(); } catch (e) { pr = null; }
    if (pr && pr['catch']) pr['catch'](function () { xf.error = 'play-blocked'; });
    fadeDeck(1, D);
    fadeMaster(0.0001, Math.max(0.35, Math.min(D, remain - 0.1)));
    xf.active = true;
    xf.phase = 'in';
    xf.startedAt = Date.now();
    xf.lastSeek = 0;
    xf.overlap = D;
    audio.inXFade = true;
    xf.lastKey = key || '';
    return true;
  }

  function scnDeckPlaying() {
    try { return !!xf.deck && !xf.deck.paused && xf.deck.currentTime > 0; } catch (e) { return false; }
  }

  function scnStopDeck() {
    try { if (xf.deck) xf.deck.pause(); } catch (e) { }
    fadeDeck(0.0001, 0);
  }

  function scnHandoffTick() {
    var deck = xf.deck, nm = nativeMedia(), now = Date.now();
    if (!deck) { scnAbortXFade(); return; }
    if (!scnDeckPlaying()) { scnFinishXFade(); return; }
    var target = 0;
    try { target = deck.currentTime || 0; } catch (e) { target = 0; }
    if (nm) {
      var cur = 0;
      try { cur = nm.currentTime || 0; } catch (e) { cur = 0; }
      try { if (nm.paused) { var p = nm.play(); if (p && p['catch']) p['catch'](function () { }); } } catch (e) { }
      if (Math.abs(cur - target) < 0.85) {
        fadeMaster(1, 0.4);
        fadeDeck(0.0001, 0.4);
        xf.phase = 'out';
        xf.startedAt = now;
        return;
      }
      if (now - xf.lastSeek > 420) {
        xf.lastSeek = now;
        try { nm.currentTime = target; } catch (e) { }
      }
    }
    if (now - xf.startedAt > 14000) scnFinishXFade();
  }

  function scnFinishXFade() {
    // native could not be lined up: fade it in and drop the deck
    scnStopDeck();
    xf.active = false;
    xf.phase = '';
    audio.inXFade = false;
    fadeMaster(1, 0.35);
  }

  function scnAbortXFade() {
    scnStopDeck();
    xf.active = false;
    xf.phase = '';
    audio.inXFade = false;
    fadeMaster(1, 0.25);
  }

  function scnEndXFade() {
    scnStopDeck();
    xf.active = false;
    xf.phase = '';
    audio.inXFade = false;
    fadeMaster(1, 0.08);
    xf.forHref = '';
    scnPrepareNext();
  }

  window.__SCN_XF__ = function () {
    return {
      active: xf.active, phase: xf.phase, ready: xf.ready, loading: xf.loading,
      error: xf.error, next: xf.next ? xf.next.permalink : '',
      current: scnCurrentHref(), preparedFor: xf.forHref, curId: xf.curId || 0,
      anon: xf.anon || '',
      deckTime: xf.deck ? +(+xf.deck.currentTime).toFixed(2) : null,
      deckPaused: xf.deck ? xf.deck.paused : null,
      nativeGain: gainNode() ? +gainNode().gain.value.toFixed(3) : null,
      deckGain: xf.gain ? +xf.gain.gain.value.toFixed(3) : null,
      clientId: !!scnClientId(), hls: !!(window.Hls && window.Hls.isSupported && window.Hls.isSupported())
    };
  };
  window.__SCN_NEXT_INFO__ = function () { return xf.next; };
  window.__SCN_MEDIA__ = function () {
    var el = nativeMedia();
    if (!el) return null;
    return {
      dur: isFinite(el.duration) ? +el.duration.toFixed(1) : null,
      now: isFinite(el.currentTime) ? +el.currentTime.toFixed(2) : null,
      paused: !!el.paused,
      ready: el.readyState,
      src: (el.currentSrc || el.src || '').slice(0, 60)
    };
  };

  function progress() {
    if (audio.simRemain >= 0) return { now: 0, max: audio.simRemain, remain: audio.simRemain };
    var w = document.querySelector('.playbackTimeline__progressWrapper');
    if (!w) return null;
    var now = parseFloat(w.getAttribute('aria-valuenow'));
    var max = parseFloat(w.getAttribute('aria-valuemax'));
    if (!isFinite(now) || !isFinite(max) || max <= 0) return null;
    return { now: now, max: max, remain: max - now };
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
    if (window.__SCN_DUAL_DECK_ACTIVE__) return;   // <-- ДОБАВИТЬ
    var key = trackKey();

    if (key && audio.lastKey && key !== audio.lastKey) {
      // the player moved to another track
      var wasXf = xf.active;
      audio.lastKey = key;
      audio.fadeOut = false;
      audio.advancing = false;
      audio.fadeAt = 0;
      if (wasXf) {
        if (scnKeyIsNext(key)) {
          // the second deck already carries this track: line the native
          // player up with it and blend back once both positions agree
          xf.phase = 'handoff';
          xf.startedAt = Date.now();
          xf.lastSeek = 0;
        } else {
          scnAbortXFade();
        }
      }
      if (!xf.active) {
        if (audioCfg.fadeIn > 0) {
          setMaster(0.0001, 0);
          fadeMaster(1, audioCfg.fadeIn);
        } else {
          setMaster(1, 0.12);
        }
      }
      xf.forHref = '';
      scnPrepareNext();
      return;
    }
    if (key) audio.lastKey = key;
    if (!audio.chain) return;

    if (!playing) {
      if (xf.active) scnAbortXFade();
      if (audio.fadeOut) { audio.fadeOut = false; audio.advancing = false; setMaster(1, 0.05); }
      return;
    }

    /* --- crossfade state machine --- */
    if (xf.active) {
      if (xf.phase === 'handoff') { scnHandoffTick(); return; }
      if (xf.phase === 'out') {
        if (Date.now() - xf.startedAt > 480) scnEndXFade();
        return;
      }
      if (xf.phase === 'in') {
        var pc = progress();
        var Dc = Math.min(audioCfg.fadeOut, audioCfg.fadeIn);
        // listener seeked back out of the transition — drop the deck
        if (pc && pc.remain > Dc + 2.5) scnAbortXFade();
        return;
      }
      return;
    }

    var outSec = audioCfg.fadeOut > 0 ? audioCfg.fadeOut : 0;
    if (outSec <= 0) {
      if (audio.fadeOut) { audio.fadeOut = false; audio.advancing = false; setMaster(1, 0.2); }
      return;
    }

    scnPrepareNext();

    var p = progress();
    if (!p) return;
    var remain = p.remain;

    // true crossfade: start the next deck so both tracks overlap
    var inSec = audioCfg.fadeIn > 0 ? audioCfg.fadeIn : 0;
    var D = Math.min(outSec, inSec);
    if (audioCfg.xfade && D > 0 && !audio.fadeOut && xf.ready && xf.next && canNext() && remain <= D && remain > 0.4) {
      if (scnStartXFade(remain, key)) return;
    }

    if (audio.advancing && p.now < 1.5) {
      // repeat-one restarts the same track, so the key does not change
      audio.fadeOut = false;
      audio.advancing = false;
      setMaster(0.0001, 0);
      fadeMaster(1, Math.max(0.6, audioCfg.fadeIn));
      return;
    }
    if (audio.advancing && Date.now() - audio.fadeAt > 5000) {
      audio.advancing = false;
      audio.fadeOut = false;
      setMaster(1, 0.3);
      return;
    }
    if (audio.fadeOut && remain > outSec + 1.5) {
      // the listener seeked back — cancel the fade and restore volume
      audio.fadeOut = false;
      audio.advancing = false;
      setMaster(1, 0.25);
      return;
    }
    if (remain <= 0.2) return;

    if (!audio.fadeOut && remain <= outSec && canNext()) {
      audio.fadeOut = true;
      audio.fadeAt = Date.now();
      audio.advancing = false;
      fadeMaster(0.0001, Math.max(0.3, Math.min(outSec, remain - 0.12)));
    }
    // switch tracks once the fade has reached silence, just before the end
    if (audio.fadeOut && !audio.advancing && remain <= 0.35) {
      audio.advancing = true;
      audio.fadeAt = Date.now();
      try { document.querySelector('.playControls__next').click(); } catch (e) { }
    }
  }

  installAudioHook();
  window.__SCN_AUDIO__ = audio;
  window.__SCN_AUDIO_CFG__ = audioCfg;
  window.__SCN_APPLY_AUDIO__ = function () { saveAudioCfg(); applyEq(); };
  window.__SCN_SIM_REMAIN__ = function (v) { audio.simRemain = (typeof v === 'number' && v >= 0) ? v : -1; };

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
    ['bass', 'mid', 'treble', 'fadeOut', 'fadeIn'].forEach(function (field) {
      var inp = wrap.querySelector('input[data-band="' + field + '"]');
      var lab = wrap.querySelector('[data-val="' + field + '"]');
      if (inp) inp.value = String(audioCfg[field]);
      if (!lab) return;
      if (field === 'fadeOut' || field === 'fadeIn') {
        lab.textContent = audioCfg[field] > 0 ? audioCfg[field] + t('secSuffix') : t('off');
      } else {
        lab.textContent = (audioCfg[field] > 0 ? '+' : '') + audioCfg[field] + ' ' + t('db');
      }
    });
    drawEqGraph();
    drawFadeGraph();
    var xcb = wrap.querySelector('input[data-toggle="xfade"]');
    if (xcb) xcb.checked = !!audioCfg.xfade;
  }

  /* ---------- graphs inside the settings panel ---------- */
  function canvasSetup(c) {
    if (!c) return null;
    var w = c.clientWidth || c.parentNode.clientWidth || 380;
    var h = c.clientHeight || 70;
    if (w < 20 || h < 12) return null;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    var g = c.getContext('2d');
    if (!g) return null;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    return { g: g, w: w, h: h };
  }

  function drawEqGraph() {
    var c = document.getElementById('scn-eq-graph');
    if (!c) return;
    var s = canvasSetup(c);
    if (!s) return;
    var g = s.g, w = s.w, h = s.h, i;
    g.strokeStyle = 'rgba(170, 130, 255, .12)';
    g.lineWidth = 1;
    for (i = 1; i < 4; i++) {
      g.beginPath(); g.moveTo(0, Math.round(h * i / 4) + .5); g.lineTo(w, Math.round(h * i / 4) + .5); g.stroke();
    }
    for (i = 1; i < 6; i++) {
      g.beginPath(); g.moveTo(Math.round(w * i / 6) + .5, 0); g.lineTo(Math.round(w * i / 6) + .5, h); g.stroke();
    }
    g.strokeStyle = 'rgba(255, 255, 255, .14)';
    g.beginPath(); g.moveTo(0, Math.round(h / 2) + .5); g.lineTo(w, Math.round(h / 2) + .5); g.stroke();

    var n = 150;
    var freqs = new Float32Array(n);
    for (i = 0; i < n; i++) freqs[i] = 30 * Math.pow(16000 / 30, i / (n - 1));
    var ml = new Float32Array(n), mm = new Float32Array(n), mh = new Float32Array(n);
    var pl = new Float32Array(n), pm = new Float32Array(n), ph = new Float32Array(n);
    var live = false;
    if (audio.chain) {
      try {
        audio.chain.low.getFrequencyResponse(freqs, ml, pl);
        audio.chain.mid.getFrequencyResponse(freqs, mm, pm);
        audio.chain.high.getFrequencyResponse(freqs, mh, ph);
        live = true;
      } catch (e) { live = false; }
    }
    var pts = [];
    for (i = 0; i < n; i++) {
      var db = 0;
      if (live) {
        var mag = Math.max(1e-5, ml[i] * mm[i] * mh[i]);
        db = 20 * Math.log10(mag);
      }
      db = Math.max(-15, Math.min(15, db));
      pts.push([i / (n - 1) * w, h / 2 - db / 15 * (h / 2 - 5)]);
    }
    var grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(255, 61, 159, .95)');
    grad.addColorStop(.6, 'rgba(196, 79, 255, .95)');
    grad.addColorStop(1, 'rgba(104, 160, 255, .95)');
    var fill = g.createLinearGradient(0, 0, 0, h);
    fill.addColorStop(0, 'rgba(255, 61, 159, .22)');
    fill.addColorStop(1, 'rgba(255, 61, 159, 0)');
    g.beginPath();
    g.moveTo(pts[0][0], h);
    for (i = 0; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.lineTo(w, h);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.beginPath();
    for (i = 0; i < pts.length; i++) { if (i) g.lineTo(pts[i][0], pts[i][1]); else g.moveTo(pts[i][0], pts[i][1]); }
    g.strokeStyle = grad;
    g.lineWidth = 2;
    g.shadowColor = 'rgba(255, 61, 159, .55)';
    g.shadowBlur = 8;
    g.stroke();
    g.shadowBlur = 0;
  }

  function drawFadeGraph() {
    var c = document.getElementById('scn-fade-graph');
    if (!c) return;
    var s = canvasSetup(c);
    if (!s) return;
    var g = s.g, w = s.w, h = s.h, i;
    var out = audioCfg.fadeOut, inn = audioCfg.fadeIn;
    var both = !!audioCfg.xfade && out > 0 && inn > 0;
    var pad = 6;

    g.strokeStyle = 'rgba(170, 130, 255, .12)';
    g.lineWidth = 1;
    for (i = 0; i < 4; i++) {
      g.beginPath(); g.moveTo(0, Math.round(pad + (h - pad * 2) * i / 3) + .5); g.lineTo(w, Math.round(pad + (h - pad * 2) * i / 3) + .5); g.stroke();
    }

    function curve(xFrom, xTo, up, color, alpha) {
      var n = 46, pts = [];
      for (var k = 0; k < n; k++) {
        var x = k / (n - 1);
        var e = (1 - Math.cos(Math.PI * x)) / 2; // equal-power shape
        var gain = up ? e : 1 - e;
        pts.push([xFrom + (xTo - xFrom) * x, pad + (h - pad * 2) * (1 - gain)]);
      }
      var fill = g.createLinearGradient(0, pad, 0, h);
      fill.addColorStop(0, color.replace(', 1)', ', ' + (alpha * 0.45) + ')'));
      fill.addColorStop(1, color.replace(', 1)', ', 0)'));
      g.beginPath();
      g.moveTo(pts[0][0], h);
      for (var p = 0; p < pts.length; p++) g.lineTo(pts[p][0], pts[p][1]);
      g.lineTo(pts[pts.length - 1][0], h);
      g.closePath();
      g.fillStyle = fill;
      g.fill();
      g.beginPath();
      for (var q = 0; q < pts.length; q++) { if (q) g.lineTo(pts[q][0], pts[q][1]); else g.moveTo(pts[q][0], pts[q][1]); }
      g.strokeStyle = color;
      g.lineWidth = 2;
      g.shadowColor = color;
      g.shadowBlur = 8;
      g.stroke();
      g.shadowBlur = 0;
    }

    if (both) {
      // true overlap: both tracks share one window, the louder one wins
      var ol = g.createLinearGradient(0, 0, w, 0);
      ol.addColorStop(0, 'rgba(255, 61, 159, .10)');
      ol.addColorStop(1, 'rgba(150, 110, 255, .10)');
      g.fillStyle = ol;
      g.fillRect(0, pad, w, h - pad * 2);
      curve(0, w, false, 'rgba(255, 61, 159, 1)', .55);
      curve(0, w, true, 'rgba(150, 110, 255, 1)', .55);
      g.strokeStyle = 'rgba(255, 255, 255, .30)';
      g.lineWidth = 1;
      g.setLineDash([2, 4]);
      g.beginPath();
      g.moveTo(Math.round(w / 2) + .5, pad);
      g.lineTo(Math.round(w / 2) + .5, h - pad);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = 'rgba(255, 255, 255, .6)';
      g.font = '9px Inter, Segoe UI, sans-serif';
      g.textAlign = 'center';
      g.fillText(String(Math.min(out, inn)) + ' ' + t('secSuffix').replace(/^\s+/, ''), w / 2, h - 3);
      g.textAlign = 'left';
    } else {
      var total = Math.max(1, out + 0.9 + inn);
      var xOut = out / total * w;
      var xGap = 0.9 / total * w;
      var xIn = inn / total * w;
      if (out > 0) curve(0, xOut, false, 'rgba(255, 61, 159, 1)', .55);
      else curve(0, 0.001, false, 'rgba(255, 61, 159, 1)', .55);
      if (inn > 0) curve(xOut + xGap, xOut + xGap + xIn, true, 'rgba(150, 110, 255, 1)', .55);
      else curve(w - 0.001, w, true, 'rgba(150, 110, 255, 1)', .55);

      // silent gap between the two tracks
      g.strokeStyle = 'rgba(170, 130, 255, .35)';
      g.lineWidth = 1;
      g.setLineDash([3, 4]);
      g.beginPath();
      g.moveTo(xOut, pad + (h - pad * 2));
      g.lineTo(xOut + xGap, pad + (h - pad * 2));
      g.stroke();
      g.setLineDash([]);
    }
  }

  function settingsMarkup() {
    return '<div class="scn-settings__card" role="dialog" aria-modal="true" aria-label="' + t('settingsTitle') + '">' +
        '<div class="scn-settings__head"><div><b>' + t('settingsTitle') + '</b><span>' + t('settingsSub') + '</span></div>' +
        '<button type="button" class="scn-settings__x" data-scn-close aria-label="' + t('close') + '">×</button></div>' +
        '<div class="scn-settings__body">' +
          '<div class="scn-sect"><span>' + t('eqTitle') + '</span><em>' + t('eqSub') + '</em></div>' +
          '<canvas id="scn-eq-graph" class="scn-graph scn-eq-graph" aria-hidden="true"></canvas>' +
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
          '<div class="scn-sect"><span>' + t('fadeTitle') + '</span><em>' + t('fadeSub') + '</em></div>' +
          '<div class="scn-fadebox">' +
            '<canvas id="scn-fade-graph" class="scn-graph scn-fade-graph" aria-hidden="true"></canvas>' +
            '<i class="scn-fade-sweep" aria-hidden="true"></i>' +
            '<span class="scn-fade-tag scn-fade-tag--a">' + t('fadeOutLabel') + '</span>' +
            '<span class="scn-fade-tag scn-fade-tag--b">' + t('fadeInLabel') + '</span>' +
          '</div>' +
          '<div class="scn-band scn-band--fade"><label>' + t('fadeOutLabel') + '</label><input type="range" min="0" max="12" step="1" data-band="fadeOut"><b data-val="fadeOut">' + t('off') + '</b></div>' +
          '<div class="scn-band scn-band--fade"><label>' + t('fadeInLabel') + '</label><input type="range" min="0" max="12" step="1" data-band="fadeIn"><b data-val="fadeIn">' + t('off') + '</b></div>' +
          '<label class="scn-switch"><input type="checkbox" data-toggle="xfade"><span class="scn-switch__ui"><i></i></span><span class="scn-switch__txt"><b>' + t('xfadeLabel') + '</b><em>' + t('xfadeSub') + '</em></span></label>' +
          '<p class="scn-hint">' + t('hint') + '</p>' +
          '<p class="scn-hint scn-hint--dim">' + t('hint2') + '</p>' +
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
      audioCfg.fadeOut = 0;
      audioCfg.fadeIn = 0;
      audioCfg.xfade = true;
      if (xf.active) scnAbortXFade();
      saveAudioCfg();
      applyEq();
      audio.fadeOut = false;
      audio.advancing = false;
      setMaster(1, 0.2);
      syncSettings();
    });

    var toggle = wrap.querySelector('input[data-toggle="xfade"]');
    if (toggle) toggle.addEventListener('change', function () {
      audioCfg.xfade = !!toggle.checked;
      saveAudioCfg();
      if (!audioCfg.xfade) {
        if (xf.active) scnAbortXFade();
      } else {
        xf.forHref = '';
        scnPrepareNext();
      }
      syncSettings();
    });

    var ranges = wrap.querySelectorAll('input[data-band]');
    for (var r = 0; r < ranges.length; r++) {
      (function (inp) {
        inp.addEventListener('input', function () {
          var band = inp.getAttribute('data-band');
          var v = Number(inp.value) || 0;
          if (band === 'fadeOut' || band === 'fadeIn') {
            audioCfg[band] = clampSec(v);
            if (audioCfg.fadeOut <= 0 && audio.fadeOut) {
              audio.fadeOut = false;
              setMaster(1, 0.2);
            }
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
      syncSettings();
    }
  }

  function openSettings() {
    ensureSettings();
    var wrap = document.getElementById('scn-settings');
    if (!wrap) return;
    wrap.classList.add('m-open');
    document.documentElement.classList.add('scn-settings-open');
    syncSettings();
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
    var sw = document.getElementById('scn-stats');
    if (sw && sw.classList.contains('m-open')) {
      closeStats();
      e.stopPropagation();
      return;
    }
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
    // .playControls__elements also matches [class*="play"], so use exact classes
    var btn = document.querySelector('.playControls__play') || document.querySelector('.playControl');
    if (btn) {
      if (/(^|\s)playing(\s|$)/.test(btn.className || '')) return true;
      var label = (btn.getAttribute('title') || btn.getAttribute('aria-label') || '').toLowerCase();
      if (label.indexOf('pause') >= 0 || label.indexOf('пауза') >= 0) return true;
      if (label.indexOf('play') >= 0 || label.indexOf('воспроизв') >= 0) return false;
    }
    return false;
  }
  window.__SCN_IS_PLAYING__ = isPlaying;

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

  /* ============================================================
     LISTENING STATISTICS — how long, who, what and when.
     Everything stays in localStorage of the current profile.
     ============================================================ */
  var STATS_KEY = 'scn-stats-v1';
  var stats = loadStats();
  var statsLastTick = 0, statsLastSave = 0, statsTrack = '', statsTrackSec = 0;
  var statsPeriod = 'week';
  var WD = {
    ru: ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'],
    en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  };
  var MONTHS = {
    ru: ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'],
    en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  };

  function loadStats() {
    var d = { days: {}, meta: {}, first: 0 };
    try {
      var raw = localStorage.getItem(STATS_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && o.days) {
          d.days = o.days || {};
          d.meta = o.meta || {};
          d.first = o.first || 0;
        }
      }
    } catch (e) { }
    return d;
  }
  function saveStats() { try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) { } }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function dateKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseKey(k) { var p = k.split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); }
  function addDays(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function statKey() {
    var a = document.querySelector('.playbackSoundBadge__titleLink');
    var href = (a && a.getAttribute('href')) || '';
    return href.split('?')[0].replace(/^https?:\/\/soundcloud\.com/, '');
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pruneStats() {
    var keys = Object.keys(stats.days);
    if (keys.length > 1200) {
      keys.sort();
      for (var i = 0; i < keys.length - 1200; i++) delete stats.days[keys[i]];
    }
    var mk = Object.keys(stats.meta);
    if (mk.length > 1500) {
      for (var j = 0; j < mk.length - 1500; j++) delete stats.meta[mk[j]];
    }
  }

  function tickStats() {
    var playing = isPlaying();
    if (!playing) { statsLastTick = 0; return; }
    var key = statKey();
    if (!key) return;
    var b = badge();
    if (!b.title) return;
    var now = Date.now();
    var dt = statsLastTick ? Math.min(30, (now - statsLastTick) / 1000) : 1;
    if (dt <= 0) return;
    statsLastTick = now;

    var dk = dateKey(new Date());
    var day = stats.days[dk] || (stats.days[dk] = { t: 0, k: {}, a: {}, p: 0 });
    if (!day.k) day.k = {};
    if (!day.a) day.a = {};
    day.t += dt;
    day.k[key] = (day.k[key] || 0) + dt;
    if (b.artist) day.a[b.artist] = (day.a[b.artist] || 0) + dt;

    var m = stats.meta[key] || (stats.meta[key] = { title: '', artist: '', art: '', p: 0 });
    if (b.title) m.title = b.title;
    if (b.artist) m.artist = b.artist;
    if (b.art) m.art = bigArt(b.art);

    if (key !== statsTrack) {
      statsTrack = key;
      statsTrackSec = 0;
    }
    if (statsTrackSec < 20 && statsTrackSec + dt >= 20) {
      var pm = stats.meta[statsTrack];
      if (pm) pm.p = (pm.p || 0) + 1;
      day.p = (day.p || 0) + 1;
    }
    statsTrackSec += dt;
    if (!stats.first) stats.first = now;

    if (now - statsLastSave > 5000) { statsLastSave = now; saveStats(); pruneStats(); }
  }

  function statsRange(mode) {
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    var n = mode === 'week' ? 7 : mode === 'month' ? 30 : mode === 'year' ? 365 : 0;
    var start;
    if (n > 0) start = addDays(today, -(n - 1));
    else {
      var all = Object.keys(stats.days).sort();
      start = all.length ? parseKey(all[0]) : today;
    }
    var list = [];
    for (var d = new Date(start); d <= today; d = addDays(d, 1)) list.push(dateKey(d));
    return list;
  }

  function aggregate(mode) {
    var list = statsRange(mode);
    var res = { total: 0, plays: 0, artists: {}, tracks: {}, days: [] };
    for (var i = 0; i < list.length; i++) {
      var dk = list[i], d = stats.days[dk];
      if (!d) { res.days.push({ key: dk, sec: 0 }); continue; }
      res.total += d.t || 0;
      res.plays += d.p || 0;
      res.days.push({ key: dk, sec: d.t || 0 });
      for (var a in d.a) res.artists[a] = (res.artists[a] || 0) + d.a[a];
      for (var k in d.k) res.tracks[k] = (res.tracks[k] || 0) + d.k[k];
    }
    return res;
  }

  function topN(obj, n) {
    var arr = [];
    for (var k in obj) arr.push([k, obj[k]]);
    arr.sort(function (a, b) { return b[1] - a[1]; });
    return arr.slice(0, n);
  }

  function fmtTime(sec) {
    sec = Math.round(sec || 0);
    if (sec < 60) return sec + ' ' + t('secShort');
    var m = Math.floor(sec / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
    if (d > 0) return d + ' ' + t('dayShort') + ' ' + (h % 24) + ' ' + t('hourShort');
    if (h > 0) return h + ' ' + t('hourShort') + ' ' + (m % 60) + ' ' + t('minShort');
    return m + ' ' + t('minShort');
  }

  function levelOf(sec) {
    if (!sec) return 0;
    if (sec < 300) return 1;
    if (sec < 900) return 2;
    if (sec < 1800) return 3;
    if (sec < 3600) return 4;
    return 5;
  }

  function heatHtml(agg) {
    if (!agg.days.length) return '';
    var map = {};
    for (var i = 0; i < agg.days.length; i++) map[agg.days[i].key] = agg.days[i].sec;
    var first = parseKey(agg.days[0].key);
    var end = parseKey(agg.days[agg.days.length - 1].key);

    if (statsPeriod === 'week') {
      var strip = '<div class="scn-week">';
      for (var w = 0; w < agg.days.length; w++) {
        var dk = agg.days[w].key, dt = parseKey(dk), sec = map[dk] || 0;
        strip += '<div class="scn-wday">' +
          '<span class="scn-cell scn-cell--big l' + levelOf(sec) + '" title="' + esc(dk + ' · ' + (sec ? fmtTime(sec) : t('noData'))) + '"></span>' +
          '<b>' + WD[lang][dt.getDay()] + '</b><em>' + dt.getDate() + '</em></div>';
      }
      return strip + '</div>';
    }

    var start = addDays(first, -(first.getDay() === 0 ? 6 : first.getDay() - 1));
    var cells = '', labels = '';
    var col = 0, prevMonth = -1, d = new Date(start);
    while (d <= end) {
      if (d.getMonth() !== prevMonth) {
        prevMonth = d.getMonth();
        labels += '<span style="grid-column:' + (col + 1) + '">' + MONTHS[lang][d.getMonth()] + '</span>';
      }
      for (var r = 0; r < 7; r++) {
        if (d > end) {
          cells += '<i class="scn-cell scn-cell--void"></i>';
        } else {
          var key = dateKey(d), s = map[key] || 0;
          cells += '<i class="scn-cell l' + levelOf(s) + '" title="' + esc(key + ' · ' + (s ? fmtTime(s) : t('noData'))) + '"></i>';
        }
        d = addDays(d, 1);
      }
      col++;
    }
    return '<div class="scn-heat"><div class="scn-heat-months" style="grid-template-columns:repeat(' + col + ',11px)">' + labels + '</div>' +
      '<div class="scn-heat-grid" style="grid-template-columns:repeat(' + col + ',11px)">' + cells + '</div></div>';
  }

  function statsMarkup() {
    var tabs = [['week', t('periodWeek')], ['month', t('periodMonth')], ['year', t('periodYear')], ['all', t('periodAll')]];
    var tabHtml = '';
    for (var i = 0; i < tabs.length; i++) {
      tabHtml += '<button type="button" data-stats-period="' + tabs[i][0] + '"' +
        (statsPeriod === tabs[i][0] ? ' class="m-on"' : '') + '>' + tabs[i][1] + '</button>';
    }
    return '<div class="scn-stats__card" role="dialog" aria-modal="true" aria-label="' + t('statsTitle') + '">' +
      '<div class="scn-settings__head scn-stats__head"><div><b>' + t('statsTitle') + '</b><span>' + t('statsSub') + '</span></div>' +
      '<button type="button" class="scn-settings__x" data-stats-close aria-label="' + t('close') + '">×</button></div>' +
      '<div class="scn-stats__tabs">' + tabHtml + '</div>' +
      '<div class="scn-stats__body" id="scn-stats-body"></div>' +
      '<div class="scn-settings__foot scn-stats__foot"><button type="button" class="scn-ghost" data-stats-clear>' + t('clear') + '</button>' +
      '<button type="button" class="scn-primary" data-stats-close>' + t('close') + '</button></div></div>';
  }

  function renderStatsBody() {
    var body = document.getElementById('scn-stats-body');
    if (!body) return;
    var tabs = document.querySelectorAll('[data-stats-period]');
    for (var t0 = 0; t0 < tabs.length; t0++) {
      tabs[t0].classList.toggle('m-on', tabs[t0].getAttribute('data-stats-period') === statsPeriod);
    }

    var agg = aggregate(statsPeriod);
    var tracks = topN(agg.tracks, 8);
    var artists = topN(agg.artists, 5);
    var html = '';

    if (agg.total < 1) {
      html = '<div class="scn-empty">' + t('empty') + '</div>';
    } else {
      html += '<div class="scn-cards">' +
        '<div class="scn-card"><span>' + t('statTime') + '</span><b>' + fmtTime(agg.total) + '</b><i class="scn-card-glow"></i></div>' +
        '<div class="scn-card"><span>' + t('statTracks') + '</span><b>' + Object.keys(agg.tracks).length + '</b></div>' +
        '<div class="scn-card"><span>' + t('statArtists') + '</span><b>' + Object.keys(agg.artists).length + '</b></div>' +
        '<div class="scn-card"><span>' + t('statPlays') + '</span><b>' + agg.plays + '</b></div>' +
        '</div>';

      html += '<div class="scn-cols"><div class="scn-panel"><h4>' + t('topArtists') + '</h4><ol class="scn-rows">';
      var maxA = artists.length ? artists[0][1] : 1;
      for (var a = 0; a < artists.length; a++) {
        html += '<li><span class="scn-rank">' + (a + 1) + '</span>' +
          '<span class="scn-row-main"><b>' + esc(artists[a][0]) + '</b></span>' +
          '<span class="scn-row-bar"><i style="width:' + Math.max(3, Math.round(artists[a][1] / maxA * 100)) + '%"></i></span>' +
          '<span class="scn-row-time">' + fmtTime(artists[a][1]) + '</span></li>';
      }
      html += '</ol></div>';

      html += '<div class="scn-panel"><h4>' + t('topTracks') + '</h4><ol class="scn-rows scn-rows--tracks">';
      var maxT = tracks.length ? tracks[0][1] : 1;
      for (var tr = 0; tr < tracks.length; tr++) {
        var key = tracks[tr][0], meta = stats.meta[key] || {};
        html += '<li><span class="scn-rank">' + (tr + 1) + '</span>' +
          (meta.art ? '<i class="scn-art" style="background-image:url(&quot;' + esc(meta.art) + '&quot;)"></i>' : '<i class="scn-art"></i>') +
          '<span class="scn-row-main"><b>' + esc(meta.title || key) + '</b><em>' + esc(meta.artist || '') + '</em></span>' +
          '<span class="scn-row-bar"><i style="width:' + Math.max(3, Math.round(tracks[tr][1] / maxT * 100)) + '%"></i></span>' +
          '<span class="scn-row-time">' + fmtTime(tracks[tr][1]) + '</span></li>';
      }
      html += '</ol></div></div>';
    }

    html += '<div class="scn-panel scn-panel--heat"><h4>' + t('activity') + '</h4>' + heatHtml(agg) +
      '<div class="scn-legend"><span>' + t('less') + '</span>' +
      '<i class="scn-cell l0"></i><i class="scn-cell l1"></i><i class="scn-cell l2"></i><i class="scn-cell l3"></i><i class="scn-cell l4"></i><i class="scn-cell l5"></i>' +
      '<span>' + t('more') + '</span></div></div>';

    body.innerHTML = html;
  }

  function ensureStats() {
    if (document.getElementById('scn-stats') || !document.body) return;
    var wrap = document.createElement('div');
    wrap.id = 'scn-stats';
    wrap.className = 'scn-stats';
    wrap.innerHTML = statsMarkup();
    document.body.appendChild(wrap);

    wrap.addEventListener('click', function (e) { if (e.target === wrap) closeStats(); });
    var closers = wrap.querySelectorAll('[data-stats-close]');
    for (var i = 0; i < closers.length; i++) closers[i].addEventListener('click', closeStats);

    var tabs = wrap.querySelectorAll('[data-stats-period]');
    for (var j = 0; j < tabs.length; j++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          statsPeriod = btn.getAttribute('data-stats-period');
          renderStatsBody();
        });
      })(tabs[j]);
    }

    var clear = wrap.querySelector('[data-stats-clear]');
    if (clear) clear.addEventListener('click', function () {
      if (clear.getAttribute('data-armed') === '1') {
        stats = { days: {}, meta: {}, first: 0 };
        saveStats();
        renderStatsBody();
        clear.removeAttribute('data-armed');
        clear.textContent = t('clear');
        return;
      }
      clear.setAttribute('data-armed', '1');
      clear.textContent = t('clearSure');
      setTimeout(function () {
        if (clear) { clear.removeAttribute('data-armed'); clear.textContent = t('clear'); }
      }, 3200);
    });
  }

  function openStats() {
    closeSettings();
    ensureStats();
    var wrap = document.getElementById('scn-stats');
    if (!wrap) return;
    wrap.classList.add('m-open');
    document.documentElement.classList.add('scn-stats-open');
    renderStatsBody();
  }

  function closeStats() {
    var wrap = document.getElementById('scn-stats');
    if (wrap) wrap.classList.remove('m-open');
    document.documentElement.classList.remove('scn-stats-open');
  }

  function rebuildStats() {
    var wrap = document.getElementById('scn-stats');
    var wasOpen = !!(wrap && wrap.classList.contains('m-open'));
    if (wrap) wrap.parentNode.removeChild(wrap);
    ensureStats();
    if (wasOpen) {
      var fresh = document.getElementById('scn-stats');
      if (fresh) fresh.classList.add('m-open');
      renderStatsBody();
    }
  }

  var SCN_STATS_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.4 13.6V9.2M6.2 13.6V4.8M10 13.6V7M13.8 13.6V2.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

  function ensureHeaderStats() {
    var left = document.querySelector('.header__left');
    if (!left) return;
    var b = document.getElementById('scn-stats-link');
    if (!b) {
      b = document.createElement('button');
      b.type = 'button';
      b.id = 'scn-stats-link';
      b.className = 'scn-home-link scn-stats-link';
      b.innerHTML = SCN_STATS_ICON + '<span></span>';
      b.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        openStats();
      });
      left.appendChild(b);
    }
    b.title = t('statsTitle');
    b.setAttribute('aria-label', t('statsTitle'));
    var sp = b.querySelector('span');
    if (sp) sp.textContent = t('stats');
  }

  window.__SCN_STATS__ = stats;
  window.__SCN_TICK_STATS__ = tickStats;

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
      ensureHeaderStats();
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
  setInterval(tickStats, 1000);
  // the transition needs a finer clock than the 800 ms UI tick
  setInterval(function () {
    if (audio.chain && (audioCfg.fadeOut > 0 || audioCfg.fadeIn > 0 || xf.active)) {
      try { tickAudio(isPlaying()); } catch (e) { }
    }
  }, 150);
  window.addEventListener('pagehide', function () { saveStats(); });
  window.addEventListener('beforeunload', function () { saveStats(); });
  window.addEventListener('popstate', schedule);
  window.addEventListener('hashchange', schedule);
  document.addEventListener('visibilitychange', schedule);

  /* expose for host-side re-application */
  window.__SCN_TICK__ = tick;
/* ---------- DUAL_DECK boot & debug ---------- */

window.DUAL_DECK = DUAL_DECK;

window.__SCN_DD_START__ = function () {
  console.log('[DualDeck] manual start');
  return DUAL_DECK.start().catch(function (err) {
    DUAL_DECK.stop(); 
    console.error('[DualDeck] manual start failed:', (err && err.message) || err);
    throw err;
  });
};
window.__SCN_DD_STOP__ = function () {
  console.log('[DualDeck] manual stop');
  DUAL_DECK.stop();
};

document.addEventListener('click', function bootDualDeck() {
  var dbg;
  try { dbg = DUAL_DECK._debug(); } catch (err) {
    console.warn('[DualDeck] _debug failed:', err);
    return;
  }
  if (dbg.running) return;
  console.log('[DualDeck] click detected, starting...');
  DUAL_DECK.start().catch(function (err) {
    console.error('[DualDeck] boot failed:', (err && err.message) || err);
  });
}, false);

document.addEventListener('keydown', function (e) {
  if (e.shiftKey && (e.key === 'D' || e.key === 'd')) {
    e.preventDefault();
    var dbg = DUAL_DECK._debug();
    if (dbg.running) DUAL_DECK.stop();
    else DUAL_DECK.start().catch(function (err) {
      console.error('[DualDeck] hotkey start failed:', (err && err.message) || err);
    });
  }
}, false);

console.log('[DualDeck] module ready, use __SCN_DD_START__() or Shift+D');
})();


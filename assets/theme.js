/* SoundCloud Neon — runtime injection (self-healing, runs on every document) */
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
      if (String(el.id || '').indexOf('scn-deck') === 0) return el;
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
      if (!el || String(el.id || '').indexOf('scn-deck') === 0) continue;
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
  var netTime = [];
  function logNet(url) {
    try {
      var s = String(url || '');
      if (s.indexOf('api-v2.soundcloud.com') < 0) return;
      if (netLog.length > 160) { netLog.shift(); netTime.shift(); }
      netLog.push(s);
      netTime.push(Date.now());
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
  window.__SCN_NET_T__ = netTime;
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
      settingsTitle: 'Настройки',
      settingsSub: 'звук, переходы и оформление',
      tabAudio: 'Звук', tabLook: 'Оформление',
      lookBg: 'Фон', lookBgSub: 'своя фотография за интерфейсом',
      lookNoPhoto: 'Выбери изображение — оно станет фоном приложения',
      lookPick: 'Выбрать фото', lookClear: 'Убрать',
      lookBlur: 'Размытие', lookDim: 'Затемнение',
      lookScheme: 'Цветовая схема', lookSchemeSub: 'акценты и фон интерфейса',
      low: 'Низкие', mid: 'Средние', high: 'Высокие',
      flat: 'Плоско', bass: 'Басы', vocal: 'Вокал', edm: 'Электро',
      presetNightcore: 'Найткор', presetLofi: 'Ло-фай', presetRock: 'Рок', presetClub: 'Клуб',
      eqTitle: 'Эквалайзер', eqSub: '10 полос, живая амплитудно-частотная кривая',
      playbackTitle: 'Скорость и тон', playbackSub: 'темп и высота звука',
      speedLabel: 'Скорость', pitchLabel: 'Тон',
      pitchValue: 'полутона', speedValue: '×',
      pitchHint: 'Тон сдвигает высоту вместе с темпом, как в найткоре. Нулевой тон — обычная скорость с сохранением высоты.',
      fadeTitle: 'Переход между треками', fadeSub: 'отдельно затухание и нарастание',
      fadeOutLabel: 'Затухание', fadeInLabel: 'Нарастание',
      curveTitle: 'Кривая перехода', curveSub: 'как перетекает громкость',
      curveEqual: 'Equal-power', curveLinear: 'Линейная', curveS: 'S-кривая',
      smartLabel: 'Умный переход', smartSub: 'длина окна подбирается по BPM',
      analysisIdle: 'BPM и тональность появятся после нескольких секунд воспроизведения',
      bpmLabel: 'BPM', keyLabel: 'тональность', analysisOn: 'анализ',
      searchTitle: 'Быстрый поиск', searchPh: 'Трек, артист или ссылка…',
      searchHint: 'Ctrl+K — открыть · ↑↓ — выбрать · Enter — перейти',
      searchEmpty: 'Ничего не найдено', searchHistory: 'Недавние запросы',
      searchTracks: 'Треки', searchPeople: 'Артисты', searchClear: 'Очистить',
      islandTitle: 'Свернуть в остров', islandExpand: 'Развернуть',
      islandLive: 'Сейчас играет', islandHide: 'В панель задач', widgetsTitle: 'Виджеты на рабочем столе',
      widgetsSub: 'часы, текущий трек и статистика дня',
      crossfade: 'Плавный переход', off: 'выкл', secSuffix: ' с', db: 'дБ',
      xfadeLabel: 'Наложение треков',
      xfadeSub: 'следующий трек входит поверх текущего',
      hint: 'Текущий трек продолжается на скрытом деке, а следующий стартует сразу и входит поверх него: громкость перетекает без паузы. 0 — выключено.',
      hint2: 'Уходящий трек доигрывает на скрытом деке через hls.js, следующий запускается сам и плавно входит. Если дек не успел загрузиться, остаётся затухание без провала.',
      reset: 'Сбросить', done: 'Готово', close: 'Закрыть', langLabel: 'Язык',
      stats: 'Статистика', statsTitle: 'Статистика прослушивания',
      statsSub: 'Время, артисты, треки и активность по дням',
      tabStats: 'Статистика',
      lyrics: 'Текст песни', lyricsTitle: 'Текст песни',
      lyricsSub: 'поиск через Genius', lyricsLoading: 'Ищу текст на Genius…',
      lyricsEmpty: 'Текст не найден. Попробуй открыть трек, у которого есть страница на Genius.',
      lyricsError: 'Не удалось получить текст. Проверь подключение к сети.',
      lyricsOpen: 'Открыть на Genius', lyricsInstrumental: 'Это инструментал — текста нет.',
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
      settingsTitle: 'Settings',
      settingsSub: 'sound, transitions and appearance',
      tabAudio: 'Sound', tabLook: 'Appearance',
      lookBg: 'Background', lookBgSub: 'your own photo behind the interface',
      lookNoPhoto: 'Pick an image — it will become the app background',
      lookPick: 'Choose photo', lookClear: 'Remove',
      lookBlur: 'Blur', lookDim: 'Darken',
      lookScheme: 'Colour scheme', lookSchemeSub: 'accents and interface background',
      low: 'Bass', mid: 'Mid', high: 'Treble',
      flat: 'Flat', bass: 'Bass', vocal: 'Vocal', edm: 'EDM',
      presetNightcore: 'Nightcore', presetLofi: 'Lo-fi', presetRock: 'Rock', presetClub: 'Club',
      eqTitle: 'Equalizer', eqSub: '10 bands, live frequency response',
      playbackTitle: 'Speed and pitch', playbackSub: 'tempo and pitch of the sound',
      speedLabel: 'Speed', pitchLabel: 'Pitch',
      pitchValue: 'semitones', speedValue: '×',
      pitchHint: 'Pitch shifts the height together with the tempo, like nightcore. Zero pitch keeps the key while changing speed.',
      fadeTitle: 'Track transition', fadeSub: 'fade-out and fade-in separately',
      fadeOutLabel: 'Fade out', fadeInLabel: 'Fade in',
      curveTitle: 'Crossfade curve', curveSub: 'how the volume flows over',
      curveEqual: 'Equal-power', curveLinear: 'Linear', curveS: 'S-curve',
      smartLabel: 'Smart transition', smartSub: 'the window length follows the BPM',
      analysisIdle: 'BPM and key appear after a few seconds of playback',
      bpmLabel: 'BPM', keyLabel: 'key', analysisOn: 'analysis',
      searchTitle: 'Quick search', searchPh: 'Track, artist or link…',
      searchHint: 'Ctrl+K — open · ↑↓ — select · Enter — go',
      searchEmpty: 'Nothing found', searchHistory: 'Recent searches',
      searchTracks: 'Tracks', searchPeople: 'Artists', searchClear: 'Clear',
      islandTitle: 'Collapse to island', islandExpand: 'Expand',
      islandLive: 'Now playing', islandHide: 'To taskbar', widgetsTitle: 'Desktop widgets',
      widgetsSub: 'clock, current track and today\'s stats',
      crossfade: 'Smooth transition', off: 'off', secSuffix: ' s', db: 'dB',
      xfadeLabel: 'Overlap tracks',
      xfadeSub: 'the next track rises over the current one',
      hint: 'The outgoing track keeps playing on a silent deck while the real next track starts and blends in: volume flows over with no pause. 0 — off.',
      hint2: 'The outgoing track runs on a hidden hls.js deck, the player starts the next one itself and it fades in. If the deck is not loaded in time, a gap-free fade remains.',
      reset: 'Reset', done: 'Done', close: 'Close', langLabel: 'Language',
      stats: 'Statistics', statsTitle: 'Listening statistics',
      statsSub: 'Time, artists, tracks and daily activity',
      tabStats: 'Statistics',
      lyrics: 'Lyrics', lyricsTitle: 'Lyrics',
      lyricsSub: 'search via Genius', lyricsLoading: 'Searching Genius…',
      lyricsEmpty: 'No lyrics found. Try a track that has a Genius page.',
      lyricsError: 'Could not load lyrics. Check your connection.',
      lyricsOpen: 'Open on Genius', lyricsInstrumental: 'This track is instrumental — no lyrics.',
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

  /* ============================================================
     LOOK — user background photo, blur/dim and alternative colour
     schemes. Everything is applied through the same CSS variables
     the theme already uses, so the whole UI follows the palette.
     ============================================================ */
  var LOOK_KEY = 'scn-look-v1';
  var SCHEMES = {
    neon:     { name: 'Neon',     a1: '#ff2d95', a2: '#8b3dff', c1: '#a04bff', c2: '#5ee7ff', bg: '#05030a', bg2: '#0a0614', surface: '#0c0818', surface2: '#191026', text: '#f3efff', muted: '#a79dc6', link: '#ff7fc6', line: '170, 130, 255' },
    midnight: { name: 'Midnight', a1: '#4f8cff', a2: '#2a3bff', c1: '#6b5bff', c2: '#54e0ff', bg: '#04060f', bg2: '#070b1c', surface: '#0b1024', surface2: '#131a36', text: '#eef3ff', muted: '#9aa6c8', link: '#8fbcff', line: '110, 140, 255' },
    ocean:    { name: 'Ocean',    a1: '#00c2b8', a2: '#0a7cff', c1: '#15b7c9', c2: '#6cf0d0', bg: '#03100f', bg2: '#061a1b', surface: '#08201f', surface2: '#0e2c2b', text: '#eafcf8', muted: '#8fbab3', link: '#7ff0dc', line: '90, 200, 190' },
    sunset:   { name: 'Sunset',   a1: '#ff6a3d', a2: '#d61f7a', c1: '#ff9a3d', c2: '#ffd166', bg: '#0f0604', bg2: '#1a0a0a', surface: '#21100d', surface2: '#2e1812', text: '#fff1e8', muted: '#c9a596', link: '#ffb08a', line: '255, 138, 106' },
    emerald:  { name: 'Emerald',  a1: '#31d97b', a2: '#0e9f6e', c1: '#2bd4a0', c2: '#a6ff9c', bg: '#030d08', bg2: '#06160d', surface: '#0a1e13', surface2: '#112a1b', text: '#ecfff3', muted: '#93b8a2', link: '#7bf0b0', line: '106, 217, 160' },
    candy:    { name: 'Candy',    a1: '#ff5fb0', a2: '#8a5bff', c1: '#ff7ae0', c2: '#7bd6ff', bg: '#0b0611', bg2: '#140a1e', surface: '#1b0f28', surface2: '#271638', text: '#fff0fb', muted: '#bfa6c9', link: '#ffa6d8', line: '209, 154, 255' },
    mono:     { name: 'Mono',     a1: '#e6e6e6', a2: '#8a8a8a', c1: '#bdbdbd', c2: '#ffffff', bg: '#070707', bg2: '#0d0d0d', surface: '#141414', surface2: '#1d1d1d', text: '#f5f5f5', muted: '#a8a8a8', link: '#dcdcdc', line: '154, 154, 154' },
    amber:    { name: 'Amber',    a1: '#ffb020', a2: '#ff6a00', c1: '#ffc85a', c2: '#ffe08a', bg: '#0d0803', bg2: '#171006', surface: '#20170a', surface2: '#2c2010', text: '#fff7e8', muted: '#c7b394', link: '#ffd08a', line: '224, 176, 96' },
    rose:     { name: 'Rose',     a1: '#f43f5e', a2: '#c026d3', c1: '#fb7185', c2: '#f9a8d4', bg: '#0d040a', bg2: '#170812', surface: '#210b19', surface2: '#2d1022', text: '#fff0f6', muted: '#c9a0b6', link: '#ff9ac0', line: '224, 122, 154' }
  };
  var SCHEME_ORDER = ['neon', 'midnight', 'ocean', 'sunset', 'emerald', 'candy', 'mono', 'amber', 'rose'];

  function rgbOf(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    var n = parseInt(h, 16);
    if (!isFinite(n)) return '255, 255, 255';
    return ((n >> 16) & 255) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255);
  }

  function loadLook() {
    var d = { scheme: 'neon', photo: '', blur: 18, dim: 55, widgets: false };
    try {
      var raw = localStorage.getItem(LOOK_KEY);
      if (raw) {
        var o = JSON.parse(raw) || {};
        if (o.scheme && SCHEMES[o.scheme]) d.scheme = o.scheme;
        if (typeof o.photo === 'string' && o.photo.indexOf('data:image/') === 0) d.photo = o.photo;
        var b = Number(o.blur); if (isFinite(b)) d.blur = Math.max(0, Math.min(40, b));
        var m = Number(o.dim); if (isFinite(m)) d.dim = Math.max(0, Math.min(85, m));
        d.widgets = o.widgets === true;
      }
    } catch (e) { }
    return d;
  }
  var lookCfg = loadLook();
  var lookBooted = false;

  function saveLook() { try { localStorage.setItem(LOOK_KEY, JSON.stringify(lookCfg)); } catch (e) { } }

  function applyLook() {
    var s = SCHEMES[lookCfg.scheme] || SCHEMES.neon;
    var root = document.documentElement;
    function set(k, v) { try { root.style.setProperty(k, v); } catch (e) { } }

    set('--scn-pink', s.a1);
    set('--scn-pink-rgb', rgbOf(s.a1));
    set('--scn-grad-a', s.a1);
    set('--scn-grad-a-rgb', rgbOf(s.a1));
    set('--scn-grad-b', s.a2);
    set('--scn-grad-b-rgb', rgbOf(s.a2));
    set('--scn-violet', s.c1);
    set('--scn-violet-rgb', rgbOf(s.c1));
    set('--scn-cyan', s.c2);
    set('--scn-cyan-rgb', rgbOf(s.c2));
    set('--scn-bg', s.bg);
    set('--scn-bg-2', s.bg2);
    set('--scn-surface', s.surface);
    set('--scn-surface-2', s.surface2);
    set('--scn-surface-2-rgb', rgbOf(s.surface2));
    set('--scn-text', s.text);
    set('--scn-muted', s.muted);
    set('--scn-link', s.link);
    set('--scn-link-rgb', rgbOf(s.link));
    set('--scn-line-rgb', s.line);
    set('--scn-line', 'rgba(' + s.line + ', 0.16)');
    set('--scn-panel', 'rgba(' + rgbOf(s.surface) + ', 0.66)');
    set('--scn-grad', 'linear-gradient(100deg, ' + s.a1 + ', ' + s.c1 + ' 55%, ' + s.c2 + ')');
    set('--scn-grad-btn', 'linear-gradient(135deg, ' + s.a1 + ', ' + s.a2 + ')');
    set('--scn-photo-blur', lookCfg.blur + 'px');
    set('--scn-photo-dim', (lookCfg.dim / 100).toFixed(2));
    set('--scn-photo', lookCfg.photo ? 'url("' + lookCfg.photo + '")' : 'none');

    try { root.classList.toggle('scn-has-photo', !!lookCfg.photo); } catch (e) { }

    var ub = document.getElementById('scn-userbg');
    if (!ub && document.body) {
      ub = document.createElement('div');
      ub.id = 'scn-userbg';
      ub.innerHTML = '<i></i><b></b>';
      document.body.insertBefore(ub, document.body.firstChild);
    }
    if (ub) {
      var img = ub.querySelector('i');
      if (img) img.style.backgroundImage = lookCfg.photo ? 'url("' + lookCfg.photo + '")' : 'none';
    }
    postBar();
    postWidgetsSetting();
  }

  function postWidgetsSetting() {
    try {
      if (window.chrome && chrome.webview && chrome.webview.postMessage) {
        chrome.webview.postMessage('scnwidgets|' + (lookCfg.widgets ? '1' : '0'));
      }
    } catch (e) { }
  }

  /* Diagnostics / probe hooks. */
  window.__SCN_LOOK__ = lookCfg;
  window.__SCN_APPLY_LOOK__ = function () { saveLook(); applyLook(); syncLook(); };

  /* Keep the native title bar in step with the selected palette and photo. */
  function postBar() {
    try {
      if (!(window.chrome && chrome.webview && chrome.webview.postMessage)) return;
      var s = SCHEMES[lookCfg.scheme] || SCHEMES.neon;
      chrome.webview.postMessage('scnbar|' + JSON.stringify({
        scheme: lookCfg.scheme, bg: s.bg, text: s.text, muted: s.muted,
        a1: s.a1, a2: s.a2, c1: s.c1,
        blur: lookCfg.blur, dim: lookCfg.dim,
        photo: lookCfg.photo || ''
      }));
    } catch (e) { }
  }

  function readLookPhoto(file) {
    if (!file) return;
    try {
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          var max = 1100;
          var w = img.width || 1, h = img.height || 1;
          var k = Math.min(1, max / Math.max(w, h));
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(w * k));
          c.height = Math.max(1, Math.round(h * k));
          var g = c.getContext('2d');
          if (g) g.drawImage(img, 0, 0, c.width, c.height);
          var url = '';
          try { url = c.toDataURL('image/jpeg', 0.78); } catch (e) { url = String(fr.result || ''); }
          if (url) { lookCfg.photo = url; saveLook(); applyLook(); syncLook(); }
        };
        img.src = String(fr.result || '');
      };
      fr.readAsDataURL(file);
    } catch (e) { }
  }

  function syncLook() {
    var wrap = document.getElementById('scn-settings');
    if (!wrap) return;
    var pv = document.getElementById('scn-look-preview');
    if (pv) {
      pv.style.backgroundImage = lookCfg.photo ? 'url("' + lookCfg.photo + '")' : '';
      var empty = pv.querySelector('.scn-photo__empty');
      if (lookCfg.photo && empty) pv.removeChild(empty);
      if (!lookCfg.photo && !empty) {
        empty = document.createElement('span');
        empty.className = 'scn-photo__empty';
        empty.textContent = t('lookNoPhoto');
        pv.appendChild(empty);
      }
    }
    var fields = ['blur', 'dim'];
    for (var f = 0; f < fields.length; f++) {
      var k = fields[f];
      var inp = wrap.querySelector('input[data-look="' + k + '"]');
      var val = wrap.querySelector('[data-lookval="' + k + '"]');
      if (inp) inp.value = String(lookCfg[k]);
      if (val) val.textContent = lookCfg[k] + (k === 'blur' ? ' px' : ' %');
    }
    var chips = wrap.querySelectorAll('[data-scheme]');
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.toggle('m-on', chips[i].getAttribute('data-scheme') === lookCfg.scheme);
    }
    var wg = wrap.querySelector('input[data-toggle="widgets"]');
    if (wg) wg.checked = !!lookCfg.widgets;
  }

  function applyLang() {
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) { }
    try { document.documentElement.lang = lang; } catch (e) { }
    var own = document.getElementById('scn-home-link');
    if (own) { own.title = t('homeTitle'); var sp = own.querySelector('span'); if (sp) sp.textContent = t('home'); }
    var labels = [['scn-expand', 'expand'], ['scn-gear', 'gear'], ['scn-collapse', 'collapse'], ['scn-home', 'homeTitle'], ['scn-lyrics-btn', 'lyricsTitle']];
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
  var EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  var EQ_SHORT = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
  var CURVES = ['equal', 'linear', 's'];
  var FLAT_BANDS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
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

  function clampSpeed(v) {
    v = Number(v);
    if (!isFinite(v)) return 1;
    return Math.max(0.5, Math.min(2, Math.round(v * 100) / 100));
  }

  function clampPitch(v) {
    v = Number(v);
    if (!isFinite(v)) return 0;
    return Math.max(-12, Math.min(12, Math.round(v)));
  }

  function loadAudioCfg() {
    var d = {
      bands: FLAT_BANDS.slice(), speed: 1, pitch: 0,
      curve: 'equal', smart: false,
      fadeOut: 4, fadeIn: 3, xfade: true
    };
    try {
      var raw = localStorage.getItem(AUDIO_KEY);
      if (raw) {
        var o = JSON.parse(raw) || {};
        d.xfade = o.xfade !== false;
        if (o.bands && o.bands.length === 10) {
          for (var i = 0; i < 10; i++) d.bands[i] = clampDb(o.bands[i]);
        } else {
          // migrate the old three-band setting onto the new ladder
          var b = clampDb(o.bass), m = clampDb(o.mid), h = clampDb(o.treble);
          d.bands = [b, b, b * 0.6, m * 0.4, m, m, m, h * 0.5, h, h];
          for (var j = 0; j < 10; j++) d.bands[j] = clampDb(d.bands[j]);
        }
        d.speed = o.speed != null ? clampSpeed(o.speed) : 1;
        d.pitch = o.pitch != null ? clampPitch(o.pitch) : 0;
        d.curve = CURVES.indexOf(o.curve) >= 0 ? o.curve : 'equal';
        d.smart = o.smart === true;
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
          var bands = [], prev = null;
          for (var bi = 0; bi < EQ_FREQS.length; bi++) {
            var f = ctx.createBiquadFilter();
            f.type = (bi === 0) ? 'lowshelf' : (bi === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking');
            f.frequency.value = bi === 0 ? 60 : (bi === EQ_FREQS.length - 1 ? 12000 : EQ_FREQS[bi]);
            f.Q.value = 1.1;
            f.gain.value = 0;
            bands.push(f);
            if (prev) prev.connect(f);
            prev = f;
          }
          var low = bands[0];
          var mid = bands[5];
          var high = bands[9];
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
          high.connect(limiter);
          limiter.connect(master);
          try {
            analyser = ctx.createAnalyser();
            analyser.fftSize = 2048;
            analyser.smoothingTimeConstant = 0.8;
            origConnect.call(master, analyser);
            origConnect.call(analyser, ctx.destination);
          } catch (e) {
            analyser = null;
            origConnect.call(master, ctx.destination);
          }
          ctx.__scnChain = {
            bands: bands, low: low, mid: mid, high: high,
            limiter: limiter, master: master, nativeGain: nativeGain, analyser: analyser
          };
          audio.ctx = ctx;
          audio.chain = ctx.__scnChain;
          audio.analyser = analyser;
          applyEq();
          applyRate();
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
  /* ============================================================
     BPM / KEY ESTIMATE — a coarse real-time analysis of the master
     bus. It never changes playback; it only feeds the smart
     crossfade window and the little readout in the audio settings.
     ============================================================ */
  var ANALYSIS_KEY = 'scn-analysis-v1';
  var NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var KRUM_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  var KRUM_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  var analysis = {
    bpm: 0, key: '', conf: 0, buffer: [], lastRms: 0,
    chroma: new Float32Array(12), chromaN: 0, keyAt: 0, bpmAt: 0,
    track: '', td: null, freq: null, lastKeyAt: 0
  };

  function analysisMap() {
    try { return JSON.parse(localStorage.getItem(ANALYSIS_KEY) || '{}') || {}; } catch (e) { return {}; }
  }

  function analysisSave() {
    var key = trackKey();
    if (!key || (!analysis.bpm && !analysis.key)) return;
    try {
      var map = analysisMap();
      map[key] = { bpm: analysis.bpm || 0, key: analysis.key || '' };
      var keys = Object.keys(map);
      if (keys.length > 800) { for (var i = 0; i < keys.length - 800; i++) delete map[keys[i]]; }
      localStorage.setItem(ANALYSIS_KEY, JSON.stringify(map));
    } catch (e) { }
  }

  function analysisBpm() {
    if (analysis.bpm > 0) return analysis.bpm;
    var hit = analysisMap()[trackKey()];
    return hit && hit.bpm ? hit.bpm : 0;
  }

  function analysisReset() {
    analysis.buffer = [];
    analysis.lastRms = 0;
    analysis.chroma = new Float32Array(12);
    analysis.chromaN = 0;
    analysis.bpm = 0;
    analysis.key = '';
    analysis.conf = 0;
    analysis.track = trackKey();
    analysis.lastKeyAt = 0;
    var hit = analysisMap()[analysis.track];
    if (hit) { analysis.bpm = hit.bpm || 0; analysis.key = hit.key || ''; }
    syncAnalysis();
  }

  function syncAnalysis() {
    var box = document.getElementById('scn-analysis');
    if (!box) return;
    var bpm = analysisBpm();
    var key = analysis.key || '';
    if (!bpm && !key) {
      box.innerHTML = '<span class="scn-analysis__idle">' + t('analysisIdle') + '</span>';
      return;
    }
    var bits = [];
    if (bpm) bits.push('<span class="scn-analysis__tag">' + t('bpmLabel') + ' <b>≈' + bpm + '</b></span>');
    if (key) bits.push('<span class="scn-analysis__tag">' + t('keyLabel') + ' <b>' + key + '</b></span>');
    box.innerHTML = bits.join('') + (analysis.conf > 0 ? '<em>' + t('analysisOn') + ' ' + Math.round(analysis.conf * 100) + '%</em>' : '');
  }

  function sampleAnalysis() {
    if (!audio.analyser || !audio.ctx || !isPlaying()) return;
    var now = Date.now();
    if (now - analysis.keyAt < 260) return;
    analysis.keyAt = now;
    try {
      var a = audio.analyser;
      if (!analysis.td || analysis.td.length !== a.fftSize) analysis.td = new Float32Array(a.fftSize);
      a.getFloatTimeDomainData(analysis.td);
      var sum = 0, n = analysis.td.length;
      for (var i = 0; i < n; i += 2) sum += analysis.td[i] * analysis.td[i];
      var rms = Math.sqrt(sum / Math.max(1, n / 2));
      var onset = Math.max(0, rms - analysis.lastRms * 1.06);
      analysis.lastRms = rms;
      var key = trackKey();
      if (key && key !== analysis.track) analysisReset();
      if (rms > 0.002) analysis.buffer.push({ t: now, e: onset, r: rms });
      var cut = now - 14000;
      while (analysis.buffer.length && analysis.buffer[0].t < cut) analysis.buffer.shift();
      if (analysis.buffer.length > 60 && now - analysis.bpmAt > 2000) {
        analysis.bpmAt = now;
        estimateBpm();
      }

      // chroma for the key readout
      if (!analysis.freq || analysis.freq.length !== a.frequencyBinCount) analysis.freq = new Uint8Array(a.frequencyBinCount);
      a.getByteFrequencyData(analysis.freq);
      var nyq = audio.ctx.sampleRate / 2;
      var bins = analysis.freq.length;
      for (var b = 1; b < bins; b++) {
        var hz = b * nyq / bins;
        if (hz < 55 || hz > 2600) continue;
        var pc = Math.round(12 * Math.log(hz / 440) / Math.LN2) % 12;
        if (pc < 0) pc += 12;
        analysis.chroma[pc] += (analysis.freq[b] / 255);
      }
      analysis.chromaN++;
      if (analysis.chromaN >= 80 && now - analysis.keyAt > 900 && now - analysis.lastKeyAt > 8000) {
        analysis.lastKeyAt = now;
        estimateKey();
      }
    } catch (e) { }
  }

  function estimateBpm() {
    var env = analysis.buffer;
    if (env.length < 40) return;
    var t0 = env[0].t, t1 = env[env.length - 1].t;
    var span = Math.max(1, t1 - t0);
    var dt = 0.04;
    var n = Math.max(32, Math.min(600, Math.round(span / 1000 / dt)));
    var grid = new Float32Array(n);
    for (var i = 0; i < env.length; i++) {
      var idx = Math.round((env[i].t - t0) / 1000 / dt);
      if (idx >= 0 && idx < n) {
        var w = Math.max(0, 1 - Math.abs((env[i].t - t0) / 1000 / dt - idx));
        grid[idx] += env[i].e * w;
      }
    }
    var mean = 0;
    for (var g = 0; g < n; g++) mean += grid[g];
    mean /= n;
    if (mean < 1e-5) return;

    var best = 0, bestScore = -1;
    for (var bpm = 70; bpm <= 185; bpm += 0.5) {
      var lag = Math.round((60 / bpm) / dt);
      if (lag < 2 || lag >= n - 8) continue;
      var s = 0, cnt = 0;
      for (var j = lag; j < n; j++) { s += grid[j] * grid[j - lag]; cnt++; }
      if (!cnt) continue;
      var score = s / cnt;
      if (score > bestScore) { bestScore = score; best = bpm; }
    }
    if (best <= 0) return;
    // prefer the musically common 80-160 window when the octave is ambiguous
    if (best > 160) best /= 2;
    if (best < 80) best *= 2;
    var pct = Math.round(best);
    if (pct < 70 || pct > 190) return;
    var conf = Math.min(1, bestScore / (mean * mean * 30 + 1e-9));
    if (conf < 0.18) return;
    if (analysis.bpm && Math.abs(analysis.bpm - pct) <= 2) analysis.bpm = Math.round((analysis.bpm + pct) / 2);
    else analysis.bpm = pct;
    analysis.conf = Math.max(analysis.conf * 0.7, Math.min(1, conf));
    analysisSave();
    syncAnalysis();
  }

  function estimateKey() {
    var c = analysis.chroma;
    var total = 0, i;
    for (i = 0; i < 12; i++) total += c[i];
    if (total <= 0) return;
    var norm = [];
    for (i = 0; i < 12; i++) norm[i] = c[i] / total;
    var best = -1, bestName = '', bestMode = '';
    for (var root = 0; root < 12; root++) {
      for (var mode = 0; mode < 2; mode++) {
        var prof = mode === 0 ? KRUM_MAJOR : KRUM_MINOR;
        var mp = 0, mc = 0;
        for (i = 0; i < 12; i++) mp += prof[i];
        mp /= 12;
        for (i = 0; i < 12; i++) mc += norm[i];
        mc /= 12;
        var num = 0, da = 0, db = 0;
        for (i = 0; i < 12; i++) {
          var a = prof[(i - root + 12) % 12] - mp;
          var b = norm[i] - mc;
          num += a * b; da += a * a; db += b * b;
        }
        var corr = (da > 0 && db > 0) ? num / Math.sqrt(da * db) : 0;
        if (corr > best) { best = corr; bestName = NOTE_NAMES[root]; bestMode = mode === 0 ? 'maj' : 'min'; }
      }
    }
    if (best < 0.15) return;
    var key = bestName + ' ' + bestMode;
    if (key !== analysis.key) {
      analysis.key = key;
      analysisSave();
      syncAnalysis();
    }
    analysis.chroma = new Float32Array(12);
    analysis.chromaN = 0;
  }

  if (typeof window !== 'undefined') {
    window.__SCN_ANALYSIS__ = function () {
      return { bpm: analysis.bpm || analysisBpm(), key: analysis.key || '', conf: analysis.conf, track: trackKey() };
    };
    setInterval(function () { try { sampleAnalysis(); } catch (e) { } }, 40);
  }
  function applyEq() {
    var c = audio.chain, ctx = audio.ctx;
    if (!c || !ctx) return;
    try {
      var t = ctx.currentTime;
      if (c.bands) {
        for (var i = 0; i < c.bands.length; i++) {
          c.bands[i].gain.setTargetAtTime(audioCfg.bands[i] || 0, t, 0.04);
        }
      } else {
        c.low.gain.setTargetAtTime(audioCfg.bands[0] || 0, t, 0.04);
        c.mid.gain.setTargetAtTime(audioCfg.bands[5] || 0, t, 0.04);
        c.high.gain.setTargetAtTime(audioCfg.bands[9] || 0, t, 0.04);
      }
    } catch (e) { }
  }

  /* Playback speed and pitch. Native media and the crossfade deck get the
     same rate; `preservesPitch` stays on while the pitch is neutral, so a
     speed change keeps the key. Any pitch shift goes through the rate like a
     classic nightcore edit. */
  function rateFor() {
    var r = clampSpeed(audioCfg.speed) * Math.pow(2, clampPitch(audioCfg.pitch) / 12);
    return Math.max(0.25, Math.min(4, r));
  }

  function applyRate() {
    var r = rateFor();
    var keep = clampPitch(audioCfg.pitch) === 0;
    var els = [];
    try { var nm = nativeMedia(); if (nm) els.push(nm); } catch (e) { }
    try { if (xf && xf.deck) els.push(xf.deck); } catch (e) { }
    for (var i = 0; i < els.length; i++) {
      try {
        els[i].defaultPlaybackRate = r;
        els[i].playbackRate = r;
        els[i].preservesPitch = keep;
        els[i].mozPreservesPitch = keep;
        els[i].webkitPreservesPitch = keep;
      } catch (e) { }
    }
  }

  function userVolume() {
    try {
      var s = document.querySelector('.volume__sliderWrapper');
      if (s) {
        var v = parseFloat(s.getAttribute('aria-valuenow'));
        if (isFinite(v)) return Math.max(0.0001, Math.min(1, v));
      }
    } catch (e) { }
    try {
      var el = nativeMedia();
      if (el && isFinite(el.volume)) return Math.max(0.0001, Math.min(1, el.volume));
    } catch (e) { }
    return 1;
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

  /* Crossfade curves: equal-power keeps the perceived loudness flat when two
     tracks overlap, linear is the classic radio fade and the S-curve eases in
     and out. */
  function curveShape(x, rising) {
    x = Math.max(0, Math.min(1, x));
    if (audioCfg.curve === 'linear') return rising ? x : 1 - x;
    if (audioCfg.curve === 's') {
      var s = x * x * (3 - 2 * x);
      return rising ? s : 1 - s;
    }
    return rising ? Math.sin(Math.PI * x / 2) : 1 - Math.cos(Math.PI * x / 2);
  }

  function rampGain(g, from, target, seconds) {
    if (!g || !audio.ctx) return;
    var t = audio.ctx.currentTime;
    from = Math.max(0.0001, Math.min(1, from));
    target = Math.max(0.0001, Math.min(1, target));
    try { g.cancelScheduledValues(t); } catch (e) { }
    if (!(seconds > 0)) { try { g.setValueAtTime(target, t); } catch (e) { } return; }
    var rising = target > from;
    var n = 72, curve = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      curve[i] = Math.max(0.0001, from + (target - from) * curveShape(i / (n - 1), rising));
    }
    try { g.setValueCurveAtTime(curve, t, seconds); }
    catch (e) { try { g.setValueAtTime(from, t); g.linearRampToValueAtTime(target, t + seconds); } catch (e2) { } }
  }

  function fadeMaster(value, seconds) {
    var c = audio.chain, ctx = audio.ctx, node = gainNode();
    if (!c || !ctx || !node) return;
    try {
      var g = node.gain;
      rampGain(g, g.value, value, seconds);
    } catch (e) { }
  }

  /* ============================================================
     TWO-DECK CROSSFADE — the next track is resolved ahead of time,
     streamed through hls.js into a hidden <audio> deck and mixed
     with the native one, so both tracks really overlap.
     ============================================================ */
  var xf = {
    deck: null, hls: null, src: null, gain: null,
    forHref: '', ready: false, loading: false,
    active: false, phase: '', startedAt: 0, dur: 0,
    swapped: false, swapAt: 0, keyAt: 0, swapKey: '',
    syncedAt: 0, clientId: '', error: '', lastKey: '',
    holdUntil: 0, stopToken: 0, curId: 0, curHref: ''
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
    el.id = 'scn-deck-a';
    el.preload = 'auto';
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-20px;bottom:-20px;';
    (document.body || document.documentElement).appendChild(el);
    el.addEventListener('canplay', function () {
      if (xf.deck !== el || !xf.forHref || xf.active) return;
      xf.ready = true;
      xf.loading = false;
      xf.readyAt = Date.now();
      scnArmDeck();
    });
    el.addEventListener('playing', function () {
      if (xf.deck === el) { xf.ready = true; xf.error = ''; }
    });
    el.addEventListener('ended', function () {
      // the deck only ever carries the outgoing track, so its natural end must
      // not interrupt the fade the native player is already doing
      if (xf.deck !== el) return;
      if (xf.active && xf.phase === 'swap') scnAbortXFade();
    });
    el.addEventListener('error', function () {
      xf.error = 'media-error';
      xf.loading = false;
      xf.ready = false;
    });
    xf.deck = el;
    return el;
  }

  /* The deck is a second copy of the track the user is listening to: it is kept
     playing at an inaudible gain, locked to the native position. The instant
     swap at the end of the track is then truly seamless, because both decks
     are already at the same moment of the same song. */
  function scnArmDeck() {
    var el = xf.deck, nm = nativeMedia();
    if (!el || !nm || xf.active || !xf.ready) return;
    if (!isPlaying()) return;
    try {
      if (el.readyState < 2) return;
      if (Math.abs(el.currentTime - nm.currentTime) > 0.2) el.currentTime = nm.currentTime;
      if (el.paused) {
        var pr = el.play();
        if (pr && pr['catch']) pr['catch'](function () { xf.error = 'deck-play'; });
      }
      if (xf.gain) fadeDeck(0.0001, 0.05);
    } catch (e) { }
  }

  /* Correct slow drift while the armed deck keeps running silently. */
  function scnSyncDeck() {
    var el = xf.deck, nm = nativeMedia();
    if (!el || !nm || xf.active || !xf.ready) return;
    var now = Date.now();
    if (now - (xf.syncedAt || 0) < 700) return;
    try {
      if (!isPlaying()) {
        if (!el.paused) el.pause();
        return;
      }
      if (el.paused) {
        var pr = el.play();
        if (pr && pr['catch']) pr['catch'](function () { });
      }
      if (!el.paused && el.readyState >= 2 && Math.abs(el.currentTime - nm.currentTime) > 0.3) {
        el.currentTime = nm.currentTime;
        xf.syncedAt = now;
      }
    } catch (e) { }
  }

  function scnWireDeck() {
    var ctx = audio.ctx, chain = audio.chain;
    if (!ctx || !chain || !xf.deck || xf.gain) return !!xf.gain;
    try {
      xf.src = ctx.createMediaElementSource(xf.deck);
      xf.gain = ctx.createGain();
      xf.gain.gain.value = 0.0001;
      try { xf.deck.volume = 1; } catch (e) { }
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
      var g = xf.gain.gain;
      rampGain(g, g.value, value, seconds);
    } catch (e) { }
  }

  function scnHlsLoad(url) {
    var el = scnEnsureDeck();
    if (!scnWireDeck()) return false;
    xf.ready = false;
    xf.syncedAt = 0;
    if (String(url).indexOf('.m3u8') < 0) {
      // the player may hand out a progressive stream for this track
      try { if (xf.hls) { xf.hls.destroy(); } } catch (e) { }
      xf.hls = null;
      try { el.pause(); el.src = url; el.load(); return true; }
      catch (e) { xf.error = 'src'; return false; }
    }
    if (!window.Hls || !window.Hls.isSupported || !window.Hls.isSupported()) { xf.error = 'hls-unsupported'; return false; }
    try {
      if (xf.hls) { try { xf.hls.destroy(); } catch (e) { } }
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
      xf.hls.loadSource(url);
      return true;
    } catch (e) { xf.error = 'hls-load'; return false; }
  }

  /* The current track is the one we can really stream twice: the native player
     keeps playing it while a silent deck buffers the same song. At the
     transition that deck takes over the outgoing audio, the native player is
     sent to the next track and comes in from its first second. Nothing has to
     guess the queue, and nothing restarts after a fake hand-off seek. */
  function scnPlayerStreamUrl(id) {
    var needle = 'media/soundcloud:tracks:' + id + '/';
    for (var i = netLog.length - 1; i >= 0; i--) {
      var u = netLog[i] || '';
      if (u.indexOf(needle) >= 0 && u.indexOf('stream/') >= 0) return u;
    }
    return '';
  }

  function scnOutStream(id) {
    var api = function () { return scnApi('/tracks/' + id).then(scnStreamUrl); };
    var u = scnPlayerStreamUrl(id);
    if (!u) return api();
    return fetch(u, { credentials: 'omit' })
      .then(function (r) { if (!r.ok) throw new Error('http-' + r.status); return r.json(); })
      .then(function (j) { if (!j || !j.url) throw new Error('no-url'); return j.url; })
      .then(null, function () { return api(); });
  }

  function scnPrepareOutgoing() {
    if (!audioCfg.xfade) return;
    var D = xfDuration();
    if (D <= 0) return;
    if (xf.active) return;
    if (!isPlaying()) return;
    var p = progress();
    if (!p) return;
    if (p.remain > D + 20) return;          // buffer the last seconds in advance
    if (xf.holdUntil && Date.now() < xf.holdUntil) return;
    var href = scnCurrentHref();
    if (!href || xf.forHref === href) return;  // canplay or the error path decides
    xf.forHref = href;
    xf.ready = false;
    xf.loading = true;
    xf.error = '';
    xf.loadAt = Date.now();
    xf.readyAt = 0;
    var ready = (xf.curHref === href && xf.curId) ? Promise.resolve(xf.curId)
      : scnApi('/resolve?url=' + encodeURIComponent(href)).then(function (cur) {
          if (!cur || !cur.id) throw new Error('no-track');
          xf.curId = cur.id;
          xf.curHref = href;
          return cur.id;
        });
    ready
      .then(function (id) {
        if (!id || xf.forHref !== href) return;
        return scnOutStream(id);
      })
      .then(function (url) {
        if (!url || xf.forHref !== href) return;
        scnHlsLoad(url);
      })
      .then(null, function (e) {
        if (xf.forHref !== href) return;
        xf.error = String((e && e.message) || e);
        xf.ready = false;
        xf.forHref = '';                   // try again a bit later
        xf.holdUntil = Date.now() + 1500;
      })
      .then(function () {
        if (xf.forHref === href) xf.loading = false;
      });
  }

  /* At the transition the silent deck already carries the current track. Swap
     the two gains instantly (same audio, so the swap is inaudible), send the
     native player to the next track and fade the real next track in while the
     deck runs out the outgoing one. */
  function scnStartXFade(remain) {
    var nm = nativeMedia();
    if (!nm || !xf.deck || !xf.ready) return false;
    if (!canNext()) return false;
    if (!scnWireDeck() || !xf.gain) return false;
    var D = xfDuration();
    if (D <= 0) return false;
    var dur = Math.max(0.35, Math.min(D, remain - 0.1));
    xf.stopToken++;
    audio.fadeOut = false;
    audio.advancing = false;
    audio.fadeAt = 0;
    // the armed deck is already playing in lockstep; nudge it only if the
    // drift is big enough to be heard during the instant swap
    try {
      if (Math.abs((xf.deck.currentTime || 0) - (nm.currentTime || 0)) > 0.2) {
        xf.deck.currentTime = nm.currentTime;
      }
    } catch (e) { }
    xf.active = true;
    xf.phase = 'swap';
    xf.swapped = false;
    xf.startedAt = Date.now();
    xf.swapAt = 0;
    xf.keyAt = 0;
    xf.dur = dur;
    xf.swapKey = trackKey();
    audio.inXFade = true;
    var pr = null;
    try { pr = xf.deck.paused ? xf.deck.play() : null; } catch (e) { pr = null; }
    if (pr && pr['catch']) pr['catch'](function () { xf.error = 'play-blocked'; });
    var swap = function () {
      if (!xf.active || xf.phase !== 'swap') return;
      try {
        if (Math.abs((xf.deck.currentTime || 0) - (nm.currentTime || 0)) > 0.2) {
          xf.deck.currentTime = nm.currentTime;
        }
      } catch (e) { }
      xf.swapped = true;
      xf.swapAt = Date.now();
      fadeDeck(userVolume(), 0.03);
      fadeMaster(0.0001, 0.03);
      try {
        var nx = document.querySelector('.playControls__next');
        if (nx) nx.click();
      } catch (e) { }
    };
    if (pr && pr.then) pr.then(swap, function () { scnAbortXFade(); });
    else swap();
    return true;
  }

  function scnDeckPlaying() {
    try { return !!xf.deck && !xf.deck.paused && xf.deck.currentTime > 0; } catch (e) { return false; }
  }

  function scnStopDeck() {
    var d = xf.deck;
    if (!d) return;
    var token = ++xf.stopToken;
    fadeDeck(0.0001, 0.16);
    setTimeout(function () {
      if (xf.stopToken !== token) return;   // a new crossfade already grabbed it
      try { d.pause(); d.currentTime = 0; } catch (e) { }
    }, 190);
  }

  /* Native is now on the next track: fade it in from its first seconds while
     the deck fades the outgoing track out. */
  function scnBeginOut() {
    if (!xf.active) return;
    var left = xf.dur;
    try {
      var d = xf.deck;
      if (d && isFinite(d.duration) && d.duration > 0) {
        var tail = d.duration - d.currentTime;
        if (tail > 0.6) left = Math.min(left, tail - 0.05);
      }
    } catch (e) { }
    left = Math.max(0.35, left);
    fadeDeck(0.0001, left);
    fadeMaster(1, left);
    xf.dur = left;
    xf.phase = 'out';
    xf.startedAt = Date.now();
  }

  /* Deck could not take over (blocked play, player did not advance): give the
     sound back to the native element. */
  function scnFinishXFade() {
    scnStopDeck();
    xf.active = false;
    xf.phase = '';
    audio.inXFade = false;
    fadeMaster(1, 0.2);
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
    xf.ready = false;
    xf.holdUntil = Date.now() + 1200;
  }

  window.__SCN_XF__ = function () {
    var nm = nativeMedia();
    return {
      active: xf.active, phase: xf.phase, ready: xf.ready, loading: xf.loading,
      error: xf.error, current: scnCurrentHref(), preparedFor: xf.forHref, curId: xf.curId || 0,
      key: trackKey(), swapped: !!xf.swapped, dur: xf.dur,
      loadMs: xf.readyAt && xf.loadAt ? xf.readyAt - xf.loadAt : 0,
      deckTime: xf.deck ? +(+xf.deck.currentTime).toFixed(2) : null,
      deckPaused: xf.deck ? xf.deck.paused : null,
      nativeTime: nm && isFinite(nm.currentTime) ? +nm.currentTime.toFixed(2) : null,
      nativePaused: nm ? !!nm.paused : null,
      nativeGain: gainNode() ? +gainNode().gain.value.toFixed(3) : null,
      deckGain: xf.gain ? +xf.gain.gain.value.toFixed(3) : null,
      clientId: !!scnClientId(), hls: !!(window.Hls && window.Hls.isSupported && window.Hls.isSupported())
    };
  };
  window.__SCN_MEDIA__ = function () {
    var el = nativeMedia();
    if (!el) return null;
    return {
      dur: isFinite(el.duration) ? +el.duration.toFixed(1) : null,
      now: isFinite(el.currentTime) ? +el.currentTime.toFixed(2) : null,
      paused: !!el.paused,
      ready: el.readyState,
      rate: isFinite(el.playbackRate) ? el.playbackRate : null,
      keep: el.preservesPitch !== false,
      vol: isFinite(el.volume) ? el.volume : null,
      src: (el.currentSrc || el.src || '').slice(0, 60)
    };
  };
  window.__SCN_SEEK_NATIVE__ = function (seconds) {
    var el = nativeMedia();
    if (!el) return null;
    try {
      var dur = isFinite(el.duration) ? el.duration : 0;
      var t = Math.max(0, Math.min(dur > 0.4 ? dur - 0.2 : seconds, Number(seconds) || 0));
      el.currentTime = t;
      return el.currentTime;
    } catch (e) { return null; }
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

  /* Smart mode turns the short manual window into a whole number of bars of
     the outgoing track, so the blend lands on the beat grid. */
  function xfDuration() {
    var D = Math.min(audioCfg.fadeOut, audioCfg.fadeIn);
    if (!audioCfg.smart) return D;
    var bpm = analysisBpm();
    if (!(bpm > 50)) return D;
    var bars = 4;
    var s = Math.round(bars * 4 * 60 / bpm);
    return Math.max(2, Math.min(12, s));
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
      // the player moved to another track (possibly because we clicked "next")
      audio.lastKey = key;
      audio.fadeOut = false;
      audio.advancing = false;
      audio.fadeAt = 0;
      applyRate();
      analysisReset();
      if (xf.active) {
        if (xf.phase === 'swap' && xf.swapped) {
          // the native player has the next track: fade it in once it plays
          xf.keyAt = Date.now();
        } else if (xf.phase !== 'out') {
          scnAbortXFade();
        }
      } else if (audioCfg.fadeIn > 0) {
        setMaster(0.0001, 0);
        fadeMaster(1, audioCfg.fadeIn);
      } else {
        setMaster(1, 0.12);
      }
      if (!xf.active) {
        // a manual skip: the armed copy belongs to the old track
        try { if (xf.deck && !xf.deck.paused) xf.deck.pause(); } catch (e) { }
      }
      xf.forHref = '';
      xf.ready = false;
      xf.holdUntil = Date.now() + 1200;   // let the player settle before buffering
      return;
    }
    if (key) audio.lastKey = key;
    if (key && analysis.track !== key) analysisReset();
    if (!audio.chain) return;

    if (!playing) {
      if (xf.active) scnAbortXFade();
      else { try { if (xf.deck && !xf.deck.paused) xf.deck.pause(); } catch (e) { } }
      if (audio.fadeOut) { audio.fadeOut = false; audio.advancing = false; setMaster(1, 0.05); }
      return;
    }

    /* --- crossfade state machine --- */
    if (xf.active) {
      if (xf.phase === 'swap') {
        // wait until the player really started the next track, then blend
        var nm2 = nativeMedia();
        var playingNew = !!nm2 && !nm2.paused && nm2.currentTime < 3 && nm2.readyState >= 2;
        var waited = xf.keyAt ? Date.now() - xf.keyAt : 0;
        // never start fading in while the player sits paused between tracks
        if (xf.keyAt && (playingNew || (waited > 1400 && (!nm2 || !nm2.paused)) || waited > 4000)) {
          scnBeginOut();
          return;
        }
        if (Date.now() - xf.startedAt > 8000) scnFinishXFade();
        return;
      }
      if (xf.phase === 'out') {
        // follow the site volume while the deck carries the sound
        try {
          var uvNow = userVolume();
          if (xf.gain && Math.abs(xf.gain.gain.value - uvNow) > 0.02) xf.gain.gain.value = uvNow;
        } catch (e) { }
        if (Date.now() - xf.startedAt > xf.dur * 1000 + 300) scnEndXFade();
        return;
      }
      return;
    }

    var outSec = audioCfg.fadeOut > 0 ? audioCfg.fadeOut : 0;
    if (outSec <= 0) {
      if (audio.fadeOut) { audio.fadeOut = false; audio.advancing = false; setMaster(1, 0.2); }
      return;
    }

    scnPrepareOutgoing();
    if (xf.ready) scnSyncDeck();

    var p = progress();
    if (!p) return;
    var remain = p.remain;

    var inSec = audioCfg.fadeIn > 0 ? audioCfg.fadeIn : 0;
    var D = Math.min(outSec, inSec);
    // the armed deck can also take over a plain fade that already started:
    // the incoming track is still the native player, so nothing is lost
    if (audioCfg.xfade && D > 0 && xf.ready && remain <= D && remain > 0.35) {
      if (scnStartXFade(remain)) return;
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
  window.__SCN_APPLY_AUDIO__ = function () { saveAudioCfg(); applyEq(); applyRate(); syncAnalysis(); };
  window.__SCN_ANALYSIS__ = window.__SCN_ANALYSIS__ || function () {
    return { bpm: analysisBpm(), key: analysis.key || '', conf: analysis.conf, track: trackKey() };
  };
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
    lyrics: '<svg viewBox="0 0 16 16"><path d="M3.2 2.5h6.4l3.2 3.2v7.8H3.2z"/><path d="M9.4 2.5v3.4h3.4M5.4 8.4h5.2M5.4 10.8h5.2"/></svg>',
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

  /* Tell the host window to hide its strip while the player owns the screen. */
  function postFull(on) {
    try {
      if (window.chrome && chrome.webview && chrome.webview.postMessage) {
        chrome.webview.postMessage('scnfull|' + (on ? '1' : '0'));
      }
    } catch (e) { }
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
    postFull(on);
  }

  function updateFullState() {
    if (!isFull()) { stopViz(); return; }
    var pc = document.querySelector('.playControls');
    if (!pc || !pc.classList.contains('m-visible')) {
      document.documentElement.classList.remove('scn-player-full');
      postFull(false);
      stopViz();
    }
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

    if (!document.getElementById('scn-lyrics-btn')) {
      var lyricsBtn = scnBtn('scn-lyrics-btn', 'scn-lyrics-btn', t('lyricsTitle'), SCN_ICONS.lyrics);
      lyricsBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        openLyrics();
      });
      elements.appendChild(lyricsBtn);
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
        // keep the audio element alive: use the site's own link, not a reload
        var a = document.querySelector('a[href="/discover"]');
        if (a) { a.click(); return; }
        history.pushState({}, '', '/discover');
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      inner.appendChild(home);
    }

    ensureSettings();
  }

  function syncSettings() {
    var wrap = document.getElementById('scn-settings');
    if (!wrap) return;
    ['fadeOut', 'fadeIn'].forEach(function (field) {
      var inp = wrap.querySelector('input[data-band="' + field + '"]');
      var lab = wrap.querySelector('[data-val="' + field + '"]');
      if (inp) inp.value = String(audioCfg[field]);
      if (lab) lab.textContent = audioCfg[field] > 0 ? audioCfg[field] + t('secSuffix') : t('off');
    });
    var eqs = wrap.querySelectorAll('input[data-eq]');
    for (var i = 0; i < eqs.length; i++) {
      var idx = Number(eqs[i].getAttribute('data-eq')) || 0;
      eqs[i].value = String(audioCfg.bands[idx] || 0);
      var v = wrap.querySelector('[data-eqval="' + idx + '"]');
      if (v) v.textContent = (audioCfg.bands[idx] > 0 ? '+' : '') + (audioCfg.bands[idx] || 0);
    }
    var sp = wrap.querySelector('input[data-play="speed"]');
    var spv = wrap.querySelector('[data-playval="speed"]');
    if (sp) sp.value = String(audioCfg.speed);
    if (spv) spv.textContent = Number(audioCfg.speed).toFixed(2) + '×';
    var pi = wrap.querySelector('input[data-play="pitch"]');
    var piv = wrap.querySelector('[data-playval="pitch"]');
    if (pi) pi.value = String(audioCfg.pitch);
    if (piv) piv.textContent = (audioCfg.pitch > 0 ? '+' : '') + audioCfg.pitch + ' ' + t('pitchValue');
    var curveBtns = wrap.querySelectorAll('[data-curve]');
    for (var c = 0; c < curveBtns.length; c++) {
      curveBtns[c].classList.toggle('m-on', curveBtns[c].getAttribute('data-curve') === audioCfg.curve);
    }
    var smart = wrap.querySelector('input[data-toggle="smart"]');
    if (smart) smart.checked = !!audioCfg.smart;
    drawEqGraph();
    drawFadeGraph();
    var xcb = wrap.querySelector('input[data-toggle="xfade"]');
    if (xcb) xcb.checked = !!audioCfg.xfade;
    syncAnalysis();
    syncLook();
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
    var mags = null, phases = null;
    if (audio.chain && audio.chain.bands) {
      try {
        mags = new Float32Array(n);
        phases = new Float32Array(n);
        for (i = 0; i < n; i++) mags[i] = 1;
        var tmpM = new Float32Array(n), tmpP = new Float32Array(n);
        var chainBands = audio.chain.bands;
        for (var bi = 0; bi < chainBands.length; bi++) {
          chainBands[bi].getFrequencyResponse(freqs, tmpM, tmpP);
          for (i = 0; i < n; i++) mags[i] *= tmpM[i];
        }
      } catch (e) { mags = null; }
    }
    var pts = [];
    for (i = 0; i < n; i++) {
      var db = 0;
      if (mags) db = 20 * Math.log10(Math.max(1e-5, mags[i]));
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
        var gain = curveShape(x, up);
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

  function lookMarkup() {
    var chips = '';
    for (var i = 0; i < SCHEME_ORDER.length; i++) {
      var id = SCHEME_ORDER[i], sc = SCHEMES[id];
      chips += '<button type="button" class="scn-scheme' + (id === lookCfg.scheme ? ' m-on' : '') +
        '" data-scheme="' + id + '"><i style="background:linear-gradient(100deg,' + sc.a1 + ',' + sc.a2 + ' 55%,' + sc.c2 + ')"></i>' +
        sc.name + '</button>';
    }
    return '<div class="scn-sect"><span>' + t('lookBg') + '</span><em>' + t('lookBgSub') + '</em></div>' +
      '<div class="scn-photo" id="scn-look-preview"' + (lookCfg.photo ? ' style="background-image:url(' + lookCfg.photo + ')"' : '') + '>' +
        (lookCfg.photo ? '' : '<span class="scn-photo__empty">' + t('lookNoPhoto') + '</span>') +
      '</div>' +
      '<input type="file" class="scn-file" id="scn-look-file" accept="image/*">' +
      '<div class="scn-photo__row"><button type="button" data-photo-pick>' + t('lookPick') + '</button>' +
      '<button type="button" data-photo-clear>' + t('lookClear') + '</button></div>' +
      '<div class="scn-band"><label>' + t('lookBlur') + '</label><input type="range" min="0" max="40" step="1" data-look="blur"><b data-lookval="blur">' + lookCfg.blur + ' px</b></div>' +
      '<div class="scn-band"><label>' + t('lookDim') + '</label><input type="range" min="0" max="85" step="1" data-look="dim"><b data-lookval="dim">' + lookCfg.dim + ' %</b></div>' +
      '<div class="scn-sep"></div>' +
      '<div class="scn-sect"><span>' + t('lookScheme') + '</span><em>' + t('lookSchemeSub') + '</em></div>' +
      '<div class="scn-schemes">' + chips + '</div>' +
      '<div class="scn-sep"></div>' +
      '<label class="scn-switch"><input type="checkbox" data-toggle="widgets"' + (lookCfg.widgets ? ' checked' : '') + '><span class="scn-switch__ui"><i></i></span>' +
      '<span class="scn-switch__txt"><b>' + t('widgetsTitle') + '</b><em>' + t('widgetsSub') + '</em></span></label>';
  }

  function eqBandsMarkup() {
    var html = '';
    for (var i = 0; i < EQ_FREQS.length; i++) {
      html += '<div class="scn-eqband">' +
        '<b data-eqval="' + i + '">' + (audioCfg.bands[i] > 0 ? '+' : '') + audioCfg.bands[i] + '</b>' +
        '<input type="range" min="-12" max="12" step="1" data-eq="' + i + '" aria-label="' + EQ_SHORT[i] + ' Hz">' +
        '<span>' + EQ_SHORT[i] + '</span></div>';
    }
    return html;
  }

  function settingsMarkup() {
    return '<div class="scn-settings__card" role="dialog" aria-modal="true" aria-label="' + t('settingsTitle') + '">' +
        '<div class="scn-settings__head"><div><b>' + t('settingsTitle') + '</b><span>' + t('settingsSub') + '</span></div>' +
        '<button type="button" class="scn-settings__x" data-scn-close aria-label="' + t('close') + '">×</button></div>' +
        '<div class="scn-settings__body">' +
          '<div class="scn-tabs">' +
            '<button type="button" data-tab="audio" class="m-on">' + t('tabAudio') + '</button>' +
            '<button type="button" data-tab="look">' + t('tabLook') + '</button>' +
            '<button type="button" data-tab="stats">' + t('tabStats') + '</button>' +
          '</div>' +
          '<div class="scn-tabpane m-on" data-pane="audio">' +
          '<div class="scn-sect"><span>' + t('eqTitle') + '</span><em>' + t('eqSub') + '</em></div>' +
          '<canvas id="scn-eq-graph" class="scn-graph scn-eq-graph" aria-hidden="true"></canvas>' +
          '<div class="scn-eqbands">' + eqBandsMarkup() + '</div>' +
          '<div class="scn-presets">' +
            '<button type="button" data-preset="flat">' + t('flat') + '</button>' +
            '<button type="button" data-preset="bass">' + t('bass') + '</button>' +
            '<button type="button" data-preset="vocal">' + t('vocal') + '</button>' +
            '<button type="button" data-preset="edm">' + t('edm') + '</button>' +
            '<button type="button" data-preset="nightcore">' + t('presetNightcore') + '</button>' +
            '<button type="button" data-preset="lofi">' + t('presetLofi') + '</button>' +
            '<button type="button" data-preset="rock">' + t('presetRock') + '</button>' +
            '<button type="button" data-preset="club">' + t('presetClub') + '</button>' +
          '</div>' +
          '<div class="scn-sep"></div>' +
          '<div class="scn-sect"><span>' + t('playbackTitle') + '</span><em>' + t('playbackSub') + '</em></div>' +
          '<div class="scn-band"><label>' + t('speedLabel') + '</label><input type="range" min="0.5" max="2" step="0.05" data-play="speed"><b data-playval="speed">1.00×</b></div>' +
          '<div class="scn-band"><label>' + t('pitchLabel') + '</label><input type="range" min="-12" max="12" step="1" data-play="pitch"><b data-playval="pitch">0</b></div>' +
          '<p class="scn-hint scn-hint--dim">' + t('pitchHint') + '</p>' +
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
          '<div class="scn-sect scn-sect--tight"><span>' + t('curveTitle') + '</span><em>' + t('curveSub') + '</em></div>' +
          '<div class="scn-curves">' +
            '<button type="button" data-curve="equal">' + t('curveEqual') + '</button>' +
            '<button type="button" data-curve="linear">' + t('curveLinear') + '</button>' +
            '<button type="button" data-curve="s">' + t('curveS') + '</button>' +
          '</div>' +
          '<label class="scn-switch"><input type="checkbox" data-toggle="xfade"><span class="scn-switch__ui"><i></i></span><span class="scn-switch__txt"><b>' + t('xfadeLabel') + '</b><em>' + t('xfadeSub') + '</em></span></label>' +
          '<label class="scn-switch"><input type="checkbox" data-toggle="smart"><span class="scn-switch__ui"><i></i></span><span class="scn-switch__txt"><b>' + t('smartLabel') + '</b><em>' + t('smartSub') + '</em></span></label>' +
          '<div class="scn-analysis" id="scn-analysis"></div>' +
          '<p class="scn-hint">' + t('hint') + '</p>' +
          '<p class="scn-hint scn-hint--dim">' + t('hint2') + '</p>' +
          '<div class="scn-lang"><span>' + t('langLabel') + '</span>' +
            '<button type="button" data-lang="ru"' + (lang === 'ru' ? ' class="m-on"' : '') + '>RU</button>' +
            '<button type="button" data-lang="en"' + (lang === 'en' ? ' class="m-on"' : '') + '>EN</button>' +
          '</div>' +
          '</div>' +
          '<div class="scn-tabpane" data-pane="look">' + lookMarkup() + '</div>' +
          '<div class="scn-tabpane" data-pane="stats">' + statsEmbedMarkup() + '</div>' +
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
      var lookPane = wrap.querySelector('.scn-tabpane[data-pane="look"]');
      if (lookPane && lookPane.classList.contains('m-on')) {
        // appearance tab: back to the default palette, keep the chosen photo
        lookCfg.scheme = 'neon';
        lookCfg.blur = 18;
        lookCfg.dim = 55;
        saveLook();
        applyLook();
        syncLook();
        return;
      }
      audioCfg.bands = FLAT_BANDS.slice();
      audioCfg.speed = 1;
      audioCfg.pitch = 0;
      audioCfg.curve = 'equal';
      audioCfg.smart = false;
      audioCfg.fadeOut = 0;
      audioCfg.fadeIn = 0;
      audioCfg.xfade = true;
      if (xf.active) scnAbortXFade();
      saveAudioCfg();
      applyEq();
      applyRate();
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
        scnPrepareOutgoing();
      }
      syncSettings();
    });

    var smart = wrap.querySelector('input[data-toggle="smart"]');
    if (smart) smart.addEventListener('change', function () {
      audioCfg.smart = !!smart.checked;
      saveAudioCfg();
      drawFadeGraph();
      syncSettings();
    });

    var eqs = wrap.querySelectorAll('input[data-eq]');
    for (var q = 0; q < eqs.length; q++) {
      (function (inp) {
        inp.addEventListener('input', function () {
          var idx = Number(inp.getAttribute('data-eq')) || 0;
          audioCfg.bands[idx] = clampDb(Number(inp.value) || 0);
          applyEq();
          saveAudioCfg();
          syncSettings();
        });
      })(eqs[q]);
    }

    var plays = wrap.querySelectorAll('input[data-play]');
    for (var pl = 0; pl < plays.length; pl++) {
      (function (inp) {
        inp.addEventListener('input', function () {
          var name = inp.getAttribute('data-play');
          if (name === 'speed') audioCfg.speed = clampSpeed(Number(inp.value));
          else if (name === 'pitch') audioCfg.pitch = clampPitch(Number(inp.value));
          applyRate();
          saveAudioCfg();
          syncSettings();
        });
      })(plays[pl]);
    }

    var curves = wrap.querySelectorAll('[data-curve]');
    for (var cv = 0; cv < curves.length; cv++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          audioCfg.curve = btn.getAttribute('data-curve');
          saveAudioCfg();
          drawFadeGraph();
          syncSettings();
        });
      })(curves[cv]);
    }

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
          var map = {
            flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
            bass: [7, 6, 5, 3, 1, 0, -1, 0, 1, 2],
            vocal: [-2, -1, 0, 1, 3, 4, 4, 3, 1, 0],
            edm: [5, 4, 2, 0, -1, 1, 2, 4, 5, 4],
            nightcore: [-1, 0, 1, 2, 2, 1, 2, 4, 6, 7],
            lofi: [4, 3, 1, -1, -2, -2, -1, 0, -2, -3],
            rock: [4, 3, 2, 0, -1, 1, 3, 4, 3, 2],
            club: [5, 4, 3, 2, 0, 0, 1, 3, 4, 4]
          };
          audioCfg.bands = (map[name] || map.flat).slice();
          if (name === 'nightcore') { audioCfg.speed = 1.25; audioCfg.pitch = 4; }
          else { audioCfg.speed = 1; audioCfg.pitch = 0; }
          applyEq();
          applyRate();
          saveAudioCfg();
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

    /* ---------- settings tabs ---------- */
    var tabs = wrap.querySelectorAll('[data-tab]');
    for (var tb = 0; tb < tabs.length; tb++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var name = btn.getAttribute('data-tab');
          var all = wrap.querySelectorAll('[data-tab]');
          for (var a = 0; a < all.length; a++) all[a].classList.toggle('m-on', all[a] === btn);
          var panes = wrap.querySelectorAll('[data-pane]');
          for (var q = 0; q < panes.length; q++) panes[q].classList.toggle('m-on', panes[q].getAttribute('data-pane') === name);
          if (name === 'look') syncLook();
          else if (name === 'stats') renderStatsBody();
          else syncSettings();
        });
      })(tabs[tb]);
    }

    /* ---------- background photo + palette ---------- */
    var pick = wrap.querySelector('[data-photo-pick]');
    var file = document.getElementById('scn-look-file');
    if (pick && file) pick.addEventListener('click', function () { file.click(); });
    if (file) file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      readLookPhoto(f);
      try { file.value = ''; } catch (e) { }
    });
    var clearPhoto = wrap.querySelector('[data-photo-clear]');
    if (clearPhoto) clearPhoto.addEventListener('click', function () {
      lookCfg.photo = '';
      saveLook();
      applyLook();
      syncLook();
    });

    var looks = wrap.querySelectorAll('input[data-look]');
    for (var lk = 0; lk < looks.length; lk++) {
      (function (inp) {
        inp.addEventListener('input', function () {
          var k = inp.getAttribute('data-look');
          var v = Number(inp.value) || 0;
          lookCfg[k] = k === 'blur' ? Math.max(0, Math.min(40, v)) : Math.max(0, Math.min(85, v));
          saveLook();
          applyLook();
          syncLook();
        });
      })(looks[lk]);
    }

    var chips = wrap.querySelectorAll('[data-scheme]');
    for (var ch = 0; ch < chips.length; ch++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-scheme');
          if (!SCHEMES[id]) return;
          lookCfg.scheme = id;
          saveLook();
          applyLook();
          syncLook();
        });
      })(chips[ch]);
    }

    var wgt = wrap.querySelector('input[data-toggle="widgets"]');
    if (wgt) wgt.addEventListener('change', function () {
      lookCfg.widgets = !!wgt.checked;
      saveLook();
      postWidgetsSetting();
    });

    var statsPane = wrap.querySelector('.scn-tabpane[data-pane="stats"]');
    if (statsPane) bindStatsScope(statsPane, null);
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

  /* ============================================================
     IN-APP NAVIGATION — go through the site router so the current
     track is never recreated (search results, quick jumps).
     ============================================================ */
  function scnNavigate(url) {
    if (!url) return;
    try {
      var u = new URL(url, location.href);
      var path = u.pathname + u.search;
      var same = u.hostname === 'soundcloud.com' || /\.soundcloud\.com$/i.test(u.hostname);
      if (!same) { location.href = url; return; }
      var a = document.querySelector('a[href="' + path.replace(/"/g, '\\"') + '"]');
      if (a && a.closest('.playbackSoundBadge')) { location.href = url; return; }
      if (a && !a.closest('.scn-search')) { a.click(); return; }
      history.pushState({}, '', path);
      window.dispatchEvent(new PopStateEvent('popstate'));
    } catch (e) {
      try { location.href = url; } catch (e2) { }
    }
  }

  /* ============================================================
     QUICK SEARCH — Ctrl+K, history and direct jumps to SoundCloud
     tracks and artists. The search itself uses the site's own API.
     ============================================================ */
  var SEARCH_KEY = 'scn-search-v1';
  var searchSeq = 0, searchTimer = null, searchItems = [], searchSel = -1;

  function searchHistory() {
    try {
      var a = JSON.parse(localStorage.getItem(SEARCH_KEY) || '[]');
      return Array.isArray(a) ? a.slice(0, 8) : [];
    } catch (e) { return []; }
  }

  function saveSearchHistory(q) {
    q = String(q || '').trim();
    if (!q) return;
    var list = searchHistory().filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); });
    list.unshift(q);
    try { localStorage.setItem(SEARCH_KEY, JSON.stringify(list.slice(0, 8))); } catch (e) { }
  }

  function searchMarkup() {
    return '<div class="scn-search__card" role="dialog" aria-modal="true" aria-label="' + t('searchTitle') + '">' +
      '<div class="scn-search__head">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"></circle><path d="m16 16 4.5 4.5"></path></svg>' +
      '<input id="scn-search-input" type="text" autocomplete="off" spellcheck="false" placeholder="' + t('searchPh') + '">' +
      '<button type="button" class="scn-settings__x" data-search-close aria-label="' + t('close') + '">×</button></div>' +
      '<div class="scn-search__body" id="scn-search-body"></div>' +
      '<div class="scn-search__foot"><span>' + t('searchHint') + '</span></div></div>';
  }

  function ensureSearch() {
    if (document.getElementById('scn-search') || !document.body) return;
    var wrap = document.createElement('div');
    wrap.id = 'scn-search';
    wrap.className = 'scn-search';
    wrap.innerHTML = searchMarkup();
    document.body.appendChild(wrap);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) closeSearch(); });
    var closers = wrap.querySelectorAll('[data-search-close]');
    for (var i = 0; i < closers.length; i++) closers[i].addEventListener('click', closeSearch);
    var inp = document.getElementById('scn-search-input');
    if (inp) {
      inp.addEventListener('input', function () { searchLater(inp.value); });
      inp.addEventListener('keydown', searchKeyDown);
    }
    var body = document.getElementById('scn-search-body');
    if (body) body.addEventListener('click', function (e) {
      var row = e.target.closest ? e.target.closest('[data-url]') : null;
      if (!row) return;
      saveSearchHistory(row.getAttribute('data-q') || '');
      scnNavigate(row.getAttribute('data-url'));
    });
  }

  function openSearch() {
    ensureSearch();
    var wrap = document.getElementById('scn-search');
    if (!wrap) return;
    closeSettings();
    closeStats();
    closeLyrics();
    wrap.classList.add('m-open');
    document.documentElement.classList.add('scn-search-open');
    var inp = document.getElementById('scn-search-input');
    if (inp) { inp.value = ''; setTimeout(function () { try { inp.focus(); } catch (e) { } }, 30); }
    searchLater('');
  }

  function closeSearch() {
    var wrap = document.getElementById('scn-search');
    if (wrap) wrap.classList.remove('m-open');
    document.documentElement.classList.remove('scn-search-open');
    var inp = document.getElementById('scn-search-input');
    if (inp) inp.blur();
  }

  function searchLater(q) {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { runSearch(q); }, q ? 280 : 0);
  }

  function searchKeyDown(e) {
    var rows = document.querySelectorAll('#scn-search-body [data-url]');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!rows.length) return;
      searchSel += e.key === 'ArrowDown' ? 1 : -1;
      if (searchSel < 0) searchSel = rows.length - 1;
      if (searchSel >= rows.length) searchSel = 0;
      for (var i = 0; i < rows.length; i++) rows[i].classList.toggle('m-sel', i === searchSel);
      try { rows[searchSel].scrollIntoView({ block: 'nearest' }); } catch (err) { }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      var q = (e.target.value || '').trim();
      if (searchSel >= 0 && rows[searchSel]) {
        saveSearchHistory(q);
        scnNavigate(rows[searchSel].getAttribute('data-url'));
        return;
      }
      if (q) { saveSearchHistory(q); scnNavigate('https://soundcloud.com/search?q=' + encodeURIComponent(q)); }
    }
  }

  function runSearch(q) {
    var body = document.getElementById('scn-search-body');
    if (!body) return;
    q = String(q || '').trim();
    searchSel = -1;
    if (!q) { renderSearchHistory(); return; }

    var cid = scnClientId();
    if (!cid) { renderSearchHistory(); return; }
    var seq = ++searchSeq;
    body.innerHTML = '<div class="scn-search__state">…</div>';
    fetch('https://api-v2.soundcloud.com/search?q=' + encodeURIComponent(q) +
      '&client_id=' + encodeURIComponent(cid) + '&limit=8&app_locale=en', { credentials: 'omit' })
      .then(function (r) { if (!r.ok) throw new Error('http-' + r.status); return r.json(); })
      .then(function (j) {
        if (seq !== searchSeq) return;
        searchItems = (j && j.collection) || [];
        renderSearchResults(q);
      })
      .then(null, function () {
        if (seq !== searchSeq) return;
        body.innerHTML = '<div class="scn-search__state">' + t('searchEmpty') + '</div>';
      });
  }

  function renderSearchHistory() {
    var body = document.getElementById('scn-search-body');
    if (!body) return;
    var hist = searchHistory();
    if (!hist.length) { body.innerHTML = '<div class="scn-search__state">' + t('searchPh') + '</div>'; return; }
    var html = '<div class="scn-search__label">' + t('searchHistory') + '</div>';
    for (var i = 0; i < hist.length; i++) {
      html += '<button type="button" class="scn-search__hist" data-url="" data-q="' + esc(hist[i]) + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg>' +
        esc(hist[i]) + '</button>';
    }
    body.innerHTML = html;
    var btns = body.querySelectorAll('.scn-search__hist');
    for (var b = 0; b < btns.length; b++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var q = btn.getAttribute('data-q');
          var inp = document.getElementById('scn-search-input');
          if (inp) inp.value = q;
          searchLater(q);
        });
      })(btns[b]);
    }
  }

  function renderSearchResults(q) {
    var body = document.getElementById('scn-search-body');
    if (!body) return;
    var tracks = [], people = [];
    for (var i = 0; i < searchItems.length; i++) {
      var it = searchItems[i] || {};
      if (it.kind === 'track' && it.permalink_url) tracks.push(it);
      else if (it.kind === 'user' && it.permalink_url) people.push(it);
    }
    if (!tracks.length && !people.length) {
      body.innerHTML = '<div class="scn-search__state">' + t('searchEmpty') + '</div>';
      return;
    }
    var html = '';
    function row(url, art, title, sub, badge) {
      return '<button type="button" class="scn-search__row" data-url="' + esc(url) + '" data-q="' + esc(q) + '">' +
        '<img class="scn-search__art" alt=""' + (art ? ' src="' + esc(art) + '"' : '') + '>' +
        '<span class="scn-search__txt"><b>' + esc(title) + '</b><em>' + esc(sub) + '</em></span>' +
        (badge ? '<span class="scn-search__dur">' + badge + '</span>' : '') + '</button>';
    }
    if (tracks.length) {
      html += '<div class="scn-search__label">' + t('searchTracks') + '</div>';
      for (var tr = 0; tr < tracks.length; tr++) {
        var t0 = tracks[tr];
        var art = bigArt(t0.artwork_url || (t0.user && t0.user.avatar_url) || '', 't200x200');
        var dur = t0.duration ? fmtClock(t0.duration / 1000) : '';
        html += row(t0.permalink_url, art, t0.title || '', (t0.user && t0.user.username) || '', dur);
      }
    }
    if (people.length) {
      html += '<div class="scn-search__label">' + t('searchPeople') + '</div>';
      for (var p0 = 0; p0 < people.length; p0++) {
        var u0 = people[p0];
        html += row(u0.permalink_url, bigArt(u0.avatar_url || '', 't200x200'), u0.username || '', '', '');
      }
    }
    body.innerHTML = html;
  }

  function fmtClock(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  /* ============================================================
     DYNAMIC ISLAND — the host shrinks the window to a small
     always-on-top pill; the page swaps to a compact player that
     keeps the same audio document alive.
     ============================================================ */
  var ISLAND_ICONS = {
    prev: '<svg viewBox="0 0 24 24"><path d="M6 5h2v14H6zM20 5 10 12l10 7z"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M18 5h-2v14h2zM4 5l10 7-10 7z"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>',
    expand: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 15v5h-5M20 9V4h-5M4 15v5h5"/></svg>',
    min: '<svg viewBox="0 0 24 24"><path d="M6 12h12"/></svg>'
  };

  function islandMarkup() {
    return '<div class="scn-island__card">' +
      '<div class="scn-island__drag" data-island-drag>' +
      '<i class="scn-island__art" id="scn-island-art"></i>' +
      '<div class="scn-island__txt"><span class="scn-island__live"><i></i><b>' + t('islandLive') + '</b></span>' +
      '<strong id="scn-island-title">—</strong><em id="scn-island-artist"></em>' +
      '<div class="scn-island__track"><i id="scn-island-fill"></i></div></div></div>' +
      '<div class="scn-island__side">' +
      '<button type="button" data-island-expand title="' + t('islandExpand') + '">' + ISLAND_ICONS.expand + '</button>' +
      '<button type="button" data-island-min title="' + t('islandHide') + '">' + ISLAND_ICONS.min + '</button>' +
      '</div>' +
      '<div class="scn-island__ctl">' +
      '<button type="button" data-island-prev aria-label="prev">' + ISLAND_ICONS.prev + '</button>' +
      '<button type="button" class="scn-island__play" data-island-play aria-label="play">' + ISLAND_ICONS.play + '</button>' +
      '<button type="button" data-island-next aria-label="next">' + ISLAND_ICONS.next + '</button>' +
      '<span class="scn-island__time" id="scn-island-time">0:00</span>' +
      '</div></div>';
  }

  function ensureIsland() {
    if (document.getElementById('scn-island') || !document.body) return;
    var wrap = document.createElement('div');
    wrap.id = 'scn-island';
    wrap.className = 'scn-island';
    wrap.innerHTML = islandMarkup();
    document.body.appendChild(wrap);
    wrap.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      if (b.hasAttribute('data-island-expand')) post('scnisland|0');
      else if (b.hasAttribute('data-island-min')) post('scnislandmin|');
      else if (b.hasAttribute('data-island-play')) {
        var pl = document.querySelector('.playControls__play');
        if (pl) pl.click();
      } else if (b.hasAttribute('data-island-prev')) {
        var pv = document.querySelector('.playControls__prev');
        if (pv) pv.click();
      } else if (b.hasAttribute('data-island-next')) {
        var nx = document.querySelector('.playControls__next');
        if (nx) nx.click();
      }
    });
    var drag = wrap.querySelector('[data-island-drag]');
    if (drag) drag.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      if (e.target.closest && e.target.closest('button')) return;
      e.preventDefault();
      post('scnislanddrag|');
    });
  }

  function setIsland(on) {
    ensureIsland();
    var root = document.documentElement;
    if (!root) return;
    root.classList.toggle('scn-island', !!on);
    var wrap = document.getElementById('scn-island');
    if (wrap) {
      // the site's own styles occasionally win over the adopted sheet on the
      // island wrapper, so pin the geometry inline as well
      wrap.style.position = 'fixed';
      wrap.style.left = '0';
      wrap.style.top = '0';
      wrap.style.right = '0';
      wrap.style.bottom = '0';
      wrap.style.zIndex = '2147483004';
      wrap.style.display = on ? 'block' : 'none';
    }
    if (on) updateIsland();
  }

  function updateIsland() {
    if (!document.documentElement.classList.contains('scn-island')) return;
    var b = badge();
    var art = bigArt(b.art || mediaArt(), 't200x200');
    var artEl = document.getElementById('scn-island-art');
    if (artEl) artEl.style.backgroundImage = art ? 'url("' + art + '")' : '';
    var tt = document.getElementById('scn-island-title');
    var ar = document.getElementById('scn-island-artist');
    if (tt) tt.textContent = b.title || 'SoundCloud Neon';
    if (ar) ar.textContent = b.artist || '';
    var p = progress();
    var fill = document.getElementById('scn-island-fill');
    var tm = document.getElementById('scn-island-time');
    if (fill) fill.style.width = p && p.max > 0 ? Math.max(0, Math.min(100, p.now / p.max * 100)) + '%' : '0%';
    if (tm) tm.textContent = p ? fmtClock(p.now) + ' / ' + fmtClock(p.max) : '0:00';
    var play = document.querySelector('#scn-island [data-island-play]');
    if (play) play.innerHTML = isPlaying() ? ISLAND_ICONS.pause : ISLAND_ICONS.play;
  }

  /* ============================================================
     DESKTOP WIDGETS — the page forwards a compact snapshot (title,
     artwork URL, progress, today's stats) to the host-side widget.
     ============================================================ */
  var widgetLast = 0;
  function postWidgets() {
    var now = Date.now();
    if (now - widgetLast < 1800) return;
    widgetLast = now;
    try {
      var b = badge();
      if (!b.title) return;
      var p = progress();
      var day = stats.days[dateKey(new Date())] || {};
      var art = bigArt(b.art || mediaArt(), 't200x200');
      post('scnwidget|' + JSON.stringify({
        title: b.title, artist: b.artist, art: art, playing: isPlaying(),
        pos: p ? p.now : 0, dur: p ? p.max : 0,
        minutes: Math.round((day.t || 0) / 60), plays: day.p || 0
      }));
    } catch (e) { }
  }

  window.__SCN_OPEN_STATS__ = function () { openStats(); };
  window.__SCN_OPEN_LOOK__ = function () {
    openSettings();
    var wrap = document.getElementById('scn-settings');
    var btn = wrap ? wrap.querySelector('[data-tab="look"]') : null;
    if (btn) btn.click();
  };
  window.__SCN_SEARCH__ = function () { openSearch(); };
  window.__SCN_ISLAND__ = function (on) { setIsland(on); };
  window.__SCN_NAVIGATE__ = scnNavigate;
  window.__SCN_TEST_LYRICS__ = function (o) { try { renderLyrics(o); } catch (e) { } };
  window.__SCN_USER_VOLUME__ = userVolume;

  window.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'k' || e.key === 'K' || e.keyCode === 75)) {
      e.preventDefault();
      var sw0 = document.getElementById('scn-search');
      if (sw0 && sw0.classList.contains('m-open')) closeSearch();
      else openSearch();
      return;
    }
    if (e.key !== 'Escape' && e.keyCode !== 27) return;
    var srch = document.getElementById('scn-search');
    if (srch && srch.classList.contains('m-open')) {
      closeSearch();
      e.stopPropagation();
      return;
    }
    var lyw = document.getElementById('scn-lyrics');
    if (lyw && lyw.classList.contains('m-open')) {
      closeLyrics();
      e.stopPropagation();
      return;
    }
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
  function bigArt(url, size) {
    if (!url) return '';
    return url.replace(/-(t\d+x\d+|badge|crop|large|small|mini|tiny|original)\.(jpg|jpeg|png|webp)/i, '-' + (size || 't500x500') + '.$2');
  }

  /* SoundCloud renders the player cover from a 50x50 thumbnail and stretches it
     over the expanded player. Swap it for a 500x500 file (and 200x200 in the
     small strip) so the artwork stays sharp at any size. */
  function upscalePlayerArt() {
    var av = document.querySelector('.playbackSoundBadge__avatar');
    if (!av) return;
    var want = isFull() ? 't500x500' : 't200x200';
    var els = av.querySelectorAll('span[style*="background-image"], img');
    for (var i = 0; i < els.length; i++) {
      var e = els[i];
      var src = '';
      if (e.tagName === 'IMG') src = e.getAttribute('src') || '';
      else {
        var m = (e.getAttribute('style') || '').match(/url\(["']?(.*?)["']?\)/);
        if (m) src = m[1];
      }
      if (src.indexOf('sndcdn.com/') < 0) continue;
      var nu = bigArt(src, want);
      if (!nu || nu === src) continue;
      try {
        if (e.tagName === 'IMG') e.setAttribute('src', nu);
        else e.style.backgroundImage = 'url("' + nu + '")';
      } catch (err) { }
    }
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
    postWidgets();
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

  function statsTabsMarkup() {
    var tabs = [['week', t('periodWeek')], ['month', t('periodMonth')], ['year', t('periodYear')], ['all', t('periodAll')]];
    var tabHtml = '';
    for (var i = 0; i < tabs.length; i++) {
      tabHtml += '<button type="button" data-stats-period="' + tabs[i][0] + '"' +
        (statsPeriod === tabs[i][0] ? ' class="m-on"' : '') + '>' + tabs[i][1] + '</button>';
    }
    return '<div class="scn-stats__tabs">' + tabHtml + '</div>' +
      '<div class="scn-stats__body" data-stats-body></div>';
  }

  function statsEmbedMarkup() {
    return '<div class="scn-stats__embed">' + statsTabsMarkup() +
      '<div class="scn-stats__foot"><button type="button" class="scn-ghost" data-stats-clear>' + t('clear') + '</button></div></div>';
  }

  function statsMarkup() {
    return '<div class="scn-stats__card" role="dialog" aria-modal="true" aria-label="' + t('statsTitle') + '">' +
      '<div class="scn-settings__head scn-stats__head"><div><b>' + t('statsTitle') + '</b><span>' + t('statsSub') + '</span></div>' +
      '<button type="button" class="scn-settings__x" data-stats-close aria-label="' + t('close') + '">×</button></div>' +
      statsTabsMarkup() +
      '<div class="scn-settings__foot scn-stats__foot"><button type="button" class="scn-ghost" data-stats-clear>' + t('clear') + '</button>' +
      '<button type="button" class="scn-primary" data-stats-close>' + t('close') + '</button></div></div>';
  }

  function renderStatsInto(scope) {
    if (!scope) return;
    var body = scope.querySelector('[data-stats-body]');
    if (!body) return;
    var tabs = scope.querySelectorAll('[data-stats-period]');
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
          '<span class="scn-row-main"><b title="' + esc(artists[a][0]) + '">' + esc(artists[a][0]) + '</b></span>' +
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
          '<span class="scn-row-main"><b title="' + esc(meta.title || key) + '">' + esc(meta.title || key) + '</b><em>' + esc(meta.artist || '') + '</em></span>' +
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

  function renderStatsBody() {
    renderStatsInto(document.getElementById('scn-stats'));
    renderStatsInto(document.querySelector('#scn-settings .scn-tabpane[data-pane="stats"]'));
  }

  function bindStatsScope(scope, onClose) {
    if (!scope) return;
    var closers = scope.querySelectorAll('[data-stats-close]');
    for (var i = 0; i < closers.length; i++) closers[i].addEventListener('click', onClose || closeStats);

    var tabs = scope.querySelectorAll('[data-stats-period]');
    for (var j = 0; j < tabs.length; j++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          statsPeriod = btn.getAttribute('data-stats-period');
          renderStatsBody();
        });
      })(tabs[j]);
    }

    var clear = scope.querySelector('[data-stats-clear]');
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

  function ensureStats() {
    if (document.getElementById('scn-stats') || !document.body) return;
    var wrap = document.createElement('div');
    wrap.id = 'scn-stats';
    wrap.className = 'scn-stats';
    wrap.innerHTML = statsMarkup();
    document.body.appendChild(wrap);

    wrap.addEventListener('click', function (e) { if (e.target === wrap) closeStats(); });
    bindStatsScope(wrap, closeStats);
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

  /* ============================================================
     LYRICS — Genius is fetched by the host (no CORS in the page),
     the answer comes back as a `scnlyrics|{json}` web message.
     ============================================================ */
  var lyrSeq = 0;
  var lyrMeta = { id: 0, title: '', artist: '' };

  function lyricsMarkup() {
    return '<div class="scn-lyrics__card" role="dialog" aria-modal="true" aria-label="' + t('lyricsTitle') + '">' +
      '<div class="scn-settings__head"><div><b>' + t('lyricsTitle') + '</b>' +
      '<span id="scn-lyrics-sub">' + t('lyricsSub') + '</span></div>' +
      '<button type="button" class="scn-settings__x" data-lyrics-close aria-label="' + t('close') + '">×</button></div>' +
      '<div class="scn-lyrics__body" id="scn-lyrics-body"></div>' +
      '<div class="scn-settings__foot scn-lyrics__foot">' +
      '<a class="scn-ghost scn-lyrics__src" id="scn-lyrics-src" href="#" target="_blank" rel="noopener" style="display:none">' + t('lyricsOpen') + ' ↗</a>' +
      '<button type="button" class="scn-primary" data-lyrics-close>' + t('close') + '</button></div></div>';
  }

  function ensureLyrics() {
    if (document.getElementById('scn-lyrics') || !document.body) return;
    var wrap = document.createElement('div');
    wrap.id = 'scn-lyrics';
    wrap.className = 'scn-lyrics';
    wrap.innerHTML = lyricsMarkup();
    document.body.appendChild(wrap);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) closeLyrics(); });
    var closers = wrap.querySelectorAll('[data-lyrics-close]');
    for (var i = 0; i < closers.length; i++) closers[i].addEventListener('click', closeLyrics);
  }

  function openLyrics() {
    closeSettings();
    closeStats();
    ensureLyrics();
    var wrap = document.getElementById('scn-lyrics');
    if (!wrap) return;

    var b = badge();
    var md = null;
    try { md = navigator.mediaSession && navigator.mediaSession.metadata; } catch (e) { }
    var title = b.title || (md && md.title) || '';
    var artist = b.artist || (md && md.artist) || '';

    var sub = document.getElementById('scn-lyrics-sub');
    if (sub) sub.textContent = artist && title ? artist + ' — ' + title : (title || artist || t('lyricsSub'));
    var body = document.getElementById('scn-lyrics-body');
    if (body) body.innerHTML = '<div class="scn-lyrics__state">' + t('lyricsLoading') + '</div>';
    var src = document.getElementById('scn-lyrics-src');
    if (src) { src.style.display = 'none'; src.setAttribute('href', '#'); }

    lyrSeq++;
    lyrMeta = { id: lyrSeq, title: title, artist: artist, duration: 0 };
    try {
      var nm0 = nativeMedia();
      if (nm0 && isFinite(nm0.duration)) lyrMeta.duration = Math.round(nm0.duration);
    } catch (e) { }
    wrap.classList.add('m-open');
    document.documentElement.classList.add('scn-lyrics-open');

    try {
      if (window.chrome && chrome.webview && chrome.webview.postMessage) {
        chrome.webview.postMessage('scnlyrics|' + JSON.stringify({
          id: lyrSeq, artist: artist, title: title, duration: lyrMeta.duration
        }));
        return;
      }
    } catch (e) { }
    renderLyrics({ id: lyrSeq, error: 'net' });
  }

  function closeLyrics() {
    var wrap = document.getElementById('scn-lyrics');
    if (wrap) wrap.classList.remove('m-open');
    document.documentElement.classList.remove('scn-lyrics-open');
    stopLyricsSync();
  }

  /* LRC lines: [mm:ss.xx] text. Genius only has plain text, LRCLIB usually
     ships timings, so the overlay switches to a karaoke-style list when they
     are available and stays a readable sheet otherwise. */
  var lyrSync = { lines: [], idx: -1, timer: null, offset: 0 };

  function parseLrc(src) {
    var out = [];
    if (!src) return out;
    var rows = String(src).split(/\r?\n/);
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var m = /\[(\d{1,2}):(\d{1,2}(?:[.,]\d+)?)\]/g;
      var times = [];
      var mm;
      while ((mm = m.exec(row))) times.push(Number(mm[1]) * 60 + Number(String(mm[2]).replace(',', '.')));
      var text = row.replace(/\[[^\]]*\]/g, '').trim();
      if (!times.length || !text) continue;
      for (var j = 0; j < times.length; j++) out.push({ t: times[j], text: text });
    }
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }

  function stopLyricsSync() {
    if (lyrSync.timer) { clearInterval(lyrSync.timer); lyrSync.timer = null; }
    lyrSync.lines = [];
    lyrSync.idx = -1;
  }

  function startLyricsSync() {
    stopLyricsTimersOnly();
    lyrSync.timer = setInterval(tickLyricsSync, 250);
    tickLyricsSync();
  }

  function stopLyricsTimersOnly() {
    if (lyrSync.timer) { clearInterval(lyrSync.timer); lyrSync.timer = null; }
  }

  function tickLyricsSync() {
    if (!lyrSync.lines.length) return;
    var wrap = document.getElementById('scn-lyrics');
    if (!wrap || !wrap.classList.contains('m-open')) { stopLyricsTimersOnly(); return; }
    var el = nativeMedia();
    var now = (el && isFinite(el.currentTime) ? el.currentTime : 0) + lyrSync.offset;
    var idx = -1;
    for (var i = 0; i < lyrSync.lines.length; i++) {
      if (lyrSync.lines[i].t <= now + 0.12) idx = i;
      else break;
    }
    if (idx === lyrSync.idx) return;
    lyrSync.idx = idx;
    var nodes = document.querySelectorAll('#scn-lyrics-body .scn-lyric');
    for (var n = 0; n < nodes.length; n++) nodes[n].classList.toggle('m-on', n === idx);
    if (idx >= 0 && nodes[idx]) {
      var host = document.getElementById('scn-lyrics-body');
      try {
        if (host) {
          var hr = host.getBoundingClientRect(), nr = nodes[idx].getBoundingClientRect();
          var delta = (nr.top - hr.top) + host.scrollTop - (host.clientHeight - nr.height) / 2;
          host.scrollTo({ top: Math.max(0, delta), behavior: 'smooth' });
        }
      } catch (e) { }
    }
  }

  function renderLyrics(res) {
    if (!res) return;
    if (res.id && lyrMeta.id && Number(res.id) !== lyrMeta.id) return;
    var body = document.getElementById('scn-lyrics-body');
    if (!body) return;
    stopLyricsSync();

    var src = document.getElementById('scn-lyrics-src');
    if (res.ok && (res.text || res.lrc)) {
      var lines = parseLrc(res.lrc || '');
      if (lines.length) {
        lyrSync.lines = lines;
        lyrSync.idx = -2;
        body.innerHTML = '';
        var list = document.createElement('div');
        list.className = 'scn-lyrics__sync';
        for (var i = 0; i < lines.length; i++) {
          (function (line, n) {
            var p = document.createElement('p');
            p.className = 'scn-lyric';
            p.textContent = line.text;
            p.addEventListener('click', function () {
              var el = nativeMedia();
              if (el) { try { el.currentTime = Math.max(0, line.t - lyrSync.offset); } catch (e) { } }
            });
            list.appendChild(p);
          })(lines[i], i);
        }
        body.appendChild(list);
        var badge = document.createElement('div');
        badge.className = 'scn-lyrics__badge';
        badge.textContent = 'LRC · ' + (res.source === 'lrclib' ? 'LRCLIB' : 'Genius');
        body.appendChild(badge);
        startLyricsSync();
      } else {
        body.innerHTML = '';
        var pre = document.createElement('div');
        pre.className = 'scn-lyrics__text';
        pre.textContent = String(res.text || '');
        body.appendChild(pre);
      }
      if (src) {
        if (res.url) { src.style.display = ''; src.setAttribute('href', String(res.url)); }
        else { src.style.display = 'none'; }
        src.textContent = (res.source === 'lrclib' ? 'LRCLIB' : 'Genius') + ' ↗';
      }
      return;
    }

    var key = res.error === 'empty' ? 'lyricsEmpty'
      : res.error === 'instrumental' ? 'lyricsInstrumental'
      : 'lyricsError';
    body.innerHTML = '<div class="scn-lyrics__state">' + t(key) + '</div>';
  }

  try {
    if (window.chrome && chrome.webview && chrome.webview.addEventListener) {
      chrome.webview.addEventListener('message', function (e) {
        var d = e && e.data;
        if (typeof d !== 'string') return;
        if (d.indexOf('scnlyrics|') === 0) {
          var payload = null;
          try { payload = JSON.parse(d.slice('scnlyrics|'.length)); } catch (err) { return; }
          renderLyrics(payload);
          return;
        }
        if (d.indexOf('scnisland|') === 0) {
          setIsland(d.slice('scnisland|'.length) === '1');
          return;
        }
        if (d.indexOf('scncmd|') === 0) {
          var cmd = d.slice('scncmd|'.length);
          if (cmd === 'playpause') { var pl = document.querySelector('.playControls__play'); if (pl) pl.click(); }
          else if (cmd === 'next') { var nx = document.querySelector('.playControls__next'); if (nx) nx.click(); }
          else if (cmd === 'prev') { var pv = document.querySelector('.playControls__prev'); if (pv) pv.click(); }
          else if (cmd === 'search') openSearch();
          else if (cmd === 'stats') openStats();
          else if (cmd === 'widgetsoff') { lookCfg.widgets = false; saveLook(); syncLook(); }
          return;
        }
      });
    }
  } catch (e) { }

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
      if (!lookBooted && document.body) { lookBooted = true; applyLook(); }
      ensureHeaderStats();
      ensurePlayerUi();
      ensureVisualizer();
      updateFullState();
      upscalePlayerArt();
      updateState();
      updateIsland();
      if (location.href !== lastHref) {
        var first = !lastHref;
        lastHref = location.href;
        saveSession(true);
        if (!first) restoreScroll();
      }
    } catch (e) { }
  }

  applyLook();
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
})();


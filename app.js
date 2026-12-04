(() => {
  // maps 按轮换顺序排列，anchorAt 是 maps[0] 的实测起始时间。
  // 地图全景来自 apex-map-xhh 的运行时资源，原图见 Apex Legends Wiki 各地图的 Gallery。
  const SEASON = {
    number: 31,
    split: 1,
    startsAt: '2026-11-04T02:00:00+08:00',
    endsAt: '2026-12-30T02:00:00+08:00', // 暂按八周设置，待准确结束时间确认。
    anchorAt: '2026-11-27T14:00:00+08:00',
    durationMinutes: 270,
    maps: [
      { name: '残月', en: 'Broken Moon', color: 'moon', image: 'broken-moon.webp', focus: '51% 35%' },
      { name: '风暴点', en: 'Storm Point', color: 'storm', image: 'storm-point.webp', focus: '58% 63%' },
      { name: '电力区', en: 'E-District', color: 'district', image: 'e-district.webp', focus: '52% 59%' },
    ],
  };

  const POOL = SEASON.maps;
  const ANCHOR = Date.parse(SEASON.anchorAt);
  const SPLIT_START = Date.parse(SEASON.startsAt);
  const SPLIT_END = Date.parse(SEASON.endsAt);
  const BLOCK = SEASON.durationMinutes * 60_000;
  const CYCLE = BLOCK * POOL.length;
  const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const THEME_KEY = 'apex-theme';
  const THEME_LABELS = { auto: '跟随系统', light: '浅色', dark: '深色' };

  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  const themeControl = $('theme-control');
  const themeButton = $('theme-button');
  const themeMenu = $('theme-menu');
  const themeOptions = themeMenu.querySelectorAll('[data-mode]');
  const artwork = $('artwork');
  const hero = $('hero');
  const mapToggle = $('map-toggle');
  const schedule = $('schedule');
  const scheduleToggle = $('schedule-toggle');
  const scheduleList = $('schedule-list');

  let current;
  let next;
  let showingNext = false;
  let currentBlock;
  let mapKey;
  let scheduleKey;
  const images = new Map();

  function rotationAt(now) {
    if (now < SPLIT_START) return { phase: 'upcoming' };
    if (now >= SPLIT_END) return { phase: 'ended' };
    const position = ((now - ANCHOR) % CYCLE + CYCLE) % CYCLE;
    const idx = Math.floor(position / BLOCK);
    const start = now - position + idx * BLOCK;
    return {
      phase: 'active',
      map: POOL[idx],
      start: Math.max(start, SPLIT_START),
      end: Math.min(start + BLOCK, SPLIT_END),
    };
  }

  const pad = (value) => String(value).padStart(2, '0');
  const fmtTime = (date) => pad(date.getHours()) + ':' + pad(date.getMinutes());
  const fmtDate = (date) => pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  const dayKey = (date) => date.getFullYear() + '-' + fmtDate(date);
  const dayLabel = (date) => (date.getMonth() + 1) + '月' + date.getDate() + '日 ' + WEEK[date.getDay()];

  function relativeTime(base, date) {
    if (dayKey(base) === dayKey(date)) return fmtTime(date);
    const tomorrow = new Date(base);
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (dayKey(tomorrow) === dayKey(date)) return '次日 ' + fmtTime(date);
    return fmtDate(date) + ' ' + fmtTime(date);
  }

  function fmtCountdown(milliseconds) {
    const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(pad).join(':');
  }

  function fmtDuration(minutes) {
    const hours = Math.floor(minutes / 60);
    const remainder = minutes % 60;
    return [hours && hours + ' 小时', remainder && remainder + ' 分钟'].filter(Boolean).join(' ') || '不足 1 分钟';
  }

  function fmtOffset(date) {
    const minutes = -date.getTimezoneOffset();
    const absolute = Math.abs(minutes);
    return 'UTC' + (minutes < 0 ? '−' : '+') + pad(Math.floor(absolute / 60)) + ':' + pad(absolute % 60);
  }

  function loadArtwork(map) {
    if (images.has(map)) return;
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.style.objectPosition = map.focus;
    img.src = './maps/' + map.image;
    images.set(map, img);
    artwork.append(img);
  }

  function renderMap(date) {
    const active = current.phase === 'active';
    const slot = showingNext ? next : current;
    hero.dataset.view = active ? (showingNext ? 'next' : 'current') : 'idle';
    $('rotation-details').hidden = !active;
    mapToggle.hidden = !next;
    artwork.hidden = !active;
    if (!active) {
      $('map-status').textContent = '排位赛段';
      const upcoming = current.phase === 'upcoming';
      const splitStart = new Date(SPLIT_START);
      $('map-name').textContent = upcoming ? '赛段尚未开始' : '本赛段已结束';
      $('map-caption').textContent = upcoming
        ? dayLabel(splitStart) + ' ' + fmtTime(splitStart) + ' 开始'
        : '等待新赛段排期更新';
      return;
    }

    loadArtwork(slot.map);
    if (next) loadArtwork(next.map);
    for (const [map, image] of images) image.classList.toggle('is-visible', map === slot.map);

    const start = new Date(slot.start);
    const end = new Date(slot.end);
    $('map-status').textContent = showingNext ? '下一张地图' : '当前地图';
    $('map-name').textContent = slot.map.name;
    $('map-caption').textContent = slot.map.en;
    $('count-label').textContent = showingNext ? dayLabel(start) + ' 开始' : (next ? '距离轮换' : '距离赛段结束');
    $('progress').hidden = showingNext;
    $('start-label').textContent = showingNext ? '持续' : '开始';
    $('start-time').textContent = showingNext
      ? fmtDuration(Math.floor((slot.end - slot.start) / 60_000))
      : relativeTime(date, start);
    $('end-time').textContent = relativeTime(showingNext ? start : date, end);
    if (showingNext) $('countdown').textContent = fmtTime(start);

    if (next) {
      $('map-toggle-label').textContent = showingNext ? '返回当前地图' : '下一张 · ' + next.map.name;
      const time = $('map-toggle-time');
      time.hidden = showingNext;
      time.dateTime = new Date(next.start).toISOString();
      time.textContent = relativeTime(date, new Date(next.start));
    }
  }

  function renderCountdown(now) {
    const value = fmtCountdown(current.end - now);
    const percent = (now - current.start) / (current.end - current.start) * 100;
    $('countdown').textContent = value;
    $('progress-fill').style.width = percent.toFixed(2) + '%';
    $('progress').setAttribute('aria-valuenow', Math.round(percent));
    $('progress').setAttribute('aria-valuetext', '剩余 ' + value);
  }

  function renderSchedule(date, localKey) {
    const clock = $('local-clock');
    clock.textContent = fmtDate(date) + ' ' + fmtTime(date) + ':' + pad(date.getSeconds()) + ' ' + fmtOffset(date);
    clock.dateTime = date.toISOString();
    const start = current.start ?? SPLIT_START;
    const key = [current.phase, start, localKey].join(':');
    if (key === scheduleKey) return;
    scheduleKey = key;

    if (current.phase === 'ended') {
      scheduleList.innerHTML = '<li class="empty">本赛段排期已结束，等待新赛段排期更新。</li>';
      return;
    }

    const previousScroll = scheduleList.scrollTop;
    const today = dayKey(date);
    let html = '';
    let previousDay;
    for (let time = start; time < SPLIT_END;) {
      const slot = rotationAt(time);
      const from = new Date(time);
      const to = new Date(slot.end);
      const day = dayKey(from);
      if (day !== previousDay) {
        if (previousDay) html += '</ul></li>';
        previousDay = day;
        html += '<li class="day-card"><h3 class="day-heading"><time datetime="' + day + '">' + dayLabel(from)
          + '</time>' + (day === today ? '<span class="today">今天</span>' : '')
          + '</h3><ul class="day-slots" role="list">';
      }
      const isCurrent = time === current.start;
      html += '<li class="slot"' + (isCurrent ? ' aria-current="time"' : '') + '>'
        + '<span class="dot ' + slot.map.color + '" aria-hidden="true"></span>'
        + '<span class="slot-map">' + slot.map.name + (isCurrent ? '<span class="now-label">现在</span>' : '') + '</span>'
        + '<span class="slot-time"><time datetime="' + from.toISOString() + '">' + fmtTime(from) + '</time> — '
        + '<time datetime="' + to.toISOString() + '">' + relativeTime(from, to) + '</time></span></li>';
      time = slot.end;
    }
    scheduleList.innerHTML = html + '</ul></li>';
    scheduleList.scrollTop = previousScroll;
  }

  function tick() {
    const date = new Date();
    const now = date.getTime();
    current = rotationAt(now);
    const block = current.start ?? current.phase;
    if (currentBlock !== block) {
      currentBlock = block;
      showingNext = false;
      next = current.phase === 'active' && current.end < SPLIT_END ? rotationAt(current.end) : null;
    }

    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const localKey = [dayKey(date), date.getTimezoneOffset(), zone].join(':');
    const key = [block, showingNext, localKey].join(':');
    if (key !== mapKey) {
      mapKey = key;
      renderMap(date);
    }
    if (current.phase === 'active' && !showingNext) renderCountdown(now);
    if (schedule.open) renderSchedule(date, localKey);
  }

  function applyTheme(mode) {
    const dark = mode === 'dark' || (mode === 'auto' && systemTheme.matches);
    root.dataset.themeMode = mode;
    root.dataset.theme = dark ? 'dark' : 'light';
    $('meta-theme').content = dark ? '#0a111a' : '#e9eef4';
    $('theme-label').textContent = mode === 'auto' ? '自动' : THEME_LABELS[mode];
    themeButton.setAttribute('aria-label', '主题：' + THEME_LABELS[mode] + '，打开选择');
    for (const option of themeOptions) {
      option.setAttribute('aria-pressed', String(option.dataset.mode === mode));
    }
  }

  function closeThemeMenu(restoreFocus = false) {
    themeMenu.hidden = true;
    themeButton.setAttribute('aria-expanded', 'false');
    if (restoreFocus) themeButton.focus();
  }

  themeButton.addEventListener('click', () => {
    if (!themeMenu.hidden) {
      closeThemeMenu();
      return;
    }
    themeMenu.hidden = false;
    themeButton.setAttribute('aria-expanded', 'true');
    themeMenu.querySelector('[aria-pressed="true"]').focus();
  });

  for (const option of themeOptions) {
    option.addEventListener('click', () => {
      const mode = option.dataset.mode;
      applyTheme(mode);
      try { localStorage.setItem(THEME_KEY, mode); } catch {}
      closeThemeMenu(true);
    });
  }

  themeControl.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !themeMenu.hidden) {
      event.preventDefault();
      closeThemeMenu(true);
    }
  });
  themeControl.addEventListener('focusout', (event) => {
    if (!themeControl.contains(event.relatedTarget)) closeThemeMenu();
  });
  document.addEventListener('click', (event) => {
    if (!themeControl.contains(event.target)) closeThemeMenu();
  });
  systemTheme.addEventListener('change', () => {
    if (root.dataset.themeMode === 'auto') applyTheme('auto');
  });

  function setMapView(preview) {
    if (!next || showingNext === preview) return;
    showingNext = preview;
    tick();
  }

  function openSchedule() {
    if (schedule.open) return;
    closeThemeMenu();
    schedule.showModal();
    tick();
  }

  function bindVerticalSwipe(element, onSwipe) {
    let start;
    element.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.pointerType === 'mouse') return;
      start = { id: event.pointerId, x: event.clientX, y: event.clientY };
    });
    element.addEventListener('pointerup', (event) => {
      if (start?.id !== event.pointerId) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      start = null;
      if (Math.abs(dy) > Math.max(42, Math.abs(dx) * 1.5)) onSwipe(dy < 0);
    });
    element.addEventListener('pointercancel', () => { start = null; });
  }

  mapToggle.addEventListener('click', () => setMapView(!showingNext));
  bindVerticalSwipe(artwork, setMapView);
  scheduleToggle.addEventListener('click', openSchedule);
  bindVerticalSwipe(scheduleToggle, (up) => { if (up) openSchedule(); });
  $('schedule-close').addEventListener('click', () => schedule.close());
  schedule.addEventListener('click', (event) => {
    if (event.target === schedule) schedule.close();
  });
  schedule.addEventListener('close', () => {
    if (!schedule.open) scheduleToggle.focus({ preventScroll: true });
  });

  $('season-info').textContent = '赛季 ' + SEASON.number + ' · 赛段 ' + SEASON.split;
  $('season-duration').textContent = fmtDuration(SEASON.durationMinutes) + '/张';
  document.title = 'APEX 排位地图轮换 · 赛季 ' + SEASON.number;
  applyTheme(root.dataset.themeMode);
  tick();
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
})();

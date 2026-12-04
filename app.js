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
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const themeControl = $('theme-control');
  const themeButton = $('theme-button');
  const themeMenu = $('theme-menu');
  const themeOptions = themeMenu.querySelectorAll('[data-mode]');
  const artwork = $('artwork');
  const overview = $('overview');
  const mapStage = $('map-stage');
  const mapViewport = $('map-viewport');
  const mapPanel = $('map-panel');
  const mapFields = indexPanel(mapPanel);
  const mapPreview = mapPanel.cloneNode(true);
  const previewFields = indexPanel(mapPreview);
  for (const field of Object.values(previewFields)) field.removeAttribute('id');
  mapPreview.removeAttribute('id');
  mapPreview.classList.add('map-preview');
  mapPreview.setAttribute('aria-hidden', 'true');
  mapPreview.inert = true;
  mapPreview.hidden = true;
  mapViewport.append(mapPreview);
  const hero = $('hero');
  const mapToggle = $('map-toggle');
  const schedule = $('schedule');
  const scheduleShade = $('schedule-shade');
  const scheduleToggle = $('schedule-toggle');
  const scheduleClose = $('schedule-close');
  const scheduleHandoff = $('schedule-handoff');
  const scheduleList = $('schedule-list');

  let current;
  let next;
  let showingNext = false;
  let currentBlock;
  let mapKey;
  let scheduleKey;
  let mapMotion;
  let scheduleMotion;
  const images = new Map();

  function indexPanel(panel) {
    return Object.fromEntries(Array.from(panel.querySelectorAll('[id]'), (field) => [field.id, field]));
  }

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

  function loadArtwork(map, priority) {
    const cached = images.get(map);
    if (cached) {
      if (priority === 'high') cached.fetchPriority = 'high';
      return cached;
    }

    const picture = document.createElement('picture');
    const mobile = document.createElement('source');
    mobile.media = '(max-width: 739px)';
    mobile.srcset = './maps/mobile/' + map.image;
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.fetchPriority = priority;
    img.style.objectPosition = map.focus;
    picture.append(mobile, img);
    artwork.append(picture);
    img.src = './maps/' + map.image;
    images.set(map, img);
    return img;
  }

  function preloadNextArtwork(visible, map) {
    if (images.has(map)) return;
    // 留一帧给首图完成绘制，再启动下一张图的请求。
    const afterPaint = () => requestAnimationFrame(() => requestAnimationFrame(() => {
      if (next?.map === map) loadArtwork(map, 'low');
    }));
    if (visible.decode) {
      visible.decode().then(afterPaint, afterPaint);
    } else if (visible.complete) {
      afterPaint();
    } else {
      for (const event of ['load', 'error']) visible.addEventListener(event, afterPaint, { once: true });
    }
  }

  function renderMapPanel(fields, date, preview) {
    const active = current.phase === 'active';
    fields['rotation-details'].hidden = !active;
    if (!active) {
      fields['map-status'].textContent = '排位赛段';
      const upcoming = current.phase === 'upcoming';
      const splitStart = new Date(SPLIT_START);
      fields['map-name'].textContent = upcoming ? '赛段尚未开始' : '本赛段已结束';
      fields['map-caption'].textContent = upcoming
        ? dayLabel(splitStart) + ' ' + fmtTime(splitStart) + ' 开始'
        : '等待新赛段排期更新';
      return;
    }

    const slot = preview ? next : current;
    const start = new Date(slot.start);
    const end = new Date(slot.end);
    fields['map-status'].textContent = preview ? '下一张地图' : '当前地图';
    fields['map-name'].textContent = slot.map.name;
    fields['map-caption'].textContent = slot.map.en;
    fields['count-label'].textContent = preview ? dayLabel(start) + ' 开始' : (next ? '距离轮换' : '距离赛段结束');
    fields.progress.hidden = preview;
    fields['start-label'].textContent = preview ? '持续' : '开始';
    fields['start-time'].textContent = preview
      ? fmtDuration(Math.floor((slot.end - slot.start) / 60_000))
      : relativeTime(date, start);
    fields['end-time'].textContent = relativeTime(preview ? start : date, end);
    if (preview) fields.countdown.textContent = fmtTime(start);
  }

  function renderMap(date) {
    const active = current.phase === 'active';
    const slot = showingNext ? next : current;
    hero.dataset.view = active ? (showingNext ? 'next' : 'current') : 'idle';
    mapStage.toggleAttribute('data-map-draggable', Boolean(next));
    mapToggle.hidden = mapPreview.hidden = !next;
    artwork.hidden = !active;
    renderMapPanel(mapFields, date, showingNext);
    if (active) {
      const visible = loadArtwork(slot.map, 'high');
      if (next && !showingNext) preloadNextArtwork(visible, next.map);
    }
    if (next) renderMapPanel(previewFields, date, !showingNext);
    for (const [map, image] of images) image.classList.toggle('is-visible', map === slot.map);

    if (next) {
      $('map-toggle-label').textContent = showingNext ? '返回当前地图' : '下一张 · ' + next.map.name;
      const time = $('map-toggle-time');
      time.hidden = showingNext;
      time.dateTime = new Date(next.start).toISOString();
      time.textContent = relativeTime(date, new Date(next.start));
    }
  }

  function renderCountdown(fields, now) {
    const value = fmtCountdown(current.end - now);
    const percent = (now - current.start) / (current.end - current.start) * 100;
    fields.countdown.textContent = value;
    fields['progress-fill'].style.width = percent.toFixed(2) + '%';
    fields.progress.setAttribute('aria-valuenow', Math.round(percent));
    fields.progress.setAttribute('aria-valuetext', '剩余 ' + value);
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

  function tick(prepareSchedule = false) {
    const date = new Date();
    const now = date.getTime();
    current = rotationAt(now);
    const block = current.start ?? current.phase;
    if (currentBlock !== block) {
      resetMapMotion();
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
    if (current.phase === 'active') renderCountdown(showingNext ? previewFields : mapFields, now);
    if (schedule.open || prepareSchedule) renderSchedule(date, localKey);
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

  const clamp = (value) => Math.max(0, Math.min(1, value));
  function smooth(value) {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  }

  function stopFrame(motion) {
    cancelAnimationFrame(motion.frame);
    motion.frame = 0;
  }

  function settle(motion, target, releaseSpeed) {
    stopFrame(motion);
    motion.target = target;
    const from = motion.progress;
    const delta = target - from;
    const distance = Math.abs(delta);
    if (reducedMotion.matches || distance < 0.004) {
      motion.finish(target);
      return;
    }

    const duration = motion.duration(distance);
    const start = performance.now();
    const slope = releaseSpeed === undefined ? 0.9
      : Math.max(0, Math.min(2.6, releaseSpeed * duration / delta));
    function frame(now) {
      const t = clamp((now - start) / duration);
      motion.progress = from + delta * motion.ease(t, slope);
      motion.paint();
      if (t < 1) motion.frame = requestAnimationFrame(frame);
      else motion.finish(target);
    }
    motion.frame = requestAnimationFrame(frame);
  }

  function resetMapMotion() {
    if (!mapMotion) return;
    stopFrame(mapMotion);
    mapMotion.done = true;
    mapMotion.image.classList.remove('is-preview');
    mapPanel.style.removeProperty('transform');
    mapPreview.style.removeProperty('transform');
    artwork.style.removeProperty('--art-preview');
    mapToggle.style.removeProperty('--map-action-opacity');
    mapStage.removeAttribute('data-map-moving');
    mapMotion = null;
  }

  function beginMapMotion() {
    if (mapMotion) return mapMotion;
    if (!next || schedule.open) return null;

    const motion = {
      progress: 0, target: 0, frame: 0,
      direction: showingNext ? 1 : -1,
      distance: mapViewport.clientHeight,
      image: loadArtwork((showingNext ? current : next).map, 'high'),
      duration: (distance) => 270 * (0.52 + 0.48 * distance),
      ease: (t, slope) => smooth(t) + slope * t * (1 - t) ** 2,
      paint() {
        const p = this.progress;
        // 两个同高面板首尾相接，信息在同一个窗口内裁切。
        mapPanel.style.transform = 'translate3d(0,' + (this.direction * p * 100) + '%,0)';
        mapPreview.style.transform = 'translate3d(0,' + (-this.direction * (1 - p) * 100) + '%,0)';
        artwork.style.setProperty('--art-preview', smooth((p - 0.35) / 0.3));
        mapToggle.style.setProperty('--map-action-opacity', 1 - smooth(p / 0.16));
      },
      finish(target) {
        resetMapMotion();
        if (target) {
          showingNext = !showingNext;
          tick();
        }
      },
    };
    mapMotion = motion;
    if (!reducedMotion.matches) {
      mapStage.setAttribute('data-map-moving', '');
      motion.image.classList.add('is-preview');
      motion.paint();
    }
    return motion;
  }

  function beginScheduleMotion() {
    if (scheduleMotion) return scheduleMotion;
    resetMapMotion();
    closeThemeMenu();
    const wasOpen = schedule.open;
    // 开始拖动时先显示面板，完成后交给原生模态框管理焦点和键盘。
    if (!wasOpen) schedule.setAttribute('open', '');
    const origin = scheduleToggle.getBoundingClientRect();
    const panel = schedule.getBoundingClientRect();
    const fullWidth = panel.width >= window.innerWidth - 1;
    const inset = Math.max(0, (panel.width - origin.width) / 2);
    const startScale = Math.max(1, origin.width / panel.width);
    const left = origin.left - panel.left - inset;
    const top = origin.top - panel.top;
    const clipBottom = Math.max(0, panel.height - origin.height);
    const radius = parseFloat(getComputedStyle(scheduleToggle).borderTopLeftRadius);
    const panelRadius = parseFloat(getComputedStyle(schedule).borderTopLeftRadius);

    const motion = {
      progress: Number(wasOpen), target: Number(wasOpen), frame: 0,
      direction: -1,
      distance: Math.min(380, Math.max(180, window.innerHeight * 0.48)),
      duration: (distance) => distance < 0.18 ? 90 + distance / 0.18 * 190 : 280 + (distance - 0.18) / 0.82 * 100,
      ease: (t) => (1 - (1 + 7 * t) * Math.exp(-7 * t)) / (1 - 8 * Math.exp(-7)),
      paint() {
        const p = this.progress;
        const rest = 1 - p;
        const side = inset * rest;
        const scale = 1 + (startScale - 1) * rest;
        const dim = smooth(p / 0.75);
        const corner = radius * rest + panelRadius * p;
        // 固定列表尺寸，只移动和裁切面板，拖动中不重新排版日期卡。
        schedule.style.visibility = p === 0 ? 'hidden' : '';
        schedule.style.transform = 'translate3d(' + left * rest + 'px,' + top * rest + 'px,0) scaleX(' + scale + ')';
        schedule.style.clipPath = 'inset(0 ' + side + 'px ' + clipBottom * rest + 'px ' + side + 'px round ' + corner + 'px)';
        schedule.style.setProperty('--schedule-inset', side + 'px');
        schedule.style.setProperty('--schedule-entry-scale', 1 / scale);
        schedule.style.setProperty('--schedule-surface', p * 100 + '%');
        schedule.style.setProperty('--schedule-entry-opacity', 1 - smooth((p - 0.06) / 0.21));
        schedule.style.setProperty('--schedule-title-opacity', smooth((p - 0.27) / 0.16));
        schedule.style.setProperty('--schedule-title-scale', 1 - 0.28 * rest);
        schedule.style.setProperty('--schedule-close-opacity', smooth((p - 0.4) / 0.5));
        schedule.style.setProperty('--schedule-content-opacity', smooth((p - 0.12) / 0.5));
        schedule.style.setProperty('--schedule-dim', dim);
        scheduleShade.style.opacity = dim;
        if (fullWidth) overview.style.transform = 'scale(' + (1 - 0.025 * p) + ')';
        scheduleToggle.style.opacity = p === 0 ? '' : '0';
      },
      finish(target) {
        stopFrame(this);
        this.done = true;
        scheduleMotion = null;
        schedule.removeAttribute('data-moving');
        schedule.removeAttribute('data-pulling');
        schedule.removeAttribute('style');
        scheduleHandoff.hidden = true;
        scheduleShade.hidden = true;
        overview.style.removeProperty('transform');
        scheduleToggle.style.removeProperty('opacity');
        scheduleToggle.setAttribute('aria-expanded', String(Boolean(target)));
        if (target) {
          if (!wasOpen) {
            schedule.removeAttribute('open');
            schedule.showModal();
          }
          tick();
        } else if (wasOpen) {
          schedule.close();
        } else {
          schedule.removeAttribute('open');
        }
      },
    };
    scheduleMotion = motion;
    if (!wasOpen) tick();
    if (!reducedMotion.matches) {
      schedule.dataset.moving = '';
      schedule.style.setProperty('--schedule-entry-height', origin.height + 'px');
      scheduleShade.hidden = wasOpen;
      scheduleHandoff.hidden = false;
      motion.paint();
    }
    return motion;
  }

  function setScheduleOpen(open) {
    if (!scheduleMotion && open === schedule.open) return;
    settle(beginScheduleMotion(), Number(open));
  }

  function dragMotion(motion, threshold) {
    stopFrame(motion);
    const from = motion.progress;
    const fallback = motion.target;
    const ratio = motion.direction / motion.distance;
    let distance = 0;
    return {
      move(dy) {
        if (motion.done) return;
        distance = dy;
        motion.progress = clamp(from + dy * ratio);
        if (motion.frame || reducedMotion.matches) return;
        motion.frame = requestAnimationFrame(() => {
          motion.frame = 0;
          motion.paint();
        });
      },
      release(velocity, cancelled) {
        if (motion.done) return;
        const projected = motion.progress + (Math.abs(distance) >= 18 ? velocity * ratio * 120 : 0);
        settle(motion, cancelled ? fallback : Number(projected >= threshold), velocity * ratio);
      },
    };
  }

  let ignoreClickUntil = 0;

  function bindVerticalDrag(element, begin) {
    let drag;
    function release(cancelled) {
      if (drag?.control) {
        const speed = performance.now() - drag.time < 95 ? drag.velocity : 0;
        ignoreClickUntil = performance.now() + 250;
        drag.control.release(speed, cancelled);
      }
      drag = null;
    }

    element.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary) {
        release(true);
        return;
      }
      if (event.button !== 0) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, lastY: event.clientY,
        time: performance.now(), velocity: 0 };
    });
    element.addEventListener('pointermove', (event) => {
      if (event.pointerId !== drag?.id) return;
      const dy = event.clientY - drag.y;
      if (!drag.control) {
        const dx = Math.abs(event.clientX - drag.x);
        if (Math.max(dx, Math.abs(dy)) < 8) return;
        drag.control = Math.abs(dy) > dx * 1.18 ? begin(dy) : null;
        if (!drag.control) {
          drag = null;
          return;
        }
        element.setPointerCapture(event.pointerId);
      }
      if (event.cancelable) event.preventDefault();
      const now = performance.now();
      const elapsed = now - drag.time;
      if (elapsed > 1) drag.velocity = drag.velocity * 0.25 + (event.clientY - drag.lastY) / elapsed * 0.75;
      drag.time = now;
      drag.lastY = event.clientY;
      drag.control.move(dy);
    });
    element.addEventListener('pointerup', (event) => {
      if (event.pointerId === drag?.id) release(false);
    });
    for (const type of ['pointercancel', 'lostpointercapture']) {
      element.addEventListener(type, (event) => {
        if (type === 'lostpointercapture' && event.target !== element) return;
        if (event.pointerId === drag?.id) release(true);
      });
    }
  }

  // 排期优先交给浏览器原生滚动，列表到顶后才接管继续下拉的部分。
  let listPull;
  scheduleList.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1 || scheduleMotion) return;
    const touch = event.touches[0];
    listPull = {
      id: touch.identifier, x: touch.clientX, lastY: touch.clientY, time: event.timeStamp, velocity: 0,
      edge: scheduleList.scrollTop <= 0 ? touch.clientY : null,
    };
  }, { passive: true });
  scheduleList.addEventListener('touchmove', (event) => {
    const touch = event.changedTouches[0];
    if (touch?.identifier !== listPull?.id || !listPull || event.touches.length !== 1) return;
    const dy = touch.clientY - listPull.lastY;
    const elapsed = event.timeStamp - listPull.time;
    if (elapsed > 1) listPull.velocity = listPull.velocity * 0.25 + dy / elapsed * 0.75;
    listPull.lastY = touch.clientY;
    listPull.time = event.timeStamp;
    if (!listPull.control) {
      if (scheduleList.scrollTop > 0) {
        listPull.edge = null;
        return;
      }
      if (listPull.edge === null || dy <= 0) listPull.edge = touch.clientY;
      const travel = touch.clientY - listPull.edge;
      if (travel < 22 || travel <= Math.abs(touch.clientX - listPull.x) * 1.18) return;
      schedule.dataset.pulling = '';
      listPull.control = dragMotion(beginScheduleMotion(), 0.5);
    }
    listPull.control.move(touch.clientY - listPull.edge - 22);
  }, { passive: true });
  for (const type of ['touchend', 'touchcancel']) {
    scheduleList.addEventListener(type, (event) => {
      if (!listPull || event.changedTouches[0]?.identifier !== listPull.id) return;
      const speed = event.timeStamp - listPull.time < 95 ? listPull.velocity : 0;
      listPull.control?.release(speed, type === 'touchcancel');
      listPull = null;
    }, { passive: true });
  }

  document.addEventListener('click', (event) => {
    if (event.detail > 0 && performance.now() < ignoreClickUntil) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  mapToggle.addEventListener('click', () => {
    const target = mapMotion ? 1 - mapMotion.target : 1;
    const motion = beginMapMotion();
    if (motion) settle(motion, target);
  });
  bindVerticalDrag(mapStage, (dy) => {
    if (!mapMotion && (dy < 0) === showingNext) return null;
    const motion = beginMapMotion();
    return motion ? dragMotion(motion, 0.46) : null;
  });
  scheduleToggle.addEventListener('click', () => setScheduleOpen(true));
  scheduleClose.addEventListener('click', () => setScheduleOpen(false));
  bindVerticalDrag(scheduleToggle, (dy) => dy < 0 || scheduleMotion ? dragMotion(beginScheduleMotion(), 0.5) : null);
  bindVerticalDrag($('schedule-head'), (dy) => dy > 0 || scheduleMotion ? dragMotion(beginScheduleMotion(), 0.5) : null);
  schedule.addEventListener('click', (event) => {
    if (event.target === schedule) setScheduleOpen(false);
  });
  schedule.addEventListener('cancel', (event) => {
    event.preventDefault();
    setScheduleOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && scheduleMotion && !schedule.matches(':modal')) {
      event.preventDefault();
      setScheduleOpen(false);
    }
  });
  schedule.addEventListener('close', () => {
    if (!schedule.open) scheduleToggle.focus({ preventScroll: true });
  });
  function finishActiveMotion() {
    if (mapMotion) mapMotion.finish(mapMotion.target);
    if (scheduleMotion) scheduleMotion.finish(scheduleMotion.target);
  }
  window.addEventListener('resize', finishActiveMotion);
  reducedMotion.addEventListener('change', finishActiveMotion);

  $('season-info').textContent = '赛季 ' + SEASON.number + ' · 赛段 ' + SEASON.split;
  $('season-duration').textContent = fmtDuration(SEASON.durationMinutes) + '/张';
  document.title = 'APEX 排位地图轮换 · 赛季 ' + SEASON.number;
  applyTheme(root.dataset.themeMode);
  tick();
  if (window.requestIdleCallback) requestIdleCallback(() => tick(true), { timeout: 500 });
  else setTimeout(() => tick(true), 100);
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
})();

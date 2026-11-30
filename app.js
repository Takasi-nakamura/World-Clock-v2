// ===== World Clock PWA — Modern Edition =====

(() => {
  'use strict';

  // ── City List — curated manual list (name → IANA zone) ──────────────
  const CITIES = [
    // Japan
    { name: '東京', zone: 'Asia/Tokyo' },

    // USA
    { name: 'ニューヨーク', zone: 'America/New_York' },
    { name: 'ニュージャージー', zone: 'America/New_York' },
    { name: 'オースティン', zone: 'America/Chicago' },
    { name: 'フォートコリンズ', zone: 'America/Denver' },
    { name: 'デンバー', zone: 'America/Denver' },
    { name: 'フェニックス', zone: 'America/Phoenix' },
    { name: 'チャンドラー', zone: 'America/Phoenix' },
    { name: 'サンフランシスコ', zone: 'America/Los_Angeles' },
    { name: 'サンノゼ', zone: 'America/Los_Angeles' },

    // Taiwan
    { name: '台北', zone: 'Asia/Taipei' },

    // Singapore
    { name: 'シンガポール', zone: 'Asia/Singapore' },

    // China
    { name: '北京', zone: 'Asia/Shanghai' },
    { name: '上海', zone: 'Asia/Shanghai' },

    // India
    { name: 'チェンナイ', zone: 'Asia/Kolkata' },

    // Pakistan
    { name: 'イスラマバード', zone: 'Asia/Karachi' },

    // Germany
    { name: 'ミュンヘン', zone: 'Europe/Berlin' },

    // Netherlands
    { name: 'アムステルダム', zone: 'Europe/Amsterdam' },
  ];

  // ── State ────────────────────────────────────────
  let clocks = [];          // { id, name, zone, starred }
  let nextId = 1;
  const STORAGE_KEY = 'world-clock-cities-v3';
  let selectedZone = null;

  // Shared city list — built once, used by both add dropdown and comparison sheet
  let allCitiesList = [];

  // Comparison state
  let comparisonMode = false;
  let refTimezone = 'Asia/Tokyo';
  let customHour = 9;
  let customMinute = 0;
  let realtime = true;

  // Drag & drop state (HTML5 native)
  let draggedCard = null;
  let draggedId = null;

  // Detail sheet state
  let detailClockId = null;

  // Touch drag state for mobile
  let touchDragStartX = 0;
  let touchDragStartY = 0;
  let isTouchDragging = false;
  let touchDragTimeout = null;

  // ── DOM refs ─────────────────────────────────────
  const clocksGrid     = document.getElementById('clocksGrid');
  const emptyState     = document.getElementById('emptyState');
  const addDropdown    = document.getElementById('addDropdown');
  const citySearchInput= document.getElementById('citySearchInput');
  const favoritesList  = document.getElementById('favoritesList');
  const allTimezonesList = document.getElementById('allTimezonesList');
  const btnAddCity     = document.getElementById('btnAddCity');
  const btnCompare     = document.getElementById('btnCompare');
  const sheetOverlay   = document.getElementById('sheetOverlay');
  const cityDetailSheet= document.getElementById('cityDetailSheet');
  const comparisonSheet= document.getElementById('comparisonSheet');

  // Detail elements
  const detailCityName    = document.getElementById('detailCityName');
  const detailTimezone    = document.getElementById('detailTimezone');
  const detailUtcOffset   = document.getElementById('detailUtcOffset');
  const detailPeriod      = document.getElementById('detailPeriod');
  const detailCurrentTime = document.getElementById('detailCurrentTime');
  const detailDate        = document.getElementById('detailDate');
  const detailClockFace   = document.getElementById('detailClockFace');

  // Comparison elements
  const refSelect         = document.getElementById('refTimezoneSelect');
  const realtimeToggle    = document.getElementById('realtimeToggle');
  const customTimeSection = document.getElementById('customTimeSection');
  const dialHour          = document.getElementById('dialHour');
  const dialMinute        = document.getElementById('dialMinute');
  const presetGrid        = document.getElementById('presetGrid');
  const compareList       = document.getElementById('compareList');

  // ── Initialize Lucide icons ──────────────────────
  function initIcons() {
    if (typeof lucide !== 'undefined') {
      lucide.createIcons();
    }
  }

  // ── Shared City List — the curated list above, sorted by Japanese name ─
  function buildAllCitiesList() {
    if (allCitiesList.length > 0) return allCitiesList; // Already built
    allCitiesList = [...CITIES].sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    return allCitiesList;
  }

  function formatCityNameFromZone(zone) {
    try {
      const tzPart = new Intl.DateTimeFormat('ja-JP', {
        timeZone: zone,
        timeZoneName: 'long',
      }).formatToParts().find(p => p.type === 'timeZoneName');
      if (tzPart) return tzPart.value;
    } catch {}

    const parts = zone.split('/');
    if (parts.length >= 2) {
      return parts[parts.length - 1].replace(/_/g, ' ');
    }
    return zone;
  }

  function getUTCOffsetString(zone) {
    // DST-aware: read the current offset directly from the browser Intl API.
    try {
      const tzName = new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        hour: '2-digit',
        hour12: false,
        timeZoneName: 'longOffset',
      }).formatToParts().find(p => p.type === 'timeZoneName')?.value;

      const m = tzName && tzName.match(/[+-]\d{2}:\d{2}/);
      if (m) return `UTC${m[0]}`;
    } catch {}
    return 'UTC';
  }

  function getHourInZone(zone) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        hour: '2-digit',
        hour12: false,
      }).formatToParts(new Date());
      return parseInt(parts.find(p => p.type === 'hour').value, 10);
    } catch {
      return 0;
    }
  }

  // ── Persistence ──────────────────────────────────
  const STORAGE_COMPARISON = 'world-clock-comparison-v1';

  function loadCities() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (Array.isArray(data) && data.length > 0) {
        // Calculate nextId from max existing ID
        const maxId = Math.max(...data.map(c => c.id || 0), 0);
        nextId = maxId + 1;
        clocks = data.map(c => ({ id: c.id, name: c.name, zone: c.zone, starred: c.starred || false }));
        if (data.length > 0 && !selectedZone) {
          selectedZone = data[0].zone;
        }
      }
    } catch (e) {
      console.warn('Failed to load cities:', e);
    }

    // Load comparison state
    try {
      const compData = JSON.parse(localStorage.getItem(STORAGE_COMPARISON));
      if (compData) {
        refTimezone = compData.refTimezone || 'Asia/Tokyo';
        customHour = compData.customHour ?? 9;
        customMinute = compData.customMinute ?? 0;
        realtime = compData.realtime !== undefined ? compData.realtime : true;
      }
    } catch (e) {
      console.warn('Failed to load comparison state:', e);
    }
  }

  function saveCities() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clocks));
    } catch (e) {
      console.warn('Failed to save cities:', e);
    }
  }

  function saveComparisonState() {
    try {
      localStorage.setItem(STORAGE_COMPARISON, JSON.stringify({
        refTimezone,
        customHour,
        customMinute,
        realtime,
      }));
    } catch (e) {
      console.warn('Failed to save comparison state:', e);
    }
  }

  // ── Events ───────────────────────────────────────
  function bindEvents() {
    btnAddCity.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      toggleDropdown(!addDropdown.classList.contains('active'));
    });

    citySearchInput.addEventListener('input', handleSearch);
    citySearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeDropdown();
    });

    document.addEventListener('pointerdown', (e) => {
      if (!addDropdown.classList.contains('active')) return;
      const isInside = addDropdown.contains(e.target) || btnAddCity.contains(e.target);
      if (!isInside) closeDropdown();
    });

    sheetOverlay.addEventListener('click', () => closeAllSheets());

    btnCompare.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      openComparisonSheet();
    });

    realtimeToggle.addEventListener('change', (e) => {
      realtime = e.target.checked;
      customTimeSection.style.display = realtime ? 'none' : 'block';
      saveComparisonState();
      updateComparisonResults();
    });

    document.querySelectorAll('.dial-btn').forEach(btn => {
      btn.addEventListener('click', handleDial);
    });

    presetGrid.addEventListener('click', (e) => {
      const chip = e.target.closest('.preset-chip');
      if (!chip) return;
      customHour = parseInt(chip.dataset.hour, 10);
      customMinute = parseInt(chip.dataset.minute, 10);
      realtimeToggle.checked = false;
      realtime = false;
      customTimeSection.style.display = 'block';
      updateDialDisplay();
      saveComparisonState();
      updateComparisonResults();

      // Update selected state on chips
      presetGrid.querySelectorAll('.preset-chip').forEach(c => c.classList.remove('selected'));
      chip.classList.add('selected');
    });

    refSelect.addEventListener('change', () => {
      refTimezone = refSelect.value;
      saveComparisonState();
      updateComparisonResults();
    });

    // HTML5 native drag & drop events on the grid
    clocksGrid.addEventListener('dragstart', handleDragStart);
    clocksGrid.addEventListener('dragover', handleDragOver);
    clocksGrid.addEventListener('drop', handleDrop);
    clocksGrid.addEventListener('dragend', handleDragEnd);

    // Card tap (detail sheet) — use click to avoid conflict with drag
    clocksGrid.addEventListener('click', handleCardClick);

    // Touch events for mobile drag & drop
    setupTouchDrag();
  }

  // ── Mobile Touch Drag ────────────────────────────
  function setupTouchDrag() {
    const DRAG_THRESHOLD = 20; // px to start drag (vs scroll)
    let touchStartX = 0;
    let touchStartY = 0;
    let isScrolling = false;
    let scrollTimeout = null;

    clocksGrid.addEventListener('touchstart', (e) => {
      const card = e.target.closest('.clock-card');
      if (!card || e.target.closest('.btn-star, .btn-remove')) return;

      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      isScrolling = false;
    }, { passive: true });

    clocksGrid.addEventListener('touchmove', (e) => {
      if (!draggedCard && !isTouchDragging) return;

      const touch = e.touches[0];
      const dx = Math.abs(touch.clientX - touchStartX);
      const dy = Math.abs(touch.clientY - touchStartY);

      // Not dragging yet — check if user moved enough to start drag
      if (!isTouchDragging && draggedCard === null) {
        if (dx > DRAG_THRESHOLD || dy > DRAG_THRESHOLD) {
          const card = e.target.closest('.clock-card');
          if (!card || card.closest('.btn-star, .btn-remove')) return;

          isTouchDragging = true;
          draggedCard = card;
          draggedId = parseInt(card.dataset.id, 10);

          // Vibrate feedback
          if (navigator.vibrate) navigator.vibrate(20);
          card.classList.add('dragging');
        }
        return;
      }

      // Already dragging — prevent scroll and update highlight
      e.preventDefault();

      const target = document.elementFromPoint(touch.clientX, touch.clientY);
      const targetCard = target?.closest('.clock-card');

      clocksGrid.querySelectorAll('.clock-card').forEach(c => c.classList.remove('drag-over'));
      if (targetCard && targetCard !== draggedCard) {
        targetCard.classList.add('drag-over');
      }
    }, { passive: false });

    clocksGrid.addEventListener('touchend', (e) => {
      if (!isTouchDragging || !draggedCard) return;

      const touch = e.changedTouches[0];
      const target = document.elementFromPoint(touch.clientX, touch.clientY);
      const targetCard = target?.closest('.clock-card');

      // Swap if dropped on another card
      if (targetCard && targetCard !== draggedCard) {
        const fromId = draggedId;
        const toId = parseInt(targetCard.dataset.id, 10);
        const fromIndex = clocks.findIndex(c => c.id === fromId);
        const toIndex = clocks.findIndex(c => c.id === toId);

        if (fromIndex > -1 && toIndex > -1 && fromIndex !== toIndex) {
          [clocks[fromIndex], clocks[toIndex]] = [clocks[toIndex], clocks[fromIndex]];
          reorderByState();
          saveCities();
        }
      }

      // Clean up
      draggedCard.classList.remove('dragging');
      clocksGrid.querySelectorAll('.clock-card').forEach(c => c.classList.remove('drag-over'));
      draggedCard = null;
      draggedId = null;
      isTouchDragging = false;
    });
  }

  // ── Dropdown ─────────────────────────────────────
  function toggleDropdown(show) {
    addDropdown.classList.toggle('active', show);
    if (show) {
      citySearchInput.value = '';
      citySearchInput.focus();
      renderDropdownList('');
    } else {
      citySearchInput.blur();
    }
  }

  function closeDropdown() {
    addDropdown.classList.remove('active');
    citySearchInput.blur();
  }

  function handleSearch() {
    const q = citySearchInput.value.trim().toLowerCase();
    renderDropdownList(q);
  }

  function renderDropdownList(query) {
    // Use shared city list — same data as comparison sheet reference TZ dropdown
    const allCities = buildAllCitiesList();

    let filtered = allCities;

    if (query) {
      filtered = allCities.filter(z =>
        z.name.toLowerCase().includes(query) ||
        z.zone.toLowerCase().includes(query) ||
        getUTCOffsetString(z.zone).toLowerCase().includes(query)
      );
    }

    const existingZones = new Set(clocks.map(c => c.zone));
    const favs = clocks.filter(c => c.starred);

    if (query) {
      const addedInResults = filtered.filter(z => existingZones.has(z.zone));
      const available = filtered.filter(z => !existingZones.has(z.zone));

      let html = '';
      if (addedInResults.length > 0) {
        html += '<li class="city-item" style="opacity:0.5;pointer-events:none"><span class="city-item-name">✓ 追加済み</span></li>';
        addedInResults.forEach(z => {
          html += `<li class="city-item" data-zone="${z.zone}" data-name="${escHtml(z.name)}">
            <span class="city-item-name">${escHtml(z.name)}</span>
            <span class="city-item-utc">${getUTCOffsetString(z.zone)}</span>
          </li>`;
        });
      }
      available.forEach(z => {
        html += `<li class="city-item" data-zone="${z.zone}" data-name="${escHtml(z.name)}">
          <span class="city-item-name">${escHtml(z.name)}</span>
          <span class="city-item-utc">${getUTCOffsetString(z.zone)}</span>
        </li>`;
      });

      allTimezonesList.innerHTML = html || '<li class="city-item"><span class="city-item-name" style="color:var(--text-tertiary)">該当なし</span></li>';
      favoritesList.innerHTML = '';
    } else {
      const nonFavs = filtered.filter(z => !existingZones.has(z.zone));

      if (favs.length > 0) {
        favoritesList.innerHTML = favs.map(c => `
          <li class="city-item" data-zone="${c.zone}" data-name="${c.name}">
            <span class="city-item-name">${escHtml(c.name)}</span>
            <span class="city-item-utc">${getUTCOffsetString(c.zone)}</span>
          </li>
        `).join('');
      } else {
        favoritesList.innerHTML = '';
      }

      if (nonFavs.length === 0) {
        allTimezonesList.innerHTML = '<li class="city-item"><span class="city-item-name" style="color:var(--text-tertiary)">都市を追加してください</span></li>';
      } else {
        allTimezonesList.innerHTML = nonFavs.map(z => `
          <li class="city-item" data-zone="${z.zone}" data-name="${escHtml(z.name)}">
            <span class="city-item-name">${escHtml(z.name)}</span>
            <span class="city-item-utc">${getUTCOffsetString(z.zone)}</span>
          </li>
        `).join('');
      }
    }

    allTimezonesList.querySelectorAll('.city-item[data-zone]').forEach(li => {
      li.addEventListener('click', () => addCity(li.dataset.zone, li.dataset.name));
    });
    favoritesList.querySelectorAll('.city-item').forEach(li => {
      li.addEventListener('click', () => addCity(li.dataset.zone, li.dataset.name));
    });

    initIcons();
  }

  // ── City Management ──────────────────────────────
  function addCity(zone, name) {
    if (clocks.find(c => c.zone === zone)) {
      showToast('この都市は既に追加されています');
      closeDropdown();
      return;
    }

    const displayName = name || CITIES.find(c => c.zone === zone)?.name || formatCityNameFromZone(zone);
    clocks.push({ id: nextId++, zone, name: displayName, starred: false });

    if (!selectedZone) {
      selectedZone = zone;
    }

    renderAllCards();
    saveCities();
    showToast(`${displayName}を追加しました`);
    closeDropdown();
  }

  function removeCity(id) {
    const idx = clocks.findIndex(c => c.id === id);
    if (idx === -1) return;

    const removedClock = clocks[idx];

    if (selectedZone === removedClock.zone && clocks.length > 1) {
      const otherIdx = idx === 0 ? 1 : 0;
      selectedZone = clocks[otherIdx].zone;
    } else if (clocks.length <= 1) {
      selectedZone = null;
    }

    clocks.splice(idx, 1);

    const cardEl = document.querySelector(`.clock-card[data-id="${id}"]`);
    if (cardEl) {
      cardEl.style.transition = 'all 0.25s ease';
      cardEl.style.opacity = '0';
      cardEl.style.transform = 'scale(0.95)';
      setTimeout(() => {
        cardEl.remove();
        updateEmptyState();
        saveCities();
      }, 250);
    } else {
      clocks.splice(idx, 1);
      updateEmptyState();
      saveCities();
    }
  }

  function toggleStar(id) {
    const clock = clocks.find(c => c.id === id);
    if (!clock) return;
    clock.starred = !clock.starred;
    saveCities();

    const starBtn = document.querySelector(`.btn-star[data-id="${id}"]`);
    if (starBtn) {
      starBtn.classList.toggle('starred', clock.starred);
      lucide.createIcons({ root: starBtn });
    }

    const q = citySearchInput.value.trim().toLowerCase();
    renderDropdownList(q);
  }

  function selectTimezone(zone) {
    selectedZone = zone;
    updateSelectedState();
  }

  function updateSelectedState() {
    document.querySelectorAll('.clock-card').forEach(card => {
      const id = parseInt(card.dataset.id, 10);
      const clock = clocks.find(c => c.id === id);
      if (clock && clock.zone === selectedZone) {
        card.classList.add('selected');
      } else {
        card.classList.remove('selected');
      }
    });
  }

  function updateEmptyState() {
    emptyState.style.display = clocks.length === 0 ? 'flex' : 'none';
  }

  // ── Card Rendering ───────────────────────────────
  function renderAllCards() {
    const existingIds = new Set(
      [...clocksGrid.querySelectorAll('.clock-card')].map(el => parseInt(el.dataset.id, 10))
    );

    clocks.forEach(c => {
      if (!existingIds.has(c.id)) {
        const card = createClockCard(c);
        clocksGrid.appendChild(card);
      } else {
        const card = document.querySelector(`.clock-card[data-id="${c.id}"]`);
        if (card) {
          const nameEl = card.querySelector('.city-name');
          const tzLabel = card.querySelector('.timezone-label');
          const starBtn = card.querySelector('.btn-star');

          if (nameEl) nameEl.textContent = c.name;
          if (tzLabel) tzLabel.textContent = `${getUTCOffsetString(c.zone)} · ${getPeriodLabel(c.zone)}`;
          if (starBtn) {
            starBtn.classList.toggle('starred', c.starred);
          }
        }
      }
    });

    [...clocksGrid.querySelectorAll('.clock-card')].forEach(el => {
      const id = parseInt(el.dataset.id, 10);
      if (!clocks.find(c => c.id === id)) el.remove();
    });

    updateEmptyState();
    updateSelectedState();
    initIcons();
  }

  function createClockCard(clock) {
    const card = document.createElement('div');
    card.className = 'clock-card';
    card.dataset.id = clock.id;
    card.draggable = true;
    card.dataset.zone = clock.zone;

    if (selectedZone === clock.zone) {
      card.classList.add('selected');
    }

    const period = classifyPeriod(getHourInZone(clock.zone));

    // No analog clock in cards — just digital time display
    card.innerHTML = `
      <div class="card-header">
        <div class="city-info">
          <span class="city-name">${escHtml(clock.name)}</span>
          <span class="timezone-label">${getUTCOffsetString(clock.zone)} · ${period.label}</span>
        </div>
        <div class="card-actions">
          <button class="btn-star ${clock.starred ? 'starred' : ''}" data-id="${clock.id}" aria-label="お気に入り">
            <i data-lucide="${clock.starred ? 'star' : 'star'}"></i>
          </button>
          <button class="btn-remove" data-id="${clock.id}" aria-label="削除">
            <i data-lucide="x"></i>
          </button>
        </div>
      </div>
      <div class="digital-time">
        <div class="time-display" id="digital-${clock.id}">--:--<span class="seconds">:--</span></div>
        <div class="date-display" id="date-${clock.id}">---</div>
      </div>
      <div class="day-night ${period.cls}" id="dn-${clock.id}">
        <i data-lucide="${period.icon}" class="icon"></i>
        <span>${period.label}</span>
      </div>
    `;

    // Event listeners — prevent drag from triggering click on buttons
    card.querySelector('.btn-remove').addEventListener('click', (e) => {
      e.stopPropagation();
      removeCity(clock.id);
    });

    card.querySelector('.btn-star').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleStar(clock.id);
    });

    // Click on card to select timezone and open detail
    card.addEventListener('click', (e) => {
      if (e.target.closest('.btn-star, .btn-remove')) return;
      selectTimezone(clock.zone);
      openDetailSheet(clock.id);
    });

    return card;
  }

  // ── Drag & Drop (HTML5 Native) ────────────────
  function handleDragStart(e) {
    const card = e.target.closest('.clock-card');
    if (!card || e.target.closest('.btn-star, .btn-remove')) return;

    draggedCard = card;
    draggedId = parseInt(card.dataset.id, 10);

    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(draggedId));

    setTimeout(() => {
      if (draggedCard) draggedCard.classList.add('dragging');
    }, 50);
  }

  function handleDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';

    const card = e.target.closest('.clock-card');
    if (!card || !draggedCard || card === draggedCard) return;

    clocksGrid.querySelectorAll('.clock-card').forEach(c => c.classList.remove('drag-over'));
    card.classList.add('drag-over');
  }

  function handleDrop(e) {
    e.preventDefault();

    const targetCard = e.target.closest('.clock-card');
    if (!targetCard || !draggedCard || targetCard === draggedCard) return;

    const fromId = draggedId;
    const toId = parseInt(targetCard.dataset.id, 10);

    const fromIndex = clocks.findIndex(c => c.id === fromId);
    const toIndex = clocks.findIndex(c => c.id === toId);

    if (fromIndex > -1 && toIndex > -1 && fromIndex !== toIndex) {
      [clocks[fromIndex], clocks[toIndex]] = [clocks[toIndex], clocks[fromIndex]];
      reorderByState();
      saveCities();
    }
  }

  function handleDragEnd(e) {
    if (draggedCard) draggedCard.classList.remove('dragging');
    clocksGrid.querySelectorAll('.clock-card').forEach(c => c.classList.remove('drag-over'));
    draggedCard = null;
    draggedId = null;
  }

  function reorderByState() {
    const fragment = document.createDocumentFragment();
    clocks.forEach(c => {
      const card = clocksGrid.querySelector(`.clock-card[data-id="${c.id}"]`);
      if (card) fragment.appendChild(card);
    });
    clocksGrid.innerHTML = '';
    clocksGrid.appendChild(fragment);
  }

  // ── Card Click → Detail Sheet ───────────────────
  function handleCardClick(e) {
    const card = e.target.closest('.clock-card');
    if (!card || draggedCard) return;

    const id = parseInt(card.dataset.id, 10);
    openDetailSheet(id);
  }

  function openDetailSheet(id) {
    const clock = clocks.find(c => c.id === id);
    if (!clock) return;

    detailClockId = id;
    detailCityName.textContent = clock.name;
    detailTimezone.textContent = clock.zone;
    detailUtcOffset.textContent = getUTCOffsetString(clock.zone);
    detailPeriod.textContent = getPeriodLabel(clock.zone);

    buildDetailClockFace(id);

    sheetOverlay.classList.add('active');
    cityDetailSheet.classList.add('active');
  }

  function buildDetailClockFace(id) {
    const face = document.getElementById(`detailClockFace`);
    if (!face) return;
    face.innerHTML = '';

    for (let i = 0; i < 12; i++) {
      const marker = document.createElement('div');
      marker.className = `marker${i % 3 === 0 ? ' major' : ''}`;
      marker.style.transform = `rotate(${i * 30}deg)`;
      face.appendChild(marker);
    }

    ['hand-hour', 'hand-minute', 'hand-second'].forEach(cls => {
      const hand = document.createElement('div');
      hand.className = `hand ${cls}`;
      hand.id = `${cls}-detail`;
      if (cls === 'hand-hour') hand.style.height = '60px';
      if (cls === 'hand-minute') hand.style.height = '80px';
      if (cls === 'hand-second') hand.style.height = '90px';
      face.appendChild(hand);
    });

    const center = document.createElement('div');
    center.className = 'clock-center';
    center.style.width = '12px';
    center.style.height = '12px';
    face.appendChild(center);
  }

  // ── Bottom Sheets ────────────────────────────────
  function closeAllSheets() {
    sheetOverlay.classList.remove('active');
    cityDetailSheet.classList.remove('active');
    comparisonSheet.classList.remove('active');

    // Restore card styles only when in realtime mode
    if (realtime) {
      document.querySelectorAll('.clock-card').forEach(card => {
        card.style.borderColor = '';
        card.style.boxShadow = '';
        const clock = clocks.find(c => c.id === parseInt(card.dataset.id, 10));
        if (clock) {
          const tzLabel = card.querySelector('.timezone-label');
          if (tzLabel) {
            tzLabel.textContent = `${getUTCOffsetString(clock.zone)} · ${getPeriodLabel(clock.zone)}`;
          }
        }
      });
      comparisonMode = false;
    }

    detailClockId = null;
  }

  // ── Comparison Mode ──────────────────────────────
  function openComparisonSheet() {
    comparisonMode = true;

    // Use the SAME shared city list as add dropdown — guaranteed identical data
    const allCities = buildAllCitiesList();

    refSelect.innerHTML = allCities.map(z =>
      `<option value="${z.zone}" ${z.zone === refTimezone ? 'selected' : ''}>${z.name} (${getUTCOffsetString(z.zone)})</option>`
    ).join('');

    realtimeToggle.checked = realtime;
    customTimeSection.style.display = realtime ? 'none' : 'block';
    updateDialDisplay();

    // Highlight the matching preset chip
    presetGrid.querySelectorAll('.preset-chip').forEach(c => {
      const ch = parseInt(c.dataset.hour, 10);
      const cm = parseInt(c.dataset.minute, 10);
      c.classList.toggle('selected', realtime || (ch === customHour && cm === customMinute));
    });

    sheetOverlay.classList.add('active');
    comparisonSheet.classList.add('active');

    cityDetailSheet.classList.remove('active');

    updateComparisonResults();
  }

  function handleDial(e) {
    const btn = e.currentTarget;
    const dial = btn.dataset.dial;
    const dir = btn.dataset.dir;

    if (dial === 'hour') {
      customHour = dir === 'up' ? (customHour + 1) % 24 : (customHour - 1 + 24) % 24;
    } else {
      customMinute = dir === 'up' ? (customMinute + 5) % 60 : (customMinute - 5 + 60) % 60;
    }

    updateDialDisplay();
    saveComparisonState();
    updateComparisonResults();
  }

  function updateDialDisplay() {
    dialHour.textContent = String(customHour).padStart(2, '0');
    dialMinute.textContent = String(customMinute).padStart(2, '0');
  }

  // ── Update comparison results AND card highlights ──
  function updateComparisonResults() {
    const refDate = getCustomRefTime();

    // Update bottom sheet list
    compareList.innerHTML = clocks.map(c => {
      const timeStr = formatTimeInZone(refDate, c.zone);
      return `
        <div class="compare-item">
          <span class="compare-item-name">${escHtml(c.name)}</span>
          <span class="compare-item-time">${timeStr}</span>
        </div>
      `;
    }).join('');

    // Update card highlights based on comparison
    clocks.forEach(clock => {
      const timeStr = formatTimeInZone(refDate, clock.zone);
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: clock.zone, hour: '2-digit', minute: '2-digit', hour12: false,
      }).formatToParts(refDate);
      const h = parseInt(parts.find(p => p.type === 'hour')?.value || '0', 10);

      // Highlight cards that are in business hours (9-17) or daytime
      const isBusinessHours = h >= 9 && h < 17;
      const cardEl = document.querySelector(`.clock-card[data-id="${clock.id}"]`);
      if (cardEl) {
        // Remove all highlight classes first
        cardEl.classList.remove('compare-highlight');

        if (comparisonMode && comparisonSheet.classList.contains('active')) {
          if (isBusinessHours) {
            cardEl.style.borderColor = 'rgba(52, 199, 89, 0.4)';
            cardEl.style.boxShadow = 'var(--shadow-sm), 0 0 0 1px rgba(52, 199, 89, 0.15)';
          } else {
            cardEl.style.borderColor = '';
            cardEl.style.boxShadow = '';
          }

          // Update the timezone label with comparison time (tick() won't overwrite this)
          const tzLabel = cardEl.querySelector('.timezone-label');
          if (tzLabel) {
            tzLabel.textContent = `${getUTCOffsetString(clock.zone)} · ${timeStr}（比較）`;
          }
        } else {
          // Only restore when NOT in comparison mode
          cardEl.style.borderColor = '';
          cardEl.style.boxShadow = '';
          const tzLabel = cardEl.querySelector('.timezone-label');
          if (tzLabel) {
            tzLabel.textContent = `${getUTCOffsetString(clock.zone)} · ${getPeriodLabel(clock.zone)}`;
          }
        }
      }
    });

    initIcons();
  }

  function getCustomRefTime() {
    if (realtime) return new Date();

    const now = new Date();
    const refParts = new Intl.DateTimeFormat('en-US', {
      timeZone: refTimezone,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hour12: false,
    }).formatToParts(now);

    const getPart = type => {
      const p = refParts.find(p => p.type === type);
      return p ? parseInt(p.value, 10) : 0;
    };

    const refDate = new Date(
      getPart('year'),
      getPart('month') - 1,
      getPart('day'),
      customHour,
      customMinute,
      0
    );

    return refDate;
  }

  // ── Clock Tick (rAF loop) ────────────────────────
  function tick() {
    const now = new Date();

    // In comparison mode with custom time, use the comparison date instead of real-time
    let displayDate = now;
    if (!realtime) {
      displayDate = getCustomRefTime();
    }

    clocks.forEach(({ zone, id }) => {
      updateClock(id, zone, displayDate);
    });

    if (detailClockId !== null) {
      const clock = clocks.find(c => c.id === detailClockId);
      if (clock) {
        updateDetailSheet(clock.zone, now); // Detail sheet always shows real-time
      }
    }

    // Update comparison results in realtime mode
    if (comparisonMode && realtime && comparisonSheet.classList.contains('active')) {
      updateComparisonResults();
    }

    // Re-process <i data-lucide> inserted by updateClock() each frame
    initIcons();

    requestAnimationFrame(tick);
  }

  function updateClock(id, zone, now) {
    try {
      const digitalEl = document.getElementById(`digital-${id}`);
      if (digitalEl) {
        const parts = new Intl.DateTimeFormat('en-US', {
          timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
        }).formatToParts(now);

        const h = parts.find(p => p.type === 'hour')?.value || '--';
        const m = parts.find(p => p.type === 'minute')?.value || '--';
        const s = parts.find(p => p.type === 'second')?.value || '--';
        digitalEl.innerHTML = `${h}:${m}<span class="seconds">:${s}</span>`;
      }

      const dateEl = document.getElementById(`date-${id}`);
      if (dateEl) {
        const dateStr = new Intl.DateTimeFormat('ja-JP', {
          timeZone: zone, year: 'numeric', month: 'long', day: 'numeric', weekday: 'short',
        }).format(now);
        dateEl.textContent = dateStr;
      }

      // Update day/night label
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
      }).formatToParts(now);

      const getPart = type => parseInt(parts.find(p => p.type === type)?.value || '0', 10);
      const hours = getPart('hour');

      const dnEl = document.getElementById(`dn-${id}`);
      if (dnEl) {
        const period = classifyPeriod(hours);
        dnEl.className = `day-night ${period.cls}`;
        dnEl.innerHTML = `<i data-lucide="${period.icon}" class="icon"></i><span>${period.label}</span>`;
      }

    } catch (e) {
      console.warn(`Clock update error:`, e);
    }
  }

  function updateDetailSheet(zone, now) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
      }).formatToParts(now);

      const getPart = type => parseInt(parts.find(p => p.type === type)?.value || '0', 10);
      const h = getPart('hour');
      const m = getPart('minute');
      const s = getPart('second');

      detailCurrentTime.textContent = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;

      detailDate.textContent = new Intl.DateTimeFormat('ja-JP', {
        timeZone: zone, year: 'numeric', month: 'long', day: 'numeric', weekday: 'short',
      }).format(now);

      const period = classifyPeriod(h);
      detailPeriod.textContent = period.label;
      detailPeriod.className = `detail-value ${period.cls}`;

      setHand('detail', 'hand-hour', (h % 12) * 30 + m * 0.5);
      setHand('detail', 'hand-minute', m * 6 + s * 0.1);
      setHand('detail', 'hand-second', s * 6);

    } catch {}
  }

  // ── Helpers ──────────────────────────────────────
  function formatTimeInZone(date, zone) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false,
      }).formatToParts(date);
      return `${parts.find(p => p.type === 'hour').value}:${parts.find(p => p.type === 'minute').value}`;
    } catch {
      return '--:--';
    }
  }

  // ── Day/Night period classification (朝 / 昼 / 夕 / 夜) ────────────
  function classifyPeriod(hour) {
    if (hour >= 6 && hour < 9) return { label: '朝', icon: 'sunrise', cls: 'period-morning' };
    if (hour >= 9 && hour < 17) return { label: '昼', icon: 'sun', cls: 'period-day' };
    if (hour >= 17 && hour < 20) return { label: '夕', icon: 'sunset', cls: 'period-evening' };
    return { label: '夜', icon: 'moon', cls: 'period-night' };
  }

  function getPeriodLabel(zone) {
    try {
      return classifyPeriod(getHourInZone(zone)).label;
    } catch {
      return '昼';
    }
  }

  function setHand(id, cls, deg) {
    const el = document.getElementById(`${cls}-${id}`);
    if (el) el.style.transform = `rotate(${deg}deg)`;
  }

  function escHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ── Toast ────────────────────────────────────────
  let toastTimer;
  function showToast(msg) {
    clearTimeout(toastTimer);
    const toast = document.getElementById('toast');
    toast.textContent = msg;
    toast.classList.add('show');
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2500);
  }

  // ── PWA Registration ─────────────────────────────
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js')
        .then(reg => console.log('SW registered:', reg.scope))
        .catch(err => console.error('SW registration failed:', err));
    });
  }

  // ── Init ─────────────────────────────────────────
  function init() {
    loadCities();

    if (clocks.length === 0) {
      addCity('Asia/Tokyo', '東京');
      addCity('America/New_York', 'ニューヨーク');
      addCity('Europe/London', 'ロンドン');
    } else {
      renderAllCards();
    }

    bindEvents();
    initIcons();
    tick();
  }

  init();
})();

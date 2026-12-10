/* ==========================================================================
   BOTW Combat Compendium — Interactive Application Engine
   ========================================================================== */

(function () {
  'use strict';

  const DATA = window.ZELDA_DATA;
  if (!DATA) {
    console.error('ZELDA_DATA not loaded.');
    return;
  }

  const STORAGE_KEYS = {
    mastered: 'botw_compendium_mastered_v1',
    theme: 'botw_compendium_theme_v1',
    lang: 'botw_compendium_lang_v1'
  };

  // Lookup maps
  const techById = new Map(DATA.techniques.map(t => [t.id, t]));
  const catById = new Map(DATA.categories.map(c => [c.id, c]));
  const tierById = new Map(DATA.tiers.map(t => [t.id, t]));

  // App state
  const state = {
    groupBy: 'tier',          // 'tier' | 'category'
    tocMode: 'tier',          // 'tier' | 'category'
    langMode: localStorage.getItem(STORAGE_KEYS.lang) || 'both', // 'both' | 'th' | 'en'
    theme: localStorage.getItem(STORAGE_KEYS.theme) || 'dark',
    search: '',
    tocSearch: '',
    filterTier: 'all',
    filterCategory: 'all',
    filterDifficulty: 'all',
    filterUsefulness: 'all',
    filterMastery: 'all',
    filterCoreOnly: false,
    filterHasYoutube: false,
    sortBy: 'default',
    mastered: new Set(loadJson(STORAGE_KEYS.mastered, [])),
    collapsedTocGroups: new Set(),
    activeInlineVideos: new Map(), // techId -> clipIndex
    activeTechId: null,
    modalTechId: null,
    modalClipIndex: 0,
    currentFilteredIds: []
  };

  // DOM References
  const els = {
    html: document.documentElement,
    globalSearch: document.getElementById('globalSearch'),
    tocSearch: document.getElementById('tocSearch'),
    sidebarToc: document.getElementById('sidebarToc'),
    tocBackdrop: document.getElementById('tocBackdrop'),
    mobileTocBtn: document.getElementById('mobileTocBtn'),
    closeTocBtn: document.getElementById('closeTocBtn'),
    tocTree: document.getElementById('tocTree'),
    masteryCountText: document.getElementById('masteryCountText'),
    masteryBarFill: document.getElementById('masteryBarFill'),
    masteryTierStats: document.getElementById('masteryTierStats'),
    resetProgressBtn: document.getElementById('resetProgressBtn'),
    roadmapGrid: document.getElementById('roadmapGrid'),
    toggleRoadmapBtn: document.getElementById('toggleRoadmapBtn'),
    techniquesContainer: document.getElementById('techniquesContainer'),
    resultsSummary: document.getElementById('resultsSummary'),
    clearFiltersBtn: document.getElementById('clearFiltersBtn'),
    filterTier: document.getElementById('filterTier'),
    filterCategory: document.getElementById('filterCategory'),
    filterDifficulty: document.getElementById('filterDifficulty'),
    filterUsefulness: document.getElementById('filterUsefulness'),
    filterMastery: document.getElementById('filterMastery'),
    filterCoreOnly: document.getElementById('filterCoreOnly'),
    filterHasYoutube: document.getElementById('filterHasYoutube'),
    sortBy: document.getElementById('sortBy'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    controlsHelpBtn: document.getElementById('controlsHelpBtn'),
    controlsModal: document.getElementById('controlsModal'),
    closeControlsBtn: document.getElementById('closeControlsBtn'),
    theaterModal: document.getElementById('theaterModal'),
    closeTheaterBtn: document.getElementById('closeTheaterBtn'),
    modalBadges: document.getElementById('modalBadges'),
    modalTitle: document.getElementById('modalTitle'),
    modalThTitle: document.getElementById('modalThTitle'),
    modalMasteryBtn: document.getElementById('modalMasteryBtn'),
    modalVideoTabs: document.getElementById('modalVideoTabs'),
    modalVideoFrame: document.getElementById('modalVideoFrame'),
    modalExternalVideoLink: document.getElementById('modalExternalVideoLink'),
    videoHintText: document.getElementById('videoHintText'),
    modalRatings: document.getElementById('modalRatings'),
    modalInputWrap: document.getElementById('modalInputWrap'),
    modalThDesc: document.getElementById('modalThDesc'),
    modalEnDesc: document.getElementById('modalEnDesc'),
    modalRelatedWrap: document.getElementById('modalRelatedWrap'),
    modalRelatedChips: document.getElementById('modalRelatedChips'),
    modalRefsWrap: document.getElementById('modalRefsWrap'),
    modalRefsList: document.getElementById('modalRefsList'),
    modalPrevBtn: document.getElementById('modalPrevBtn'),
    modalNextBtn: document.getElementById('modalNextBtn'),
    modalCounter: document.getElementById('modalCounter'),
    backToTopBtn: document.getElementById('backToTopBtn'),
    statTotal: document.getElementById('statTotal'),
    statClips: document.getElementById('statClips')
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveMastered() {
    try {
      localStorage.setItem(STORAGE_KEYS.mastered, JSON.stringify([...state.mastered]));
    } catch {
      // ignore quota errors
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // =========================================================================
  // Stars & Controller Input Renderer
  // =========================================================================
  function renderStars(count, cssClass, rawFallback) {
    if (typeof count !== 'number' || count <= 0) {
      return `<span class="stars-text">${escapeHtml(rawFallback || 'กลไกหลัก')}</span>`;
    }
    const filled = '★'.repeat(count);
    const empty = '☆'.repeat(Math.max(0, 5 - count));
    return `<span class="stars ${cssClass}" aria-label="${count} จาก 5">${filled}<span class="stars-empty">${empty}</span></span>`;
  }

  function formatInputToken(text) {
    let html = escapeHtml(text);
    // Replace button tokens cleanly without breaking HTML attributes
    const patterns = [
      { re: /\b(ZL|ZR)\b/g, cls: 'btn-bumper' },
      { re: /\b(L3|R3)\b/g, cls: 'btn-stick' },
      { re: /\b(Dpad|D-Pad|Pause|Unpause)\b/gi, cls: 'btn-sys' },
      { re: /\b(YYYYY|Y)\b/g, cls: 'btn-face-y' },
      { re: /\b(X)\b/g, cls: 'btn-face-x' },
      { re: /\b(AA|A)\b/g, cls: 'btn-face-a' },
      { re: /\b(B)\b/g, cls: 'btn-face-b' },
      { re: /\b(L|R)\b/g, cls: 'btn-bumper' },
      { re: /(↔|↑|↓|→|←)/g, cls: 'btn-dir' }
    ];

    // Tokenize sequentially using placeholders so class names aren't re-matched
    const slots = [];
    for (const { re, cls } of patterns) {
      html = html.replace(re, match => {
        const idx = slots.length;
        slots.push(`<span class="btn-cap ${cls}">${match}</span>`);
        return `@@CAP_${idx}@@`;
      });
    }
    html = html.replace(/@@CAP_(\d+)@@/g, (_, i) => slots[Number(i)]);
    return html;
  }

  function renderInputStrip(inputStr) {
    if (!inputStr) return '';
    // Split on " -or- " or " or " when between full sequences, then split steps by >> or >
    const branches = inputStr.split(/\s+-or-\s+/i);
    const renderedBranches = branches.map(branch => {
      const steps = branch.split(/\s*(>>|>)\s*/).filter(Boolean);
      return steps.map(seg => {
        if (seg === '>>') return `<span class="input-sep" title="ต่อด้วย">»</span>`;
        if (seg === '>') return `<span class="input-sep">›</span>`;
        return `<span class="input-text-seg">${formatInputToken(seg)}</span>`;
      }).join(' ');
    });

    return `
      <div class="input-strip">
        <span class="input-label">ปุ่มกด:</span>
        ${renderedBranches.join('<span class="input-or">หรือ</span>')}
      </div>
    `;
  }

  function renderRatingsHtml(tech) {
    const parts = [];
    if (tech.setup) {
      parts.push(`
        <div class="rating-item" title="ความยากในการเซ็ตอัป Glitch">
          <span class="rating-lbl">เซ็ตอัป:</span>
          ${renderStars(tech.setup, 'stars-setup')}
        </div>
      `);
    }
    parts.push(`
      <div class="rating-item" title="ความยากในการกดและใช้จริง">
        <span class="rating-lbl">ความยาก:</span>
        ${renderStars(tech.difficulty, 'stars-diff', tech.difficultyRaw === '-' ? 'กลไกหลัก' : tech.difficultyRaw)}
      </div>
    `);
    parts.push(`
      <div class="rating-item" title="ประโยชน์และความคุ้มค่าในไฟต์">
        <span class="rating-lbl">ความคุ้มค่า:</span>
        ${renderStars(tech.usefulness, 'stars-use')}
      </div>
    `);
    return parts.join('');
  }

  // =========================================================================
  // Populate Dropdowns, Theme, Language & Hero Stats
  // =========================================================================
  function initStaticUI() {
    // Stats
    const totalClips = DATA.techniques.reduce((sum, t) => sum + t.clips.length, 0);
    els.statTotal.textContent = DATA.techniques.length;
    els.statClips.textContent = totalClips;

    // Tier filter dropdown
    for (const tier of DATA.tiers) {
      const count = DATA.techniques.filter(t => t.tierId === tier.id).length;
      const opt = document.createElement('option');
      opt.value = tier.id;
      opt.textContent = `${tier.badge}: ${tier.th} (${count})`;
      els.filterTier.appendChild(opt);
    }

    // Category filter dropdown
    for (const cat of DATA.categories) {
      const count = DATA.techniques.filter(t => t.categoryId === cat.id).length;
      const opt = document.createElement('option');
      opt.value = cat.id;
      opt.textContent = `${cat.th} (${count})`;
      els.filterCategory.appendChild(opt);
    }

    applyTheme(state.theme);
    applyLangButtons(state.langMode);
  }

  function applyTheme(theme) {
    state.theme = theme;
    els.html.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_KEYS.theme, theme);
  }

  function applyLangButtons(mode) {
    state.langMode = mode;
    localStorage.setItem(STORAGE_KEYS.lang, mode);
    document.querySelectorAll('.lang-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.lang === mode);
    });
  }

  // =========================================================================
  // Mastery Progress & Roadmap Rendering
  // =========================================================================
  function renderProgress() {
    const total = DATA.techniques.length;
    const done = state.mastered.size;
    const pct = total ? Math.round((done / total) * 100) : 0;

    els.masteryCountText.textContent = `${done} / ${total} (${pct}%)`;
    els.masteryBarFill.style.width = `${pct}%`;

    els.masteryTierStats.innerHTML = DATA.tiers.map(tier => {
      const list = DATA.techniques.filter(t => t.tierId === tier.id);
      const tierDone = list.filter(t => state.mastered.has(t.id)).length;
      return `
        <div class="tier-mini-stat" title="${escapeHtml(tier.th)}: ฝึกแล้ว ${tierDone}/${list.length}">
          <span class="tier-dot" style="background:${tier.color}"></span>
          <span>${tierDone}/${list.length}</span>
        </div>
      `;
    }).join('');
  }

  function renderRoadmap() {
    els.roadmapGrid.innerHTML = DATA.tiers.map(tier => {
      const list = DATA.techniques.filter(t => t.tierId === tier.id);
      const done = list.filter(t => state.mastered.has(t.id)).length;
      const chips = tier.milestones.map(id => {
        const tech = techById.get(id);
        if (!tech) return '';
        const isDone = state.mastered.has(id);
        const label = tech.abbr ? `${tech.abbr}: ${tech.shortName}` : tech.shortName;
        return `
          <button class="milestone-chip ${isDone ? 'done' : ''}" data-jump-id="${id}" title="${escapeHtml(tech.thTitle)}">
            ${isDone ? '✓ ' : ''}${escapeHtml(label)}
          </button>
        `;
      }).join('');

      return `
        <article class="roadmap-card" style="--tier-accent: ${tier.color}">
          <div class="roadmap-card-head">
            <span class="roadmap-badge">${tier.badge}</span>
            <span class="roadmap-count">${done}/${list.length} ท่า</span>
          </div>
          <h3 class="roadmap-title" data-select-tier="${tier.id}">${escapeHtml(tier.th)}</h3>
          <p class="roadmap-desc">${escapeHtml(tier.descTh)}</p>
          <div class="milestone-list">${chips}</div>
          <button class="roadmap-go-btn" data-select-tier="${tier.id}">ดูทั้งหมดใน ${tier.badge} →</button>
        </article>
      `;
    }).join('');
  }

  // =========================================================================
  // Filtering & Sorting Logic
  // =========================================================================
  function getFilteredTechniques() {
    const q = state.search.trim().toLowerCase();

    let list = DATA.techniques.filter(t => {
      if (state.filterTier !== 'all' && t.tierId !== state.filterTier) return false;
      if (state.filterCategory !== 'all' && t.categoryId !== state.filterCategory) return false;
      if (state.filterCoreOnly && !t.isCore) return false;
      if (state.filterHasYoutube && !t.clips.some(c => c.type === 'youtube')) return false;

      if (state.filterDifficulty !== 'all') {
        if (state.filterDifficulty === 'other') {
          if (t.difficulty !== null) return false;
        } else {
          if (t.difficulty !== Number(state.filterDifficulty)) return false;
        }
      }

      if (state.filterUsefulness !== 'all') {
        const minUse = Number(state.filterUsefulness);
        if ((t.usefulness || 0) < minUse) return false;
      }

      if (state.filterMastery === 'mastered' && !state.mastered.has(t.id)) return false;
      if (state.filterMastery === 'unmastered' && state.mastered.has(t.id)) return false;

      if (q) {
        const cat = catById.get(t.categoryId);
        const tier = tierById.get(t.tierId);
        const haystack = [
          t.name,
          t.shortName,
          t.abbr || '',
          t.thTitle,
          t.thDesc,
          t.enDescPlain,
          t.input,
          cat ? `${cat.th} ${cat.en}` : '',
          tier ? `${tier.th} ${tier.en}` : ''
        ].join(' ').toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    // Sort
    if (state.sortBy === 'diff-asc') {
      list = [...list].sort((a, b) => (a.difficulty || 0) - (b.difficulty || 0) || (b.usefulness || 0) - (a.usefulness || 0));
    } else if (state.sortBy === 'diff-desc') {
      list = [...list].sort((a, b) => (b.difficulty || 0) - (a.difficulty || 0) || (b.usefulness || 0) - (a.usefulness || 0));
    } else if (state.sortBy === 'use-desc') {
      list = [...list].sort((a, b) => (b.usefulness || 0) - (a.usefulness || 0) || (a.difficulty || 0) - (b.difficulty || 0));
    } else if (state.sortBy === 'name-asc') {
      list = [...list].sort((a, b) => a.shortName.localeCompare(b.shortName));
    }

    return list;
  }

  function hasActiveFilters() {
    return Boolean(
      state.search.trim() ||
      state.filterTier !== 'all' ||
      state.filterCategory !== 'all' ||
      state.filterDifficulty !== 'all' ||
      state.filterUsefulness !== 'all' ||
      state.filterMastery !== 'all' ||
      state.filterCoreOnly ||
      state.filterHasYoutube ||
      state.sortBy !== 'default'
    );
  }

  function resetAllFilters() {
    state.search = '';
    state.filterTier = 'all';
    state.filterCategory = 'all';
    state.filterDifficulty = 'all';
    state.filterUsefulness = 'all';
    state.filterMastery = 'all';
    state.filterCoreOnly = false;
    state.filterHasYoutube = false;
    state.sortBy = 'default';

    els.globalSearch.value = '';
    els.filterTier.value = 'all';
    els.filterCategory.value = 'all';
    els.filterDifficulty.value = 'all';
    els.filterUsefulness.value = 'all';
    els.filterMastery.value = 'all';
    els.filterCoreOnly.checked = false;
    els.filterHasYoutube.checked = false;
    els.sortBy.value = 'default';
  }

  // =========================================================================
  // Sidebar TOC Renderer
  // =========================================================================
  function renderToc() {
    const q = state.tocSearch.trim().toLowerCase();
    const groups = state.tocMode === 'tier'
      ? DATA.tiers.map(tier => ({
          key: `tier-${tier.id}`,
          title: `${tier.badge}: ${tier.th}`,
          accent: tier.color,
          items: DATA.techniques.filter(t => t.tierId === tier.id)
        }))
      : DATA.categories.map(cat => ({
          key: `cat-${cat.id}`,
          title: cat.th,
          accent: 'var(--sheikah-cyan)',
          items: DATA.techniques.filter(t => t.categoryId === cat.id)
        }));

    const html = groups.map(g => {
      const filteredItems = q
        ? g.items.filter(t =>
            `${t.name} ${t.thTitle} ${t.abbr || ''}`.toLowerCase().includes(q)
          )
        : g.items;

      if (q && filteredItems.length === 0) return '';

      const isCollapsed = !q && state.collapsedTocGroups.has(g.key);
      const doneInGroup = g.items.filter(t => state.mastered.has(t.id)).length;

      const itemsHtml = filteredItems.map(t => {
        const mastered = state.mastered.has(t.id);
        const active = state.activeTechId === t.id;
        const diffLabel = t.difficulty ? `${t.difficulty}★` : '•';
        return `
          <li>
            <button
              class="toc-item-btn ${mastered ? 'mastered' : ''} ${active ? 'active' : ''}"
              data-jump-id="${t.id}"
              title="${escapeHtml(t.name)} — ${escapeHtml(t.thTitle)}"
            >
              <span class="toc-item-left">
                <span class="toc-check">${mastered ? '✓' : ''}</span>
                <span class="toc-item-name">${escapeHtml(t.name)}</span>
              </span>
              <span class="toc-item-badges">
                ${t.isCore ? '<span class="toc-core-star" title="ท่าหลักที่ควรฝึก">★</span>' : ''}
                <span class="toc-diff-pill">${diffLabel}</span>
              </span>
            </button>
          </li>
        `;
      }).join('');

      return `
        <div class="toc-group ${isCollapsed ? 'collapsed' : ''}" data-toc-group="${g.key}">
          <button class="toc-group-header" data-toggle-toc-group="${g.key}">
            <span class="toc-group-title">
              <span class="tier-dot" style="background:${g.accent}"></span>
              <span>${escapeHtml(g.title)}</span>
            </span>
            <span class="toc-group-meta">
              <span>${doneInGroup}/${g.items.length}</span>
              <span class="toc-chevron">▾</span>
            </span>
          </button>
          <ul class="toc-items">${itemsHtml}</ul>
        </div>
      `;
    }).join('');

    els.tocTree.innerHTML = html || `<div style="padding:16px;font-size:12.5px;color:var(--text-muted);text-align:center;">ไม่พบเทคนิคที่ตรงกับ "${escapeHtml(state.tocSearch)}"</div>`;
  }

  // =========================================================================
  // Technique Cards Renderer
  // =========================================================================
  function renderInlineVideoHtml(tech) {
    if (!state.activeInlineVideos.has(tech.id)) return '';
    const clipIdx = state.activeInlineVideos.get(tech.id) || 0;
    const clip = tech.clips[clipIdx] || tech.clips[0];
    if (!clip) return '';

    const tabsHtml = tech.clips.length > 1
      ? tech.clips.map((c, idx) => `
          <button
            class="vid-tab-btn ${idx === clipIdx ? 'active' : ''}"
            data-inline-tab-tech="${tech.id}"
            data-inline-tab-idx="${idx}"
          >
            ${c.type === 'youtube' ? '▶ YouTube: ' : '🎬 '}${escapeHtml(c.label)}
          </button>
        `).join('')
      : `<span class="vid-tab-btn active">🎬 ${escapeHtml(clip.label)}</span>`;

    return `
      <div class="inline-video-box">
        <div class="inline-video-tabs">
          <div class="inline-tab-list">${tabsHtml}</div>
          <a href="${escapeHtml(clip.watchUrl)}" target="_blank" rel="noopener noreferrer" class="btn-ext-clip">เปิดแท็บใหม่ ↗</a>
        </div>
        <div class="inline-video-frame">
          <iframe
            src="${escapeHtml(clip.embedUrl)}"
            title="${escapeHtml(tech.name)} video"
            loading="lazy"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowfullscreen
          ></iframe>
        </div>
      </div>
    `;
  }

  function renderTechCard(tech) {
    const tier = tierById.get(tech.tierId);
    const cat = catById.get(tech.categoryId);
    const isMastered = state.mastered.has(tech.id);
    const isPlayingInline = state.activeInlineVideos.has(tech.id);
    const hasYt = tech.clips.some(c => c.type === 'youtube');
    const primaryClip = tech.clips[0];

    // Language sections
    let descHtml = '';
    if (state.langMode === 'th') {
      descHtml = `<p class="card-desc-th">${escapeHtml(tech.thDesc)}</p>`;
    } else if (state.langMode === 'en') {
      descHtml = `<div class="en-desc-box" style="margin-bottom:10px">${tech.enDescHtml}</div>`;
    } else {
      descHtml = `
        <p class="card-desc-th">${escapeHtml(tech.thDesc)}</p>
        <details class="card-desc-en-wrap">
          <summary class="en-toggle-summary">อ่านคำอธิบายต้นฉบับภาษาอังกฤษ (Rin's Glossary)</summary>
          <div class="en-desc-box">${tech.enDescHtml}</div>
        </details>
      `;
    }

    // Related chips
    const relatedHtml = tech.relatedIds.length > 0
      ? `
        <div class="card-related">
          <span class="related-label">เชื่อมโยง:</span>
          ${tech.relatedIds.slice(0, 6).map(rid => {
            const rt = techById.get(rid);
            if (!rt) return '';
            return `<button class="related-chip" data-jump-id="${rid}">${escapeHtml(rt.abbr || rt.shortName)}</button>`;
          }).join('')}
        </div>
      `
      : '';

    return `
      <article class="tech-card ${isMastered ? 'is-mastered' : ''}" id="tech-${tech.id}" data-tech-id="${tech.id}">
        <div class="card-top-row">
          <div class="card-title-col">
            <div class="card-badges">
              <span class="tier-pill" style="background:${tier.color}">${tier.badge}</span>
              <span class="cat-pill">${escapeHtml(cat.th)}</span>
              ${tech.isCore ? '<span class="core-pill">⭐ ท่าหลักควรฝึก</span>' : ''}
              ${hasYt ? '<span class="yt-pill">▶ YouTube</span>' : ''}
            </div>
            <h3 class="card-name">
              ${tech.abbr ? `<span class="abbr-tag">${escapeHtml(tech.abbr)}</span>` : ''}
              <span>${escapeHtml(tech.shortName)}</span>
            </h3>
            <p class="card-th-title">${escapeHtml(tech.thTitle)}</p>
          </div>

          <button
            class="mastery-toggle-btn ${isMastered ? 'active' : ''}"
            data-toggle-mastery="${tech.id}"
            title="${isMastered ? 'ยกเลิกสถานะฝึกแล้ว' : 'ทำเครื่องหมายว่าฝึกท่านี้แล้ว'}"
          >
            <span>${isMastered ? '✓ ฝึกแล้ว' : '○ ยังไม่ฝึก'}</span>
          </button>
        </div>

        <div class="ratings-row">${renderRatingsHtml(tech)}</div>

        ${renderInputStrip(tech.input)}

        ${descHtml}

        ${relatedHtml}

        ${renderInlineVideoHtml(tech)}

        <div class="card-actions">
          <button
            class="btn-play-inline ${isPlayingInline ? 'playing' : ''}"
            data-toggle-inline-video="${tech.id}"
          >
            ${isPlayingInline ? '⏹ ปิดคลิป' : `▶ เล่นคลิปในหน้านี้${tech.clips.length > 1 ? ` (${tech.clips.length})` : ''}`}
          </button>
          <button class="btn-open-theater" data-open-theater="${tech.id}">
            📺 จอใหญ่ / รายละเอียด
          </button>
          ${primaryClip ? `<a href="${escapeHtml(primaryClip.watchUrl)}" target="_blank" rel="noopener noreferrer" class="btn-ext-clip" title="เปิดคลิปสาธิตบน Google Drive">Drive ↗</a>` : ''}
        </div>
      </article>
    `;
  }

  function renderMainContent() {
    const filtered = getFilteredTechniques();
    state.currentFilteredIds = filtered.map(t => t.id);

    els.resultsSummary.textContent = `กำลังแสดง ${filtered.length} จาก ${DATA.techniques.length} เทคนิค`;
    els.clearFiltersBtn.classList.toggle('hidden', !hasActiveFilters());

    if (filtered.length === 0) {
      els.techniquesContainer.innerHTML = `
        <div class="empty-state">
          <h3>ไม่พบเทคนิคที่ตรงกับเงื่อนไข</h3>
          <p>ลองเปลี่ยนคำค้นหา หรือล้างตัวกรองเพื่อดูเทคนิคทั้งหมด</p>
          <button class="btn-play-inline" id="emptyResetBtn">ล้างตัวกรองทั้งหมด</button>
        </div>
      `;
      const btn = document.getElementById('emptyResetBtn');
      if (btn) btn.addEventListener('click', () => { resetAllFilters(); renderAll(); });
      return;
    }

    const groups = state.groupBy === 'tier'
      ? DATA.tiers.map(tier => ({
          id: `section-tier-${tier.id}`,
          title: `${tier.badge} — ${tier.th}`,
          en: tier.en,
          desc: tier.descTh,
          accent: tier.color,
          items: filtered.filter(t => t.tierId === tier.id)
        }))
      : DATA.categories.map(cat => ({
          id: `section-cat-${cat.id}`,
          title: cat.th,
          en: cat.en,
          desc: cat.descTh,
          accent: 'var(--sheikah-cyan)',
          items: filtered.filter(t => t.categoryId === cat.id)
        }));

    els.techniquesContainer.innerHTML = groups
      .filter(g => g.items.length > 0)
      .map(g => `
        <section class="section-block" id="${g.id}">
          <div class="section-header" style="--section-accent: ${g.accent}">
            <div class="section-header-left">
              <h2>
                <span>${escapeHtml(g.title)}</span>
                <span class="section-en-sub">${escapeHtml(g.en)}</span>
              </h2>
              <p>${escapeHtml(g.desc)}</p>
            </div>
            <span class="section-count-badge">${g.items.length} เทคนิค</span>
          </div>
          <div class="cards-grid">
            ${g.items.map(renderTechCard).join('')}
          </div>
        </section>
      `).join('');
  }

  function renderAll() {
    renderProgress();
    renderRoadmap();
    renderToc();
    renderMainContent();
  }

  // =========================================================================
  // Jump to Technique & Highlight
  // =========================================================================
  function jumpToTechnique(id, openTheaterIfModalOpen = false) {
    const tech = techById.get(id);
    if (!tech) return;

    // If modal is open and user clicked an internal link inside modal, switch modal directly!
    if (openTheaterIfModalOpen && !els.theaterModal.classList.contains('hidden')) {
      openTheaterModal(id);
      return;
    }

    // Ensure technique is visible (clear filters if hidden)
    if (!state.currentFilteredIds.includes(id)) {
      resetAllFilters();
      renderMainContent();
    }

    state.activeTechId = id;
    renderToc();
    closeMobileToc();

    const card = document.getElementById(`tech-${id}`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.remove('pulse-highlight');
      void card.offsetWidth; // trigger reflow
      card.classList.add('pulse-highlight');
      try {
        history.replaceState(null, '', `#tech-${id}`);
      } catch {
        // ignore history error on restricted origins
      }
    }
  }

  // =========================================================================
  // Video Theater Modal
  // =========================================================================
  function openTheaterModal(id, clipIndex = 0) {
    const tech = techById.get(id);
    if (!tech) return;

    state.modalTechId = id;
    state.modalClipIndex = clipIndex;

    const tier = tierById.get(tech.tierId);
    const cat = catById.get(tech.categoryId);
    const isMastered = state.mastered.has(id);

    els.modalBadges.innerHTML = `
      <span class="tier-pill" style="background:${tier.color}">${tier.badge}: ${escapeHtml(tier.th)}</span>
      <span class="cat-pill">${escapeHtml(cat.th)}</span>
      ${tech.isCore ? '<span class="core-pill">⭐ ท่าหลักควรฝึก</span>' : ''}
    `;

    els.modalTitle.textContent = tech.name;
    els.modalThTitle.textContent = tech.thTitle;

    els.modalMasteryBtn.classList.toggle('active', isMastered);
    els.modalMasteryBtn.innerHTML = isMastered
      ? `<span class="check-icon">✓</span> <span>ฝึกท่านี้แล้ว</span>`
      : `<span class="check-icon">○</span> <span>ทำเครื่องหมายว่าฝึกแล้ว</span>`;

    // Ratings & inputs
    els.modalRatings.innerHTML = renderRatingsHtml(tech);
    els.modalInputWrap.innerHTML = renderInputStrip(tech.input);
    els.modalInputWrap.classList.toggle('hidden', !tech.input);

    // Descriptions
    els.modalThDesc.textContent = tech.thDesc;
    els.modalEnDesc.innerHTML = tech.enDescHtml;

    // Related techniques
    if (tech.relatedIds.length > 0) {
      els.modalRelatedWrap.classList.remove('hidden');
      els.modalRelatedChips.innerHTML = tech.relatedIds.map(rid => {
        const rt = techById.get(rid);
        if (!rt) return '';
        return `<button class="related-chip" data-modal-jump-id="${rid}">${escapeHtml(rt.name)} — ${escapeHtml(rt.thTitle)}</button>`;
      }).join('');
    } else {
      els.modalRelatedWrap.classList.add('hidden');
    }

    // External credits/references
    if (tech.references.length > 0) {
      els.modalRefsWrap.classList.remove('hidden');
      const icons = { youtube: '▶ YouTube', bilibili: '📺 Bilibili', reddit: '💬 Reddit', twitter: '𝕏 Twitter', web: '🔗 Link' };
      els.modalRefsList.innerHTML = tech.references.map(ref => `
        <a href="${escapeHtml(ref.url)}" target="_blank" rel="noopener noreferrer" class="ref-link-pill">
          <span>${icons[ref.platform] || '🔗'}</span>
          <span>${escapeHtml(ref.label)}</span>
          <span>↗</span>
        </a>
      `).join('');
    } else {
      els.modalRefsWrap.classList.add('hidden');
    }

    // Video source tabs & player
    renderModalVideo(tech, clipIndex);

    // Prev / Next navigation within current filtered list (or all techniques)
    const navList = state.currentFilteredIds.includes(id)
      ? state.currentFilteredIds
      : DATA.techniques.map(t => t.id);
    const pos = navList.indexOf(id);

    els.modalPrevBtn.disabled = pos <= 0;
    els.modalNextBtn.disabled = pos < 0 || pos >= navList.length - 1;
    els.modalPrevBtn.dataset.navId = pos > 0 ? navList[pos - 1] : '';
    els.modalNextBtn.dataset.navId = (pos >= 0 && pos < navList.length - 1) ? navList[pos + 1] : '';
    els.modalCounter.textContent = `${pos + 1} / ${navList.length}`;

    els.theaterModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function renderModalVideo(tech, clipIndex) {
    const clip = tech.clips[clipIndex] || tech.clips[0];
    state.modalClipIndex = clipIndex;

    els.modalVideoTabs.innerHTML = tech.clips.map((c, idx) => `
      <button
        class="vid-tab-btn ${idx === clipIndex ? 'active' : ''}"
        data-modal-clip-idx="${idx}"
      >
        ${c.type === 'youtube' ? '▶ YouTube: ' : '🎬 '}${escapeHtml(c.label)}
      </button>
    `).join('');

    if (clip) {
      els.modalVideoFrame.src = clip.embedUrl;
      els.modalExternalVideoLink.href = clip.watchUrl;
      els.modalExternalVideoLink.textContent = clip.type === 'youtube' ? 'เปิดบน YouTube ↗' : 'เปิดบน Google Drive ↗';
      els.videoHintText.textContent = clip.type === 'youtube'
        ? 'คลิปสอนจาก YouTube (หากเปิดไฟล์แบบ file:// แล้วเล่นไม่ได้ แนะนำกดเปิดบน YouTube หรือรัน start-server.bat)'
        : 'คลิปสาธิตจาก Google Drive (หากโหลดช้าสามารถกดเปิดบน Google Drive ได้ทันที)';
    }
  }

  function closeTheaterModal() {
    els.theaterModal.classList.add('hidden');
    els.modalVideoFrame.src = 'about:blank';
    state.modalTechId = null;
    document.body.style.overflow = '';
  }

  function toggleMastery(id) {
    if (state.mastered.has(id)) {
      state.mastered.delete(id);
    } else {
      state.mastered.add(id);
    }
    saveMastered();
    renderProgress();
    renderRoadmap();
    renderToc();
    renderMainContent();

    if (state.modalTechId === id) {
      const isMastered = state.mastered.has(id);
      els.modalMasteryBtn.classList.toggle('active', isMastered);
      els.modalMasteryBtn.innerHTML = isMastered
        ? `<span class="check-icon">✓</span> <span>ฝึกท่านี้แล้ว</span>`
        : `<span class="check-icon">○</span> <span>ทำเครื่องหมายว่าฝึกแล้ว</span>`;
    }
  }

  // Mobile TOC Drawer
  function openMobileToc() {
    els.sidebarToc.classList.add('open');
    els.tocBackdrop.classList.remove('hidden');
  }

  function closeMobileToc() {
    els.sidebarToc.classList.remove('open');
    els.tocBackdrop.classList.add('hidden');
  }

  // =========================================================================
  // Event Listeners
  // =========================================================================
  function bindEvents() {
    // Global search
    let searchTimer = null;
    els.globalSearch.addEventListener('input', e => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.search = e.target.value;
        renderMainContent();
      }, 120);
    });

    // TOC filter
    els.tocSearch.addEventListener('input', e => {
      state.tocSearch = e.target.value;
      renderToc();
    });

    // TOC Mode Tabs
    document.querySelectorAll('.toc-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        state.tocMode = btn.dataset.tocMode;
        document.querySelectorAll('.toc-tab').forEach(b => {
          b.classList.toggle('active', b === btn);
          b.setAttribute('aria-selected', String(b === btn));
        });
        renderToc();
      });
    });

    // Group By segmented control
    document.querySelectorAll('.seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.groupBy = btn.dataset.groupBy;
        document.querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b === btn));
        renderMainContent();
      });
    });

    // Language Mode toggle
    document.querySelectorAll('.lang-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        applyLangButtons(btn.dataset.lang);
        renderMainContent();
      });
    });

    // Filters
    els.filterTier.addEventListener('change', e => { state.filterTier = e.target.value; renderMainContent(); });
    els.filterCategory.addEventListener('change', e => { state.filterCategory = e.target.value; renderMainContent(); });
    els.filterDifficulty.addEventListener('change', e => { state.filterDifficulty = e.target.value; renderMainContent(); });
    els.filterUsefulness.addEventListener('change', e => { state.filterUsefulness = e.target.value; renderMainContent(); });
    els.filterMastery.addEventListener('change', e => { state.filterMastery = e.target.value; renderMainContent(); });
    els.filterCoreOnly.addEventListener('change', e => { state.filterCoreOnly = e.target.checked; renderMainContent(); });
    els.filterHasYoutube.addEventListener('change', e => { state.filterHasYoutube = e.target.checked; renderMainContent(); });
    els.sortBy.addEventListener('change', e => { state.sortBy = e.target.value; renderMainContent(); });

    els.clearFiltersBtn.addEventListener('click', () => {
      resetAllFilters();
      renderMainContent();
    });

    // Toggle Roadmap visibility
    els.toggleRoadmapBtn.addEventListener('click', () => {
      const hidden = els.roadmapGrid.classList.toggle('hidden');
      els.toggleRoadmapBtn.textContent = hidden ? 'แสดงแผนผัง' : 'ซ่อนแผนผัง';
      els.toggleRoadmapBtn.setAttribute('aria-expanded', String(!hidden));
    });

    // Theme toggle
    els.themeToggleBtn.addEventListener('click', () => {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    });

    // Mobile TOC Drawer
    els.mobileTocBtn.addEventListener('click', openMobileToc);
    els.closeTocBtn.addEventListener('click', closeMobileToc);
    els.tocBackdrop.addEventListener('click', closeMobileToc);

    // Reset mastery progress
    els.resetProgressBtn.addEventListener('click', () => {
      if (state.mastered.size === 0) return;
      if (confirm('ต้องการรีเซ็ตสถานะ "ฝึกแล้ว" ทั้งหมดใช่หรือไม่?')) {
        state.mastered.clear();
        saveMastered();
        renderAll();
      }
    });

    // Controls help modal
    els.controlsHelpBtn.addEventListener('click', () => {
      els.controlsModal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
    });
    els.closeControlsBtn.addEventListener('click', () => {
      els.controlsModal.classList.add('hidden');
      document.body.style.overflow = '';
    });
    els.controlsModal.addEventListener('click', e => {
      if (e.target === els.controlsModal) {
        els.controlsModal.classList.add('hidden');
        document.body.style.overflow = '';
      }
    });

    // Theater modal controls
    els.closeTheaterBtn.addEventListener('click', closeTheaterModal);
    els.theaterModal.addEventListener('click', e => {
      if (e.target === els.theaterModal) closeTheaterModal();
    });
    els.modalMasteryBtn.addEventListener('click', () => {
      if (state.modalTechId) toggleMastery(state.modalTechId);
    });
    els.modalPrevBtn.addEventListener('click', () => {
      if (els.modalPrevBtn.dataset.navId) openTheaterModal(els.modalPrevBtn.dataset.navId);
    });
    els.modalNextBtn.addEventListener('click', () => {
      if (els.modalNextBtn.dataset.navId) openTheaterModal(els.modalNextBtn.dataset.navId);
    });

    // Delegated clicks across the document
    document.addEventListener('click', e => {
      // TOC accordion toggle
      const toggleGroup = e.target.closest('[data-toggle-toc-group]');
      if (toggleGroup) {
        const key = toggleGroup.dataset.toggleTocGroup;
        if (state.collapsedTocGroups.has(key)) state.collapsedTocGroups.delete(key);
        else state.collapsedTocGroups.add(key);
        renderToc();
        return;
      }

      // Roadmap select tier
      const selectTier = e.target.closest('[data-select-tier]');
      if (selectTier) {
        const tierId = selectTier.dataset.selectTier;
        state.groupBy = 'tier';
        document.querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.groupBy === 'tier'));
        state.filterTier = tierId;
        els.filterTier.value = tierId;
        renderMainContent();
        const section = document.getElementById(`section-tier-${tierId}`);
        if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      // Modal related jump
      const modalJump = e.target.closest('[data-modal-jump-id]');
      if (modalJump) {
        openTheaterModal(modalJump.dataset.modalJumpId);
        return;
      }

      // Modal clip tab switch
      const modalTab = e.target.closest('[data-modal-clip-idx]');
      if (modalTab && state.modalTechId) {
        const tech = techById.get(state.modalTechId);
        if (tech) renderModalVideo(tech, Number(modalTab.dataset.modalClipIdx));
        return;
      }

      // Jump to technique (TOC, Milestone, Related chip, Cross-reference link)
      const jumpEl = e.target.closest('[data-jump-id]');
      if (jumpEl) {
        e.preventDefault();
        jumpToTechnique(jumpEl.dataset.jumpId, true);
        return;
      }

      // Toggle mastery on card
      const masteryBtn = e.target.closest('[data-toggle-mastery]');
      if (masteryBtn) {
        toggleMastery(masteryBtn.dataset.toggleMastery);
        return;
      }

      // Toggle inline video player on card
      const inlineBtn = e.target.closest('[data-toggle-inline-video]');
      if (inlineBtn) {
        const techId = inlineBtn.dataset.toggleInlineVideo;
        if (state.activeInlineVideos.has(techId)) {
          state.activeInlineVideos.delete(techId);
        } else {
          state.activeInlineVideos.set(techId, 0);
        }
        renderMainContent();
        return;
      }

      // Switch inline video tab
      const inlineTab = e.target.closest('[data-inline-tab-tech]');
      if (inlineTab) {
        const techId = inlineTab.dataset.inlineTabTech;
        const idx = Number(inlineTab.dataset.inlineTabIdx);
        state.activeInlineVideos.set(techId, idx);
        renderMainContent();
        return;
      }

      // Open theater modal
      const theaterBtn = e.target.closest('[data-open-theater]');
      if (theaterBtn) {
        openTheaterModal(theaterBtn.dataset.openTheater);
        return;
      }
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', e => {
      const tag = (e.target && e.target.tagName) || '';
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === '/' && !isTyping) {
        e.preventDefault();
        els.globalSearch.focus();
      } else if (e.key === 'Escape') {
        if (!els.theaterModal.classList.contains('hidden')) closeTheaterModal();
        if (!els.controlsModal.classList.contains('hidden')) {
          els.controlsModal.classList.add('hidden');
          document.body.style.overflow = '';
        }
        closeMobileToc();
      } else if (!els.theaterModal.classList.contains('hidden') && !isTyping) {
        if (e.key === 'ArrowLeft' && els.modalPrevBtn.dataset.navId) {
          openTheaterModal(els.modalPrevBtn.dataset.navId);
        } else if (e.key === 'ArrowRight' && els.modalNextBtn.dataset.navId) {
          openTheaterModal(els.modalNextBtn.dataset.navId);
        }
      }
    });

    // Back to top button
    window.addEventListener('scroll', () => {
      els.backToTopBtn.classList.toggle('hidden', window.scrollY < 450);
    }, { passive: true });

    els.backToTopBtn.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // =========================================================================
  // Bootstrap
  // =========================================================================
  initStaticUI();
  bindEvents();
  renderAll();

  // Support direct hash links (#tech-...)
  if (window.location.hash && window.location.hash.startsWith('#tech-')) {
    const targetId = window.location.hash.replace('#tech-', '');
    setTimeout(() => jumpToTechnique(targetId), 150);
  }
})();

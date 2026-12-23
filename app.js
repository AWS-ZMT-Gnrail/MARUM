(function () {
  'use strict';

  const data = window.BOOK_DATA;
  if (!data || !Array.isArray(data.pages) || data.pages.length === 0) {
    document.body.innerHTML = '<p style="padding:2rem;font-family:sans-serif">تعذر تحميل بيانات الصفحات.</p>';
    return;
  }

  const PAGES = data.pages;
  const TOTAL = PAGES.length;

  const STORAGE_KEYS = {
    page: 'almolakhas_current_page',
    mode: 'almolakhas_view_mode',
    theme: 'almolakhas_theme',
    bookmarks: 'almolakhas_bookmarks',
  };

  const state = {
    currentPage: clampPage(Number(localStorage.getItem(STORAGE_KEYS.page)) || 1),
    viewMode: loadSavedMode(),
    theme: localStorage.getItem(STORAGE_KEYS.theme) === 'dark' ? 'dark' : 'light',
    zoom: 1,
    sidebarOpen: window.innerWidth >= 1120,
    activeTab: 'toc',
    bookmarks: loadBookmarks(),
    isExporting: false,
    exportCancelled: false,
  };

  // DOM References
  const appShell = document.getElementById('app');
  const sidebarEl = document.getElementById('sidebar-drawer');
  const toggleSidebarBtn = document.getElementById('toggle-sidebar-btn');
  const closeSidebarBtn = document.getElementById('close-sidebar-btn');
  const tabTocBtn = document.getElementById('tab-toc');
  const tabThumbsBtn = document.getElementById('tab-thumbs');
  const panelToc = document.getElementById('panel-toc');
  const panelThumbs = document.getElementById('panel-thumbs');
  const tocSearchInput = document.getElementById('toc-search');
  const tocListEl = document.getElementById('toc-list');
  const sidebarThumbsGrid = document.getElementById('sidebar-thumbs-grid');
  const bookmarksBar = document.getElementById('bookmarks-bar');
  const bookmarksList = document.getElementById('bookmarks-list');
  const missingNoteText = document.getElementById('missing-note-text');
  const helpMissingNote = document.getElementById('help-missing-note');

  const chapterBadgeEl = document.getElementById('current-chapter-badge');
  const modeButtons = Array.from(document.querySelectorAll('.mode-btn'));
  const zoomInBtn = document.getElementById('zoom-in-btn');
  const zoomOutBtn = document.getElementById('zoom-out-btn');
  const zoomResetBtn = document.getElementById('zoom-reset-btn');
  const bookmarkBtn = document.getElementById('bookmark-btn');
  const themeBtn = document.getElementById('theme-btn');
  const helpBtn = document.getElementById('help-btn');
  const openExportBtn = document.getElementById('open-export-btn');

  const readerStage = document.getElementById('reader-stage');
  const bookViewport = document.getElementById('book-viewport');
  const bookSpreadContainer = document.getElementById('book-spread-container');
  const verticalContainer = document.getElementById('vertical-container');
  const gridContainer = document.getElementById('grid-container');

  const navPrevFloat = document.getElementById('nav-prev-float');
  const navNextFloat = document.getElementById('nav-next-float');
  const firstPageBtn = document.getElementById('first-page-btn');
  const prevPageBtn = document.getElementById('prev-page-btn');
  const nextPageBtn = document.getElementById('next-page-btn');
  const lastPageBtn = document.getElementById('last-page-btn');
  const fullscreenBtn = document.getElementById('fullscreen-btn');
  const jumpForm = document.getElementById('jump-form');
  const pageJumpInput = document.getElementById('page-jump-input');
  const totalPagesLabel = document.getElementById('total-pages-label');
  const pageScrubber = document.getElementById('page-scrubber');
  const scrubberTooltip = document.getElementById('scrubber-tooltip');

  const exportDialog = document.getElementById('export-dialog');
  const closeExportBtn = document.getElementById('close-export-btn');
  const cancelExportBtn = document.getElementById('cancel-export-btn');
  const startExportBtn = document.getElementById('start-export-btn');
  const printFallbackBtn = document.getElementById('print-fallback-btn');
  const exportSizeSelect = document.getElementById('export-size');
  const exportNumberingSelect = document.getElementById('export-numbering');
  const exportCurrentNum = document.getElementById('export-current-num');
  const customRangeInputs = document.getElementById('custom-range-inputs');
  const exportFromInput = document.getElementById('export-from');
  const exportToInput = document.getElementById('export-to');
  const exportProgressBox = document.getElementById('export-progress-box');
  const exportStatusText = document.getElementById('export-status-text');
  const exportPercentText = document.getElementById('export-percent-text');
  const exportProgressFill = document.getElementById('export-progress-fill');
  const exportErrorBox = document.getElementById('export-error-box');

  const helpDialog = document.getElementById('help-dialog');
  const closeHelpBtn = document.getElementById('close-help-btn');
  const printContainer = document.getElementById('print-container');

  let verticalBuilt = false;
  let gridBuilt = false;
  let verticalObserver = null;
  let loadedChunks = new Set();
  let activeFlipCleanup = null;

  function clampPage(n) {
    if (!Number.isFinite(n)) return 1;
    return Math.min(TOTAL, Math.max(1, Math.round(n)));
  }

  function loadSavedMode() {
    const saved = localStorage.getItem(STORAGE_KEYS.mode);
    return ['single', 'spread', 'vertical', 'grid'].includes(saved) ? saved : 'single';
  }

  function loadBookmarks() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.bookmarks) || '[]');
      return Array.isArray(parsed)
        ? parsed.filter((n) => Number.isInteger(n) && n >= 1 && n <= TOTAL).sort((a, b) => a - b)
        : [];
    } catch {
      return [];
    }
  }

  function saveBookmarks() {
    localStorage.setItem(STORAGE_KEYS.bookmarks, JSON.stringify(state.bookmarks));
  }

  function getPage(pageNum) {
    return PAGES[clampPage(pageNum) - 1];
  }

  function getSpreadPair(pageNum) {
    // RTL Arabic book pairs: (1,2), (3,4), ..., (51,52)
    const start = pageNum % 2 === 1 ? pageNum : pageNum - 1;
    const list = [getPage(start)];
    if (start + 1 <= TOTAL) {
      list.push(getPage(start + 1));
    }
    return list;
  }

  function formatFooterText(page, style) {
    if (style === 'original') {
      return `صفحة ${page.originalPage}`;
    }
    if (style === 'both' && page.originalPage !== page.pageNumber) {
      return `صفحة ${page.pageNumber} من ${TOTAL}  •  (صفحة الدفتر: ${page.originalPage})`;
    }
    return `صفحة ${page.pageNumber} من ${TOTAL}`;
  }

  function createBookPageElement(page, isPrimary) {
    const card = document.createElement('article');
    card.className = 'book-page-card page-animate';
    card.dataset.page = String(page.pageNumber);
    card.setAttribute('aria-label', `صفحة ${page.pageNumber} من ${TOTAL}: ${page.title}`);

    const frame = document.createElement('div');
    frame.className = 'book-page-frame';

    const img = document.createElement('img');
    img.src = page.src;
    img.alt = `صفحة ${page.pageNumber} - ${page.title}`;
    img.width = page.width;
    img.height = page.height;
    img.decoding = 'async';
    if (isPrimary) {
      img.setAttribute('fetchpriority', 'high');
    } else {
      img.loading = 'lazy';
    }
    frame.appendChild(img);

    const footer = document.createElement('div');
    footer.className = 'page-footer-label';

    const numPill = document.createElement('span');
    numPill.className = 'page-number-pill';
    numPill.textContent = `صفحة ${page.pageNumber} من ${TOTAL}`;

    if (page.originalPage !== page.pageNumber) {
      const origTag = document.createElement('span');
      origTag.className = 'orig-page-tag';
      origTag.textContent = `الأصل: ${page.originalPage}`;
      origTag.title = `الترقيم المكتوب في الدفتر: ${page.originalPage}`;
      numPill.appendChild(origTag);
    }

    const topicSpan = document.createElement('span');
    topicSpan.className = 'page-topic-label';
    topicSpan.textContent = page.title;
    topicSpan.title = page.title;

    footer.appendChild(numPill);
    footer.appendChild(topicSpan);

    card.appendChild(frame);
    card.appendChild(footer);
    return card;
  }

  function clearActiveFlip() {
    if (typeof activeFlipCleanup === 'function') {
      activeFlipCleanup();
      activeFlipCleanup = null;
    }
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function createFlipFace(pageObj, isPrimary, lightingClass, extraClass) {
    const face = document.createElement('div');
    face.className = `flip-face ${extraClass || ''}`.trim();
    if (pageObj) {
      const card = createBookPageElement(pageObj, isPrimary);
      card.classList.remove('page-animate');
      face.appendChild(card);
    }
    if (lightingClass) {
      const light = document.createElement('div');
      light.className = `flip-lighting ${lightingClass}`;
      face.appendChild(light);
    }
    return face;
  }

  function renderBookStage(animate, prevPage) {
    const p = state.currentPage;
    const pageObj = getPage(p);

    chapterBadgeEl.textContent = `${pageObj.chapter} — ${pageObj.title}`;
    pageJumpInput.value = String(p);
    pageScrubber.value = String(p);
    exportCurrentNum.textContent = String(p);

    const isBookmarked = state.bookmarks.includes(p);
    bookmarkBtn.setAttribute('aria-pressed', String(isBookmarked));

    if (state.viewMode === 'single' || state.viewMode === 'spread') {
      bookViewport.hidden = false;
      verticalContainer.hidden = true;
      gridContainer.hidden = true;

      clearActiveFlip();

      const canFlip3D =
        animate &&
        typeof prevPage === 'number' &&
        prevPage !== p &&
        !prefersReducedMotion() &&
        bookSpreadContainer.children.length > 0;

      if (canFlip3D && state.viewMode === 'single') {
        renderSingleFlip3D(prevPage, p);
      } else if (canFlip3D && state.viewMode === 'spread') {
        const prevPair = getSpreadPair(prevPage);
        const nextPair = getSpreadPair(p);
        if (prevPair[0].pageNumber !== nextPair[0].pageNumber) {
          renderSpreadFlip3D(prevPair, nextPair);
        } else {
          renderStaticSpread(nextPair);
        }
      } else {
        const pagesToRender = state.viewMode === 'spread' ? getSpreadPair(p) : [pageObj];
        renderStaticSpread(pagesToRender);
      }

      applyZoom();
      preloadAdjacentPages(p);
    } else if (state.viewMode === 'vertical') {
      clearActiveFlip();
      bookViewport.hidden = true;
      verticalContainer.hidden = false;
      gridContainer.hidden = true;
      ensureVerticalViewBuilt();
      const targetCard = verticalContainer.querySelector(`[data-page="${p}"]`);
      if (targetCard && !verticalObserverActiveScroll) {
        targetCard.scrollIntoView({ behavior: animate ? 'smooth' : 'auto', block: 'start' });
      }
    } else if (state.viewMode === 'grid') {
      clearActiveFlip();
      bookViewport.hidden = true;
      verticalContainer.hidden = true;
      gridContainer.hidden = false;
      ensureGridViewBuilt();
      updateGridActiveState();
    }

    updateNavDisabledState();
    updateSidebarActiveState();
  }

  function renderStaticSpread(pagesToRender) {
    bookSpreadContainer.innerHTML = '';
    pagesToRender.forEach((pg, i) => {
      const el = createBookPageElement(pg, i === 0);
      el.classList.remove('page-animate');
      bookSpreadContainer.appendChild(el);
    });
  }

  function renderSingleFlip3D(fromNum, toNum) {
    const isForward = toNum > fromNum;
    const fromPage = getPage(fromNum);
    const toPage = getPage(toNum);

    const existingCard = bookSpreadContainer.querySelector('.book-page-card');
    const cardW = existingCard ? existingCard.offsetWidth : 467;
    const cardH = existingCard ? existingCard.offsetHeight : 660;

    // Base sits cleanly underneath
    const basePage = isForward ? toPage : fromPage;
    renderStaticSpread([basePage]);
    const baseCard = bookSpreadContainer.querySelector('.book-page-card');
    if (isForward && baseCard) {
      baseCard.classList.add('under-page-shadow');
    }

    const overlay = document.createElement('div');
    overlay.className = 'flip-stage-overlay';
    overlay.dataset.flipDirection = isForward ? 'next' : 'prev';

    const leaf = document.createElement('div');
    leaf.className = `flip-leaf ${isForward ? 'flip-single-next' : 'flip-single-prev'}`;
    leaf.style.top = '0px';
    leaf.style.left = '0px';
    leaf.style.width = `${cardW}px`;
    leaf.style.height = `${cardH}px`;

    const frontFace = createFlipFace(
      isForward ? fromPage : toPage,
      true,
      'flip-lighting-front',
      ''
    );
    const backFace = document.createElement('div');
    backFace.className = 'flip-face flip-face-back-single';

    leaf.appendChild(frontFace);
    leaf.appendChild(backFace);
    overlay.appendChild(leaf);
    bookSpreadContainer.appendChild(overlay);

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      overlay.remove();
      if (baseCard) baseCard.classList.remove('under-page-shadow');
      if (!isForward) {
        renderStaticSpread([toPage]);
      }
      activeFlipCleanup = null;
    };

    const timer = setTimeout(finish, 570);
    leaf.addEventListener('animationend', finish, { once: true });
    activeFlipCleanup = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      overlay.remove();
      if (baseCard) baseCard.classList.remove('under-page-shadow');
    };
  }

  function renderSpreadFlip3D(prevPair, nextPair) {
    const isForward = nextPair[0].pageNumber > prevPair[0].pageNumber;
    const existingCards = Array.from(bookSpreadContainer.querySelectorAll('.book-page-card'));
    const refCard = existingCards[0];
    const cardW = refCard ? refCard.offsetWidth : 483;
    const cardH = refCard ? refCard.offsetHeight : 680;

    // RTL spread: index 0 is RIGHT card, index 1 is LEFT card
    const pOldRight = prevPair[0];
    const pOldLeft = prevPair[1] || null;
    const pNewRight = nextPair[0];
    const pNewLeft = nextPair[1] || null;

    if (isForward) {
      // Static right stays pOldRight; static left reveals pNewLeft (or keeps slot width if missing)
      const staticPages = pNewLeft ? [pOldRight, pNewLeft] : [pOldRight];
      renderStaticSpread(staticPages);

      const overlay = document.createElement('div');
      overlay.className = 'flip-stage-overlay';
      overlay.dataset.flipDirection = 'spread-next';

      const leaf = document.createElement('div');
      leaf.className = 'flip-leaf flip-spread-next';
      leaf.style.top = '0px';
      leaf.style.left = '0px';
      leaf.style.width = `${cardW}px`;
      leaf.style.height = `${cardH}px`;

      const frontFace = createFlipFace(pOldLeft || pOldRight, false, 'flip-lighting-front', '');
      const backFace = createFlipFace(pNewRight, true, 'flip-lighting-back', 'flip-face-back-spread-next');
      leaf.appendChild(frontFace);
      leaf.appendChild(backFace);
      overlay.appendChild(leaf);
      bookSpreadContainer.appendChild(overlay);

      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        overlay.remove();
        renderStaticSpread(nextPair);
        activeFlipCleanup = null;
      };
      const timer = setTimeout(finish, 650);
      leaf.addEventListener('animationend', finish, { once: true });
      activeFlipCleanup = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        overlay.remove();
      };
    } else {
      // Backward: static right reveals pNewRight; static left keeps pOldLeft (if present)
      const staticPages = pOldLeft ? [pNewRight, pOldLeft] : [pNewRight];
      renderStaticSpread(staticPages);

      const overlay = document.createElement('div');
      overlay.className = 'flip-stage-overlay';
      overlay.dataset.flipDirection = 'spread-prev';

      const leaf = document.createElement('div');
      leaf.className = 'flip-leaf flip-spread-prev';
      leaf.style.top = '0px';
      leaf.style.right = '0px';
      leaf.style.width = `${cardW}px`;
      leaf.style.height = `${cardH}px`;

      const frontFace = createFlipFace(pOldRight, true, 'flip-lighting-front', '');
      const backFace = createFlipFace(pNewLeft || pNewRight, false, 'flip-lighting-back', 'flip-face-back-spread-prev');
      leaf.appendChild(frontFace);
      leaf.appendChild(backFace);
      overlay.appendChild(leaf);
      bookSpreadContainer.appendChild(overlay);

      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        overlay.remove();
        renderStaticSpread(nextPair);
        activeFlipCleanup = null;
      };
      const timer = setTimeout(finish, 650);
      leaf.addEventListener('animationend', finish, { once: true });
      activeFlipCleanup = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        overlay.remove();
      };
    }
  }

  function preloadAdjacentPages(p) {
    [p - 1, p + 1, p + 2].forEach((adj) => {
      if (adj >= 1 && adj <= TOTAL) {
        const img = new Image();
        img.src = getPage(adj).src;
      }
    });
  }

  let verticalObserverActiveScroll = false;

  function ensureVerticalViewBuilt() {
    if (verticalBuilt) return;
    const frag = document.createDocumentFragment();
    PAGES.forEach((pg) => {
      const card = createBookPageElement(pg, pg.pageNumber <= 2);
      card.classList.remove('page-animate');
      frag.appendChild(card);
    });
    verticalContainer.appendChild(frag);
    verticalBuilt = true;

    if ('IntersectionObserver' in window) {
      verticalObserver = new IntersectionObserver(
        (entries) => {
          let best = null;
          entries.forEach((entry) => {
            if (entry.isIntersecting && (!best || entry.intersectionRatio > best.intersectionRatio)) {
              best = entry;
            }
          });
          if (best && state.viewMode === 'vertical') {
            const pgNum = Number(best.target.dataset.page);
            if (pgNum && pgNum !== state.currentPage) {
              verticalObserverActiveScroll = true;
              state.currentPage = pgNum;
              localStorage.setItem(STORAGE_KEYS.page, String(pgNum));
              const pg = getPage(pgNum);
              chapterBadgeEl.textContent = `${pg.chapter} — ${pg.title}`;
              pageJumpInput.value = String(pgNum);
              pageScrubber.value = String(pgNum);
              exportCurrentNum.textContent = String(pgNum);
              bookmarkBtn.setAttribute('aria-pressed', String(state.bookmarks.includes(pgNum)));
              updateNavDisabledState();
              updateSidebarActiveState();
              verticalObserverActiveScroll = false;
            }
          }
        },
        { root: readerStage, threshold: [0.35, 0.65] }
      );
      verticalContainer.querySelectorAll('.book-page-card').forEach((card) => verticalObserver.observe(card));
    }
  }

  function ensureGridViewBuilt() {
    if (gridBuilt) return;
    const frag = document.createDocumentFragment();
    PAGES.forEach((pg) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'grid-page-card';
      btn.dataset.page = String(pg.pageNumber);
      btn.setAttribute('aria-label', `فتح صفحة ${pg.pageNumber}: ${pg.title}`);

      const img = document.createElement('img');
      img.src = pg.thumb;
      img.alt = `مصغر صفحة ${pg.pageNumber}`;
      img.width = 270;
      img.height = 359;
      img.loading = 'lazy';

      const foot = document.createElement('div');
      foot.className = 'grid-page-footer';
      const num = document.createElement('span');
      num.className = 'grid-page-num';
      num.textContent = pg.originalPage !== pg.pageNumber
        ? `صفحة ${pg.pageNumber} (الأصل: ${pg.originalPage})`
        : `صفحة ${pg.pageNumber}`;
      const title = document.createElement('span');
      title.className = 'grid-page-title';
      title.textContent = pg.title;

      foot.appendChild(num);
      foot.appendChild(title);
      btn.appendChild(img);
      btn.appendChild(foot);

      btn.addEventListener('click', () => {
        setViewMode('single');
        goToPage(pg.pageNumber, true);
      });
      frag.appendChild(btn);
    });
    gridContainer.appendChild(frag);
    gridBuilt = true;
  }

  function updateGridActiveState() {
    if (!gridBuilt) return;
    gridContainer.querySelectorAll('.grid-page-card').forEach((el) => {
      el.classList.toggle('is-active', Number(el.dataset.page) === state.currentPage);
    });
  }

  function updateNavDisabledState() {
    const p = state.currentPage;
    const step = state.viewMode === 'spread' ? 2 : 1;
    const atStart = state.viewMode === 'spread' ? p <= 2 : p <= 1;
    const atEnd = state.viewMode === 'spread'
      ? (p % 2 === 1 ? p + 1 >= TOTAL : p >= TOTAL)
      : p >= TOTAL;

    firstPageBtn.disabled = p <= 1;
    prevPageBtn.disabled = atStart;
    navPrevFloat.disabled = atStart;
    nextPageBtn.disabled = atEnd;
    navNextFloat.disabled = atEnd;
    lastPageBtn.disabled = p >= TOTAL;

    const zoomEnabled = state.viewMode === 'single' || state.viewMode === 'spread';
    zoomInBtn.disabled = !zoomEnabled || state.zoom >= 2.4;
    zoomOutBtn.disabled = !zoomEnabled || state.zoom <= 0.7;
    zoomResetBtn.disabled = !zoomEnabled;
    void step;
  }

  function goToPage(targetPage, animate = true) {
    const prev = state.currentPage;
    const next = clampPage(targetPage);
    state.currentPage = next;
    localStorage.setItem(STORAGE_KEYS.page, String(next));
    renderBookStage(animate, prev);
  }

  function stepPage(delta) {
    if (state.viewMode === 'spread') {
      const base = state.currentPage % 2 === 1 ? state.currentPage : state.currentPage - 1;
      goToPage(base + delta * 2, true);
    } else {
      goToPage(state.currentPage + delta, true);
    }
  }

  function setViewMode(mode) {
    if (!['single', 'spread', 'vertical', 'grid'].includes(mode)) return;
    state.viewMode = mode;
    localStorage.setItem(STORAGE_KEYS.mode, mode);
    appShell.dataset.viewMode = mode;
    modeButtons.forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    renderBookStage(false);
  }

  function applyZoom() {
    const pct = Math.round(state.zoom * 100);
    zoomResetBtn.textContent = `${pct}%`;
    bookSpreadContainer.style.setProperty('--zoom', String(state.zoom));
    bookSpreadContainer.classList.toggle('is-zoomed', state.zoom > 1);
    updateNavDisabledState();
  }

  function setZoom(nextZoom) {
    state.zoom = Math.min(2.4, Math.max(0.7, Math.round(nextZoom * 10) / 10));
    applyZoom();
  }

  function setTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = state.theme;
    appShell.dataset.theme = state.theme;
    themeBtn.setAttribute('aria-pressed', String(state.theme === 'dark'));
    localStorage.setItem(STORAGE_KEYS.theme, state.theme);
  }

  function setSidebarOpen(open) {
    state.sidebarOpen = Boolean(open);
    sidebarEl.hidden = !state.sidebarOpen;
    appShell.classList.toggle('sidebar-open', state.sidebarOpen);
    toggleSidebarBtn.setAttribute('aria-expanded', String(state.sidebarOpen));
  }

  function setSidebarTab(tab) {
    state.activeTab = tab === 'thumbs' ? 'thumbs' : 'toc';
    const isToc = state.activeTab === 'toc';
    tabTocBtn.classList.toggle('is-active', isToc);
    tabTocBtn.setAttribute('aria-selected', String(isToc));
    tabThumbsBtn.classList.toggle('is-active', !isToc);
    tabThumbsBtn.setAttribute('aria-selected', String(!isToc));
    panelToc.hidden = !isToc;
    panelThumbs.hidden = isToc;
  }

  function buildSidebar() {
    missingNoteText.textContent = data.missingOriginalNote || '';
    helpMissingNote.textContent = data.missingOriginalNote || '';
    totalPagesLabel.textContent = `من ${TOTAL}`;
    pageJumpInput.max = String(TOTAL);
    pageScrubber.max = String(TOTAL);
    exportFromInput.max = String(TOTAL);
    exportToInput.max = String(TOTAL);
    exportToInput.value = String(TOTAL);

    renderTocList('');
    renderSidebarThumbs('');
    renderBookmarksBar();
  }

  function renderTocList(query) {
    const q = query.trim().toLowerCase();
    const groups = new Map();

    PAGES.forEach((pg) => {
      const hay = `${pg.pageNumber} ${pg.originalPage} ${pg.chapter} ${pg.title}`.toLowerCase();
      if (q && !hay.includes(q)) return;
      if (!groups.has(pg.chapter)) groups.set(pg.chapter, []);
      groups.get(pg.chapter).push(pg);
    });

    tocListEl.innerHTML = '';
    if (groups.size === 0) {
      tocListEl.innerHTML = '<p style="padding:1rem;color:var(--text-muted);font-size:0.85rem">لا توجد نتائج مطابقة.</p>';
      return;
    }

    const frag = document.createDocumentFragment();
    groups.forEach((items, chapter) => {
      const sec = document.createElement('section');
      sec.className = 'toc-chapter';
      const h = document.createElement('h3');
      h.className = 'toc-chapter-title';
      h.textContent = chapter;
      sec.appendChild(h);

      items.forEach((pg) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'toc-item';
        btn.dataset.page = String(pg.pageNumber);

        const titleSpan = document.createElement('span');
        titleSpan.textContent = pg.title;

        const numSpan = document.createElement('span');
        numSpan.className = 'toc-item-num';
        numSpan.textContent = pg.originalPage !== pg.pageNumber
          ? `${pg.pageNumber} (أصل ${pg.originalPage})`
          : `${pg.pageNumber}`;

        btn.appendChild(titleSpan);
        btn.appendChild(numSpan);
        btn.addEventListener('click', () => {
          if (state.viewMode === 'grid') setViewMode('single');
          goToPage(pg.pageNumber, true);
          if (window.innerWidth < 960) setSidebarOpen(false);
        });
        sec.appendChild(btn);
      });

      frag.appendChild(sec);
    });
    tocListEl.appendChild(frag);
    updateSidebarActiveState();
  }

  function renderSidebarThumbs(query) {
    const q = query.trim().toLowerCase();
    sidebarThumbsGrid.innerHTML = '';
    const frag = document.createDocumentFragment();

    PAGES.forEach((pg) => {
      const hay = `${pg.pageNumber} ${pg.originalPage} ${pg.title}`.toLowerCase();
      if (q && !hay.includes(q)) return;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'thumb-card';
      btn.dataset.page = String(pg.pageNumber);
      btn.setAttribute('aria-label', `صفحة ${pg.pageNumber}: ${pg.title}`);

      const img = document.createElement('img');
      img.src = pg.thumb;
      img.alt = `صفحة ${pg.pageNumber}`;
      img.width = 270;
      img.height = 359;
      img.loading = 'lazy';

      const cap = document.createElement('span');
      cap.className = 'thumb-caption';
      cap.textContent = `صفحة ${pg.pageNumber}`;

      btn.appendChild(img);
      btn.appendChild(cap);
      btn.addEventListener('click', () => {
        if (state.viewMode === 'grid') setViewMode('single');
        goToPage(pg.pageNumber, true);
        if (window.innerWidth < 960) setSidebarOpen(false);
      });
      frag.appendChild(btn);
    });

    sidebarThumbsGrid.appendChild(frag);
    updateSidebarActiveState();
  }

  function updateSidebarActiveState() {
    const p = state.currentPage;
    let activeToc = null;
    let activeThumb = null;
    tocListEl.querySelectorAll('.toc-item').forEach((el) => {
      const active = Number(el.dataset.page) === p;
      el.classList.toggle('is-active', active);
      if (active) activeToc = el;
    });
    sidebarThumbsGrid.querySelectorAll('.thumb-card').forEach((el) => {
      const active = Number(el.dataset.page) === p;
      el.classList.toggle('is-active', active);
      if (active) activeThumb = el;
    });
    if (state.sidebarOpen) {
      if (state.activeTab === 'toc' && activeToc) {
        activeToc.scrollIntoView({ block: 'nearest' });
      } else if (state.activeTab === 'thumbs' && activeThumb) {
        activeThumb.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  function renderBookmarksBar() {
    bookmarksList.innerHTML = '';
    if (state.bookmarks.length === 0) {
      bookmarksBar.hidden = true;
      return;
    }
    bookmarksBar.hidden = false;
    state.bookmarks.forEach((pnum) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'bookmark-chip';
      chip.textContent = `ص ${pnum}`;
      chip.title = getPage(pnum).title;
      chip.addEventListener('click', () => {
        if (state.viewMode === 'grid') setViewMode('single');
        goToPage(pnum, true);
      });
      bookmarksList.appendChild(chip);
    });
  }

  function toggleBookmark() {
    const p = state.currentPage;
    const idx = state.bookmarks.indexOf(p);
    if (idx === -1) {
      state.bookmarks.push(p);
      state.bookmarks.sort((a, b) => a - b);
    } else {
      state.bookmarks.splice(idx, 1);
    }
    saveBookmarks();
    renderBookmarksBar();
    bookmarkBtn.setAttribute('aria-pressed', String(state.bookmarks.includes(p)));
  }

  // Load raw JPEG bytes cleanly over HTTP OR via chunk script fallback on file://
  function loadScriptOnce(src) {
    if (loadedChunks.has(src)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = () => {
        loadedChunks.add(src);
        resolve();
      };
      script.onerror = () => reject(new Error(`تعذر تحميل ملف البيانات: ${src}`));
      document.head.appendChild(script);
    });
  }

  function base64ToUint8Array(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  async function getPageJpegBytes(page) {
    if (window.location.protocol !== 'file:') {
      const resp = await fetch(page.src);
      if (!resp.ok) throw new Error(`فشل تحميل الصورة (${page.src}): ${resp.status}`);
      return new Uint8Array(await resp.arrayBuffer());
    }

    // file:// fallback using on-demand chunked base64 script (bypasses CORS origin restriction)
    window.__BOOK_B64_CACHE__ = window.__BOOK_B64_CACHE__ || {};
    if (!window.__BOOK_B64_CACHE__[page.pageNumber]) {
      await loadScriptOnce(page.b64Chunk);
    }
    const b64 = window.__BOOK_B64_CACHE__[page.pageNumber];
    if (!b64) {
      throw new Error(`تعذر العثور على بيانات الصفحة ${page.pageNumber}`);
    }
    return base64ToUint8Array(b64);
  }

  // Render crisp Arabic RTL footer strip as high-DPI PNG bytes for pdf-lib embedding
  async function renderFooterPngBytes(labelText) {
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle hairline rule above footer number
    ctx.strokeStyle = '#d6d3d1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(80, 12);
    ctx.lineTo(1520, 12);
    ctx.stroke();

    // Creative title (right) and Mariom signature (left)
    ctx.font = '700 22px "Cairo", "Segoe UI", Tahoma, Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';

    ctx.fillStyle = '#78716c';
    ctx.textAlign = 'right';
    ctx.fillText('شُعلة القوى — الملخص الحراق', 1520, 56);

    ctx.fillStyle = '#b45309';
    ctx.textAlign = 'left';
    ctx.fillText('توقيع: مريوم ♡', 80, 56);

    // Primary centered page number
    ctx.fillStyle = '#1c1917';
    ctx.font = '700 34px "Cairo", "Segoe UI", Tahoma, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(labelText, canvas.width / 2, 56);

    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.split(',')[1];
    return base64ToUint8Array(base64);
  }

  function resolveExportRange() {
    const selected = document.querySelector('input[name="export-range"]:checked')?.value || 'all';
    if (selected === 'current') {
      return [state.currentPage, state.currentPage];
    }
    if (selected === 'custom') {
      const from = clampPage(Number(exportFromInput.value));
      const to = clampPage(Number(exportToInput.value));
      return from <= to ? [from, to] : [to, from];
    }
    return [1, TOTAL];
  }

  async function runPdfExport() {
    if (state.isExporting) return;
    if (!window.PDFLib || !window.PDFLib.PDFDocument) {
      exportErrorBox.textContent = 'مكتبة توليد PDF غير متاحة. يمكنك استخدام زر "طباعة المتصفح" لحفظ الملف.';
      exportErrorBox.hidden = false;
      return;
    }

    const [fromPage, toPage] = resolveExportRange();
    const targetPages = PAGES.slice(fromPage - 1, toPage);
    const sizeMode = exportSizeSelect.value;
    const numberingMode = exportNumberingSelect.value;

    state.isExporting = true;
    state.exportCancelled = false;
    exportErrorBox.hidden = true;
    exportProgressBox.hidden = false;
    startExportBtn.disabled = true;
    openExportBtn.disabled = true;
    exportStatusText.textContent = 'جارٍ تهيئة الخطوط وإنشاء مستند PDF...';
    exportPercentText.textContent = '0%';
    exportProgressFill.style.width = '0%';

    try {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }

      const { PDFDocument } = window.PDFLib;
      const pdfDoc = await PDFDocument.create();
      pdfDoc.setTitle(data.bookTitle);
      pdfDoc.setAuthor(data.author || '');
      pdfDoc.setSubject('ملخص إلكترونيات القوى الكهربية');
      pdfDoc.setCreator('الملخص الحراق — الكتاب الرقمي');

      for (let i = 0; i < targetPages.length; i += 1) {
        if (state.exportCancelled) {
          throw new Error('__CANCELLED__');
        }
        const pg = targetPages[i];
        const progress = Math.round(((i + 0.5) / targetPages.length) * 95);
        exportStatusText.textContent = `جارٍ معالجة الصفحة ${pg.pageNumber} (${i + 1} من ${targetPages.length})...`;
        exportPercentText.textContent = `${progress}%`;
        exportProgressFill.style.width = `${progress}%`;

        const jpgBytes = await getPageJpegBytes(pg);
        const jpgImage = await pdfDoc.embedJpg(jpgBytes);

        const footerText = formatFooterText(pg, numberingMode);
        const footerPngBytes = await renderFooterPngBytes(footerText);
        const footerImage = await pdfDoc.embedPng(footerPngBytes);

        let pageW = 595.28; // A4 portrait width
        let pageH = 841.89; // A4 portrait height
        let marginX = 18;
        let marginTop = 16;
        let footerH = 34;
        let footerBottom = 14;

        if (sizeMode === 'match') {
          pageW = 602;
          pageH = 856;
          marginX = 16;
          marginTop = 16;
          footerH = 34;
          footerBottom = 12;
        }

        const pdfPage = pdfDoc.addPage([pageW, pageH]);

        const availW = pageW - marginX * 2;
        const availH = pageH - marginTop - (footerBottom + footerH + 8);
        const scale = Math.min(availW / jpgImage.width, availH / jpgImage.height);
        const drawW = jpgImage.width * scale;
        const drawH = jpgImage.height * scale;
        const drawX = (pageW - drawW) / 2;
        const drawY = pageH - marginTop - drawH;

        pdfPage.drawImage(jpgImage, {
          x: drawX,
          y: drawY,
          width: drawW,
          height: drawH,
        });

        const footW = Math.min(availW, 480);
        const footH = (96 / 1600) * footW;
        pdfPage.drawImage(footerImage, {
          x: (pageW - footW) / 2,
          y: footerBottom + Math.max(0, (footerH - footH) / 2),
          width: footW,
          height: footH,
        });

        // Yield back to browser so UI progress updates smoothly
        await new Promise((r) => setTimeout(r, 0));
      }

      exportStatusText.textContent = 'جارٍ تجميع ملف PDF النهائي...';
      exportPercentText.textContent = '98%';
      exportProgressFill.style.width = '98%';

      const pdfBytes = await pdfDoc.save();
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);

      const fileSuffix = fromPage === 1 && toPage === TOTAL
        ? 'كامل-52-صفحة'
        : `صفحات-${fromPage}-${toPage}`;
      const a = document.createElement('a');
      a.href = url;
      a.download = `شعلة-القوى-الملخص-الحراق-${fileSuffix}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);

      exportStatusText.textContent = `تم تصدير ملف PDF بنجاح (${targetPages.length} صفحة)!`;
      exportPercentText.textContent = '100%';
      exportProgressFill.style.width = '100%';
      window.__LAST_EXPORT_META__ = {
        pageCount: targetPages.length,
        byteLength: pdfBytes.byteLength,
        sizeMode,
        numberingMode,
      };
    } catch (err) {
      if (err && err.message === '__CANCELLED__') {
        exportProgressBox.hidden = true;
      } else {
        exportErrorBox.textContent = `حدث خطأ أثناء التصدير: ${err?.message || err}`;
        exportErrorBox.hidden = false;
      }
    } finally {
      state.isExporting = false;
      startExportBtn.disabled = false;
      openExportBtn.disabled = false;
    }
  }

  function populatePrintContainer() {
    if (printContainer.childElementCount > 0) return;
    const frag = document.createDocumentFragment();
    const style = exportNumberingSelect.value || 'sequential';
    PAGES.forEach((pg) => {
      const wrap = document.createElement('div');
      wrap.className = 'print-page';
      const img = document.createElement('img');
      img.src = pg.src;
      img.alt = `صفحة ${pg.pageNumber}`;
      const foot = document.createElement('div');
      foot.className = 'print-page-footer';
      foot.textContent = formatFooterText(pg, style);
      wrap.appendChild(img);
      wrap.appendChild(foot);
      frag.appendChild(wrap);
    });
    printContainer.appendChild(frag);
  }

  // Touch Swipe Navigation for Single / Spread Mode
  let touchStartX = null;
  let touchStartY = null;
  bookViewport.addEventListener('touchstart', (e) => {
    if (state.zoom > 1 || e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });

  bookViewport.addEventListener('touchend', (e) => {
    if (touchStartX === null || state.zoom > 1 || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    touchStartX = null;
    touchStartY = null;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      // In RTL Arabic book: swiping right-to-left (dx < 0) goes BACK? Actually flipping page forward feels like dragging left->right or right->left; support intuitive direction:
      if (dx > 0) stepPage(1);
      else stepPage(-1);
    }
  }, { passive: true });

  // Event Bindings
  toggleSidebarBtn.addEventListener('click', () => setSidebarOpen(!state.sidebarOpen));
  closeSidebarBtn.addEventListener('click', () => setSidebarOpen(false));
  tabTocBtn.addEventListener('click', () => setSidebarTab('toc'));
  tabThumbsBtn.addEventListener('click', () => setSidebarTab('thumbs'));

  tocSearchInput.addEventListener('input', (e) => {
    const val = e.target.value;
    renderTocList(val);
    renderSidebarThumbs(val);
  });

  modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => setViewMode(btn.dataset.mode));
  });

  zoomInBtn.addEventListener('click', () => setZoom(state.zoom + 0.2));
  zoomOutBtn.addEventListener('click', () => setZoom(state.zoom - 0.2));
  zoomResetBtn.addEventListener('click', () => setZoom(1));

  bookmarkBtn.addEventListener('click', toggleBookmark);
  themeBtn.addEventListener('click', () => setTheme(state.theme === 'dark' ? 'light' : 'dark'));

  navPrevFloat.addEventListener('click', () => stepPage(-1));
  prevPageBtn.addEventListener('click', () => stepPage(-1));
  navNextFloat.addEventListener('click', () => stepPage(1));
  nextPageBtn.addEventListener('click', () => stepPage(1));
  firstPageBtn.addEventListener('click', () => goToPage(1, true));
  lastPageBtn.addEventListener('click', () => goToPage(TOTAL, true));

  jumpForm.addEventListener('submit', (e) => {
    e.preventDefault();
    goToPage(Number(pageJumpInput.value), true);
  });

  pageJumpInput.addEventListener('change', () => {
    goToPage(Number(pageJumpInput.value), true);
  });

  pageScrubber.addEventListener('input', (e) => {
    const val = clampPage(Number(e.target.value));
    const pg = getPage(val);
    scrubberTooltip.textContent = `صفحة ${val} — ${pg.title}`;
    scrubberTooltip.hidden = false;
    goToPage(val, false);
  });

  pageScrubber.addEventListener('change', () => {
    scrubberTooltip.hidden = true;
  });

  fullscreenBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  // Export Modal Events
  openExportBtn.addEventListener('click', () => {
    exportErrorBox.hidden = true;
    exportCurrentNum.textContent = String(state.currentPage);
    exportDialog.showModal();
  });

  closeExportBtn.addEventListener('click', () => {
    if (state.isExporting) state.exportCancelled = true;
    exportDialog.close();
  });

  cancelExportBtn.addEventListener('click', () => {
    if (state.isExporting) state.exportCancelled = true;
    exportDialog.close();
  });

  document.querySelectorAll('input[name="export-range"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      customRangeInputs.hidden = radio.value !== 'custom' || !radio.checked;
    });
  });

  startExportBtn.addEventListener('click', runPdfExport);

  printFallbackBtn.addEventListener('click', () => {
    printContainer.innerHTML = '';
    populatePrintContainer();
    exportDialog.close();
    window.print();
  });

  window.addEventListener('beforeprint', populatePrintContainer);

  helpBtn.addEventListener('click', () => helpDialog.showModal());
  closeHelpBtn.addEventListener('click', () => helpDialog.close());

  // Light-dismiss dialogs when clicking backdrop
  [exportDialog, helpDialog].forEach((dlg) => {
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) {
        if (dlg === exportDialog && state.isExporting) state.exportCancelled = true;
        dlg.close();
      }
    });
  });

  // Keyboard Navigation
  document.addEventListener('keydown', (e) => {
    if (exportDialog.open || helpDialog.open) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    if (e.key === 'ArrowLeft' || (e.key === ' ' && state.viewMode !== 'vertical')) {
      e.preventDefault();
      stepPage(1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepPage(-1);
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      stepPage(1);
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      stepPage(-1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      goToPage(1, true);
    } else if (e.key === 'End') {
      e.preventDefault();
      goToPage(TOTAL, true);
    } else if (e.key === '+' || e.key === '=') {
      setZoom(state.zoom + 0.2);
    } else if (e.key === '-') {
      setZoom(state.zoom - 0.2);
    } else if (e.key === '0') {
      setZoom(1);
    } else if (e.key === '1') {
      setViewMode('single');
    } else if (e.key === '2') {
      setViewMode('spread');
    } else if (e.key === '3') {
      setViewMode('vertical');
    } else if (e.key === '4') {
      setViewMode('grid');
    } else if (e.key === 'i' || e.key === 'I' || e.key === 'ه') {
      setSidebarOpen(!state.sidebarOpen);
    } else if (e.key === 'b' || e.key === 'B' || e.key === 'لا') {
      toggleBookmark();
    } else if (e.key === 'd' || e.key === 'D' || e.key === 'ي') {
      setTheme(state.theme === 'dark' ? 'light' : 'dark');
    } else if (e.key === 'f' || e.key === 'F' || e.key === 'ب') {
      fullscreenBtn.click();
    } else if (e.key === '?') {
      helpDialog.showModal();
    }
  });

  // Expose tiny read-only diagnostics hook for automated verification
  window.__BOOK_APP_API__ = {
    goToPage,
    setViewMode,
    getState: () => ({ ...state, totalPages: TOTAL }),
  };

  // Initialize App
  setTheme(state.theme);
  setSidebarOpen(state.sidebarOpen);
  buildSidebar();
  setViewMode(state.viewMode);
})();

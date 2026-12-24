/* Progressive enhancement. Research, people, and papers are in static HTML. */
(() => {
  'use strict';
  const root = document.documentElement;
  const toggle = document.querySelector('#menu-toggle');
  const nav = document.querySelector('#site-nav');
  const mobile = window.matchMedia('(max-width: 949px)');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const behind = [...document.querySelectorAll('.skip-link, main, .site-footer')];
  // a fragment that cannot be decoded names nothing
  const named = hash => { try { return document.getElementById(decodeURIComponent(hash.slice(1))); } catch (error) { return null; } };
  const setMenu = open => {
    nav.classList.toggle('is-open', open);
    root.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    for (const part of behind) part.inert = open;   // the page behind an open menu takes no focus
  };
  const closeMenu = (restoreFocus = false) => {
    setMenu(false);
    if (restoreFocus) toggle.focus();
  };
  const syncMenu = () => {
    toggle.hidden = !mobile.matches;
    closeMenu();
  };
  if (toggle && nav) {
    root.classList.add('js');
    syncMenu();
    mobile.addEventListener('change', syncMenu);
    toggle.addEventListener('click', () => {
      setMenu(toggle.getAttribute('aria-expanded') !== 'true');
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') closeMenu(true);
    });
    nav.addEventListener('click', event => {
      if (event.target.closest('a')) closeMenu();
    });
  }
  const filters = document.querySelector('.filters');
  const year = document.querySelector('#filter-year');
  const topic = document.querySelector('#filter-topic');
  const count = document.querySelector('#filter-count');
  const empty = document.querySelector('#no-results');
  const reset = document.querySelector('#reset-filters');
  if (filters && year && topic && count && empty && reset) {
    const papers = [...document.querySelectorAll('#publication-list .paper-row')];
    const applyFilters = () => {
      let visible = 0;
      for (const paper of papers) {
        const show = (year.value === 'all' || paper.dataset.year === year.value)
          && (topic.value === 'all' || paper.dataset.topics.split(' ').includes(topic.value));
        paper.hidden = !show;
        if (show) visible += 1;
      }
      count.textContent = `${visible} ${visible === 1 && count.dataset.one ? count.dataset.one : count.dataset.label}`;
      empty.hidden = visible !== 0;
    };
    year.addEventListener('change', applyFilters);
    topic.addEventListener('change', applyFilters);
    reset.addEventListener('click', () => {
      year.value = 'all';
      topic.value = 'all';
      applyFilters();
    });
    // Direct paper links must remain visible after navigating within this page, including a second
    // activation of the same link, which changes nothing in the address and fires no hashchange.
    const uncover = hash => {
      const target = named(hash);
      if (!target?.classList.contains('paper-row') || !target.hidden) return null;
      year.value = 'all'; topic.value = 'all'; applyFilters();
      return target;
    };
    window.addEventListener('hashchange', () => uncover(location.hash)?.scrollIntoView());
    document.addEventListener('click', event => {
      // only a plain activation in this tab; a modified click opens elsewhere and must leave the filters alone
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest('a[href^="#paper-"]');
      if (link) uncover(link.hash);
    });
    filters.hidden = false;
    applyFilters();
  }
  document.querySelectorAll('.language-nav a').forEach(link => {
    link.addEventListener('click', () => { link.hash = location.hash; });
  });
  // Keep links to individual people working after their cards move to Alumni.
  const alumniLink = document.querySelector('a[data-alumni]');
  if (alumniLink) {
    const former = new Set(alumniLink.dataset.alumni.split(' '));
    const followFormerMember = () => {
      const match = /^#person-(member-\d+)$/.exec(location.hash);
      if (match && former.has(match[1])) location.replace(alumniLink.href + location.hash);
    };
    followFormerMember();
    window.addEventListener('hashchange', followFormerMember);
  }

  // Preserve old single-page bookmarks while giving every section its own URL.
  const legacy = {research:'research.html', publications:'publications.html',
    'recent-publications':'publications.html', covers:'publications.html#covers',
    people:'people.html', alumni:'alumni.html', 'pi-profile':'people.html#pi', 'admin-contact':'people.html#admin',
    'recent-publications-title':'publications.html', 'recent-publication-list':'publications.html',
    join:'join.html', contact:'collaborate.html', collaboration:'collaborate.html'};
  if (document.body.dataset.page === 'index' && Object.hasOwn(legacy, location.hash.slice(1))) {
    location.replace(legacy[location.hash.slice(1)]);
  }

  /* ---- design layer: nothing below is needed to read or reach any content ---- */
  // The running head notes when the page has left the top.
  let ticking = false;
  const onScroll = () => { ticking = false; document.body.classList.toggle('scrolled', window.scrollY > 24); };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  // The cover leans toward the pointer and the light slides across it, like a magazine tilted in the hand.
  // Only with a mouse on a wide screen and never when motion is reduced; without it the cover rests at its set angle.
  const sheet = document.querySelector('.cover-sheet');
  if (sheet) {
    const stage = sheet.closest('.opening') || sheet;
    const fine = window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 900px)');
    let frame = 0;
    const rest = () => { cancelAnimationFrame(frame); for (const name of ['--ry', '--rx', '--sheen']) sheet.style.removeProperty(name); };
    stage.addEventListener('pointermove', event => {
      if (calm.matches || !fine.matches) return;
      const box = sheet.getBoundingClientRect();
      const x = Math.max(-1, Math.min(1, (event.clientX - (box.left + box.width / 2)) / (window.innerWidth / 2)));
      const y = Math.max(-1, Math.min(1, (event.clientY - (box.top + box.height / 2)) / (window.innerHeight / 2)));
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        sheet.style.setProperty('--ry', `${(x * 7).toFixed(2)}deg`);
        sheet.style.setProperty('--rx', `${(-y * 4).toFixed(2)}deg`);
        sheet.style.setProperty('--sheen', `${(50 - x * 85).toFixed(1)}%`);
      });
    });
    stage.addEventListener('pointerleave', rest);
    calm.addEventListener('change', rest);
    fine.addEventListener('change', rest);
  }

  // Sections cross into view once. Content above the fold and anchor targets are never held back.
  if ('IntersectionObserver' in window && !calm.matches) {
    const selector = '.heading, .theme-card, .story, .recent .paper-row, .news-short article, .member, .cover, .observed, .pi-card, .admin-card, .chamber-number, .chamber-title, .chamber-copy, .callout, .join-ways, .news-archive article, .profile-section';
    const target = location.hash ? named(location.hash) : null;
    const watcher = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add('in'); watcher.unobserve(entry.target); }
    }, { rootMargin: '0px 0px -7% 0px' });
    document.querySelectorAll(selector).forEach(element => {
      if (element.getBoundingClientRect().top < window.innerHeight * .92) return;
      if (target && (element === target || element.contains(target) || target.contains(element))) return;
      const order = [...element.parentElement.children].indexOf(element);
      element.style.setProperty('--d', `${Math.min(order % 4, 3) * 0.07}s`);
      element.classList.add('rv');
      watcher.observe(element);
    });
    window.addEventListener('hashchange', () => document.querySelectorAll('.rv:not(.in)').forEach(element => {
      if (element.getBoundingClientRect().top < window.innerHeight) element.classList.add('in');
    }));
  }

  // Publication index: name the paper under the pointer or the keyboard focus. The 26 lines are one tab stop;
  // arrow keys, Home and End move along them (without this script every line stays in the tab order).
  const readout = document.querySelector('.spectrum-readout');
  if (readout) {
    const strip = document.querySelector('.spectrum ol');
    const lines = [...strip.querySelectorAll('a')];
    const show = event => {
      const line = event.target.closest('a');
      if (line) { readout.hidden = false; readout.textContent = line.title; }
    };
    // Layout shifts under a stationary pointer must not overwrite keyboard focus.
    strip.addEventListener('pointermove', show);
    strip.addEventListener('focusin', show);
    lines.forEach((line, index) => { line.tabIndex = index === lines.length - 1 ? 0 : -1; });
    strip.addEventListener('keydown', event => {
      const at = lines.indexOf(document.activeElement);
      const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: lines.length - 1 }[event.key];
      if (at < 0 || to === undefined || !lines[to]) return;
      event.preventDefault();
      lines[at].tabIndex = -1; lines[to].tabIndex = 0; lines[to].focus();
    });
  }

  // Recordings: quiet play/pause and full-screen controls, placed in the caption so nothing covers the picture or
  // its scale bar. They start only while on screen, never when motion is reduced, and never again after the
  // visitor has paused them. Without this script the native controls remain.
  const films = [...document.querySelectorAll('.observed video')];
  const thrifty = Boolean(navigator.connection && navigator.connection.saveData);   // a visitor saving data starts recordings by hand
  const onScreen = new WeakSet();
  for (const film of films) {
    const figure = film.closest('figure');
    const name = film.getAttribute('aria-label');
    const make = () => { const b = document.createElement('button'); b.type = 'button'; b.className = 'film-toggle'; return b; };
    const button = make(), larger = make();
    const sync = () => {
      const label = film.paused ? figure.dataset.play : figure.dataset.pause;
      button.textContent = label;
      button.setAttribute('aria-label', `${label}: ${name}`);
    };
    button.addEventListener('click', () => {
      if (film.paused) { delete film.dataset.held; film.play().catch(() => {}); }
      else { film.dataset.held = '1'; film.pause(); }
    });
    const canEnlarge = film.requestFullscreen || film.webkitRequestFullscreen || film.webkitEnterFullscreen;
    larger.textContent = figure.dataset.full;
    larger.setAttribute('aria-label', `${figure.dataset.full}: ${name}`);
    larger.addEventListener('click', () => {
      const enter = film.requestFullscreen || film.webkitRequestFullscreen;
      if (enter) Promise.resolve(enter.call(film)).catch(() => {});
      else if (film.webkitEnterFullscreen) film.webkitEnterFullscreen();   // iPhone
    });
    film.addEventListener('play', sync); film.addEventListener('pause', sync);
    const controls = document.createElement('div'); controls.className = 'film-controls';
    controls.append(button);
    if (canEnlarge) controls.append(larger);   // offered only where the browser can show a recording full screen
    film.removeAttribute('controls'); figure.querySelector('figcaption').append(controls); sync();
  }
  // at full size the browser's own controls return, so the visitor can scrub and read the scale bar
  for (const type of ['fullscreenchange', 'webkitfullscreenchange']) {
    document.addEventListener(type, () => {
      const full = document.fullscreenElement || document.webkitFullscreenElement;
      films.forEach(film => { film.controls = full === film; });
    });
  }
  if (films.length && 'IntersectionObserver' in window) {
    const stage = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          onScreen.add(entry.target);
          if (!entry.target.dataset.held && !calm.matches && !thrifty) entry.target.play().catch(() => {});
        } else { onScreen.delete(entry.target); entry.target.pause(); }
      }
    }, { threshold: .45 });
    films.forEach(film => stage.observe(film));
  }
  // Reduced motion switched on while the page is open: stop the recordings, show everything.
  // Switched off again: recordings on screen resume unless the visitor paused them.
  calm.addEventListener('change', () => {
    if (calm.matches) {
      films.forEach(film => film.pause());
      document.querySelectorAll('.rv').forEach(element => element.classList.add('in'));
    } else films.forEach(film => { if (onScreen.has(film) && !film.dataset.held && !thrifty) film.play().catch(() => {}); });
  });

  // Preserve the existing production analytics property without tracking local QA.
  if (location.hostname === 'jojolee0731.github.io' && location.pathname.startsWith('/tian-lab-site/')) {
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    const tag = document.createElement('script');
    tag.async = true;
    tag.src = 'https://www.googletagmanager.com/gtag/js?id=G-5JWWDPMBZ6';
    document.head.appendChild(tag);
    gtag('js', new Date());
    gtag('config', 'G-5JWWDPMBZ6');
  }
})();

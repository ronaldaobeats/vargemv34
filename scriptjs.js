(function () {
  'use strict';

  /* ─── FIX 2: modo debug centralizado (remove log em produção) ─── */
  const DEBUG = false;
  const log = (...args) => { if (DEBUG) console.log(...args); };

  /* ───────── Configuração ───────── */
  /* ─── FIX 1: METHOD_LABEL declarado ─── */
  /* ─── FIX 9: cfg.warnAt removido (código morto) ─── */
  const METHOD_LABEL = 'Clever';

  const cfg = {
    ratio: 16,
    ideal: 25,
    min: 18,
    max: 32,
    temp: '90 → 94°C',
    grind: 'Grossa',
    ratioLbl: '1 : 16',
    bloomMult: 2.0,
    times:  [0, 30, 60, 75, 150],
    starts: [0,  0, 30, 60,  75],
    firstTimed: 1,
    labels: [
      'Preparo',
      'Pré-infusão',
      'Despejo principal',
      'Turbulência',
      'Liberar o êmbolo'
    ]
  };

  const WA    = '554187627267';
  const $     = id => document.getElementById(id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ───────── Storage ───────── */
  const STORE = {
    k: 'lucca_clever:',
    get(key) {
      try { return JSON.parse(localStorage.getItem(this.k + key)); }
      catch { return null; }
    },
    set(key, val) {
      try { localStorage.setItem(this.k + key, JSON.stringify(val)); }
      catch {}
    }
  };

  /* ───────── Toast ───────── */
  let toastT;
  function toast(msg) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), 4200);
  }

  /* ───────── Áudio ───────── */
  let soundOn  = STORE.get('sound') ?? true;
  let audioCtx = null;

  function ensureAudio() {
    if (!audioCtx) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
      catch {}
    }
    if (audioCtx?.state === 'suspended') audioCtx.resume();
  }

  function chime(big = false) {
    if (!soundOn || !audioCtx) return;
    const now   = audioCtx.currentTime;
    const notes = big ? [523.25, 659.25, 783.99] : [659.25];
    notes.forEach((f, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type            = 'sine';
      o.frequency.value = f;
      o.connect(g);
      g.connect(audioCtx.destination);
      const t0 = now + i * 0.14;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.16, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
      o.start(t0);
      o.stop(t0 + 0.55);
    });
  }

  window.toggleSound = function () {
    soundOn = !soundOn;
    STORE.set('sound', soundOn);
    const btn = $('soundBtn');
    if (btn) btn.classList.toggle('is-muted', !soundOn);
    toast(soundOn ? 'Som dos avisos ativado' : 'Som dos avisos desativado');

    /* ─── FIX 5: garante AudioContext antes de tocar ─── */
    if (soundOn) {
      ensureAudio();
      chime(false);
    }
  };

  /* ───────── Wake Lock ───────── */
  let wakeLock = null;

  async function reqWake() {
    try {
      if ('wakeLock' in navigator)
        wakeLock = await navigator.wakeLock.request('screen');
    } catch {}
  }

  function relWake() {
    try { if (wakeLock) wakeLock.release(); }
    catch {}
    finally { wakeLock = null; }
  }

  /* ─── FIX 4: restaura Wake Lock ao voltar para a aba ─── */
  document.addEventListener('visibilitychange', () => {
    if (running && document.visibilityState === 'visible') {
      reqWake();
    }
  });

  /* ───────── Dose & Slider ───────── */
  let slider;

  function render() {
    if (!slider) return;
    const c     = +slider.value;
    const w     = Math.round(c * cfg.ratio);
    const bloom = Math.round(c * cfg.bloomMult);
    const main  = w - bloom;

    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };

    set('pCoffee', c + 'g');
    set('pWater',  w + 'g');
    set('doseN',   c);
    set('doseW',   w);
    set('w0',      bloom);
    set('w1',      main);
    set('w2',      w);

    const bloomPct = w ? (bloom / w * 100) : 0;
    const fB = $('fBloom'), fM = $('fMain');
    if (fB) fB.style.width = bloomPct + '%';
    if (fM) {
      fM.style.left  = bloomPct + '%';
      fM.style.width = (100 - bloomPct) + '%';
    }

    document.querySelectorAll('.t-coffee').forEach(el => el.textContent = c     + 'g');
    document.querySelectorAll('.t-bloom') .forEach(el => el.textContent = bloom + 'g');
    document.querySelectorAll('.t-main')  .forEach(el => el.textContent = main  + 'g');
    document.querySelectorAll('.t-total') .forEach(el => el.textContent = w     + 'g');

    const isIdeal = c === cfg.ideal;
    const doseN   = $('doseN');
    if (doseN)  doseN.classList.toggle('is-ideal', isIdeal);
    if (slider) slider.classList.toggle('ideal-pos', isIdeal);

    const idealTag = $('idealTag');
    if (idealTag) idealTag.classList.toggle('on', isIdeal);

    const cur  = $('calibCursor');
    const zone = $('calibZone');
    if (cur) {
      const pos = c <= cfg.ideal
        ? 8  + (c - cfg.min)   / (cfg.ideal - cfg.min)   * 27
        : 35 + (c - cfg.ideal) / (cfg.max   - cfg.ideal) * 55;
      cur.style.left = clamp(pos, 2, 96) + '%';
    }
    if (zone) {
      zone.classList.remove('under', 'ideal', 'over');
      if (c === cfg.ideal) {
        zone.classList.add('ideal');
        zone.textContent = 'No ponto · 1:16 equilibrado';
      } else if (c < cfg.ideal) {
        zone.classList.add('under');
        zone.textContent = 'Mais leve · acidez e clareza';
      } else {
        zone.classList.add('over');
        zone.textContent = 'Mais intenso · corpo e doçura';
      }
    }
    positionIdealMark();
  }

  function positionIdealMark() {
    const iMark = $('iMark');
    if (!iMark || !slider) return;
    const w = slider.offsetWidth;
    if (!w) return;
    const pct   = (cfg.ideal - cfg.min) / (cfg.max - cfg.min);
    const thumb = 24;
    iMark.style.left = (pct * (w - thumb) + thumb / 2) + 'px';
  }

  function saveDose() {
    if (!slider) return;
    const c  = +slider.value;
    STORE.set('dose', c);
    const ld = $('lastDose');
    if (ld) {
      const v = ld.querySelector('.ld-val');
      if (v) v.textContent = c + 'g · ' + Math.round(c * cfg.ratio) + 'g de água';
      ld.classList.add('on');
    }
  }

  /* ───────── Steps ───────── */
  let steps      = [];
  let activeStep = 0;

  window.goStep = function (n, fromTimer = false) {
    n          = clamp(n, 0, steps.length - 1);
    activeStep = n;
    log('➡️ Step:', n, cfg.labels[n]);

    steps.forEach((s, i) => {
      s.classList.toggle('active', i === n);
      s.classList.toggle('done',   i < n);
      const fill = s.querySelector('.step-prog-fill');
      if (fill) fill.style.width = (i < n) ? '100%' : '0%';
    });

    const lbl = $('timerLabel');
    if (lbl) lbl.textContent = cfg.labels[n] || '';

    if (fromTimer && steps[n]) {
      steps[n].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  /* ───────── Timer ───────── */
  let timerInt = null, sec = 0, running = false;

  function updateClock() {
    const c = $('clock');
    if (!c) return;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    c.textContent = `${m}:${String(s).padStart(2, '0')}`;
  }

  function setPlay() {
    const b = $('tPlay');
    if (b) {
      b.textContent = running ? '⏸' : '▶';
      b.classList.toggle('active', running);
    }
  }

  window.toggleTimer = function () {
    running ? pauseTimer() : startTimer();
  };

  function startTimer() {
    log('⏱️ Timer iniciado');
    running = true;
    setPlay();
    ensureAudio();
    reqWake();
    saveDose();
    if (activeStep < cfg.firstTimed) window.goStep(cfg.firstTimed, true);
    clearInterval(timerInt);
    timerInt = setInterval(tick, 1000);
  }

  function pauseTimer() {
    log('⏸️ Timer pausado');
    running = false;
    setPlay();
    clearInterval(timerInt);
    timerInt = null;
    relWake();
  }

  window.resetTimer = function () {
    log('🔄 Timer resetado');
    pauseTimer();
    sec = 0;
    updateClock();
    const c = $('clock');
    if (c) c.classList.remove('warn');
    steps.forEach(s => {
      const f = s.querySelector('.step-prog-fill');
      if (f) f.style.width = '0%';
    });
    window.goStep(0);
  };

  function tick() {
    sec++;
    updateClock();

    /* ─── FIX 8: while garante que steps não sejam saltados ─── */
    while (
      activeStep < cfg.times.length - 1 &&
      sec >= cfg.times[activeStep]
    ) {
      const i  = activeStep;
      const f  = steps[i]?.querySelector('.step-prog-fill');
      if (f) f.style.width = '100%';

      window.goStep(i + 1, true);
      if (i >= 1) chime(false);
    }

    /* Preenche a barra do step atual */
    const i  = activeStep;
    const st = cfg.starts[i] ?? 0;
    const en = cfg.times[i]  ?? 0;
    const f  = steps[i]?.querySelector('.step-prog-fill');
    if (f && en > st) {
      f.style.width = clamp((sec - st) / (en - st) * 100, 0, 100) + '%';
    }

    /* Aviso de fim */
    const last    = cfg.times[cfg.times.length - 1];
    const clockEl = $('clock');
    if (clockEl && sec >= last - 15) clockEl.classList.add('warn');

    /* Timer encerrado */
    if (sec >= last) {
      pauseTimer();
      if (clockEl) clockEl.classList.add('warn');
      chime(true);
      toast('Pronto! Sua xícara está finalizada');
    }
  }

  /* ───────── Focus Mode ───────── */
  window.toggleFocus = function () {
    document.body.classList.toggle('focus-mode');
    const isFocus = document.body.classList.contains('focus-mode');
    if (isFocus) {
      const receita = $('receita');
      if (receita) receita.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    toast(isFocus ? 'Modo timer ativado' : 'Modo timer desativado');
  };

  /* ───────── Feedback WhatsApp ───────── */
  function initFeedback() {
    document.querySelectorAll('.fb-opt').forEach(btn => {
      btn.addEventListener('click', () => {
        const base   = btn.getAttribute('data-msg') || '';
        const c      = slider ? +slider.value : cfg.ideal;
        const w      = Math.round(c * cfg.ratio);

        /* ─── FIX 1: METHOD_LABEL agora existe ─── */
        const detail = ` (Método ${METHOD_LABEL}, ${c}g de café para ${w}g de água, ${cfg.temp})`;
        window.open(
          `https://wa.me/${WA}?text=${encodeURIComponent(base + detail)}`,
          '_blank', 'noopener'
        );
      });
    });
  }

  /* ───────── Temperaturas ───────── */
  function initTempJourney() {
    const items  = document.querySelectorAll('.temp-item');
    const detail = $('tempDetail');
    if (!detail) return;

    let open = -1;

    items.forEach((item, i) => {
      item.addEventListener('click', () => {
        const idx = parseInt(item.dataset.idx);

        if (open === idx) {
          detail.classList.remove('on');
          item.classList.remove('active');
          open = -1;
          return;
        }

        items.forEach(it => it.classList.remove('active'));
        item.classList.add('active');

        /* ─── FIX 3: filter(Boolean) evita <span> vazio ─── */
        const notes = (item.dataset.notes || '')
          .split(' · ')
          .filter(Boolean)
          .map(n => `<span class="temp-note">${n}</span>`)
          .join('');

        detail.innerHTML = `
          <div class="temp-detail-deg">${item.dataset.deg   || ''}</div>
          <div class="temp-detail-title">${item.dataset.title || ''}</div>
          <div class="temp-detail-text">${item.dataset.text  || ''}</div>
          <div class="temp-detail-notes">${notes}</div>
        `;
        detail.classList.add('on');
        open = idx;
      });
    });
  }

  /* ───────── Reveals ───────── */
  function initReveals() {
    const reduceMotion    = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const supportsScrollDriven = CSS.supports('animation-timeline: view()');

    if (supportsScrollDriven && !reduceMotion) return; // CSS cuida sozinho

    const reveals = document.querySelectorAll('.reveal');

    /* ─── FIX 7: disconnect quando todos revelados ─── */
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in');
        observer.unobserve(entry.target);

        if (document.querySelectorAll('.reveal:not(.in)').length === 0) {
          observer.disconnect();
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });

    reveals.forEach(el => {
      if (el.getBoundingClientRect().top < window.innerHeight * 0.9) {
        el.classList.add('in');
      } else {
        observer.observe(el);
      }
    });
  }

  /* ───────── Scroll Handler ───────── */
  let ticking = false;

  function onScroll() {
    if (ticking) return;
    ticking = true;

    requestAnimationFrame(() => {
      const y    = window.scrollY;
      const docH = document.documentElement.scrollHeight - window.innerHeight;
      const vh   = window.innerHeight;

      const nav     = $('nav');
      const progress = $('progress');
      const hero    = $('hero');
      const heroBg  = document.querySelector('.hero-bg');
      const fab     = $('fab');

      if (nav)      nav.classList.toggle('scrolled', y > 60);
      if (progress) progress.style.width = (docH > 0 ? (y / docH * 100) : 0) + '%';

      if (hero) {
        const shrink = Math.min(1, y / (vh * 0.7));
        hero.style.setProperty('--hero-progress', shrink.toFixed(4));
        /* ─── FIX 2: log de scroll removido (estava em todo frame) ─── */
      }

      if (heroBg && y < vh * 1.3) {
        heroBg.style.transform = `translate3d(0,${y * 0.18}px,0)`;
      }

      if (fab) fab.classList.toggle('on', y > vh * 0.85);

      ticking = false;
    });
  }

  /* ───────── Keyboard ───────── */
  document.addEventListener('keydown', e => {
    if (['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return;
    if (e.code === 'Space')          { e.preventDefault(); window.toggleTimer(); }
    else if (e.key.toLowerCase() === 'r') window.resetTimer();
    else if (e.key.toLowerCase() === 'f') window.toggleFocus();
    else if (e.key.toLowerCase() === 'm') window.toggleSound();
  });

  /* ───────── Init ───────── */
  function init() {
    slider = $('slider');

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const hero = $('hero');
        if (hero) hero.classList.add('loaded');
      });
    });

    if (slider) {
      slider.min  = cfg.min;
      slider.max  = cfg.max;
      slider.step = 1;
      const saved = STORE.get('dose');
      slider.value = (saved != null && saved >= cfg.min && saved <= cfg.max)
        ? saved
        : cfg.ideal;
      slider.addEventListener('input',  render);
      slider.addEventListener('change', saveDose);
    }

    const sMin = $('sMin'), sMax = $('sMax');
    if (sMin) sMin.textContent = cfg.min + 'g';
    if (sMax) sMax.textContent = cfg.max + 'g';

    const rp = $('ratioPill');
    if (rp) rp.textContent = cfg.ratioLbl;

    const soundBtn = $('soundBtn');
    if (soundBtn) soundBtn.classList.toggle('is-muted', !soundOn);

    steps = Array.from(document.querySelectorAll('#stepsClever .step'));

    initFeedback();
    initTempJourney();
    initReveals();
    render();

    if (STORE.get('dose') != null) saveDose();

    updateClock();
    setPlay();

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', () => { positionIdealMark(); onScroll(); }, { passive: true });
    window.addEventListener('load',   () => { positionIdealMark(); onScroll(); });

    requestAnimationFrame(() => { requestAnimationFrame(onScroll); });
    onScroll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
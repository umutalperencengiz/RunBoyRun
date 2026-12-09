/* Run Boy Run — page behaviour.
   Game boot, overlay, audio, touch controls, source viewer and gallery. */
(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const pad = (value, length = 2) => String(value).padStart(length, '0');

  /* --------------------------------------------------------------- audio */

  class Soundscape {
    constructor() {
      this.enabled = true;
      this.ctx = null;
      this.master = null;
      this.ambientGain = null;
      this.started = false;
      this.music = null;
    }

    attachMusic(src) {
      if (this.music) return;
      try {
        const audio = new Audio(src);
        audio.loop = true;
        audio.preload = 'metadata';
        audio.volume = 0.5;
        audio.addEventListener('error', () => {
          this.music = null;
        }, { once: true });
        this.music = audio;
      } catch (error) {
        this.music = null;
      }
    }

    playMusic(restart = false) {
      if (!this.music || !this.enabled) return;
      if (restart) {
        try {
          this.music.currentTime = 0;
        } catch (error) {
          /* metadata not ready yet */
        }
      }
      const playback = this.music.play();
      if (playback && typeof playback.catch === 'function') playback.catch(() => {});
    }

    pauseMusic() {
      if (this.music && !this.music.paused) this.music.pause();
    }

    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      try {
        this.ctx = new Context();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.enabled ? 0.8 : 0;
        this.master.connect(this.ctx.destination);
        this.buildAmbient();
      } catch (error) {
        this.ctx = null;
      }
    }

    buildAmbient() {
      const ctx = this.ctx;
      if (!ctx) return;
      const seconds = 4;
      const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let index = 0; index < data.length; index += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[index] = last * 3.2;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.value = 420;
      noiseFilter.Q.value = 0.7;
      const noiseGain = ctx.createGain();
      noiseGain.gain.value = 0.05;
      noise.connect(noiseFilter).connect(noiseGain);

      const droneGain = ctx.createGain();
      droneGain.gain.value = 0.018;
      const droneA = ctx.createOscillator();
      droneA.type = 'sine';
      droneA.frequency.value = 55;
      const droneB = ctx.createOscillator();
      droneB.type = 'sine';
      droneB.frequency.value = 82.5;
      droneB.detune.value = 4;
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.08;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.009;
      lfo.connect(lfoGain).connect(droneGain.gain);
      droneA.connect(droneGain);
      droneB.connect(droneGain);

      this.ambientGain = ctx.createGain();
      this.ambientGain.gain.value = 0;
      noiseGain.connect(this.ambientGain);
      droneGain.connect(this.ambientGain);
      this.ambientGain.connect(this.master);

      noise.start();
      droneA.start();
      droneB.start();
      lfo.start();
    }

    startAmbient() {
      if (!this.enabled) return;
      this.ensure();
      if (!this.ctx || !this.ambientGain) return;
      this.started = true;
      const now = this.ctx.currentTime;
      this.ambientGain.gain.cancelScheduledValues(now);
      this.ambientGain.gain.setValueAtTime(this.ambientGain.gain.value, now);
      this.ambientGain.gain.linearRampToValueAtTime(0.16, now + 2.2);
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
      if (this.music && !this.enabled) this.music.pause();
      if (!this.ctx) {
        if (this.enabled) this.startAmbient();
        return;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const now = this.ctx.currentTime;
      const target = this.enabled ? 0.8 : 0;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(this.master.gain.value, now);
      this.master.gain.linearRampToValueAtTime(target, now + 0.18);
      if (this.enabled) this.startAmbient();
    }

    noiseBurst(duration, gain, from, to, type = 'bandpass') {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const length = Math.ceil(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let index = 0; index < length; index += 1) {
        data[index] = (Math.random() * 2 - 1) * (1 - index / length);
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.setValueAtTime(from, now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, to), now + duration);
      const amp = ctx.createGain();
      amp.gain.setValueAtTime(gain, now);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      source.connect(filter).connect(amp).connect(this.master);
      source.start(now);
      source.stop(now + duration);
    }

    tone(freq, endFreq, duration, gain, type = 'sine') {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      const amp = ctx.createGain();
      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.exponentialRampToValueAtTime(gain, now + 0.012);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(amp).connect(this.master);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    event(type) {
      if (!this.enabled) return;
      this.ensure();
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') this.ctx.resume();
      switch (type) {
        case 'start':
          this.noiseBurst(0.7, 0.045, 260, 900);
          this.tone(55, 42, 0.9, 0.04);
          break;
        case 'fire':
          this.noiseBurst(0.18, 0.05, 1700, 380);
          this.tone(240, 110, 0.16, 0.025, 'triangle');
          break;
        case 'kill':
          this.tone(130, 48, 0.26, 0.07, 'triangle');
          this.tone(880, 440, 0.16, 0.035, 'square');
          break;
        case 'clang':
          this.tone(1480, 980, 0.24, 0.045, 'triangle');
          this.tone(2210, 1600, 0.18, 0.026, 'sine');
          break;
        case 'death':
          this.tone(92, 34, 1.1, 0.1, 'sawtooth');
          this.noiseBurst(0.55, 0.12, 480, 80);
          break;
        case 'tier':
          this.tone(220, 220, 0.2, 0.04, 'sine');
          window.setTimeout(() => this.tone(330, 330, 0.35, 0.035, 'sine'), 150);
          break;
        default:
          break;
      }
    }
  }

  /* --------------------------------------------------------------- page */

  const state = {
    game: null,
    sound: new Soundscape(),
    overlay: 'loading',
    gameOver: null,
    sourceFile: 'main.py',
    sourceCode: '',
    toastTimer: 0,
    tierTimer: 0,
  };

  const el = {
    stage: $('[data-stage]'),
    canvas: $('[data-canvas]'),
    loading: $('[data-loading]'),
    overlay: $('[data-overlay]'),
    overlayKicker: $('[data-overlay-kicker]'),
    overlayTitle: $('[data-overlay-title]'),
    overlayCopy: $('[data-overlay-copy]'),
    overlayStats: $('[data-overlay-stats]'),
    overlayAction: $('[data-overlay-action]'),
    overlayHint: $('[data-overlay-hint]'),
    score: $('[data-score]'),
    best: $('[data-best]'),
    tier: $('[data-tier]'),
    time: $('[data-time]'),
    toast: $('[data-toast]'),
    pause: $('[data-pause]'),
    mute: $('[data-mute]'),
    fullscreen: $('[data-fullscreen]'),
    menu: $('[data-menu]'),
    nav: $('#site-nav'),
    head: $('[data-head]'),
    code: $('[data-code]'),
    codeName: $('[data-code-name]'),
    codeMeta: $('[data-code-meta]'),
    codeTabs: $('[data-code-tabs]'),
    copyCode: $('[data-copy-code]'),
    copyClone: $('[data-copy-clone]'),
    toastMessage: $('[data-toast-message]'),
    lightbox: $('[data-lightbox-modal]'),
    lightboxImg: $('[data-lightbox-img]'),
    lightboxCaption: $('[data-lightbox-caption]'),
    lightboxClose: $('[data-lightbox-close]'),
    lightboxPrev: $('[data-lightbox-prev]'),
    lightboxNext: $('[data-lightbox-next]'),
    joystick: $('[data-joystick]'),
    knob: $('[data-knob]'),
    cast: $('[data-cast]'),
  };

  function formatScore(value) {
    return String(Math.max(0, value || 0)).padStart(6, '0');
  }

  function roman(value) {
    const numerals = [
      [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
      [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
    ];
    let number = Math.max(1, Math.min(99, Math.floor(value || 1)));
    let out = '';
    for (const [amount, numeral] of numerals) {
      while (number >= amount) {
        out += numeral;
        number -= amount;
      }
    }
    return out;
  }

  function formatTime(seconds) {
    const total = Math.max(0, Math.floor(seconds || 0));
    return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
  }

  function showToast(message) {
    if (!el.toastMessage) return;
    window.clearTimeout(state.toastTimer);
    el.toastMessage.textContent = message;
    el.toastMessage.classList.add('is-on');
    state.toastTimer = window.setTimeout(() => {
      el.toastMessage.classList.remove('is-on');
    }, 2100);
  }

  async function copyText(text, successMessage) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.top = '-1000px';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      showToast(successMessage);
    } catch (error) {
      showToast('Copy failed — select the text manually.');
    }
  }

  /* --------------------------------------------------------- game overlay */

  function setOverlay(stateName, extra = {}) {
    if (!el.overlay) return;
    el.stage.dataset.state = stateName;
    el.overlay.classList.toggle('is-paused', stateName === 'paused');

    if (stateName === 'playing' || stateName === 'dying') {
      el.overlay.hidden = true;
      return;
    }

    el.overlay.hidden = false;
    el.overlayStats.hidden = true;
    el.overlayStats.replaceChildren();

    if (stateName === 'idle') {
      el.overlayKicker.textContent = 'Chapter 01 · The tree line';
      el.overlayTitle.textContent = 'Enter the forest';
      el.overlayCopy.textContent = 'Keep moving. Line up your fire. One touch ends the run.';
      el.overlayAction.innerHTML = 'Start the run <span aria-hidden="true">→</span>';
      el.overlayHint.innerHTML = '<span class="key">Enter</span> to start · <span class="key">Space</span> to cast';
    } else if (stateName === 'paused') {
      el.overlayKicker.textContent = 'Run on hold';
      el.overlayTitle.textContent = 'Catch your breath';
      el.overlayCopy.textContent = 'The forest waits. Your score does not move while the run is paused.';
      el.overlayAction.innerHTML = 'Resume the run <span aria-hidden="true">→</span>';
      el.overlayHint.innerHTML = '<span class="key">P</span> or <span class="key">Esc</span> to resume';
      const data = extra.data || state.lastHud;
      if (data) addOverlayStats(data);
    } else if (stateName === 'over') {
      const data = extra.data || state.gameOver || { score: 0, best: 0, kills: 0, time: 0 };
      el.overlayKicker.textContent = `Run ended · ${data.kills} knight${data.kills === 1 ? '' : 's'} down`;
      el.overlayTitle.textContent = 'The forest wins';
      el.overlayCopy.textContent = 'One more run puts the mage back at the tree line. The score always starts at zero.';
      el.overlayAction.innerHTML = 'Run again <span aria-hidden="true">→</span>';
      el.overlayHint.innerHTML = '<span class="key">Enter</span> to restart · <span class="key">P</span> to pause';
      addOverlayStats(data);
    }
  }

  function addOverlayStats(data) {
    if (!el.overlayStats) return;
    el.overlayStats.hidden = false;
    const entries = [
      ['Score', String(data.score ?? 0)],
      ['Best', String(data.best ?? 0)],
      ['Survived', formatTime(data.time)],
    ];
    el.overlayStats.replaceChildren(
      ...entries.map(([label, value]) => {
        const cell = document.createElement('div');
        const span = document.createElement('span');
        const strong = document.createElement('strong');
        span.textContent = label;
        strong.textContent = value;
        cell.append(span, strong);
        return cell;
      })
    );
  }

  function onHud(data) {
    state.lastHud = data;
    if (el.score) el.score.textContent = formatScore(data.score);
    if (el.best) el.best.textContent = String(data.best);
    if (el.tier) el.tier.textContent = roman(data.tier);
    if (el.time) el.time.textContent = formatTime(data.time);
    if (el.pause) {
      const active = state.overlay === 'playing' || state.overlay === 'paused';
      el.pause.disabled = !active;
    }
  }

  function onTier(tier, changed) {
    if (!changed) return;
    const info = tier && typeof tier === 'object' ? tier : { id: tier, label: '' };
    const kicker = `Tier ${roman(info.id)}`;
    el.toast.hidden = false;
    el.toast.classList.remove('is-out');
    el.toast.querySelector('.toast-kicker').textContent = kicker;
    el.toast.querySelector('strong').textContent = info.label || 'The forest deepens';
    window.clearTimeout(state.tierTimer);
    state.tierTimer = window.setTimeout(() => {
      el.toast.classList.add('is-out');
      window.setTimeout(() => {
        if (el.toast.classList.contains('is-out')) el.toast.hidden = true;
      }, 380);
    }, 2300);
  }

  function onState(stateName) {
    state.overlay = stateName;
    if (stateName === 'playing') state.sound.playMusic();
    else if (stateName === 'paused') state.sound.pauseMusic();
    if (stateName === 'over') {
      setOverlay('over', { data: state.gameOver });
    } else {
      setOverlay(stateName, { data: state.lastHud });
    }
    if (el.pause) {
      const active = stateName === 'playing' || stateName === 'paused';
      el.pause.disabled = !active;
      el.pause.textContent = stateName === 'paused' ? 'Resume' : 'Pause';
    }
    if (stateName === 'playing') el.canvas.focus({ preventScroll: true });
  }

  async function bootGame() {
    if (!window.RunBoyRun) {
      el.loading.textContent = 'The game script could not be loaded.';
      el.loading.classList.add('is-error');
      return;
    }
    state.game = new window.RunBoyRun(el.canvas, {
      onHud,
      onState,
      onTier,
      onGameOver(data) {
        state.gameOver = data;
      },
      onEvent(type) {
        state.sound.event(type);
      },
      onRequestStart() {
        state.sound.startAmbient();
      },
      onReady() {
        window.__RBR_READY__ = true;
        el.loading.hidden = true;
      },
    });
    try {
      await state.game.load();
      if (new URLSearchParams(window.location.search).has('debug')) {
        window.__RBR_GAME__ = state.game;
      }
    } catch (error) {
      console.error(error);
      el.loading.classList.add('is-error');
      el.loading.textContent = 'The forest could not be loaded. Try a refresh.';
    }
  }

  function startGame() {
    if (!state.game || state.overlay === 'playing') return;
    if (state.overlay === 'paused') {
      state.sound.startAmbient();
      state.game.resume();
      return;
    }
    state.sound.startAmbient();
    state.sound.playMusic(true);
    state.game.start();
    if (window.matchMedia('(max-width: 980px)').matches) {
      el.stage.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function wireGameControls() {
    el.overlayAction.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      startGame();
    });

    $$('[data-play]').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.preventDefault();
        startGame();
      });
    });

    el.pause.addEventListener('click', () => {
      if (!state.game) return;
      if (state.overlay === 'paused') state.game.resume();
      else if (state.overlay === 'playing') state.game.pause();
    });

    el.mute.addEventListener('click', () => {
      const next = !state.sound.enabled;
      state.sound.setEnabled(next);
      el.mute.textContent = next ? 'Sound on' : 'Sound off';
      el.mute.setAttribute('aria-pressed', String(next));
      if (next) {
        state.sound.startAmbient();
        if (state.overlay === 'playing' || state.overlay === 'dying') state.sound.playMusic();
      }
    });

    el.fullscreen.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        } else {
          await el.stage.requestFullscreen();
        }
      } catch (error) {
        showToast('Fullscreen is not available in this browser.');
      }
    });
    document.addEventListener('fullscreenchange', () => {
      const active = Boolean(document.fullscreenElement);
      el.fullscreen.textContent = active ? 'Exit fullscreen' : 'Fullscreen';
      el.stage.classList.toggle('is-fullscreen', active);
    });

    el.canvas.addEventListener('pointerdown', () => {
      if (state.overlay === 'playing') {
        el.canvas.focus({ preventScroll: true });
      }
    });

    wireTouch();
  }

  function wireTouch() {
    if (!el.joystick || !el.cast) return;
    let pointerId = null;
    const radius = 46;

    const reset = () => {
      pointerId = null;
      el.knob.style.transform = 'translate(-50%, -50%)';
      if (state.game) state.game.setStick(0, 0);
    };

    const move = (event) => {
      if (pointerId === null || !state.game) return;
      const box = el.joystick.getBoundingClientRect();
      const cx = box.left + box.width / 2;
      const cy = box.top + box.height / 2;
      let dx = (event.clientX - cx) / radius;
      let dy = (event.clientY - cy) / radius;
      const length = Math.hypot(dx, dy);
      if (length > 1) {
        dx /= length;
        dy /= length;
      }
      if (length < 0.14) {
        dx = 0;
        dy = 0;
      }
      el.knob.style.transform = `translate(calc(-50% + ${dx * radius}px), calc(-50% + ${dy * radius}px))`;
      state.game.setStick(dx, dy);
    };

    el.joystick.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      pointerId = event.pointerId;
      el.joystick.setPointerCapture(pointerId);
      move(event);
    });
    el.joystick.addEventListener('pointermove', move);
    el.joystick.addEventListener('pointerup', reset);
    el.joystick.addEventListener('pointercancel', reset);
    el.joystick.addEventListener('lostpointercapture', reset);

    const pressFire = (event) => {
      event.preventDefault();
      if (state.game) state.game.setFire(true);
    };
    const releaseFire = () => {
      if (state.game) state.game.setFire(false);
    };
    el.cast.addEventListener('pointerdown', pressFire);
    el.cast.addEventListener('pointerup', releaseFire);
    el.cast.addEventListener('pointercancel', releaseFire);
    el.cast.addEventListener('pointerleave', releaseFire);
    el.cast.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  /* ------------------------------------------------------------ source */

  const KEYWORDS = new Set([
    'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue',
    'def', 'del', 'elif', 'else', 'except', 'finally', 'for', 'from', 'global',
    'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass',
    'raise', 'return', 'try', 'while', 'with', 'yield',
  ]);
  const BUILTINS = new Set([
    'abs', 'all', 'any', 'bool', 'dict', 'enumerate', 'float', 'int', 'len',
    'list', 'max', 'min', 'print', 'range', 'round', 'set', 'str', 'sum',
    'super', 'tuple', 'type', 'zip', 'True', 'False', 'None', 'self',
  ]);

  function escapeHtml(value) {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function highlightPython(code) {
    const token = /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b[A-Za-z_][A-Za-z0-9_]*\b)|(\b\d+(?:\.\d+)?\b)/g;
    let result = '';
    let last = 0;
    let match;
    while ((match = token.exec(code))) {
      result += escapeHtml(code.slice(last, match.index));
      const raw = match[0];
      let cls = '';
      if (match[1]) cls = 'tok-comment';
      else if (match[2]) cls = 'tok-string';
      else if (match[3]) cls = KEYWORDS.has(raw) ? 'tok-key' : BUILTINS.has(raw) ? 'tok-builtin' : '';
      else if (match[4]) cls = 'tok-number';
      result += cls ? `<span class="${cls}">${escapeHtml(raw)}</span>` : escapeHtml(raw);
      last = match.index + raw.length;
    }
    result += escapeHtml(code.slice(last));
    return result;
  }

  function renderSource(name) {
    const source = window.RBR_SOURCE || {};
    const code = source[name] ?? '';
    state.sourceFile = name;
    state.sourceCode = code;
    const highlighted = highlightPython(code);
    const lines = highlighted.split('\n');
    el.code.innerHTML = lines
      .map(
        (line, index) =>
          `<span class="code-line"><span class="code-ln">${index + 1}</span><span class="code-lc">${line || ' '}</span></span>`
      )
      .join('');
    el.codeName.textContent = name;
    el.codeMeta.textContent = `${lines.length} lines · ${new Blob([code]).size.toLocaleString()} bytes`;
    $$('.code-tab', el.codeTabs).forEach((tab) => {
      tab.setAttribute('aria-selected', String(tab.dataset.file === name));
      tab.tabIndex = tab.dataset.file === name ? 0 : -1;
    });
    const scroll = el.code.closest('.code-scroll');
    if (scroll) scroll.scrollTop = 0;
  }

  function initSource() {
    const source = window.RBR_SOURCE || {};
    const preferred = ['main.py', 'Player.py', 'Walking.py', 'Obstacles.py', 'Fire.py', 'Scoreboard.py', 'Collision.py', 'ReadME.txt'];
    const names = preferred.filter((name) => name in source);
    Object.keys(source).forEach((name) => {
      if (!names.includes(name)) names.push(name);
    });
    if (!names.length) {
      el.codeMeta.textContent = 'Source unavailable';
      return;
    }
    el.codeTabs.replaceChildren(
      ...names.map((name) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'code-tab';
        button.dataset.file = name;
        button.textContent = name;
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-selected', 'false');
        button.addEventListener('click', () => renderSource(name));
        return button;
      })
    );
    renderSource(names.includes('main.py') ? 'main.py' : names[0]);

    el.copyCode.addEventListener('click', () => copyText(state.sourceCode, `${state.sourceFile} copied.`));
    el.copyClone.addEventListener('click', () => {
      const pre = el.copyClone.closest('.clone-block').querySelector('pre');
      copyText(pre.innerText.trim(), 'Clone commands copied.');
    });
  }

  /* -------------------------------------------------------------- reels */

  function initReels() {
    const canvases = $$('[data-reel]');
    if (!canvases.length) return;
    const reels = [];
    canvases.forEach((canvas) => {
      const image = new Image();
      const reel = {
        canvas,
        ctx: canvas.getContext('2d'),
        image,
        frames: Number(canvas.dataset.frames) || 1,
        fps: Number(canvas.dataset.fps) || 8,
        offset: Math.random() * 2,
        ready: false,
      };
      reels.push(reel);
      image.src = canvas.dataset.reel;
      image.onload = () => {
        canvas.width = 300;
        canvas.height = 300;
        reel.ready = true;
      };
    });
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const draw = (now) => {
      const time = now / 1000;
      reels.forEach((reel) => {
        if (!reel.ready) return;
        const ctx = reel.ctx;
        const size = 300;
        const frame = Math.floor((time * reel.fps + reel.offset) % reel.frames);
        ctx.clearRect(0, 0, size, size);
        ctx.imageSmoothingEnabled = true;
        const drawSize = 256;
        const feet = 0.86;
        const top = 286 - drawSize * feet;
        ctx.drawImage(
          reel.image,
          frame * 128,
          0,
          128,
          128,
          (size - drawSize) / 2,
          top,
          drawSize,
          drawSize
        );
      });
      if (!reduced) requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  }

  /* ------------------------------------------------------------ gallery */

  const scenes = $$('.scene-card').map((button) => ({
    src: button.dataset.lightbox,
    caption: button.dataset.caption,
    alt: button.querySelector('img')?.alt || '',
  }));
  let sceneIndex = 0;
  let lightboxReturn = null;

  function openLightbox(index) {
    if (!scenes.length) return;
    const wasClosed = el.lightbox.hidden;
    sceneIndex = (index + scenes.length) % scenes.length;
    const scene = scenes[sceneIndex];
    el.lightboxImg.src = scene.src;
    el.lightboxImg.alt = scene.alt;
    el.lightboxCaption.textContent = scene.caption;
    if (wasClosed) {
      lightboxReturn = document.activeElement;
      el.lightbox.hidden = false;
      document.body.style.overflow = 'hidden';
      el.lightboxClose.focus();
    }
  }

  function closeLightbox() {
    el.lightbox.hidden = true;
    document.body.style.overflow = '';
    if (lightboxReturn && lightboxReturn.focus) lightboxReturn.focus();
  }

  function stepLightbox(direction) {
    openLightbox(sceneIndex + direction);
  }

  function initLightbox() {
    $$('.scene-card').forEach((button, index) => {
      button.addEventListener('click', () => openLightbox(index));
    });
    el.lightboxClose.addEventListener('click', closeLightbox);
    el.lightboxPrev.addEventListener('click', () => stepLightbox(-1));
    el.lightboxNext.addEventListener('click', () => stepLightbox(1));
    el.lightbox.addEventListener('click', (event) => {
      if (event.target === el.lightbox) closeLightbox();
    });
    document.addEventListener('keydown', (event) => {
      if (el.lightbox.hidden) return;
      if (event.key === 'Escape') closeLightbox();
      if (event.key === 'ArrowLeft') stepLightbox(-1);
      if (event.key === 'ArrowRight') stepLightbox(1);
    });
  }

  /* -------------------------------------------------------------- chrome */

  function initChrome() {
    const onScroll = () => {
      el.head.classList.toggle('is-scrolled', window.scrollY > 8);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    const closeNav = () => {
      el.head.classList.remove('nav-open');
      el.menu.setAttribute('aria-expanded', 'false');
    };
    el.menu.addEventListener('click', () => {
      const next = !el.head.classList.contains('nav-open');
      el.head.classList.toggle('nav-open', next);
      el.menu.setAttribute('aria-expanded', String(next));
    });
    $$('a', el.nav).forEach((link) => link.addEventListener('click', closeNav));
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeNav();
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 980) closeNav();
    });

    const observer = 'IntersectionObserver' in window
      ? new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (entry.isIntersecting) {
                entry.target.classList.add('is-visible');
                observer.unobserve(entry.target);
              }
            });
          },
          { threshold: 0.12, rootMargin: '0px 0px -4% 0px' }
        )
      : null;

    const shouldReduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    $$('[data-reveal]').forEach((node) => {
      if (!observer || shouldReduce) node.classList.add('is-visible');
      else observer.observe(node);
    });
  }

  function init() {
    initChrome();
    initLightbox();
    initSource();
    initReels();
    wireGameControls();
    state.sound.attachMusic('assets/game/audio/forest-run.mp3');
    bootGame();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

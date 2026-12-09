/* Run Boy Run — browser remaster.
   A dependency-free canvas port of the 2023 pygame build.
   Internal resolution stays at the original 900 × 800. */
(() => {
  'use strict';

  const W = 900;
  const H = 800;
  const TAU = Math.PI * 2;
  const BEST_KEY = 'rbr-best-score';

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const rand = (min, max) => min + Math.random() * (max - min);
  const randInt = (min, max) => Math.floor(rand(min, max + 1));
  const overlaps = (a, b) =>
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  const TIER_STEP = 1000;
  const TIER_NAMES = [
    'The tree line',
    'The hunt',
    'No escape',
    'The long dark',
    'Ashfall',
    'The dead march',
    'Wildfire',
    'No dawn',
    'The hollow',
    'The last light',
    'Ember storm',
    'The end of the line',
    'The burnt court',
    'Iron rain',
    'The silent chase',
    'Cinderfield',
    'The red horizon',
    'Nothing left',
  ];

  const tierName = (tier) => TIER_NAMES[Math.min(Math.max(1, tier), TIER_NAMES.length) - 1];

  function tierConfig(tier) {
    const t = Math.min(Math.max(1, Math.floor(tier)), 99);
    if (t <= 3) {
      return {
        speed: [125, 154, 184][t - 1],
        max: [5, 8, 11][t - 1],
        every: [[1.25, 1.7], [0.9, 1.3], [0.68, 1.0]][t - 1],
        batch: [[1, 1], [1, 2], [1, 2]][t - 1],
      };
    }
    const extra = t - 3;
    return {
      speed: Math.min(184 + extra * 18, 360),
      max: Math.min(11 + extra, 20),
      every: [
        Math.max(0.68 - extra * 0.045, 0.34),
        Math.max(1.0 - extra * 0.05, 0.52),
      ],
      batch: [extra >= 4 ? 2 : 1, Math.min(2 + Math.floor(extra / 3), 4)],
    };
  }

  const SHEETS = {
    bg: { src: 'assets/game/bg-forest.jpg', frame: 0, frames: 1 },
    mageIdle: { src: 'assets/game/sprites/mage-idle.png', frame: 128, frames: 14, fps: 8 },
    mageWalk: { src: 'assets/game/sprites/mage-walk.png', frame: 128, frames: 6, fps: 12 },
    mageAttack: { src: 'assets/game/sprites/mage-attack.png', frame: 128, frames: 7, fps: 16 },
    mageDeath: { src: 'assets/game/sprites/mage-death.png', frame: 256, frames: 10, fps: 11 },
    knightIdle: { src: 'assets/game/sprites/knight-idle.png', frame: 128, frames: 12, fps: 8 },
    knightDeath: { src: 'assets/game/sprites/knight-death.png', frame: 256, frames: 10, fps: 14 },
    fire: { src: 'assets/game/sprites/fire.png', frame: 32, frames: 9, fps: 18 },
  };

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Could not load ${src}`));
      image.src = src;
    });
  }

  class RunBoyRun {
    constructor(canvas, hooks = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.hooks = hooks;
      this.canvas.width = W;
      this.canvas.height = H;
      this.ctx.imageSmoothingEnabled = true;

      this.state = 'loading';
      this.keys = new Set();
      this.touch = { x: 0, y: 0, fire: false };
      this.sheets = {};
      this.best = this.readBest();
      this.bgOffset = 0;
      this.bgWidth = W;
      this.timeAlive = 0;
      this.score = 0;
      this.scoreClock = 0;
      this.kills = 0;
      this.tier = 1;
      this.hudClock = 0;
      this.spawnClock = 0;
      this.spawnDelay = 1.25;
      this.fireClock = 0;
      this.attackClock = 0;
      this.deathClock = 0;
      this.shake = 0;
      this.lastTime = 0;
      this.raf = null;
      this.id = 0;

      this.player = {
        x: 180,
        y: 590,
        anim: 0,
        walking: false,
      };
      this.enemies = [];
      this.fires = [];
      this.sparks = [];
      this.floaters = [];
      this.embers = [];
      this.attractKnights = [
        { x: 735, y: 540, seed: 1.2, frame: 2 },
        { x: 820, y: 660, seed: 3.5, frame: 7 },
      ];

      for (let index = 0; index < 34; index += 1) {
        this.embers.push(this.newEmber(true));
      }

      this.onKeyDown = this.onKeyDown.bind(this);
      this.onKeyUp = this.onKeyUp.bind(this);
      this.onBlur = this.onBlur.bind(this);
      this.frame = this.frame.bind(this);
    }

    readBest() {
      try {
        return Number(window.localStorage.getItem(BEST_KEY)) || 0;
      } catch (error) {
        return 0;
      }
    }

    writeBest(value) {
      this.best = Math.max(this.best, value);
      try {
        window.localStorage.setItem(BEST_KEY, String(this.best));
      } catch (error) {
        /* private mode — the run still works */
      }
    }

    async load() {
      const entries = await Promise.all(
        Object.entries(SHEETS).map(async ([key, sheet]) => {
          const image = await loadImage(sheet.src);
          return [key, { ...sheet, image }];
        })
      );
      entries.forEach(([key, sheet]) => {
        this.sheets[key] = sheet;
      });
      this.bgWidth = H * (this.sheets.bg.image.width / this.sheets.bg.image.height);
      this.state = 'idle';
      this.attract();
      this.emitHud(true);
      this.hooks.onState?.('idle');
      this.hooks.onReady?.();
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('keyup', this.onKeyUp);
      window.addEventListener('blur', this.onBlur);
      this.lastTime = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }

    attract() {
      this.state = 'idle';
      this.player.x = 188;
      this.player.y = 588;
      this.player.anim = 0;
      this.player.walking = false;
      this.enemies = [];
      this.fires = [];
      this.sparks = [];
      this.floaters = [];
      this.score = 0;
      this.timeAlive = 0;
      this.kills = 0;
      this.tier = 1;
      this.spawnClock = 0;
      this.spawnDelay = rand(1.25, 1.7);
      this.fireClock = 0;
      this.emitHud(true);
    }

    start() {
      if (this.state === 'playing' || this.state === 'dying') return;
      this.id += 1;
      this.player.x = 168;
      this.player.y = 590;
      this.player.anim = 0;
      this.player.walking = false;
      this.enemies = [];
      this.fires = [];
      this.sparks = [];
      this.floaters = [];
      this.score = 0;
      this.timeAlive = 0;
      this.scoreClock = 0;
      this.kills = 0;
      this.tier = 1;
      this.spawnClock = 0;
      this.spawnDelay = rand(1.25, 1.7);
      this.fireClock = 0;
      this.attackClock = 0;
      this.deathClock = 0;
      this.shake = 0;
      this.keys.clear();
      this.touch = { x: 0, y: 0, fire: false };
      this.state = 'playing';
      this.spawnEnemy(W - 190, 506);
      this.spawnEnemy(W - 72, 636);
      this.emitHud(true);
      this.hooks.onState?.('playing');
      this.hooks.onTier?.({ id: 1, label: tierName(1) }, false);
      this.hooks.onEvent?.('start');
    }

    pause() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      this.keys.clear();
      this.touch = { x: 0, y: 0, fire: false };
      this.hooks.onState?.('paused');
    }

    resume() {
      if (this.state !== 'paused') return;
      this.state = 'playing';
      this.lastTime = performance.now();
      this.hooks.onState?.('playing');
    }

    togglePause() {
      if (this.state === 'playing') this.pause();
      else if (this.state === 'paused') this.resume();
    }

    onBlur() {
      if (this.state === 'playing') this.pause();
    }

    onKeyDown(event) {
      const code = event.code;
      const controlKeys = [
        'KeyW', 'KeyA', 'KeyS', 'KeyD',
        'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
        'Space',
      ];
      if (controlKeys.includes(code) && (this.state === 'playing' || this.state === 'paused')) {
        event.preventDefault();
      }
      if ((code === 'KeyP' || code === 'Escape') && !event.repeat) {
        if (this.state === 'playing' || this.state === 'paused') {
          event.preventDefault();
          this.togglePause();
          return;
        }
      }
      if (code === 'Enter' && !event.repeat) {
        const target = event.target;
        if (
          target &&
          typeof target.closest === 'function' &&
          target.closest('a, button, input, textarea, select, [contenteditable="true"]')
        ) {
          return;
        }
        if (this.state === 'idle' || this.state === 'over') {
          event.preventDefault();
          this.start();
          this.hooks.onRequestStart?.();
          return;
        }
        if (this.state === 'paused') {
          event.preventDefault();
          this.resume();
          return;
        }
      }
      this.keys.add(code);
    }

    onKeyUp(event) {
      this.keys.delete(event.code);
    }

    setStick(x, y) {
      this.touch.x = clamp(x, -1, 1);
      this.touch.y = clamp(y, -1, 1);
    }

    setFire(pressed) {
      this.touch.fire = Boolean(pressed);
    }

    newEmber(initial = false) {
      return {
        x: initial ? rand(0, W) : rand(W, W + 60),
        y: rand(70, H - 50),
        vx: rand(-26, -8),
        vy: rand(-13, 7),
        size: rand(0.7, 2.1),
        alpha: rand(0.12, 0.5),
        phase: rand(0, TAU),
      };
    }

    spawnEnemy(x, y) {
      const enemy = {
        id: `${this.id}-${Math.random().toString(36).slice(2, 8)}`,
        x,
        y,
        anim: rand(0, 2),
        seed: rand(0, TAU),
        dying: false,
        deathClock: 0,
        flash: 0,
        hits: new Set(),
      };
      this.enemies.push(enemy);
      return enemy;
    }

    fire() {
      this.fires.push({
        x: this.player.x + 70,
        y: this.player.y - 44,
        age: 0,
        hits: new Set(),
      });
      this.attackClock = 0.4;
      this.fireClock = 0.7;
      this.hooks.onEvent?.('fire');
    }

    kill(enemy) {
      if (enemy.dying) return;
      enemy.dying = true;
      enemy.deathClock = 0;
      this.kills += 1;
      this.score += 20;
      this.shake = Math.max(this.shake, 2.5);
      const burstY = enemy.y - 48;
      this.spawnSparks(enemy.x + 8, burstY, 12, [242, 163, 60]);
      this.floaters.push({
        x: enemy.x,
        y: enemy.y - 92,
        text: '+20',
        color: '#f2a33c',
        life: 0.8,
        max: 0.8,
      });
      this.hooks.onEvent?.('kill');
      this.emitHud(true);
    }

    deflect(enemy, x, y) {
      this.spawnSparks(x, y, 9, [235, 226, 198]);
      this.floaters.push({
        x: enemy.x,
        y: enemy.y - 105,
        text: 'CLANG',
        color: '#ede6d4',
        life: 0.6,
        max: 0.6,
      });
      this.shake = Math.max(this.shake, 1.4);
      this.hooks.onEvent?.('clang');
    }

    spawnSparks(x, y, count, color) {
      for (let index = 0; index < count; index += 1) {
        const angle = rand(-Math.PI, 0.2);
        const speed = rand(45, 240);
        this.sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: rand(0.22, 0.7),
          max: 0.7,
          size: rand(1.2, 3.4),
          color,
        });
      }
    }

    die() {
      this.state = 'dying';
      this.deathClock = 0;
      this.shake = 18;
      this.keys.clear();
      this.touch = { x: 0, y: 0, fire: false };
      this.spawnSparks(this.player.x + 20, this.player.y - 62, 24, [208, 90, 74]);
      this.hooks.onEvent?.('death');
      this.hooks.onState?.('dying');
    }

    finishRun() {
      this.state = 'over';
      this.writeBest(this.score);
      this.emitHud(true);
      this.hooks.onGameOver?.({
        score: this.score,
        best: this.best,
        kills: this.kills,
        time: Math.floor(this.timeAlive),
  });
      this.hooks.onState?.('over');
    }

    emitHud(force = false) {
      if (!force) {
        this.hudClock += 1;
        return;
      }
      this.hudClock = 0;
      this.hooks.onHud?.({
        score: this.score,
        best: Math.max(this.best, this.score),
        tier: this.tier,
        tierLabel: tierName(this.tier),
        kills: this.kills,
        time: Math.floor(this.timeAlive),
      });
    }

    tierForScore(score) {
      return Math.min(99, Math.floor(score / TIER_STEP) + 1);
    }

    frame(now) {
      const dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;
      if (this.state !== 'paused') this.update(dt);
      this.render();
      this.raf = requestAnimationFrame(this.frame);
    }

    update(dt) {
      const tier = this.tierForScore(this.score);
      if (tier !== this.tier) {
        this.tier = tier;
        this.hooks.onTier?.({ id: tier, label: tierName(tier) }, true);
        this.hooks.onEvent?.('tier');
      }

      const speed = this.state === 'idle' ? 72 : Math.min(180 + (this.tier - 1) * 22, 360);
      this.bgOffset = (this.bgOffset + speed * dt) % this.bgWidth;
      this.player.anim += dt;
      this.updateEmbers(dt);
      this.updateSparks(dt);
      this.updateFloaters(dt);

      if (this.state === 'idle') {
        this.player.walking = false;
        this.emitHud();
        return;
      }

      if (this.state === 'over') {
        this.emitHud();
        return;
      }

      if (this.state === 'dying') {
        this.deathClock += dt;
        this.shake = Math.max(0, this.shake - dt * 26);
        this.emitHud();
        if (this.deathClock > 1.25) this.finishRun();
        return;
      }

      if (this.state !== 'playing') return;

      this.timeAlive += dt;
      this.scoreClock += dt;
      while (this.scoreClock >= 1) {
        this.scoreClock -= 1;
        this.score += 10;
      }
      this.hudClock += dt;
      if (this.hudClock >= 0.12) this.emitHud(true);

      this.updatePlayer(dt);
      this.updateEnemies(dt);
      this.updateFires(dt);
      this.updateSpawning(dt);
      this.checkCollisions();

      this.shake = Math.max(0, this.shake - dt * 22);
    }

    updatePlayer(dt) {
      let dx = 0;
      let dy = 0;
      const keys = this.keys;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) dy += 1;
      if (Math.abs(this.touch.x) > 0.12) dx += this.touch.x;
      if (Math.abs(this.touch.y) > 0.12) dy += this.touch.y;

      const length = Math.hypot(dx, dy);
      if (length > 1) {
        dx /= length;
        dy /= length;
      }

      this.player.walking = Math.abs(dx) + Math.abs(dy) > 0.01;
      this.player.x = clamp(this.player.x + dx * 255 * dt, 88, W - 88);
      this.player.y = clamp(this.player.y + dy * 255 * dt, 320, 688);

      this.fireClock = Math.max(0, this.fireClock - dt);
      this.attackClock = Math.max(0, this.attackClock - dt);
      if ((keys.has('Space') || this.touch.fire) && this.fireClock <= 0) {
        this.fire();
      }
    }

    updateEnemies(dt) {
      const config = tierConfig(this.tier);

      for (const enemy of this.enemies) {
        enemy.anim += dt;
        enemy.flash = Math.max(0, enemy.flash - dt);
        if (enemy.dying) {
          enemy.deathClock += dt;
          continue;
        }
        enemy.x -= config.speed * dt;
      }
      this.enemies = this.enemies.filter(
        (enemy) => !(enemy.dying && enemy.deathClock > 0.82) && enemy.x > -120
      );
    }

    updateSpawning(dt) {
      const config = tierConfig(this.tier);
      this.spawnClock += dt;
      const alive = this.enemies.filter((enemy) => !enemy.dying).length;
      if (this.spawnClock < this.spawnDelay || alive >= config.max) return;
      this.spawnClock = 0;
      this.spawnDelay = rand(config.every[0], config.every[1]);
      const batch = randInt(config.batch[0], config.batch[1]);
      for (let index = 0; index < batch && alive + index < config.max; index += 1) {
        this.spawnEnemy(W + rand(30, 170), rand(322, 682));
      }
    }

    updateFires(dt) {
      for (const fire of this.fires) {
        fire.age += dt;
        fire.x += 430 * dt;
        if (Math.random() < 0.55) {
          this.sparks.push({
            x: fire.x - 10,
            y: fire.y + rand(-8, 8),
            vx: rand(-90, -30),
            vy: rand(-24, 24),
            life: rand(0.12, 0.28),
            max: 0.28,
            size: rand(1, 2.6),
            color: [242, 163, 60],
          });
        }
      }
      this.fires = this.fires.filter((fire) => fire.x < W + 50 && fire.age < 2.2);
    }

    checkCollisions() {
      const playerBox = {
        x: this.player.x - 22,
        y: this.player.y - 66,
        w: 44,
        h: 62,
      };

      for (const enemy of this.enemies) {
        if (enemy.dying) continue;
        const enemyBox = { x: enemy.x - 20, y: enemy.y - 62, w: 40, h: 58 };
        if (overlaps(playerBox, enemyBox)) {
          this.die();
          return;
        }
      }

      for (const fire of this.fires) {
        for (const enemy of this.enemies) {
          if (enemy.dying || fire.hits.has(enemy.id)) continue;
          const fireBox = { x: fire.x - 12, y: fire.y - 7, w: 24, h: 14 };
          const bodyBox = { x: enemy.x - 18, y: enemy.y - 58, w: 36, h: 52 };
          if (!overlaps(fireBox, bodyBox)) continue;
          fire.hits.add(enemy.id);
          if (fire.y < enemy.y - 58) {
            this.deflect(enemy, fire.x, fire.y);
          } else {
            this.kill(enemy);
          }
        }
      }
    }

    updateEmbers(dt) {
      for (const ember of this.embers) {
        ember.x += ember.vx * dt;
        ember.y += ember.vy * dt;
        ember.phase += dt * 1.7;
        if (ember.x < -20 || ember.y < 40 || ember.y > H + 20) {
          Object.assign(ember, this.newEmber());
        }
      }
    }

    updateSparks(dt) {
      for (const spark of this.sparks) {
        spark.x += spark.vx * dt;
        spark.y += spark.vy * dt;
        spark.vy += 230 * dt;
        spark.life -= dt;
      }
      this.sparks = this.sparks.filter((spark) => spark.life > 0);
    }

    updateFloaters(dt) {
      for (const floater of this.floaters) {
        floater.y -= 32 * dt;
        floater.life -= dt;
      }
      this.floaters = this.floaters.filter((floater) => floater.life > 0);
    }

    drawSheet(sheet, frame, x, y, size, feet = 0.86, flip = false, alpha = 1) {
      if (!sheet) return;
      const ctx = this.ctx;
      const width = size;
      const height = size;
      const top = y - height * feet;
      const sourceX = (frame % sheet.frames) * sheet.frame;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (flip) {
        ctx.translate(x, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(sheet.image, sourceX, 0, sheet.frame, sheet.frame, -width / 2, top, width, height);
      } else {
        ctx.drawImage(sheet.image, sourceX, 0, sheet.frame, sheet.frame, x - width / 2, top, width, height);
      }
      ctx.restore();
    }

    drawPlayer() {
      const frameTime = this.player.anim;
      let sheet = this.sheets.mageIdle;
      let fps = 8;

      if (this.state === 'dying' || this.state === 'over') {
        sheet = this.sheets.mageDeath;
        fps = 11;
      } else if (this.attackClock > 0) {
        sheet = this.sheets.mageAttack;
        fps = 18;
      } else if (this.player.walking) {
        sheet = this.sheets.mageWalk;
        fps = 12;
      }

      let frame = Math.floor(frameTime * fps) % sheet.frames;
      if (this.state === 'over' && sheet === this.sheets.mageDeath) {
        frame = sheet.frames - 1;
      } else if (this.state === 'dying' && sheet === this.sheets.mageDeath) {
        frame = Math.min(sheet.frames - 1, Math.floor(this.deathClock * fps));
      }

      this.drawShadow(this.player.x, this.player.y + 3, 57, 0.3);
      this.drawSheet(sheet, frame, this.player.x, this.player.y, 158, 0.86);
    }

    drawEnemy(enemy) {
      const bob = enemy.dying ? 0 : Math.sin(enemy.anim * 2.2 + enemy.seed) * 2.2;
      const alpha = enemy.dying
        ? clamp(1 - (enemy.deathClock - 0.55) / 0.27, 0, 1)
        : 1;
      let sheet = this.sheets.knightIdle;
      let frame = Math.floor(enemy.anim * 8 + enemy.seed) % sheet.frames;
      if (enemy.dying) {
        sheet = this.sheets.knightDeath;
        frame = Math.min(sheet.frames - 1, Math.floor(enemy.deathClock * 14));
      }
      this.drawShadow(enemy.x, enemy.y + 2, 52, 0.26 * alpha);
      if (enemy.flash > 0) {
        this.ctx.save();
        this.ctx.globalCompositeOperation = 'lighter';
        this.ctx.globalAlpha = enemy.flash * 2;
        this.drawSheet(sheet, frame, enemy.x, enemy.y + bob, 146, 0.86, true, 1);
        this.ctx.restore();
      }
      this.drawSheet(sheet, frame, enemy.x, enemy.y + bob, 146, 0.86, true, alpha);
    }

    drawShadow(x, y, width, alpha) {
      const ctx = this.ctx;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#050906';
      ctx.beginPath();
      ctx.ellipse(x, y, width, width * 0.24, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    drawFire(fire) {
      const ctx = this.ctx;
      const frame = Math.floor(fire.age * 18) % 9;
      const glow = ctx.createRadialGradient(fire.x, fire.y, 2, fire.x, fire.y, 42);
      glow.addColorStop(0, 'rgba(255, 186, 78, .42)');
      glow.addColorStop(0.45, 'rgba(242, 120, 42, .18)');
      glow.addColorStop(1, 'rgba(242, 120, 42, 0)');
      ctx.save();
      ctx.fillStyle = glow;
      ctx.fillRect(fire.x - 44, fire.y - 44, 88, 88);
      ctx.restore();
      this.drawSheet(this.sheets.fire, frame, fire.x, fire.y + 20, 58, 0.68);
    }

    drawScene() {
      const ctx = this.ctx;
      const bg = this.sheets.bg.image;
      const width = this.bgWidth;
      ctx.drawImage(bg, -this.bgOffset, 0, width, H);
      ctx.drawImage(bg, width - this.bgOffset, 0, width, H);
    }

    render() {
      const ctx = this.ctx;
      ctx.save();
      ctx.clearRect(0, 0, W, H);
      if (this.shake > 0.1) {
        ctx.translate(rand(-this.shake, this.shake), rand(-this.shake, this.shake));
      }
      this.drawScene();

      if (this.state === 'idle') {
        for (const knight of this.attractKnights) {
          const frame = Math.floor((performance.now() / 1000) * 8 + knight.frame) % 12;
          this.drawShadow(knight.x, knight.y + 2, 52, 0.24);
          this.drawSheet(this.sheets.knightIdle, frame, knight.x, knight.y, 146, 0.86, true, 0.92);
        }
        this.drawPlayer();
      } else {
        const behind = this.enemies.filter((enemy) => enemy.y < this.player.y);
        const front = this.enemies.filter((enemy) => enemy.y >= this.player.y);
        behind.sort((a, b) => a.y - b.y).forEach((enemy) => this.drawEnemy(enemy));
        this.drawPlayer();
        front.sort((a, b) => a.y - b.y).forEach((enemy) => this.drawEnemy(enemy));
        this.fires.forEach((fire) => this.drawFire(fire));
      }

      // Ambient embers sit above the action for depth.
      for (const ember of this.embers) {
        ctx.save();
        ctx.globalAlpha = ember.alpha * (0.55 + Math.sin(ember.phase) * 0.45);
        ctx.fillStyle = '#f2b45c';
        ctx.beginPath();
        ctx.arc(ember.x, ember.y, ember.size, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      for (const spark of this.sparks) {
        ctx.save();
        ctx.globalAlpha = clamp(spark.life / spark.max, 0, 1);
        ctx.fillStyle = `rgb(${spark.color.join(',')})`;
        ctx.beginPath();
        ctx.arc(spark.x, spark.y, spark.size, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '700 22px "Inter Tight", "Segoe UI", sans-serif';
      for (const floater of this.floaters) {
        ctx.globalAlpha = clamp(floater.life / floater.max, 0, 1);
        ctx.fillStyle = floater.color;
        ctx.fillText(floater.text, floater.x, floater.y);
      }
      ctx.restore();

      // A quiet vignette keeps the HUD legible without flattening the art.
      const vignette = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.78);
      vignette.addColorStop(0, 'rgba(5, 9, 6, 0)');
      vignette.addColorStop(1, 'rgba(5, 9, 6, .46)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    destroy() {
      cancelAnimationFrame(this.raf);
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('keyup', this.onKeyUp);
      window.removeEventListener('blur', this.onBlur);
    }
  }

  window.RunBoyRun = RunBoyRun;
  window.RBR_SHEETS = SHEETS;
  window.RBR_TIERS = {
    step: TIER_STEP,
    names: TIER_NAMES,
    config: tierConfig,
    forScore: (score) => Math.min(99, Math.floor(score / TIER_STEP) + 1),
  };
})();

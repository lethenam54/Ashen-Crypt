/* Ashen Crypt - game.js : lean Core engine (arena, input, dash, combat, audio, pickups, run flow). Exposes window.Game.
 * Content is dispatched to plugins via the `api` object documented in CONTENT_API.md:
 *   window.BIOME_HAZARDS (hazards + visuals), window.ENEMY_BEHAVIORS, window.BOSS_REGISTRY.
 * The final stage is DATA.STAGES.length (stage.isFinal ?? stage.id === DATA.STAGES.length).
 * Result payload note: keptShards = rawShards on a win, floor(rawShards*0.7) on a defeat.
 * Farm multiplier / Ember Streak / first-clear bonus are applied by the UI/save layer (clearBonus = stage.firstClearBonus on win).
 */
(function () {
  'use strict';

  /* ===================================================================== */
  /* Utilities & config                                                    */
  /* ===================================================================== */
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
  const angDiff = (a, b) => ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  const lerp = (a, b, t) => a + (b - a) * t;

  const CFG = {
    maxDt: 0.05,
    hudInterval: 0.1,
    hurtIframes: 0.8,
    worldW: 540,
    worldH: 960,
    playerR: 11,
    pillarR: 26,
    pillarHp: 220,
    shardLife: 8,
    maxEnemies: 70,
    arenaMargin: 14,
    joyRadius: 56,
    dashCd: 3.5, dashDur: 0.18, dashSpeed: 600,
    spawnWeights: { stalker: 3, hound: 2, archer: 1.6, bomber: 1.1, shielder: 1, brute: 0.7 }
  };
  const BLOCKED = -1;
  const live = function () { return S && (S.phase === 'play' || S.phase === 'purge'); };

  const data = () => window.DATA;
  const ui = () => window.UI || {};

  // Content registries (plugins): BIOME_HAZARDS / ENEMY_BEHAVIORS / BOSS_REGISTRY
  const REG = {
    vis: function (id) { const h = window.BIOME_HAZARDS; return (h && h.visuals && h.visuals[id]) || null; },
    hz: function (id) { const h = window.BIOME_HAZARDS; return (h && id !== 'visuals' && h[id]) || null; },
    beh: function (b) { const h = window.ENEMY_BEHAVIORS; return (h && h[b]) || null; },
    boss: function (id) { const h = window.BOSS_REGISTRY; return (h && h[id]) || null; }
  };
  // safe plugin call: a throwing plugin must never freeze the engine (logged once per hook)
  const plugErr = {};
  function plug(obj, name, a, b, c, d) {
    const f = obj && obj[name];
    if (typeof f !== 'function') return undefined;
    try { return f.call(obj, a, b, c, d); }
    catch (err) { if (!plugErr[name]) { plugErr[name] = 1; console.error('[plugin ' + name + ']', err); } }
    return undefined;
  }

  /* ===================================================================== */
  /* Audio (procedural Web Audio)                                          */
  /* ===================================================================== */
  const Audio = (function () {
    let ac = null, master = null, muted = false, noiseBuf = null;
    const lastPlayed = {};
    let shardCombo = 0, shardComboT = 0;

    function ensure() {
      if (ac) { if (ac.state === 'suspended') ac.resume().catch(function () {}); return ac; }
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      try {
        ac = new Ctor();
        master = ac.createGain();
        master.gain.value = muted ? 0 : 0.55;
        master.connect(ac.destination);
        const len = ac.sampleRate * 0.6;
        noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { ac = null; }
      return ac;
    }

    function tone(type, f0, f1, dur, vol, delay) {
      if (!ac || muted) return;
      const t = ac.currentTime + (delay || 0);
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + dur + 0.03);
    }

    function noise(dur, vol, filterType, f0, f1, delay) {
      if (!ac || muted) return;
      const t = ac.currentTime + (delay || 0);
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = noiseBuf;
      f.type = filterType;
      f.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(master);
      s.start(t); s.stop(t + dur + 0.03);
    }

    const SFX = {
      bolt() { tone('triangle', 900, 420, 0.07, 0.07); },
      hit() { noise(0.05, 0.12, 'bandpass', 1400, 500); tone('square', 180, 90, 0.05, 0.05); },
      crit() { tone('square', 1100, 1900, 0.1, 0.09); noise(0.08, 0.14, 'highpass', 2500, 2500); },
      lightning() { noise(0.2, 0.16, 'bandpass', 3000, 400); tone('sawtooth', 1400, 180, 0.16, 0.05); },
      boom() { noise(0.55, 0.4, 'lowpass', 900, 70); tone('sine', 110, 28, 0.45, 0.35); },
      nova() { noise(0.35, 0.2, 'lowpass', 2200, 200); tone('sine', 220, 60, 0.3, 0.2); },
      shard() {
        const pitch = Math.pow(2, Math.min(shardCombo, 12) / 12);
        tone('sine', 660 * pitch, 990 * pitch, 0.11, 0.09);
        tone('triangle', 1320 * pitch, 1980 * pitch, 0.09, 0.03);
        shardCombo++; shardComboT = 0.5;
      },
      orb() { [523, 659, 784, 1046].forEach(function (f, i) { tone('triangle', f, f, 0.14, 0.1, i * 0.05); }); },
      hurt() { tone('sawtooth', 240, 60, 0.26, 0.18); noise(0.15, 0.2, 'lowpass', 900, 200); },
      buy() { tone('square', 520, 520, 0.07, 0.07); tone('square', 780, 780, 0.12, 0.07, 0.07); },
      dash() { noise(0.14, 0.1, 'highpass', 700, 2500); },
      warn() { tone('square', 300, 300, 0.12, 0.06); tone('square', 300, 300, 0.12, 0.06, 0.18); },
      horn() { tone('sawtooth', 98, 92, 0.6, 0.16); tone('square', 147, 138, 0.6, 0.07); tone('sawtooth', 196, 184, 0.45, 0.04, 0.05); },
      victory() { [392, 494, 587, 784].forEach(function (f, i) { tone('triangle', f, f, 0.35, 0.14, i * 0.13); }); },
      defeat() { [330, 277, 220, 147].forEach(function (f, i) { tone('sawtooth', f, f * 0.96, 0.45, 0.11, i * 0.2); }); }
    };

    const MIN_GAP = { hit: 0.04, bolt: 0.03, crit: 0.05, lightning: 0.05, shard: 0.02 };

    function play(name) {
      if (muted || !SFX[name]) return;
      if (!ensure()) return;
      const now = ac.currentTime;
      if (MIN_GAP[name] && now - (lastPlayed[name] || 0) < MIN_GAP[name]) return;
      lastPlayed[name] = now;
      try { SFX[name](); } catch (e) { /* audio must never break the game */ }
    }

    function setMuted(m) {
      muted = !!m;
      if (master) master.gain.value = muted ? 0 : 0.55;
    }

    function update(dt) {
      if (shardComboT > 0) { shardComboT -= dt; if (shardComboT <= 0) shardCombo = 0; }
    }

    // unlock on first user gesture
    ['pointerdown', 'touchstart', 'mousedown', 'keydown', 'click'].forEach(function (ev) {
      window.addEventListener(ev, function () { ensure(); }, { passive: true });
    });

    return { play: play, setMuted: setMuted, update: update };
  })();

  /* ===================================================================== */
  /* Canvas / layout                                                       */
  /* ===================================================================== */
  let canvas = null, cx = null;
  let dpr = 1, cssW = 0, cssH = 0, scale = 1, offX = 0, offY = 0, WW = CFG.worldW, WH = CFG.worldH, floorCache = null;

  function setupCanvas() {
    if (canvas) return;
    canvas = document.getElementById('game') || document.getElementById('gameCanvas') ||
      document.getElementById('canvas') || document.querySelector('canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'game';
      canvas.style.cssText = 'position:fixed;left:0;top:0;z-index:0;';
      document.body.insertBefore(canvas, document.body.firstChild);
    }
    canvas.style.touchAction = 'none';
    canvas.style.display = 'block';
    if (!canvas.style.width) canvas.style.width = '100%';
    if (!canvas.style.height) canvas.style.height = '100%';
    cx = canvas.getContext('2d');
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });
    bindInput();
    resize();
  }

  function resize() {
    if (!canvas) return;
    let rect = canvas.getBoundingClientRect();
    if (rect.width < 50 || rect.height < 50) {
      canvas.style.position = 'fixed';
      canvas.style.width = window.innerWidth + 'px';
      canvas.style.height = window.innerHeight + 'px';
      rect = canvas.getBoundingClientRect();
    }
    cssW = Math.max(100, rect.width || window.innerWidth);
    cssH = Math.max(100, rect.height || window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    WW = CFG.worldW; WH = CFG.worldH;
    scale = Math.min(cssW / WW, cssH / WH);
    offX = Math.round((cssW - WW * scale) * 0.5 * dpr) / dpr; // device-pixel aligned => crisp
    offY = Math.round((cssH - WH * scale) * 0.5 * dpr) / dpr;
    buildFloor();
    if (S) layoutPillars();
  }

  function buildFloor() {
    floorCache = document.createElement('canvas');
    floorCache.width = canvas.width; floorCache.height = canvas.height;
    const f = floorCache.getContext('2d');
    const B = (S && S.biome) || { id: 0, floor: '#141118', crack: '#2a2232', glow: '#c89b3c' };
    f.fillStyle = '#09070c';
    f.fillRect(0, 0, floorCache.width, floorCache.height);
    f.setTransform(dpr * scale, 0, 0, dpr * scale, offX * dpr, offY * dpr);
    f.fillStyle = B.floor || '#141118';
    f.fillRect(0, 0, WW, WH);
    const vis = S && S.vis;
    if (vis && typeof vis.drawFloor === 'function') { f.save(); plug(vis, 'drawFloor', f, B, API); f.restore(); }
    else defaultFloor(f);
    // wall edge (core)
    const m = CFG.arenaMargin;
    f.fillStyle = '#09070c';
    f.fillRect(0, 0, WW, m); f.fillRect(0, WH - m, WW, m); f.fillRect(0, 0, m, WH); f.fillRect(WW - m, 0, m, WH);
    f.strokeStyle = 'rgba(120,105,140,0.35)'; f.lineWidth = 1.5;
    f.strokeRect(m, m, WW - 2 * m, WH - 2 * m);
  }

  // neutral fallback floor when no BIOME_HAZARDS.visuals[biomeId].drawFloor exists
  function defaultFloor(f) {
    let seed = 1337;
    const rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const T = 64;
    for (let y = 0; y < WH; y += T) {
      for (let x = 0; x < WW; x += T) {
        f.fillStyle = 'rgba(255,240,255,' + (rnd() * 0.05).toFixed(3) + ')';
        f.fillRect(x, y, T, T);
        if (rnd() < 0.3) { f.fillStyle = 'rgba(0,0,0,0.12)'; f.fillRect(x + 2, y + 2, T - 4, T - 4); }
      }
    }
    f.strokeStyle = 'rgba(0,0,0,0.65)'; f.lineWidth = 2; f.beginPath();
    for (let x = 0; x <= WW; x += T) { f.moveTo(x, 0); f.lineTo(x, WH); }
    for (let y = 0; y <= WH; y += T) { f.moveTo(0, y); f.lineTo(WW, y); }
    f.stroke();
    f.strokeStyle = 'rgba(0,0,0,0.7)'; f.lineWidth = 1.2;
    const nCracks = Math.round(WW * WH / 14000);
    for (let i = 0; i < nCracks; i++) {
      let x = rnd() * WW, y = rnd() * WH, a = rnd() * TAU;
      f.beginPath(); f.moveTo(x, y);
      const segs = 3 + Math.floor(rnd() * 5);
      for (let s = 0; s < segs; s++) { a += (rnd() - 0.5) * 1.2; x += Math.cos(a) * (6 + rnd() * 14); y += Math.sin(a) * (6 + rnd() * 14); f.lineTo(x, y); }
      f.stroke();
    }
  }

  /* ===================================================================== */
  /* Input                                                                 */
  /* ===================================================================== */
  const input = {
    keys: {}, dashQ: false, bound: false, showJoyHint: true,
    joy: { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0, t0: 0, travel: 0 }
  };

  function bindInput() {
    if (input.bound) return;
    input.bound = true;
    const ignore = function (t) {
      return t && t !== canvas && t.closest && t.closest('button,a,input,select,textarea,[role="button"],[data-ui]');
    };
    window.addEventListener('keydown', function (e) {
      input.showJoyHint = false;
      if (!S || !S.running) return;
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
      }
      input.keys[e.code] = true;
      if (!S.paused && !e.repeat && (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight')) tryDash();
    });
    window.addEventListener('keyup', function (e) { input.keys[e.code] = false; });
    window.addEventListener('blur', function () { input.keys = {}; releaseJoy(); });
    window.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch') input.showJoyHint = true;
      if (!S || !S.running || S.paused || ignore(e.target)) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const j = input.joy;
      if (j.active) { if (e.pointerId !== j.id) input.dashQ = true; return; } // 2nd finger = dash
      const r = canvas.getBoundingClientRect();
      j.active = true; j.id = e.pointerId;
      j.ox = j.x = e.clientX - r.left; j.oy = j.y = e.clientY - r.top;
      j.t0 = performance.now(); j.travel = 0;
    });
    window.addEventListener('pointermove', function (e) {
      const j = input.joy;
      if (!j.active || e.pointerId !== j.id) return;
      const r = canvas.getBoundingClientRect();
      j.x = e.clientX - r.left; j.y = e.clientY - r.top;
      j.travel = Math.max(j.travel, dist(j.ox, j.oy, j.x, j.y));
    });
    const up = function (e) {
      const j = input.joy;
      if (!j.active || e.pointerId !== j.id) return;
      if (e.type === 'pointerup' && j.travel < 12 && performance.now() - j.t0 < 200) input.dashQ = true; // quick tap
      releaseJoy();
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('touchmove', function (e) { if (S && S.running && !ignore(e.target)) e.preventDefault(); }, { passive: false });
  }

  function releaseJoy() { input.joy.active = false; input.joy.id = null; }

  function readMove() {
    const k = input.keys;
    let dx = 0, dy = 0;
    if (k.KeyA || k.ArrowLeft) dx -= 1;
    if (k.KeyD || k.ArrowRight) dx += 1;
    if (k.KeyW || k.ArrowUp) dy -= 1;
    if (k.KeyS || k.ArrowDown) dy += 1;
    if (dx || dy) {
      if (dx && dy) return { x: dx * Math.SQRT1_2, y: dy * Math.SQRT1_2, mag: 1 };
      return { x: dx, y: dy, mag: 1 };
    }
    const j = input.joy;
    if (j.active) {
      const vx = j.x - j.ox, vy = j.y - j.oy, d = Math.hypot(vx, vy);
      const mag = clamp(d / CFG.joyRadius, 0, 1);
      if (mag > 0.12) return { x: vx / d, y: vy / d, mag: mag };
    }
    return { x: 0, y: 0, mag: 0 };
  }

  /* ===================================================================== */
  /* Run state                                                             */
  /* ===================================================================== */
  let S = null;          // current run (null when idle)
  let rafId = 0, lastTs = 0;

  function newRun(stageId, stats) {
    const D = data();
    const stage = D.STAGES.find(function (s) { return s.id === stageId; }) || D.STAGES[0];
    const isBoss = !!stage.bossId;
    const bonus = isBoss ? stats.bonusBossSec : stats.bonusNormalSec;
    const total = stage.duration + (stage.rushSec || 0) + (bonus || 0);
    const maxHp = stats.maxHp;
    return {
      running: true, paused: false, phase: 'play', won: false, endT: 0, resultSent: false,
      stage: stage, st: stats, isBoss: isBoss, isFinal: stage.isFinal ?? (stage.id === D.STAGES.length),
      slowT: 0, iceSlip: false, iceSlide: 0.92, gust: '', ghosts: [], haz: [], hzOff: false, vis: null,
      t: 0, timeLeft: total, totalTime: total, rush: false,
      kills: 0, raw: 0, spawnAcc: 0, hudT: 0, shake: 0, hurtFlash: 0, flick: 1, flickT: 0,
      p: {
        x: 0, y: 0, r: CFG.playerR, hp: maxHp, maxHp: maxHp, shield: 0,
        shieldMax: stats.soulWard ? Math.round(maxHp * 0.2) : 0,
        inv: 0, hurtT: 0, dashT: 0, dvx: 0, dvy: 0, dashCdT: 0, face: 0, still: 0,
        fireT: 0, chainT: 1.2, novaT: 2.0, turretT: 1.0, tetherT: 2.5, lastStandT: 0,
        rage: 0, surge: 0, hits: 0, orbitA: 0, mvx: 0, mvy: 0,
        vx: 0, vy: 0, chillTimer: 0, chillMul: 1, kbx: 0, kby: 0, kbWallDmg: 0, kbStun: 0, stunT: 0
      },
      pillars: [], enemies: [], bolts: [], arrows: [], shards: [], orbs: [], parts: [], rings: [],
      zaps: [], pools: [], braziers: [], shells: [], wisps: [], boss: null, blastDepth: 0,
      biome: D.getBiome(stage.id), spawnEnabled: true, purgeDone: false, amb: [],
      ambDefault: false
    };
  }

  function layoutPillars() {
    const cxw = WW / 2, cyw = WH / 2;
    const dx = Math.min(WW * 0.24, 190), dy = Math.min(WH * 0.2, 190);
    const pos = [[-dx, -dy], [dx, -dy], [-dx, dy], [dx, dy]];
    for (let i = 0; i < 4; i++) {
      let pl = S.pillars[i];
      if (!pl) pl = S.pillars[i] = { hp: CFG.pillarHp, maxHp: CFG.pillarHp, broken: false, seed: i * 7 + 3 };
      pl.x = cxw + pos[i][0]; pl.y = cyw + pos[i][1]; pl.r = CFG.pillarR;
    }
  }

  function resolveStats(raw) {
    const D = data();
    let st = null;
    if (raw && typeof raw.maxHp === 'number' && typeof raw.dmg === 'number') st = raw;
    else if (raw && (raw.ranks || raw.branches)) st = D.computeStats(raw);
    else st = D.computeStats(null);
    return Object.assign({}, st);
  }

  /* ===================================================================== */
  /* Pillars / collision helpers                                           */
  /* ===================================================================== */
  function pushOutPillars(a) {
    for (let i = 0; i < S.pillars.length; i++) {
      const pl = S.pillars[i];
      if (pl.broken) continue;
      const dx = a.x - pl.x, dy = a.y - pl.y, min = pl.r + a.r * 0.8, d2 = dx * dx + dy * dy;
      if (d2 < min * min) {
        const d = Math.sqrt(d2) || 0.001;
        a.x = pl.x + dx / d * min; a.y = pl.y + dy / d * min;
      }
    }
  }

  function clampArena(a) {
    const m = CFG.arenaMargin + a.r;
    a.x = clamp(a.x, m, WW - m); a.y = clamp(a.y, m, WH - m);
  }

  function damagePillar(i, amt) {
    const pl = S.pillars[i];
    if (!pl || pl.broken) return;
    pl.hp -= amt;
    burst(pl.x, pl.y, 4, '#6b6478', 120, 0.5, 3);
    if (pl.hp <= 0) {
      pl.broken = true;
      burst(pl.x, pl.y, 26, '#7d7588', 220, 0.9, 4);
      ring(pl.x, pl.y, 10, 90, 0.35, '#9a90a8', 3);
      S.shake = Math.max(S.shake, 8);
      Audio.play('boom');
    }
  }

  function shatterPillars(x, y, r, amt) {
    for (let i = 0; i < S.pillars.length; i++) {
      const pl = S.pillars[i];
      if (!pl.broken && dist(x, y, pl.x, pl.y) < r + pl.r) damagePillar(i, amt === undefined ? pl.maxHp : amt);
    }
  }

  // distance along ray (x,y,ang) before hitting an unbroken pillar (or maxLen)
  function rayToPillar(x, y, ang, maxLen) {
    const dx = Math.cos(ang), dy = Math.sin(ang);
    let best = maxLen;
    for (let i = 0; i < S.pillars.length; i++) {
      const pl = S.pillars[i];
      if (pl.broken) continue;
      const ox = pl.x - x, oy = pl.y - y, proj = ox * dx + oy * dy;
      if (proj < 0) continue;
      const perp2 = ox * ox + oy * oy - proj * proj;
      if (perp2 > pl.r * pl.r) continue;
      const t = proj - Math.sqrt(pl.r * pl.r - perp2);
      if (t >= 0 && t < best) best = t;
    }
    return best;
  }

  /* ===================================================================== */
  /* FX                                                                    */
  /* ===================================================================== */
  function burst(x, y, n, color, speed, life, size) {
    if (S.parts.length > 450) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = speed * (0.3 + Math.random() * 0.7);
      S.parts.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: life * (0.5 + Math.random() * 0.5), size: size * (0.6 + Math.random() * 0.6), color: color });
    }
  }
  function ring(x, y, r0, r1, dur, color, width) {
    S.rings.push({ x: x, y: y, r0: r0, r1: r1, t: 0, dur: dur, color: color, w: width || 2 });
  }
  function zap(x0, y0, x1, y1) {
    const pts = [[x0, y0]], n = Math.max(2, Math.floor(dist(x0, y0, x1, y1) / 22));
    const a = Math.atan2(y1 - y0, x1 - x0), nx = -Math.sin(a), ny = Math.cos(a);
    for (let i = 1; i < n; i++) {
      const t = i / n, off = rand(-9, 9);
      pts.push([lerp(x0, x1, t) + nx * off, lerp(y0, y1, t) + ny * off]);
    }
    pts.push([x1, y1]);
    S.zaps.push({ pts: pts, t: 0, dur: 0.18 });
  }

  /* ===================================================================== */
  /* Enemies                                                               */
  /* ===================================================================== */

  function spawnEnemy(type, x, y, opts) {
    const D = data(), stg = S.stage, breg = REG.boss(type);
    let e;
    if (breg) { // boss stats come from BOSS_REGISTRY (hp fixed, dmg scaled by stage.dmgMul)
      const hp = breg.hp || 3000;
      e = { type: type, boss: true, behavior: type, r: breg.r || 32, hp: hp, maxHp: hp, speed: breg.speed || 60, dmg: (breg.dmg || 30) * stg.dmgMul, tier: breg.tier || 25, spawning: 1.0, phase: 1 };
    } else {
      const def = D.ENEMIES && D.ENEMIES[type];
      if (!def) return undefined;
      const hp = def.hp * stg.hpMul;
      e = { type: type, boss: false, behavior: def.behavior || type, r: def.radius, hp: hp, maxHp: hp, speed: def.speed * rand(0.92, 1.08), dmg: def.dmg * stg.dmgMul, tier: def.shardTier, spawning: 0.45 };
    }
    e.x = x; e.y = y; e.kx = 0; e.ky = 0; e.face = 0; e.t = rand(0, 10);
    e.stun = 0; e.slowT = 0; e.slowMul = 1; e.vuln = 0; e.vulnT = 0; e.flash = 0; e.env = 1; e.orbitCd = 0;
    e.dead = false; e.dir = Math.random() < 0.5 ? 1 : -1; e.cd = rand(0.6, 1.6); e.aimT = 0; e.aimAng = 0; e.fuse = 0;
    if (opts) Object.assign(e, opts);
    S.enemies.push(e);
    return e;
  }

  function spawnPoint(minDistFromPlayer) {
    const m = CFG.arenaMargin + 22;
    for (let k = 0; k < 12; k++) {
      const side = Math.floor(Math.random() * 4);
      let x, y;
      if (side === 0) { x = rand(m, WW - m); y = m; }
      else if (side === 1) { x = rand(m, WW - m); y = WH - m; }
      else if (side === 2) { x = m; y = rand(m, WH - m); }
      else { x = WW - m; y = rand(m, WH - m); }
      if (dist(x, y, S.p.x, S.p.y) > minDistFromPlayer) return { x: x, y: y };
    }
    return { x: m, y: m };
  }

  function pickType() {
    const pool = S.stage.pool;
    let sum = 0;
    for (let i = 0; i < pool.length; i++) sum += CFG.spawnWeights[pool[i]] || 1;
    let r = Math.random() * sum;
    for (let i = 0; i < pool.length; i++) {
      r -= CFG.spawnWeights[pool[i]] || 1;
      if (r <= 0) return pool[i];
    }
    return pool[0];
  }

  function updateSpawns(dt) {
    if (!S.spawnEnabled) return;
    if (S.phase !== 'play') return;
    const stg = S.stage;
    const progress = 1 - S.timeLeft / S.totalTime;
    let rate = stg.spawnRate * (1 + progress * 0.35) * (S.rush ? 2.3 : 1);
    if (S.isBoss) rate *= 0.8;
    S.spawnAcc += rate * dt;
    while (S.spawnAcc >= 1) {
      S.spawnAcc -= 1;
      if (S.enemies.length >= CFG.maxEnemies) continue;
      const pt = spawnPoint(220);
      spawnEnemy(pickType(), pt.x, pt.y);
    }
  }

  function envSlow(e) {
    let m = 1;
    for (let i = 0; i < S.pools.length; i++) {
      const pl = S.pools[i];
      if (pl.kind === 'rot' && dist(e.x, e.y, pl.x, pl.y) < pl.r) m = Math.min(m, 0.55);
    }
    if (S.st.turretSanctuary) {
      for (let i = 0; i < S.braziers.length; i++) {
        const b = S.braziers[i];
        if (dist(e.x, e.y, b.x, b.y) < 92) m = Math.min(m, 0.55);
      }
    }
    return m;
  }

  function moveEnemy(e, dt, vx, vy) {
    const m = e.stun > 0 ? 0 : e.env * (e.slowT > 0 ? e.slowMul : 1);
    e.x += (vx * m + e.kx) * dt; e.y += (vy * m + e.ky) * dt;
    const decay = Math.max(0, 1 - 8 * dt);
    e.kx *= decay; e.ky *= decay;
    pushOutPillars(e); clampArena(e);
  }

  function chaseVec(e, mul, wobble) {
    const p = S.p;
    let a = Math.atan2(p.y - e.y, p.x - e.x);
    if (wobble) a += Math.sin(e.t * wobble) * 0.5;
    e.face = a;
    return { x: Math.cos(a) * e.speed * mul, y: Math.sin(a) * e.speed * mul };
  }


  function updateEnemies(dt) {
    const p = S.p;
    for (let i = 0; i < S.enemies.length; i++) {
      const e = S.enemies[i];
      if (e.dead) continue;
      e.t += dt;
      if (e.flash > 0) e.flash -= dt;
      if (e.stun > 0) e.stun -= dt;
      if (e.slowT > 0) e.slowT -= dt;
      if (e.vulnT > 0) { e.vulnT -= dt; if (e.vulnT <= 0) e.vuln = 0; }
      if (e.orbitCd > 0) e.orbitCd -= dt;
      if (e.spawning > 0) { e.spawning -= dt; continue; }
      e.env = envSlow(e);
      const beh = e.boss ? REG.boss(e.type) : REG.beh(e.behavior);
      if (beh && typeof beh.update === 'function') plug(beh, 'update', e, dt, API);
      else if (!e.boss) API.chase(e, dt, 1);
      if (e.dead) continue;
      // contact damage (bombers only hurt via explosion)
      if (!(beh && beh.noContact) && e.stun <= 0 && live()) {
        if (dist(e.x, e.y, p.x, p.y) < e.r + p.r * 0.8) {
          if (hurtPlayer(e.dmg, e.x, e.y) && S.st.thorns) {
            damageEnemy(e, 8 + S.st.dmg * 0.8, { src: 'thorns', ignoreShield: true });
          }
        }
      }
    }
    // soft separation
    const arr = S.enemies;
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      if (a.dead || a.boss) continue;
      for (let j = i + 1; j < arr.length; j++) {
        const b = arr[j];
        if (b.dead) continue;
        const dx = b.x - a.x, dy = b.y - a.y, min = (a.r + b.r) * 0.8, d2 = dx * dx + dy * dy;
        if (d2 < min * min && d2 > 0.01) {
          const d = Math.sqrt(d2), push = (min - d) * 0.5;
          a.x -= dx / d * push; a.y -= dy / d * push;
          if (!b.boss) { b.x += dx / d * push; b.y += dy / d * push; clampArena(b); }
          clampArena(a);
        }
      }
    }
  }

  /* ===================================================================== */
  /* CONTENT API (documented in CONTENT_API.md) - the single `api` object   */
  /* ===================================================================== */
  const API = {
    arena: { w: CFG.worldW, h: CFG.worldH, margin: CFG.arenaMargin },
    get player() { return S.p; },
    get enemies() { return S.enemies; },
    get pillars() { return S.pillars; },
    get stage() { return S.stage; },
    get stats() { return S.st; },
    get time() { return S.t; },
    get phase() { return S.phase; },
    get isBoss() { return S.isBoss; },
    util: { TAU: TAU, rand: rand, clamp: clamp, dist: dist, angDiff: angDiff, lerp: lerp },
    glow: function (c, x, y, r, color, alpha) { glow(c, x, y, r, color, alpha); },
    getBiome: function () { return S.biome; },

    spawnProjectile: function (x, y, ang, speed, r, dmg, o) {
      o = o || {};
      if (o.kind === 'arrow') {
        if (S.arrows.length > 140) return null;
        const a = { x: x, y: y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, a: ang, dmg: dmg, r: r || 5, life: o.life || 3, col: o.col || '#7be8f0' };
        S.arrows.push(a);
        return a;
      }
      const q = addProj(x, y, ang, speed, r, dmg);
      if (o.life) q.life = o.life;
      if (o.curve) q.curve = o.curve;
      if (o.col) q.col = o.col;
      return q;
    },
    spawnTelegraphCircle: function (x, y, r, dur, o) { o = o || {}; return addTel({ k: 'c', x: x, y: y, r: r, dur: dur, dmg: o.dmg || 0, horn: !!o.horn, fn: o.onFire }); },
    spawnTelegraphLane: function (x, y, ang, len, w, dur, o) { o = o || {}; return addTel({ k: 'l', x: x, y: y, a: ang, len: len, w: w, dur: dur, dmg: o.dmg || 0, horn: !!o.horn, fn: o.onFire }); },
    spawnTelegraphWedge: function (x, y, ang, half, R, dur, o) { o = o || {}; return addTel({ k: 'w', x: x, y: y, a: ang, half: half, R: R, dur: dur, dmg: o.dmg || 0, horn: !!o.horn, fn: o.onFire }); },
    spawnBeam: function (x, y, ang, len, w, dmg) { BZ().beam = { x: x, y: y, a: ang, len: len, w: w, dmg: dmg }; },
    clearBeam: function () { if (S.bz) S.bz.beam = null; },
    spawnFireZone: function (x, y, r, life, dmg) { addFire(x, y, r, life, dmg); },
    addPool: function (kind, x, y, r, life, o) { S.pools.push({ kind: kind, x: x, y: y, r: r, t: life, max: life, tick: 0, dmg: (o && o.dmg) || 0 }); },
    spawnMinion: function (type, x, y) {
      if (S.enemies.length >= CFG.maxEnemies + 6) return undefined;
      const q = spawnEnemy(type, clamp(x, 40, WW - 40), clamp(y, 40, WH - 40));
      if (q) burst(q.x, q.y, 10, '#ff3a2a', 140, 0.5, 3);
      return q;
    },
    shatterPillarsAt: function (x, y, r, amt) { bzShatter(x, y, r, amt); },
    rayToPillar: rayToPillar,
    arenaRayLen: arenaRayLen,

    damagePlayer: function (amt, sx, sy) { return hurtPlayer(amt, sx, sy); },
    dotPlayer: function (amt) { dotPlayer(amt); },
    slowPlayer: function (sec) { S.slowT = Math.max(S.slowT, sec); },
    pushPlayer: function (dx, dy) { S.p.x += dx; S.p.y += dy; pushOutPillars(S.p); clampArena(S.p); },
    setIceSlip: function (active, slideFactor) {
      S.iceSlip = !!active;
      if (active) S.iceSlide = slideFactor === undefined ? 0.92 : clamp(slideFactor, 0, 0.98);
    },
    applyPlayerSlow: function (factor, duration) {
      const p = S.p;
      if (!live() || p.dashT > 0 || p.inv > 0) return;
      const d = Math.max(0, duration || 0);
      if (d <= 0) return;
      const f = clamp(factor === undefined ? 0.7 : factor, 0.35, 1);
      p.chillMul = p.chillTimer > 0 ? Math.min(p.chillMul, f) : f;
      p.chillTimer = Math.max(p.chillTimer, d);
    },
    knockbackPlayer: function (vx, vy, wallDamage, stunSec) {
      const p = S.p;
      if (!live() || p.dashT > 0 || p.inv > 0) return;
      p.kbx = vx || 0; p.kby = vy || 0;
      p.kbWallDmg = Math.max(0, wallDamage || 0);
      p.kbStun = Math.max(0, stunSec || 0);
    },
    nudgeProjectiles: function (dx, dy) {
      for (let i = 0; i < S.bolts.length; i++) { S.bolts[i].x += dx; S.bolts[i].y += dy; }
      for (let i = 0; i < S.arrows.length; i++) { S.arrows[i].x += dx; S.arrows[i].y += dy; }
      if (S.bz) for (let i = 0; i < S.bz.proj.length; i++) { S.bz.proj[i].x += dx; S.bz.proj[i].y += dy; }
    },
    dealEnemyDamage: function (e, amt, o) { return damageEnemy(e, amt, o); },
    hitCircle: hitC, hitLane: hitL, hitWedge: hitW,

    chase: function (e, dt, mul, wobble) { const v = chaseVec(e, mul === undefined ? 1 : mul, wobble || 0); moveEnemy(e, dt, v.x, v.y); },
    move: moveEnemy,

    addShake: function (v) { S.shake = Math.max(S.shake, v); },
    addParticles: burst,
    addRing: ring,
    showBanner: function (title, line, ms) { banner(title, line, ms); },
    playSfx: function (name) { Audio.play(name); },
    setEclipse: function (b) { BZ().eclipse = !!b; },
    setGustDir: function (dx, dy) { S.gust = (dx || dy) ? (dy < 0 ? 'N' : dy > 0 ? 'S' : '') + (dx > 0 ? 'E' : dx < 0 ? 'W' : '') : ''; }
  };

  /* ---- shared boss toolkit: telegraphs / projectiles / fire patches / beam ---- */
  // Every hazard stores the exact geometry that is both drawn (drawBossFx) and hit-tested (hitC/hitL/hitW).
  function BZ() { return S.bz || (S.bz = { tel: [], proj: [], fire: [], beam: null, eclipse: false, eclipseK: 0 }); }
  function bzClear() {
    const bz = S.bz;
    if (bz) { bz.tel.length = 0; bz.proj.length = 0; bz.fire.length = 0; bz.beam = null; bz.eclipse = false; }
  }
  function hitC(x, y, r) { return dist(x, y, S.p.x, S.p.y) < r + S.p.r * 0.8; }
  function hitL(x, y, a, len, w) { // rectangle: from (x,y) along a, length len, width w
    const p = S.p, dx = p.x - x, dy = p.y - y, ca = Math.cos(a), sa = Math.sin(a);
    const u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
    return Math.hypot(u - clamp(u, 0, len), v - clamp(v, -w / 2, w / 2)) < p.r * 0.8;
  }
  function hitW(x, y, a, half, R) { // pie wedge: center (x,y), facing a, +-half, radius R
    const p = S.p, d = dist(x, y, p.x, p.y);
    if (d > R + p.r * 0.8) return false;
    if (d < p.r) return true;
    return Math.abs(angDiff(a, Math.atan2(p.y - y, p.x - x))) < half + Math.asin(Math.min(1, p.r * 0.8 / d));
  }
  function addTel(o) {
    o.t = o.t || 0; o.dmg = o.dmg || 0;
    BZ().tel.push(o);
    if (o.horn) Audio.play('horn');
    return o;
  }
  function addFire(x, y, r, life, dmg) {
    const f = BZ().fire;
    if (f.length > 40) f.shift();
    f.push({ x: x, y: y, r: r, t: life, max: life, dmg: dmg, tick: 0.2 });
  }
  function addProj(x, y, a, sp, r, dmg, o) {
    const q = { x: x, y: y, a: a, sp: sp, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: r, dmg: dmg, life: 4, curve: 0, col: '#ff2850' };
    if (o) Object.assign(q, o);
    BZ().proj.push(q);
    return q;
  }
  function bzShatter(x, y, r, amt) { // heavy hit: stone burst on every intact pillar it overlaps, then break them
    for (let i = 0; i < S.pillars.length; i++) {
      const pl = S.pillars[i];
      if (!pl.broken && dist(x, y, pl.x, pl.y) < r + pl.r) {
        burst(pl.x, pl.y, 22, '#a69cb4', 280, 0.9, 5);
        burst(pl.x, pl.y, 14, '#4a4456', 200, 1.1, 6);
        ring(pl.x, pl.y, 8, 70, 0.3, '#c0b6cc', 3);
      }
    }
    shatterPillars(x, y, r, amt);
  }
  function arenaRayLen(x, y, a, m, max) {
    const dx = Math.cos(a), dy = Math.sin(a);
    const tx = dx > 0.001 ? (WW - m - x) / dx : dx < -0.001 ? (m - x) / dx : 1e9;
    const ty = dy > 0.001 ? (WH - m - y) / dy : dy < -0.001 ? (m - y) / dy : 1e9;
    return Math.max(0, Math.min(max, tx, ty));
  }
  function bossBanner(e, key) {
    const L = (data().LORE || {})[e.type] || {};
    banner((L.name || 'Boss') + (L.epithet ? ' - ' + L.epithet : ''), L[key] || '', 2600);
  }

  function fireTel(t) {
    if (t.dmg > 0) {
      const hit = t.k === 'c' ? hitC(t.x, t.y, t.r) : t.k === 'l' ? hitL(t.x, t.y, t.a, t.len, t.w) : hitW(t.x, t.y, t.a, t.half, t.R);
      if (hit) hurtPlayer(t.dmg, t.x, t.y);
    }
    if (t.fn) plug(t, 'fn', t);
  }

  function updateBossFx(dt) {
    const bz = S.bz;
    if (!bz) return;
    const want = bz.eclipse ? 1 : 0;
    bz.eclipseK = clamp(bz.eclipseK + clamp(want - bz.eclipseK, -dt * 1.5, dt * 0.9), 0, 1);
    if (S.phase !== 'play') return;
    const p = S.p;
    for (let i = bz.tel.length - 1; i >= 0; i--) {
      const t = bz.tel[i];
      t.t += dt;
      if (t.t >= t.dur) { bz.tel.splice(i, 1); fireTel(t); }
    }
    for (let i = bz.proj.length - 1; i >= 0; i--) {
      const q = bz.proj[i];
      if (q.curve) { q.a += q.curve * dt; q.vx = Math.cos(q.a) * q.sp; q.vy = Math.sin(q.a) * q.sp; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt;
      let kill = q.life <= 0 || q.x < -30 || q.y < -30 || q.x > WW + 30 || q.y > WH + 30;
      for (let k = 0; k < S.pillars.length && !kill; k++) {
        const pl = S.pillars[k];
        if (!pl.broken && dist(q.x, q.y, pl.x, pl.y) < pl.r + q.r * 0.5) { kill = true; burst(q.x, q.y, 5, '#8a8296', 90, 0.3, 2); }
      }
      if (!kill && dist(q.x, q.y, p.x, p.y) < q.r + p.r * 0.8 && hurtPlayer(q.dmg, q.x, q.y)) kill = true;
      if (kill) bz.proj.splice(i, 1);
    }
    for (let i = bz.fire.length - 1; i >= 0; i--) {
      const f = bz.fire[i];
      f.t -= dt; f.tick -= dt;
      if (f.tick <= 0) { f.tick = 0.4; if (hitC(f.x, f.y, f.r)) hurtPlayer(f.dmg, f.x, f.y); }
      if (f.t <= 0) bz.fire.splice(i, 1);
    }
    const b = bz.beam;
    if (b && hitL(b.x, b.y, b.a, b.len, b.w)) hurtPlayer(b.dmg, b.x, b.y);
  }

  function bossDefeatFx(e) {
    bossBanner(e, 'defeat');
    burst(e.x, e.y, 70, '#ff4a2a', 380, 1.0, 5);
    burst(e.x, e.y, 40, '#c9c2b0', 300, 1.1, 4);
    ring(e.x, e.y, 10, 260, 0.6, '#ff6a3a', 6);
    ring(e.x, e.y, 10, 160, 0.45, '#ffffff', 3);
    for (let i = 0; i < S.pillars.length; i++) if (!S.pillars[i].broken) damagePillar(i, 9999);
    bzClear();
    plug(REG.boss(e.type), 'onDefeat', e, API);
  }


  /* ===================================================================== */
  /* Damage / kills / drops                                                */
  /* ===================================================================== */
  function playerDmg() { return S.st.dmg * (S.p.surge > 0 ? 1.15 : 1); }

  function nearestEnemy(x, y, maxD, skip) {
    let best = null, bd = maxD * maxD;
    for (let i = 0; i < S.enemies.length; i++) {
      const e = S.enemies[i];
      if (e.dead || e.spawning > 0 || e === skip) continue;
      const d2 = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
      if (d2 < bd) { bd = d2; best = e; }
    }
    return best;
  }

  function damageEnemy(e, amt, o) {
    o = o || {};
    if (e.dead || e.spawning > 0) return 0;
    const st = S.st;
    const bb = o.ignoreShield || e.boss || o.ang === undefined ? null : REG.beh(e.behavior);
    if (bb && typeof bb.blocks === 'function') {
      if (plug(bb, 'blocks', e, o.ang)) {
        burst(e.x + Math.cos(e.face) * e.r, e.y + Math.sin(e.face) * e.r, 4, '#bfe3ff', 140, 0.25, 2);
        Audio.play('hit');
        return BLOCKED;
      }
    }
    amt *= 1 + e.vuln;
    if (st.execBonus && e.hp < e.maxHp * 0.4) amt *= 1 + st.execBonus;
    e.hp -= amt; e.flash = 0.08;
    if (o.bolt) {
      S.p.hits++;
      if (st.tempoHex && S.p.hits % 4 === 0) { e.vuln = 0.15; e.vulnT = 4; }
    }
    if (o.kb) {
      const res = e.boss ? 0.1 : e.type === 'brute' ? 0.4 : 1;
      const a = o.kbAng !== undefined ? o.kbAng : Math.atan2(e.y - S.p.y, e.x - S.p.x);
      e.kx += Math.cos(a) * o.kb * res; e.ky += Math.sin(a) * o.kb * res;
    }
    if (o.slow) { e.slowT = Math.max(e.slowT, o.slowT || 1); e.slowMul = Math.min(e.slowMul, o.slow); }
    if (o.stun && !e.boss) e.stun = Math.max(e.stun, o.stun);
    burst(e.x, e.y, o.crit ? 6 : 2, o.crit ? '#ffe28a' : '#d9d3c1', 110, 0.3, 2);
    Audio.play(o.crit ? 'crit' : 'hit');
    if (e.hp <= 0) killEnemy(e, o.src);
    return amt;
  }

  function aoeDamage(x, y, r, dmg, o) {
    o = Object.assign({ ignoreShield: true, kb: 0 }, o || {});
    for (let i = 0; i < S.enemies.length; i++) {
      const e = S.enemies[i];
      if (e.dead || e.spawning > 0) continue;
      if (dist(x, y, e.x, e.y) < r + e.r) {
        const oo = Object.assign({}, o);
        if (oo.kb) oo.kbAng = Math.atan2(e.y - y, e.x - x);
        damageEnemy(e, dmg, oo);
      }
    }
  }

  function dropShard(x, y, tier) {
    S.shards.push({ x: x + rand(-8, 8), y: y + rand(-8, 8), tier: tier, life: CFG.shardLife, vac: false, t: rand(0, 6) });
  }

  function killEnemy(e, src) {
    if (e.dead) return;
    e.dead = true;
    S.kills++;
    const st = S.st;
    burst(e.x, e.y, e.boss ? 40 : 12, e.type === 'bomber' ? '#ff9a3a' : '#c9c2b0', 170, 0.6, 3);
    // shards
    if (e.boss) { const br = REG.boss(e.type), cores = (br && br.cores) || 6; for (let i = 0; i < cores; i++) dropShard(e.x, e.y, 25); }
    else dropShard(e.x, e.y, e.tier);
    // floor orbs
    const elite = e.tier >= 5;
    if (!e.boss && S.orbs.length < 2 && Math.random() < (elite ? 0.12 : 0.025)) {
      S.orbs.push({ x: e.x, y: e.y, kind: ['heal', 'magnet', 'rage'][Math.floor(Math.random() * 3)], life: 12, t: 0 });
    }
    // leech
    if (st.leechChance && Math.random() < st.leechChance) healPlayer(st.leechAmt, true);
    // Cursed Blast
    if (st.blastLevel && S.blastDepth < 3) {
      S.blastDepth++;
      let pct = st.blastPct;
      if (st.syn && st.syn.ash_plague && src === 'turret') pct *= 1.5;
      ring(e.x, e.y, 6, st.blastRadius, 0.3, '#a030d0', 3);
      burst(e.x, e.y, 12, '#a030d0', 150, 0.5, 3);
      aoeDamage(e.x, e.y, st.blastRadius, e.maxHp * pct, { src: src });
      if (st.cursedRot) S.pools.push({ kind: 'rot', x: e.x, y: e.y, r: st.blastRadius * 0.8, t: 3, max: 3 });
      S.blastDepth--;
    }
    if (!e.boss) plug(REG.beh(e.behavior), 'onDeath', e, API);
    if (e.boss) { S.bossDead = true; bossDefeatFx(e); Audio.play('boom'); S.shake = 14; endRun(true); }
  }

  function healPlayer(amt, fromLeech) {
    const p = S.p, st = S.st;
    const room = p.maxHp - p.hp;
    p.hp += Math.min(room, amt);
    const over = amt - room;
    if (over > 0 && st.soulWard) p.shield = Math.min(p.shieldMax, p.shield + over);
    if (fromLeech && st.sanguineSurge) p.surge = 2;
    burst(p.x, p.y, 6, '#6fe08a', 80, 0.5, 2);
  }

  function hurtPlayer(amt, sx, sy) {
    const p = S.p, st = S.st;
    if (!live() || p.inv > 0) return false;
    if (st.ironShell && p.still > 0.15) amt *= 1 - st.ironShell;
    amt = Math.max(1, Math.round(amt));
    if (p.shield > 0) { const ab = Math.min(p.shield, amt); p.shield -= ab; amt -= ab; }
    p.hp -= amt;
    p.inv = CFG.hurtIframes; p.hurtT = CFG.hurtIframes;
    S.shake = Math.max(S.shake, 6); S.hurtFlash = 0.35;
    burst(p.x, p.y, 10, '#b02030', 150, 0.5, 3);
    Audio.play('hurt');
    if (p.hp <= 0) { p.hp = 0; endRun(false); return true; }
    if (st.syn && st.syn.last_stand && p.hp < p.maxHp * 0.4 && p.lastStandT <= 0) {
      p.lastStandT = 6; novaBlast(true);
    }
    return true;
  }

  /* ===================================================================== */
  /* Player update                                                         */
  /* ===================================================================== */
  function tryDash() {
    if (!S || !S.running || S.paused || !live()) return false;
    const p = S.p, st = S.st;
    if (p.dashCdT > 0 || p.dashT > 0 || p.stunT > 0) return false;
    const mv = readMove();
    let dx = mv.x, dy = mv.y;
    if (!mv.mag) { dx = Math.cos(p.face); dy = Math.sin(p.face); }
    p.dashT = CFG.dashDur; p.dvx = dx * CFG.dashSpeed; p.dvy = dy * CFG.dashSpeed; p.ghostT = 0;
    p.vx = 0; p.vy = 0; p.kbx = 0; p.kby = 0; p.kbWallDmg = 0; p.kbStun = 0;
    p.dashCdT = CFG.dashCd;
    p.inv = Math.max(p.inv, CFG.dashDur + 0.03, st.dashIframes || 0); // i-frames; enemies & projectiles pass through
    Audio.play('dash');
    burst(p.x, p.y, 8, '#9c8f78', 90, 0.3, 2);
    if (st.slipstream) {
      for (let i = 0; i < S.enemies.length; i++) {
        const e = S.enemies[i];
        if (!e.dead && dist(e.x, e.y, p.x, p.y) < 130) { e.slowT = Math.max(e.slowT, 2); e.slowMul = Math.min(e.slowMul, 0.5); }
      }
      ring(p.x, p.y, 10, 130, 0.3, '#7fd0ff', 2);
    }
    return true;
  }

  function updatePlayer(dt) {
    const p = S.p, st = S.st;
    const mv = readMove();
    if (p.chillTimer > 0) { p.chillTimer = Math.max(0, p.chillTimer - dt); if (p.chillTimer <= 0) p.chillMul = 1; }
    if (p.stunT > 0) p.stunT = Math.max(0, p.stunT - dt);
    const speedMul = (p.rage > 0 ? 1.4 : 1) * (S.slowT > 0 ? 0.75 : 1) * (p.chillTimer > 0 ? p.chillMul : 1);
    if (S.slowT > 0) S.slowT -= dt;
    if (p.inv > 0) p.inv -= dt;
    if (p.hurtT > 0) p.hurtT -= dt;
    if (p.dashCdT > 0) p.dashCdT -= dt;
    if (p.rage > 0) p.rage -= dt;
    if (p.surge > 0) p.surge -= dt;
    if (p.lastStandT > 0) p.lastStandT -= dt;
    p.still = mv.mag > 0 ? 0 : p.still + dt;

    if (input.dashQ) {
      input.dashQ = false;
      tryDash();
    }
    if (p.dashT > 0) {
      p.vx = 0; p.vy = 0;
      // crisp dash burst: sub-stepped so it stops cleanly AT intact pillars / arena edges (never tunnels)
      const adv = Math.min(dt, p.dashT), len = Math.hypot(p.dvx, p.dvy) * adv, n = Math.max(1, Math.ceil(len / 5));
      const sx = p.dvx * adv / n, sy = p.dvy * adv / n, m = CFG.arenaMargin + p.r;
      let stopped = false;
      for (let k = 0; k < n && !stopped; k++) {
        const nx = p.x + sx, ny = p.y + sy;
        if (nx < m || nx > WW - m || ny < m || ny > WH - m) { p.x = clamp(nx, m, WW - m); p.y = clamp(ny, m, WH - m); stopped = true; break; }
        for (let i = 0; i < S.pillars.length; i++) {
          const pl = S.pillars[i];
          if (!pl.broken && dist(nx, ny, pl.x, pl.y) < pl.r + p.r * 0.8 - 0.5) { stopped = true; break; }
        }
        if (!stopped) { p.x = nx; p.y = ny; }
      }
      p.dashT -= dt;
      p.ghostT -= dt;
      if (p.ghostT <= 0) { p.ghostT = 0.025; S.ghosts.push({ x: p.x, y: p.y, face: p.face, t: 0, life: 0.24 }); }
      if (stopped) { p.dashT = 0; burst(p.x, p.y, 6, '#9c8f78', 80, 0.25, 2); }
    } else {
      const kbSp = Math.hypot(p.kbx, p.kby);
      if (kbSp > 15) {
        const n = Math.max(1, Math.ceil(kbSp * dt / 8)), sx = p.kbx * dt / n, sy = p.kby * dt / n, m = CFG.arenaMargin + p.r;
        let slammed = false;
        for (let k = 0; k < n && !slammed; k++) {
          const nx = p.x + sx, ny = p.y + sy;
          if (nx <= m || nx >= WW - m || ny <= m || ny >= WH - m) { p.x = clamp(nx, m, WW - m); p.y = clamp(ny, m, WH - m); slammed = true; break; }
          for (let i = 0; i < S.pillars.length; i++) {
            const pl = S.pillars[i];
            if (!pl.broken && dist(nx, ny, pl.x, pl.y) < pl.r + p.r * 0.8) { slammed = true; break; }
          }
          if (!slammed) { p.x = nx; p.y = ny; }
        }
        if (slammed) {
          const wd = p.kbWallDmg, ws = p.kbStun;
          p.kbx = 0; p.kby = 0; p.kbWallDmg = 0; p.kbStun = 0; p.vx = 0; p.vy = 0;
          if (wd > 0 && live()) {
            if (!hurtPlayer(wd, p.x, p.y) && p.hp > 0) {
              let amt = st.ironShell && p.still > 0.15 ? wd * (1 - st.ironShell) : wd;
              amt = Math.max(1, Math.round(amt));
              if (p.shield > 0) { const ab = Math.min(p.shield, amt); p.shield -= ab; amt -= ab; }
              p.hp -= amt; p.hurtT = Math.max(p.hurtT, 0.35); S.hurtFlash = Math.max(S.hurtFlash, 0.35);
              Audio.play('hurt');
              if (p.hp <= 0) { p.hp = 0; endRun(false); }
            }
          }
          if (ws > 0) p.stunT = Math.max(p.stunT, ws);
          S.shake = Math.max(S.shake, 11);
          burst(p.x, p.y, 18, '#d8d0e0', 220, 0.55, 3.5);
          ring(p.x, p.y, 6, 48, 0.25, '#e8e0f0', 2.5);
          Audio.play('boom');
        } else {
          const dec = Math.max(0, 1 - 6.5 * dt);
          p.kbx *= dec; p.kby *= dec;
        }
      } else if (kbSp > 0) { p.kbx = 0; p.kby = 0; p.kbWallDmg = 0; p.kbStun = 0; }
      const ctrl = p.stunT > 0 ? 0 : (Math.hypot(p.kbx, p.kby) > 80 ? 0.25 : 1);
      const tvx = mv.x * mv.mag * st.moveSpeed * speedMul * ctrl;
      const tvy = mv.y * mv.mag * st.moveSpeed * speedMul * ctrl;
      if (S.iceSlip && p.stunT <= 0) {
        const k = 1 - Math.pow(clamp(S.iceSlide, 0, 0.98), dt * 60);
        p.vx = lerp(p.vx, tvx, k); p.vy = lerp(p.vy, tvy, k);
      } else {
        p.vx = tvx; p.vy = tvy;
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    p.mvx = mv.x * mv.mag; p.mvy = mv.y * mv.mag;
    pushOutPillars(p); clampArena(p);
    if (live() && p.stunT <= 0 && mv.mag > 0) p.face = Math.atan2(mv.y, mv.x);
  }

  /* ===================================================================== */
  /* Combat systems                                                        */
  /* ===================================================================== */
  /* ===================================================================== */
  /* Biome hazards: dispatched to window.BIOME_HAZARDS (see initHazards)  */
  /* ===================================================================== */

  function dotPlayer(amt) { // armor-respecting damage over time (no i-frames)
    const p = S.p, st = S.st;
    if (!live() || p.inv > 0 || p.hp <= 0) return;
    if (st.ironShell && p.still > 0.15) amt *= 1 - st.ironShell;
    amt = Math.max(1, Math.round(amt));
    if (p.shield > 0) { const ab = Math.min(p.shield, amt); p.shield -= ab; amt -= ab; }
    if (amt > 0) p.hp -= amt;
    S.hurtFlash = Math.max(S.hurtFlash, 0.15);
    burst(p.x, p.y, 4, '#ff7a2a', 90, 0.4, 2);
    Audio.play('hit');
    if (p.hp <= 0) { p.hp = 0; endRun(false); }
  }


  function initHazards() {
    S.haz = []; S.hzOff = false;
    const ids = S.biome.hazards || [];
    for (let i = 0; i < ids.length; i++) {
      const h = REG.hz(ids[i]);
      if (!h) continue;
      const st = plug(h, 'init', API);
      S.haz.push({ h: h, st: st === undefined ? {} : st });
    }
  }

  function updateHazards(dt) {
    S.iceSlip = false;
    if (S.hzOff || !S.haz.length || !live()) return;
    for (let i = 0; i < S.haz.length; i++) plug(S.haz[i].h, 'update', dt, API, S.haz[i].st);
  }

  function makeBolt(x, y, ang, dmg, o) {
    const b = { x: x, y: y, vx: Math.cos(ang) * (o.speed || S.st.projSpeed), vy: Math.sin(ang) * (o.speed || S.st.projSpeed), a: ang, dmg: dmg, r: o.r || 5, pierce: o.pierce || 0, life: o.life || 1.2, hit: [], crit: !!o.crit };
    Object.assign(b, o);
    S.bolts.push(b);
    return b;
  }

  function fireVolley(target) {
    const p = S.p, st = S.st;
    const base = Math.atan2(target.y - p.y, target.x - p.x);
    p.face = base;
    const n = st.bolts;
    const tight = st.twinFan ? Math.min(2, n) : 0;
    const fan = n - tight;
    const step = st.wideWard ? 0.24 : 0.15;
    const angs = [];
    for (let i = 0; i < fan; i++) angs.push(base + (i - (fan - 1) / 2) * step);
    if (tight >= 1) angs.push(base - 0.05);
    if (tight >= 2) angs.push(base + 0.05);
    for (let i = 0; i < angs.length; i++) {
      const crit = Math.random() < st.critChance;
      makeBolt(p.x + Math.cos(angs[i]) * 12, p.y + Math.sin(angs[i]) * 12, angs[i], playerDmg() * (crit ? st.critMul : 1), {
        pierce: st.pierce, crit: crit, owner: 'player',
        kb: st.wideWard ? 150 : st.concussive ? 120 : 0,
        slow: st.concussive ? 0.5 : 0, slowT: 0.6
      });
    }
    Audio.play('bolt');
  }

  function updateBolts(dt) {
    const st = S.st;
    for (let i = 0; i < S.bolts.length; i++) {
      const b = S.bolts[i];
      if (b.homing) {
        const t = nearestEnemy(b.x, b.y, 300);
        if (t) {
          const want = Math.atan2(t.y - b.y, t.x - b.x), sp = Math.hypot(b.vx, b.vy);
          b.a += clamp(angDiff(b.a, want), -6 * dt, 6 * dt);
          b.vx = Math.cos(b.a) * sp; b.vy = Math.sin(b.a) * sp;
        }
      }
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (b.life <= 0 || b.x < 0 || b.y < 0 || b.x > WW || b.y > WH) { b.dead = true; continue; }
      for (let j = 0; j < S.enemies.length; j++) {
        const e = S.enemies[j];
        if (e.dead || e.spawning > 0 || b.hit.indexOf(e) >= 0) continue;
        if (dist(b.x, b.y, e.x, e.y) < e.r + b.r) {
          const res = damageEnemy(e, b.dmg, {
            bolt: true, crit: b.crit, ang: b.a, src: b.src || 'bolt', kb: b.kb, slow: b.slow, slowT: b.slowT
          });
          if (res === BLOCKED) { b.dead = true; break; }
          b.hit.push(e);
          if (b.crit) {
            if (st.piercingDread) { e.slowT = Math.max(e.slowT, 1.5); e.slowMul = Math.min(e.slowMul, 0.5); }
            if (st.syn && st.syn.storm_edge) chainLightning(e, 1, b.dmg * 0.65 / Math.max(1, st.critMul), 0, true);
          }
          if (b.chill && Math.random() < b.chill) { e.slowT = Math.max(e.slowT, 2); e.slowMul = Math.min(e.slowMul, 0.5); }
          if (b.splash) { ring(b.x, b.y, 4, b.splash, 0.2, '#ffb060', 2); aoeDamage(b.x, b.y, b.splash, b.dmg * 0.5, { src: b.src }); }
          if (b.pierce-- <= 0) { b.dead = true; break; }
        }
      }
    }
    S.bolts = S.bolts.filter(function (b) { return !b.dead; });
  }

  function chainLightning(start, jumps, dmg, stun, fromEnemy) {
    const p = S.p, st = S.st;
    const hit = [start];
    let cur = start;
    if (!fromEnemy) zap(p.x, p.y, start.x, start.y);
    damageEnemy(start, dmg, { ignoreShield: true, src: 'lightning', stun: stun });
    for (let j = 0; j < jumps; j++) {
      let best = null, bd = 190 * 190;
      for (let i = 0; i < S.enemies.length; i++) {
        const e = S.enemies[i];
        if (e.dead || e.spawning > 0 || hit.indexOf(e) >= 0) continue;
        const d2 = (e.x - cur.x) * (e.x - cur.x) + (e.y - cur.y) * (e.y - cur.y);
        if (d2 < bd) { bd = d2; best = e; }
      }
      if (!best) break;
      zap(cur.x, cur.y, best.x, best.y);
      damageEnemy(best, dmg, { ignoreShield: true, src: 'lightning', stun: stun });
      hit.push(best); cur = best;
    }
    Audio.play('lightning');
  }

  function novaBlast(free) {
    const p = S.p, st = S.st;
    if (!st.novaLevel) return;
    const r = st.novaRadius;
    ring(p.x, p.y, 10, r, 0.35, '#ff8a3a', 5);
    burst(p.x, p.y, 24, '#ff8a3a', 240, 0.6, 3);
    Audio.play('nova');
    const dmg = playerDmg() * st.novaDmgMul;
    for (let i = 0; i < S.enemies.length; i++) {
      const e = S.enemies[i];
      if (e.dead || e.spawning > 0 || dist(p.x, p.y, e.x, e.y) > r + e.r) continue;
      damageEnemy(e, dmg, { ignoreShield: true, src: 'nova', kb: 180, kbAng: Math.atan2(e.y - p.y, e.x - p.x) });
      if (st.ashVeil && Math.random() < st.ashVeil) { e.slowT = Math.max(e.slowT, 2); e.slowMul = Math.min(e.slowMul, 0.5); }
    }
    for (let i = S.arrows.length - 1; i >= 0; i--) if (dist(p.x, p.y, S.arrows[i].x, S.arrows[i].y) < r) S.arrows.splice(i, 1);
  }

  function updateCombat(dt) {
    const p = S.p, st = S.st;
    if (!live()) return;
    // soul bolts
    p.fireT -= dt;
    const target = nearestEnemy(p.x, p.y, 700);
    if (target && p.fireT <= 0) {
      fireVolley(target);
      p.fireT += 1 / (st.fireRate * (p.rage > 0 ? 1.4 : 1));
      if (p.fireT < -0.1) p.fireT = 0;
    } else if (!target && p.fireT < 0) p.fireT = 0;
    if (target && !p.mvx && !p.mvy) p.face = Math.atan2(target.y - p.y, target.x - p.x);
    // chain lightning
    if (st.chainLevel) {
      p.chainT -= dt;
      if (p.chainT <= 0) {
        const t = nearestEnemy(p.x, p.y, 420);
        if (t) { p.chainT = st.chainCd; chainLightning(t, st.chainCount, playerDmg() * st.chainDmgMul, st.staticBind); }
        else p.chainT = 0.2;
      }
    }
    // ember nova
    if (st.novaLevel) {
      p.novaT -= dt;
      if (p.novaT <= 0) {
        if (nearestEnemy(p.x, p.y, st.novaRadius + 40)) { p.novaT = st.novaCd; novaBlast(false); }
        else p.novaT = 0.25;
      }
    }
    updateOrbit(dt);
    updateWisps(dt);
    updateTurrets(dt);
    // tether pulse
    if (st.tetherPulse) {
      p.tetherT -= dt;
      if (p.tetherT <= 0) {
        p.tetherT = 3;
        ring(p.x, p.y, 10, 150, 0.4, '#7fe0ff', 3);
        for (let i = 0; i < S.shards.length; i++) if (dist(p.x, p.y, S.shards[i].x, S.shards[i].y) < st.magnetRadius * 2.2) S.shards[i].vac = true;
        for (let i = 0; i < S.enemies.length; i++) {
          const e = S.enemies[i];
          if (!e.dead && dist(p.x, p.y, e.x, e.y) < 150) { e.slowT = Math.max(e.slowT, 1.5); e.slowMul = Math.min(e.slowMul, 0.5); }
        }
      }
    }
  }

  function orbitPositions() {
    const st = S.st, out = [];
    for (let i = 0; i < st.orbitCount; i++) {
      const a = S.p.orbitA + i * TAU / st.orbitCount;
      out.push({ x: S.p.x + Math.cos(a) * 64, y: S.p.y + Math.sin(a) * 64, a: a });
    }
    return out;
  }

  function updateOrbit(dt) {
    const st = S.st, p = S.p;
    if (!st.orbitLevel) return;
    p.orbitA += st.orbitSpeed * dt;
    const blades = orbitPositions();
    const dmg = playerDmg() * st.orbitDmgMul;
    for (let b = 0; b < blades.length; b++) {
      const bl = blades[b];
      for (let i = 0; i < S.enemies.length; i++) {
        const e = S.enemies[i];
        if (e.dead || e.spawning > 0 || e.orbitCd > 0) continue;
        if (dist(bl.x, bl.y, e.x, e.y) < e.r + 10) {
          e.orbitCd = 0.35;
          damageEnemy(e, dmg, { ignoreShield: true, src: 'orbit', kb: 90, kbAng: bl.a });
          if (st.syn && st.syn.soul_conduit) {
            const t = nearestEnemy(e.x, e.y, 100, e);
            if (t) { zap(e.x, e.y, t.x, t.y); damageEnemy(t, dmg * 0.3, { ignoreShield: true, src: 'orbit' }); }
          }
        }
      }
      if (st.wardRing) {
        for (let i = S.arrows.length - 1; i >= 0; i--) {
          if (dist(bl.x, bl.y, S.arrows[i].x, S.arrows[i].y) < 18) { burst(S.arrows[i].x, S.arrows[i].y, 5, '#7be8f0', 100, 0.3, 2); S.arrows.splice(i, 1); }
        }
      }
    }
  }

  function updateWisps(dt) {
    const st = S.st, p = S.p;
    if (!st.wispCount) return;
    while (S.wisps.length < st.wispCount) S.wisps.push({ x: p.x, y: p.y, cd: rand(0.2, 0.8), a: S.wisps.length * TAU / st.wispCount });
    for (let i = 0; i < S.wisps.length; i++) {
      const w = S.wisps[i];
      w.a += dt * 1.6;
      const tx = p.x + Math.cos(w.a + i * TAU / S.wisps.length) * 42, ty = p.y + Math.sin(w.a + i * TAU / S.wisps.length) * 42 - 6;
      w.x = lerp(w.x, tx, Math.min(1, dt * 8)); w.y = lerp(w.y, ty, Math.min(1, dt * 8));
      w.cd -= dt;
      if (w.cd <= 0) {
        const t = nearestEnemy(w.x, w.y, st.summonRange);
        if (t) {
          w.cd = 1 / st.wispRate;
          const a = Math.atan2(t.y - w.y, t.x - w.x);
          makeBolt(w.x, w.y, a, playerDmg() * st.wispDmgMul, { speed: 420, r: 4, life: 1.5, homing: true, src: 'wisp', chill: st.wispFrost, splash: st.overdrive ? 36 : 0, color: '#8ff0ff' });
        } else w.cd = 0.15;
      }
    }
  }

  function updateTurrets(dt) {
    const st = S.st, p = S.p;
    if (!st.turretLevel) return;
    p.turretT -= dt;
    if (p.turretT <= 0) {
      p.turretT = 5;
      if (S.braziers.length < st.turretCount) {
        const a = rand(0, TAU), d = rand(50, 110);
        const b = { x: clamp(p.x + Math.cos(a) * d, 30, WW - 30), y: clamp(p.y + Math.sin(a) * d, 30, WH - 30), life: 7, cd: 0.3 };
        pushOutPillars(Object.assign(b, { r: 8 }));
        S.braziers.push(b);
        burst(b.x, b.y, 10, '#ff9a3a', 120, 0.5, 3);
      }
    }
    for (let i = S.braziers.length - 1; i >= 0; i--) {
      const b = S.braziers[i];
      b.life -= dt; b.cd -= dt;
      if (b.life <= 0) { S.braziers.splice(i, 1); continue; }
      if (b.cd <= 0) {
        const t = nearestEnemy(b.x, b.y, 280);
        if (t) {
          b.cd = 1 / st.turretRate;
          const dmg = playerDmg() * st.turretDmgMul;
          if (st.turretMortar) S.shells.push({ x: t.x, y: t.y, t: 0.7, max: 0.7, dmg: dmg * 1.6, r: 56 });
          else makeBolt(b.x, b.y, Math.atan2(t.y - b.y, t.x - b.x), dmg, { speed: 460, r: 5, src: 'turret', color: '#ffb060' });
          Audio.play('bolt');
        } else b.cd = 0.15;
      }
    }
    for (let i = S.shells.length - 1; i >= 0; i--) {
      const s = S.shells[i];
      s.t -= dt;
      if (s.t <= 0) {
        ring(s.x, s.y, 6, s.r, 0.3, '#ff7a2a', 4); burst(s.x, s.y, 16, '#ff9a3a', 200, 0.5, 3);
        Audio.play('boom');
        aoeDamage(s.x, s.y, s.r, s.dmg, { src: 'turret' });
        S.shells.splice(i, 1);
      }
    }
  }

  function updateArrows(dt) {
    const p = S.p;
    for (let i = S.arrows.length - 1; i >= 0; i--) {
      const a = S.arrows[i];
      a.x += a.vx * dt; a.y += a.vy * dt; a.life -= dt;
      let kill = a.life <= 0 || a.x < 0 || a.y < 0 || a.x > WW || a.y > WH;
      for (let k = 0; k < S.pillars.length && !kill; k++) {
        const pl = S.pillars[k];
        if (!pl.broken && dist(a.x, a.y, pl.x, pl.y) < pl.r) { kill = true; burst(a.x, a.y, 5, '#8a8296', 90, 0.3, 2); }
      }
      if (!kill && live() && dist(a.x, a.y, p.x, p.y) < a.r + p.r * 0.8) {
        if (hurtPlayer(a.dmg, a.x, a.y)) kill = true;
      }
      if (kill) S.arrows.splice(i, 1);
    }
  }

  function updatePools(dt) {
    for (let i = S.pools.length - 1; i >= 0; i--) {
      const pl = S.pools[i];
      pl.t -= dt;
      if (pl.kind === 'toxic' && live()) {
        pl.tick -= dt;
        if (pl.tick <= 0) {
          pl.tick = 0.5;
          if (dist(pl.x, pl.y, S.p.x, S.p.y) < pl.r) hurtPlayer(pl.dmg, pl.x, pl.y);
        }
      }
      if (pl.t <= 0) S.pools.splice(i, 1);
    }
  }

  /* ===================================================================== */
  /* Pickups                                                               */
  /* ===================================================================== */
  function collectShard(s) {
    const st = S.st;
    let v = s.tier * st.shardMul;
    if (st.greedPull && Math.random() < st.greedPull) v += 1;
    S.raw += v;
    Audio.play('shard');
  }

  function updateShards(dt) {
    const p = S.p, st = S.st, ending = S.phase === 'ending' && S.won;
    const pickR = 18 + p.r;
    for (let i = S.shards.length - 1; i >= 0; i--) {
      const s = S.shards[i];
      s.t += dt;
      const d = dist(s.x, s.y, p.x, p.y);
      const frozen = st.stasisField && d < st.magnetRadius * 2;
      if (!frozen && !s.vac) s.life -= dt;
      if (s.life <= 0) { S.shards.splice(i, 1); continue; }
      if (S.phase === 'ending' && !S.won) continue;
      if (s.vac || ending) { const a = Math.atan2(p.y - s.y, p.x - s.x), sp = ending ? 1400 : 760; s.x += Math.cos(a) * sp * dt; s.y += Math.sin(a) * sp * dt; }
      else if (d < st.magnetRadius) { const a = Math.atan2(p.y - s.y, p.x - s.x), sp = 260 + (1 - d / st.magnetRadius) * 420; s.x += Math.cos(a) * sp * dt; s.y += Math.sin(a) * sp * dt; }
      if (dist(s.x, s.y, p.x, p.y) < pickR) { collectShard(s); S.shards.splice(i, 1); }
    }
  }

  function updateOrbs(dt) {
    const p = S.p;
    for (let i = S.orbs.length - 1; i >= 0; i--) {
      const o = S.orbs[i];
      o.t += dt; o.life -= dt;
      if (o.life <= 0) { S.orbs.splice(i, 1); continue; }
      if (live() && dist(o.x, o.y, p.x, p.y) < 24 + p.r) {
        if (o.kind === 'heal') healPlayer(p.maxHp * 0.25, false);
        else if (o.kind === 'magnet') { for (let k = 0; k < S.shards.length; k++) S.shards[k].vac = true; ring(p.x, p.y, 10, 260, 0.5, '#7fb0ff', 4); }
        else p.rage = 5;
        burst(o.x, o.y, 14, o.kind === 'heal' ? '#6fe08a' : o.kind === 'magnet' ? '#7fb0ff' : '#ff8a3a', 160, 0.5, 3);
        Audio.play('orb');
        S.orbs.splice(i, 1);
      }
    }
  }

  function updateFx(dt) {
    for (let i = S.parts.length - 1; i >= 0; i--) {
      const q = S.parts[i];
      q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.94; q.vy *= 0.94;
      if (q.t >= q.life) S.parts.splice(i, 1);
    }
    for (let i = S.rings.length - 1; i >= 0; i--) { S.rings[i].t += dt; if (S.rings[i].t >= S.rings[i].dur) S.rings.splice(i, 1); }
    for (let i = S.zaps.length - 1; i >= 0; i--) { S.zaps[i].t += dt; if (S.zaps[i].t >= S.zaps[i].dur) S.zaps.splice(i, 1); }
    if (S.ambDefault) {
      for (let i = 0; i < S.amb.length; i++) {
        const a = S.amb[i];
        a.ph += dt;
        a.y += a.v * 0.35 * dt; a.x += Math.sin(a.ph * 0.8) * 8 * dt + 5 * dt;
        if (a.y > WH + 6) a.y = -6;
        if (a.x > WW + 6) a.x = -6;
      }
    } else if (S.vis) plug(S.vis, 'updateAmbient', S.amb, dt, API);
    for (let i = S.ghosts.length - 1; i >= 0; i--) { S.ghosts[i].t += dt; if (S.ghosts[i].t >= S.ghosts[i].life) S.ghosts.splice(i, 1); }
    S.shake = Math.max(0, S.shake - dt * 30);
    if (S.hurtFlash > 0) S.hurtFlash -= dt;
    S.flickT -= dt;
    if (S.flickT <= 0) { S.flickT = 0.05; S.flick = 0.9 + Math.random() * 0.12; }
  }

  /* ===================================================================== */
  /* Run flow                                                              */
  /* ===================================================================== */
  function endRun(won) {
    if (S.phase === 'purge' && (!won || S.purgeDone)) S.phase = 'play';
    if (S.phase !== 'play') return;
    S.phase = 'ending'; S.won = won;
    S.endT = won ? (S.isBoss ? 1.2 : 1.0) : 1.2;
    input.dashQ = false;
    if (won) {
      S.p.inv = 99;
      for (let i = 0; i < S.enemies.length; i++) {
        const e = S.enemies[i];
        if (!e.dead && !e.boss) { e.dead = true; burst(e.x, e.y, 6, '#c9c2b0', 120, 0.5, 2); }
      }
      S.arrows.length = 0; S.pools.length = 0;
      S.hzOff = true; if (S.bz) S.bz.proj.length = 0;
      Audio.play('victory');
    } else {
      Audio.play('defeat');
    }
  }

  function finishRun() {
    if (S.resultSent) return;
    S.resultSent = true;
    const raw = Math.floor(S.raw + 1e-6);
    const boss = S.boss;
    let bossPct = 0;
    if (S.isBoss) {
      const b = S.enemies.find(function (e) { return e.boss; });
      bossPct = S.won ? 0 : (b ? Math.max(0, Math.round(b.hp / b.maxHp * 100)) : 0);
    }
    const result = {
      won: S.won, stageId: S.stage.id, time: +S.t.toFixed(1), kills: S.kills,
      rawShards: raw, keptShards: S.won ? raw : Math.floor(raw * 0.7),
      bossHpPct: bossPct, isBoss: S.isBoss, isFinal: S.isFinal, clearBonus: S.won ? (S.stage.firstClearBonus || 0) : 0
    };
    S.running = false; // loop stops; last frame stays visible
    releaseJoy();
    void boss;
    const U = ui();
    if (typeof U.onRunEnd === 'function') { try { U.onRunEnd(result); } catch (e) { console.error(e); } }
  }

  function emitHud() {
    const U = ui();
    if (typeof U.updateHud !== 'function') return;
    const p = S.p;
    let bossPct = 0, bossName = '';
    if (S.isBoss) {
      const b = S.enemies.find(function (e) { return e.boss && !e.dead; });
      bossPct = b ? Math.max(0, b.hp / b.maxHp * 100) : 0;
      const L = data().LORE[S.stage.bossId];
      bossName = L ? L.name : '';
    }
    try {
      U.updateHud({
        stageId: S.stage.id, stageName: S.stage.name,
        hp: Math.ceil(p.hp), maxHp: p.maxHp, shield: Math.ceil(p.shield), shieldMax: p.shieldMax,
        timeLeft: Math.max(0, S.timeLeft), totalTime: S.totalTime,
        kills: S.kills, shards: Math.floor(S.raw),
        phase: S.phase, remainingEnemies: S.enemies.filter(function (e) { return !e.dead; }).length,
        biomeName: S.biome.name, gustDir: S.gust || '',
        rush: S.rush, isBoss: S.isBoss, bossHpPct: bossPct, bossName: bossName,
        dashReady: p.dashCdT <= 0, dashCdFrac: p.dashCdT > 0 ? clamp(p.dashCdT / CFG.dashCd, 0, 1) : 0,
        dashCd: Math.max(0, p.dashCdT), dashMaxCd: 3.5,
        rage: Math.max(0, p.rage)
      });
    } catch (e) { console.error(e); }
  }

  function banner(title, line, ms) {
    const U = ui();
    if (typeof U.showStoryBanner === 'function') { try { U.showStoryBanner(title, line, ms); } catch (e) { console.error(e); } }
  }

  function update(dt) {
    Audio.update(dt);
    if (S.phase === 'ending') {
      dt *= S.won ? 1 : 0.4;
      S.endT -= dt;
    } else {
      S.t += dt;
    }
    if (S.phase === 'play') {
      S.timeLeft -= dt;
      if (!S.isBoss) {
        if (!S.rush && S.stage.rushSec > 0 && S.timeLeft <= S.stage.rushSec) {
          S.rush = true;
          banner('FINAL RUSH', 'Hold the line!', 1400);
          Audio.play('warn');
          for (let i = 0; i < 4; i++) { const pt = spawnPoint(220); spawnEnemy(pickType(), pt.x, pt.y); }
        }
        if (S.timeLeft <= 0) {
          S.timeLeft = 0;
          S.spawnEnabled = false; S.phase = 'purge';
          banner('PURGE', 'Hunt down the remnants', 1600); Audio.play('warn');
          endRun(true);
        }
      } else if (S.timeLeft <= 0) { S.timeLeft = 0; endRun(false); }
    }
    if (S.phase === 'play') updateSpawns(dt);
    updatePlayer(dt);
    updateHazards(dt);
    if (S.phase !== 'ending' || S.won === false) updateEnemies(dt);
    updateBossFx(dt);
    updateCombat(dt);
    updateBolts(dt);
    updateArrows(dt);
    updatePools(dt);
    updateShards(dt);
    updateOrbs(dt);
    updateFx(dt);
    S.enemies = S.enemies.filter(function (e) { return !e.dead; });
    if (S.phase === 'purge' && S.enemies.length === 0) {
      S.arrows.length = 0; if (S.bz) S.bz.proj.length = 0;
      for (let i = 0; i < S.shards.length; i++) S.shards[i].vac = true;
      S.purgeDone = true; endRun(true); S.endT = 0.6;
    }
    S.hudT -= dt;
    if (S.hudT <= 0) { S.hudT = CFG.hudInterval; emitHud(); }
    if (S.phase === 'ending' && S.endT <= 0) { emitHud(); finishRun(); }
  }

  function frame(ts) {
    if (!S || !S.running) { rafId = 0; if (S) render(); return; }
    rafId = requestAnimationFrame(frame);
    let dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, CFG.maxDt);
    if (!S.paused) {
      try { update(dt); } catch (e) { console.error(e); }
    }
    render();
  }

  /* ===================================================================== */
  /* Rendering                                                             */
  /* ===================================================================== */
  function render() {
    if (!cx || !S) return;
    const c = cx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#09070c';
    c.fillRect(0, 0, canvas.width, canvas.height);
    const shx = S.shake ? rand(-S.shake, S.shake) : 0, shy = S.shake ? rand(-S.shake, S.shake) : 0;
    c.setTransform(1, 0, 0, 1, shx * dpr, shy * dpr);
    c.drawImage(floorCache, 0, 0);
    c.setTransform(dpr * scale, 0, 0, dpr * scale, (offX + shx) * dpr, (offY + shy) * dpr);
    c.save(); c.beginPath(); c.rect(0, 0, WW, WH); c.clip(); // fixed 540x960 FOV: nothing leaks into letterbox

    drawPools(c);
    drawPillars(c);
    drawBraziersBase(c);
    for (let i = 0; i < S.enemies.length; i++) drawEnemy(c, S.enemies[i]);
    drawPlayer(c);
    drawDarkness(c);
    drawEmissive(c);
    c.restore();

    // screen space: vignette, hurt flash, rush tint, joystick
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const vg = c.createRadialGradient(cssW / 2, cssH / 2, Math.min(cssW, cssH) * 0.35, cssW / 2, cssH / 2, Math.hypot(cssW, cssH) * 0.55);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.7)');
    c.fillStyle = vg; c.fillRect(0, 0, cssW, cssH);
    if (S.hurtFlash > 0) { c.fillStyle = 'rgba(160,10,25,' + (S.hurtFlash * 0.5).toFixed(3) + ')'; c.fillRect(0, 0, cssW, cssH); }
    if (S.rush && S.phase === 'play') {
      const a = 0.05 + 0.04 * Math.sin(S.t * 8);
      c.fillStyle = 'rgba(200,30,20,' + a.toFixed(3) + ')'; c.fillRect(0, 0, cssW, cssH);
    }
    drawJoystick(c);
  }

  function drawJoystick(c) {
    const j = input.joy;
    if (!j.active) {
      if (!input.showJoyHint || S.phase !== 'play') return;
      const hx = cssW * 0.5, hy = cssH - Math.max(88, cssH * 0.14), R = CFG.joyRadius;
      c.save();
      c.beginPath(); c.arc(hx, hy, R, 0, TAU);
      c.fillStyle = 'rgba(255,230,190,0.03)'; c.fill();
      c.strokeStyle = 'rgba(255,230,190,0.18)'; c.lineWidth = 1.5; c.stroke();
      c.beginPath(); c.arc(hx, hy, 18, 0, TAU);
      c.fillStyle = 'rgba(255,214,150,0.12)'; c.fill();
      c.strokeStyle = 'rgba(255,230,190,0.28)'; c.stroke();
      c.restore();
      return;
    }
    const dx = j.x - j.ox, dy = j.y - j.oy, d = Math.hypot(dx, dy) || 1, R = CFG.joyRadius;
    const k = Math.min(d, R);
    c.save();
    c.beginPath(); c.arc(j.ox, j.oy, R, 0, TAU);
    c.fillStyle = 'rgba(255,230,190,0.06)'; c.fill();
    c.strokeStyle = 'rgba(255,230,190,0.35)'; c.lineWidth = 2; c.stroke();
    c.beginPath(); c.arc(j.ox + dx / d * k, j.oy + dy / d * k, 22, 0, TAU);
    c.fillStyle = 'rgba(255,214,150,0.35)'; c.fill();
    c.strokeStyle = 'rgba(255,230,190,0.7)'; c.stroke();
    c.restore();
  }

  function drawDarkness(c) {
    const p = S.p, R = 360 * S.flick * (S.p.rage > 0 ? 1.1 : 1);
    let g = c.createRadialGradient(p.x, p.y, 24, p.x, p.y, R);
    g.addColorStop(0, 'rgba(6,3,10,0)');
    g.addColorStop(0.5, 'rgba(6,3,10,0.28)');
    g.addColorStop(1, 'rgba(4,2,8,0.82)');
    c.fillStyle = g; c.fillRect(0, 0, WW, WH);
    c.save();
    c.globalCompositeOperation = 'lighter';
    g = c.createRadialGradient(p.x, p.y, 4, p.x, p.y, R * 0.8);
    g.addColorStop(0, 'rgba(255,170,70,' + (0.2 * S.flick).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(255,120,30,0)');
    c.fillStyle = g; c.fillRect(p.x - R, p.y - R, R * 2, R * 2);
    c.restore();
    if (S.bz && S.bz.eclipseK > 0) { // ECLIPSE: crypt goes black, only the torch halo remains
      const k = S.bz.eclipseK, ER = 230 * S.flick;
      g = c.createRadialGradient(p.x, p.y, 28, p.x, p.y, ER);
      g.addColorStop(0, 'rgba(1,0,3,0)');
      g.addColorStop(0.55, 'rgba(1,0,3,' + (0.6 * k).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(1,0,3,' + (0.975 * k).toFixed(3) + ')');
      c.fillStyle = g; c.fillRect(0, 0, WW, WH);
      c.save(); c.globalCompositeOperation = 'lighter';
      glow(c, p.x, p.y, 170 * S.flick, '#ff9a40', 0.3 * k);
      c.restore();
    }
  }

  function glow(c, x, y, r, color, alpha) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.globalAlpha = alpha; c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); c.globalAlpha = 1;
  }

  function drawEmissive(c) {
    const st = S.st;
    c.save();
    c.globalCompositeOperation = 'lighter';
    drawAmbient(c);
    // enemy beacons (keeps foes readable in the dark)
    for (let i = 0; i < S.enemies.length; i++) {
      const e = S.enemies[i];
      const bh = e.boss ? null : REG.beh(e.behavior);
      const col = e.boss ? '#ff3030' : (bh && typeof bh.beacon === 'string' ? bh.beacon : '#d8c8a0');
      c.globalAlpha = 0.13 * (e.spawning > 0 ? 0.3 : 1);
      c.fillStyle = col; c.beginPath(); c.arc(e.x, e.y, e.r * 1.7, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
    // stasis field hint
    if (st.stasisField) { c.globalAlpha = 0.12; c.strokeStyle = '#80c0ff'; c.lineWidth = 1.5; c.setLineDash([6, 8]); c.beginPath(); c.arc(S.p.x, S.p.y, st.magnetRadius * 2, 0, TAU); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; }
    // shards
    for (let i = 0; i < S.shards.length; i++) drawShard(c, S.shards[i]);
    for (let i = 0; i < S.orbs.length; i++) drawOrb(c, S.orbs[i]);
    // bolts
    for (let i = 0; i < S.bolts.length; i++) {
      const b = S.bolts[i];
      const col = b.color || (b.crit ? '#ffe070' : '#9fe8ff');
      c.strokeStyle = col; c.lineWidth = b.r * 1.1; c.lineCap = 'round'; c.globalAlpha = 0.5;
      c.beginPath(); c.moveTo(b.x - b.vx * 0.03, b.y - b.vy * 0.03); c.lineTo(b.x, b.y); c.stroke();
      c.globalAlpha = 1; c.fillStyle = '#fff'; c.beginPath(); c.arc(b.x, b.y, b.r * 0.7, 0, TAU); c.fill();
      glow(c, b.x, b.y, b.r * 3.2, col, 0.7);
    }
    // lightning
    for (let i = 0; i < S.zaps.length; i++) {
      const z = S.zaps[i], a = 1 - z.t / z.dur;
      c.globalAlpha = a; c.lineJoin = 'round';
      c.strokeStyle = '#6aa8ff'; c.lineWidth = 6;
      c.beginPath(); z.pts.forEach(function (pt, k) { if (k) c.lineTo(pt[0], pt[1]); else c.moveTo(pt[0], pt[1]); }); c.stroke();
      c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.stroke();
    }
    c.globalAlpha = 1;
    // orbit blades
    if (st.orbitLevel) {
      const bl = orbitPositions();
      for (let i = 0; i < bl.length; i++) {
        c.save(); c.translate(bl[i].x, bl[i].y); c.rotate(bl[i].a + Math.PI / 2 + S.t * 8);
        c.fillStyle = st.blazingBlades ? '#ff8a3a' : '#b9a0ff';
        c.beginPath(); c.moveTo(0, -11); c.lineTo(5, 0); c.lineTo(0, 11); c.lineTo(-5, 0); c.closePath(); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -7); c.lineTo(2, 0); c.lineTo(0, 7); c.lineTo(-2, 0); c.closePath(); c.fill();
        c.restore();
        glow(c, bl[i].x, bl[i].y, 18, st.blazingBlades ? '#ff7020' : '#8060ff', 0.6);
      }
    }
    // wisps
    for (let i = 0; i < S.wisps.length; i++) {
      const w = S.wisps[i];
      glow(c, w.x, w.y, 16, st.wispFrost ? '#80e0ff' : st.wispHunter ? '#ffa060' : '#90ffd0', 0.9);
      c.fillStyle = '#fff'; c.beginPath(); c.ellipse(w.x, w.y, 3, 4.2, 0, 0, TAU); c.fill();
    }
    // braziers fire
    for (let i = 0; i < S.braziers.length; i++) {
      const b = S.braziers[i];
      glow(c, b.x, b.y - 6, 28 + Math.sin(S.t * 14 + i) * 3, '#ff9030', 0.8);
      if (st.turretSanctuary) { c.globalAlpha = 0.25; c.strokeStyle = '#ffb060'; c.lineWidth = 1.5; c.beginPath(); c.arc(b.x, b.y, 92, 0, TAU); c.stroke(); c.globalAlpha = 1; }
    }
    // mortar shells
    for (let i = 0; i < S.shells.length; i++) {
      const s = S.shells[i], k = 1 - s.t / s.max;
      c.globalAlpha = 0.5; c.strokeStyle = '#ff7a2a'; c.lineWidth = 2;
      c.beginPath(); c.arc(s.x, s.y, s.r, 0, TAU); c.stroke();
      c.fillStyle = '#ff7a2a'; c.globalAlpha = 0.15 + k * 0.25; c.beginPath(); c.arc(s.x, s.y, s.r * k, 0, TAU); c.fill();
      c.globalAlpha = 1;
    }
    c.restore();
    // arrows + telegraphs (normal blending so reds stay readable)
    for (let i = 0; i < S.enemies.length; i++) drawTelegraph(c, S.enemies[i]);
    drawBossFx(c);
    drawHazards(c);
    drawPurgeHints(c);
    for (let i = 0; i < S.arrows.length; i++) drawArrow(c, S.arrows[i]);
    // rings & particles
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < S.rings.length; i++) {
      const r = S.rings[i], k = r.t / r.dur;
      c.globalAlpha = 1 - k; c.strokeStyle = r.color; c.lineWidth = r.w * (1 - k * 0.5);
      c.beginPath(); c.arc(r.x, r.y, lerp(r.r0, r.r1, Math.sqrt(k)), 0, TAU); c.stroke();
    }
    for (let i = 0; i < S.parts.length; i++) {
      const q = S.parts[i];
      c.globalAlpha = 1 - q.t / q.life; c.fillStyle = q.color;
      c.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
    }
    c.restore();
    drawPlayerGlow(c);
  }

  function drawBossFx(c) {
    const bz = S.bz;
    let boss = null;
    for (let i = 0; i < S.enemies.length; i++) if (S.enemies[i].boss && !S.enemies[i].dead) { boss = S.enemies[i]; break; }
    if (!bz && !boss) return;
    // ---- additive layer (stays visible in the Eclipse): fire, beam, orbs, plugin drawFx ----
    c.save(); c.globalCompositeOperation = 'lighter';
    if (bz) {
      for (let i = 0; i < bz.fire.length; i++) {
        const f = bz.fire[i], a = clamp(f.t / f.max, 0, 1);
        glow(c, f.x, f.y, f.r * 1.25, '#ff4a10', 0.35 + 0.35 * a);
        c.strokeStyle = 'rgba(255,120,40,' + (0.7 * a).toFixed(3) + ')'; c.lineWidth = 2;
        c.beginPath(); c.arc(f.x, f.y, f.r, 0, TAU); c.stroke();
      }
      const b = bz.beam;
      if (b) {
        c.save(); c.translate(b.x, b.y); c.rotate(b.a);
        c.fillStyle = 'rgba(255,50,20,0.55)'; c.fillRect(0, -b.w / 2, b.len, b.w);
        c.fillStyle = 'rgba(255,170,90,0.8)'; c.fillRect(0, -b.w * 0.28, b.len, b.w * 0.56);
        c.fillStyle = 'rgba(255,255,230,0.95)'; c.fillRect(0, -b.w * 0.1, b.len, b.w * 0.2);
        c.restore();
        glow(c, b.x + Math.cos(b.a) * b.len, b.y + Math.sin(b.a) * b.len, 40, '#ffb060', 0.9);
      }
      for (let i = 0; i < bz.proj.length; i++) {
        const q = bz.proj[i];
        glow(c, q.x, q.y, q.r * 3.2, q.col, 0.8);
        c.fillStyle = q.col; c.beginPath(); c.arc(q.x, q.y, q.r, 0, TAU); c.fill();
        c.fillStyle = '#fff4f4'; c.beginPath(); c.arc(q.x, q.y, q.r * 0.5, 0, TAU); c.fill();
      }
    }
    if (boss) { c.save(); plug(REG.boss(boss.type), 'drawFx', c, boss, API); c.restore(); } // world space
    c.restore();
    // ---- telegraphs (normal blending, bright red, pulsing) ----
    if (!bz) return;
    for (let i = 0; i < bz.tel.length; i++) {
      const t = bz.tel[i];
      if (t.t < 0) continue;
      const k = clamp(t.t / t.dur, 0, 1), pulse = 0.5 + 0.5 * Math.sin(S.t * (14 + k * 22));
      c.save();
      c.fillStyle = 'rgba(255,30,20,' + (0.12 + 0.12 * pulse + 0.14 * k).toFixed(3) + ')';
      c.strokeStyle = 'rgba(255,70,50,' + (0.6 + 0.4 * pulse).toFixed(3) + ')'; c.lineWidth = 3;
      if (t.k === 'c') {
        c.beginPath(); c.arc(t.x, t.y, t.r, 0, TAU); c.fill(); c.stroke();
        c.fillStyle = 'rgba(255,60,30,0.28)'; c.beginPath(); c.arc(t.x, t.y, t.r * k, 0, TAU); c.fill();
      } else if (t.k === 'l') {
        c.translate(t.x, t.y); c.rotate(t.a);
        c.fillRect(0, -t.w / 2, t.len, t.w); c.strokeRect(0, -t.w / 2, t.len, t.w);
        c.fillStyle = 'rgba(255,60,30,0.28)'; c.fillRect(0, -t.w / 2, t.len * k, t.w);
      } else {
        c.beginPath(); c.moveTo(t.x, t.y); c.arc(t.x, t.y, t.R, t.a - t.half, t.a + t.half); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = 'rgba(255,60,30,0.22)';
        c.beginPath(); c.moveTo(t.x, t.y); c.arc(t.x, t.y, t.R * k, t.a - t.half, t.a + t.half); c.closePath(); c.fill();
      }
      c.restore();
    }
  }

  function drawTelegraph(c, e) {
    if (e.boss || e.dead) return;
    const beh = REG.beh(e.behavior);
    if (beh && typeof beh.drawTelegraph === 'function') { c.save(); plug(beh, 'drawTelegraph', c, e, API); c.restore(); }
  }

  function drawArrow(c, a) {
    c.save(); c.translate(a.x, a.y); c.rotate(a.a);
    c.fillStyle = a.col || '#7be8f0'; c.strokeStyle = a.col || '#7be8f0'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-12, 0); c.lineTo(6, 0); c.stroke();
    c.beginPath(); c.moveTo(10, 0); c.lineTo(4, -4); c.lineTo(4, 4); c.closePath(); c.fill();
    c.strokeStyle = '#2a8f9c'; c.beginPath(); c.moveTo(-12, 0); c.lineTo(-15, -3); c.moveTo(-12, 0); c.lineTo(-15, 3); c.stroke();
    c.restore();
  }

  function drawShard(c, s) {
    const fade = s.life < 2 ? (0.35 + 0.65 * (s.life / 2)) * (s.life < 1 ? (0.6 + 0.4 * Math.sin(s.t * 30)) : 1) : 1;
    c.globalAlpha = clamp(fade, 0, 1);
    if (s.tier >= 25) {
      const pulse = 1 + 0.2 * Math.sin(s.t * 6);
      glow(c, s.x, s.y, 26 * pulse, '#ff2850', 0.9);
      c.fillStyle = '#ff4060'; c.beginPath();
      for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + s.t; c.lineTo(s.x + Math.cos(a) * 10 * pulse, s.y + Math.sin(a) * 10 * pulse); }
      c.closePath(); c.fill();
      c.fillStyle = '#ffd0d8'; c.beginPath(); c.arc(s.x, s.y, 3.5 * pulse, 0, TAU); c.fill();
    } else if (s.tier >= 5) {
      glow(c, s.x, s.y, 18, '#ffb020', 0.8);
      c.save(); c.translate(s.x, s.y); c.rotate(Math.sin(s.t * 3) * 0.2);
      c.fillStyle = '#ffc840'; c.beginPath(); c.moveTo(0, -9); c.lineTo(6, 0); c.lineTo(0, 9); c.lineTo(-6, 0); c.closePath(); c.fill();
      c.fillStyle = '#fff4b0'; c.beginPath(); c.moveTo(0, -5); c.lineTo(2.5, 0); c.lineTo(0, 5); c.lineTo(-2.5, 0); c.closePath(); c.fill();
      c.restore();
    } else {
      c.fillStyle = '#5ee8ff'; c.beginPath(); c.moveTo(s.x, s.y - 4.5); c.lineTo(s.x + 3, s.y); c.lineTo(s.x, s.y + 4.5); c.lineTo(s.x - 3, s.y); c.closePath(); c.fill();
    }
    c.globalAlpha = 1;
  }

  function drawOrb(c, o) {
    const bob = Math.sin(o.t * 4) * 2, col = o.kind === 'heal' ? '#4cff8a' : o.kind === 'magnet' ? '#6aa0ff' : '#ff8a30';
    c.globalAlpha = o.life < 2 ? 0.4 + 0.6 * Math.abs(Math.sin(o.t * 12)) : 1;
    glow(c, o.x, o.y + bob, 30, col, 0.8);
    c.save(); c.translate(o.x, o.y + bob); c.fillStyle = '#fff';
    if (o.kind === 'heal') { c.fillRect(-3, -8, 6, 16); c.fillRect(-8, -3, 16, 6); }
    else if (o.kind === 'magnet') {
      c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 7, Math.PI, 0); c.lineTo(7, 6); c.moveTo(-7, 0); c.lineTo(-7, 6); c.stroke();
    } else { c.beginPath(); c.moveTo(0, -10); c.quadraticCurveTo(9, -1, 5, 7); c.quadraticCurveTo(0, 11, -5, 7); c.quadraticCurveTo(-9, -1, 0, -10); c.fill(); }
    c.restore();
    c.globalAlpha = 1;
  }

  function drawPools(c) {
    for (let i = 0; i < S.pools.length; i++) {
      const pl = S.pools[i], a = clamp(pl.t / pl.max, 0, 1);
      const col = pl.kind === 'toxic' ? '90,200,40' : '140,40,190';
      c.fillStyle = 'rgba(' + col + ',' + (0.22 * a + 0.06).toFixed(3) + ')';
      c.beginPath(); c.ellipse(pl.x, pl.y, pl.r, pl.r * 0.85, 0, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(' + col + ',' + (0.5 * a).toFixed(3) + ')'; c.lineWidth = 2; c.stroke();
    }
  }

  function drawPillars(c) {
    const vis = S.vis, B = S.biome;
    for (let i = 0; i < S.pillars.length; i++) {
      const pl = S.pillars[i];
      c.save(); c.translate(pl.x, pl.y);
      if (pl.broken) {
        c.fillStyle = '#2a2530';
        for (let k = 0; k < 6; k++) { const a = k * 1.1 + pl.seed, d = 6 + (k % 3) * 7; c.beginPath(); c.moveTo(Math.cos(a) * d, Math.sin(a) * d); c.lineTo(Math.cos(a) * d + 7, Math.sin(a) * d + 2); c.lineTo(Math.cos(a) * d + 3, Math.sin(a) * d + 8); c.closePath(); c.fill(); }
      } else if (vis && typeof vis.drawPillar === 'function') {
        plug(vis, 'drawPillar', c, pl, B, API); // c is translated to the pillar centre
      } else {
        const r = pl.r, dmg = 1 - pl.hp / pl.maxHp;
        c.fillStyle = 'rgba(0,0,0,0.4)'; c.beginPath(); c.ellipse(5, 8, r, r * 0.8, 0, 0, TAU); c.fill();
        c.beginPath();
        for (let k = 0; k < 8; k++) { const a = k * TAU / 8 + TAU / 16; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        c.closePath();
        const g = c.createLinearGradient(-r, -r, r, r);
        g.addColorStop(0, '#6b6578'); g.addColorStop(1, '#2c2834');
        c.fillStyle = g; c.fill();
        c.strokeStyle = '#8a8298'; c.lineWidth = 1.5; c.stroke();
        c.beginPath();
        for (let k = 0; k < 8; k++) { const a = k * TAU / 8 + TAU / 16; c.lineTo(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6); }
        c.closePath(); c.fillStyle = '#4a4556'; c.fill(); c.strokeStyle = '#1c1922'; c.stroke();
        if (dmg > 0.2) {
          c.strokeStyle = '#0c0a10'; c.lineWidth = 1.5; c.beginPath();
          c.moveTo(-r * 0.5, -r * 0.6); c.lineTo(-r * 0.1, -r * 0.1); c.lineTo(-r * 0.3, r * 0.4);
          if (dmg > 0.55) { c.moveTo(r * 0.6, -r * 0.3); c.lineTo(r * 0.1, r * 0.1); c.lineTo(r * 0.4, r * 0.6); }
          c.stroke();
        }
      }
      c.restore();
    }
  }

  // ambient: plugin visuals[biomeId].initAmbient/updateAmbient/drawAmbient, else a neutral ash-mote fallback
  function initAmbient() {
    S.amb = null; S.ambDefault = false;
    if (S.vis && typeof S.vis.initAmbient === 'function') S.amb = plug(S.vis, 'initAmbient', API);
    if (!Array.isArray(S.amb)) S.amb = [];
    if (!S.vis || typeof S.vis.initAmbient !== 'function') {
      S.ambDefault = true;
      for (let i = 0; i < 34; i++) S.amb.push({ x: rand(0, WW), y: rand(0, WH), v: rand(14, 34), s: rand(0.8, 2), ph: rand(0, 10) });
    }
  }

  function drawAmbient(c) {
    if (!S.ambDefault) { if (S.vis) plug(S.vis, 'drawAmbient', c, S.amb, API); return; }
    c.fillStyle = '#d8b890';
    for (let i = 0; i < S.amb.length; i++) {
      const a = S.amb[i];
      c.globalAlpha = 0.22 * (0.6 + 0.4 * Math.sin(a.ph * 4 + i));
      c.fillRect(a.x - a.s / 2, a.y - a.s / 2, a.s, a.s);
    }
    c.globalAlpha = 1;
  }

  function drawPurgeHints(c) {
    if (S.phase !== 'purge') return;
    const p = S.p, list = [];
    for (let i = 0; i < S.enemies.length; i++) {
      const e = S.enemies[i];
      if (e.dead) continue;
      const d = dist(e.x, e.y, p.x, p.y);
      if (d > 180) list.push({ a: Math.atan2(e.y - p.y, e.x - p.x), d: d });
    }
    list.sort(function (m, n) { return m.d - n.d; });
    const pulse = 0.5 + 0.5 * Math.sin(S.t * 5);
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 2.5;
    c.strokeStyle = 'rgba(255,40,60,' + (0.25 + 0.35 * pulse).toFixed(3) + ')';
    for (let i = 0; i < Math.min(6, list.length); i++) {
      c.save(); c.translate(p.x + Math.cos(list[i].a) * 58, p.y + Math.sin(list[i].a) * 58); c.rotate(list[i].a);
      c.beginPath();
      for (let k = 0; k < 2; k++) { c.moveTo(-5 + k * 7, -7); c.lineTo(3 + k * 7, 0); c.lineTo(-5 + k * 7, 7); }
      c.stroke(); c.restore();
    }
    c.restore();
  }

  function drawHazards(c) {
    if (S.hzOff) return;
    for (let i = 0; i < S.haz.length; i++) { c.save(); plug(S.haz[i].h, 'draw', c, API, S.haz[i].st); c.restore(); }
  }

  function drawGhosts(c) { // faint dash trail
    for (let i = 0; i < S.ghosts.length; i++) {
      const g = S.ghosts[i], k = 1 - g.t / g.life;
      c.save(); c.translate(g.x, g.y); c.scale(Math.cos(g.face) >= 0 ? 1 : -1, 1);
      c.globalAlpha = 0.3 * k; c.fillStyle = '#9fd8ff';
      c.beginPath(); c.moveTo(0, -13); c.quadraticCurveTo(8, -12, 8, -4); c.lineTo(11, 12); c.lineTo(-11, 12); c.lineTo(-8, -4); c.quadraticCurveTo(-8, -12, 0, -13);
      c.closePath(); c.fill();
      c.restore();
    }
  }

  function drawBraziersBase(c) {
    for (let i = 0; i < S.braziers.length; i++) {
      const b = S.braziers[i];
      c.fillStyle = '#2c2630'; c.beginPath(); c.moveTo(b.x - 8, b.y - 4); c.lineTo(b.x + 8, b.y - 4); c.lineTo(b.x + 5, b.y + 8); c.lineTo(b.x - 5, b.y + 8); c.closePath(); c.fill();
      c.strokeStyle = '#7a6a58'; c.lineWidth = 1.5; c.stroke();
    }
  }

  /* ---------- player ---------- */
  function drawPlayer(c) {
    const p = S.p;
    drawGhosts(c);
    if (S.phase === 'ending' && !S.won && S.endT < 0.6) { c.globalAlpha = Math.max(0, S.endT / 0.6); }
    const blink = p.hurtT > 0 && Math.floor(p.hurtT * 20) % 2 === 0;
    c.save(); c.translate(p.x, p.y);
    if (p.dashT > 0) c.globalAlpha *= 0.6;
    if (blink) c.globalAlpha *= 0.4;
    const fx = Math.cos(p.face) >= 0 ? 1 : -1;
    c.scale(fx, 1);
    const bob = Math.sin(S.t * 12) * (p.mvx || p.mvy ? 1.2 : 0.4);
    c.fillStyle = 'rgba(0,0,0,0.4)'; c.beginPath(); c.ellipse(0, 12, 10, 4, 0, 0, TAU); c.fill();
    c.translate(0, bob);
    if (p.chillTimer > 0) { c.shadowColor = '#78d4ff'; c.shadowBlur = 7; }
    c.fillStyle = '#0d0b12'; c.strokeStyle = p.chillTimer > 0 ? '#84dcff' : '#a89a80'; c.lineWidth = p.chillTimer > 0 ? 1.7 : 1.2;
    c.beginPath(); // cloak
    c.moveTo(0, -13); c.quadraticCurveTo(8, -12, 8, -4); c.lineTo(11, 12); c.lineTo(-11, 12); c.lineTo(-8, -4); c.quadraticCurveTo(-8, -12, 0, -13);
    c.closePath(); c.fill(); c.stroke();
    if (p.chillTimer > 0) c.shadowBlur = 0;
    c.fillStyle = '#05040a'; c.beginPath(); c.ellipse(1.5, -6, 4, 4.8, 0, 0, TAU); c.fill(); // hood void
    c.fillStyle = '#ffd890'; c.fillRect(2, -7.5, 2, 1.6); c.fillRect(-0.5, -7.5, 1.6, 1.6);
    // lantern arm
    c.strokeStyle = '#a89a80'; c.beginPath(); c.moveTo(5, 0); c.lineTo(12, 3); c.stroke();
    c.fillStyle = '#ffcc70'; c.fillRect(10.5, 3, 5, 6);
    c.strokeStyle = '#5a4a38'; c.strokeRect(10.5, 3, 5, 6);
    c.restore();
    c.globalAlpha = 1;
    if (p.shield > 0) {
      c.save(); c.strokeStyle = 'rgba(120,200,255,' + (0.4 + 0.4 * p.shield / p.shieldMax).toFixed(2) + ')';
      c.lineWidth = 3; c.shadowColor = '#7fd0ff'; c.shadowBlur = 8;
      c.beginPath(); c.arc(p.x, p.y, 19, 0, TAU * clamp(p.shield / p.shieldMax, 0.1, 1)); c.stroke(); c.restore();
    }
    if (p.rage > 0) { c.strokeStyle = 'rgba(255,120,40,0.5)'; c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y, 16 + Math.sin(S.t * 14) * 1.5, 0, TAU); c.stroke(); }
    if (p.surge > 0) { c.strokeStyle = 'rgba(255,50,70,0.5)'; c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y, 22, 0, TAU); c.stroke(); }
    if (p.stunT > 0) { c.fillStyle = '#9fc4ff'; c.fillRect(p.x - 6, p.y - 20, 12, 2); }
  }

  function drawPlayerGlow(c) {
    const p = S.p, fx = Math.cos(p.face) >= 0 ? 1 : -1;
    c.save(); c.globalCompositeOperation = 'lighter';
    glow(c, p.x + fx * 13, p.y + 6, 34 * S.flick, '#ffa840', 0.75);
    c.restore();
  }

  /* ---------- enemies ---------- */
  function drawEnemy(c, e) {
    c.save();
    c.translate(e.x, e.y);
    if (e.spawning > 0) c.globalAlpha = 0.25 + 0.4 * (1 - e.spawning / (e.boss ? 1 : 0.45));
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(0, e.r * 0.8, e.r * 0.9, e.r * 0.35, 0, 0, TAU); c.fill();
    const beh = e.boss ? REG.boss(e.type) : REG.beh(e.behavior);
    const fn = function () {
      if (beh && typeof beh.draw === 'function') plug(beh, 'draw', c, e, API);
      else { c.fillStyle = e.boss ? '#a02030' : '#c9c2b0'; c.beginPath(); c.arc(0, 0, e.r, 0, TAU); c.fill(); }
    };
    fn();
    if (e.flash > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.6; fn(); }
    c.restore();
    if (beh && typeof beh.drawOverlay === 'function') { c.save(); plug(beh, 'drawOverlay', c, e, API); c.restore(); }
    if (e.stun > 0) { c.fillStyle = '#9fc4ff'; c.fillRect(e.x - 6, e.y - e.r - 10, 12, 2); }
    if (e.slowT > 0) { c.strokeStyle = 'rgba(140,220,255,0.6)'; c.lineWidth = 1.5; c.beginPath(); c.ellipse(e.x, e.y + e.r * 0.8, e.r * 1.1, e.r * 0.45, 0, 0, TAU); c.stroke(); }
    if (e.vuln > 0) { c.fillStyle = '#ff6090'; c.fillRect(e.x - 3, e.y - e.r - 8, 6, 2); }
    if (!e.boss && e.hp < e.maxHp) {
      c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(e.x - e.r, e.y - e.r - 6, e.r * 2, 3);
      c.fillStyle = '#c04050'; c.fillRect(e.x - e.r, e.y - e.r - 6, e.r * 2 * clamp(e.hp / e.maxHp, 0, 1), 3);
    }
  }


  /* ===================================================================== */
  /* Public API                                                            */
  /* ===================================================================== */
  function startStage(stageId, stats) {
    setupCanvas();
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    stageId = Number(stageId) || 1;
    const st = resolveStats(stats);
    S = newRun(stageId, st);
    S.vis = REG.vis(S.biome.id);
    resize();
    layoutPillars();
    initAmbient();
    S.p.x = WW / 2; S.p.y = WH / 2;
    initHazards();
    input.keys = {}; input.dashQ = false; releaseJoy();
    // opening wave (brutal from the start)
    for (let i = 0; i < 3; i++) { const pt = spawnPoint(260); spawnEnemy(pickType(), pt.x, pt.y); }
    if (S.isBoss) {
      const id = S.stage.bossId, L = data().LORE[id] || {};
      spawnEnemy(id, WW / 2, Math.max(70, CFG.arenaMargin + 60));
      banner(L.name || 'Boss', L.intro || '', 2600);
    }
    S.hudT = 0;
    lastTs = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  function pause(b) {
    if (!S) return;
    S.paused = !!b;
    if (b) { releaseJoy(); input.keys = {}; }
    else lastTs = performance.now();
  }

  function abortToHub() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (S) S.running = false;
    S = null;
    releaseJoy(); input.keys = {}; input.dashQ = false;
    if (cx && canvas) { cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, canvas.width, canvas.height); }
  }

  window.Game = {
    startStage: startStage,
    pause: pause,
    setMuted: function (m) { Audio.setMuted(m); },
    abortToHub: abortToHub,
    playSfx: function (name) { Audio.play(name); },
    triggerDash: function () { return tryDash(); },
    getApi: function () { return API; }
  };
})();

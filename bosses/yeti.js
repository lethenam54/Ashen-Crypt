window.BOSS_REGISTRY = window.BOSS_REGISTRY || {};
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const ID = 'yeti';
  const YETI_NAME = 'Yeti';
  const YETI_EPITHET = 'Feral Glacier Beast';
  const YETI_TITLE = YETI_NAME + ' - ' + YETI_EPITHET;

  // Configurable boss tuning
  const YETI_MAX_HP = 15000;
  const YETI_RADIUS = 46;
  const YETI_SPEED = 78;
  const YETI_BASE_DMG = 34;
  const YETI_CORE_TIER = 25;
  const YETI_CORE_COUNT = 3; // 25x3 high-value Soul Cores

  const INTRO_ICICLES = 12;
  const P2_ICICLES = 15;
  const MINI_RAIN_ICICLES = 6;
  const ICICLE_RADIUS = 40;
  const ROAR_LOCK_SEC = 1.1;
  const LEAP_TELEGRAPH_STEPS = [0.85, 0.75, 0.65, 0.60];
  const CHARGE_TELEGRAPH_SEC = 0.8;
  const CHARGE_KNOCKBACK_SPEED = 680;
  const CHARGE_WALL_STUN = 0.35;
  const CHARGE_MISS_PANT_SEC = 0.65;
  const BASE_IDLE_SEC = 1.35;
  const P2_COOLDOWN_MUL = 0.8; // ~20% faster cooldowns in Phase 2

  const BANNER_INTRO = '*GRRROOOOAAAR!!*';
  const BANNER_P2 = '*RAAAGGHH—THOOM!!*';
  const BANNER_DEFEAT = '*...hrrr... grooowl...*';

  function poly(c, p) {
    c.beginPath();
    c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    c.closePath();
  }

  // Local Web Audio low-frequency feral growl/roar synthesizer (unlocked-safe, respects mute)
  let growlCtx = null;
  function isMuted() {
    try {
      if (window.muted || window.SFX_MUTED || window.SOUND_MUTED || window.audioMuted) return true;
      if (window.AUDIO && window.AUDIO.muted) return true;
      if (window.SFX && window.SFX.muted) return true;
      if (window.localStorage && (localStorage.getItem('muted') === 'true' || localStorage.getItem('sfxMuted') === 'true')) return true;
    } catch (_) {}
    return false;
  }

  function playGrowl(kind) {
    if (isMuted()) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!growlCtx) growlCtx = new AC();
      if (growlCtx.state === 'suspended') {
        growlCtx.resume().catch(function () {});
        if (growlCtx.state === 'suspended') return;
      }
      const now = growlCtx.currentTime;
      const isP2 = kind === 'p2';
      const isRoar = kind === 'roar' || isP2;
      const isDefeat = kind === 'defeat';
      const dur = isP2 ? 1.05 : isRoar ? 0.92 : isDefeat ? 1.15 : kind === 'charge' ? 0.42 : 0.32;
      const f0 = isP2 ? 98 : isRoar ? 86 : isDefeat ? 64 : kind === 'charge' ? 78 : 68;
      const f1 = isP2 ? 38 : isRoar ? 40 : isDefeat ? 28 : 42;
      const peakGain = isP2 ? 0.24 : isRoar ? 0.2 : isDefeat ? 0.16 : 0.14;

      const master = growlCtx.createGain();
      master.gain.setValueAtTime(0.001, now);
      master.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.12, dur * 0.2));
      master.gain.exponentialRampToValueAtTime(0.001, now + dur);
      master.connect(growlCtx.destination);

      // Throaty sawtooth growl
      const osc = growlCtx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + dur);

      // Sub-bass rumble
      const sub = growlCtx.createOscillator();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(f0 * 0.52, now);
      sub.frequency.exponentialRampToValueAtTime(Math.max(24, f1 * 0.55), now + dur);

      // Low-pass filter with guttural LFO rattle
      const filt = growlCtx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(isRoar ? 360 : 240, now);
      filt.frequency.exponentialRampToValueAtTime(110, now + dur);
      filt.Q.value = 3.2;

      const lfo = growlCtx.createOscillator();
      const lfoGain = growlCtx.createGain();
      lfo.frequency.value = isP2 ? 26 : 19;
      lfoGain.gain.value = isRoar ? 18 : 10;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      osc.connect(filt);
      sub.connect(filt);
      filt.connect(master);

      // Breathy snarl noise layer
      const bufLen = Math.floor(growlCtx.sampleRate * dur);
      const buf = growlCtx.createBuffer(1, bufLen, growlCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) data[i] = (Math.random() * 2 - 1) * 0.55;
      const noise = growlCtx.createBufferSource();
      noise.buffer = buf;
      const nFilt = growlCtx.createBiquadFilter();
      nFilt.type = 'bandpass';
      nFilt.frequency.setValueAtTime(isRoar ? 420 : 290, now);
      nFilt.Q.value = 1.6;
      const nGain = growlCtx.createGain();
      nGain.gain.value = isDefeat ? 0.25 : 0.45;
      noise.connect(nFilt);
      nFilt.connect(nGain);
      nGain.connect(master);

      osc.start(now);
      sub.start(now);
      lfo.start(now);
      noise.start(now);
      osc.stop(now + dur + 0.03);
      sub.stop(now + dur + 0.03);
      lfo.stop(now + dur + 0.03);
      noise.stop(now + dur + 0.03);
    } catch (_) {}
  }

  function showPrimalBanner(api, text, ms) {
    api.showBanner(YETI_TITLE, text, ms || 2400);
  }

  function endSkill(e) {
    e.sk = null;
    e.st = null;
    e.skT = 0;
    e.leapZ = 0;
    e.idle = BASE_IDLE_SEC * (e.phase === 2 ? P2_COOLDOWN_MUL : 1);
  }

  function spawnIcicleBatch(e, api, count) {
    const a = api.arena;
    const p = api.player;
    const u = api.util;
    const pad = a.margin + ICICLE_RADIUS + 8;
    const minX = pad, maxX = a.w - pad;
    const minY = pad, maxY = a.h - pad;

    // Guarantee at least two small navigable safe pockets near the player
    const safeSpots = [];
    const baseAng = u.rand(0, TAU);
    for (let s = 0; s < 2; s++) {
      const ang = baseAng + s * (Math.PI * 0.85) + u.rand(-0.25, 0.25);
      const sx = u.clamp(p.x + Math.cos(ang) * 95, minX + 12, maxX - 12);
      const sy = u.clamp(p.y + Math.sin(ang) * 95, minY + 12, maxY - 12);
      safeSpots.push({ x: sx, y: sy, r: ICICLE_RADIUS + p.r + 20 });
    }

    const placed = [];
    const totalAttempts = count * 18;
    for (let i = 0; i < count; i++) {
      let ix = 0, iy = 0, ok = false;
      const nearPlayer = i < Math.min(3, Math.floor(count / 3));
      for (let tries = 0; tries < totalAttempts; tries++) {
        if (nearPlayer && tries < 10) {
          const ang = u.rand(0, TAU);
          const d = u.rand(25, 195);
          ix = u.clamp(p.x + Math.cos(ang) * d, minX, maxX);
          iy = u.clamp(p.y + Math.sin(ang) * d, minY, maxY);
        } else {
          ix = u.rand(minX, maxX);
          iy = u.rand(minY, maxY);
        }
        let blocked = false;
        for (let s = 0; s < safeSpots.length; s++) {
          if (u.dist(ix, iy, safeSpots[s].x, safeSpots[s].y) < safeSpots[s].r) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
        const minSep = tries > 10 ? ICICLE_RADIUS * 1.15 : ICICLE_RADIUS * 1.55;
        for (let j = 0; j < placed.length; j++) {
          if (u.dist(ix, iy, placed[j].x, placed[j].y) < minSep) {
            blocked = true;
            break;
          }
        }
        if (!blocked) { ok = true; break; }
      }
      if (!ok) continue;
      placed.push({ x: ix, y: iy });

      // Stagger icicle spawn slightly so impacts cascade across the arena
      const delay = (i / Math.max(1, count)) * 0.65 + u.rand(0, 0.14);
      const dur = u.rand(0.95, 1.2);
      e.pendingIcicles.push({ x: ix, y: iy, r: ICICLE_RADIUS, delay: delay, dur: dur });
    }
  }

  function activatePendingIcicle(e, api, item) {
    const ic = { x: item.x, y: item.y, r: item.r, t: 0, dur: item.dur, seed: api.util.rand(0, TAU) };
    e.icicles.push(ic);
    api.spawnTelegraphCircle(item.x, item.y, item.r, item.dur, {
      dmg: e.dmg * 0.95,
      horn: false,
      onFire: function (tel) {
        if (api.phase !== 'play') return;
        if (api.hitCircle(tel.x, tel.y, tel.r) && !(api.player.dashT > 0)) {
          api.applyPlayerSlow(0.65, 1.4);
        }
        api.shatterPillarsAt(tel.x, tel.y, tel.r);
        api.addRing(tel.x, tel.y, 8, tel.r, 0.32, '#8ef0ff', 4);
        api.addParticles(tel.x, tel.y, 18, '#c8f6ff', 240, 0.55, 3.6);
        api.addParticles(tel.x, tel.y, 8, '#58b8e8', 170, 0.45, 2.8);
        api.playSfx('boom');
        api.addShake(5.5);
      }
    });
  }

  function startRoar(e, api, isP2) {
    e.sk = 'roar';
    e.st = 'roar';
    e.skT = 0;
    e.leapZ = 0;
    e.roarT = ROAR_LOCK_SEC;
    showPrimalBanner(api, isP2 ? BANNER_P2 : BANNER_INTRO, 2600);
    playGrowl(isP2 ? 'p2' : 'roar');
    api.playSfx('horn');
    api.addShake(isP2 ? 18 : 14);
    api.addRing(e.x, e.y, e.r * 0.5, isP2 ? 260 : 210, 0.55, isP2 ? '#5ae8ff' : '#a8f4ff', 6);
    api.addParticles(e.x, e.y, isP2 ? 46 : 32, '#b8f4ff', 280, 0.75, 4.5);
    if (isP2) {
      api.addRing(e.x, e.y, 14, 190, 0.45, '#ff4858', 4);
      api.addParticles(e.x, e.y, 24, '#60d8ff', 220, 0.85, 5);
    }
    spawnIcicleBatch(e, api, isP2 ? P2_ICICLES : INTRO_ICICLES);
  }

  function launchNextLeap(e, api) {
    const p = api.player;
    const u = api.util;
    const m = api.arena.margin + e.r + 6;
    const tx = u.clamp(p.x, m, api.arena.w - m);
    const ty = u.clamp(p.y, m, api.arena.h - m);
    const idx = e.leap.idx;
    const dur = LEAP_TELEGRAPH_STEPS[Math.min(idx, LEAP_TELEGRAPH_STEPS.length - 1)];
    const slamR = e.phase === 2 ? 112 : 104;
    const token = ++e.leapToken;

    e.st = 'air';
    e.skT = 0;
    e.leap.sx = e.x;
    e.leap.sy = e.y;
    e.leap.tx = tx;
    e.leap.ty = ty;
    e.leap.dur = dur;
    e.leap.r = slamR;
    e.face = Math.atan2(ty - e.y, tx - e.x);

    playGrowl('leap');
    api.spawnTelegraphCircle(tx, ty, slamR, dur, {
      dmg: e.dmg * 1.35,
      horn: true,
      onFire: function (tel) {
        if (e.dead || e.sk !== 'leap' || e.leapToken !== token) return;
        e.x = tel.x;
        e.y = tel.y;
        e.leapZ = 0;
        api.shatterPillarsAt(tel.x, tel.y, tel.r);
        api.addRing(tel.x, tel.y, 12, tel.r, 0.36, '#ff4a2a', 6);
        api.addRing(tel.x, tel.y, 10, tel.r * 0.82, 0.32, '#9cf4ff', 4);
        api.addParticles(tel.x, tel.y, 30, '#c8f6ff', 300, 0.65, 4.4);
        api.addParticles(tel.x, tel.y, 16, '#ff7a30', 220, 0.5, 3.6);
        api.playSfx('boom');
        api.addShake(14);
        e.leap.idx++;
        if (e.p2Pending) {
          e.p2Pending = false;
          startRoar(e, api, true);
        } else if (e.leap.idx < e.leap.total) {
          e.st = 'land';
          e.skT = 0;
        } else {
          endSkill(e);
        }
      }
    });
  }

  function startLeapChain(e, api) {
    e.sk = 'leap';
    e.leap = { idx: 0, total: e.phase === 2 ? 4 : 3, sx: e.x, sy: e.y, tx: e.x, ty: e.y, dur: 0.85, r: 104 };
    launchNextLeap(e, api);
  }

  function startChargePunch(e, api) {
    const p = api.player;
    const m = api.arena.margin + e.r + 6;
    let a = Math.atan2(p.y - e.y, p.x - e.x);
    let len = api.arenaRayLen(e.x, e.y, a, m, 600);
    if (len < 150) {
      a = Math.atan2(api.arena.h * 0.5 - e.y, api.arena.w * 0.5 - e.x);
      len = api.arenaRayLen(e.x, e.y, a, m, 600);
    }
    const w = 94;
    e.sk = 'charge';
    e.st = 'tel';
    e.skT = 0;
    e.face = a;
    e.ch = { x: e.x, y: e.y, a: a, len: len, w: w, hit: false, dashDur: Math.max(0.20, Math.min(0.36, len / 1450)) };
    playGrowl('charge');
    api.spawnTelegraphLane(e.x, e.y, a, len, w, CHARGE_TELEGRAPH_SEC, { horn: true });
  }

  function startNextSkill(e, api) {
    const seq = ['leap', 'charge', 'leap', 'charge'];
    const pick = seq[e.si++ % seq.length];
    if (pick === 'leap') startLeapChain(e, api);
    else startChargePunch(e, api);
  }

  window.BOSS_REGISTRY.yeti = {
    id: ID,
    hp: YETI_MAX_HP,
    r: YETI_RADIUS,
    speed: YETI_SPEED,
    dmg: YETI_BASE_DMG,
    tier: YETI_CORE_TIER,
    cores: YETI_CORE_COUNT,

    update(e, dt, api) {
      const u = api.util;
      e.kx = 0;
      e.ky = 0; // knockback immune

      if (!e.inited) {
        e.inited = true;
        e.idle = 0;
        e.si = 0;
        e.leapZ = 0;
        e.leapToken = 0;
        e.roarT = 0;
        e.punchAnim = 0;
        e.pantT = 0;
        e.breathT = 0.4;
        e.p2Triggered = false;
        e.p2Pending = false;
        e.miniRainCd = 10.0;
        e.pendingIcicles = [];
        e.icicles = [];
        startRoar(e, api, false);
      }

      if (e.roarT > 0) e.roarT = Math.max(0, e.roarT - dt);
      if (e.punchAnim > 0) e.punchAnim = Math.max(0, e.punchAnim - dt);
      if (e.pantT > 0) e.pantT = Math.max(0, e.pantT - dt);

      // Ambient frost breath puffs from snout
      e.breathT -= dt;
      if (e.breathT <= 0) {
        e.breathT = (e.roarT > 0 || e.pantT > 0) ? 0.14 : (e.phase === 2 ? 0.45 : 0.72);
        const bx = e.x + Math.cos(e.face) * (e.r * 0.55);
        const by = e.y - e.r * 0.28 + Math.sin(e.face) * (e.r * 0.25) - e.leapZ * 90;
        api.addParticles(bx, by, e.roarT > 0 ? 5 : 2, '#d8f8ff', e.roarT > 0 ? 110 : 45, 0.55, 4.2);
      }

      // Tick staggered pending icicles
      for (let i = e.pendingIcicles.length - 1; i >= 0; i--) {
        const pIc = e.pendingIcicles[i];
        pIc.delay -= dt;
        if (pIc.delay <= 0) {
          activatePendingIcicle(e, api, pIc);
          e.pendingIcicles.splice(i, 1);
        }
      }

      // Tick active falling icicle visuals
      for (let i = e.icicles.length - 1; i >= 0; i--) {
        e.icicles[i].t += dt;
        if (e.icicles[i].t >= e.icicles[i].dur + 0.08) {
          e.icicles.splice(i, 1);
        }
      }

      // Phase 2 transition at <= 50% HP
      if (!e.p2Triggered && e.hp / e.maxHp <= 0.5) {
        e.p2Triggered = true;
        e.phase = 2;
        if (e.sk === 'leap' && e.st === 'air') {
          e.p2Pending = true; // trigger immediately upon landing current leap
        } else {
          startRoar(e, api, true);
          return;
        }
      }

      // Phase 2 occasional 6-icicle mini-rains during long fights
      if (e.phase === 2 && e.sk !== 'roar') {
        e.miniRainCd -= dt;
        if (e.miniRainCd <= 0 && !e.sk) {
          e.miniRainCd = u.rand(9.5, 12.5);
          playGrowl('roar');
          api.addShake(8);
          api.addRing(e.x, e.y, e.r * 0.6, 150, 0.4, '#7ceeff', 4);
          spawnIcicleBatch(e, api, MINI_RAIN_ICICLES);
        }
      }

      // Idle / stalking between skills
      if (!e.sk) {
        api.chase(e, dt, e.phase === 2 ? 1.12 : 0.88);
        e.idle -= dt;
        if (e.idle <= 0) startNextSkill(e, api);
        return;
      }

      e.skT += dt;

      if (e.sk === 'roar') {
        if (e.skT >= ROAR_LOCK_SEC) {
          endSkill(e);
          e.idle = 0.55 * (e.phase === 2 ? P2_COOLDOWN_MUL : 1);
        }
      } else if (e.sk === 'leap') {
        if (e.st === 'air') {
          const lp = e.leap;
          const k = Math.min(1, e.skT / lp.dur);
          const windup = 0.28;
          if (k > windup) {
            const airK = (k - windup) / (1 - windup);
            e.x = u.lerp(lp.sx, lp.tx, airK);
            e.y = u.lerp(lp.sy, lp.ty, airK);
            e.leapZ = Math.sin(airK * Math.PI);
          } else {
            e.leapZ = 0;
          }
        } else if (e.st === 'land') {
          e.leapZ = 0;
          if (e.skT >= 0.14) launchNextLeap(e, api);
        }
      } else if (e.sk === 'charge') {
        const c = e.ch;
        if (e.st === 'tel') {
          e.face = c.a;
          if (e.skT >= CHARGE_TELEGRAPH_SEC) {
            e.st = 'dash';
            e.skT = 0;
            api.playSfx('dash');
            api.addShake(7);
            api.addParticles(e.x, e.y, 18, '#b8f4ff', 220, 0.45, 4);
          }
        } else if (e.st === 'dash') {
          const k = Math.min(1, e.skT / c.dashDur);
          const prog = c.len * k;
          const ca = Math.cos(c.a);
          const sa = Math.sin(c.a);
          e.x = c.x + ca * prog;
          e.y = c.y + sa * prog;
          api.shatterPillarsAt(e.x, e.y, e.r + 12);
          api.addParticles(e.x, e.y, 2, '#9ce8ff', 60, 0.35, 6);

          if (!c.hit && api.hitLane(c.x, c.y, c.a, prog + e.r * 0.45, c.w)) {
            if (!(api.player.dashT > 0)) {
              c.hit = true;
              e.punchAnim = 0.36;
              api.damagePlayer(e.dmg * 1.15, e.x, e.y);
              api.knockbackPlayer(
                ca * CHARGE_KNOCKBACK_SPEED,
                sa * CHARGE_KNOCKBACK_SPEED,
                Math.round(e.dmg * 0.9),
                CHARGE_WALL_STUN
              );
              api.addRing(api.player.x, api.player.y, 10, 74, 0.28, '#ff5030', 5);
              api.addParticles(api.player.x, api.player.y, 22, '#c8f6ff', 280, 0.55, 4);
              api.playSfx('boom');
              api.addShake(16);
              playGrowl('leap');
            }
          }

          if (k >= 1) {
            e.punchAnim = Math.max(e.punchAnim, 0.3);
            api.addParticles(e.x + ca * e.r, e.y + sa * e.r, 16, '#c8f6ff', 200, 0.45, 4);
            api.addShake(9);
            if (!c.hit) {
              e.st = 'pant';
              e.skT = 0;
              e.pantT = CHARGE_MISS_PANT_SEC;
            } else {
              endSkill(e);
            }
          }
        } else if (e.st === 'pant') {
          if (e.skT >= CHARGE_MISS_PANT_SEC) endSkill(e);
        }
      }
    },

    onDefeat(e, api) {
      e.leapZ = 0;
      if (e.pendingIcicles) e.pendingIcicles.length = 0;
      showPrimalBanner(api, BANNER_DEFEAT, 3000);
      playGrowl('defeat');
      api.playSfx('boom');
      api.addShake(16);
      api.addRing(e.x, e.y, 12, 220, 0.65, '#9ef4ff', 7);
      api.addRing(e.x, e.y, 8, 150, 0.45, '#ffffff', 5);
      api.addParticles(e.x, e.y, 52, '#d8f8ff', 320, 0.95, 5);
      api.addParticles(e.x, e.y, 32, '#5ec4f0', 240, 0.85, 4);
    },

    draw(c, e) {
      const s = e.r / 46;
      const ph2 = e.phase === 2;
      const leapZ = e.leapZ || 0;
      const roaring = e.roarT > 0;
      const panting = e.pantT > 0;
      const heave = Math.sin(e.t * (panting ? 12 : roaring ? 18 : 3.4)) * (panting ? 3.5 : 2.2);

      c.save();
      c.scale(s, s);

      // Ground shadow (shrinks while airborne during Leap Slam)
      const shScale = Math.max(0.35, 1 - leapZ * 0.58);
      c.fillStyle = 'rgba(10, 28, 44, ' + (0.45 - leapZ * 0.22).toFixed(2) + ')';
      c.beginPath();
      c.ellipse(0, 26, 46 * shScale, 18 * shScale, 0, 0, TAU);
      c.fill();

      // Leap height offset & loom scale
      c.translate(0, -leapZ * 92);
      const airScale = 1 + leapZ * 0.42;
      c.scale(airScale, airScale);

      // Thick legs
      c.fillStyle = '#9ac6de';
      poly(c, [-26, 16, -8, 16, -12, 42, -30, 40]); c.fill();
      poly(c, [26, 16, 8, 16, 12, 42, 30, 40]); c.fill();
      c.fillStyle = '#4a6b82';
      poly(c, [-31, 38, -11, 38, -13, 45, -33, 44]); c.fill();
      poly(c, [31, 38, 11, 38, 13, 45, 33, 44]); c.fill();

      // Massive hunched fur torso (white-cyan thick pelt)
      c.save();
      c.shadowColor = ph2 ? '#42e0ff' : '#8ad8f8';
      c.shadowBlur = ph2 ? 22 : 12;
      c.fillStyle = ph2 ? '#cceeff' : '#e4f4fc';
      poly(c, [
        -38, -22 + heave * 0.4,
        -22, -44 + heave * 0.5,
        0, -48 + heave * 0.5,
        22, -44 + heave * 0.5,
        38, -22 + heave * 0.4,
        42, 6,
        28, 28,
        0, 32,
        -28, 28,
        -42, 6
      ]);
      c.fill();
      c.restore();

      // Shaded cyan-blue underfur chest & shaggy tufts
      c.fillStyle = '#a8d4ec';
      poly(c, [-26, -10, 26, -10, 22, 24, 0, 28, -22, 24]);
      c.fill();
      c.fillStyle = '#7bb4d4';
      poly(c, [-16, -2, 16, -2, 12, 18, 0, 22, -12, 18]);
      c.fill();

      // Jagged ice shoulder spikes (left & right)
      c.fillStyle = ph2 ? '#6eeeff' : '#9ce8ff';
      poly(c, [-36, -24, -52, -48, -32, -36, -42, -56, -20, -40]); c.fill();
      poly(c, [36, -24, 52, -48, 32, -36, 42, -56, 20, -40]); c.fill();
      c.fillStyle = '#ffffff';
      poly(c, [-34, -28, -46, -44, -28, -36]); c.fill();
      poly(c, [34, -28, 46, -44, 28, -36]); c.fill();

      // Huge overhanging forearms & icy fists
      const armRaise = roaring ? -26 : (e.sk === 'leap' && leapZ > 0.15 ? -22 : 0);
      const punchPush = e.punchAnim > 0 ? Math.sin((e.punchAnim / 0.36) * Math.PI) * 24 : 0;
      const dirX = Math.cos(e.face);
      const dirY = Math.sin(e.face);

      // Left massive forearm
      c.save();
      c.translate(-40, -6 + armRaise * 0.5);
      c.fillStyle = '#d6eef9';
      poly(c, [-6, -14, 12, -10, 14, 24, -14, 30, -22, 8]); c.fill();
      c.fillStyle = '#7eb8d8';
      poly(c, [-18, 18, 12, 18, 10, 34, -16, 36]); c.fill();
      // Ice claws
      c.fillStyle = '#dffaff';
      poly(c, [-14, 34, -10, 44, -6, 34, -1, 45, 3, 34, 8, 43, 10, 33]); c.fill();
      c.restore();

      // Right massive forearm (thrusts forward on Wall-Slam Punch)
      c.save();
      c.translate(40 + dirX * punchPush, -6 + armRaise * 0.5 + dirY * punchPush);
      c.fillStyle = '#d6eef9';
      poly(c, [6, -14, -12, -10, -14, 24, 14, 30, 22, 8]); c.fill();
      c.fillStyle = '#7eb8d8';
      poly(c, [18, 18, -12, 18, -10, 34, 16, 36]); c.fill();
      c.fillStyle = '#dffaff';
      poly(c, [14, 34, 10, 44, 6, 34, 1, 45, -3, 34, -8, 43, -10, 33]); c.fill();
      c.restore();

      // Hunched feral beast head
      const headY = -28 + heave * 0.6;
      c.fillStyle = '#eef8ff';
      poly(c, [-20, headY - 12, -10, headY - 22, 10, headY - 22, 20, headY - 12, 18, headY + 10, 0, headY + 14, -18, headY + 10]);
      c.fill();

      // Brow ridge & dark face mask
      c.fillStyle = '#4c6d84';
      poly(c, [-15, headY - 6, 15, headY - 6, 13, headY + 8, -13, headY + 8]);
      c.fill();

      // Glowing pale-blue eyes
      c.save();
      c.shadowColor = ph2 ? '#3cf0ff' : '#8ef6ff';
      c.shadowBlur = ph2 ? 14 : 8;
      c.fillStyle = ph2 ? '#58f4ff' : '#b8fbff';
      poly(c, [-11, headY - 3, -4, headY - 1, -10, headY + 1]); c.fill();
      poly(c, [11, headY - 3, 4, headY - 1, 10, headY + 1]); c.fill();
      c.restore();

      // Snarling maw (opens wide during Roar / P2)
      if (roaring || ph2) {
        c.fillStyle = '#182838';
        c.beginPath();
        c.ellipse(0, headY + 7, roaring ? 10 : 7, roaring ? 6.5 : 3.5, 0, 0, TAU);
        c.fill();
        c.fillStyle = '#f2fcff';
        poly(c, [-7, headY + 3, -5, headY + 8, -3, headY + 3, 3, headY + 3, 5, headY + 8, 7, headY + 3]);
        c.fill();
      }

      c.restore();
    },

    drawFx(c, e, api) {
      // Phase 2 frost-rage aura (additive, above darkness)
      if (e.phase === 2) {
        const pu = 1 + 0.12 * Math.sin(api.time * 8.5);
        api.glow(c, e.x, e.y - (e.leapZ || 0) * 92, e.r * 3.1 * pu, '#3cd8ff', 0.65);
        c.strokeStyle = 'rgba(110, 235, 255, 0.55)';
        c.lineWidth = 3;
        c.beginPath();
        c.arc(e.x, e.y - (e.leapZ || 0) * 92, e.r * 1.42 * pu, 0, TAU);
        c.stroke();
      }

      // Glowing eyes halo
      const eyeY = e.y - e.r * 0.62 - (e.leapZ || 0) * 92;
      api.glow(c, e.x, eyeY, e.phase === 2 ? 28 : 18, '#8cf6ff', 0.75);

      // Descending sharp cyan-white icicles above their warning circles
      if (e.icicles && e.icicles.length) {
        for (let i = 0; i < e.icicles.length; i++) {
          const ic = e.icicles[i];
          const p = Math.min(1, ic.t / ic.dur);
          const fallY = ic.y - Math.pow(1 - p, 1.85) * 430;
          const alpha = Math.min(1, p * 2.4);

          c.save();
          c.globalAlpha = alpha;
          // Frost trail
          c.strokeStyle = 'rgba(170, 245, 255, 0.55)';
          c.lineWidth = 5;
          c.beginPath();
          c.moveTo(ic.x, fallY - 64);
          c.lineTo(ic.x, fallY - 12);
          c.stroke();

          // Sharp cyan-white icicle spear
          c.fillStyle = '#c8f8ff';
          poly(c, [ic.x, fallY + 6, ic.x - 10, fallY - 26, ic.x - 4, fallY - 46, ic.x, fallY - 38, ic.x + 5, fallY - 48, ic.x + 10, fallY - 26]);
          c.fill();
          c.fillStyle = '#ffffff';
          poly(c, [ic.x, fallY + 4, ic.x - 4, fallY - 24, ic.x + 3, fallY - 28]);
          c.fill();

          // Extra icy rim pulse near impact
          if (p > 0.75) {
            c.strokeStyle = 'rgba(255, 95, 50, ' + ((p - 0.75) * 3.2).toFixed(2) + ')';
            c.lineWidth = 2.5;
            c.beginPath();
            c.arc(ic.x, ic.y, ic.r * (0.35 + (1 - p) * 2.2), 0, TAU);
            c.stroke();
          }
          c.restore();
        }
      }
    }
  };
})();

window.ENEMY_BEHAVIORS = window.ENEMY_BEHAVIORS || {};
(function () {
  'use strict';
  const B = window.ENEMY_BEHAVIORS, TAU = Math.PI * 2, BOMB_R = 78, FUSE = 0.6, AIM = 0.7;
  const wrap = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;     // -> [-PI, PI)
  const angDiff = (a, b) => wrap(b - a);                               // shortest signed a -> b
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  function poly(c, p) { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); }
  function getCfg(e) {
    const E = window.DATA && window.DATA.ENEMIES;
    if (!E || !e) return null;
    if (Array.isArray(E)) { for (let i = 0; i < E.length; i++) if (E[i] && E[i].id === e.type) return E[i]; return null; }
    return E[e.type] || null;
  }
  function getSkin(e) {
    const cfg = getCfg(e), id = (e && e.skin) || (cfg && cfg.skin);
    return (id && window.ENEMY_SKINS && typeof window.ENEMY_SKINS[id] === 'function') ? window.ENEMY_SKINS[id] : null;
  }
  function trySkin(c, e, api) { const fn = getSkin(e); if (!fn) return false; fn(c, e, api); return true; }
  function applyFrost(e, api) {
    const cfg = getCfg(e), fs = cfg && cfg.frostSlow;
    if (fs) api.applyPlayerSlow?.(fs.factor, fs.duration);
  }
  function contactFrost(e, api) { if (e.stun <= 0 && api.hitCircle(e.x, e.y, e.r)) applyFrost(e, api); }
  const frostArrows = [];
  let lastArrowT = -1;
  function tickFrostArrows(dt, api) {
    if (api.time < lastArrowT) frostArrows.length = 0;
    if (!frostArrows.length || api.time === lastArrowT) return;
    lastArrowT = api.time;
    const pls = api.pillars || [], W = api.arena.w, H = api.arena.h;
    for (let i = frostArrows.length - 1; i >= 0; i--) {
      const it = frostArrows[i], a = it.a;
      if (!a || (it.seen && a.life === it.lastLife) || a.life <= 0) { frostArrows.splice(i, 1); continue; }
      it.seen = true; it.lastLife = a.life;
      const nx = a.x + a.vx * dt, ny = a.y + a.vy * dt;
      let blocked = nx < 0 || ny < 0 || nx > W || ny > H;
      for (let k = 0; k < pls.length && !blocked; k++) if (!pls[k].broken && api.util.dist(nx, ny, pls[k].x, pls[k].y) < pls[k].r) blocked = true;
      if (blocked) { frostArrows.splice(i, 1); continue; }
      if (api.hitCircle(nx, ny, a.r)) { api.applyPlayerSlow?.(it.fs.factor, it.fs.duration); frostArrows.splice(i, 1); }
    }
  }

  B.chase = {
    beacon: '#d8c8a0',
    update(e, dt, api) { tickFrostArrows(dt, api); api.chase(e, dt, 1, 0); contactFrost(e, api); },
    draw(c, e, api) {
      if (trySkin(c, e, api)) return;
      const s = e.r / 13, fx = Math.cos(e.face) >= 0 ? 1 : -1, sw = Math.sin(e.t * 9) * 3;
      c.scale(fx * s, s);
      c.strokeStyle = '#cfc8b4'; c.lineWidth = 1.8; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-3, 9); c.lineTo(-3 + sw, 16); c.moveTo(3, 9); c.lineTo(3 - sw, 16); c.stroke();
      c.beginPath(); c.moveTo(5, -1); c.lineTo(12, 2 + sw * 0.3); c.moveTo(-5, -1); c.lineTo(-10, 4); c.stroke();
      c.fillStyle = '#35333b'; poly(c, [-7, -2, 7, -2, 5, 10, -5, 10]); c.fill();
      c.strokeStyle = '#ddd7c4'; c.lineWidth = 2;
      c.beginPath(); for (let i = 0; i < 3; i++) { const y = 1 + i * 3.6; c.moveTo(-6 + i * 0.6, y); c.quadraticCurveTo(0, y + 2, 6 - i * 0.6, y); } c.moveTo(0, -2); c.lineTo(0, 9); c.stroke();
      c.fillStyle = '#e3ddc9'; c.beginPath(); c.ellipse(0, -8, 7, 6, 0, 0, TAU); c.fill();
      c.fillRect(-4, -4.5, 8, 4.5);
      c.fillStyle = '#16131a'; c.beginPath(); c.ellipse(-2.7, -8.5, 2.2, 2.6, 0, 0, TAU); c.ellipse(2.7, -8.5, 2.2, 2.6, 0, 0, TAU); c.fill();
      poly(c, [0, -6.5, -1.2, -4.5, 1.2, -4.5]); c.fill();
      c.fillStyle = '#d02828'; c.fillRect(-3.2, -8.8, 1, 1); c.fillRect(2.2, -8.8, 1, 1);
      c.strokeStyle = '#16131a'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(-2, -3); c.lineTo(-2, -0.5); c.moveTo(0, -3); c.lineTo(0, -0.5); c.moveTo(2, -3); c.lineTo(2, -0.5); c.stroke();
    }
  };

  B.rush = {
    beacon: '#ffb020',
    update(e, dt, api) { tickFrostArrows(dt, api); api.chase(e, dt, 1, 6); contactFrost(e, api); },
    draw(c, e, api) {
      if (trySkin(c, e, api)) return;
      const s = e.r / 10; c.rotate(e.face); c.scale(s, s);
      const sw = Math.sin(e.t * 18) * 4;
      c.strokeStyle = '#2a1c42'; c.lineWidth = 2.4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-7, 3); c.lineTo(-9 + sw, 9); c.moveTo(-4, 3); c.lineTo(-4 - sw, 9); c.moveTo(6, 3); c.lineTo(8 - sw, 9); c.moveTo(9, 3); c.lineTo(11 + sw, 9);
      c.moveTo(-6, -3); c.lineTo(-9 - sw, -9); c.moveTo(7, -3); c.lineTo(10 + sw, -9); c.stroke();
      c.lineWidth = 2.2; c.beginPath(); c.moveTo(-12, 0); c.quadraticCurveTo(-18, -3 + sw * 0.4, -20, -7); c.stroke();
      c.fillStyle = '#3b2a5e'; c.beginPath(); c.ellipse(-1, 0, 13, 6, 0, 0, TAU); c.fill();
      c.fillStyle = '#2a1c42'; for (let i = 0; i < 4; i++) { const x = -8 + i * 5; poly(c, [x, -5, x + 2.5, -9, x + 5, -5]); c.fill(); }
      c.fillStyle = '#4a3672'; poly(c, [9, -5, 20, -1.5, 20, 3, 9, 5]); c.fill();
      c.fillStyle = '#2a1c42'; poly(c, [10, -4, 9, -11, 15, -5]); c.fill(); poly(c, [10, 4, 9, 11, 15, 5]); c.fill();
      c.fillStyle = '#ffb820'; poly(c, [13, -2.8, 17, -1.6, 13, -0.6]); c.fill(); poly(c, [13, 2.8, 17, 1.6, 13, 0.6]); c.fill();
      c.fillStyle = '#e8e0f0'; poly(c, [18, 3, 19.5, 3, 18.7, 5]); c.fill();
    }
  };

  B.ranged = {
    beacon: '#40d8e0',
    update(e, dt, api) {
      tickFrostArrows(dt, api);
      const p = api.player, d = api.util.dist(e.x, e.y, p.x, p.y), toP = Math.atan2(p.y - e.y, p.x - e.x);
      let vx, vy, sp = e.speed;
      if (e.aimT > 0) {
        sp *= 0.15; e.aimT -= dt; e.face = e.aimAng;
        if (e.aimT <= 0) {
          const a = e.aimAng;
          const bolt = api.spawnProjectile(e.x + Math.cos(a) * 14, e.y + Math.sin(a) * 14, a, 320, 5, e.dmg, { kind: 'arrow', life: 3 });
          const cfg = getCfg(e);
          if (bolt && cfg && cfg.frostSlow) frostArrows.push({ a: bolt, fs: cfg.frostSlow, seen: false, lastLife: bolt.life });
          api.playSfx('bolt');
        }
      } else {
        e.face = toP; e.cd -= dt;
        if (e.cd <= 0 && d < 430 && e.stun <= 0) { e.aimT = AIM; e.aimAng = toP; e.cd = rand(2.0, 2.9); api.playSfx('warn'); }
      }
      if (d < 200) { vx = -Math.cos(toP); vy = -Math.sin(toP); }
      else if (d > 310) { vx = Math.cos(toP); vy = Math.sin(toP); }
      else { vx = -Math.sin(toP) * e.dir; vy = Math.cos(toP) * e.dir; }
      api.move(e, dt, vx * sp, vy * sp);
      contactFrost(e, api);
    },
    drawTelegraph(c, e, api) {
      if (e.aimT <= 0) return;
      const len = api.rayToPillar(e.x, e.y, e.aimAng, 430), k = 1 - e.aimT / AIM;
      c.save();
      c.strokeStyle = 'rgba(80,230,240,' + (0.25 + k * 0.5).toFixed(2) + ')'; c.lineWidth = 1.5 + k * 2; c.setLineDash([8, 6]);
      c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(e.x + Math.cos(e.aimAng) * len, e.y + Math.sin(e.aimAng) * len); c.stroke();
      c.restore();
    },
    draw(c, e, api) {
      if (trySkin(c, e, api)) return;
      const s = e.r / 12, bob = Math.sin(e.t * 3) * 1.5;
      c.scale(s, s); c.translate(0, bob);
      c.fillStyle = 'rgba(40,150,165,0.85)'; c.strokeStyle = '#8af0f8'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(0, -15); c.quadraticCurveTo(9, -10, 8, -2); c.lineTo(11, 11);
      for (let i = 0; i < 4; i++) c.lineTo(11 - (i + 1) * 5.5, 11 + (i % 2 ? -2 : 4) + Math.sin(e.t * 5 + i) * 1.5);
      c.lineTo(-8, -2); c.quadraticCurveTo(-9, -10, 0, -15); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#031418'; c.beginPath(); c.ellipse(0, -7, 4, 5, 0, 0, TAU); c.fill();
      c.fillStyle = '#b8ffff'; c.fillRect(-2.6, -8, 1.8, 1.8); c.fillRect(0.8, -8, 1.8, 1.8);
      c.save(); c.rotate(e.face); c.translate(9, 0);
      c.strokeStyle = '#d8ffff'; c.lineWidth = 1.8; c.beginPath(); c.arc(0, 0, 9, -1.1, 1.1); c.stroke();
      c.lineWidth = 0.8; c.beginPath(); c.moveTo(9 * Math.cos(-1.1), 9 * Math.sin(-1.1)); c.lineTo(e.aimT > 0 ? -3 : 0, 0); c.lineTo(9 * Math.cos(1.1), 9 * Math.sin(1.1)); c.stroke();
      c.restore();
    }
  };

  B.heavy = {
    beacon: '#d8c8a0',
    update(e, dt, api) { tickFrostArrows(dt, api); api.chase(e, dt, 1, 0); contactFrost(e, api); },
    onDeath(e, api) { // toxic death burst
      api.addRing(e.x, e.y, 8, 66, 0.35, '#7bd13a', 4);
      api.addParticles(e.x, e.y, 22, '#7bd13a', 190, 0.8, 4);
      if (api.hitCircle(e.x, e.y, 66)) { applyFrost(e, api); api.damagePlayer(e.dmg * 0.5, e.x, e.y); }
      api.addPool('toxic', e.x, e.y, 54, 2.5, { dmg: e.dmg * 0.18 });
    },
    draw(c, e, api) {
      if (trySkin(c, e, api)) return;
      const s = e.r / 22, wob = Math.sin(e.t * 4) * 0.04;
      c.scale(s * (1 + wob), s * (1 - wob));
      c.fillStyle = '#5e4030'; poly(c, [-12, -4, 12, -4, 16, 20, -16, 20]); c.fill();
      c.fillStyle = '#7a553d'; poly(c, [-3, -4, 3, -4, 5, 20, -5, 20]); c.fill();
      c.fillStyle = '#4b3224'; c.beginPath(); c.ellipse(-17, 6, 5, 9, 0.2, 0, TAU); c.ellipse(17, 6, 5, 9, -0.2, 0, TAU); c.fill();
      c.fillStyle = '#8a2f3c'; c.beginPath(); c.ellipse(0, -6, 25, 17, 0, Math.PI, TAU); c.lineTo(22, -4); c.quadraticCurveTo(0, 4, -22, -4); c.closePath(); c.fill();
      c.fillStyle = '#a8444f'; c.beginPath(); c.ellipse(-6, -14, 10, 5, -0.3, 0, TAU); c.fill();
      c.fillStyle = '#e8c9a0';
      c.beginPath(); c.ellipse(-12, -10, 3.4, 2.6, 0, 0, TAU); c.ellipse(6, -17, 3, 2.3, 0, 0, TAU); c.ellipse(15, -8, 2.6, 2, 0, 0, TAU); c.ellipse(-2, -5, 2, 1.6, 0, 0, TAU); c.fill();
      c.fillStyle = '#ffd24a'; poly(c, [-9, 4, -3, 5, -9, 8]); c.fill(); poly(c, [9, 4, 3, 5, 9, 8]); c.fill();
      c.fillStyle = '#2a1a14'; c.fillRect(-4, 11, 8, 3);
    }
  };

  B.explode = {
    beacon: '#ff6a20',
    noContact: true, // hurts only via its explosion
    update(e, dt, api) {
      tickFrostArrows(dt, api);
      const p = api.player, d = api.util.dist(e.x, e.y, p.x, p.y);
      if (e.fuse > 0) {
        e.fuse -= dt;
        if (e.stun <= 0 && e.fuse <= 0) {
          e.dead = true;
          api.addParticles(e.x, e.y, 28, '#ff7a2a', 260, 0.7, 4);
          api.addRing(e.x, e.y, 10, BOMB_R, 0.3, '#ff5a2a', 4);
          api.playSfx('boom'); api.addShake(9);
          if (api.hitCircle(e.x, e.y, BOMB_R)) { applyFrost(e, api); api.damagePlayer(e.dmg, e.x, e.y); }
          api.shatterPillarsAt(e.x, e.y, BOMB_R * 0.6, 70);
          return;
        }
      } else if (d < 95 && e.stun <= 0) { e.fuse = FUSE; api.playSfx('warn'); }
      api.chase(e, dt, e.fuse > 0 ? 0.25 : 1, 0);
    },
    drawTelegraph(c, e, api) {
      if (e.fuse <= 0) return;
      const k = 1 - e.fuse / FUSE, pulse = 0.5 + 0.5 * Math.sin(api.time * 40);
      c.save();
      c.fillStyle = 'rgba(255,40,20,' + (0.08 + 0.12 * pulse).toFixed(3) + ')';
      c.beginPath(); c.arc(e.x, e.y, BOMB_R, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(255,70,40,' + (0.5 + 0.5 * pulse).toFixed(3) + ')'; c.lineWidth = 3;
      c.beginPath(); c.arc(e.x, e.y, BOMB_R, 0, TAU); c.stroke();
      c.fillStyle = 'rgba(255,60,30,0.3)'; c.beginPath(); c.arc(e.x, e.y, BOMB_R * k, 0, TAU); c.fill();
      c.restore();
    },
    draw(c, e, api) {
      if (trySkin(c, e, api)) return;
      const fusing = e.fuse > 0, pulse = 1 + 0.15 * Math.sin(e.t * (fusing ? 40 : 10)), n = 10;
      c.rotate(e.t * 1.5);
      c.fillStyle = fusing ? '#ff3a22' : '#e0762a'; c.beginPath();
      for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n, r = (i % 2 ? e.r * 0.72 : e.r * 1.28) * pulse; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      c.closePath(); c.fill();
      c.fillStyle = fusing ? '#ff9a6a' : '#ffc060'; c.beginPath();
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, r = (i % 2 ? 0.28 : 0.55) * e.r * pulse; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      c.closePath(); c.fill();
      c.fillStyle = '#fff6d0'; c.fillRect(-1.5, -1.5, 3, 3);
    }
  };

  B.shield_front = {
    beacon: '#d8c8a0',
    // Frontal block: 120 deg arc (+-60 deg around e.face). travelAng = direction the hit travels,
    // so the attacker sits at travelAng + PI; blocked when that bearing is within 60 deg of facing.
    blocks(e, travelAng) { return Math.abs(angDiff(e.face, travelAng + Math.PI)) < Math.PI / 3; },
    update(e, dt, api) {
      tickFrostArrows(dt, api);
      const p = api.player, want = Math.atan2(p.y - e.y, p.x - e.x);
      e.face = wrap(e.face + clamp(angDiff(e.face, want), -1.5 * dt, 1.5 * dt)); // slow turn => flankable
      api.move(e, dt, Math.cos(e.face) * e.speed, Math.sin(e.face) * e.speed);
      contactFrost(e, api);
    },
    drawOverlay(c, e) {
      if (getSkin(e)) return;
      c.save(); c.translate(e.x, e.y); c.lineCap = 'round';
      const a0 = e.face - Math.PI / 3, a1 = e.face + Math.PI / 3;
      c.strokeStyle = 'rgba(120,170,255,0.35)'; c.lineWidth = 10;
      c.beginPath(); c.arc(0, 0, e.r + 6, a0, a1); c.stroke();
      c.shadowColor = '#9fd0ff'; c.shadowBlur = 10; c.strokeStyle = '#cfeaff'; c.lineWidth = 4;
      c.beginPath(); c.arc(0, 0, e.r + 6, a0, a1); c.stroke();
      c.restore();
    },
    draw(c, e, api) {
      if (trySkin(c, e, api)) return;
      const s = e.r / 17, fx = Math.cos(e.face) >= 0 ? 1 : -1, sw = Math.sin(e.t * 5) * 2.5;
      c.scale(fx * s, s);
      c.strokeStyle = '#cfc8b4'; c.lineWidth = 2.4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-4, 11); c.lineTo(-4 + sw, 19); c.moveTo(4, 11); c.lineTo(4 - sw, 19); c.stroke();
      c.fillStyle = '#4c5f94'; poly(c, [-10, -6, 10, -6, 8, 13, -8, 13]); c.fill();
      c.fillStyle = '#6e88c9'; poly(c, [-14, -7, -6, -10, -4, -3, -12, -1]); c.fill(); poly(c, [14, -7, 6, -10, 4, -3, 12, -1]); c.fill();
      c.strokeStyle = '#2c3a66'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, -6); c.lineTo(0, 13); c.moveTo(-7, 3); c.lineTo(7, 3); c.stroke();
      c.fillStyle = '#7f8fb8'; poly(c, [-6, -11, -6, -18, 0, -21, 6, -18, 6, -11, 3, -9, -3, -9]); c.fill();
      c.fillStyle = '#0a0d18'; c.fillRect(-4.5, -16, 9, 2.4);
      c.fillStyle = '#ff5a3a'; c.fillRect(-2.5, -15.7, 1.4, 1.5); c.fillRect(1.2, -15.7, 1.4, 1.5);
      c.fillStyle = '#c04050'; poly(c, [0, -21, 2, -26, 4, -19]); c.fill();
      c.strokeStyle = '#bdb6a2'; c.lineWidth = 2; c.beginPath(); c.moveTo(12, 2); c.lineTo(15, -22); c.stroke();
      c.fillStyle = '#d9d3c1'; poly(c, [15, -27, 13, -21, 17, -21]); c.fill();
    }
  };
})();

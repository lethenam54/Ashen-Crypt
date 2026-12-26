window.BOSS_REGISTRY = window.BOSS_REGISTRY || {};
(function () {
  'use strict';
  const TAU = Math.PI * 2, ID = 'warden';

  function poly(c, p) { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); }
  function banner(api, key) {
    const L = (window.DATA && window.DATA.LORE && window.DATA.LORE[ID]) || {};
    api.showBanner((L.name || 'Boss') + (L.epithet ? ' - ' + L.epithet : ''), L[key] || '', 2600);
  }
  function endSkill(e) { e.sk = null; e.idle = 1.4 * (e.phase === 2 ? 0.75 : 1); }

  function slam(e, api, x, y, r, dur) {
    api.spawnTelegraphCircle(x, y, r, dur, { dmg: e.dmg * 1.3, horn: true, onFire: function (t) {
      api.addRing(t.x, t.y, 10, t.r, 0.35, '#ff4a2a', 6);
      api.addParticles(t.x, t.y, 32, '#ff7a2a', 290, 0.7, 4);
      api.playSfx('boom'); api.addShake(12);
      api.shatterPillarsAt(t.x, t.y, t.r);
      e.swing = 0.3; endSkill(e);
    } });
  }

  function start(e, api) {
    const p = api.player, u = api.util, k = ['charge', 'spiral', 'slam'][e.si++ % 3];
    e.sk = k; e.skT = 0; e.st = 'tel'; e.w1 = e.w2 = false;
    e.face = Math.atan2(p.y - e.y, p.x - e.x);
    if (k === 'charge') {
      const m = api.arena.margin + e.r + 6;
      let a = e.face, len = api.arenaRayLen(e.x, e.y, a, m, 540);
      if (len < 220) { a = Math.atan2(api.arena.h / 2 - e.y, api.arena.w / 2 - e.x); len = api.arenaRayLen(e.x, e.y, a, m, 540); }
      e.face = a;
      e.ch = { x: e.x, y: e.y, a: a, len: len, w: 76, drop: 0 };
      api.spawnTelegraphLane(e.x, e.y, a, len, 76, 0.8, { horn: true });
    } else if (k === 'slam') {
      slam(e, api, p.x, p.y, 105, 1.0); // locks onto the player's position NOW
    } else {
      api.spawnTelegraphCircle(e.x, e.y, 84, 0.6, { horn: true });
    }
  }

  function wave(e, api, dir, off) {
    const n = 10;
    if (off === 0) e.bsBase = api.util.rand(0, TAU);
    for (let i = 0; i < n; i++) {
      const a = e.bsBase + off + i * TAU / n;
      api.spawnProjectile(e.x + Math.cos(a) * e.r, e.y + Math.sin(a) * e.r, a, 175, 7, e.dmg * 0.4, { curve: 0.7 * dir, col: '#8fe8d8', life: 4.2 });
    }
    api.addRing(e.x, e.y, 10, 70, 0.3, '#8fe8d8', 3);
    api.playSfx('nova');
  }

  window.BOSS_REGISTRY.warden = {
    id: ID, hp: 2600, r: 32, speed: 70, dmg: 30, tier: 25, cores: 6,

    update(e, dt, api) {
      const pct = e.hp / e.maxHp, u = api.util;
      e.kx = 0; e.ky = 0; // knockback immune
      if (e.idle === undefined) { e.idle = 1.0; e.si = 0; e.houndT = 0; }
      if (e.swing > 0) e.swing -= dt;
      if (e.phase !== 2 && pct < 0.5) {
        e.phase = 2; e.houndT = 0;
        banner(api, 'p2'); api.playSfx('horn');
        api.addRing(e.x, e.y, 10, 220, 0.6, '#ff2030', 6); api.addParticles(e.x, e.y, 40, '#ff2030', 300, 0.8, 4); api.addShake(10);
      }
      if (e.phase === 2) { // keep up to 3 hounds alive
        e.houndT -= dt;
        if (e.houndT <= 0) {
          e.houndT = 7;
          let alive = 0;
          for (let i = 0; i < api.enemies.length; i++) if (!api.enemies[i].dead && api.enemies[i].type === 'hound') alive++;
          for (let i = alive; i < 3; i++) { const a = u.rand(0, TAU); api.spawnMinion('hound', e.x + Math.cos(a) * 70, e.y + Math.sin(a) * 70); }
        }
      }
      if (!e.sk) {
        api.chase(e, dt, e.phase === 2 ? 1.25 : 0.85);
        e.idle -= dt;
        if (e.idle <= 0) start(e, api);
        return;
      }
      e.skT += dt;
      if (e.sk === 'charge') {
        const c = e.ch;
        if (e.st === 'tel') {
          e.face = c.a;
          if (e.skT >= 0.8) { e.st = 'dash'; e.skT = 0; api.playSfx('dash'); api.addParticles(e.x, e.y, 14, '#ff7a2a', 200, 0.4, 3); }
        } else {
          const k = Math.min(1, e.skT / 0.26), prog = c.len * k, ca = Math.cos(c.a), sa = Math.sin(c.a);
          e.x = c.x + ca * prog; e.y = c.y + sa * prog;
          api.shatterPillarsAt(e.x, e.y, e.r + 10);
          while (c.drop + 48 <= prog) { c.drop += 48; api.spawnFireZone(c.x + ca * c.drop, c.y + sa * c.drop, 26, 3.2, e.dmg * 0.15); }
          if (api.hitLane(c.x, c.y, c.a, prog, c.w)) api.damagePlayer(e.dmg * 0.9, e.x, e.y);
          api.addParticles(e.x, e.y, 1, '#ff6a20', 30, 0.35, 7);
          if (k >= 1) {
            if (e.phase === 2) { e.sk = 'slam'; e.skT = 0; slam(e, api, e.x, e.y, 130, 0.75); } // COMBO: Charge -> Slam on the dash endpoint
            else endSkill(e);
          }
        }
      } else if (e.sk === 'spiral') {
        if (!e.w1 && e.skT >= 0.6) { e.w1 = true; wave(e, api, 1, 0); }
        if (!e.w2 && e.skT >= 1.15) { e.w2 = true; wave(e, api, -1, TAU / 20); }
        if (e.skT >= 1.75) endSkill(e);
      }
      // 'slam' ends from its telegraph callback
    },

    onDefeat(e, api) { banner(api, 'defeat'); },

    draw(c, e) {
      const s = e.r / 32; c.scale(s, s);
      const sway = Math.sin(e.t * 3) * 2, ph2 = e.phase === 2;
      c.save(); c.shadowColor = ph2 ? '#ff1830' : '#ff7a20'; c.shadowBlur = 18;
      c.fillStyle = ph2 ? '#7a0c1c' : '#6a2412';
      poly(c, [-24, -12, 24, -12, 38, 36 + sway, 8, 44, -8, 40, -38, 36 - sway]); c.fill(); c.restore();
      c.fillStyle = ph2 ? 'rgba(255,50,70,0.45)' : 'rgba(255,150,50,0.4)';
      poly(c, [-9, -8, 9, -8, 18, 36 + sway, -18, 36 - sway]); c.fill();
      c.fillStyle = '#2a2d3c'; poly(c, [-14, 18, -4, 18, -5, 34, -15, 34]); c.fill(); poly(c, [14, 18, 4, 18, 5, 34, 15, 34]); c.fill();
      c.fillStyle = '#4a4f66'; poly(c, [-24, -14, -10, -22, 10, -22, 24, -14, 18, 18, -18, 18]); c.fill();
      c.strokeStyle = '#2a2d3c'; c.lineWidth = 2; c.strokeRect(-9, -2, 18, 14);
      c.beginPath(); c.moveTo(0, -20); c.lineTo(0, 18); c.stroke();
      c.fillStyle = '#6a7090'; poly(c, [-36, -12, -20, -24, -12, -8, -30, 2]); c.fill(); poly(c, [36, -12, 20, -24, 12, -8, 30, 2]); c.fill();
      c.fillStyle = '#ff7a30'; poly(c, [-30, -14, -26, -24, -23, -14]); c.fill(); poly(c, [30, -14, 26, -24, 23, -14]); c.fill();
      c.fillStyle = '#3a3e52'; c.beginPath(); c.ellipse(0, -22, 9, 4, 0, 0, TAU); c.fill();
      c.fillStyle = ph2 ? '#ff3050' : '#ffb040'; c.beginPath(); c.ellipse(0, -23 + sway * 0.3, 6, 2.6, 0, 0, TAU); c.fill();
      c.fillStyle = ph2 ? 'rgba(255,60,80,0.8)' : 'rgba(255,170,60,0.8)';
      poly(c, [-5, -23, -2, -35 - sway, 0, -26, 3, -38, 5, -23]); c.fill();
      c.save(); c.rotate(e.face);
      c.rotate(e.swing > 0 ? -1.2 + 2.4 * (1 - e.swing / 0.3) : 0);
      c.strokeStyle = '#d8d2c0'; c.lineWidth = 5; c.beginPath(); c.moveTo(26, 0); c.lineTo(78, 0); c.stroke();
      c.strokeStyle = '#ff8a30'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(30, 0); c.lineTo(76, 0); c.stroke();
      c.fillStyle = '#7a553d'; c.fillRect(22, -3, 6, 6); c.fillRect(26, -9, 3, 18);
      c.restore();
      c.save(); c.rotate(e.face);
      c.strokeStyle = 'rgba(255,120,40,' + (e.swing > 0 ? 0.9 : 0.35) + ')'; c.lineWidth = e.swing > 0 ? 7 : 4;
      c.beginPath(); c.arc(0, 0, 62, -0.95, 0.95); c.stroke();
      c.restore();
    },

    drawFx(c, e, api) { // additive layer, above darkness
      if (e.phase === 2) {
        const pu = 1 + 0.12 * Math.sin(api.time * 9);
        api.glow(c, e.x, e.y, e.r * 3.4 * pu, '#ff1428', 0.7);
        c.strokeStyle = 'rgba(255,40,60,0.6)'; c.lineWidth = 3;
        c.beginPath(); c.arc(e.x, e.y, e.r * 1.5 * pu, 0, TAU); c.stroke();
      }
      api.glow(c, e.x, e.y - e.r * 0.7, 20, '#ffb040', 0.9); // burning neck stump
    }
  };
})();

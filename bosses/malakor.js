window.BOSS_REGISTRY = window.BOSS_REGISTRY || {};
(function () {
  'use strict';
  const TAU = Math.PI * 2, ID = 'malakor';
  const wrap = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;

  function poly(c, p) { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); }
  function banner(api, key) {
    const L = (window.DATA && window.DATA.LORE && window.DATA.LORE[ID]) || {};
    api.showBanner((L.name || 'Boss') + (L.epithet ? ' - ' + L.epithet : ''), L[key] || '', 2600);
  }
  function endSkill(e) { e.sk = null; e.idle = [1.5, 1.2, 0.9][e.phase - 1]; }

  function meteor(e, api, x, y, r, dur, mul) {
    api.spawnTelegraphCircle(x, y, r, dur, { dmg: e.dmg * mul, onFire: function (t) {
      api.addRing(t.x, t.y, 8, t.r, 0.3, '#ff6a2a', 5);
      api.addParticles(t.x, t.y, 24, '#ff7a2a', 260, 0.6, 4);
      api.playSfx('boom'); api.addShake(8);
      api.shatterPillarsAt(t.x, t.y, t.r);
      api.spawnFireZone(t.x, t.y, t.r * 0.9, 3.5, e.dmg * 0.12);
    } });
  }

  function ring(e, api, off) {
    const n = 26, g = Math.atan2(api.player.y - e.y, api.player.x - e.x);
    for (let i = 0; i < n; i++) {
      const a = off + i * TAU / n;
      if (Math.abs(wrap(a - g)) < 0.3) continue; // one safe lane toward the player
      api.spawnProjectile(e.x, e.y, a, 165, 9, e.dmg * 0.3, { life: 5 });
    }
    api.addRing(e.x, e.y, 10, 110, 0.35, '#ff2850', 5); api.playSfx('nova');
  }

  function fan(e, api, a) {
    for (let i = -2; i <= 2; i++) api.spawnProjectile(e.x, e.y, a + i * 0.22, 340, 7, e.dmg * 0.3, { life: 3 });
    api.playSfx('bolt');
  }

  function start(e, kind, api) {
    const p = api.player, u = api.util;
    e.sk = kind; e.skT = 0; e.st = 0; e.n = 0; e.f1 = e.f2 = e.f3 = false;
    if (kind === 'meteor') {
      api.playSfx('horn');
    } else if (kind === 'sweep') {
      const c = Math.atan2(p.y - e.y, p.x - e.x), half = 42.5 * Math.PI / 180;
      e.sw = { x: e.x, y: e.y, c: c, half: half, dir: Math.random() < 0.5 ? 1 : -1 };
      api.spawnTelegraphWedge(e.x, e.y, c, half, 1000, 0.9, { horn: true });
    } else if (kind === 'volley') {
      e.vi = (e.vi || 0) + 1;
      e.vring = e.vi % 2 === 1; // alternate: ring, aimed fan, ring...
      if (e.vring) api.spawnTelegraphCircle(e.x, e.y, 96, 0.7, { horn: true });
      else { e.aim = Math.atan2(p.y - e.y, p.x - e.x); api.spawnTelegraphWedge(e.x, e.y, e.aim, 0.54, 720, 0.7, { horn: true }); }
    } else if (kind === 'pact') { // Blood Pact: shield + adds + meteor ring around the player
      e.shieldT = 3;
      api.spawnTelegraphCircle(e.x, e.y, 110, 0.8, { horn: true });
      for (let i = 0; i < 2; i++) {
        api.spawnMinion('archer', e.x + (i ? 110 : -110), e.y + 40);
        api.spawnMinion('brute', e.x + (i ? 70 : -70), e.y + 110);
      }
      for (let i = 0; i < 8; i++) { // standing in the middle is safe
        const a = i * TAU / 8;
        meteor(e, api, p.x + Math.cos(a) * 135, p.y + Math.sin(a) * 135, 60, 1.4, 0.55);
      }
    }
  }

  window.BOSS_REGISTRY.malakor = {
    id: ID, hp: 9000, r: 38, speed: 62, dmg: 36, tier: 25, cores: 2,

    update(e, dt, api) {
      const pct = e.hp / e.maxHp, p = api.player, u = api.util, W = api.arena.w, H = api.arena.h;
      e.kx = 0; e.ky = 0; // knockback immune
      if (e.idle === undefined) { e.idle = 1.2; e.si = 0; e.pend = 0; e.shieldT = 0; }
      // Blood Pact shield bleeds 80% of incoming damage back
      if (e.shieldT > 0) { e.shieldT -= dt; if (e.lastHp !== undefined && e.hp < e.lastHp) e.hp += (e.lastHp - e.hp) * 0.8; }
      e.lastHp = e.hp;
      const ph = pct < 0.3 ? 3 : pct < 0.6 ? 2 : 1;
      if (ph !== e.phase) {
        if (ph >= 2 && !e.p60) { e.p60 = true; e.pend++; banner(api, 'pact60'); }
        if (ph === 3 && !e.p30) { e.p30 = true; e.pend++; api.setEclipse(true); banner(api, 'pact30'); }
        e.phase = ph; e.idle = Math.min(e.idle, 0.4);
        api.playSfx('horn'); api.addShake(8);
      }
      if (!e.sk) {
        api.chase(e, dt, ph === 3 ? 0.7 : 0.55);
        e.idle -= dt;
        if (e.idle <= 0) {
          if (e.pend > 0) { e.pend--; start(e, 'pact', api); }
          else start(e, ['meteor', 'sweep', 'volley'][e.si++ % 3], api);
        }
        return;
      }
      e.skT += dt;
      if (e.sk === 'meteor') {
        const gap = ph === 3 ? 0.18 : 0.22;
        while (e.n < 6 && e.skT >= e.n * gap) {
          let x = p.x, y = p.y;
          if (e.n >= 2) { const a = u.rand(0, TAU), d = u.rand(40, 170); x += Math.cos(a) * d; y += Math.sin(a) * d; }
          meteor(e, api, u.clamp(x, 30, W - 30), u.clamp(y, 30, H - 30), 64, 1.1, 0.55);
          e.n++;
        }
        if (e.skT >= 5 * gap + 1.1 + 0.15) endSkill(e);
      } else if (e.sk === 'sweep') {
        const sw = e.sw;
        if (e.st === 0 && e.skT >= 0.9) { e.st = 1; e.skT = 0; api.playSfx('nova'); }
        if (e.st === 1) {
          const D = ph === 3 ? 1.8 : 2.2, k = Math.min(1, e.skT / D);
          const a = sw.c + sw.dir * (-sw.half + 2 * sw.half * k);
          const len = api.rayToPillar(sw.x, sw.y, a, 1000);
          api.spawnBeam(sw.x, sw.y, a, len, 46, e.dmg * 0.4);
          api.addParticles(sw.x + Math.cos(a) * len, sw.y + Math.sin(a) * len, 2, '#ffb060', 140, 0.3, 3);
          if (k >= 1) { api.clearBeam(); endSkill(e); }
        }
      } else if (e.sk === 'volley') {
        if (e.vring) {
          if (!e.f1 && e.skT >= 0.7) { e.f1 = true; ring(e, api, u.rand(0, TAU / 26)); }
          if (!e.f2 && e.skT >= 1.0) { e.f2 = true; api.spawnTelegraphCircle(e.x, e.y, 96, 0.25); }
          if (e.f2 && !e.f3 && e.skT >= 1.25) { e.f3 = true; ring(e, api, TAU / 52); }
          if (e.skT >= 1.9) endSkill(e);
        } else {
          if (!e.f1 && e.skT >= 0.7) {
            e.f1 = true; fan(e, api, e.aim);
            e.aim = Math.atan2(p.y - e.y, p.x - e.x);
            api.spawnTelegraphWedge(e.x, e.y, e.aim, 0.54, 720, 0.4, { horn: true });
          }
          if (e.f1 && !e.f2 && e.skT >= 1.1) { e.f2 = true; fan(e, api, e.aim); }
          if (e.skT >= 1.4) endSkill(e);
        }
      } else if (e.sk === 'pact') {
        if (e.skT >= 1.6) endSkill(e);
      }
    },

    onDefeat(e, api) { banner(api, 'defeat'); api.setEclipse(false); api.clearBeam(); },

    draw(c, e) {
      const s = e.r / 38; c.scale(s, s);
      const f = Math.sin(e.t * 2) * 4;
      c.fillStyle = '#1c0610';
      poly(c, [-14, -8, -56, -40 + f, -62, -4, -50, 12, -38, 30, -20, 18]); c.fill();
      poly(c, [14, -8, 56, -40 + f, 62, -4, 50, 12, 38, 30, 20, 18]); c.fill();
      c.strokeStyle = '#6a1a2a'; c.lineWidth = 1.5; c.beginPath();
      c.moveTo(-14, -8); c.lineTo(-62, -4); c.moveTo(-14, -8); c.lineTo(-50, 12); c.moveTo(-14, -8); c.lineTo(-38, 30);
      c.moveTo(14, -8); c.lineTo(62, -4); c.moveTo(14, -8); c.lineTo(50, 12); c.moveTo(14, -8); c.lineTo(38, 30); c.stroke();
      c.fillStyle = '#5a1420'; poly(c, [-18, -14, 18, -14, 24, 32, -24, 32]); c.fill();
      c.fillStyle = '#2a0a14'; poly(c, [-22, -14, -8, -20, -4, -8, -18, 0]); c.fill(); poly(c, [22, -14, 8, -20, 4, -8, 18, 0]); c.fill();
      c.fillStyle = '#ff7a30'; c.fillRect(-4, 0, 8, 12);
      c.fillStyle = '#7a1c2a'; poly(c, [-12, -36, 12, -36, 14, -14, -14, -14]); c.fill();
      c.fillStyle = '#1c0508';
      poly(c, [-12, -34, -30, -40, -34, -58, -22, -50, -8, -38]); c.fill(); poly(c, [12, -34, 30, -40, 34, -58, 22, -50, 8, -38]); c.fill();
      c.fillStyle = '#ff3030'; poly(c, [-9, -28, -2, -26, -9, -24]); c.fill(); poly(c, [9, -28, 2, -26, 9, -24]); c.fill();
    },

    drawFx(c, e, api) { // additive layer, above darkness (stays visible in the Eclipse)
      const r = 86, t = api.time;
      c.save(); c.translate(e.x, e.y + 6); c.scale(1, 0.55); c.rotate(t * 0.6);
      c.strokeStyle = 'rgba(255,50,40,0.85)'; c.lineWidth = 2.5;
      c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke();
      c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, r * 0.8, 0, TAU); c.stroke();
      for (let i = 0; i < 12; i++) {
        const a = i * TAU / 12;
        c.beginPath(); c.moveTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8); c.lineTo(Math.cos(a) * r, Math.sin(a) * r); c.stroke();
        if (i % 2) { c.beginPath(); c.moveTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86); c.lineTo(Math.cos(a + 0.2) * r * 0.93, Math.sin(a + 0.2) * r * 0.93); c.stroke(); }
      }
      c.restore();
      api.glow(c, e.x, e.y - e.r, 26, '#ffd060', 0.95); // crown
      c.fillStyle = '#ffe9a0';
      for (let i = -2; i <= 2; i++) {
        c.beginPath(); c.moveTo(e.x + i * 6 - 3, e.y - e.r * 0.85); c.lineTo(e.x + i * 6, e.y - e.r * 0.85 - (i % 2 ? 7 : 11)); c.lineTo(e.x + i * 6 + 3, e.y - e.r * 0.85); c.closePath(); c.fill();
      }
      api.glow(c, e.x - 7, e.y - e.r * 0.62, 9, '#ff2020', 1); api.glow(c, e.x + 7, e.y - e.r * 0.62, 9, '#ff2020', 1); // eyes
      if (e.shieldT > 0) {
        c.strokeStyle = 'rgba(255,60,90,' + (0.5 + 0.4 * Math.sin(t * 20)).toFixed(2) + ')'; c.lineWidth = 5;
        c.beginPath(); c.arc(e.x, e.y, e.r + 16, 0, TAU * api.util.clamp(e.shieldT / 3, 0.05, 1)); c.stroke();
        api.glow(c, e.x, e.y, e.r * 2.2, '#ff2040', 0.35);
      }
    }
  };
})();

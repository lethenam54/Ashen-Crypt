window.BIOME_HAZARDS = window.BIOME_HAZARDS || {};
(function () {
  'use strict';
  const H = window.BIOME_HAZARDS, TAU = Math.PI * 2;
  H.visuals = H.visuals || {};

  function makeVisuals(hot) {
    return {
      drawFloor(f, B, api) {
        const W = api.arena.w, Hh = api.arena.h, m = api.arena.margin, T = 64;
        let seed = 1337;
        const rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        f.fillStyle = B.floor; f.fillRect(0, 0, W, Hh);
        for (let y = 0; y < Hh; y += T) {
          for (let x = 0; x < W; x += T) {
            const sh = rnd() * 0.05;
            f.fillStyle = (hot ? 'rgba(255,120,80,' : 'rgba(255,240,255,') + (sh * (hot ? 0.9 : 1)).toFixed(3) + ')';
            f.fillRect(x, y, T, T);
            if (rnd() < 0.3) { f.fillStyle = 'rgba(0,0,0,0.12)'; f.fillRect(x + 2, y + 2, T - 4, T - 4); }
          }
        }
        f.strokeStyle = 'rgba(0,0,0,0.65)'; f.lineWidth = 2; f.beginPath();
        for (let x = 0; x <= W; x += T) { f.moveTo(x, 0); f.lineTo(x, Hh); }
        for (let y = 0; y <= Hh; y += T) { f.moveTo(0, y); f.lineTo(W, y); }
        f.stroke();
        f.strokeStyle = hot ? 'rgba(130,40,30,0.5)' : 'rgba(70,62,82,0.35)'; f.lineWidth = 1; f.beginPath();
        for (let x = 1; x <= W; x += T) { f.moveTo(x, 0); f.lineTo(x, Hh); }
        for (let y = 1; y <= Hh; y += T) { f.moveTo(0, y); f.lineTo(W, y); }
        f.stroke();
        // cracks (glowing in the hot biome)
        const n = Math.round(W * Hh / 14000);
        f.strokeStyle = hot ? B.crack : 'rgba(0,0,0,0.7)'; f.lineWidth = hot ? 1.7 : 1.2;
        if (hot) { f.shadowColor = B.glow; f.shadowBlur = 5; }
        for (let i = 0; i < n; i++) {
          let x = rnd() * W, y = rnd() * Hh, a = rnd() * TAU;
          f.beginPath(); f.moveTo(x, y);
          const segs = 3 + Math.floor(rnd() * 5);
          for (let s = 0; s < segs; s++) {
            a += (rnd() - 0.5) * 1.2;
            x += Math.cos(a) * (6 + rnd() * 14); y += Math.sin(a) * (6 + rnd() * 14);
            f.lineTo(x, y);
            if (rnd() < 0.25) { f.moveTo(x, y); f.lineTo(x + Math.cos(a + 1) * 9, y + Math.sin(a + 1) * 9); f.moveTo(x, y); }
          }
          f.stroke();
        }
        f.shadowBlur = 0;
        f.fillStyle = '#09070c';
        f.fillRect(0, 0, W, m); f.fillRect(0, Hh - m, W, m); f.fillRect(0, 0, m, Hh); f.fillRect(W - m, 0, m, Hh);
        f.strokeStyle = hot ? 'rgba(255,106,43,0.35)' : 'rgba(120,105,140,0.35)'; f.lineWidth = 1.5;
        f.strokeRect(m, m, W - 2 * m, Hh - 2 * m);
      },
      drawPillar(c, pl, B, api) {
        c.save(); c.translate(pl.x, pl.y);
        if (pl.broken) {
          c.fillStyle = hot ? '#1a0c0e' : '#2a2530';
          for (let k = 0; k < 6; k++) {
            const a = k * 1.1 + pl.seed, d = 6 + (k % 3) * 7, x = Math.cos(a) * d, y = Math.sin(a) * d;
            c.beginPath(); c.moveTo(x, y); c.lineTo(x + 7, y + 2); c.lineTo(x + 3, y + 8); c.closePath(); c.fill();
          }
          c.restore(); return;
        }
        const r = pl.r, dmg = 1 - pl.hp / pl.maxHp;
        c.fillStyle = 'rgba(0,0,0,0.4)'; c.beginPath(); c.ellipse(5, 8, r, r * 0.8, 0, 0, TAU); c.fill();
        const oct = function (k) { c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + TAU / 16; c.lineTo(Math.cos(a) * r * k, Math.sin(a) * r * k); } c.closePath(); };
        oct(1);
        const g = c.createLinearGradient(-r, -r, r, r);
        g.addColorStop(0, hot ? '#3a1a1e' : '#6b6578'); g.addColorStop(1, hot ? '#0e0507' : '#2c2834');
        c.fillStyle = g; c.fill();
        c.strokeStyle = hot ? '#8a2e1a' : '#8a8298'; c.lineWidth = 1.5; c.stroke();
        oct(0.6); c.fillStyle = hot ? '#1a0b0e' : '#4a4556'; c.fill(); c.strokeStyle = hot ? '#05020a' : '#1c1922'; c.stroke();
        if (hot) {
          const h = 0.55 + 0.3 * Math.sin(api.time * 3 + pl.seed);
          c.strokeStyle = 'rgba(255,106,43,' + h.toFixed(3) + ')'; c.lineWidth = 1.6; c.beginPath();
          for (let k = 0; k < 4; k++) {
            const a = pl.seed + k * 1.57;
            c.moveTo(Math.cos(a) * r * 0.15, Math.sin(a) * r * 0.15);
            c.lineTo(Math.cos(a + 0.3) * r * 0.55, Math.sin(a + 0.3) * r * 0.55);
            c.lineTo(Math.cos(a - 0.1) * r * 0.92, Math.sin(a - 0.1) * r * 0.92);
          }
          c.stroke();
        }
        if (dmg > 0.2) {
          c.strokeStyle = '#0c0a10'; c.lineWidth = 1.5; c.beginPath();
          c.moveTo(-r * 0.5, -r * 0.6); c.lineTo(-r * 0.1, -r * 0.1); c.lineTo(-r * 0.3, r * 0.4);
          if (dmg > 0.55) { c.moveTo(r * 0.6, -r * 0.3); c.lineTo(r * 0.1, r * 0.1); c.lineTo(r * 0.4, r * 0.6); }
          c.stroke();
        }
        c.restore();
      },
      initAmbient(api) {
        const u = api.util, out = [];
        for (let i = 0; i < (hot ? 46 : 34); i++) {
          out.push({ x: u.rand(0, api.arena.w), y: u.rand(0, api.arena.h), v: hot ? u.rand(22, 55) : u.rand(14, 34), s: hot ? u.rand(1, 2.6) : u.rand(0.8, 2), ph: u.rand(0, 10), k: i % 3 });
        }
        return out;
      },
      updateAmbient(list, dt, api) {
        const W = api.arena.w, Hh = api.arena.h;
        for (let i = 0; i < list.length; i++) {
          const a = list[i];
          a.ph += dt;
          if (hot) { a.y -= a.v * dt; a.x += Math.sin(a.ph * 1.7) * 14 * dt; }
          else { a.y += a.v * 0.35 * dt; a.x += Math.sin(a.ph * 0.8) * 8 * dt + 5 * dt; }
          if (a.y < -6) a.y = Hh + 6; else if (a.y > Hh + 6) a.y = -6;
          if (a.x > W + 6) a.x = -6; else if (a.x < -6) a.x = W + 6;
        }
      },
      drawAmbient(c, list) {
        for (let i = 0; i < list.length; i++) {
          const a = list[i], fl = 0.6 + 0.4 * Math.sin(a.ph * 4 + i);
          if (hot) { c.fillStyle = a.k === 0 ? '#ff3a2a' : a.k === 1 ? '#ff6a2b' : '#ff9a3a'; c.globalAlpha = 0.55 * fl; }
          else { c.fillStyle = '#d8b890'; c.globalAlpha = 0.22 * fl; }
          c.fillRect(a.x - a.s / 2, a.y - a.s / 2, a.s, a.s);
        }
        c.globalAlpha = 1;
      }
    };
  }
  H.visuals[0] = makeVisuals(false);
  H.visuals[1] = makeVisuals(true);

  /* ---------------- hazards (draw hooks render above the darkness overlay) ---------------- */
  H.magma_vents = {
    init() { return { vents: [], t: 3.5 }; },
    update(dt, api, s) {
      const u = api.util, p = api.player, dm = api.stage.dmgMul || 1, W = api.arena.w, Hh = api.arena.h;
      s.t -= dt;
      if (s.t <= 0 && api.phase === 'play') {
        s.t = 5.5;
        const n = api.isBoss ? 1 + (Math.random() < 0.5 ? 1 : 0) : 2 + (Math.random() < 0.5 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          const r = 36, m = api.arena.margin + r + 8;
          for (let k = 0; k < 20; k++) {
            const x = u.rand(m, W - m), y = u.rand(m, Hh - m);
            let ok = true;
            for (let j = 0; j < api.pillars.length && ok; j++) { const pl = api.pillars[j]; if (!pl.broken && u.dist(x, y, pl.x, pl.y) < pl.r + r + 16) ok = false; }
            for (let j = 0; j < s.vents.length && ok; j++) if (u.dist(x, y, s.vents[j].x, s.vents[j].y) < r * 2 + 20) ok = false;
            if (ok) { s.vents.push({ x: x, y: y, r: r, st: 0, t: 0, tick: 0 }); break; }
          }
        }
        if (s.vents.length) api.playSfx('warn');
      }
      for (let i = s.vents.length - 1; i >= 0; i--) {
        const v = s.vents[i];
        v.t += dt;
        if (v.st === 0 && v.t >= 1.1) {
          v.st = 1; v.t = 0; v.tick = 0;
          api.addParticles(v.x, v.y, 16, '#ff7a2a', 200, 0.7, 3); api.addRing(v.x, v.y, 8, v.r + 10, 0.3, '#ff5a1a', 4); api.playSfx('nova');
        } else if (v.st === 1) {
          if (Math.random() < dt * 8) api.addParticles(v.x + u.rand(-v.r, v.r) * 0.6, v.y, 1, '#ffb050', 60, 0.5, 2);
          if (u.dist(v.x, v.y, p.x, p.y) < v.r + p.r * 0.5) {
            api.slowPlayer(0.25);
            v.tick -= dt;
            if (v.tick <= 0) { v.tick = 0.45; api.dotPlayer(5 * dm); }
          }
          if (v.t >= 3.2) s.vents.splice(i, 1);
        }
      }
    },
    draw(c, api, s) {
      const clamp = api.util.clamp, t = api.time;
      c.save();
      for (let i = 0; i < s.vents.length; i++) {
        const v = s.vents[i];
        if (v.st === 0) {
          const k = v.t / 1.1, pu = 0.5 + 0.5 * Math.sin(t * 14);
          c.fillStyle = 'rgba(255,120,30,' + (0.1 + 0.15 * pu).toFixed(3) + ')';
          c.beginPath(); c.arc(v.x, v.y, v.r, 0, TAU); c.fill();
          c.strokeStyle = 'rgba(255,150,50,' + (0.55 + 0.4 * pu).toFixed(3) + ')'; c.lineWidth = 2.5; c.stroke();
          c.beginPath(); c.arc(v.x, v.y, v.r * k, 0, TAU); c.strokeStyle = 'rgba(255,200,90,0.6)'; c.lineWidth = 1.5; c.stroke();
        } else {
          const a = clamp((3.2 - v.t) / 0.6, 0, 1);
          const g = c.createRadialGradient(v.x, v.y, 2, v.x, v.y, v.r);
          g.addColorStop(0, 'rgba(255,210,90,' + (0.85 * a).toFixed(3) + ')');
          g.addColorStop(0.6, 'rgba(255,90,20,' + (0.7 * a).toFixed(3) + ')');
          g.addColorStop(1, 'rgba(120,20,10,' + (0.55 * a).toFixed(3) + ')');
          c.fillStyle = g; c.beginPath(); c.arc(v.x, v.y, v.r, 0, TAU); c.fill();
          c.fillStyle = 'rgba(255,230,140,' + (0.7 * a).toFixed(3) + ')';
          for (let k = 0; k < 4; k++) {
            const bt = (v.t * 1.6 + k * 0.25) % 1;
            c.beginPath(); c.arc(v.x + Math.cos(k * 2.1 + v.t) * v.r * 0.5, v.y + Math.sin(k * 1.7) * v.r * 0.4 - bt * 6, 1 + 2.5 * (1 - bt), 0, TAU); c.fill();
          }
          c.globalCompositeOperation = 'lighter'; api.glow(c, v.x, v.y, v.r * 1.5, '#ff5a10', 0.4 * a); c.globalCompositeOperation = 'source-over';
        }
      }
      c.restore();
    }
  };

  H.cinder_gust = {
    init() { return { st: 0, t: 8, dx: 0, dy: 0 }; },
    update(dt, api, g) {
      g.t -= dt;
      if (g.st === 0 && g.t <= 0) {
        g.dx = (Math.random() < 0.5 ? -1 : 1) * Math.SQRT1_2; g.dy = (Math.random() < 0.5 ? -1 : 1) * Math.SQRT1_2;
        g.st = 1; g.t = 1.0; api.setGustDir(g.dx, g.dy);
      } else if (g.st === 1 && g.t <= 0) { g.st = 2; g.t = 3.0; }
      else if (g.st === 2) {
        api.pushPlayer(g.dx * 55 * dt, g.dy * 55 * dt);
        api.nudgeProjectiles(g.dx * 70 * dt, g.dy * 70 * dt);
        if (g.t <= 0) { g.st = 0; g.t = 7; api.setGustDir(0, 0); }
      }
    },
    draw(c, api, g) {
      if (g.st <= 0) return;
      const W = api.arena.w, Hh = api.arena.h, sp = g.st === 2 ? 220 : 70;
      c.save();
      c.strokeStyle = g.st === 1 ? 'rgba(255,170,110,0.14)' : 'rgba(255,170,110,0.22)'; c.lineWidth = 1.5; c.lineCap = 'round';
      c.beginPath();
      for (let i = 0; i < 16; i++) {
        const bx = (i * 131.7) % W, by = (i * 263.3 + i * i * 17) % Hh;
        const x = (((bx + g.dx * api.time * sp) % W) + W) % W, y = (((by + g.dy * api.time * sp) % Hh) + Hh) % Hh;
        c.moveTo(x, y); c.lineTo(x + g.dx * 30, y + g.dy * 30);
      }
      c.stroke(); c.restore();
    }
  };

  H.scorching_pillars = {
    init() { return { burnT: 0.8 }; },
    update(dt, api, s) {
      const p = api.player, dist = api.util.dist;
      let inside = false;
      for (let i = 0; i < api.pillars.length; i++) {
        const pl = api.pillars[i];
        if (!pl.broken && dist(p.x, p.y, pl.x, pl.y) < pl.r + 14) { inside = true; break; }
      }
      if (inside) { s.burnT -= dt; if (s.burnT <= 0) { s.burnT = 0.8; api.dotPlayer(3 * (api.stage.dmgMul || 1)); } }
      else s.burnT = 0.8;
    },
    draw(c, api) {
      c.save(); c.lineWidth = 1.5;
      for (let i = 0; i < api.pillars.length; i++) {
        const pl = api.pillars[i];
        if (pl.broken) continue;
        c.strokeStyle = 'rgba(255,70,40,' + (0.28 + 0.2 * Math.sin(api.time * 4 + i)).toFixed(3) + ')';
        c.beginPath(); c.arc(pl.x, pl.y, pl.r + 14, 0, TAU); c.stroke();
      }
      c.restore();
    }
  };

  /* ---------------- Biome 2: Frostbound Vault ---------------- */
  H.visuals[2] = {
    drawFloor(f, B, api) {
      const W = api.arena.w, Hh = api.arena.h, m = api.arena.margin, T = 64;
      let seed = 2719;
      const rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      f.fillStyle = B.floor; f.fillRect(0, 0, W, Hh);
      for (let y = 0; y < Hh; y += T) {
        for (let x = 0; x < W; x += T) {
          const sh = rnd() * 0.08;
          f.fillStyle = 'rgba(126,232,255,' + sh.toFixed(3) + ')';
          f.fillRect(x, y, T, T);
          if (rnd() < 0.35) { f.fillStyle = B.tile; f.globalAlpha = 0.45; f.fillRect(x + 2, y + 2, T - 4, T - 4); f.globalAlpha = 1; }
        }
      }
      f.strokeStyle = 'rgba(4,10,18,0.72)'; f.lineWidth = 2; f.beginPath();
      for (let x = 0; x <= W; x += T) { f.moveTo(x, 0); f.lineTo(x, Hh); }
      for (let y = 0; y <= Hh; y += T) { f.moveTo(0, y); f.lineTo(W, y); }
      f.stroke();
      f.strokeStyle = 'rgba(126,232,255,0.16)'; f.lineWidth = 1; f.beginPath();
      for (let x = 1; x <= W; x += T) { f.moveTo(x, 0); f.lineTo(x, Hh); }
      for (let y = 1; y <= Hh; y += T) { f.moveTo(0, y); f.lineTo(W, y); }
      f.stroke();
      // glacier cracks
      const n = Math.round(W * Hh / 13000);
      f.strokeStyle = B.crack; f.lineWidth = 1.6;
      f.shadowColor = B.glow; f.shadowBlur = 4;
      for (let i = 0; i < n; i++) {
        let x = rnd() * W, y = rnd() * Hh, a = rnd() * TAU;
        f.beginPath(); f.moveTo(x, y);
        const segs = 3 + Math.floor(rnd() * 5);
        for (let s = 0; s < segs; s++) {
          a += (rnd() - 0.5) * 1.1;
          x += Math.cos(a) * (8 + rnd() * 16); y += Math.sin(a) * (8 + rnd() * 16);
          f.lineTo(x, y);
          if (rnd() < 0.3) { f.moveTo(x, y); f.lineTo(x + Math.cos(a + 0.9) * 10, y + Math.sin(a + 0.9) * 10); f.moveTo(x, y); }
        }
        f.stroke();
      }
      f.shadowBlur = 0;
      f.fillStyle = '#060c14';
      f.fillRect(0, 0, W, m); f.fillRect(0, Hh - m, W, m); f.fillRect(0, 0, m, Hh); f.fillRect(W - m, 0, m, Hh);
      f.strokeStyle = 'rgba(126,232,255,0.34)'; f.lineWidth = 1.5;
      f.strokeRect(m, m, W - 2 * m, Hh - 2 * m);
    },
    drawPillar(c, pl, B, api) {
      c.save(); c.translate(pl.x, pl.y);
      if (pl.broken) {
        c.fillStyle = '#16293d';
        for (let k = 0; k < 6; k++) {
          const a = k * 1.1 + pl.seed, d = 6 + (k % 3) * 7, x = Math.cos(a) * d, y = Math.sin(a) * d;
          c.beginPath(); c.moveTo(x, y); c.lineTo(x + 7, y + 2); c.lineTo(x + 3, y + 8); c.closePath(); c.fill();
        }
        c.restore(); return;
      }
      const r = pl.r, dmg = 1 - pl.hp / pl.maxHp;
      c.fillStyle = 'rgba(4,10,18,0.48)'; c.beginPath(); c.ellipse(5, 8, r, r * 0.8, 0, 0, TAU); c.fill();
      const poly = function (k) { c.beginPath(); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + pl.seed * 0.2; c.lineTo(Math.cos(a) * r * k, Math.sin(a) * r * k); } c.closePath(); };
      poly(1);
      const g = c.createLinearGradient(-r, -r, r, r);
      g.addColorStop(0, '#4f7ea3'); g.addColorStop(0.55, B.pillar); g.addColorStop(1, '#102030');
      c.fillStyle = g; c.fill();
      c.strokeStyle = '#7ee8ff'; c.lineWidth = 1.4; c.stroke();
      poly(0.58); c.fillStyle = '#1b354d'; c.fill(); c.strokeStyle = 'rgba(180,242,255,0.45)'; c.lineWidth = 1; c.stroke();
      const sh = 0.25 + 0.18 * Math.sin(api.time * 2.2 + pl.seed);
      c.strokeStyle = 'rgba(180,246,255,' + sh.toFixed(3) + ')'; c.lineWidth = 1.2; c.beginPath();
      c.moveTo(-r * 0.55, -r * 0.35); c.lineTo(0, -r * 0.58); c.lineTo(r * 0.45, -r * 0.2);
      c.stroke();
      if (dmg > 0.2) {
        c.strokeStyle = '#07101a'; c.lineWidth = 1.5; c.beginPath();
        c.moveTo(-r * 0.45, -r * 0.55); c.lineTo(-r * 0.08, -r * 0.08); c.lineTo(-r * 0.28, r * 0.42);
        if (dmg > 0.55) { c.moveTo(r * 0.52, -r * 0.25); c.lineTo(r * 0.08, r * 0.12); c.lineTo(r * 0.38, r * 0.52); }
        c.stroke();
      }
      c.restore();
    },
    initAmbient(api) {
      const u = api.util, out = [];
      for (let i = 0; i < 42; i++) {
        out.push({ x: u.rand(0, api.arena.w), y: u.rand(0, api.arena.h), v: u.rand(12, 28), s: u.rand(1, 2.4), ph: u.rand(0, 10), k: i % 3 });
      }
      return out;
    },
    updateAmbient(list, dt, api) {
      const W = api.arena.w, Hh = api.arena.h;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        a.ph += dt;
        a.y += a.v * dt;
        a.x += Math.sin(a.ph * 1.1) * 12 * dt + 4 * dt;
        if (a.y > Hh + 6) a.y = -6;
        if (a.x > W + 6) a.x = -6; else if (a.x < -6) a.x = W + 6;
      }
    },
    drawAmbient(c, list) {
      for (let i = 0; i < list.length; i++) {
        const a = list[i], fl = 0.55 + 0.45 * Math.sin(a.ph * 3 + i);
        c.fillStyle = a.k === 0 ? '#e8fbff' : a.k === 1 ? '#9eeeff' : '#c8f4ff';
        c.globalAlpha = 0.34 * fl;
        c.fillRect(a.x - a.s / 2, a.y - a.s / 2, a.s, a.s);
      }
      c.globalAlpha = 1;
    }
  };

  H.ice_patches = {
    init(api) {
      const u = api.util, W = api.arena.w, Hh = api.arena.h, count = 3 + (Math.random() < 0.5 ? 1 : 0);
      const patches = [];
      for (let i = 0; i < count; i++) {
        const rx = u.rand(54, 78), ry = u.rand(36, 54), rot = u.rand(0, Math.PI), pad = Math.max(rx, ry) + api.arena.margin + 12;
        for (let k = 0; k < 28; k++) {
          const x = u.rand(pad, W - pad), y = u.rand(pad, Hh - pad);
          let ok = true;
          for (let j = 0; j < api.pillars.length && ok; j++) {
            const pl = api.pillars[j];
            if (!pl.broken && u.dist(x, y, pl.x, pl.y) < Math.max(rx, ry) + pl.r + 12) ok = false;
          }
          for (let j = 0; j < patches.length && ok; j++) {
            const o = patches[j];
            if (u.dist(x, y, o.x, o.y) < Math.max(rx, ry) + Math.max(o.rx, o.ry) + 22) ok = false;
          }
          if (ok) { patches.push({ x: x, y: y, rx: rx, ry: ry, rot: rot, c: Math.cos(-rot), s: Math.sin(-rot), seed: u.rand(0, 6.28) }); break; }
        }
      }
      return { patches: patches, scrapes: [], lastX: api.player.x, lastY: api.player.y };
    },
    update(dt, api, s) {
      const p = api.player;
      let onIce = false;
      for (let i = 0; i < s.patches.length; i++) {
        const pt = s.patches[i];
        const dx = p.x - pt.x, dy = p.y - pt.y;
        const lx = dx * pt.c - dy * pt.s, ly = dx * pt.s + dy * pt.c;
        if ((lx * lx) / (pt.rx * pt.rx) + (ly * ly) / (pt.ry * pt.ry) <= 1) { onIce = true; break; }
      }
      if (onIce) {
        api.setIceSlip(true, 0.90);
        const mx = p.x - s.lastX, my = p.y - s.lastY;
        if (mx * mx + my * my > 6) {
          s.scrapes.push({ x0: s.lastX, y0: s.lastY, x1: p.x, y1: p.y, life: 0.65, max: 0.65 });
          if (s.scrapes.length > 28) s.scrapes.shift();
        }
      }
      s.lastX = p.x; s.lastY = p.y;
      for (let i = s.scrapes.length - 1; i >= 0; i--) {
        s.scrapes[i].life -= dt;
        if (s.scrapes[i].life <= 0) s.scrapes.splice(i, 1);
      }
    },
    draw(c, api, s) {
      c.save();
      for (let i = 0; i < s.patches.length; i++) {
        const pt = s.patches[i];
        c.save(); c.translate(pt.x, pt.y); c.rotate(pt.rot);
        const g = c.createRadialGradient(-pt.rx * 0.22, -pt.ry * 0.22, 4, 0, 0, Math.max(pt.rx, pt.ry));
        g.addColorStop(0, 'rgba(215,250,255,0.28)');
        g.addColorStop(0.65, 'rgba(110,220,250,0.18)');
        g.addColorStop(1, 'rgba(60,150,205,0.08)');
        c.fillStyle = g;
        c.beginPath(); c.ellipse(0, 0, pt.rx, pt.ry, 0, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(170,240,255,0.34)'; c.lineWidth = 1.5; c.stroke();
        // subtle glossy sheen streaks (low opacity so red telegraphs remain readable)
        c.strokeStyle = 'rgba(235,252,255,0.22)'; c.lineWidth = 2; c.lineCap = 'round';
        c.beginPath();
        c.moveTo(-pt.rx * 0.45, -pt.ry * 0.25); c.lineTo(pt.rx * 0.15, -pt.ry * 0.35);
        c.moveTo(-pt.rx * 0.2, pt.ry * 0.18); c.lineTo(pt.rx * 0.4, pt.ry * 0.08);
        c.stroke();
        c.restore();
      }
      if (s.scrapes.length) {
        c.lineCap = 'round';
        for (let i = 0; i < s.scrapes.length; i++) {
          const sc = s.scrapes[i], a = (sc.life / sc.max) * 0.45;
          c.strokeStyle = 'rgba(225,250,255,' + a.toFixed(3) + ')';
          c.lineWidth = 1.8;
          c.beginPath(); c.moveTo(sc.x0, sc.y0); c.lineTo(sc.x1, sc.y1); c.stroke();
        }
      }
      c.restore();
    }
  };
})();

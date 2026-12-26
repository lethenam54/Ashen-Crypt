window.ENEMY_SKINS = window.ENEMY_SKINS || {};
(function () {
  'use strict';
  const S = window.ENEMY_SKINS, TAU = Math.PI * 2;
  function poly(c, p) {
    c.beginPath(); c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    c.closePath();
  }

  // Light ambient frost aura + tiny drifting ice crystals (preserves caller alpha)
  function frostAura(c, e) {
    const r = e.r, t = e.t;
    c.save();
    const g = c.createRadialGradient(0, 0, r * 0.25, 0, 0, r * 1.45);
    g.addColorStop(0, 'rgba(130,225,255,0.22)');
    g.addColorStop(0.65, 'rgba(90,195,245,0.10)');
    g.addColorStop(1, 'rgba(90,195,245,0)');
    c.fillStyle = g;
    c.fillRect(-r * 1.5, -r * 1.5, r * 3, r * 3);
    for (let i = 0; i < 4; i++) {
      const a = t * (0.9 + (i % 2) * 0.45) + i * 1.57;
      const dist = r * (0.92 + 0.26 * Math.sin(t * 2.1 + i * 2.3));
      const x = Math.cos(a) * dist, y = Math.sin(a) * dist * 0.85 - ((t * 7 + i * 5) % 6) + 3;
      const sz = 1.6 + (i % 2) * 0.9;
      c.fillStyle = i % 2 ? 'rgba(220,250,255,0.85)' : 'rgba(135,225,255,0.75)';
      poly(c, [x, y - sz, x + sz * 0.7, y, x, y + sz, x - sz * 0.7, y]);
      c.fill();
    }
    c.restore();
  }

  // 1. Frost Ghoul (r=13): jagged ice-shard corpse/imp with pale-blue eyes and frosted claws
  S.frost_ghoul = function (c, e) {
    c.save();
    frostAura(c, e);
    const s = e.r / 13, fx = Math.cos(e.face) >= 0 ? 1 : -1, sw = Math.sin(e.t * 9) * 3;
    c.scale(fx * s, s);
    // frosted legs
    c.strokeStyle = '#79bddc'; c.lineWidth = 2; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-3, 7); c.lineTo(-4 + sw, 14); c.moveTo(3, 7); c.lineTo(4 - sw, 14); c.stroke();
    // jagged back ice-shards
    c.fillStyle = '#a8ecff';
    poly(c, [-5, -5, -11, -10, -6, -1]); c.fill();
    poly(c, [-6, 0, -12, -2, -6, 5]); c.fill();
    // hunched frozen torso
    c.fillStyle = '#2c5370'; c.strokeStyle = '#8ee4ff'; c.lineWidth = 1;
    poly(c, [-7, -3, 5, -5, 7, 4, 3, 9, -5, 8]); c.fill(); c.stroke();
    // crystalline rib highlight
    c.fillStyle = '#62a9cf';
    poly(c, [-3, -2, 3, -3, 4, 4, -2, 5]); c.fill();
    // outstretched frosted claws (clear +x facing)
    c.strokeStyle = '#bcefff'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(4, -1); c.lineTo(11, 1 + sw * 0.25); c.moveTo(3, 3); c.lineTo(10, 6 - sw * 0.25); c.stroke();
    c.fillStyle = '#e4fbff';
    poly(c, [10, -1, 15, 0.5, 11, 2.5]); c.fill();
    poly(c, [9, 4, 14, 6.5, 10, 7.5]); c.fill();
    // angular imp skull + frost horns
    c.fillStyle = '#c5eefc';
    poly(c, [-5, -10, 0, -14, 6, -11, 7, -6, 3, -4, -4, -5]); c.fill();
    c.fillStyle = '#e8fcff';
    poly(c, [-2, -13, -5, -17, 1, -14]); c.fill();
    poly(c, [2, -13, 6, -17, 5, -11]); c.fill();
    // pale-blue glowing eyes facing forward
    c.fillStyle = '#0c2233';
    poly(c, [0.5, -10, 5.5, -9.5, 5, -7, 0.5, -7.5]); c.fill();
    c.fillStyle = '#d8ffff';
    c.fillRect(1.5, -9.3, 1.6, 1.5); c.fillRect(4.1, -9.1, 1.5, 1.5);
    c.restore();
  };

  // 2. Glacier Wolf (r=10): sleek white-cyan frost wolf with pointed ears and glowing icy eyes
  S.glacier_wolf = function (c, e) {
    c.save();
    frostAura(c, e);
    const s = e.r / 10, sw = Math.sin(e.t * 18) * 3.5;
    c.rotate(e.face); c.scale(s, s);
    // striding legs
    c.strokeStyle = '#7ec8e8'; c.lineWidth = 2.1; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-7, 3); c.lineTo(-9 + sw, 8.5); c.moveTo(5, 3); c.lineTo(8 - sw, 8.5);
    c.moveTo(-7, -3); c.lineTo(-9 - sw, -8.5); c.moveTo(5, -3); c.lineTo(8 + sw, -8.5);
    c.stroke();
    // crystalline frost tail
    c.fillStyle = '#8ee4ff';
    poly(c, [-10, -2, -20, -4 + sw * 0.3, -17, 0, -20, 4 + sw * 0.3, -10, 2]); c.fill();
    // sleek white-cyan lupine body
    c.fillStyle = '#d6f4ff'; c.strokeStyle = '#5bb8e8'; c.lineWidth = 1;
    poly(c, [-11, -3, -3, -6, 7, -5.5, 10, 0, 7, 5.5, -3, 6, -11, 3]); c.fill(); c.stroke();
    // icy dorsal spine shards
    c.fillStyle = '#74d2f4';
    poly(c, [-6, -2.5, -1, -4, 4, -2, 0, 0, 4, 2, -1, 4, -6, 2.5]); c.fill();
    // sharp wolf head & snout (+x)
    c.fillStyle = '#eefbff';
    poly(c, [7, -5, 15, -3, 20, 0, 15, 3, 7, 5]); c.fill();
    // pointed ears
    c.fillStyle = '#62b8e2';
    poly(c, [7, -4.5, 4, -10.5, 12, -5]); c.fill();
    poly(c, [7, 4.5, 4, 10.5, 12, 5]); c.fill();
    // glowing icy eyes
    c.fillStyle = '#0e2c44';
    poly(c, [11, -3.2, 15.5, -1.8, 11.5, -0.8]); c.fill();
    poly(c, [11, 3.2, 15.5, 1.8, 11.5, 0.8]); c.fill();
    c.fillStyle = '#a8ffff';
    c.fillRect(12.2, -2.5, 2.1, 1.1); c.fillRect(12.2, 1.4, 2.1, 1.1);
    c.restore();
  };

  // 3. Rime Wraith (r=12): hooded frost spirit holding a swaying glowing cyan lantern
  S.rime_wraith = function (c, e) {
    c.save();
    frostAura(c, e);
    const s = e.r / 12, bob = Math.sin(e.t * 3.5) * 1.5, fx = Math.cos(e.face) >= 0 ? 1 : -1;
    c.scale(s, s); c.translate(0, bob);
    // hooded spectral cloak
    c.save(); c.scale(fx, 1);
    c.fillStyle = 'rgba(42,108,148,0.88)'; c.strokeStyle = '#9ef2ff'; c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(1, -15); c.lineTo(8, -8); c.lineTo(9, 10);
    for (let i = 0; i < 4; i++) c.lineTo(9 - (i + 1) * 4.5, 10 + (i % 2 ? -2 : 4) + Math.sin(e.t * 5 + i) * 1.4);
    c.lineTo(-8, -6); c.lineTo(-4, -13); c.closePath(); c.fill(); c.stroke();
    // frost shoulder mantle
    c.fillStyle = '#bceeff';
    poly(c, [-7, -4, 0, -7, 7, -4, 4, 0, -4, 0]); c.fill();
    // dark hood hollow + glowing eyes facing +x
    c.fillStyle = '#071b29';
    poly(c, [-1, -11, 5, -9.5, 5.5, -5.5, 0, -4.5, -2.5, -7.5]); c.fill();
    c.fillStyle = '#d4ffff';
    c.fillRect(0.6, -8.5, 1.7, 1.6); c.fillRect(3.3, -8.3, 1.6, 1.6);
    c.restore();
    // swaying glowing cyan lantern held toward e.face
    c.save();
    c.rotate(e.face);
    const sway = Math.sin(e.t * 5.2) * 0.24;
    c.strokeStyle = '#a8ecff'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(4, 2); c.lineTo(13, 0); c.stroke();
    c.translate(13, 0); c.rotate(sway - e.face);
    const bright = e.aimT > 0 ? 1 : 0.65;
    const lg = c.createRadialGradient(0, 4, 1, 0, 4, e.aimT > 0 ? 12 : 8.5);
    lg.addColorStop(0, 'rgba(180,255,255,' + bright + ')');
    lg.addColorStop(1, 'rgba(70,220,255,0)');
    c.fillStyle = lg; c.fillRect(-12, -8, 24, 24);
    c.fillStyle = '#d8ffff'; c.strokeStyle = '#2d7aa6'; c.lineWidth = 1.1;
    poly(c, [0, 0, 3.2, 3.5, 2.2, 7.5, -2.2, 7.5, -3.2, 3.5]); c.fill(); c.stroke();
    c.restore();
    c.restore();
  };

  // 4. Permafrost Brute (r=22): bulky glacier golem with crystalline shoulder spikes
  S.permafrost_brute = function (c, e) {
    c.save();
    frostAura(c, e);
    const s = e.r / 22, fx = Math.cos(e.face) >= 0 ? 1 : -1, wob = Math.sin(e.t * 4) * 0.04;
    c.scale(fx * s * (1 + wob), s * (1 - wob));
    // heavy glacier legs
    c.fillStyle = '#26496b';
    poly(c, [-12, 10, -4, 10, -3, 21, -13, 21]); c.fill();
    poly(c, [4, 10, 12, 10, 13, 21, 3, 21]); c.fill();
    // massive faceted torso
    c.fillStyle = '#3a6b96'; c.strokeStyle = '#9be8ff'; c.lineWidth = 1.4;
    poly(c, [-17, -10, 0, -15, 17, -10, 15, 12, 0, 16, -15, 12]); c.fill(); c.stroke();
    // icy chest plate facet
    c.fillStyle = '#62a4cf';
    poly(c, [-9, -8, 9, -8, 7, 7, 0, 10, -7, 7]); c.fill();
    // crystalline shoulder spikes (left & right)
    c.fillStyle = '#b4f0ff'; c.strokeStyle = '#3a7da8'; c.lineWidth = 1;
    poly(c, [-15, -8, -24, -18, -12, -14, -17, -23, -7, -13]); c.fill(); c.stroke();
    poly(c, [15, -8, 25, -17, 13, -13, 18, -22, 7, -13]); c.fill(); c.stroke();
    // heavy frosted arms (front arm reaching slightly forward +x)
    c.fillStyle = '#2d5880';
    poly(c, [-18, -5, -13, -4, -14, 12, -21, 10]); c.fill();
    poly(c, [13, -5, 21, -2, 23, 11, 14, 12]); c.fill();
    // recessed golem head + bright icy eyes facing +x
    c.fillStyle = '#89d4f2';
    poly(c, [-6, -15, 4, -17, 10, -11, 8, -4, -4, -4]); c.fill();
    c.fillStyle = '#0a1e30';
    poly(c, [-1, -11.5, 8.5, -11, 8, -7, -1, -7.5]); c.fill();
    c.fillStyle = '#d6ffff';
    poly(c, [0.5, -10.5, 3.8, -9.8, 0.8, -8.3]); c.fill();
    poly(c, [4.8, -10.3, 7.8, -9.6, 5, -8.2]); c.fill();
    c.restore();
  };

  // 5. Shatter Spore (r=14): unstable faceted ice crystal orb pulsing bright cyan-white before exploding
  S.shatter_spore = function (c, e) {
    c.save();
    frostAura(c, e);
    const fusing = e.fuse > 0, s = e.r / 14;
    const pRate = fusing ? 38 : 9, pAmp = fusing ? 0.18 : 0.08;
    const pulse = 1 + pAmp * Math.sin(e.t * pRate);
    c.scale(s, s);
    // directional crystal prow showing facing
    c.save(); c.rotate(e.face);
    c.fillStyle = fusing ? '#ffffff' : '#b8f6ff';
    poly(c, [10 * pulse, -4, 19 * pulse, 0, 10 * pulse, 4]); c.fill();
    c.restore();
    // outer faceted crystal shell (slow spin)
    c.save(); c.rotate(e.t * (fusing ? 4.2 : 1.1));
    const n = 8;
    c.fillStyle = fusing ? '#9ef6ff' : '#4fa8d8';
    c.strokeStyle = fusing ? '#ffffff' : '#bcefff';
    c.lineWidth = fusing ? 1.8 : 1.2;
    c.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = i * Math.PI / n, r = (i % 2 ? 9.5 : 14.2) * pulse;
      if (i) c.lineTo(Math.cos(a) * r, Math.sin(a) * r); else c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath(); c.fill(); c.stroke();
    // inner hexagonal crystal core
    c.fillStyle = fusing ? '#e8ffff' : '#8ce6ff';
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3 + 0.3, r = 7.2 * pulse;
      if (i) c.lineTo(Math.cos(a) * r, Math.sin(a) * r); else c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath(); c.fill();
    // bright unstable core diamond
    c.fillStyle = '#ffffff';
    const cr = (fusing ? 4.4 : 2.8) * pulse;
    poly(c, [0, -cr, cr, 0, 0, cr, -cr, 0]); c.fill();
    c.restore();
    c.restore();
  };

  // 6. Ice Bastion (r=17): bulky frosted knight + crisp glowing 120-deg front ice shield arc
  S.ice_bastion = function (c, e) {
    c.save();
    frostAura(c, e);
    const s = e.r / 17, fx = Math.cos(e.face) >= 0 ? 1 : -1, sw = Math.sin(e.t * 5) * 2.3;
    // Knight body
    c.save();
    c.scale(fx * s, s);
    // armored greaves
    c.strokeStyle = '#9ad8f4'; c.lineWidth = 2.6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-4, 10); c.lineTo(-4 + sw, 18); c.moveTo(4, 10); c.lineTo(4 - sw, 18); c.stroke();
    // frosted plate cuirass
    c.fillStyle = '#325a82'; c.strokeStyle = '#9be8ff'; c.lineWidth = 1.1;
    poly(c, [-10, -6, 10, -6, 8, 12, -8, 12]); c.fill(); c.stroke();
    c.fillStyle = '#5e96c4';
    poly(c, [-5, -5, 5, -5, 4, 8, 0, 11, -4, 8]); c.fill();
    // crystalline pauldrons
    c.fillStyle = '#8ad4f5';
    poly(c, [-15, -7, -7, -11, -4, -3, -12, -1]); c.fill();
    poly(c, [15, -7, 7, -11, 4, -3, 12, -1]); c.fill();
    // frosted greathelm + ice crest
    c.fillStyle = '#73b3dc';
    poly(c, [-6, -10, -6, -17, 0, -20.5, 6, -17, 6, -10, 3, -8, -3, -8]); c.fill();
    c.fillStyle = '#d4f9ff';
    poly(c, [-1, -20, 2, -25.5, 4.5, -18.5]); c.fill();
    // visor slit + cyan eyes
    c.fillStyle = '#081826'; c.fillRect(-4, -15.5, 8.5, 2.5);
    c.fillStyle = '#b4ffff'; c.fillRect(-1.5, -15.1, 1.7, 1.5); c.fillRect(1.8, -15.1, 1.7, 1.5);
    // ice spear
    c.strokeStyle = '#9fdcf4'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(11, 3); c.lineTo(14, -20); c.stroke();
    c.fillStyle = '#e0fbff';
    poly(c, [14, -26, 11.5, -19.5, 16.5, -19.5]); c.fill();
    c.restore();

    // Crisp glowing 120-degree front ice shield arc matching shield_front exact block angle (+-PI/3)
    const a0 = e.face - Math.PI / 3, a1 = e.face + Math.PI / 3, sr = e.r + 6;
    c.save();
    c.lineCap = 'butt';
    c.strokeStyle = 'rgba(110,215,255,0.34)'; c.lineWidth = 9;
    c.beginPath(); c.arc(0, 0, sr, a0, a1); c.stroke();
    c.shadowColor = '#7eeeff'; c.shadowBlur = 10;
    c.strokeStyle = '#d8fbff'; c.lineWidth = 3.2;
    c.beginPath(); c.arc(0, 0, sr, a0, a1); c.stroke();
    // crisp faceted ice-shard tips at arc center and ends
    c.shadowBlur = 0; c.fillStyle = '#eefeff';
    const marks = [a0, e.face, a1];
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i], tip = sr + (i === 1 ? 4.2 : 2.6);
      poly(c, [
        Math.cos(m) * tip, Math.sin(m) * tip,
        Math.cos(m - 0.1) * (sr - 1.5), Math.sin(m - 0.1) * (sr - 1.5),
        Math.cos(m + 0.1) * (sr - 1.5), Math.sin(m + 0.1) * (sr - 1.5)
      ]);
      c.fill();
    }
    c.restore();
    c.restore();
  };
})();

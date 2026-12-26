(function () {
  const LORE = {
    prologue: "Malakor shattered the First Hearth, burying the crypt in ash. You are the last Lantern-Bearer—rekindle it before the flame dies.",
    epilogue: "Malakor crumbles to ember, and the First Hearth roars back to life. Ash clears from the vault, leaving your lantern unbroken.",
    warden: {
      name: "Headless Warden",
      epithet: "Oathbound Captain",
      intro: "None pass the sealed gate while my oath burns.",
      p2: "My bones remember war—kneel, bearer!",
      defeat: "The gate yields... keep the flame alive."
    },
    malakor: {
      name: "Malakor",
      epithet: "Demon Sovereign",
      intro: "A dying spark dares step into my throne of ash?",
      pact60: "Blood answers my call—bleed beneath my crown!",
      pact30: "Let the Eclipse swallow your pitiful lantern!",
      defeat: "Impossible... the Hearth burns once more..."
    }
  };

  const TABS = [
    { id: "atk", name: "ATK", unlockedAt: 1 },
    { id: "arc", name: "ARC", unlockedAt: 3 },
    { id: "sum", name: "SUM", unlockedAt: 5 },
    { id: "def", name: "DEF", unlockedAt: 1 }
  ];

  const UPGRADES = [
    {
      id: "atk_dmg", tab: "atk", unlockedAt: 1, name: "Lantern Might", max: 8, baseCost: 10, growth: 1.48,
      desc: "+22% bolt damage per rank.",
      milestone: { rank: 4, desc: "R4: +15% bonus damage." },
      branchA: { name: "Executioner", desc: "+35% dmg vs foes under 40% HP." },
      branchB: { name: "Concussive", desc: "Knockback and brief slow on hit." }
    },
    {
      id: "atk_spd", tab: "atk", unlockedAt: 1, name: "Quick Wick", max: 6, baseCost: 12, growth: 1.52,
      desc: "+14% fire rate per rank.",
      milestone: { rank: 3, desc: "R3: +12% bolt speed." },
      branchA: { name: "Rapid Barrage", desc: "+25% fire rate." },
      branchB: { name: "Tempo Hex", desc: "Every 4th hit applies +15% vuln." }
    },
    {
      id: "atk_multi", tab: "atk", unlockedAt: 1, name: "Split Flame", max: 4, baseCost: 22, growth: 1.85,
      desc: "+1 bolt per rank.",
      milestone: { rank: 2, desc: "R2: +1 pierce." },
      branchA: { name: "Twin Fan", desc: "+2 tight bolts." },
      branchB: { name: "Wide Ward", desc: "Wide knockback arc." }
    },
    {
      id: "atk_crit", tab: "atk", unlockedAt: 1, name: "Searing Eye", max: 5, baseCost: 16, growth: 1.58,
      desc: "+6% crit chance per rank.",
      milestone: { rank: 3, desc: "R3: +15% crit damage." },
      branchA: { name: "Lethal Edge", desc: "+45% crit damage." },
      branchB: { name: "Piercing Dread", desc: "+2 pierce and slow on crit." }
    },
    {
      id: "arc_chain", tab: "arc", unlockedAt: 3, name: "Chain Arc", max: 5, baseCost: 26, growth: 1.55,
      desc: "Auto lightning jumps to foes (+1 target/rank).",
      milestone: { rank: 3, desc: "R3: +1 extra jump." },
      branchA: { name: "High Voltage", desc: "+40% chain damage." },
      branchB: { name: "Static Bind", desc: "0.35s stun on hit." }
    },
    {
      id: "arc_nova", tab: "arc", unlockedAt: 3, name: "Ember Nova", max: 5, baseCost: 28, growth: 1.55,
      desc: "Periodic blast ring around you.",
      milestone: { rank: 3, desc: "R3: +20% radius." },
      branchA: { name: "Supernova", desc: "+45% radius and damage." },
      branchB: { name: "Ash Veil", desc: "35% chill on hit." }
    },
    {
      id: "arc_blast", tab: "arc", unlockedAt: 3, name: "Cursed Blast", max: 4, baseCost: 32, growth: 1.65,
      desc: "Slain foes burst for % max HP.",
      milestone: { rank: 2, desc: "R2: +20% blast radius." },
      branchA: { name: "Volatile Core", desc: "+50% explosion HP% damage." },
      branchB: { name: "Cursed Rot", desc: "Leaves a slowing rot pool." }
    },
    {
      id: "arc_orbit", tab: "arc", unlockedAt: 3, name: "Orbit Blades", max: 4, baseCost: 30, growth: 1.65,
      desc: "Spinning soul blades (+1 blade/rank).",
      milestone: { rank: 2, desc: "R2: +1 extra blade." },
      branchA: { name: "Blazing Blades", desc: "+45% damage and spin speed." },
      branchB: { name: "Ward Ring", desc: "Cuts incoming enemy arrows." }
    },
    {
      id: "sum_wisp", tab: "sum", unlockedAt: 5, name: "Ash Wisp", max: 4, baseCost: 40, growth: 1.68,
      desc: "Summons homing spirit wisps (+1/rank).",
      milestone: { rank: 2, desc: "R2: +15% wisp fire rate." },
      branchA: { name: "Hunter", desc: "+45% wisp damage." },
      branchB: { name: "Frost", desc: "25% chill on hit." }
    },
    {
      id: "sum_frenzy", tab: "sum", unlockedAt: 5, name: "Soul Frenzy", max: 5, baseCost: 36, growth: 1.56,
      desc: "+12% summon fire rate per rank.",
      milestone: { rank: 3, desc: "R3: +32 summon range." },
      branchA: { name: "Overdrive", desc: "+40% rate and splash shots." },
      branchB: { name: "Tether Pulse", desc: "Pulls shards and slows foes." }
    },
    {
      id: "sum_turret", tab: "sum", unlockedAt: 5, name: "Crypt Turret", max: 3, baseCost: 48, growth: 1.82,
      desc: "Deploys bone turrets to fire nearby.",
      milestone: { rank: 2, desc: "R2: +1 turret." },
      branchA: { name: "Mortar", desc: "Explosive mortar shells." },
      branchB: { name: "Sanctuary", desc: "Slows foes inside ring." }
    },
    {
      id: "sum_magnet", tab: "sum", unlockedAt: 5, name: "Soul Magnet", max: 4, baseCost: 32, growth: 1.58,
      desc: "+28px shard pickup radius per rank.",
      milestone: { rank: 2, desc: "R2: +30px pull radius." },
      branchA: { name: "Greed Pull", desc: "35% chance for +1 shard." },
      branchB: { name: "Stasis Field", desc: "Freezes 8s shard decay." }
    },
    {
      id: "def_vit", tab: "def", unlockedAt: 1, name: "Ashen Vitality", max: 6, baseCost: 11, growth: 1.50,
      desc: "+22 max HP per rank.",
      milestone: { rank: 3, desc: "R3: +10% max HP." },
      branchA: { name: "Thorns", desc: "Reflects melee damage." },
      branchB: { name: "Iron Shell", desc: "35% DR while standing." }
    },
    {
      id: "def_boots", tab: "def", unlockedAt: 1, name: "Grave Stride", max: 5, baseCost: 13, growth: 1.52,
      desc: "+7% move speed, faster dash CD.",
      milestone: { rank: 3, desc: "R3: -15% dash cooldown." },
      branchA: { name: "Phase Step", desc: "+0.35s dash i-frames." },
      branchB: { name: "Slipstream", desc: "Chills chasers on dodge." }
    },
    {
      id: "def_leech", tab: "def", unlockedAt: 1, name: "Soul Leech", max: 5, baseCost: 18, growth: 1.56,
      desc: "Kills chance to restore HP (+3%/rank).",
      milestone: { rank: 3, desc: "R3: +2% leech chance." },
      branchA: { name: "Sanguine Surge", desc: "+15% dmg for 2s on heal." },
      branchB: { name: "Soul Ward", desc: "Overheal shields up to 20% HP." }
    },
    {
      id: "def_greed", tab: "def", unlockedAt: 1, name: "Ember Greed", max: 5, baseCost: 16, growth: 1.55,
      desc: "+12% shard gain per rank.",
      milestone: { rank: 3, desc: "R3: +10% bonus shards." },
      branchA: { name: "Harvester", desc: "+20% shards gained." },
      branchB: { name: "Hourglass", desc: "+4s normal / +6s boss time." }
    }
  ];

  const UPGRADE_MAP = {};
  for (let i = 0; i < UPGRADES.length; i++) UPGRADE_MAP[UPGRADES[i].id] = UPGRADES[i];

  const SYNERGIES = [
    {
      id: "storm_edge", name: "Storm Edge",
      reqs: [{ id: "atk_crit", min: 3 }, { id: "arc_chain", min: 2 }],
      desc: "Crits fire 1 lightning arc at 65% dmg."
    },
    {
      id: "soul_conduit", name: "Soul Conduit",
      reqs: [{ id: "sum_wisp", min: 2 }, { id: "arc_orbit", min: 2 }],
      desc: "Orbit blades boost wisp rate +35% and spark."
    },
    {
      id: "ash_plague", name: "Ash Plague",
      reqs: [{ id: "arc_blast", min: 2 }, { id: "sum_turret", min: 1 }],
      desc: "Turret kills trigger 1.5x Cursed Blast."
    },
    {
      id: "last_stand", name: "Last Stand",
      reqs: [{ id: "def_vit", min: 3 }, { id: "arc_nova", min: 2 }],
      desc: "Hit below 40% HP triggers free Nova (6s CD)."
    }
  ];

  const ENEMIES = {
    stalker:  { id: "stalker",  name: "Crypt Stalker", hp: 28,  speed: 98,  dmg: 14, radius: 13, shardTier: 1, unlockStage: 1, color: "#7c8a99", behavior: "chase" },
    hound:    { id: "hound",    name: "Cinder Hound",  hp: 18,  speed: 168, dmg: 12, radius: 10, shardTier: 1, unlockStage: 1, color: "#c45a3b", behavior: "rush" },
    archer:   { id: "archer",   name: "Ghost Archer",  hp: 24,  speed: 82,  dmg: 16, radius: 12, shardTier: 1, unlockStage: 3, color: "#6cc4a1", behavior: "ranged" },
    bomber:   { id: "bomber",   name: "Ash Bomber",    hp: 34,  speed: 135, dmg: 34, radius: 14, shardTier: 5, unlockStage: 4, color: "#f28f3b", behavior: "explode" },
    shielder: { id: "shielder", name: "Oath Shielder", hp: 72,  speed: 66,  dmg: 20, radius: 17, shardTier: 5, unlockStage: 5, color: "#6e88c9", behavior: "shield_front" },
    brute:    { id: "brute",    name: "Crypt Brute",   hp: 125, speed: 58,  dmg: 30, radius: 22, shardTier: 5, unlockStage: 6, color: "#a83846", behavior: "heavy" },
    frost_ghoul:      { id: "frost_ghoul",      name: "Frost Ghoul",      hp: 42,  speed: 108, dmg: 18, radius: 13, shardTier: 1, unlockStage: 11, color: "#7ad4f0", behavior: "chase",        skin: "frost_ghoul",      frostSlow: { factor: 0.68, duration: 1.6 } },
    glacier_wolf:     { id: "glacier_wolf",     name: "Glacier Wolf",     hp: 28,  speed: 182, dmg: 16, radius: 10, shardTier: 1, unlockStage: 11, color: "#5bb8e8", behavior: "rush",         skin: "glacier_wolf",     frostSlow: { factor: 0.68, duration: 1.6 } },
    rime_wraith:      { id: "rime_wraith",      name: "Rime Wraith",      hp: 36,  speed: 90,  dmg: 20, radius: 12, shardTier: 1, unlockStage: 11, color: "#9ef2ff", behavior: "ranged",       skin: "rime_wraith",      frostSlow: { factor: 0.65, duration: 1.8 } },
    permafrost_brute: { id: "permafrost_brute", name: "Permafrost Brute", hp: 180, speed: 64,  dmg: 38, radius: 22, shardTier: 5, unlockStage: 12, color: "#4d89b8", behavior: "heavy",        skin: "permafrost_brute", frostSlow: { factor: 0.60, duration: 2.0 } },
    shatter_spore:    { id: "shatter_spore",    name: "Shatter Spore",    hp: 50,  speed: 146, dmg: 42, radius: 14, shardTier: 5, unlockStage: 12, color: "#8ce6ff", behavior: "explode",      skin: "shatter_spore",    frostSlow: { factor: 0.58, duration: 2.2 } },
    ice_bastion:      { id: "ice_bastion",      name: "Ice Bastion",      hp: 105, speed: 72,  dmg: 25, radius: 17, shardTier: 5, unlockStage: 13, color: "#6ba4d9", behavior: "shield_front", skin: "ice_bastion",      frostSlow: { factor: 0.68, duration: 1.6 } }
  };

  const BIOMES = [
    {
      id: 0,
      name: "Ashen Crypt",
      floor: "#141118",
      tile: "#1f1a26",
      pillar: "#3a3242",
      glow: "#c89b3c",
      crack: "#2a2232",
      hazards: []
    },
    {
      id: 1,
      name: "Cinder Sanctum",
      floor: "#1b0e12",
      tile: "#2c1419",
      pillar: "#36181c",
      glow: "#ff6a2b",
      crack: "#6e1d1b",
      hazards: ["magma_vents", "cinder_gust", "scorching_pillars"]
    },
    {
      id: 2,
      name: "Frostbound Vault",
      floor: "#0b141f",
      tile: "#132436",
      pillar: "#284661",
      glow: "#7ee8ff",
      crack: "#2d5f85",
      hazards: ["ice_patches"]
    }
  ];

  function getBiome(stageId) {
    const idx = Math.floor((Math.max(1, Number(stageId) || 1) - 1) / 5) % BIOMES.length;
    return BIOMES[idx];
  }

  const STAGES = [
    { id: 1,  name: "Outer Cloister",  duration: 15, rushSec: 5, spawnRate: 1.50, hpMul: 1.00, dmgMul: 1.00, pool: ["stalker", "hound"], bossId: null, firstClearBonus: 10 },
    { id: 2,  name: "Cinder Vault",    duration: 15, rushSec: 5, spawnRate: 1.85, hpMul: 1.25, dmgMul: 1.15, pool: ["stalker", "hound"], bossId: null, firstClearBonus: 14 },
    { id: 3,  name: "Bone Gallery",    duration: 15, rushSec: 5, spawnRate: 2.15, hpMul: 1.55, dmgMul: 1.30, pool: ["stalker", "hound", "archer"], bossId: null, firstClearBonus: 18 },
    { id: 4,  name: "Smelter Hall",    duration: 15, rushSec: 5, spawnRate: 2.45, hpMul: 1.90, dmgMul: 1.48, pool: ["stalker", "hound", "archer", "bomber"], bossId: null, firstClearBonus: 24 },
    { id: 5,  name: "Warden's Gate",   duration: 60, rushSec: 0, spawnRate: 0.75, hpMul: 2.35, dmgMul: 1.65, pool: ["hound", "archer", "shielder"], bossId: "warden", firstClearBonus: 36 },
    { id: 6,  name: "Iron Ossuary",    duration: 15, rushSec: 5, spawnRate: 2.70, hpMul: 2.85, dmgMul: 1.85, pool: ["stalker", "hound", "archer", "bomber", "shielder", "brute"], bossId: null, firstClearBonus: 40 },
    { id: 7,  name: "Ashen Nave",      duration: 15, rushSec: 5, spawnRate: 3.05, hpMul: 3.45, dmgMul: 2.08, pool: ["stalker", "hound", "archer", "bomber", "shielder", "brute"], bossId: null, firstClearBonus: 48 },
    { id: 8,  name: "Soot Sanctum",    duration: 15, rushSec: 5, spawnRate: 3.40, hpMul: 4.15, dmgMul: 2.35, pool: ["hound", "archer", "bomber", "shielder", "brute"], bossId: null, firstClearBonus: 56 },
    { id: 9,  name: "Obsidian Spire",  duration: 15, rushSec: 5, spawnRate: 3.80, hpMul: 4.95, dmgMul: 2.65, pool: ["stalker", "hound", "archer", "bomber", "shielder", "brute"], bossId: null, firstClearBonus: 66 },
    { id: 10, name: "Throne of Ash",   duration: 90, rushSec: 0, spawnRate: 0.85, hpMul: 5.80, dmgMul: 3.00, pool: ["stalker", "hound", "archer", "bomber", "shielder", "brute"], bossId: "malakor", firstClearBonus: 80 },
    { id: 11, name: "Glacial Threshold", duration: 15, rushSec: 5, spawnRate: 4.00, hpMul: 6.60, dmgMul: 3.30, pool: ["frost_ghoul", "glacier_wolf", "rime_wraith"], bossId: null, firstClearBonus: 92 },
    { id: 12, name: "Rime Gallery",      duration: 15, rushSec: 5, spawnRate: 4.30, hpMul: 7.50, dmgMul: 3.65, pool: ["frost_ghoul", "glacier_wolf", "rime_wraith", "shatter_spore", "permafrost_brute"], bossId: null, firstClearBonus: 106 },
    { id: 13, name: "Frozen Ossuary",    duration: 15, rushSec: 5, spawnRate: 4.60, hpMul: 8.50, dmgMul: 4.00, pool: ["frost_ghoul", "glacier_wolf", "rime_wraith", "shatter_spore", "permafrost_brute", "ice_bastion"], bossId: null, firstClearBonus: 122 },
    { id: 14, name: "Shattered Spire",   duration: 15, rushSec: 5, spawnRate: 4.95, hpMul: 9.60, dmgMul: 4.40, pool: ["glacier_wolf", "rime_wraith", "shatter_spore", "permafrost_brute", "ice_bastion"], bossId: null, firstClearBonus: 140 },
    { id: 15, name: "Frostbound Vault",  duration: 95, rushSec: 0, spawnRate: 0.90, hpMul: 10.80, dmgMul: 4.85, pool: ["frost_ghoul", "glacier_wolf", "rime_wraith", "shatter_spore", "permafrost_brute", "ice_bastion"], bossId: "yeti", firstClearBonus: 180, isFinal: true }
  ];

  function getTabOtherRanks(save, tab, excludeId) {
    const ranks = (save && save.ranks) || {};
    let sum = 0;
    for (let i = 0; i < UPGRADES.length; i++) {
      const u = UPGRADES[i];
      if (u.tab === tab && u.id !== excludeId) sum += ranks[u.id] || 0;
    }
    return sum;
  }

  function getUpgradeCost(save, id) {
    const u = UPGRADE_MAP[id];
    if (!u) return 0;
    const rank = ((save && save.ranks) || {})[id] || 0;
    if (rank >= u.max) return null;
    const otherRanks = getTabOtherRanks(save, u.tab, id);
    return Math.round(u.baseCost * Math.pow(u.growth, rank) * Math.pow(1.10, otherRanks));
  }

  function getAwakenCost(save, id) {
    const u = UPGRADE_MAP[id];
    if (!u) return 0;
    const otherRanks = getTabOtherRanks(save, u.tab, id);
    return 2 * Math.round(u.baseCost * Math.pow(u.growth, u.max - 1) * Math.pow(1.10, otherRanks));
  }

  function getActiveSynergies(save) {
    const ranks = (save && save.ranks) || {};
    const out = [];
    for (let i = 0; i < SYNERGIES.length; i++) {
      const s = SYNERGIES[i];
      let ok = true;
      for (let j = 0; j < s.reqs.length; j++) {
        if ((ranks[s.reqs[j].id] || 0) < s.reqs[j].min) { ok = false; break; }
      }
      if (ok) out.push(s);
    }
    return out;
  }

  function computeStats(save) {
    const ranks = (save && save.ranks) || {};
    const branches = (save && save.branches) || {};
    const r = (id) => ranks[id] || 0;
    const b = (id) => branches[id] || null;
    const activeSyn = getActiveSynergies(save);
    const syn = { storm_edge: false, soul_conduit: false, ash_plague: false, last_stand: false };
    for (let i = 0; i < activeSyn.length; i++) syn[activeSyn[i].id] = true;

    const dmgR = r("atk_dmg"), dmgB = b("atk_dmg");
    const spdR = r("atk_spd"), spdB = b("atk_spd");
    const mulR = r("atk_multi"), mulB = b("atk_multi");
    const crtR = r("atk_crit"), crtB = b("atk_crit");

    const chnR = r("arc_chain"), chnB = b("arc_chain");
    const novR = r("arc_nova"), novB = b("arc_nova");
    const blsR = r("arc_blast"), blsB = b("arc_blast");
    const orbR = r("arc_orbit"), orbB = b("arc_orbit");

    const wspR = r("sum_wisp"), wspB = b("sum_wisp");
    const frzR = r("sum_frenzy"), frzB = b("sum_frenzy");
    const turR = r("sum_turret"), turB = b("sum_turret");
    const magR = r("sum_magnet"), magB = b("sum_magnet");

    const vitR = r("def_vit"), vitB = b("def_vit");
    const booR = r("def_boots"), booB = b("def_boots");
    const lchR = r("def_leech"), lchB = b("def_leech");
    const grdR = r("def_greed"), grdB = b("def_greed");

    const frenzyA = frzB === "A";
    const frenzyRateMul = 1 + 0.12 * frzR + (frenzyA ? 0.40 : 0);

    return {
      dmg: Math.round(14 * (1 + 0.22 * dmgR) * (dmgR >= 4 ? 1.15 : 1)),
      fireRate: +(2.0 * (1 + 0.14 * spdR) * (spdB === "A" ? 1.25 : 1)).toFixed(2),
      projSpeed: Math.round(520 * (spdR >= 3 ? 1.12 : 1)),
      bolts: 1 + mulR + (mulB === "A" ? 2 : 0),
      pierce: (mulR >= 2 ? 1 : 0) + (crtB === "B" ? 2 : 0),
      critChance: +(0.05 + 0.06 * crtR).toFixed(3),
      critMul: +(1.75 + (crtR >= 3 ? 0.15 : 0) + (crtB === "A" ? 0.45 : 0)).toFixed(2),

      execBonus: dmgB === "A" ? 0.35 : 0,
      concussive: dmgB === "B",
      rapidBarrage: spdB === "A",
      tempoHex: spdB === "B",
      twinFan: mulB === "A",
      wideWard: mulB === "B",
      lethalEdge: crtB === "A",
      piercingDread: crtB === "B",

      chainLevel: chnR,
      chainCount: chnR ? 1 + chnR + (chnR >= 3 ? 1 : 0) : 0,
      chainDmgMul: chnR ? +((0.70 + 0.10 * chnR) * (chnB === "A" ? 1.40 : 1)).toFixed(2) : 0,
      chainCd: +(Math.max(1.1, 3.0 - 0.25 * chnR)).toFixed(2),
      highVoltage: chnB === "A",
      staticBind: chnB === "B" ? 0.35 : 0,

      novaLevel: novR,
      novaRadius: novR ? Math.round((95 + 14 * novR) * (novR >= 3 ? 1.20 : 1) * (novB === "A" ? 1.45 : 1)) : 0,
      novaDmgMul: novR ? +((1.10 + 0.22 * novR) * (novB === "A" ? 1.45 : 1)).toFixed(2) : 0,
      novaCd: +(Math.max(2.6, 5.8 - 0.45 * novR)).toFixed(2),
      supernova: novB === "A",
      ashVeil: novB === "B" ? 0.35 : 0,

      blastLevel: blsR,
      blastPct: blsR ? +((0.22 + 0.10 * blsR) * (blsB === "A" ? 1.50 : 1)).toFixed(2) : 0,
      blastRadius: blsR ? Math.round((64 + 10 * blsR) * (blsR >= 2 ? 1.20 : 1)) : 0,
      volatileCore: blsB === "A",
      cursedRot: blsB === "B",

      orbitLevel: orbR,
      orbitCount: orbR ? orbR + (orbR >= 2 ? 1 : 0) : 0,
      orbitDmgMul: orbR ? +((0.55 + 0.18 * orbR) * (orbB === "A" ? 1.45 : 1)).toFixed(2) : 0,
      orbitSpeed: orbR ? +((2.6 + 0.28 * orbR) * (orbB === "A" ? 1.45 : 1)).toFixed(2) : 0,
      blazingBlades: orbB === "A",
      wardRing: orbB === "B",

      wispLevel: wspR,
      wispCount: wspR,
      wispDmgMul: wspR ? +((0.55 + 0.15 * wspR) * (wspB === "A" ? 1.45 : 1)).toFixed(2) : 0,
      wispRate: wspR ? +((1.10 + 0.12 * wspR) * (wspR >= 2 ? 1.15 : 1) * frenzyRateMul * (syn.soul_conduit ? 1.35 : 1)).toFixed(2) : 0,
      wispHunter: wspB === "A",
      wispFrost: wspB === "B" ? 0.25 : 0,

      frenzyLevel: frzR,
      frenzyRateMul: +frenzyRateMul.toFixed(2),
      summonRange: 260 + 28 * frzR + (frzR >= 3 ? 32 : 0),
      overdrive: frenzyA,
      tetherPulse: frzB === "B",

      turretLevel: turR,
      turretCount: turR ? 1 + (turR >= 2 ? 1 : 0) + (turR >= 3 ? 1 : 0) : 0,
      turretDmgMul: turR ? +(0.75 + 0.25 * turR).toFixed(2) : 0,
      turretRate: turR ? +((1.25 + 0.20 * turR) * frenzyRateMul).toFixed(2) : 0,
      turretMortar: turB === "A",
      turretSanctuary: turB === "B",

      magnetLevel: magR,
      magnetRadius: 95 + 28 * magR + (magR >= 2 ? 30 : 0),
      greedPull: magB === "A" ? 0.35 : 0,
      stasisField: magB === "B",

      maxHp: Math.round((100 + 22 * vitR) * (vitR >= 3 ? 1.10 : 1)),
      thorns: vitB === "A",
      ironShell: vitB === "B" ? 0.35 : 0,

      moveSpeed: Math.round(225 * (1 + 0.07 * booR)),
      dashCd: +(Math.max(0.85, 2.2 - 0.18 * booR) * (booR >= 3 ? 0.85 : 1)).toFixed(2),
      dashIframes: +(0.28 + (booB === "A" ? 0.35 : 0)).toFixed(2),
      phaseStep: booB === "A",
      slipstream: booB === "B",

      leechChance: +(0.03 * lchR + (lchR >= 3 ? 0.02 : 0)).toFixed(3),
      leechAmt: 4 + 2 * lchR,
      sanguineSurge: lchB === "A",
      soulWard: lchB === "B",

      shardMul: +(1 + 0.12 * grdR + (grdR >= 3 ? 0.10 : 0) + (grdB === "A" ? 0.20 : 0)).toFixed(2),
      harvester: grdB === "A",
      hourglass: grdB === "B",
      bonusNormalSec: grdB === "B" ? 4 : 0,
      bonusBossSec: grdB === "B" ? 6 : 0,

      synergies: activeSyn.map((s) => s.id),
      syn: syn
    };
  }

  window.DATA = {
    LORE,
    TABS,
    UPGRADES,
    SYNERGIES,
    ENEMIES,
    BIOMES,
    STAGES,
    getBiome,
    getTabOtherRanks,
    getUpgradeCost,
    getAwakenCost,
    getActiveSynergies,
    computeStats
  };
})();

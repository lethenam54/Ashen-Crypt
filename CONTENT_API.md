# CONTENT_API (v1) — `api` passed by game.js to plugins. Plugins read ONLY `api` + `window.DATA`.
Plugins: `BIOME_HAZARDS`, `ENEMY_BEHAVIORS`, `BOSS_REGISTRY`. All files top-guard `window.X = window.X || {}`.
## Read-only state (live refs, refreshed each frame)
`api.arena {w:540,h:960,margin:14}` · `api.player {x,y,r,hp,maxHp,inv,dashT,chillTimer}` · `api.enemies[]` (e.dead, e.boss, e.type, x,y,r,hp,maxHp,face,t,stun,dmg)
`api.pillars[] {x,y,r,hp,maxHp,broken}` · `api.stage` · `api.stats` · `api.time` (s) · `api.phase` ('play'|'purge'|'ending') · `api.isBoss`
`api.util {TAU,rand,clamp,dist,angDiff,lerp}` · `api.glow(c,x,y,r,color,alpha)` · `api.getBiome()` → DATA.BIOMES entry of this run
## Actions (all x,y in arena px; angles in rad; dur/life in s)
- `spawnProjectile(x,y,ang,speed,r,dmg,{life,curve,col,kind})` kind:'arrow' → enemy arrow (Ward-Ring cuttable, dash passes); default → boss orb (stops at pillars)
- `spawnTelegraphCircle(x,y,r,dur,{dmg,horn,onFire})` · `spawnTelegraphLane(x,y,ang,len,w,dur,opts)` · `spawnTelegraphWedge(x,y,ang,half,R,dur,opts)`
  dmg>0 → player hit-tested on expiry, then `onFire(tel)`; returns tel. Drawn above darkness.
- `spawnBeam(x,y,ang,len,w,dmg)` (set every frame; hurts player) · `clearBeam()` · `spawnFireZone(x,y,r,life,dmg)` · `addPool(kind,x,y,r,life,{dmg})` kind 'toxic'|'rot'
- `spawnMinion(type,x,y)` (game clamps to arena, enforces cap, adds spawn fx) → enemy|undefined
- `shatterPillarsAt(x,y,r,amt?)` (stone fx; amt omitted = break) · `rayToPillar(x,y,ang,max)` · `arenaRayLen(x,y,ang,margin,max)`
- `damagePlayer(amt,sx,sy)` → bool hit (respects i-frames/armor) · `dotPlayer(amt)` (no i-frames) · `slowPlayer(sec)` · `pushPlayer(dx,dy)` (game collides)
- `setIceSlip(active,slideFactor?)` (call per frame in hazard update; momentum/drift on ice, dash overrides, auto-resets each frame)
- `applyPlayerSlow(factor,duration)` (capped/refreshed chill slow >=0.35, ignores dash/i-frames, icy rim tint; exposes `player.chillTimer`)
- `knockbackPlayer(vx,vy,wallDamage?,stunSec?)` (impulse ignoring dash/i-frames; 540x960 wall or intact pillar impact triggers Wall-Slam dmg, stun, shake, burst)
- `nudgeProjectiles(dx,dy)` · `dealEnemyDamage(e,amt,{ignoreShield,src})` → dmg|-1 (blocked)
- `hitCircle(x,y,r)` · `hitLane(x,y,ang,len,w)` · `hitWedge(x,y,ang,half,R)` → bool vs player
- `chase(e,dt,mul,wobble?)` (sets e.face, moves) · `move(e,dt,vx,vy)` (slow/stun/knockback/pillars/bounds)
- `addShake(v)` · `addParticles(x,y,n,color,speed,life,size)` · `addRing(x,y,r0,r1,dur,color,w)` · `showBanner(title,line,ms)` · `playSfx(name)`
  sfx: bolt hit crit boom nova hurt dash warn horn
- `setEclipse(bool)` (darkness fades in; hazards/telegraphs/boss fx stay above it) · `setGustDir(dx,dy)` (HUD; 0,0 clears)
## Plugin shapes
- `BIOME_HAZARDS.visuals[biomeId] = {drawFloor(f,B,api) (f pre-transformed to arena), drawPillar(c,pl,B,api), initAmbient(api)→list, updateAmbient(list,dt,api), drawAmbient(c,list,api) (additive)}`
- `BIOME_HAZARDS[hazardId] = {init(api)→state, update(dt,api,state), draw(c,api,state)}` ids from `biome.hazards`; draw runs ABOVE darkness overlay.
- `ENEMY_BEHAVIORS[def.behavior] = {beacon, noContact?, update(e,dt,api), draw(c,e,api) (c at e.x,e.y), drawTelegraph?(c,e,api), drawOverlay?(c,e,api) (world space), blocks?(e,travelAng)→bool, onDeath?(e,api)}`
- `BOSS_REGISTRY[bossId] = {id, hp (fixed), r, speed, dmg (×stage.dmgMul by game), tier, cores, update(e,dt,api), draw(c,e,api), drawFx?(c,e,api) (additive, above darkness), onDefeat?(e,api)}`
  Boss state lives on `e` (e.phase starts 1, e.sk skill). Lore: `DATA.LORE[id]` (intro/p2/pact60/pact30/defeat); game shows intro on spawn.

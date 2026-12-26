# Ashen Crypt — Contract v2 (Data-Driven + Registry, DO NOT REGENERATE)
Target: Zero-build HTML5 Dark Fantasy survivor (itch.io + future CrazyGames). Fair 9:16 (540x960 logical) on mobile & laptop.
Load order in index.html:
data.js -> biomes.js -> enemies_custom.js -> bosses/warden.js -> bosses/malakor.js -> ui.js -> game.js

Global namespaces:
- window.DATA (static tables + economy math; def_boots UNCHANGED)
- window.BIOME_HAZARDS (biome visual/pillar/ambient + hazard plugins by id)
- window.ENEMY_BEHAVIORS (enemy AI & silhouette draw plugins by enemy.behavior)
- window.BOSS_REGISTRY (boss plugins by bossId)
- window.UI, window.Game, window.AdHooks

## Gameplay & Controls
- Stage cap is dynamic: DATA.STAGES.length; final stage is stage.isFinal ?? (stage.id === DATA.STAGES.length).
- Normal stages: 15s + 5s rush -> timer 0 enters "purge" (stop spawning, keep shard 8s decay, arrows point to distant enemies, win ONLY when enemies.length === 0). Boss stages (S5 60s, S10 90s): timeout = instant DEFEAT.
- Movement: Touch floating joystick (left/bottom) + WASD/Arrows normalized by 1/sqrt(2) (preventDefault on Arrows/Space). Hide touch controls on keydown, show on touch pointerdown.
- Dash (active): CD 3.5s, brief invulnerability, passes THROUGH enemies & enemy projectiles, STOPS at intact stone pillars & arena bounds. Triggered by #dashBtn (bottom-right) or Space. Keep def_boots unchanged.
- Desktop framing: Fixed 9:16 canvas centered inside #09070c pillarbox with thin #2a2136 inner frame and subtle "WASD / Space" hint.
- Audio/Juice/Endgame: Lean Web Audio SFX + light screen shake. S10 Victory shows clean stats + Play Again (no NG+/achievements).
- Economy & Save: localStorage["ashen_crypt_v1"], 4 tabs (ATK/DEF open, S2->ARC, S4->SUM), 16 upgrades, A/B awaken (2x last rank with otherRanks), +10% tab inflation, 80% tab refund from save.spent, shards 1/5/25 decay 8s, cleared farm 50%, Ember Streak 0..+30%, death keep 70%.
- Keep Reset Save (2-tap) and empty window.AdHooks (enabled:false, "save_shards", "double_shards"). No QA_DEBUG overlay, no JSON export/import.

## Bridges
- UI -> Game: Game.startStage(stageId, stats), Game.pause(bool), Game.setMuted(bool), Game.abortToHub(), Game.triggerDash()
- Game -> UI: UI.onRunEnd(result), UI.showStoryBanner(title, line, ms), UI.updateHud({ ..., phase, remainingEnemies, biomeName, gustDir, dashCd, dashMaxCd })
# Legends of Eternal World: Mecha Apocalypse

3D open-world action RPG (React + Three.js, single-file build). **All characters are generated procedurally at runtime** – there are no external model files.

## Procedural robot generator (`src/robot/`)
| File | Purpose |
|---|---|
| `geo.ts` | Hard-surface toolkit: super-elliptic **loft** (`tube`), bevelled **extruded plates** (`plate`, curved/bent), parametric **shells**; custom vertices, indexed triangles, UVs. No `BoxGeometry`. |
| `model.ts` | Builds head/helmet, chest, shoulders, arms, hands (5 mechanical fingers × 3 joints), waist, legs, boots, back module, cloak, robe. Merges per material, creased normals, per-vertex skin weights. |
| `rig.ts` | 55-bone skeleton (Root, Hips, Spine, Chest, Neck, Head, shoulders, arms, forearms, hands, 30 finger bones, legs, feet, toes, 3 cape bones). |
| `robot.ts` | `THREE.Bone` / `Skeleton` / `SkinnedMesh` (6 draw calls), LOD0/LOD1, weapon mounts, material preview modes, finger grip + cape secondary motion. |
| `materials.ts` | PBR: albedo, normal map, ORM (AO/roughness/metalness) and emissive maps generated procedurally (128/256/512 px by quality). |
| `anim.ts` | 19 `AnimationClip`s + `AnimationMixer` weight-blended controller (idle, walk, run, jump, land, dodge, 3-hit combo, heavy, shoot, bow, special, ultimate, hit, death, victory, guard). |
| `weapons.ts` | Energy Sword, Plasma Rifle, Energy Bow, Dual Plasma Blade, Heavy Cannon, Energy Shield (+ Arcane Staff). |
| `qc.ts` | Automated QC (mesh, UV, normals, skeleton, skin weights, materials, clips, weapon attachment). |

Female chassis ("Guardian") is always fully covered: hood + mask, mantle, long loose armoured robe, cloak, flat boots, closed gauntlets.

## Game (`src/game/`, `src/ui/`)
Third-person controller, camera follow, terrain + circle collision, combat (combo, crit, skills, ultimate), enemy AI (patrol/detect/chase/attack/defend/retreat/death), boss, companion bot, NPC + quests, inventory/equipment (changes stats + armour colour), skill tree, level 1-100, localStorage save, Low/Medium/High quality, touch controls.

Preview page: *Character Preview (3D)* → 360° orbit, zoom, front/side/back/top/helmet, turnaround sheet, animation + material + weapon preview, **Export GLB**, **Run full QC**.

`?shot&cls=titan&view=back` opens a headless render harness used for multi-angle testing.

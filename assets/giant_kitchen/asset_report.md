# Don't Spill It! — GiantKitchen Asset & QA Report

- **Software:** Blender 5.3.1 (`BLENDER_EEVEE`, AgX color management)
- **Master Editable File:** `assets/giant_kitchen/DontSpillIt_GiantKitchen.blend` (`1.63 MB`, packed reference image)
- **Scale Convention:** `1.0 Blender meter ≈ 3.5714 Roblox studs` (`1 stud = 0.28 m`)
- **Course Footprint:** `80.0 m × 14.0 m` deck (`≈ 285.7 × 50.0 studs`), `Z = 3.0 m` elevated deck above `Z = 0.0 m` factory sub-floor, `15.8 m` ceiling height.

## Modular Export Table (Triangle Counts & Asset Sizes)

| Export File | Format | Objects | Meshes | Triangles | File Size | Purpose |
|---|---|---:|---:|---:|---:|---|
| `01_Master_Structure.glb` | GLB | 145 | 145 | 6,756 | 379.23 KB | Factory sub-floor, tiled/concrete walls, industrial windows, ceiling, columns, under-deck trusses, transition thresholds |
| `02_Stage01_PrepCounter.glb` | GLB | 216 | 207 | 34,644 | 1,014.72 KB | Red/white checkerboard floor, `START` arch, modular red cabinets & stainless counters, `>>` chevron signs, tomatoes, pots, crates, plant |
| `03_Stage02_SinkZone.glb` | GLB | 55 | 49 | 21,960 | 448.04 KB | Recessed stainless sink basin, giant curved faucet, fluted waterfall, rippled translucent water, splash foam, 5 porous sponges, rising pad, plumbing |
| `04_Stage03_Stovetop.glb` | GLB | 115 | 107 | 18,602 | 429.79 KB | Stovetop deck, 3 commercial burners (grates, dials, emissive coils, separate inner/outer flames), 5 orange neon platforms, range hood + extraction ducts |
| `05_Stage04_PrepStation.glb` | GLB | 103 | 92 | 11,824 | 386.46 KB | Prep deck, slide tracks, 5 purple cutting-board platforms with arrows, 2 oversized wooden rolling pins, overhead rack + 4 top-pivoted swinging utensils |
| `06_Stage05_PantryFinish.glb` | GLB | 192 | 180 | 31,744 | 988.59 KB | Pantry floor, 5 stocked warehouse shelving bays, 2 modular conveyor assemblies, 3 moving crates, 4 green jump platforms, green arrow, checkered `FINISH` arch |
| `07_Shared_Architecture.glb` | GLB | 94 | 94 | 19,026 | 353.21 KB | Continuous stainless ventilation trunk + flanges, utility pipes, 10 pendant lamp fixtures, ceiling exhaust fan, 3 red soup-bowl banners, yellow safety rails |
| `08_Dynamic_Obstacles.fbx` | FBX | 223 | 193 | 46,758 | 976.68 KB | Subset export of separated dynamic obstacles (sponges, flames, moving platforms, cutting boards, rolling pins, swinging utensils, conveyors, crates) with intact origins |
| `09_Gameplay_Collision_Proxies.glb` | GLB | 56 | 56 | 912 | 74.27 KB | Clean box/cylinder collision proxies for walkable surfaces, hazards, moving parts, and finish trigger |
| `10_Gameplay_Anchors.fbx` | FBX | 14 | 0 | 0 | 20.20 KB | Empty axis markers for Start spawn, Stage 01–05 checkpoints, Finish line, and dynamic obstacle emitters/axes |

**Total Gameplay Visual Geometry (excluding `08_Dynamic_Obstacles.fbx` subset, collision proxies, and linked-mesh exploded view):** `874` meshes, `144,556` triangles.

## QA Audit Checklist
- **Collection hierarchy:** `DONTSPLILLIT_GIANTKITCHEN` with `00_REFERENCE` through `12_EXPORT_READY` verified.
- **Naming hygiene:** `0` default-named objects (`Cube`, `Cylinder`, `Sphere`, `Plane`), `0` empty meshes.
- **Material library:** `36` reusable Principled BSDF materials (all 18 required materials + specialized checkerboard, porous sponge, scrub pad, flame core/outer, crates, tomatoes, signage).
- **Dynamic separation & origins:** Burner flames (`_Flame_Outer`, `_Flame_Inner`), sponges (`_Root`), rolling pins (rotational axis `_Root`), swinging utensils (top hinge `_Pivot`), conveyor belts (`_BeltSurface`), and moving crates are cleanly separated for Roblox scripting.
- **Visual QA fixes verified by re-render:** Removed intersecting perpendicular side plaques on `START`/`FINISH` arches, reversed Stage 01 `>>` chevrons to point forward (`+X`), adjusted `CAM_02_PREP_COUNTER` past the Start pillar, and widened `CAM_07_EXPLODED_LAYOUT` so all 5 stages frame cleanly.
- **Remaining Studio verification:** Roblox Studio import scale, procedural shader baking/texture transfer (Blender procedural nodes such as checkerboard/wood/tile/voronoi export base Principled BSDF properties to GLB/FBX and should be backed by Roblox `MaterialVariant` / `SurfaceAppearance` or baked textures if procedural patterns are desired in Studio), live collision traversal, and moving-obstacle scripts remain to be verified inside Roblox Studio.

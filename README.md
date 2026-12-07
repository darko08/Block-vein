# Block Vein (prototype)

Every real Bitcoin block opens a new cave. The block's data decides what is in it. In-game items only: no real money, no crypto payouts.

Phaser 3 and plain JavaScript, one page, portrait 9:16. Progress is kept in the browser (localStorage).

## Run

```
python -m http.server 8794
```

Then open http://localhost:8794. Press **D** (or add `?dev=1` for a button) for the debug panel: block JSON, ores, lucky check, "Simulate next block".

Tests (use real blocks from mempool.space): `node tools/test.mjs`

## Files

- `balance.json` holds every number: ores, caves, tools, recipes, timers.
- `js/assay.js`, `js/cave.js`, `js/state.js`, `js/chain.js`: rules and block data, no drawing.
- `js/boulder.js`: each block's boulder, put together from painted parts.
- `js/scene-*.js`: screens.
- `tools/build_art.py`: cuts the source sheets (`art-source/`, not in git) into `assets/img/`.

## Where this differs from the brief

- The cave is seeded from the **last** hex digits of the block hash. Hashes start with zeros.
- One gem sits in layer 2, because the drill needs a gem and gems were otherwise behind the drill.
- The lucky diamond sits in a softer pocket, because the diamond bit needs a diamond to be crafted.
- Iron is only in layer 1, so the first iron pick can come from one cave.
- The drill and Lamp II need **cut** gems (gem cutter). Copper is capped at 90.
- Averages use the 30 blocks ending at the block, so a block always gives the same cave.
- Repair costs half the recipe, rounded down, so a single rare ingredient is not asked again.
- Forge levels add tool durability. Crew miners do not wear tools. Smelting goes on while the game is closed.

## Art and sound

Art was made in Runway after the reference pictures in `assets/ref/`.

Sounds are real recordings by Joseph Sardin, BigSoundBank.com, CC0: "Nail and hammer #1" (pick), "Fall of Stone", "Small Bell #1" (ore), "Big Branching Fire #1" (smelter), "Fireplace" (camp).

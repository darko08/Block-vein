// node tools/test.mjs  — checks the pure rules against real mempool.space blocks
import fs from 'fs';
import assert from 'assert';
for (const f of ['assay', 'cave', 'state']) (0, eval)(fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'));
const BV = globalThis.BV;
const bal = JSON.parse(fs.readFileSync(new URL('../balance.json', import.meta.url)));
const get = async (p) => (await fetch(bal.api.base + p)).json();
const history = {};
const add = (l) => l.forEach((b) => { history[b.height] = BV.slim(b); });
const top = await get('/blocks'); add(top);
add(await get('/blocks/' + (top[0].height - 15)));
add(await get('/blocks/' + (top[0].height - 30)));
const tip = history[top[0].height];
const a = BV.assay(tip, history, bal), c1 = BV.cave(tip, a, bal), c2 = BV.cave(tip, BV.assay(tip, history, bal), bal);
assert.deepStrictEqual(c1, c2, 'same block, same cave');
const other = history[tip.height - 1], c3 = BV.cave(other, BV.assay(other, history, bal), bal);
assert.notDeepStrictEqual(c1.tiles.map((t) => t.ore), c3.tiles.map((t) => t.ore), 'different blocks, different caves');
const placed = {}; c1.tiles.forEach((t) => { if (t.ore) placed[t.ore] = (placed[t.ore] || 0) + 1; });
assert.deepStrictEqual(placed, a.ores, 'every ore of the assay is in the cave');
// lucky hash target: the block must at least beat its own target
assert.ok(BigInt('0x' + tip.id) < BV.target(tip.bits), 'hash is below target');
let lucky = 0, n = 0;
for (let h = tip.height - 14; h <= tip.height; h++) { n++; if (BV.assay(history[h], history, bal).lucky) lucky++; }
// special heights and empty blocks
const fake = (o) => BV.assay(Object.assign({}, tip, o), history, bal);
assert.strictEqual(fake({ height: 1050000 }).ores.halving, 1);
assert.ok(fake({ tx_count: 1 }).ores.coal === 20 && !fake({ tx_count: 1 }).ores.copper);
// rules: first iron pick is possible from one full block's layer-1 iron, and the drill gem is reachable with it
const store = { m: {}, getItem(k) { return this.m[k] || null; }, setItem(k, v) { this.m[k] = v; } };
const st = BV.State(bal, store);
for (let i = 0; i < c1.tiles.length; i++) { const t = c1.tiles[i]; if (t.tier === 1) st.damage(c1, i, 9); }
console.log('layer 1 gives', st.data.stash);
st.give('bar_iron', 4); st.give('bar_copper', 2);
assert.ok(st.craft('iron') && st.tool().tier === 2);
assert.ok(c1.tiles.some((t) => t.tier === 2 && t.ore && bal.ores[t.ore].gem), 'a gem is reachable with the iron pick');
for (let i = 0; i < 120; i++) st.wear();
assert.strictEqual(st.tool().id, 'basic', 'worn out tool falls back to the basic pick');
assert.deepStrictEqual(BV.State(bal, store).data.saveVersion, 1);
console.log('block', tip.height, tip.pool.name, 'ores', a.ores, 'deep', a.deep, 'lucky in last', n, ':', lucky);
console.log('ALL OK');

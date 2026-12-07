// The save and every rule that changes it. No Phaser here.
(function (root) {
  const BV = root.BV = root.BV || {};
  const KEY = 'blockvein.save';

  const fresh = () => ({
    saveVersion: 1,
    stash: {},                 // ore_x, bar_x, cut_x -> count
    tools: {},                 // id -> { dur, max }
    equipped: 'basic',
    lamp: null,                // { dur, max }
    buildings: { smelter: 0, forge: 0, cutter: 0, bunks: 0 },
    jobs: [],                  // { building, input, output, doneAt }
    codex: {},                 // ore -> { height, count }
    caves: {},                 // hash -> { dug: {i:1}, hp: {i:n}, miner: [x,y], seen: time }
    tutorial: 0,
    season: { id: null, depth: 0, hits: 0, done: false },
    wall: [],                  // { name, season, height, at }
    name: '',
    muted: false
  });

  // one step per old version; never wipe a save
  const migrations = {
    0: (s) => Object.assign(s, { saveVersion: 1 })
  };
  BV.migrate = function (raw) {
    let s = raw && typeof raw === 'object' ? raw : {};
    let v = s.saveVersion || 0;
    while (migrations[v]) { s = migrations[v](s); v = s.saveVersion; }
    const base = fresh();
    for (const k of Object.keys(base)) if (s[k] === undefined) s[k] = base[k];
    for (const k of ['buildings', 'season']) s[k] = Object.assign({}, base[k], s[k]);
    return s;
  };

  BV.State = function (bal, storage) {
    let raw = null;
    try { raw = JSON.parse(storage.getItem(KEY)); } catch (e) { /* unreadable save: start fresh */ }
    const S = BV.migrate(raw);
    const api = { data: S };

    api.save = () => { try { storage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage full or blocked */ } };
    api.have = (k) => S.stash[k] || 0;
    api.give = (k, n) => { S.stash[k] = (S.stash[k] || 0) + n; };

    // ---------- recipes ----------
    // key forms: bar_iron, ore_diamond, cut_any, "cut_amber|cut_topaz"
    const options = (key) => key === 'cut_any'
      ? Object.keys(bal.ores).filter((o) => bal.ores[o].gem).map((o) => 'cut_' + o)
      : key.split('|');
    api.haveFor = (key) => options(key).reduce((s, k) => s + api.have(k), 0);
    api.canAfford = (cost) => Object.entries(cost).every(([k, n]) => api.haveFor(k) >= n);
    api.pay = (cost) => {
      if (!api.canAfford(cost)) return false;
      for (const [key, n] of Object.entries(cost)) {
        let left = n;
        // spend the most plentiful first, so rare gems are kept
        for (const k of options(key).sort((a, b) => api.have(b) - api.have(a))) {
          const take = Math.min(left, api.have(k));
          if (take) { S.stash[k] -= take; left -= take; }
        }
      }
      return true;
    };
    api.half = (recipe) => {
      const out = {};
      // a single rare ingredient (gem, diamond) halves to nothing
      for (const [k, n] of Object.entries(recipe)) { const h = Math.floor(n / 2); if (h) out[k] = h; }
      return out;
    };

    // ---------- tools ----------
    const maxDur = (base) => Math.round(base * bal.buildings.forge.levels[S.buildings.forge].durability);
    const item = (id) => id === 'lamp' ? S.lamp : S.tools[id];
    const def = (id) => id === 'lamp' ? bal.lamp : bal.tools[id];
    api.craft = (id) => {
      if (item(id) || !api.pay(def(id).recipe)) return false;
      const made = { dur: maxDur(def(id).durability), max: maxDur(def(id).durability) };
      if (id === 'lamp') S.lamp = made; else { S.tools[id] = made; S.equipped = id; }
      api.save(); return true;
    };
    api.repair = (id) => {
      const it = item(id);
      if (!it || it.dur >= it.max || !api.pay(api.half(def(id).recipe))) return false;
      it.max = it.dur = maxDur(def(id).durability);
      if (id !== 'lamp' && bal.tools[id].tier > api.tool().tier) S.equipped = id;
      api.save(); return true;
    };
    api.tool = () => {
      const it = S.tools[S.equipped];
      const id = it && it.dur > 0 ? S.equipped : 'basic';
      return Object.assign({ id }, bal.tools[id], it && id !== 'basic' ? { dur: it.dur, max: it.max } : {});
    };
    api.usable = () => Object.keys(bal.tools).filter((id) => id === 'basic' || (S.tools[id] && S.tools[id].dur > 0));
    api.bestTier = () => Math.max(...api.usable().map((id) => bal.tools[id].tier));
    api.cycleTool = () => {
      const list = api.usable();
      S.equipped = list[(list.indexOf(api.tool().id) + 1) % list.length];
      api.save();
    };
    api.lampRadius = () => S.lamp && S.lamp.dur > 0 ? bal.cave.lampTwoRadius : bal.cave.lampRadius;
    // one hit of wear; returns the names of anything that just broke
    api.wear = () => {
      const broke = [], t = api.tool();
      if (t.id !== 'basic' && --S.tools[t.id].dur <= 0) { S.equipped = 'basic'; broke.push(t.name); }
      if (S.lamp && S.lamp.dur > 0 && --S.lamp.dur <= 0) broke.push(bal.lamp.name);
      return broke;
    };

    // ---------- cave progress ----------
    api.progress = (cave) => {
      let p = S.caves[cave.id];
      if (!p) p = S.caves[cave.id] = { dug: {}, hp: {}, miner: [Math.floor(cave.cols / 2), -1], seen: 0 };
      p.seen = Date.now();
      // keep the last 12 caves, so a reorg or a reload cannot mine a tile twice
      const ids = Object.keys(S.caves);
      if (ids.length > 12) ids.sort((a, b) => S.caves[a].seen - S.caves[b].seen).slice(0, ids.length - 12).forEach((id) => delete S.caves[id]);
      return p;
    };
    api.collect = (ore, height) => {
      api.give('ore_' + ore, 1);
      const c = S.codex[ore] || (S.codex[ore] = { height, count: 0 });
      c.count++;
    };
    // damage a tile; returns { broken, ore }
    api.damage = (cave, i, amount) => {
      const p = api.progress(cave), t = cave.tiles[i];
      if (p.dug[i]) return { broken: false };
      const left = (p.hp[i] === undefined ? t.hp : p.hp[i]) - amount;
      if (left > 0) { p.hp[i] = left; return { broken: false, left }; }
      p.dug[i] = 1; delete p.hp[i];
      if (t.ore) api.collect(t.ore, cave.height);
      return { broken: true, ore: t.ore };
    };

    // ---------- timed jobs ----------
    api.slots = (building) => bal.buildings[building].levels[S.buildings[building]].slots;
    const speed = (building) => bal.buildings[building].levels[S.buildings[building]].speed;
    api.jobs = (building) => S.jobs.filter((j) => j.building === building);
    const startJob = (building, input, cost, output, seconds, now) => {
      if (api.jobs(building).length >= api.slots(building) || api.have(input) < cost) return false;
      S.stash[input] -= cost;
      const ms = Math.round(seconds * speed(building) * 1000);
      S.jobs.push({ building, output, doneAt: now + ms, ms });
      api.save(); return true;
    };
    api.smelt = (ore, now) => startJob('smelter', 'ore_' + ore, bal.smelter.ratio, 'bar_' + ore, bal.smelter.seconds[ore], now || Date.now());
    api.cut = (gem, now) => startJob('cutter', 'ore_' + gem, 1, 'cut_' + gem, bal.cutter.seconds, now || Date.now());
    api.finishJobs = (now) => {
      const done = S.jobs.filter((j) => j.doneAt <= (now || Date.now()));
      if (!done.length) return done;
      S.jobs = S.jobs.filter((j) => !done.includes(j));
      done.forEach((j) => api.give(j.output, 1));
      api.save(); return done;
    };

    // ---------- buildings ----------
    api.nextLevel = (b) => bal.buildings[b].levels[S.buildings[b] + 1] || null;
    api.upgrade = (b) => {
      const next = api.nextLevel(b);
      if (!next || !api.pay(next.cost)) return false;
      S.buildings[b]++; api.save(); return true;
    };
    api.crew = () => bal.buildings.bunks.levels[S.buildings.bunks].crew;

    // ---------- season ----------
    api.syncSeason = (tipHeight) => {
      const id = Math.floor(tipHeight / bal.season.blocks);
      if (S.season.id !== id) { S.season = { id, depth: 0, hits: 0, done: false }; api.save(); }
      return { id, left: bal.season.blocks - (tipHeight % bal.season.blocks) };
    };
    api.shaftLevels = (change) => {
      const s = bal.season;
      return Math.max(s.minLevels, Math.min(s.maxLevels, Math.round(s.shaftBaseLevels + s.levelsPerPercent * (change || 0))));
    };
    api.carve = (name, height) => {
      S.name = name;
      S.wall.unshift({ name, season: S.season.id, height, at: Date.now() });
      api.save();
    };

    return api;
  };
})(typeof window !== 'undefined' ? window : globalThis);

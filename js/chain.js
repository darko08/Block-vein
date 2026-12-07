// Real blocks from mempool.space. Websocket first, 30 s polling when it is down, retry with backoff.
// A block is never invented: with no network, the last cave simply stays and the camp keeps working.
(function (root) {
  const BV = root.BV = root.BV || {};
  const CACHE = 'blockvein.blocks';

  BV.Chain = function (bal, storage, on) {
    const api = { history: {}, tip: null, status: 'connecting', difficultyChange: null };
    let ws = null, lastMsg = 0, fails = 0, retry = null, busy = null, epochAsked = null;

    try { Object.assign(api.history, JSON.parse(storage.getItem(CACHE)) || {}); } catch (e) { /* no cache */ }
    const saveCache = () => {
      const keep = {};
      Object.keys(api.history).map(Number).sort((a, b) => b - a).slice(0, 90).forEach((h) => { keep[h] = api.history[h]; });
      try { storage.setItem(CACHE, JSON.stringify(keep)); } catch (e) { /* storage full */ }
    };
    const setStatus = (s) => { if (s !== api.status) { api.status = s; on.status(s); } };

    async function getJson(path) {
      const r = await fetch(bal.api.base + path, { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }
    const merge = (list) => list.forEach((b) => { if (b && b.id && b.extras) api.history[b.height] = BV.slim(b); });

    // make sure the 30-block window that ends at `height` is cached (one request per 15 missing blocks)
    async function fillWindow(height) {
      const from = height - bal.assay.avgWindow;
      for (let h = height; h >= from; h--) {
        const have = api.history[h], child = api.history[h + 1];
        // a cached block that is not the parent of the one above it is from a replaced branch
        if (!have || (child && child.prev && child.prev !== have.id)) merge(await getJson('/blocks/' + h));
      }
    }

    // Announce the highest block we know, if it is new
    async function announce(id, height, live) {
      if (api.tip && api.tip.id === id) return;
      await fillWindow(height);
      const block = api.history[height];
      if (!block || (api.tip && api.tip.id === block.id)) return;
      const before = api.tip;
      api.tip = block; saveCache();
      on.block(block, { first: !before, before, live: !!live && !!before });
    }

    async function difficulty() {
      const epoch = Math.floor(api.tip.height / bal.season.blocks);
      if (epoch === epochAsked) return;
      try {
        const d = await getJson('/difficulty-adjustment');
        api.difficultyChange = d.previousRetarget; epochAsked = epoch; on.season();
      } catch (e) { /* try again with the next block */ }
    }

    api.check = function (live) {
      if (busy) return busy;
      busy = (async () => {
        const list = await getJson('/blocks');
        merge(list);
        const top = list.reduce((a, b) => (b.height > a.height ? b : a));
        await announce(top.id, top.height, live);
        fails = 0; setStatus('live'); difficulty();
      })().catch(() => {
        setStatus('waiting');
        clearTimeout(retry);
        const wait = bal.api.retrySeconds[Math.min(fails++, bal.api.retrySeconds.length - 1)];
        retry = setTimeout(() => api.check(), wait * 1000);
      }).finally(() => { busy = null; });
      return busy;
    };

    function closeSocket() {
      if (!ws) return;
      ws.onopen = ws.onclose = ws.onerror = ws.onmessage = null;
      try { ws.close(); } catch (e) { /* already closed */ }
      ws = null;
    }
    function connect() {
      closeSocket();
      try { ws = new WebSocket(bal.api.socket); } catch (e) { ws = null; return; }
      ws.onopen = () => { lastMsg = Date.now(); ws.send(JSON.stringify({ action: 'want', data: ['blocks', 'stats'] })); };
      ws.onmessage = (ev) => {
        lastMsg = Date.now();
        let d; try { d = JSON.parse(ev.data); } catch (e) { return; }
        const b = d.block;
        if (!b || !b.id) return;
        if (api.tip && b.height < api.tip.height) return;
        if (!b.extras || !b.extras.pool) { api.check(true); return; }
        merge([b]);
        announce(b.id, b.height, true).then(() => { setStatus('live'); difficulty(); }).catch(() => api.check(true));
      };
      ws.onclose = ws.onerror = () => closeSocket();
    }

    const socketOk = () => ws && ws.readyState === 1 && Date.now() - lastMsg < bal.api.staleSocketSeconds * 1000;

    api.start = function () {
      api.check().then(connect);
      setInterval(() => {
        if (socketOk() || document.hidden) return;
        api.check(true);
        if (!ws || ws.readyState !== 0) connect();
      }, bal.api.pollSeconds * 1000);
      // background tabs lose their socket: look at the tip as soon as the player is back
      document.addEventListener('visibilitychange', () => { if (!document.hidden) { api.check(); if (!socketOk()) connect(); } });
      window.addEventListener('online', () => { api.check(); connect(); });
    };

    // Dev: replay a random past block (real data). The next real block takes over again.
    api.simulate = async function (height) {
      const h = height || api.tip.height - 40 - Math.floor(Math.random() * 20000);
      await fillWindow(h);
      saveCache();
      return api.history[h];
    };

    return api;
  };
})(typeof window !== 'undefined' ? window : globalThis);

// Any of Spain's municipalities, or one of their villages, on the giant's map: the houses of cesio.es/pueblos (Catastro), in metres round the centre,
// in the shape of a city of the game: {name, cc, ll, B: [{h, p: [[x, y] ...], ref, year}]}. Loaded only when it is needed.
(function () {
  'use strict';
  const HOME = new URL('../../pueblos/', document.baseURI).href, MOST = 6000, FAR = 900;
  let ready = null;
  function data() {
    if (!ready) {
      ready = new Promise((ok, no) => {
        window.TOWN_BASE = HOME; const s = document.createElement('script'); s.src = HOME + 'data.js'; s.onload = () => ok(window.TownData);
        s.onerror = () => { s.remove(); ready = null; no(new Error('no towns')); }; document.head.append(s);
      });
    }
    return ready;
  }
  const area = (p) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; } return Math.abs(a) / 2; };
  function height(b, m2) {   // the real floors if the data has them; if not, a guess from its homes and its ground
    if (b.floors) { return b.floors * 3 + 0.5; }
    if (b.use === '1_residential' || b.homes) {
      const many = Math.round((b.homes || 1) * 105 / Math.max(40, m2)) + (b.homes > 5 ? 1 : 0);
      return 3.05 * Math.min(22, Math.max(2, many)) + 0.3;
    }
    return { '3_industrial': 7, '4_3_publicServices': 8, '4_1_office': 10, '4_2_retail': 5, '2_agriculture': 4 }[b.use] || 3.2;
  }
  const same = (b, ref) => !!ref && String(b.ref) === ref;
  async function map(id, ref) {
    const D = await data(), ine = id.slice(1), all = (await D.buildings(ine)).filter((b) => b.floors !== 0), t = (await (ine.length > 5 ? D.villages() : D.list())).find((x) => x.id === ine);
    if (!t || !all.length) { throw new Error('http 404'); }
    let at = D.centre(all); const kx = 111320 * Math.cos(at.lat * Math.PI / 180), ky = 110574, off = (b, q) => Math.hypot((b.lon - q.lon) * kx, (b.lat - q.lat) * ky);
    const mine = all.find((b) => same(b, ref)); if (mine && off(mine, at) > FAR) { at = { lon: mine.lon, lat: mine.lat }; }
    const near = all.map((b) => [off(b, at), b]).filter((q) => q[0] < FAR).sort((a, b) => a[0] - b[0]).slice(0, MOST), B = [];   // the town, not the farms around it
    for (const [, b] of near) {
      let best = null, most = 0;   // a plot with several buildings: its largest one
      for (const rings of b.polys) {
        const r = rings[0], p = []; for (let i = 0; i < r.length; i += 2) { p.push([Math.round((r[i] - at.lon) * kx * 10) / 10, Math.round((at.lat - r[i + 1]) * ky * 10) / 10]); }
        const a = area(p); if (a > most) { most = a; best = p; }
      }
      if (best && most > 12) { B.push({ h: height(b, most), p: best, ref: String(b.ref), year: b.year }); }
    }
    return { name: t.name, cc: 'ES', ll: [at.lat, at.lon], B };
  }
  async function find(text) { const D = await data(); return (await D.find(text)).map((t) => ({ id: 'p' + t.id, name: t.name, prov: [t.ofName, t.prov].filter(Boolean).join(', ') })); }
  window.SpainTowns = { map, find };
})();

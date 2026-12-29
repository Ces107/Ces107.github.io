/* draw.js : a day as a strip of land. Across = hours on foot since the morning, up = height; both the same for every day. */
(function (root, make) { if (typeof module === 'object') { module.exports = make(require('./plan.js')); } else { root.Draw = make(root.Plan); } })(this, (P) => {
  'use strict';
  const C = { ink: '#17130d', land: '#c9a663', sand: '#e4c98f', pale: '#eedcaf', red: '#c22a16' }, UP = .15;   // pixels for each metre of height
  const num = (v, d = 1) => v.toFixed(d).replace('.', ','), big = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, '.');
  const time = (h) => { const q = Math.round(h * 12) * 5, a = Math.floor(q / 60), b = q % 60; return a ? a + ' h' + (b ? ' ' + b + ' min' : '') : b + ' min'; };
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  /* the land from stop a until `max` hours later: [[hours, height, km]] */
  function land(R, a, v, max) {
    const s = R.S[a], out = [[0, s.h, s.km]]; let k = Math.floor(s.km * 10 + 1e-6) + 1;
    for (; k < R.n - 1; k++) { const h = P.hours(k / 10 - s.km, R.u[k] - s.u, R.d[k] - s.d, v); if (h > max) { break; } out.push([h, R.z[k], k / 10]); }
    if (k >= R.n - 1) { const e = R.S[R.S.length - 1]; const h = P.hours(e.km - s.km, e.u - s.u, e.d - s.d, v); if (h <= max) { out.push([h, e.h, e.km]); } } return out;
  }
  /* o = { w: width, max: hours across, cap: the hours one wants, ghost: draw what comes after, scale: pixels per metre, first } */
  function strip(R, a, b, v, o) {
    const L = land(R, a, v, o.max), up = o.scale || UP, X = (h) => +(8 + h / o.max * (o.w - 16)).toFixed(1), e = P.leg(R, a, b, v), top = o.ghost ? 26 : 6, foot = o.foot || 20;
    const seen = o.ghost ? L : L.filter((p) => p[0] <= e + 1e-6), lo = Math.min(...seen.map((p) => p[1])), hi = Math.max(...seen.map((p) => p[1])), H = o.h || Math.round((hi - lo) * up + top + foot), Y = (z) => +(H - foot - (z - lo) * (o.h ? Math.min(up, (o.h - top - foot) / Math.max(1, hi - lo)) : up)).toFixed(1);
    const end = [e, R.S[b].h], mine = [...L.filter((p) => p[0] < e - 1e-6), end], rest = [end, ...L.filter((p) => p[0] > e + 1e-6)], pts = (l) => l.map((p) => X(p[0]) + ' ' + Y(p[1])).join('L'); let t = '';
    if (o.ghost && rest.length > 1) { t += `<path d="M${pts(rest)}V${H}H${X(e)}Z" fill="${C.land}"/>`; }
    t += `<path d="M${pts(mine)}V${H}H8Z" fill="${C.ink}"/><path d="M${pts(mine)}" fill="none" stroke="${C.red}" stroke-width="${o.ghost ? 4 : 1.6}" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (o.ghost) {
      for (let j = a + 1; j < R.S.length; j++) { const h = P.leg(R, a, j, v); if (h > o.max) { break; } if (j === b) { continue; } t += `<circle cx="${X(h)}" cy="${Y(R.S[j].h)}" r="4" fill="${C.pale}" stroke="${C.ink}" stroke-width="1.6"/>`; }
      if (o.cap) { t += `<path d="M${X(o.cap)} 0V${H}" stroke="${C.red}" stroke-width="1.5" stroke-dasharray="2 5"/>`; }
      if (o.first) { for (let h = 1; h < o.max - .2; h++) { if (Math.abs(h - e) < .22 && !R.S[b].end) { continue; } t += `<text x="${X(h)}" y="${H - 5}" text-anchor="middle" fill="${h < e - .15 ? C.pale : C.ink}">${h}${h === 1 ? ' h' : ''}</text>`; } } else { for (let h = 1; h < o.max; h++) { t += `<path d="M${X(h)} ${H}v-6" stroke="${h < e ? C.pale : C.ink}" stroke-width="1"/>`; } }
      const x = X(e), y = Y(end[1]); t += R.S[b].end ? `<circle cx="${x}" cy="${y}" r="8" fill="${C.red}" stroke="${C.ink}" stroke-width="2"/>` : `<path d="M${x} ${y}V${H}" stroke="${C.red}" stroke-width="3"/><g class="grip"><circle cx="${x}" cy="${y}" r="17" fill="${C.red}" stroke="${C.ink}" stroke-width="2"/><path d="M${x - 4} ${y - 5}l-5 5 5 5M${x + 4} ${y - 5}l5 5-5 5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></g>`;
    }
    return { svg: `<svg viewBox="0 0 ${o.w} ${H}" width="${o.w}" height="${H}" aria-hidden="true">${t}</svg>`, H };
  }
  const WEEK = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], MON = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const date = (iso, k) => { if (!iso) { return ''; } const [y, m, d] = iso.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d + k)); return `${WEEK[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]}`; };
  const bedsOf = (s) => (s.end ? '' : s.beds === 1 ? 'un solo sitio para dormir' : `${s.beds} sitios para dormir`);
  const figures = (R, a, b, v) => { const s = R.S[a], e = R.S[b]; return { km: e.km - s.km, h: P.leg(R, a, b, v), up: e.u - s.u, dn: e.d - s.d }; };
  const ten = (v) => big(Math.round(v / 10) * 10);
  /* all the days, for the page */
  function list(R, p, st, w) {
    const v = st.v, top = Math.max(st.h + 2.2, P.longest(R, p, v) + .8);
    return p.slice(1).map((b, k) => {
      const a = p[k], f = figures(R, a, b, v), s = R.S[b], over = f.h > st.h + .04, alone = over && b === a + 1;
      const g = strip(R, a, b, v, { w, max: top, cap: st.h, ghost: true, first: k === 0 });
      return `<li data-k="${k + 1}"><p class="to"><span>Día ${k + 1}${st.d ? ', ' + date(st.d, k) : ''}, ${s.end ? 'llegas a' : 'duermes en'}</span> <b>${esc(s.name)}</b></p><div class="land"${s.end ? '' : ` role="slider" tabindex="0" aria-label="Dónde duermes el día ${k + 1}" aria-valuemin="${a + 1}" aria-valuemax="${p[k + 2] - 1}" aria-valuenow="${b}" aria-valuetext="${esc(s.name)}, ${num(f.km)} km, ${time(f.h)}"`}>${g.svg}</div><p class="fig"><b${over ? ' class="over"' : ''}>${time(f.h)}</b> <b>${num(f.km)} km</b> <span>sube ${ten(f.up)} m</span> <span>baja ${ten(f.dn)} m</span>${s.end ? '' : ` <span>${bedsOf(s)}${s.off ? `, a ${num(s.off)} km del camino` : ''}</span>`}</p>${alone ? `<p class="why">Más de ${time(st.h)}: no hay dónde dormir entre ${esc(R.S[a].name)} y ${esc(s.name)}.</p>` : ''}</li>`;
    }).join('');
  }
  /* the sheet of paper */
  function paper(R, p, st, title, url) {
    const v = st.v, n = p.length - 1, h = Math.min(64, Math.max(14, Math.floor(880 / n) - 6)), top = Math.max(...p.slice(1).map((b, k) => P.leg(R, p[k], b, v))) + .1, sc = Math.min(.12, h / 700);
    return `<h2>${esc(title)}</h2><table class="${n > 20 ? 'many' : ''}"><thead><tr><th>Día</th><th>Noche en</th><th>km</th><th>A pie</th><th>Sube</th><th>Baja</th><th>El terreno</th><th>Reserva y teléfono</th></tr></thead><tbody>` + p.slice(1).map((b, k) => { const f = figures(R, p[k], b, v); return `<tr style="height:${h + 3}px"><td>${k + 1}${st.d ? (n > 20 ? ' · ' : '<br>') + date(st.d, k) : ''}</td><td><b>${esc(R.S[b].name)}</b></td><td>${num(f.km)}</td><td>${time(f.h)}</td><td>${ten(f.up)} m</td><td>${ten(f.dn)} m</td><td>${strip(R, p[k], b, v, { w: 190, max: top, h, foot: 5, scale: sc }).svg}</td><td></td></tr>`; }).join('') + `</tbody></table><p>Salida: ${esc(R.S[p[0]].name)}. Horas andando a ${num(v, v % 1 ? 1 : 0)} km por hora en llano, sin contar los descansos. Llama antes a donde vayas a dormir. Si la hoja y las señales del camino no coinciden, valen las señales.</p><p>${esc(url)} · Camino: IGN y FEAACS, CC BY 4.0 ign.es · Alturas: ${R.z0} · Alojamientos: © colaboradores de OpenStreetMap</p>`;
  }
  const text = (R, p, st, name) => `${name}, ${p.length - 1} ${p.length === 2 ? 'día' : 'días'} desde ${R.S[p[0]].name}, ${num(R.S[p[0]].left)} km:\n` + p.slice(1).map((b, k) => { const f = figures(R, p[k], b, st.v); return `${st.d ? date(st.d, k) : 'Día ' + (k + 1)}: ${R.S[b].name}, ${num(f.km)} km, ${time(f.h)}`; }).join('\n');
  return { strip, list, paper, text, num, big, time, date, esc, figures, ten };
});

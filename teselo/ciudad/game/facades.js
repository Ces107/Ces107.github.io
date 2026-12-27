/* Teselo 1.9.0 «You choose the façades»: the 24 fronts a house can wear, what they cost, who has them, and how a wall is dressed.
 * One table and one painter for the player's street (street.js, street-facades.js) and for the city (mundo/shops.js, mundo/scape.js).
 *   window.TzFacades = {
 *     LIST, info(id), name(id, lang)
 *     on()                      HQ city.street.facades.on, and a phone whose body is not 'light'; pale(): the same, and it is
 *     shown(id)                 it may be offered (ONLY_ART below)
 *     owned(id, e)              the player may put it on a house of the finished block e: free, its level won, or of that country
 *     price(e, i, id)           coins for the house i of the block e; 0 = free. all(e, n, id): the whole block of n houses
 *     of(e, i)                  what the house i of the record e wears; def(cityId, n, country): a house nobody has chosen for
 *     tile(id, hue, hour, o)    canvas: 3 windows by 2 floors, repeats without a seam (o.px its least size, o.lit 'none' 'few' 'dim'
 *                               'bright'; with lights it is 6 by 4). strip(id, hue, o): the ground floor, 3 openings, repeats sideways
 *     tint(id, hue)             the wall's own colour under that wash; roofOf(id): { kind: 'tiles' | 'terrace' | 'slate', col }
 *     wall(g, a, z, up, o)      dresses the wall a -> z (screen, at its foot, left to right), up px high: o = { id, hue, m, hm: metres
 *                               long and high, sun, lit }     roof(g, p, up, o): its roof, p = the outline on the ground, o.iso
 *     thumb(id, w, h, hue)      a small flat picture of it, for a list. house(id, w, h, { lit, ground, px }): an own one whole, with the floors and columns of its photograph
 *     mask(id)                  canvas or picture 512 x 512: only its lit panes, the rest transparent (mundo/light)
 *     here(ids, ms)             null: the small pictures of these façades are here; else a promise, answered when they come or after ms
 *     makes(g, a, z, up, o)     of a wall(): what makes its pictures, one call each (a painter with pauses, street.js)
 *     ready(fn)                 fn() each time a painted picture has come } (tile gives the stand-in drawn here until then)
 * Painted pictures: art/facade/<id>.webp (512 x 512), <id>-g.webp (512 x 128), <id>-n.webp (512 x 512, only the lit panes, the rest
 * transparent): coord/v190/loops/L2-art.md. An id goes into ART when its three files are there, and never before.
 *   THE PLAYER'S OWN (1.9.0 L6 F2, own-house.js): the id 'own:1' ... 'own:n' is the n-th of P.data.street.own, and every function above takes it as
 *   any other. Each is a line of text: its values in OWN.LEN signs (OWN.pack / OWN.unpack), then its name. 'own:=' + those signs is the same house with
 *   nothing kept anywhere (a house sent by link, the one being made). own(id) -> its values, or null; code(id) -> its signs, '' when it is not
 *   on this phone; mine() -> the ids of all. One that is not here is painted as def(), of() gives def(), and nothing ever fails.
 * The rules need no page (node). */
(function (root) {
  'use strict';
  const ART = ['contraventanas', 'ladrillo', 'macetas', 'toldos', 'lisboa', 'barcelona', 'madrid', 'habana', 'paris', 'entramado', 'oficinas', 'bilbao', 'venecia', 'amsterdam', 'deco', 'valencia',
    'coruna', 'sevilla', 'puebla', 'guanajuato', 'porto', 'salvador', 'cartagena', 'laboca'];   // the façades whose three painted files exist
  const ONLY_ART = true;     // as soon as one is painted, only painted ones are offered: never a drawn one beside a painted one
  const PRICES = { on: true, p1: 80, p2: 120, p3: 160, p4: 200, block: 0.8, every: 8 };   // HQ city.street.facades
  const FROM = 12;           // the level of the first one that is won
  // k: 'free' | 'level' | the country it belongs to. wall: three tints. tex: plaster brick stone tiles boards metal glass timber.
  // piece: the relief that a whole block of it gives to the pieces of the board (pieces.js)
  // win: [width, height] of a window in a cell of 171 x 256, arch: '' round point flat. sur: the frame of stone round it
  const LIST = [
    { id: 'contraventanas', k: 'free', piece: 'shutters', es: 'Contraventanas de madera', en: 'Wooden shutters', pt: 'Venezianas de madeira', wall: ['#f3dcae', '#f0c9a0', '#e9e2c4'], tex: 'plaster', win: [70, 132], sur: '#fff4dc', frame: '#fffaf0', shut: '#3f8f7a', band: '#fff0d2', roof: ['tiles', '#d9774a'] },
    { id: 'ladrillo', k: 'free', piece: 'brick', es: 'Ladrillo con balcones', en: 'Brick with balconies', pt: 'Tijolo com sacadas', wall: ['#c9694a', '#b95b45', '#d58058'], tex: 'brick', win: [76, 158], sur: '#f3e2c4', frame: '#fff8ea', bal: 'iron', band: '#efdcbc', roof: ['terrace', '#e2b18c'] },
    { id: 'macetas', k: 'free', piece: 'window', es: 'Pared blanca con macetas', en: 'White wall with flowerpots', pt: 'Parede branca com vasos', wall: ['#fffaf0', '#fdf3e2', '#f6f7f2'], tex: 'plaster', win: [68, 118], sur: '#f0c050', frame: '#6b4526', grille: 1, pots: 2, band: '#f0c050', roof: ['tiles', '#cf6d42'] },
    { id: 'toldos', k: 'free', piece: 'scallop', es: 'Colores suaves con toldos', en: 'Soft colours with awnings', pt: 'Cores suaves com toldos', wall: ['#f8cfc0', '#cfe6d6', '#f7e3a8'], tex: 'plaster', win: [78, 126], sur: '#fffaf0', frame: '#ffffff', awn: ['#ef6a55', '#fff8ea'], band: '#fffaf0', roof: ['terrace', '#f0cdb0'] },

    { id: 'lisboa', k: 'level', piece: 'tile', es: 'Azulejos de Lisboa', en: 'Lisbon tiles', pt: 'Azulejos de Lisboa', wall: ['#eaf3fb', '#eef6ea', '#fbf3dc'], ink: '#2f6fc0', tex: 'tiles', win: [72, 150], sur: '#f7efdf', frame: '#2f7a55', bal: 'iron', band: '#f7efdf', roof: ['tiles', '#d8713f'] },
    { id: 'barcelona', k: 'level', piece: 'balcony', es: 'Balcones de Barcelona', en: 'Barcelona balconies', pt: 'Sacadas de Barcelona', wall: ['#e8c795', '#dcb4a0', '#d9cfa6'], tex: 'graffito', win: [70, 172], sur: '#f6e6c4', frame: '#7a4526', bal: 'iron', awn: ['#4a9a6a', '#fff3d6'], band: '#f6e6c4', roof: ['terrace', '#d99a74'] },
    { id: 'madrid', k: 'level', piece: 'brick', es: 'Ladrillo rojo de Madrid', en: 'Red brick from Madrid', pt: 'Tijolo vermelho de Madri', wall: ['#b8452f', '#a83e30', '#c5553a'], tex: 'brick', win: [66, 148], arch: 'round', sur: '#e8b27a', frame: '#fff4dc', diaper: '#e8b27a', band: '#e8b27a', roof: ['tiles', '#b9603c'] },
    { id: 'habana', k: 'level', piece: 'shutters', es: 'Colores de La Habana', en: 'Havana colours', pt: 'Cores de Havana', wall: ['#5fc8c0', '#f59a7c', '#f3cf5e'], tex: 'plaster', win: [80, 160], arch: 'fan', sur: '#ffffff', frame: '#ffffff', shut: '#ffffff', bal: 'stone', pil: '#ffffff', band: '#ffffff', roof: ['terrace', '#efd9b8'] },
    { id: 'paris', k: 'level', piece: 'stone', es: 'Piedra clara de París', en: 'Pale stone from Paris', pt: 'Pedra clara de Paris', wall: ['#ece0c6', '#e6d6b8', '#f0e8d6'], tex: 'stone', win: [72, 176], sur: '#faf3e2', frame: '#ffffff', key: 1, bal: 'long', band: '#faf3e2', roof: ['slate', '#6f829c'] },
    { id: 'entramado', k: 'level', piece: 'wood', es: 'Vigas de madera', en: 'Timber beams', pt: 'Vigas de madeira', wall: ['#fbf1da', '#f6e3bd', '#f3e9dc'], tex: 'timber', beam: '#7a4a2a', win: [70, 106], sur: '#8a5a36', frame: '#fffaf0', shut: '#b8412f', pots: 3, roof: ['tiles', '#a9512f'] },
    { id: 'oficinas', k: 'level', piece: 'glass', es: 'Oficinas de cristal', en: 'Glass offices', pt: 'Escritórios de vidro', wall: ['#7fb9d8', '#86c5c0', '#93a9d6'], tex: 'glass', roof: ['terrace', '#c9d6dd'] },
    { id: 'bilbao', k: 'level', piece: 'glass', es: 'Miradores blancos de Bilbao', en: 'White bay windows from Bilbao', pt: 'Janelas salientes de Bilbao', wall: ['#d6cabb', '#b9c4a4', '#cf8a72'], tex: 'stone', win: [112, 188], bay: '#ffffff', sur: '#ffffff', frame: '#ffffff', band: '#f3e7d2', roof: ['slate', '#7a7f92'] },
    { id: 'venecia', k: 'level', piece: 'window', es: 'Ventanas de Venecia', en: 'Venetian windows', pt: 'Janelas de Veneza', wall: ['#e08a62', '#e9b377', '#d8736a'], tex: 'plaster', win: [70, 170], arch: 'point', sur: '#fff6e4', frame: '#5b3a28', bal: 'stone', band: '#fff6e4', roof: ['tiles', '#c4633f'] },
    { id: 'amsterdam', k: 'level', piece: 'brick', es: 'Ventanas altas de Ámsterdam', en: 'Tall windows from Amsterdam', pt: 'Janelas altas de Amsterdã', wall: ['#7a4238', '#5f4a48', '#94523c'], tex: 'brick', win: [96, 176], sur: '#fffaf0', frame: '#ffffff', grid: 1, band: '#fffaf0', roof: ['tiles', '#8f4a3a'] },
    { id: 'deco', k: 'level', piece: 'fan', es: 'Años treinta en Miami', en: 'Thirties in Miami', pt: 'Anos trinta em Miami', wall: ['#fbe3dc', '#dff1ee', '#fdf1c9'], tex: 'deco', win: [118, 100], sur: '#ffffff', frame: '#ffffff', wide: 1, brow: '#58c2bd', stripe: '#f58f86', roof: ['terrace', '#f6e2cf'] },
    { id: 'valencia', k: 'level', piece: 'tile', es: 'Flores de cerámica de Valencia', en: 'Ceramic flowers from Valencia', pt: 'Flores de cerâmica de Valência', wall: ['#f8dcc0', '#d8e6cf', '#f3c9b8'], tex: 'plaster', win: [74, 162], arch: 'round', sur: '#ffffff', frame: '#4f8a63', garland: 1, bal: 'iron', band: '#ffffff', roof: ['terrace', '#e8b48e'] },

    { id: 'coruna', k: 'ES', piece: 'glass', es: 'Galerías de cristal de A Coruña', en: 'Glass galleries from A Coruña', pt: 'Galerias de vidro da Corunha', wall: ['#ffffff', '#f7faf8', '#f4f7fb'], tex: 'gallery', roof: ['tiles', '#cd7046'] },
    { id: 'sevilla', k: 'ES', piece: 'balcony', es: 'Blanco y amarillo de Sevilla', en: 'White and yellow from Seville', pt: 'Branco e amarelo de Sevilha', wall: ['#fffaf0', '#fff6e2', '#fbf6ee'], tex: 'plaster', win: [72, 160], sur: '#eeb02f', frame: '#3f7a4f', bal: 'iron', pots: 1, pil: '#eeb02f', band: '#eeb02f', roof: ['terrace', '#d98a58'] },
    { id: 'puebla', k: 'MX', piece: 'tile', es: 'Ladrillo y azulejos de Puebla', en: 'Brick and tiles from Puebla', pt: 'Tijolo e azulejos de Puebla', wall: ['#c65f3e', '#b8523a', '#d17148'], tex: 'talavera', win: [72, 154], sur: '#ffffff', frame: '#7a4526', bal: 'iron', band: '#ffffff', roof: ['terrace', '#d99c78'] },
    { id: 'guanajuato', k: 'MX', piece: 'window', es: 'Colores de Guanajuato', en: 'Guanajuato colours', pt: 'Cores de Guanajuato', wall: ['#e2574c', '#f2a83a', '#3f9fc4'], tex: 'plaster', win: [70, 146], sur: '#e6cfae', frame: '#7a4526', bal: 'iron', pots: 1, band: '#e6cfae', roof: ['terrace', '#d88a66'] },
    { id: 'porto', k: 'PT', piece: 'tile', es: 'Casas estrechas de Oporto', en: 'Narrow houses from Porto', pt: 'Casas estreitas do Porto', wall: ['#f0c24c', '#5f9fd0', '#cf5a48'], tex: 'plaster', win: [90, 172], arch: 'flat', sur: '#cfc6b8', frame: '#ffffff', grid: 1, bal: 'iron', pil: '#cfc6b8', band: '#cfc6b8', roof: ['tiles', '#d8703e'] },
    { id: 'salvador', k: 'BR', piece: 'balcony', es: 'Casonas de Salvador', en: 'Old houses from Salvador', pt: 'Sobrados de Salvador', wall: ['#5aa8dc', '#f7c64a', '#ee8fa4'], tex: 'plaster', win: [72, 156], arch: 'flat', sur: '#ffffff', frame: '#2f7a9a', bal: 'iron', pil: '#ffffff', band: '#ffffff', roof: ['tiles', '#c9653f'] },
    { id: 'cartagena', k: 'CO', piece: 'balcony', es: 'Balcones de madera de Cartagena', en: 'Wooden balconies from Cartagena', pt: 'Sacadas de madeira de Cartagena', wall: ['#f3b23e', '#e8705a', '#4f9fd4'], tex: 'plaster', win: [76, 162], sur: '#fff4dc', frame: '#7a4526', bal: 'wood', vine: 1, band: '#fff4dc', roof: ['tiles', '#c8683f'] },
    { id: 'laboca', k: 'AR', piece: 'shutters', es: 'Chapas de colores de La Boca', en: 'Coloured sheet metal from La Boca', pt: 'Chapas coloridas de La Boca', wall: ['#3f8fe0', '#f2c033', '#3fae6a'], tex: 'metal', win: [72, 136], sur: '#f2d03c', frame: '#ffffff', shut: '#e2503f', band: '#e2503f', roof: ['terrace', '#c8b6a4'] }
  ];
  const BY = {};
  LIST.forEach((x) => { BY[x.id] = x; });
  const WON = LIST.filter((x) => x.k === 'level'), FREE = LIST.filter((x) => x.k === 'free').map((x) => x.id);
  // what a house wears that nobody has chosen for: by city, else by country, else the four free ones
  const CITY_FACE = {
    madrid: ['madrid', 'ladrillo', 'contraventanas'], barcelona: ['barcelona', 'contraventanas', 'toldos'], valencia: ['valencia', 'toldos', 'ladrillo'], sevilla: ['sevilla', 'macetas', 'toldos'],
    cordoba: ['macetas', 'sevilla', 'macetas'], granada: ['macetas', 'sevilla', 'contraventanas'], malaga: ['macetas', 'toldos', 'sevilla'], bilbao: ['bilbao', 'ladrillo', 'coruna'], acoruna: ['coruna', 'coruna', 'contraventanas'],
    vigo: ['coruna', 'contraventanas', 'bilbao'], sansebastian: ['bilbao', 'coruna', 'contraventanas'], santander: ['coruna', 'bilbao', 'ladrillo'], pamplona: ['contraventanas', 'ladrillo', 'entramado'],
    puebla: ['puebla', 'puebla', 'guanajuato'], mexico: ['guanajuato', 'puebla', 'ladrillo'], lahabana: ['habana', 'habana', 'toldos'], bogota: ['ladrillo', 'cartagena', 'ladrillo'], barranquilla: ['cartagena', 'toldos', 'cartagena'],
    buenosaires: ['paris', 'laboca', 'ladrillo'], salvador: ['salvador', 'salvador', 'toldos'], recife: ['salvador', 'toldos', 'lisboa'], saopaulo: ['ladrillo', 'oficinas', 'toldos'], lisboa: ['lisboa', 'lisboa', 'toldos'], porto: ['porto', 'lisboa', 'porto']
  };
  const LAND_FACE = {
    ES: ['contraventanas', 'ladrillo', 'macetas', 'toldos'], MX: ['guanajuato', 'contraventanas', 'toldos'], PT: ['lisboa', 'contraventanas', 'porto'], BR: ['salvador', 'toldos', 'contraventanas'],
    CO: ['cartagena', 'ladrillo', 'toldos'], AR: ['ladrillo', 'laboca', 'toldos'], CU: ['habana', 'toldos']
  };

  // ================ the player's own: a façade in 52 signs ================
  const OWN = (() => {
    const A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_', V = '1';
    const TEX = ['plaster', 'brick', 'stone', 'tiles', 'metal', 'glass', 'timber', 'boards'], ARCH = ['', 'round', 'flat', 'point'], BAL = ['', 'iron', 'stone', 'glass', 'wood', 'solid'], ROOF = ['terrace', 'tiles', 'slate', 'metal'];
    const LOW = ['door', 'shop', 'arch', 'garage', 'windows'], PANES = ['cross', 'grid', 'two', 'one'];
    // a list: its place in it. A number: [least, step]. A colour ('c'): 6 bits for each of its three, '' when it has none (where it may)
    const F = [['tex', TEX], ['win0', [24, 2.2]], ['win1', [40, 3]], ['arch', ARCH], ['bal', BAL], ['pots', [0, 1, 3]], ['kind', ROOF], ['floors', [1, 1, 8]], ['cols', [1, 1, 8]], ['colM', [1.6, 0.06]], ['panes', PANES], ['low', LOW],
      ['doorAt', [0, 1, 7]], ['flags', [0, 1, 63]], ['flags2', [0, 1, 63]], ['wall', 'c'], ['sur', 'c'], ['frame', 'c'], ['shut', 'c'], ['awn', 'c'], ['cover', 'c'], ['base', 'c'], ['door', 'c'], ['rail', 'c'], ['ink', 'c'], ['sign', 'c'], ['foot', 'c']];
    const LEN = 1 + F.reduce((n, x) => n + (x[1] === 'c' ? 3 : 1), 0), at = (c) => A.indexOf(c), FLAG = { band: 1, pil: 2, rim: 4, awn: 8, shut: 16, closed: 32 }, FLAG2 = { sign: 1, foot: 2 };
    const col = (h) => (/^#[\da-f]{6}$/i.test(h) ? [1, 3, 5].map((i) => A[Math.round(Number.parseInt(h.slice(i, i + 2), 16) * 63 / 255)]).join('') : '000');
    const back = (t) => '#' + [...t].map((c) => Math.round(at(c) * 255 / 63).toString(16).padStart(2, '0')).join('');
    /* o: { tex, win: [w, h] in a cell of 171 x 256, arch, bal, pots: 0-3, roof: [kind, colour], floors, cols: those of the photograph (house() paints them all),
       colM: metres from one window to the next, panes, low: the ground floor, doorAt: the column of its door, wall, sur: the stone round a window, frame, base: the
       ground floor's wall, door, rail, ink: the drawing of the tiles. Only if it has them: shut + closed, awn, sign: a band over the shops, foot: the plinth, band, pil, rim } */
    function pack(o) {
      const v = { ...o, win0: o.win[0], win1: o.win[1], kind: o.roof[0], cover: o.roof[1] };
      v.flags = Object.keys(FLAG).reduce((n, k) => n + (o[k] ? FLAG[k] : 0), 0); v.flags2 = Object.keys(FLAG2).reduce((n, k) => n + (o[k] ? FLAG2[k] : 0), 0);
      return V + F.map(([k, t]) => {
        if (t === 'c') return col(v[k]);
        if (typeof t[0] === 'string') return A[Math.max(0, t.indexOf(v[k] || ''))];
        return A[Math.max(0, Math.min(63, Math.round(((Number(v[k]) || 0) - t[0]) / t[1])))];
      }).join('');
    }
    const TINT = (h, k) => '#' + [1, 3, 5].map((i) => { const x = Number.parseInt(h.slice(i, i + 2), 16); return Math.round(k > 0 ? x + (255 - x) * k : x * (1 + k)).toString(16).padStart(2, '0'); }).join('');
    // -> the values as the painter reads them (as one of LIST), or null when the text is not one of ours
    function unpack(t) {
      if (typeof t !== 'string' || t.length !== LEN || t[0] !== V || [...t].some((c) => at(c) < 0)) return null;
      const v = {};
      let i = 1;
      for (const [k, x] of F) {
        if (x === 'c') { v[k] = back(t.slice(i, i + 3)); i += 3; continue; }
        const n = at(t[i++]);
        v[k] = typeof x[0] === 'string' ? x[Math.min(n, x.length - 1)] : Math.min(x[2] === undefined ? 1e9 : x[2], x[0] + n * x[1]);
      }
      const on = (k) => !!(FLAG[k] ? v.flags & FLAG[k] : v.flags2 & FLAG2[k]);
      const o = { k: 'own', own: 1, code: t, tex: v.tex, wall: [v.wall, TINT(v.wall, 0.22), TINT(v.wall, -0.12)], win: [v.win0, v.win1], arch: v.arch, sur: v.sur, frame: v.frame, base: v.base, door: v.door, rail: v.rail, floors: v.floors, cols: v.cols, colM: v.colM,
        panes: v.panes, low: v.low, doorAt: Math.min(v.doorAt, v.cols - 1), roof: [v.kind, v.cover], ink: v.ink, beam: v.ink };
      if (v.bal) o.bal = v.bal;
      if (v.pots) o.pots = v.pots;
      if (v.panes === 'grid') o.grid = 1;
      if (on('band')) o.band = v.sur;
      if (on('pil')) o.pil = v.sur;
      if (on('shut')) o.shut = v.shut;
      if (on('awn')) o.awn = [v.awn, '#fff8ea'];
      if (on('sign')) o.sign = v.sign;
      if (on('foot')) o.foot = v.foot;
      if (on('rim')) o.rim = 1;
      if (on('closed') && o.shut) o.closed = 1;
      o.piece = pieceOf(o);
      return o;
    }
    function pieceOf(o) {   // the relief a whole block of it gives to the pieces of the board
      if (o.tex === 'glass') return 'glass';
      if (o.awn) return 'scallop';
      if (o.shut) return 'shutters';
      if (o.bal) return 'balcony';
      return { brick: 'brick', stone: 'stone', tiles: 'tile', timber: 'wood', boards: 'wood' }[o.tex] || 'window';
    }
    return { LEN, TEX, ARCH, BAL, ROOF, LOW, PANES, pack, unpack };
  })();
  const isOwn = (id) => typeof id === 'string' && id.startsWith('own:');
  const seen = new Map();   // the last ones read
  function ownList() { const P = (game().Teselo || {}).P, D = P && P.data && P.data.street, l = D && D.own; return Array.isArray(l) ? l : []; }
  function rowOf(id) { const n = isOwn(id) && /^[1-9]\d{0,2}$/.test(id.slice(4)) ? ownList()[Number(id.slice(4)) - 1] : ''; return typeof n === 'string' ? n : ''; }
  const code = (id) => { if (!isOwn(id)) return ''; const t = id[4] === '=' ? id.slice(5) : rowOf(id).slice(0, OWN.LEN); return own('own:=' + t) ? t : ''; };
  function own(id) {
    if (!isOwn(id)) return null;
    if (id[4] !== '=') { const t = rowOf(id).slice(0, OWN.LEN); return t ? own('own:=' + t) : null; }
    let x = seen.get(id);
    if (x === undefined) {
      x = OWN.unpack(id.slice(5));
      if (x) x.id = id;
      if (seen.size > 60) seen.delete(seen.keys().next().value);
      seen.set(id, x);
    }
    return x;
  }
  const mine = () => ownList().map((t, i) => 'own:' + (i + 1)).filter((id) => own(id));

  // ================ the rules ================
  const info = (id) => BY[id] || own(id);
  const YOURS = { es: 'La tuya', en: 'Yours', pt: 'A sua' };
  const name = (id, lang) => { if (isOwn(id)) return own(id) ? rowOf(id).slice(OWN.LEN).trim() || YOURS[lang] || YOURS.en : ''; const x = BY[id]; if (!x) return ''; if (lang === 'pt') return x.pt; return lang === 'es' ? x.es : x.en; };
  const shown = (id) => !!BY[id] && (!ART.length || !ONLY_ART || ART.includes(id));
  // inside «Ciudad» (an iframe) the game is the parent page
  function game() { try { return root.parent && root.parent.TzCity ? root.parent : root; } catch (e) { return root; } }   // a portal's page around ours cannot be read
  function conf() { const C = game().TzCity; return C && C.cfg ? { ...PRICES, ...C.cfg('city.street.facades', PRICES) } : { ...PRICES }; }
  const weak = () => { const Q = game().GamekitQuality; return !!(Q && Q.body && Q.body() === 'light'); };
  const on = () => !!root.document && conf().on !== false && !weak();
  const pale = () => !!root.document && conf().on !== false && weak();   // a light phone: only the colours of the façades (street.js tones)
  const levelOf = (id) => { const n = WON.findIndex((x) => x.id === id); return n < 0 ? 0 : FROM + n * (Math.trunc(Number(conf().every)) || 8); };
  // the façade that the level n gives, or null
  const wonBy = (n) => { const x = WON.find((y) => levelOf(y.id) === n); return x && shown(x.id) ? x : null; };
  // the last Aventura level won
  function reached() {
    const P = (game().Teselo || {}).P, D = (P && P.data) || {};
    return Math.max((Number((D.progress || {}).unlocked) || 1) - 1, D.street ? Number(D.street.l) || 0 : 0);
  }
  // the country of a city; a town's (g123): the player's own
  function landOf(c) {
    const S = game().TzStreet, all = S && S.rules ? S.rules.CITIES : {}, cc = Object.keys(all).find((x) => all[x].split(' ').includes(c));
    return cc || (S && S.country && /^[gh]\d/.test(String(c)) ? S.country() : '');
  }
  // façades given by a full card of videos (gamekit meta/stamps.js keeps them)
  function given() {
    const P = (game().Teselo || {}).P, s = P && P.data && P.data.stamps;
    return s && Array.isArray(s.f) ? s.f : [];
  }
  // «Toda la calle» (street_all) bought: every façade of the list that is painted, for no coins
  const every = () => { const P = (game().Teselo || {}).P; return !!(P && P.eco && P.eco.street); };
  // the next one such a card gives: the nearest of those won by levels that the player does not have, or null
  const nextGift = () => (on() ? WON.find((x) => shown(x.id) && !owned(x.id)) || null : null);
  function owned(id, e) {
    if (isOwn(id)) return id[4] !== '=' && !!own(id);
    const x = BY[id];
    if (!x || !shown(id)) return false;
    if (x.k === 'free' || every() || given().includes(id)) return true;
    return x.k === 'level' ? reached() >= levelOf(id) : !!e && landOf(e.c) === x.k;
  }
  const hash = (n) => { let h = Math.imul((n | 0) + 0x9e37, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; };
  function def(c, n, cc) {
    const l = (CITY_FACE[c] || LAND_FACE[cc || landOf(c)] || FREE).filter(shown), use = l.length ? l : FREE;
    return use[hash(n) % use.length];
  }
  // e.f = { house: façade }, e.fb = { house: [façades paid for that house] }
  const base = (e, i) => def((e && e.c) || '', ((e && Number(e.b)) || 0) * 17 + Number(i));
  const of = (e, i) => { const id = e && e.f && e.f[i]; return id && info(id) ? id : base(e, i); };
  const boughtAt = (e, i) => ((e && e.fb) || {})[i] || [];
  const paid = (e) => Object.values((e && e.fb) || {}).reduce((n, l) => n + l.length, 0);
  const has = (e, i, id) => isOwn(id) || of(e, i) === id || base(e, i) === id || boughtAt(e, i).includes(id);
  function step(n) { return n ? Math.max(0, Math.round(Number(conf()['p' + Math.min(4, n)]) || 0)) : 0; }
  const price = (e, i, id) => (every() || has(e, i, id) ? 0 : step(paid(e)));
  // the whole block of n houses: the sum of those that still need it, less a fifth
  function all(e, n, id) {
    let sum = 0, k = paid(e);
    if (every()) return 0;
    for (let i = 0; i < n; i++) if (!has(e, i, id)) { sum += step(k); k++; }
    return Math.round(sum * (Number(conf().block) || 1) / 10) * 10;
  }
  // written down: the house i of e wears id from now on (paid for that house only when it was: not with every façade bought)
  function put(e, i, id) {
    if (!every() && !has(e, i, id)) { e.fb = { ...e.fb }; e.fb[i] = [...boughtAt(e, i), id]; }
    e.f = { ...e.f, [i]: id };
  }

  const RULES = { OWN, isOwn, own, code, mine, LIST, PRICES, CITY_FACE, LAND_FACE, FROM, info, name, shown, on, every, owned, price, all, put, has, paid, of, def, levelOf, wonBy, nextGift, reached, landOf, conf };
  if (typeof module !== 'undefined' && module.exports) { module.exports = RULES; return; }

  // ================ the stand-ins, drawn here ================
  const S = 512, CW = S / 3, FH = 256, GH = 128;
  const doc = root.document;
  const canvas = (w, h) => { const c = doc.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  const rgb = (h) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  const hex = (l) => '#' + l.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return hex(p.map((v, i) => v + (q[i] - v) * t)); };
  const light = (c, t) => mix(c, '#ffffff', t), dark = (c, t) => mix(c, '#3a2030', t);
  const rnd = (n) => hash(n) / 4294967296;
  const box = (t, x, y, w, h, c) => { t.fillStyle = c; t.fillRect(x, y, w, h); };
  const dot = (t, x, y, r, c) => { t.fillStyle = c; t.beginPath(); t.arc(x, y, r, 0, 7); t.fill(); };
  function poly(t, l, c) { t.fillStyle = c; t.beginPath(); l.forEach((q, i) => { if (i) t.lineTo(q[0], q[1]); else t.moveTo(q[0], q[1]); }); t.closePath(); t.fill(); }
  const SH = 'rgba(58,32,48,';   // every shadow: a warm violet brown, never black

  // ---------------- the wall's skin: its periods divide 512 ----------------
  const TEX = {
    plaster(t, h) {
      for (let i = 0; i < 26; i++) {   // soft patches, that go on over the edges
        const x = rnd(i) * S, y = rnd(i + 90) * h, r = 34 + rnd(i + 40) * 60;
        for (const ox of [-S, 0, S]) for (const oy of [-h, 0, h]) {
          const X = x + ox, Y = y + oy;
          if (X + r < 0 || X - r > S || Y + r < 0 || Y - r > h) continue;
          const a = t.createRadialGradient(X, Y, 0, X, Y, r), c = i % 2 ? 'rgba(255,255,255,' : SH;
          a.addColorStop(0, c + (i % 2 ? '.2)' : '.06)')); a.addColorStop(1, c + '0)');
          t.fillStyle = a; t.fillRect(X - r, Y - r, r * 2, r * 2);
        }
      }
    },
    brick(t, h, c, s) {
      const R = 16, L = 32;
      box(t, 0, 0, S, h, mix(c, '#f3dcc0', 0.38));
      for (let r = 0; r < h / R; r++) for (let i = -1; i < S / L; i++) {
        const v = rnd(r * 31 + ((i + 16) % 16)), x = i * L + (r % 2 ? L / 2 : 0);
        let col = c;
        if (v < 0.3) col = dark(c, 0.1); else if (v > 0.78) col = light(c, 0.13);
        box(t, x + 1, r * R + 1, L - 2.5, R - 2.5, col);
        box(t, x + 1, r * R + 1, L - 2.5, 2.5, 'rgba(255,240,220,.2)');
      }
      if (!s.diaper) return;           // Madrid: a pattern of pale bricks in the pier between two windows
      for (let q = 0; q < h / FH; q++) for (let p = 0; p < 4; p++) for (const [x, y] of [[0, -3], [-1, -2], [1, -2], [-2, -1], [2, -1], [-1, 0], [1, 0], [0, 1], [0, -1]]) box(t, p * CW + x * 9 - 5, q * FH + 128 + y * 16 + 1, 10, 13, s.diaper);
    },
    stone(t, h, c) {
      const R = 64, L = 128;
      for (let r = 0; r < h / R; r++) for (let i = -1; i < S / L; i++) {
        const x = i * L + (r % 2 ? L / 2 : 0), y = r * R, v = rnd(r * 9 + ((i + 4) % 4) + 7);
        box(t, x, y, L, R, v < 0.4 ? dark(c, 0.045) : light(c, v * 0.14));
        box(t, x, y, L, 3, 'rgba(255,255,255,.34)'); box(t, x, y + R - 4, L, 4, SH + '.14)'); box(t, x + L - 3, y, 3, R, SH + '.12)');
      }
    },
    tiles(t, h, c, s) {
      const n = CW / 4, m = n / 2;     // four tiles to a window's cell
      for (let r = 0; r < h / n - 0.01; r++) for (let i = 0; i < 12; i++) {
        const x = i * n, y = r * n;
        t.save(); t.beginPath(); t.rect(x, y, n, n); t.clip();
        box(t, x, y, n, n, (i + r) % 2 ? light(c, 0.35) : c);
        t.strokeStyle = s.ink; t.lineWidth = 4.4;
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { t.beginPath(); t.arc(x + a * n, y + b * n, n * 0.33, 0, 7); t.stroke(); }
        poly(t, [[x + m, y + 9], [x + n - 9, y + m], [x + m, y + n - 9], [x + 9, y + m]], s.ink);
        dot(t, x + m, y + m, 4.6, '#ffd35a');
        t.strokeStyle = SH + '.15)'; t.lineWidth = 2; t.strokeRect(x, y, n, n);
        t.restore();
      }
    },
    talavera(t, h, c) {                // Puebla: red brick with small blue and white tiles between
      TEX.brick(t, h, c, {});
      const n = CW / 3;
      for (let r = 0; r < h / 64; r++) for (let i = -1; i < 10; i++) {
        t.save(); t.translate((i + (r % 2 ? 1 : 0.5)) * n, r * 64 + 32); t.rotate(Math.PI / 4);
        box(t, -11, -11, 22, 22, '#f8fbff'); box(t, -7, -7, 14, 14, '#2f6fc0'); box(t, -3, -3, 6, 6, '#ffd35a');
        t.restore();
      }
    },
    graffito(t, h, c) {                // Barcelona: garlands scratched in the upper of two tones of plaster
      TEX.plaster(t, h);
      const ink = light(c, 0.42);
      for (let q = 0; q < h / FH; q++) for (let p = 0; p < 4; p++) {
        const x = p * CW, y = q * FH;
        t.strokeStyle = ink; t.lineWidth = 5; t.lineCap = 'round';
        t.beginPath(); t.moveTo(x, y + 60); t.lineTo(x, y + 216); t.stroke();
        for (let i = 0; i < 4; i++) for (const d of [-1, 1]) { const a = d * Math.PI / 2; t.beginPath(); t.arc(x + d * 13, y + 84 + i * 36, 12, a, a + Math.PI); t.stroke(); }
        dot(t, x, y + 48, 9, ink);
      }
    },
    metal(t, h, c) {
      for (let x = 0; x < S; x += 16) { box(t, x, 0, 6, h, light(c, 0.2)); box(t, x + 10, 0, 6, h, dark(c, 0.2)); }
      for (let y = 0; y < h; y += 128) { box(t, 0, y, S, 3, SH + '.3)'); box(t, 0, y + 3, S, 2, 'rgba(255,255,255,.3)'); }
    },
    timber(t, h, c, s) {
      TEX.plaster(t, h);
      const beam = (x, y, a, b) => { box(t, x + 2, y + 4, a, b, SH + '.22)'); box(t, x, y, a, b, s.beam); box(t, x, y, a, 3, light(s.beam, 0.24)); };
      for (let y = 0; y < h; y += FH) {
        for (let p = 0; p < 4; p++) {
          beam(p * CW - 9, y, 18, FH);
          for (const d of [-1, 1]) { t.save(); t.translate(p * CW + d * 8, y + 236); t.rotate(d * 0.6); box(t, -6, -62, 12, 66, s.beam); t.restore(); }
        }
        beam(-4, y + 24, S + 8, 13); beam(-4, y + FH - 26, S + 8, 20);
      }
    },
    deco(t, h, c, s) {
      TEX.plaster(t, h);
      for (let y = 0; y < h; y += FH) for (let i = 0; i < 3; i++) { box(t, 0, y + 200 + i * 14, S, 6, i === 1 ? s.brow : s.stripe); box(t, 0, y + 206 + i * 14, S, 2, SH + '.14)'); }
    }
  };

  // ---------------- a window, in its cell ----------------
  function shape(t, x, y, w, h, arch) {
    t.beginPath(); t.moveTo(x, y + h);
    if (arch === 'round' || arch === 'fan') { t.lineTo(x, y + w / 2); t.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); } else if (arch === 'point') { t.lineTo(x, y + w * 0.62); t.quadraticCurveTo(x + w * 0.06, y + w * 0.2, x + w / 2, y - 6); t.quadraticCurveTo(x + w * 0.94, y + w * 0.2, x + w, y + w * 0.62); } else if (arch === 'flat') { t.lineTo(x, y + 12); t.quadraticCurveTo(x + w / 2, y - 10, x + w, y + 12); } else { t.lineTo(x, y); t.lineTo(x + w, y); }
    t.lineTo(x + w, y + h); t.closePath();
  }
  // glass: the sky above, the room below, a curtain in some
  function pane(t, x, y, w, h, n, lit) {
    const g = t.createLinearGradient(0, y, 0, y + h), c = lit ? ['#fff0b4', '#ffd878', '#ffbd55'] : ['#b6e0ee', '#6ea9c6', '#456f94'];
    c.forEach((q, i) => g.addColorStop(i / 2, q));
    t.fillStyle = g; t.fillRect(x, y - 8, w, h + 8);
    if (n % 3 !== 1) {
      t.fillStyle = lit ? 'rgba(255,250,226,.75)' : 'rgba(255,250,238,.62)';
      for (const d of [0, 1]) { const a = x + d * w, k = d ? -1 : 1; t.beginPath(); t.moveTo(a, y - 8); t.lineTo(a + k * w * 0.44, y - 8); t.quadraticCurveTo(a + k * w * 0.36, y + h * 0.5, a + k * w * 0.14, y + h * 0.72); t.lineTo(a, y + h * 0.8); t.closePath(); t.fill(); }
    }
    if (!lit) poly(t, [[x + w * 0.1, y + h * 0.55], [x + w * 0.62, y], [x + w * 0.88, y], [x + w * 0.1, y + h * 0.82]], 'rgba(255,255,255,.34)');
  }
  function crossbars(s, w, h) { if (s.grid) return [0.25, 0.5, 0.75]; return [s.arch && s.arch !== 'flat' ? w * 0.52 / h : 0.3]; }
  function bars(t, s, x, y, w, h) {
    const f = s.frame;
    t.strokeStyle = f; t.lineWidth = 9; shape(t, x + 3, y + 3, w - 6, h - 3, s.arch); t.stroke();
    box(t, x + w / 2 - 4, y, 8, h, f); box(t, x + w / 2 + 4, y, 2, h, SH + '.2)');
    for (const u of crossbars(s, w, h)) { box(t, x, y + h * u - 3.5, w, 7, f); box(t, x, y + h * u + 3.5, w, 2, SH + '.2)'); }
    if (s.arch === 'fan') {            // Havana: the coloured glass of a half round window
      const c = ['#ef5b4c', '#ffc93a', '#2f8fd0', '#46b06a'], m = x + w / 2, k = y + w / 2;
      for (let i = 0; i < 4; i++) { t.fillStyle = c[i]; t.beginPath(); t.moveTo(m, k); t.arc(m, k, w / 2 - 7, Math.PI * (1 + i / 4) + 0.05, Math.PI * (1 + (i + 1) / 4) - 0.05); t.closePath(); t.fill(); }
    }
    if (s.wide) for (const u of [0.25, 0.75]) box(t, x + w * u - 3, y, 6, h, f);
  }
  function shutters(t, c, x, y, w, h) {
    const k = 31;
    for (const a of [x - k - 7, x + w + 7]) {
      box(t, a + 4, y + 6, k, h, SH + '.22)'); box(t, a, y, k, h, c);
      for (let i = 0; i < Math.floor((h - 12) / 9); i++) { box(t, a + 5, y + 7 + i * 9, k - 10, 5, dark(c, 0.2)); box(t, a + 5, y + 7 + i * 9, k - 10, 1.6, light(c, 0.3)); }
      box(t, a, y, 3, h, light(c, 0.34)); box(t, a, y + h / 2 - 4, k, 8, c);
    }
  }
  function leaves(t, x, y, r, n, cols) {
    const at = (k, d) => { const a = rnd(k + Math.round(x)) * 6.3, l = Math.sqrt(rnd(k * 7 + Math.round(y))) * r * d; return [x + Math.cos(a) * l, y + Math.sin(a) * l * 0.7]; };
    for (let i = 0; i < n; i++) dot(t, ...at(n + i * 3, 1), r * 0.34, ['#4f9f4a', '#3f8840', '#69b858'][i % 3]);
    if (cols) for (let i = 0; i < Math.ceil(n * 0.6); i++) dot(t, ...at(n * 5 + i, 1.05), r * 0.2, cols[i % cols.length]);
  }
  const FLOWERS = ['#e8443f', '#ff7fa8', '#ffd24a'], VINE = ['#e0367f', '#ff6fae'];
  function pots(t, x, y, w, n) {
    for (let i = 0; i < n; i++) {
      const a = x + w * (i + 0.5) / n;
      poly(t, [[a - 11, y - 18], [a + 11, y - 18], [a + 8, y], [a - 8, y]], '#c4623c'); box(t, a - 13, y - 21, 26, 6, '#dc7c50');
      leaves(t, a, y - 29, 15, 11, FLOWERS);
    }
  }
  const RAIL = {
    stone(t, s, a, k, y) {
      const n = Math.floor(k / 17);
      for (let i = 0; i < n; i++) { const c = a + (i + 0.5) * k / n; t.fillStyle = dark(s.sur, 0.12); t.beginPath(); t.ellipse(c, y - 20, 5.5, 14, 0, 0, 7); t.fill(); box(t, c - 3.4, y - 46, 6.8, 42, s.sur); }
      box(t, a - 3, y - 56, k + 6, 12, s.sur); box(t, a - 3, y - 56, k + 6, 4, '#ffffff');
    },
    wood(t, s, a, k, y, h) {
      const c = '#7a4526', n = 9, up = y - h * 1.02;
      box(t, a, y - 52, k, 52, SH + '.2)');
      for (let i = 0; i <= n; i++) { box(t, a + i * (k - 7) / n, y - 52, 7, 52, c); box(t, a + i * (k - 7) / n, y - 52, 2, 52, light(c, 0.24)); }
      for (const q of [a, a + k - 9]) { box(t, q, up, 9, h, c); box(t, q, up, 3, h, light(c, 0.24)); }
      box(t, a - 4, y - 60, k + 8, 11, light(c, 0.1)); box(t, a - 8, up - 10, k + 16, 13, '#b9583a'); box(t, a - 8, up - 10, k + 16, 4, '#dc8055');
    },
    iron(t, s, a, k, y) {
      const c = '#3a3140', n = Math.round(k / 10), top = y - 60;
      for (let i = 0; i < n; i++) box(t, a + i * k / n, top, 3.6, 60, c);
      box(t, a + k - 3.6, top, 3.6, 60, c);
      t.strokeStyle = c; t.lineWidth = 3;
      for (let i = 0; i < Math.floor(n / 2); i++) { t.beginPath(); t.arc(a + (i * 2 + 1) * k / n + 2, top + 19, 6.5, 0, 7); t.stroke(); }
      box(t, a - 1, top - 3, k + 2, 6, c); box(t, a, top - 3, k, 2, '#8a7f96');
    }
  };
  function balcony(t, s, x, y, w, h, X0) {   // y: the foot of its window
    const long = s.bal === 'long', a = long ? X0 : x - 24, k = long ? CW : w + 48, e = long ? 0 : 5;
    box(t, a, y + 12, k, 15, SH + '.24)');
    (RAIL[s.bal] || RAIL.iron)(t, s, a, k, y, h);
    box(t, a - e, y, k + e * 2, 12, s.sur); box(t, a - e, y, k + e * 2, 4, '#ffffff');
    if (s.vine) { leaves(t, a + 20, y - 50, 24, 20, VINE); leaves(t, a + k - 26, y - 30, 20, 16, VINE); }
  }
  function awning(t, c, x, y, w) {
    const a = x - 16, k = w + 32, n = 7, h = 44;
    box(t, a, y + h, k, 18, SH + '.24)');
    for (let i = 0; i < n; i++) {
      const p = a + 9 + i * (k - 18) / n, q = a + 9 + (i + 1) * (k - 18) / n, u = a + i * k / n, v = a + (i + 1) * k / n;
      t.fillStyle = c[i % 2]; t.beginPath(); t.moveTo(p, y - 12); t.lineTo(q, y - 12); t.lineTo(v, y + h); t.quadraticCurveTo((u + v) / 2, y + h + 15, u, y + h); t.closePath(); t.fill();
    }
    poly(t, [[a + 9, y - 12], [a + k - 9, y - 12], [a + k - 6, y + 4], [a + 6, y + 4]], 'rgba(255,255,255,.3)');
  }
  function garland(t, x, y, w) {
    for (let i = -3; i <= 3; i++) { const a = x + w / 2 + i * w * 0.2, b = y - 12 + i * i * 4; leaves(t, a, b, 11, 6); dot(t, a, b, 6.4, i % 2 ? '#ff8fa8' : '#ffc64a'); dot(t, a, b, 2.6, '#fff6dc'); }
  }
  function grille(t, x, y, w, h) {
    for (let i = 1; i < 5; i++) box(t, x + w * i / 5 - 2, y + 4, 4, h - 6, '#4a3a3c');
    for (const u of [0.34, 0.68]) box(t, x - 3, y + h * u, w + 6, 4, '#4a3a3c');
  }
  // what stands before a window
  function before(t, s, x, y, w, h, n, X0) {
    if (s.grille) grille(t, x, y, w, h);
    if (s.bal) balcony(t, s, x, y + h, w, h, X0);
    if (s.pots) pots(t, x - 10, y + h, w + 20, s.pots);
    if (s.awn && (s.id !== 'barcelona' || n % 2)) awning(t, s.awn, x, y, w);
  }
  function surround(t, s, x, y, w, h) {
    const e = 11, l = x - e, k = w + e * 2;
    t.save(); t.translate(5, 8); shape(t, l, y - e, k, h + e, s.arch); t.fillStyle = SH + '.2)'; t.fill(); t.restore();
    shape(t, l, y - e, k, h + e, s.arch); t.fillStyle = s.sur; t.fill();
    t.strokeStyle = 'rgba(255,255,255,.55)'; t.lineWidth = 3; t.stroke();
    if (!s.arch) { box(t, l - 7, y - e - 9, k + 14, 13, light(s.sur, 0.25)); box(t, l - 7, y - e + 4, k + 14, 5, SH + '.2)'); }
    if (s.key) poly(t, [[x + w / 2 - 13, y - e - 14], [x + w / 2 + 13, y - e - 14], [x + w / 2 + 8, y + 5], [x + w / 2 - 8, y + 5]], light(s.sur, 0.3));
  }
  // one opening at x, y (w x h): the hole, its glass, its frame, what stands before it. mask: only the light of its glass
  function opening(t, s, x, y, w, h, n, X0, mask) {
    const cut = s.arch && s.arch !== 'flat' ? w / 2 : 0;
    if (!mask) { surround(t, s, x, y, w, h); if (s.shut) shutters(t, s.shut, x, y + cut, w, h - cut); }
    t.save(); shape(t, x, y, w, h, s.arch); t.clip();
    pane(t, x, y, w, h, n, mask); bars(t, s, x, y, w, h);
    if (mask) { before(t, s, x, y, w, h, n, X0); t.restore(); return; }
    box(t, x, y - 8, w, 20, SH + '.3)'); box(t, x, y, 7, h, SH + '.24)');   // the thickness of the wall: the light comes from above left
    t.restore();
    if (s.garland) garland(t, x, y, w);
    if (s.brow) { box(t, x - 26, y - 26, w + 52, 15, s.brow); box(t, x - 26, y - 26, w + 52, 5, light(s.brow, 0.5)); box(t, x - 20, y - 11, w + 40, 9, SH + '.2)'); }
    if (!s.bal) { box(t, x - 15, y + h, w + 30, 12, light(s.sur, 0.2)); box(t, x - 15, y + h, w + 30, 4, '#ffffff'); box(t, x - 11, y + h + 12, w + 22, 9, SH + '.2)'); }
    before(t, s, x, y, w, h, n, X0);
  }
  // Bilbao: a bay of white wood and glass that comes out of the wall
  function bay(t, s, x, y, w, h, n, mask) {
    const H = (h - 44) / 3 - 7, k = (w - 34) / 3, glass = (a, b, c) => {
      for (let r = 0; r < 3; r++) { const Y = y + 14 + r * (H + 7); t.save(); t.beginPath(); t.rect(a, Y, b, H); t.clip(); pane(t, a, Y, b, H, c + (r ? 3 : 0) + 1, mask); if (!mask) box(t, a, Y, b, 5, SH + '.2)'); t.restore(); }
    };
    if (!mask) {
      box(t, x + 8, y + 10, w + 4, h, SH + '.26)');
      box(t, x, y, w, h, s.bay); box(t, x + w - 20, y, 20, h, dark(s.bay, 0.12));
      box(t, x - 7, y - 6, w + 14, 13, '#ffffff'); box(t, x - 7, y + 7, w + 14, 5, SH + '.18)');
      box(t, x + 7, y + h - 22, w - 32, 13, dark(s.bay, 0.07)); box(t, x - 5, y + h, w + 10, 8, light(s.wall[0], 0.4)); box(t, x - 3, y + h + 8, w + 6, 8, SH + '.22)');
    }
    for (let i = 0; i < 3; i++) glass(x + 7 + i * (k + 3), k, n + i);
    glass(x + w - 17, 13, n);
  }
  function office(t, x, y, n, c, mask) {
    const w = CW / 2, h = 112;
    for (let i = 0; i < 2; i++) for (let r = 0; r < 2; r++) {
      const a = x + i * w, b = y + r * h, l = rnd(n * 13 + i * 5 + r * 3);
      if (mask) { box(t, a + 8, b + 8, w - 9, h - 9, l > 0.35 ? '#ffe39a' : '#ffd070'); continue; }
      const g = t.createLinearGradient(a, b, a + w, b + h); g.addColorStop(0, light(c, 0.62)); g.addColorStop(0.5, light(c, l * 0.2)); g.addColorStop(1, dark(c, 0.22));
      t.fillStyle = g; t.fillRect(a, b, w, h);
      poly(t, [[a + w * 0.1, b + h], [a + w * 0.7, b], [a + w, b], [a + w * 0.4, b + h]], 'rgba(255,255,255,.26)');
      box(t, a, b, 5, h, '#eef4f6'); box(t, a + 5, b, 3, h, SH + '.2)'); box(t, a, b, w, 5, '#eef4f6'); box(t, a, b + 5, w, 3, SH + '.2)');
    }
    if (!mask) { box(t, x, y + 224, CW + 1, 32, light(c, 0.72)); box(t, x, y + 224, CW + 1, 5, '#ffffff'); box(t, x, y + 250, CW + 1, 6, SH + '.24)'); }
  }
  // A Coruña: a whole front of small panes in white wood
  function gallery(t, x, y, n, mask) {
    const w = CW / 3;
    for (let i = 0; i < 3; i++) {
      const a = x + i * w;
      for (let r = 0; r < 4; r++) {
        const b = y + 12 + r * 46;
        t.save(); shape(t, a + 6, b, w - 12, 39, r ? '' : 'flat'); t.clip();
        pane(t, a + 6, b, w - 12, 39, n * 3 + i + (r > 1 ? 1 : 0), mask); if (!mask) box(t, a + 6, b - 8, w - 12, 13, SH + '.2)');
        t.restore();
      }
      if (mask) continue;
      box(t, a + w - 3, y, 3, 196, SH + '.14)');
      box(t, a + 8, y + 200, w - 16, 32, '#e6edf0'); box(t, a + 8, y + 200, w - 16, 4, SH + '.16)');
    }
    if (!mask) { box(t, x, y + 238, CW + 1, 12, '#ffffff'); box(t, x, y + 250, CW + 1, 6, SH + '.22)'); }
  }
  function storey(t, s, y) {           // what runs along a floor, under its windows
    if (s.band) { box(t, 0, y + 238, S, 16, s.band); box(t, 0, y + 238, S, 4, 'rgba(255,255,255,.6)'); box(t, 0, y + 252, S, 4, SH + '.24)'); box(t, 0, y, S, 7, SH + '.13)'); }
    if (s.pil) for (let i = 0; i < 4; i++) { const x = i * CW; box(t, x - 8, y, 16, 238, s.pil); box(t, x - 8, y, 4, 238, 'rgba(255,255,255,.55)'); box(t, x + 8, y, 5, 238, SH + '.18)'); box(t, x - 12, y + 6, 24, 12, s.pil); }
  }
  function cell(t, s, i, r, mask) {
    const n = r * 3 + i, x = i * CW, y = r * FH;
    if (s.tex === 'glass') { office(t, x, y, n, s.wall[0], mask); return; }
    if (s.tex === 'gallery') { gallery(t, x, y, n, mask); return; }
    if (s.bay && i !== 1) { bay(t, s, x + (CW - s.win[0]) / 2, y + 26, s.win[0], s.win[1], n, mask); return; }
    const [w, h] = s.bay ? [68, 160] : s.win, o = s.bay ? { ...s, bal: 'iron' } : s;
    opening(t, o, x + (CW - w) / 2, y + (o.bal ? 222 - h : 128 - h / 2), w, h, n, x, mask);
  }
  // three windows by two floors, or only their light
  function drawTile(s, mask) {
    const c = canvas(S, S), t = c.getContext('2d');
    if (!t) return c;
    if (!mask) { box(t, 0, 0, S, S, s.wall[0]); if (TEX[s.tex]) TEX[s.tex](t, S, s.wall[0], s); }
    for (let r = 0; r < 2; r++) {
      if (!mask) storey(t, s, r * FH);
      for (let i = 0; i < 3; i++) cell(t, s, i, r, mask);
    }
    return c;
  }
  function door(t, X, y, w, h, wood) {
    box(t, X, y - 8, w, h + 8, wood);
    for (const a of [0, 1]) { const q = X + 5 + a * (w / 2 - 1), k = w / 2 - 9; for (const [b, l] of [[30, 26], [62, 30]]) { box(t, q, y + b, k, l, dark(wood, 0.22)); box(t, q, y + b - 2, k, 2, light(wood, 0.3)); } }
    box(t, X, y - 8, w, 28, '#8fc4d8'); box(t, X, y + 19, w, 5, light(wood, 0.2)); box(t, X + w / 2 - 1.5, y + 22, 3, h, SH + '.4)');
    dot(t, X + w / 2 + 7, y + 60, 3.4, '#ffd24a');
  }
  function woodOf(s) { if (s.shut) return s.shut === '#ffffff' ? '#2f8f9a' : s.shut; return ['#ffffff', '#fffaf0', '#fff8ea', '#fff4dc'].includes(s.frame) || !s.frame ? '#7a4a2e' : s.frame; }
  function stoneOf(s) { if (s.tex === 'glass') return '#dfe8ec'; return s.tex === 'gallery' ? '#d9cfc0' : mix(s.wall[0], s.band || '#f3e2c4', 0.5); }
  // the ground floor: a door between two windows, on a plinth
  function drawStrip(s) {
    const c = canvas(S, GH), t = c.getContext('2d'), glassy = s.tex === 'glass', stone = stoneOf(s), arch = s.arch ? 'flat' : '', D = 62, f = s.frame || '#ffffff';
    if (!t) return c;
    box(t, 0, 0, S, GH, stone); TEX.stone(t, GH, stone);
    for (let i = 0; i < 3; i++) {
      const isDoor = i === 1 && !glassy, w = glassy ? 140 : isDoor ? D : 84, X = i * CW + (CW - w) / 2, y = 24, h = isDoor || glassy ? GH - y : 72, e = 8;
      box(t, X - e + 4, y - e + 6, w + e * 2, h + e, SH + '.2)');
      box(t, X - e, y - e, w + e * 2, h + e, s.sur || '#ffffff'); box(t, X - e, y - e, w + e * 2, 3, '#ffffff');
      t.save(); shape(t, X, y, w, h, arch); t.clip();
      if (isDoor) door(t, X, y, w, h, woodOf(s));
      else {
        pane(t, X, y, w, h, i + 1, false); box(t, X + w / 2 - 3, y - 8, 6, h + 8, f);
        if (glassy) for (const u of [0.25, 0.75]) box(t, X + w * u - 2, y, 4, h, f); else box(t, X, y + 24, w, 5, f);
      }
      box(t, X, y - 8, w, 18, SH + '.26)'); box(t, X, y, 5, h, SH + '.2)');
      t.restore();
      if (!isDoor && !glassy) { box(t, X - 11, y + h, w + 22, 8, light(stone, 0.4)); if (s.pots) pots(t, X, y + h, w, 2); }
    }
    box(t, 0, 0, S, 7, light(stone, 0.55)); box(t, 0, 7, S, 5, SH + '.2)');
    if (glassy) { box(t, 0, GH - 8, S, 8, dark(stone, 0.2)); return c; }
    const mid = (S - D) / 2;
    for (const x of [0, mid + D]) { box(t, x, GH - 18, mid, 18, dark(stone, 0.2)); box(t, x, GH - 18, mid, 3, light(stone, 0.2)); }
    box(t, mid, GH - 7, D, 7, light(stone, 0.4));
    return c;
  }

  // ================ the player's own, drawn (nobody has painted it): the light, the dark line and the soft shades of the painted ones ================
  const INK = '#4a2f2c';
  function plank(t, x, y, w, h, c, o) {    // a piece with volume: a light upper edge, a dark lower one, a fine dark line round it
    const q = o || {}, g = t.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, light(c, 0.26)); g.addColorStop(0.35, c); g.addColorStop(1, dark(c, 0.14));
    t.beginPath(); if (t.roundRect) t.roundRect(x, y, w, h, Math.min(q.r === undefined ? 3 : q.r, w / 2, h / 2)); else t.rect(x, y, w, h);
    t.fillStyle = g; t.fill();
    if (q.line !== 0) { t.strokeStyle = mix(c, INK, 0.72); t.lineWidth = q.line || 1.8; t.stroke(); }
    if (h > 7 && w > 7) { t.fillStyle = 'rgba(255,255,255,.4)'; t.fillRect(x + 2.4, y + 1.6, w - 4.8, 1.6); }
  }
  const shade = (t, x, y, w, h, k) => { const g = t.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, SH + (k || 0.3) + ')'); g.addColorStop(1, SH + '0)'); t.fillStyle = g; t.fillRect(x, y, w, h); };
  const SKIN = {
    plaster(t, w, h, c) {
      for (let i = 0; i < 18; i++) { const x = rnd(i) * w, y = rnd(i + 90) * h, r = 30 + rnd(i + 40) * 70; for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { if (x + ox + r < 0 || x + ox - r > w || y + oy + r < 0 || y + oy - r > h) continue; const a = t.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r), k = i % 2 ? 'rgba(255,255,255,' : SH; a.addColorStop(0, k + (i % 2 ? '.16)' : '.05)')); a.addColorStop(1, k + '0)'); t.fillStyle = a; t.fillRect(x + ox - r, y + oy - r, r * 2, r * 2); } }
      t.strokeStyle = mix(c, INK, 0.2); t.lineWidth = 1.4; t.lineCap = 'round';
      for (let i = 0; i < w * h / 26000; i++) { const x = 20 + rnd(i + 7) * (w - 50), y = 14 + rnd(i + 31) * (h - 30), l = 7 + rnd(i + 3) * 12; t.beginPath(); t.moveTo(x, y); t.lineTo(x + l, y); t.moveTo(x + l * 0.4, y + 5); t.lineTo(x + l * 1.3, y + 5); t.stroke(); }
    },
    brick(t, w, h, c) {
      const R = 16, L = w / Math.max(1, Math.round(w / 40)), n = Math.round(w / L);
      box(t, 0, 0, w, h, mix(c, '#f6e2c8', 0.34));
      for (let y = 0; y < h / R; y++) for (let i = -1; i < n; i++) { const v = rnd(y * 31 + ((i + n) % n) * 7), x = i * L + (y % 2 ? L / 2 : 0), col = v < 0.24 ? dark(c, 0.09) : v > 0.8 ? light(c, 0.12) : c; box(t, x + 1, y * R + 1, L - 2, R - 2, col); box(t, x + 1, y * R + 1, L - 2, 2.4, light(col, 0.2)); box(t, x + 1, y * R + R - 3, L - 2, 2, dark(col, 0.13)); }
    },
    stone(t, w, h, c) {
      const R = h / Math.max(1, Math.round(h / 43)), n = Math.max(1, Math.round(w / 86)), L = w / n;
      box(t, 0, 0, w, h, dark(c, 0.2));
      for (let y = 0; y * R < h - 1; y++) for (let i = -1; i < n; i++) { const v = rnd(y * 9 + ((i + n) % n) * 5 + 7), x = i * L + (y % 2 ? L * (0.4 + rnd(y) * 0.2) : 0), col = v < 0.35 ? dark(c, 0.06) : light(c, v * 0.18), g = t.createLinearGradient(0, y * R, 0, y * R + R); g.addColorStop(0, light(col, 0.18)); g.addColorStop(0.3, col); g.addColorStop(1, dark(col, 0.07)); t.fillStyle = g; t.beginPath(); if (t.roundRect) t.roundRect(x + 1.2, y * R + 1.2, L - 2.4, R - 2.4, 4); else t.rect(x + 1.2, y * R + 1.2, L - 2.4, R - 2.4); t.fill(); }
    },
    tiles(t, w, h, c, s) {
      const n = w / Math.max(3, Math.round(w / 43)), m = n / 2, rows = Math.max(1, Math.round(h / n)), q = h / rows;
      for (let y = 0; y < rows; y++) for (let x = 0; x * n < w - 1; x++) { const X = x * n, Y = y * q; t.save(); t.beginPath(); t.rect(X, Y, n, q); t.clip(); box(t, X, Y, n, q, c); t.strokeStyle = s.ink; t.lineWidth = 3.6; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { t.beginPath(); t.arc(X + a * n, Y + b * q, n * 0.34, 0, 7); t.stroke(); } poly(t, [[X + m, Y + 8], [X + n - 8, Y + q / 2], [X + m, Y + q - 8], [X + 8, Y + q / 2]], s.ink); poly(t, [[X + m, Y + 14], [X + n - 14, Y + q / 2], [X + m, Y + q - 14], [X + 14, Y + q / 2]], light(c, 0.4)); dot(t, X + m, Y + q / 2, 3.6, s.ink); t.strokeStyle = SH + '.16)'; t.lineWidth = 1.6; t.strokeRect(X, Y, n, q); box(t, X, Y, n, 1.6, 'rgba(255,255,255,.5)'); t.restore(); }
    },
    metal(t, w, h, c) { const n = Math.max(1, Math.round(w / 14)), k = w / n; for (let i = 0; i < n; i++) { const g = t.createLinearGradient(i * k, 0, i * k + k, 0); g.addColorStop(0, light(c, 0.24)); g.addColorStop(0.5, c); g.addColorStop(1, dark(c, 0.22)); t.fillStyle = g; t.fillRect(i * k, 0, k + 0.6, h); } },
    boards(t, w, h, c) { const n = Math.max(1, Math.round(h / 17)), k = h / n; for (let i = 0; i < n; i++) { const g = t.createLinearGradient(0, i * k, 0, i * k + k); g.addColorStop(0, light(c, 0.2)); g.addColorStop(0.75, c); g.addColorStop(1, dark(c, 0.26)); t.fillStyle = g; t.fillRect(0, i * k, w, k + 0.6); } },
    glass(t, w, h, c) { SKIN.stone(t, w, h, mix(c, '#e8eef2', 0.6)); }
  };
  // the beams of one storey of a timber house; the windows cover them
  function beams(t, s, x, y, cw, ch) {
    const b = s.beam, one = (X, Y, w, h) => plank(t, X, Y, w, h, b, { r: 1.5, line: 1.4 });
    for (const d of [-1, 1]) { t.save(); t.translate(x + cw / 2 + d * cw * 0.43, y + ch * 0.94); t.rotate(d * 0.36); one(-6, -ch * 0.62, 12, ch * 0.64); t.restore(); }
    for (const u of [0.12, 0.24, 0.38, 0.62, 0.76, 0.88]) one(x + cw * u - 5, y, 10, ch);
    one(x - 7, y, 14, ch); one(x - 2, y + ch * 0.14, cw + 4, 12); one(x - 2, y + ch - 18, cw + 4, 18);
  }
  function glassOwn(t, x, y, w, h, n, lit) {
    const g = t.createLinearGradient(0, y, w * 0.2, y + h), c = lit ? ['#fff4c4', '#ffdc84', '#ffc060'] : ['#d3f0fb', '#8fcdea', '#5a9fc9'];
    c.forEach((q, i) => g.addColorStop(i / 2, q));
    t.fillStyle = g; t.fillRect(x, y - 10, w, h + 10);
    if (n % 3 === 0) { t.fillStyle = lit ? 'rgba(255,250,226,.6)' : 'rgba(255,252,242,.72)'; for (const d of [0, 1]) { const a = x + d * w, k = d ? -1 : 1; t.beginPath(); t.moveTo(a, y - 10); t.lineTo(a + k * w * 0.46, y - 10); t.quadraticCurveTo(a + k * w * 0.36, y + h * 0.5, a + k * w * 0.13, y + h * 0.74); t.lineTo(a, y + h * 0.84); t.closePath(); t.fill(); } }
    if (!lit) { poly(t, [[x + w * 0.04, y + h * 0.6], [x + w * 0.5, y], [x + w * 0.76, y], [x + w * 0.04, y + h * 0.88]], 'rgba(255,255,255,.36)'); poly(t, [[x + w * 0.24, y + h], [x + w * 0.92, y + h * 0.12], [x + w, y + h * 0.12], [x + w * 0.36, y + h]], 'rgba(255,255,255,.22)'); }
  }
  // bars of the frame; hole: it cuts them out of the light
  function sashes(t, s, x, y, w, h, hole) {
    const f = s.frame, e = Math.max(5, Math.min(9, w * 0.085)), bar = (a, b, c, d) => { if (hole) t.fillRect(a, b, c, d); else { box(t, a - 1, b - 1, c + 2, d + 2, mix(f, INK, 0.5)); box(t, a, b, c, d, f); box(t, a, b, Math.min(c, 2), d, light(f, 0.4)); } };
    const up = s.arch === 'round' ? w / 2 : s.arch === 'flat' ? 10 : 0, low = y + up;
    if (s.panes === 'grid') { for (const u of [1 / 3, 2 / 3]) bar(x + w * u - 1.5, y, 3, h); for (let i = 1; i < 4; i++) bar(x, low + (h - up) * i / 4 - 1.5, w, 3); if (up > 12) bar(x, low - 1.5, w, 3); } else {
      if (s.panes === 'two') for (const u of [1 / 3, 2 / 3]) bar(x + w * u - e * 0.4, y, e * 0.8, h);
      if (s.panes === 'cross') bar(x + w / 2 - e * 0.42, y, e * 0.84, h);
      if (s.panes !== 'two') bar(x, up > 12 ? low - e * 0.4 : y + h * (h > w * 1.7 ? 0.26 : 0.36), w, e * 0.8);
    }
    if (hole) { t.lineWidth = e * 2; shape(t, x, y, w, h, s.arch); t.stroke(); return; }
    t.lineWidth = e * 2 + 3; t.strokeStyle = mix(f, INK, 0.5); shape(t, x, y, w, h, s.arch); t.stroke();
    t.lineWidth = e * 2; t.strokeStyle = f; shape(t, x, y, w, h, s.arch); t.stroke();
    t.lineWidth = 2; t.strokeStyle = light(f, 0.45); shape(t, x + e - 1.4, y + e - 1.4, w - e * 2 + 2.8, h - e * 2 + 2.8, s.arch); t.stroke();
  }
  function leaf(t, c, x, y, w, h) {        // a shutter of wood
    plank(t, x, y, w, h, c, { r: 2 });
    const n = Math.max(3, Math.round((h - 12) / 10)), k = (h - 12) / n;
    for (let i = 0; i < n; i++) { if (i === Math.floor(n / 2)) continue; box(t, x + 4, y + 6 + i * k, w - 8, k * 0.72, dark(c, 0.2)); box(t, x + 4, y + 6 + i * k, w - 8, k * 0.3, light(c, 0.28)); }
  }
  const FENCE = {
    iron(t, s, a, w, y) { const c = s.rail || '#3a3140', up = 58, n = Math.max(5, Math.round(w / 9)); for (let i = 0; i <= n; i++) box(t, a + i * (w - 3) / n, y - up, 3, up, c); t.strokeStyle = c; t.lineWidth = 2.4; for (let i = 0; i < Math.floor(n / 2); i++) { t.beginPath(); t.arc(a + (i * 2 + 1) * (w - 3) / n + 1.5, y - up + 17, 5.6, 0, 7); t.stroke(); } box(t, a - 3, y - up - 4, w + 6, 6, c); box(t, a - 3, y - up - 4, w + 6, 1.8, light(c, 0.4)); box(t, a - 1, y - 7, w + 2, 4, c); },
    stone(t, s, a, w, y) { const c = s.rail, n = Math.max(3, Math.round(w / 19)); for (let i = 0; i < n; i++) { const m = a + (i + 0.5) * w / n; plank(t, m - 4, y - 44, 8, 42, c, { line: 1.3 }); plank(t, m - 6.5, y - 27, 13, 18, c, { r: 6, line: 1.3 }); } plank(t, a - 5, y - 56, w + 10, 13, c); },
    glass(t, s, a, w, y) { t.fillStyle = 'rgba(190,230,240,.62)'; t.fillRect(a, y - 54, w, 54); poly(t, [[a + w * 0.1, y], [a + w * 0.4, y - 54], [a + w * 0.58, y - 54], [a + w * 0.28, y]], 'rgba(255,255,255,.5)'); plank(t, a - 2, y - 58, w + 4, 6, '#d6dee2', { line: 1.3 }); },
    wood(t, s, a, w, y) { const c = '#8a5230', n = Math.max(5, Math.round(w / 11)); for (let i = 0; i < n; i++) plank(t, a + i * (w - 6) / (n - 1), y - 52, 6, 52, c, { line: 1.1, r: 1 }); plank(t, a - 4, y - 60, w + 8, 10, c); },
    solid(t, s, a, w, y) { plank(t, a, y - 54, w, 54, s.rail || s.sur, { r: 2 }); }
  };
  // the window of a cell cw x ch whose corner is x, y. mask: only the light of its glass
  function cellOwn(t, s, x, y, cw, ch, n, mask) {
    const w = s.win[0] / CW * cw, h = Math.min(s.win[1] / FH * ch, ch - (s.awn ? 62 : 46)), X = x + (cw - w) / 2, Y = y + (s.bal ? ch - 34 - h : (ch - h) / 2 - (s.awn ? -8 : 4)), side = s.shut && !s.closed, r = s.rim ? 11 : 6, up = s.arch === 'round' ? w / 2 : 0;
    if (s.tex === 'timber' && !mask) beams(t, s, x, y, cw, ch);
    if (mask) {
      t.save(); shape(t, X, Y, w, h, s.arch); t.clip();
      glassOwn(t, X, Y, w, h, n, true);
      t.globalCompositeOperation = 'destination-out'; t.fillStyle = t.strokeStyle = '#000';
      if (s.closed) { for (let k = 0; k < h; k += 10) t.fillRect(X, Y + k, w, 7.4); t.fillRect(X + w / 2 - 6, Y, 12, h); } else sashes(t, s, X, Y, w, h, true);
      if (s.bal && s.bal !== 'glass') { t.globalAlpha = s.bal === 'iron' ? 0.4 : 1; t.fillRect(X, Y + h - 60, w, 60); }
      t.restore(); return;
    }
    // the stone round it, its shadow on the wall
    t.save(); t.translate(4, 7); shape(t, X - r, Y - r, w + r * 2, h + r + 4, s.arch); t.fillStyle = SH + '.2)'; t.fill(); t.restore();
    const g = t.createLinearGradient(0, Y - r, 0, Y + h); g.addColorStop(0, light(s.sur, 0.3)); g.addColorStop(1, dark(s.sur, 0.06));
    shape(t, X - r, Y - r, w + r * 2, h + r + 2, s.arch); t.fillStyle = g; t.fill(); t.strokeStyle = mix(s.sur, INK, 0.7); t.lineWidth = 1.8; t.stroke();
    if (s.rim && !s.arch) plank(t, X - r - 5, Y - r - 7, w + r * 2 + 10, 12, light(s.sur, 0.12));
    if (s.rim && s.arch) { const m = X + w / 2, k = Y - r - (s.arch === 'flat' ? 9 : 5); poly(t, [[m - 12, k], [m + 12, k], [m + 8, k + 22], [m - 8, k + 22]], mix(s.sur, INK, 0.65)); poly(t, [[m - 10, k + 1.6], [m + 10, k + 1.6], [m + 6.6, k + 20], [m - 6.6, k + 20]], light(s.sur, 0.25)); }
    t.save(); shape(t, X, Y, w, h, s.arch); t.clip();
    if (s.closed) { box(t, X, Y - 10, w, h + 10, dark(s.shut, 0.3)); leaf(t, s.shut, X + 2, Y - (up ? 0 : -2), w / 2 - 3, h - 3); leaf(t, s.shut, X + w / 2 + 1, Y - (up ? 0 : -2), w / 2 - 3, h - 3); } else { glassOwn(t, X, Y, w, h, n, false); sashes(t, s, X, Y, w, h, false); }
    shade(t, X, Y - 8, w, 26, 0.34); box(t, X, Y - 8, 5, h + 8, SH + '.16)');
    t.restore();
    shape(t, X, Y, w, h, s.arch); t.strokeStyle = mix(s.sur, INK, 0.8); t.lineWidth = 1.8; t.stroke();
    if (side) { const k = Math.min(w * 0.46, (cw - w) / 2 - 8); for (const a of [X - k - 4, X + w + 4]) { box(t, a + 4, Y + up + 7, k, h - up - 2, SH + '.2)'); leaf(t, s.shut, a, Y + up + 1, k, h - up - 3); } }
    if (!s.bal) { shade(t, X - 11, Y + h + 11, w + 22, 13, 0.24); plank(t, X - r - 6, Y + h - 1, w + r * 2 + 12, 13, light(s.sur, 0.16)); }
    if (s.bal) { const a = X - Math.min(26, (cw - w) / 2 - 3), k = X + w + (X - a) - a, b = Y + h; shade(t, a + 2, b + 11, k - 4, 18, 0.3); FENCE[s.bal](t, s, a, k, b); plank(t, a - 5, b - 1, k + 10, 13, s.bal === 'glass' ? '#e4e8ea' : light(s.sur, 0.08)); for (const u of [0.18, 0.82]) plank(t, a + k * u - 5, b + 12, 10, 10, s.sur, { line: 1.3 }); }
    if (s.pots) potsOwn(t, X - 8, Y + h - 1 - (s.bal ? 57 : 0), w + 16, s.pots);
    if (s.awn) hood(t, s.awn[0], X - 14, Y - 26, w + 28, Math.min(56, h * 0.46), Math.max(5, Math.round(w / 12)) | 1);
  }
  function potsOwn(t, x, y, w, n) { for (let i = 0; i < n; i++) { const a = x + w * (i + 0.5) / n, k = Math.min(30, w / n - 6); plank(t, a - k / 2, y - 15, k, 15, '#cf6d42', { r: 3, line: 1.5 }); leaves(t, a, y - 21, k * 0.55, 13, FLOWERS); } }
  // an awning: stripes, a scalloped edge, its shadow
  function hood(t, c, x, y, w, h, n) {
    const e = Math.min(9, w * 0.05), k = w / n, r = Math.min(k / 2, 9);
    shade(t, x + 4, y + h + 2, w - 4, 20, 0.3);
    for (let i = 0; i < n; i++) {
      const a = x + i * k, p = x + e + i * (w - e * 2) / n, col = i % 2 ? '#fff6e4' : c, g = t.createLinearGradient(0, y, 0, y + h + r);
      g.addColorStop(0, light(col, 0.3)); g.addColorStop(0.5, col); g.addColorStop(1, dark(col, 0.14));
      t.beginPath(); t.moveTo(p, y); t.lineTo(p + (w - e * 2) / n, y); t.lineTo(a + k, y + h - 2); t.arc(a + k / 2, y + h - 2, k / 2, 0, Math.PI, false); t.closePath();
      t.save(); t.beginPath(); t.moveTo(p, y); t.lineTo(p + (w - e * 2) / n, y); t.lineTo(a + k, y + h - 2); t.quadraticCurveTo(a + k / 2, y + h - 2 + r * 2, a, y + h - 2); t.closePath(); t.fillStyle = g; t.fill(); t.strokeStyle = mix(c, INK, 0.6); t.lineWidth = 1.5; t.stroke(); t.restore();
    }
    plank(t, x + e - 2, y - 3, w - e * 2 + 4, 6, mix(c, INK, 0.25), { line: 1.4 });
  }
  function storeyOwn(t, s, y, w, ch) {     // the line that parts two floors
    if (s.band) { shade(t, 0, y + ch - 1, w, 12, 0.26); plank(t, -4, y + ch - 14, w + 8, 15, s.sur, { r: 0 }); } else { box(t, 0, y + ch - 2, w, 2, SH + '.07)'); }
  }
  function officeOwn(t, s, x, y, cw, ch, n, mask) {   // a front of glass
    for (let i = 0; i < 2; i++) { const w = cw / 2, a = x + i * w, k = rnd(n * 13 + i * 5); if (mask) { if (k > 0.2) box(t, a + 7, y + 9, w - 12, ch - 48, k > 0.6 ? '#ffe39a' : '#ffd070'); continue; } plank(t, a + 1, y + 2, w - 2, ch - 34, '#eef3f5', { r: 4 }); t.save(); t.beginPath(); t.rect(a + 7, y + 9, w - 14, ch - 48); t.clip(); glassOwn(t, a + 7, y + 9, w - 14, ch - 48, 1, false); t.globalAlpha = 0.3; box(t, a, y, w, ch, s.wall[0]); t.globalAlpha = 1; shade(t, a, y + 9, w, 14, 0.2); t.restore(); }
    if (!mask) { plank(t, x - 3, y + ch - 32, cw + 6, 31, light(s.wall[0], 0.5), { r: 0, line: 1.2 }); }
  }
  const cellOf = (s) => (s.tex === 'glass' ? officeOwn : cellOwn);
  function skin(t, s, w, h, c) { box(t, 0, 0, w, h, c); (SKIN[s.tex] || SKIN.plaster)(t, w, h, c, s); }
  function tileOwn(s, mask) {
    const c = canvas(S, S), t = c.getContext('2d');
    if (!t) return c;
    if (!mask) skin(t, s, S, S, s.wall[0]);
    for (let y = 0; y < 2; y++) { if (!mask) storeyOwn(t, s, y * FH, S, FH); for (let i = 0; i < 3; i++) cellOf(s)(t, s, i * CW, y * FH, CW, FH, y * 3 + i, mask); }
    if (s.pil && !mask) for (let i = 0; i < 4; i++) plank(t, i * CW - 8, -4, 16, S + 8, s.sur, { r: 0 });
    return c;
  }
  function doorOwn(t, s, x, y, w, h, arch) {
    const c = s.door, r = 9;
    shape(t, x - r, y - r, w + r * 2, h + r, arch); t.fillStyle = s.sur; t.fill(); t.strokeStyle = mix(s.sur, INK, 0.7); t.lineWidth = 1.8; t.stroke();
    t.save(); shape(t, x, y, w, h, arch); t.clip();
    const g = t.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, light(c, 0.12)); g.addColorStop(1, dark(c, 0.1)); t.fillStyle = g; t.fillRect(x, y - 10, w, h + 10);
    const two = w > 58, n = two ? 2 : 1, k = w / n;
    for (let i = 0; i < n; i++) for (const [a, b] of [[0.2, 0.3], [0.56, 0.36]]) { box(t, x + i * k + 7, y + h * a, k - 14, h * b, mix(c, INK, 0.5)); box(t, x + i * k + 8.6, y + h * a + 1.6, k - 17.2, h * b - 3.2, dark(c, 0.08)); box(t, x + i * k + 8.6, y + h * a + h * b - 4, k - 17.2, 2, light(c, 0.3)); }
    if (two) box(t, x + w / 2 - 1, y - 10, 2, h + 10, mix(c, INK, 0.7));
    shade(t, x, y - 8, w, 24, 0.36); t.restore();
    shape(t, x, y, w, h, arch); t.strokeStyle = mix(c, INK, 0.8); t.lineWidth = 2; t.stroke();
    dot(t, x + (two ? w / 2 + 8 : w - 10), y + h * 0.54, 3.4, '#ffd24a');
  }
  // the ground floor, w x h: its openings one a column, the door in the column d
  function lowOwn(t, s, w, h, cols, d) {
    const cw = w / cols, foot = Math.min(20, h * 0.14), kind = s.tex === 'glass' ? 'shop' : s.low, skinned = { ...s, tex: s.tex === 'timber' || s.tex === 'glass' ? 'plaster' : s.base === s.wall[0] ? s.tex : s.tex === 'brick' && s.base !== s.wall[0] ? 'stone' : s.tex };
    skin(t, skinned, w, h, s.base);
    if (s.tex === 'timber' && s.base === s.wall[0]) for (let i = 0; i < cols; i++) beams(t, s, i * cw, 0, cw, h - foot + 8);
    const shut = s.shut, top = s.sign ? h * 0.36 : h * 0.17, sill = Math.min(h * 0.9, h - foot - 8);
    plank(t, -4, h - foot, w + 8, foot + 4, s.foot || dark(s.base, 0.2), { r: 0 });
    for (let i = 0; i < cols; i++) {
      const x = i * cw, isDoor = i === d && kind !== 'windows', wide = kind === 'shop';
      if (isDoor) { const k = Math.max(38, Math.min(76, cw * 0.44)); doorOwn(t, s, x + (cw - k) / 2, top, k, h - top + 2, s.arch); continue; }
      const k = wide ? cw * 0.8 : Math.min(cw * 0.6, Math.max(s.win[0] / CW * cw, 44)), b = wide ? sill - top + 4 : (sill - top) * 0.74, q = { ...s, win: 0, arch: wide ? '' : s.arch, panes: wide ? 'two' : s.panes }, X = x + (cw - k) / 2, r = wide ? 5 : 7;
      box(t, X - r + 4, top - r + 6, k + r * 2, b + r, SH + '.18)');
      shape(t, X - r, top - r, k + r * 2, b + r * 2, q.arch); t.fillStyle = s.sur; t.fill(); t.strokeStyle = mix(s.sur, INK, 0.7); t.lineWidth = 1.8; t.stroke();
      t.save(); shape(t, X, top, k, b, q.arch); t.clip();
      if (s.closed && !wide) { leaf(t, shut, X + 2, top, k / 2 - 3, b - 2); leaf(t, shut, X + k / 2 + 1, top, k / 2 - 3, b - 2); } else { glassOwn(t, X, top, k, b, i + 1, false); sashes(t, q, X, top, k, b, false); }
      shade(t, X, top - 6, k, 20, 0.32); t.restore();
      if (shut && !s.closed && !wide) { const z = Math.min(k * 0.4, (cw - k) / 2 - 8); for (const a of [X - z - 5, X + k + 5]) leaf(t, shut, a, top + 1, z, b - 2); }
      if (!wide) { plank(t, X - r - 5, top + b, k + r * 2 + 10, 10, light(s.sur, 0.15)); if (s.pots) potsOwn(t, X - 4, top + b, k + 8, 2); }
    }
    if (s.sign) hood(t, s.sign, w * 0.02, h * 0.05, w * 0.96, h * 0.27, Math.max(7, Math.round(w / 34)) | 1);
    storeyLow(t, s, w);
  }
  function storeyLow(t, s, w) { if (s.band) plank(t, -4, -5, w + 8, 13, s.sur, { r: 0 }); shade(t, 0, s.band ? 8 : 0, w, 10, 0.22); }
  function stripOwn(s) { const c = canvas(S, GH), t = c.getContext('2d'); if (!t) return c; lowOwn(t, { ...s, win: [s.win[0], 0] }, S, GH, 3, 1); return c; }
  /* the whole house as the photograph has it: its floors, its columns, its roof. -> a canvas of at most w x h (css px), the house standing at its foot.
     o.lit: 1 = night, its windows lit; o.ground: false = no pavement */
  function house(id0, w, h, o) {
    const s = own(known(id0)) || own(id0), q = o || {}, d = q.px || Math.min(3, root.devicePixelRatio || 1), c = canvas(w * d, h * d), t = c.getContext('2d');
    if (c.style) { c.style.width = w + 'px'; c.style.height = h + 'px'; }
    if (!t) return c;
    if (!s) { const im = thumb(id0, w, h, 0); t.drawImage(im, 0, 0, w * d, h * d); return c; }
    const cw = FH * Math.max(1.75, Math.min(5, s.colM)) / 3.4, W = cw * s.cols, up = s.floors - 1, low = up ? 212 : 268, RH = s.roof[0] === 'terrace' ? 30 : 92, over = s.roof[0] === 'terrace' ? 8 : 24, H = up * FH + low + RH, PAVE = q.ground === false ? 0 : 20, k = Math.min(w * d / (W + over * 2 + 16), h * d / (H + PAVE + 14));
    t.save(); t.translate((w * d - W * k) / 2, h * d - (H + PAVE) * k); t.scale(k, k);
    if (PAVE) { const g = t.createRadialGradient(W / 2, H + 6, 0, W / 2, H + 6, W * 0.62); g.addColorStop(0, SH + '.34)'); g.addColorStop(1, SH + '0)'); t.save(); t.translate(0, H + 6); t.scale(1, 0.09); t.translate(0, -H - 6); t.fillStyle = g; t.fillRect(-W, H + 6 - W, W * 3, W * 2); t.restore(); }
    t.save(); t.translate(0, RH); t.beginPath(); t.rect(-3, 0, W + 6, H - RH); t.clip();
    if (up) skin(t, s, W, up * FH, s.wall[0]);
    for (let y = 0; y < up; y++) { storeyOwn(t, s, y * FH, W, FH); for (let i = 0; i < s.cols; i++) cellOf(s)(t, s, i * cw, y * FH, cw, FH, y * 5 + i + (y % 2), false); }
    t.translate(0, up * FH); lowOwn(t, s, W, low, s.cols, s.doorAt); t.translate(0, -up * FH);
    if (s.pil) for (const x of [0, W - 18]) plank(t, x, -4, 18, H, s.sur, { r: 0 });
    if (q.lit) {
      box(t, -3, 0, W + 6, H - RH, 'rgba(24,22,70,.46)');
      const m = canvas(W * k + 1, Math.max(1, up * FH * k)), mt = m.getContext('2d');
      if (mt && up) { mt.scale(k, k); for (let y = 0; y < up; y++) for (let i = 0; i < s.cols; i++) if (rnd(y * 29 + i * 7 + 3) < 0.72) cellOf(s)(mt, s, i * cw, y * FH, cw, FH, y * 5 + i + (y % 2), true); t.drawImage(m, 0, 0, m.width / k, m.height / k); }
    }
    t.strokeStyle = mix(s.wall[0], INK, 0.7); t.lineWidth = 3; t.strokeRect(0, 0, W, H - RH); t.restore();
    const col = s.roof[1];                 // the roof, seen from the front
    if (s.roof[0] === 'terrace') { plank(t, -over, 8, W + over * 2, RH - 8, light(s.sur, 0.1), { r: 3 }); shade(t, 0, RH, W, 14, 0.3); } else {
      const pts = [[-over, RH - 6], [18, 4], [W - 18, 4], [W + over, RH - 6]];
      poly(t, pts, col); t.save(); t.beginPath(); pts.forEach((p, i) => (i ? t.lineTo(p[0], p[1]) : t.moveTo(p[0], p[1]))); t.closePath(); t.clip();
      const R = s.roof[0] === 'slate' ? 15 : 21, L = s.roof[0] === 'slate' ? 24 : 17;
      for (let y = 4, r = 0; y < RH; y += R, r++) for (let x = -over - L; x < W + over + L; x += L) { const X = x + (r % 2 ? L / 2 : 0), v = rnd(r * 17 + Math.round(x)), cc = v < 0.3 ? dark(col, 0.1) : v > 0.75 ? light(col, 0.14) : col; if (s.roof[0] === 'slate') plank(t, X, y, L, R + 3, cc, { r: 2, line: 0.9 }); else { t.fillStyle = cc; t.beginPath(); t.moveTo(X, y); t.lineTo(X + L, y); t.lineTo(X + L, y + R - 5); t.quadraticCurveTo(X + L / 2, y + R + 6, X, y + R - 5); t.closePath(); t.fill(); t.strokeStyle = mix(col, INK, 0.45); t.lineWidth = 1.2; t.stroke(); box(t, X + 3, y, 3, R - 6, light(cc, 0.28)); } }
      t.restore();
      t.strokeStyle = mix(col, INK, 0.7); t.lineWidth = 2.4; t.beginPath(); pts.forEach((p, i) => (i ? t.lineTo(p[0], p[1]) : t.moveTo(p[0], p[1]))); t.closePath(); t.stroke();
      plank(t, -over - 3, RH - 10, W + over * 2 + 6, 11, light(s.sur, 0.1)); shade(t, 0, RH + 1, W, 16, 0.34);
    }
    if (q.lit) { t.globalCompositeOperation = 'source-atop'; box(t, -over - 4, 0, W + over * 2 + 8, RH, 'rgba(24,22,70,.46)'); t.globalCompositeOperation = 'source-over'; }
    if (PAVE) { plank(t, -over - 6, H, W + over * 2 + 12, 13, '#cbbfae', { r: 4 }); }
    t.restore();
    return c;
  }

  // one thing of an own house, for a button: 'wall' its material, 'window' | 'bal' | 'shut' | 'awn' one window with only that
  function bit(id0, w, h, kind) {
    const s = own(known(id0)) || own(id0), d = Math.min(3, root.devicePixelRatio || 1), c = canvas(w * d, h * d), t = c.getContext('2d');
    if (c.style) { c.style.width = w + 'px'; c.style.height = h + 'px'; }
    if (!t || !s) return c;
    const wall = kind === 'wall', H1 = wall ? 128 : FH, W1 = H1 * w / h, k = h * d / H1, q = { ...s, bal: kind === 'bal' ? s.bal : '', shut: kind === 'shut' ? s.shut : null, awn: kind === 'awn' ? s.awn : null, pots: 0, tex: !wall && s.tex === 'timber' ? 'plaster' : s.tex };
    t.scale(k, k);
    skin(t, q, W1, H1, s.wall[0]);
    if (!wall) { q.win = [Math.max(62, s.win[0]), Math.max(120, s.win[1])]; cellOwn(t, q, (W1 - CW) / 2, 0, CW, FH, 1, false); }
    return c;
  }

  // ================ pictures: painted ones when they are here, else the stand-in; smaller copies made once ================
  const waits = [], pics = {}, master = new Map(), small = new Map(), MOST = 48;
  const folder = () => (/\/(mundo|ciudad\/app)\//.test(root.location.pathname) ? '../' : '') + 'art/facade/';
  let told = 0;
  function came() { clearTimeout(told); told = setTimeout(() => { [...waits].forEach((f) => f()); }, 60); }   // several at once: one repaint
  // read off the page's own time as far as the browser can: drawn the first time, it is already a picture
  function load(src, ok, no) {
    const im = new root.Image();
    im.onload = () => { if (im.decode) im.decode().then(ok, ok); else ok(); };
    im.onerror = no || null;
    im.src = src;
    return im;
  }
  // one that fails keeps the stand-in
  function art(id) {
    if (!ART.includes(id)) return null;
    let p = pics[id];
    if (!p) {
      p = pics[id] = { left: 3 };
      const one = () => { p.left--; if (!p.left) { drop(id); came(); } };
      for (const [k, tail] of [['tile', ''], ['strip', '-g'], ['mask', '-n']]) p[k] = load(folder() + id + tail + '.webp', one);
    }
    return p.left ? null : p;
  }
  // the two sizes a phone uses for a block come made (tools/facade_small.py), the six in one small picture: SHEET = where each one is.
  // A house seen near asks for the large ones, and has these until they come. A page without the file (web_parcel.py) goes to the large ones
  const SHEET = { tile: { 128: [0, 0], 64: [256, 0] }, mask: { 128: [128, 0], 64: [256, 64] }, strip: { 128: [320, 0], 64: [320, 32] } }, sheets = {};
  function sheet(id) {
    if (!ART.includes(id)) return null;
    let x = sheets[id];
    if (!x) {
      x = sheets[id] = { here: false, none: false };
      x.im = load(folder() + id + '-s.webp', () => { x.here = true; drop(id); came(); }, () => { x.none = true; art(id); });
    }
    return x;
  }
  function cut(im, part, k) {
    const w = k < 128 ? 64 : 128, low = part === 'strip' ? 4 : 1, at = SHEET[part][w], K = Math.max(w, k), c = canvas(K, K / low), t = c.getContext('2d');
    if (t) t.drawImage(im, at[0], at[1], w, w / low, 0, 0, K, K / low);
    return k < w ? half(c, w, w / low, k) : c;
  }
  // the piece `part` of a façade, k px wide
  function piece(id, part, k) {
    const x = sheet(id);
    if (x && x.here && (k <= 128 || !art(id))) return cut(x.im, part, k);
    return half(whole(id, part), S, part === 'strip' ? GH : S, k);
  }
  // the pictures of these façades are here (or never will be): a promise, at most ms
  function here(ids, ms) {
    const all = () => ids.every((id) => { const x = sheet(id); return !x || x.here || x.none; });
    if (all()) return null;
    return root.TzEnds.wait(new Promise((ok) => {
      const f = () => { if (all()) { waits.splice(waits.indexOf(f), 1); ok(true); } };
      waits.push(f);
    }), ms || 700, false);
  }
  function drop(id) { for (const m of [master, small]) for (const k of [...m.keys()]) if (k.startsWith(id + '|')) m.delete(k); }
  // the last ones used stay
  function keep(map, key, most, make) {
    let v = map.get(key);
    if (v) { map.delete(key); map.set(key, v); return v; }
    v = make(); map.set(key, v);
    if (map.size > most) map.delete(map.keys().next().value);
    return v;
  }
  // at half the size, again and again: no shimmer in the small ones
  function half(im, w, h, k) {
    let c = im, W = w, H = h;
    while (W > k) {
      const n = canvas(W / 2, H / 2), t = n.getContext('2d');
      if (!t) return c;
      t.drawImage(c, 0, 0, W, H, 0, 0, W / 2, H / 2); c = n; W /= 2; H /= 2;
    }
    return c;
  }
  function whole(id, k) {
    const p = art(id);
    return p ? p[k] : keep(master, id + '|' + k, 9, () => { const x = info(id); if (x.own) return k === 'strip' ? stripOwn(x) : tileOwn(x, k === 'mask'); return k === 'strip' ? drawStrip(x) : drawTile(x, k === 'mask'); });
  }
  const sizeFor = (px) => [32, 64, 128, 256].find((x) => x >= px * 0.8) || S;
  // hue: a colour (the player's own houses: a wash of it), or 0, 1, 2: one of the façade's own three tints
  function washOf(id, hue) {
    if (isOwn(id)) return null;        // the player's own keeps its colours on any house
    if (typeof hue === 'string') return [hue, 0.35];
    const w = BY[id].wall, n = (Number(hue) || 0) % 3;
    return n ? [w[n], 0.5] : null;
  }
  function wash(t, w, h, k) {
    if (!k) return;
    t.globalCompositeOperation = 'multiply'; t.globalAlpha = k[1]; box(t, 0, 0, w, h, k[0]);
    t.globalAlpha = 1; t.globalCompositeOperation = 'source-over';
  }
  // the player's own goes by its values from here on: when they change, every kept picture of it is another
  const known = (id) => { if (BY[id]) return id; const x = own(id); return x ? x.id : def('', 0); };
  const LIT = { none: 0, few: 0.1, dim: 0.2, bright: 0.6 };   // how many windows have their light on
  function litAt(hour) { if (hour === undefined || hour === null) return 'none'; if (hour >= 19) return 'bright'; return hour < 7 ? 'few' : 'none'; }
  function lights(t, id, hue, k, part) {
    const m = keep(small, [id, 'n', k].join('|'), MOST, () => piece(id, 'mask', k)), w = k / 3, h = k / 2;
    const seed = [...(id + hue)].reduce((n, x) => n + x.codePointAt(0), 0);
    box(t, 0, 0, k * 2, k * 2, 'rgba(36,26,70,.1)');
    for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) if (rnd(seed + r * 29 + i * 7) < part) t.drawImage(m, (i % 3) * w, (r % 2) * h, w, h, i * w, r * h, w, h);
  }
  function tile(id0, hue, hour, o) {
    const id = known(id0), q = o || {}, k = sizeFor(q.px || S), lit = q.lit || litAt(hour), n = LIT[lit] ? 2 : 1;
    return keep(small, [id, 't', hue, k, lit].join('|'), MOST, () => {
      const c = canvas(k * n, k * n), t = c.getContext('2d');
      if (!t) return c;
      const im = keep(small, [id, 'p', k].join('|'), MOST, () => piece(id, 'tile', k));
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) t.drawImage(im, a * k, b * k, k, k);
      wash(t, k * n, k * n, washOf(id, hue));
      if (n > 1) lights(t, id, hue, k, LIT[lit]);
      return c;
    });
  }
  function strip(id0, hue, o) {
    const id = known(id0), k = sizeFor((o && o.px) || S);
    return keep(small, [id, 'g', hue, k].join('|'), MOST, () => {
      const c = canvas(k, k / 4), t = c.getContext('2d');
      if (!t) return c;
      t.drawImage(keep(small, [id, 'h', k].join('|'), MOST, () => piece(id, 'strip', k)), 0, 0, k, k / 4);
      wash(t, k, k / 4, washOf(id, hue));
      return c;
    });
  }
  // the wash's own arithmetic (multiply): a wall too narrow for a window has the colour of the one beside it
  const tints = new Map();
  function tint(id0, hue) {
    const id = known(id0), key = id + '|' + hue, had = tints.get(key);
    if (had) return had;
    const w = info(id).wall[0], k = washOf(id, hue), c = k && rgb(k[0]), t = k ? hex(rgb(w).map((v, i) => v * (1 - k[1]) + v * c[i] / 255 * k[1])) : w;
    if (tints.size > 400) tints.clear();
    tints.set(key, t);
    return t;
  }
  function roofOf(id) { const r = info(known(id)).roof; return { kind: r[0], col: r[1] }; }

  // ================ a wall and a roof, dressed ================
  const pats = new WeakMap();
  function pattern(g, c) { let p = pats.get(c); if (!p) { p = g.createPattern(c, 'repeat'); pats.set(c, p); } return p; }
  function band(g, a, z, y0, y1, c) { g.fillStyle = c; g.beginPath(); g.moveTo(a[0], a[1] - y0); g.lineTo(z[0], z[1] - y0); g.lineTo(z[0], z[1] - y1); g.lineTo(a[0], a[1] - y1); g.closePath(); g.fill(); }
  const COL_M = 2.9, FLOOR_M = 3.4;    // metres of a window's column and of a floor
  function scaleOf(g) { const m = g.getTransform ? g.getTransform() : null; return m ? Math.hypot(m.a, m.b) || 1 : 1; }
  // how many columns and floors a wall has, and the size its pictures are asked for; k 0: too narrow for a window
  function measure(g, a, z, up, o) {
    const mine = own(o.id), [cols, fl] = o.grid || [o.m < 1.7 ? 0 : Math.max(1, Math.round(o.m / (mine ? mine.colM : COL_M))), Math.max(1, Math.round(o.hm / FLOOR_M))];
    const fh = up / fl, dx = z[0] - a[0], q = scaleOf(g), px = Math.max(dx / (cols || 1) * 3, fh * 2) * q;
    return { cols, fl, fh, dx, px, k: cols && dx * q / cols > 1.4 ? sizeFor(px) : 0 };
  }
  const tileOf = (o, px) => tile(o.id, o.hue, undefined, { px, lit: o.lit || 'none' });
  // what makes the pictures of a wall, one call each, for a painter with pauses (street.js)
  function makes(g, a, z, up, o) {
    const { fl, px, k } = measure(g, a, z, up, o);
    if (!k) return [];
    const low = () => strip(o.id, o.hue, { px });
    return fl > 1 ? [() => tileOf(o, px), low] : [low];
  }
  function wall(g, a, z, up, o) {
    const { cols, fl, fh, dx, px, k } = measure(g, a, z, up, o), dy = z[1] - a[1], tone = tint(o.id, o.hue);
    band(g, a, z, 0, up, tone);
    if (k) {
      const w = cols * k / 3;
      const lay = (c, top, sy, h) => { g.save(); g.transform(dx / w, dy / w, 0, sy, a[0], a[1] - top); g.fillStyle = pattern(g, c); g.fillRect(0, 0, w, h); g.restore(); };
      if (fl > 1) lay(tileOf(o, px), up, fh / (k / 2), (fl - 1) * k / 2);
      lay(strip(o.id, o.hue, { px }), fh, fh / (k / 4), k / 4);
    }
    band(g, a, z, 0, up, SH + (o.sun ? '.03)' : '.3)'));
    if (o.grid) return;                         // seen whole, with its own relief (block-art.js trim)
    const e = Math.min(up * 0.06, fh * 0.16);   // the eaves: a light edge and the shadow under it
    band(g, a, z, up - e * 2.1, up - e, SH + '.2)');
    band(g, a, z, up - e, up, o.sun ? mix(tone, '#ffffff', 0.55) : mix(tone, '#c9b4a4', 0.4));
  }
  const COVER = {
    tiles(t, col) { for (let y = 0; y < 64; y += 16) { for (let x = 0; x < 64; x += 16) { box(t, x, y, 6, 16, light(col, 0.22)); box(t, x + 11, y, 5, 16, dark(col, 0.24)); } box(t, 0, y + 13, 64, 3, SH + '.26)'); } },
    slate(t, col) { for (let y = 0; y < 4; y++) for (let x = -1; x < 4; x++) { const X = x * 16 + (y % 2) * 8; box(t, X, y * 16, 15, 15, rnd(y * 5 + ((x + 4) % 4)) < 0.4 ? light(col, 0.13) : col); box(t, X, y * 16 + 13, 16, 3, SH + '.3)'); box(t, X + 15, y * 16, 1.5, 16, SH + '.2)'); } },
    metal(t, col) { for (let x = 0; x < 64; x += 16) { box(t, x, 0, 5, 64, light(col, 0.2)); box(t, x + 12, 0, 3, 64, SH + '.24)'); } },
    terrace(t, col) { for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { box(t, x * 32, y * 32, 32, 32, (x + y) % 2 ? light(col, 0.12) : col); box(t, x * 32, y * 32, 32, 1.6, 'rgba(255,255,255,.4)'); box(t, x * 32 + 30, y * 32, 2, 32, SH + '.1)'); } }
  };
  // 2 m of a roof seen from above: rows of round tiles, thin slates, or the slabs of a terrace
  function cover(kind, col) {
    return keep(master, 'roof|' + kind + col, 60, () => { const c = canvas(64, 64), t = c.getContext('2d'); if (t) { box(t, 0, 0, 64, 64, col); COVER[kind](t, col); } return c; });
  }
  // p: the outline on the ground (screen px), up px high. o = { id, hue, iso: [a, b, c, d] px on the screen of a metre east and north }
  function roof(g, p, up, o) {
    const r = roofOf(o.id), w = washOf(known(o.id), o.hue), col = o.col || (w ? mix(r.col, w[0], w[1] * 0.7) : r.col), iso = o.iso, m = Math.hypot(iso[0], iso[1]), rim = Math.max(0.8, m * 0.42) * (o.col ? 0.72 : 1);
    const line = () => { g.beginPath(); p.forEach((q, i) => { if (i) g.lineTo(q[0], q[1] - up); else g.moveTo(q[0], q[1] - up); }); g.closePath(); };
    g.save(); g.lineJoin = 'round';
    const rims = () => { if (o.sides) { g.beginPath(); for (const i of o.sides) { g.moveTo(p[i - 1][0], p[i - 1][1] - up); g.lineTo(p[i][0], p[i][1] - up); } } else line(); };   // sides: a roof with a courtyard (mundo/houses.js)
    line(); g.fillStyle = col; g.fill(); g.clip();
    if (m * scaleOf(g) > 2.2) { g.save(); const n = o.col ? 20 : 32; g.globalAlpha = o.col ? 0.42 : 1; g.transform(iso[0] / n, iso[1] / n, iso[2] / n, iso[3] / n, p[0][0], p[0][1] - up); g.fillStyle = pattern(g, cover(r.kind, col)); g.fillRect(-9000, -9000, 18000, 18000); g.restore(); }
    // the low wall round it: its shadow falls to the right and down, then its light top
    g.save(); g.translate(rim * 0.8, rim * 0.9); rims(); g.strokeStyle = SH + '.3)'; g.lineWidth = rim * 2.6; g.stroke(); g.restore();
    rims(); g.strokeStyle = mix(tint(o.id, o.hue), '#ffffff', 0.5); g.lineWidth = rim * 2; g.stroke();
    g.restore();
  }
  function thumb(id, w, h, hue) {
    const d = Math.min(3, root.devicePixelRatio || 1), c = canvas(w * d, h * d), g = c.getContext('2d');
    c.style.width = w + 'px'; c.style.height = h + 'px';
    if (!g) return c;
    const foot = Math.min(w * 0.39, h * 0.34), th = h - foot, px = Math.max(w, th) * d;
    g.scale(d, d);
    g.drawImage(tile(id, hue, undefined, { px }), 0, 0, w, th); g.drawImage(strip(id, hue, { px }), 0, th, w, foot);
    return c;
  }
  // the prize of a later card of prize videos (gamekit meta/stamps.js): a façade the player does not have yet, and its picture
  const cards = new Map();
  waits.push(() => cards.clear());
  root.GamekitStampExtra = {
    next() { const x = RULES.nextGift(); return x ? { id: x.id } : null; },
    name: RULES.name,
    pic(id) {
      return keep(cards, id, 4, () => {
        try { return '<img src="' + thumb(id, 44, 56, 0).toDataURL() + '" width="44" height="56" alt="">'; } catch (e) { return ''; }   // no picture: its name alone
      });
    },
    onPic(f) { if (!waits.includes(f)) waits.push(f); }
  };
  root.addEventListener('gk:trim', () => { master.clear(); small.clear(); cards.clear(); });   // away from the game: made again on the way back
  root.TzFacades = { ...RULES, pale, ART, tile, strip, here, mask: (id) => whole(known(id), 'mask'), tint, roofOf, wall, makes, roof, thumb, house, bit, litAt, sizeFor, ready: (f) => { if (!waits.includes(f)) waits.push(f); } };
})(typeof window !== 'undefined' ? window : globalThis);

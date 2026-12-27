// Copyright (c) 2026 Cesio (cesio.dev). All rights reserved.
// 1.5.1 lab / board: every word of the page, es / en / pt. {n} and {who} are filled in by T().
(function (root) {
  'use strict';
  const W = {
    es: {
      all: 'Entre todos', one: 'Puzles', close: 'Volver', back: 'Volver',
      es: 'Pon 3 piezas al día en el tablero de España', mundo: 'Pon 3 piezas al día en el tablero mundial', pays: 'Las líneas llenas con piezas tuyas dan monedas',
      own: 'Practica en este tablero', ownhow: 'Llena una fila o una columna para vaciarla', put: 'Poner aquí', tomorrow: 'Vuelve mañana: tendrás 3 piezas más',
      someone: 'otra persona', whose: 'Esta pieza es de {who}', yours: 'Esta pieza es tuya', added: 'Nueva pieza de {who}',
      line: 'Se ha completado una línea', mine1: 'Se ha completado una línea con piezas tuyas', mine: 'Se han completado {n} líneas con piezas tuyas', coins: '+{n} monedas', coin1: '+1 moneda',
      taken: 'Ese hueco ya está ocupado: pon la pieza en otro', busy: 'No se ha podido conectar. Inténtalo otra vez.', day: 'Ya es otro día: tienes 3 piezas nuevas', look: 'Hoy no puedes poner piezas',
      off: 'Sin conexión: aquí solo puedes practicar', offone: 'Sin conexión: estos puzles son solo para practicar', retry: 'Reintentar',
      choose: 'Elige un puzle y llénalo con las piezas', today: 'Puzles de hoy', older: 'Puzles que nadie ha resuelto', done: 'Puzles que has resuelto', count: '{n} piezas',
      free: 'Nadie ha resuelto este puzle', of: 'Resuelto antes por {who}', did: 'Ya has resuelto este puzle', solved: 'Puzle resuelto', first: 'Eres la primera persona que lo resuelve', next: 'Elegir otro puzle',
      drill: 'Puzle de práctica', few: 'Hoy ya has abierto 3 puzles nuevos. Mañana podrás abrir más.', wrong: 'Esa solución no es correcta', none: 'Este puzle ya no está disponible'
    },
    en: {
      all: 'Shared board', one: 'Puzzles', close: 'Back', back: 'Back',
      es: 'Place 3 pieces a day on Spain’s board', mundo: 'Place 3 pieces a day on the world board', pays: 'Full lines with your pieces give you coins',
      own: 'Practise on this board', ownhow: 'Fill a row or a column to clear it', put: 'Place it here', tomorrow: 'Come back tomorrow for 3 more pieces',
      someone: 'someone else', whose: 'This piece is from {who}', yours: 'This piece is yours', added: 'New piece from {who}',
      line: 'A line has been completed', mine1: 'A line with your pieces has been completed', mine: '{n} lines with your pieces have been completed', coins: '+{n} coins', coin1: '+1 coin',
      taken: 'That space is already taken: put the piece in another one', busy: 'Could not connect. Please try again.', day: 'It is a new day: you have 3 new pieces', look: 'You can’t place pieces today',
      off: 'No connection: this is only for practice', offone: 'No connection: these puzzles are only for practice', retry: 'Try again',
      choose: 'Choose a puzzle and fill it with the pieces', today: 'Today’s puzzles', older: 'Puzzles nobody has solved', done: 'Puzzles you have solved', count: '{n} pieces',
      free: 'Nobody has solved this puzzle', of: 'First solved by {who}', did: 'You have solved this puzzle', solved: 'Puzzle solved', first: 'You are the first person to solve it', next: 'Choose another puzzle',
      drill: 'Practice puzzle', few: 'You have already opened 3 new puzzles today. You can open more tomorrow.', wrong: 'That solution is not right', none: 'This puzzle is no longer available'
    },
    pt: {
      all: 'Entre todos', one: 'Desafios', close: 'Voltar', back: 'Voltar',
      es: 'Ponha 3 peças por dia no tabuleiro da Espanha', mundo: 'Ponha 3 peças por dia no tabuleiro mundial', pays: 'As linhas cheias com peças suas dão moedas',
      own: 'Pratique neste tabuleiro', ownhow: 'Encha uma linha ou uma coluna para esvaziá-la', put: 'Pôr aqui', tomorrow: 'Volte amanhã: você terá mais 3 peças',
      someone: 'outra pessoa', whose: 'Esta peça é de {who}', yours: 'Esta peça é sua', added: 'Nova peça de {who}',
      line: 'Uma linha foi completada', mine1: 'Uma linha com peças suas foi completada', mine: '{n} linhas com peças suas foram completadas', coins: '+{n} moedas', coin1: '+1 moeda',
      taken: 'Esse espaço já está ocupado: ponha a peça em outro', busy: 'Não foi possível conectar. Tente de novo.', day: 'Já é outro dia: você tem 3 peças novas', look: 'Hoje você não pode pôr peças',
      off: 'Sem conexão: aqui você só pode praticar', offone: 'Sem conexão: estes desafios são só para praticar', retry: 'Tentar de novo',
      choose: 'Escolha um desafio e preencha com as peças', today: 'Desafios de hoje', older: 'Desafios que ninguém resolveu', done: 'Desafios que você resolveu', count: '{n} peças',
      free: 'Ninguém resolveu este desafio', of: 'Resolvido antes por {who}', did: 'Você já resolveu este desafio', solved: 'Desafio resolvido', first: 'Você é a primeira pessoa a resolver', next: 'Escolher outro desafio',
      drill: 'Desafio para praticar', few: 'Hoje você já abriu 3 desafios novos. Amanhã poderá abrir mais.', wrong: 'Essa solução não está certa', none: 'Este desafio não está mais disponível'
    }
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = W; return; }
  let host = null;
  try { host = root.parent !== root && root.parent.TzLab ? root.parent.TzLab : null; } catch (e) { host = null; }   // another origin: alone
  const lang = String((host && host.lang) || root.navigator.language || 'es').slice(0, 2).toLowerCase();
  const own = W[lang] || (lang === 'es' ? W.es : W.en);
  function T(key, v) {
    return own[key].replace(/\{(\w+)\}/g, function (_m, k) { return v && v[k] !== undefined ? String(v[k]) : ''; });
  }
  const mem = {};
  let me = null;
  try { me = host && host.me && host.me(); } catch (e) { me = null; }   // the game is leaving: no name
  const who = me && me.id ? String(me.id) : '';
  function key(k) { return 'tz_lab_board_' + k + (who ? '_' + who : ''); }
  // a call the player waits for shows the line under the header (style.css shows it only when it takes a while)
  let waits = 0;
  function wait(n) { waits += n; root.document.body.classList.toggle('waiting', waits > 0); }
  root.LabBoard = {
    T: T, lang: W[lang] ? lang : 'en', online: !!(host && host.call),
    // -> the server's answer; no host, no signal or a refused call = a rejection. quiet = the page asks by itself: no waiting sign
    call: function (path, body, quiet) {
      if (!host || !host.call) return Promise.reject(new Error('alone'));
      if (!quiet) wait(1);
      const over = function () { if (!quiet) wait(-1); };
      return Promise.resolve().then(function () { return host.call('POST', '/v1/lab/' + path, { game: 'teselo', ...body }); }).then(function (r) {
        over();
        if (!r || typeof r.ok !== 'boolean') throw new Error('no answer');
        return r;
      }, function (e) { over(); throw e; });
    },
    // -> how much was really paid: the game may give less than n
    coins: function (n) {
      if (!host || !host.coins || !n || n < 0) return 0;
      let real = 0;
      try { real = host.coins(n); } catch (e) { return 0; }   // the game could not pay
      return Number.isFinite(real) ? real : n;
    },
    coinsText: function (n) { return T(n === 1 ? 'coin1' : 'coins', { n: n }); },
    sfx: function (name) { if (host && host.sfx) host.sfx(name); },
    close: function () { if (host && host.close) host.close(); else if (root.history.length > 1) root.history.back(); },
    alone: !host,
    load: function (k) {
      if (key(k) in mem) return mem[key(k)];   // this visit's copy first: a full storage still answers with the old one
      try { return JSON.parse(root.localStorage.getItem(key(k))); } catch (e) { return null; }
    },
    save: function (k, v) {
      mem[key(k)] = v;
      try { root.localStorage.setItem(key(k), JSON.stringify(v)); } catch (e) { /* a full or closed storage: kept for this visit */ }
    }
  };
}(typeof window === 'undefined' ? globalThis : window));

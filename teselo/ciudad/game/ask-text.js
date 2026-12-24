/* Teselo 1.9.0 L8 F1 «¿Lo ganas tú?»: the words that the game (ask.js) and the friend's web page (products/tools/web_city/ayuda.js) both say.
 *   TzAskText(lang) -> { left(n), can(n), todo(game), who, message(n), pass, won, sent, answer, again, hard, helped(n), how, build, noFit, noMoves, drag }
 *   TzAskText.WHO   the six faces: a face is its place here, from 1 (0 = none). Pictures: mundo/art/street/nb-<id>.webp */
(function (root) {
  'use strict';
  const WHO = ['marta', 'julian', 'wei', 'fatima', 'ramon', 'lucia'];
  const DO = {
    lines: ['Completa {n} fila o columna', 'Completa {n} filas o columnas', 'Fill {n} row or column', 'Fill {n} rows or columns', 'Complete {n} linha ou coluna', 'Complete {n} linhas ou colunas'],
    score: ['Haz {n} punto', 'Haz {n} puntos', 'Score {n} point', 'Score {n} points', 'Faça {n} ponto', 'Faça {n} pontos'],
    gems: ['Recoge {n} diamante', 'Recoge {n} diamantes', 'Collect {n} gem', 'Collect {n} gems', 'Colete {n} diamante', 'Colete {n} diamantes'],
    ice: ['Rompe {n} hielo', 'Rompe {n} hielos', 'Break {n} block of ice', 'Break {n} blocks of ice', 'Quebre {n} gelo', 'Quebre {n} gelos'],
    mosaic: ['Llena {n} casilla dorada', 'Llena {n} casillas doradas', 'Fill {n} gold square', 'Fill {n} gold squares', 'Preencha {n} casa dourada', 'Preencha {n} casas douradas'],
    balloons: ['Explota {n} globo', 'Explota {n} globos', 'Pop {n} balloon', 'Pop {n} balloons', 'Estoure {n} balão', 'Estoure {n} balões']
  };
  function words(lang) {
    const k = { es: 0, pt: 2 }[lang], at = k === undefined ? 1 : k, T = (es, en, pt) => [es, en, pt][at];
    const many = (n, l) => l[at * 2 + (n === 1 ? 0 : 1)].replace('{n}', n);
    return {
      left: (n) => many(n, ['Queda {n} movimiento', 'Quedan {n} movimientos', '{n} move left', '{n} moves left', 'Resta {n} jogada', 'Restam {n} jogadas']),
      can: (n) => many(n, ['Queda {n} movimiento y se puede ganar', 'Quedan {n} movimientos y se puede ganar', '{n} move left, and it can be won', '{n} moves left, and it can be won', 'Resta {n} jogada e dá para ganhar', 'Restam {n} jogadas e dá para ganhar']),
      todo(game) { const p = game.goalProgress(); return p && DO[p.type] ? many(Math.max(0, p.target - p.have), DO[p.type]) : ''; },
      ask: T('¿Lo ganas tú?', 'Can you win it?', 'Você consegue ganhar?'),
      message: (n) => many(n, ['No me sale este nivel de Teselo. ¿Lo ganas tú? Queda {n} movimiento.', 'No me sale este nivel de Teselo. ¿Lo ganas tú? Quedan {n} movimientos.',
        "I can't beat this level of Teselo. Can you? {n} move left.", "I can't beat this level of Teselo. Can you? {n} moves left.",
        'Não consigo passar deste nível do Teselo. Você consegue? Resta {n} jogada.', 'Não consigo passar deste nível do Teselo. Você consegue? Restam {n} jogadas.']),
      won: T('Lo has ganado', 'You won it', 'Você ganhou'),
      seen: T('Lo has ganado. Lo verá al abrir el juego.', 'You won it. They will see it when they open the game.', 'Você ganhou. A pessoa vai ver ao abrir o jogo.'),
      iWon: (n) => T('He ganado tu nivel {n} de Teselo: ', 'I won your level {n} of Teselo: ', 'Ganhei o seu nível {n} do Teselo: ').replace('{n}', n),
      who: T('¿Quién eres?', 'Who are you?', 'Quem é você?'), face: T('Cara', 'Face', 'Rosto'),
      answer: T('Mándale la respuesta', 'Send the answer', 'Envie a resposta'),
      again: T('Empezar otra vez', 'Start again', 'Começar de novo'),
      hard: T('No es fácil. ¿Se lo pasas a otra persona?', "It isn't easy. Pass it on to someone else?", 'Não é fácil. Quer passar para outra pessoa?'),
      pass: T('Pasar a otra persona', 'Pass it on', 'Passar para outra pessoa'),
      helped: (n) => T('Han ganado el nivel {n} por ti', 'Someone won level {n} for you', 'Ganharam o nível {n} para você').replace('{n}', n),
      how: T('Ver cómo', 'See how', 'Ver como'),
      gone: T('Este nivel ya no se puede abrir', "This level can't be opened any more", 'Este nível não pode mais ser aberto'),
      noFit: T('No cabe ninguna pieza', 'No piece fits', 'Nenhuma peça cabe'), noMoves: T('No quedan movimientos', 'No moves left', 'Não restam jogadas'),
      drag: T('Arrastra las piezas. Una fila o una columna llena se borra.', 'Drag the pieces. A full row or column is cleared.', 'Arraste as peças. Uma linha ou coluna cheia some.')
    };
  }
  words.WHO = WHO;
  if (typeof module !== 'undefined' && module.exports) module.exports = words; else root.TzAskText = words;
})(typeof window !== 'undefined' ? window : globalThis);

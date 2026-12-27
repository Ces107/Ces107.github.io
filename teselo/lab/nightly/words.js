// 1.5.1 nightly: the sentences of a rule set, es / en / pt, built from its parts.
(function (root) {
  'use strict';
  // every sentence has to be clear on its own: each one is shown alone, for a moment
  const V = {
    pop: ['Toca un grupo de fichas iguales para quitarlo', 'Tap a group of equal tiles to clear it', 'Toque em um grupo de peças iguais para tirá-lo'],
    pick: ['Toca una ficha para quitarla', 'Tap a tile to remove it', 'Toque em uma peça para tirá-la'],
    swap: ['Arrastra una ficha para cambiarla por la de al lado', 'Drag a tile to swap it with the one next to it', 'Arraste uma peça para trocá-la com a do lado'],
    slide: ['Arrastra una fila o una columna de fichas', 'Drag a row or a column of tiles', 'Arraste uma linha ou uma coluna de peças'],
    turn: ['Toca entre cuatro fichas para girarlas', 'Tap between four tiles to turn them', 'Toque entre quatro peças para girá-las'],
    paint: ['Toca una ficha y las de alrededor cambian de color', 'Tap a tile and the ones around it change colour', 'Toque em uma peça e as que estão em volta mudam de cor'],
    drop: ['Toca un hueco para poner la ficha grande de abajo', 'Tap an empty square to place the big tile below', 'Toque em um espaço vazio para pôr a peça grande de baixo'],
    push: ['Toca una flecha para meter la ficha grande de abajo', 'Tap an arrow to push in the big tile below', 'Toque em uma seta para empurrar a peça grande de baixo'],
    skate: ['Arrastra una ficha: resbala hasta que choca', 'Drag a tile: it slides until it hits something', 'Arraste uma peça: ela desliza até bater'],
  };
  const M = {
    tap: ['Un grupo más grande da más puntos', 'A bigger group gives more points', 'Um grupo maior dá mais pontos'],
    line3: ['Junta 3 fichas iguales en línea', 'Line up 3 equal tiles', 'Junte 3 peças iguais em linha'],
    line4: ['Junta 4 fichas iguales en línea', 'Line up 4 equal tiles', 'Junte 4 peças iguais em linha'],
    square: ['Forma un cuadrado con 4 fichas iguales', 'Make a square with 4 equal tiles', 'Forme um quadrado com 4 peças iguais'],
    group4: ['Junta 4 fichas iguales que se toquen', 'Get 4 equal tiles touching', 'Junte 4 peças iguais encostadas'],
    group5: ['Junta 5 fichas iguales que se toquen', 'Get 5 equal tiles touching', 'Junte 5 peças iguais encostadas'],
    group6: ['Junta 6 fichas iguales que se toquen', 'Get 6 equal tiles touching', 'Junte 6 peças iguais encostadas'],
    diag3: ['Junta 3 fichas iguales en diagonal', 'Get 3 equal tiles on a diagonal', 'Junte 3 peças iguais na diagonal'],
    run3: ['Pon en línea fichas con 1, 2 y 3 círculos, o 2, 3 y 4', 'Line up tiles with 1, 2 and 3 dots, or 2, 3 and 4', 'Ponha em linha peças com 1, 2 e 3 círculos, ou 2, 3 e 4'],
  };
  const E = {
    up: ['Al juntar fichas se forma una que vale más', 'Matched tiles become one tile worth more', 'Ao juntar peças, forma-se uma que vale mais'],
    blast: ['Al juntar fichas desaparecen también las de al lado', 'Matched tiles also clear the tiles next to them', 'Ao juntar peças, as do lado também somem'],
    stone: ['Al juntar fichas, esas fichas se vuelven piedras', 'Matched tiles turn into stones', 'Ao juntar peças, essas peças viram pedras'],
    tint: ['Al juntar fichas, las de al lado toman su color', 'Matched tiles give their colour to the tiles beside them', 'Ao juntar peças, as do lado ficam da mesma cor'],
  };
  const W = {
    gold: ['Las fichas con borde blanco dan el triple de puntos', 'Tiles with a white border give triple points', 'As peças com borda branca dão o triplo de pontos'],
    streak: ['Si ganas puntos en jugadas seguidas, cada una da más', 'Score on several moves in a row and each one gives more', 'Se você pontua em jogadas seguidas, cada uma dá mais'],
    spin: ['En cada jugada las fichas caen hacia otro lado', 'On every move the tiles fall towards another side', 'A cada jogada as peças caem para outro lado'],
    mirror: ['Tu jugada se repite en el otro lado del tablero', 'Your move is repeated on the other side of the board', 'Sua jogada se repete do outro lado do tabuleiro'],
    echo: ['Después de cada jugada se repite la jugada anterior', 'After each move, the move before it is repeated', 'Depois de cada jogada, a jogada anterior se repete'],
    rocks: ['Para romper una piedra, junta fichas a su lado', 'To break a stone, match tiles next to it', 'Para quebrar uma pedra, junte peças ao lado dela'],
  };
  const UI = {
    watch: ['Mira cómo se juega', 'See how it is played', 'Veja como se joga'], yours: ['Ahora juegas tú', 'Now you play', 'Agora você joga'], again: ['Jugar otra vez', 'Play again', 'Jogar de novo'], close: ['Volver', 'Back', 'Voltar'],
    of: ['de {n} puntos', 'of {n} points', 'de {n} pontos'], points: ['puntos', 'points', 'pontos'], coins: ['+{n} monedas', '+{n} coins', '+{n} moedas'], coin: ['+1 moneda', '+1 coin', '+1 moeda'],
    moves: ['Quedan {n} jugadas', '{n} moves left', 'Faltam {n} jogadas'], move1: ['Queda 1 jugada', '1 move left', 'Falta 1 jogada'],
    best: ['Tu récord de hoy: {n} puntos', 'Your best score today: {n} points', 'Seu recorde de hoje: {n} pontos'], record: ['Nuevo récord de hoy', 'New best score today', 'Novo recorde de hoje'],
    tomorrow: ['Mañana habrá un juego nuevo', 'There will be a new game tomorrow', 'Amanhã vai ter um jogo novo'], next: ['Jugar el juego nuevo', 'Play the new game', 'Jogar o jogo novo'],
    undo: ['Deshacer las últimas {n} jugadas', 'Undo the last {n} moves', 'Desfazer as últimas {n} jogadas'],
    sure: ['Pulsa otra vez para empezar la partida de cero', 'Press again to start the game over', 'Toque outra vez para recomeçar a partida'],
    crowd: ['Puesto {r} de {n} hoy', 'Place {r} of {n} today', 'Posição {r} de {n} hoje'],
  };
  function make(lang) {
    const k = ['es', 'en', 'pt'].indexOf(String(lang || 'es').slice(0, 2).toLowerCase()), i = k < 0 ? 1 : k, at = (o) => (o ? o[i] : '');
    return { v: (G) => at(V[G.v]), m: (G) => at(M[G.m]), e: (G) => at(E[G.e]), w: (w) => at(W[w]), ui: (k, o) => at(UI[k]).replace(/\{(\w)\}/g, (_, c) => o[c]), lang: ['es', 'en', 'pt'][i] };
  }
  if (typeof module === 'object' && module.exports) { module.exports = { make, V, M, E, W, UI }; } else { root.NightlyWords = make; }
})(typeof window === 'undefined' ? globalThis : window);

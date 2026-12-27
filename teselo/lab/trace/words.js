// Tu rastro: every word the game shows. es / en / pt
(function (root) {
  'use strict';
  const W = {
    name: ['Tu rastro', 'Your trail', 'Seu rastro'],
    drawing: ['Dibujo {n} de {m}', 'Drawing {n} of {m}', 'Desenho {n} de {m}'],
    first: ['Desliza el dedo para unir todos los puntos sin que el fuego te alcance', 'Slide your finger to join all the dots before the fire catches you', 'Deslize o dedo para ligar todos os pontos sem o fogo pegar você'],
    door: ['No puedes cruzar la línea azul hasta que se queme', 'You can’t cross the blue line until it burns', 'Você não pode cruzar a linha azul até ela queimar'],
    order: ['Une los puntos en el orden que quieras', 'Join the dots in any order you like', 'Ligue os pontos na ordem que quiser'],
    sure: ['Toca otra vez para volver a ese punto', 'Tap again to go back to that dot', 'Toque de novo para voltar a esse ponto'],
    back: ['Toca un punto y sigue desde ahí', 'Tap a dot and go on from there', 'Toque num ponto e continue dali'],
    score: ['Tu puntuación: {n}', 'Your score: {n}', 'Sua pontuação: {n}'], coins: ['+{n} monedas', '+{n} coins', '+{n} moedas'], coin: ['+1 moneda', '+1 coin', '+1 moeda'],
    finish: ['Terminar', 'Finish', 'Terminar'], once: ['Si terminas, ya no podrás mejorar tu puntuación de hoy', 'If you finish, you can’t improve today’s score', 'Se terminar, você não poderá melhorar a pontuação de hoje'],
    again: ['Jugar otra vez', 'Play again', 'Jogar de novo'], next: ['Siguiente', 'Next', 'Próximo'],
    send: ['Compartir', 'Share', 'Compartilhar'], best: ['Ver un camino más corto', 'See a shorter path', 'Ver um caminho mais curto'],
    path: ['Ver la solución', 'See the answer', 'Ver a solução'],
    tomorrow: ['Mañana habrá un dibujo nuevo', 'There will be a new drawing tomorrow', 'Amanhã vai ter um desenho novo'],
    newone: ['Jugar el dibujo nuevo', 'Play the new drawing', 'Jogar o desenho novo'],
    shared: ['Mi puntuación de hoy en el juego «Tu rastro» de Teselo: {n}', 'My score today in the game “Your trail” in Teselo: {n}', 'Minha pontuação de hoje no jogo “Seu rastro” do Teselo: {n}'], close: ['Volver', 'Back', 'Voltar'],
  };
  root.TraceWords = function (lang) {
    const l = String(lang || 'es').slice(0, 2), i = Math.max(0, ['es', 'en', 'pt'].indexOf(['es', 'en', 'pt'].includes(l) ? l : 'en'));
    return { i, lang: ['es', 'en', 'pt'][i], t: (k, o) => W[k === 'coins' && o.n === '1' ? 'coin' : k][i].replace(/\{(\w)\}/g, (_, c) => o[c]) };
  };
})(window);

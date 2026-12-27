// Radio: every word the game shows. es / en / pt
(function (root) {
  'use strict';
  const W = {
    name: ['Radio', 'Radio', 'Rádio'],
    intro: ['Escucha una radio en directo y busca su país en el mapa', 'Listen to a live radio station and find its country on the map', 'Ouça uma rádio ao vivo e encontre o país dela no mapa'],
    listen: ['Escuchar', 'Listen', 'Ouvir'],
    seek: ['Buscando una emisora', 'Looking for a station', 'Procurando uma emissora'],
    live: ['En directo', 'Live', 'Ao vivo'],
    count: ['Emisora {n} de 5', 'Station {n} of 5', 'Emissora {n} de 5'],
    find: ['Busca en el mapa: {n}', 'Find on the map: {n}', 'Procure no mapa: {n}'],
    nth: ['País {n} de 5', 'Country {n} of 5', 'País {n} de 5'],
    silent: ['Buscar países sin radio', 'Find countries without radio', 'Procurar países sem rádio'],
    ask: ['Toca el país de esta emisora', 'Tap the country of this station', 'Toque no país desta emissora'],
    here: ['Es aquí', 'It is here', 'É aqui'],
    zone: ['Acercar el mapa al país', 'Zoom in near the country', 'Aproximar o mapa do país'],
    near: ['El país de esta emisora está en esta parte del mapa', 'The country of this station is in this part of the map', 'O país desta emissora está nesta parte do mapa'],
    right: ['Has acertado el país', 'You got the country right', 'Você acertou o país'],
    far: ['Estabas a {n} km', 'You were {n} km away', 'Você estava a {n} km'],
    coins: ['+{n} monedas', '+{n} coins', '+{n} moedas'], coin: ['+1 moneda', '+1 coin', '+1 moeda'],
    next: ['Siguiente', 'Next', 'Próximo'],
    total: ['Has acertado {n} de 5 países', 'You got {n} of 5 countries right', 'Você acertou {n} de 5 países'],
    again: ['Jugar otra vez', 'Play again', 'Jogar de novo'],
    muted: ['El sonido del juego está apagado', 'The sound of the game is off', 'O som do jogo está desligado'],
    anyway: ['Escuchar la radio', 'Listen to the radio', 'Ouvir a rádio'],
    fail: ['No se ha podido cargar la radio. Comprueba tu conexión', 'The radio could not be loaded. Check your connection', 'Não foi possível carregar a rádio. Verifique sua conexão'],
    offline: ['No hay conexión a internet', 'There is no internet connection', 'Não há conexão com a internet'],
    retry: ['Reintentar', 'Try again', 'Tentar de novo'],
    close: ['Volver', 'Back', 'Voltar'],
  };
  // 12345 -> 12.345, four figures too (toLocaleString leaves them whole in Spanish)
  const group = (s, mark) => { let out = s.slice(-3); for (let i = s.length - 3; i > 0; i -= 3) { out = s.slice(Math.max(0, i - 3), i) + mark + out; } return out; };
  root.RadioWords = function (lang) {
    const l = String(lang || 'es').slice(0, 2), i = Math.max(0, ['es', 'en', 'pt'].indexOf(['es', 'en', 'pt'].includes(l) ? l : 'en'));
    return { i, lang: ['es', 'en', 'pt'][i], t: (k, n) => W[k][i].replace('{n}', n), num: (n) => group(String(n), i === 1 ? ',' : '.') };
  };
})(window);

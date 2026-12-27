// España en 1956: every word of the page. es / en / pt
window.Year56Words = function (I) {
  'use strict';
  const W = {
    title: ['España en 1956', 'Spain in 1956', 'Espanha em 1956'],
    first: ['Coloca cada trozo de la foto actual sobre la foto de 1956', 'Put each piece of today\'s photo on the photo from 1956', 'Coloque cada pedaço da foto atual sobre a foto de 1956'],
    places: ['Ver dónde van estos trozos', 'See where these pieces go', 'Ver onde vão estes pedaços'],
    marked: ['Arrastra un trozo y verás su sitio con un borde amarillo', 'Drag a piece and its place shows a yellow border', 'Arraste um pedaço e o lugar dele terá uma borda amarela'],
    step: ['Lugar {n} de {m}', 'Place {n} of {m}', 'Lugar {n} de {m}'], clean: ['Sin ningún fallo', 'Without a mistake', 'Sem nenhum erro'], slips: ['{n} fallos', '{n} mistakes', '{n} erros'], slip: ['1 fallo', '1 mistake', '1 erro'],
    now: ['Hoy', 'Today', 'Hoje'], next: ['Siguiente', 'Next', 'Próximo'],
    find: ['Buscar un pueblo o una ciudad', 'Search for a town or city', 'Procurar uma cidade'], none: ['No hay fotos de 1956 de ningún lugar con ese nombre', 'There are no photos from 1956 of any place with that name', 'Não há fotos de 1956 de nenhum lugar com esse nome'],
    move: ['Mueve el mapa hasta tu calle', 'Move the map to the street you want', 'Mova o mapa até a rua que quiser'], old: ['Ver esta zona en 1956', 'See this area in 1956', 'Ver esta área em 1956'],
    play: ['Jugar con esta foto', 'Play with this photo', 'Jogar com esta foto'], other: ['Buscar otro sitio', 'Search for another place', 'Procurar outro lugar'],
    blank: ['No hay foto de 1956 de esta zona', 'There is no photo from 1956 of this area', 'Não há foto de 1956 desta área'],
    load: ['Cargando las fotos', 'Loading the photos', 'Carregando as fotos'], fail: ['No se han podido cargar las fotos. Comprueba tu conexión', 'The photos could not be loaded. Check your connection', 'Não foi possível carregar as fotos. Verifique sua conexão'], retry: ['Reintentar', 'Try again', 'Tentar de novo'],
    coins: ['+{n} monedas', '+{n} coins', '+{n} moedas'], coin: ['+1 moneda', '+1 coin', '+1 moeda'], close: ['Volver', 'Back', 'Voltar'],
    all: ['Has completado los {n} lugares. Ahora busca tu pueblo', 'You have completed all {n} places. Now search for a town', 'Você completou os {n} lugares. Agora procure uma cidade'],
    by: ['Fotos: Instituto Geográfico Nacional, CC BY 4.0 scne.es', 'Photos: Instituto Geográfico Nacional (Spain), CC BY 4.0 scne.es', 'Fotos: Instituto Geográfico Nacional (Espanha), CC BY 4.0 scne.es']
  };
  return (k, n, m) => W[n === 1 && (k === 'coins' || k === 'slips') ? k.slice(0, -1) : k][I].replace('{n}', n).replace('{m}', m);
};

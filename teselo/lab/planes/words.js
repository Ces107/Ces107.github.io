// «Aviones»: every word on the screen, and the cities it can look at (the ids are the server's: gamekit-api lab_planes_data.py)
(function () {
  'use strict';
  const W = {
    name: ['Aviones', 'Planes', 'Aviões'],
    nth: ['Avión {n} de {m}', 'Plane {n} of {m}', 'Avião {n} de {m}'],
    place: ['Ciudad {n} de {m}', 'City {n} of {m}', 'Cidade {n} de {m}'],
    find: ['Toca el punto donde está {c}', 'Tap the dot where {c} is', 'Toque no ponto onde fica {c}'],
    found: ['¡Sí! Aquí está {c}', 'Yes! {c} is here', 'Sim! {c} fica aqui'],
    lost: ['No. {c} está aquí', 'No. {c} is here', 'Não. {c} fica aqui'],
    off: ['Sin conexión no podemos ver los aviones. Mientras, busca ciudades en el mapa.', 'We cannot see the planes without a connection. Meanwhile, find cities on the map.', 'Sem conexão não podemos ver os aviões. Enquanto isso, encontre cidades no mapa.'],
    cities: ['Has acertado {n} de {m} ciudades', 'You got {n} of {m} cities right', 'Você acertou {n} de {m} cidades'],
    seek: ['Buscar aviones', 'Look for planes', 'Procurar aviões'],
    trip: ['De {a} a {b}: {n} km', 'From {a} to {b}: {n} km', 'De {a} a {b}: {n} km'],
    now: ['Ahora mismo sobre {c}', 'Right now over {c}', 'Agora mesmo sobre {c}'],
    look: ['Buscando aviones sobre {c}', 'Looking for planes over {c}', 'Procurando aviões sobre {c}'],
    tap: ['Toca un avión', 'Tap a plane', 'Toque em um avião'],
    high: ['A {n} metros de altura', 'At a height of {n} feet', 'A {n} metros de altura'],
    to: ['¿A dónde va este avión?', 'Where is this plane going?', 'Para onde vai este avião?'],
    from: ['¿De dónde viene este avión?', 'Where is this plane coming from?', 'De onde vem este avião?'],
    fewer: ['Quitar una respuesta falsa', 'Remove a wrong answer', 'Tirar uma resposta errada'],
    toYes: ['¡Sí! El avión va a {c}', 'Yes! The plane is going to {c}', 'Sim! O avião vai para {c}'],
    toNo: ['No. El avión va a {c}', 'No. The plane is going to {c}', 'Não. O avião vai para {c}'],
    fromYes: ['¡Sí! El avión viene de {c}', 'Yes! The plane is coming from {c}', 'Sim! O avião vem de {c}'],
    fromNo: ['No. El avión viene de {c}', 'No. The plane is coming from {c}', 'Não. O avião vem de {c}'],
    coins: ['+{n} monedas', '+{n} coins', '+{n} moedas'],
    coin: ['+1 moneda', '+1 coin', '+1 moeda'],
    next: ['Siguiente', 'Next', 'Próximo'],
    end: ['Ver el resultado', 'See the result', 'Ver o resultado'],
    sum: ['Has acertado {n} de {m} aviones', 'You got {n} of {m} planes right', 'Você acertou {n} de {m} aviões'],
    sum1: ['Has acertado {n} de 1 avión', 'You got {n} of 1 plane right', 'Você acertou {n} de 1 avião'],
    again: ['Jugar otra vez', 'Play again', 'Jogar de novo'],
    empty: ['Ahora no encontramos aviones sobre {c}', 'We cannot find any planes over {c} right now', 'Agora não encontramos aviões sobre {c}'],
    down: ['No se han podido cargar los aviones. Comprueba tu conexión', 'The planes could not be loaded. Check your connection', 'Não foi possível carregar os aviões. Verifique sua conexão'],
    retry: ['Reintentar', 'Try again', 'Tentar de novo'],
    credit: ['Datos: adsb.lol (ODbL)', 'Data: adsb.lol (ODbL)', 'Dados: adsb.lol (ODbL)'],
    close: ['Volver', 'Back', 'Voltar']
  };
  const CITY = {
    madrid: ['Madrid', 'Madrid', 'Madri'], laspalmas: ['Las Palmas'], lisbon: ['Lisboa', 'Lisbon', 'Lisboa'], london: ['Londres', 'London', 'Londres'],
    paris: ['París', 'Paris', 'Paris'], berlin: ['Berlín', 'Berlin', 'Berlim'], amsterdam: ['Ámsterdam', 'Amsterdam', 'Amsterdã'], rome: ['Roma', 'Rome', 'Roma'],
    istanbul: ['Estambul', 'Istanbul', 'Istambul'], newyork: ['Nueva York', 'New York', 'Nova York'], miami: ['Miami'], chicago: ['Chicago'],
    losangeles: ['Los Ángeles', 'Los Angeles', 'Los Angeles'], toronto: ['Toronto'], mexico: ['Ciudad de México', 'Mexico City', 'Cidade do México'],
    bogota: ['Bogotá'], lima: ['Lima'], santiago: ['Santiago de Chile', 'Santiago', 'Santiago'], buenosaires: ['Buenos Aires'], saopaulo: ['São Paulo'],
    dubai: ['Dubái', 'Dubai', 'Dubai'], delhi: ['Delhi', 'Delhi', 'Délhi'], singapore: ['Singapur', 'Singapore', 'Singapura'], tokyo: ['Tokio', 'Tokyo', 'Tóquio'],
    sydney: ['Sídney', 'Sydney', 'Sydney']
  };
  const AT = {   // where each city is (the same places as the server's)
    madrid: [40.42, -3.7], laspalmas: [28.12, -15.43], lisbon: [38.72, -9.14], london: [51.51, -0.13], paris: [48.86, 2.35], berlin: [52.52, 13.4], amsterdam: [52.37, 4.9], rome: [41.9, 12.5], istanbul: [41.01, 28.98],
    newyork: [40.71, -74], miami: [25.77, -80.19], chicago: [41.88, -87.63], losangeles: [34.05, -118.24], toronto: [43.65, -79.38], mexico: [19.43, -99.13], bogota: [4.71, -74.07], lima: [-12.05, -77.04], santiago: [-33.45, -70.67],
    buenosaires: [-34.6, -58.38], saopaulo: [-23.55, -46.63], dubai: [25.2, 55.27], delhi: [28.61, 77.21], singapore: [1.35, 103.82], tokyo: [35.68, 139.76], sydney: [-33.87, 151.21]
  };
  const MORE = [   // more cities to find on the map when there is no connection
    [41.65, -0.88, 'Zaragoza', 'Zaragoza', 'Saragoça'], [39.47, -0.38, 'Valencia', 'Valencia', 'Valência'], [43.26, -2.93, 'Bilbao'], [42.6, -5.57, 'León'], [42.34, -3.7, 'Burgos'], [39.48, -6.37, 'Cáceres'],
    [38.99, -1.86, 'Albacete'], [38.99, -3.93, 'Ciudad Real'], [40.07, -2.14, 'Cuenca'], [43.46, -3.8, 'Santander'], [42.47, -2.45, 'Logroño'], [43.36, -5.85, 'Oviedo'], [38.35, -0.48, 'Alicante'], [37.39, -5.98, 'Sevilla', 'Seville', 'Sevilha'],
    [28.5, -13.86, 'Puerto del Rosario'], [27.81, -17.92, 'Valverde'], [28.68, -17.77, 'Santa Cruz de La Palma'], [3.14, 101.69, 'Kuala Lumpur'], [3.81, 103.33, 'Kuantan'], [0.51, 101.45, 'Pekanbaru']
  ];
  const BUSY = ['madrid', 'london', 'newyork', 'saopaulo', 'tokyo', 'dubai'];
  // the player's own city: the one that goes with the clock of the phone. Its location is never read
  const ZONES = {
    madrid: 'Europe/Madrid Africa/Ceuta Europe/Andorra', laspalmas: 'Atlantic/Canary Africa/El_Aaiun', lisbon: 'Europe/Lisbon Atlantic/Madeira Atlantic/Azores Africa/Casablanca',
    london: 'Europe/London Europe/Dublin Europe/Belfast Europe/Jersey Europe/Guernsey Europe/Isle_of_Man', paris: 'Europe/Paris Europe/Monaco Europe/Zurich Europe/Luxembourg',
    amsterdam: 'Europe/Amsterdam Europe/Brussels', berlin: 'Europe/Berlin Europe/Prague Europe/Vienna Europe/Copenhagen Europe/Warsaw Europe/Stockholm Europe/Oslo Europe/Budapest',
    rome: 'Europe/Rome Europe/Vatican Europe/San_Marino Europe/Malta Europe/Zagreb Europe/Ljubljana Africa/Tunis', istanbul: 'Europe/Istanbul Asia/Istanbul Europe/Athens Europe/Sofia Europe/Bucharest',
    newyork: 'America/New_York America/Detroit', miami: 'America/Havana America/Santo_Domingo America/Puerto_Rico America/Nassau America/Jamaica', chicago: 'America/Chicago America/Winnipeg America/Indiana/Indianapolis',
    losangeles: 'America/Los_Angeles America/Vancouver America/Tijuana America/Phoenix America/Denver America/Boise', toronto: 'America/Toronto America/Montreal America/Halifax',
    mexico: 'America/Mexico_City America/Monterrey America/Merida America/Cancun America/Guatemala America/El_Salvador America/Chihuahua America/Mazatlan America/Hermosillo',
    bogota: 'America/Bogota America/Caracas America/Panama America/Costa_Rica', lima: 'America/Lima America/Guayaquil America/La_Paz', santiago: 'America/Santiago America/Punta_Arenas',
    buenosaires: 'America/Buenos_Aires America/Argentina/* America/Montevideo America/Asuncion America/Cordoba',
    saopaulo: 'America/Sao_Paulo America/Bahia America/Fortaleza America/Recife America/Belem America/Maceio America/Campo_Grande America/Cuiaba America/Manaus America/Araguaina America/Porto_Velho',
    dubai: 'Asia/Dubai Asia/Muscat Asia/Qatar Asia/Riyadh Asia/Bahrain Asia/Kuwait', delhi: 'Asia/Kolkata Asia/Calcutta Asia/Karachi Asia/Kathmandu', singapore: 'Asia/Singapore Asia/Kuala_Lumpur Asia/Jakarta',
    tokyo: 'Asia/Tokyo Asia/Seoul', sydney: 'Australia/Sydney Australia/Melbourne Australia/Brisbane Australia/Hobart'
  };
  window.PlanesWords = function (lang) {
    const code = String(lang || 'es').slice(0, 2), I = Math.max(0, ['es', 'en', 'pt'].indexOf(['es', 'pt'].includes(code) ? code : 'en'));
    const pick = (l) => (l.length > 1 ? l[I] : l[0]);
    function own() {
      let z = '';
      try { z = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { z = ''; }
      const all = z.startsWith('America/Argentina/') ? 'America/Argentina/*' : z;
      return Object.keys(ZONES).find((c) => ZONES[c].split(' ').includes(all)) || ['madrid', 'london', 'saopaulo'][I];
    }
    return {
      lang: ['es', 'en', 'pt'][I], pick, own, busy: BUSY, at: AT, names: CITY, more: MORE, num: (n) => n.toLocaleString(['es', 'en', 'pt'][I]), city: (id) => pick(CITY[id]),
      t: (k, o) => W[k][I].replace(/\{(\w)\}/g, (_, x) => String((o || {})[x])),
      high: (ft) => { const n = I === 1 ? Math.round(ft / 500) * 500 : Math.round(ft * 0.3048 / 100) * 100; return W.high[I].replace('{n}', Math.max(100, n).toLocaleString(['es', 'en', 'pt'][I])); }
    };
  };
}());

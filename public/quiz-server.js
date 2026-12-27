// Quiz 1 na 1. Serwer losuje pytania i liczy punkty; klient nie zna odpowiedzi przed kliknięciem.
const crypto = require("crypto");
const WIN = 7, TIME = 7000;
// [pytanie, DOBRA, zła, zła]
const Q = [
  ["Stolica Australii?","Canberra","Sydney","Melbourne"],["Ile nóg ma pająk?","8","6","10"],
  ["Największy ocean?","Spokojny","Atlantycki","Indyjski"],["7 × 8 = ?","56","54","64"],
  ["Która planeta jest najbliżej Słońca?","Merkury","Wenus","Mars"],["Symbol chemiczny złota?","Au","Ag","Zl"],
  ["Kto napisał „Pana Tadeusza”?","Mickiewicz","Słowacki","Sienkiewicz"],["W którym roku była bitwa pod Grunwaldem?","1410","1385","1466"],
  ["Najwyższy szczyt Polski?","Rysy","Śnieżka","Giewont"],["Ile kości ma dorosły człowiek?","206","186","256"],
  ["Stolica Kanady?","Ottawa","Toronto","Montreal"],["Który ssak potrafi latać?","Nietoperz","Lotopałanka","Wydra"],
  ["Ile boków ma sześciokąt?","6","5","8"],["Najdłuższa rzeka w Polsce?","Wisła","Odra","Warta"],
  ["Jaki gaz rośliny pobierają z powietrza?","Dwutlenek węgla","Azot","Hel"],["Kto namalował „Mona Lisę”?","Leonardo da Vinci","Michał Anioł","Rafael"],
  ["Ile to 15% z 200?","30","15","35"],["W jakim kraju leżą piramidy w Gizie?","Egipt","Meksyk","Sudan"],
  ["Najszybsze zwierzę lądowe?","Gepard","Lew","Antylopa"],["Ile minut ma doba?","1440","1240","3600"],
  ["Stolica Japonii?","Tokio","Kioto","Osaka"],["Który pierwiastek ma symbol Fe?","Żelazo","Fluor","Fosfor"],
  ["Ilu graczy jednej drużyny jest na boisku w siatkówce?","6","5","7"],["Pierwszy człowiek na Księżycu?","Neil Armstrong","Jurij Gagarin","Buzz Aldrin"],
  ["Stolica Francji?", "Paryż", "Lyon", "Marsylia"],
  ["Stolica Włoch?", "Rzym", "Mediolan", "Neapol"],
  ["Stolica Hiszpanii?", "Madryt", "Barcelona", "Sewilla"],
  ["Stolica Niemiec?", "Berlin", "Monachium", "Hamburg"],
  ["Stolica Portugalii?", "Lizbona", "Porto", "Faro"],
  ["Stolica Grecji?", "Ateny", "Saloniki", "Patras"],
  ["Stolica Norwegii?", "Oslo", "Bergen", "Trondheim"],
  ["Stolica Szwecji?", "Sztokholm", "Göteborg", "Malmö"],
  ["Stolica Finlandii?", "Helsinki", "Tampere", "Turku"],
  ["Stolica Danii?", "Kopenhaga", "Aarhus", "Odense"],
  ["Stolica Czech?", "Praga", "Brno", "Ostrawa"],
  ["Stolica Słowacji?", "Bratysława", "Koszyce", "Żylina"],
  ["Stolica Węgier?", "Budapeszt", "Debreczyn", "Segedyn"],
  ["Stolica Austrii?", "Wiedeń", "Salzburg", "Graz"],
  ["Stolica Szwajcarii (siedziba władz)?", "Berno", "Zurych", "Genewa"],
  ["Stolica Turcji?", "Ankara", "Stambuł", "Izmir"],
  ["Stolica Egiptu?", "Kair", "Aleksandria", "Luksor"],
  ["Stolica Brazylii?", "Brasília", "Rio de Janeiro", "São Paulo"],
  ["Stolica Argentyny?", "Buenos Aires", "Córdoba", "Rosario"],
  ["Stolica USA?", "Waszyngton", "Nowy Jork", "Los Angeles"],
  ["Stolica Maroka?", "Rabat", "Casablanca", "Marrakesz"],
  ["Stolica Islandii?", "Reykjavík", "Akureyri", "Keflavík"],
  ["Stolica Irlandii?", "Dublin", "Cork", "Galway"],
  ["Stolica Litwy?", "Wilno", "Kowno", "Kłajpeda"],
  ["Stolica Łotwy?", "Ryga", "Tallinn", "Dyneburg"],
  ["W jakim kraju leży Machu Picchu?", "Peru", "Chile", "Boliwia"],
  ["W jakim kraju stoi Tadź Mahal?", "Indie", "Pakistan", "Iran"],
  ["W jakim mieście jest Koloseum?", "Rzym", "Ateny", "Werona"],
  ["W jakim mieście stoi Big Ben?", "Londyn", "Edynburg", "Dublin"],
  ["W jakim kraju leży fiord Geiranger?", "Norwegia", "Islandia", "Szkocja"],
  ["Na jakim kontynencie leży Sahara?", "Afryka", "Azja", "Australia"],
  ["Najwyższa góra świata?", "Mount Everest", "K2", "Kilimandżaro"],
  ["Najgłębsze jezioro świata?", "Bajkał", "Tanganika", "Jezioro Górne"],
  ["Największe państwo świata?", "Rosja", "Kanada", "Chiny"],
  ["Najmniejsze państwo świata?", "Watykan", "Monako", "San Marino"],
  ["Największa wyspa świata?", "Grenlandia", "Madagaskar", "Borneo"],
  ["Który kraj ma kształt buta?", "Włochy", "Grecja", "Chorwacja"],
  ["Jakie morze oblewa Polskę?", "Bałtyckie", "Północne", "Czarne"],
  ["Największe jezioro w Polsce?", "Śniardwy", "Mamry", "Łebsko"],
  ["Stolica województwa dolnośląskiego?", "Wrocław", "Opole", "Legnica"],
  ["W jakim mieście jest Neptun przy Długim Targu?", "Gdańsk", "Szczecin", "Gdynia"],
  ["Z czego słynie Toruń?", "Pierniki", "Oscypki", "Rogale świętomarcińskie"],
  ["W jakim mieście jest Wawel?", "Kraków", "Warszawa", "Sandomierz"],
  ["Ile województw ma Polska?", "16", "14", "18"],
  ["Jakie kolory ma flaga Polski (od góry)?", "Biały i czerwony", "Czerwony i biały", "Biały i niebieski"],
  ["Jaki liść jest na fladze Kanady?", "Klonu", "Dębu", "Lipy"],
  ["W którym roku wybuchła II wojna światowa?", "1939", "1914", "1945"],
  ["W którym roku skończyła się I wojna światowa?", "1918", "1920", "1916"],
  ["W którym roku był chrzest Polski?", "966", "996", "1025"],
  ["W którym roku upadł mur berliński?", "1989", "1991", "1985"],
  ["W którym roku Kolumb dotarł do Ameryki?", "1492", "1500", "1453"],
  ["W którym roku Polska weszła do Unii Europejskiej?", "2004", "1999", "2007"],
  ["Kto był pierwszym królem Polski?", "Bolesław Chrobry", "Mieszko I", "Kazimierz Wielki"],
  ["Kto „zastał Polskę drewnianą, a zostawił murowaną”?", "Kazimierz Wielki", "Władysław Łokietek", "Zygmunt Stary"],
  ["Kto dowodził pod Wiedniem w 1683 roku?", "Jan III Sobieski", "Stefan Batory", "Tadeusz Kościuszko"],
  ["W którym roku uchwalono Konstytucję 3 maja?", "1791", "1772", "1795"],
  ["Kto był pierwszym prezydentem USA?", "George Washington", "Abraham Lincoln", "Thomas Jefferson"],
  ["Która cywilizacja budowała piramidy w Gizie?", "Egipcjanie", "Rzymianie", "Majowie"],
  ["W którym roku zatonął Titanic?", "1912", "1905", "1923"],
  ["Kto opisał teorię względności?", "Albert Einstein", "Isaac Newton", "Niels Bohr"],
  ["Kto sformułował trzy zasady dynamiki?", "Isaac Newton", "Galileusz", "Archimedes"],
  ["Kto odkrył polon i rad razem z mężem?", "Maria Skłodowska-Curie", "Rosalind Franklin", "Lise Meitner"],
  ["Kto twierdził, że Ziemia krąży wokół Słońca?", "Mikołaj Kopernik", "Ptolemeusz", "Arystoteles"],
  ["Kto odkrył penicylinę?", "Alexander Fleming", "Louis Pasteur", "Robert Koch"],
  ["Symbol chemiczny wody?", "H2O", "CO2", "O2"],
  ["Symbol chemiczny srebra?", "Ag", "Au", "Sr"],
  ["Symbol chemiczny tlenu?", "O", "Tl", "Ox"],
  ["Symbol chemiczny sodu?", "Na", "So", "S"],
  ["Symbol chemiczny potasu?", "K", "P", "Po"],
  ["Najtwardszy naturalny minerał?", "Diament", "Kwarc", "Topaz"],
  ["Którego gazu jest najwięcej w powietrzu?", "Azot", "Tlen", "Dwutlenek węgla"],
  ["W ilu stopniach Celsjusza wrze woda na poziomie morza?", "100", "90", "120"],
  ["W ilu stopniach Celsjusza zamarza czysta woda?", "0", "-4", "4"],
  ["Największa planeta Układu Słonecznego?", "Jowisz", "Saturn", "Neptun"],
  ["Która planeta słynie z pierścieni?", "Saturn", "Mars", "Wenus"],
  ["Która planeta to „Czerwona Planeta”?", "Mars", "Jowisz", "Merkury"],
  ["Ile planet ma Układ Słoneczny?", "8", "9", "7"],
  ["Czym jest Słońce?", "Gwiazdą", "Planetą", "Kometą"],
  ["Co krąży wokół Ziemi jako naturalny satelita?", "Księżyc", "Wenus", "Słońce"],
  ["Który narząd pompuje krew?", "Serce", "Wątroba", "Płuca"],
  ["Największy narząd człowieka?", "Skóra", "Wątroba", "Mózg"],
  ["Która witamina powstaje w skórze pod wpływem słońca?", "D", "C", "B12"],
  ["Ile zębów ma dorosły (z ósemkami)?", "32", "28", "36"],
  ["Co przenoszą czerwone krwinki?", "Tlen", "Insulinę", "Impulsy"],
  ["Ile chromosomów ma zwykła komórka człowieka?", "46", "23", "48"],
  ["Największe zwierzę na Ziemi?", "Płetwal błękitny", "Słoń afrykański", "Rekin wielorybi"],
  ["Najwyższe zwierzę lądowe?", "Żyrafa", "Słoń", "Wielbłąd"],
  ["Ile nóg ma owad?", "6", "8", "4"],
  ["Ile serc ma ośmiornica?", "3", "1", "8"],
  ["Jakie zwierzę jada głównie bambus?", "Panda wielka", "Koala", "Leniwiec"],
  ["Co jedzą głównie koale?", "Liście eukaliptusa", "Bambus", "Banany"],
  ["Który ptak nie lata?", "Pingwin", "Jaskółka", "Orzeł"],
  ["Jak nazywa się młode żaby?", "Kijanka", "Larwa", "Narybek"],
  ["Który z nich to ssak?", "Delfin", "Rekin", "Tuńczyk"],
  ["Z czego pszczoły robią miód?", "Z nektaru", "Z wosku", "Z żywicy"],
  ["Ile garbów ma baktrian?", "2", "1", "3"],
  ["Które drzewo rodzi żołędzie?", "Dąb", "Buk", "Klon"],
  ["9 × 9 = ?", "81", "72", "99"],
  ["12 × 12 = ?", "144", "124", "154"],
  ["6 × 7 = ?", "42", "48", "36"],
  ["100 : 4 = ?", "25", "20", "40"],
  ["Pierwiastek z 64?", "8", "6", "16"],
  ["Pierwiastek ze 121?", "11", "12", "21"],
  ["2 do potęgi 5?", "32", "10", "25"],
  ["17 + 28 = ?", "45", "44", "55"],
  ["Połowa z 250?", "125", "120", "150"],
  ["25% z 80?", "20", "25", "16"],
  ["Ile stopni ma kąt prosty?", "90", "45", "180"],
  ["Suma kątów w trójkącie?", "180°", "360°", "90°"],
  ["Ile boków ma pięciokąt?", "5", "6", "4"],
  ["Ile boków ma ośmiokąt?", "8", "6", "10"],
  ["Która liczba jest pierwsza?", "13", "15", "21"],
  ["Liczba π to w przybliżeniu?", "3,14", "2,72", "1,62"],
  ["Jaka to rzymska liczba: X?", "10", "5", "50"],
  ["Jaka to rzymska liczba: L?", "50", "100", "500"],
  ["Ile sekund ma godzina?", "3600", "600", "6000"],
  ["Ile dni ma rok przestępny?", "366", "365", "364"],
  ["Ile tygodni ma rok (pełnych)?", "52", "48", "54"],
  ["Ile gramów ma kilogram?", "1000", "100", "10000"],
  ["Który miesiąc ma najmniej dni?", "Luty", "Kwiecień", "Listopad"],
  ["Kto napisał „Lalkę”?", "Bolesław Prus", "Eliza Orzeszkowa", "Henryk Sienkiewicz"],
  ["Kto napisał „Quo vadis”?", "Henryk Sienkiewicz", "Bolesław Prus", "Władysław Reymont"],
  ["Kto napisał „Chłopów”?", "Władysław Reymont", "Stefan Żeromski", "Maria Konopnicka"],
  ["Kto napisał „Balladynę”?", "Juliusz Słowacki", "Adam Mickiewicz", "Zygmunt Krasiński"],
  ["Kto napisał „Wesele”?", "Stanisław Wyspiański", "Aleksander Fredro", "Witold Gombrowicz"],
  ["Kto napisał „Zemstę”?", "Aleksander Fredro", "Cyprian Norwid", "Jan Kochanowski"],
  ["Kto napisał „Treny”?", "Jan Kochanowski", "Mikołaj Rej", "Ignacy Krasicki"],
  ["Kto napisał „Romea i Julię”?", "Szekspir", "Molier", "Goethe"],
  ["Kto stworzył Sherlocka Holmesa?", "Arthur Conan Doyle", "Agatha Christie", "Edgar Allan Poe"],
  ["Kto napisał „Małego Księcia”?", "Saint-Exupéry", "Juliusz Verne", "Victor Hugo"],
  ["Kto napisał sagę o Wiedźminie?", "Andrzej Sapkowski", "Stanisław Lem", "Jacek Dukaj"],
  ["Kto napisał „Solaris”?", "Stanisław Lem", "Isaac Asimov", "Andrzej Sapkowski"],
  ["Kto napisał „Akademię pana Kleksa”?", "Jan Brzechwa", "Julian Tuwim", "Kornel Makuszyński"],
  ["Kto napisał serię o Harrym Potterze?", "J.K. Rowling", "J.R.R. Tolkien", "C.S. Lewis"],
  ["Kto napisał „Władcę Pierścieni”?", "J.R.R. Tolkien", "George R.R. Martin", "C.S. Lewis"],
  ["Kto namalował „Bitwę pod Grunwaldem”?", "Jan Matejko", "Józef Chełmoński", "Jacek Malczewski"],
  ["Kto namalował „Słoneczniki”?", "Vincent van Gogh", "Claude Monet", "Pablo Picasso"],
  ["Kto skomponował „Cztery pory roku”?", "Vivaldi", "Mozart", "Bach"],
  ["W jakim kraju urodził się Chopin?", "Polska", "Francja", "Austria"],
  ["Który kompozytor tworzył mimo głuchoty?", "Beethoven", "Haydn", "Schubert"],
  ["Ile strun ma klasyczna gitara?", "6", "4", "8"],
  ["Ile strun mają skrzypce?", "4", "5", "6"],
  ["Który instrument ma czarne i białe klawisze?", "Fortepian", "Harfa", "Flet"],
  ["Ilu piłkarzy jednej drużyny gra na boisku?", "11", "10", "12"],
  ["Ile trwa podstawowy czas meczu piłki nożnej?", "90 minut", "80 minut", "100 minut"],
  ["Ilu koszykarzy jednej drużyny jest na parkiecie?", "5", "6", "7"],
  ["W jakim sporcie jest szach-mat?", "Szachy", "Warcaby", "Brydż"],
  ["Co ile lat są letnie igrzyska olimpijskie?", "4", "2", "5"],
  ["Ile kół jest na fladze olimpijskiej?", "5", "4", "6"],
  ["W jakim sporcie słynął Adam Małysz?", "Skoki narciarskie", "Biegi narciarskie", "Biathlon"],
  ["W jakim sporcie słynie Iga Świątek?", "Tenis", "Siatkówka", "Pływanie"],
  ["W jakim sporcie gra Robert Lewandowski?", "Piłka nożna", "Piłka ręczna", "Koszykówka"],
  ["Jaką dyscyplinę uprawiała Anita Włodarczyk?", "Rzut młotem", "Pchnięcie kulą", "Rzut oszczepem"],
  ["Gdzie gra się w Wimbledon?", "W Londynie", "W Paryżu", "W Nowym Jorku"],
  ["Ile punktów daje dalszy rzut w koszykówce (zza linii)?", "3", "2", "4"],
  ["Z jakiego kraju pochodzi pizza?", "Włochy", "USA", "Hiszpania"],
  ["Z jakiego kraju pochodzi sushi?", "Japonia", "Chiny", "Korea"],
  ["Główny składnik guacamole?", "Awokado", "Ogórek", "Groszek"],
  ["Z czego robi się hummus?", "Z ciecierzycy", "Z soczewicy", "Z fasoli"],
  ["Z czego robi się tradycyjne tofu?", "Z soi", "Z ryżu", "Z mleka krowiego"],
  ["Z czego robi się czekoladę?", "Z kakaowca", "Z kawowca", "Z karobu"],
  ["Z czego powstaje tradycyjne wino?", "Z winogron", "Z jabłek", "Ze śliwek"],
  ["Z jakiego mleka jest włoska mozzarella di bufala?", "Bawolego", "Koziego", "Owczego"],
  ["Co barwi barszcz na czerwono?", "Buraki", "Pomidory", "Papryka"],
  ["Główny składnik bigosu?", "Kapusta", "Ziemniaki", "Fasola"],
  ["Która przyprawa jest żółta?", "Kurkuma", "Cynamon", "Kminek"],
  ["Kto założył Microsoft z Paulem Allenem?", "Bill Gates", "Steve Jobs", "Elon Musk"],
  ["Która firma produkuje iPhone’a?", "Apple", "Samsung", "Nokia"],
  ["Co oznacza skrót WWW?", "World Wide Web", "World Web Wide", "Wide World Web"],
  ["Ile bitów ma bajt?", "8", "4", "16"],
  ["Który to język programowania?", "Python", "HTTP", "JPEG"],
  ["Co to jest CPU?", "Procesor", "Dysk", "Monitor"],
  ["Kto wynalazł telefon (patent z 1876)?", "Alexander Graham Bell", "Thomas Edison", "Nikola Tesla"],
  ["Jaki kolor daje zmieszanie żółtej i niebieskiej farby?", "Zielony", "Fioletowy", "Pomarańczowy"],
  ["Jaki kolor daje zmieszanie czerwonej i żółtej farby?", "Pomarańczowy", "Brązowy", "Zielony"],
  ["Ile kolorów wymienia się zwykle w tęczy?", "7", "5", "9"],
  ["Ile pól ma szachownica?", "64", "100", "81"],
  ["Ile kart ma standardowa talia bez jokerów?", "52", "48", "54"],
  ["Ile ścian ma sześcienna kostka do gry?", "6", "8", "4"],
  ["Jak nazywa się uczucie strachu przed pająkami?", "Arachnofobia", "Klaustrofobia", "Akrofobia"],
  ["Jaka waluta obowiązuje w Japonii?", "Jen", "Juan", "Won"],
  ["Jaka waluta obowiązuje w Wielkiej Brytanii?", "Funt", "Euro", "Korona"],
  ["Jaka waluta obowiązuje w Szwajcarii?", "Frank", "Euro", "Korona"],
  ["Który język ma najwięcej rodzimych użytkowników?", "Chiński mandaryński", "Angielski", "Hindi"]
];
const ALL = [...Q, ...require("./quiz-questions")];
const games = new Map(); // room -> gra
const seen = new Map(); // clientId -> pytania już zadane tej osobie
const wins = new Map(); // para graczy -> { clientId: wygrane mecze }
const seenOf = id => seen.get(id) || seen.set(id, new Set()).get(id);
const winsOf = players => { const k = [...players].sort().join("|"); return wins.get(k) || wins.set(k, {}).get(k); };
function draw(players) {
  const sets = players.map(seenOf);
  let free = ALL.filter(q => !sets.some(s => s.has(q[0])));
  if (!free.length) { sets.forEach(s => s.clear()); free = ALL; }
  const q = free[crypto.randomInt(free.length)];
  sets.forEach(s => s.add(q[0]));
  return q;
}
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

module.exports = function quiz(io, socket) {
  const me = () => socket.data.clientId;
  const room = () => socket.data.state === "matched" ? socket.data.room : null;
  // gra ma sens tylko, gdy w pokoju są obie osoby
  const alive = r => (io.sockets.adapter.rooms.get(r)?.size || 0) > 1;

  function stop(r) { const g = games.get(r); if (g) clearTimeout(g.timer); games.delete(r); }
  function abort(r) { stop(r); io.to(r).emit("quiz:closed"); }
  function later(g, ms, fn) { clearTimeout(g.timer); g.timer = setTimeout(() => alive(g.room) ? fn() : abort(g.room), ms); }

  function ask(g) {
    const [text, ...opts] = draw(g.players);
    const answers = shuffle([...opts]);
    g.cur = { id: ++g.n, correct: answers.indexOf(opts[0]) };
    g.open = true;
    io.to(g.room).emit("quiz:question", { id: g.n, text, answers, time: TIME });
    later(g, TIME, () => finish(g, null, null));
  }

  function finish(g, by, choice) {
    g.open = false;
    let point = null;
    if (by) {
      point = choice === g.cur.correct ? by : g.players.find(p => p !== by);
      g.score[point]++;
    }
    const winner = point && g.score[point] >= WIN ? point : null;
    const w = winsOf(g.players);
    if (winner) w[winner] = (w[winner] || 0) + 1;
    io.to(g.room).emit("quiz:result", { correct: g.cur.correct, choice, by, point, score: g.score, winner, wins: w });
    if (winner) stop(g.room);
    else later(g, 2200, () => ask(g));
  }

  socket.on("quiz:invite", () => {
    const r = room();
    if (!r) return;
    const old = games.get(r);
    if (old && old.players) return;
    if (old && old.from !== me()) return start(r, old.from); // obie strony kliknęły
    games.set(r, { room: r, from: me() });
    socket.to(r).emit("quiz:invited");
  });

  socket.on("quiz:accept", () => {
    const r = room(), g = r && games.get(r);
    if (g && !g.players && g.from !== me()) start(r, g.from);
  });

  function start(r, other) {
    const players = [other, me()];
    const g = { room: r, players, score: { [players[0]]: 0, [players[1]]: 0 }, n: 0 };
    games.set(r, g);
    io.to(r).emit("quiz:start", { target: WIN, score: g.score, wins: winsOf(players) });
    later(g, 2400, () => ask(g));
  }

  socket.on("quiz:answer", d => {
    const r = room(), g = r && games.get(r);
    if (!g || !g.open || !d || d.id !== g.cur.id || ![0, 1, 2].includes(d.choice)) return;
    if (g.players.includes(me())) finish(g, me(), d.choice); // liczy się pierwsze kliknięcie
  });

  // Rozłączenie kończy grę, żeby nie kręciła się bez rywala i nie blokowała nowej.
  socket.on("disconnect", () => {
    const r = room();
    if (!r || !games.has(r)) return;
    stop(r);
    socket.to(r).emit("quiz:closed");
  });

  socket.on("quiz:quit", () => {
    const r = room();
    if (!r) return;
    stop(r);
    io.to(r).emit("quiz:closed");
  });
};

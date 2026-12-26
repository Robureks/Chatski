// Quiz 1 na 1. Serwer losuje pytania i liczy punkty; klient nie zna odpowiedzi przed kliknięciem.
const crypto = require("crypto");
const WIN = 7, TIME = 10000;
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
  ["Ilu graczy jednej drużyny jest na boisku w siatkówce?","6","5","7"],["Pierwszy człowiek na Księżycu?","Neil Armstrong","Jurij Gagarin","Buzz Aldrin"]
];
const games = new Map(); // room -> gra
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

module.exports = function quiz(io, socket) {
  const me = () => socket.data.clientId;
  const room = () => socket.data.state === "matched" ? socket.data.room : null;
  const alive = r => io.sockets.adapter.rooms.has(r);

  function stop(r) { const g = games.get(r); if (g) clearTimeout(g.timer); games.delete(r); }
  function later(g, ms, fn) { clearTimeout(g.timer); g.timer = setTimeout(() => alive(g.room) ? fn() : stop(g.room), ms); }

  function ask(g) {
    if (!g.deck.length) g.deck = shuffle([...Q]);
    const [text, ...opts] = g.deck.pop();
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
    io.to(g.room).emit("quiz:result", { correct: g.cur.correct, choice, by, point, score: g.score, winner });
    if (winner) later(g, 100, () => stop(g.room));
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
    const g = { room: r, players, score: { [players[0]]: 0, [players[1]]: 0 }, deck: [], n: 0 };
    games.set(r, g);
    io.to(r).emit("quiz:start", { target: WIN, score: g.score });
    later(g, 2400, () => ask(g));
  }

  socket.on("quiz:answer", d => {
    const r = room(), g = r && games.get(r);
    if (!g || !g.open || !d || d.id !== g.cur.id || ![0, 1, 2].includes(d.choice)) return;
    if (g.players.includes(me())) finish(g, me(), d.choice); // liczy się pierwsze kliknięcie
  });

  socket.on("quiz:quit", () => {
    const r = room();
    if (!r) return;
    stop(r);
    io.to(r).emit("quiz:closed");
  });
};

(function () {
  const socket = window.getChatSocket && window.getChatSocket();
  const screen = document.getElementById("chatScreen");
  if (!socket || !screen) return;

  const css = document.createElement("style");
  css.textContent = `
  #qz{position:fixed;inset:0;z-index:100000;display:none;align-items:center;justify-content:center;padding:14px;background:rgba(5,8,16,.7);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}
  #qz.on{display:flex}
  #qz .card{box-sizing:border-box;width:100%;max-width:420px;max-height:92vh;overflow:auto;display:flex;flex-direction:column;align-items:center;gap:10px;padding:18px;border-radius:26px;background:#3a0ca3;color:#fff;font-family:system-ui;text-align:center;box-shadow:0 30px 80px rgba(0,0,0,.5)}
  #qz .card>*{flex-shrink:0}
  #qz .sc{display:flex;gap:12px;font-weight:800;font-size:14px}
  #qz .sc div{padding:6px 16px;border-radius:14px;background:#f72585;min-width:90px}
  #qz .sc div+div{background:#0077b6}
  #qz .sc b{display:block;font-size:24px}
  #qz .tally{font-weight:700;background:#0004;border-radius:10px;padding:8px 14px}#qz .tally[hidden]{display:none}
  #qz .bar{width:100%;height:8px;border-radius:9px;background:#0004;overflow:hidden}
  #qz .bar i{display:block;height:100%;background:#ffd60a;transform-origin:left}
  #qz h2{margin:0;font-size:19px;color:#fff}
  #qz .an{display:grid;gap:9px;width:100%}
  #qz .an button{border:0;border-radius:14px;padding:12px;font:800 16px system-ui;color:#fff;cursor:pointer;box-shadow:0 6px 0 #0005}
  #qz .an button:nth-child(1){background:#e5383b}#qz .an button:nth-child(2){background:#1565c0}#qz .an button:nth-child(3){background:#9d4edd}
  #qz .an button:active{transform:translateY(5px);box-shadow:0 1px 0 #0005}
  #qz .an button.ok{background:#15803d;outline:5px solid #fff;animation:qzPop .4s}
  #qz .an button.bad{animation:qzShake .4s;filter:grayscale(.7)}
  #qz .an button:disabled{cursor:default}
  #qz .msg{font-weight:900;font-size:18px;min-height:24px;animation:qzPop .4s}
  #qz .top{align-self:stretch;display:flex;align-items:center;gap:8px}#qz .top b{margin-right:auto;font-size:19px}
  #qz .top button{width:34px;height:34px;border-radius:11px;border:1px solid #fff5;background:#fff2;color:#fff;font-size:16px;cursor:pointer;display:flex;flex-shrink:0;align-items:center;justify-content:center;padding:0;line-height:1;text-align:center}
  #qz .go{border:0;border-radius:99px;padding:14px 30px;font:800 18px system-ui;background:#ffd60a;color:#1b0b33;cursor:pointer}
  .qzC{position:fixed;top:-12px;width:10px;height:16px;z-index:100001;pointer-events:none;animation:qzFall 1.6s ease-in forwards}
  @keyframes qzPop{50%{transform:scale(1.12)}}
  @keyframes qzShake{25%{transform:translateX(-10px)}75%{transform:translateX(10px)}}
  @keyframes qzFall{to{transform:translateY(105vh) rotate(720deg)}}
  @media (prefers-reduced-motion:reduce){#qz *{animation:none!important}.qzC{display:none}}`;
  document.head.append(css);

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const box = el("div"); box.id = "qz"; box.setAttribute("role", "dialog");
  document.body.append(box);

  const myId = () => (socket.auth && socket.auth.clientId) || null;
  let score = {}, qid = 0, streak = 0, ac, wins = {}, showWins = false;

  function beep(...notes) {
    if (window.ChatskiGameSound && !window.ChatskiGameSound.on()) return;
    try {
      ac = ac || new AudioContext();
      notes.forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .09;
        o.type = "square"; o.frequency.value = f; g.gain.setValueAtTime(.06, t); g.gain.exponentialRampToValueAtTime(.001, t + .15);
        o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .16);
      });
    } catch {}
  }
  function confetti(n) {
    for (let i = 0; i < n; i++) {
      const c = el("i", "qzC");
      c.style.left = Math.random() * 100 + "vw";
      c.style.background = `hsl(${Math.random() * 360} 95% 60%)`;
      c.style.animationDelay = Math.random() * .4 + "s";
      document.body.append(c); setTimeout(() => c.remove(), 2200);
    }
  }
  let active = false, mini = false, winTimer; // mini = quiz trwa, ale okno jest schowane
  const gamesBtn = () => document.getElementById("gamesBtn");
  function show(...nodes) {
    const top = el("div", "top"), min = el("button", "", "—"), x = el("button", "", "✕");
    min.type = x.type = "button";
    min.title = "Zminimalizuj"; min.setAttribute("aria-label", "Zminimalizuj");
    x.title = "Zakończ quiz"; x.setAttribute("aria-label", "Zakończ quiz");
    min.onclick = () => { mini = true; box.classList.remove("on"); };
    x.onclick = () => { socket.emit("quiz:quit"); close(); };
    const cup = el("button", "", "🏆"), tally = el("div", "tally");
    cup.type = "button"; cup.title = "Wygrane mecze"; cup.setAttribute("aria-label", "Wygrane mecze");
    tally.hidden = !showWins; fillWins(tally);
    cup.onclick = () => { showWins = !showWins; tally.hidden = !showWins; };
    const title = el("b", "", " Quiz");
    title.insertAdjacentHTML("afterbegin", '<svg class="gi" style="--g:#f472b6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16v13h-9l-5 4v-4H4Z"/><path d="M9.500 8.500a2.500 2.500 0 1 1 3.500 2.300c-.7.3-1 .7-1 1.200M12 14.500v.01"/></svg>');
    const snd = el("button", "csg-snd"); snd.type = "button";
    window.ChatskiGameSound?.paint(snd); snd.onclick = () => window.ChatskiGameSound?.toggle();
    top.append(title, cup, snd, min, x);
    const card = el("div", "card");
    card.append(top, tally, ...nodes);
    box.replaceChildren(card); active = true;
    if (mini) gamesBtn()?.classList.add("csg-ping"); else box.classList.add("on");
  }
  function close() { clearTimeout(winTimer); active = mini = false; box.classList.remove("on"); gamesBtn()?.classList.remove("csg-ping"); }
  // Przycisk gier przywraca zminimalizowany quiz (zamiast otwierać listę gier).
  document.addEventListener("click", e => {
    if (!active || !mini || !e.target.closest?.("#gamesBtn")) return;
    e.stopPropagation();
    mini = false; box.classList.add("on"); gamesBtn().classList.remove("csg-ping");
  }, true);
  function fillWins(node) {
    const other = Object.keys(wins).find(k => k !== myId());
    node.textContent = `Wygrane mecze: Ty ${wins[myId()] || 0} · Rywal ${wins[other] || 0}`;
  }
  function scores() {
    const s = el("div", "sc");
    const other = Object.keys(score).find(k => k !== myId());
    [["Ty", score[myId()]], ["Rywal", score[other]]].forEach(([n, v]) => {
      const d = el("div", "", n); d.append(el("b", "", v || 0)); s.append(d);
    });
    return s;
  }

  window.ChatskiQuiz = { invite() {
    if (!socket.connected) return;
    beep(523); mini = false;
    show(el("h2", "", "Czekam, aż rozmówca przyjmie zaproszenie…"));
    socket.emit("quiz:invite");
  } };
  socket.on("quiz:invited", () => {
    mini = false;
    const go = el("button", "go", "Gramy!");
    go.onclick = () => { beep(523, 784); socket.emit("quiz:accept"); };
    show(el("h2", "", "Rywal wyzywa Cię na quiz"), el("p", "", "Kto pierwszy kliknie, ten dostaje punkt. Zła odpowiedź daje punkt przeciwnikowi."), go);
    beep(660, 880);
  });
  socket.on("quiz:start", d => {
    score = d.score; wins = d.wins || {}; streak = 0;
    const m = el("div", "msg", "3");
    show(el("h2", "", `Gramy do ${d.target} punktów`), m);
    ["3", "2", "1"].forEach((t, i) => setTimeout(() => { m.textContent = t; beep(440 + i * 110); }, i * 750));
  });
  socket.on("quiz:question", q => {
    qid = q.id;
    const bar = el("div", "bar"), fill = el("i"); bar.append(fill);
    const list = el("div", "an");
    q.answers.forEach((a, i) => {
      const b = el("button", "", "ABC"[i] + ".  " + a); b.type = "button";
      b.onclick = () => { list.querySelectorAll("button").forEach(x => x.disabled = true); socket.emit("quiz:answer", { id: qid, choice: i }); };
      list.append(b);
    });
    show(scores(), bar, el("h2", "", q.text), list, el("div", "msg"));
    fill.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], { duration: q.time, fill: "forwards" });
    beep(880);
  });
  socket.on("quiz:result", r => {
    score = r.score; wins = r.wins || wins;
    const tally = box.querySelector(".tally"); if (tally) fillWins(tally);
    const buttons = box.querySelectorAll(".an button"), msg = box.querySelector(".msg");
    if (!msg) return;
    buttons.forEach(b => b.disabled = true);
    buttons[r.correct]?.classList.add("ok");
    if (r.choice !== null && r.choice !== r.correct) buttons[r.choice]?.classList.add("bad");
    box.querySelector(".bar i")?.getAnimations().forEach(a => a.pause());
    box.querySelector(".sc").replaceWith(scores());
    const mine = r.point === myId(), iClicked = r.by === myId();
    streak = mine ? streak + 1 : 0;
    if (r.point === null) msg.textContent = "⏰ Czas minął!";
    else if (mine) {
      msg.textContent = (iClicked ? "⚡ Byłeś pierwszy! +1" : "🎁 Rywal spudłował! +1") + (streak > 1 ? `  🔥 x${streak}` : "");
      beep(523, 659, 784, 1047); confetti(30 + streak * 10); navigator.vibrate?.(60);
    } else {
      msg.textContent = iClicked ? "💥 Pudło! Punkt dla rywala" : "😤 Rywal był szybszy";
      beep(300, 180); navigator.vibrate?.([40, 40, 40]);
    }
    if (r.winner) winTimer = setTimeout(() => {
      const again = el("button", "go", "Rewanż");
      again.onclick = () => { again.textContent = "Czekam na rywala…"; socket.emit("quiz:invite"); };
      const won = r.winner === myId();
      show(scores(), el("h2", "", won ? "🏆 Wygrywasz!" : "Tym razem wygrywa rywal"), again);
      if (won) { confetti(150); beep(523, 659, 784, 1047, 784, 1047); }
    }, 1500);
  });
  ["quiz:closed", "partner-left", "matched", "disconnect"].forEach(e => socket.on(e, close));
})();

// Przycisk "video": wysyła rozmówcy film z YouTube do mini odtwarzacza.
(function () {
  const socket = window.getChatSocket && window.getChatSocket();
  const screen = document.getElementById("chatScreen");
  const games = document.getElementById("gamesBtn");
  if (!socket || !screen || !games) return;
  const area = document.getElementById("chat");
  const $ = (tag, props) => Object.assign(document.createElement(tag), props);
  const imp = (el, styles) => { for (const k in styles) el.style.setProperty(k, styles[k], "important"); };

  document.head.appendChild($("style", { textContent: `
    #ytBox{position:fixed;z-index:900;display:none;background:#000;border:2px solid #818cf8;border-radius:14px;overflow:hidden}
    #ytBox iframe{display:block;width:100%;height:100%;border:0}
    #ytBox button{position:absolute;top:6px;right:6px;width:30px;height:30px;border:0;border-radius:9px;background:#000c;color:#fff;cursor:pointer}
    #ytBox .min{right:42px}
    #ytBox.mini{border:0;opacity:0;pointer-events:none;visibility:hidden}
    #ytBack{position:fixed;z-index:900;display:none;height:34px;border:2px solid #818cf8;border-radius:11px;background:#1a1c38;color:#fff;font:700 13px system-ui;cursor:pointer}
    #ytAsk{position:fixed;inset:0;z-index:100001;display:none;align-items:center;justify-content:center;padding:16px;background:#000b}
    @layer chatskiMenu{
    #ytAsk .card{--n:#8b9cf8;width:100%;max-width:380px;padding:20px;border-radius:20px;border:2px solid var(--n)!important;background:#17142b!important;color:#fff!important;box-shadow:0 0 10px var(--n),0 0 26px var(--n),inset 0 0 12px #8b9cf855!important;display:grid;gap:12px;font:500 14px system-ui,sans-serif}
    #ytAsk b{display:flex;align-items:center;justify-content:center;gap:8px;font-size:18px;color:inherit!important;-webkit-text-fill-color:currentColor!important}
    #ytAsk input,#ytAsk button{font:700 15px system-ui,sans-serif!important;padding:12px!important;border-radius:12px!important;border:2px solid!important;width:100%;box-sizing:border-box}
    #ytAsk input{border-color:#2dd4bf!important;background:#0f172a!important;color:#fff!important;-webkit-text-fill-color:#fff!important;box-shadow:0 0 9px #2dd4bf99!important}
    #ytAsk button{cursor:pointer}
    #ytAsk button.ok{border-color:#a5b4fc!important;background:#4338ca!important;color:#fff!important;-webkit-text-fill-color:#fff!important;box-shadow:0 0 12px #818cf8!important}
    #ytAsk button.x{border-color:#6b7280!important;background:transparent!important;color:#cbd5e1!important;-webkit-text-fill-color:#cbd5e1!important}
    #ytAsk small{text-align:center;color:inherit!important;-webkit-text-fill-color:currentColor!important}
    body.light-mode #ytAsk .card{--n:#e0188c;background:#fff!important;color:#1f1630!important;box-shadow:0 0 10px var(--n),0 0 26px var(--n),inset 0 0 12px #e0188c44!important}
    body.light-mode #ytAsk input{background:#fff!important;color:#111827!important;-webkit-text-fill-color:#111827!important}
    body.light-mode #ytAsk button.ok{border-color:#ff5cb8!important;background:#c0127a!important;box-shadow:0 0 12px #e0188c!important}
    body.light-mode #ytAsk button.x{color:#374151!important;-webkit-text-fill-color:#374151!important}
    }` }));

  const btn = $("button", { id: "videoBtn", type: "button", title: "Wyślij film z YouTube",
    innerHTML: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" style="display:block;flex:none"><path d="M8.5 5 19.5 12 8.5 19Z"/></svg>' });
  btn.setAttribute("aria-label", btn.title);
  games.after(btn);

  // Style inline z !important, bo arkusz strony mocno nadpisuje układ nagłówka.
  const header = games.parentElement;
  const place = (sel, column) => { const el = header.querySelector(":scope > " + sel); if (el) imp(el, { "grid-column": column }); };
  // Przyciski dźwięku i motywu są przenoszone do nagłówka później, więc układ poprawiamy przy każdej zmianie.
  const layout = () => {
    imp(header, { "grid-template-columns": "auto auto auto auto" });
    place("#gamesBtn", "1"); place("#soundBtn", "2"); place("#themeToggle", "4"); place("#onlineBox", "1 / 4"); place(".chat-menu-wrap", "4");
  };
  new MutationObserver(layout).observe(header, { childList: true });
  layout();
  imp(btn, { "grid-column": "3", "grid-row": "1", padding: "0", cursor: "pointer",
    display: "inline-flex", "align-items": "center", "justify-content": "center" });
  // Wygląd kopiowany z przycisku gier, żeby pasował w obu motywach.
  // W jasnym motywie ikona ma kolor ramki.
  const iconColor = s => document.body.classList.contains("light-mode") ? s.borderTopColor : s.color;
  const size = () => {
    const s = getComputedStyle(games);
    imp(btn, { width: s.width, height: s.height, "min-width": s.width, "border-radius": s.borderRadius,
      background: s.background, border: s.borderTopWidth + " solid " + s.borderTopColor, "box-shadow": s.boxShadow,
      color: iconColor(s), "-webkit-text-fill-color": iconColor(s) });
    // Stary arkusz wybiela ikony SVG, więc kolor ustawiamy też bezpośrednio na ikonie.
    imp(btn.querySelector("svg"), { color: iconColor(s), fill: iconColor(s) });
    imp(btn.querySelector("path"), { fill: iconColor(s), stroke: "none" });
  };

  const ask = $("div", { id: "ytAsk", innerHTML: '<div class="card"><b><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="M10 9v6l5-3Z"/></svg>Wyślij film rozmówcy</b><input type="url" placeholder="Wklej link z YouTube"><small></small><button class="ok">Wyślij film</button><button class="x">Anuluj</button></div>' });
  document.body.appendChild(ask);
  const input = ask.querySelector("input"), info = ask.querySelector("small");
  const close = () => { ask.style.display = "none"; };
  btn.onclick = () => { input.value = ""; info.textContent = ""; ask.style.display = "flex"; input.focus(); };
  ask.querySelector(".x").onclick = close;

  function videoId(text) {
    try {
      const u = new URL(/^https?:\/\//i.test(text) ? text : "https://" + text);
      const host = u.hostname.replace(/^(www|m|music)\./, "");
      let id = null;
      if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
      else if (host === "youtube.com") id = u.searchParams.get("v") || (u.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/) || [])[1];
      return /^[\w-]{11}$/.test(id || "") ? id : null;
    } catch (e) { return null; }
  }

  ask.querySelector(".ok").onclick = () => {
    const id = videoId(input.value.trim());
    if (!id) { info.textContent = "To nie wygląda na link do filmu z YouTube."; return; }
    info.textContent = "Wysyłam…";
    socket.timeout(5000).emit("youtube", id, (err, ok) => {
      if (!err && ok) { info.textContent = "Wysłano."; setTimeout(close, 700); }
      else info.textContent = "Nie udało się. Sprawdź, czy rozmowa trwa, i spróbuj za chwilę.";
    });
  };

  const box = $("div", { id: "ytBox" });
  document.body.appendChild(box);
  let timer = null, mini = false;
  const back = $("button", { id: "ytBack", type: "button", textContent: "▶ Pokaż film od rozmówcy", onclick: () => { mini = false; fit(); } });
  document.body.appendChild(back);
  function hide() {
    clearInterval(timer);
    mini = false; back.style.display = "none"; box.classList.remove("mini");
    box.style.display = "none"; box.innerHTML = "";
    if (area) area.style.removeProperty("padding-top");
  }
  function fit() {
    const r = area.getBoundingClientRect();
    if (!r.width) return hide(); // wyjście z ekranu czatu
    const h = Math.min(r.width * 9 / 16, r.height * 0.6);
    // Po zwinięciu odtwarzacz jest tylko ukryty (nie usunięty), więc dźwięk gra dalej.
    Object.assign(box.style, { display: "block", left: r.left + "px", top: r.top + "px", width: r.width + "px", height: h + "px" });
    box.classList.toggle("mini", mini);
    Object.assign(back.style, { display: mini ? "block" : "none", left: r.left + "px", top: r.top + "px", width: r.width + "px" });
    imp(area, { "padding-top": (mini ? 34 : h) + 8 + "px" });
  }
  socket.on("youtube", data => {
    if (!area || !data || data.sender === socket.id || !/^[\w-]{11}$/.test(data.id)) return;
    hide();
    const frame = $("iframe", { src: "https://www.youtube-nocookie.com/embed/" + data.id + "?playsinline=1", title: "Film od rozmówcy",
      allow: "encrypted-media; picture-in-picture; fullscreen", allowFullscreen: true, referrerPolicy: "strict-origin-when-cross-origin" });
    const x = $("button", { type: "button", textContent: "✕", title: "Zamknij film", onclick: hide });
    const min = $("button", { type: "button", className: "min", textContent: "—", title: "Zwiń (film gra dalej)", onclick: () => { mini = true; fit(); } });
    box.append(frame, min, x);
    fit();
    timer = setInterval(fit, 300);
  });
  socket.on("partner-left", () => { hide(); close(); });
  socket.on("partner-profile", hide);
  new ResizeObserver(size).observe(games);
  new MutationObserver(size).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  size();
})();

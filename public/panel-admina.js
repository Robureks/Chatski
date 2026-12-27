// Panel administratora w czacie (10 kliknięć w przycisk motywu albo #kolory):
// narzędzia moderatora i edytor grafiki w jednym miejscu.
(function () {
  "use strict";
  var BASE = (window.SERVER_URL || "").replace(/\/$/, "");
  var password = "";           // tylko w pamięci, znika po odświeżeniu strony
  var host = null, root = null, timer = null, hooks = {};
  var tab = "tools", list = "new";

  var STYLE =
    ":host{all:initial}*{box-sizing:border-box;font:15px/1.45 system-ui,sans-serif;color:#e5e7eb}" +
    ".screen{position:absolute;inset:0;overflow:auto;background:" +
      "radial-gradient(60% 45% at 12% 0%,rgba(99,102,241,.45),transparent 70%)," +
      "radial-gradient(55% 45% at 100% 18%,rgba(45,212,191,.28),transparent 70%)," +
      "radial-gradient(70% 55% at 50% 108%,rgba(236,72,153,.28),transparent 70%)," +
      "linear-gradient(160deg,#0b1026,#070a18 55%,#120a24)}" +
    ".grid,.glow{position:absolute;inset:0;overflow:hidden;pointer-events:none}" +
    ".grid{background-image:linear-gradient(rgba(165,180,252,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(165,180,252,.07) 1px,transparent 1px);background-size:34px 34px}" +
    ".glow::after{content:'';position:absolute;inset:0;background:radial-gradient(28% 22% at 70% 60%,rgba(129,140,248,.25),transparent 70%);animation:drift 16s ease-in-out infinite alternate}" +
    "@keyframes drift{to{transform:translate(-30%,-25%) scale(1.25)}}" +
    "@media (prefers-reduced-motion:reduce){.glow::after{animation:none}}" +
    ".wrap{position:relative;max-width:760px;margin:0 auto;padding:16px 12px 32px}" +
    ".top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}" +
    "h1{margin:0;font-size:22px;font-weight:700;background:linear-gradient(90deg,#a5b4fc,#5eead4,#f9a8d4);-webkit-background-clip:text;background-clip:text;color:transparent}" +
    "h2{margin:0 0 8px;font-weight:700}" +
    ".card,.stat{background:rgba(17,24,44,.75);border:1px solid rgba(165,180,252,.18);border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.28)}" +
    ".card{padding:14px;margin-bottom:12px}" +
    ".stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:12px}" +
    ".stat{padding:12px 6px;text-align:center}.stat b{display:block;font-size:30px;font-weight:700;color:#a5f3fc}.stat span{font-size:13px;color:#a8b0c8}" +
    "nav,.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}nav{margin-bottom:12px}.row{margin-top:8px}" +
    "button,select,input[type=text],input[type=password],textarea{border:1px solid rgba(165,180,252,.22);border-radius:10px;background:rgba(31,41,66,.9);padding:9px 12px}" +
    "button{cursor:pointer}button.on,button.primary{background:linear-gradient(135deg,#6366f1,#8b5cf6);border-color:transparent}" +
    "button.danger{background:#be123c}button.ok{background:#15803d}" +
    "button.big{display:block;width:100%;padding:20px;margin-bottom:12px;text-align:left;font-size:18px;font-weight:700;border-radius:16px}" +
    "button.big small{display:block;margin-top:4px;font-size:13px;font-weight:400;opacity:.85}" +
    "textarea,input[type=password],input.wide{width:100%}textarea{min-height:62px;resize:vertical}" +
    ".meta{font-size:13px;color:#a8b0c8;word-break:break-all}.warn{color:#fbbf24;font-weight:600}" +
    ".reason{display:inline-block;background:#9f1239;border-radius:6px;padding:2px 8px;font-size:13px;margin-right:6px}" +
    "pre{white-space:pre-wrap;word-break:break-word;background:rgba(5,8,20,.75);border-radius:10px;padding:10px;max-height:240px;overflow:auto;margin:10px 0;font:13px/1.4 ui-monospace,monospace}";

  function el(tag, attrs, text, parent) {
    var n = document.createElement(tag);
    for (var k in attrs || {}) n.setAttribute(k, attrs[k]);
    if (text !== undefined && text !== null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function button(text, cls, fn, parent) {
    var b = el("button", { type: "button", class: cls || "" }, text, parent);
    b.onclick = fn;
    return b;
  }

  function api(method, path, body) {
    var bytes = new TextEncoder().encode("admin:" + password), bin = "";
    bytes.forEach(function (x) { bin += String.fromCharCode(x); });
    var opts = { method: method, cache: "no-store", credentials: "omit", headers: { Authorization: "Basic " + btoa(bin) } };
    if (body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.headers["X-Requested-With"] = "chatski-admin";
      opts.body = JSON.stringify(body);
    }
    return fetch(BASE + "/admin/api/" + path, opts).then(function (r) {
      if (r.ok) return r.json();
      var e = new Error(
        r.status === 401 ? "Złe hasło." :
        r.status === 404 ? "Panel jest wyłączony: ustaw ADMIN_PASSWORD na serwerze." :
        r.status === 429 ? "Za dużo nieudanych prób. Spróbuj za 10 minut." : "Błąd serwera: " + r.status);
      e.status = r.status;
      throw e;
    });
  }
  function fail(e) { alert(e.message || "Brak połączenia z serwerem."); }

  function shell() {
    root.textContent = "";
    el("style", null, STYLE, root);
    var screen = el("div", { class: "screen" }, null, root);
    el("div", { class: "grid" }, null, screen);
    el("div", { class: "glow" }, null, screen);
    var wrap = el("div", { class: "wrap" }, null, screen);
    var top = el("div", { class: "top" }, null, wrap);
    el("h1", null, "Chatski · panel administratora", top);
    button("✕ Zamknij", "", function () {
      hide();
      // Po zamknięciu panelu rysunki i napisy admina znikają.
      if (window.ChatskiDraw && window.ChatskiDraw.wipe) window.ChatskiDraw.wipe();
    }, top);
    return wrap;
  }

  function login() {
    clearInterval(timer);
    var wrap = shell();
    var card = el("form", { class: "card" }, null, wrap);
    el("h2", null, "🔒 Zaloguj się", card);
    var input = el("input", { type: "password", placeholder: "Hasło administratora", "aria-label": "Hasło administratora", autocomplete: "current-password" }, null, card);
    var row = el("div", { class: "row" }, null, card);
    var go = el("button", { type: "submit", class: "primary" }, "Wejdź", row);
    var info = el("span", { class: "meta warn", role: "status" }, "", row);
    card.onsubmit = function (ev) {
      ev.preventDefault();
      if (!input.value) return;
      password = input.value;
      go.disabled = true;
      api("GET", "live").then(render).catch(function (e) {
        password = "";
        go.disabled = false;
        info.textContent = e.status ? e.message : "Brak połączenia z serwerem.";
      });
    };
    input.focus();
  }

  function render() {
    clearInterval(timer);
    var wrap = shell();
    var nav = el("nav", null, null, wrap);
    [["tools", "🛠 Narzędzia"], ["graphics", "🎨 Edytor grafiki"]].forEach(function (t) {
      button(t[1], t[0] === tab ? "on" : "", function () { tab = t[0]; render(); }, nav);
    });
    if (tab === "graphics") return graphics(wrap);
    tools(wrap);
  }

  function graphics(wrap) {
    var colors = button("🎨 Kolory", "big primary", function () { hide(); hooks.editor(); }, wrap);
    el("small", null, "Kolory każdego elementu i napisu, tryb jasny i ciemny", colors);
    var draw = button("🖌 Rysuj na ekranie rozmowy", "big", function () {
      if (window.ChatskiDraw) window.ChatskiDraw.admin(host);
    }, wrap);
    el("small", null, "Rysunki i napisy widoczne na żywo", draw);
  }

  function tools(wrap) {
    var stats = el("section", { class: "stats" }, null, wrap), values = {};
    [["online", "online"], ["searching", "szuka"], ["chats", "rozmów trwa"]].forEach(function (s) {
      var box = el("div", { class: "stat" }, null, stats);
      values[s[0]] = el("b", null, "–", box);
      el("span", null, s[1], box);
    });
    el("h2", null, "👥 Kto jest online", wrap);
    var genders = el("section", { class: "stats" }, null, wrap);
    [["women", "👩 kobiet"], ["men", "👨 mężczyzn"], ["random", "🎲 losowo"]].forEach(function (s) {
      var box = el("div", { class: "stat" }, null, genders);
      values[s[0]] = el("b", null, "–", box);
      el("span", null, s[1], box);
    });
    var note = el("div", { class: "meta" }, "", wrap);
    note.style.margin = "-4px 0 12px";
    function live() {
      if (!host || host.style.display === "none") return;
      api("GET", "live").then(function (d) {
        for (var k in values) values[k].textContent = d[k];
        note.textContent = "Bez wybranej płci: " + d.unknown + ". „Losowo” to osoby z taką opcją w polu „Szukam” (liczone też wg płci).";
      }).catch(function () {
        for (var k in values) values[k].textContent = "–";
      });
    }
    live();
    timer = setInterval(live, 5000);

    var ann = el("section", { class: "card" }, null, wrap);
    el("h2", null, "📢 Ogłoszenie dla wszystkich", ann);
    var text = el("textarea", { maxlength: "200", placeholder: "Np. Za 5 minut aktualizacja", "aria-label": "Treść ogłoszenia" }, null, ann);
    var row = el("div", { class: "row" }, null, ann);
    var send = button("Wyślij", "primary", function () {
      var t = text.value.trim();
      if (!t || !confirm("Wysłać ogłoszenie do wszystkich?")) return;
      send.disabled = true;
      api("POST", "announce", { text: t }).then(function (d) {
        text.value = "";
        info.textContent = "Wysłano. Połączonych: " + d.sent + ".";
      }).catch(fail).then(function () { send.disabled = false; });
    }, row);
    var cancel = button("✕ Usuń ogłoszenie", "danger", function () {
      cancel.disabled = true;
      api("POST", "announce/cancel", {}).then(function () {
        info.textContent = "Ogłoszenie usunięte z ekranów.";
      }).catch(fail).then(function () { cancel.disabled = false; });
    }, row);
    var info = el("span", { class: "meta" }, "Zobaczą je osoby, które mają teraz otwarty czat.", row);

    var nav = el("nav", null, null, wrap);
    var main = el("div", null, null, wrap);
    var counts = {};
    function load() {
      var wanted = list;
      api("GET", wanted === "bans" ? "bans" : "reports?status=" + wanted).then(function (d) {
        if (wanted !== list) return;
        if (d.counts) counts = d.counts;
        nav.textContent = "";
        [["new", "Nowe"], ["handled", "Załatwione"], ["dismissed", "Odrzucone"], ["all", "Wszystkie"], ["bans", "Bany"]].forEach(function (t) {
          var label = t[1] + (counts[t[0]] !== undefined ? " (" + counts[t[0]] + ")" : "");
          button(label, t[0] === list ? "on" : "", function () { list = t[0]; load(); }, nav);
        });
        main.textContent = "";
        var items = d.bans || d.reports;
        if (!items.length) el("div", { class: "card meta" }, "Nic tu nie ma.", main);
        items.forEach(function (x) { (d.bans ? ban : report)(x, main, load); });
      }).catch(function (e) { main.textContent = e.message || "Błąd ładowania."; });
    }
    load();
  }

  function short(id) { return id ? id.slice(0, 10) + "…" : "brak"; }
  function fmt(ts) { return new Date(ts).toLocaleString("pl-PL"); }

  function report(r, main, load) {
    var card = el("div", { class: "card" }, null, main);
    var head = el("div", null, null, card);
    el("span", { class: "reason" }, r.reason, head);
    el("span", { class: "meta" }, "#" + r.id + " · " + fmt(r.ts), head);
    el("div", { class: "meta" }, "zgłoszony: " + short(r.reported) + " · zgłaszający: " + short(r.reporter), card);
    var h = r.history;
    el("div", { class: h.total > 1 ? "meta warn" : "meta" },
      "Zgłoszenia na to urządzenie: " + h.total + " (od różnych osób: " + h.people + ") · z tego adresu IP: " + h.ip, card);
    if (r.note) el("div", { class: "meta" }, "notatka: " + r.note, card);
    var first = r.messages[0] && r.messages[0].sender;
    el("pre", null, r.messages.map(function (m) {
      return "[" + new Date(m.ts).toLocaleTimeString("pl-PL") + "] " + (m.sender === first ? "A" : "B") + " (" + m.kind + "): " + m.text;
    }).join("\n") || "(brak zapisanych wiadomości)", card);

    var why = el("input", { type: "text", class: "wide", maxlength: "300", placeholder: "Powód bana (opcjonalnie)", "aria-label": "Powód bana" }, null, card);
    var row = el("div", { class: "row" }, null, card);
    var days = el("select", { "aria-label": "Długość bana" }, null, row);
    [["1", "1 dzień"], ["7", "7 dni"], ["30", "30 dni"], ["0", "na stałe"]].forEach(function (o) {
      el("option", { value: o[0] }, o[1], days);
    });
    days.value = "7";
    function check(label) {
      var l = el("label", null, null, row), c = el("input", { type: "checkbox" }, null, l);
      c.checked = true;
      l.appendChild(document.createTextNode(" " + label));
      return c;
    }
    var device = check("urządzenie"), ip = check("adres IP");
    button("Zbanuj", "danger", function () {
      if (!confirm("Zbanować zgłoszonego użytkownika?")) return;
      api("POST", "reports/" + r.id + "/ban", { days: Number(days.value), banClient: device.checked, banIp: ip.checked, reason: why.value.trim() })
        .then(load).catch(fail);
    }, row);

    var row2 = el("div", { class: "row" }, null, card);
    [["handled", "Załatwione", "ok"], ["dismissed", "Odrzuć", ""], ["new", "Przywróć", ""]].forEach(function (s) {
      if (s[0] === r.status) return;
      button(s[1], s[2], function () {
        api("POST", "reports/" + r.id + "/status", { status: s[0] }).then(load).catch(fail);
      }, row2);
    });
  }

  function ban(b, main, load) {
    var card = el("div", { class: "card" }, null, main);
    el("div", null, (b.kind === "ip" ? "IP (hash) " : "Urządzenie ") + short(b.value), card);
    el("div", { class: "meta" }, (b.reason || "bez powodu") + " · od " + fmt(b.created_at) + " · " + (b.expires_at ? "do " + fmt(b.expires_at) : "na stałe"), card);
    button("Zdejmij bana", "ok", function () {
      api("POST", "bans/delete", { kind: b.kind, value: b.value }).then(load).catch(fail);
    }, el("div", { class: "row" }, null, card));
  }

  function hide() {
    clearInterval(timer);
    if (host) host.style.display = "none";
  }

  function open(h) {
    if (h) hooks = h;
    if (!host) {
      host = document.createElement("div");
      host.id = "adminPanel";
      host.style.cssText = "position:fixed;inset:0;z-index:2147483646";
      document.documentElement.appendChild(host);
      root = host.attachShadow({ mode: "open" });
      ["click", "pointerdown", "mousedown", "touchstart", "keydown", "keyup", "keypress"].forEach(function (n) {
        host.addEventListener(n, function (e) { e.stopPropagation(); });
      });
    }
    host.style.display = "";
    if (password) render(); else login();
  }

  window.ChatskiPanel = { open: open, password: function () { return password; } };
})();

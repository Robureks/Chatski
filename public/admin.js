"use strict";

// Panel moderatora pod /admin. Włącza się tylko, gdy ustawiona jest zmienna ADMIN_PASSWORD
// (ta sama, której używa zapis kolorów). Bez hasła trasy zwracają 404.

const crypto = require("crypto");
const express = require("express");

function digest(value) {
  return crypto.createHash("sha256").update(String(value)).digest();
}

function passwordMatches(given) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  return crypto.timingSafeEqual(digest(given), digest(expected));
}

module.exports = function mountAdmin(app, { store, getClientIp, onBan, getLive, announce }) {
  const failures = new Map(); // ip -> { count, resetAt }

  function tooManyFailures(ip) {
    const entry = failures.get(ip);
    if (!entry) return false;
    if (Date.now() > entry.resetAt) {
      failures.delete(ip);
      return false;
    }
    return entry.count >= 10;
  }

  function recordFailure(ip) {
    const entry = failures.get(ip);
    if (!entry || Date.now() > entry.resetAt) {
      failures.set(ip, { count: 1, resetAt: Date.now() + 10 * 60 * 1000 });
    } else {
      entry.count += 1;
    }
  }

  setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of failures) if (now > entry.resetAt) failures.delete(ip);
  }, 10 * 60 * 1000).unref();

  const router = express.Router();

  router.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");

    if (!process.env.ADMIN_PASSWORD) return res.sendStatus(404);

    const ip = getClientIp(req);
    if (tooManyFailures(ip)) return res.sendStatus(429);

    const header = req.headers.authorization || "";
    let password = "";

    if (header.startsWith("Basic ")) {
      const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
      password = decoded.slice(decoded.indexOf(":") + 1);
    }

    if (!password || !passwordMatches(password)) {
      recordFailure(ip);
      res.setHeader("WWW-Authenticate", 'Basic realm="Chatski admin", charset="UTF-8"');
      return res.sendStatus(401);
    }

    next();
  });

  // Zmiany wymagają nagłówka, którego strona z innej domeny nie może ustawić
  // bez zgody serwera (ochrona przed CSRF przy logowaniu Basic).
  function requireAjax(req, res, next) {
    if (req.get("X-Requested-With") !== "chatski-admin") return res.sendStatus(400);
    next();
  }

  const json = express.json({ limit: "10kb" });

  router.get("/", (req, res) => {
    const nonce = crypto.randomBytes(16).toString("base64");
    res.setHeader(
      "Content-Security-Policy",
      `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; ` +
      "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    );
    res.type("html").send(PAGE.replaceAll("__NONCE__", nonce));
  });

  router.get("/api/reports", (req, res) => {
    const status = ["new", "handled", "dismissed", "all"].includes(req.query.status)
      ? req.query.status
      : "new";
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    res.json({
      counts: store.reportCounts(),
      reports: store.listReports(status, limit, offset).map(r => ({ ...r, history: store.reportHistory(r) }))
    });
  });

  router.get("/api/live", (req, res) => {
    res.json(getLive());
  });

  router.post("/api/announce", requireAjax, json, (req, res) => {
    const text = req.body && typeof req.body.text === "string" ? req.body.text.trim().slice(0, 200) : "";
    if (!text) return res.sendStatus(400);
    res.json({ ok: true, sent: announce(text) });
  });

  router.post("/api/reports/:id/status", requireAjax, json, (req, res) => {
    const id = Number(req.params.id);
    const status = req.body && req.body.status;
    if (!Number.isInteger(id) || !["new", "handled", "dismissed"].includes(status)) {
      return res.sendStatus(400);
    }
    res.json({ ok: store.setReportStatus(id, status, req.body.note) });
  });

  // Ban na podstawie zgłoszenia: wartości bierzemy z bazy, a nie z żądania.
  router.post("/api/reports/:id/ban", requireAjax, json, (req, res) => {
    const id = Number(req.params.id);
    const report = Number.isInteger(id) ? store.getReport(id) : null;
    if (!report) return res.sendStatus(404);

    const body = req.body || {};
    const days = Number(body.days);
    const durationDays = Number.isFinite(days) && days > 0 ? Math.min(days, 3650) : null; // null = na stałe
    const reason = typeof body.reason === "string" && body.reason ? body.reason : `zgłoszenie #${id}: ${report.reason.split(":")[0]}`;

    const banned = [];

    if (body.banClient !== false && report.reported) {
      store.addBan("client", report.reported, reason, durationDays);
      banned.push("client");
    }
    if (body.banIp !== false && report.reported_ip_hash) {
      store.addBan("ip", report.reported_ip_hash, reason, durationDays);
      banned.push("ip");
    }

    store.setReportStatus(id, "handled", `ban: ${banned.join("+") || "brak danych"}${durationDays ? `, ${durationDays} dni` : ", na stałe"}`);
    onBan();

    res.json({ ok: true, banned });
  });

  router.get("/api/bans", (req, res) => {
    res.json({ bans: store.listBans() });
  });

  router.post("/api/bans/delete", requireAjax, json, (req, res) => {
    const { kind, value } = req.body || {};
    if ((kind !== "client" && kind !== "ip") || typeof value !== "string") return res.sendStatus(400);
    res.json({ ok: store.removeBan(kind, value) });
  });

  // Pusty tekst zdejmuje ogłoszenie z ekranów.
  router.post("/api/announce/cancel", requireAjax, json, (req, res) => {
    res.json({ ok: true, sent: announce("") });
  });

  app.use("/admin", router);
};

const PAGE = `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Chatski: moderacja</title>
<style nonce="__NONCE__">
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html { min-height: 100%; background: #070a18; }
  body { margin: 0; min-height: 100vh; font: 15px/1.45 system-ui, sans-serif; color: #e5e7eb; }
  .bg, .bg::before, .bg::after { position: fixed; inset: 0; pointer-events: none; }
  .bg { z-index: -1; overflow: hidden; background:
    radial-gradient(60% 45% at 12% 0%, rgba(99,102,241,.45), transparent 70%),
    radial-gradient(55% 45% at 100% 18%, rgba(45,212,191,.28), transparent 70%),
    radial-gradient(70% 55% at 50% 108%, rgba(236,72,153,.28), transparent 70%),
    linear-gradient(160deg, #0b1026, #070a18 55%, #120a24); }
  .bg::before { content: ""; background-image:
    linear-gradient(rgba(165,180,252,.07) 1px, transparent 1px),
    linear-gradient(90deg, rgba(165,180,252,.07) 1px, transparent 1px);
    background-size: 34px 34px; -webkit-mask-image: radial-gradient(circle at 50% 20%, #000, transparent 80%); mask-image: radial-gradient(circle at 50% 20%, #000, transparent 80%); }
  .bg::after { content: ""; background: radial-gradient(28% 22% at 70% 60%, rgba(129,140,248,.22), transparent 70%); animation: drift 16s ease-in-out infinite alternate; }
  @keyframes drift { to { transform: translate(-30%, -25%) scale(1.25); } }
  @media (prefers-reduced-motion: reduce) { .bg::after { animation: none; } }
  .wrap { max-width: 760px; margin: 0 auto; padding: 18px 12px 32px; }
  h1 { margin: 0 0 14px; font-size: 24px; letter-spacing: .3px; background: linear-gradient(90deg, #a5b4fc, #5eead4, #f9a8d4); -webkit-background-clip: text; background-clip: text; color: transparent; }
  h2 { margin: 0 0 8px; font-size: 15px; }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 12px; }
  .stat, .card { background: rgba(17,24,44,.72); border: 1px solid rgba(165,180,252,.18); border-radius: 16px; box-shadow: 0 10px 30px rgba(0,0,0,.28); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); }
  .stat { padding: 14px 8px; text-align: center; }
  .stat b { display: block; font-size: 30px; line-height: 1.1; color: #a5f3fc; font-variant-numeric: tabular-nums; }
  .stat span { color: #a8b0c8; font-size: 13px; }
  .card { padding: 14px; margin-bottom: 12px; }
  nav { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 12px; }
  nav button, select, button.act, input[type=text], textarea { font: inherit; color: inherit; border: 1px solid rgba(165,180,252,.2); border-radius: 10px; background: rgba(31,41,66,.85); padding: 9px 12px; }
  nav button, button.act { cursor: pointer; }
  nav button.on { background: linear-gradient(135deg, #6366f1, #8b5cf6); border-color: transparent; }
  textarea, input[type=text] { width: 100%; }
  textarea { min-height: 62px; resize: vertical; }
  .meta { color: #a8b0c8; font-size: 13px; word-break: break-all; }
  .reason { display: inline-block; background: #9f1239; border-radius: 6px; padding: 2px 8px; font-size: 13px; margin-right: 6px; }
  .history { margin-top: 6px; font-size: 13px; color: #a8b0c8; }
  .history.warn { color: #fbbf24; font-weight: 600; }
  pre { white-space: pre-wrap; word-break: break-word; background: rgba(5,8,20,.75); border-radius: 10px; padding: 10px; max-height: 260px; overflow: auto; margin: 10px 0; font: 13px/1.4 ui-monospace, monospace; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 8px; }
  button.act.primary { background: linear-gradient(135deg, #6366f1, #8b5cf6); }
  button.act.danger { background: #be123c; }
  button.act.ok { background: #15803d; }
  label { font-size: 14px; }
  .empty { text-align: center; color: #a8b0c8; padding: 40px 0; }
</style>
</head>
<body>
<div class="bg"></div>
<div class="wrap">
<h1>Chatski · panel administratora</h1>
<section class="stats">
  <div class="stat"><b id="sOnline">–</b><span>online</span></div>
  <div class="stat"><b id="sSearching">–</b><span>szuka</span></div>
  <div class="stat"><b id="sChats">–</b><span>rozmów trwa</span></div>
</section>
<section class="card">
  <h2>📢 Ogłoszenie dla wszystkich</h2>
  <textarea id="annText" maxlength="200" placeholder="Np. Za 5 minut aktualizacja" aria-label="Treść ogłoszenia"></textarea>
  <div class="row"><button type="button" class="act primary" id="annSend">Wyślij</button><span class="meta" id="annInfo">Zobaczą je osoby, które mają teraz otwarty czat.</span></div>
</section>
<nav id="tabs"></nav>
<main id="main"></main>
</div>
<script nonce="__NONCE__">
(function () {
  var main = document.getElementById("main");
  var tabs = document.getElementById("tabs");
  var current = "new";
  var counts = { new: 0, handled: 0, dismissed: 0 };

  var TABS = [
    ["new", "Nowe"], ["handled", "Załatwione"], ["dismissed", "Odrzucone"], ["all", "Wszystkie"], ["bans", "Bany"]
  ];

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) for (var k in attrs) node.setAttribute(k, attrs[k]);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function api(method, url, body) {
    var opts = { method: method, credentials: "same-origin", headers: {} };
    if (body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.headers["X-Requested-With"] = "chatski-admin";
      opts.body = JSON.stringify(body);
    }
    return fetch(url, opts).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  function fmt(ts) { return new Date(ts).toLocaleString("pl-PL"); }
  function short(id) { return id ? id.slice(0, 10) + "…" : "brak"; }

  function drawTabs() {
    tabs.textContent = "";
    TABS.forEach(function (t) {
      var label = t[1];
      if (counts[t[0]] !== undefined) label += " (" + counts[t[0]] + ")";
      var b = el("button", { type: "button", class: t[0] === current ? "on" : "" }, label);
      b.addEventListener("click", function () { current = t[0]; load(); });
      tabs.appendChild(b);
    });
  }

  function renderReport(r) {
    var card = el("div", { class: "card" });
    var top = el("div");
    top.appendChild(el("span", { class: "reason" }, r.reason));
    top.appendChild(el("span", { class: "meta" }, "#" + r.id + " · " + fmt(r.ts) + " · " + r.status));
    card.appendChild(top);
    card.appendChild(el("div", { class: "meta" }, "zgłoszony: " + short(r.reported) + " · zgłaszający: " + short(r.reporter)));
    var h = r.history;
    card.appendChild(el("div", { class: h.total > 1 ? "history warn" : "history" },
      "Zgłoszenia na to urządzenie: " + h.total + " (od różnych osób: " + h.people + ") · z tego adresu IP: " + h.ip));
    if (r.note) card.appendChild(el("div", { class: "meta" }, "notatka: " + r.note));

    var log = (r.messages || []).map(function (m) {
      var who = m.sender === (r.messages[0] && r.messages[0].sender) ? "A" : "B";
      return "[" + new Date(m.ts).toLocaleTimeString("pl-PL") + "] " + who + " (" + m.kind + "): " + m.text;
    }).join("\\n");
    card.appendChild(el("pre", null, log || "(brak zapisanych wiadomości)"));

    var days = el("select");
    [["1", "1 dzień"], ["7", "7 dni"], ["30", "30 dni"], ["0", "na stałe"]].forEach(function (o) {
      days.appendChild(el("option", { value: o[0] }, o[1]));
    });
    days.value = "7";

    var cbClient = el("input", { type: "checkbox", checked: "" });
    var cbIp = el("input", { type: "checkbox", checked: "" });
    var l1 = el("label"); l1.appendChild(cbClient); l1.appendChild(document.createTextNode(" urządzenie"));
    var l2 = el("label"); l2.appendChild(cbIp); l2.appendChild(document.createTextNode(" adres IP"));

    var why = el("input", { type: "text", maxlength: "300", placeholder: "Powód bana (opcjonalnie)", "aria-label": "Powód bana" });

    var banBtn = el("button", { type: "button", class: "act danger" }, "Zbanuj");
    banBtn.addEventListener("click", function () {
      if (!confirm("Zbanować zgłoszonego użytkownika?")) return;
      api("POST", "/admin/api/reports/" + r.id + "/ban", {
        days: Number(days.value), banClient: cbClient.checked, banIp: cbIp.checked, reason: why.value.trim()
      }).then(load).catch(function (e) { alert("Błąd: " + e.message); });
    });

    var whyRow = el("div", { class: "row" });
    whyRow.appendChild(why);
    card.appendChild(whyRow);

    var row = el("div", { class: "row" });
    [days, l1, l2, banBtn].forEach(function (n) { row.appendChild(n); });
    card.appendChild(row);

    var row2 = el("div", { class: "row" });
    [["handled", "Załatwione", "ok"], ["dismissed", "Odrzuć", ""], ["new", "Przywróć", ""]].forEach(function (s) {
      if (s[0] === r.status) return;
      var b = el("button", { type: "button", class: "act " + s[2] }, s[1]);
      b.addEventListener("click", function () {
        api("POST", "/admin/api/reports/" + r.id + "/status", { status: s[0] }).then(load);
      });
      row2.appendChild(b);
    });
    card.appendChild(row2);
    return card;
  }

  function renderBan(b) {
    var card = el("div", { class: "card" });
    card.appendChild(el("div", null, (b.kind === "ip" ? "IP (hash) " : "Urządzenie ") + short(b.value)));
    card.appendChild(el("div", { class: "meta" },
      (b.reason || "bez powodu") + " · od " + fmt(b.created_at) + " · " +
      (b.expires_at ? "do " + fmt(b.expires_at) : "na stałe")));
    var btn = el("button", { type: "button", class: "act ok" }, "Zdejmij bana");
    btn.addEventListener("click", function () {
      api("POST", "/admin/api/bans/delete", { kind: b.kind, value: b.value }).then(load);
    });
    var row = el("div", { class: "row" });
    row.appendChild(btn);
    card.appendChild(row);
    return card;
  }

  function load() {
    var p = current === "bans"
      ? api("GET", "/admin/api/bans").then(function (d) { return { bans: d.bans }; })
      : api("GET", "/admin/api/reports?status=" + current).then(function (d) { counts = d.counts; return { reports: d.reports }; });

    p.then(function (d) {
      drawTabs();
      main.textContent = "";
      var items = d.bans || d.reports;
      if (!items.length) main.appendChild(el("div", { class: "empty" }, "Nic tu nie ma."));
      items.forEach(function (x) { main.appendChild(d.bans ? renderBan(x) : renderReport(x)); });
    }).catch(function (e) {
      main.textContent = "Błąd ładowania: " + e.message;
    });
  }

  var ids = { online: "sOnline", searching: "sSearching", chats: "sChats" };
  function live() {
    if (document.hidden) return;
    api("GET", "/admin/api/live").then(function (d) {
      for (var k in ids) document.getElementById(ids[k]).textContent = d[k];
    }).catch(function () {
      for (var k in ids) document.getElementById(ids[k]).textContent = "–";
    });
  }

  var annText = document.getElementById("annText");
  var annSend = document.getElementById("annSend");
  annSend.addEventListener("click", function () {
    var text = annText.value.trim();
    if (!text || !confirm("Wysłać ogłoszenie do wszystkich?")) return;
    annSend.disabled = true;
    api("POST", "/admin/api/announce", { text: text }).then(function (d) {
      annText.value = "";
      document.getElementById("annInfo").textContent = "Wysłano. Połączonych: " + d.sent + ".";
    }).catch(function (e) { alert("Błąd: " + e.message); })
      .then(function () { annSend.disabled = false; });
  });

  live();
  setInterval(live, 5000);
  load();
})();
</script>
</body>
</html>`;

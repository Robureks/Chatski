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

module.exports = function mountAdmin(app, { store, getClientIp, onBan }) {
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
      reports: store.listReports(status, limit, offset)
    });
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
    const reason = typeof body.reason === "string" && body.reason ? body.reason : `zgłoszenie #${id}: ${report.reason}`;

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
  body { margin: 0; font: 15px/1.45 system-ui, sans-serif; background: #0b1020; color: #e5e7eb; }
  header { padding: 14px 16px; background: #121827; position: sticky; top: 0; z-index: 2; border-bottom: 1px solid #1f2937; }
  h1 { margin: 0 0 10px; font-size: 18px; }
  nav { display: flex; gap: 6px; flex-wrap: wrap; }
  nav button { background: #1f2937; color: inherit; border: 0; border-radius: 8px; padding: 8px 12px; font: inherit; }
  nav button.on { background: #4f46e5; }
  main { padding: 12px; max-width: 760px; margin: 0 auto; }
  .card { background: #121827; border: 1px solid #1f2937; border-radius: 12px; padding: 12px; margin-bottom: 12px; }
  .meta { color: #9ca3af; font-size: 13px; word-break: break-all; }
  .reason { display: inline-block; background: #7f1d1d; border-radius: 6px; padding: 2px 8px; font-size: 13px; margin-right: 6px; }
  pre { white-space: pre-wrap; word-break: break-word; background: #0b1020; border-radius: 8px; padding: 10px; max-height: 260px; overflow: auto; margin: 10px 0; font: 13px/1.4 ui-monospace, monospace; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 8px; }
  select, button.act { background: #1f2937; color: inherit; border: 0; border-radius: 8px; padding: 9px 12px; font: inherit; }
  button.danger { background: #b91c1c; }
  button.ok { background: #15803d; }
  label { font-size: 14px; }
  .empty { text-align: center; color: #9ca3af; padding: 40px 0; }
</style>
</head>
<body>
<header>
  <h1>Chatski: moderacja</h1>
  <nav id="tabs"></nav>
</header>
<main id="main"></main>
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

    var banBtn = el("button", { type: "button", class: "act danger" }, "Zbanuj");
    banBtn.addEventListener("click", function () {
      if (!confirm("Zbanować zgłoszonego użytkownika?")) return;
      api("POST", "/admin/api/reports/" + r.id + "/ban", {
        days: Number(days.value), banClient: cbClient.checked, banIp: cbIp.checked
      }).then(load).catch(function (e) { alert("Błąd: " + e.message); });
    });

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

  load();
})();
</script>
</body>
</html>`;

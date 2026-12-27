"use strict";

const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { Server } = require("socket.io");
const { openStore } = require("./db");
const mountAdmin = require("./admin");
const mountLegal = require("./legal");

// <helpers>
const PORT = Number(process.env.PORT) || 3000;

// Publiczny adres serwera (w produkcji HTTPS). MUSI być taki sam jak SERVER_URL w kliencie,
// bo po nim serwer rozpoznaje własne uploady jako obrazy.
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, "");

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VOICE_MS = 60 * 1000;

const GIPHY_MEDIA_HOST_RE = /^(media\d*|i)\.giphy\.com$/;
const OWN_UPLOAD_PATH_RE = /^\/uploads\/[a-f0-9]{32}\.gif$/;

// Typ obrazu rozpoznajemy po zawartości pliku, a nie po nagłówku Content-Type (który kłamie).
function detectImageType(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  const head6 = buf.toString("ascii", 0, 6);
  if (head6 === "GIF87a" || head6 === "GIF89a") return "gif";
  if (buf[0] === 0x89 && buf.toString("ascii", 1, 4) === "PNG") return "png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (buf.toString("ascii", 4, 12) === "ftypavif") return "avif";
  return null;
}

function safeUrl(value) {
  if (typeof value !== "string" || !value || value.length > 1000 || /\s/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

// GIF profilowy: wyłącznie https + serwery mediów Giphy (dokładne dopasowanie hosta,
// a nie includes("giphy.com"), które przepuszcza np. giphy.com.zly.pl).
function profileGif(value) {
  const url = safeUrl(value);
  if (!url || url.protocol !== "https:" || !GIPHY_MEDIA_HOST_RE.test(url.hostname)) return null;
  return url.href;
}

// Tylko takie adresy są renderowane przez klienta jako <img>. Reszta to zwykły tekst.
// Dzięki temu nikt nie podrzuci rozmówcy adresu własnego serwera, żeby poznać jego IP.
function isAllowedImageUrl(text) {
  const url = safeUrl(text);
  if (!url) return false;

  if (url.protocol === "https:" && GIPHY_MEDIA_HOST_RE.test(url.hostname)) {
    return url.pathname.startsWith("/media/");
  }

  const own = new URL(PUBLIC_URL);
  return (
    url.origin === own.origin &&
    OWN_UPLOAD_PATH_RE.test(url.pathname) &&
    url.search === ""
  );
}

// Zakaz linków w wiadomościach tekstowych. Własne GIF-y i GIF-y z Giphy
// (isAllowedImageUrl) sprawdzamy wcześniej i nie przechodzą przez ten filtr.
const LINK_TLDS =
  "com|pl|net|org|eu|io|ly|gg|tv|xyz|info|ru|de|cc|link|app|site|online|top|club|shop|ws|vip|fun|live|me|dev|page|click|store|biz";
const LINK_RE = new RegExp(
  "\\b(?:https?|ftp):\\/\\/|\\bwww\\s*\\.|" +
    "\\b[a-z0-9][a-z0-9-]*(?:\\.[a-z0-9-]+)*\\.(?:" + LINK_TLDS + ")(?![a-z0-9])|" +
    "\\b\\d{1,3}(?:\\.\\d{1,3}){3}\\b",
  "i"
);
// Po "sklejeniu" zapisów typu "wp . pl", "wp kropka pl", "wp[.]pl" sprawdzamy tylko
// najpopularniejsze końcówki, żeby nie łapać zwykłych zdań ("Super. Top!").
const LINK_RE_SPACED = /\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|pl|net|org|eu|io)(?![a-z0-9])/i;

function containsLink(text) {
  const plain = String(text || "");
  if (LINK_RE.test(plain)) return true;

  const squashed = plain
    .replace(/\s*[\[({]\s*\.\s*[\])}]\s*/g, ".")
    .replace(/\s*[\[({]?\s*\b(?:kropka|dot)\b\s*[\])}]?\s*/gi, ".")
    .replace(/\s*\.\s*/g, ".");

  return LINK_RE_SPACED.test(squashed);
}

// Prosty licznik: maksymalnie `limit` zdarzeń na okno `windowMs`.
function createLimiter(limit, windowMs) {
  let windowStart = 0;
  let count = 0;
  return () => {
    const now = Date.now();
    if (now - windowStart >= windowMs) {
      windowStart = now;
      count = 0;
    }
    count += 1;
    return count <= limit;
  };
}

function sanitizeClientId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{10,100}$/.test(value) ? value : null;
}

// ---------- adres IP klienta ----------
// Za proxy (Render, Cloudflare, nginx) ustaw TRUST_PROXY=1: wtedy bierzemy ostatni wpis
// z X-Forwarded-For (tak samo jak Express przy "trust proxy" = 1).
function normalizeIp(ip) {
  return String(ip || "").replace(/^::ffff:/, "");
}

function clientIpFrom(headers, fallback) {
  let ip = fallback;
  if (process.env.TRUST_PROXY === "1") {
    const xff = headers["x-forwarded-for"];
    if (typeof xff === "string" && xff) {
      const parts = xff.split(",").map(s => s.trim()).filter(Boolean);
      if (parts.length) ip = parts[parts.length - 1];
    }
  }
  return normalizeIp(ip);
}

// ---------- dozwolone originy (CORS) ----------
// Domyślnie: własny adres serwera (PUBLIC_URL), aplikacja Capacitor oraz to, co wpiszesz
// w ALLOWED_ORIGINS (po przecinku). Żądanie z tego samego hosta zawsze przechodzi.
function buildAllowedOrigins() {
  const set = new Set(["capacitor://localhost", "https://localhost", "http://localhost"]);

  try {
    const own = new URL(PUBLIC_URL);
    set.add(own.origin);
    if (own.hostname === "localhost") {
      set.add(`${own.protocol}//127.0.0.1${own.port ? ":" + own.port : ""}`);
    }
  } catch {
    // zły PUBLIC_URL: zostają pozostałe originy
  }

  for (const item of (process.env.ALLOWED_ORIGINS || "").split(",")) {
    const origin = item.trim().replace(/\/$/, "");
    if (origin) set.add(origin);
  }

  return set;
}

const allowedOrigins = buildAllowedOrigins();

function originAllowed(origin, host) {
  if (!origin) return true; // brak nagłówka: klient spoza przeglądarki albo to samo origin
  if (allowedOrigins.has(origin)) return true;
  try {
    return Boolean(host) && new URL(origin).host === host;
  } catch {
    return false;
  }
}

function toBuffer(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  if (value && value.type === "Buffer" && Array.isArray(value.data)) return Buffer.from(value.data);
  return null;
}
// </helpers>

const app = express();
require("./kolory-server")(app);
const server = http.createServer(app);

if (process.env.TRUST_PROXY === "1") {
  app.set("trust proxy", 1); // za nginx/Caddy/Cloudflare: poprawne req.ip
}

const io = new Server(server, {
  cors: {
    origin: (origin, callback) => callback(null, originAllowed(origin, null)),
    methods: ["GET", "POST"]
  },
  // CORS sam nie blokuje WebSocketów, więc origin sprawdzamy też tutaj.
  allowRequest: (req, callback) => {
    callback(null, originAllowed(req.headers.origin, req.headers.host));
  },
  maxHttpBufferSize: 6 * 1024 * 1024,
  // Zerwane łącze wykrywamy w ok. 15 s (domyślnie trwało to dłużej).
  pingInterval: 5000,
  pingTimeout: 10000
});

// ==============================================
// KATALOGI I DANE
// ==============================================

const publicDir = __dirname;
const uploadsDir = path.join(__dirname, "uploads");
// DATA_DIR: katalog bazy danych. Na Renderze wskaż trwały dysk (np. /var/data).
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, "data");

fs.mkdirSync(uploadsDir, { recursive: true });

if (!fs.existsSync(path.join(publicDir, "index.html"))) {
  console.warn(
    "UWAGA: brak public/index.html. Przenieś index.html, capacitor.js, " +
    "audio-recorder.js i sounds/ do katalogu public/."
  );
}

// ==============================================
// BAZA DANYCH: BLOKADY, ZGŁOSZENIA, BANY
// ==============================================

const store = openStore(dataDir);
store.migrateLegacy([dataDir, path.join(__dirname, "data")]);

const REPORT_RETENTION_DAYS = Number(process.env.REPORT_RETENTION_DAYS) || 90;
const BLOCK_RETENTION_DAYS = Number(process.env.BLOCK_RETENTION_DAYS) || 365;

function purgeOldData() {
  try {
    store.purge({ reportDays: REPORT_RETENTION_DAYS, blockDays: BLOCK_RETENTION_DAYS });
  } catch (error) {
    console.error("BŁĄD CZYSZCZENIA BAZY:", error);
  }
}

purgeOldData();
setInterval(purgeOldData, 6 * 60 * 60 * 1000).unref();

const isBlocked = (aId, bId) => store.isBlocked(aId, bId);

const REPORT_REASONS = new Set([
  "obrazliwe_zachowanie",
  "nieodpowiednie_tresci",
  "spam",
  "reklama",
  "inne"
]);

// Krótki log ostatnich wiadomości z pokoju. Trzymany tylko w pamięci, wyłącznie
// po to, by dołączyć go do zgłoszenia. Kasowany po zakończeniu rozmowy.
const roomLogs = new Map();
const ROOM_LOG_SIZE = 30;

function logRoomMessage(room, sender, kind, text) {
  const log = roomLogs.get(room);
  if (!log) return;
  log.push({ ts: Date.now(), sender, kind, text: text.slice(0, 500) });
  if (log.length > ROOM_LOG_SIZE) log.shift();
}

// ==============================================
// UPLOAD OBRAZÓW
// ==============================================

const uploadLimiters = new Map();

function uploadAllowed(ip) {
  let entry = uploadLimiters.get(ip);
  if (!entry) {
    entry = { check: createLimiter(10, 60 * 1000), last: Date.now() };
    uploadLimiters.set(ip, entry);
  }
  entry.last = Date.now();
  return entry.check();
}

setInterval(() => {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [ip, entry] of uploadLimiters) {
    if (entry.last < cutoff) uploadLimiters.delete(ip);
  }
}, 5 * 60 * 1000).unref();

// Pliki żyją 24 h. Rozmowy są ulotne, a dysk nie jest z gumy.
const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_UPLOADS_BYTES = (Number(process.env.MAX_UPLOADS_MB) || 500) * 1024 * 1024;

let uploadsBytes = 0; // przybliżony rozmiar katalogu uploads, liczony przy sprzątaniu

async function cleanupUploads() {
  try {
    const files = await fs.promises.readdir(uploadsDir);
    const cutoff = Date.now() - UPLOAD_TTL_MS;
    let total = 0;

    for (const file of files) {
      const filePath = path.join(uploadsDir, file);
      try {
        const stat = await fs.promises.stat(filePath);
        if (!stat.isFile()) continue;
        if (stat.mtimeMs < cutoff) {
          await fs.promises.unlink(filePath);
        } else {
          total += stat.size;
        }
      } catch {
        // plik zniknął w trakcie: pomijamy
      }
    }

    uploadsBytes = total;
  } catch {
    // brak katalogu: nic do sprzątania
  }
}

cleanupUploads();
setInterval(cleanupUploads, 60 * 60 * 1000).unref();

// Czy ten adres IP ma aktywnego bana?
function ipIsBanned(ip) {
  return Boolean(store.activeBan(null, store.hashIp(normalizeIp(ip))));
}

// CORS dla trasy uploadu: tylko dozwolone originy. Zapytanie z obcego originu jest
// odrzucane po stronie serwera, a nie tylko "ukrywane" przed przeglądarką.
app.use("/upload-image", (req, res, next) => {
  const origin = req.headers.origin;

  if (origin) {
    if (!originAllowed(origin, req.headers.host)) return res.sendStatus(403);
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }

  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.use("/uploads", express.static(uploadsDir, {
  maxAge: "1d",
  index: false,
  dotfiles: "deny",
  setHeaders: res => res.setHeader("X-Content-Type-Options", "nosniff")
}));

app.post(
  "/upload-image",
  (req, res, next) => {
    if (ipIsBanned(req.ip)) return res.sendStatus(403);
    if (!uploadAllowed(req.ip)) {
      return res.status(429).json({ error: "Zbyt wiele przesłań. Spróbuj za chwilę." });
    }
    next();
  },
  express.raw({ type: "image/*", limit: MAX_IMAGE_BYTES }),
  (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: "Nie otrzymano danych obrazu." });
    }

    const extension = detectImageType(req.body);

    if (!extension) {
      return res.status(415).json({ error: "Nieobsługiwany format obrazu." });
    }

    // Zdjęcia, wklejone obrazy i naklejki są wyłączone: przyjmujemy wyłącznie GIF-y.
    if (extension !== "gif") {
      return res.status(415).json({ error: "Zdjęcia i naklejki są wyłączone. Można wysyłać tylko GIF-y." });
    }

    if (uploadsBytes + req.body.length > MAX_UPLOADS_BYTES) {
      return res.status(503).json({ error: "Serwer chwilowo nie przyjmuje obrazów." });
    }

    const filename = crypto.randomBytes(16).toString("hex") + "." + extension;

    uploadsBytes += req.body.length;

    fs.writeFile(path.join(uploadsDir, filename), req.body, error => {
      if (error) {
        uploadsBytes = Math.max(0, uploadsBytes - req.body.length);
        console.error("BŁĄD ZAPISU OBRAZU:", error);
        return res.status(500).json({ error: "Nie udało się zapisać obrazu." });
      }

      return res.json({ success: true, url: "/uploads/" + filename });
    });
  }
);

// Panel moderatora (/admin) i strony prawne (/regulamin, /prywatnosc).
mountAdmin(app, {
  store,
  getClientIp: req => normalizeIp(req.ip),
  onBan: () => kickBannedSockets(),
  getLive: () => {
    let searching = 0, matched = 0, women = 0, men = 0, random = 0;
    for (const s of io.sockets.sockets.values()) {
      if (s.data.statGender === "female") women++;
      else if (s.data.statGender === "male") men++;
      if (s.data.statRandom) random++;
      if (s.data.state === "searching" || s.data.state === "waiting") searching++;
      else if (s.data.state === "matched") matched++;
    }
    const online = io.sockets.sockets.size;
    return { online, searching, chats: Math.floor(matched / 2), women, men, random, unknown: online - women - men };
  },
  announce: text => {
    io.emit("announcement", { text });
    return io.sockets.sockets.size;
  }
});
mountLegal(app);

// server.js leży w public/, więc bez tej blokady kod serwera i dane (baza, zgłoszenia, blokady)
// byłyby do pobrania przez HTTP.
const PRIVATE_FILE_RE =
  /^\/(server\.js|db\.js|admin\.js|legal\.js|kolory-server\.js|quiz-server\.js|quiz-questions\.js|bot\.js|colors\.json|data(\/|$)|[^/]*\.db(-wal|-shm)?$)/i;
app.use((req, res, next) => {
  let p;
  try { p = decodeURIComponent(req.path); } catch { return res.sendStatus(400); }
  p = path.posix.normalize(p.replace(/\\/g, "/").replace(/\/+/g, "/"));
  if (PRIVATE_FILE_RE.test(p)) return res.sendStatus(404);
  next();
});

app.use(express.static(publicDir));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status || error.statusCode || 500;
  res.status(status).json({
    error: status === 413 ? "Plik jest za duży." : "Błąd serwera."
  });
});

// ==============================================
// POMOCNICZE
// ==============================================

const waitingUsers = new Map();

// Powrót po nagłym rozłączeniu (zamknięta przeglądarka, utrata sieci).
// clientId -> { room, partnerSocketId, profile, queue, queueBytes, timer }
const pendingResume = new Map();
const RESUME_GRACE_MS = 60 * 1000; // po zamknięciu karty lub aplikacji
// Zerwane łącze bez zamknięcia strony (uśpiony telefon, brak sieci). Limit jest tylko
// po to, żeby po zabitej aplikacji rozmówca nie został z martwym czatem na zawsze.
const LOST_GRACE_MS = 30 * 60 * 1000;
const RESUME_QUEUE_MAX = 50;
const RESUME_QUEUE_BYTES = 8 * 1024 * 1024;

function normalizeGender(value) {
  const v = String(value || "").trim().toLowerCase();
  if (v === "male" || v === "mężczyzna" || v === "mezczyzna") return "male";
  if (v === "female" || v === "kobieta") return "female";
  return null;
}

function normalizeSeeking(value) {
  const v = String(value || "").trim().toLowerCase();
  if (v === "male" || v === "mężczyzna" || v === "mezczyzna") return "male";
  if (v === "female" || v === "kobieta") return "female";
  return "random";
}

function number(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

// Statystyki: wysyłane tylko gdy się zmieniły, z krótkim opóźnieniem (zamiast
// setInterval co 500 ms do wszystkich klientów).
let statsTimer = null;
let lastStats = "";

function updateStats() {
  if (statsTimer) return;

  statsTimer = setTimeout(() => {
    statsTimer = null;

    const online = io.sockets.sockets.size;
    let searching = 0;

    for (const s of io.sockets.sockets.values()) {
      if (s.data.state === "searching" || s.data.state === "waiting") searching++;
    }

    const snapshot = online + ":" + searching;
    if (snapshot === lastStats) return;
    lastStats = snapshot;

    io.emit("online", online);
    io.emit("searching-count", searching);
  }, 150);
}

function removeFromQueue(socket) {
  if (socket) waitingUsers.delete(socket.id);
}

function isConnected(socket) {
  return !!socket && io.sockets.sockets.has(socket.id);
}

function getPartner(socket) {
  const id = socket.data.partnerId;
  return id ? io.sockets.sockets.get(id) || null : null;
}

// ==============================================
// MATCHMAKING
// ==============================================

function canMatch(a, b) {
  if (!a || !b) return false;

  if (isBlocked(a.clientId, b.clientId)) return false;

  const aGender = normalizeGender(a.gender);
  const bGender = normalizeGender(b.gender);
  const aSeeking = normalizeSeeking(a.seeking);
  const bSeeking = normalizeSeeking(b.seeking);

  // "Losowo" łączy się wyłącznie z "Losowo".
  if (aSeeking === "random" || bSeeking === "random") {
    if (aSeeking !== "random" || bSeeking !== "random") return false;
  } else {
    if (!aGender || !bGender) return false;
    if (aSeeking !== bGender) return false;
    if (bSeeking !== aGender) return false;
  }

  const aAge = number(a.age, NaN);
  const bAge = number(b.age, NaN);
  const aMin = number(a.minAge, NaN);
  const aMax = number(a.maxAge, NaN);
  const bMin = number(b.minAge, NaN);
  const bMax = number(b.maxAge, NaN);

  if (![aAge, bAge, aMin, aMax, bMin, bMax].every(Number.isFinite)) return false;

  return bAge >= aMin && bAge <= aMax && aAge >= bMin && aAge <= bMax;
}

function findPartner(socket) {
  for (const [id, candidate] of waitingUsers) {
    if (!isConnected(candidate) || candidate.data.state !== "waiting") {
      waitingUsers.delete(id);
    }
  }

  for (const [id, partner] of waitingUsers) {
    if (id === socket.id) continue;
    if (canMatch(socket.data, partner.data)) return partner;
  }

  return null;
}

function createMatch(a, b) {
  const room = `room_${Date.now()}_${a.id}`;

  removeFromQueue(a);
  removeFromQueue(b);

  a.join(room);
  b.join(room);

  a.data.room = room;
  b.data.room = room;
  a.data.partnerId = b.id;
  b.data.partnerId = a.id;
  a.data.state = "matched";
  b.data.state = "matched";

  roomLogs.set(room, []);

  const payloadForA = { partnerId: b.id, profileGif: b.data.profileGif || null };
  const payloadForB = { partnerId: a.id, profileGif: a.data.profileGif || null };

  a.emit("matched", payloadForA);
  b.emit("matched", payloadForB);
  a.emit("partner-profile", payloadForA);
  b.emit("partner-profile", payloadForB);
  a.emit("connected");
  b.emit("connected");

  console.log(`MATCH: ${a.id} <-> ${b.id} | ${room}`);

  updateStats();
}

function startSearching(socket) {
  if (socket.data.state === "matched") return;

  removeFromQueue(socket);
  socket.data.state = "searching";
  updateStats();

  const partner = findPartner(socket);

  if (partner) {
    createMatch(socket, partner);
    return;
  }

  socket.data.state = "waiting";
  waitingUsers.set(socket.id, socket);
  socket.emit("waiting");

  updateStats();
}

// Kończy rozmowę (lub szukanie) dla socketu i powiadamia partnera.
function endChat(socket) {
  const room = socket.data.room;
  const partner = getPartner(socket);

  cancelPendingFor(socket);

  removeFromQueue(socket);

  socket.data.room = null;
  socket.data.partnerId = null;
  socket.data.state = "idle";

  if (room) {
    socket.leave(room);
    roomLogs.delete(room);
  }

  if (partner && partner.data.room === room) {
    partner.leave(room);
    partner.data.room = null;
    partner.data.partnerId = null;
    partner.data.state = "idle";
    removeFromQueue(partner);
    partner.emit("partner-left");
  }
}

// ==============================================
// POWRÓT PO NAGŁYM ROZŁĄCZENIU
// ==============================================
// Gdy ktoś w trakcie rozmowy nagle zniknie, jego rozmówca przez RESUME_GRACE_MS
// niczego nie widzi (bez komunikatu). Jeśli ta osoba wróci w tym czasie (to samo
// clientId), wraca do tej samej rozmowy. Jeśli nie, rozmówca dostaje zwykłe
// "partner-left".

function profileSnapshot(data) {
  return {
    adult: data.adult,
    gender: data.gender,
    seeking: data.seeking,
    age: data.age,
    minAge: data.minAge,
    maxAge: data.maxAge,
    profileGif: data.profileGif
  };
}

// Zwraca true, jeśli rozmowa została wstrzymana i czeka na powrót osoby.
function beginResumeGrace(socket, reason) {
  const d = socket.data;

  if (d.banned || d.state !== "matched" || !d.room) return false;

  // Świadome rozłączenia nie dostają czasu na powrót.
  if (
    reason === "client namespace disconnect" ||
    reason === "server namespace disconnect" ||
    reason === "server shutting down"
  ) {
    return false;
  }

  const partner = getPartner(socket);
  if (!partner || partner.data.room !== d.room || partner.data.state !== "matched") {
    return false;
  }

  const previous = pendingResume.get(d.clientId);
  if (previous) clearTimeout(previous.timer);

  const entry = {
    room: d.room,
    partnerSocketId: partner.id,
    profile: profileSnapshot(d),
    queue: [],
    queueBytes: 0,
    timer: null
  };

  entry.timer = setTimeout(() => expireResume(d.clientId, entry), d.closing ? RESUME_GRACE_MS : LOST_GRACE_MS);
  pendingResume.set(d.clientId, entry);

  partner.data.pendingPartnerKey = d.clientId;

  partner.emit("activity-status", { afk: true });

  removeFromQueue(socket);
  d.state = "idle";
  d.room = null;
  d.partnerId = null;

  console.log(`RESUME-WAIT: ${d.clientId.slice(0, 8)} | ${reason}`);
  return true;
}

// Czas minął: dopiero teraz rozmówca dowiaduje się, że druga osoba wyszła.
function expireResume(clientId, entry) {
  if (pendingResume.get(clientId) !== entry) return;
  pendingResume.delete(clientId);

  const partner = io.sockets.sockets.get(entry.partnerSocketId);

  if (
    partner &&
    partner.data.room === entry.room &&
    partner.data.pendingPartnerKey === clientId
  ) {
    partner.leave(entry.room);
    partner.data.room = null;
    partner.data.partnerId = null;
    partner.data.state = "idle";
    partner.data.pendingPartnerKey = null;
    removeFromQueue(partner);
    partner.emit("partner-left");
  }

  roomLogs.delete(entry.room);
  updateStats();
}

// Rozmowa kończy się naprawdę (np. rozmówca kliknął "Dalej"): nikt już nie wróci.
function cancelPendingFor(socket) {
  const key = socket.data && socket.data.pendingPartnerKey;
  if (!key) return;

  const entry = pendingResume.get(key);

  if (entry && entry.partnerSocketId === socket.id) {
    clearTimeout(entry.timer);
    pendingResume.delete(key);
  }

  socket.data.pendingPartnerKey = null;
}

// Wiadomości wysłane przez rozmówcę, gdy druga osoba jest poza czatem,
// czekają w pamięci maksymalnie do końca okna powrotu.
function queueForPendingPartner(socket, event, payload, size) {
  const key = socket.data.pendingPartnerKey;
  const entry = key ? pendingResume.get(key) : null;

  if (!entry) return;
  if (entry.queue.length >= RESUME_QUEUE_MAX) return;
  if (entry.queueBytes + size > RESUME_QUEUE_BYTES) return;

  entry.queue.push({ event, payload });
  entry.queueBytes += size;
}

// Nowe połączenie tej samej osoby: przywraca rozmowę po cichu (rozmówca nic nie dostaje).
function tryResumeSession(socket) {
  const clientId = socket.data.clientId;

  let partner = null;
  let room = null;
  let profile = null;
  let queue = [];

  const entry = pendingResume.get(clientId);

  if (entry) {
    clearTimeout(entry.timer);
    pendingResume.delete(clientId);

    partner = io.sockets.sockets.get(entry.partnerSocketId) || null;

    if (
      !partner ||
      partner.data.room !== entry.room ||
      partner.data.pendingPartnerKey !== clientId
    ) {
      return false;
    }

    room = entry.room;
    profile = entry.profile;
    queue = entry.queue;
  } else {
    // Stare połączenie mogło jeszcze nie zostać wykryte jako martwe przez serwer.
    // Wtedy nowe połączenie tej samej osoby przejmuje rozmowę.
    for (const other of io.sockets.sockets.values()) {
      if (other.id === socket.id || !other.data || other.data.clientId !== clientId) continue;
      if (other.data.state !== "matched" || !other.data.room) continue;

      const candidate = getPartner(other);
      if (!candidate || candidate.data.room !== other.data.room) continue;

      partner = candidate;
      room = other.data.room;
      profile = profileSnapshot(other.data);

      other.data.replaced = true;
      other.data.state = "idle";
      other.data.room = null;
      other.data.partnerId = null;
      other.disconnect(true);
      break;
    }

    if (!partner) return false;
  }

  Object.assign(socket.data, profile);
  socket.data.room = room;
  socket.data.partnerId = partner.id;
  socket.data.state = "matched";

  partner.data.partnerId = socket.id;
  partner.data.pendingPartnerKey = null;

  socket.join(room);
  partner.emit("activity-status", { afk: false });

  socket.emit("connection-restored", {
    partnerId: partner.id,
    profileGif: partner.data.profileGif || null
  });

  for (const item of queue) {
    socket.emit(item.event, item.payload);
  }

  console.log(`RESUME: ${socket.id} <-> ${partner.id} | ${room}`);
  return true;
}

// Odcina od razu wszystkie aktualnie połączone sockety, które mają aktywnego bana.
function kickBannedSockets() {
  for (const s of io.sockets.sockets.values()) {
    const ban = store.activeBan(s.data.clientId, s.data.ipHash);
    if (ban) rejectBanned(s, ban);
  }
}

function rejectBanned(socket, ban) {
  socket.data.banned = true;
  socket.emit("banned", {
    reason: ban.reason || null,
    until: ban.expires_at || null
  });
  setTimeout(() => {
    socket.disconnect(true);
    updateStats();
  }, 150);
}

// ==============================================
// SOCKET.IO
// ==============================================

io.on("connection", socket => {
  const auth = socket.handshake.auth || {};
  const clientId = sanitizeClientId(auth.clientId);
  const ipHash = store.hashIp(clientIpFrom(socket.handshake.headers, socket.handshake.address));

  // Bez poprawnego identyfikatora nie da się egzekwować banów i blokad.
  if (!clientId) {
    socket.emit("bad-client");
    socket.disconnect(true);
    updateStats();
    return;
  }

  const ban = store.activeBan(clientId, ipHash);

  if (ban) {
    socket.data = { clientId, ipHash, banned: true };
    rejectBanned(socket, ban);
    return;
  }

  socket.data = {
    clientId,
    ipHash,
    adult: false,
    gender: null,
    seeking: "random",
    age: 25,
    minAge: 18,
    maxAge: 80,
    profileGif: null,
    room: null,
    partnerId: null,
    state: "idle",
    pendingPartnerKey: null,
    limits: {
      message: createLimiter(8, 5000),
      typing: createLimiter(3, 3000),
      recording: createLimiter(6, 10000),
      voice: createLimiter(3, 10000),
      find: createLimiter(10, 10000),
      presence: createLimiter(20, 10000),
      report: createLimiter(5, 60000)
    }
  };

  console.log(`CONNECT: ${socket.id} | online=${io.sockets.sockets.size}`);

  tryResumeSession(socket);
  require("./quiz-server")(io, socket);

  // Nowy klient dostaje aktualne liczniki od razu.
  socket.emit("online", io.sockets.sockets.size);
  updateStats();

  socket.on("setProfile", data => {
    if (!data || typeof data !== "object") return;

    // Pełnoletność: klient musi ją potwierdzić (adult: true), a podany wiek musi być >= 18.
    // Wiek poniżej 18 nie jest już po cichu zaokrąglany do 18.
    const declaredAge = number(data.age, NaN);
    socket.data.adult = data.adult === true && Number.isFinite(declaredAge) && declaredAge >= 18;

    socket.data.gender = normalizeGender(data.gender);
    socket.data.seeking = normalizeSeeking(data.seeking);
    socket.data.age = Math.min(80, Math.max(18, number(data.age, 25)));
    socket.data.minAge = Math.min(80, Math.max(18, number(data.minAge, 18)));
    socket.data.maxAge = Math.min(80, Math.max(18, number(data.maxAge, 80)));

    if (socket.data.minAge > socket.data.maxAge) {
      [socket.data.minAge, socket.data.maxAge] = [socket.data.maxAge, socket.data.minAge];
    }

    socket.data.profileGif = profileGif(data.profileGif);
  });

  // Tylko do liczników w panelu admina (bez wpływu na dobieranie).
  socket.on("presence", data => {
    if (!data || typeof data !== "object" || !socket.data.limits.presence()) return;
    socket.data.statGender = normalizeGender(data.gender);
    socket.data.statRandom = data.seeking === "random";
  });

  socket.on("find", () => {
    if (!socket.data.limits.find()) return;

    if (!socket.data.adult) {
      socket.emit("age-required");
      return;
    }

    startSearching(socket);
  });

  // WIADOMOŚCI: serwer decyduje, czy to obraz, czy tekst (pole "kind").
  socket.on("message", data => {
    const room = socket.data.room;

    if (!room || socket.data.state !== "matched") return;
    if (!socket.data.limits.message()) return;

    let text = "";

    if (typeof data === "string") {
      text = data;
    } else if (data && typeof data.text === "string") {
      text = data.text;
    }

    text = text.trim();

    if (!text || text.length > 5000) return;

    const isImage = isAllowedImageUrl(text);

    // Link jest po cichu odrzucany: nadawca nie dostaje żadnego komunikatu.
    if (!isImage && containsLink(text)) return;

    const kind = isImage ? "image" : "text";

    logRoomMessage(room, socket.id, kind, text);

    const payload = { text, sender: socket.id, kind };

    io.to(room).emit("message", payload);
    queueForPendingPartner(socket, "message", payload, text.length);
  });

  // Film z YouTube: przechodzi tylko sprawdzone ID, nigdy dowolny link.
  let lastVideoAt = 0;
  socket.on("youtube", (id, done) => {
    const room = socket.data.room;
    const reply = typeof done === "function" ? done : () => {};
    if (!room || socket.data.state !== "matched" || typeof id !== "string" ||
        !/^[\w-]{11}$/.test(id) || Date.now() - lastVideoAt < 5000) return reply(false);
    lastVideoAt = Date.now();
    logRoomMessage(room, socket.id, "text", "[YouTube] https://youtu.be/" + id);
    const payload = { id, sender: socket.id };
    socket.to(room).emit("youtube", payload);
    queueForPendingPartner(socket, "youtube", payload, id.length);
    reply(true);
  });

  socket.on("typing", () => {
    const room = socket.data.room;
    if (!room || !socket.data.limits.typing()) return;
    socket.to(room).emit("typing");
  });

  socket.on("voice-recording", isRecording => {
    const room = socket.data.room;

    if (!room || typeof isRecording !== "boolean") return;
    if (!socket.data.limits.recording()) return;

    socket.to(room).emit("voice-recording", isRecording);
  });

  socket.on("voice-message", data => {
    const room = socket.data.room;

    if (!room || socket.data.state !== "matched") return;
    if (!data || typeof data !== "object") return;
    if (!socket.data.limits.voice()) return;

    const buffer = toBuffer(data.audio);

    if (!buffer || buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) return;

    const mimeType =
      typeof data.mimeType === "string" && data.mimeType.startsWith("audio/")
        ? data.mimeType.split(";")[0].trim().toLowerCase()
        : "audio/mp4";

    const duration = Math.min(MAX_VOICE_MS, Math.max(0, number(data.duration, 0)));

    logRoomMessage(room, socket.id, "voice", "[głosówka " + buffer.length + " B]");

    const voicePayload = {
      audio: buffer,
      sender: socket.id,
      mimeType,
      duration
    };

    socket.to(room).emit("voice-message", voicePayload);
    queueForPendingPartner(socket, "voice-message", voicePayload, buffer.length);
  });

  // ZGŁOSZENIE: partner pochodzi z serwera, nie z danych od klienta.
  socket.on("report-user", data => {
    if (!socket.data.limits.report()) return;

    const partner = getPartner(socket);
    if (!partner) return;

    const reason =
      data && typeof data.reason === "string" && REPORT_REASONS.has(data.reason)
        ? data.reason
        : "inne";

    // Własny opis (tylko przy „inne”): bez nowych linii, najwyżej 200 znaków.
    const details =
      reason === "inne" && data && typeof data.details === "string"
        ? data.details.replace(/\s+/g, " ").trim().slice(0, 200)
        : "";

    try {
      store.addReport({
        reason: details ? `inne: ${details}` : reason,
        reporter: socket.data.clientId,
        reported: partner.data.clientId,
        reportedIpHash: partner.data.ipHash,
        messages: roomLogs.get(socket.data.room) || []
      });
    } catch (error) {
      console.error("BŁĄD ZAPISU ZGŁOSZENIA:", error);
    }

    console.log(`REPORT: ${socket.id} -> ${partner.id} | ${reason}`);
  });

  socket.on("block-user", () => {
    if (!socket.data.limits.report()) return;

    const partner = getPartner(socket);
    if (!partner) return;

    try {
      store.addBlock(socket.data.clientId, partner.data.clientId);
    } catch (error) {
      console.error("BŁĄD ZAPISU BLOKADY:", error);
    }
  });

  socket.on("activity-status", data => {
    if (socket.data.state !== "matched" || !socket.data.room || !data) return;
    socket.to(socket.data.room).emit("activity-status", { afk: data.afk === true });
  });

  // Klient pokazuje czat, którego serwer już nie zna (np. po restarcie): zamykamy go.
  socket.on("page-closing", () => { socket.data.closing = true; });
  socket.on("page-back", () => { socket.data.closing = false; });

  socket.on("chat-check", () => {
    if (socket.data.state === "idle") socket.emit("partner-left");
  });

  socket.on("manual-disconnect", () => {
    endChat(socket);
    socket.emit("disconnected");
    updateStats();
  });

  socket.on("disconnect", reason => {
    console.log(`DISCONNECT: ${socket.id} | ${reason}`);

    // Połączenie przejęte przez nowe (ta sama osoba): rozmowa trwa dalej.
    if (socket.data.replaced) {
      updateStats();
      return;
    }

    // Nagłe zniknięcie w trakcie rozmowy: czekamy na powrót, rozmówca nic nie widzi.
    if (beginResumeGrace(socket, reason)) {
      updateStats();
      return;
    }

    endChat(socket);
    updateStats();
  });
});

// ==============================================
// START
// ==============================================

server.listen(PORT, "0.0.0.0", () => {
  console.log("====================================");
  console.log(`CHATSKI SERVER DZIAŁA NA PORCIE ${PORT}`);
  console.log(`PUBLIC_URL: ${PUBLIC_URL}`);
  console.log("====================================");
});
function shutdown() {
  io.close(() => {
    store.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

"use strict";

const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { Server } = require("socket.io");

// <helpers>
const PORT = Number(process.env.PORT) || 3000;

// Publiczny adres serwera (w produkcji HTTPS). MUSI być taki sam jak SERVER_URL w kliencie,
// bo po nim serwer rozpoznaje własne uploady jako obrazy.
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, "");

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VOICE_MS = 60 * 1000;

const GIPHY_MEDIA_HOST_RE = /^(media\d*|i)\.giphy\.com$/;
const OWN_UPLOAD_PATH_RE = /^\/uploads\/[a-f0-9]{32}\.(gif|png|jpg|webp|avif)$/;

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
  cors: { origin: "*", methods: ["GET", "POST"] },
  maxHttpBufferSize: 6 * 1024 * 1024
});

// ==============================================
// KATALOGI I DANE
// ==============================================

const publicDir = __dirname;
const uploadsDir = path.join(__dirname, "uploads");
const dataDir = path.join(__dirname, "data");

fs.mkdirSync(uploadsDir, { recursive: true });
fs.mkdirSync(dataDir, { recursive: true });

if (!fs.existsSync(path.join(publicDir, "index.html"))) {
  console.warn(
    "UWAGA: brak public/index.html. Przenieś index.html, capacitor.js, " +
    "audio-recorder.js i sounds/ do katalogu public/."
  );
}

const blocksFile = path.join(dataDir, "blocks.json");
const reportsFile = path.join(dataDir, "reports.jsonl");

// ==============================================
// BLOKADY I ZGŁOSZENIA
// ==============================================

const blocks = new Map(); // clientId -> Set(clientId)
const MAX_BLOCKS_PER_USER = 500;

try {
  const raw = JSON.parse(fs.readFileSync(blocksFile, "utf8"));
  for (const [id, list] of Object.entries(raw)) {
    blocks.set(id, new Set(list));
  }
} catch {
  // brak pliku = brak blokad
}

let saveBlocksTimer = null;

function saveBlocks() {
  clearTimeout(saveBlocksTimer);
  saveBlocksTimer = setTimeout(() => {
    const obj = {};
    for (const [id, set] of blocks) obj[id] = [...set];
    fs.writeFile(blocksFile, JSON.stringify(obj), error => {
      if (error) console.error("BŁĄD ZAPISU BLOKAD:", error);
    });
  }, 1000);
}

function addBlock(blockerId, blockedId) {
  if (!blockerId || !blockedId || blockerId === blockedId) return;
  let set = blocks.get(blockerId);
  if (!set) {
    set = new Set();
    blocks.set(blockerId, set);
  }
  if (set.size >= MAX_BLOCKS_PER_USER) return;
  set.add(blockedId);
  saveBlocks();
}

function isBlocked(aId, bId) {
  if (!aId || !bId) return false;
  return Boolean(
    (blocks.get(aId) && blocks.get(aId).has(bId)) ||
    (blocks.get(bId) && blocks.get(bId).has(aId))
  );
}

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

function cleanupUploads() {
  fs.readdir(uploadsDir, (error, files) => {
    if (error) return;
    const cutoff = Date.now() - UPLOAD_TTL_MS;
    for (const file of files) {
      const filePath = path.join(uploadsDir, file);
      fs.stat(filePath, (statError, stat) => {
        if (!statError && stat.isFile() && stat.mtimeMs < cutoff) {
          fs.unlink(filePath, () => {});
        }
      });
    }
  });
}

cleanupUploads();
setInterval(cleanupUploads, 60 * 60 * 1000).unref();

// CORS dla zwykłej trasy HTTP (opcja cors w Socket.IO jej nie obejmuje).
// Potrzebne tylko, gdy aplikacja działa na innym origin niż serwer.
app.use("/upload-image", (req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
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

    const filename = crypto.randomBytes(16).toString("hex") + "." + extension;

    fs.writeFile(path.join(uploadsDir, filename), req.body, error => {
      if (error) {
        console.error("BŁĄD ZAPISU OBRAZU:", error);
        return res.status(500).json({ error: "Nie udało się zapisać obrazu." });
      }

      return res.json({ success: true, url: "/uploads/" + filename });
    });
  }
);

// server.js leży w public/, więc bez tej blokady kod serwera i dane (zgłoszenia, blokady)
// byłyby do pobrania przez HTTP.
const PRIVATE_FILE_RE = /^\/(server\.js|kolory-server\.js|bot\.js|colors\.json|data(\/|$))/i;
app.use((req, res, next) => {
  let p;
  try { p = decodeURIComponent(req.path); } catch { return res.sendStatus(400); }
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
// SOCKET.IO
// ==============================================

io.on("connection", socket => {
  const auth = socket.handshake.auth || {};

  socket.data = {
    clientId: sanitizeClientId(auth.clientId),
    gender: null,
    seeking: "random",
    age: 25,
    minAge: 18,
    maxAge: 80,
    profileGif: null,
    room: null,
    partnerId: null,
    state: "idle",
    limits: {
      message: createLimiter(8, 5000),
      typing: createLimiter(3, 3000),
      recording: createLimiter(6, 10000),
      voice: createLimiter(3, 10000),
      find: createLimiter(10, 10000),
      report: createLimiter(5, 60000)
    }
  };

  console.log(`CONNECT: ${socket.id} | online=${io.sockets.sockets.size}`);

  // Nowy klient dostaje aktualne liczniki od razu.
  socket.emit("online", io.sockets.sockets.size);
  updateStats();

  socket.on("setProfile", data => {
    if (!data || typeof data !== "object") return;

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

  socket.on("find", () => {
    if (!socket.data.limits.find()) return;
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

    const kind = isAllowedImageUrl(text) ? "image" : "text";

    logRoomMessage(room, socket.id, kind, text);

    io.to(room).emit("message", { text, sender: socket.id, kind });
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

    socket.to(room).emit("voice-message", {
      audio: buffer,
      sender: socket.id,
      mimeType,
      duration
    });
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

    const entry = {
      ts: new Date().toISOString(),
      reason,
      reporter: socket.data.clientId,
      reported: partner.data.clientId,
      messages: roomLogs.get(socket.data.room) || []
    };

    fs.appendFile(reportsFile, JSON.stringify(entry) + "\n", error => {
      if (error) console.error("BŁĄD ZAPISU ZGŁOSZENIA:", error);
    });

    console.log(`REPORT: ${socket.id} -> ${partner.id} | ${reason}`);
  });

  socket.on("block-user", () => {
    if (!socket.data.limits.report()) return;

    const partner = getPartner(socket);
    if (!partner) return;

    addBlock(socket.data.clientId, partner.data.clientId);
  });

  socket.on("manual-disconnect", () => {
    endChat(socket);
    socket.emit("disconnected");
    updateStats();
  });

  socket.on("disconnect", reason => {
    console.log(`DISCONNECT: ${socket.id} | ${reason}`);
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
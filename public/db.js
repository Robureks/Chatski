"use strict";

// Warstwa danych: blokady, zgłoszenia i bany w SQLite (wbudowany moduł node:sqlite,
// bez zewnętrznych paczek). Plik bazy leży w DATA_DIR. Na Renderze musi to być
// katalog na trwałym dysku (Disk), inaczej baza znika przy każdym restarcie.

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

let DatabaseSync;
try {
  ({ DatabaseSync } = require("node:sqlite"));
} catch {
  console.error("BŁĄD: ten serwer wymaga Node.js >= 22.13 (moduł node:sqlite).");
  process.exit(1);
}

const MAX_BLOCKS_PER_USER = 500;
const DAY_MS = 24 * 60 * 60 * 1000;

function openStore(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });

  const db = new DatabaseSync(path.join(dataDir, "chatski.db"));
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS blocks (
      blocker TEXT NOT NULL,
      blocked TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (blocker, blocked)
    );
    CREATE INDEX IF NOT EXISTS blocks_blocked ON blocks (blocked);
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      reason TEXT NOT NULL,
      reporter TEXT,
      reported TEXT,
      reported_ip_hash TEXT,
      messages TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'new',
      note TEXT,
      handled_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS reports_status_ts ON reports (status, ts);
    CREATE TABLE IF NOT EXISTS bans (
      kind TEXT NOT NULL CHECK (kind IN ('client', 'ip')),
      value TEXT NOT NULL,
      reason TEXT,
      created_at INTEGER NOT NULL,
      expires_at INTEGER,
      PRIMARY KEY (kind, value)
    );
  `);

  // ---------- sól do haszowania adresów IP ----------
  // W bazie nie trzymamy surowych adresów IP, tylko HMAC. Sól: z env albo losowa, zapisana raz.
  function getSalt() {
    if (process.env.IP_HASH_SALT) return process.env.IP_HASH_SALT;
    const row = db.prepare("SELECT value FROM meta WHERE key = 'ip_salt'").get();
    if (row) return row.value;
    const salt = crypto.randomBytes(32).toString("hex");
    db.prepare("INSERT INTO meta (key, value) VALUES ('ip_salt', ?)").run(salt);
    return salt;
  }

  const salt = getSalt();

  function hashIp(ip) {
    if (!ip) return null;
    return crypto.createHmac("sha256", salt).update(String(ip)).digest("hex").slice(0, 32);
  }

  // ---------- zapytania ----------
  const q = {
    countBlocks: db.prepare("SELECT COUNT(*) AS n FROM blocks WHERE blocker = ?"),
    insertBlock: db.prepare("INSERT OR IGNORE INTO blocks (blocker, blocked, created_at) VALUES (?, ?, ?)"),
    isBlocked: db.prepare(
      "SELECT 1 AS x FROM blocks WHERE (blocker = ? AND blocked = ?) OR (blocker = ? AND blocked = ?) LIMIT 1"
    ),
    insertReport: db.prepare(
      "INSERT INTO reports (ts, reason, reporter, reported, reported_ip_hash, messages) VALUES (?, ?, ?, ?, ?, ?)"
    ),
    getReport: db.prepare("SELECT * FROM reports WHERE id = ?"),
    historyByClient: db.prepare("SELECT COUNT(*) AS n, COUNT(DISTINCT reporter) AS people FROM reports WHERE reported = ?"),
    historyByIp: db.prepare("SELECT COUNT(*) AS n FROM reports WHERE reported_ip_hash = ?"),
    listReportsAll: db.prepare("SELECT * FROM reports ORDER BY ts DESC LIMIT ? OFFSET ?"),
    listReportsByStatus: db.prepare("SELECT * FROM reports WHERE status = ? ORDER BY ts DESC LIMIT ? OFFSET ?"),
    countReportsByStatus: db.prepare("SELECT status, COUNT(*) AS n FROM reports GROUP BY status"),
    setReportStatus: db.prepare("UPDATE reports SET status = ?, note = ?, handled_at = ? WHERE id = ?"),
    upsertBan: db.prepare(
      "INSERT INTO bans (kind, value, reason, created_at, expires_at) VALUES (?, ?, ?, ?, ?) " +
      "ON CONFLICT (kind, value) DO UPDATE SET reason = excluded.reason, created_at = excluded.created_at, expires_at = excluded.expires_at"
    ),
    deleteBan: db.prepare("DELETE FROM bans WHERE kind = ? AND value = ?"),
    listBans: db.prepare(
      "SELECT * FROM bans WHERE expires_at IS NULL OR expires_at > ? ORDER BY created_at DESC LIMIT 500"
    ),
    activeBan: db.prepare(
      "SELECT reason, expires_at FROM bans WHERE " +
      "((kind = 'client' AND value = ?) OR (kind = 'ip' AND value = ?)) " +
      "AND (expires_at IS NULL OR expires_at > ?) LIMIT 1"
    ),
    purgeBans: db.prepare("DELETE FROM bans WHERE expires_at IS NOT NULL AND expires_at <= ?"),
    purgeReports: db.prepare("DELETE FROM reports WHERE ts < ?"),
    purgeBlocks: db.prepare("DELETE FROM blocks WHERE created_at < ?"),
    getMeta: db.prepare("SELECT value FROM meta WHERE key = ?"),
    setMeta: db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)")
  };

  function inTransaction(fn) {
    db.exec("BEGIN");
    try {
      fn();
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  // ---------- jednorazowa migracja ze starych plików ----------
  // Szuka blocks.json / reports.jsonl w DATA_DIR oraz w starym miejscu (public/data).
  function migrateLegacy(legacyDirs) {
    if (q.getMeta.get("legacy_migrated")) return;

    let blocksMigrated = 0;
    let reportsMigrated = 0;
    const seen = new Set();

    for (const dir of legacyDirs) {
      const real = path.resolve(dir);
      if (seen.has(real)) continue;
      seen.add(real);

      try {
        const raw = JSON.parse(fs.readFileSync(path.join(real, "blocks.json"), "utf8"));
        inTransaction(() => {
          for (const [blocker, list] of Object.entries(raw)) {
            if (!Array.isArray(list)) continue;
            for (const blocked of list.slice(0, MAX_BLOCKS_PER_USER)) {
              if (typeof blocked === "string") {
                q.insertBlock.run(blocker, blocked, Date.now());
                blocksMigrated++;
              }
            }
          }
        });
      } catch {
        // brak pliku albo pusty
      }

      try {
        const lines = fs.readFileSync(path.join(real, "reports.jsonl"), "utf8").split("\n");
        inTransaction(() => {
          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const r = JSON.parse(line);
              q.insertReport.run(
                Date.parse(r.ts) || Date.now(),
                typeof r.reason === "string" ? r.reason : "inne",
                r.reporter || null,
                r.reported || null,
                null,
                JSON.stringify(Array.isArray(r.messages) ? r.messages : [])
              );
              reportsMigrated++;
            } catch {
              // uszkodzona linia: pomijamy
            }
          }
        });
      } catch {
        // brak pliku
      }
    }

    q.setMeta.run("legacy_migrated", "1");
    if (blocksMigrated || reportsMigrated) {
      console.log(`MIGRACJA: blokady=${blocksMigrated}, zgłoszenia=${reportsMigrated}`);
    }
  }

  // ---------- API ----------
  return {
    hashIp,
    migrateLegacy,

    addBlock(blockerId, blockedId) {
      if (!blockerId || !blockedId || blockerId === blockedId) return;
      if (q.countBlocks.get(blockerId).n >= MAX_BLOCKS_PER_USER) return;
      q.insertBlock.run(blockerId, blockedId, Date.now());
    },

    isBlocked(aId, bId) {
      if (!aId || !bId) return false;
      return Boolean(q.isBlocked.get(aId, bId, bId, aId));
    },

    addReport({ reason, reporter, reported, reportedIpHash, messages }) {
      const result = q.insertReport.run(
        Date.now(),
        reason,
        reporter || null,
        reported || null,
        reportedIpHash || null,
        JSON.stringify(messages || [])
      );
      return Number(result.lastInsertRowid);
    },

    getReport(id) {
      const row = q.getReport.get(id);
      return row ? parseReport(row) : null;
    },

    // Ile razy zgłoszono tę osobę (w okresie przechowywania zgłoszeń).
    reportHistory({ reported, reported_ip_hash }) {
      const byClient = reported ? q.historyByClient.get(reported) : null;
      return {
        total: byClient ? byClient.n : 0,
        people: byClient ? byClient.people : 0,
        ip: reported_ip_hash ? q.historyByIp.get(reported_ip_hash).n : 0
      };
    },

    listReports(status, limit, offset) {
      const rows =
        status === "all"
          ? q.listReportsAll.all(limit, offset)
          : q.listReportsByStatus.all(status, limit, offset);
      return rows.map(parseReport);
    },

    reportCounts() {
      const counts = { new: 0, handled: 0, dismissed: 0 };
      for (const row of q.countReportsByStatus.all()) counts[row.status] = row.n;
      return counts;
    },

    setReportStatus(id, status, note) {
      const result = q.setReportStatus.run(
        status,
        note ? String(note).slice(0, 500) : null,
        status === "new" ? null : Date.now(),
        id
      );
      return result.changes > 0;
    },

    addBan(kind, value, reason, durationDays) {
      if (!value || (kind !== "client" && kind !== "ip")) return;
      const expires = durationDays ? Date.now() + durationDays * DAY_MS : null;
      q.upsertBan.run(kind, value, reason ? String(reason).slice(0, 300) : null, Date.now(), expires);
    },

    removeBan(kind, value) {
      return q.deleteBan.run(kind, value).changes > 0;
    },

    listBans() {
      return q.listBans.all(Date.now());
    },

    // Zwraca { reason, expires_at } albo null.
    activeBan(clientId, ipHash) {
      return q.activeBan.get(clientId || "", ipHash || "", Date.now()) || null;
    },

    purge({ reportDays, blockDays }) {
      const now = Date.now();
      q.purgeBans.run(now);
      if (reportDays > 0) q.purgeReports.run(now - reportDays * DAY_MS);
      if (blockDays > 0) q.purgeBlocks.run(now - blockDays * DAY_MS);
    },

    close() {
      try {
        db.close();
      } catch {
        // ignorujemy
      }
    }
  };
}

function parseReport(row) {
  let messages = [];
  try {
    messages = JSON.parse(row.messages);
  } catch {
    // zostaje pusta lista
  }
  return { ...row, messages };
}

module.exports = { openStore };

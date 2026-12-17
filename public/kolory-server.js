// Globalny zapis kolorów. Użycie w server.js:  require("./kolory-server")(app);
const fs = require("fs");
const path = require("path");
const express = require("express");

const FILE = path.join(__dirname, "colors.json");

module.exports = function (app) {
  app.use("/colors", (req, res, next) => {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Headers", "Content-Type");
    res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  app.get("/colors", (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      res.json(JSON.parse(fs.readFileSync(FILE, "utf8")));
    } catch {
      res.json({ dark: {}, light: {} });
    }
  });

  let failed = 0;
  setInterval(() => (failed = 0), 10 * 60 * 1000).unref();

  app.post("/colors", express.json({ limit: "20kb" }), (req, res) => {
    const { password, colors } = req.body || {};
    if (failed >= 10) return res.sendStatus(429);
    if (!process.env.ADMIN_PASSWORD || password !== process.env.ADMIN_PASSWORD) {
      failed++;
      return res.sendStatus(401);
    }
    const clean = { dark: {}, light: {} };
    for (const mode of ["dark", "light"]) {
      for (const [k, v] of Object.entries((colors && colors[mode]) || {})) {
        if (/^(cs|bg)-[a-z-]+$/.test(k) && /^#[0-9a-f]{6}$/i.test(v)) clean[mode][k] = v;
      }
    }
    fs.writeFileSync(FILE, JSON.stringify(clean, null, 2));
    res.json({ ok: true });
  });
};

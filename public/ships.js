// Autorskie grafiki statków. Jeden SVG na cały statek, każde pole pokazuje swój wycinek.
(function () {
  const r = (x, y, w, h, f, rx = 4) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}"/>`;
  const c = (x, y, rad, f) => `<circle cx="${x}" cy="${y}" r="${rad}" fill="${f}" stroke="#0f172a" stroke-width="4"/>`;
  const gun = (x, d = 1) => r(d > 0 ? x : x - 44, 39, 44, 7, "#0f172a", 2) + r(d > 0 ? x : x - 44, 55, 44, 7, "#0f172a", 2) + c(x, 50, 19, "#cbd5e1");
  const hull = (L, fill) => `<path d="M10 24 Q4 50 10 76 L${L - 80} 84 Q${L - 25} 76 ${L - 4} 50 Q${L - 25} 24 ${L - 80} 16 Z" fill="${fill}" stroke="#0f172a" stroke-width="5"/>`;
  const ART = {
    5: L => hull(L, "#64748b") + r(30, 30, L - 110, 40, "#334155") +
      `<path d="M45 50H${L - 100}" stroke="#fde047" stroke-width="5" stroke-dasharray="24 16"/>` +
      r(180, 17, 90, 22, "#e2e8f0") + r(205, 6, 20, 16, "#ef4444") +
      [70, 340].map(x => `<path d="M${x} 68l40-10-8 10 8 10z" fill="#e2e8f0"/>`).join(""),
    4: L => hull(L, "#7c8ba1") + r(150, 28, 100, 44, "#475569", 10) + r(175, 38, 45, 24, "#e2e8f0") + c(198, 50, 9, "#ef4444") + gun(70, -1) + gun(122) + gun(300),
    3: L => hull(L, "#94a3b8") + r(105, 31, 80, 38, "#334155", 12) + c(128, 50, 11, "#f97316") + c(162, 50, 11, "#f97316") + gun(65, -1) + gun(222),
    sub: L => `<path d="M20 38L4 26v48l16-12Q50 80 ${L - 90} 78Q${L - 8} 74 ${L - 6} 50Q${L - 8} 26 ${L - 90} 22Q50 20 20 38Z" fill="#0f766e" stroke="#042f2e" stroke-width="5"/>` +
      r(115, 34, 70, 32, "#14b8a6", 16) + c(150, 50, 8, "#fef08a") + [60, 215, 245].map(x => c(x, 50, 7, "#99f6e4")).join(""),
    2: L => hull(L, "#d97706") + r(45, 32, 60, 36, "#fef3c7", 10) + r(82, 38, 14, 24, "#0ea5e9") + gun(135)
  };
  const cache = {};
  function url(kind, len, vert) {
    return cache[kind + "" + vert] || (cache[kind + "" + vert] = (() => {
      const L = len * 100;
      const body = ART[kind](L);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" viewBox="0 0 ${vert ? "100 " + L : L + " 100"}"><g${vert ? ' transform="matrix(0 1 1 0 0 0)"' : ""}>${body}</g></svg>`;
      return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    })());
  }
  // el: pole planszy, cells: pola statku (indeksy 0-99), k: to pole, second: drugi trójmasztowiec
  window.shipArt = function (el, cells, k, second) {
    const s = [...cells].sort((a, b) => a - b), len = s.length, i = s.indexOf(k);
    if (i < 0 || !ART[len]) return;
    const vert = len > 1 && s[1] - s[0] === 10, pos = (i / (len - 1)) * 100;
    const set = (p, v) => el.style.setProperty(p, v, "important");
    set("background-image", url(len === 3 && second ? "sub" : len, len, vert));
    set("background-size", vert ? `100% ${len * 100}%` : `${len * 100}% 100%`);
    set("background-position", vert ? `0 ${pos}%` : `${pos}% 0`);
    set("background-repeat", "no-repeat");
  };
  window.shipArt.svg = url;
})();

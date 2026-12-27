// Kolorowanie DOWOLNEGO elementu i napisu (część Edytora kolorów z index.html).
// Zapis w tym samym obiekcie co reszta kolorów: "el|rodzaj|selektor": "#rrggbb".
(function () {
  "use strict";

  var PROPS = [["text", "Napis"], ["bg", "Tło"], ["border", "Ramka i poświata"], ["neon", "Neonowa obwódka"], ["icon", "Ikona"], ["hint", "Tekst podpowiedzi"]];
  // Ten sam wzorzec sprawdza serwer (kolory-server.js).
  var KEY = /^el\|(text|bg|border|neon|icon|hint)\|[A-Za-z0-9_\-#. >()=\[\]":]{1,400}$/;
  var HEX = /^#[0-9a-f]{6}$/i;
  // Klasy opisujące chwilowy stan – nie mogą trafić do selektora, bo kolor znikałby po zmianie stanu.
  var STATE = /^(active|show|showing|open|opened|hidden|visible|hide|sel|selected|snd-on|snd-off|recording|light-mode|in-chat-header|afk-status|boot-hide|flash|pulse|new|is-.*|has-.*)$/;
  var NAME = /^[A-Za-z][\w-]*$/;

  /* ---------- CSS ---------- */

  // @layer: reguły !important w warstwie wygrywają z każdym zwykłym !important ze starych stylów,
  // bez względu na to, ile razy powtórzono tam #id.
  function css(set, body) {
    var out = "", boost = ":not(#_):not(#_):not(#_):not(#_)";
    Object.keys(set || {}).forEach(function (k) {
      var v = set[k];
      if (!KEY.test(k) || !HEX.test(v)) return;
      var parts = k.split("|"), prop = parts[1], rel = parts[2];
      var s = /^body\b/.test(rel) ? body + rel.slice(4) : body + " " + rel;
      var d = s + boost;
      var rgb = [1, 3, 5].map(function (i) { return parseInt(v.substr(i, 2), 16); }).join(",");
      var color = "{color:" + v + " !important;-webkit-text-fill-color:" + v + " !important}";
      if (prop === "text") {
        out += s + " :where(*)," + s + " :where(*)::before," + s + " :where(*)::after" + color;
        out += d + "," + d + "::before," + d + "::after" + color;
      } else if (prop === "bg") {
        out += d + "{background:" + v + " !important;--background:" + v + " !important;accent-color:" + v + " !important}";
        out += s + " option{background:" + v + " !important}";
      } else if (prop === "border") {
        out += d + "{border-color:" + v + " !important;box-shadow:0 0 9px rgba(" + rgb + ",.55),inset 0 0 0 1px " + v + " !important}";
      } else if (prop === "neon") {
        // Sam box-shadow (i kolor ramki), żeby układ się nie przesuwał.
        out += d + "{border-color:" + v + " !important;box-shadow:0 0 0 2px " + v + ",0 0 8px " + v + ",0 0 18px rgba(" + rgb + ",.75),inset 0 0 8px rgba(" + rgb + ",.6) !important}";
      } else if (prop === "icon") {
        out += d + "{--ic:" + v + " !important}";
        out += d + " .ci{--ic:" + v + " !important;background-color:" + v + " !important}";
        out += d + " svg{color:" + v + " !important}";
      } else {
        var hint = "{color:" + v + " !important;-webkit-text-fill-color:" + v + " !important;opacity:1 !important}";
        out += d + "::placeholder" + hint;
        out += d + ":empty::before" + hint;
      }
    });
    return out ? "@layer chatskiUser{" + out + "}" : "";
  }

  /* ---------- Selektor klikniętego elementu ---------- */

  function part(n, exact) {
    var p = n.localName;
    Array.prototype.forEach.call(n.classList, function (c) { if (NAME.test(c) && !STATE.test(c)) p += "." + c; });
    var id = n.getAttribute("data-id");
    if (id && /^[\w-]+$/.test(id)) p += '[data-id="' + id + '"]';
    if (exact && n.parentElement) {
      var same = Array.prototype.filter.call(n.parentElement.children, function (x) { return x.localName === n.localName; });
      if (same.length > 1) p += ":nth-of-type(" + (same.indexOf(n) + 1) + ")";
    }
    return p;
  }

  // exact = tylko ten element; inaczej wszystkie takie same w tym samym miejscu.
  function selector(el, exact) {
    var chain = [], n = el;
    while (n && n !== document.body) {
      if (n.id && NAME.test(n.id)) { chain.unshift("#" + n.id); return chain.join(" > "); }
      chain.unshift(part(n, exact));
      n = n.parentElement;
    }
    chain.unshift("body");
    return chain.join(" > ");
  }

  // Ikonki (.ci, svg i ich wnętrze) kolorujemy przez przycisk lub napis, w którym siedzą.
  function normalize(el) {
    var icon = el.closest(".ci, svg");
    if (icon && icon.parentElement && icon.parentElement !== document.body) return icon.parentElement;
    return el;
  }

  function describe(el) {
    var t = (el.getAttribute("aria-label") || el.getAttribute("title") || el.getAttribute("placeholder") || el.textContent || "").replace(/\s+/g, " ").trim();
    var what = { button: "Przycisk", select: "Lista wyboru", label: "Etykieta", input: "Pole", body: "Tło strony", img: "Obrazek", canvas: "Plansza" }[el.localName] ||
      (el.children.length ? "Obszar" : "Napis");
    return what + (t && el !== document.body ? " „" + (t.length > 34 ? t.slice(0, 33) + "…" : t) + "”" : "");
  }

  function toHex(c) {
    var m = (c || "").match(/[\d.]+/g);
    if (!m || m.length < 3 || m[3] === "0") return null;
    return "#" + m.slice(0, 3).map(function (n) { return ("0" + Math.round(+n).toString(16)).slice(-2); }).join("");
  }

  function currentColor(el, prop) {
    if (prop === "bg") return toHex(getComputedStyle(el).backgroundColor);
    if (prop === "neon") return "#00e5ff"; // domyślny kolor neonu
    if (prop === "border") return toHex(getComputedStyle(el).borderTopColor);
    if (prop === "icon") {
      var i = el.querySelector(".ci");
      return toHex(i ? getComputedStyle(i).backgroundColor : getComputedStyle(el).color);
    }
    if (prop === "hint") return toHex(getComputedStyle(el, el.matches("input,textarea") ? "::placeholder" : "::before").color);
    return toHex(getComputedStyle(el).color);
  }

  /* ---------- Panel (w Shadow DOM, więc style czatu go nie zmieniają) ---------- */

  var STYLE =
    ":host{all:initial}*{box-sizing:border-box;font:14px system-ui,sans-serif;color:#fff}" +
    ".panel{position:fixed;left:50%;bottom:0;transform:translateX(-50%);width:min(440px,100%);max-height:48vh;overflow:auto;padding:12px;background:#111827;border:2px solid #6366f1;border-bottom:0;border-radius:16px 16px 0 0;pointer-events:auto}" +
    ".panel.top{top:0;bottom:auto;border:2px solid #6366f1;border-top:0;border-radius:0 0 16px 16px}" +
    "button{padding:8px 11px;margin:0 6px 6px 0;border:1px solid #6366f1;border-radius:8px;background:#1f2937;cursor:pointer}" +
    "button.on{background:#6366f1;font-weight:700}" +
    "h4{margin:0 0 8px;color:#fbbf24;font-weight:700;overflow-wrap:anywhere}" +
    ".row{display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid #374151}" +
    ".row span{flex:1}.row button{margin:0;padding:4px 9px}" +
    "input[type=color]{width:44px;height:30px;padding:0;border:0;background:none}" +
    "input[type=text]{width:84px;padding:5px 6px;border:1px solid #4b5563;border-radius:6px;background:#1f2937}" +
    ".catch{position:fixed;inset:0;cursor:crosshair;pointer-events:auto}" +
    ".mark{position:fixed;border:2px dashed #fbbf24;border-radius:6px;pointer-events:none}" +
    ".bar{position:fixed;top:40%;right:6px;width:140px;padding:8px 8px 2px;background:#312e81;border-radius:12px;text-align:center;pointer-events:auto}" +
    ".bar p{margin:0 0 8px;font-size:13px;cursor:move;touch-action:none;user-select:none}" +
    ".bar button{width:100%;margin:0 0 6px;padding:6px;font-size:12px}";

  // api: { colors(), mode(), apply(), save(), done() }
  function open(api) {
    var host = document.createElement("div");
    host.style.cssText = "position:fixed;inset:0;z-index:2147483647;pointer-events:none;display:block";
    document.documentElement.appendChild(host);
    var root = host.attachShadow({ mode: "open" });
    var styleEl = document.createElement("style");
    styleEl.textContent = STYLE;
    root.appendChild(styleEl);
    var view = document.createElement("div");
    root.appendChild(view);
    // Kliknięcia w panel nie mogą zamykać menu ani okien czatu.
    ["click", "pointerdown", "mousedown", "touchstart", "keydown"].forEach(function (n) {
      host.addEventListener(n, function (e) { e.stopPropagation(); });
    });

    var target = null, trail = [], exact = true, atTop = false, mark = null;

    function make(tag, cls, text, parent) {
      var e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text) e.textContent = text;
      (parent || view).appendChild(e);
      return e;
    }
    function button(text, fn, parent, on) {
      var b = make("button", on ? "on" : "", text, parent);
      b.type = "button";
      b.onclick = fn;
      return b;
    }
    function placeMark(el) {
      if (!mark) return;
      var r = el.getBoundingClientRect();
      mark.style.cssText = "left:" + r.left + "px;top:" + r.top + "px;width:" + r.width + "px;height:" + r.height + "px";
    }

    function close() { window.removeEventListener("resize", redraw); host.remove(); api.done(); }
    function redraw() { if (target && target.isConnected) edit(); }

    // Okienko można przeciągać za napis; pozycja zostaje po przełączeniu trybu.
    var barPos = null;
    function movable(bar, handle) {
      function put(x, y) {
        barPos = { x: Math.max(0, Math.min(x, window.innerWidth - bar.offsetWidth)), y: Math.max(0, Math.min(y, window.innerHeight - bar.offsetHeight)) };
        bar.style.left = barPos.x + "px"; bar.style.top = barPos.y + "px"; bar.style.right = "auto";
      }
      if (barPos) put(barPos.x, barPos.y);
      handle.onpointerdown = function (e) {
        var r = bar.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
        handle.setPointerCapture(e.pointerId);
        handle.onpointermove = function (m) { put(m.clientX - dx, m.clientY - dy); };
        handle.onpointerup = handle.onpointercancel = function () { handle.onpointermove = null; };
      };
    }

    // Wskazywanie: przezroczysta warstwa łapie dotknięcie, więc czat na nie nie reaguje
    // (działa też na wyłączonych przyciskach i listach wyboru).
    function pick() {
      view.textContent = "";
      var layer = make("div", "catch");
      mark = make("div", "mark");
      var bar = make("div", "bar");
      var msg = make("p", "", "✥ Dotknij elementu lub napisu do pokolorowania", bar);
      button("⏸ Najpierw otworzę okno", browse, bar);
      button("Wróć", close, bar);
      movable(bar, msg);
      function under(e) {
        layer.style.pointerEvents = "none";
        host.style.display = "none";
        var el = document.elementFromPoint(e.clientX, e.clientY);
        host.style.display = "block";
        layer.style.pointerEvents = "";
        return el;
      }
      layer.onpointermove = function (e) { var el = under(e); if (el) placeMark(normalize(el)); };
      layer.onclick = function (e) {
        var el = under(e);
        if (!el || el === document.documentElement) el = document.body;
        if (el.closest("body > div[style*='2147483647']")) { msg.textContent = "To jest sam edytor. Wskaż element czatu."; return; }
        choose(normalize(el));
        trail = [];
        atTop = e.clientY > window.innerHeight * 0.5;
        edit();
      };
    }

    // Czat działa normalnie, można otworzyć menu, grę, emoji itd.
    function browse() {
      view.textContent = "";
      mark = null;
      var bar = make("div", "bar");
      var hint = make("p", "", "✥ Otwórz to, co chcesz pokolorować", bar);
      button("🎯 Teraz wskazuję", pick, bar, true);
      button("Wróć", close, bar);
      movable(bar, hint);
    }

    function choose(el) {
      target = el;
      // Wiadomości i gry powstają na bieżąco, więc tam domyślnie kolorujemy wszystkie takie same.
      exact = !(el.closest("#chat, #csg") && el !== document.getElementById("chat") && el !== document.getElementById("csg"));
    }

    function edit() {
      var scroll = view.firstChild && view.firstChild.className.indexOf("panel") === 0 ? view.firstChild.scrollTop : 0;
      view.textContent = "";
      var panel = make("div", "panel" + (atTop ? " top" : ""));
      mark = make("div", "mark");
      placeMark(target);
      var one = selector(target, true), all = selector(target, false);
      var sel = exact ? one : all;
      var colors = api.colors(), mode = api.mode();

      make("h4", "", describe(target), panel);
      if (target !== document.body) button("⬆ Większy obszar", function () { trail.push(target); choose(target.parentElement); edit(); }, panel);
      if (trail.length) button("⬇ Mniejszy", function () { choose(trail.pop()); edit(); }, panel);
      if (one !== all) {
        var tools = make("div", "", "", panel);
        button("Tylko ten", function () { exact = true; edit(); }, tools, exact);
        button("Wszystkie takie same", function () { exact = false; edit(); }, tools, !exact);
      }

      PROPS.forEach(function (p) {
        if (p[0] === "icon" && !target.querySelector(".ci, svg")) return;
        if (p[0] === "hint" && !target.hasAttribute("placeholder")) return;
        var key = "el|" + p[0] + "|" + sel;
        if (!KEY.test(key)) return;
        var saved = colors[mode][key];
        var row = make("div", "row", "", panel);
        make("span", "", p[1] + (saved ? " ●" : ""), row);
        var picker = make("input", "", "", row);
        picker.type = "color";
        picker.setAttribute("aria-label", p[1]);
        var hex = make("input", "", "", row);
        hex.type = "text";
        hex.maxLength = 7;
        hex.setAttribute("aria-label", p[1] + " – kod koloru");
        picker.value = saved || currentColor(target, p[0]) || "#000000";
        hex.value = saved || (p[0] !== "neon" && currentColor(target, p[0])) || "brak";
        function set(v) { colors[mode][key] = v; api.apply(); placeMark(target); }
        picker.oninput = function () { hex.value = picker.value; set(picker.value); };
        hex.oninput = function () {
          var v = hex.value.trim().toLowerCase();
          if (v.charAt(0) !== "#") v = "#" + v;
          if (HEX.test(v)) { picker.value = v; set(v); }
        };
        var reset = button("✕", function () { delete colors[mode][key]; api.apply(); edit(); }, row);
        reset.title = "Usuń ten kolor";
      });

      var foot = make("div", "", "", panel);
      foot.style.marginTop = "10px";
      button("🎯 Wskaż inny", pick, foot, true);
      button("Zapisz dla wszystkich", function () { api.save(function () { window.removeEventListener("resize", redraw); host.remove(); }); }, foot);
      button(atTop ? "Panel na dół" : "Panel na górę", function () { atTop = !atTop; edit(); }, foot);
      button("Gotowe", close, foot);
      panel.scrollTop = scroll;
    }

    window.addEventListener("resize", redraw);
    pick();
  }

  window.ChatskiEl = { css: css, open: open, KEY: KEY, PROPS: PROPS };
})();

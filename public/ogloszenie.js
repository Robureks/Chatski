// Ogłoszenie od administratora (wysyłane z panelu /admin do wszystkich połączonych).
(function () {
  "use strict";
  var socket = window.getChatSocket && window.getChatSocket();
  if (!socket) return;
  var box = null, timer = null;

  function hide() { if (box) box.remove(); box = null; clearTimeout(timer); }

  socket.on("announcement", function (data) {
    var text = data && typeof data.text === "string" ? data.text : "";
    if (!text) return;
    hide();
    box = document.createElement("div");
    box.id = "announcement";
    box.setAttribute("role", "alert");
    box.style.cssText = "position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147483000;width:min(440px,calc(100% - 20px));box-sizing:border-box;display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:14px;border:1px solid #a5b4fc;background:#312e81;color:#fff;font:15px/1.4 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.45)";
    var msg = document.createElement("span");
    msg.style.cssText = "flex:1;overflow-wrap:anywhere;white-space:pre-wrap";
    msg.textContent = "📢 " + text;
    var close = document.createElement("button");
    close.type = "button";
    close.textContent = "✕";
    close.setAttribute("aria-label", "Zamknij ogłoszenie");
    close.style.cssText = "flex:none;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer";
    close.onclick = hide;
    box.appendChild(msg);
    box.appendChild(close);
    document.body.appendChild(box);
    timer = setTimeout(hide, 30000);
  });
})();

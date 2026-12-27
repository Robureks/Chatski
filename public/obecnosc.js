// Informuje serwer o wybranej płci i opcji „Szukam”, żeby panel admina mógł policzyć osoby online.
// Nie wpływa na dobieranie rozmówców (to nadal robi setProfile przy szukaniu).
(function () {
  "use strict";
  var socket = window.getChatSocket && window.getChatSocket();
  var gender = document.getElementById("gender"), seeking = document.getElementById("seeking");
  if (!socket || !gender || !seeking) return;
  var last = "";
  function send() {
    if (!socket.connected) return;
    var now = gender.value + "|" + seeking.value;
    if (now === last) return;
    last = now;
    socket.emit("presence", { gender: gender.value, seeking: seeking.value });
  }
  socket.on("connect", function () { last = ""; send(); });
  gender.addEventListener("change", send);
  seeking.addEventListener("change", send);
  // Zapamiętane kryteria są wpisywane bez zdarzenia "change".
  setInterval(send, 3000);
  send();
})();

// Zapamiętuje kryteria szukania, żeby przetrwały przeładowanie strony lub aplikacji.
(function () {
  const KEY = "chatskiCriteria", IDS = ["gender", "seeking", "age", "minAge", "maxAge"];
  const fields = IDS.map(id => document.getElementById(id)).filter(Boolean);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    fields.forEach(f => {
      if (!saved[f.id]) return;
      f.value = saved[f.id];
      f.dispatchEvent(new Event("input", { bubbles: true }));
      f.dispatchEvent(new Event("change", { bubbles: true }));
    });
  } catch {}
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(fields.map(f => [f.id, f.value])))); } catch {}
  }
  fields.forEach(f => f.addEventListener("change", save));
})();

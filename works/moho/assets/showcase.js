/* 成發展示頁：
   - 輪播只在網址加 ?auto（或 ?auto=秒數）時開始：案例 → 主題 → 成員 → 案例…，每頁停 12 秒；點一下、按鍵就暫停。
     用 ?auto 開的這個分頁（攤位螢幕）沒人操作 60 秒會回到輪播；一般開啟的頁面永遠不會自己換頁。
     秒數由伺服器設定（SHOWCASE_IDLE_SECONDS、SHOWCASE_ROTATE_SECONDS）。
   - ← → 鍵、左右滑動切換頁面（目的地放在 body 的 data-prev / data-next，各頁範本決定）。
   - 換頁轉場：瀏覽器支援跨頁 View Transitions（Chrome、Edge、Safari 18.2+）時，依「從哪頁到哪頁」挑轉場，
     例如主題 → 成員是翻牌；不支援的瀏覽器照常換頁。轉場的樣式在 showcase.css。
   產品頁上的聚光燈見 spotlight.js。 */
(function () {
  var body = document.body;
  var idle = parseInt(body.dataset.idle || "60", 10) * 1000;
  var dwell = parseInt(body.dataset.attract || "12", 10) * 1000;
  var ROT = [];
  var here = ROT.indexOf(location.pathname);
  var store = { get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
                set: function (k, v) { try { v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (e) {} } };

  /* ---------- 待機輪播 ---------- */
  // 網址帶 ?auto（或 ?auto=秒數）：這個分頁成為攤位螢幕（scKiosk），立刻開始輪播，例如 /showcase?auto=10
  var q = new URLSearchParams(location.search);
  if (q.has("auto")) {
    store.set("scKiosk", "1"); store.set("scAttract", "1");
    if (parseInt(q.get("auto"), 10) > 0) store.set("scDwell", String(parseInt(q.get("auto"), 10) * 1000));
  }
  var kiosk = store.get("scKiosk") === "1";
  if (parseInt(store.get("scDwell"), 10) > 0) dwell = parseInt(store.get("scDwell"), 10);
  var timer, attract = kiosk && store.get("scAttract") === "1" && here >= 0;
  function advance() {
    store.set("scAttract", "1");
    location.href = here >= 0 ? ROT[(here + 1) % ROT.length] : "index.html";
  }
  function arm() { clearTimeout(timer); if (kiosk) timer = setTimeout(advance, attract ? dwell : idle); }
  function wake() {
    if (attract) { attract = false; store.set("scAttract", null); body.classList.remove("attract"); }
    arm();
  }
  if (attract) {
    body.classList.add("attract");
    body.style.setProperty("--dwell", dwell + "ms");
    window.scrollTo(0, 0);
  } else {
    store.set("scAttract", null);
  }
  ["pointerdown", "keydown", "wheel", "touchstart"].forEach(function (ev) { window.addEventListener(ev, wake, { passive: true }); });
  window.addEventListener("scroll", function () { if (!attract) arm(); }, { passive: true });
  arm();

  /* ---------- ← → 鍵、左右滑動 ---------- */
  var prev = body.dataset.prev, next = body.dataset.next;
  function go(url) { if (url) location.href = url; }
  document.addEventListener("keydown", function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || "")) || e.target.isContentEditable) return;
    if (e.key === "ArrowLeft") go(prev);
    if (e.key === "ArrowRight") go(next);
  });
  var x0 = null, y0 = 0;
  document.addEventListener("touchstart", function (e) {
    x0 = e.touches.length === 1 ? e.touches[0].clientX : null; y0 = x0 === null ? 0 : e.touches[0].clientY;
  }, { passive: true });
  document.addEventListener("touchend", function (e) {
    if (x0 === null) return;
    var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx > 0 ? prev : next);
  }, { passive: true });

  /* ---------- 換頁轉場的種類 ---------- */
  function key(url) {
    var u = new URL(url, location.href);
    if (u.origin !== location.origin) return null;
    var m = u.pathname.match(/\/showcase\/([a-z]+)-(\d+)\.html$/);
    if (m) return { k: "topic", t: m[1], p: parseInt(m[2], 10) };
    var k = { "cases.html": "cases", "index.html": "home", "": "home" }[u.pathname.split("/showcase/")[1]];
    return k ? { k: k } : null;
  }
  // 從哪頁到哪頁 → 轉場：案例⇄主題⇄成員逐張卡片翻牌、成員→案例圓形展開、進出主題縮放、簡報內左右滑
  var PAIRS = { "home>team": "flip", "team>home": "flip-back", "team>cases": "iris", "cases>team": "iris",
                "cases>home": "flip", "home>cases": "flip-back", "home>topic": "zoom", "topic>home": "zoom-back",
                "cases>topic": "zoom", "topic>cases": "zoom-back" };
  function kind(from, to) {
    if (!from || !to) return null;
    if (from.k === "topic" && to.k === "topic") return from.t !== to.t ? "zoom" : (to.p >= from.p ? "slide" : "slide-back");
    return PAIRS[from.k + ">" + to.k] || "fade";
  }
  window.addEventListener("pageswap", function (e) {
    if (!e.viewTransition || !e.activation || !e.activation.entry) return;
    var t = kind(key(location.href), key(e.activation.entry.url));
    if (!t) { e.viewTransition.skipTransition(); return; }
    store.set("scVT", t);
    document.documentElement.dataset.vt = t;   // 舊頁也要套上（翻牌時每張卡片有自己的名字）
  });
  window.addEventListener("pageshow", function (e) { if (e.persisted) delete document.documentElement.dataset.vt; });
})();

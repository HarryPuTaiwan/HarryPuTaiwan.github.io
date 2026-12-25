/* 成發展示：產品頁網址帶 ?show=<主題> 時，畫面變暗、只亮要講的區塊，旁邊放說明卡。
   步驟由伺服器放在 window.SHOW_STEPS（見 app/showcase.py 的 TOPICS[].steps）；頁面上找不到的區塊自動略過。 */
(function () {
  var all = window.SHOW_STEPS || [], back = window.SHOW_TOPIC || "../showcase/index.html";   // SHOW_TOPIC：回到哪一頁簡報
  var then = window.SHOW_NEXT;   // 最後一步接著示範的下一頁（{label, href}），沒有就回到主題
  var steps = all.filter(function (s) { return document.querySelector(s.sel); });
  if (!steps.length) return;
  var intro = location.search === "?from=intro", home = intro ? "../" : "../showcase/index.html";
  if (intro) back = "../";
  var i = 0, idle = 60000, t;
  // 待確認訂單每 6 秒自動重新整理（參觀者下單時新訂單會冒出來）：記住看到第幾步，重新整理後接著顯示，不跳回第 1 步
  var KEY = "spot:" + location.pathname + location.search;
  var nav = (performance.getEntriesByType && performance.getEntriesByType("navigation")[0]) || {};
  function remember(n) { try { sessionStorage.setItem(KEY, String(n)); } catch (e) {} }
  function recall() { try { return parseInt(sessionStorage.getItem(KEY), 10) || 0; } catch (e) { return 0; } }

  var hole = document.createElement("div"); hole.className = "spot-hole";
  var card = document.createElement("div"); card.className = "spot-card";
  card.setAttribute("role", "dialog");
  document.body.append(hole, card);

  function place() {
    var el = document.querySelector(steps[i].sel), r = el.getBoundingClientRect(), pad = 8;
    hole.style.top = (r.top - pad) + "px"; hole.style.left = (r.left - pad) + "px";
    hole.style.width = (r.width + pad * 2) + "px"; hole.style.height = (r.height + pad * 2) + "px";
    var cw = card.offsetWidth, ch = card.offsetHeight, vw = innerWidth, vh = innerHeight;
    var top = r.bottom + 18 + ch < vh ? r.bottom + 18 : (r.top - 18 - ch > 0 ? r.top - 18 - ch : vh - ch - 16);
    var left = Math.min(Math.max(16, r.left), vw - cw - 16);
    card.style.top = top + "px"; card.style.left = left + "px";
  }
  function show(n) {
    i = Math.max(0, Math.min(n, steps.length - 1)); remember(i);
    var s = steps[i], el = document.querySelector(s.sel);
    card.innerHTML =
      '<p class="spot-n">' + (i + 1) + " / " + steps.length + "</p>" +
      "<h3></h3><p class=spot-t></p>" +
      '<div class="spot-nav">' +
      (i > 0 ? '<button data-a="prev">← 上一步</button>' : "<span></span>") +
      (i < steps.length - 1 ? '<button class="pri" data-a="next">下一步 →</button>'
        : then ? '<a class="pri" href="' + encodeURI(then.href) + (intro ? location.search : "") + '">接著看：' + then.label + ' →</a>'
        : '<a class="pri" href="' + encodeURI(back) + '">' + (intro ? "回作品介紹" : "回到主題") + '</a>') +
      "</div>" +
      '<a class="spot-x" href="' + home + '">✕ ' + (intro ? "作品介紹" : "所有主題") + '</a>';
    card.querySelector("h3").textContent = s.title;
    card.querySelector(".spot-t").textContent = s.text;
    el.scrollIntoView({ block: "center" });
    requestAnimationFrame(place);
    setTimeout(place, 400);   // 捲動、字型載入後再對一次位置
  }
  card.addEventListener("click", function (e) {
    var a = e.target.dataset && e.target.dataset.a;
    if (a === "next") show(i + 1);
    if (a === "prev") show(i - 1);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "ArrowRight" && i < steps.length - 1) show(i + 1);
    if (e.key === "ArrowLeft" && i > 0) show(i - 1);
    if (e.key === "Escape") location.href = home;
  });
  addEventListener("resize", place); addEventListener("scroll", place, { passive: true });
  function arm() {   // 攤位螢幕（?auto 開的分頁）沒人操作：回展示頁並進入待機輪播（showcase.js）
    clearTimeout(t);
    var kiosk = false;
    try { kiosk = sessionStorage.getItem("scKiosk") === "1"; } catch (e) {}
    if (!kiosk) return;   // 只有用 ?auto 開的攤位螢幕分頁才會自己回到輪播
    t = setTimeout(function () { try { sessionStorage.setItem("scAttract", "1"); } catch (e) {} location.href = "../showcase/index.html"; }, idle);
  }
  ["pointerdown", "keydown", "wheel", "touchstart"].forEach(function (ev) { addEventListener(ev, arm, { passive: true }); });
  arm();
  if (window.ResizeObserver) new ResizeObserver(function () { place(); }).observe(document.body);   // 版面變動（新訂單、圖片載入）時跟著對齊
  show(nav.type === "reload" ? recall() : 0);
})();

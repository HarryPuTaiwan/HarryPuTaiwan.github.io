/* 成果展主題 02（市場分析與營運儀表板）的互動圖。
   資料在 .tp-viz 裡的 <script type="application/json">，由 showcase.py 用儀表板同一套計算即時算好（近 28 天）。
   三種圖：facts（商業問題頁的三個數字）、sales（營業額：零售／批發、每天一根、節日上色）、quad（商品四象限，可切通路、點商品）。
   攤位情境：站著看幾秒就要懂，所以進場有動畫，點一下才出細節；不連外、不用任何套件。 */
(function () {
  var NS = "http://www.w3.org/2000/svg";
  var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function sv(tag, attrs) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function money(v) { return Math.round(v).toLocaleString("en-US"); }
  function countUp(node, to, fmt) {
    if (calm) { node.textContent = fmt(to); return; }
    var t0 = null, dur = 900;
    function step(t) {
      if (t0 === null) t0 = t;
      var k = Math.min(1, (t - t0) / dur);
      node.textContent = fmt(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  /* ---------- 商業問題：三個數字 ---------- */
  function facts(box, d) {
    var list = el("ol", "bv-facts");
    d.facts.forEach(function (f, i) {
      var li = el("li"); li.style.setProperty("--i", i);
      var num = el("b"), n = el("span", "bv-n", "0");
      if (f.sign) num.appendChild(el("i", "", f.sign));
      num.appendChild(n); num.appendChild(el("small", "", f.unit));
      li.appendChild(num); li.appendChild(el("p", "", f.label));
      list.appendChild(li);
      setTimeout(function () { countUp(n, f.num, function (v) { return String(Math.round(v)); }); }, calm ? 0 : 250 + i * 180);
    });
    box.appendChild(list);
  }

  /* ---------- 解法一：營業額 ---------- */
  function sales(box, d) {
    var mode = "total", showFest = true;
    var head = el("div", "bv-kpi"), big = el("b", "", "0");
    head.appendChild(el("span", "", "營業額"));
    head.appendChild(big);
    if (d.pct != null) head.appendChild(el("em", d.pct >= 0 ? "up" : "down", (d.pct >= 0 ? "▲ " : "▼ ") + Math.abs(Math.round(d.pct)) + "% 比前期"));
    box.appendChild(head);

    var split = el("div", "bv-split");
    [["retail", "零售"], ["wholesale", "批發"]].forEach(function (x) {
      var seg = el("button", "bv-seg " + x[0]);
      seg.type = "button"; seg.dataset.mode = x[0];
      seg.style.flexGrow = Math.max(d[x[0]], 1);
      seg.appendChild(el("span", "", x[1] + " " + Math.round(d[x[0]] / d.total * 100) + "%"));
      split.appendChild(seg);
    });
    box.appendChild(split);

    var chart = el("div", "bv-days"), tip = el("p", "bv-tip");
    var max = Math.max.apply(null, d.days.map(function (x) { return x.retail + x.wholesale; })) || 1;
    var bars = d.days.map(function (x, i) {
      var b = el("button", "bv-day" + (x.fest ? " fest" : ""));
      b.type = "button"; b.style.setProperty("--i", i);
      b.setAttribute("aria-label", x.d);
      b.appendChild(el("i"));
      b.addEventListener("click", function () { pick(i); });
      b.addEventListener("mouseenter", function () { pick(i); });
      chart.appendChild(b);
      return b;
    });
    box.appendChild(chart);

    var foot = el("div", "bv-foot");
    var festBtn = el("button", "bv-chip on");
    festBtn.type = "button";
    festBtn.textContent = d.fest_n ? d.events.join("、") + " " + d.fest_n + " / " + d.days_n + " 天" : "這段期間沒有碰到節日";
    festBtn.disabled = !d.fest_n;
    foot.appendChild(festBtn); foot.appendChild(tip);
    box.appendChild(foot);

    function val(x) { return mode === "total" ? x.retail + x.wholesale : x[mode]; }
    function draw() {
      d.days.forEach(function (x, i) { bars[i].firstChild.style.height = Math.max(2, val(x) / max * 100) + "%"; });
      split.querySelectorAll(".bv-seg").forEach(function (s) { s.classList.toggle("on", s.dataset.mode === mode); });
      chart.classList.toggle("nofest", !showFest);
      festBtn.classList.toggle("on", showFest);
      box.dataset.mode = mode;
      tip.textContent = mode === "total" ? "點長條看單日；點零售或批發只看一個通路" : "只看" + (mode === "retail" ? "零售" : "批發") + "，再點一次看合計";
    }
    function pick(i) {
      var x = d.days[i];
      bars.forEach(function (b, j) { b.classList.toggle("sel", j === i); });
      tip.textContent = x.d + (x.fest ? "（" + d.events[0] + "）" : "") + "　" + (mode === "total" ? "合計" : mode === "retail" ? "零售" : "批發") + " " + money(val(x)) + " 元";
    }
    split.addEventListener("click", function (e) {
      var s = e.target.closest(".bv-seg"); if (!s) return;
      mode = mode === s.dataset.mode ? "total" : s.dataset.mode; draw();
    });
    festBtn.addEventListener("click", function () { showFest = !showFest; draw(); });
    draw();
    setTimeout(function () { countUp(big, d.total, money); }, calm ? 0 : 200);
  }

  /* ---------- 解法二：商品四象限 ---------- */
  var QORDER = ["puzzle", "star", "dog", "horse"];   // 左上、右上、左下、右下
  function quad(box, d) {
    var ch = "all", focus = null, sel = null;
    var W = 400, H = 300, pad = 16;
    var tabs = el("div", "bv-tabs");
    Object.keys(d.views).forEach(function (k) {
      var b = el("button", "", d.views[k].label); b.type = "button"; b.dataset.ch = k; tabs.appendChild(b);
    });
    box.appendChild(tabs);
    var svg = sv("svg", { viewBox: "0 0 " + W + " " + H, class: "bv-quad", role: "img", "aria-label": "商品四象限：橫軸銷量、縱軸毛利率" });
    box.appendChild(svg);
    var chips = el("div", "bv-chips"); box.appendChild(chips);
    var tip = el("p", "bv-tip"); box.appendChild(tip);

    function px(x) { return pad + x * (W - pad * 2); }
    function py(y) { return H - pad - y * (H - pad * 2); }
    function draw() {
      var v = d.views[ch];
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var sx = px(v.split_x), sy = py(v.split_y);
      [["puzzle", 0, 0, sx, sy], ["star", sx, 0, W - sx, sy], ["dog", 0, sy, sx, H - sy], ["horse", sx, sy, W - sx, H - sy]].forEach(function (r) {
        svg.appendChild(sv("rect", { x: r[1], y: r[2], width: Math.max(0, r[3]), height: Math.max(0, r[4]), class: "bv-zone " + r[0] + (focus && focus !== r[0] ? " dim" : "") }));
      });
      svg.appendChild(sv("line", { x1: sx, y1: 0, x2: sx, y2: H, class: "bv-axis" }));
      svg.appendChild(sv("line", { x1: 0, y1: sy, x2: W, y2: sy, class: "bv-axis target" }));
      var t1 = sv("text", { x: W - 6, y: sy - 6, class: "bv-lab", "text-anchor": "end" }); t1.textContent = "目標毛利率 " + Math.round(d.target) + "%"; svg.appendChild(t1);
      var t2 = sv("text", { x: W - 6, y: H - 6, class: "bv-lab", "text-anchor": "end" }); t2.textContent = "賣得多 →"; svg.appendChild(t2);
      var t3 = sv("text", { x: 6, y: 14, class: "bv-lab" }); t3.textContent = "↑ 毛利率高"; svg.appendChild(t3);
      v.items.forEach(function (it, i) {
        var c = sv("circle", { cx: px(it.x), cy: py(it.y), r: calm ? it.s : 0, tabindex: 0,
          class: "bv-dot " + it.q + (it.neg ? " neg" : "") + (focus && focus !== it.q ? " dim" : "") + (sel === it.n ? " sel" : "") });
        c.style.setProperty("--i", i);
        var title = sv("title", {}); title.textContent = it.n; c.appendChild(title);
        function show() { sel = it.n; say(it); svg.querySelectorAll(".bv-dot").forEach(function (o) { o.classList.toggle("sel", o === c); }); }
        c.addEventListener("click", show); c.addEventListener("mouseenter", show); c.addEventListener("focus", show);
        svg.appendChild(c);
        if (!calm) requestAnimationFrame(function () { setTimeout(function () { c.setAttribute("r", it.s); }, 20 + i * 14); });
      });
      while (chips.firstChild) chips.removeChild(chips.firstChild);
      QORDER.forEach(function (k) {
        var b = el("button", "bv-chip " + k + (focus === k ? " on" : "")); b.type = "button";
        b.appendChild(el("b", "", String(v.counts[k] || 0))); b.appendChild(el("span", "", d.names[k]));
        b.addEventListener("click", function () { focus = focus === k ? null : k; sel = null; draw(); });
        chips.appendChild(b);
      });
      tabs.querySelectorAll("button").forEach(function (b) { b.classList.toggle("on", b.dataset.ch === ch); });
      if (focus) tip.textContent = d.names[focus] + "：" + d.hints[focus];
      else if (!sel) tip.textContent = "點一個點看商品；點下面的分類只看那一群";
    }
    function say(it) {
      tip.textContent = it.n + "｜" + d.names[it.q] + "｜毛利率 " + it.m + "%｜賣出 " + it.qty.toLocaleString("en-US") + " " + it.u + (it.neg ? "｜虧損" : "");
    }
    tabs.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      ch = b.dataset.ch; sel = null; draw();
    });
    draw();
  }

  var KINDS = { facts: facts, sales: sales, quad: quad };
  document.querySelectorAll(".tp-viz").forEach(function (fig) {
    var raw = fig.querySelector('script[type="application/json"]'), box = fig.querySelector(".tp-viz-body");
    if (!raw || !box) return;
    try {
      var d = JSON.parse(raw.textContent);
      while (box.firstChild) box.removeChild(box.firstChild);
      (KINDS[d.type] || function () {})(box, d);
    } catch (e) { box.textContent = "圖表載入失敗，請看左邊的說明。"; }
  });
})();

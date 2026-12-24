(function () {
  const D = window.RESUME, S = D.shared, $ = s => document.querySelector(s);
  const store = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch (e) { return null; } };
  const list = $("#works");
  let cat = "all", lang = new URLSearchParams(location.search).get("lang") || store("lang") || (/^zh/i.test(navigator.language || "zh") ? "zh" : "en");
  if (!D[lang]) lang = "zh";

  // 內容全部來自自己的 data.js，沒有使用者輸入
  const render = () => {
    const L = D[lang], U = L.ui;
    document.documentElement.lang = U.htmlLang;
    document.querySelectorAll("[data-t]").forEach(el => { el.textContent = U[el.dataset.t]; });
    $("#langBtn").textContent = U.langBtn;
    $("#langBtn").setAttribute("aria-label", U.langBtnLabel);
    list.innerHTML = L.works.map(w => `<a class="card work" href="../${w.url}"><img src="../${w.img}" alt="" width="1280" height="800">
      <span class="card-ref">${w.meta}</span><h3>${w.title}</h3><p>${w.desc}</p><span class="card-more">${U.worksOpen}</span></a>`).join("");
    $("#pfTabs").setAttribute("aria-label", U.worksMore);
    $("#pfTabs").innerHTML = Object.entries(U.pfCats).map(([k, v]) => `<button class="tab${k === cat ? " on" : ""}" aria-pressed="${k === cat}" data-cat="${k}">${v}</button>`).join("");
    $("#pfCards").innerHTML = L.portfolio.filter(p => cat === "all" || p.cat === cat).map(p => `<a class="card" href="${S.portfolioUrls[p.ref]}" target="_blank" rel="noopener">
      <span class="card-ref">${p.ref} · ${U.pfCats[p.cat]}</span><h3>${p.title}</h3><p>${p.desc}</p><span class="card-more">${U.pfOpen}</span></a>`).join("");
  };
  if (list) {
    $("#langBtn").addEventListener("click", () => { lang = lang === "zh" ? "en" : "zh"; store("lang", lang); render(); });
    $("#pfTabs").addEventListener("click", e => { const t = e.target.closest(".tab"); if (t) { cat = t.dataset.cat; render(); $(`[data-cat="${cat}"]`).focus(); } });
    render();
  }

  // 訪客統計與首頁相同；被內嵌時不計
  if (S.goatcounter && window.top === window.self && location.protocol === "https:") {
    const s = document.createElement("script");
    s.async = true; s.src = "https://gc.zgo.at/count.js";
    s.dataset.goatcounter = `https://${S.goatcounter}.goatcounter.com/count`;
    document.body.appendChild(s);
  }
})();

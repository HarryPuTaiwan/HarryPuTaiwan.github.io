// Shared helpers: auto-refresh a page when its server state changes (draft pages while AI works).
(function () {
  const el = document.querySelector('[data-watch]');
  if (!el || localStorage.getItem('moho_tour')) return;  // 驗收導覽進行中由導覽自己決定何時重新整理
  const url = el.dataset.watch;
  let base = null;
  async function tick() {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      const s = await r.json();
      const key = JSON.stringify(s);
      if (base === null) base = key;
      else if (key !== base) { location.reload(); return; }
      document.querySelectorAll('.js-busy').forEach(b => b.hidden = !s.busy);
    } catch (e) { /* server restarting */ }
    setTimeout(tick, 1500);
  }
  tick();
})();

// Auto-refresh list pages every few seconds (drafts, notifications) unless the user is typing.
(function () {
  const el = document.querySelector('[data-autorefresh]');
  if (!el || localStorage.getItem('moho_tour')) return;  // 驗收導覽進行中不自動重新整理
  setInterval(() => {
    const a = document.activeElement;
    if (a && ['INPUT', 'SELECT', 'TEXTAREA'].includes(a.tagName)) return;
    location.reload();
  }, parseInt(el.dataset.autorefresh, 10) || 4000);
})();

// ---- 需求出處：把 [04:13]、（規格書 12.3）這類引用變成小標籤，可以整頁隱藏 ----
(function () {
  const RE = /(\[\d{2}:\d{2}(?:[–-]\d{2}:\d{2})?\](?:、\[\d{2}:\d{2}(?:[–-]\d{2}:\d{2})?\])*|[（(]規格書[^）)]{1,24}[）)])/g;
  const root = document.querySelector('main');
  if (root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: n => (n.parentElement.closest('textarea,pre,script,style,option,.cite,input') ? NodeFilter.FILTER_REJECT
        : RE.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP)
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(n => {
      const frag = document.createDocumentFragment();
      let last = 0; const s = n.nodeValue; RE.lastIndex = 0; let m;
      while ((m = RE.exec(s))) {
        frag.appendChild(document.createTextNode(s.slice(last, m.index)));
        const sp = document.createElement('span'); sp.className = 'cite';
        sp.textContent = m[0].replace(/^[（(]|[）)]$/g, '');
        sp.title = m[0].startsWith('[') ? '訪談逐字稿的時間點' : '規格書章節';
        frag.appendChild(sp); last = m.index + m[0].length;
      }
      frag.appendChild(document.createTextNode(s.slice(last)));
      n.replaceWith(frag);
    });
  }
  const box = document.getElementById('citetoggle');
  const on = localStorage.getItem('moho_cite') === '1';   // 預設不顯示出處
  document.documentElement.classList.toggle('nocite', !on);
  if (box) {
    box.checked = on;
    box.addEventListener('change', () => {
      localStorage.setItem('moho_cite', box.checked ? '1' : '0');
      document.documentElement.classList.toggle('nocite', !box.checked);
    });
  }
})();

// ---- 找功能：用店裡的說法找到對應的頁面 ----
(function () {
  const input = document.getElementById('finder');
  const list = document.getElementById('finderlist');
  if (!input) return;
  const F = [
    ['/today', '今日待辦', '今天要做的事，點了直接處理', '今天 待辦 首頁 開始 要做什麼'],
    ['/dashboard', '儀表板', '業績、獲利、商品、客戶、來客、供應與損耗', '儀表板 營業額 業績 生意 統計 數字 kpi 獲利 毛利 淨利 報表'],
    ['/morning', '晨報', '每天開店前的 Email 與 LINE 摘要、預警明細', '晨報 早上 8點 信 email 預警 明細 line 何太太 綁定'],
    ['/drafts', '訂單草稿', 'LINE、語音、表單進來的訂單，核准後才成立', '訂單 接單 line 草稿 核准 確認 客戶 下單 錯字 語音'],
    ['/orders', '訂單與改期', '已成立的批發訂單、改交貨日', '訂單 改期 改日期 換日子 交貨日 延後 善緣'],
    ['/reschedules', '改期申請', '客戶從表單或 LINE 申請改期，核准才生效', '改期 申請 核准 交期'],
    ['/pickups', '客人取貨', '批發客戶來拿或送貨，只標例外（沒來拿、拿一部分）', '今日取貨 取貨 送貨 沒來拿 未取 部分 寄放'],
    ['/replenish', '叫貨建議', '今天該叫什麼、叫幾箱、為什麼；下載 Excel', '叫貨 補貨 補貨建議 訂貨 進貨 要叫什麼 幾箱 excel 建議 最晚 下單'],
    ['/purchasing', '採購單', '草稿、核准、寄出、在途、已結案', '採購 採購單 叫貨單 寄信 供應商 在途 逾期 延誤 晚到 前置 結案 歷史'],
    ['/receiving', '到貨盤點', '貨到了逐項點收，登記後產生到貨單', '到貨 盤點 點收 收貨 進貨 貨到了 登記 今天到'],
    ['/arrivals', '到貨單', '每次到貨送了哪些、幾箱、晚幾天、為什麼晚', '到貨單 RV 到貨 收貨 晚到 延誤 進貨紀錄'],
    ['/freezer', '冷凍庫', '未來兩週每天幾箱、會不會超過 90 箱、叫哪家晚點送', '冷凍庫 滿 爆 塞不下 90箱 延後 晚點送 容量'],
    ['/inventory', '每日庫存', '每個品項的期初、進出、期末', '庫存 剩多少 盤點 期末 數量'],
    ['/future', '未來庫存', '未來每天預計剩多少、哪天會斷貨', '未來 未來庫存表 預測 斷貨 賣光 缺貨 不夠'],
    ['/expiry', '效期與即期', '快到期、過期的批次；降價、送善緣、報廢', '效期 即期 即期品 過期 快壞 快過期 報廢 降價 出清 送善緣 到期日 先進先出'],
    ['/consign', '寄售', '廠商寄放的貨：要進多少、退回多少、對帳', '寄售糕粿 糕粿 寄售 巧洋 拜拜 壽桃 發糕 紅龜粿 退回'],
    ['/close', '打烊作業', '上傳 POS、確認取貨、處理即期，一次完成', '打烊 關店 pos 上傳 收銀 結帳'],
    ['/pos', 'POS 銷售與夜市大單', '重複匯出、退貨、夜市大量採購', 'pos 重複 退貨 大量 夜市 攤販 匯入'],
    ['/dashboard?tab=products&p=7', '商品銷售排行（原週報）', '賣得好、賣不動、每項賣多少賺多少', '報表 週報 賣得好 賣不動 排行 銷售 品類'],
    ['/dashboard?tab=supply', '損耗與供應商（原損失報表）', '報廢、送善緣、準時率、到貨完整率', '損失 報廢 送善緣 損耗 準時率 完整率'],
    ['/forecast', '需求預估', '28 天日均、剔除哪些日子、節日係數', '日均 一天賣多少 28天 預估 剔除 拜拜 節日'],
    ['/rules', '規則說明', '每條規則的白話說明，可以代入品項試算', '規則 為什麼 說明 算法 怎麼算 安全量'],
    ['/settings', '店家設定', '節日倍數、即期門檻、安全量天數、冷凍庫容量、晨報時間', '設定 倍數 係數 節日 即期門檻 安全量 容量 信箱'],
    ['/pos/imports', 'POS 匯入', '每天匯入了哪些 POS 檔、成功與否、失敗原因', 'POS CSV 匯入 失敗 資料夾 收銀 銷售'],
    ['/connect', '連線設定（LINE・Email）', 'LINE 官方帳號金鑰、Gmail 寄信、測試信箱', 'LINE key 金鑰 token secret webhook Gmail email 信箱 寄信 綁定'],
    ['/customers', '客人與 LINE 好友', '批發客戶、慣用供應商、LINE 好友綁定', '客戶 客人 慣用 供應商 送貨 自取 LINE 好友 綁定'],
    ['/typos', '常見錯字', '所有客戶共用的錯字表與修正建議，給 AI 參考', '寫法 錯字 修正 建議 對應'],
    ['/dashboard?tab=customers', '客戶獲利排行', '批發客人的營業額、毛利、下單次數、集中度', '客戶 客人 獲利 排行 營業額 毛利 淨利 批發 占比 集中'],
    ['/deliveries', '送貨單／揀貨單', '每天要送的單附地址，可以列印；揀貨單加總當天全部的單', '送貨 送貨單 揀貨 揀貨單 地址 路線 列印'],
    ['/dashboard?tab=traffic', '來客時段', 'POS 星期×時段來客數、客單價', 'POS 時段 尖峰 客單價 來客'],
    ['/suppliers', '供應商管理', '新增、修改供應商；延誤統計與前置天數', '供應商 廠商 前置天數 延誤 聯絡人 email 叫貨日 新增供應商'],
    ['/items', '商品', '54 個品項、供應商、箱入數、單價', '品項 品項主檔 主檔 商品 新增商品 箱入 單價 供應商'],
    ['/notifications', '通知', '需要處理的事件，處理完自動結案', '通知 通知中心 提醒 鈴鐺 事件'],
    ['/outbox', '寄件匣（測試信箱）', '系統寄出的信與 LINE 推播', '寄件 信件 email 附件 測試信箱'],
    ['/form', '手機表單', '客戶從圖文選單開的下單表單', '表單 圖文選單 rich menu 手機 下單'],
    ['/audit', '操作紀錄', '誰在什麼時候改了什麼', '紀錄 稽核 audit 誰改的'],
    ['/dev', '開發者面板', '系統日期、AI 提供者、備份與還原', '開發 日期 重置 備份 還原 ai'],
  ];
  let sel = 0, shown = [], seq = 0, timer = null;
  const esc = x => String(x).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  function render() {
    const all = shown;
    sel = 0;
    list.innerHTML = all.length ? all.map((f, i) => `<a href="${esc(f[0])}" class="${i === sel ? 'sel' : ''}">${esc(f[1])}<small>${esc(f[2])}</small></a>`).join('')
      : '<div class="none">找不到。試試商品名、客人名、訂單號，或「叫貨」「到貨」「冷凍庫」。</div>';
    list.hidden = false;
  }
  function draw() {
    const t = input.value.trim().toLowerCase().replace(/\s+/g, '');
    shown = F.map(f => {
      const hay = (f[1] + f[2] + ' ' + f[3]).toLowerCase();
      let score = 0;
      if (!t) score = 1;
      else if (f[1].toLowerCase().includes(t)) score = 3;
      else if (f[3].toLowerCase().split(' ').some(k => k && (k.includes(t) || t.includes(k)))) score = 2;
      else if (t.length >= 2 && [...t].filter(ch => hay.includes(ch)).length >= Math.ceil(t.length * 0.75)) score = 1;
      return [score, f];
    }).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]).map(x => x[1]);
    if (t) shown = shown.slice(0, 5);
    render();
    clearTimeout(timer);
    if (!t) return;
    const my = ++seq;   // 商品、客人、訂單號、採購單號：問伺服器
    timer = setTimeout(() => fetch('/find?q=' + encodeURIComponent(input.value.trim())).then(r => r.json()).then(d => {
      if (my !== seq) return;
      // 找到的商品、客人、單號放在功能頁前面
      shown = (d.items || []).map(x => [x.url, x.title, x.sub]).concat(shown);
      render();
    }).catch(() => {}), 150);
  }
  input.addEventListener('focus', draw);
  input.addEventListener('input', draw);
  input.addEventListener('keydown', e => {
    const as = list.querySelectorAll('a');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!as.length) return;
      as[sel].classList.remove('sel'); sel = (sel + (e.key === 'ArrowDown' ? 1 : as.length - 1)) % as.length; as[sel].classList.add('sel');
    } else if (e.key === 'Enter' && as[sel]) { location.href = as[sel].getAttribute('href'); }
    else if (e.key === 'Escape') { list.hidden = true; input.blur(); }
  });
  document.addEventListener('click', e => { if (!e.target.closest('.finder')) list.hidden = true; });
})();

// ---- 小提醒（店方 2026/12/7）：toast('已複製') ----
function toast(text) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('on'), 1800);
}

// ---- 送出前確認、送出中狀態（店方 2026/12/7）----
// data-confirm（放在 form 或按鈕上）：會寄信、傳 LINE、改庫存的動作先講清楚影響再確認。
// 送出後按鈕變「處理中…」，避免沒反應就重按；太久沒回應時提醒先重新整理看結果，不要重按。
(function () {
  document.addEventListener('submit', e => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement) || (form.method || '').toLowerCase() !== 'post') return;
    const btn = e.submitter;
    const msg = (btn && btn.dataset.confirm) || form.dataset.confirm;
    if (msg && !e.defaultPrevented && !window.confirm(msg)) { e.preventDefault(); return; }
    setTimeout(() => {   // 等瀏覽器收好表單內容（含按下的按鈕）才停用，否則按鈕的值不會送出
      if (e.defaultPrevented || form.target === '_blank') return;
      form.querySelectorAll('button:not([type=button])').forEach(b => {
        b.dataset.label = b.textContent; b.disabled = true;
      });
      if (btn && !btn.classList.contains('nobusy')) btn.textContent = '處理中…';
      form.dataset.busy = setTimeout(() => {
        if (btn) btn.textContent = '還在處理…';
        if (!form.querySelector('.busy-hint')) form.insertAdjacentHTML('beforeend',
          '<span class="busy-hint small">很久沒回應的話，請重新整理頁面看結果，不要重按（寄信、傳 LINE 不會重複送出）。</span>');
      }, 12000);
    }, 0);
  });
  // 從上一頁回來時，按鈕恢復
  window.addEventListener('pageshow', ev => {
    if (!ev.persisted) return;
    document.querySelectorAll('form button[disabled][data-label]').forEach(b => { b.disabled = false; b.textContent = b.dataset.label; });
    document.querySelectorAll('.busy-hint').forEach(x => x.remove());
  });
})();

// ---- 到貨數量：輸入幾包，旁邊即時顯示等於幾箱（2026/12/8）----
(function () {
  const fmt = n => (Math.round(n * 10) / 10).toString();
  const show = inp => {
    const out = inp.parentElement && inp.parentElement.querySelector('.boxcalc');
    if (!out) return;
    const per = +inp.dataset.case || 1, v = +inp.value || 0;
    out.textContent = per > 1 ? `＝ ${fmt(v / per)} 箱（一箱 ${per} ${out.dataset.unit || ''}）` : '';
  };
  document.addEventListener('input', e => { if (e.target.matches && e.target.matches('input[data-case]')) show(e.target); });
  const init = () => document.querySelectorAll('input[data-case]').forEach(show);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

// 大頭貼（左上角店家 LOGO、LINE 好友）：點一下放大預覽；點任何地方或按 Esc 關掉（2026/12/8）
(() => {
  let box;
  const close = () => { if (box) box.hidden = true; };
  document.addEventListener('click', e => {
    const img = e.target.closest && e.target.closest('img.avatar, img.zoomable');
    if (!img) { if (box && !box.hidden && box.contains(e.target)) close(); return; }
    e.preventDefault(); e.stopPropagation();
    if (!box) {
      box = document.createElement('div');
      box.id = 'avatarview';
      box.innerHTML = '<img alt=""><b></b><small>點任何地方關閉</small>';
      document.body.appendChild(box);
    }
    box.querySelector('img').src = img.currentSrc || img.src;
    box.querySelector('b').textContent = img.alt || '';
    box.hidden = false;
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
})();

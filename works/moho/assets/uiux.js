/* 主題 06 UI/UX 的示意圖：點「首頁／選單／案件頁／案件進度」切換。不連外、不用任何套件。 */
(function () {
  var box = document.querySelector(".ux-viz");
  if (!box) return;
  var tabs = box.querySelectorAll(".bv-tabs button"), tip = box.querySelector(".bv-tip");
  tabs.forEach(function (b) {
    b.addEventListener("click", function () {
      box.dataset.v = b.dataset.v;
      tip.textContent = b.dataset.tip;
      tabs.forEach(function (x) { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); });
    });
  });
})();

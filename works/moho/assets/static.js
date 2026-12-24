/* 靜態展示：按鈕和沒有匯出的連結只提示，不送出任何資料 */
function staticNotice() { toast("展示用靜態畫面，這個操作不會執行"); }
document.addEventListener("submit", function (e) { e.preventDefault(); e.stopImmediatePropagation(); staticNotice(); }, true);
document.addEventListener("click", function (e) {
  var x = e.target.closest("[data-static], .rsup-make");
  if (x) { e.preventDefault(); e.stopImmediatePropagation(); staticNotice(); }
}, true);

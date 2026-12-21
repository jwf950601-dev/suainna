// 三個頁面共用：按分頁時芒果晃一下
// 換到新頁面時，那一頁分頁上的芒果會自己晃一下（寫在style.css）；
// 這裡處理「按下去的瞬間」，手機沒有滑鼠移過去的效果，按下去就先晃
document.querySelectorAll('.tabs a').forEach((a) => {
  a.addEventListener('pointerdown', () => {
    a.classList.remove('swing');
    void a.offsetWidth;   //讓瀏覽器重新開始動畫
    a.classList.add('swing');
  });
  a.addEventListener('animationend', () => a.classList.remove('swing'));
});

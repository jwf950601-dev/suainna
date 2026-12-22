// 檨仔頁：捲動時讓內容出現、土檨仔動起來、頂端進度條、聽讀音按鈕
// 動畫本身寫在 suainna.css，這裡只負責「什麼時候」加上 class
(() => {
  // 1. 內容板（board）和土檨仔（host）各自捲進畫面時加上 is-in，只加一次
  //    手機上土檨仔在投影片下面，分開判斷，對話框才會等捲到時才開始一行一行出現
  //    rootMargin 下面 -15%：元素的頂端進到畫面高度 85% 的地方才算「看到了」
  //    另外，整個元素（97% 以上）都已經在畫面裡也算「看到了」：手機上最後一張的土檨仔在頁面最底下，頂端永遠到不了 85% 那條線
  //    不用 100%：小數點的關係，貼在畫面最底下時常常只算到 99.8%
  const show = (el) => { el.classList.add('is-in'); reveal.unobserve(el); whole.unobserve(el); };
  const reveal = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) show(e.target); });
  }, { rootMargin: '0px 0px -15% 0px' });
  const whole = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.intersectionRatio >= 0.97) show(e.target); });
  }, { threshold: 0.97 });
  document.querySelectorAll('.board, .host').forEach((el) => { reveal.observe(el); whole.observe(el); });

  // 2. 投影片在畫面上時加 is-on，離開就拿掉：土檨仔晃動、眨眼這些一直重複的動畫只在看得到時播放
  const onScreen = new IntersectionObserver((entries) => {
    entries.forEach((e) => e.target.classList.toggle('is-on', e.isIntersecting));
  });
  document.querySelectorAll('.slide').forEach((s) => onScreen.observe(s));

  // 3. 頂端進度條：捲動的比例＝進度條長度（一個畫面只更新一次，不會拖慢捲動）
  const bar = document.querySelector('.progress span');
  let waiting = false;
  const update = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
    waiting = false;
  };
  addEventListener('scroll', () => { if (!waiting) { waiting = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', update);
  update();

  // 4. 聽讀音：按一下從頭播放；播放中加 playing，按鈕上的聲波會動
  document.querySelectorAll('.listen').forEach((b) => {
    const a = new Audio(b.dataset.audio);
    b.addEventListener('click', () => { a.currentTime = 0; a.play(); });
    a.addEventListener('play', () => b.classList.add('playing'));
    ['pause', 'ended'].forEach((ev) => a.addEventListener(ev, () => b.classList.remove('playing')));
  });

  // 5. 第3張「檨」的筆順：寫到第幾筆，旁邊「筆畫」的數字就跟著跳到第幾
  //    筆順是教學內容，減少動態時也會播，所以一律從 0 開始數（JavaScript 沒開時沒有動畫，HTML 裡寫的 17 照樣顯示）
  const write = document.querySelector('.write');
  if (write) {
    const count = document.querySelector('[data-count]');
    count.textContent = '0';
    write.querySelectorAll('.ink').forEach((p, k) => p.addEventListener('animationstart', () => { count.textContent = k + 1; }));
    //再寫一次：拿掉 run 讓動畫停掉，讀一次尺寸讓瀏覽器先畫出「沒有動畫」的樣子，再加回 run 就會從第一筆重來
    document.querySelector('.rewrite').addEventListener('click', () => {
      write.classList.remove('run');
      count.textContent = '0';
      write.getBoundingClientRect();
      write.classList.add('run');
    });
  }
})();

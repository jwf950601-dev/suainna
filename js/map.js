// 屏東縣芒果分布地圖
// 鄉鎮資料由研究repo的 03_Code/05_網站/匯出網站資料.py 產生（data/mango.json、data/towns.geojson）
// 30公尺圖由 03_Code/05_網站/匯出網站30公尺.py 產生（data/30m/{產季}.png、data/30m/bounds.json）

// 5級芒果黃到熟果橘褐的色階（由淺到深，白底對比2.1、2.7、3.8、5.7、9.1，顏色也從黃轉橘）
const RAMP = ['#e6a82a', '#dc8a18', '#c96b10', '#a44f0e', '#743710'];
const TOWN_BREAKS = [50, 150, 300, 600];   // 鄉鎮（公頃）：≤50、50–150、150–300、300–600、>600
const PX_COLOR = '#d0800a';                // 30公尺圖的橘黃色，白底對比3.1（PNG裡已經畫好，這裡只給圖例用）
// 地圖用的顏色從CSS變數讀（改配色只要改style.css的:root）
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const INK = css('--text');                 // 選到的鄉鎮外框（深森林綠）
const EDGE = css('--map-edge');            // 一般鄉鎮界線

const fmt = (v) => (v === null || v === undefined) ? '—' : Math.round(v).toLocaleString('zh-TW');
const classOf = (v, breaks) => { let i = 0; while (i < breaks.length && v > breaks[i]) i++; return i; };
const sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// 先用屏東縣的範圍定好視角
const COUNTY = [[21.89, 120.34], [22.89, 120.92]];
const map = L.map('map', { zoomSnap: 0.25, minZoom: 8, maxZoom: 14, preferCanvas: true })
  .fitBounds(COUNTY, { padding: [10, 10] });

// 底圖有兩種：預設是用內政部縣市界線畫的簡單底圖（陸地白色、海用地圖的底色），
// 想看道路與地名可以切換成國土測繪中心的電子地圖
const nlsc = L.tileLayer('https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}', {
  maxZoom: 18, className: 'basemap-emap',
  attribution: '底圖：<a href="https://maps.nlsc.gov.tw/">內政部國土測繪中心</a>'
});
map.createPane('land').style.zIndex = 210;
map.createPane('labels').style.zIndex = 460;
map.getPane('labels').style.pointerEvents = 'none';
const LABEL_ZOOM = 10;                     // 放大到這個層級才顯示鄉鎮名稱，全縣看的時候不會太擠
const CRISP_ZOOM = 12;                     // 放大到這個層級，30公尺格子才畫出清楚的邊（縮小時用平滑縮放，不然大部分格子會被跳過）
const MODE_HINT = { px: '每個30公尺格子是否判成芒果', town: '各鄉鎮判成芒果的面積' };

// 30公尺圖放在鄉鎮界線上面（圖片不接收滑鼠，提示交給下面的鄉鎮）
map.createPane('px').style.zIndex = 450;
const townRenderer = L.canvas({ padding: 0.3 });
const state = { i: 0, mode: 'px', timer: null, town: -1, hover: -1 };
let D, townLayer, pxLayer, townOrder = [];
const townLyr = {};                        // 鄉鎮名稱 → 地圖上的圖層

function legend() {
  const ctl = L.control({ position: 'bottomright' });
  ctl.onAdd = () => { const div = L.DomUtil.create('div', 'legend'); div.id = 'legend'; return div; };
  ctl.addTo(map);
}

function drawLegend() {
  let html;
  if (state.mode === 'px') {
    html = '<div class="title">30公尺格子</div>' +
      `<div class="row"><span class="sw" style="background:${PX_COLOR}"></span>判成芒果</div>`;
  } else {
    const labs = [`≤ ${TOWN_BREAKS[0]}`, ...TOWN_BREAKS.slice(1).map((b, k) => `${TOWN_BREAKS[k]}–${b}`), `> ${TOWN_BREAKS[TOWN_BREAKS.length - 1]}`];
    html = '<div class="title">芒果面積（公頃，每個鄉鎮）</div>' +
      RAMP.map((c, k) => `<div class="row"><span class="sw" style="background:${c}"></span>${labs[k]}</div>`).join('');
  }
  document.getElementById('legend').innerHTML = html;
}

// 鄉鎮外框：選到的最粗、滑鼠指到的次之
function styleTowns() {
  const s = D.seasons[state.i], t = D.towns;
  townLayer.eachLayer((lyr) => {
    const k = t.names.indexOf(lyr.feature.properties.name);
    const v = k >= 0 ? t.mango[s][k] : 0;
    const on = k === state.town, hov = k === state.hover;
    if (state.mode === 'town') {
      lyr.setStyle({ fillColor: RAMP[classOf(v, TOWN_BREAKS)], fillOpacity: 0.85,
        color: on || hov ? INK : '#ffffff', weight: on ? 1.8 : hov ? 1.4 : 1.2, opacity: 1 });
    } else {
      lyr.setStyle({ fillOpacity: 0, color: on || hov ? INK : EDGE, weight: on ? 1.8 : hov ? 1.4 : 0.8, opacity: on || hov ? 1 : 0.6 });
    }
    if (on || hov) lyr.bringToFront();
  });
}

function update() {
  const s = D.seasons[state.i], t = D.towns;
  document.getElementById('seasonYear').textContent = s;
  //拉桿左邊已走過的部分塗芒果色，填到圓鈕中心（和刻度用同一個算法）
  document.getElementById('slider').style.setProperty('--fill', `calc(var(--thumb) / 2 + (100% - var(--thumb)) * ${state.i / (D.seasons.length - 1)})`);
  document.getElementById('seasonRange').textContent = `${s - 1}年6月–${s}年5月`;
  if (state.mode === 'px') showPx(s);
  styleTowns();

  // 總數：沒選鄉鎮是全縣，選了就是那個鄉鎮
  const k = state.town;
  document.getElementById('scopeName').textContent = k >= 0 ? `${t.names[k]}（${s}產季）` : `全縣（${s}產季）`;
  document.getElementById('resetTown').hidden = k < 0;
  document.getElementById('statMango').textContent = fmt(k >= 0 ? t.mango[s][k] : sum(t.mango[s]));
  document.getElementById('statCrop').textContent = fmt(k >= 0 ? t.crop[s][k] : sum(t.crop[s]));
  document.getElementById('statGray').textContent = fmt(k >= 0 ? t.gray[s][k] : sum(t.gray[s]));

  // 清單的數字跟著產季換，順序固定（不然播放時會一直跳）
  townOrder.forEach((j) => {
    const row = document.getElementById(`town-${j}`);
    row.querySelector('.mango').textContent = fmt(t.mango[s][j]);
    row.querySelector('.crop').textContent = fmt(t.crop[s][j]);
  });
  drawLegend();
  saveUrl();
}

// 把產季、模式、鄉鎮記在網址上，重新整理或分享網址時會回到同一個畫面
function saveUrl() {
  const q = new URLSearchParams();
  q.set('season', D.seasons[state.i]);
  if (state.mode !== 'px') q.set('mode', state.mode);
  if (state.town >= 0) q.set('town', D.towns.names[state.town]);
  history.replaceState(null, '', `?${q}`);
}

function townTip(name) {
  const s = D.seasons[state.i], t = D.towns, k = t.names.indexOf(name);
  if (k < 0) return name;
  return `<strong>${name}</strong>（${s}產季）<br>判成芒果 ${fmt(t.mango[s][k])}公頃<br>農情調查 ${fmt(t.crop[s][k])}公頃<br>無法判斷 ${fmt(t.gray[s][k])}公頃`;
}

// 選鄉鎮：清單和地圖兩邊都可以選，再點一次取消，回到全縣
function selectTown(k, { fly = true } = {}) {
  state.town = (k === state.town) ? -1 : k;
  document.querySelectorAll('.town').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.k === state.town)));
  if (fly) {
    const opt = { duration: reduced() ? 0 : 0.6 };
    if (state.town >= 0) map.flyToBounds(townLyr[D.towns.names[state.town]].getBounds(), { ...opt, padding: [30, 30], maxZoom: 12 });
    else map.flyToBounds(COUNTY, { ...opt, padding: [10, 10] });
  }
  update();
}

//在地圖上點鄉鎮時，只捲動旁邊的鄉鎮清單，不捲動整頁
//（scrollIntoView會連整頁一起捲，手機的清單在地圖下面，地圖會被拉出畫面）
function scrollListTo(k) {
  const list = document.getElementById('townList'), b = document.getElementById(`town-${k}`);
  if (!b || list.scrollHeight <= list.clientHeight) return;   //手機上清單沒有自己的捲軸，不用捲
  const l = list.getBoundingClientRect(), r = b.getBoundingClientRect();
  if (r.top < l.top) list.scrollTop += r.top - l.top;
  else if (r.bottom > l.bottom) list.scrollTop += r.bottom - l.bottom;
}

function hoverTown(k) {
  state.hover = k;
  document.querySelectorAll('.town').forEach((b) => b.classList.toggle('hover', +b.dataset.k === k));
  styleTowns();
}

function buildList() {
  const t = D.towns;
  // 依各產季平均農情種植面積排序，主要產區在最上面
  const mean = t.names.map((n, j) => sum(D.seasons.map((s) => t.crop[s][j])) / D.seasons.length);
  townOrder = t.names.map((n, j) => j).sort((a, b) => mean[b] - mean[a]);
  document.getElementById('townList').innerHTML = townOrder.map((j) =>
    `<li><button type="button" class="town" id="town-${j}" data-k="${j}" aria-pressed="false">` +
    `<span>${t.names[j]}</span><span class="n mango"></span><span class="n crop"></span></button></li>`).join('');
  document.querySelectorAll('.town').forEach((b) => {
    const k = +b.dataset.k;
    b.addEventListener('click', () => selectTown(k));
    //只有滑鼠才算「滑過」：手機點一下也會觸發mouseenter，地圖上的鄉鎮會一直亮著
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hoverTown(k); });
    b.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hoverTown(-1); });
    b.addEventListener('focus', () => hoverTown(k));
    b.addEventListener('blur', () => hoverTown(-1));
  });
}

// 30公尺圖：每個產季的圖片先下載、解碼好，換年份時圖和年份才會同步
const imgCache = {};
function loadPx(s) {
  if (!imgCache[s]) { const im = new Image(); im.src = `data/30m/${s}.png`; imgCache[s] = im.decode().catch(() => {}); }
  return imgCache[s];
}
function showPx(s) {
  loadPx(s).then(() => { if (D.seasons[state.i] === s && state.mode === 'px') pxLayer.setUrl(`data/30m/${s}.png`); });
}

// 拉桿下方的刻度：每個產季一條短線，標出頭尾與2011–2013的缺口
function buildTicks() {
  const n = D.seasons.length - 1, el = document.getElementById('ticks');
  const pos = (i) => `calc(var(--thumb) / 2 + (100% - var(--thumb)) * ${i / n})`;
  let html = D.seasons.map((s, i) => `<span class="tick" style="left:${pos(i)}"></span>`).join('');
  const gap = D.seasons.findIndex((s, i) => i > 0 && s - D.seasons[i - 1] > 1);
  html += `<span class="tick-label first" style="left:${pos(0)}">${D.seasons[0]}</span>`;
  html += `<span class="tick-label last" style="left:${pos(n)}">${D.seasons[n]}</span>`;
  if (gap > 0) {
    html += `<span class="tick-label end" style="left:${pos(gap - 1)}">${D.seasons[gap - 1]}</span>`;
    html += `<span class="tick-label start" style="left:${pos(gap)}">${D.seasons[gap]}</span>`;
    html += `<span class="tick-gap" style="left:${pos(gap - 0.5)}"></span>`;
  }
  el.innerHTML = html;
}

function setMode(mode) {
  state.mode = mode;
  document.getElementById('modeHint').textContent = MODE_HINT[mode];
  if (mode === 'px') { map.addLayer(pxLayer); pxLayer.setUrl(`data/30m/${D.seasons[state.i]}.png`); } else map.removeLayer(pxLayer);
  document.getElementById('pxNote').hidden = mode !== 'px';
  update();
}

// 讀資料：任何一個檔案失敗就顯示錯誤訊息，不要讓畫面停在「—」
const getJson = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(`${url} ${r.status}`); return r.json(); });
const status = document.getElementById('mapStatus');
Promise.all([getJson('data/mango.json'), getJson('data/towns.geojson'), getJson('data/30m/bounds.json'), getJson('data/counties.geojson')]).then(([data, towns, px, counties]) => {
  D = data;
  status.hidden = true;

  // 簡單底圖：陸地＋縣市名稱＋鄉鎮名稱（鄉鎮名稱放大才出現）
  const land = L.geoJSON(counties, {
    pane: 'land', renderer: L.canvas({ pane: 'land' }), interactive: false,
    style: (f) => ({ fillColor: f.properties.name === '屏東縣' ? css('--land') : css('--land-other'), fillOpacity: 1,
      color: css('--coast'), weight: 0.8 }),
    attribution: '行政界線：內政部'
  });
  const NEIGHBOR = [['高雄市', 22.95, 120.55], ['臺東縣', 22.75, 121.05]];
  const countyLabels = NEIGHBOR.map(([n, lat, lon]) => L.marker([lat, lon], { pane: 'labels', interactive: false,
    icon: L.divIcon({ className: 'map-label county-label', html: `<span>${n}</span>`, iconSize: null }) }));
  const townLabels = L.layerGroup(towns.features.map((f) => L.marker([f.properties.lat, f.properties.lon], {
    pane: 'labels', interactive: false, icon: L.divIcon({ className: 'map-label', html: `<span>${f.properties.name.replace(/[鄉鎮市]$/, '')}</span>`, iconSize: null }) })));
  const simple = L.layerGroup([land, ...countyLabels]).addTo(map);
  const showLabels = () => {
    const on = map.hasLayer(simple) && map.getZoom() >= LABEL_ZOOM;
    if (on && !map.hasLayer(townLabels)) map.addLayer(townLabels);
    if (!on && map.hasLayer(townLabels)) map.removeLayer(townLabels);
  };
  map.on('zoomend baselayerchange', showLabels);
  showLabels();
  //手機地圖比較窄，縣市名稱會被地圖邊緣切掉一半，太靠邊時先藏起來
  const fitCountyLabels = () => {
    const size = map.getSize();
    countyLabels.forEach((m) => {
      const el = m.getElement();
      if (!el) return;
      const p = map.latLngToContainerPoint(m.getLatLng());
      const inside = p.x > 40 && p.x < size.x - 40 && p.y > 16 && p.y < size.y - 16;
      el.style.visibility = inside ? '' : 'hidden';
    });
  };
  map.on('moveend resize baselayerchange', fitCountyLabels);
  fitCountyLabels();
  map.getContainer().classList.add('sea');
  map.on('baselayerchange', (e) => map.getContainer().classList.toggle('sea', e.layer === simple));
  // 地圖比較窄時（手機、平板直拿的三欄版面），底圖切換收成一個圖示，點了才展開，才不會蓋到上方中間的「回到全縣」
  //看的是地圖本身的寬度，不是螢幕寬度；平板轉方向、視窗拉大拉小時重新判斷
  const narrow = () => map.getSize().x < 600;
  const addLayersCtl = () => L.control.layers({ '簡單底圖': simple, '電子地圖（道路、地名）': nlsc }, null,
    { position: 'topright', collapsed: narrow() }).addTo(map);
  let layersCtl = addLayersCtl();
  map.on('resize', () => { if (narrow() !== layersCtl.options.collapsed) { layersCtl.remove(); layersCtl = addLayersCtl(); } });
  // 縮小看全縣時，30公尺圖用平滑縮放（零星的地方變淡、成片的地方顏色深），放大後才畫清楚的格子邊
  const crisp = () => map.getContainer().classList.toggle('px-crisp', map.getZoom() >= CRISP_ZOOM);
  map.on('zoomend', crisp);
  crisp();
  pxLayer = L.imageOverlay(`data/30m/${D.seasons[0]}.png`, px.bounds, { pane: 'px', className: 'px-overlay' });
  const slider = document.getElementById('slider');
  slider.max = D.seasons.length - 1;
  // 網址可以指定產季、模式、鄉鎮，例如 index.html?season=2022&mode=town&town=枋山鄉
  const q = new URLSearchParams(location.search);
  const qs = D.seasons.indexOf(+q.get('season'));
  state.i = qs >= 0 ? qs : D.seasons.indexOf(2019);
  slider.value = state.i;

  townLayer = L.geoJSON(towns, {
    renderer: townRenderer,
    onEachFeature: (f, lyr) => {
      townLyr[f.properties.name] = lyr;
      const k = () => D.towns.names.indexOf(f.properties.name);
      lyr.bindTooltip(() => townTip(f.properties.name), { sticky: true });
      // 在地圖上點鄉鎮也會選到清單上的同一個鄉鎮
      lyr.on('click', () => { selectTown(k(), { fly: false }); scrollListTo(k()); });
      lyr.on('mouseover', () => hoverTown(k()));
      lyr.on('mouseout', () => hoverTown(-1));
    }
  }).addTo(map);
  buildList();
  buildTicks();
  legend();

  slider.addEventListener('input', () => { state.i = +slider.value; update(); });
  document.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', () => setMode(r.value)));

  const btn = document.getElementById('play');
  // 播放：一年一年往後，下一年的圖下載好才換，播到最後一年就停
  // 播放中暫停aria-live，不然讀螢幕軟體每1.2秒念一次；停下來再念目前的產季
  const last = D.seasons.length - 1;
  const live = (on) => ['seasonBox', 'scopeBox'].forEach((id) => document.getElementById(id).setAttribute('aria-live', on ? 'polite' : 'off'));
  const playing = (on) => { btn.setAttribute('aria-pressed', String(on)); btn.setAttribute('aria-label', on ? '暫停' : '播放'); live(!on); };
  const stop = () => { clearTimeout(state.timer); state.timer = null; playing(false); };
  const tick = async () => {
    if (state.i >= last) { stop(); return; }
    await loadPx(D.seasons[state.i + 1]);
    if (!state.timer) return;                //等圖片時被按了暫停
    state.i += 1; slider.value = state.i; update();
    state.timer = setTimeout(tick, 1200);
  };
  btn.addEventListener('click', () => {
    if (state.timer) { stop(); return; }
    if (state.i >= last) { state.i = 0; slider.value = 0; update(); }   //在最後一年按播放，從頭開始
    playing(true);
    state.timer = setTimeout(tick, 600);
  });
  ['pointerdown', 'keydown'].forEach((ev) => slider.addEventListener(ev, () => { if (state.timer) stop(); }));   //拖拉桿或用方向鍵就停止播放
  document.getElementById('resetTown').addEventListener('click', () => selectTown(state.town));
  //按Esc也可以回到全縣
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.town >= 0) selectTown(state.town); });

  // 一開始的模式與鄉鎮照網址
  const mode = q.get('mode') === 'town' ? 'town' : 'px';
  document.querySelector(`input[name=mode][value=${mode}]`).checked = true;
  setMode(mode);
  const tk = D.towns.names.indexOf(q.get('town'));
  if (tk >= 0) selectTown(tk);
  // 畫面出來之後，背景慢慢下載其他產季的圖（共約2 MB），播放時就不用等
  setTimeout(() => D.seasons.forEach(loadPx), 1500);
}).catch((err) => {
  status.textContent = '資料載入失敗，請重新整理頁面。如果還是不行，可能是網路連線有問題。';
  status.classList.add('error');
  //沒有資料時，播放、拉桿、模式切換都不能用，設成停用免得按了沒反應
  document.querySelectorAll('#play, #slider, input[name=mode]').forEach((el) => { el.disabled = true; });
  console.error(err);
});

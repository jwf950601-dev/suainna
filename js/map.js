// 屏東縣芒果分布地圖
// 資料由研究repo的 03_Code/05_網站/匯出網站資料.py 產生（data/mango.json、data/towns.geojson）
// 30公尺圖由 03_Code/05_網站/匯出網站30公尺.py 產生（data/30m/{產季}.png、data/30m/bounds.json）

// 5級橘色色階（由淺到深，已用色彩驗證程式檢查：單一色相、亮度遞減、最淺一級在白底對比≥2:1）
const RAMP = ['#eca851', '#e58212', '#d45f00', '#b6420f', '#8c2f1d'];
const KM_BREAKS = [1, 5, 15, 30];          // 1公里方格（公頃）：≤1、1–5、5–15、15–30、>30
const TOWN_BREAKS = [50, 150, 300, 600];   // 鄉鎮（公頃）：≤50、50–150、150–300、300–600、>600
const GRAY_MIN = 25;                       // 無法判斷≥25公頃（約方格的1/4）才標出來
const GRAY = '#8a8a8a';

const fmt = (v) => (v === null || v === undefined) ? '—' : Math.round(v).toLocaleString('zh-TW');
const classOf = (v, breaks) => { let i = 0; while (i < breaks.length && v > breaks[i]) i++; return i; };

// 先用屏東縣的範圍定好視角，再載入底圖（避免先載入另一個縮放層級的圖塊）
const map = L.map('map', { zoomSnap: 0.5, minZoom: 8, maxZoom: 14, preferCanvas: true })
  .fitBounds([[21.89, 120.34], [22.89, 120.92]], { padding: [10, 10] });
L.tileLayer('https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}', {
  maxZoom: 18, className: 'basemap-gray',
  attribution: '底圖：<a href="https://maps.nlsc.gov.tw/">內政部國土測繪中心</a>'
}).addTo(map);

// 方格和鄉鎮各畫在自己的畫布上：方格的畫布在上層，切換到鄉鎮模式時整張拿掉
map.createPane('cells').style.zIndex = 450;
const cellRenderer = L.canvas({ padding: 0.3, pane: 'cells' });
const townRenderer = L.canvas({ padding: 0.3 });
const cellGroup = L.layerGroup();
const state = { i: 0, mode: 'km', showGray: false, showSmall: false, timer: null };
const SMALL = 1;                           // 預設不顯示判成芒果≤1公頃的方格（2019只有4%在坵塊內，多為零星誤判）
const PX_COLOR = RAMP[2];                  // 30公尺圖的顏色（PNG裡已經畫好，這裡只給圖例用）
let D, P, cellLayers = [], townLayer, pxLayer;

function legend() {
  const ctl = L.control({ position: 'bottomright' });
  ctl.onAdd = () => { const div = L.DomUtil.create('div', 'legend'); div.id = 'legend'; return div; };
  ctl.addTo(map);
}

function drawLegend() {
  if (state.mode === 'px') {
    document.getElementById('legend').innerHTML = '<div class="title">30公尺格子</div>' +
      `<div class="row"><span class="sw" style="background:${PX_COLOR}"></span>判成芒果</div>`;
    return;
  }
  const breaks = state.mode === 'km' ? KM_BREAKS : TOWN_BREAKS;
  const unit = state.mode === 'km' ? '每1公里方格' : '每個鄉鎮';
  const labs = [`≤ ${breaks[0]}`, ...breaks.slice(1).map((b, k) => `${breaks[k]}–${b}`), `> ${breaks[breaks.length - 1]}`];
  let html = `<div class="title">芒果面積（公頃，${unit}）</div>`;
  RAMP.forEach((c, k) => {
    if (state.mode === 'km' && k === 0 && !state.showSmall) return;     // 小於1公頃的方格沒有顯示，圖例也不列
    html += `<div class="row"><span class="sw" style="background:${c}"></span>${labs[k]}</div>`;
  });
  if (state.mode === 'km' && !state.showSmall) html += `<div class="row" style="color:#6b5d4f">≤ 1 未顯示</div>`;
  if (state.mode === 'km' && state.showGray) {
    html += `<div class="row"><span class="sw" style="background:${GRAY};opacity:.55"></span>無法判斷 ≥ ${GRAY_MIN}</div>`;
  }
  document.getElementById('legend').innerHTML = html;
}

function seasonText(s) {
  return `${s}產季<div class="season-sub">${s - 1}年6月–${s}年5月</div>`;
}

function update() {
  const s = D.seasons[state.i];
  document.getElementById('seasonLabel').innerHTML = seasonText(s);
  document.getElementById('tableSeason').textContent = s;
  const m = D.mango[s], g = D.gray[s], t = D.towns;
  if (state.mode === 'px') pxLayer.setUrl(`data/30m/${s}.png`);

  if (state.mode === 'km') {
    cellLayers.forEach((lyr, k) => {
      const v = m[k], gv = g[k];
      // 沒有芒果、也不標無法判斷的方格不填色（fill:false 才不會擋住滑鼠提示）
      if (v > SMALL || (v > 0 && state.showSmall)) {
        lyr.setStyle({ fill: true, fillColor: RAMP[classOf(v, KM_BREAKS)], fillOpacity: 0.9, stroke: false });
      } else if (state.showGray && gv >= GRAY_MIN) {
        lyr.setStyle({ fill: true, fillColor: GRAY, fillOpacity: 0.55, stroke: false });
      } else {
        lyr.setStyle({ fill: false, stroke: false });
      }
      if (state.showGray && gv >= GRAY_MIN && (v > SMALL || (v > 0 && state.showSmall))) lyr.setStyle({ stroke: true, color: GRAY, weight: 1.5, opacity: 0.9 });
    });
  }
  townLayer.eachLayer((lyr) => {
    const k = t.names.indexOf(lyr.feature.properties.name);
    const v = k >= 0 ? t.mango[s][k] : 0;
    if (state.mode === 'town') {
      lyr.setStyle({ fillColor: RAMP[classOf(v, TOWN_BREAKS)], fillOpacity: 0.85, color: '#ffffff', weight: 1.2, opacity: 1 });
    } else {
      lyr.setStyle({ fillOpacity: 0, color: '#6b5d4f', weight: 0.8, opacity: 0.6 });
    }
  });

  const sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
  document.getElementById('statMango').textContent = fmt(sum(t.mango[s]));
  document.getElementById('statCrop').textContent = fmt(sum(t.crop[s]));
  document.getElementById('statGray').textContent = fmt(sum(t.gray[s]));

  const order = t.names.map((n, k) => k).sort((a, b) => (t.crop[s][b] || 0) - (t.crop[s][a] || 0));
  document.querySelector('#townTable tbody').innerHTML = order.map((k) =>
    `<tr><td>${t.names[k]}</td><td>${fmt(t.mango[s][k])}</td><td>${fmt(t.crop[s][k])}</td><td>${fmt(t.gray[s][k])}</td></tr>`).join('');
  drawLegend();
}

function cellTip(k) {
  const s = D.seasons[state.i];
  return `${s}產季<br>判成芒果 約${D.mango[s][k].toFixed(1)}公頃<br>無法判斷 ${D.gray[s][k].toFixed(1)}公頃`;
}

function townTip(name) {
  const s = D.seasons[state.i], t = D.towns, k = t.names.indexOf(name);
  if (k < 0) return name;
  return `<strong>${name}</strong>（${s}產季）<br>判成芒果 ${fmt(t.mango[s][k])}公頃<br>農情調查 ${fmt(t.crop[s][k])}公頃<br>無法判斷 ${fmt(t.gray[s][k])}公頃`;
}

Promise.all([fetch('data/mango.json').then((r) => r.json()), fetch('data/towns.geojson').then((r) => r.json()),
  fetch('data/30m/bounds.json').then((r) => r.json())]).then(([data, towns, px]) => {
  D = data; P = px;
  // 30公尺圖：一張透明PNG疊在方格的圖層上，換產季時只換圖片網址（圖片不接收滑鼠，提示交給下面的鄉鎮）
  pxLayer = L.imageOverlay(`data/30m/${D.seasons[0]}.png`, P.bounds, { pane: 'cells', className: 'px-overlay' });
  const slider = document.getElementById('slider');
  slider.max = D.seasons.length - 1;
  // 網址可以指定產季與模式，例如 index.html?season=2022&mode=town
  const q = new URLSearchParams(location.search);
  const qs = D.seasons.indexOf(+q.get('season'));
  state.i = qs >= 0 ? qs : D.seasons.indexOf(2019);
  slider.value = state.i;

  D.cells.forEach((c, k) => {
    const lyr = L.polygon(c, { renderer: cellRenderer, pane: 'cells', stroke: false, fill: false });
    lyr.bindTooltip(() => cellTip(k), { sticky: true });
    cellGroup.addLayer(lyr);
    cellLayers.push(lyr);
  });
  cellGroup.addTo(map);
  townLayer = L.geoJSON(towns, {
    renderer: townRenderer,
    onEachFeature: (f, lyr) => lyr.bindTooltip(() => townTip(f.properties.name), { sticky: true })
  }).addTo(map);
  legend();
  update();

  slider.addEventListener('input', () => { state.i = +slider.value; update(); });
  document.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', () => {
    state.mode = r.value;
    // 1公里方格模式：方格放上來，提示交給方格，鄉鎮只畫界線
    // 30公尺與鄉鎮模式：拿掉方格，提示放在鄉鎮上（30公尺模式的鄉鎮只畫界線，圖片疊在上面）
    if (state.mode === 'km') {
      map.addLayer(cellGroup);
      townLayer.eachLayer((l) => l.unbindTooltip());
    } else {
      map.removeLayer(cellGroup);
      townLayer.eachLayer((l) => l.bindTooltip(() => townTip(l.feature.properties.name), { sticky: true }));
    }
    if (state.mode === 'px') map.addLayer(pxLayer); else map.removeLayer(pxLayer);
    document.getElementById('pxNote').hidden = state.mode !== 'px';
    // 小於1公頃、無法判斷這兩個選項只對1公里方格有用
    ['showSmall', 'showGray'].forEach((id) => { document.getElementById(id).disabled = state.mode !== 'km'; });
    update();
  }));
  document.getElementById('showGray').addEventListener('change', (e) => { state.showGray = e.target.checked; update(); });
  document.getElementById('showSmall').addEventListener('change', (e) => { state.showSmall = e.target.checked; update(); });

  const btn = document.getElementById('play');
  btn.addEventListener('click', () => {
    if (state.timer) { clearInterval(state.timer); state.timer = null; btn.textContent = '▶ 播放'; return; }
    btn.textContent = '❚❚ 暫停';
    state.timer = setInterval(() => { state.i = (state.i + 1) % D.seasons.length; slider.value = state.i; update(); }, 1200);
  });

  // 一開始是1公里方格模式：鄉鎮只畫界線，提示交給方格
  townLayer.eachLayer((l) => l.unbindTooltip());
  if (q.get('mode') === 'town' || q.get('mode') === 'px') {
    const r = document.querySelector(`input[name=mode][value=${q.get('mode')}]`);
    r.checked = true;
    r.dispatchEvent(new Event('change'));
  }
});

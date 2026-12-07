// 모든 페이지 오른쪽 위에 작은 시세 위젯을 띄운다 (Shadow DOM으로 페이지 CSS와 격리)
(function () {
  if (window.top !== window) return;
  // 이전 인스턴스(같은 탭에 먼저 들어온 것, 또는 확장 ↻ 전의 옛 버전)를 정리하고 새로 띄운다.
  // ↻ 뒤에도 같은 isolated world의 전역이 남으므로 "이미 로드됨" 플래그로 막으면 새 버전이 못 들어온다.
  const TEARDOWN = 'money-check:teardown';
  window.dispatchEvent(new CustomEvent(TEARDOWN));
  const stale = document.getElementById('money-check-widget');
  if (stale) stale.remove(); // 정리 신호를 모르는 옛 버전(0.3 이하) 위젯
  const { DEFAULT_LIST, FX_SYMBOL, priceParts, formatChange, direction } = self.MC;

  const host = document.createElement('div');
  host.id = 'money-check-widget';
  const shadow = host.attachShadow({ mode: 'closed' });
  shadow.innerHTML = `
    <style>
      :host { all: initial; }
      .box {
        position: fixed; top: 8px; right: 8px; z-index: 2147483647;
        font: 11px/1.4 -apple-system, "Segoe UI", "Malgun Gothic", sans-serif;
        background: rgba(20, 20, 24, 0.82); color: #eee;
        border-radius: 6px; padding: 4px 6px; min-width: 150px;
        box-shadow: 0 2px 8px rgba(0,0,0,.25); user-select: none;
        opacity: .9; transition: opacity .15s;
      }
      .box:hover { opacity: 1; }
      .row { display: flex; gap: 8px; justify-content: space-between; white-space: nowrap; }
      .name { flex: 1; overflow: hidden; text-overflow: ellipsis; max-width: 70px; }
      .price { font-variant-numeric: tabular-nums; }
      .krw { color: #999; font-size: 10px; margin-left: 4px; }
      .chg { font-variant-numeric: tabular-nums; min-width: 52px; text-align: right; }
      .up { color: #ff5a5a; } .down { color: #5a9bff; } .flat { color: #aaa; }
      .bar { display: flex; justify-content: flex-end; gap: 6px; margin-top: 2px; color: #888; }
      .bar span { cursor: pointer; } .bar span:hover { color: #fff; }
      .min .rows, .min .bar .gear { display: none; }
      .min { min-width: 0; padding: 2px 6px; }
      .empty { color: #888; }
    </style>
    <div class="box">
      <div class="rows"></div>
      <div class="bar"><span class="gear" title="종목 설정">⚙</span><span class="toggle" title="접기/펼치기">–</span></div>
    </div>`;

  const box = shadow.querySelector('.box');
  const rows = shadow.querySelector('.rows');
  const toggle = shadow.querySelector('.toggle');

  shadow.querySelector('.gear').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'openOptions' }));
  toggle.addEventListener('click', async () => {
    const { collapsed = false } = await chrome.storage.local.get('collapsed');
    chrome.storage.local.set({ collapsed: !collapsed });
  });

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  async function render() {
    const [{ list }, local] = await Promise.all([
      chrome.storage.sync.get('list'),
      chrome.storage.local.get(['quotes', 'hidden', 'collapsed']),
    ]);
    const items = Array.isArray(list) ? list : DEFAULT_LIST;
    const quotes = local.quotes || {};
    const fx = quotes[FX_SYMBOL] ? quotes[FX_SYMBOL].price : null;

    host.style.display = local.hidden ? 'none' : '';
    box.classList.toggle('min', !!local.collapsed);
    toggle.textContent = local.collapsed ? '＋' : '–';

    rows.replaceChildren();
    if (!items.length) rows.append(el('div', 'empty', '⚙에서 종목 추가'));
    for (const item of items) {
      const q = quotes[item.symbol];
      const row = el('div', 'row');
      row.title = item.symbol;
      row.append(el('span', 'name', item.name || item.symbol));
      if (q) {
        const d = direction(q.changePct);
        const p = priceParts(q, fx);
        const price = el('span', 'price ' + d, p.main);
        if (p.krw) price.append(el('span', 'krw', p.krw));
        row.append(price);
        row.append(el('span', 'chg ' + d, formatChange(q.changePct)));
      } else {
        row.append(el('span', 'price flat', '…'));
      }
      rows.append(row);
    }
  }

  // 화면에 보이는 탭에서만 7초마다 갱신을 요청 (실제 호출 여부는 background가 종목별 간격으로 판단)
  const TICK_MS = 7000;
  function tick() {
    if (document.visibilityState !== 'visible' || host.style.display === 'none') return;
    try { chrome.runtime.sendMessage({ type: 'refresh' }).catch(() => {}); }
    catch (e) { clearInterval(timer); } // 확장이 다시 로드돼 끊긴 옛 스크립트
  }
  const timer = setInterval(tick, TICK_MS);
  document.addEventListener('visibilitychange', tick);

  chrome.storage.onChanged.addListener(render);
  window.addEventListener(TEARDOWN, function teardown() {
    window.removeEventListener(TEARDOWN, teardown);
    clearInterval(timer);
    document.removeEventListener('visibilitychange', tick);
    try { chrome.storage.onChanged.removeListener(render); } catch (e) { /* 이미 끊긴 컨텍스트 */ }
    host.remove();
  });
  (document.body || document.documentElement).appendChild(host);
  render();
  chrome.runtime.sendMessage({ type: 'refresh' }).catch(() => {});
})();

// 모든 페이지 오른쪽 위에 작은 시세 위젯을 띄운다 (Shadow DOM으로 페이지 CSS와 격리)
(function () {
  if (window.top !== window || window.__moneyCheckLoaded) return;
  window.__moneyCheckLoaded = true;
  // 확장을 다시 로드하면 예전 위젯이 멈춘 채 남으므로 지우고 새로 만든다
  const stale = document.getElementById('money-check-widget');
  if (stale) stale.remove();
  const { DEFAULT_LIST, FX_SYMBOL, priceParts, formatChange, direction, clampPos } = self.MC;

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
        box-shadow: 0 2px 8px rgba(0,0,0,.25); user-select: none; cursor: grab;
        opacity: .9; transition: opacity .15s;
      }
      .box:hover { opacity: 1; }
      .box.dragging { cursor: grabbing; opacity: 1; transition: none; }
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

  // ── 끌어서 옮기기 (위치는 모든 사이트 공통으로 저장) ──
  let pos = null;
  function applyPos(p) {
    const r = box.getBoundingClientRect();
    pos = clampPos(p, { width: r.width, height: r.height },
      { width: document.documentElement.clientWidth, height: window.innerHeight });
    box.style.right = pos.right + 'px';
    box.style.top = pos.top + 'px';
  }

  box.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('.bar span')) return; // ⚙ / – 버튼은 클릭으로
    e.preventDefault();
    box.setPointerCapture(e.pointerId);
    box.classList.add('dragging');
    const start = { x: e.clientX, y: e.clientY, right: pos.right, top: pos.top };
    const move = (ev) => applyPos({
      right: start.right - (ev.clientX - start.x),
      top: start.top + (ev.clientY - start.y),
    });
    const end = () => {
      box.classList.remove('dragging');
      box.removeEventListener('pointermove', move);
      box.removeEventListener('pointerup', end);
      box.removeEventListener('pointercancel', end);
      chrome.storage.local.set({ pos });
    };
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
  });

  window.addEventListener('resize', () => applyPos(pos));

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  async function render() {
    const [{ list }, local] = await Promise.all([
      chrome.storage.sync.get('list'),
      chrome.storage.local.get(['quotes', 'hidden', 'collapsed', 'pos']),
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
    if (!box.classList.contains('dragging')) applyPos(local.pos);
  }

  chrome.storage.onChanged.addListener(render);
  (document.body || document.documentElement).appendChild(host);
  render();
  chrome.runtime.sendMessage({ type: 'refresh' }).catch(() => {});
})();

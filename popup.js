const { DEFAULT_LIST, FX_SYMBOL, priceParts, formatChange, direction } = self.MC;
const rows = document.getElementById('rows');
const timeEl = document.getElementById('time');
const toggleBtn = document.getElementById('toggle');

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

async function render() {
  const [{ list }, local] = await Promise.all([
    chrome.storage.sync.get('list'),
    chrome.storage.local.get(['quotes', 'hidden', 'updatedAt']),
  ]);
  const items = Array.isArray(list) ? list : DEFAULT_LIST;
  const quotes = local.quotes || {};
  const fx = quotes[FX_SYMBOL] ? quotes[FX_SYMBOL].price : null;

  rows.replaceChildren();
  if (!items.length) rows.append(el('div', 'empty', '종목 설정에서 종목을 추가하세요'));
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
      row.append(el('span', 'price flat', '불러오는 중…'));
    }
    rows.append(row);
  }
  timeEl.textContent = (local.updatedAt
    ? '업데이트 ' + new Date(local.updatedAt).toLocaleTimeString('ko-KR')
    : '') + (fx ? ` · 환율 ${fx.toLocaleString('ko-KR', { maximumFractionDigits: 2 })}원` : '');
  toggleBtn.textContent = local.hidden ? '페이지에 띄우기' : '페이지에서 숨기기';
}

toggleBtn.addEventListener('click', async () => {
  const { hidden = false } = await chrome.storage.local.get('hidden');
  await chrome.storage.local.set({ hidden: !hidden });
});
document.getElementById('settings').addEventListener('click', () => chrome.runtime.openOptionsPage());

chrome.storage.onChanged.addListener(render);
render();
const requestRefresh = () => chrome.runtime.sendMessage({ type: 'refresh' }).catch(() => {});
requestRefresh();
setInterval(requestRefresh, 7000); // 팝업이 열려 있는 동안 계속 갱신

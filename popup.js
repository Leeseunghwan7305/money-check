const { DEFAULT_LIST, FX_SYMBOL, priceParts, formatChange, direction } = self.MC;
const rows = document.getElementById('rows');
const timeEl = document.getElementById('time');

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

async function render() {
  const [{ list }, local] = await Promise.all([
    chrome.storage.sync.get('list'),
    chrome.storage.local.get(['quotes', 'updatedAt']),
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
    if (q && q.ext) {
      // 정규장이 닫혀 있을 때 장외 거래(데이·프리·애프터마켓) 가격
      const d = direction(q.ext.changePct);
      const p = priceParts({ price: q.ext.price, currency: q.currency }, fx);
      const sub = el('div', 'row sub');
      sub.append(el('span', 'name', q.ext.label));
      const price = el('span', 'price ' + d, p.main);
      if (p.krw) price.append(el('span', 'krw', p.krw));
      sub.append(price);
      sub.append(el('span', 'chg ' + d, formatChange(q.ext.changePct)));
      rows.append(sub);
    }
  }
  timeEl.textContent = (local.updatedAt
    ? '업데이트 ' + new Date(local.updatedAt).toLocaleTimeString('ko-KR')
    : '') + (fx ? ` · 환율 ${fx.toLocaleString('ko-KR', { maximumFractionDigits: 2 })}원` : '');
}

document.getElementById('settings').addEventListener('click', () => chrome.runtime.openOptionsPage());

chrome.storage.onChanged.addListener(render);
render();
const requestRefresh = () => chrome.runtime.sendMessage({ type: 'refresh' }).catch(() => {});
requestRefresh();
setInterval(requestRefresh, 7000); // 팝업이 열려 있는 동안 계속 갱신

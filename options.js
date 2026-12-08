const { DEFAULT_LIST } = self.MC;
const listEl = document.getElementById('list');
const form = document.getElementById('add');
const symbolEl = document.getElementById('symbol');
const nameEl = document.getElementById('name');
const msgEl = document.getElementById('msg');

async function getList() {
  const { list } = await chrome.storage.sync.get('list');
  return Array.isArray(list) ? list : DEFAULT_LIST.slice();
}

function setMsg(text, cls) { msgEl.textContent = text; msgEl.className = cls || ''; }

async function render() {
  const list = await getList();
  listEl.replaceChildren();
  list.forEach((item, i) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = item.name || item.symbol;
    const sym = document.createElement('span');
    sym.className = 'sym';
    sym.textContent = item.symbol;
    const up = button('↑', i === 0, () => move(i, -1));
    const down = button('↓', i === list.length - 1, () => move(i, 1));
    const del = button('삭제', false, () => remove(i));
    li.append(name, sym, up, down, del);
    listEl.append(li);
  });
}

function button(label, disabled, onClick) {
  const b = document.createElement('button');
  b.textContent = label;
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}

async function save(list) { await chrome.storage.sync.set({ list }); render(); }

async function move(i, delta) {
  const list = await getList();
  const j = i + delta;
  [list[i], list[j]] = [list[j], list[i]];
  save(list);
}

async function remove(i) {
  const list = await getList();
  list.splice(i, 1);
  save(list);
}

const suggestEl = document.getElementById('suggest');
let suggestions = [];
let active = -1;
let searchSeq = 0;
let timer = null;

function showSuggestions(items) {
  suggestions = items;
  active = items.length ? 0 : -1;
  suggestEl.replaceChildren(...items.map((it, i) => {
    const li = document.createElement('li');
    li.className = i === active ? 'active' : '';
    li.append(it.name + ' ');
    const mkt = document.createElement('span');
    mkt.className = 'mkt';
    mkt.textContent = `${it.market} · ${it.symbol}`;
    li.append(mkt);
    li.addEventListener('mousedown', (e) => { e.preventDefault(); addItem(it.symbol, it.name); });
    return li;
  }));
}

function setActive(i) {
  if (!suggestions.length) return;
  active = (i + suggestions.length) % suggestions.length;
  [...suggestEl.children].forEach((li, j) => { li.className = j === active ? 'active' : ''; });
  suggestEl.children[active].scrollIntoView({ block: 'nearest' });
}

async function runSearch(query) {
  const seq = ++searchSeq;
  const items = query ? await chrome.runtime.sendMessage({ type: 'search', query }) : [];
  if (seq === searchSeq) showSuggestions(items || []); // 늦게 온 이전 검색 결과는 버린다
  return items || [];
}

symbolEl.addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(() => runSearch(symbolEl.value.trim()), 250);
});
symbolEl.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
  else if (e.key === 'Escape') showSuggestions([]);
});
symbolEl.addEventListener('blur', () => showSuggestions([]));

async function addItem(symbol, longName) {
  const list = await getList();
  if (list.some((it) => it.symbol === symbol)) { setMsg('이미 있는 종목이에요.', 'err'); return; }
  list.push({ symbol, name: nameEl.value.trim() || longName });
  await save(list);
  symbolEl.value = ''; nameEl.value = '';
  showSuggestions([]);
  setMsg(`${longName} (${symbol}) 추가했어요.`, 'ok');
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = symbolEl.value.trim();
  if (!input) return;
  clearTimeout(timer);
  // 목록에서 고른 항목이 있으면 그걸로
  if (active >= 0 && suggestions[active]) { const it = suggestions[active]; addItem(it.symbol, it.name); return; }
  setMsg('확인 중…');
  // 코드·티커로 먼저 찾고, 안 되면 이름 검색의 첫 결과
  const found = await chrome.runtime.sendMessage({ type: 'resolve', input });
  if (found) { addItem(found.symbol, found.longName); return; }
  const [first] = await runSearch(input);
  if (first) { addItem(first.symbol, first.name); return; }
  setMsg(`"${input}" 종목을 찾지 못했어요.`, 'err');
});

render();

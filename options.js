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

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = symbolEl.value.trim();
  if (!input) return;
  setMsg('확인 중…');
  const found = await chrome.runtime.sendMessage({ type: 'resolve', input });
  if (!found) { setMsg(`"${input}" 종목을 찾지 못했어요.`, 'err'); return; }
  const list = await getList();
  if (list.some((it) => it.symbol === found.symbol)) { setMsg('이미 있는 종목이에요.', 'err'); return; }
  list.push({ symbol: found.symbol, name: nameEl.value.trim() || found.longName });
  await save(list);
  symbolEl.value = ''; nameEl.value = '';
  setMsg(`${found.longName} (${found.symbol}) 추가했어요.`, 'ok');
});

render();

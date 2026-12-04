importScripts('lib/core.js');
const { DEFAULT_LIST, candidates, chartUrl, parseChart } = self.MC;

const ALARM = 'refresh-quotes';

async function getList() {
  const { list } = await chrome.storage.sync.get('list');
  return Array.isArray(list) ? list : DEFAULT_LIST;
}

async function fetchQuote(symbol) {
  const res = await fetch(chartUrl(symbol));
  if (!res.ok) return null;
  return parseChart(await res.json());
}

async function refresh() {
  const list = await getList();
  const { quotes: old = {} } = await chrome.storage.local.get('quotes');
  const quotes = {};
  await Promise.all(list.map(async (item) => {
    try {
      const q = await fetchQuote(item.symbol);
      quotes[item.symbol] = q || old[item.symbol] || null;
    } catch (e) {
      quotes[item.symbol] = old[item.symbol] || null; // 실패하면 직전 값 유지
    }
  }));
  await chrome.storage.local.set({ quotes, updatedAt: Date.now() });
}

// 입력값(005930, nvda 등)을 실제 조회되는 심볼로 확정
async function resolve(input) {
  for (const sym of candidates(input)) {
    try {
      const q = await fetchQuote(sym);
      if (q) return { symbol: q.symbol, longName: q.longName };
    } catch (e) { /* 다음 후보 */ }
  }
  return null;
}

function ensureAlarm() {
  chrome.alarms.get(ALARM, (a) => {
    if (!a) chrome.alarms.create(ALARM, { periodInMinutes: 1 });
  });
}

// 설치/업데이트 전에 이미 열려 있던 탭에도 위젯을 넣는다 (크롬은 새로 연 페이지에만 자동 주입)
async function injectIntoOpenTabs() {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
  await Promise.all(tabs.map((tab) =>
    chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['lib/core.js', 'content.js'] })
      .catch(() => { /* 웹스토어 등 주입 불가 페이지 */ })));
}

chrome.runtime.onInstalled.addListener(async () => {
  const { list } = await chrome.storage.sync.get('list');
  if (!Array.isArray(list)) await chrome.storage.sync.set({ list: DEFAULT_LIST });
  ensureAlarm();
  await refresh();
  injectIntoOpenTabs();
});

chrome.runtime.onStartup.addListener(() => { ensureAlarm(); refresh(); });
ensureAlarm();

chrome.alarms.onAlarm.addListener((a) => { if (a.name === ALARM) refresh(); });

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.list) refresh();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'resolve') { resolve(msg.input).then(sendResponse); return true; }
  if (msg.type === 'refresh') { refresh().then(() => sendResponse(true)); return true; }
  if (msg.type === 'openOptions') { chrome.runtime.openOptionsPage(); }
});

importScripts('lib/core.js');
const {
  DEFAULT_LIST, candidates, chartUrl, parseChart, planRefresh, FX_SYMBOL, needsFx,
  quoteSource, naverUrl, parseNaver, naverPollingUrl, parseNaverPolling,
} = self.MC;

const ALARM = 'refresh-quotes';

async function getList() {
  const { list } = await chrome.storage.sync.get('list');
  return Array.isArray(list) ? list : DEFAULT_LIST;
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) return null;
  return res.json();
}

async function fetchYahoo(symbol) {
  return parseChart(await fetchJson(chartUrl(symbol)));
}

// 국내 종목은 네이버 실시간 폴링 API로 한 번에, 나머지(와 네이버 실패분)는 Yahoo로 하나씩
async function fetchQuotes(symbols) {
  const result = {};
  const kr = symbols.filter((s) => quoteSource(s).provider === 'naver');
  if (kr.length) {
    try {
      const byCode = {};
      for (const q of Object.values(parseNaverPolling(await fetchJson(naverPollingUrl(kr.map((s) => s.slice(0, 6))))))) {
        byCode[q.symbol.slice(0, 6)] = q;
      }
      for (const s of kr) if (byCode[s.slice(0, 6)]) result[s] = { ...byCode[s.slice(0, 6)], symbol: s };
    } catch (e) { /* 아래에서 Yahoo로 대체 */ }
  }
  await Promise.all(symbols.filter((s) => !result[s]).map(async (s) => {
    try {
      const q = await fetchYahoo(s); // 국내 종목은 약 20분 지연
      if (q) result[s] = q;
    } catch (e) { /* 실패하면 직전 값 유지 */ }
  }));
  return result;
}

// 여러 탭이 동시에 요청해도 갱신은 한 번만 돈다
let inflight = null;
function refresh() {
  if (!inflight) inflight = doRefresh().finally(() => { inflight = null; });
  return inflight;
}

// 종목마다 간격(국내 7초 / 해외·환율 30초)이 안 지났거나 장이 닫혔으면 건너뛴다
async function doRefresh() {
  const now = Date.now();
  const { quotes: old = {} } = await chrome.storage.local.get('quotes');
  const userList = await getList();
  // 미국 종목이 있으면 원화 환산용 환율도 같이 받는다
  const list = needsFx(userList, old) ? [...userList, { symbol: FX_SYMBOL }] : userList;
  const toFetch = planRefresh({ list, quotes: old, now });
  if (!toFetch.length) return; // 저장도 안 해서 위젯이 쓸데없이 다시 그려지지 않게

  const fetched = await fetchQuotes(toFetch);
  const quotes = {};
  for (const item of list) {
    const q = fetched[item.symbol];
    quotes[item.symbol] = q ? { ...q, fetchedAt: now } : old[item.symbol] || null;
  }
  await chrome.storage.local.set({ quotes, updatedAt: now });
}

// 입력값(005930, nvda 등)을 실제 조회되는 심볼로 확정
async function resolve(input) {
  const code = String(input || '').trim();
  if (/^\d{6}$/.test(code)) {
    // 네이버는 코스피/코스닥 구분과 한글 이름을 같이 준다
    try {
      const q = parseNaver(await fetchJson(naverUrl(code)));
      if (q) return { symbol: q.symbol, longName: q.longName };
    } catch (e) { /* Yahoo로 대체 */ }
  }
  for (const sym of candidates(input)) {
    try {
      const q = await fetchYahoo(sym);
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

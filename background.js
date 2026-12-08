importScripts('lib/core.js');
const {
  DEFAULT_LIST, candidates, chartUrl, parseChart, planRefresh, FX_SYMBOL, needsFx,
  quoteSource, naverUrl, parseNaver, naverPollingUrl, parseNaverPolling,
  isUsTicker, naverWorldPollingUrl, naverAutocompleteUrl, pickNaverWorldCode, parseNaverWorldPolling, parseNaverSearch,
} = self.MC;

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

// 미국 티커 → 네이버 코드(NVDA → NVDA.O). 한 번 찾으면 저장해 두고 다시 쓴다.
async function lookupWorldCode(ticker) {
  try { return pickNaverWorldCode(await fetchJson(naverAutocompleteUrl(ticker)), ticker); }
  catch (e) { return undefined; } // 네트워크 실패: 저장하지 않고 다음에 다시 시도
}

async function worldCodesFor(tickers) {
  const { naverCodes = {} } = await chrome.storage.local.get('naverCodes');
  const missing = tickers.filter((t) => !(t in naverCodes));
  if (missing.length) {
    await Promise.all(missing.map(async (t) => {
      const hit = await lookupWorldCode(t);
      if (hit !== undefined) naverCodes[t] = hit ? hit.code : null; // null = 네이버에 없음 → Yahoo
    }));
    await chrome.storage.local.set({ naverCodes });
  }
  return naverCodes;
}

// 국내·미국 종목은 네이버 실시간 폴링 API로 시장별 한 번에, 나머지(환율, 네이버 실패분)는 Yahoo로 하나씩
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
  const us = symbols.filter(isUsTicker);
  if (us.length) {
    try {
      const codes = await worldCodesFor(us);
      const known = us.filter((t) => codes[t]);
      if (known.length) {
        const byTicker = parseNaverWorldPolling(await fetchJson(naverWorldPollingUrl(known.map((t) => codes[t]))));
        for (const t of known) if (byTicker[t]) result[t] = byTicker[t];
      }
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

// 종목마다 간격(국내·미국 7초 / 환율 30초)이 안 지났거나 장이 닫혔으면 건너뛴다
async function doRefresh() {
  const now = Date.now();
  const { quotes: old = {} } = await chrome.storage.local.get('quotes');
  const userList = await getList();
  // 미국 종목이 있으면 원화 환산용 환율도 같이 받는다
  const list = needsFx(userList, old) ? [...userList, { symbol: FX_SYMBOL }] : userList;
  const toFetch = planRefresh({ list, quotes: old, now });
  if (!toFetch.length) return; // 저장도 안 해서 팝업이 쓸데없이 다시 그려지지 않게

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
  if (isUsTicker(code.toUpperCase())) {
    // 미국 종목: 네이버에서 찾으면 한글 이름으로, 코드도 미리 저장
    const hit = await lookupWorldCode(code.toUpperCase());
    if (hit) {
      const { naverCodes = {} } = await chrome.storage.local.get('naverCodes');
      naverCodes[code.toUpperCase()] = hit.code;
      await chrome.storage.local.set({ naverCodes });
      return { symbol: code.toUpperCase(), longName: hit.name || code.toUpperCase() };
    }
  }
  for (const sym of candidates(input)) {
    try {
      const q = await fetchYahoo(sym);
      if (q) return { symbol: q.symbol, longName: q.longName };
    } catch (e) { /* 다음 후보 */ }
  }
  return null;
}

// 이름(삼성, 엔비디아, apple 등)으로 종목 찾기. 미국 종목의 네이버 코드는 미리 저장해 둔다.
async function search(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  let found;
  try { found = parseNaverSearch(await fetchJson(naverAutocompleteUrl(q))); }
  catch (e) { return []; }
  const us = found.filter((f) => f.naverCode);
  if (us.length) {
    const { naverCodes = {} } = await chrome.storage.local.get('naverCodes');
    for (const f of us) naverCodes[f.symbol] = f.naverCode;
    await chrome.storage.local.set({ naverCodes });
  }
  return found.map(({ symbol, name, market }) => ({ symbol, name, market }));
}

// 시세는 팝업이 열려 있을 때만 받는다 (팝업이 7초마다 refresh 요청). 닫혀 있으면 호출 0.
chrome.runtime.onInstalled.addListener(async () => {
  const { list } = await chrome.storage.sync.get('list');
  if (!Array.isArray(list)) await chrome.storage.sync.set({ list: DEFAULT_LIST });
  // 0.4 이하에서 쓰던 페이지 위젯 관련 값과 알람 정리
  await chrome.storage.local.remove(['hidden', 'collapsed', 'pos', 'checkedAt']);
  if (chrome.alarms) chrome.alarms.clearAll();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.list) refresh();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'resolve') { resolve(msg.input).then(sendResponse); return true; }
  if (msg.type === 'search') { search(msg.query).then(sendResponse); return true; }
  if (msg.type === 'refresh') { refresh().then(() => sendResponse(true)); return true; }
});

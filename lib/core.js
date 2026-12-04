// 공용 로직: 확장(background / content / options)과 node 테스트에서 함께 쓴다.
(function (root) {
  const DEFAULT_LIST = [
    { symbol: '005930.KS', name: '삼성전자' },
    { symbol: 'NVDA', name: '엔비디아' },
    { symbol: 'BMNR', name: '비트마인' },
  ];

  // 사용자가 입력한 값 → 조회해 볼 Yahoo 심볼 후보
  // 6자리 숫자는 국내 종목: 코스피(.KS) 먼저, 없으면 코스닥(.KQ)
  function candidates(input) {
    const s = String(input || '').trim().toUpperCase();
    if (!s) return [];
    if (/^\d{6}$/.test(s)) return [s + '.KS', s + '.KQ'];
    return [s];
  }

  function chartUrl(symbol) {
    return 'https://query1.finance.yahoo.com/v8/finance/chart/' +
      encodeURIComponent(symbol) + '?interval=1d&range=1d';
  }

  function parseChart(json) {
    const result = json && json.chart && json.chart.result && json.chart.result[0];
    const meta = result && result.meta;
    if (!meta || typeof meta.regularMarketPrice !== 'number') return null;
    let pct = meta.regularMarketChangePercent;
    if (typeof pct !== 'number') {
      const prev = meta.chartPreviousClose != null ? meta.chartPreviousClose : meta.previousClose;
      pct = prev ? ((meta.regularMarketPrice - prev) / prev) * 100 : 0;
    }
    return {
      symbol: meta.symbol,
      price: meta.regularMarketPrice,
      changePct: pct,
      currency: meta.currency,
      longName: meta.longName || meta.shortName || meta.symbol,
      time: meta.regularMarketTime,
    };
  }

  function formatPrice(price, currency) {
    if (currency === 'KRW') return Math.round(price).toLocaleString('ko-KR');
    const num = price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return currency === 'USD' ? '$' + num : num;
  }

  function direction(pct) {
    if (pct > 0.005) return 'up';
    if (pct < -0.005) return 'down';
    return 'flat';
  }

  // 한국식 표기: 상승 ▲(빨강), 하락 ▼(파랑)
  function formatChange(pct) {
    const d = direction(pct);
    const arrow = d === 'up' ? '▲' : d === 'down' ? '▼' : '';
    return arrow + Math.abs(pct).toFixed(2) + '%';
  }

  // ── 장 시간 / 갱신 판단 ──────────────────────────────
  // 정규장 기준(분 단위). 앞뒤 5분 여유를 둔다. 공휴일은 고려하지 않는다(그날은 평소처럼 받아옴).
  const BUFFER = 5;
  const MARKETS = {
    KR: { tz: 'Asia/Seoul', open: 9 * 60, close: 15 * 60 + 30 },
    US: { tz: 'America/New_York', open: 9 * 60 + 30, close: 16 * 60 },
  };
  const MIN_INTERVAL_MS = 30 * 1000;

  function marketOf(symbol) {
    if (/\.(KS|KQ)$/.test(symbol)) return MARKETS.KR;
    if (/^[A-Z]{1,5}$/.test(symbol)) return MARKETS.US; // 접미사 없는 티커 = 미국
    return null; // 코인(BTC-USD), 다른 나라 거래소 등
  }

  // 시장 시간대 기준 { date: 'YYYY-MM-DD', weekday: 0~6, minutes }
  function zoned(ts, tz) {
    const parts = {};
    for (const p of new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', weekday: 'short',
    }).formatToParts(new Date(ts))) parts[p.type] = p.value;
    const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
    return {
      date: `${parts.year}-${parts.month}-${parts.day}`,
      weekday,
      minutes: Number(parts.hour) * 60 + Number(parts.minute),
    };
  }

  const isWeekday = (wd) => wd >= 1 && wd <= 5;

  function isMarketOpen(symbol, now) {
    const m = marketOf(symbol);
    if (!m) return null;
    const z = zoned(now, m.tz);
    return isWeekday(z.weekday) && z.minutes >= m.open - BUFFER && z.minutes < m.close + BUFFER;
  }

  // ts 시점에서 가장 최근에 끝난 거래일 날짜 (마감+여유 시각 기준)
  function lastCloseDate(m, ts) {
    const z = zoned(ts, m.tz);
    if (isWeekday(z.weekday) && z.minutes >= m.close + BUFFER) return z.date;
    const [y, mo, d] = z.date.split('-').map(Number);
    for (let back = 1; back <= 7; back++) {
      const day = new Date(Date.UTC(y, mo - 1, d - back));
      if (isWeekday(day.getUTCDay())) return day.toISOString().slice(0, 10);
    }
    return z.date;
  }

  function shouldFetch(symbol, cached, now) {
    if (!cached || typeof cached.fetchedAt !== 'number') return true;
    const m = marketOf(symbol);
    if (!m) return true;
    if (isMarketOpen(symbol, now)) return true;
    // 장이 닫혀 있으면: 마지막으로 받은 뒤에 마감이 한 번이라도 있었을 때만(종가 반영) 받는다
    return lastCloseDate(m, cached.fetchedAt) !== lastCloseDate(m, now);
  }

  // 이번 갱신에서 실제로 받아올 심볼 목록
  function planRefresh({ list, quotes, checkedAt, now }) {
    const recent = typeof checkedAt === 'number' && now - checkedAt < MIN_INTERVAL_MS;
    return list
      .map((it) => it.symbol)
      .filter((sym) => {
        const cached = quotes && quotes[sym];
        if (!cached) return true; // 새로 추가된 종목은 바로
        if (recent) return false;
        return shouldFetch(sym, cached, now);
      });
  }

  // ── 환율 (원/달러) ──────────────────────────────────
  const FX_SYMBOL = 'KRW=X';

  function needsFx(list, quotes) {
    return list.some((it) => marketOf(it.symbol) === MARKETS.US ||
      (quotes && quotes[it.symbol] && quotes[it.symbol].currency === 'USD'));
  }

  // 표시용 가격: 달러 종목은 원화 환산을 함께
  function priceParts(q, fxRate) {
    const main = formatPrice(q.price, q.currency);
    const krw = q.currency === 'USD' && typeof fxRate === 'number'
      ? '₩' + Math.round(q.price * fxRate).toLocaleString('ko-KR')
      : null;
    return { main, krw };
  }

  // ── 국내 시세: 네이버 (실시간) ─────────────────────────
  function naverUrl(code) {
    return 'https://m.stock.naver.com/api/stock/' + encodeURIComponent(code) + '/basic';
  }

  function parseNaver(json) {
    if (!json || !json.closePrice || !json.itemCode) return null;
    const price = Number(String(json.closePrice).replace(/,/g, ''));
    if (!Number.isFinite(price)) return null;
    const market = (json.stockExchangeType && json.stockExchangeType.code) || 'KS';
    return {
      symbol: json.itemCode + '.' + market,
      price,
      changePct: Number(json.fluctuationsRatio) || 0,
      currency: 'KRW',
      longName: json.stockName || json.itemCode,
      time: json.localTradedAt ? Date.parse(json.localTradedAt) / 1000 : undefined,
    };
  }

  function quoteSource(symbol) {
    const m = /^(\d{6})\.(KS|KQ)$/.exec(symbol);
    if (m) return { provider: 'naver', url: naverUrl(m[1]) };
    return { provider: 'yahoo', url: chartUrl(symbol) };
  }

  // ── 위젯 위치 ───────────────────────────────────────
  // 오른쪽/위 기준 거리(px). 창 크기가 바뀌어도 화면 밖으로 나가지 않게 붙잡는다.
  const DEFAULT_POS = { right: 8, top: 8 };
  function clampPos(pos, size, viewport) {
    if (!pos || !Number.isFinite(pos.right) || !Number.isFinite(pos.top)) return { ...DEFAULT_POS };
    const maxRight = Math.max(0, viewport.width - size.width);
    const maxTop = Math.max(0, viewport.height - size.height);
    return {
      right: Math.min(Math.max(0, pos.right), maxRight),
      top: Math.min(Math.max(0, pos.top), maxTop),
    };
  }

  const MC = {
    DEFAULT_LIST, candidates, chartUrl, parseChart, formatPrice, direction, formatChange,
    isMarketOpen, shouldFetch, planRefresh, MIN_INTERVAL_MS, FX_SYMBOL, needsFx, priceParts,
    naverUrl, parseNaver, quoteSource, clampPos, DEFAULT_POS,
  };
  root.MC = MC;
  if (typeof module !== 'undefined' && module.exports) module.exports = MC;
})(typeof self !== 'undefined' ? self : globalThis);

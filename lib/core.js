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

  const MC = { DEFAULT_LIST, candidates, chartUrl, parseChart, formatPrice, direction, formatChange };
  root.MC = MC;
  if (typeof module !== 'undefined' && module.exports) module.exports = MC;
})(typeof self !== 'undefined' ? self : globalThis);

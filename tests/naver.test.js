const test = require('node:test');
const assert = require('node:assert');
const MC = require('../lib/core.js');

const sample = {
  itemCode: '247540', stockName: '에코프로비엠', closePrice: '89,000',
  fluctuationsRatio: '-6.71', localTradedAt: '2026-12-04T14:43:21+09:00',
  stockExchangeType: { code: 'KQ' },
};

test('parseNaver: 가격·등락률·한글 이름·시장 구분', () => {
  assert.deepStrictEqual(MC.parseNaver(sample), {
    symbol: '247540.KQ', price: 89000, changePct: -6.71, currency: 'KRW',
    longName: '에코프로비엠', time: Date.parse('2026-12-04T14:43:21+09:00') / 1000,
  });
});

test('parseNaver: 없는 종목 응답이면 null', () => {
  assert.strictEqual(MC.parseNaver({ code: 'StockConflict' }), null);
  assert.strictEqual(MC.parseNaver(null), null);
});

test('국내 종목은 네이버, 나머지는 Yahoo에서 받음', () => {
  assert.deepStrictEqual(MC.quoteSource('005930.KS'),
    { provider: 'naver', url: 'https://m.stock.naver.com/api/stock/005930/basic' });
  assert.strictEqual(MC.quoteSource('247540.KQ').provider, 'naver');
  assert.strictEqual(MC.quoteSource('NVDA').provider, 'yahoo');
  assert.strictEqual(MC.quoteSource('KRW=X').provider, 'yahoo');
});

test('국내 실시간: 여러 종목을 한 번에 받는 폴링 주소', () => {
  assert.strictEqual(MC.naverPollingUrl(['005930', '000660']),
    'https://polling.finance.naver.com/api/realtime/domestic/stock/005930,000660');
});

test('parseNaverPolling: datas 배열을 심볼별 시세로', () => {
  const json = { pollingInterval: 7000, datas: [
    { itemCode: '005930', stockName: '삼성전자', closePrice: '185,500', fluctuationsRatio: '-1.75',
      localTradedAt: '2026-12-07T09:49:31.477048+09:00', stockExchangeType: { code: 'KS' } },
    { itemCode: '247540', stockName: '에코프로비엠', closePrice: '89,000', fluctuationsRatio: '2.10',
      stockExchangeType: { code: 'KQ' } },
  ] };
  const out = MC.parseNaverPolling(json);
  assert.deepStrictEqual(Object.keys(out), ['005930.KS', '247540.KQ']);
  assert.strictEqual(out['005930.KS'].price, 185500);
  assert.strictEqual(out['005930.KS'].changePct, -1.75);
  assert.strictEqual(out['247540.KQ'].longName, '에코프로비엠');
});

test('parseNaverPolling: 이상한 응답이면 빈 객체', () => {
  assert.deepStrictEqual(MC.parseNaverPolling(null), {});
  assert.deepStrictEqual(MC.parseNaverPolling({ datas: 'x' }), {});
});

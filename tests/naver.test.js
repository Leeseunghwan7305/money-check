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

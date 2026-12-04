const test = require('node:test');
const assert = require('node:assert');
const MC = require('../lib/core.js');

test('기본 목록은 삼성전자·엔비디아·비트마인', () => {
  assert.deepStrictEqual(MC.DEFAULT_LIST.map((x) => x.symbol), ['005930.KS', 'NVDA', 'BMNR']);
});

test('6자리 코드는 코스피→코스닥 순으로 후보', () => {
  assert.deepStrictEqual(MC.candidates(' 005930 '), ['005930.KS', '005930.KQ']);
  assert.deepStrictEqual(MC.candidates('nvda'), ['NVDA']);
  assert.deepStrictEqual(MC.candidates(''), []);
});

test('parseChart: 등락률이 없으면 전일 종가로 계산', () => {
  const q = MC.parseChart({ chart: { result: [{ meta: { symbol: 'X', regularMarketPrice: 110, chartPreviousClose: 100, currency: 'USD' } }] } });
  assert.strictEqual(q.symbol, 'X');
  assert.ok(Math.abs(q.changePct - 10) < 1e-9);
  assert.strictEqual(MC.parseChart({ chart: { result: null } }), null);
});

test('가격·등락 표기', () => {
  assert.strictEqual(MC.formatPrice(195600, 'KRW'), '195,600');
  assert.strictEqual(MC.formatPrice(1234.5, 'USD'), '$1,234.50');
  assert.strictEqual(MC.formatChange(2.687), '▲2.69%');
  assert.strictEqual(MC.formatChange(-0.758), '▼0.76%');
  assert.strictEqual(MC.formatChange(0), '0.00%');
});

const test = require('node:test');
const assert = require('node:assert');
const MC = require('../lib/core.js');

test('환율 심볼은 KRW=X', () => {
  assert.strictEqual(MC.FX_SYMBOL, 'KRW=X');
});

test('미국 종목: 달러 가격 + 원화 환산', () => {
  const q = { price: 150.57, currency: 'USD' };
  assert.deepStrictEqual(MC.priceParts(q, 1460), { main: '$150.57', krw: '₩219,832' });
});

test('환율을 아직 못 받았으면 달러만', () => {
  const q = { price: 150.57, currency: 'USD' };
  assert.deepStrictEqual(MC.priceParts(q, null), { main: '$150.57', krw: null });
});

test('국내 종목은 원화만 (환산 없음)', () => {
  const q = { price: 195300, currency: 'KRW' };
  assert.deepStrictEqual(MC.priceParts(q, 1460), { main: '195,300', krw: null });
});

test('미국 종목이 있을 때만 환율이 필요', () => {
  assert.strictEqual(MC.needsFx([{ symbol: 'NVDA' }], {}), true);
  assert.strictEqual(MC.needsFx([{ symbol: '005930.KS' }], {}), false);
  // 심볼 모양으로 모를 때는 받아온 통화로 판단
  assert.strictEqual(MC.needsFx([{ symbol: 'BRK-B' }], { 'BRK-B': { currency: 'USD' } }), true);
});

const test = require('node:test');
const assert = require('node:assert');
const MC = require('../lib/core.js');

// 2026-12-04 = 금요일. KST = UTC+9, 12월 뉴욕 = EST(UTC-5)
const T = (iso) => Date.parse(iso);

test('국내 종목: 평일 장중에만 열림', () => {
  assert.strictEqual(MC.isMarketOpen('005930.KS', T('2026-12-04T01:00:00Z')), true);  // 금 10:00 KST
  assert.strictEqual(MC.isMarketOpen('000660.KQ', T('2026-12-04T07:00:00Z')), false); // 금 16:00 KST
  assert.strictEqual(MC.isMarketOpen('005930.KS', T('2026-12-05T03:00:00Z')), false); // 토 12:00 KST
});

test('미국 종목: 뉴욕 시간 기준 평일 장중에만 열림', () => {
  assert.strictEqual(MC.isMarketOpen('NVDA', T('2026-12-04T15:00:00Z')), true);   // 금 10:00 EST
  assert.strictEqual(MC.isMarketOpen('BMNR', T('2026-12-04T22:00:00Z')), false);  // 금 17:00 EST
  assert.strictEqual(MC.isMarketOpen('005930.KS', T('2026-12-04T15:00:00Z')), false); // 같은 시각 한국은 토 00:00
});

test('모르는 시장(코인 등)은 판단하지 않음(null)', () => {
  assert.strictEqual(MC.isMarketOpen('BTC-USD', T('2026-12-04T15:00:00Z')), null);
});

test('shouldFetch: 캐시가 없거나 받은 시각 정보가 없으면 받아옴', () => {
  const now = T('2026-12-05T03:00:00Z'); // 토요일
  assert.strictEqual(MC.shouldFetch('005930.KS', null, now), true);
  assert.strictEqual(MC.shouldFetch('005930.KS', { price: 1 }, now), true);
});

test('shouldFetch: 장중이면 받아옴', () => {
  const now = T('2026-12-04T01:00:00Z');
  assert.strictEqual(MC.shouldFetch('005930.KS', { fetchedAt: now - 60000 }, now), true);
});

test('shouldFetch: 장중에 받았고 지금 마감했으면 종가를 위해 한 번 더 받아옴', () => {
  const cached = { fetchedAt: T('2026-12-04T06:20:00Z') }; // 금 15:20 KST
  assert.strictEqual(MC.shouldFetch('005930.KS', cached, T('2026-12-04T06:40:00Z')), true); // 금 15:40
});

test('shouldFetch: 마감 뒤에 이미 받았으면 주말 내내 안 받음', () => {
  const cached = { fetchedAt: T('2026-12-04T06:40:00Z') }; // 금 15:40 KST
  assert.strictEqual(MC.shouldFetch('005930.KS', cached, T('2026-12-05T03:00:00Z')), false); // 토
  assert.strictEqual(MC.shouldFetch('005930.KS', cached, T('2026-12-06T23:30:00Z')), false); // 월 08:30 개장 전
});

test('shouldFetch: 다음 거래일 마감이 지나면 다시 받음', () => {
  const cached = { fetchedAt: T('2026-12-04T06:40:00Z') }; // 금 15:40 KST
  assert.strictEqual(MC.shouldFetch('005930.KS', cached, T('2026-12-07T06:40:00Z')), true); // 월 15:40
});

test('shouldFetch: 모르는 시장은 항상 받아옴', () => {
  const now = T('2026-12-05T03:00:00Z');
  assert.strictEqual(MC.shouldFetch('BTC-USD', { fetchedAt: now - 60000 }, now), true);
});

test('planRefresh: 국내 종목은 7초 간격 (네이버 실시간)', () => {
  const now = T('2026-12-04T01:00:00Z'); // 국내 장중
  const list = [{ symbol: '005930.KS' }];
  assert.deepStrictEqual(MC.planRefresh({ list, quotes: { '005930.KS': { fetchedAt: now - 3000 } }, now }), []);
  assert.deepStrictEqual(MC.planRefresh({ list, quotes: { '005930.KS': { fetchedAt: now - 7000 } }, now }), ['005930.KS']);
});

test('planRefresh: 미국 종목은 7초(네이버), 환율은 30초(Yahoo) 간격', () => {
  const now = T('2026-12-04T15:00:00Z'); // 미국 장중
  const list = [{ symbol: 'NVDA' }, { symbol: 'KRW=X' }];
  const q = (ago) => ({ NVDA: { fetchedAt: now - ago }, 'KRW=X': { fetchedAt: now - ago } });
  assert.deepStrictEqual(MC.planRefresh({ list, quotes: q(3000), now }), []);
  assert.deepStrictEqual(MC.planRefresh({ list, quotes: q(10000), now }), ['NVDA']);
  assert.deepStrictEqual(MC.planRefresh({ list, quotes: q(30000), now }), ['NVDA', 'KRW=X']);
});

test('planRefresh: 간격 안이어도 새로 추가된 종목은 바로 받음', () => {
  const now = T('2026-12-04T01:00:00Z');
  const list = [{ symbol: '005930.KS' }, { symbol: '000660.KS' }];
  const quotes = { '005930.KS': { fetchedAt: now - 1000 } };
  assert.deepStrictEqual(MC.planRefresh({ list, quotes, now }), ['000660.KS']);
});

test('planRefresh: 간격이 지나도 장 닫힌 종목은 안 받음', () => {
  const now = T('2026-12-05T15:00:00Z'); // 토요일: 한국도, 미국 장외 거래도 쉼
  const list = [{ symbol: '005930.KS' }, { symbol: 'NVDA' }];
  const quotes = {
    '005930.KS': { fetchedAt: now - 60000 },
    NVDA: { fetchedAt: now - 60000 }, // 금요일 마감 뒤에 이미 받음
  };
  assert.deepStrictEqual(MC.planRefresh({ list, quotes, now }), []);
});

test('isUsExtendedOpen: 미국은 일 20:00 ~ 금 20:00 (ET) 동안 장외 거래가 열려 있음', () => {
  assert.strictEqual(MC.isUsExtendedOpen(T('2026-12-07T12:58:00Z')), true);  // 월 07:58 EST 프리/데이마켓
  assert.strictEqual(MC.isUsExtendedOpen(T('2026-12-04T01:00:00Z')), true);  // 목 20:00 EST 데이마켓
  assert.strictEqual(MC.isUsExtendedOpen(T('2026-12-05T00:30:00Z')), true);  // 금 19:30 EST 애프터
  assert.strictEqual(MC.isUsExtendedOpen(T('2026-12-05T01:30:00Z')), false); // 금 20:30 EST
  assert.strictEqual(MC.isUsExtendedOpen(T('2026-12-05T15:00:00Z')), false); // 토
  assert.strictEqual(MC.isUsExtendedOpen(T('2026-12-06T20:00:00Z')), false); // 일 15:00 EST
  assert.strictEqual(MC.isUsExtendedOpen(T('2026-12-07T01:30:00Z')), true);  // 일 20:30 EST
});

test('shouldFetch: 미국 종목은 정규장이 닫혀도 장외 거래 중이면 받음', () => {
  const now = T('2026-12-07T12:58:00Z'); // 월 07:58 EST
  assert.strictEqual(MC.shouldFetch('NVDA', { fetchedAt: now - 60000 }, now), true);
});

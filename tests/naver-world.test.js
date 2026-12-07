const test = require('node:test');
const assert = require('node:assert');
const MC = require('../lib/core.js');

test('미국 실시간: 여러 종목을 한 번에 받는 폴링 주소', () => {
  assert.strictEqual(MC.naverWorldPollingUrl(['NVDA.O', 'BMNR.K', 'SPY']),
    'https://polling.finance.naver.com/api/realtime/worldstock/stock/NVDA.O,BMNR.K,SPY');
});

test('자동완성 결과에서 티커와 정확히 같은 미국 종목의 네이버 코드를 고름', () => {
  const ac = { items: [
    { code: 'SPY', reutersCode: 'SPY', nationCode: 'USA' },
    { code: 'SYRE', reutersCode: 'SYRE.O', nationCode: 'USA' },
  ] };
  assert.deepStrictEqual(MC.pickNaverWorldCode(ac, 'spy'), { code: 'SPY', name: undefined });
  const ac2 = { items: [{ code: 'NVDA', name: '엔비디아', reutersCode: 'NVDA.O', nationCode: 'USA' }] };
  assert.deepStrictEqual(MC.pickNaverWorldCode(ac2, 'NVDA'), { code: 'NVDA.O', name: '엔비디아' });
});

test('자동완성에 같은 티커가 없거나 미국 종목이 아니면 null', () => {
  assert.strictEqual(MC.pickNaverWorldCode({ items: [] }, 'BRK.B'), null);
  assert.strictEqual(MC.pickNaverWorldCode({ items: [{ code: 'X', reutersCode: 'X.T', nationCode: 'JPN' }] }, 'X'), null);
  assert.strictEqual(MC.pickNaverWorldCode(null, 'NVDA'), null);
});

test('parseNaverWorldPolling: 티커별 달러 시세로', () => {
  const json = { datas: [
    { reutersCode: 'NVDA.O', symbolCode: 'NVDA', stockName: '엔비디아', closePrice: '1,138.81',
      fluctuationsRatio: '-7.81', localTradedAt: '2026-12-04T16:00:00-05:00' },
    { reutersCode: 'SPY', symbolCode: 'SPY', stockName: 'SPDR', closePrice: '728.08', fluctuationsRatio: '-1.50' },
    { reutersCode: 'BAD', symbolCode: 'BAD' },
  ] };
  const out = MC.parseNaverWorldPolling(json);
  assert.deepStrictEqual(Object.keys(out), ['NVDA', 'SPY']);
  assert.deepStrictEqual(out.NVDA, {
    symbol: 'NVDA', price: 1138.81, changePct: -7.81, currency: 'USD', longName: '엔비디아',
    time: Date.parse('2026-12-04T16:00:00-05:00') / 1000,
  });
  assert.deepStrictEqual(MC.parseNaverWorldPolling({ datas: null }), {});
});

test('미국 티커 판별', () => {
  assert.strictEqual(MC.isUsTicker('NVDA'), true);
  assert.strictEqual(MC.isUsTicker('005930.KS'), false);
  assert.strictEqual(MC.isUsTicker('KRW=X'), false);
});

const test = require('node:test');
const assert = require('node:assert');
const MC = require('../lib/core.js');

test('parseNaverSearch: 국내(코스피/코스닥)·미국 종목만 추가 가능한 심볼로', () => {
  const ac = { items: [
    { code: '005930', name: '삼성전자', typeCode: 'KOSPI', typeName: '코스피', reutersCode: '005930', nationCode: 'KOR' },
    { code: '086520', name: '에코프로', typeCode: 'KOSDAQ', typeName: '코스닥', reutersCode: '086520', nationCode: 'KOR' },
    { code: 'AAPL', name: '애플', typeCode: 'NASDAQ', typeName: '나스닥 증권거래소', reutersCode: 'AAPL.O', nationCode: 'USA' },
    { code: '164A', name: 'Applepark', typeCode: 'TOKYO', reutersCode: '164A.T', nationCode: 'JPN' },
    { code: 'BRK.B', name: '버크셔', typeCode: 'NYSE', reutersCode: 'BRK.B', nationCode: 'USA' },
    { code: '123456', name: '코넥스', typeCode: 'KONEX', reutersCode: '123456', nationCode: 'KOR' },
  ] };
  assert.deepStrictEqual(MC.parseNaverSearch(ac), [
    { symbol: '005930.KS', name: '삼성전자', market: '코스피' },
    { symbol: '086520.KQ', name: '에코프로', market: '코스닥' },
    { symbol: 'AAPL', name: '애플', market: '미국', naverCode: 'AAPL.O' },
  ]);
  assert.deepStrictEqual(MC.parseNaverSearch(null), []);
});

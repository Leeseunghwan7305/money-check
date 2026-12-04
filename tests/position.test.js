const test = require('node:test');
const assert = require('node:assert');
const MC = require('../lib/core.js');

const size = { width: 200, height: 80 };
const vp = { width: 1000, height: 600 };

test('저장된 위치가 없으면 기본값(오른쪽 위 8px)', () => {
  assert.deepStrictEqual(MC.clampPos(null, size, vp), { right: 8, top: 8 });
  assert.deepStrictEqual(MC.clampPos({ right: 'x' }, size, vp), { right: 8, top: 8 });
});

test('화면 안의 위치는 그대로', () => {
  assert.deepStrictEqual(MC.clampPos({ right: 300, top: 200 }, size, vp), { right: 300, top: 200 });
});

test('화면 밖으로 나가면 가장자리에 붙임', () => {
  assert.deepStrictEqual(MC.clampPos({ right: -50, top: -10 }, size, vp), { right: 0, top: 0 });
  assert.deepStrictEqual(MC.clampPos({ right: 950, top: 590 }, size, vp), { right: 800, top: 520 });
});

test('창이 위젯보다 작아도 음수가 되지 않음', () => {
  assert.deepStrictEqual(MC.clampPos({ right: 50, top: 50 }, size, { width: 100, height: 50 }), { right: 0, top: 0 });
});

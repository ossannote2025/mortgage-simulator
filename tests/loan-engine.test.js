// 実行: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const { ann, nper, rateAt, sim, combine } = require('../js/loan-engine.js');

const flat = { start: 0, step: 0, years: 0 };
const base = { bal: 18000000, mon: 240, rate: 0.875, pay: 0, rule: true, rev: 30, ppAmt: 0, ppAt: 12, ppType: 'short' };

test('元利均等の毎月返済額（1,800万円・0.875%・240回）', () => {
  assert.equal(ann(18000000, 0.875 / 1200, 240), 81782);
});

test('金利0%なら元本を回数で割る', () => {
  assert.equal(ann(1200000, 0, 12), 100000);
});

test('金利据え置きなら最終回で残高0、元本の合計は借入残高と一致', () => {
  const r = sim(base, flat);
  assert.equal(r.months, 240);
  assert.equal(r.rows.at(-1).bal, 0);
  const prin = r.rows.reduce((a, x) => a + x.prin + x.pre, 0);
  assert.equal(Math.round(prin), 18000000);
});

test('金利シナリオ：半年ごとに上昇幅の半分ずつ上がり、年数で止まる', () => {
  const sc = { start: 6, step: 0.5, years: 2 };
  assert.equal(rateAt(1, sc, 5), 1);
  assert.equal(rateAt(1, sc, 6), 1.25);
  assert.equal(rateAt(1, sc, 12), 1.5);
  assert.equal(rateAt(1, sc, 100), 2);
});

test('5年ルール：見直し月までは返済額が変わらない', () => {
  const r = sim(base, { start: 0, step: 1, years: 3 });
  const pays = r.rows.slice(0, 30).map(x => x.pay);
  assert.ok(pays.every(p => p === pays[0]));
});

test('125%ルール：見直し後の返済額は前回の1.25倍以下', () => {
  const r = sim({ ...base, rev: 1 }, { start: 0, step: 4, years: 1 });
  assert.ok(r.rows[1].pay <= Math.floor(r.rows[0].pay * 1.25));
});

test('ルールなしなら金利が上がった月に返済額が上がる', () => {
  const r = sim({ ...base, rule: false }, { start: 6, step: 1, years: 1 });
  assert.ok(r.rows[6].pay > r.rows[5].pay);
});

test('繰上返済（期間短縮型）で回数と利息が減る', () => {
  const a = sim(base, flat);
  const b = sim({ ...base, ppAmt: 2000000 }, flat);
  assert.ok(b.months < a.months);
  assert.ok(b.int < a.int);
});

test('繰上返済（返済額軽減型）で回数は同じ、返済額が下がる', () => {
  const b = sim({ ...base, ppAmt: 2000000, ppType: 'reduce' }, flat);
  assert.equal(b.months, 240);
  assert.ok(b.rows[13].pay < b.rows[0].pay);
});

test('期間短縮の回数計算', () => {
  assert.equal(nper(1200000, 0, 100000), 12);
  assert.equal(nper(1000000, 0.01, 5000), Infinity);
});

test('2本の合算', () => {
  const a = sim(base, flat), b = sim({ ...base, bal: 9500000, mon: 186 }, flat);
  const c = combine(a, b);
  assert.equal(c.months, 240);
  assert.equal(c.bal0, 27500000);
  assert.equal(c.rows[0].pay, a.rows[0].pay + b.rows[0].pay);
});

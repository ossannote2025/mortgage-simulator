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

/* ---- 答え合わせ ---- */
const { parseSchedule, reconcile, impliedRate } = require('../js/loan-engine.js');

// 銀行の予定表を模して作る（利息の端数処理と金利を指定できる）
function bankTable(bal, pay, rates, how = 'floor') {
  const rows = [];
  rates.forEach((rate, m) => {
    let x = bal * (rate / 1200);
    if (Math.abs(x - Math.round(x)) < 1e-6) x = Math.round(x);
    const int = Math[how](x), prin = pay - int;
    bal -= prin;
    rows.push({ m, pay, prin, int, bal });
  });
  return rows;
}
const causeTypes = row => row.causes.map(c => c.type);

test('予定表の読み取り：タブ・3桁区切り・年月の書き方', () => {
  const { rows, errors } = parseSchedule([
    '年月\t返済額\t元本\t利息\t残高',
    '2027/01\t81,782\t68,657\t13,125\t17,931,343',
    '2027年2月 81782 68707 13075 17862636',
    '"2027-03","81,782","68,757","13,025","17,793,879"',
    '２０２７／０４　８１，７８２　６８，８０７　１２，９７５　１７，７２５，０７２',
    'R9.5 81782 68857 12925 17656215',
  ].join('\n'));
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 5);
  assert.deepEqual(rows.map(r => [r.y, r.mo]), [[2027, 1], [2027, 2], [2027, 3], [2027, 4], [2027, 5]]);
  assert.deepEqual({ ...rows[0], line: 0 }, { y: 2027, mo: 1, pay: 81782, prin: 68657, int: 13125, bal: 17931343, line: 0 });
  assert.equal(rows[3].bal, 17725072);
});

test('予定表の読み取り：回数・返済日・金利の列があり、列の順番が違っても読める', () => {
  const { rows } = parseSchedule('13 2027/01/27 0.875% 68,657 13,125 81,782 17,931,343');
  assert.deepEqual([rows[0].pay, rows[0].prin, rows[0].int, rows[0].bal], [81782, 68657, 13125, 17931343]);
});

test('予定表の読み取り：金額が足りない行は行番号を返す', () => {
  const { rows, errors } = parseSchedule('2027/01 81782 68657\n合計 981384 823884 157500 0\n\n2027/02 81782 68707 13075 17862636');
  assert.equal(rows.length, 1);
  assert.deepEqual(errors, [1, 2]);
});

test('答え合わせ：シミュレータと同じ計算ならすべて一致', () => {
  const L = { ...base, pay: 0 };
  const act = sim(L, flat).rows.slice(0, 6).map(({ m, pay, prin, int, bal }) => ({ m, pay, prin, int, bal }));
  const { rows, summary } = reconcile(L, flat, act);
  assert.ok(rows.every(r => r.ok));
  assert.equal(summary.ok, 6);
  assert.equal(summary.bankHow, 'floor');
});

test('答え合わせ：利息を四捨五入している予定表は「端数処理の違い」と判定', () => {
  const pay = ann(18000000, 0.875 / 1200, 240);
  const act = bankTable(18000000, pay, Array(12).fill(0.875), 'round');
  const { rows, summary } = reconcile(base, flat, act);
  assert.equal(summary.bankHow, 'round');
  assert.ok(summary.round > 0);
  assert.equal(summary.shift, 0);
  assert.equal(summary.rate, 0);
  // 四捨五入と切り捨てで結果が同じ月は、残高差の持ち越しとして扱う
  for (const r of rows) assert.ok(r.ok || ['round', 'carry'].includes(causeTypes(r)[0]));
});

test('答え合わせ：新金利の適用が1か月遅い予定表は「金利の適用月のずれ」と判定', () => {
  const sc = { start: 6, step: 1, years: 1 };
  const late = { ...sc, start: 7 };
  const act = sim(base, late).rows.slice(0, 15).map(({ m, pay, prin, int, bal }) => ({ m, pay, prin, int, bal }));
  const { rows, summary } = reconcile(base, sc, act);
  assert.ok(rows.slice(0, 6).every(r => r.ok));
  assert.deepEqual(causeTypes(rows[6]), ['shift']);
  assert.equal(rows[6].causes[0].k, -1);
  assert.deepEqual(causeTypes(rows[7]), ['carry']);
  assert.deepEqual(causeTypes(rows[12]), ['shift']);
  assert.equal(summary.shiftK, -1);
  assert.equal(summary.shift, 2);
  assert.equal(summary.rate, 0);
});

test('答え合わせ：金利そのものが違うときは予定表から金利を逆算する', () => {
  const pay = ann(18000000, 0.875 / 1200, 240);
  const act = bankTable(18000000, pay, [0.9, 0.9, 0.9]);
  const { rows, summary } = reconcile(base, flat, act);
  assert.deepEqual(causeTypes(rows[0]), ['rate']);
  assert.deepEqual(summary.rates, [0.9]);
  assert.equal(impliedRate(18000000, 13125), 0.875);
});

test('答え合わせ：返済額の違いと、最初の残高の違いの持ち越し', () => {
  const act = bankTable(18000000, 81790, Array(3).fill(0.875));
  const r1 = reconcile(base, flat, act);
  assert.ok(causeTypes(r1.rows[0]).includes('pay'));
  assert.equal(r1.summary.pay[0].actual, 81790);
  assert.equal(r1.summary.pay[0].sim, 81782);

  const pay = ann(18000000, 0.875 / 1200, 240);
  const act2 = bankTable(18000500, pay, Array(3).fill(0.875));
  const r2 = reconcile(base, flat, act2);
  assert.equal(r2.summary.startDiff, 500);
  assert.ok(r2.rows.every(r => causeTypes(r).join() === 'carry'));
});

test('答え合わせ：残高がつながらない行と計算期間外の行', () => {
  const pay = ann(18000000, 0.875 / 1200, 240);
  const act = bankTable(18000000, pay, Array(3).fill(0.875));
  act[2] = { ...act[2], bal: act[2].bal - 1000000 };
  act.push({ m: -1, pay, prin: 1, int: 1, bal: 18000000 });
  const { rows, summary } = reconcile(base, flat, act);
  assert.ok(causeTypes(rows[0]).includes('out'));
  assert.ok(causeTypes(rows[3]).includes('gap'));
  assert.equal(summary.out, 1);
  assert.equal(summary.gap, 1);
});

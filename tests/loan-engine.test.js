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

/* ---- ボーナス返済 ---- */
test('ボーナス返済：残高を毎月分とボーナス分に分け、最終回で両方0になる', () => {
  const r = sim({ ...base, bonus: 100000, bonusAt: 5 }, flat);
  assert.equal(r.months, 240);
  assert.equal(r.rows.at(-1).bal, 0);
  assert.ok(r.bonusBal0 > 0 && r.bonusBal0 < base.bal);
  const prin = r.rows.reduce((a, x) => a + x.prin, 0);
  assert.equal(prin, base.bal);
  // ボーナス月だけ返済額が増える
  assert.equal(r.rows[5].bonus, 100000);
  assert.equal(r.rows[5].pay, r.rows[4].pay + 100000);
  assert.equal(r.rows[11].bonus, 100000);
  assert.equal(r.rows[6].bonus, 0);
  // 毎月分の返済額はボーナスなしより小さい
  assert.ok(r.pay0 < sim(base, flat).pay0);
});

test('ボーナス返済：毎月の返済額を入れたときは、年金現価の比で残高を分ける', () => {
  const pay = 65143, bonus = 100000;
  const r = sim({ ...base, pay, bonus, bonusAt: 5 }, flat);
  assert.equal(r.pay0, pay);
  assert.equal(r.bonus0, bonus);
  assert.equal(r.rows.at(-1).bal, 0);
  assert.equal(r.lump, 0);
});

test('ボーナス返済：ボーナス分の利息は6か月分', () => {
  const r = sim({ ...base, bonus: 100000, bonusAt: 0 }, flat);
  const Bb = r.bonusBal0;
  const monthlyInt = Math.floor((base.bal - Bb) * 0.875 / 1200);
  assert.equal(r.rows[0].int, monthlyInt + Math.floor(Bb * 0.875 * 6 / 1200));
});

test('ボーナス返済：5年ルールではボーナス額も見直し月まで変わらず、上限1.25倍', () => {
  const r = sim({ ...base, bonus: 100000, bonusAt: 0, rev: 30 }, { start: 0, step: 2, years: 3 });
  const bs = r.rows.filter(x => x.bonus > 0 && x.m < 30).map(x => x.bonus);
  assert.ok(bs.every(b => b === 100000));
  const after = r.rows.find(x => x.m === 30).bonus;
  assert.ok(after > 100000 && after <= 125000);
});

test('ボーナスなしの結果は従来どおり', () => {
  const a = sim(base, flat), b = sim({ ...base, bonus: 0, bonusAt: 3 }, flat);
  assert.deepEqual(a.rows.map(x => x.pay), b.rows.map(x => x.pay));
  assert.equal(b.bonus0, 0);
});

test('2本の合算：最大の毎月返済額にボーナスを含めない', () => {
  const a = sim({ ...base, bonus: 100000, bonusAt: 0 }, flat), b = sim(base, flat);
  const c = combine(a, b);
  assert.equal(c.bonus0, 100000);
  assert.equal(c.maxPay, a.pay0 + b.pay0);
});

/* ---- マイページの項目から ---- */
const { parseYM, nextPayMonth, bonusOffset, fromBank } = require('../js/loan-engine.js');

test('日付の読み取り', () => {
  assert.deepEqual(parseYM('2022-03'), { y: 2022, mo: 3, d: null });
  assert.deepEqual(parseYM('2022年3月25日'), { y: 2022, mo: 3, d: 25 });
  assert.deepEqual(parseYM('２０２２／０３／２５'), { y: 2022, mo: 3, d: 25 });
  assert.deepEqual(parseYM('R4.3.25'), { y: 2022, mo: 3, d: 25 });
  assert.equal(parseYM(''), null);
  assert.equal(parseYM('2022-13'), null);
});

test('次回の返済月：返済日を過ぎていれば翌月', () => {
  assert.deepEqual(nextPayMonth({ y: 2026, mo: 12, d: 15 }, 27), { y: 2026, mo: 12 });
  assert.deepEqual(nextPayMonth({ y: 2026, mo: 12, d: 27 }, 27), { y: 2026, mo: 12 });
  assert.deepEqual(nextPayMonth({ y: 2026, mo: 12, d: 28 }, 27), { y: 2027, mo: 1 });
  // 31日（月末）払いは、2月なら28日が返済日
  assert.deepEqual(nextPayMonth({ y: 2027, mo: 2, d: 28 }, 31), { y: 2027, mo: 2 });
});

test('ボーナス月の位置', () => {
  assert.equal(bonusOffset(1, 6), 5);   // 1月開始・6月と12月 → 6月が5か月目
  assert.equal(bonusOffset(12, 6), 0);  // 12月開始 → すぐボーナス月
  assert.equal(bonusOffset(8, 1), 5);   // 8月開始・1月と7月 → 1月が5か月目
});

test('融資日・最終回返済日から残り回数と次の返済額見直しを出す', () => {
  const k = fromBank({ loanDate: '2011-12-20', lastDate: '2046-12-27', lend: 30000000, bal: 18000000 }, { y: 2027, mo: 1 });
  assert.equal(k.ok, true);
  assert.equal(k.total, 420);   // 2012年1月〜2046年12月
  assert.equal(k.mon, 240);     // 2027年1月〜2046年12月
  assert.equal(k.no, 181);      // 2027年1月は181回目
  assert.equal(k.revNo, 241);   // 241回目から新しい返済額
  assert.equal(k.rev, 60);
  assert.deepEqual(k.revYM, { y: 2032, mo: 1 });
  assert.equal(k.paid, 12000000);
});

test('見直し月の直前・直後', () => {
  // 2022年3月融資 → 初回2022年4月、61回目は2027年4月
  const a = fromBank({ loanDate: '2022-03-15', lastDate: '2057-03' }, { y: 2027, mo: 3 });
  assert.equal(a.rev, 1);
  const b = fromBank({ loanDate: '2022-03-15', lastDate: '2057-03' }, { y: 2027, mo: 4 });
  assert.equal(b.rev, 60); // 開始月の返済額はもう新しい額（マイページの次回返済額）
  assert.equal(b.mon, 360);
});

test('マイページの項目が足りない・矛盾するときはエラー', () => {
  assert.equal(fromBank({ loanDate: '', lastDate: '2057-03' }, { y: 2027, mo: 1 }).ok, false);
  assert.equal(fromBank({ loanDate: '2022-03', lastDate: '2026-03' }, { y: 2027, mo: 1 }).ok, false);
  assert.equal(fromBank({ loanDate: '2028-03', lastDate: '2057-03' }, { y: 2027, mo: 1 }).ok, false);
});

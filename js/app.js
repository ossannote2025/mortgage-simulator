'use strict';
{
const { sim, combine, parseSchedule, reconcile, parseYM, addM, nextPayMonth, bonusOffset, fromBank } = window.LoanEngine;
const $=id=>document.getElementById(id);
const fmt=n=>Math.round(n).toLocaleString('ja-JP');
const yen=n=>fmt(n)+'円';
const man=n=>(n/10000).toLocaleString('ja-JP',{maximumFractionDigits:1})+'万円';
const P=['a','b'];
const F=['name','bal','mon','rate','pay','rule','rev','ppAmt','ppAt','ppType','mode','lend','loanDate','lastDate','payDay','bonus','bonusMon'];
const G=['g_start','s_start','s_step','s_years','r_loan','r_sc','r_text'];
const KEY='mtgsim-v1';
let view='all';

/* 金額欄（class="yen"）は画面では3桁カンマ付き。計算・保存にはカンマを外した値を使う */
const half=t=>String(t).replace(/[０-９．]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0));
const raw=e=>e.classList.contains('yen')?half(e.value).replace(/[,，\s]/g,''):e.value;
const comma=t=>{const v=half(t).replace(/[,，\s]/g,'');return /^\d+(\.\d*)?$/.test(v)?v.replace(/^(\d+)/,d=>d.replace(/\B(?=(\d{3})+$)/g,',')):String(t)};
function liveComma(e){
  const pos=e.selectionStart??e.value.length;
  const keep=half(e.value.slice(0,pos)).replace(/[^\d.]/g,'').length;
  const out=comma(half(e.value).replace(/[^\d.]/g,''));
  if(out===e.value)return;
  e.value=out;
  let i=0,k=0;while(i<out.length&&k<keep){if(/[\d.]/.test(out[i]))k++;i++}
  try{e.setSelectionRange(i,i)}catch(_){}
}
/* 日本語入力（IME）で変換中にカンマを入れると、確定時に数字が重複するので、確定してから整える */
document.querySelectorAll('input.yen').forEach(e=>{
  e.value=comma(e.value);
  e.addEventListener('input',ev=>{if(!ev.isComposing)liveComma(e)});
  e.addEventListener('compositionend',()=>{liveComma(e);e.dispatchEvent(new Event('input',{bubbles:true}))});
});

const defaults={};
[...P.flatMap(p=>F.map(f=>p+'_'+f)),...G].forEach(id=>{const e=$(id);defaults[id]=e.type==='checkbox'?e.checked:raw(e)});

function num(id){const v=parseFloat(raw($(id)));return isFinite(v)?v:0}
/* 計算の開始月（＝次回の返済月） */
function startYM(){return parseYM($('g_start').value)||{y:2027,mo:1}}
const isBank=p=>$(p+'_mode').value==='bank';
/* マイページの項目（融資日・最終回返済日）から、残りの回数と次の返済額見直しを出す */
function bankOf(p){return fromBank({loanDate:$(p+'_loanDate').value,lastDate:$(p+'_lastDate').value,lend:num(p+'_lend'),bal:num(p+'_bal')},startYM())}
function readLoan(p){
  const K=isBank(p)?bankOf(p):null,ok=K&&K.ok;
  return{name:$(p+'_name').value||p.toUpperCase(),bal:num(p+'_bal'),
    mon:ok?K.mon:Math.round(num(p+'_mon')),rate:num(p+'_rate'),pay:num(p+'_pay'),rule:$(p+'_rule').checked,
    rev:ok?K.rev:Math.max(1,Math.round(num(p+'_rev'))),
    bonus:num(p+'_bonus'),bonusAt:bonusOffset(startYM().mo,+$(p+'_bonusMon').value||6),
    ppAmt:num(p+'_ppAmt'),ppAt:Math.max(0,Math.round(num(p+'_ppAt'))),ppType:$(p+'_ppType').value}}
function readSc(){return{start:Math.max(0,Math.round(num('s_start'))),step:num('s_step'),years:Math.max(0,num('s_years'))}}



function ym(m){return addM(startYM(),m)}
function label(m){const d=ym(m);return d.y+'年'+d.mo+'月'}


let R={};
function run(){
  const La=readLoan('a'),Lb=readLoan('b'),sc=readSc(),flat={start:0,step:0,years:0};
  $('tab_a').textContent=La.name;$('tab_b').textContent=Lb.name;
  const a=sim(La,sc),b=sim(Lb,sc),a0=sim(La,flat),b0=sim(Lb,flat);
  R={a,b,all:combine(a,b),base:{a:a0,b:b0,all:combine(a0,b0)},names:{a:La.name,b:Lb.name}};
  $('r_loan').options[0].textContent=La.name;$('r_loan').options[1].textContent=Lb.name;
  save();ui();render();recon();
}

/* 入力欄まわりの表示（年月・自動計算の返済額・見直し欄の表示切り替え・開始月） */
function ui(){
  for(const p of P){
    const bank=isBank(p),K=bank?bankOf(p):null,ok=K&&K.ok,rule=$(p+'_rule').checked;
    $(p+'_mode').closest('.loan').dataset.mode=bank?'bank':'count';
    $(p+'_mode').closest('.f').querySelectorAll('.seg button').forEach(b=>b.setAttribute('aria-checked',b.dataset.mode===(bank?'bank':'count')));
    $(p+'_balL').textContent=bank?'残高':'今の残高';
    $(p+'_rateL').textContent=bank?'利率':'今の金利';
    $(p+'_payL').textContent=bank?'次回返済額（毎月）':'今の毎月返済額';
    $(p+'_bonusL').textContent=bank?'次回返済額（ボーナス）':'ボーナス時の加算額';
    const n=Math.round(num(p+'_mon'));
    $(p+'_monYM').textContent=n>0?'＝'+Math.floor(n/12)+'年'+(n%12)+'ヶ月':'';
    $(p+'_auto').textContent=num(p+'_pay')>0?'':'自動計算：'+fmt(R[p].pay0)+'円／月';
    const info=[];
    if(bank&&!ok)info.push('<span class="err">'+K.errors.join('。')+'。</span>いまは「残り回数で」の入力欄の数字で計算しています。');
    if(ok){
      const L=K.mon;
      info.push('残り <b>'+L+'回</b>（'+Math.floor(L/12)+'年'+(L%12)+'ヶ月）・最終回 '+K.last.y+'年'+K.last.mo+'月');
      info.push(label(0)+'の返済は '+K.no+'回目（初回 '+K.first.y+'年'+K.first.mo+'月・全'+K.total+'回）');
      if(K.paid!=null)info.push('融資額のうち返済済みの元本 '+yen(K.paid)+'（'+(K.paidRate*100).toFixed(1)+'%）');
    }
    if(R[p].bonus0>0)info.push('残高のうちボーナス返済分 約'+man(R[p].bonusBal0)+'、毎月返済分 約'+man(num(p+'_bal')-R[p].bonusBal0));
    $(p+'_info').innerHTML=info.join('<br>');
    $(p+'_revRow').hidden=!rule||ok;
    $(p+'_revInfo').textContent=rule&&ok?'次の返済額見直し：'+K.revYM.y+'年'+K.revYM.mo+'月（'+K.revNo+'回目）から':'';
  }
  $('b_foldName').textContent=R.names.b;
  $('g_txt').textContent=label(0)+' ▾';
}

function render(){
  const s=R[view],s0=R.base[view];
  const end=s.months?label(s.months-1):'—';
  const diff=s.int-s0.int;
  const figs=[
    ['完済予定',end,'あと'+Math.floor(s.months/12)+'年'+(s.months%12)+'か月'],
    ['残りの総支払額',man(s.total),'繰上返済を含む'],
    ['うち利息',man(s.int),diff>0?'据え置きより +'+man(diff):'金利据え置きの場合',diff>0],
    ['うち元本',man(s.bal0),'今の残高'],
    ['毎月の返済額',yen(s.pay0),(s.maxPay>s.pay0*1.001?'最大 '+yen(s.maxPay):'今の返済額')+(s.bonus0>0?'・ボーナス月 +'+yen(s.bonus0):'')]
  ];
  $('figs').innerHTML=figs.map(f=>`<div class="fig${f[3]?' hot':''}"><div class="k">${f[0]}</div><div class="v num">${f[1]}</div><div class="s">${f[2]}</div></div>`).join('');
  const al=[];
  if(s.lump>0)al.push('最終回に約'+man(s.lump)+'の一括清算が発生します。金利上昇時の5年ルールで返済が先送りされた分です。');
  if(s.unpaidMax>0)al.push('利息が毎月の返済額を上回り、未払利息が発生する期間があります（最大'+yen(s.unpaidMax)+'）。');
  $('alert').textContent=al.join(' ');
  drawChart();years(s);table(s);
}

function years(s){
  const Y=new Map();
  for(const r of s.rows){const y=ym(r.m).y;const o=Y.get(y)||{prin:0,int:0,pre:0};o.prin+=r.prin;o.int+=r.int;o.pre+=r.pre;Y.set(y,o)}
  const max=Math.max(...[...Y.values()].map(o=>o.prin+o.int+o.pre),1);
  $('years').innerHTML=[...Y].map(([y,o])=>{const t=o.prin+o.int+o.pre;return `<div class="yr"><span>${y}</span><div class="bar" title="元本 ${yen(o.prin)} / 利息 ${yen(o.int)}"><span style="width:${o.prin/max*100}%;background:var(--sup)"></span><span style="width:${o.int/max*100}%;background:var(--hot)"></span><span style="width:${o.pre/max*100}%;background:var(--sup);opacity:.45"></span></div><span class="amt">${man(t)}</span></div>`}).join('');
}

function table(s){
  const mon=$('monthly').checked;let html='';
  if(mon){html=s.rows.map(r=>`<tr class="${r.mark?'mark':''}"><td>${label(r.m)}${r.mark?' '+r.mark:''}${r.bonus>0?'<span class="bm">ボーナス</span>':''}</td><td>${r.rate==null?'—':r.rate.toFixed(3)+'%'}</td><td>${fmt(r.pay)}</td><td>${fmt(r.prin)}</td><td>${fmt(r.int)}</td><td>${r.pre?fmt(r.pre):''}</td><td>${fmt(r.bal)}</td></tr>`).join('')}
  else{const Y=new Map();for(const r of s.rows){const y=ym(r.m).y;const o=Y.get(y)||{pay:0,prin:0,int:0,pre:0,bal:0,rate:r.rate,mark:''};o.pay+=r.pay;o.prin+=r.prin;o.int+=r.int;o.pre+=r.pre;o.bal=r.bal;if(r.rate!=null)o.rate=r.rate;if(r.mark)o.mark=r.mark;Y.set(y,o)}
    html=[...Y].map(([y,o])=>`<tr class="${o.mark?'mark':''}"><td>${y}年</td><td>${o.rate==null?'—':o.rate.toFixed(3)+'%'}</td><td>${fmt(o.pay)}</td><td>${fmt(o.prin)}</td><td>${fmt(o.int)}</td><td>${o.pre?fmt(o.pre):''}</td><td>${fmt(o.bal)}</td></tr>`).join('')}
  $('tbody').innerHTML=html;
}

/* 答え合わせ */
const esc=t=>String(t).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const sgn=n=>(n>0?'+':n<0?'−':'')+fmt(Math.abs(n))+'円';
const HOWJ={round:'四捨五入',ceil:'切り上げ',floor:'切り捨て'};
const late=k=>Math.abs(k)+'か月'+(k<0?'遅れて':'早く');
function why(c){
  switch(c.type){
    case 'round':return c.how.length?'利息の端数処理（'+HOWJ[c.how[0]]+'）':'利息の1円差（端数処理など）';
    case 'shift':return '金利の適用月のずれ（'+late(c.k)+'適用）';
    case 'rate':return '金利の違い（予定表から逆算 '+c.implied+'%）';
    case 'pay':return '返済額の違い';
    case 'carry':return '前の月までの残高差の持ち越し';
    case 'gap':return '予定表の残高が前の月とつながらない';
    case 'sum':return '予定表の返済額が元本＋利息と合わない';
    case 'out':return 'シミュレータの計算期間外';
  }
}
function recon(){
  const p=$('r_loan').value==='b'?'b':'a',L=readLoan(p),useSc=$('r_sc').value==='sc';
  const sc=useSc?readSc():{start:0,step:0,years:0};
  const {rows,errors}=parseSchedule($('r_text').value);
  const {y:y0,mo:m0}=startYM();
  const act=rows.map(r=>({m:(r.y-y0)*12+r.mo-m0,pay:r.pay,prin:r.prin,int:r.int,bal:r.bal}));
  $('r_msg').textContent=errors.length?errors.join('・')+'行目を読み取れませんでした（年月と、返済額・元本・利息・残高の4つの金額が必要です）。':'';
  if(!act.length){$('r_find').innerHTML='';$('r_tbody').innerHTML='';$('r_tblwrap').hidden=true;return}
  const {rows:out,summary:S}=reconcile(L,sc,act);
  const F=[];const add=(title,body,hot)=>F.push(`<li class="${hot?'hot':''}"><b>${title}</b>${body}</li>`);
  if(L.bonus>0)add('ボーナス返済があるローンです','答え合わせはボーナス返済に対応していません。残高にボーナス返済分が含まれるため、利息の検算が合わないことがあります。',true);
  if(S.out)add(S.out+'か月分がシミュレータの計算期間外です','「計算の開始月」（いまは'+label(0)+'）と、予定表の年月を確認してください。',true);
  if(S.inRange&&S.ok===S.inRange)add('すべて一致しました',S.ok+'か月分の返済額・元本・利息・残高が、1円単位でシミュレータと同じです。');
  if(S.rate)add('金利が違います','予定表から逆算した金利は '+S.rates.map(r=>r+'%').join('・')+' で、シミュレータの金利と違います。「今の金利」'+(useSc?'や金利シナリオ':'')+'を確認してください。',true);
  if(S.shift){
    const k=S.shiftK,st=readSc().start-k;
    add('金利の適用月がずれています','予定表では、新しい金利がシミュレータより'+late(k)+'適用されています（'+S.shift+'か月で検出）。銀行の金利見直し日と、新金利が反映される返済月の関係によるものです。'+(useSc&&st>=0?'金利シナリオの「上昇が始まるまで（月）」を'+st+'にすると合います。':''),true);
  }
  if(S.round){
    if(S.bankHow&&S.bankHow!=='floor')add('利息の端数処理が違います','予定表は利息の円未満を<b style="display:inline">'+HOWJ[S.bankHow]+'</b>しているようです（シミュレータは切り捨て）。差は1か月あたり1円以内で、総支払額への影響はわずかです。');
    else add('利息が1円ずれる月があります','端数処理や日割り計算の違いと考えられます。総支払額への影響はわずかです。');
  }
  if(S.pay.length){const x=S.pay[0];add('毎月の返済額が違います','予定表 '+yen(x.actual)+'、シミュレータ '+yen(x.sim)+'。'+(L.pay>0?'「今の毎月返済額」の入力を確認してください。':'「今の毎月返済額」に予定表の金額を入れると合います（空欄のときは残高・回数・金利から計算しています）。'),true)}
  if(S.startDiff)add('最初の月の残高が違います','比べ始めた'+label(S.startM)+'の返済前の残高が '+sgn(S.startDiff)+' ずれています（予定表−計算）。'+(S.startM===0?'「今の残高」を確認してください。':'それより前の月の差が積み重なったものです。')+'以降の月の差は、この持ち越しによるものを含みます。',true);
  if(S.gap)add('予定表の残高がつながらない月があります','前の月の残高から元本を引いても、その月の残高になりません。繰上返済があったか、入力の誤りがないか確認してください。',true);
  if(S.sum)add('返済額が元本＋利息と合わない行があります','列の順番（返済額・元本・利息・残高）が正しいか確認してください。',true);
  if(S.inRange&&S.ok<S.inRange)add('差のまとめ','入力した期間の利息の差は合計 '+sgn(S.intDiff)+(S.balDiff!=null?'、最後の月の残高の差は '+sgn(S.balDiff):'')+'（予定表−計算）です。');
  $('r_find').innerHTML=F.join('');
  const cell=(r,f)=>{const v=r[f];if(v==null)return '<td>—</td>';if(!r.sim)return `<td>${fmt(v)}</td>`;const d=r.diff[f];
    return `<td>${fmt(v)}<div class="d">${d?'計算 '+fmt(r.sim[f])+' <em>'+(d>0?'+':'−')+fmt(Math.abs(d))+'</em>':'一致'}</div></td>`};
  $('r_tbody').innerHTML=out.map(r=>`<tr class="${r.ok?'':'bad'}"><td>${label(r.m)}</td>${cell(r,'pay')}${cell(r,'prin')}${cell(r,'int')}${cell(r,'bal')}<td class="why">${r.ok?'一致':esc(r.causes.map(why).join('・'))}</td></tr>`).join('');
  $('r_tblwrap').hidden=false;
}
$('recon').addEventListener('input',()=>{save();recon()});

const svg=$('chart');
function drawChart(){
  if(!R.all)return;
  const w=svg.clientWidth||600,h=280,pl=56,pr=10,pt=10,pb=26;
  const series=view==='all'?[['all','合計','var(--ink)',3],['a',R.names.a,'var(--sup)',2],['b',R.names.b,'var(--hot)',2]]:[[view,R.names[view],view==='a'?'var(--sup)':'var(--hot)',3]];
  const n=Math.max(...series.map(x=>R[x[0]].rows.length),1);
  const maxB=Math.max(...series.map(x=>R[x[0]].bal0),1);
  const X=m=>pl+(w-pl-pr)*m/n,Y=v=>pt+(h-pt-pb)*(1-v/maxB);
  let g='';
  for(let k=0;k<=4;k++){const v=maxB*k/4;g+=`<line x1="${pl}" x2="${w-pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${pl-6}" y="${Y(v)+4}" text-anchor="end" font-size="11" fill="var(--mute)">${Math.round(v/10000).toLocaleString('ja-JP')}万</text>`}
  const step=n>180?60:n>60?24:12;
  for(let m=0;m<=n;m+=step){g+=`<text x="${X(m)}" y="${h-6}" text-anchor="middle" font-size="11" fill="var(--mute)">${ym(m).y}</text>`}
  for(const[k,,c,sw]of series){const rows=R[k].rows;let d=`M${X(0)},${Y(R[k].bal0)}`;rows.forEach(r=>d+=`L${X(r.m+1)},${Y(r.bal)}`);g+=`<path d="${d}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linejoin="round"/>`}
  svg.setAttribute('viewBox',`0 0 ${w} ${h}`);svg.innerHTML=g;
  $('keys').innerHTML=series.map(([,nm,c])=>`<span><i style="background:${c}"></i>${nm.replace(/[&<>"']/g,'')}</span>`).join('');
}
const ro=new ResizeObserver(drawChart);ro.observe(svg);

function collect(){const o={};Object.keys(defaults).forEach(id=>{const e=$(id);o[id]=e.type==='checkbox'?e.checked:raw(e)});return o}
function apply(o){Object.keys(defaults).forEach(id=>{if(!(id in o))return;const e=$(id);if(e.type==='checkbox')e.checked=!!o[id];else e.value=e.classList.contains('yen')?comma(o[id]??''):o[id]})}
function save(){try{localStorage.setItem(KEY,JSON.stringify(collect()))}catch(e){}}
try{const s=localStorage.getItem(KEY);if(s)apply(JSON.parse(s))}catch(e){}

function markPreset(){const cur=[num('s_start'),num('s_step'),num('s_years')].join(',');document.querySelectorAll('#presets .btn').forEach(b=>{const p=b.dataset.p.split(',').map(Number);const on=p[1]===0?num('s_step')===0:p.join(',')===cur;b.classList.toggle('on',on)})}
$('presets').addEventListener('click',e=>{const b=e.target.closest('.btn');if(!b)return;const[s,st,y]=b.dataset.p.split(',');$('s_start').value=s;$('s_step').value=st;$('s_years').value=y;markPreset();run()});
$('tabs').addEventListener('click',e=>{const b=e.target.closest('.btn');if(!b)return;view=b.dataset.v;document.querySelectorAll('#tabs .btn').forEach(x=>x.classList.toggle('on',x===b));render()});
$('inputs').addEventListener('input',()=>{markPreset();run()});
$('monthly').addEventListener('change',()=>table(R[view]));
$('copy').addEventListener('click',async()=>{const t=JSON.stringify(collect());$('json').value=t;try{await navigator.clipboard.writeText(t);$('copy').textContent='コピーしました'}catch(e){$('copy').textContent='下の欄からコピーしてください'}setTimeout(()=>$('copy').textContent='設定をコピー',2000)});
$('load').addEventListener('click',()=>{try{apply(JSON.parse($('json').value));markPreset();run();$('load').textContent='読み込みました'}catch(e){$('load').textContent='読み込めませんでした'}setTimeout(()=>$('load').textContent='貼り付けた設定を読み込む',2000)});
$('reset').addEventListener('click',()=>{apply(defaults);markPreset();run()});

/* マイページの返済日から、計算の開始月を次回の返済月にする */
function startFromPayDay(p){
  if(!isBank(p))return;
  const d=Math.round(num(p+'_payDay'));if(!(d>=1&&d<=31))return;
  const t=new Date(),n=nextPayMonth({y:t.getFullYear(),mo:t.getMonth()+1,d:t.getDate()},d);
  $('g_start').value=n.y+'-'+String(n.mo).padStart(2,'0');
  $('g_note').textContent='返済日（毎月'+d+'日）と今日の日付から、次回の返済月 '+n.y+'年'+n.mo+'月にしました。';
}
/* 入力方法の切り替えボタン（値は隠した select に持たせて、保存・読み込みは従来どおり） */
document.querySelectorAll('.seg').forEach(g=>g.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  const sel=g.parentNode.querySelector('select');if(sel.value===b.dataset.mode)return;
  sel.value=b.dataset.mode;sel.dispatchEvent(new Event('input',{bubbles:true}));
}));
for(const p of P){$(p+'_payDay').addEventListener('input',()=>startFromPayDay(p));$(p+'_mode').addEventListener('input',()=>startFromPayDay(p))}
$('g_start').addEventListener('input',()=>$('g_note').textContent='');

/* 年月の入力に対応していないブラウザ向け：融資日・最終回返済日は「2022-03」の形で入れる */
document.querySelectorAll('input.ym').forEach(e=>{if(e.type!=='month')e.placeholder='例 '+e.placeholder});

/* ローンBの開閉（最初は閉じておく） */
function openB(on){$('b_body').hidden=!on;$('b_fold').hidden=on;$('b_fold').setAttribute('aria-expanded',on);if(on)$('b_name').focus({preventScroll:true});else $('b_fold').focus()}
$('b_fold').addEventListener('click',()=>openB(true));
$('b_close').addEventListener('click',()=>openB(false));

/* 開始月：年月の入力に対応していないブラウザでは、そのまま入力欄を見せる */
const gs=$('g_start');
if(gs.type!=='month')gs.closest('.mpick').classList.add('nomonth');
else gs.addEventListener('click',()=>{try{gs.showPicker()}catch(_){}});

/* 欄の余白や単位をタップしても入力できるように */
document.addEventListener('click',e=>{const b=e.target.closest('.box');if(b&&!e.target.closest('input,select'))b.querySelector('input,select')?.focus()});

markPreset();run();
}

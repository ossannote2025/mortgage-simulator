/* 住宅ローン計算エンジン（画面に依存しない純粋な計算） */
(function (root) {
'use strict';
function ann(B,i,n){if(n<=0)return B;if(i===0)return Math.ceil(B/n);return Math.ceil(B*i/(1-Math.pow(1+i,-n)))}
function nper(B,i,pay){if(B<=0)return 0;if(i===0)return Math.ceil(B/pay);if(pay<=B*i)return Infinity;return Math.ceil(-Math.log(1-B*i/pay)/Math.log(1+i))}
function rateAt(base,sc,m){if(sc.step===0||m<sc.start)return base;const k=Math.min(Math.floor((m-sc.start)/6)+1,Math.round(sc.years*2));return +(base+k*sc.step/2).toFixed(4)}
// 年金現価（返済額 P を n 回、1回あたり利率 j で払うときの元本）
function pv(P,j,n){if(n<=0)return 0;if(j===0)return P*n;return P*(1-Math.pow(1+j,-n))/j}
// ボーナス返済分の返済額（半年ごと。1回あたりの利率は年利÷2）
function annB(B,r,n){return ann(B,r/200,n)}

// L.bonus（ボーナス時の加算額）があるときは、残高を「毎月分」と「ボーナス分」に分けて計算する。
// ボーナス月は L.bonusAt（0〜5：開始月から何か月目が最初のボーナス月か）から6か月ごと。
// 残高の分け方：今の返済額のまま払い終える場合の元本（年金現価）の比で按分する。
// ボーナス分の利息は、前回のボーナス月からの6か月分を各月の金利で積み上げ、円未満切り捨て。
// 繰上返済は毎月分の残高にだけ充てる。
function sim(L,sc){
  let B=L.bal,end=L.mon,r=L.rate,i=r/1200;
  const bAt=Math.max(0,Math.round(L.bonusAt||0));
  const isBM=m=>L.bonus>0&&m>=bAt&&(m-bAt)%6===0;
  const endB=end;
  const nB=m=>{let c=0;for(let k=Math.max(m,bAt);k<endB;k++)if(isBM(k))c++;return c};
  let Bb=0,payB=0;
  if(L.bonus>0&&nB(0)>0){
    const pb=pv(L.bonus,r/200,nB(0));
    if(L.pay>0){const pm=pv(L.pay,i,end);Bb=Math.round(B*pb/(pm+pb))}else Bb=Math.min(B,Math.round(pb));
    B-=Bb;payB=L.bonus;
  }
  let pay=L.pay>0?L.pay:ann(B,i,end);
  const pay0=pay,bonus0=payB,bonusBal0=Bb;let unpaid=0,unpaidB=0,nextRev=L.rev,maxPay=pay,lump=0,unpaidMax=0;const rows=[];
  for(let m=0;m<Math.max(end,endB)&&(B>0||Bb>0);m++){
    let mark='';
    const nr=rateAt(L.rate,sc,m);
    if(nr!==r){r=nr;i=r/1200;if(!L.rule){if(B>0)pay=ann(B,i,end-m);if(Bb>0)payB=annB(Bb,r,nB(m));mark='返済額見直し'}}
    if(L.rule&&m===nextRev){
      if(B>0){const np=ann(B,i,end-m);const capped=Math.min(np,Math.floor(pay*1.25));if(capped!==pay)mark='返済額見直し';pay=capped}
      if(Bb>0){const np=annB(Bb,r,nB(m));const capped=Math.min(np,Math.floor(payB*1.25));if(capped!==payB)mark='返済額見直し';payB=capped}
      nextRev+=60;
    }
    let pre=0;
    if(L.ppAmt>0&&m===L.ppAt&&B>0){pre=Math.min(L.ppAmt,B);B-=pre;mark='繰上返済';
      if(L.ppType==='short'){const n=nper(B,i,pay);if(isFinite(n))end=Math.min(end,m+n)}else{pay=ann(B,i,end-m)}}
    if(B<=0&&Bb<=0){rows.push({m,rate:r,pay:0,prin:0,int:0,pre,bal:0,mark,bonus:0});break}
    let paid=0,prin=0,intr=0;
    if(B>0){
      intr=Math.floor(B*i);const due=intr+unpaid;const last=m===end-1;
      if(last){prin=B;paid=B+due;unpaid=0;if(paid>pay*1.05&&L.rule){lump+=paid-pay;mark='最終回の一括清算'}}
      else if(pay>=due){prin=Math.min(pay-due,B);paid=prin+due;unpaid=0}
      else{prin=0;paid=pay;unpaid=due-pay;unpaidMax=Math.max(unpaidMax,unpaid)}
      B-=prin;maxPay=Math.max(maxPay,last?pay:paid);
    }
    let bonus=0;
    if(Bb>0&&isBM(m)){
      let rs=0;for(let k=m-5;k<=m;k++)rs+=rateAt(L.rate,sc,k);
      const bi=Math.floor(Bb*rs/1200),due=bi+unpaidB,last=nB(m)===1;let bp;
      if(last){bp=Bb;bonus=Bb+due;unpaidB=0;if(bonus>payB*1.05&&L.rule){lump+=bonus-payB;mark='最終回の一括清算'}}
      else if(payB>=due){bp=Math.min(payB-due,Bb);bonus=bp+due;unpaidB=0}
      else{bp=0;bonus=payB;unpaidB=due-payB;unpaidMax=Math.max(unpaidMax,unpaidB)}
      Bb-=bp;prin+=bp;intr+=bi;paid+=bonus;
    }
    rows.push({m,rate:r,pay:paid,prin,int:intr,pre,bal:B+Bb,mark,bonus});
  }
  const t=rows.reduce((a,x)=>(a.pay+=x.pay+x.pre,a.int+=x.int,a.pre+=x.pre,a),{pay:0,int:0,pre:0});
  return{rows,pay0,bonus0,bonusBal0,maxPay,lump,unpaidMax,total:t.pay,int:t.int,pre:t.pre,months:rows.length,bal0:L.bal};
}
function combine(a,b){const n=Math.max(a.rows.length,b.rows.length);const rows=[];
  for(let m=0;m<n;m++){const x=a.rows[m],y=b.rows[m];rows.push({m,rate:null,pay:(x?.pay||0)+(y?.pay||0),prin:(x?.prin||0)+(y?.prin||0),int:(x?.int||0)+(y?.int||0),pre:(x?.pre||0)+(y?.pre||0),bal:(x?.bal||0)+(y?.bal||0),mark:[x?.mark,y?.mark].filter(Boolean).join('・'),bonus:(x?.bonus||0)+(y?.bonus||0)})}
  return{rows,pay0:a.pay0+b.pay0,bonus0:(a.bonus0||0)+(b.bonus0||0),bonusBal0:(a.bonusBal0||0)+(b.bonusBal0||0),maxPay:Math.max(...rows.map(r=>r.pay-r.bonus)),lump:a.lump+b.lump,unpaidMax:Math.max(a.unpaidMax,b.unpaidMax),total:a.total+b.total,int:a.int+b.int,pre:a.pre+b.pre,months:n,bal0:a.bal0+b.bal0}}

/* ---- 答え合わせ（銀行の返済予定表との比較） ---- */

// 返済予定表の貼り付けテキストを読む。1行に1か月：年月と金額（返済額・元本・利息・残高）。
// 区切りはタブ・スペース・カンマ。全角数字、3桁区切り、「2027年1月」「2027/01/27」「R9.1」に対応。
// 金利（小数や%付き）と回数の列は読み飛ばす。
function parseSchedule(text){
  const rows=[],errors=[];
  String(text||'').split(/\r?\n/).forEach((raw,idx)=>{
    let s=raw.replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0)).replace(/[，、]/g,',').replace(/[／]/g,'/').replace(/[．]/g,'.').replace(/[－−]/g,'-');
    if(!s.trim())return;
    let y,mo;
    const d=s.match(/(\d{4})\s*(?:年|[\/\-.])\s*(\d{1,2})(?:\s*月)?(?:\s*[\/\-.]\s*\d{1,2}(?!\d))?(?:\s*日)?/);
    const w=d?null:s.match(/(?:令和|R)\s*(\d{1,2})\s*(?:年|[\/\-.])\s*(\d{1,2})(?:\s*月)?(?:\s*[\/\-.]\s*\d{1,2}(?!\d))?(?:\s*日)?/i);
    if(d){y=+d[1];mo=+d[2];s=s.replace(d[0],' ')}
    else if(w){y=2018+ +w[1];mo=+w[2];s=s.replace(w[0],' ')}
    else{if(/\d/.test(s))errors.push(idx+1);return} // 見出し行は数字がないので黙って飛ばす
    s=s.replace(/-?\d+(?:\.\d+)?\s*%/g,' ').replace(/\d+\.\d+/g,' '); // 金利の列
    const N=(s.match(/\d{1,3}(?:,\d{3})+(?!\d)|\d+/g)||[]).map(t=>+t.replace(/,/g,''));
    if(mo<1||mo>12||N.length<4){errors.push(idx+1);return}
    rows.push({y,mo,...pickCols(N),line:idx+1});
  });
  return{rows,errors};
}
// 金額の並びから 返済額・元本・利息・残高 を選ぶ。残高は最後の列。
// 「返済額＝元本＋利息」になる組を探し、見つからなければ最後の4列を 返済額・元本・利息・残高 とみなす。
function pickCols(N){
  const bal=N[N.length-1],v=N.slice(0,-1);
  for(let x=v.length-1;x>=0;x--)for(let p=0;p<v.length;p++)for(let q=p+1;q<v.length;q++){
    if(x===p||x===q)continue;
    if(v[x]===v[p]+v[q]&&v[x]>0)return{pay:v[x],prin:v[p],int:v[q],bal};
  }
  const t=N.slice(-4);return{pay:t[0],prin:t[1],int:t[2],bal:t[3]};
}

// 端数処理ごとの利息（浮動小数の誤差で切り上げが1円ずれないよう、整数に近い値は丸める）
const HOW=['floor','round','ceil'];
function intBy(B,rate,how){let x=B*(rate/1200);if(Math.abs(x-Math.round(x))<1e-6)x=Math.round(x);return Math[how](x)}
function matchHow(B,rate,int){return HOW.filter(h=>intBy(B,rate,h)===int)}
// 利息と返済前残高から金利を逆算（切り捨てで計算された前提。桁の少ない金利を優先）
function impliedRate(B,int){
  const lo=int*1200/B,hi=(int+1)*1200/B;
  for(const dg of [1,2,3]){const f=10**dg,c=Math.ceil(lo*f-1e-9)/f;if(c<hi)return c}
  return +lo.toFixed(3);
}

// 予定表の行 actual（{m, pay, prin, int, bal}、m は計算開始月からの月数）をシミュレータと比べる。
// 各行は予定表自身の「返済前残高（＝残高＋元本）」で利息を検算するので、前の月までの差に引きずられない。
// causes の type:
//   round  利息の端数処理の違い（how: 予定表と合う処理 'round' | 'ceil'、空なら1円差で特定できず）
//   shift  金利の適用月のずれ（k: 予定表のこの月は、シミュレータの m+k 月の金利で計算されている）
//   rate   金利そのものの違い（implied: 逆算した金利）
//   pay    返済額の違い
//   carry  この月の計算方法は一致。差は前の月までの残高の差の持ち越し（diff: 返済前残高の差）
//   gap    予定表の残高が前の月とつながらない
//   sum    予定表の 返済額 ≠ 元本＋利息
//   out    シミュレータの計算期間外
function reconcile(L,sc,actual){
  const s=sim(L,sc),out=[];let prev=null;
  const list=[...actual].sort((a,b)=>a.m-b.m);
  for(const a of list){
    const r=a.m>=0?s.rows[a.m]||null:null;
    const diff={};for(const f of ['pay','prin','int','bal'])diff[f]=r&&a[f]!=null?a[f]-r[f]:null;
    const causes=[];
    const B=a.bal!=null&&a.prin!=null?a.bal+a.prin:prev&&prev.m===a.m-1&&prev.bal!=null?prev.bal:null;
    const simB=r?r.bal+r.prin:null;
    if(!r)causes.push({type:'out'});
    if(prev&&prev.m===a.m-1&&prev.bal!=null&&B!=null&&prev.bal!==B)causes.push({type:'gap',diff:B-prev.bal});
    if(a.pay!=null&&a.prin!=null&&a.int!=null&&a.pay!==a.prin+a.int)causes.push({type:'sum',diff:a.pay-a.prin-a.int});
    let fit=null;
    if(r&&B>0&&a.int!=null){
      const r0=rateAt(L.rate,sc,a.m),how=matchHow(B,r0,a.int);
      if(how.length){fit={k:0,rate:r0,how};if(!how.includes('floor'))causes.push({type:'round',how})}
      else{
        for(const k of [-1,1,-2,2,-3,3]){
          if(a.m+k<0)continue;const rk=rateAt(L.rate,sc,a.m+k);if(rk===r0)continue;
          const h=matchHow(B,rk,a.int);if(h.length){fit={k,rate:rk,how:h};causes.push({type:'shift',k,rate:rk,simRate:r0});break}
        }
        if(!fit){
          if(Math.abs(a.int-intBy(B,r0,'floor'))<=1)causes.push({type:'round',how:[]});
          else causes.push({type:'rate',implied:impliedRate(B,a.int),simRate:r0});
        }
      }
    }
    if(r&&diff.pay&&!causes.some(c=>c.type==='shift'||c.type==='rate'))causes.push({type:'pay',diff:diff.pay,actual:a.pay,sim:r.pay});
    const differs=Object.values(diff).some(v=>v);
    if(r&&differs&&!causes.length)causes.push({type:'carry',diff:B!=null?B-simB:null});
    out.push({...a,sim:r,diff,causes,fit,ok:!!r&&!differs&&!causes.length});
    prev=a;
  }
  // まとめ
  const has=t=>out.filter(x=>x.causes.some(c=>c.type===t));
  const k0=out.filter(x=>x.fit&&x.fit.k===0);
  let bankHow=null;
  if(k0.length){const set=HOW.filter(h=>k0.every(x=>x.fit.how.includes(h)));bankHow=set.includes('floor')?'floor':set[0]||null}
  const shifts=has('shift').map(x=>x.causes.find(c=>c.type==='shift').k);
  const kc={};shifts.forEach(k=>kc[k]=(kc[k]||0)+1);
  const shiftK=shifts.length?+Object.keys(kc).sort((p,q)=>kc[q]-kc[p])[0]:null;
  const rates=[...new Set(has('rate').map(x=>x.causes.find(c=>c.type==='rate').implied))];
  const first=out.find(x=>x.sim&&x.bal!=null&&x.prin!=null);
  const inr=out.filter(x=>x.sim);
  const last=[...inr].reverse().find(x=>x.diff.bal!=null);
  return{rows:out,summary:{
    n:out.length,inRange:inr.length,ok:out.filter(x=>x.ok).length,
    bankHow,round:has('round').length,
    shiftK,shift:shifts.length,
    rates,rate:has('rate').length,
    pay:has('pay').map(x=>x.causes.find(c=>c.type==='pay')),
    carry:has('carry').length,gap:has('gap').length,sum:has('sum').length,out:has('out').length,
    startDiff:first?first.bal+first.prin-(first.sim.bal+first.sim.prin):null,startM:first?first.m:null,
    intDiff:inr.reduce((t,x)=>t+(x.diff.int||0),0),
    balDiff:last?last.diff.bal:null
  }};
}

/* ---- 銀行のマイページの項目から計算の入力を作る ---- */

// 「2022-03」「2022-03-25」「2022/3/25」「2022年3月25日」「R4.3.25」を {y, mo, d} にする（日は省略可）
function parseYM(t){
  const s=String(t||'').replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0)).replace(/[／．－−]/g,'/');
  let x=s.match(/(\d{4})\s*(?:年|[\/\-.])\s*(\d{1,2})(?:\s*月)?(?:\s*(?:[\/\-.]\s*)?(\d{1,2})(?:\s*日)?)?/),y;
  if(x)y=+x[1];
  else{x=s.match(/(?:令和|R)\s*(\d{1,2})\s*(?:年|[\/\-.])\s*(\d{1,2})(?:\s*月)?(?:\s*(?:[\/\-.]\s*)?(\d{1,2})(?:\s*日)?)?/i);if(!x)return null;y=2018+ +x[1]}
  const mo=+x[2],d=x[3]?+x[3]:null;
  if(mo<1||mo>12||(d!=null&&(d<1||d>31)))return null;
  return{y,mo,d};
}
const mIdx=a=>a.y*12+a.mo-1;
function addM(a,k){const n=mIdx(a)+k;return{y:Math.floor(n/12),mo:n%12+1}}
function mDiff(a,b){return mIdx(b)-mIdx(a)}

// 次の返済月：今日が返済日以前なら今月、過ぎていれば来月（payDay は 1〜31、31 は月末扱い）
function nextPayMonth(today,payDay){
  const dim=new Date(Date.UTC(today.y,today.mo,0)).getUTCDate();
  return today.d<=Math.min(payDay,dim)?{y:today.y,mo:today.mo}:addM(today,1);
}

// ボーナス月（first は 1〜6、その6か月後と組）が、開始月から何か月目に最初に来るか（0〜5）
function bonusOffset(startMo,first){return(((first-startMo)%6)+6)%6}

// K: { loanDate 融資日, lastDate 最終回返済日, lend 融資額, bal 残高 }、start: 計算の開始月 { y, mo }（＝次回の返済月）
// 初回返済は融資日の翌月、返済額の見直しは5年（60回）ごと＝61回目・121回目…から新しい返済額になるものとする。
// 返り値の mon・rev はそのまま sim に渡せる（rev は開始月から何か月目に次の見直しがあるか）。
function fromBank(K,start){
  const errors=[],loan=parseYM(K.loanDate),last=parseYM(K.lastDate);
  if(!loan)errors.push('融資日を入れてください');
  if(!last)errors.push('最終回返済日を入れてください');
  if(errors.length)return{ok:false,errors};
  const first=addM(loan,1),total=mDiff(first,last)+1,done=mDiff(first,start),mon=mDiff(start,last)+1;
  if(total<1)errors.push('最終回返済日が融資日より前になっています');
  else if(mon<1)errors.push('最終回返済日が計算の開始月より前になっています');
  else if(done<0)errors.push('計算の開始月が初回返済（融資日の翌月）より前になっています');
  if(errors.length)return{ok:false,errors};
  const k0=done+1,revNo=60*(Math.floor((k0-1)/60)+1)+1,rev=revNo-k0;
  const paid=K.lend>0&&K.bal>=0?K.lend-K.bal:null;
  return{ok:true,errors,mon,rev,revNo,revYM:addM(start,rev),done,total,first,last,no:k0,paid,paidRate:paid!=null?paid/K.lend:null};
}

const api = { ann, nper, rateAt, sim, combine, parseSchedule, reconcile, impliedRate, pv, parseYM, addM, mDiff, nextPayMonth, bonusOffset, fromBank };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.LoanEngine = api;
})(this);

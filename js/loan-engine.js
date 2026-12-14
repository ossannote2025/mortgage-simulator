/* 住宅ローン計算エンジン（画面に依存しない純粋な計算） */
(function (root) {
'use strict';
function ann(B,i,n){if(n<=0)return B;if(i===0)return Math.ceil(B/n);return Math.ceil(B*i/(1-Math.pow(1+i,-n)))}
function nper(B,i,pay){if(B<=0)return 0;if(i===0)return Math.ceil(B/pay);if(pay<=B*i)return Infinity;return Math.ceil(-Math.log(1-B*i/pay)/Math.log(1+i))}
function rateAt(base,sc,m){if(sc.step===0||m<sc.start)return base;const k=Math.min(Math.floor((m-sc.start)/6)+1,Math.round(sc.years*2));return +(base+k*sc.step/2).toFixed(4)}
function sim(L,sc){
  let B=L.bal,end=L.mon,r=L.rate,i=r/1200;
  let pay=L.pay>0?L.pay:ann(B,i,end);
  const pay0=pay;let unpaid=0,nextRev=L.rev,maxPay=pay,lump=0,unpaidMax=0;const rows=[];
  for(let m=0;m<end&&B>0;m++){
    let mark='';
    const nr=rateAt(L.rate,sc,m);
    if(nr!==r){r=nr;i=r/1200;if(!L.rule){pay=ann(B,i,end-m);mark='返済額見直し'}}
    if(L.rule&&m===nextRev){const np=ann(B,i,end-m);const capped=Math.min(np,Math.floor(pay*1.25));if(capped!==pay)mark='返済額見直し';pay=capped;nextRev+=60}
    let pre=0;
    if(L.ppAmt>0&&m===L.ppAt){pre=Math.min(L.ppAmt,B);B-=pre;mark='繰上返済';
      if(L.ppType==='short'){const n=nper(B,i,pay);if(isFinite(n))end=Math.min(end,m+n)}else{pay=ann(B,i,end-m)}}
    if(B<=0){rows.push({m,rate:r,pay:0,prin:0,int:0,pre,bal:0,mark});break}
    const intr=Math.floor(B*i);const due=intr+unpaid;const last=m===end-1;let paid,prin;
    if(last){prin=B;paid=B+due;unpaid=0;if(paid>pay*1.05&&L.rule){lump=paid-pay;mark='最終回の一括清算'}}
    else if(pay>=due){prin=Math.min(pay-due,B);paid=prin+due;unpaid=0}
    else{prin=0;paid=pay;unpaid=due-pay;unpaidMax=Math.max(unpaidMax,unpaid)}
    B-=prin;maxPay=Math.max(maxPay,last?pay:paid);
    rows.push({m,rate:r,pay:paid,prin,int:intr,pre,bal:B,mark});
  }
  const t=rows.reduce((a,x)=>(a.pay+=x.pay+x.pre,a.int+=x.int,a.pre+=x.pre,a),{pay:0,int:0,pre:0});
  return{rows,pay0,maxPay,lump,unpaidMax,total:t.pay,int:t.int,pre:t.pre,months:rows.length,bal0:L.bal};
}
function combine(a,b){const n=Math.max(a.rows.length,b.rows.length);const rows=[];
  for(let m=0;m<n;m++){const x=a.rows[m],y=b.rows[m];rows.push({m,rate:null,pay:(x?.pay||0)+(y?.pay||0),prin:(x?.prin||0)+(y?.prin||0),int:(x?.int||0)+(y?.int||0),pre:(x?.pre||0)+(y?.pre||0),bal:(x?.bal||0)+(y?.bal||0),mark:[x?.mark,y?.mark].filter(Boolean).join('・')})}
  return{rows,pay0:a.pay0+b.pay0,maxPay:Math.max(...rows.map(r=>r.pay)),lump:a.lump+b.lump,unpaidMax:Math.max(a.unpaidMax,b.unpaidMax),total:a.total+b.total,int:a.int+b.int,pre:a.pre+b.pre,months:n,bal0:a.bal0+b.bal0}}

const api = { ann, nper, rateAt, sim, combine };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.LoanEngine = api;
})(this);

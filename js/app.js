'use strict';
{
const { sim, combine } = window.LoanEngine;
const $=id=>document.getElementById(id);
const fmt=n=>Math.round(n).toLocaleString('ja-JP');
const yen=n=>fmt(n)+'円';
const man=n=>(n/10000).toLocaleString('ja-JP',{maximumFractionDigits:1})+'万円';
const P=['a','b'];
const F=['name','bal','mon','rate','pay','rule','rev','ppAmt','ppAt','ppType'];
const G=['g_start','s_start','s_step','s_years'];
const KEY='mtgsim-v1';
let view='all';
const defaults={};
[...P.flatMap(p=>F.map(f=>p+'_'+f)),...G].forEach(id=>{const e=$(id);defaults[id]=e.type==='checkbox'?e.checked:e.value});

function num(id){const v=parseFloat($(id).value);return isFinite(v)?v:0}
function readLoan(p){return{name:$(p+'_name').value||p.toUpperCase(),bal:num(p+'_bal'),mon:Math.round(num(p+'_mon')),rate:num(p+'_rate'),pay:num(p+'_pay'),rule:$(p+'_rule').checked,rev:Math.max(1,Math.round(num(p+'_rev'))),ppAmt:num(p+'_ppAmt'),ppAt:Math.max(0,Math.round(num(p+'_ppAt'))),ppType:$(p+'_ppType').value}}
function readSc(){return{start:Math.max(0,Math.round(num('s_start'))),step:num('s_step'),years:Math.max(0,num('s_years'))}}



function ym(m){const[y0,m0]=($('g_start').value||'2027-01').split('-').map(Number);const k=m0-1+m;return{y:y0+Math.floor(k/12),mo:k%12+1}}
function label(m){const d=ym(m);return d.y+'年'+d.mo+'月'}


let R={};
function run(){
  const La=readLoan('a'),Lb=readLoan('b'),sc=readSc(),flat={start:0,step:0,years:0};
  $('tab_a').textContent=La.name;$('tab_b').textContent=Lb.name;
  const a=sim(La,sc),b=sim(Lb,sc),a0=sim(La,flat),b0=sim(Lb,flat);
  R={a,b,all:combine(a,b),base:{a:a0,b:b0,all:combine(a0,b0)},names:{a:La.name,b:Lb.name}};
  save();render();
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
    ['毎月の返済額',yen(s.pay0),s.maxPay>s.pay0*1.001?'最大 '+yen(s.maxPay):'今の返済額']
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
  if(mon){html=s.rows.map(r=>`<tr class="${r.mark?'mark':''}"><td>${label(r.m)}${r.mark?' '+r.mark:''}</td><td>${r.rate==null?'—':r.rate.toFixed(3)+'%'}</td><td>${fmt(r.pay)}</td><td>${fmt(r.prin)}</td><td>${fmt(r.int)}</td><td>${r.pre?fmt(r.pre):''}</td><td>${fmt(r.bal)}</td></tr>`).join('')}
  else{const Y=new Map();for(const r of s.rows){const y=ym(r.m).y;const o=Y.get(y)||{pay:0,prin:0,int:0,pre:0,bal:0,rate:r.rate,mark:''};o.pay+=r.pay;o.prin+=r.prin;o.int+=r.int;o.pre+=r.pre;o.bal=r.bal;if(r.rate!=null)o.rate=r.rate;if(r.mark)o.mark=r.mark;Y.set(y,o)}
    html=[...Y].map(([y,o])=>`<tr class="${o.mark?'mark':''}"><td>${y}年</td><td>${o.rate==null?'—':o.rate.toFixed(3)+'%'}</td><td>${fmt(o.pay)}</td><td>${fmt(o.prin)}</td><td>${fmt(o.int)}</td><td>${o.pre?fmt(o.pre):''}</td><td>${fmt(o.bal)}</td></tr>`).join('')}
  $('tbody').innerHTML=html;
}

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

function collect(){const o={};Object.keys(defaults).forEach(id=>{const e=$(id);o[id]=e.type==='checkbox'?e.checked:e.value});return o}
function apply(o){Object.keys(defaults).forEach(id=>{if(!(id in o))return;const e=$(id);if(e.type==='checkbox')e.checked=!!o[id];else e.value=o[id]})}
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
markPreset();run();
}

import {unique,number,positive,integer,required,records,groupBy,requireThat,trim,numeric,fmt,mean,sd,csv,matchColumn} from './tables.mjs?v=2';
import {box,node,hint,notice,action,select,field,table,report,metric,formShell,form,values,importBox,setupSheet,setupForm,printNote,printable} from './ui.mjs?v=2';
export function designPage(parent,api){
 setupSheet(parent,api,{title:'各组设计 · 一组一批次一行',help:'以同一套实验中的可比较组为单位，按批次拆行。角色填写“对照”或“处理”，n 是计划独立单位数。',
 example:'组别,角色,批次,n\nVehicle,对照,D1,6\nTreatment,处理,D2,6',
 fields:[['question','要检验的问题','text','','例如 两种材料的读数是否不同'],['unit','独立分配单位','text','','如 动物、供体或独立制备批次'],['endpoint','主要指标和单位'],['expected','关键比较与预期方向'],['controls','必要对照与理由','area'],['counter','什么结果会推翻假设','area'],['shuffle','分组与盲法'],['size','样本量依据与排除标准']],
 label:'核对设计并生成讨论表',
 run(t,v,out,api){
  const rows=records(t,{g:'组别|Group',role:'角色|Role',batch:'批次|Batch',n:'n|数量'}),issues=[];
  for(const r of rows){
   required(r.g,'第 '+r.line+' 行组别');r.n=integer(r.n,'第 '+r.line+' 行样本量',1,100000);
   if(!r.batch)issues.push('补齐第 '+r.line+' 行的批次。');
   if(!/^(control|test|treatment|对照|处理)$/i.test(r.role))issues.push('核对第 '+r.line+' 行的组别角色。')
  }
  const groups=groupBy(rows,r=>r.g),batches=groupBy(rows,r=>r.batch);
  if(groups.size<2)issues.push('缺少比较组。');
  if(!rows.some(r=>/^(control|对照)$/i.test(r.role)))issues.push('未标明对照组。');
  if(!rows.some(r=>/^(test|treatment|处理)$/i.test(r.role)))issues.push('未标明处理组。');
  for(const [g,a] of groups){
   if(unique(a.map(r=>r.role)).length>1)issues.push(g+' 同时被标为两种角色，请核对。');
   if(unique(a.map(r=>r.batch)).length<a.length)issues.push(g+' 有相同批次的多行，请排查重复计数。')
  }
  if(batches.size>1&&groups.size>1&&[...batches.values()].every(a=>unique(a.map(r=>r.g)).length===1))issues.push('处理组与批次重合，无法在批次内做组间比较。');
  else for(const [b,a] of batches)if(unique(a.map(r=>r.g)).length<groups.size)issues.push(b+' 未包含所有组，需核查分层平衡。');
  const titles=['科学问题','实验单位','主要指标','预期比较','对照理由','反例与替代解释','分组盲法','样本量及排除依据'];
  const facts=Object.values(v).map((s,i)=>{if(!s)issues.push('待补充'+titles[i]);return titles[i]+'　'+(s||'未记录')});
  out.append(metric(['比较组',groups.size],['批次',batches.size],['需复核',issues.length]));
  const lines=rows.map(r=>[r.g,r.role,r.batch,'计划 n = '+r.n].join('  '));
  printNote(out,api,'实验设计讨论表',[...facts,'',...lines,'','需要确认',...(issues.length?issues:['已填字段未见结构性冲突。对照是否充分、样本量是否合理仍需由研究者判断。'])],'design')
 }})
}
const concentration={M:1,mM:.001,'µM':1e-6,nM:1e-9,'g/L':1,'mg/mL':1,'µg/mL':.001,'ng/mL':1e-6};
const volume={L:1,mL:1e-3,'µL':1e-6};
const isMass=u=>u.includes('/');
export function calculateSolution(v){
 const mode=v.mode,V=positive(v.vol,'终体积')*volume[v.vu],C=positive(v.target,'目标浓度')*concentration[v.tu];
 const targetMass=isMass(v.tu),stockMass=isMass(v.su);
 const mw=(mode==='solid'&&!targetMass||mode!=='solid'&&targetMass!==stockMass)?positive(v.mw,'分子量'):1;
 const mass=C*(targetMass?1:mw);
 requireThat(V>0&&C>0&&Number.isFinite(mass*V),'请核对输入数值与单位。');
 if(mode==='solid'){
  const purity=positive(v.purity,'纯度');requireThat(purity<=100,'纯度不能高于 100%。');
  const mg=1000*V*mass/(purity*.01);requireThat(Number.isFinite(mg)&&mg>0,'质量超出计算范围。');return {mg,V}
 }
 const C1=positive(v.stock,'储备液浓度')*concentration[v.su]*(stockMass?1:mw);
 requireThat(mass<=C1*(1+1e-12),'目标浓度高于储备液，不能通过稀释达到。');
 const stock=Math.min(V,V*mass/C1);requireThat(Number.isFinite(stock)&&stock>0,'请核对浓度与体积。');return {stock,V,factor:C1/mass}
}
export function solutionPage(parent,api){
 const u=Object.keys(concentration),s=setupForm(parent,api,{fields:[
  ['mode','计算方式',[['dilute','储备液稀释'],['solid','固体称量']]],['name','标签名称','text','','选填'],['stock','储备液浓度','number'],['su','原液单位',u,'mM'],
  ['target','目标浓度','number'],['tu','目标单位',u,'µM'],['vol','终体积','number'],['vu','体积单位',Object.keys(volume),'mL'],
  ['mw','分子量（g/mol）','number','','质量与摩尔浓度互换时必填'],['purity','纯度（%）','number','100']],
  example:{mode:'dilute',name:'示例溶液',stock:10,su:'mM',target:50,tu:'µM',vol:2,vu:'mL',mw:'',purity:'100'},
  label:'计算与生成标签',help:'适用于常规浓度折算。请核对试剂的盐型、水合物、纯度与分子量。体积以定容后的总体积为准。',
  run(v,out,api){
   const r=calculateSolution(v),tag=(v.name||'溶液')+'　'+v.target+' '+v.tu+'　'+v.vol+' '+v.vu;
   const lines=[tag],details=[['名称','目标浓度','终体积','换算结果','计算基础']];
   if(r.mg!=null){
    out.append(metric(['称取质量',fmt(r.mg)+' mg'],['折合',fmt(r.mg/1000)+' g']));
    lines.push('目标质量浓度 × 终体积 ÷ 纯度分数 = '+fmt(r.mg)+' mg。','纯度 '+v.purity+'%'+(isMass(v.tu)?'':'，分子量 '+v.mw+' g/mol。'));
   }else{
    out.append(metric(['取储备液',fmt(r.stock*1e6)+' µL'],['稀释倍数',fmt(r.factor)],['终体积',fmt(r.V*1000)+' mL']));
    lines.push('C₁V₁ = C₂V₂。储备液 '+v.stock+' '+v.su+'，取 '+fmt(r.stock*1e6)+' µL，定容至 '+v.vol+' '+v.vu+'。');
    if(isMass(v.su)!==isMass(v.tu))lines.push('分子量 '+v.mw+' g/mol。');
    if(r.stock*1e6<1)out.append(notice('所需移液量低于 1 µL，请核对设备量程和计量精度。'))
   }
   printNote(out,api,'配液记录与标签',[...lines,'配制人 __________　日期 __________'],'solution')
  }
 });
 const refresh=()=>{const solid=s.c.mode.value==='solid';for(const k of ['stock','su'])s.c[k].parentElement.hidden=solid;s.c.purity.parentElement.hidden=!solid};
 s.c.mode.addEventListener('change',refresh);s.shell.bar.addEventListener('click',refresh);refresh()
}
// Seeded non-cryptographic shuffle for reproducible research allocation.
function generator(s){
 let z=0x811c9dc5;for(const c of s){z=Math.imul(z^c.codePointAt(0),16777619)}
 return ()=>{z=(z+0x6d2b79f5)|0;let t=Math.imul(z^(z>>>15),1|z);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296}
}
function permute(a,rng){a=[...a];for(let i=a.length-1;i>0;i--){const k=Math.floor(rng()*(i+1));[a[i],a[k]]=[a[k],a[i]]}return a}
export function allocate(t,v){
 const r=records(t,{id:'ID|样本编号|编号|Unit', 'stratum?':'Stratum|分层|Block|批次'});
 const groups=v.groups.split(/[,，、\n]/).map(trim).filter(Boolean),w=v.weights.split(/[:,：，]/).map(x=>integer(x,'分配比例',1,1000));
 requireThat(groups.length>=2&&groups.length<=12&&unique(groups).length===groups.length&&w.length===groups.length,'请填写 2–12 个不重复的组名，并为每组指定正整数比例。');
 requireThat(r.length<=30000&&r.length>=groups.length,'记录总数需覆盖所有组，且不超过 30,000。');
 requireThat(unique(r.map(e=>e.id)).length===r.length&&r.every(e=>e.id),'独立编号重复或为空，请先核对。');
 const seed=required(v.seed,'随机种子'),rand=generator('assignment:'+seed),mask=generator('blind:'+seed);
 const total=w.reduce((a,b)=>a+b,0),counts=w.map(()=>0);
 const labels=new Map(permute(r,mask).map((x,i)=>[x.id,'B'+String(i+1).padStart(4,'0')]));
 const plan=[],audit=[];
 for(const [block,list] of groupBy(r,v=>v.stratum||'全部')){
  const exact=w.map(x=>x*list.length/total),n=exact.map(Math.floor);
  const order=permute(w.map((_,i)=>i),rand).sort((i,j)=>(exact[j]-n[j])-(exact[i]-n[i])||counts[i]/w[i]-counts[j]/w[j]);
  const remain=list.length-n.reduce((a,b)=>a+b,0);
  for(let k=0;k<remain;k++)n[order[k]]++;
  const assign=permute(groups.flatMap((g,i)=>Array(n[i]).fill(g)),rand);
  list.forEach((x,i)=>plan.push([x.id,labels.get(x.id),block,assign[i]]));
  audit.push([block,...n]);n.forEach((s,i)=>counts[i]+=s)
 }
 requireThat(counts.every(Boolean),'按指定分层和比例存在空组，请检查小分层或增加独立单位。');
 return {plan,blind:plan.map(([id,code])=>[id,code]).sort((a,b)=>a[1].localeCompare(b[1])),audit:[['分层',...groups],...audit,['合计',...counts]],seed}
}
export function randomPage(p,api){
 const s=setupSheet(p,api,{example:'ID,Stratum\nS01,A\nS02,A\nS03,A\nS04,A\nS05,B\nS06,B\nS07,B\nS08,B',
  help:'每行一个独立实验单位。可选分层列 Stratum。各层按最大余数分配，层内打乱。相同输入顺序、比例和种子可复现。',
  fields:[['groups','组名（逗号分隔）','text','Control, Treatment'],['weights','目标比例','text','1:1'],['seed','随机种子','text',String(crypto.getRandomValues(new Uint32Array(1))[0])]],
  label:'分配组别与盲码',run(t,v,out,api){
   const r=allocate(t,v),idCol=matchColumn(t,'ID|样本编号|编号|Unit'),lines=new Map(t.rows.map((row,i)=>[row[idCol],t.lines[i]]));out.append(hint('请将解盲表交给指定保管人。若原始编号会透露组别，发给观察者时只使用盲码。'));
   report(out,api,'分层平衡摘要',r.audit,'balance');
   report(out,api,'编码人员用表 · 不含组别',[['ID','Blind code'],...r.blind],'blind-map');
   out.append(box('tl-actions',api.download('盲评记录空表','review.csv',()=>csv([['Blind code','Result'],...r.blind.map(a=>[a[1],''])]),'text/csv;charset=utf-8'),
    api.download('保管人下载解盲表','key-holder.csv',()=>csv([['ID','Blind code','Stratum','Group','Seed','Ratio','Original row'],...r.plan.map(a=>[...a,r.seed,v.weights,lines.get(a[0])])]),'text/csv;charset=utf-8')))
  }});
 s.shell.bar.append(action('更换种子',()=>{s.c.seed.value=String(crypto.getRandomValues(new Uint32Array(1))[0]);s.shell.invalidate()}))
}

const alpha='ABCDEFGHIJKLMNOP';
export function plate(layout,measures,size){
 const cols=size===384?24:12,rows=cols===24?16:8;
 function well(raw,l){
  const m=/^([A-P])0*([1-9]\d?)$/.exec(trim(raw).toUpperCase());
  requireThat(m&&alpha.indexOf(m[1])<rows&&+m[2]<=cols,'第 '+l+' 行孔号「'+raw+'」不属于所选孔板。');return m[1]+m[2]
 }
 const pos=new Map,signals=new Map,alerts=[];
 for(const e of records(layout,{w:'孔位|Well',id:'样本|ID|Sample|样本编号','kind?':'类型|Type|Role','v?':'读数|Reading|Value'})){
  const k=well(e.w,e.line);requireThat(!pos.has(k),'孔号 '+k+' 在布局中重复，请核对补零写法。');
  pos.set(k,{id:required(e.id,'孔 '+k+' 的样本编号'),role:e.kind||'Sample',line:e.line});if(e.v)signals.set(k,e.v)
 }
 if(measures){
  requireThat(!signals.size,'布局表已有读数。请只保留一份读数来源。');
  const add=(name,v,l)=>{const k=well(name,l);requireThat(!signals.has(k),'仪器读数出现重复孔 '+k);signals.set(k,v)};
  if(matchColumn(measures,'孔位|Well')>=0){
   for(const e of records(measures,{w:'孔位|Well',v:'读数|Value|Reading'}))add(e.w,e.v,e.line)
  }else{
   requireThat(measures.headers.slice(1).every(k=>/^\d+$/.test(k)),'板形读数表首列名填写 Row，其余列名为 1、2、3…');
   measures.rows.forEach((r,i)=>r.slice(1).forEach((v,j)=>{if(v)add(r[0]+measures.headers[j+1],v,measures.lines[i])}))
  }
 }
 if(![...pos.values()].some(x=>/blank|空白/i.test(x.role)))alerts.push(['全板','未标出空白孔，请核对实验需要。']);
 for(const k of signals.keys())if(!pos.has(k))alerts.push([k,'仪器有读数，布局无样本']);
 const matched=[['Well','ID','Type','Reading','Layout row']],ok=[];
 const grid=[['Row',...Array.from({length:cols},(_,k)=>k+1)]];
 for(let i=0;i<rows;i++){
  const line=[alpha[i]];
  for(let j=1;j<=cols;j++){
   const well=alpha[i]+j,e=pos.get(well),v=signals.get(well);
   line.push(e?.id||'');
   if(!e&&!signals.has(well))continue;
   if(e&&signals.size&&!numeric(v))alerts.push([well,v?'非数字读数':'缺少读数']);
   matched.push([well,e?.id||'',e?.role||'',v??'',e?.line||'']);
   if(e&&numeric(v))ok.push([e.id,+v,e.role])
  }grid.push(line)
 }
 const repeats=[['样本','角色','有效孔数','均值','复孔 SD']];
 for(const a of groupBy(ok,r=>JSON.stringify([r[0],r[2]])).values()){
  const vals=a.map(r=>r[1]);repeats.push([a[0][0],a[0][2],a.length,mean(vals),sd(vals)??''])
 }
 return {alerts,grid,matched,repeats,n:ok.length}
}
export function platePage(p,api){
 const s=formShell(p,api),example='Well,ID,Type\nA01,Blank,Blank\nA2,QC,Control\nB01,S1,Sample\nB02,S1,Sample\nC01,S2,Sample\nC02,S2,Sample';
 const read='Row,1,2\nA,0.03,0.57\nB,0.63,0.66\nC,0.51,';
 let hasRead=false;
 const layout=importBox(s.head,api,{title:'① 布局表',example,onChange:()=>s.invalidate()});
 const measurements=importBox(s.head,api,{title:'② 仪器读数（可选）',example:read,onChange:t=>{s.invalidate();hasRead=!!t}});
 const cfg=box('tl-grid');s.head.append(cfg,hint('布局表可直接加 Value 列。仪器表可用 Well、Value 两列，或 Row、1、2… 的矩阵格式。仅做板图时可留空仪器表。'));
 const c=form(cfg,[['size','板型',['96','384']]]);
 const go=s.run('生成板图与配对表',(out)=>{
  const a=layout.get(),b=hasRead?measurements.get():null;
  requireThat(!b||a.demo===b.demo,'布局和仪器表不可混用演示与真实数据。');
  const r=plate(a,b,+c.size.value);
  out.append(metric(['已分配孔',a.rows.length],['成功匹配读数',r.n],['待复查',r.alerts.length]));
  if(r.alerts.length)report(out,api,'缺孔与异常',[['孔号','提示'],...r.alerts],'well-issues');
  const board=report(out,api,'板图 · 每格为样本编号',r.grid,'plate-layout',16);
  board.querySelector('.tl-split').append(api.download('下载横向打印版','plate-layout.html',()=>printable(c.size.value+' 孔板 · 样本编号',{rows:r.grid,demo:api.demo}),'text/html;charset=utf-8'));
  report(out,api,'逐孔记录',r.matched,'plate-data');
  if(r.n)report(out,api,'按样本与角色汇总复孔',r.repeats,'technical-replicates')
 });
 s.bar.append(action('运行整板示例',()=>{layout.demo();measurements.demo();go.click()}))
}

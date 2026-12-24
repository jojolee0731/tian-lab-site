import {trim,key,fmt,number,mean,positive,integer,unique,records,groupBy,regression,numeric,required,requireThat,makeTable,csv,matchColumn} from './tables.mjs?v=2';
import {box,node,hint,notice,action,report,metric,table,formShell,form,values,importBox,setupSheet} from './ui.mjs?v=2';
import {analyze} from './quant.mjs?v=2';
import {plotResult} from './graph.mjs?v=2';

export function calibration(t,v){
 if(v.source!=='signal')return {t};
 const slope=number(v.slope,'标准曲线斜率'),intercept=number(v.intercept,'标准曲线截距');
 const low=number(v.minC,'最低校准浓度',0),high=positive(v.maxC,'最高校准浓度');
 requireThat(slope!==0&&low<high,'需要非零斜率和递增的校准浓度区间。');
 const col=matchColumn(t,'Reading|读数|Signal|信号');
 requireThat(col>=0,'请提供 Reading 列，填写与校准曲线采用相同处理方式的仪器读数。');
 requireThat(matchColumn(t,'C_ug_mL|Concentration|浓度')<0,'表内已有浓度字段。请核对后仅保留一种浓度来源。');
 const rows=t.rows.map((r,i)=>{
  const c=(number(r[col],'第 '+t.lines[i]+' 行读数')-intercept)/slope;
  requireThat(Number.isFinite(c)&&c>=low&&c<=high,'第 '+t.lines[i]+' 行超出校准区间，未作外推。');
  return [...r,String(c)]
 });
 return {t:{...t,headers:[...t.headers,'C_ug_mL'],rows},audit:[['源行','原读数','换算浓度 (µg/mL)','斜率','截距','校准下限','校准上限'],...rows.map((r,i)=>[t.lines[i],r[col],+r.at(-1),slope,intercept,low,high])]}
}
export function bbb(t,v){
 const vr=positive(v.vr,'受体初始体积'),vd=positive(v.vd,'供体初始体积'),c0=positive(v.c0,'供体初始浓度'),area=positive(v.area,'有效面积');
 const start=number(v.from,'拟合起始时间',0),end=positive(v.to,'拟合结束时间');
 requireThat(end>start,'拟合时间范围错误。');
 const raw=records(t,{id:'Unit|ID|单位|孔位',time:'Time_min|min|时间',c:'C_ug_mL|Concentration|浓度',take:'Sample_mL|取样体积',add:'Replace_mL|补液体积','last?':'End_donor_ug|供体末质量'});
 const steps=[['Unit','Time_min','C_ug_mL','V_before_mL','Previously_removed_ug','Q_ug','Q/initial %','Fit','Source row']];
 const results=[['Unit','Fit points','Slope (µg/min)','Intercept (µg)','R²','Papp (cm/s)','End Q (µg)','Recovery %']];
 const flags=[];
 for(const [id,arr] of groupBy(raw,r=>required(r.id,'第 '+r.line+' 行单位编号'))){
  const fit=[];let volume=vr,removed=0,prev=-Infinity,lastQ=0,donor=null;
  for(const [i,r] of arr.entries()){
   const l='第 '+r.line+' 行',time=number(r.time,l+'时间',0),c=number(r.c,l+'浓度',0);
   requireThat(time>prev,id+' 的时间必须严格递增。请先排除重复时间点。');
   requireThat(volume>1e-12,l+' 受体剩余体积不足。');
   const take=number(r.take,l+'取样量',0,volume+1e-12),add=number(r.add,l+'补液量',0);
   if(r.last!==''){
    requireThat(i===arr.length-1,'供体末质量仅填每个单位的最后一行。');donor=number(r.last,l+'供体末质量',0)
   }
   const q=volume*c+removed,inFit=time>=start&&time<=end;
   requireThat(Number.isFinite(q)&&Number.isFinite(q/(vd*c0)),'计算超出数值范围。');
   if(i&&q<lastQ)flags.push(id+' 在 '+time+' min 的累计量下降，保留原始结果。');
   if(inFit)fit.push([time,q]);
   steps.push([id,time,c,volume,removed,q,q/(vd*c0)*100,inFit?'Y':'N',r.line]);
   prev=time;lastQ=q;volume+=add-take;removed+=take*c
  }
  requireThat(fit.length>=3,id+' 的拟合区间少于 3 个实测点，请核对时间窗口。');
  const f=regression(fit),p=f.slope/60/(area*c0),recovery=donor===null?'':(donor+lastQ)/(vd*c0)*100;
  if(f.slope<0)flags.push(id+' 拟合斜率为负，先核对采样与质量平衡。');
  if(donor===null)flags.push(id+' 缺供体末质量，回收率留空。');
  if(lastQ>vd*c0)flags.push(id+' 末次累计量超过初始量，请核对体积及单位。');
  results.push([id,fit.length,f.slope,f.intercept,f.r2??'',p,lastQ,recovery])
 }
 return {steps,results,flags}
}
export function bbbPage(p,api){
 const tool=setupSheet(p,api,{title:'受体侧读数 · 每个单位按时间递增',example:'Unit,Time_min,C_ug_mL,Sample_mL,Replace_mL,End_donor_ug\nS1,0,0,0,0,\nS1,10,1,0.1,0.1,\nS1,20,1.9,0.1,0.1,\nS1,30,2.71,0,0,6.6',
  fields:[['vr','受体初始体积（mL）','number'],['vd','供体初始体积（mL）','number'],['c0','供体初始浓度（µg/mL）','number'],['area','有效面积（cm²）','number'],['from','拟合起点（min）','number','0'],['to','拟合终点（min）','number'],['source','浓度来源',[['concentration','校准后的浓度'],['signal','读数与已验证的线性标准曲线']]],['slope','标准曲线斜率','number'],['intercept','截距（读数单位）','number'],['minC','最低校准浓度（µg/mL）','number'],['maxC','最高校准浓度（µg/mL）','number']],
  help:'可直接用 C_ug_mL 浓度列，或替换为 Reading 列，按“读数 = 斜率 × 浓度 + 截距”换算。校准须与样本读数同单位、同处理方式。不外推，也不代选标准曲线。每行的取样和补液发生在该次读数之后，补液不含待测物。假定受体起始无待测物，使用供体初始浓度，按单位分别拟合。末行可填供体剩余质量（µg）。',
  label:'核算逐时点的转运量',run(t,v,out,api){
   const calibrated=calibration(t,v),r=bbb(calibrated.t,v);
   out.append(metric(['独立单位',r.results.length-1],['拟合窗口',v.from+'–'+v.to+' min'],['提示',r.flags.length]));
   for(const s of r.flags.slice(0,8))out.append(notice(s));
   if(r.flags.length>8)report(out,api,'全部待核对项',[['提示'],...r.flags.map(f=>[f])],'warnings');
   report(out,api,'表观通透系数与回收率',r.results,'permeability');
   report(out,api,'累计量与体积校正',r.steps,'transport-steps');
   if(calibrated.audit)report(out,api,'标准曲线换算记录',calibrated.audit,'calibration');
   const src=node('a','','Papp 公式来源');src.href='https://pmc.ncbi.nlm.nih.gov/articles/PMC6161304/';src.target='_blank';src.rel='noopener noreferrer';
   out.append(hint('累计量 = 当前受体浓度 × 取样前体积 + 此前取走的质量之和。含截距线性拟合，Papp = 斜率 / 60 / 面积 / 初始浓度。回收率按供体剩余质量与累计受体质量之和计算。请复核线性区间、膜完整性及质量平衡。'),src);
   report(out,api,'计算参数',[['Vreceiver_mL','Vdonor_mL','C0_ug_mL','A_cm2','From_min','To_min'],[v.vr,v.vd,v.c0,v.area,v.from,v.to]],'transport-settings')
  }});
 const defaults={vr:1,vd:.5,c0:20,area:.5,from:0,to:30,source:'concentration'};
 const calibrationFields=()=>{for(const k of ['slope','intercept','minC','maxC'])tool.c[k].parentElement.hidden=tool.c.source.value!=='signal'};
 tool.c.source.addEventListener('change',calibrationFields);tool.shell.head.addEventListener('change',calibrationFields);
 calibrationFields();
 tool.shell.bar.append(action('运行完整算例',()=>{tool.file.demo();for(const [k,x] of Object.entries(defaults))tool.c[k].value=x;calibrationFields();tool.go.click()}));
 tool.shell.head.append(hint('算例自检结果应为每分钟 0.1 µg，Papp 为 1.66667 × 10⁻⁴ cm/s，回收率 96%。载入自己的数据时请重新填入实验参数。'))
}

export function spectra(t,v){
 const rows=records(t,{id:'Sample|ID|样本',x:'Wavelength_nm|Wavelength|波长',y:'Intensity|Signal|强度','blank?':'Blank|空白','mode?':'Settings|Condition|测量条件'});
 const lower=trim(v.low)?number(v.low,'波段下限',0):null,upper=trim(v.high)?number(v.high,'波段上限',0):null;
 requireThat((lower===null&&upper===null)||(lower!=null&&upper!=null&&upper>lower),'请同时给出递增的波段上下限，或两项均留空。');
 const flags=[],out=[['样本','峰位 (nm)','峰高（扣空白）','积分下限','积分上限','梯形积分 (a.u.·nm)','采集条件','主峰相对首条谱移动 (nm)','窗口内最高实测点 (nm)','测量范围 (nm)']],curve=[['ID','Group','Wavelength (nm)','Signal','Raw','Blank','Corrected','Normalized','Row','Settings']];
 if(unique(rows.map(r=>r.mode)).length>1)flags.push('样本的采集条件不一致，请勿直接跨条件解释峰高。');
 const withBlank=matchColumn(t,'Blank|空白')>=0;
 const batches=groupBy(rows,r=>required(r.id,'样本编号'));let originPeak;
 requireThat(batches.size<=8&&rows.length<=6000,'每次最多 8 条曲线、6,000 个实测值，请按预设条件分批。');
 for(const [id,list] of batches){
  requireThat(list.length>1,'每条光谱至少需要两个波长。');
  requireThat(unique(list.map(r=>r.mode)).length===1,id+' 内的采集条件不一致，请拆分样本名。');
  const pts=list.map(r=>{
   const raw=number(r.y,'行 '+r.line+' 强度'),b=withBlank?number(r.blank,'行 '+r.line+' 空白'):0;
   return {x:positive(r.x,'行 '+r.line+' 波长'),y:raw-b,raw,b,line:r.line}
  }).sort((a,b)=>a.x-b.x);
  requireThat(unique(pts.map(r=>r.x)).length===pts.length,id+' 内有重复波长，请分开不同重复的光谱。');
  const peak=Math.max(...pts.map(p=>p.y)),lo=lower??pts[0].x,hi=upper??pts.at(-1).x;
  requireThat(lo>=pts[0].x&&hi<=pts.at(-1).x,id+' 未覆盖指定积分范围，拒绝外推。');
  requireThat(!v.norm||peak>0,id+' 峰高非正，无法按峰值归一化。');
  let auc=0;
  for(const [i,r] of pts.entries()){
   const norm=peak>0?r.y/peak:'';
   curve.push([id,id,r.x,v.norm?norm:r.y,r.raw,r.b,r.y,norm,r.line,list[0].mode]);
   if(!i)continue;
   const a=pts[i-1],l=Math.max(lo,a.x),u=Math.min(hi,r.x);
   const at=x=>a.y+(x-a.x)/(r.x-a.x)*(r.y-a.y);
   if(u>l)auc+=(at(l)+at(u))*(u-l)/2
  }
  const peaks=pts.filter(x=>x.y===peak).map(x=>x.x),within=pts.filter(p=>p.x>=lo&&p.x<=hi);
  const top=within.length?Math.max(...within.map(p=>p.y)):null;
  if(peaks.length>1)flags.push(id+' 有并列最高点，保留所有峰位，不取单一偏移值。');
  if(peaks.includes(pts[0].x)||peaks.includes(pts.at(-1).x))flags.push(id+' 的最高读数在扫描端点，请核对波段是否涵盖峰顶。');
  if(!within.length)flags.push(id+' 的指定窗口内没有实测点，积分仅依据边界插值。');
  if(originPeak===undefined)originPeak=peaks.length===1?peaks[0]:null;
  const shift=peaks.length===1&&originPeak!==null?peaks[0]-originPeak:'';
  requireThat(Number.isFinite(auc),'积分数值超出范围。请检查仪器单位。');
  out.push([id,peaks.join(' / '),peak,lo,hi,auc,list[0].mode||'未记录',shift,within.filter(p=>p.y===top).map(p=>p.x).join(' / '),pts[0].x+'–'+pts.at(-1).x])
 }
 if(unique(out.slice(1).map(r=>key(r[3],r[4]))).length>1)flags.push('各条谱的实测波段不同，请指定共同范围后比较积分。');
 return {curve,out,flags}
}
export function spectraPage(p,api){
 const tool=setupSheet(p,api,{title:'光谱长表 · 同一单位下的波长与强度',fields:[['low','采集 / 积分下限（nm）','number','','默认全谱'],['high','采集 / 积分上限（nm）','number','','默认全谱'],['norm','显示按各自峰值归一化的谱线','check']],
  example:'Sample,Wavelength_nm,Intensity,Blank,Settings\n'+['Sample A','Sample B'].flatMap((s,i)=>Array.from({length:101},(_,j)=>[s,480+j*2,(4+(i?55:36)*Math.exp(-(((480+j*2-(i?596:551))/31)**2))).toFixed(3),4,'Gain 1'].join(','))).join('\n'),
  label:'绘制光谱并积分',help:'Sample、Wavelength_nm、Intensity 为必填列。可增加 Blank 和 Settings。填入采集窗口，图上用浅灰带标出范围。波段边缘线性插值，积分基于扣空白后的信号，归一化仅改变显示。',
  run(t,v,out,api){
   const q=spectra(t,v);for(const f of q.flags)out.append(notice(f));
   const data=makeTable(q.curve,[1,...q.curve.slice(1).map(r=>r[8])]);
   data.origin=t.origin+' · 光谱转换值';data.notes=[...t.notes,...q.flags,'原始强度、空白、归一化值和采集条件见 rows.csv。各光谱仅一条轨迹。'];
   const a=analyze(data,{mode:'long',kind:'line',id:0,g:1,x:2,y:3});
   a.warns=[];plotResult(out,api,a,{width:120,unit:'spectrum',connectOwnGrid:true,integrationBandNm:[v.low||null,v.high||null],normalized:!!v.norm,xTitle:'Wavelength (nm)',yTitle:v.norm?'Normalized intensity':'Intensity (a.u.)',error:false,trajectories:false},data);
   out.append(hint('峰位取全谱最高实测点。峰移以首条谱 '+q.out[1][0]+' 为参照，窗口峰位另列。'));
   report(out,api,'扣除空白后的峰位与积分',q.out,'spectral-peaks');
   report(out,api,'每个波长的原始值与转换值',q.curve,'spectra')
  }});
 const run=tool.go;tool.shell.bar.append(action('运行模拟光谱',()=>{tool.file.demo();tool.c.low.value='520';tool.c.high.value='610';run.click()}))
}

export function matchScans(ta,tb,dictionary){
 const map=new Map;
 for(const s of String(dictionary||'').split(/\r?\n/).map(trim).filter(Boolean)){
  const p=s.split('=').map(trim);requireThat(p.length===2&&p[0]&&p[1]&&!map.has(p[0]),'脑区映射请按“原名=标准名”逐行填写，不可重复。');
  map.set(p[0],p[1])
 }
 const sideMap=new Map([['l','L'],['left','L'],['左','L'],['r','R'],['right','R'],['右','R'],['both','B'],['双侧','B'],['b','B']]);
 const idx=t=>{
  const rec=records(t,{id:'ID|Animal|动物编号',time:'Time|Timepoint|时间点',s:'Side|侧别',r:'Region|ROI|脑区',y:'Value|数值',u:'Unit|单位',metric:'Metric|指标',qc:'QC|质量','group?':'Group|组别'});
  return groupBy(rec,r=>{
   for(const k of ['id','time','s','r','u','metric'])required(r[k],'第 '+r.line+' 行 '+k);
   r.side=sideMap.get(r.s.toLowerCase());requireThat(r.side,'侧别请使用 L、R、B 或左、右、双侧。');
   r.region=map.get(r.r)||r.r;
   return key(r.id,r.time,r.side,r.region)
  })
 };
 const a=idx(ta),b=idx(tb),pairs=[['ID','Time','Side','Region','Group','A original ROI','B original ROI','A metric','A value','A unit','B metric','B value','B unit','A row','B row']],flags=[['ID','Time','Side','Region','问题','A 行','B 行']];
 const used=new Map;
 for(const [side,m] of [['A',a],['B',b]])for(const g of m.values())for(const e of g){const k=key(side,e.metric);if(!used.has(k))used.set(k,new Set);used.get(k).add(e.u)}
 for(const k of unique([...a.keys(),...b.keys()])){
  const aa=a.get(k)||[],bb=b.get(k)||[],left=aa[0],right=bb[0],bad=[];
  if(!aa.length||!bb.length)bad.push(aa.length?'缺 B':'缺 A');
  if(aa.length>1||bb.length>1)bad.push('键重复，未强制配对');
  for(const [side,list] of [['A',aa],['B',bb]])for(const v of list){
   if(!/^(pass|ok|通过|合格|1)$/i.test(v.qc))bad.push(side+' 质控未通过或待核对');
   if(!numeric(v.y))bad.push(side+' 指标值缺失或非数字');
   if(used.get(key(side,v.metric)).size>1)bad.push(side+' 同一指标存在多种单位')
  }
  if(left?.group&&right?.group&&left.group!==right.group)bad.push('组别冲突');
  if(bad.length)flags.push([...JSON.parse(k),unique(bad).join(' / '),aa.map(e=>e.line).join('|'),bb.map(e=>e.line).join('|')]);
  else pairs.push([...JSON.parse(k),left.group||right.group,left.r,right.r,left.metric,+left.y,left.u,right.metric,+right.y,right.u,left.line,right.line])
 }
 return {pairs,flags}
}
export function pairPage(p,api){
 const s=formShell(p,api),header='ID,Time,Side,Region,Group,Metric,Value,Unit,QC\n';
 s.head.append(hint('按动物编号、时间点、侧别和脑区精确连接。每表在同一位置只放一个指标。QC 通过写 pass 或通过。仅检查表格对应关系，不做影像配准。'));
 const a=importBox(s.head,api,{title:'A · OCTA 指标表',example:header+'S01,D0,L,CTX,Group1,Vessel area,12,%,pass\nS02,D0,R,CTX,Group1,Vessel area,9,%,pass\nS03,D0,R,CTX,Group2,Vessel area,10,%,pass',onChange:s.invalidate});
 const b=importBox(s.head,api,{title:'B · ULM 指标表',example:header+'S01,D0,左,Cortex,Group1,Velocity,3,mm/s,pass\nS02,D0,R,Cortex,Group1,Velocity,4,mm/s,review\nS03,D0,L,Cortex,Group2,Velocity,5,mm/s,pass',onChange:s.invalidate});
 const c=form(s.head,[['map','经确认的脑区字典（可选，一行一个映射）','area','','CTX=Cortex']]);
 const go=s.run('按动物和脑区配对',out=>{
  const x=a.get(),y=b.get();requireThat(x.demo===y.demo,'不能混用真实表格与示例。');
  const r=matchScans(x,y,c.map.value);
  out.append(metric(['配对位置',r.pairs.length-1],['匹配动物',unique(r.pairs.slice(1).map(o=>o[0])).length],['待复核位置',r.flags.length-1]));
  report(out,api,'成对指标与源行',r.pairs,'matched-regions');
  report(out,api,'未配对与冲突清单',r.flags,'unmatched-regions')
 });
 s.bar.append(action('运行配对示例',()=>{a.demo();b.demo();c.map.value='CTX=Cortex';go.click()}))
}

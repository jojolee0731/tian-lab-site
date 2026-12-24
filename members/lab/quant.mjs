import {matchColumn,groupBy,unique,mean,sd,quantile,regression,number,numeric,fmt,trim,required,requireThat,key} from './tables.mjs?v=2';
export const kinds={auto:'按数据选择',dots:'独立样本点与均值',bar:'均值 ± SD 与原始点',box:'箱线与原始点',paired:'配对连线',line:'时间或剂量曲线',scatter:'相关散点'};
export const names={
 id:'unit_id|sample_id|animal_id|mouse_id|subject_id|patient_id|id|sample|animal|mouse|subject|独立单位|样本编号|样本ID|动物编号|动物ID|小鼠编号|生物重复|编号|受试者',
 g:'group|condition|treatment|arm|组别|分组|处理|条件|组名|阶段',
 y:'value|measurement|response|signal|intensity|readout|y|结果|测量值|数值|指标|强度|读数',
 x:'x|time|dose|day|timepoint|time_h|wavelength|浓度|天数|时间|时间点|剂量|波长',
 section:'section|section_id|slice|slice_id|切片编号|切片|组织片',
 sub:'field|field_id|replicate|rep|repeat|roi|well|site|视野|视野编号|技术重复|孔位',
 batch:'batch|batch_id|run|批次|实验批次'
};
export function infer(t){
 const out=Object.fromEntries(Object.entries(names).map(([k,v])=>[k,matchColumn(t,v)]));
 const nums=t.headers.map((_,i)=>i).filter(i=>i!==out.id&&i!==out.g&&i!==out.section&&i!==out.sub&&i!==out.batch&&i!==out.x&&
  !/^(?:n|sd|sem|stderr|error|p[ -]?value|std|标准差|标准误|样本数)$/i.test(t.headers[i])&&t.rows.some(r=>numeric(r[i]))&&t.rows.every(r=>!r[i]||numeric(r[i])));
 out.mode=out.g<0&&out.x<0&&nums.length>=2&&out.y<0?'wide':'long';
 out.cols=nums;
 if(out.y<0)out.y=nums[0]??-1;return out
}
export const summaryHeader=['Group','X','n','Mean','SD','Median','Q1','Q3','Min','Max','Source rows'];
export const unitsHeader=['Group','Unit ID','X','Value','Measurements','Source rows'];
export function analyze(t,c){
 const wide=c.mode==='wide',paired=c.kind==='paired',fit=c.kind==='scatter',series=c.kind==='line'||fit||c.kind==='auto'&&!wide&&c.x>=0;
 let data=[],skipped=0;
 const partial=paired&&c.forPrism,blanks=new Map,requested=new Set;
 const blank=(id,g,line)=>{
  const k=key(id,g);requireThat(!blanks.has(k),'同一配对条件多次留空，请核对第 '+line+' 行。');
  blanks.set(k,{id,g,line});skipped++
 };
 const warns=[...(t.notes||[])],add=(id,g,x,y,i)=>data.push({id,g,x,y:number(y,'第 '+t.lines[i]+' 行，'+g+' 的数值'),line:t.lines[i]});
 const hasId=c.id>=0;
 requireThat(hasId||c.byRow,'请指定独立单位编号列；没有编号且确认每条记录独立时，勾选逐行计数。');
 requireThat(!paired||hasId,'配对图必须指定可核对的配对编号。');
 if(wide){
  requireThat(!series,'横坐标曲线和相关图请使用长表。');
  requireThat(c.cols.length&&c.cols.every(i=>i>=0&&i!==c.id),'请选择数值列并排除编号列。');
  requireThat(!hasId||paired||c.cols.length===1,'多列独立组请设为逐值独立。若同一编号跨列对应，请选择配对连线。');
 }else{
  requireThat(c.y>=0,'请指定数值列。');
  requireThat(!series||c.x>=0,'曲线或相关散点需要数值型横坐标。');
  requireThat(series||!(c.x>=0),'已指定数值横坐标。请选择曲线或相关图，或确认不按时间或剂量区分后，将横轴数值改为“无时间或剂量”。');
  requireThat(!paired||c.g>=0,'配对连线需要条件列。');
  const fields=[c.id,c.g,c.y,series?c.x:-1].filter(i=>i>=0);
  requireThat(unique(fields).length===fields.length,'编号、组别、数值和横坐标需要映射到不同列。');
 }
 const valueNames=wide?c.cols.map(i=>t.headers[i]):[t.headers[c.y]];
 const aggregate=/^(?:mean|average|sd|sem|stderr|std|avg|标准差|标准误|均值|平均值|均数)(?:$|[\s(（_±+./-])/i;
 requireThat(!valueNames.some(k=>aggregate.test(k)),'选中了汇总值或误差列。请提供独立实验单位的原始值，勿把汇总表当个体数据。');
 t.rows.forEach((r,i)=>{
  const line=t.lines[i],id=hasId?required(r[c.id],'第 '+line+' 行的独立单位编号'):'row-'+line;
  if(wide){
   for(const j of c.cols){
    if(r[j]===''){if(partial)blank(id,t.headers[j],line);else skipped++;continue}
    add(hasId?id:'c'+(j+1)+'-'+id,t.headers[j],null,r[j],i)
   }
  }else{
   const g=c.g>=0?required(r[c.g],'第 '+line+' 行的组别'):'All';
   if(partial&&r[c.y]==='')blank(id,g,line);
   else add(id,g,series?number(r[c.x],'第 '+line+' 行的横坐标'):null,r[c.y],i);
   requested.add(g)
  }
 });
 requireThat(data.length,'所选列没有数值。');
 const observedGroups=new Set(data.map(r=>r.g)),groups=wide?c.cols.map(j=>t.headers[j]):[...requested];
 requireThat(groups.every(g=>observedGroups.has(g)),'至少一组没有数值。请核对选列。');
 if(skipped)warns.push('各列中有 '+skipped+' 个空格未作数值使用，未以零填补。');
 if(!hasId)warns.push('按使用者确认逐值独立计数，没有原始单位编号可复核。');
 if(!paired&&hasId){
  const cross=[...groupBy(data,r=>r.id)].find(([,list])=>unique(list.map(r=>r.g)).length>1);
  requireThat(!cross,'独立单位 '+cross?.[0]+' 出现在多个组。请核对编号，或改用配对图。')
 }
 if(c.kind==='auto'&&series)warns.push('检测到数值横坐标，按有序序列作图。若 X 是独立测量，请改选相关散点。');
 const repeat=groupBy(data,r=>key(r.g,r.id,r.x)),multi=[...repeat.values()].filter(a=>a.length>1);
 requireThat(!multi.length||['mean','median'].includes(c.combine),'发现 '+multi.length+' 组重复测量（如源行 '+multi[0]?.slice(0,6).map(e=>e.line).join('、')+'）。核对后选择单位内均值或中位数。');
 const units=[...repeat.values()].map(a=>{
  const row=a[0],ys=a.map(r=>r.y),y=ys.length===1?row.y:c.combine==='median'?quantile(ys,.5):mean(ys);
  requireThat(Number.isFinite(y),'单位内汇总值超出范围。');
  return {...row,y,n:a.length,lines:a.map(r=>r.line)}
 });
 if(multi.length)warns.push(multi.length+' 组重复按独立单位、组别和横坐标取'+(c.combine==='median'?'中位数':'均值')+'。原始数值保留在源表。');
 const byID=groupBy(units,r=>r.id);
 if(partial){
  const observed=new Set(units.map(r=>key(r.id,r.g)));
  for(const [k,p] of blanks){
   requireThat(!observed.has(k),'同一编号的同一条件既有值又有空格，请核对第 '+p.line+' 行。');
   if(!byID.has(p.id))byID.set(p.id,[])
  }
 }
 if(paired){
  requireThat(groups.length>=2,'配对图至少需要两个条件。');
  const incomplete=[...byID].filter(([,a])=>a.length!==groups.length);
  if(partial&&incomplete.length)warns.push('配对不全的 '+incomplete.length+' 个编号已保留，缺项留空并在对应表中列明。作配对分析前请复核。');
  requireThat(partial||!incomplete.length,'配对关系不完整，'+incomplete.length+' 个编号缺条件，如 '+incomplete.slice(0,4).map(r=>r[0]).join('、')+'。请检查后重试。')
 }
 const ordered=[...groups];if(c.reverse)ordered.reverse();
 const groupMap=groupBy(units,r=>r.g);
 const stats=ordered.flatMap(g=>[...groupBy(groupMap.get(g),r=>r.x)].sort((a,b)=>a[0]-b[0]).map(([x,values])=>{
  const vals=values.map(v=>v.y),sorted=[...vals].sort((a,b)=>a-b);
  const m=mean(vals),s=sd(vals),q1=quantile(sorted,.25),q3=quantile(sorted,.75),fence=1.5*(q3-q1);
  requireThat(Number.isFinite(m)&&(s==null||Number.isFinite(s)),'数值范围过大，请先更换单位。');
  return {g,x,n:vals.length,mean:m,sd:s,median:quantile(sorted,.5),q1,q3,min:sorted[0],max:sorted.at(-1),
   low:sorted.find(y=>y>=q1-fence),high:sorted.findLast(y=>y<=q3+fence),values}
 }));
 const minN=stats.reduce((m,s)=>Math.min(m,s.n),Infinity);
 const kind=c.kind==='auto'?(series?'line':minN>=8?'box':minN>=3?'bar':'dots'):c.kind;
 if(kind==='box')requireThat(minN>=5,'本工具在每组至少 5 个独立单位时绘制箱线。小样本请选择原始点图。');
 if(kind==='bar'&&minN<2)warns.push('n = 1 的组无样本标准差，图中只保留单点。');
 if(kind==='line'){
  requireThat(unique(stats.map(s=>s.x)).length>1,'曲线需要至少两个横坐标值。');
  if([...groupBy(units,r=>r.id)].some(([,q])=>q.length>1))warns.push('同一编号有多次观测，n 按各时间或剂量分别计算。连线为各点均值。');
 }
 if(fit&&[...byID.values()].some(a=>a.length>1))warns.push('包含同一单位的多次观测，仅展示散点，不作独立样本相关推断。');
 const summary=stats.map(s=>[s.g,s.x??'',s.n,s.mean,s.sd??'',s.median,s.q1,s.q3,s.min,s.max,s.values.flatMap(r=>r.lines).join('|')]);
 const processed=units.map(r=>[r.g,r.id,r.x??'',r.y,r.n,r.lines.join('|')]);
 const xs=series?unique(stats.map(s=>s.x)).sort((a,b)=>a-b):[];
 return {groups:ordered,stats,units,byID,blanks,kind,series,xs,rawN:data.length,distinct:byID.size,processed,summary,warns,
  labels:{y:wide?'Value':t.headers[c.y],x:series?t.headers[c.x]:''},config:c}
}
export function prism(a){
 const {groups,units,kind,byID,xs}=a;
 if(kind==='paired'){
  requireThat(byID.size*groups.length<=1400000&&groups.length<512,'配对表过大，请按条件拆分。');
  return [['Pair ID',...groups],...[...byID].map(([id,r])=>{
   const m=new Map(r.map(v=>[v.g,v.y]));return [id,...groups.map(g=>m.get(g)??'')]
  })]
 }
 if(a.series){
  const grouped=groupBy(units,r=>r.g);
  const ids=groups.flatMap(g=>unique(grouped.get(g).map(r=>r.id)).map(id=>[g,id]));
  requireThat(ids.length<=500&&ids.length*xs.length<=600000,'XY 转换将生成过多列或空格。请按组拆分或使用带编号长表。');
  const index=new Map(units.map(r=>[key(r.g,r.x,r.id),r.y]));
  return [[a.labels.x,...ids.map(([g,id])=>g+' · '+id)],...xs.map(x=>[x,...ids.map(([g,id])=>index.get(key(g,x,id))??'')])]
 }
 const byGroup=groupBy(units,r=>r.g);
 const buckets=groups.map(g=>byGroup.get(g).map(r=>r.y));
 const n=Math.max(...buckets.map(v=>v.length));
 requireThat(n*groups.length<=1400000,'表格过大，请按组导出。');
 return [groups,...Array.from({length:n},(_,i)=>buckets.map(b=>b[i]??''))]
}
export function audit(t,c){
 const problems=[],groups=new Map,records=[],seen=new Map,observed=new Map,units=new Map,batches=new Map;
 const issue=(where,what,why)=>problems.push([where,what,why]);
 requireThat(c.id>=0&&c.g>=0&&c.y>=0,'请选择编号、组别与数值列。');
 const cols=[c.id,c.g,c.y,c.x,c.section,c.sub,c.batch].filter(i=>i>=0);
 requireThat(unique(cols).length===cols.length,'每个字段需要对应不同的列。');
 const ensure=(g)=>{if(!groups.has(g))groups.set(g,{rows:0,valid:0,ids:new Set,ok:new Set});return groups.get(g)};
 for(let i=0;i<t.rows.length;i++){
  const r=t.rows[i],line=t.lines[i],id=r[c.id],g=r[c.g],value=r[c.y],x=r[c.x]||'',section=r[c.section]||'',sub=r[c.sub]||'',batch=r[c.batch]||'';
  const gr=ensure(g||'（缺失）');gr.rows++;
  if(!id)issue(line,'缺编号','无法识别独立单位');
  if(!g)issue(line,'缺组别','需要对照原始分组');
  if(!numeric(value))issue(line,'缺失或非数值',value||'空白');
  if(c.x>=0&&!x)issue(line,'时间或条件缺失','核对有序观测');
  if(c.section>=0&&!section)issue(line,'缺切片编号','同一动物不同切片可能复用视野号');
  if(c.sub>=0&&!sub)issue(line,'缺子样本编号','核对视野或孔位');
  if(c.batch>=0&&!batch)issue(line,'缺批次','无法核查平衡');
  if(id){gr.ids.add(id);if(numeric(value)){gr.valid++;gr.ok.add(id)}}
  if(batch&&g){if(!batches.has(batch))batches.set(batch,new Set);batches.get(batch).add(g)}
  if(!id||!g)continue;
  if(!observed.has(id))observed.set(id,new Set);observed.get(id).add(g);
  const k=key(id,g,x,section,sub);
  if(seen.has(k))issue(line,'测量键重复','首见于行 '+seen.get(k)+'，核对技术重复与重复粘贴');
  else seen.set(k,line);
  const u=key(id,g,x);
  if(!units.has(u))units.set(u,{id,g,x,vals:[],lines:[]});
  const v=units.get(u);v.lines.push(line);if(numeric(value))v.vals.push(Number(value))
 }
 for(const [id,set] of observed){
  if(set.size>1&&!c.pair)issue(id,'跨组编号',Array.from(set).join(' / '));
  if(c.pair&&set.size!==groups.size)issue(id,'配对不全','出现于 '+Array.from(set).join(' / '))
 }
 if(batches.size>1&&groups.size>1&&[...batches.values()].every(g=>g.size===1))issue('全部','批次与处理重合','无批次包含多个组，需复查设计。');
 for(const v of units.values())records.push([v.id,v.g,v.x,v.lines.length,v.vals.length,v.vals.length?mean(v.vals):'',v.lines.join('|')]);
 const nested=[...units.values()].filter(v=>v.lines.length>1).length;
 return {problems,records,nested,measures:seen.size,totals:[...groups].map(([g,v])=>[g,v.rows,v.ids.size,v.valid,v.ok.size]),distinct:observed.size}
}

function address(n){
 let k='';
 for(;n;n=Math.floor((n-1)/26))k=String.fromCharCode(65+(n-1)%26)+k;
 return k
}
export function prismMap(a){
 const {units,groups,byID,blanks,xs,series,kind}=a;
 const source=[['输出位置','组别或条件','独立编号','X','值','原始行','状态']];
 const push=(row,col,v,g,id,x)=>{
  const absent=blanks?.get(key(id,g));
  source.push([address(col)+row,g,id,x??'',v?.y??'',v?v.lines.join('|'):absent?.line??'',v?(v.n>1?'单位内汇总':'实测'):(absent?'原值留空':'缺少配对条件')])
 };
 if(kind==='paired'){
  let row=2;
  for(const [id,values] of byID){
   const lookup=new Map(values.map(v=>[v.g,v]));
   groups.forEach((g,i)=>push(row,2+i,lookup.get(g),g,id));row++
  }
 }else{
  const rows=new Map(xs.map((x,i)=>[x,i+2]));let col=series?2:1;
  const bins=groupBy(units,v=>v.g);
  for(const g of groups){
   const a=bins.get(g);
   if(series){
    for(const [id,points] of groupBy(a,v=>v.id)){
     for(const v of points)push(rows.get(v.x),col,v,g,id,v.x);
     col++
    }
   }else{a.forEach((v,i)=>push(i+2,col,v,g,v.id));col++}
  }
 }
 return source
}

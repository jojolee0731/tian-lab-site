import {records,csv,readFile,makeTable,trim,required,requireThat,groupBy,unique,isoDate,key} from './tables.mjs?v=2';
import {box,node,action,notice,field,fileLabel,hint,table,report,form,values,formShell,fillExample,metric,importBox,printNote} from './ui.mjs?v=2';
export const today=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
function list(arr,alt='暂无'){return arr.length?arr.map((s,i)=>(i+1)+'. '+s):[alt]}
const trackers={
 evidence:{
  title:'论点与证据',unit:'证据',tip:'同一论点用相同文字。每条意见按支持、反驳、阴性或待验证分别记录，保留文献位置与源数据线索。',
  keys:['核心论点','证据性质','来源类型','图号或原文位置','比较与样本单位','观察结果','替代解释','还需验证'],
  choices:{1:['支持','反驳','阴性','待验证'],2:['本组数据','直接文献','间接线索','假设']},
  samples:[['读数随时间增加','支持','本组数据','示例图 1a','组 A 与基线，独立批次','前两次读数升高','批次差异','检查同批对照'],['读数随时间增加','阴性','本组数据','示例图 1b','组 B 与基线，独立批次','末次未见升高','基线不一致','复查原表'],['处理与变化相关','待验证','假设','','','','时间混杂','核对匹配条件']],
  analyze(rows,out,api){
   const gs=groupBy(rows,r=>r[0]),summary=[['论点','直接支持','间接线索','反驳','阴性','待验证','需复核']];
   const todo=[['序号','核心论点','缺失或需确认的依据']];
   for(const [g,a] of gs){
    const direct=a.filter(r=>r[1]==='支持'&&['直接文献','本组数据'].includes(r[2])&&r[3]&&r[4]&&r[5]);
    const count=x=>a.filter(r=>r[1]===x).length,flags=[];
    if(!direct.length)flags.push('缺完整直接支持');
    if(count('反驳')||count('阴性'))flags.push('有相反或阴性记录');
    if(!a.some(r=>r[6]))flags.push('待补替代解释');
    summary.push([g,direct.length,a.filter(r=>r[2]==='间接线索').length,count('反驳'),count('阴性'),count('待验证'),flags.join(' / ')||'人工判断适用范围'])
   }
   rows.forEach((r,i)=>{
    const gap=[3,4,5].filter(k=>!r[k]).map(k=>this.keys[k]);
    if(r[2]==='假设'&&r[1]==='支持')gap.push('假设不可单列为支持证据');
    if(gap.length)todo.push([i+1,r[0],gap.join(' / ')])
   });
   report(out,api,'证据分布 · 按记录计数，不等同于独立研究数',summary,'evidence-summary');
   report(out,api,'需要补全的来源',todo,'evidence-gaps')
  }
 },
 review:{
  title:'投稿与返修',unit:'意见',tip:'逐条登记审稿或编辑意见。相同审稿人和编号用同一个标识，例如 R2.3。把逗号分隔的附件名放入同一格。',
  keys:['意见编号','意见原文','处理状态','回复要点','版本及页行','涉及附件','已备附件','负责人','作者确认'],
  choices:{2:['待处理','已修改','说明理由未修改','待作者确认'],8:['待确认','已确认']},
  samples:[['R1.1','补充原始定量表','已修改','已列出独立单位数','v2 p.5 L93','Table S1.csv','Table S1.csv','成员 A','已确认'],['R2.1','请核对样本数','待作者确认','','','Fig2.svg, Table S2.csv','Fig2.svg','成员 B','待确认']],
  analyze(rows,out,api){
   const ids=groupBy(rows,r=>r[0]),missing=[['编号','负责人','待办事项','缺附件']],lines=[];
   for(const r of rows){
    const issues=[];
    if(ids.get(r[0]).length>1)issues.push('编号重复');
    if(!r[1])issues.push('缺意见原文');if(!r[3])issues.push('未回复');
    if(r[2]==='已修改'&&!r[4])issues.push('修改位置缺失');
    if(r[2]==='说明理由未修改'&&!r[3])issues.push('补充理由');
    if(!r[7])issues.push('未分配负责人');
    if(!['已修改','说明理由未修改'].includes(r[2]))issues.push(r[2]);
    if(r[8]!=='已确认')issues.push('缺作者确认');
    const split=s=>s.split(/[,，;；\n]/).map(trim).filter(Boolean);
    const diff=split(r[5]).filter(x=>!split(r[6]).includes(x));
    if(issues.length||diff.length)missing.push([r[0],r[7],issues.join(' / '),diff.join(' / ')]);
    lines.push(r[0]+'　'+(r[1]||'原文未填'),'回复　'+(r[3]||'待补'),'处理　'+r[2]+'　'+r[4],'附件　'+(r[5]||'未列出'),'')
   }
   out.append(metric(['总意见',rows.length],['尚需处理',missing.length-1],['表内字段齐全',rows.length-missing.length+1]),hint('附件核对基于填写的文件名。请在投稿系统逐一确认实际上传版本。'));
   report(out,api,'逐项核对',missing,'review-actions');printNote(out,api,'逐条回复草稿',lines,'response')
  }
 },
 weekly:{
  title:'组会与待决问题',unit:'进展',tip:'一项进展对应一个问题和下一步。保存进度表后，可将 CSV 交给导师汇总。导师回传的表格也可导回本页。这里不会自动发送。',
  keys:['课题','关键发现','证据位置','尚待解决','可选方案','需要导师决定','下一步','负责人','截止日期','会议决定'],
  dates:[8],samples:[['示例课题','不同批次的方向不一致','图 1，源表第 3–8 行','需确认批次定义','按批次拆分或复核原分组','是否优先核实批次','核对原始编号','成员 A',today(),'']],
  analyze(rows,out,api){
   const pending=rows.filter(r=>r[5]&&!r[9]),next=[['课题','下一步','负责人','截止日期','需核对']];
   for(const r of rows){
    const f=[];if(!r[1])f.push('缺关键发现');if(!r[2])f.push('缺依据');if(!r[6])f.push('缺动作');if(!r[7])f.push('缺负责人');
    if(!r[8])f.push('缺日期');else if(r[8]<today())f.push('已到期，请核对进度');
    next.push([r[0],r[6],r[7],r[8],f.join(' / ')])
   }
   out.append(metric(['进展',rows.length],['待导师决定',pending.length],['已有决定',rows.filter(r=>r[9]).length]));
   printNote(out,api,'组会摘要　'+today(),['待决定',...list(pending.map(r=>r[0]+' ｜ '+r[5]+'　选项　'+(r[4]||'待补'))),'','关键证据',...list(rows.map(r=>r[0]+' ｜ '+(r[1]||'待补')+'　'+r[2]+'　'+r[3])),'','会议决定与下一步',...list(rows.map(r=>(r[9]||'待确认')+' ｜ '+r[6]+'　'+(r[7]||'待分工')+'　'+r[8]))],'meeting');
   report(out,api,'行动清单',next,'next-steps')
  }
 },
 handoff:{
  title:'学位进度与交接',unit:'里程碑',tip:'按当年的正式培养要求填写里程碑。一项成果分开记录移交、接收、复现，不以文件存在代替接收确认。',
  keys:['章节或里程碑','类型','计划日期','完成日期','图号或证据','原始数据位置','代码或版本','交接人','接收人','交接状态','复现记录'],
  dates:[2,3],choices:{1:['论文图表','计算分析','开题','中期','答辩','其他'],9:['待移交','已移交','已接收','已复现','无需交接']},
  samples:[['开题报告','开题',today(),today(),'评审纪要','','','','','无需交接',''],['第二章','计算分析',today(),'','图 2a','原始数据目录 A','脚本 v1','成员 A','成员 B','已接收','']],
  analyze(rows,out,api){
   const results=[['里程碑','计划','进度','交接状态','缺口或下一步']];
   for(const r of [...rows].sort((a,b)=>(a[2]||'9999').localeCompare(b[2]||'9999'))){
    const task=['论文图表','计算分析'].includes(r[1]),actions=[];
    if(!r[2])actions.push('补计划日期');
    if(!r[4])actions.push('补证明或图号');
    if(task&&!r[5])actions.push('补原始数据位置');
    if(r[1]==='计算分析'&&!r[6])actions.push('补版本信息');
    if(task&&r[9]==='无需交接')actions.push('复核豁免依据');
    if(r[9]!=='无需交接'){
     if(!r[7]||!r[8])actions.push('补交接双方');
     if(r[9]==='已移交')actions.push('待接收确认');
     if(r[9]==='已接收'&&task)actions.push('待复现');
     if(r[9]==='已复现'&&!r[10])actions.push('补复现记录');
     if(r[9]==='待移交')actions.push('尚未移交')
    }
    results.push([r[0],r[2],r[3]?(r[3]>today()?'完成日期在未来':'已登记完成'):r[2]&&r[2]<today()?'已逾期':'进行中',r[9],actions.join(' / ')])
   }
   out.append(metric(['里程碑',rows.length],['已登记完成',rows.filter(r=>r[3]&&r[3]<=today()).length],['有复现记录',rows.filter(r=>r[9]==='已复现'&&r[10]).length]));
   report(out,api,'里程碑与交接清单',results,'handoff-status')
  }
 }
};
export function recordPage(parent,api,id){
 const task=trackers[id],s=formShell(parent,api),formGrid=box('tl-grid'),area=box('tl-editor'),history=box('tl-history'),msg=box('tl-feedback');
 const rows=[],fields=task.keys.map((label,k)=>[String(k),label,task.choices?.[k]||(task.dates?.includes(k)?'date':/原文|解释|结果|方案|发现|回复要点|质控|复现记录/.test(label)?'area':'text')]);
 const controls=form(formGrid,fields);let edit=-1;
 const blank=fields.map(f=>Array.isArray(f[2])?f[2][0]:'');
 function reset(){edit=-1;fillExample(controls,blank);add.textContent='加入'+task.unit;msg.replaceChildren()}
 function current(){return Object.values(values(controls))}
 function changed(){return current().some((v,i)=>v!==(edit<0?blank:rows[edit])[i])}
 function validate(r){
  required(r[0],task.keys[0]);
  for(const k of task.dates||[])requireThat(!r[k]||isoDate(r[k]),task.keys[k]+' 请使用 YYYY-MM-DD。');
  for(const [k,opts] of Object.entries(task.choices||{}))requireThat(opts.includes(r[k]),task.keys[k]+' 需要填写 '+opts.join('、'))
 }
 function show(){
  history.replaceChildren(node('h3','','当前记录 · '+rows.length));
  rows.forEach((r,i)=>{
   const editBtn=action('编辑',()=>{if(changed()&&!confirm('放弃未加入的修改？'))return;edit=i;fillExample(controls,r);add.textContent='保存第 '+(i+1)+' 条';formGrid.scrollIntoView({block:'center'})});
   const del=action('移除',()=>{if(!confirm('从当前清单移除第 '+(i+1)+' 条记录？'))return;rows.splice(i,1);if(edit===i)reset();else if(edit>i)edit--;s.invalidate();show()});
   history.append(box('tl-row',node('span','',(i+1)+'. '+r[0]+'　'+r[1].slice(0,60)),box('tl-actions',editBtn,del)))
  });
  if(rows.length)history.append(api.download('保存可回读的进度表',id+'-records.csv',()=>csv([task.keys,...rows]),'text/csv;charset=utf-8'))
 }
 function put(){
  const r=current();validate(r);
  if(edit===-1)rows.push(r);else rows[edit]=r;
  reset();show()
 }
 const add=action('',()=>{try{put();s.invalidate()}catch(e){msg.replaceChildren(notice(e.message))}});
 const controlsBar=box('tl-actions',add,action('清空输入',reset));
 area.append(formGrid,controlsBar,msg);
 const batch=node('details','tl-sub',node('summary','','导入已有进度表或下载模板'));
 s.head.append(hint(task.tip),area,history,batch);
 const imp=importBox(batch,api,{example:csv([task.keys,...task.samples],false),onChange:s.invalidate});
 const load=action('用导入表替换当前清单',()=>{
  try{
   const t=imp.get();requireThat(t.rows.length<=300,'每次最多导入 300 条记录。');
   const cols=task.keys.map(k=>{const i=t.headers.indexOf(k);requireThat(i>=0,'缺少列「'+k+'」');return i});
   const mapped=t.rows.map(row=>cols.map(i=>row[i]));mapped.forEach(validate);
   if((rows.length||changed())&&!confirm('现有记录将被所选表格替换。已保存需要的记录吗？'))return;
   rows.splice(0,rows.length,...mapped);api.demo=t.demo;reset();show();batch.open=false;s.invalidate()
  }catch(e){s.feedback.replaceChildren(notice(e.message))}
 });batch.append(load);
 const go=s.run('生成'+task.title+'清单',out=>{
  if(changed()||edit>=0)put();
  requireThat(rows.length,'先填写记录，或运行示例。');
  task.analyze(rows,out,api);report(out,api,'完整记录 · 可重新导入',[task.keys,...rows],id+'-records',10)
 });
 s.bar.append(action('运行示例',()=>{
  if((rows.length||changed())&&!confirm('将使用模拟数据替换当前清单。请确认已有记录已保存。'))return;
  api.demo=true;rows.splice(0,rows.length,...task.samples);reset();show();go.click()
 }),action('清空清单',()=>{if(!confirm('清空当前工具的记录和输入？'))return;rows.length=0;api.demo=false;imp.clear();reset();show();s.invalidate()}));
 reset();show()
}

export function meetingBundle(tables){
 const schema=trackers.weekly.keys,items=[],keys=new Map,dups=[];
 requireThat(tables.length>0&&tables.length<=35,'请选择 1–35 份周报进度表。');
 for(const [i,table] of tables.entries()){
  const source=(i+1)+' · '+(table.origin||'进度表');
  const cols=schema.map(name=>{
   const j=table.headers.indexOf(name);
   requireThat(j!==-1,source+' 缺少“'+name+'”列。请使用组会工具导出的完整进度表。');
   return j
  });
  requireThat(table.rows.length<=300,source+' 超过 300 行，请按学生或汇报周拆分。');
  for(const [n,row] of table.rows.entries()){
   const r=cols.map(j=>row[j]),location=source+' 第 '+table.lines[n]+' 行';
   required(r[0],location+' 的课题名称');
   requireThat(!r[8]||isoDate(r[8]),location+' 截止日期请使用 YYYY-MM-DD。');
   const k=key(...r);
   if(keys.has(k))dups.push([location,keys.get(k),r[0]]);else keys.set(k,location);
   items.push({i,r,source,line:table.lines[n],location})
  }
 }
 return {items,dups,schema}
}
export function mentorPage(parent,api){
 requireThat(api.admin,'导师汇总视图限管理员使用。');
 const s=formShell(parent,api),files=fileLabel('选择多份进度表','.csv,.xlsx,.tsv',true),state=hint('尚未选择文件');
 const note='请选取成员主动交来的“组会与待决问题”完整进度表。每个文件使用一个工作表。汇总与批注只在当前页面内处理，不会自动查看成员草稿或发送资料。';
 s.head.append(hint(note),box('tl-actions',files.label,state));
 files.el.onchange=()=>{api.demo=false;state.textContent='已选 '+files.el.files.length+' 份进度表'};
 const go=s.run('汇总成员周报',async(out,fresh)=>{
  const tables=[];
  if(api.demo){
   for(const [j,g] of ['示例课题甲','示例课题乙'].entries()){
    const t=makeTable([trackers.weekly.keys,[g,'不同时间点读数不同','图 '+(j+1),'需要复核数据','先复核分组','确定复核顺序','核对原始表','成员 '+(j+1),today(),j?'已安排复核':'']]);t.origin='示例 '+(j+1);tables.push(t)
   }
  }else{
   const selected=[...files.el.files];
   requireThat(selected.length<=35&&selected.reduce((n,f)=>n+f.size,0)<=48*1024*1024,'单次最多 35 个文件，合计 48 MB。');
   for(const file of selected){
    if(!fresh())return;
    const src=await readFile(file);if(!fresh())return;
    requireThat(src.names.length===1,file.name+' 有多个工作表。请仅保留本次周报页，或使用导出的 CSV。');
    const t=src.read(0);t.origin=file.name;tables.push(t)
   }
  }
  const {items,dups,schema}=meetingBundle(tables);
  const pending=items.filter(x=>x.r[5]&&!x.r[9]),late=items.filter(x=>x.r[8]&&x.r[8]<today());
  out.append(metric(['收到的文件',tables.length],['课题名称',unique(items.map(x=>x.r[0])).length],['待决定',pending.length],['截止日已过，待核对',late.length]));
  if(dups.length)report(out,api,'内容相同的行 · 已保留，请核对版本',[['当前行','首次出现','课题'],...dups],'duplicate-weekly');
  const pendingTable=[['课题','问题','选项','依据','负责人','源文件','源行'],...pending.map(({r,source,line})=>[r[0],r[5],r[4],r[2],r[7],source,line])];
  report(out,api,'待导师决定',pendingTable,'mentor-pending');
  printNote(out,api,'组会议程　'+today(),['需要决定',...list(pending.map(({r})=>r[0]+'　'+r[5]+'　方案　'+(r[4]||'待补')+'　'+r[7])),'','核对进度',...list(late.map(({r})=>r[0]+'　'+r[6]+'　'+r[7]+'　'+r[8]))],'agenda');
  report(out,api,'进展与行动项 · 按截止日期',[['课题','关键发现','证据','下一步','负责人','截止','已记录决定','源文件','源行'],...[...items].sort((a,b)=>(a.r[8]||'9999').localeCompare(b.r[8]||'9999')).map(({r,source,line})=>[r[0],r[1],r[2],r[6],r[7],r[8],r[9],source,line])],'mentor-actions');
  out.append(node('h3','','逐份记录决定与回传'),hint('展开来源填写本次决定。上方为收到时的摘要，下方每次只导出一份含批注的进度表。分享前请核对接收人。'));
  const bins=groupBy(items,x=>x.i);
  for(const [i,entries] of bins){
   const part=node('details','tl-sub',node('summary','',entries[0].source+' · '+entries.length+' 项'));
   const updated=entries.map(x=>[...x.r]);
   let rendered=false;
   part.addEventListener('toggle',()=>{
    if(!part.open||rendered)return;rendered=true;
    entries.forEach(({r,line},n)=>{
     const el=node('textarea');el.rows=2;el.value=r[9];el.placeholder='可填写本次决定';
     el.oninput=()=>{updated[n][9]=trim(el.value)};
     part.append(field('第 '+line+' 行　'+r[0]+' · '+(r[7]||'未分工')+'　'+(r[5]||r[6]),el))
    });
    part.append(api.download('下载本份反馈表','weekly-feedback-'+(i+1)+'.csv',()=>csv([schema,...updated]),'text/csv;charset=utf-8'))
   });
   out.append(part)
  }
 });
 s.bar.append(action('查看汇总示例',()=>{files.el.value='';state.textContent='模拟汇总 · 两份文件';api.demo=true;go.click()}),
 action('清空汇总',()=>{files.el.value='';state.textContent='尚未选择文件';api.demo=false;s.invalidate()}))
}

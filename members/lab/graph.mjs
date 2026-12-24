import {readPlotObject,csv,fmt,zipFiles,requireThat,unique,trim,regression,groupBy} from './tables.mjs?v=2';
import {infer,kinds,analyze,summaryHeader,unitsHeader,audit,prism,prismMap} from './quant.mjs?v=2';
import {box,node,hint,notice,action,select,input,field,fileLabel,fillExample,table,report,metric,formShell,form,values,importBox} from './ui.mjs?v=2';
import {drawPlot,checkPlot,svgString,pngOf} from './plots.mjs?v=2';
const experiments={
 group:'ID,Group,Value\n'+[['Vehicle',[4.7,5.8,6.1,5.5,4.9,6.4]],['Low',[6.2,6.6,7.3,5.7,6.5,7.7]],['High',[8.2,6.7,8,7.5,9.4,7.8]]].flatMap(([g,a])=>a.map((v,i)=>g[0]+(i+1)+','+g+','+v)).join('\n'),
 paired:'ID,Before,After\nA01,6.1,5.3\nA02,6.5,6.7\nA03,8.1,5.4\nA04,7.2,6.0\nA05,5.9,4.8\nA06,7.5,5.9',
 box:'G1,G2,G3\n6,11,12\n5,8,16\n10,9,15\n8,15,10\n5,12,11\n7,9,11\n9,12,13\n6,8,9\n5,11,14\n8,10,12\n11,9,15\n6,11,13',
 line:'ID,Group,Time,Value\n'+['Vehicle','Test'].flatMap((g,j)=>[0,1,2,4,8].flatMap((t,k)=>[0,1,2,3,4].map(i=>[g[0]+i,g,t,+(3+Math.sin(i*7.8+k)*.43+(j?1.7:.48)*Math.log(1+t)).toFixed(3)].join(',')))).join('\n'),
 scatter:'ID,Group,X,Value\n'+Array.from({length:24},(_,i)=>['S'+(i+1),i%2?'Group A':'Group B',i+1,Number((Math.sin(i*5.47)*1.8+.23*i+3+i%2).toFixed(3))].join(',')).join('\n'),
 check:'ID,Group,Field,Batch,Value\nA01,Control,1,Mon,3.1\nA01,Control,2,Mon,3.7\nA02,Control,1,Mon,4.8\nA02,Control,1,Mon,4.8\nB01,Treated,1,Tue,5.1\nB02,Treated,1,Tue,\nA01,Treated,1,Tue,5.7'
};
const describe={bar:'Bars show the mean and whiskers show sample SD. Points are unit-level observations. A single observation has no SD.',dots:'Points denote individual units. Horizontal lines denote group means where n ≥ 2.',box:'Boxes show the median and interquartile range (linear quantiles). Whiskers extend to the most extreme observations within 1.5 × IQR. All unit values are overlaid.',paired:'Points with matching pair identifiers are connected. Conditions follow the displayed order.',line:'Lines connect observed group means at successive sampled values of X. Missing grid positions are not imputed.',scatter:'Each point is an observed X–Y pair.'};
export function plotResult(dst,api,a,o,source){
 const svg=drawPlot(a,{...o,demo:api.demo});
 const caption=(o.connectOwnGrid?'Lines join measured points on each spectrum’s own wavelength grid.'+(o.integrationBandNm?.every(x=>x!=null)?' The shaded interval marks '+o.integrationBandNm.join('–')+' nm.':'')+(o.normalized?' Each curve is divided by its positive maximum.':''):describe[a.kind])+(a.kind==='line'&&o.error!==false?' Error bars indicate sample SD for n ≥ 2.':'')+(a.kind==='line'&&o.trajectories?' Faint traces show individual observations.':'')+(a.kind==='scatter'&&o.fit?' Straight lines are descriptive least-squares fits where X varies.':'');
 const n=a.groups.map(g=>{
  const rows=a.stats.filter(s=>s.g===g);
  const ids=new Set(a.units.filter(v=>v.g===g).map(v=>v.id)).size;
  const ns=unique(rows.map(s=>s.n));
  return g+' · '+(a.kind==='line'?'每点 n = '+(ns.length===1?ns[0]:Math.min(...ns)+'–'+Math.max(...ns)):a.kind==='scatter'?ids+' 个编号':'n = '+rows[0].n)
 }).join('　');
 const fig=box('tl-figure',svg),bar=box('tl-actions'),note=hint(n);
 dst.append(box('tl-fighead',node('h3','',kinds[a.kind]),node('span','tl-tag',o.width+' mm · 600 dpi')),fig,note,bar);
 const warning=checkPlot(svg);
 if(warning){dst.append(notice(warning));return}
 const demo=!!api.demo,sourceFile=source.origin||'table',unit=o.unit||'independent unit';
 const metadata={version:1,example:demo,source:sourceFile,headers:source.headers,selected:a.config,chart:a.kind,style:o,unit,
  nByGroup:n,description:caption,tableNotes:source.notes||[],notes:unique([...a.warns,...(source.notes||[])]),statement:'Descriptive plot. No row-wise inference or automatic significance testing.',sourceLineColumn:'_source_row'};
 const info=[
  demo?'SIMULATED EXAMPLE / 模拟示例，不得作研究结果使用':'Source record / 作图记录',
  'Source: '+sourceFile,'Chart: '+a.kind,'Unit: '+unit,n,caption,
  'Within-unit rule: '+(a.config.combine||'no repeated cells')+'. SD uses n − 1.',
  'The rows.csv table contains normalized input values with spreadsheet-safe escaping. The JSON file preserves the parsed strings.',
  'Empty strings are never replaced with zeros. The original workbook is not embedded. Verify identities, conditions and statistical independence.',
  ...metadata.notes
 ].join('\n');
 const bytes=async()=>new Uint8Array(await (await pngOf(svg)).arrayBuffer());
 const project=async()=>zipFiles({
  'panel.svg':svgString(svg),'panel-600dpi.png':await bytes(),
  'rows.csv':csv([['_source_row',...source.headers],...source.rows.map((r,i)=>[source.lines[i],...r])]),
  'units.csv':csv([unitsHeader,...a.processed]),'summary.csv':csv([summaryHeader,...a.summary]),
  'plot.json':JSON.stringify({...metadata,rows:source.rows,sourceRows:source.lines},null,1),
  'legend.txt':info
 });
 bar.append(api.download('下载可编辑 SVG','panel.svg',()=>svgString(svg),'image/svg+xml;charset=utf-8'),
  api.download('PNG · 600 dpi','panel-600dpi.png',()=>pngOf(svg),'image/png'),
  api.download('整包下载 · 含源数据','source-data.zip',project,'application/zip',true,'primary'));
 dst.append(hint('图中仅含数据和功能标签。源数据包包括所选工作表全部列、编号对应、汇总、配色与图注草稿。分享前请检查隐私。'));
 const legend=node('details','tl-sub',node('summary','','查看图注草稿与作图记录'),node('pre','tl-note',info));
 dst.append(legend);
 if(a.kind==='scatter'){
  const rows=[['组别','点数','斜率','截距','Pearson r','R²']];
  for(const [g,v] of groupBy(a.units,r=>r.g)){
   if(unique(v.map(e=>e.x)).length<2){rows.push([g,v.length,'横坐标无变化','','','']);continue}
   const f=regression(v.map(e=>[e.x,e.y]));
   rows.push([g,v.length,f.slope,f.intercept,f.r??'未定义',f.r2??'未定义'])
  }
  report(dst,api,'描述性相关与直线拟合',rows,'descriptive-fit')
 }
}
export function quantPage(parent,api,mode){
 const qc=mode==='audit',graph=mode==='plot',s=formShell(parent,api),map=box('tl-map'),opts=box('tl-grid');
 const h=s.head,show=box('tl-actions tl-demos');
 let controls={},cols=[];
 const example=qc?experiments.check:experiments.group;
 const data=importBox(h,api,{example,onChange:remap,preview:3});
 if(graph){
  const recover=fileLabel('恢复作图记录','.zip,.json'),status=box('tl-restore-status');status.setAttribute('aria-live','polite');
  const section=box('tl-actions tl-replay',recover.label,hint('选择本工具导出的整包 ZIP 或 plot.json，恢复数据、图型与样式。'));
  h.append(section,status);
  let readVersion=0;
  recover.el.onchange=async()=>{
   const file=recover.el.files?.[0];if(!file)return;recover.el.value='';
   const ticket=++readVersion;status.replaceChildren(hint('正在读取作图记录…'));
   try{
    if(!await api.ensure())return;
    const project=await readPlotObject(file);
    if(!api.current()||ticket!==readVersion||!h.isConnected)return;
    const checked=analyze(project.table,project.config);
    requireThat(checked.kind===project.chart,'记录中的图型与当前数据不符，请从原表重建。');
    if(map.childElementCount&&!confirm('恢复作图记录会替换当前表格和设置。确认已经保存吗？')){status.replaceChildren();return}
    data.restore(project.table,project.source,project.demo);
    fillExample(controls,project.config);
    cols.forEach((c,i)=>c.checked=project.config.cols.includes(i));
    fillExample(custom,project.style);sync();
    status.replaceChildren(notice('已按记录恢复。请核对表头、实验单位和重复处理规则，确认后点击“生成论文图”。',false))
   }catch(e){if(api.current()&&ticket===readVersion)status.replaceChildren(notice('恢复失败。'+(/[\u4e00-\u9fff]/.test(e.message)?e.message:'请使用由论文制图工具导出的完整文件。')))}
  };
  h.addEventListener('input',e=>{if(e.target!==recover.el){readVersion++;status.replaceChildren()}});
  for(const t of ['click','drop'])h.addEventListener(t,e=>{if(e.target.closest('.tl-data,.tl-demos')){readVersion++;status.replaceChildren()}})
 }
 h.append(show,map);
 const custom=graph?form(opts,[
  ['unit','独立实验单位（实测数据必填）','text','','如 mouse 或独立培养批次'],['width','成图宽度',[['89','单栏 · 89 mm'],['120','中幅 · 120 mm'],['183','双栏 · 183 mm']]],
  ['yTitle','纵轴标题与单位','text','','例如 Signal (a.u.)'],['xTitle','横轴标题与单位','text','','例如 Time (h)'],
  ['palette','配色',[['study','蓝 · 朱红 · 青绿'],['neutral','中性灰 · 朱红 · 蓝'],['cool','青绿 · 紫 · 橙']]],
  ['ratio','画幅',[['standard','标准'],['short','短幅'],['square','接近方形']]],['letter','Panel 字母（可留空）','text','','A'],
  ['zero','纵轴包含零','check'],['error','曲线显示样本 SD','check',true],['trajectories','叠加各单位的观测轨迹','check',true],['fit','相关图叠加线性拟合','check',false]
 ]):{};
 const unitField=custom.unit?.parentElement;
 if(graph){unitField.remove();h.append(node('details','tl-sub tl-design',node('summary','','图面设置 · 轴标题、图宽、配色和图版字母'),opts))}
 if(!qc){
  show.append(hint('模拟示例'));
  for(const [k,title] of [['group','独立组'],...(graph?[['dots','原始点']]:[]),['box','分布'],['paired','配对'],['line','时间'],['scatter','相关']]){
   show.append(action(title,()=>{
    data.paste(k==='dots'?experiments.group:experiments[k],true);
    controls.kind.value=graph?(k==='group'?'bar':k):k==='paired'?'paired':['line','scatter'].includes(k)?'line':'dots';
    if(k==='paired')controls.id.value='0';
    if(graph){
     custom.unit.value='simulated unit';custom.yTitle.value='Signal (a.u.)';
     custom.xTitle.value=k==='line'?'Time (h)':k==='scatter'?'Concentration (μM)':'';
     custom.fit.checked=k==='scatter'
    }
    sync();go.click()
   },'tl-sample'))
  }
 }
 function remap(t){
  s.invalidate();map.replaceChildren();cols=[];controls={};
  if(graph){custom.unit.value='';custom.xTitle.value='';custom.yTitle.value='';custom.fit.checked=false}
  if(!t)return;
  const m=infer(t),grid=box('tl-grid'),options=t.headers.map((v,i)=>[i,v]);
  const pick=(id,title,none='不使用')=>[id,title,[[-1,none],...options],String(m[id])];
  const specs=qc?[pick('id','独立编号'),pick('g','组别'),pick('y','数值'),pick('x','时间或条件'),pick('section','切片编号（可选）'),pick('sub','视野或孔位'),pick('batch','批次'),['pair','同一编号允许跨条件配对','check']]:[
   ['mode','表格布局',[['long','长表 · 每行一条观测'],['wide','宽表 · 每列一个组或条件']],m.mode],
   ['kind',graph?'图型':'目标格式',graph?Object.entries(kinds):[['auto','自动选择'],['dots','分组列'],['paired','按编号配对'],['line','XY 序列']]],
   pick('id','独立单位或配对编号','无编号'),pick('g','组别或条件','只有一组'),pick('y','纵轴数值'),pick('x','横轴数值','无时间或剂量'),
   ['combine','同单位同条件的重复',[['stop','先暂停并核实'],['mean','单位内取均值'],['median','单位内取中位数']]],
   ['byRow','确认每个数值来自独立单位','check',!!t.demo&&m.id<0],
   ['reverse','反向排列组别','check',false]
  ];
  controls=form(grid,specs);
  if(graph)grid.insertBefore(unitField,controls.byRow.parentElement);
  map.append(node('h3','','核对表头与实验单位'),grid);
  if(!qc){
   const checks=box('tl-choices');
   for(const [i,name] of options){
    const c=input('checkbox');c.checked=m.cols.includes(i);
    checks.append(node('label','tl-simple',c,name));cols.push(c)
   }
   map.append(box('tl-wide',hint('勾选要比较的数值列，组序与原表相同。'),checks));
   for(const n of ['id','mode','kind'])controls[n].addEventListener('change',sync);
   sync()
  }
  if(graph){custom.yTitle.placeholder=m.mode==='long'&&m.y>=0?t.headers[m.y]:'Value';custom.xTitle.placeholder=m.x>=0?t.headers[m.x]:'可留空'}
 }
 function sync(){
  const c=values(controls),wide=c.mode==='wide';
  for(const n of ['g','x','y'])controls[n].parentElement.hidden=wide;
  map.querySelector('.tl-wide').hidden=!wide;
  controls.byRow.parentElement.hidden=c.id!=='-1';
  if(wide&&c.id!=='-1')cols[Number(c.id)].checked=false;
  for(const el of cols)el.disabled=wide&&cols.indexOf(el)===Number(c.id);
  if(graph){
   custom.fit.parentElement.hidden=c.kind!=='scatter';
   for(const n of ['error','trajectories'])custom[n].parentElement.hidden=!['auto','line'].includes(c.kind);
  }
 }
 const go=s.run(qc?'开始核对':graph?'生成论文图':'生成 Prism 导入表',(out)=>{
  const t=data.get(),v=values(controls);
  for(const k of ['id','g','x','y','section','sub','batch'])v[k]=Number(v[k]??-1);
  if(qc){
   const q=audit(t,v);
   out.append(metric(['原始行数',t.rows.length],['唯一编号',q.distinct],['待核对事项',q.problems.length]));
   if(q.nested)out.append(notice('共 '+t.rows.length+' 行观测，涉及 '+q.distinct+' 个不同的单位编号。'+q.nested+' 个单位在同组、同一时间下有多条记录。请按独立分组的实验单位计算 n，视野、切片和复孔不能逐行计为独立重复。'));
   if(q.problems.length)out.append(notice('编号冲突或缺项会影响 n。下表按原始编号列出，修正前不作为最终样本量。'));
   report(out,api,'各组原始记录',[['组别','行数','编号数','有效值行数','有值编号数'],...q.totals],'groups');
   report(out,api,'逐项核对',[['行号或编号','问题','依据'],...q.problems],'issues');
   report(out,api,'单位内描述性汇总',[['编号','组别','时间','行数','有效值数','有效值均值','源行'],...q.records],'unit-review');return
  }
  v.cols=cols.flatMap((c,i)=>c.checked?[i]:[]);
  v.forPrism=mode==='prism';
  const a=analyze(t,v);
  out.append(metric(['有效测量',a.rawN],['独立编号',a.distinct],['汇总后观测',a.units.length],['组或条件',a.groups.length]));
  for(const w of a.warns)out.append(notice(w));
  if(graph){
   const o=values(custom);
   requireThat(o.unit||api.demo,'请填写独立实验单位，例如动物、供体或独立培养批次。');
   plotResult(out,api,a,o,t)
  }else{
   out.append(hint(a.kind==='line'?'在 Prism 中选择 XY。首列为 X，后续每列为组别和独立编号。同一编号共用一列，未测位置留空。':a.kind==='paired'?'首列为配对编号，每列一个条件，同一行属于同一独立单位。未配齐的格子保持空白。':'每组一列，列内每个数值为一个独立单位。同一行的不同组不表示配对。'));
   report(out,api,'Prism 可导入表',prism(a),'prism-data');
   report(out,api,'导出单元格与源行对应',prismMap(a),'prism-cells',8);
  }
  report(out,api,'编号与原始行对应',[unitsHeader,...a.processed],'unit-map',6);
  report(out,api,'描述统计',[summaryHeader,...a.summary],'summary',8)
 });
 if(graph)go.addEventListener('click',()=>{if(map.childElementCount&&!trim(custom.unit.value)&&!api.demo)custom.unit.focus()});
 s.bar.append(hint(qc?'保留可疑记录，不自动排除。':'不自动添加显著性星号，也不从汇总量反推原始点。'))
}

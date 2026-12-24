import {readFile,parseText,csv,trim,requireThat,fmt} from './tables.mjs?v=2';
export function node(tag,cls='',...items){
 const el=document.createElement(tag);if(cls)el.className=cls;
 for(const obj of items.flat())if(obj!=null)el.append(obj instanceof Node?obj:String(obj));
 return el
}
export const box=(cls,...a)=>node('div',cls,...a);
export const hint=t=>node('p','tl-hint',t);
export const action=(s,fn,cls='')=>{const b=node('button',cls,s);b.type='button';b.addEventListener('click',fn);return b};
export function select(options,value){
 const el=node('select');
 for(const item of options){
  const [v,title]=Array.isArray(item)?item:[item,item];
  el.add(new Option(String(title),String(v)))
 }
 if(value!=null)el.value=String(value);return el
}
export function field(name,el,cls=''){
 const label=node('label','tl-field '+cls,node('span','',name),el);return label
}
export function input(type='text',value='',placeholder=''){
 const el=node('input');el.type=type;if(value!==null)el.value=value;el.placeholder=placeholder;
 el.autocomplete='off';if(type==='number')el.step='any';return el
}
export function control(parent,spec){
 const [name,label,k='text',value='',ph='',style='']=spec;
 let e;
 if(Array.isArray(k)){e=select(k,value===''?null:value)}
 else if(k==='area'){e=node('textarea');e.rows=3;e.placeholder=ph;e.value=value}
 else if(k==='check'){e=input('checkbox');e.checked=!!value}
 else e=input(k,value,ph);
 e.name=name;e.dataset.name=name;
 const l=field(label,e,(k==='check'?'tl-check ':'')+style);
 if(k==='check')l.prepend(e);
 parent.append(l);return e
}
export function form(parent,spec){return Object.fromEntries(spec.map(s=>[s[0],control(parent,s)]))}
export const values=controls=>Object.fromEntries(Object.entries(controls).map(([k,e])=>[k,e.type==='checkbox'?e.checked:trim(e.value)]));
export function fileLabel(text,types,multiple=false){
 const el=input('file');el.accept=types;el.multiple=multiple;
 const label=node('label','tl-file',el,node('span','',text));return {label,el}
}
export function metric(...pairs){
 return box('tl-metrics',pairs.map(([label,value])=>box('',node('span','',label),node('strong','',value))))
}
export function notice(s,warn=true){
 const p=node('p',warn?'tl-warn':'tl-notice',s);p.setAttribute('role',warn?'alert':'status');return p
}
export function table(rows,limit=12){
 const wrap=box('tl-scroll'),tbl=node('table','tl-table'),head=node('thead'),body=node('tbody');
 const add=(p,row,tag)=>{const tr=node('tr');for(const x of row.slice(0,50))tr.append(node(tag,'',typeof x==='number'?fmt(x,7):String(x??'').slice(0,650)));p.append(tr)};
 add(head,rows[0],'th');
 for(const row of rows.slice(1,1+limit))add(body,row,'td');
 tbl.append(head,body);wrap.append(tbl);wrap.tabIndex=0;
 if(rows.length>limit+1||rows[0].length>50)wrap.append(hint('预览前 '+Math.min(limit,rows.length-1)+' 行、'+Math.min(50,rows[0].length)+' 列。下载保留全部记录。'));
 return wrap
}
export function report(target,api,title,rows,name,limit=12){
 const t=box('tl-block',box('tl-split',node('h3','',title),api.download('导出 CSV',name+'.csv',()=>csv(rows),'text/csv;charset=utf-8')),table(rows,limit));
 target.append(t);return t
}
export function printNote(target,api,title,lines,name='record'){
 const pre=node('pre','tl-note',lines.join('\n'));
 target.append(box('tl-block',box('tl-split',node('h3','',title),box('tl-actions',api.download('下载记录',name+'.txt',()=>'\uFEFF'+title+'\n\n'+lines.join('\n')+'\n','text/plain;charset=utf-8'),api.download('下载打印版',name+'-print.html',()=>printable(title,{lines,demo:api.demo}),'text/html;charset=utf-8'))),pre))
}
export function formShell(parent,api){
 const card=box('tl-card'),head=box('tl-input'),bar=box('tl-actions'),out=box('tl-out'),feedback=box('tl-feedback');
 feedback.setAttribute('aria-live','polite');out.setAttribute('aria-label','计算结果');
 card.append(head,bar,feedback,out);parent.append(card);
 let epoch=0;
 const invalidate=()=>{epoch++;feedback.replaceChildren();out.replaceChildren()};
 head.addEventListener('input',invalidate);head.addEventListener('change',invalidate);
 const run=(text,handler,style='primary')=>{
  const b=action(text,async()=>{
   invalidate();const token=epoch;const fresh=()=>b.isConnected&&token===epoch&&api.current();
   b.disabled=true;
   try{
    if(!await api.ensure()||!fresh())return;
    requireThat(![...head.querySelectorAll('.tl-data[data-pending]')].some(el=>!el.closest('[hidden]')),'有表格尚未成功读取。请完成读取或点击“清空表格”后继续。');
    const stage=box('tl-stage');
    if(api.demo)stage.append(notice('模拟示例 · 仅用于试用和核对计算，不是课题组实验结果。',false));
    out.append(stage);
    await handler(stage,fresh);
    if(!fresh())stage.remove();
    else if(stage.offsetHeight&&stage.getBoundingClientRect().top>innerHeight-55)stage.scrollIntoView({block:'start'});
   }catch(e){
    if(fresh()){out.replaceChildren();feedback.replaceChildren(notice(e.message||'本次处理未完成，请核对输入。'));feedback.scrollIntoView({block:'nearest'})}
   }finally{b.disabled=false}
  },style);
  bar.append(b);return b
 };
 return {card,head,bar,out,feedback,invalidate,run}
}
export function importBox(parent,api,{title='导入数据',example='',onChange=()=>{},preview=3}={}){
 const pane=box('tl-data'),list=box('tl-actions'),source=box('tl-source'),info=box('tl-inputinfo'),details=node('details','tl-paste'),raw=node('textarea'),picker=fileLabel('选择表格','.xlsx,.csv,.tsv,.txt');
 let t=null,serial=0;
 raw.rows=5;raw.spellcheck=false;raw.placeholder='粘贴含列名的 Excel 区域、CSV 或 TSV';raw.setAttribute('aria-label',title+'粘贴区');
 function reset(pending=true){t=null;pane.toggleAttribute('data-pending',pending);delete pane.dataset.demo;api.demo=!!parent.querySelector('.tl-data[data-demo]');info.replaceChildren();source.replaceChildren();onChange(null)}
 const error=e=>{reset();info.append(notice(e.message||'读取失败。请检查文件内容。'))};
 function accept(data,name,demo){
  t=data;t.origin=name;t.demo=demo;pane.removeAttribute('data-pending');pane.toggleAttribute('data-demo',demo);api.demo=!!parent.querySelector('.tl-data[data-demo]');
  info.replaceChildren(node('p','tl-readout',(demo?'模拟示例　':'')+name+'　·　'+t.rows.length+' 行 × '+t.headers.length+' 列'));
  for(const s of t.notes)info.append(notice(s));
  if(preview)info.append(table([t.headers,...t.rows],preview));
  onChange(t);
 }
 function paste(text,flag=false){
  serial++;reset();
  try{accept(parseText(text),flag?'演示表':'粘贴表格',flag)}catch(e){error(e)}
 }
 const btn=action('读取粘贴内容',()=>paste(raw.value,false));
 details.append(node('summary','','粘贴数据'),raw,btn);
 raw.addEventListener('input',()=>{serial++;reset();info.append(hint('修改后，点击“读取粘贴内容”刷新列名。'))});
 async function loadFile(file){
  if(!file)return;
  const current=++serial;reset();raw.value='';info.append(hint('正在本机读取…'));
  try{
   const f=await readFile(file);if(serial!==current||!pane.isConnected)return;
   const options=select(f.names.map((s,i)=>[i,s]));
   function sheet(){
    try{accept(f.read(+options.value),file.name+(f.names.length>1?' / '+f.names[+options.value]:''),false)}
    catch(e){t=null;pane.setAttribute('data-pending','');info.replaceChildren(notice(e.message));onChange(null)}
   }
   options.addEventListener('change',sheet);
   if(f.names.length>1)source.append(field('工作表（只处理所选页）',options));
   sheet()
  }catch(e){if(current===serial)error(e)}
 }
 picker.el.addEventListener('change',()=>{const file=picker.el.files?.[0];picker.el.value='';void loadFile(file)});
 pane.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files')){e.preventDefault();pane.classList.add('tl-drop')}});
 pane.addEventListener('dragleave',e=>{if(!pane.contains(e.relatedTarget))pane.classList.remove('tl-drop')});
 pane.addEventListener('drop',e=>{
  pane.classList.remove('tl-drop');const files=e.dataTransfer?.files;if(!files?.length)return;
  e.preventDefault();if(files.length!==1){serial++;error(Error('每个导入区请只放一份表格。'));return}void loadFile(files[0])
 });
 const demo=()=>{raw.value=example;paste(example,true)};
 const clear=()=>{serial++;raw.value='';reset(false)};
 list.append(picker.label);
 if(example){
  list.append(action('载入示例',demo,'tl-example'),api.download('下载示例表','example.csv',()=>csv([parseText(example).headers,...parseText(example).rows]),'text/csv;charset=utf-8',false));
 }
 list.append(action('清空表格',clear));
 pane.append(box('tl-split',node('h3','',title),list),hint('可拖入 Excel .xlsx、CSV、TSV · 24 MB 以内 · 首行为列名 · 文件留在本机'),details,source,info);
 parent.append(pane);
 return {get:()=>{requireThat(t,'请先导入表格或载入示例。');return t},clear,demo,paste,info,raw,picker:picker.el,
  restore(data,source,demo){serial++;raw.value='';reset();accept(data,source,demo)}
 }
}
export function fillExample(controls,data){
 for(const [k,x] of Object.entries(data)){
  const el=controls[k];if(!el)continue;
  if(el.type==='checkbox')el.checked=!!x;else el.value=x
 }
}
export function setupForm(parent,api,{fields=[],example,run,label='生成记录',help}){
 const shell=formShell(parent,api);
 if(help)shell.head.append(hint(help));
 const area=box('tl-grid');shell.head.append(area);
 const c=form(area,fields);
 const go=shell.run(label,(target,fresh)=>run(values(c),target,api,fresh));
 if(example)shell.bar.append(action('运行示例',()=>{fillExample(c,example);api.demo=true;go.click()},'tl-example'));
 shell.bar.append(action('重置',()=>{for(const [name,,kind='text',initial=''] of fields){const a=c[name];if(kind==='check')a.checked=!!initial;else if(Array.isArray(kind)&&initial==='')a.selectedIndex=0;else a.value=initial}api.demo=false;shell.invalidate()}));
 return {shell,c,go}
}
export function setupSheet(parent,api,{example,fields=[],help,run,label='开始检查',title,extra}){
 const shell=formShell(parent,api);
 if(help)shell.head.append(hint(help));
 let afterDemo=false;
 const file=importBox(shell.head,api,{example,title,onChange:t=>{
  shell.invalidate();
  if(afterDemo&&!t?.demo){for(const [name,,kind,initial=''] of fields){const el=c[name];if(kind==='check')el.checked=!!initial;else if(Array.isArray(kind)&&initial==='')el.selectedIndex=0;else el.value=initial}}
  afterDemo=!!t?.demo
 }});
 const grid=box('tl-grid');shell.head.append(grid);const c=form(grid,fields);if(extra)extra(shell,file,c);
 const go=shell.run(label,(target,fresh)=>run(file.get(),values(c),target,api,fresh));
 return {file,c,shell,go}
}

// A stand-alone, script-free print document. Imported strings are escaped, including markup.
export function printable(title,{lines,rows,demo=false}={}){
 const escape=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
 const landscape=!!rows&&rows[0].length>7;
 const content=rows?'<table><thead><tr>'+rows[0].map(x=>'<th scope="col">'+escape(x)+'</th>').join('')+'</tr></thead><tbody>'+
 rows.slice(1).map(a=>'<tr>'+a.map((x,j)=>j?'<td>'+escape(x)+'</td>':'<th scope="row">'+escape(x)+'</th>').join('')+'</tr>').join('')+'</tbody></table>':
 lines.map(x=>'<p>'+escape(x)+'</p>').join('');
 return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';base-uri \'none\';form-action \'none\'"><meta name="referrer" content="no-referrer"><title>'+escape(title)+'</title>'+
 '<style>@page{size:A4 '+(landscape?'landscape':'portrait')+';margin:12mm}body{max-width:'+(landscape?273:186)+'mm;margin:0 auto;padding:0;color:#192d2d;background:white;font:10.5pt/1.48 Arial,"PingFang SC","Microsoft YaHei",sans-serif;overflow-wrap:anywhere}header{color:#426361;font-size:9pt;border-bottom:.35mm solid #136456;padding-bottom:2.6mm}h1{font-weight:600;font-size:16pt;line-height:1.3;margin:3.5mm 0}p{margin:1.5mm 0;white-space:pre-wrap}p:empty{height:2mm}table{width:100%;border-collapse:collapse;table-layout:fixed;text-align:center;font-size:'+(rows?.[0]?.length>=20?'7.4':'9')+'pt}th,td{border:.24mm solid #829792;padding:1mm .5mm;height:5mm}th{background:#eef4f2}th:first-child{width:8mm}tr{break-inside:avoid}strong{color:#95451c}aside{color:#426361;font-size:9pt;margin-top:5mm}@media screen{body{padding:1rem;min-width:'+(landscape?'860px':'0')+'}}@media print{aside{display:none}}</style></head><body>'+
 '<header>TIAN LAB　 /　 组内工作记录'+(demo?'　 <strong>模拟示例 · 请勿用作实验记录</strong>':'')+'</header><h1>'+escape(title)+'</h1>'+content+
 '<aside>文件只保存在本机。用浏览器的“打印”选择 A4 纸张，长编号或多行记录请在预览中核对分页。</aside></body></html>'
}

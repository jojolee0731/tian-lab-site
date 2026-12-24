// Untrusted cells always remain data. We never evaluate formulas or follow workbook links.
import {unzipSync,zipSync} from '../vendor/local-formats.mjs';
export const unique=a=>[...new Set(a)];
export const sum=a=>a.reduce((s,n)=>s+n,0);
export const mean=a=>a.length?sum(a)/a.length:null;
export function sd(a){if(a.length<2)return null;const m=mean(a);return Math.sqrt(sum(a.map(x=>(x-m)**2))/(a.length-1))}
export function quantile(values,q){const a=[...values].sort((a,b)=>a-b);if(!a.length)return null;const i=(a.length-1)*q,j=Math.floor(i);return a[j]+(a[Math.ceil(i)]-a[j])*(i-j)}
export function groupBy(a,fn){const r=new Map;for(const e of a){const k=fn(e);if(!r.has(k))r.set(k,[]);r.get(k).push(e)}return r}
export const key=(...a)=>JSON.stringify(a);
export const fmt=(n,p=6)=>n==null||!Number.isFinite(n)?'—':String(+n.toPrecision(p));
export function requireThat(condition,explanation){if(!condition)throw Error(explanation)}
export const trim=x=>String(x??'').trim();
export const token=x=>trim(x).toLowerCase().replace(/[\s_.（）()\/\-]+/g,'');
export const numeric=x=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(trim(x))&&Number.isFinite(Number(x));
export function number(x,name='数值',min=-Infinity,max=Infinity){
 requireThat(numeric(x),name+' 缺失或不是数字。请核对单位、小数点及缺失标记。');
 const n=Number(x);requireThat(n>=min&&n<=max,name+' 超出允许范围。');return n
}
export const positive=(x,k)=>number(x,k,Number.MIN_VALUE);
export function integer(x,k,min,max){const n=number(x,k,min,max);requireThat(Number.isSafeInteger(n),k+' 需要填写整数。');return n}
export const required=(v,name)=>{requireThat(trim(v),name+' 未填写。');return trim(v)};
export function isoDate(v){if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const z=new Date(v+'T00:00:00Z');return !isNaN(z.getTime())&&z.toISOString().slice(0,10)===v}
export function regression(pairs){
 requireThat(pairs.length>=2,'拟合至少需要两个不同的横坐标。');
 const x=mean(pairs.map(r=>r[0])), y=mean(pairs.map(r=>r[1]));
 let xx=0,yy=0,xy=0;
 for(const [u,v] of pairs){xx+=(u-x)**2;yy+=(v-y)**2;xy+=(u-x)*(v-y)}
 requireThat(xx>0,'横坐标没有变化，无法拟合。');
 const slope=xy/xx,intercept=y-slope*x;
 const r=yy>0?Math.max(-1,Math.min(1,xy/Math.sqrt(xx*yy))):null;
 requireThat(Number.isFinite(slope)&&Number.isFinite(intercept),'拟合数值超出范围。');return {slope,intercept,r,r2:r==null?null:r*r}
}
export function csv(rows,safe=true){
 function field(x){let s=String(x??'');if(safe&&typeof x==='string'&&!numeric(s)&&/^[\s\u0000-\u001F]*[=+@\-＝＋＠－]/u.test(s))s="'"+s;
 return /[,"\n\r\t]|^\s|\s$/.test(s)?'"'+s.replaceAll('"','""')+'"':s}
 return '\ufeff'+rows.map(r=>r.map(field).join(',')).join('\r\n')+'\r\n'
}
export const zipFiles=files=>zipSync(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,typeof v==='string'?new TextEncoder().encode(v):v])),{level:5});
const MAX_ROWS=100000,MAX_CELLS=1400000,MAX_COLS=512,MAX_BYTES=24*1024*1024;
export function makeTable(matrix,lines=[],notes=[]){
 const nonempty=r=>r.some(x=>trim(x)!=='');
 const h=matrix.findIndex(nonempty);
 requireThat(h!==-1,'请先选择文件、粘贴表格或运行示例。');
 let header=matrix[h].map(trim);
 while(header.length&&!header.at(-1))header.pop();
 requireThat(header.length<=MAX_COLS&&header.every(Boolean),'第一行需为连续的非空列名，最多 512 列。');
 const seen=new Set;
 header.forEach(s=>{const k=s.toLowerCase();requireThat(!seen.has(k),'列名重复「'+s.slice(0,40)+'」。请先补全每列的唯一名称。');seen.add(k)});
 const rows=[],positions=[];
 for(let i=h+1;i<matrix.length;i++){
  const r=matrix[i];if(!nonempty(r))continue;
  const n=lines[i]??i+1;
  requireThat(!nonempty(r.slice(header.length)),'第 '+n+' 行超出表头列数。请核对分隔符或为多出的列命名。');
  requireThat(rows.length<MAX_ROWS&&(rows.length+1)*header.length<=MAX_CELLS,'超过 10 万行或 140 万个单元格。请按实验拆分表格。');
  rows.push(header.map((_,j)=>trim(r[j])));positions.push(n)
 }
 requireThat(rows.length,'只有列名，没有数据。请在第二行开始填入记录。');
 return {headers:header,rows,lines:positions,notes}
}
export function parseText(raw,sep=''){
 requireThat(typeof raw==='string'&&raw.length<=MAX_BYTES,'表格过大，请控制在 24 MB 以内。');
 const s=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 requireThat(!s.includes('\0'),'文件包含二进制内容。请另存为 XLSX 或 UTF-8 CSV。');
 if(!sep){
  const first=(s.split('\n',12).find(x=>trim(x))||'').replace(/"(?:[^"]|"")*"/g,'');
  sep=first.includes('\t')?'\t':(first.includes(';')&&!first.includes(',')?';':',')
 }
 const out=[],lines=[];let line=1,start=1,quoted=false,end=false,buf='',row=[],cells=0;
 const put=()=>{requireThat(buf.length<200000&&row.length<MAX_COLS&&++cells<=MAX_CELLS+MAX_COLS,'单元格或表格超出大小限制。');row.push(buf);buf='';end=false};
 for(let i=0;i<s.length;i++){
  const ch=s[i];
  if(quoted){if(ch==='"'){if(s[i+1]==='"'){buf+='"';i++}else{quoted=false;end=true}}else{if(ch==='\n')line++;buf+=ch}continue}
  if(ch===sep){put();continue}
  if(ch==='\n'){put();out.push(row);lines.push(start);row=[];start=++line;continue}
  if(end){requireThat(ch===' '||ch==='\t','第 '+line+' 行的引号后有多余字符。');continue}
  if(ch==='"'&&!buf){quoted=true;continue}
  buf+=ch;
 }
 requireThat(!quoted,'第 '+start+' 行起存在未配对的双引号。');
 if(buf||row.length||end){put();out.push(row);lines.push(start)}
 return makeTable(out,lines)
}
export function matchColumn(t,names){
 const aliases=Array.isArray(names)?names:String(names).split('|');
 for(const k of aliases){const idx=t.headers.findIndex(x=>x.toLowerCase()===trim(k).toLowerCase());if(idx>=0)return idx}
 for(const k of aliases){const a=t.headers.map((s,i)=>token(s)===token(k)?i:-1).filter(i=>i>=0);if(a.length===1)return a[0]}
 return -1
}
export function records(t,columns){
 const map=Object.entries(columns).map(([k,aliases])=>{
  const optional=k.endsWith('?'),j=matchColumn(t,aliases);
  requireThat(optional||j>=0,'缺少列「'+String(aliases).split('|')[0]+'」。请参考示例表头。');
  return [k.replace(/\?$/,''),j]
 });
 return t.rows.map((row,i)=>Object.assign({line:t.lines[i]},Object.fromEntries(map.map(([k,j])=>[k,row[j]??'']))))
}
const descendants=(n,s)=>Array.from(n.getElementsByTagNameNS('*',s));
const text=(n,s)=>descendants(n,s)[0]?.textContent??'';
function xml(bytes){
 requireThat(bytes,'缺少 Excel 工作簿部件。请另存为普通 .xlsx。');
 const s=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 requireThat(!/<!DOCTYPE|<!ENTITY/i.test(s),'工作簿包含不支持的外部定义。');
 const root=new DOMParser().parseFromString(s,'application/xml');
 requireThat(!descendants(root,'parsererror').length,'Excel XML 读取失败。');return root
}
function colNo(ref){
 const m=/^([A-Z]{1,3})(\d+)$/.exec(ref);if(!m)return -1;
 return [...m[1]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1
}
function unzipBook(data){
 let size=0,count=0;
 const raw=unzipSync(data,{filter:f=>{
  if(!/^xl\/(?:workbook\.xml|sharedStrings\.xml|styles\.xml|_rels\/workbook\.xml\.rels|worksheets\/[\w.-]+\.xml)$/.test(f.name))return false;
  size+=f.originalSize;count++;requireThat(f.originalSize<40e6&&size<64e6&&count<180,'工作簿解压后过大，请拆成较小工作表。');return true
 }});
 const book=xml(raw['xl/workbook.xml']),rels=xml(raw['xl/_rels/workbook.xml.rels']);
 const paths=new Map(descendants(rels,'Relationship').filter(n=>!n.hasAttribute('TargetMode')).map(n=>[n.getAttribute('Id'),n.getAttribute('Target')]));
 const strings=raw['xl/sharedStrings.xml']?descendants(xml(raw['xl/sharedStrings.xml']),'si').map(n=>descendants(n,'t').map(e=>e.textContent).join('')):[];
 const styles=raw['xl/styles.xml']?xml(raw['xl/styles.xml']):null;
 const formats=new Map(styles?descendants(styles,'numFmt').map(n=>[Number(n.getAttribute('numFmtId')),n.getAttribute('formatCode')]):[]);
 const xf=styles?Array.from(descendants(styles,'cellXfs')[0]?.children||[]).map(n=>Number(n.getAttribute('numFmtId'))):[];
 const epoch=descendants(book,'workbookPr')[0]?.getAttribute('date1904');
 const tabs=descendants(book,'sheet').map(n=>{
  let path=paths.get(n.getAttribute('r:id')||[...n.attributes].find(a=>a.localName==='id')?.value)||'';
  path=path.startsWith('/')?path.slice(1):'xl/'+path.replace(/^\.\//,'');
  return {name:n.getAttribute('name'),hidden:/hidden/i.test(n.getAttribute('state')||''),path}
 }).filter(t=>Object.hasOwn(raw,t.path));
 requireThat(tabs.length,'没有可读取的工作表。');
 function read(index){
  const doc=xml(raw[tabs[index].path]);let cells=0,formulas=0,hidden=0;const notes=[];
  const rows=[],lines=[];
  for(const r of descendants(doc,'row')){
   const vals=[],line=Number(r.getAttribute('r'))||rows.length+1;
   if(r.getAttribute('hidden')==='1')hidden++;
   for(const c of descendants(r,'c')){
    const j=c.hasAttribute('r')?colNo(c.getAttribute('r')):vals.length;
    requireThat(++cells<=MAX_CELLS&&j>=0&&j<MAX_COLS,'工作表列数或单元格数超出限制。');
    const name=c.getAttribute('r')||('行 '+line);
    const kind=c.getAttribute('t'),rawValue=text(c,'v');
    if(descendants(c,'f').length){requireThat(rawValue!=='','单元格 '+name+' 的公式缺少缓存值。请重新计算并另存为数值。');formulas++}
    let v=rawValue;
    if(kind==='s'){requireThat(/^\d+$/.test(v)&&strings[+v]!=null,'共享文本索引无效。');v=strings[+v]}
    else if(kind==='inlineStr')v=descendants(c,'t').map(n=>n.textContent).join('');
    else if(kind==='b')v=v==='1'?'TRUE':'FALSE';
    else if(kind==='e')throw Error('单元格 '+name+' 包含 Excel 错误值 '+v+'。');
    else if(v!==''&&(!kind||kind==='n')&&numeric(v)){
     const id=xf[Number(c.getAttribute('s')||0)],fmt=formats.get(id)||'';
     if(/^0{2,}$/.test(fmt)&&/^\d+$/.test(v))v=v.padStart(fmt.length,'0');
     if((id>=14&&id<=22)||(id>=45&&id<=47)||/[dy]/i.test(fmt.replace(/"[^"]*"|\[[^\]]*\]/g,''))){
      const d1904=epoch==='1'||epoch==='true';
      const t=new Date((Number(v)-(d1904?24107:25569))*86400000);
      if(Number.isFinite(t.getTime()))v=t.toISOString().slice(0,Number(v)%1===0?10:19).replace('T',' ');
     }
     if([9,10].includes(id)||fmt.includes('%'))notes.push('百分比使用原存储小数，0.25 对应 25%。');
    }
    while(vals.length<j)vals.push('');vals[j]=String(v);
   }
   rows.push(vals);lines.push(line)
  }
  if(formulas)notes.push(formulas+' 个公式采用表内缓存值，请核对重算结果。');
  if(hidden)notes.push('包含 '+hidden+' 个隐藏行，读入时保留。');
  if(descendants(doc,'mergeCell').length)notes.push('含合并单元格，仅保留左上角的值。');
  return makeTable(rows,lines,unique(notes))
 }
 return {names:tabs.map(t=>t.name+(t.hidden?'（隐藏）':'')),read}
}
export async function readFile(file){
 requireThat(file?.size>0&&file.size<=MAX_BYTES,'文件为空或超过 24 MB。');
 const data=new Uint8Array(await file.arrayBuffer());
 if(/\.xlsx$/i.test(file.name)){
  try{return unzipBook(data)}catch(e){if(/[\u4e00-\u9fff]/.test(e.message))throw e;throw Error('无法展开 .xlsx。请移除密码并另存为标准工作簿。')}
 }
 requireThat(/\.(csv|tsv|txt)$/i.test(file.name),'支持 .xlsx、CSV 或 TSV。旧 .xls 请另存为 .xlsx。');
 let raw;const utf16=data[0]===255&&data[1]===254?'utf-16le':data[0]===254&&data[1]===255?'utf-16be':'utf-8';
 try{raw=new TextDecoder(utf16,{fatal:true}).decode(data)}catch{raw=new TextDecoder('gb18030',{fatal:true}).decode(data)}
 return {names:[file.name],read:()=>parseText(raw,/\.tsv$/i.test(file.name)?'\t':'')}
}

// Restore only tabular values and known controls. Never display or execute files from the archive.
export async function readPlotObject(file){
 const fail='请选择论文制图工具导出的 plot.json 或整包 ZIP。';
 requireThat(file?.size&&file.size<=48*1024*1024&&/\.(?:json|zip)$/i.test(file.name),fail);
 let raw=new Uint8Array(await file.arrayBuffer());
 if(/\.zip$/i.test(file.name)){
  let seen=0;
  const files=unzipSync(raw,{filter:item=>{
   if(item.name!=='plot.json')return false;
   requireThat(++seen===1&&item.originalSize<=40*1024*1024,'作图记录过大或有重复文件。');return true
  }});
  raw=files['plot.json']
 }
 requireThat(raw&&raw.length<=40*1024*1024,fail);
 let obj;
 try{obj=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))}catch{throw Error(fail)}
 return plotObject(obj)
}
export function plotObject(obj){
 const bad='作图记录不完整，或与论文制图工具的格式不符。';
 const text=(s,max=1000)=>typeof s==='string'&&s.length<=max&&!s.includes('\0');
 requireThat(obj?.version===1&&typeof obj.example==='boolean'&&text(obj.source)&&obj.selected&&obj.style,bad);
 const {headers:h,rows:r,sourceRows:pos,selected:c,style:s}=obj;
 requireThat(!s.connectOwnGrid,'这是光谱记录。请用原始输入表在光谱工具复查波长和积分区间。');
 requireThat(Array.isArray(h)&&h.length&&h.length<=MAX_COLS&&h.every(k=>text(k,10000)&&trim(k)),bad);
 requireThat(Array.isArray(r)&&r.length&&r.length<=MAX_ROWS&&r.length*h.length<=MAX_CELLS&&r.every(row=>Array.isArray(row)&&row.length===h.length&&row.every(k=>text(k,200000))),bad);
 requireThat(Array.isArray(pos)&&pos.length===r.length&&pos.every((x,i)=>Number.isSafeInteger(x)&&x>0&&(!i||x>pos[i-1])),bad);
 const notes=obj.tableNotes||[];requireThat(Array.isArray(notes)&&notes.length<=100&&notes.every(x=>text(x,2000)),bad);
 const table=makeTable([h,...r],[1,...pos],notes);requireThat(table.rows.length===r.length,bad);
 const kinds=['auto','bar','dots','paired','box','line','scatter'];
 requireThat(['wide','long'].includes(c.mode)&&kinds.includes(c.kind)&&kinds.slice(1).includes(obj.chart)&&['stop','mean','median'].includes(c.combine),bad);
 const within=n=>Number.isInteger(n)&&n>=0&&n<h.length;
 requireThat([c.id,c.g,c.x,c.y].every(n=>n===-1||within(n))&&Array.isArray(c.cols)&&c.cols.every(within)&&unique(c.cols).length===c.cols.length,bad);
 requireThat([c.reverse,c.byRow,s.zero,s.error,s.fit,s.trajectories].every(x=>typeof x==='boolean'),bad);
 requireThat(['89','120','183'].includes(String(s.width))&&['study','neutral','cool'].includes(s.palette)&&['standard','short','square'].includes(s.ratio),bad);
 requireThat([s.unit,s.xTitle,s.yTitle,s.letter].every(x=>text(x))&&(obj.example||trim(s.unit)),bad);
 const subset=(o,names)=>Object.fromEntries(names.split(' ').map(k=>[k,o[k]]));
 const config=subset(c,'mode kind id g x y combine byRow reverse cols');
 const style=subset(s,'width palette ratio unit xTitle yTitle letter zero error fit trajectories');
 return {chart:obj.chart,source:obj.source,demo:obj.example,table,config,style}
}

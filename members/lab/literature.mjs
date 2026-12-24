import {normalizeDoi} from '../model.mjs';
import {trim,matchColumn,unique,requireThat,csv} from './tables.mjs?v=2';
import {node,box,action,metric,table,report,hint,notice,formShell,importBox} from './ui.mjs?v=2';
function clean(x){return trim(x).replace(/<[^>]*>/g,'').replaceAll('&amp;','&').replace(/\s+/g,' ')}
const fold=x=>clean(x).normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}]+/gu,'');
export function identifier(x){
 let s=trim(x);
 if(/^(?:PMID\s*:?\s*)?\d{1,10}$/i.test(s))return 'PMID:'+s.match(/\d+$/)[0];
 return normalizeDoi(s)
}
export function referenceInputs(ext){
 const i=matchColumn(ext,'ID|标识符'),d=matchColumn(ext,'DOI'),pm=matchColumn(ext,'PMID');
 requireThat(i>=0||d>=0||pm>=0,'请提供 ID、DOI 或 PMID 列。');
 const cols={title:'Title|题名',year:'Year|年份',first:'FirstAuthor|第一作者',author:'Authors|Author|作者',volume:'Volume|卷',page:'Pages|页码',journal:'Journal|期刊'};
 const idx=Object.fromEntries(Object.entries(cols).map(([k,v])=>[k,matchColumn(ext,v)]));
 return ext.rows.flatMap((row,j)=>{
  const expected=Object.fromEntries(Object.entries(idx).map(([k,k2])=>[k,row[k2]||'']));
  const p=[];
  if(d>=0&&row[d])p.push({value:row[d],form:'DOI'});
  if(pm>=0&&row[pm])p.push({value:row[pm],form:'PMID'});
  if(!p.length)p.push({value:d<0&&pm<0?row[i]:'',form:'ID'});
  return p.map(x=>({...x,expected,line:ext.lines[j],both:p.length===2,expectedDoi:d>=0?row[d]:''}))
 })
}
export function typedIdentifier(row){
 const id=identifier(row.value);
 requireThat(!(row.form==='DOI'&&id.startsWith('PMID:')||row.form==='PMID'&&!id.startsWith('PMID:')),'编号类型不符。');
 return id
}
export function fromCrossref(item,id){
 requireThat(item&&identifier(item.DOI)===id,'返回 DOI 与请求不符');
 const authors=item.author||[],year=k=>item[k]?.['date-parts']?.[0]?.[0]||'';
 return {doi:id,title:clean(item.title?.[0]),journal:clean(item['container-title']?.[0]),
  author:authors.map(a=>[a.family||a.name,a.given].filter(Boolean).join(' ')).join(', '),
  first:authors[0]?.family||authors[0]?.name||'',year:String(year('issued')||year('published-print')||year('published-online')),volume:item.volume||'',page:item.page||item['article-number']||'',url:'https://doi.org/'+id}
}
export function fromPubmed(r,id){
 requireThat(r&&r.uid===id&&!r.error,'未找到该 PMID');
 const authors=r.authors||[];
 return {doi:r.articleids?.find(x=>x.idtype==='doi')?.value||'',title:clean(r.title),journal:clean(r.fulljournalname||r.source),author:authors.map(x=>x.name).join(', '),first:authors[0]?.name?.split(' ')[0]||'',year:(r.pubdate||r.epubdate||'').match(/\d{4}/)?.[0]||'',volume:r.volume||'',page:r.pages||'',url:'https://pubmed.ncbi.nlm.nih.gov/'+id+'/'}
}
async function query(id,signal){
 const pm=id.startsWith('PMID:'),digits=id.slice(5),url=pm?'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id='+digits:'https://api.crossref.org/works/'+encodeURIComponent(id);
 const c=new AbortController(),stop=()=>c.abort(),timer=setTimeout(stop,14000);
 signal.addEventListener('abort',stop,{once:true});
 try{
  const r=await fetch(url,{referrerPolicy:'no-referrer',credentials:'omit',signal:c.signal,redirect:'error',cache:'no-store'});
  if(!r.ok)throw Error('接口返回 '+r.status);
  const data=await r.json();
  return pm?fromPubmed(data.result?.[digits],digits):fromCrossref(data.message,id)
 }finally{clearTimeout(timer);signal.removeEventListener('abort',stop)}
}
const sample='ID,Year,Title\n10.1371/journal.pone.0000308,2007,\nPMID:31452104,,\n31452104,,';
export function literaturePage(p,api){
 const s=formShell(p,api);let controller;
 s.head.append(hint('可直接粘贴编号，每行一个。也可导入表格，首列名用 ID、DOI 或 PMID，选填 Title、Year、FirstAuthor、Authors、Volume、Pages、Journal。有 DOI 或 PMID 专列时忽略 ID 列，两种编号并列时分别核对。先本机去重，确认后才联网。'));
 const input=node('textarea');input.rows=4;input.placeholder='DOI 或 PMID（每行一个，最多 30 个不同编号）';input.setAttribute('aria-label','文献编号');s.head.append(input);
 const batch=node('details','tl-sub',node('summary','','从题录表批量载入'));s.head.append(batch);
 let ext=null;
 const file=importBox(batch,api,{example:sample,onChange:t=>{ext=t;input.value='';controller?.abort();s.invalidate()}});
 input.oninput=()=>{if(ext){const val=input.value;file.clear();input.value=val}api.demo=false;controller?.abort()};
 const go=s.run('检查编号并预览发送内容',out=>{
  let list=[];
  if(ext)list=referenceInputs(ext);else list=input.value.split(/\r?\n/).map((s,i)=>({value:trim(s),line:i+1,expected:{}})).filter(r=>r.value);
  requireThat(list.length&&list.length<=200,'请提供 1–200 行。每批最多查询 30 个不同的公开标识符。');
  const uniqueIDs=new Map;
  for(const row of list){
   try{row.id=typedIdentifier(row);row.first=uniqueIDs.get(row.id);if(!row.first)uniqueIDs.set(row.id,row.line)}
   catch{row.issue='格式待核对，不发送'}
  }
  const ids=[...uniqueIDs.keys()];
  out.append(metric(['输入记录',list.length],['待查编号',ids.length],['重复行',list.filter(r=>r.first).length]));
  report(out,api,'发送前逐行预览',[['源行','编号','状态'],...list.map(r=>[r.line,r.id||r.value,r.issue||(r.first?'重复于行 '+r.first:'待查询')])],'bibliography-check',200);
  if(!ids.length||ids.length>30){out.append(notice('请修正编号或拆分为每批 1–30 个不同编号。'));return}
  const area=box('tl-report'),progress=hint('仅把上方有效 DOI 发送给 Crossref，把 PMID 发送给 NCBI。表内其他字段不会发出。');
  const run=action('确认联网核对 '+ids.length+' 个编号',async()=>{
   if(!await api.ensure()||!area.isConnected)return;
   controller?.abort();controller=new AbortController();const signal=controller.signal;
   run.disabled=true;cancel.hidden=false;area.replaceChildren();const results=new Map;
   try{
    for(const [i,id] of ids.entries()){
     if(!api.current()||!area.isConnected||signal.aborted)break;
     progress.textContent='正在核对 '+(i+1)+' / '+ids.length;
     try{results.set(id,await query(id,signal))}catch(e){if(!signal.aborted)results.set(id,{error:'查询失败或未收录，请人工核对'})}
     if(i<ids.length-1)await new Promise(r=>setTimeout(r,550))
    }
    if(!area.isConnected||!api.current())return;
    const rows=[['源行','输入编号','DOI','题名','年份','作者','期刊','卷','页或文章号','链接','核对结果','输入题名','输入年份','输入第一作者','输入作者','输入期刊','输入卷','输入页码']],todo=[...rows];
    const seen=new Map;
    for(const row of list){
     const item=results.get(row.id)||{},issues=[];
     if(row.first)issues.push('编号重复于行 '+row.first);
     if(row.issue||item.error||!results.has(row.id))issues.push(row.issue||item.error||'未完成查询');
     else{
      if(item.doi){const canonical=item.doi.toLowerCase();if(seen.has(canonical)&&seen.get(canonical)!==row.line&&!row.first)issues.push('与行 '+seen.get(canonical)+' 指向同一 DOI');if(!seen.has(canonical))seen.set(canonical,row.line)}
      if(row.both&&row.form==='PMID'){
       try{if(!item.doi)issues.push('PMID 未返回 DOI');else if(identifier(row.expectedDoi)!==identifier(item.doi))issues.push('同一行 DOI 与 PMID 不一致')}
       catch{issues.push('同一行的 DOI 格式需复核')}
      }
      const labels={title:'题名',year:'年份',first:'第一作者',author:'作者列表',journal:'期刊',volume:'卷',page:'页码'};
      for(const [k,name] of Object.entries(labels)){
       const e=row.expected[k];if(!item[k])issues.push('来源缺'+name);
       else if(e&&fold(e)!==fold(item[k]))issues.push(name+'不一致')
      }
     }
     const v=row.expected,review=[row.line,row.id||row.value,item.doi,item.title,item.year,item.author,item.journal,item.volume,item.page,item.url,issues.join(' / ')||(Object.values(v).some(Boolean)?'已填字段一致':'已取回，未提供对照题录'),v.title,v.year,v.first,v.author,v.journal,v.volume,v.page];
     rows.push(review);if(issues.length)todo.push(review)
    }
    progress.textContent=(signal.aborted?'已停止。':'查询结束。')+' 请核对网络版与印刷版年份、作者拼写及文章号。正文是否支持论点需另行回读。';
    report(area,api,'核对结果与原文链接',rows,'bibliography-results',200);
    if(todo.length>1)report(area,api,'待核实题录 · '+(todo.length-1)+' 条',todo,'bibliography-review',25)
   }finally{run.disabled=false;cancel.hidden=true}
  },'primary');
  const cancel=action('停止查询',()=>controller?.abort());cancel.hidden=true;
  out.append(progress,box('tl-actions',run,cancel),area)
 });
 s.bar.append(action('载入公开编号示例',()=>{file.demo();batch.open=true;go.click()}));
 api.onClose(()=>controller?.abort())
}

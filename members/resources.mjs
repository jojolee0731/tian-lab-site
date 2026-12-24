import {figurePath,readFigure,summarize,selectedCoordinates,exampleTable,asCSV,rankTable,readTable} from './reference.mjs';
import {replayScript} from './reproduce.mjs';

function node(tag,cls='',text='') {
  const el=document.createElement(tag);
  if (cls) el.className=cls;
  if (text) el.textContent=text;
  return el;
}
function action(text,fn,cls='') {
  const b=node('button',cls,text);
  b.type='button'; b.addEventListener('click',fn);
  return b;
}
function picker(parent,label,values,initial=0) {
  const field=node('label','lib-picker',label);
  const input=node('select');
  values.forEach((v,i)=>input.add(new Option(v,String(i))));
  input.selectedIndex=initial;
  field.append(input);parent.append(field);
  return input;
}
const fraction=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—';
const fmt=n=>n.toLocaleString('en-US');
const sessionKey=a=>a && JSON.stringify([a.role,a.member_id,a.email]);
async function withDeadline(task) {
  let timer;
  try {
    return await Promise.race([task,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('timeout')),30000);
    })]);
  } finally { clearTimeout(timer); }
}

// Only a verified member account can request its own nested, read-only reference figure.
// Storage checks current membership independently on every info/download request.
export function createLibrary(root,state) {
  let revision=0,monitor=0,checking=false,active=false;
  const urls=new Set();
  function revoke(url){ URL.revokeObjectURL(url);urls.delete(url); }
  function clear(){
    revision++;active=false;checking=false;verify=()=>{};
    clearInterval(monitor);
    for(const url of urls) revoke(url);
    root.replaceChildren();
    root.removeAttribute('aria-busy');
    root.removeAttribute('inert');
    root.classList.remove('lib-locked');
  }
  function failure(){
    clear();
    const message=node('div','notice error','暂时无法读取组内资料。请检查网络和成员权限，必要时重新登录。');
    message.setAttribute('role','alert');
    root.append(message,action('重新读取',open));
  }
  async function open(){
    clear();
    if(!state.self?.account || root.hidden) return;
    const ticket=revision, generation=state.generation, identity=sessionKey(state.self.account);
    const current=()=>ticket===revision && generation===state.generation &&
      sessionKey(state.self?.account)===identity && !root.hidden;
    const ensure=async()=>{
      if (!current()) return false;
      try{
        const {data,error}=await withDeadline(state.client.rpc('portal_self'));
        if(!current()) return false;
        if(error || sessionKey(data?.account)!==identity) throw Error();
        return true;
      }catch{if(current())failure();return false;}
    };
    const save=async(name,body,type)=>{
      if(!await ensure() || !current())return;
      const blob=body instanceof Blob?body:new Blob([body],{type});
      const url=URL.createObjectURL(blob); urls.add(url);
      const link=node('a');
      link.href=url;link.download=name;link.rel='noopener';root.append(link);link.click();link.remove();
      setTimeout(()=>revoke(url),15000);
    };
    root.setAttribute('aria-busy','true');
    root.append(node('p','notice','正在核对权限并读取组内资料…'));
    try {
      const path=figurePath(state.self.account);
      const bucket=state.client.storage.from('member-drafts');
      const {data,error}=await withDeadline(bucket.info(path));
      if(!current()) return;
      if(error)throw error;
      const m=readFigure(data,path);
      const downloadPlate=async b=>{
        if(!current())return;
        b.disabled=true;b.textContent='正在核对原图…';
        try {
          const {data:blob,error}=await withDeadline(bucket.download(path));
          if(!current())return;
          if(error || blob?.type?.split(';')[0]!=='image/png')throw Error();
          const digest=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
          const hex=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
          if(hex!==m.checksum)throw Error();
          await save('figure.png',blob);
        }catch { if(current()) failure(); }
        finally {b.disabled=false;b.textContent='下载原图 PNG';}
      };
      root.replaceChildren();
      render(root,m,{save,downloadPlate,current});
      root.removeAttribute('aria-busy');
      active=true;
      async function recheck(){
        if(checking || document.hidden || !current())return;
        checking=true;
        const ok=await ensure();
        if(current()) {
          checking=false;
          if(ok && !document.hidden){
            root.removeAttribute('inert');
            root.classList.remove('lib-locked');
          }
        }
      }
      monitor=setInterval(recheck,60000);
      verify=recheck;
      if(document.hidden)lock();
    }catch{ if(current()) failure(); }
  }
  let verify=()=>{};
  function lock(){
    if(active) { root.classList.add('lib-locked');root.setAttribute('inert',''); }
  }
  function close(){ clear(); verify=()=>{}; }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)lock();
    else if(active)void verify();
  });
  window.addEventListener('pagehide',close);
  window.addEventListener('pageshow',e=>{if(e.persisted && !root.hidden && state.self)void open();});
  return {open,close,verify:()=>{if(active)void verify();}};
}

function render(root,m,api) {
  const head=node('header','lib-intro');
  const heading=node('div'),meta=node('div','lib-meta');
  meta.append(node('span','lib-private','仅限登录成员'),node('span','',m.series),node('time','',m.date));
  heading.append(meta,node('h1','',m.title),node('p','',m.subtitle));
  head.append(heading);root.append(head);
  const nav=node('nav','lib-nav');nav.setAttribute('aria-label','资料内容');
  const sections=[node('section','lib-compare'),node('section','panel lib-tools'),node('section','panel lib-notes')];
  const choices=['空间对照',m.fit.title,'读图与来源'];
  const buttons=choices.map((label,i)=>action(label,()=>activate(i)));
  function activate(index){
    sections.forEach((s,i)=>{
      s.hidden=i!==index;
      buttons[i].setAttribute('aria-pressed',String(i===index));
    });
  }
  nav.append(...buttons); root.append(nav,...sections);
  activate(0);
  compare(sections[0],m,api);
  calculator(sections[1],m.fit,api);
  reading(sections[2],m,api);
}

function compare(parent,m,api) {
  const panel=node('div','panel lib-plot'), controls=node('div','lib-controls');
  const pick=m.dimensions.map(([label,...v],i)=>picker(controls,label,v,i===2?1:0));
  const layout=node('div','lib-layout'), left=node('div','lib-left'),right=node('div','lib-right');
  const legend=node('div','lib-legend');
  for(const [key,word] of [['hit','入选且命中'],['miss','入选未命中'],['skipped','近端漏选'],['reference',m.center]]) {
    const item=node('span','lib-key '+key,word);legend.append(item);
  }
  const figure=node('div','lib-canvas'),canvas=node('canvas'),caption=node('p','lib-caption');
  canvas.width=1470;canvas.height=930;canvas.setAttribute('role','img');
  const area=node('p','lib-area');
  const coverage=node('div','lib-score lib-coverage');
  const score=node('div','lib-score');score.setAttribute('role','status');
  const methods=node('div','lib-methods');
  const explanation=node('p','lib-footnote');
  const detail=node('details','lib-detail');
  detail.append(node('summary','','近端和命中如何定义？'),node('p','',m.legend));
  const tools=node('div','lib-actions');
  tools.append(action('导出入选坐标',()=>{
    const [a,b,g]=pick.map(p=>p.selectedIndex);
    const f=m.fields.find(x=>x.a===a && x.b===b);
    const values=selectedCoordinates(m,f,g,selected);
    void api.save('positions-'+[a+1,b+1,g+1,selected+1].join('-')+'.csv',asCSV(values),'text/csv;charset=utf-8');
  },'primary'),action('导出对照表 CSV',()=>{
    const rows=[[...m.dimensions.map(d=>d[0]),'方法','总数','近端数','入选数','命中数','命中比例','近端覆盖率']];
    for(const field of m.fields) for(const g of [0,1]) {
      summarize(field,g,m.methods.length).forEach(({n,target,k,hits},i)=>rows.push([
        m.dimensions[0][field.a+1],m.dimensions[1][field.b+1],m.dimensions[2][g+1],m.methods[i],
        n,target,k,hits,fraction(hits,k),fraction(hits,target)
      ]));
    }
    void api.save('comparisons.csv',asCSV(rows),'text/csv;charset=utf-8');
  }),action('下载原图 PNG',e=>void api.downloadPlate(e.currentTarget)));
  const bottom=node('div','lib-bottom');
  bottom.append(detail,tools);
  let selected=0;
  const rows=m.methods.map((label,i)=>{
    const button=action('',()=>{selected=i;redraw();},'lib-method');
    const number=node('span','lib-count');
    const bar=node('progress');bar.max=1;bar.setAttribute('aria-hidden','true');
    button.append(node('span','',label),number,bar);methods.append(button);
    return {number,bar,button};
  });
  function redraw(){
    const [a,b,g]=pick.map(p=>p.selectedIndex);
    const f=m.fields.find(x=>x.a===a && x.b===b);
    const stats=summarize(f,g,m.methods.length);
    const {n,k,hits,target}=stats[selected];
    const title=pick.map(e=>e.selectedOptions[0].textContent).join(' / ');
    area.textContent=title;
    const method=m.methods[selected];
    const label=method+'，命中 '+hits+' 个，共选 '+k+' 个。';
    score.replaceChildren(node('span','',method+' · 命中比例'),node('strong','',fraction(hits,k)),
      node('span','lib-ratio',fmt(hits)+' / '+fmt(k)));
    coverage.replaceChildren(node('span','','近端覆盖比例'),node('b','lib-percentage',fraction(hits,target)),node('span','lib-ratio',fmt(hits)+' / '+fmt(target)));
    if(typeof link!=='undefined')link.value=buildLink();
    explanation.textContent=fmt(n)+' 个'+m.unit+'中，'+fmt(target)+' 个位于'+m.target+'。当前选择覆盖了其中的 '+fraction(hits,target)+'。';
    stats.forEach((s,i)=>{
      const r=rows[i];r.number.textContent=fmt(s.hits)+' / '+fmt(s.k);
      r.button.setAttribute('aria-pressed',String(i===selected));r.bar.value=s.hits/s.k;
    });
    caption.textContent='浅灰为全区背景。导出当前入选的 '+fmt(k)+' 个位置后，可用 '+m.axes.join('、')+' 对照源图。';
    canvas.setAttribute('aria-label',title+'。'+label+explanation.textContent);
    draw(canvas,f,g,selected);
  }
  pick.forEach(p=>p.addEventListener('change',redraw));
  figure.append(canvas);left.append(area,figure,legend,caption);
  right.append(node('div','lib-twin'),explanation,node('h3','','选择方法 · 命中数 / 入选数'),methods);
  right.firstElementChild.append(score,coverage);
  layout.append(left,right);panel.append(controls,layout,bottom);
  const context=node('aside','lib-summary');
  context.append(node('h3','','跨切片比较'),node('p','',m.summary));
  // The share fragment contains numeric view choices and a revision only, never table contents.
  const repeat=node('details','lib-detail lib-repeat'),menu=node('div','tl-actions'),info=node('p','hint');
  repeat.append(node('summary','','保存或恢复本次复查'),node('p','hint','只保存图谱版本、预设筛选条件与方法。其他成员需要用自己的账号登录。'));
  const getView=()=>({version:1,edition:m.checksum.slice(0,12),choice:[...pick.map(p=>p.selectedIndex),selected]});
  const buildLink=()=>{
    const u=new URL('./',location.href),r=getView();u.hash='resources/'+r.edition+'/'+r.choice.join('.');return u.href
  };
  const link=node('input','lib-share');link.readOnly=true;link.setAttribute('aria-label','复查直达链接');
  const load=node('input');load.type='file';load.accept='.json';load.setAttribute('aria-label','导入复查参数');
  const fill=r=>{
    if(!r||r.version!==1||r.edition!==m.checksum.slice(0,12)||!Array.isArray(r.choice)||r.choice.length!==4||
      !r.choice.every((n,i)=>Number.isInteger(n)&&n>=0&&n<(i===3?m.methods.length:pick[i].options.length)))throw Error('参数与当前图谱版本或范围不匹配。');
    pick.forEach((p,i)=>p.selectedIndex=r.choice[i]);selected=r.choice[3];
    redraw();info.textContent='已恢复复查条件，并用当前账号重新读取结果。'
  };
  load.addEventListener('change',async()=>{
    const f=load.files?.[0];load.value='';if(!f)return;
    try{
      if(f.size>4096)throw Error();
      const r=JSON.parse(await f.text());if(!api.current())return;
      fill(r)
    }catch{info.textContent='读取失败，请检查参数文件与图谱版本。'}
  });
  menu.append(action('下载复查参数',()=>void api.save('review-view.json',JSON.stringify(getView()),'application/json')),
    action('导出复查摘要',()=>{
      const [a,b,g]=getView().choice,f=m.fields.find(x=>x.a===a&&x.b===b);
      const {hits,k,target}=summarize(f,g,m.methods.length)[selected];
      const report=[m.title,m.date,pick.map(p=>p.selectedOptions[0].textContent).join(' / '),m.methods[selected],
        '命中 '+hits+' / '+k+'  ('+fraction(hits,k)+')','覆盖 '+hits+' / '+target+'  ('+fraction(hits,target)+')',buildLink()];
      void api.save('review-note.txt','\uFEFF'+report.join('\n'),'text/plain;charset=utf-8')
    }),action('复制成员链接',async()=>{
      link.value=buildLink();link.select();
      try{await navigator.clipboard.writeText(link.value);info.textContent='已复制，仅供登录成员使用。'}
      catch{info.textContent='链接已选中，请手动复制。'}
    }));
  repeat.append(menu,link,node('p','hint','也可导入成员发来的复查参数 JSON。'),load,info);
  const saved=/^#resources\/([a-f\d]{12})\/(\d{1,2}\.\d{1,2}\.\d{1,2}\.\d{1,2})$/i.exec(location.hash);
  if(saved){
    try{fill({version:1,edition:saved[1],choice:saved[2].split('.').map(Number)})}
    catch{info.textContent='链接与当前图谱不匹配。现显示默认选项。';repeat.open=true}
  }
  parent.append(panel,repeat,context);
  redraw();
}

function draw(canvas,f,group,method) {
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  c.clearRect(0,0,w,h);
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for (const [x,y] of [...f.points,...f.centers]) {
    x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
  }
  const scale=Math.min((w-52)/Math.max(1,x1-x0),(h-48)/Math.max(1,y1-y0));
  const xx=x=>(x-(x0+x1)/2)*scale+w/2;
  const yy=y=>(y-(y0+y1)/2)*scale+h/2;
  const layers=[[],[],[],[]];
  for(const p of f.points) {
    const inGroup=!group || (p[2]&2);
    const near=p[2]&1, chosen=p[3+group]&(1<<method);
    const layer=inGroup ? chosen ? near?3:2 : near?1:0 : 0;
    layers[layer].push(p);
  }
  function dots(pts,r,color,hollow=false) {
    c.beginPath();
    for(const [x,y] of pts) { c.moveTo(xx(x)+r,yy(y));c.arc(xx(x),yy(y),r,0,2*Math.PI); }
    if(hollow){c.strokeStyle=color;c.lineWidth=2.9;c.stroke();}
    else {c.fillStyle=color;c.fill();}
  }
  dots(layers[0],4.15,'#d5dedd');
  dots(layers[1],group?6:5.5,'#7669a5');
  dots(layers[2],group?8.5:6.8,'#d97320');
  dots(layers[3],group?8.5:6.8,'#00796f');
  dots(f.centers,10.8,'#152d31',true);
}

function calculator(parent,q,api) {
  const about=node('div','lib-about');
  about.append(node('h3','',q.title),node('p','',q.hint),node('p','lib-genes',q.columns.join('  ·  ')));
  const form=node('div','lib-form'), main=node('div','lib-main'),aside=node('aside','lib-aside');
  const fileLabel=node('label','lib-file','本机计数表');
  const file=node('input');file.type='file';file.accept='.csv,.tsv';
  fileLabel.append(file);
  const constraints=node('p','hint','UTF-8 CSV 或 TSV，最多 10 万行、12 MB。文件只在本页内存中处理。');
  const inputs=node('div','lib-inputs');
  const scope=picker(inputs,'分组排序',['按组织块','按组织块、脑区','按组织块、脑区和细胞类型'],2);
  const percent=picker(inputs,'复查比例',['前 5%','前 10%','前 20%'],1);
  const actions=node('div','lib-actions');
  const report=node('div','lib-report');report.setAttribute('role','status');
  let job=0,summary=null;
  function discard(){
    job++;report.replaceChildren();report.classList.remove('error');
    summary=null;download.hidden=true;shortlist.hidden=true;
  }
  function showResult(result,example){
    summary=result;
    report.append(node('h4','',(example?'示例数据':'本机数据')+' · '+fmt(result.groups)+' 组 · '+fmt(result.total)+' 行'),
      node('p','','复查名单含 '+fmt(result.selected)+' 行，已保留边界同分项。请按组查看 rank，并回到原图复核。'));
    const notes=[];
    if(result.tied)notes.push(result.tied+' 组有边界同分');
    if(result.small)notes.push(result.small+' 组少于 100 个观测值');
    if(result.flat)notes.push(result.flat+' 组分数完全相同');
    if(result.zero)notes.push(result.zero+' 个入选行自身计数全为零');
    if(notes.length)report.append(node('p','lib-warning',notes.join('，')+'。请谨慎解读排名。'));
    const fields=result.result[0],by=fields.indexOf('id'),prior=fields.indexOf('priority');
    const groups=new Map();
    for(const row of result.result.slice(1)){
      const tag=JSON.stringify(row.slice(0,by));
      if(!groups.has(tag))groups.set(tag,[]);
      if(row[prior])groups.get(tag).push(row);
    }
    const options=groups.size<=1000?Array.from(groups.entries()):[];
    if(!options.length)report.append(node('p','hint','分组数超过 1,000，请下载后按分组列筛选。'));
    const filters=node('div','lib-filter');
    const select=picker(filters,'导出复查名单',['全部分组 · '+fmt(result.selected)+' 行',
      ...options.map(([key,items])=>JSON.parse(key).join(' / ')+' · '+fmt(items.length)+' 行')]);
    function selectGroup(){
      const entry=options[select.selectedIndex-1];
      summary.reviews=entry?entry[1]:result.result.slice(1).filter(r=>r[prior]===1);
      shortlist.textContent='下载复查名单 · '+fmt(summary.reviews.length)+' 行';
    }
    select.addEventListener('change',selectGroup);
    report.append(filters);selectGroup();
    download.hidden=false;shortlist.hidden=false;
  }
  async function run(example) {
    discard();
    const current=job;
    try{
      let table;
      if (example) {
        file.value='';
        table=exampleTable(q);
      } else {
        const chosen=file.files?.[0];
        if(!chosen || !/\.(csv|tsv)$/i.test(chosen.name)) throw Error('请选择 CSV 或 TSV 计数表，也可先运行示例。');
        if(chosen.size>12*1024*1024)throw Error('文件超过 12 MB，请按完整组织块拆分。');
        const text=await chosen.text();
        if(!api.current() || current!==job) return;
        table=readTable(text,/\.tsv$/i.test(chosen.name));
      }
      const result=rankTable(table,q,scope.selectedIndex,[.05,.1,.2][percent.selectedIndex]);
      if(api.current() && current===job)showResult(result,example);
    } catch(error) {
      if(api.current() && current===job) {
        report.textContent=error.name==='Error'?error.message:'未能解析表格，请检查格式和文件。';
        report.classList.add('error');
      }
    }
  }
  const shortlist=action('下载复查名单',()=>{
    if(summary)void api.save('review-list.csv',asCSV([summary.result[0],...summary.reviews]),'text/csv;charset=utf-8');
  },'primary');
  shortlist.hidden=true;
  const download=action('下载完整排序 CSV',()=>{
    if (summary)void api.save('ranked.csv',asCSV(summary.result),'text/csv;charset=utf-8');
  },'primary');
  download.hidden=true;
  for (const control of [scope,percent,file])control.addEventListener('change',discard);
  actions.append(action('试算本机表格',()=>void run(false),'primary'),action('运行示例',()=>void run(true)),
    action('清空',()=>{file.value='';discard();}));
  const output=node('div','lib-actions');
  download.classList.remove('primary');output.append(shortlist,download);
  main.append(node('h4','','网页试算 · 仅用细胞自身计数'),fileLabel,constraints,inputs,actions,report,output);
  const example=action('下载示例 CSV',()=>void api.save('example.csv',asCSV(exampleTable(q)),'text/csv;charset=utf-8'));
  const script=action('下载本地脚本',()=>void api.save('review.py',replayScript(q),'application/octet-stream'));
  const tools=node('div','lib-actions');tools.append(example,script);
  aside.append(node('h4','','本地复算 · 包含坐标邻域'),node('p','',q.demo),tools,
    node('p','','将两个文件保存在同一目录。在装有 NumPy、pandas 和 SciPy 的 Python 3.11 环境中运行'),
    node('pre','lib-command','python3 review.py example.csv ranked.csv --mode neighbor --within region celltype --fraction 0.10'),
    node('p','',q.check),node('p','hint','结果保存在 ranked.csv，priority 为 1 的行进入复查名单。再次运行时请换一个输出文件名。'));
  form.append(main,aside);
  const use=node('div','lib-use');
  use.append(node('h4','','换用自己的数据'),node('p','',q.note),
    node('p','','按脑区分组时须有 region 列，按细胞类型分组时再加 celltype 列。只按组织块排序时可省略这两列。邻域法要求每个连续组织块内有完整的 x、y 坐标，两个方向尺度一致。建图前保留全部细胞。'),
    node('p','hint','脚本按组织块构建 Delaunay 三角网，对 log1p 计数连同自身做两轮邻域平均，再计算线性分数。阈值控制复查工作量。即使没有病变，按比例排序也会选出候选。'));
  parent.append(about,form,use);
}

function reading(parent,m,api) {
  parent.append(node('h3','','读图与应用'));
  const notes=node('div','lib-reading');
  for(const [title,text] of m.readings){
    const box=node('section');
    box.append(node('h4','',title),node('p','',text));
    notes.append(box);
  }
  const cite=node('section','lib-sources');
  cite.append(node('h3','','论文与数据来源'),node('p','',m.citation),node('p','',m.credits));
  const links=node('div','lib-links');
  for (const [label,url] of m.links) {
    const a=node('a','',label+' ↗');
    a.href=url;a.target='_blank';a.rel='noreferrer noopener';a.referrerPolicy='no-referrer';
    links.append(a);
  }
  cite.append(links);
  const tools=node('div','lib-actions');
  tools.append(action('下载原图 PNG',e=>void api.downloadPlate(e.currentTarget)),node('span','hint',m.figureLabel));
  parent.append(notes,cite,tools);
}

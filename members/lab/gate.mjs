// The catalog is mounted only after the current portal session has passed its server-side invitation check.
const identity=a=>a&&JSON.stringify([a.role,a.member_id,a.email]);
export const toolHash=()=>/^#tools(?:\/[a-z-]+)?$/.test(location.hash);
export const atlasHash=()=>/^#resources(?:\/[a-f0-9]{12}\/\d{1,2}(?:\.\d{1,2}){3})?$/i.test(location.hash);
export function toolsGate(root,state){
 let serial=0,verify=()=>{},stamp='',listeners=[],timer,dirty=false,urls=new Set;
 const hidden=()=>{root.classList.add('tl-locked');root.inert=true};
 const unlock=()=>{root.classList.remove('tl-locked');root.inert=false};
 function close(){
  serial++;clearInterval(timer);
  for(const cleanup of listeners.splice(0))cleanup();
  for(const u of urls)URL.revokeObjectURL(u);urls.clear();
  root.replaceChildren();delete root.dataset.route;root.removeAttribute('aria-busy');unlock();verify=()=>{};stamp='';dirty=false
 }
 function fail(text){
  close();
  const note=document.createElement('p'),retry=document.createElement('button');
  note.className='notice error';note.setAttribute('role','alert');note.textContent=text;
  retry.type='button';retry.textContent='重新核对成员资格';retry.onclick=()=>open();
  root.append(note,retry)
 }
 async function open(){
  if(root.hidden||!state.self?.account)return;
  close();stamp=location.hash;
  const id=stamp.split('/')[1]||'',ticket=serial,gen=state.generation,who=identity(state.self.account);
  const current=()=>ticket===serial&&gen===state.generation&&who===identity(state.self?.account)&&!root.hidden;
  const rpc=async(name,args={})=>{
   if(!current())throw Error('请重新登录。');
   const req=state.client.rpc(name,args);
   return typeof req.abortSignal==='function'&&typeof AbortSignal.timeout==='function'?req.abortSignal(AbortSignal.timeout(18000)):req
  };
  let pending;
  const ensure=()=>{
   if(!current())return Promise.resolve(false);
   if(!pending)pending=(async()=>{
    let alarm;
    try{
     const res=await Promise.race([rpc('portal_self'),new Promise((_,reject)=>{alarm=setTimeout(()=>reject(Error('timeout')),20000)})]);
     if(!current())return false;
     if(res.error||identity(res.data?.account)!==who)throw Error();
     if(!document.hidden)unlock();return true
    }catch{if(current())fail('成员资格核对未通过或连接中断。请检查网络与登录状态。');return false}
    finally{clearTimeout(alarm);pending=null}
   })();return pending
  };
  const api={current,ensure,rpc,admin:state.self.account.role==='admin',onClose:f=>listeners.push(f),demo:false,
   download(title,name,produce,mime,tag=true,cls=''){
    const b=document.createElement('button');b.type='button';b.textContent=title;b.className=cls;
    b.onclick=async()=>{
     if(!current())return;const demo=api.demo;
     b.disabled=true;b.textContent='准备文件…';
     try{
      if(!await ensure()||!b.isConnected||!current())return;
      const body=await produce();
      if(!current()||!b.isConnected)return;
      const blob=body instanceof Blob?body:new Blob([body],{type:mime});
      const url=URL.createObjectURL(blob);urls.add(url);const a=document.createElement('a');
      a.href=url;a.download=(tag&&demo?'DEMO-':'')+name;a.rel='noopener';root.append(a);a.click();a.remove();
      setTimeout(()=>{URL.revokeObjectURL(url);urls.delete(url)},30000)
     }catch(e){
      if(current()&&b.isConnected){
       const note=document.createElement('p');note.className='tl-warn';note.setAttribute('role','alert');note.textContent='导出未完成。'+(e.message||'请重试。');b.after(note)
      }
     }finally{b.disabled=false;b.textContent=title}
    };return b
   }
  };
  root.setAttribute('aria-busy','true');
  const busy=document.createElement('p');busy.className='notice';busy.textContent='正在核对成员权限…';root.append(busy);
  if(!await ensure())return;
  try{
   const lab=await import('./hub.mjs?v=1');if(!current())return;
   lab.paint(root,api,id);root.removeAttribute('aria-busy');
   if(id)window.scrollTo(0,0);
   verify=()=>void ensure();timer=setInterval(()=>{if(!document.hidden)verify()},90000);
   if(document.hidden)hidden()
  }catch{if(current())fail('未能加载工具。请刷新工作台或检查网络连接。')}
 }
 root.addEventListener('input',e=>{if(e.isTrusted&&e.target.closest('.tl-work')&&e.target.type!=='search')dirty=true});
 root.addEventListener('click',e=>{if(dirty&&e.target.closest('a.tl-link')&&!confirm('切换工具将清除本页未导出的内容。确认离开？'))e.preventDefault()});
 document.addEventListener('visibilitychange',()=>{if(root.hidden||!stamp)return;if(document.hidden)hidden();else verify()});
 window.addEventListener('pagehide',close);
 window.addEventListener('pageshow',e=>{if(e.persisted&&!root.hidden&&state.self)void open()});
 return {open,close,verify:()=>verify(),dirty:()=>dirty,address:()=>stamp}
}

import {csv,records,required,requireThat,isoDate,trim,unique} from './tables.mjs?v=2';
import {node,box,notice,action,hint,field,select,form,values,formShell,importBox,metric,report,table} from './ui.mjs?v=2';
import {today} from './records.mjs?v=2';
const types={booking:'预约',service:'维护',fault:'报修'};
const cn=x=>x?new Date(new Date(x).getTime()+28800000).toISOString().slice(0,16).replace('T',' '):'未定';
const time=x=>{requireThat(/^\d{4}-\d\d-\d\d[T ](?:[01]\d|2[0-3]):[0-5]\d$/.test(x)&&isoDate(x.slice(0,10)),'使用 YYYY-MM-DD HH:MM 格式的北京时间。');return new Date(x.replace(' ','T')+':00+08:00').toISOString()};
const slot=(v,live=false)=>{
 const start=time(v.start),end=time(v.end);requireThat(start<end,'结束必须晚于开始。');
 if(live)requireThat(Date.parse(start)>Date.now(),'开始时间需晚于当前时间。');return {start,end}
};
export function overlaps(a,b){return a.start<(b.end||'9999')&&(a.end||'9999')>b.start}
const equipmentKey=s=>s.normalize('NFKC').toLowerCase().replace(/\s/g,'');
const equipmentName=(a,b)=>equipmentKey(a)===equipmentKey(b);
const released=x=>['已取消','已修复'].includes(x.type);
export function dayGaps(items,date){
 const open=Date.parse(time(date+' 00:00')),end=open+86400000;
 const spans=items.filter(x=>!x.closed&&!released(x)).map(x=>[Date.parse(x.start),x.end?Date.parse(x.end):Infinity]).sort((a,b)=>a[0]-b[0]);
 const gaps=[];let cursor=open;
 const push=(a,b)=>{if(b>a)gaps.push({start:new Date(a).toISOString(),end:new Date(b).toISOString(),minutes:(b-a)/60000})};
 for(const [a,b] of spans){if(a>=end)break;if(b<=cursor)continue;push(cursor,a);cursor=Math.max(cursor,b);if(cursor>=end)break}
 push(cursor,end);return gaps
}
function showGaps(target,items,date,min=0){
 const open=dayGaps(items,date).filter(s=>s.minutes>=min);
 const info=node('div','tl-block',node('h3','','当日未占用时段 · 北京时间'),hint((min?'仅列出能容纳 '+min+' 分钟的空档。':'')+'结果依据当前记录，含非工作时间。请另核对仪器开放时段、使用资格及最新安排。'));
 info.append(open.length?table([['开始','结束','可用分钟'],...open.map(x=>[cn(x.start),cn(x.end),x.minutes])],40):hint('当前日期无符合条件的空档。'));
 target.append(info)
}
const calendarRows=items=>[['仪器','开始','结束','类型','登记编号','备注'],...items.map(x=>[x.equipment,cn(x.start),cn(x.end),x.type,x.who,x.note])];
export function scheduleFrom(t){
 const items=[];
 for(const row of records(t,{label:'仪器|Equipment',start:'开始|start',end:'结束|end',type:'类型|type','id?':'登记编号|ID','note?':'备注|note'})){
  const type=required(row.type,'类型');
  requireThat(['预约','维护','停用','报修','申请','已取消','已修复'].includes(type),'第 '+row.line+' 行类型需为预约、维护、停用、报修、申请、已取消或已修复。');
  const start=time(row.start),end=row.end&&row.end!=='未定'?time(row.end):null;
  requireThat(end?end>start:['报修','停用'].includes(type),'第 '+row.line+' 行的起止时间不完整。');
  items.push({equipment:required(row.label,'仪器'),who:row.id,note:row.note,type,start,end})
 }
 return items
}
function localPlanner(parent,api,sole){
 const master=sole?box('tl-sub'):node('details','tl-sub',node('summary','','导入排期表或生成线下申请单'));
 parent.append(master);
 const s=formShell(master,api);let has=false;
 s.head.append(hint('本机排期只依据手头表格核对冲突。导出的申请需由仪器管理员确认，不会占用线上时段。请用设备统一名称和登记编号，不填写实验数据。'));
 const date=today(),example='仪器,开始,结束,类型,登记编号,备注\n示例仪器 A,'+date+' 09:00,'+date+' 11:00,预约,R01,\n示例仪器 A,'+date+' 14:00,'+date+' 15:00,维护,M01,';
 const file=importBox(s.head,api,{title:'已有排期（可选，北京时间）',example,onChange:t=>{has=!!t;s.invalidate()}});
 const layout=box('tl-grid');s.head.append(layout);
 const c=form(layout,[['equipment','仪器名称'],['type','申请类型',['预约','报修']],['who','申请编号或组内代号'],['start','开始 / 故障发现时间','datetime-local'],['end','结束（报修可空）','datetime-local'],['note','故障说明或备注']]);
 const go=s.run('检查时段并生成申请',out=>{
  const items=has?scheduleFrom(file.get()):[],v=values(c);
  const want=v.type==='预约'?{...v,...slot(v),type:'申请'}:{...v,start:time(v.start),end:v.end?slot(v).end:null};
  required(v.equipment,'仪器名称');required(v.who,'申请编号或代号');if(v.type==='报修')required(v.note,'故障说明');
  const all=items.filter(i=>equipmentName(i.equipment,want.equipment));
  const conflict=all.filter(i=>!released(i)&&overlaps(i,want));
  const warn=v.type==='预约'&&conflict.length;
  out.append(notice(warn?'与 '+conflict.length+' 条记录冲突，请核对时段。':!has?'未提供排期表，当前只生成待确认的申请单。':v.type==='报修'?'已生成本机报修记录，需另行登记。':!all.length?'此表中未找到同名仪器。':'所导入表格中未发现冲突，仍需管理员确认。',true));
  if(all.length)report(out,api,'该仪器的已登记时段',calendarRows(all),'existing-slots');
  if(conflict.length)report(out,api,'时间重合记录',calendarRows(conflict),'overlaps');
  if(all.length&&v.type==='预约')showGaps(out,all,v.start.slice(0,10),(Date.parse(want.end)-Date.parse(want.start))/60000);
  if(!warn){
   report(out,api,v.type==='预约'?'待确认申请':'待处理故障单',calendarRows([want]),'equipment-request');
   if(has)report(out,api,'附申请的排期草表',calendarRows([...items,want].sort((a,b)=>a.start.localeCompare(b.start))),'schedule-draft')
  }
 });
 s.run('查看指定日空档',out=>{
  const items=scheduleFrom(file.get()),v=values(c);
  const all=items.filter(i=>equipmentName(i.equipment,required(v.equipment,'仪器名称')));
  requireThat(all.length,'排期表内没有这台仪器，请核对名称。');
  requireThat(v.start,'请在开始时间选择要查看的日期。');
  showGaps(out,all,v.start.slice(0,10));report(out,api,'依据的排期记录',calendarRows(all),'existing-slots')
 },'');
 if(api.admin){
  const help=node('details','tl-sub',node('summary','','管理本地排期副本 · 管理员'));
  const auth=form(help,[['confirmed','我已核实设备使用资格、排期版本及处理权限','check']]);
  help.append(hint('通过上方排期表导入含“申请”的草表。选择记录处理后请另存新版本。此副本不会写入共享日历。'));
  const manual=s.run('处理排期副本',out=>{
   requireThat(auth.confirmed.checked,'请先核对资格及排期版本。');
   const items=scheduleFrom(file.get());
   const choices=items.map((x,i)=>[i,[x.equipment,x.type,cn(x.start),x.who].join('　')]).filter(([i])=>!released(items[i]));
   requireThat(choices.length,'没有可处理的记录。');
   const choice=select(choices),area=box('');
   const controls=box('tl-grid'),v=form(controls,[['memo','确认、取消或修复说明']]);
   const buttons=box('tl-actions');
   const paint=()=>{
    const index=Number(choice.value),item=items[index];area.replaceChildren();buttons.replaceChildren();
    for(const type of item.type==='申请'?['预约','已取消']:['报修','停用'].includes(item.type)?['已修复']:['已取消']){
     const title=type==='预约'?'确认本地预约':type==='已修复'?'登记恢复时间':'取消本地记录';
     buttons.append(action(title,async()=>{
      if(!await api.ensure()||!area.isConnected)return;
      try{
       const revised=reviseSchedule(items,index,type,values(v).memo);area.replaceChildren(notice('已生成本地副本，尚未保存。下载后请以最新文件为准。',false));
       report(area,api,'本地处理回执',calendarRows([revised[index]]),'local-receipt');
       report(area,api,'更新后的完整排期副本',calendarRows(revised),'schedule-updated')
      }catch(e){area.replaceChildren(notice(e.message))}
     }))
    }
   };
   choice.onchange=paint;v.memo.oninput=()=>area.replaceChildren();paint();
   out.append(field('当前文件中的记录',choice),controls,buttons,area)
  },'');
  help.append(manual);s.head.append(help)
 }
 s.bar.append(action('运行冲突示例',()=>{file.demo();for(const [k,x] of Object.entries({equipment:'示例仪器 A',type:'预约',who:'R02',start:date+'T10:00',end:date+'T11:30',note:''}))c[k].value=x;go.click()}))
}
export function reviseSchedule(items,i,type,memo,now=new Date().toISOString()){
 const x=items[i];required(memo,'处理说明');
 requireThat(x&&!released(x),'原记录不存在或已关闭。');
 const fault=['报修','停用'].includes(x.type);
 requireThat(fault?type==='已修复':type==='已取消'||(type==='预约'&&x.type==='申请'),'此记录不适用该操作。');
 if(type==='预约'){
  requireThat(x.start>now,'已过开始时间，不能事后确认预约。');
  requireThat(!items.some((y,j)=>j!==i&&equipmentName(y.equipment,x.equipment)&&!released(y)&&overlaps(x,y)),'与排期中其他记录重叠。未生成确认单。')
 }
 if(fault)requireThat(cn(now)>cn(x.start),'恢复时间应晚于故障开始时间，最小记录单位为分钟。');
 const revised={...x,type,note:[x.note,x.type+' → '+type+'　'+cn(now)+'　'+memo].filter(Boolean).join(' / ')};
 if(fault)revised.end=now;
 return items.map((r,j)=>j===i?revised:r)
}
function message(e){
 if(e?.code==='23P01')return '刚选的时段已被占用，请刷新并重选。';
 if(e?.code==='23505')return '此仪器已登记，请核对名录。';
 const msg={invalid_period:'起止时间无效，请刷新日期。',instrument_unavailable:'设备停用或有未解决故障。',operator_required:'请联系管理员开通该仪器资格。',unknown_member:'未找到启用中的成员邮箱。',cannot_close_item:'无权操作或该记录已处理。',note_too_long:'说明请控制在 360 字以内。'};
 return msg[e?.message]||'共享日历未完成本次操作。请刷新日历核对，勿重复提交。'
}
export function calendarPage(parent,api){
 const live=box('tl-card'),planner=box('');parent.append(live,planner);
 let model=null,selected='',busy=false,localStarted=false;
 const admin=api.admin;
 async function transact(op='list',args={}){
  if(busy||!api.current())return;busy=true;
  const noticeBox=live.querySelector('.tl-cal-msg');
  if(noticeBox)noticeBox.textContent=op==='list'?'正在读取共享日历…':'正在核对时段与权限…';
  try{
   if(!await api.ensure())return;
   const {data,error}=await api.rpc('lab_calendar',{p_command:op,p_args:args});
   if(!api.current())return;
   if(error)throw error;
   requireThat(data?.version===1&&Array.isArray(data.instruments)&&Array.isArray(data.events),'无效日历');
   model=data;if(data.equipment)selected=String(data.equipment);
   render(op==='list'?'':op==='booking'?'预约已确认，编号 '+data.changed:op==='fault'?'报修已登记，新的预约已暂停。':'已更新共享日历。');
   if(!localStarted){localStarted=true;localPlanner(planner,api,false)}
  }catch(e){
   if(!api.current())return;
   if(!model){
    const absent=['PGRST202','42883'].includes(e?.code);
    live.replaceChildren(notice(absent?'共享日历尚未接通。当前可核对已有排期，生成预约申请和报修单。':'目前未能读取共享日历。下方本机核对不代表预约成功。'),action('重新连接共享日历',()=>transact()));
    if(!localStarted){localStarted=true;localPlanner(planner,api,true)}
   }else{
    const el=live.querySelector('.tl-cal-msg');el.replaceChildren(notice(message(e)));el.scrollIntoView({block:'nearest'})
   }
  }finally{busy=false}
 }
 function render(status=''){
  const alert=box('tl-cal-msg');alert.setAttribute('aria-live','polite');if(status)alert.append(notice(status,false));
  const ops=box('tl-actions',action('刷新日历',()=>transact()));
  const title=box('tl-split',node('h3','','共享日历 · 北京时间'),ops);
  live.replaceChildren(title,hint('其他成员仅可见占用时段和设备状态。说明只供本人及管理员查看。报修会暂停新预约，请勿填写课题内容。'),alert);
  const list=model.instruments,items=model.events;
  if(admin){
   const add=node('details','tl-sub',node('summary','','登记新仪器')),g=box('tl-grid');
   const fields=form(g,[['label','仪器全称或编号'],['restricted','需要管理员逐人授权','check',true]]);
   add.append(g,action('登记仪器',()=>{const v=values(fields);if(!v.label||v.label.length>80){alert.replaceChildren(notice('请填入 1–80 字的仪器名称。'));return}transact('register',v)}));
   live.append(add);if(!list.length)add.open=true
  }
  if(!list.length){live.append(hint('尚未登记仪器。管理员登记设备后会在这里显示。'));return}
  if(!list.some(i=>String(i.id)===selected))selected=String(list[0].id);
  const choice=select(list.map(i=>[i.id,i.label]),selected);choice.onchange=()=>{selected=choice.value;render()};
  const eq=list.find(i=>String(i.id)===selected),equipment=eq.id;
  const mine=items.filter(e=>e.equipment===equipment),active=mine.filter(e=>!e.closed&&(!e.end||Date.parse(e.end)>Date.now()));
  live.append(field('仪器',choice),metric(['设备状态',!eq.enabled?'停用':eq.fault?'故障':'开放'],['本人权限',eq.permitted?'可预约':'待授权'],['当前及后续占用',active.filter(e=>e.end).length]));
  const vacancy=box(''),day=node('input');day.type='date';day.value=today();
  day.onchange=()=>{vacancy.replaceChildren();if(isoDate(day.value))showGaps(vacancy,mine,day.value)};
  const dates=node('details','tl-sub',node('summary','','查看指定日空档'),field('查询日期',day),vacancy);
  dates.ontoggle=()=>{if(dates.open)day.onchange()};live.append(dates);
  const entry=box('tl-grid'),f=form(entry,[['type','事项',Object.entries(types).filter(([k])=>admin||k!=='service')],
   ['start','起始时间','datetime-local'],['end','结束时间','datetime-local'],['note','说明（报修必填）','text','','最多 360 字']]);
  const send=action('确认预约',()=>{
   try{
    const v=values(f),args={equipment,note:v.note};
    if(v.type==='fault'){required(v.note,'报修说明');requireThat(v.note.length<=360,'说明不得超过 360 字。')}
    else Object.assign(args,slot(v,true));
    if(!confirm(eq.label+'　'+types[v.type]+'\n'+(v.type==='fault'?'提交后暂停新预约。':cn(args.start)+' 至 '+cn(args.end))+'\n确认写入共享日历？'))return;
    void transact(v.type,args)
   }catch(e){alert.replaceChildren(notice(e.message))}
  },'primary');
  function update(){const op=f.type.value;f.start.parentElement.hidden=f.end.parentElement.hidden=op==='fault';send.textContent='确认'+types[op];send.disabled=op==='booking'&&(!eq.enabled||eq.fault||!eq.permitted)}
  f.type.onchange=update;update();
  live.append(entry,box('tl-actions',send),node('h3','','时段与故障'));
  if(!active.length)live.append(hint('暂无占用记录，请同时核对设备状态与本人权限。'));
  for(const e of active){
   const row=box('tl-row',node('p','',types[e.type]+'　'+cn(e.start)+(e.end?' 至 '+cn(e.end):'')+'　'+(e.mine?'本人':e.by||'')+' '+(e.detail||'')));
   if(e.type==='fault'&&admin)row.append(action('登记修复',()=>{const note=trim(prompt('填写修复记录。确认后结束本条故障。'));if(note)transact('resolve',{equipment,event:e.id,note})}));
   else if(e.type!=='fault'&&(admin||e.mine))row.append(action('取消该时段',()=>{if(confirm('确认取消该时段？'))transact('cancel',{equipment,event:e.id})}));
   live.append(row)
  }
  const history=mine.filter(e=>e.closed||e.end&&Date.parse(e.end)<Date.now());
  if(history.length){
   const pane=node('details','tl-sub',node('summary','','近期历史与维修记录'));
   report(pane,api,'近 60 天',[['事项','起始','结束','状态','说明','处理'],...history.map(e=>[types[e.type],cn(e.start),cn(e.end),e.closed?(e.type==='fault'?'已修复':'已取消'):'已结束',e.detail||'',e.resolution||''])],'equipment-history');live.append(pane)
  }
  if(admin){
   const more=node('details','tl-sub',node('summary','','管理设备与使用资格')),g=box('tl-grid'),c=form(g,[['email','成员登记邮箱','email']]);
   more.append(g,hint('已授权　'+(eq.operators||[]).join('、')),box('tl-actions',...[true,false].map(grant=>action(grant?'授予资格':'撤销资格',()=>{
    if(c.email.value&&c.email.checkValidity()&&confirm((grant?'授权给 ':'撤销 ')+c.email.value+' 的使用资格？'))transact('operator',{equipment,email:c.email.value,grant})
   })),action(eq.enabled?'暂停预约':'恢复设备',()=>{if(confirm('确认调整设备启用状态？'))transact('enabled',{equipment,value:!eq.enabled})}),
   action(eq.restricted?'改为全员可约':'改为按名单预约',()=>{if(confirm('确认修改此仪器预约权限？'))transact('restrict',{equipment,value:!eq.restricted})})));
   live.append(more)
  }
 }
 live.append(hint('正在读取共享日历…'));void transact()
}

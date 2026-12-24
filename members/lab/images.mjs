import {decodeTiff} from '../vendor/local-formats.mjs';
import {trim,records,number,integer,required,numeric,groupBy,unique,key,requireThat,matchColumn} from './tables.mjs?v=2';
import {box,node,hint,notice,action,report,metric,formShell,form,values,importBox,setupSheet,fileLabel} from './ui.mjs?v=2';
function omeMeta(raw,page){
 if(!raw||!/<(?:\w+:)?OME\b/.test(raw)||/<!DOCTYPE|<!ENTITY/i.test(raw))return {};
 const doc=new DOMParser().parseFromString(raw,'application/xml');
 const get=(el,k)=>Array.from(el.getElementsByTagNameNS('*',k));
 const pix=get(doc,'Pixels');
 const px=pix.length===1?pix[0]:pix.find(el=>get(el,'TiffData').some(d=>d.hasAttribute('IFD')&&+d.getAttribute('IFD')===page&&+d.getAttribute('PlaneCount')===1));
 if(!px)return {};
 const n=get(px,'TiffData'),d=n.find(t=>+t.getAttribute('IFD')===page&&+t.getAttribute('PlaneCount')===1);
 const planes=get(px,'Plane');
 const plane=d?planes.find(r=>['C','T','Z'].every(k=>+(d.getAttribute('First'+k)||0)===+r.getAttribute('The'+k))):planes.length===1&&page===0?planes[0]:null;
 const chan=get(px,'Channel'),ch=plane?chan[+plane.getAttribute('TheC')]:chan.length===1?chan[0]:null;
 const val=(el,k,mult)=>{
  if(!el?.hasAttribute(k))return '';
  const unit=el.getAttribute(k+'Unit'),x=+el.getAttribute(k);
  if(!Number.isFinite(x)||x<=0)return '';
  return !unit?x*mult.default:Object.hasOwn(mult,unit)?x*mult[unit]:''
 };
 const um={default:1,'µm':1,'μm':1,um:1,nm:.001,mm:1000,m:1e6};
 return {x:val(px,'PhysicalSizeX',um),y:val(px,'PhysicalSizeY',um),exposure:val(plane,'ExposureTime',{default:1000,s:1000,ms:1,'µs':.001}),channel:ch?.getAttribute('Name')||'',bits:px.getAttribute('SignificantBits')||''}
}
export function measureTiff(buffer,page=0,clip=null){
 const bytes=new Uint8Array(buffer);requireThat(bytes.byteLength<=64*1024*1024,'单张 TIFF 不能超过 64 MB。');
 const first=decodeTiff(bytes,{ignoreImageData:true,pages:[0]})[0],meta=page?decodeTiff(bytes,{ignoreImageData:true,pages:[page]})[0]:first;
 requireThat(meta&&[8,16].includes(meta.bitsPerSample)&&meta.sampleFormat===1&&[1,3,4].includes(meta.samplesPerPixel),'支持无符号 8/16 位灰度或 RGB TIFF。其他格式请使用导出的元数据表。');
 requireThat(meta.size*meta.samplesPerPixel<=32000000,'选中平面的像素过多，请导出元数据表。');
 requireThat(meta.planarConfiguration!==2&&[0,1,2].includes(meta.type),'当前不支持分平面 RGB 或索引色。');
 const pic=decodeTiff(bytes,{pages:[page]})[0];
 const om=omeMeta(first.imageDescription,page);
 const bits=om.bits?integer(om.bits,'有效位深',1,pic.bitsPerSample):pic.bitsPerSample;
 const top=clip==null?2**bits-1:integer(clip,'饱和阈值',1,2**pic.bitsPerSample-1);
 const colors=pic.samplesPerPixel===1?['Gray']:['R','G','B'],arr=pic.data,rows=[];
 requireThat(arr.length===pic.size*pic.samplesPerPixel&&pic.size>0,'像素数量与图像大小不符。');
 for(const [k,label] of colors.entries()){
  let min=Infinity,max=-Infinity,sat=0;
  for(let i=k;i<arr.length;i+=pic.samplesPerPixel){const x=arr[i];if(x<min)min=x;if(x>max)max=x;if(x>=top)sat++}
  rows.push({channel:colors.length===1?(om.channel||label):label,width:pic.width,height:pic.height,bits:pic.bitsPerSample,x:om.x??'',y:om.y??'',exp:om.exposure??'',min,max,clip:top,sat:100*sat/pic.size})
 }
 return rows
}
export function microscopyPage(p,api){
 const s=formShell(p,api);
 s.head.append(hint('选择一种输入。直接读取每个 TIFF 指定页的原始数字值，或核对仪器导出的参数表。不同曝光、像素尺寸和饱和比例按通道比较，不修改原图。'));
 const opt=box('tl-grid');s.head.append(opt);
 const cfg=form(opt,[['route','数据来源',[['pixels','TIFF / OME-TIFF'],['meta','元数据表']]],['index','每个文件读取页码（从 1 起）','number','1'],['clip','数字饱和阈值','number','','默认按有效位深或存储位深']]);
 const files=fileLabel('选择 TIFF，可多选','.tif,.tiff',true),msg=hint('单文件 ≤ 64 MB，最多 40 个。多层图像仅核对指定页。');
 const pixel=box('tl-actions',files.label,msg),tab=box('');
 const identity=node('details','tl-sub',node('summary','','按文件名关联组别与通道（可选）'));
 let linked=false;
 identity.append(hint('对应表必填 File、Group。灰度图可填 Channel，同名文件请先整理。原始通道和用户标记分别保留。'));
 const mapping=importBox(identity,api,{title:'文件对应表',onChange:t=>{linked=!!t;s.invalidate()}});
 s.head.append(pixel,identity,tab);
 files.el.onchange=()=>{msg.textContent='已选 '+files.el.files.length+' 个文件';api.demo=false};
 const meta=importBox(tab,api,{title:'采集参数表',example:'File,Group,Channel,Width,Height,Bits,Pixel_um,Exposure_ms,Saturated_pct\nA.tif,A,Ch1,1024,1024,16,0.31,60,0\nB.tif,B,Ch1,1024,1024,16,0.31,85,0.28',onChange:s.invalidate});
 function change(){const read=cfg.route.value==='pixels';tab.hidden=read;pixel.hidden=identity.hidden=!read;cfg.index.parentElement.hidden=cfg.clip.parentElement.hidden=!read;api.demo=false;s.invalidate()}
 cfg.route.onchange=change;change();
 const go=s.run('核对采集参数',async(out,fresh)=>{
  const v=values(cfg),rows=[],warnings=[];
  if(v.route==='pixels'){
   const list=Array.from(files.el.files);
   requireThat(list.length>=1&&list.length<=40,'请选择 1–40 张 TIFF。');
   const page=integer(v.index,'页码',1,5000);
   const ids=new Map;
   if(linked){
    requireThat(unique(list.map(f=>f.name)).length===list.length,'文件名重复，不能唯一匹配对应表。');
    for(const r of records(mapping.get(),{file:'File|文件名|文件',group:'Group|组别','channel?':'Channel|通道'})){
     required(r.file,'对应表第 '+r.line+' 行文件名');required(r.group,'对应表第 '+r.line+' 行组别');
     requireThat(!ids.has(r.file),'对应表文件名重复，无法唯一匹配。');ids.set(r.file,r);
     if(!list.some(f=>f.name===r.file))warnings.push([r.file,r.channel,'对应表列出但未选中该文件'])
    }
   }
   for(const f of list){
    if(!fresh())return;
    try{requireThat(f.size>0&&f.size<=64*1024*1024,'文件为空或超过 64 MB。');const data=measureTiff(await f.arrayBuffer(),page-1,v.clip||null);
     const id=ids.get(f.name);
     if(linked&&!id)warnings.push([f.name,'','对应表缺少该文件，组别留空']);
     if(data.length!==1&&id?.channel)warnings.push([f.name,'','RGB 多通道保留原始通道，未套用单通道标记']);
     for(const m of data){
      const label=data.length===1&&id?.channel?id.channel:m.channel;
      if(label!==m.channel&&m.channel!=='Gray')warnings.push([f.name,m.channel,'指定的通道名称与文件中不同，请核对']);
      rows.push({...m,file:f.name,channel:label,rawChannel:m.channel,group:id?.group||'',index:page})
     }}
    catch(e){warnings.push([f.name,'读取失败',/[\u4e00-\u9fff]/.test(e.message)?e.message:'页码、位深或压缩格式不受支持，请改用元数据表。'])}
   }
  }else{
   const t=meta.get();api.demo=t.demo;
   const data=records(t,{file:'File|文件名|文件',group:'Group|组别',channel:'Channel|通道',width:'Width|宽度',height:'Height|高度',bits:'Bits|位深','x?':'Pixel_um|PixelX_um|像素尺寸','y?':'PixelY_um','exp?':'Exposure_ms|曝光时间','sat?':'Saturated_pct|饱和比例'});
   for(const e of data){
    if(matchColumn(t,'Pixel_um|像素尺寸')>=0&&!e.y)e.y=e.x;
    for(const k of ['width','height','bits','x','y','exp','sat']){
     if(e[k]!=='')e[k]=number(e[k],'行 '+e.line+' 的 '+k,k==='sat'?0:Number.MIN_VALUE,k==='sat'?100:Infinity)
    }
    rows.push(e)
   }
  }
  const results=[['文件','组别','页码','通道','宽 px','高 px','位深','X µm/px','Y µm/px','曝光 ms','最小值','最大值','阈值','饱和 %','原通道']];
  for(const r of rows){
   results.push([r.file,r.group,r.index,r.channel,r.width,r.height,r.bits,r.x,r.y,r.exp,r.min,r.max,r.clip,r.sat,r.rawChannel||r.channel]);
   const missing=['file','group','channel','x','y','exp','width','height','bits','sat'].filter(k=>r[k]===''||r[k]==null);
   if(missing.length)warnings.push([r.file,r.channel,'待补参数 '+missing.join('、')]);
   if(r.sat>0)warnings.push([r.file,r.channel,'存在达到数字上限的像素，请核对原始动态范围。'])
  }
  for(const [ch,arr] of groupBy(rows,r=>r.channel))for(const [k,label] of Object.entries({x:'横向像素尺寸',y:'纵向像素尺寸',exp:'曝光',bits:'位深',width:'图宽',height:'图高',clip:'饱和阈值'})){
   const vals=unique(arr.map(r=>r[k]).filter(x=>x!=null&&x!==''));if(vals.length>1)warnings.push(['通道内',ch,label+'不一致　'+vals.slice(0,8).join(' / ')])
  }
  out.append(metric(['通道记录',rows.length],['待核对',warnings.length]),hint('数字饱和按原始码值 ≥ 阈值统计。请结合探测器有效位深判读。未识别的像素尺寸或曝光留空，不以打印分辨率替代。'));
  report(out,api,'采集与像素记录',results,'image-parameters');
  report(out,api,'差异与缺项',[['文件','通道','事项'],...warnings],'image-qc')
 });
 s.bar.append(action('运行参数表示例',()=>{cfg.route.value='meta';change();meta.demo();go.click()}))
}

function cleanPath(s){return trim(s).replaceAll('\\','/').replace(/^\.\//,'').normalize('NFC')}
export function checkPanels(t,files=[],source=null){
 const items=records(t,{p:'Panel|小图|图号',g:'Group|组别',type:'Type|类型',unit:'Unit|统计单位',n:'n|表内n',legend:'Legend_n|图注n',raw:'Raw|原文件|原图',stats:'Source|定量表|源表','master?':'Master|可编辑母版','uncut?':'Uncropped|未裁剪原图','qc?':'QC|质控记录'});
 const missing=[['小图','组别','处理优先级','源行','项目','依据']],inv=[['小图','组别','类型','独立单位','申报 n','图注 n','逐行独立数','原文件','定量表','可编辑母版','未裁剪原图','质控记录','源行']];
 const paths=new Map;
 for(const f of files){
  const full=cleanPath(f.webkitRelativePath||f.name),parts=full.split('/');
  for(const k of unique([full,parts.at(-1),parts.slice(1).join('/')]).filter(Boolean)){
   const refs=paths.get(k)||[];refs.push(f.size);paths.set(k,refs)
  }
 }
 const seen=new Set,samples=new Map;
 if(source){
  for(const r of records(source,{p:'Panel|图号|小图',g:'Group|组别',id:'ID|独立编号|样本编号'})){
   const k=key(r.p,r.g);if(!samples.has(k))samples.set(k,new Set);
   if(r.id)samples.get(k).add(r.id);else missing.push([r.p,r.g,'现在核对','明细 '+r.line,'独立单位','缺少编号'])
  }
 }
 const fields=[['raw','原始文件'],['stats','定量表'],['master','可编辑母版'],['uncut','未裁剪原图'],['qc','质控记录']];
 for(const e of items){
  function add(issue,detail,later=false){missing.push([e.p,e.g,later?'投稿前补齐':'现在核对',e.line,issue,detail])}
  const k=key(e.p,e.g),quant=!/^(scheme|示意图|结构|structure)$/i.test(e.type),blot=/^(WB|western blot|immunoblot)$/i.test(e.type);
  if(!e.p||!e.type||(!e.g&&quant))add('身份','图号、类型或组别缺失');
  if(seen.has(k))add('重复条目','同一小图和组别多行，请逐项核对');seen.add(k);
  const actual=samples.get(k)?.size;
  if(quant){
   if(!e.unit)add('统计单位','未填写独立实验单位');
   if(!/^[1-9]\d*$/.test(e.n))add('n','表内 n 须为正整数');
   if(!e.legend)add('图注','尚未填写图注 n',true);
   else if(!/^[1-9]\d*$/.test(e.legend)||+e.n!==+e.legend)add('n 冲突','表内 '+e.n+'，图注 '+e.legend);
   if(source&&(actual==null||actual!==+e.n))add('独立编号数','明细 '+(actual??'无匹配')+'，表内 '+e.n)
  }
  for(const [field,label] of fields){
   const last=field==='master'||field==='qc';
   if(field==='uncut'&&!blot||!quant&&['stats','qc'].includes(field))continue;
   if(!e[field]||/^(NA|N\/A|缺|无|待补|-)$/i.test(e[field])){add(label,'未提供文件名',last);continue}
   for(const path of e[field].split(/[;；]/).map(cleanPath).filter(Boolean)){
    if(files.length){
     const matches=paths.get(path);
     if(!matches)add(label,'未找到 '+path,last);
     else if(matches.length>1)add(label,'同名文件不止一个，请写相对路径 '+path);
     else if(!matches[0])add(label,'文件为空 '+path)
    }
   }
  }
  inv.push([e.p,e.g,e.type,e.unit,e.n,e.legend,actual??'',e.raw,e.stats,e.master,e.uncut,e.qc,e.line])
 }
 for(const k of samples.keys())if(!seen.has(k))missing.push([...JSON.parse(k),'现在核对','明细','多余记录','小图清单没有该组']);
 return {missing,inv}
}
export function panelsPage(p,api){
 const s=formShell(p,api);
 s.head.append(hint('每个小图和组别一行。多文件用分号分开。类型用 WB、image、plot、scheme 或 structure。未裁剪原图字段适用于 WB。'));
 const main=importBox(s.head,api,{title:'① 小图与源文件清单',example:'Panel,Group,Type,Unit,n,Legend_n,Raw,Source,Master,Uncropped,QC\nFig2c,Ctrl,WB,mouse,3,4,blot.tif,signal.csv,Fig2.svg,,qc.txt\nFig2d,Ctrl,plot,mouse,2,2,counts.csv,values.csv,Fig2.svg,,qc.txt',onChange:s.invalidate});
 let have=false;
 const detail=importBox(s.head,api,{title:'② 逐样本编号明细（可选）',example:'Panel,Group,ID\nFig2c,Ctrl,M1\nFig2c,Ctrl,M2\nFig2d,Ctrl,M1\nFig2d,Ctrl,M1\nFig2d,Ctrl,M2',onChange:t=>{have=!!t;s.invalidate()}});
 const f=fileLabel('选择源材料目录','',true),msg=hint('未选目录时仅查清单。选择后按文件名、相对路径和大小检查，文件内容不上传。');
 f.el.setAttribute('webkitdirectory','');f.el.onchange=()=>{msg.textContent=f.el.files.length+' 个文件待核对'};
 s.head.append(box('tl-actions',f.label,action('取消目录',()=>{f.el.value='';msg.textContent='已移除目录。';s.invalidate()}),msg));
 const go=s.run('逐图检查',(out)=>{
  const t=main.get(),d=have?detail.get():null;
  requireThat(!d||d.demo===t.demo,'主表和明细不能混用示例与真实数据。');
  requireThat(!t.demo||!f.el.files.length,'请先取消真实目录或改用自己的清单。');
  const {missing,inv}=checkPanels(t,[...f.el.files],d),now=missing.filter(r=>r[2]==='现在核对').length;
  out.append(metric(['清单行数',inv.length-1],['现在核对',now],['投稿前补齐',missing.length-1-now]),notice((f.el.files.length?'已核对所选目录的名称和大小。':'未选目录，未核实实际文件。')+(d?'已按编号去重核对。':'未导入明细，未独立复算 n。')+' 图片内容、实验身份与科学结论需人工复核。',false));
  report(out,api,'逐项缺件与冲突',missing,'panel-issues');
  report(out,api,'小图与源数据目录',inv,'panel-register')
 });
 s.bar.append(action('运行缺件示例',()=>{f.el.value='';msg.textContent='模拟清单，未选目录。';main.demo();detail.demo();go.click()}))
}

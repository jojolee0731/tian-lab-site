import {unique,fmt,groupBy,requireThat,regression} from './tables.mjs?v=2';
const NS='http://www.w3.org/2000/svg', ink='#202222', PT=72/25.4;
export const palettes={
 study:['#287CA3','#BB493D','#198674','#7962A1','#C98B2E','#526B85','#AF5580','#697938'],
 neutral:['#515D6B','#C95749','#307EBA','#7B61A8','#208472','#A27826','#AC517C','#346265'],
 cool:['#07857F','#8764A5','#CC7851','#3674A4','#A84E73','#667744','#524F73','#9A7735']
};
export function scaleTicks(lo,hi,n,zero=false){
 if(zero){lo=Math.min(0,lo);hi=Math.max(0,hi)}
 if(lo===hi){const v=Math.abs(lo)||1;lo-=v*.12;hi+=v*.12}
 const span=hi-lo;
 requireThat(Number.isFinite(span)&&span>1e-240&&span<1e240,'数值过大或过小。请转换成合适的单位。');
 const unit=10**Math.floor(Math.log10(span/n));
 const step=[1,2,2.5,5,10].map(v=>v*unit).find(v=>v>=span/n-1e-12*unit)??unit*10;
 requireThat(Math.abs(lo/step)<1e13,'读数相对于变化范围过大。请先转换成相对变化量。');
 const start=Math.floor((lo+1e-9*step)/step),end=Math.ceil((hi-1e-9*step)/step);
 const vals=Array.from({length:end-start+1},(_,i)=>Number(((i+start)*step).toPrecision(14)));
 const min=zero&&lo===0?0:Math.min(vals[0],lo-.045*span),max=zero&&hi===0?0:Math.max(vals.at(-1),hi+.055*span);
 return {min,max,vals}
}
function tick(x){return (Math.abs(x)>=1e5||Math.abs(x)<.001&&x!==0?x.toExponential().replace('e+','e'):String(x)).replaceAll('-','−')}
function vector(parent,tag,attrs={},content){
 const obj=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))obj.setAttribute(k,typeof v==='number'?String(+v.toFixed(5)):v);
 if(content!=null)obj.textContent=content;parent?.append(obj);return obj
}
const line=(g,x1,y1,x2,y2,stroke=ink,w=.56)=>vector(g,'line',{x1,y1,x2,y2,stroke,'stroke-width':w});
const label=(g,x,y,t,sz=6.5,anchor='middle',extra={})=>vector(g,'text',{x,y,'text-anchor':anchor,'font-size':sz,...extra},t);
function mark(g,x,y,r,color,j,open=false){
 const base={stroke:color,'stroke-width':.65,fill:open?'white':color};
 if(j%4===1)return vector(g,'rect',{x:x-r*.9,y:y-r*.9,width:r*1.8,height:r*1.8,...base});
 if(j%4===2)return vector(g,'polygon',{points:[[x,y-r*1.2],[x+r*1.1,y+r*.92],[x-r*1.1,y+r*.92]].map(p=>p.join(',')).join(' '),...base});
 if(j%4===3)return vector(g,'polygon',{points:[[x,y-r*1.3],[x+r*1.15,y],[x,y+r*1.3],[x-r*1.15,y]].map(p=>p.join(',')).join(' '),...base});
 return vector(g,'circle',{cx:x,cy:y,r,...base})
}
function measure(s,size=6.5){const ctx=measure.ctx??=document.createElement('canvas').getContext('2d');ctx.font=(size*8)+'px Arial, Helvetica, sans-serif';return ctx.measureText(s).width/8}
function spread(values,getY,limit,r,clearCenter=false){
 const placed=[],step=2*r+.65,k=Math.floor(limit/step),offsets=clearCenter&&k?[]:[0];
 for(let i=1;i<=k;i++)offsets.push(i*step,-i*step);
 if(clearCenter&&k)offsets.push(0);
 return [...values].sort((a,b)=>a.y-b.y).map((v,i)=>{
  const y=getY(v.y);
  while(placed.length&&placed[0].y-y>2*r+.7)placed.shift();
  const side=i%2?1:-1;
  let d=offsets.map(x=>x*side).find(x=>placed.every(p=>(p.x-x)**2+(p.y-y)**2>(2*r+.55)**2));
  d??=offsets[i%offsets.length];placed.push({x:d,y});return {x:d,y,v}
 })
}
export function drawPlot(a,o={}){
 const {groups,stats,kind,units,byID,series,xs}=a,count=groups.length;
 const width=Number(o.width)||89,W=width*PT,col=palettes[o.palette]||palettes.study;
 const ylabel=o.yTitle||a.labels.y,xlabel=series?(o.xTitle||a.labels.x):o.xTitle||'';
 const topLabel=(o.letter||'').trim();
 requireThat(!topLabel||/^[A-Za-z]$/.test(topLabel),'Panel 字母留空或填一位英文字母。');
 requireThat([89,120,183].includes(width),'请选择 89、120 或 183 mm。');
 requireThat(count>=1&&count<=8,'单幅图支持 1–8 组。请合理拆分过多的组别。');
 requireThat(units.length<=6000,'单张图最多支持 6,000 个点，请按预设分层绘图。工具不会随机删点。');
 const mn=stats.reduce((m,s)=>Math.min(m,s.min,(kind==='bar'&&s.n>1||kind==='line'&&o.error!==false)?s.mean-(s.sd||0):s.min),Infinity);
 const mx=stats.reduce((m,s)=>Math.max(m,s.max,(kind==='bar'&&s.n>1||kind==='line'&&o.error!==false)?s.mean+(s.sd||0):s.max),-Infinity);
 const ya=scaleTicks(mn,mx,5,kind==='bar'||o.zero);
 const tickW=Math.max(...ya.vals.map(v=>measure(tick(v))));
 const margin=topLabel?11:0,L=margin+tickW+19,R=W-(series?13:6);
 const plotW=R-L,P=plotW/count;
 const maxLabel=Math.max(...groups.map(g=>measure(g)));
 const rot=!series&&(maxLabel>P-4);
 const angled=rot?Math.PI/4:0;
 requireThat(plotW>95&&P>=12&&(!rot||P>=15&&maxLabel<Math.min(W*.36,112)&&maxLabel*.71<P/2+L-margin-13),'横轴标签较长或分组过多，请缩短名称或改用双栏。');
 const leg=[],isSeries=series&&count>1;let x=L,row=0;
 if(isSeries)groups.forEach((s,i)=>{
  const w=measure(s)+24;requireThat(w<plotW,'图例过长，请缩短组名。');
  if(x+w>R&&x>L){x=L;row++}
  leg.push([x,8+row*11,s,i]);x+=w
 });
 const T=isSeries?17+row*11:9;
 const plotH=Math.max(114,Math.min((o.ratio==='short'?.46:o.ratio==='square'?.95:.68)*plotW,237),measure(ylabel,7)+5);
 requireThat(plotH<=268&&measure(xlabel,7)<=plotW,'轴标题过长，请缩写名称或换用双栏。');
 const B=T+plotH,H=B+15+(rot?maxLabel*Math.sin(angled)+2:0)+(xlabel?12:0);
 const svg=vector(null,'svg',{xmlns:NS,width:width+'mm',height:(H/PT).toFixed(4)+'mm',viewBox:'0 0 '+W+' '+H,
  'font-family':'Arial, Helvetica, sans-serif','font-weight':'400',fill:ink,role:'img','aria-label':ylabel+' · '+groups.join(' / ')});
 vector(svg,'title',{},ylabel);vector(svg,'desc',{},(o.demo?'SIMULATED EXAMPLE. ':'')+kind+'. '+units.length+' plotted observations. '+(o.unit||''));
 vector(svg,'rect',{width:W,height:H,fill:'white'});
 const axis=vector(svg,'g',{id:'axes'}),data=vector(svg,'g',{id:'data'}),names=vector(svg,'g',{id:'labels'});
 if(topLabel)label(names,1,9.1,topLabel,9.3,'start',{'font-weight':'bold'});
 const Y=v=>B-(v-ya.min)/(ya.max-ya.min)*plotH;
 line(axis,L,T,L,B);line(axis,L,B,R,B);
 for(const v of ya.vals){const y=Y(v);line(axis,L-2.6,y,L,y);label(names,L-5,y+2.2,tick(v),6.4,'end')}
 label(names,0,0,ylabel,7,'middle',{transform:'translate('+(margin+7)+' '+((T+B)/2)+') rotate(-90)'});
 if(xlabel)label(names,(L+R)/2,H-3,xlabel,7);
 if(kind==='bar'&&mn<0&&mx>0)line(axis,L,Y(0),R,Y(0),'#848484',.43);
 const err=(p,u,s,color,w=3.6)=>{
  if(s.sd==null)return;const bottom=Y(s.mean-s.sd),top=Y(s.mean+s.sd);
  line(p,u,bottom,u,top,color,.72);for(const y of [bottom,top])line(p,u-w,y,u+w,y,color,.72)
 };
 if(series){
  let xa=scaleTicks(xs[0],xs.at(-1),5);
  const gap=vs=>vs.slice(1).every((v,i)=>(v-vs[i])/(xa.max-xa.min)*plotW>(measure(tick(v))+measure(tick(vs[i])))/2+5);
  if(xs.length<=8&&gap(xs)){const d=xs.at(-1)-xs[0];if(d)xa={min:xs[0]-d*.05,max:xs.at(-1)+d*.05,vals:xs}}
  if(!gap(xa.vals))xa=scaleTicks(xs[0],xs.at(-1),3);
  requireThat(gap(xa.vals),'横坐标刻度过密，请调整单位或选择更宽的图。');
  const X=v=>L+(v-xa.min)/(xa.max-xa.min)*plotW;
  if(o.integrationBandNm?.every(v=>v!=null)){
   const [lo,hi]=o.integrationBandNm.map(Number);
   requireThat(lo>=xs[0]&&hi<=xs.at(-1)&&lo<hi,'标记波段需在实测范围内。');
   const band=vector(data,'g',{id:'collection-band','aria-label':lo+'–'+hi+' nm'});
   vector(band,'rect',{x:X(lo),width:X(hi)-X(lo),y:T,height:plotH,fill:'#8f9fa8','fill-opacity':.13});
   for(const edge of [lo,hi])line(band,X(edge),T,X(edge),B,'#808e93',.46).setAttribute('stroke-dasharray','2.4 2.4')
  }
  for(const v of xa.vals){const u=X(v);line(axis,u,B,u,B+2.6);label(names,u,B+10.1,tick(v),6.4,'middle',u+measure(tick(v))*.5>W-1?{'text-anchor':'end'}:{})}
  for(const [u,y,s,i] of leg){
   if(kind==='line')line(names,u,y-2,u+11,y-2,col[i],.94);
   mark(names,u+5.5,y-2,1.68,col[i],i);label(names,u+14,y,s,6.5,'start')
  }
  const seriesIndex=new Map(xs.map((v,i)=>[v,i]));
  groups.forEach((g,i)=>{
   const p=vector(data,'g',{id:'series-'+(i+1)}),color=col[i],ss=stats.filter(s=>s.g===g);
   if(kind==='scatter'){
    const points=units.filter(r=>r.g===g);
    for(const r of points)mark(p,X(r.x),Y(r.y),points.length>100?1.12:1.76,color,i,true);
    if(o.fit&&new Set(points.map(r=>r.x)).size>1){
     const {slope,intercept}=regression(points.map(r=>[r.x,r.y]));
     const ends=[ss[0].x,ss.at(-1).x];
     if(slope!==0){
      const lim=[(ya.min-intercept)/slope,(ya.max-intercept)/slope].sort((a,b)=>a-b);
      ends[0]=Math.max(ends[0],lim[0]);ends[1]=Math.min(ends[1],lim[1])
     }
     line(p,X(ends[0]),Y(slope*ends[0]+intercept),X(ends[1]),Y(slope*ends[1]+intercept),color,.85)
    }
   }else{
    if(o.trajectories){
     const traces=vector(p,'g',{opacity:'.36',id:'units-'+(i+1)});
     for(const arr of groupBy(units.filter(v=>v.g===g),r=>r.id).values()){
      arr.sort((a,b)=>a.x-b.x);arr.forEach((r,k)=>{
       if(k&&seriesIndex.get(r.x)===seriesIndex.get(arr[k-1].x)+1)line(traces,X(arr[k-1].x),Y(arr[k-1].y),X(r.x),Y(r.y),color,.43);
       mark(traces,X(r.x),Y(r.y),.76,color,i)
      })
     }
    }
    ss.forEach((s,k)=>{
     if(k&&(o.connectOwnGrid||seriesIndex.get(s.x)===seriesIndex.get(ss[k-1].x)+1))line(p,X(ss[k-1].x),Y(ss[k-1].mean),X(s.x),Y(s.mean),color,1.05);
     if(o.error!==false)err(p,X(s.x),s,color,2.25)
    });
    if(ss.length<=110)for(const s of ss)mark(p,X(s.x),Y(s.mean),ss.length>40?.84:1.74,color,i)
   }
  })
 }else{
  const CX=j=>L+P*(j+.5);
  const radiusFor=s=>Math.min(P*.095,s.n>55?1:s.n>19?1.34:1.79);
  const placements=stats.map(s=>spread(s.values,Y,Math.min(P*.58,43)*.4,radiusFor(s),kind==='bar'||kind==='box'));
  if(kind==='paired'){
   const endpoints=new Map(placements.flat().map(d=>[d.v,d]));
   const links=vector(data,'g',{id:'connections',opacity:byID.size>40?.32:.8});
   for(const vals of byID.values()){
    const points=new Map(vals.map(r=>[r.g,endpoints.get(r)]));
    groups.slice(1).forEach((g,j)=>{
     const a=points.get(groups[j]),b=points.get(g);
     line(links,CX(j)+a.x,a.y,CX(j+1)+b.x,b.y,'#939B9C',.55)
    })
   }
  }
  stats.forEach((s,i)=>{
   const p=vector(data,'g',{id:'group-'+(i+1)}),x=CX(i),color=col[i],bw=Math.min(P*.58,43);
   line(axis,x,B,x,B+2.4);
   if(rot)label(names,0,0,s.g,6.5,'end',{transform:'translate('+(x+1)+' '+(B+8)+') rotate(-45)'});
   else label(names,x,B+10.6,s.g,6.5);
   if(kind==='bar'&&s.n>=2){
    const yy=Y(s.mean);
    vector(p,'rect',{x:x-bw/2,y:Math.min(yy,Y(0)),width:bw,height:Math.abs(yy-Y(0)),fill:color,'fill-opacity':.23,stroke:color,'stroke-width':.72});
    err(p,x,s,ink,bw*.19)
   }
   if(kind==='box'){
    const a=Y(s.q3),b=Y(s.q1);
    line(p,x,Y(s.high),x,a,color,.75);line(p,x,b,x,Y(s.low),color,.75);
    for(const v of [s.high,s.low])line(p,x-bw*.23,Y(v),x+bw*.23,Y(v),color,.75);
    vector(p,'rect',{x:x-bw/2,y:a,width:bw,height:b-a,fill:color,'fill-opacity':.16,stroke:color,'stroke-width':.82});
    line(p,x-bw/2,Y(s.median),x+bw/2,Y(s.median),ink,1)
   }
   const radius=radiusFor(s),dots=placements[i];
   const cloud=vector(p,'g',{opacity:s.n>60?.65:.94});
   for(const d of dots)mark(cloud,x+d.x,d.y,radius,color,0,['bar','box'].includes(kind));
   if(kind==='dots'&&s.n>1)line(p,x-bw/2,Y(s.mean),x+bw/2,Y(s.mean),ink,1.15)
  })
 }
 return svg
}

export const svgString=svg=>'<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(svg);
export function checkPlot(svg){
 const b=svg.viewBox.baseVal;
 const labels=Array.from(svg.querySelectorAll('text')).map(n=>{
  const bb=n.getBBox(),ref=svg.getScreenCTM().inverse().multiply(n.getScreenCTM());
  const corners=[[bb.x,bb.y],[bb.x+bb.width,bb.y],[bb.x,bb.y+bb.height],[bb.x+bb.width,bb.y+bb.height]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(ref));
  return {t:n.textContent,l:Math.min(...corners.map(q=>q.x)),r:Math.max(...corners.map(q=>q.x)),top:Math.min(...corners.map(q=>q.y)),bottom:Math.max(...corners.map(q=>q.y)),angle:!!n.getAttribute('transform')?.includes('rotate(-45)')}
 });
 const out=labels.find(q=>q.l<-.3||q.r>b.width+.3||q.top<-.3||q.bottom>b.height+.3);
 if(out)return '标签「'+out.t+'」超出图面。请缩短轴标题或增大图宽。';
 for(let i=0;i<labels.length;i++)for(const p of labels.slice(i+1)){
  const q=labels[i];if(q.angle&&p.angle)continue;
  if(Math.min(q.r,p.r)-Math.max(q.l,p.l)>.6&&Math.min(q.bottom,p.bottom)-Math.max(q.top,p.top)>.6)return '标签「'+q.t+'」与「'+p.t+'」可能重叠。请缩短标签或增大图宽。';
 }
 return ''
}
// Set the physical output scale too. Canvas dimensions alone do not set PNG resolution.
function withDpi(buf,dpi){
 const raw=new Uint8Array(buf),view=new DataView(buf),chunk=new Uint8Array(21),v=new DataView(chunk.buffer);
 v.setUint32(0,9);chunk.set([112,72,89,115],4);
 v.setUint32(8,Math.round(dpi/.0254));v.setUint32(12,Math.round(dpi/.0254));chunk[16]=1;
 let crc=0xffffffff;
 for(const x of chunk.slice(4,17)){crc^=x;for(let i=0;i<8;i++)crc=(crc>>>1)^(crc&1?0xedb88320:0)}
 v.setUint32(17,(crc^0xffffffff)>>>0);
 let at=8;const out=[raw.slice(0,8)];
 while(at+12<=raw.length){
  const len=view.getUint32(at)+12,name=String.fromCharCode(...raw.slice(at+4,at+8));
  if(name!=='pHYs')out.push(raw.slice(at,at+len));
  if(name==='IHDR')out.push(chunk);at+=len;
 }
 return new Blob(out,{type:'image/png'})
}
export async function pngOf(svg,dpi=600){
 const w=Math.round(parseFloat(svg.getAttribute('width'))/25.4*dpi);
 const h=Math.round(parseFloat(svg.getAttribute('height'))/25.4*dpi);
 requireThat(w*h<32e6,'图面过大，请先导出 SVG。');
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d'),img=new Image(),copy=svg.cloneNode(true);
 copy.setAttribute('width',w);copy.setAttribute('height',h);
 const url=URL.createObjectURL(new Blob([svgString(copy)],{type:'image/svg+xml;charset=utf-8'}));
 try{
  img.src=url;await img.decode();ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(img,0,0,w,h);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  requireThat(blob,'无法生成位图。请先导出 SVG。');return withDpi(await blob.arrayBuffer(),dpi)
 }finally{URL.revokeObjectURL(url);canvas.width=canvas.height=1}
}

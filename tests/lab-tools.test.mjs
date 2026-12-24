import test from 'node:test';
import assert from 'node:assert/strict';
import {parseText as read,csv,regression,sd,quantile,isoDate} from '../members/lab/tables.mjs';
import {infer,analyze,audit,prism} from '../members/lab/quant.mjs';
import {scaleTicks} from '../members/lab/plots.mjs';
import {calculateSolution,allocate,plate} from '../members/lab/bench.mjs';
import {bbb,spectra,matchScans} from '../members/lab/special.mjs';
import {checkPanels} from '../members/lab/images.mjs';
import {overlaps,scheduleFrom} from '../members/lab/calendar.mjs';
import {identifier,fromCrossref,fromPubmed} from '../members/lab/literature.mjs';
import {directory} from '../members/lab/hub.mjs';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-11*Math.max(1,Math.abs(b)),String(a)+' ~ '+b);
const plot=(text,settings={})=>{const t=read(text);return analyze(t,{...infer(t),kind:'auto',...settings})};

test('directory has a unique deep link for every tool',()=>{
 assert.equal(new Set(directory.map(r=>r.id)).size,19);
 assert.equal(new Set(directory.map(r=>r.cat)).size,5);
});
test('CSV preserves logical lines, zero padded identifiers and quoted delimiters',()=>{
 const d=read('\ufeffID,Group,Value\r\n"001","X,Y",0\n\n"002","A\n""B""",3.2\n003,G,5');
 assert.deepEqual(d.lines,[2,4,6]);assert.deepEqual(d.rows[0],['001','X,Y','0']);
 assert.equal(d.rows[1][1],'A\n"B"');
 assert.equal(read('编号\t组别\t测量值\n甲\t乙\t10').headers[1],'组别');
 assert.equal(read('ID;Group;Value\n1;X;4.3').rows[0][2],'4.3');
});
test('bad table shapes fail loudly',()=>{
 for(const t of ['A,a\n1,2','A,,B\nx,b,c','A\n1,2','X\n"1','A,B\n','A\n"x"trailing'])assert.throws(()=>read(t));
});
test('downloads treat text that spreadsheet programs may evaluate as literals',()=>{
 const r=read(csv([['a','b','c','d','e'],['=SUM(1,2)',' @foo','-0.02','-3+4','+1e-3']]));
 assert.deepEqual(r.rows[0],["'=SUM(1,2)","' @foo",'-0.02',"'-3+4",'+1e-3']);
});
test('independence requires a key or explicit confirmation, aggregate input is not raw data',()=>{
 assert.throws(()=>plot('G1,G2\n2,3'),/独立单位/);
 assert.throws(()=>plot('ID,Group,Mean (a.u.)\na,A,2'),/汇总/);
 assert.throws(()=>plot('ID,Group,Value\nM1,A,2\nM1,B,3'),/多个组/);
 assert.throws(()=>plot('ID,Group,Value\nM1,A,NaN'),/数字/);
 assert.throws(()=>plot('ID,Time,Value\nM1,0,1\nM1,1,2',{kind:'bar',combine:'mean'}),/横坐标/);
});
test('within-unit repeats are explicit and retain the source mapping',()=>{
 const text='ID,Group,Value\n01,A,3\n01,A,5\n02,A,6\n03,B,4\n04,B,11\n05,B,3';
 assert.throws(()=>plot(text),/重复测量/);
 const a=plot(text,{combine:'mean'});
 assert.deepEqual([a.distinct,a.units.length,a.rawN],[5,5,6]);assert.deepEqual(a.processed[0],['A','01','',4,2,'2|3']);
 assert.equal(a.stats[0].mean,5);close(a.stats[0].sd,Math.sqrt(2));assert.equal(a.stats[1].median,4);
 assert.deepEqual(prism(a),[['A','B'],[4,4],[6,11],['',3]]);
});
test('wide columns retain zero but never replace an absent observation with zero',()=>{
 const a=plot('Vehicle,Control\n0,1\n2,\n4,5',{byRow:true});
 assert.deepEqual(a.stats.map(v=>v.n),[3,2]);assert.equal(a.stats[0].min,0);assert.equal(a.kind,'dots');
});
test('paired rows are matched by ID and all conditions are required',()=>{
 const data='ID,Group,Value\n01,Before,2\n02,Before,6\n02,After,3\n01,After,4';
 const a=plot(data,{kind:'paired'});
 assert.deepEqual(prism(a),[['Pair ID','Before','After'],['01',2,4],['02',6,3]]);
 assert.throws(()=>plot('ID,Before,After\n01,2,4\n02,6,',{kind:'paired'}),/不完整/);
 assert.throws(()=>plot('Before,After\n2,4\n6,8',{kind:'paired',byRow:true}),/编号/);
});
test('XY data retain incomplete time grids and individual trajectories',()=>{
 const a=plot('ID,Group,Time,Value\nx,A,0,1\ny,A,0,3\ny,A,2,4\nx,A,1,5');
 assert.equal(a.kind,'line');assert.deepEqual(a.stats.map(s=>s.n),[2,1,1]);
 assert.deepEqual(prism(a).slice(1),[[0,1,3],[1,5,''],[2,'',4]]);
});
test('quartiles, outliers and sample SD have explicit definitions',()=>{
 assert.equal(sd([0]),null);assert.equal(sd([1,2,3]),1);assert.equal(quantile([1,2,3,4],.25),1.75);
 const a=plot('ID,Value\n1,0\n2,1\n3,2\n4,3\n5,4\n6,5\n7,6\n8,70');
 assert.equal(a.kind,'box');assert.equal(a.stats[0].high,6);assert.equal(a.stats[0].max,70);
});
test('tick ranges are finite even with constant values; linear fits distinguish undefined r',()=>{
 for(const [low,high] of [[0,0],[-2,-2],[-4,2],[1e-7,3e-7],[0,10]]){
  const a=scaleTicks(low,high,5,true);assert.ok(a.max>a.min&&a.min<=0&&a.max>=0&&a.min<=low&&a.max>=high);
 }
 assert.equal(regression([[1,2],[2,2],[3,2]]).r,null);
 assert.throws(()=>regression([[1,2],[1,4]]),/横坐标/);
 assert.equal(regression([[1,-1],[2,-3],[3,-5]]).slope,-2);
});
test('QC lists duplicate keys, missing values, group discrepancies and confounding',()=>{
 const a=read('ID,Group,Field,Batch,Value\nA,Ctrl,1,M,3\nA,Ctrl,1,M,3\nB,Test,1,T,\nA,Test,1,T,7');
 const r=audit(a,infer(a));
 assert.equal(r.distinct,2);
 for(const issue of ['测量键重复','跨组编号','缺失或非数值','批次与处理重合'])assert.ok(r.problems.some(p=>p[1]===issue));
});
test('molar/mass conversion and purity use consistent SI conversions',()=>{
 const p={mode:'solid',vol:100,vu:'mL',target:2,tu:'mM',su:'mg/mL',mw:500,purity:80};
 close(calculateSolution(p).mg,125);
 close(calculateSolution({...p,mode:'dilute',stock:10}).stock,.01);
 assert.throws(()=>calculateSolution({...p,mode:'dilute',stock:.2}),/高于/);
 assert.throws(()=>calculateSolution({...p,purity:110}),/纯度/);
});
test('stratified allocations can be replayed; blind sheet has no allocation column',()=>{
 const t=read('ID,Stratum\nA,L\nB,L\nC,H\nD,H\nE,L\nF,L\nG,H\nH,H');
 const params={groups:'Test,Control',weights:'1:1',seed:'study-example'};
 const a=allocate(t,params);
 assert.deepEqual(a,allocate(t,params));assert.deepEqual(a.audit.at(-1),['合计',4,4]);
 assert.equal(new Set(a.blind.map(x=>x[1])).size,8);assert.ok(a.blind.every(x=>x.length===2));
 assert.throws(()=>allocate(read('ID\n01\n01'),params),/重复/);
});
test('well canonicalization checks bounds and technical replicates',()=>{
 assert.throws(()=>plate(read('Well,ID\nA1,X\nA01,Y'),null,96),/重复/);
 assert.throws(()=>plate(read('Well,ID\nP24,X'),null,96),/孔号/);
 assert.equal(plate(read('Well,ID\nP24,X'),null,384).grid[16][24],'X');
 const r=plate(read('Well,ID\nB1,A\nB2,A'),read('Row,1,2\nB,0,4'),96);
 assert.equal(r.n,2);assert.equal(r.repeats[1][3],2);
});
test('serial sampling accounts for collected mass, seconds, area and recovery',()=>{
 const t=read('Unit,Time_min,C_ug_mL,Sample_mL,Replace_mL,End_donor_ug\nU,0,0,0,0,\nU,10,1,0.1,0.1,\nU,20,1.9,0.1,0.1,\nU,30,2.71,0,0,6.6');
 const pars={vr:1,vd:.5,c0:20,area:.5,from:0,to:30},a=bbb(t,pars);
 close(a.steps.at(-1)[4],.29);close(a.results[1][2],.1);close(a.results[1][5],.1/60/10);close(a.results[1][7],96);
 assert.throws(()=>bbb(t,{...pars,from:20}),/3 个实测点/);
});
test('spectral integral interpolates only within measured range, preserves signal and settings',()=>{
 const t=read('ID,Wavelength,Signal,Blank,Settings\nA,500,1,1,G1\nA,510,3,1,G1\nA,520,1,1,G1');
 const r=spectra(t,{low:505,high:515,norm:true});close(r.out[1][5],15);
 assert.deepEqual(r.curve[2],['A','A',510,1,3,1,2,1,3,'G1']);
 assert.throws(()=>spectra(t,{low:490,high:510}),/外推/);
 assert.throws(()=>spectra(t,{low:501}),/上下限/);
});
test('imaging pairs require explicit region mapping plus QC and consistent group',()=>{
 const header='ID,Time,Side,Region,Group,Metric,Value,Unit,QC\n';
 const a=read(header+'M,D1,L,CTX,A,Density,25,%,pass');
 const b=read(header+'M,D1,左,Cortex,A,Velocity,5,mm/s,pass');
 assert.equal(matchScans(a,b).pairs.length,1);
 assert.equal(matchScans(a,b,'CTX=Cortex').pairs.length,2);
 const bad=matchScans(a,read(header+'M,D1,左,Cortex,B,Velocity,5,mm/s,review'),'CTX=Cortex');
 assert.equal(bad.pairs.length,1);assert.match(bad.flags[1][4],/质控.*组别/);
});
test('panel n uses distinct sample IDs and detects missing masters and uncropped sources',()=>{
 const t=read('Panel,Group,Type,Unit,n,Legend_n,Raw,Source\n2A,A,WB,animal,3,4,raw.tif,values.csv');
 const detail=read('Panel,Group,ID\n2A,A,M1\n2A,A,M1\n2A,A,M2');
 const r=checkPanels(t,[],detail);assert.equal(r.inv[1][6],2);
 for(const k of ['独立编号数','n 冲突','未裁剪原图','可编辑母版'])assert.ok(r.missing.some(v=>v[4]===k));
});
test('calendar uses Beijing time, valid dates and half-open bookings',()=>{
 const rows=scheduleFrom(read('Equipment,Start,End,Type\nLab-A,2026-10-01 09:30,2026-10-01 10:30,预约\nLab-A,2026-10-01 10:30,2026-10-01 11:30,维护'));
 assert.equal(rows[0].start,'2026-10-01T01:30:00.000Z');
 assert.equal(overlaps(...rows),false);assert.equal(overlaps(rows[0],rows[0]),true);
 assert.equal(isoDate('2026-02-29'),false);
 assert.throws(()=>scheduleFrom(read('Equipment,Start,End,Type\nA,2026-02-31 01:00,2026-02-31 02:00,预约')));
});
test('public identifier checks require a matching response and never interpret HTML',()=>{
 const doi='10.1371/journal.pone.0000308';
 assert.equal(identifier('https://doi.org/'+doi.toUpperCase()),doi);
 assert.equal(identifier('PMID: 31452104'),'PMID:31452104');assert.throws(()=>identifier('internal data title'));
 assert.equal(fromCrossref({DOI:doi,title:['<i>Study</i> &amp; data']},doi).title,'Study & data');
 assert.throws(()=>fromCrossref({DOI:doi},'10.1111/example'),/不符/);
 assert.throws(()=>fromPubmed({uid:'1'},'2'),/未找到/);
});

import {prismMap} from '../members/lab/quant.mjs';
import {meetingBundle} from '../members/lab/records.mjs';
import {calibration} from '../members/lab/special.mjs';
import {dayGaps,reviseSchedule} from '../members/lab/calendar.mjs';
import {printable} from '../members/lab/ui.mjs';
import {readPlotObject,plotObject,zipFiles} from '../members/lab/tables.mjs';

test('Prism preserves an absent partner without permitting incomplete paired plots',()=>{
 const wide='ID,Before,After\nA,2,0\nB,9,\nC,,';
 assert.throws(()=>plot(wide,{kind:'paired'}),/不完整/);
 const a=plot(wide,{kind:'paired',forPrism:true});
 assert.deepEqual(prism(a),[['Pair ID','Before','After'],['A',2,0],['B',9,''],['C','','']]);
 assert.deepEqual(prismMap(a)[4],['C3','After','B','','',3,'原值留空']);
 const long=plot('ID,Group,Value\na,before,1\na,after,2\nb,after,4\nc,after,\nc,before,0',{kind:'paired',forPrism:true});
 assert.deepEqual(prism(long)[2],['b','',4]);
 assert.equal(prismMap(long)[3].at(-1),'缺少配对条件');assert.equal(prismMap(long).at(-1).at(-1),'原值留空');
});
test('Prism cell provenance survives reversing groups and repeated measurements',()=>{
 const a=plot('ID,Group,Value\n1,B,2\n1,B,6\n2,A,4',{combine:'mean',reverse:true});
 assert.deepEqual(prismMap(a)[2],['B2','B','1','',4,'2|3','单位内汇总']);
 const xy=plot('ID,Group,X,Value\nA,G,2,3\nA,G,0,1\nB,G,2,8');
 assert.equal(prismMap(xy).at(-1)[0],'C3');
});
test('weekly batch preserves duplicate rows, sources and unambiguous dates',()=>{
 const labels='课题,关键发现,证据位置,尚待解决,可选方案,需要导师决定,下一步,负责人,截止日期,会议决定\n';
 const row='组一,信号,图一,未定,核对,是否核对,查看,A,2026-12-31,';
 const b=meetingBundle([read(labels+row),read(labels+row)]);
 assert.equal(b.items.length,2);assert.equal(b.dups.length,1);
 assert.throws(()=>meetingBundle([read(labels+row.replace('12-31','02-31'))]),/日期/);
 assert.throws(()=>meetingBundle([read('课题\nTest')]),/缺少/);
});
test('a supplied calibration curve cannot be used for extrapolation or conflicting units',()=>{
 const v={source:'signal',slope:'2',intercept:'1',minC:'0',maxC:'2'};
 const t=read('ID,Reading\nA,1\nB,5');
 const x=calibration(t,v);assert.deepEqual(x.t.rows.map(r=>r.at(-1)),['0','2']);
 assert.deepEqual(x.audit[2],[3,'5',2,2,1,0,2]);
 assert.throws(()=>calibration(t,{...v,maxC:'1.9'}),/外推/);
 assert.throws(()=>calibration(read('ID,Reading,Concentration\nA,1,1'),v),/已有/);
});
test('spectral peak displacement retains ties, calibration ranges and acquisition changes',()=>{
 const r=spectra(read('ID,Wavelength,Signal,Settings\nA,500,1,G1\nA,520,5,G1\nA,540,3,G1\nB,501,3,G2\nB,525,6,G2\nB,540,2,G2'),{low:510,high:530});
 assert.equal(r.out[2][7],5);assert.equal(r.out[2][8],'525');assert.ok(r.flags.some(x=>x.includes('采集条件')));
});
test('local gaps merge overlaps and handle unbounded faults, cancellation and cross-midnight usage',()=>{
 const t=scheduleFrom(read('Equipment,Start,End,Type\nX,2035-01-01 23:00,2035-01-02 02:00,维护\nX,2035-01-02 01:00,2035-01-02 03:00,预约\nX,2035-01-02 09:00,2035-01-02 15:00,已取消\nX,2035-01-02 11:00,,报修'));
 assert.deepEqual(dayGaps(t,'2035-01-02').map(x=>x.minutes),[480]);
 assert.equal(dayGaps(t,'2035-01-03').length,0);
});
test('admin local copies require a future nonconflicting request and never mutate the imported roster',()=>{
 const base=scheduleFrom(read('Equipment,Start,End,Type\nA,2035-01-02 08:00,2035-01-02 10:00,维护\nA,2035-01-02 10:00,2035-01-02 11:00,申请'));
 const now='2034-11-24T01:00:00.000Z';
 assert.equal(reviseSchedule(base,1,'预约','登记',now)[1].type,'预约');
 assert.equal(base[1].type,'申请');
 assert.throws(()=>reviseSchedule([...base,{...base[1],equipment:'Ａ '}],1,'预约','登记',now),/重叠/);
 assert.throws(()=>reviseSchedule(base,1,'预约','登记','2036-01-02T00:00:00.000Z'),/已过/);
});
test('standalone print pages are self-contained, script-free and escape user input',()=>{
 const html=printable('X <tag>',{lines:['<b>text</b> & value'],demo:true});
 assert.match(html,/模拟示例/);assert.match(html,/&lt;b&gt;text/);assert.doesNotMatch(html,/<b>|<tag>|<script/i);
 assert.match(printable('plate',{rows:[Array(25).fill('W')]}),/A4 landscape/);
});
test('plot ZIP replay reads only the checked JSON rows and whitelisted controls',async()=>{
 const r=read('ID,Group,Value\n1,G,0\n2,G,2\n3,G,4');
 const body={version:1,chart:'bar',example:true,headers:r.headers,source:'worksheet',sourceRows:r.lines,rows:r.rows,
  selected:{id:0,g:1,x:-1,y:2,mode:'long',kind:'auto',byRow:false,reverse:false,cols:[2],combine:'stop'},
  style:{unit:'batch',xTitle:'',yTitle:'Test',letter:'a',width:'89',palette:'study',ratio:'standard',fit:false,zero:false,error:true,trajectories:true,unused:'do not keep'}};
 const f=new Blob([zipFiles({'plot.json':JSON.stringify(body),'panel.svg':'unused'})]);f.name='source.zip';
 const p=await readPlotObject(f);assert.equal(p.style.unused,undefined);assert.equal(p.demo,true);
 assert.equal(analyze(p.table,p.config).kind,'bar');assert.deepEqual(p.table.rows,r.rows);
 assert.throws(()=>plotObject({...body,sourceRows:[1,2,2]}));
 assert.throws(()=>plotObject({...body,selected:{...body.selected,cols:[40]}}));
 assert.throws(()=>plotObject({...body,style:{...body.style,connectOwnGrid:true}}),/光谱/);
});

test('three independent animals with ten fields each keep n=3, including recycled field IDs on separate slices',()=>{
 const t=read('ID,Group,Slice,Field,Value\n'+Array.from({length:30},(_,i)=>[1+Math.floor(i/10),'A',1+Math.floor((i%10)/5),1+i%5,i+2].join(',')).join('\n'));
 const q=audit(t,infer(t));
 assert.deepEqual(q.totals[0],['A',30,3,30,3]);assert.equal(q.nested,3);assert.equal(q.measures,30);assert.equal(q.problems.length,0)
});

import {referenceInputs,typedIdentifier} from '../members/lab/literature.mjs';
test('explicit bibliography columns keep local row IDs private and verify both external identifiers',()=>{
 const t=read('ID,DOI,PMID,Title\n001,10.1000/example,345,Local note\n002,,,Empty\n003,001,,Error');
 const v=referenceInputs(t);
 assert.deepEqual(v.slice(0,2).map(typedIdentifier),['10.1000/example','PMID:345']);
 assert.equal(v[0].line,v[1].line);assert.equal(v[0].expected.title,'Local note');
 assert.throws(()=>typedIdentifier(v[2]));assert.throws(()=>typedIdentifier(v[3]));
});

import {node,box,action,input,field,hint,notice} from './ui.mjs?v=2';
import {quantPage} from './graph.mjs?v=2';
import {solutionPage,randomPage,designPage,platePage} from './bench.mjs?v=2';
import {microscopyPage,panelsPage} from './images.mjs?v=2';
import {spectraPage,bbbPage,pairPage} from './special.mjs?v=2';
import {literaturePage} from './literature.mjs?v=2';
import {recordPage,mentorPage} from './records.mjs?v=2';
import {calendarPage} from './calendar.mjs?v=2';

const quant=id=>(p,a)=>quantPage(p,a,id);
const record=id=>(p,a)=>recordPage(p,a,id);
const topics=['全部','数据与制图','实验准备','课题分析','论文与答辩','组会与交接'];
const tools=[
 ['plot',1,'论文制图','从原始表生成分组图、箱线图、配对图、时间曲线或相关图。导出可编辑 SVG、600 dpi PNG 和源数据包。',quant('plot'),'CNS Excel CSV 绘图 可视化 作图'],
 ['audit',1,'原始数据与样本量','核对样本编号、技术重复、批次、组别与缺失值。',quant('audit'),'统计 数量 n 质控'],
 ['prism',1,'Prism 数据整理','将长表或分组宽表转换为列式、配对或 XY 数据。',quant('prism'),'GraphPad 转换'],
 ['panels',1,'图表源材料检查','逐图核对原件、定量表、图注 n 与独立编号。',panelsPage,'Figure WB panel 原图 投稿'],
 ['images',1,'显微图质量核对','读取 TIFF 指定页或元数据表，对照尺度、曝光和饱和像素。',microscopyPage,'OME TIFF 影像 通道'],
 ['design',2,'实验设计与对照','把研究问题、对照与分组放在同一张讨论表中。',designPage,'样本量 批次'],
 ['solution',2,'配液与单位换算','换算储备液体积、固体质量和终浓度，生成标签。',solutionPage,'浓度 稀释 计算器 摩尔'],
 ['random',2,'随机分组与盲码','按分层和比例分组，分开导出盲评表与解盲表。',randomPage,'盲法 随机化'],
 ['plate',2,'孔板与读数匹配','对照 96 或 384 孔板图，核查漏孔、复孔和空白。',platePage,'酶标仪 plate'],
 ['calendar',2,'仪器预约与报修','查看共享日历，或依据本地排期表核对冲突、生成申请。',calendarPage,'设备 维护 故障'],
 ['spectra',3,'荧光探针光谱','比较峰位与采集条件，扣空白并在指定波段积分。',spectraPage,'发射 吸收 波长'],
 ['bbb',3,'BBB 转运核算','逐时点修正取样体积，计算累计量、回收率与表观通透系数。',bbbPage,'血脑屏障 Papp Transwell'],
 ['pair',3,'OCTA 与 ULM 配对','按动物、时间、侧别和脑区匹配，单列冲突和缺项。',pairPage,'脑血管 多模态 ROI'],
 ['atlas',3,'空间图谱复查','进入组内资源，保存筛选参数、分享成员链接与复查摘要。',null,'图谱 复现 空间对照'],
 ['refs',4,'DOI 与 PMID 核对','先本机去重，再按确认的公开编号核对题录和链接。',literaturePage,'PubMed 参考文献 引用 Crossref'],
 ['evidence',4,'论点与证据','将论点与原文、图号、阴性结果及替代解释逐项对应。',record('evidence'),'反证 读书会'],
 ['review',4,'投稿与返修','核对审稿意见、回复、改稿位置、负责人和附件。',record('review'),'审稿 revision 回复'],
 ['weekly',5,'组会与待决问题','整理发现和待定事项，生成组会摘要与行动清单。',record('weekly'),'周报 PI 决策'],
 ['handoff',5,'学位进度与交接','按里程碑追踪证据、移交、接收与复现记录。',record('handoff'),'博士 硕士 毕业 学位论文']
];
function link(id,...parts){const a=node('a','tl-link',...parts);a.href=id==='atlas'?'#resources':('#tools'+(id?'/'+id:''));return a}
export const directory=tools.map(([id,cat,title])=>({id,cat,title}));
function home(p,api){
 const h=box('tl-home-head'),title=box('tl-title',node('div','tl-kicker','TIAN LAB   /   '+tools.length+' 项工具'),node('h1','','科研工具箱'),hint('按任务选择工具。表格、原图与计算结果默认留在本机。'));
 const search=input('search','','找工具，例如“配对”或“光谱”');
 search.setAttribute('aria-label','搜索科研工具');
 h.append(title,field('搜索工具',search,'tl-search'));p.append(h);
 if(api.admin)p.append(box('tl-split tl-mentor',node('div','',node('h2','','导师视图'),hint('合并成员交来的周报，整理待决问题，分别回传会议决定。')),link('mentor','汇总组会进展 →')));
 const tabs=node('nav','tl-cats'),list=box('tl-list'),stat=hint('');
 stat.setAttribute('aria-live','polite');tabs.setAttribute('aria-label','工具分类');
 let chosen=0;
 const buttons=topics.map((t,i)=>action(t,()=>{chosen=i;render()}));tabs.append(...buttons);
 function render(){
  list.replaceChildren();
  const q=search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===chosen)));
  const items=tools.filter(([id,k,s,d,,keys])=>(!chosen||chosen===k)&&q.every(v=>[id,s,d,topics[k],keys].join(' ').toLowerCase().includes(v)));
  stat.textContent=q.length||chosen?'找到 '+items.length+' 项':'';
  if(!items.length)list.append(box('tl-empty',hint('未找到匹配的工具。'),action('显示全部',()=>{search.value='';chosen=0;render()})));
  for(const [id,k,name,desc] of items){
   const big=id==='plot'&&!chosen&&!q.length;
   const a=link(id,box('tl-home-summary',node('span','tl-topic',topics[k]+'   /   '+String(tools.findIndex(t=>t[0]===id)+1).padStart(2,'0')),
     node('h2','',name),node('p','',desc)),node('span','tl-open',big?'导入数据　→':'→'));
   a.dataset.tool=id;a.classList.add('tl-item');if(big)a.classList.add('tl-feature');
   list.append(a)
  }
 }
 search.oninput=render;p.append(tabs,stat,list,hint('切换工具或退出后会清空当前工具中的数据，请先保存结果。文献查询只发送确认的公开编号。共享预约会将登记信息提交到组内日历。'));render()
}
export function paint(p,api,id){
 if(!api.current())return;
 p.replaceChildren();p.dataset.route=id;
 const item=id==='mentor'&&api.admin?['mentor',5,'导师视图','汇总周报、列出待决问题并按来源反馈。',mentorPage]:tools.find(t=>t[0]===id);
 if(!item){
  if(id==='mentor')p.append(notice('导师视图限管理员使用。你可以从“组会与待决问题”保存自己的周报。'));
  return home(p,api)
 }
 if(id==='atlas'){location.hash='resources';return}
 const [,cat,title,desc,mount]=item;
 const intro=box('tl-title',node('div','tl-kicker',topics[cat]),node('h1','',title),node('p','tl-hint',desc));
 const bar=box('tl-split tl-tooltop',link('','← 全部工具'),node('span','tl-tag',
   id==='calendar'?'联网日历与本机核对':id==='refs'?'先预览，确认后查询':'仅在本机处理'));
 const main=box('tl-work');p.append(bar,intro,main);
 mount(main,api);
 p.append(hint('离开前请导出需要保留的内容。'+(id==='calendar'?'以共享日历返回的记录为准。':'切换栏目、刷新或退出时，当前工具的临时输入会被清除。')))
}

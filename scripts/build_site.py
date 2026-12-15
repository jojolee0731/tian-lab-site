#!/usr/bin/env python3
"""Build the static trilingual site. No network or third-party packages required."""
from pathlib import Path
from html import escape
import json
from urllib.parse import quote
import argparse
import re
import struct
from hashlib import sha256
import xml.etree.ElementTree as ET
from member_profile import load_profiles

ROOT=Path(__file__).resolve().parents[1]
BASE='https://jojolee0731.github.io/tian-lab-site/'
LANGS=('en','zh','es')
PAGES=('index','research','publications','people','join','collaborate','news')
def tri(en,zh,es): return dict(zip(LANGS,(en,zh,es)))
def t(value,lang): return value.get(lang,value.get('en','')) if isinstance(value,dict) else str(value or '')
def e(value): return escape(str(value),quote=True)
def read(name): return json.loads((ROOT/'data'/name).read_text())
source=read('site.json')
UI={
'research':tri('Research','研究方向','Investigación'), 'publications':tri('Publications','研究成果','Publicaciones'), 'people':tri('People','团队成员','Equipo'), 'join':tri('Join','加入我们','Únete'), 'collaborate':tri('Collaborate','学术合作','Colaborar'), 'news':tri('News archive','新闻归档','Noticias'),
'index':tri('Brain barriers, molecular tools & imaging','脑屏障、分子工具与成像','Barreras cerebrales, herramientas moleculares e imagen'),
'skip':tri('Skip to content','跳至正文','Saltar al contenido'), 'menu':tri('Menu','导航菜单','Menú'), 'navigation':tri('Main navigation','主导航','Navegación principal'), 'languages':tri('Language','语言','Idioma'),
'explore':tri('Explore our research','了解研究方向','Explorar la investigación'), 'allpapers':tri('All publications','全部论文','Todas las publicaciones'), 'allpeople':tri('Meet the team','认识团队成员','Conoce al equipo'),
'paper':tri('Read paper','阅读论文','Leer el artículo'), 'evidence':tri('Evidence & context','证据与适用范围','Evidencia y contexto'), 'question':tri('The question','科学问题','La pregunta'), 'approach':tri('Our approach','研究思路','Nuestro enfoque'),
'outcome':tri('What this adds','科学贡献','Qué aporta'), 'recent':tri('Recent publications','最近发表','Publicaciones recientes'), 'stories':tri('Research in focus','代表性研究','Investigación destacada'),
'focus':tri('Research interests','研究兴趣','Intereses de investigación'), 'affiliation':tri('Affiliation','所在单位','Afiliación'), 'joined':tri('Joined Tian Lab','入组时间','Incorporación a Tian Lab'), 'details':tri('Profile & contact','资料与联系','Perfil y contacto'),
'qualification':tri('Qualification','学位','Titulación'), 'employment':tri('Employment','在职经历','Trayectoria laboral'),
'clinical':tri('Clinical research members','临床研究成员','Miembros de investigación clínica'), 'postdoc':tri('Postdoctoral researchers','博士后','Investigadores posdoctorales'), 'student':tri('Research students','研究生','Estudiantes de investigación'), 'staff':tri('Technical team','技术组','Equipo técnico'), 'admin':tri('Lab administration','课题组行政联系','Administración del laboratorio'),
'year':tri('Year','年份','Año'), 'topic':tri('Research theme','研究主题','Tema de investigación'), 'all':tri('All','全部','Todas'), 'reset':tri('Reset filters','重置筛选','Restablecer filtros'), 'results':tri('publications shown','篇论文','publicaciones visibles'), 'noresults':tri('No matching publications. Try another filter.','没有符合条件的论文，请调整筛选。','No hay resultados. Prueba otro filtro.'),
'cover':tri('Journal cover illustration','期刊封面插画','Ilustración de portada'), 'covers':tri('Covers & visual stories','封面与视觉故事','Portadas e historias visuales'), 'issue':tri('View journal issue','查看期刊当期目录','Ver el número de la revista'), 'coverrecord':tri('View cover record','查看封面条目','Ver registro de portada'),
'contact':tri('Contact Xiaohe Tian','联系田肖和老师','Contactar con Xiaohe Tian'), 'location':tri('Chengdu, China','中国 · 成都','Chengdu, China'), 'featured':tri('Selected work','代表作','Trabajo destacado'),
'applications':tri('Applications & collaborations','拓展应用与合作','Aplicaciones y colaboraciones'),
'profile':tri('Personal page','个人主页','Página personal'), 'memberlogin':tri('Member sign-in','成员登录','Acceso de miembros'),
'backpeople':tri('Back to the team','返回团队页面','Volver al equipo'), 'aboutmember':tri('About','个人介绍','Presentación'),
'education':tri('Education & experience','教育与经历','Formación y experiencia'), 'projects':tri('Research projects','研究项目','Proyectos de investigación'),
'memberpapers':tri('Publications','发表论文','Publicaciones'), 'contribution':tri('My contribution','个人贡献','Mi contribución'),
'progress':tri('Progress','研究进展','Avances'), 'imagereference':tri('Image source','图片来源','Fuente de la imagen'), 'externallinks':tri('Links','相关链接','Enlaces'),
'inlab':tri('During time at Tian Lab','在Tian Lab期间','Durante la estancia en Tian Lab'), 'beforelab':tri('Before joining Tian Lab','加入Tian Lab之前','Antes de incorporarse a Tian Lab'),
}
HERO=tri('Understanding brain barriers. Designing molecular tools. Reading disease biology.','理解脑屏障，设计分子工具，读出疾病变化。','Comprender las barreras cerebrales. Diseñar herramientas moleculares. Observar la biología de la enfermedad.')
INTRO=tri('We study how brain barriers recognize and transport molecular cargo, and how these processes change in disease. We combine multivalent interface design, molecular probes, and imaging across scales to investigate barrier function, pathological molecule clearance, and responses to intervention.','我们研究分子如何被脑屏障识别与运输，以及这些过程如何影响脑疾病。通过多价界面设计、分子探针和跨尺度成像，我们探索屏障功能、病理分子清除与干预响应之间的联系。','Estudiamos cómo las barreras cerebrales reconocen y transportan moléculas y cómo estos procesos cambian en la enfermedad. Combinamos el diseño de interfaces multivalentes, sondas moleculares e imagen a distintas escalas para investigar la función de las barreras, la eliminación de moléculas patológicas y la respuesta a intervenciones.')
THEMES=[
{'id':'barriers','title':tri('Recognition & transport at brain barriers','脑屏障的识别与运输','Reconocimiento y transporte en barreras cerebrales'),'short':tri('How do molecular interfaces influence receptor recognition, sorting, and transport?','分子界面如何影响受体识别、分选与跨屏障运输？','¿Cómo influyen las interfaces moleculares en el reconocimiento, la clasificación y el transporte?'),'approach':tri('We investigate multivalent interactions and receptor-mediated transport, including LRP1, at the blood–brain and blood–brain tumor barriers (BBB/BBTB). Molecular design is connected to transport behavior, rather than treated as an end in itself.','围绕血脑屏障和血脑肿瘤屏障（BBB/BBTB），研究多价相互作用及 LRP1 等受体介导的运输，将分子界面设计与识别、分选和转运行为联系起来。','Investigamos interacciones multivalentes y transporte mediado por receptores, incluido LRP1, en las barreras hematoencefálica y hematotumoral cerebral. Relacionamos el diseño molecular con el comportamiento del transporte.'),'papers':['sttt-2025-multivalent-clearance','sciadv-2020-precision','sciadv-2020-shuttling','srep-2015-lrp1']},
{'id':'imaging','title':tri('Molecular tools to read biological change','读出生物变化的分子工具','Herramientas para observar cambios biológicos'),'short':tri('What can a molecular probe reveal about a cell state that an image alone cannot?','分子探针能让哪些细胞状态和微环境变化变得可测量？','¿Qué puede revelar una sonda molecular sobre el estado de una célula?'),'approach':tri('Probe chemistry, fluorescence lifetime measurements, super-resolution microscopy, and multimodal imaging connect molecular interactions with cellular and tissue-level readouts. Each method is chosen for the biological question and the scale of evidence it can support.','通过探针化学、荧光寿命、超分辨显微与多模态成像，将分子相互作用连接到细胞和组织层面的读出，根据科学问题选择方法与证据尺度。','La química de sondas, las medidas de vida media de fluorescencia, la microscopía de superresolución y la imagen multimodal conectan interacciones moleculares con lecturas celulares y tisulares. Elegimos cada método según la pregunta y el alcance de su evidencia.'),'papers':['acs-2026-lipid-droplets','bios-2026-telomere','csr-2025-metal-complexes','jmcb-2025-flim']},
{'id':'clearance','title':tri('Clearance pathways & disease response','清除通路与疾病响应','Vías de eliminación y respuesta en la enfermedad'),'short':tri('How are barrier function, pathological molecule clearance, and disease-associated cell states connected?','屏障功能、病理分子清除与疾病相关细胞状态如何相互关联？','¿Cómo se relacionan la función de las barreras, la eliminación de moléculas patológicas y los estados celulares?'),'approach':tri('Alzheimer’s disease provides a shared context for work on amyloid-β clearance, microglial lipid droplets, and the choroid plexus–cerebrospinal fluid pathway. Imaging and intervention studies are interpreted within their specific experimental or clinical setting.','以阿尔茨海默病为重要研究背景，关注 Aβ 清除、小胶质细胞脂滴以及脉络丛—脑脊液通路。成像与干预研究均在各自的实验或临床条件下解释。','La enfermedad de Alzheimer conecta el estudio de la eliminación de amiloide-β, las gotas lipídicas de la microglía y la vía plexo coroideo–líquido cefalorraquídeo. Interpretamos los estudios de imagen e intervención dentro de su contexto experimental o clínico.'),'papers':['alz-2026-choroid-plexus','sttt-2025-multivalent-clearance','acs-2026-lipid-droplets','alz-2026-dclva']}
]
# The confocal crops used below are presentation-only crops from Fig. 3A and
# Fig. 5A of doi:10.1016/j.snb.2026.140291. Keep the scale bars visible and the
# captions marked as related work so they are not mistaken for the story paper.
STORIES=[
{'id':'transport-clearance','theme':'barriers','paper':'sttt-2025-multivalent-clearance','title':tri('From molecular recognition to amyloid-β clearance','从分子识别走向 Aβ 清除','Del reconocimiento molecular a la eliminación de amiloide-β'),'question':tri('Can changing a multivalent interface alter how the brain barrier handles amyloid-β?','改变多价分子界面，能否影响脑屏障对 Aβ 的运输与清除？','¿Puede una interfaz multivalente modificar el transporte y la eliminación de amiloide-β?'),'outcome':tri('A transport-focused line of research connects receptor recognition and molecular design with pathological molecule clearance. The 2025 study reports enhanced Aβ clearance and cognitive outcomes in an APP/PS1 mouse model.','这一研究主线把受体识别和分子设计连接到病理分子清除。2025 年研究在 APP/PS1 小鼠模型中报告了 Aβ 清除增强及认知相关改善。','Esta línea relaciona reconocimiento por receptores y diseño molecular con eliminación de moléculas patológicas. El estudio de 2025 informa de mejoras en la eliminación de Aβ y resultados cognitivos en un modelo murino APP/PS1.'),'limit':tri('Preclinical mouse evidence; it does not establish efficacy in patients.','证据来自临床前小鼠研究，不等同于患者疗效。','Evidencia preclínica en ratones; no demuestra eficacia en pacientes.'),'image':'./assets/images/sttt-2025-november-cover.jpg','caption':UI['cover']},
{'id':'microglial-state','theme':'imaging','paper':'acs-2026-lipid-droplets','title':tri('Reading lipid-droplet states in microglia','读出小胶质细胞脂滴状态','Observar estados de gotas lipídicas en microglía'),'question':tri('How do different Aβ25–35 assemblies relate to lipid-droplet remodeling and microglial function?','不同 Aβ25–35 组装态与脂滴重塑和小胶质细胞功能有何联系？','¿Cómo se relacionan distintos ensamblajes de Aβ25–35 con las gotas lipídicas y la función microglial?'),'outcome':tri('The polarity-sensitive probe BODIPY-LD reads lipid-droplet burden and microenvironment changes from cells to APP/PS1 brain tissue, linking lipid accumulation with reduced phagocytosis in BV2 cellular experiments.','极性敏感探针 BODIPY-LD 将脂滴负荷与微环境变化转为成像读出，从细胞延伸至 APP/PS1 脑组织，并在 BV2 细胞实验中将脂滴积累与吞噬能力下降联系起来。','La sonda BODIPY-LD, sensible a la polaridad, permite observar carga lipídica y cambios del microambiente en células y tejido cerebral APP/PS1, relacionando la acumulación lipídica con una fagocitosis reducida en experimentos con células BV2.'),'limit':tri('Cellular and mouse-tissue evidence; these readouts are not a validated clinical diagnostic test.','证据来自细胞及小鼠脑组织研究，尚不能据此认定为临床诊断方法。','Evidencia celular y de tejido murino; estas lecturas no constituyen una prueba diagnóstica clínica validada.'),'image':'./assets/images/news/2026-snb-ld-ttp-confocal-ld-remodeling.jpg','imageClass':'story-confocal','caption':tri('Related work · confocal lipid-droplet imaging','相关工作 · 脂滴共聚焦成像','Trabajo relacionado · imagen confocal de gotas lipídicas')},
{'id':'csf-clearance','theme':'clearance','paper':'alz-2026-choroid-plexus','title':tri('A barrier-and-clearance perspective on Alzheimer’s disease','从屏障与清除通路理解阿尔茨海默病','Alzheimer desde las barreras y las vías de eliminación'),'question':tri('How is choroid plexus remodeling linked to CSF-mediated clearance and disease progression?','脉络丛重塑与脑脊液介导的清除及疾病进展有何关联？','¿Cómo se relaciona la remodelación del plexo coroideo con la eliminación mediada por LCR y la progresión de la enfermedad?'),'outcome':tri('This study connects choroid plexus remodeling with impaired CSF-mediated clearance, adding a complementary perspective to blood–brain barrier transport research.','该研究将脉络丛重塑与脑脊液介导的清除受损相联系，为血脑屏障运输研究补充另一条屏障与清除通路视角。','El estudio vincula la remodelación del plexo coroideo con una eliminación mediada por LCR alterada, aportando una perspectiva complementaria al transporte por la barrera hematoencefálica.'),'limit':tri('A reported association does not by itself establish causality or treatment benefit.','研究报告的关联不应直接解释为因果关系或治疗获益。','La asociación observada no demuestra por sí sola causalidad ni beneficio terapéutico.'),'image':'./assets/images/news/2026-snb-ld-ttp-confocal-abeta-uptake.jpg','imageClass':'story-confocal','caption':tri('Related work · confocal Aβ-uptake imaging','相关工作 · Aβ 摄取共聚焦成像','Trabajo relacionado · imagen confocal de captación de Aβ')}
]

# ---------------------------------------------------------------------------
# Design layer (2026-12 redesign, “The Gate”). Everything below this line is
# presentation: page structure, interface microcopy and original line artwork.
# Research copy, records and people come from the data files and the constants
# above and are rendered unchanged.
# ---------------------------------------------------------------------------
UI.update({
'imagesource':tri('Image source','图片来源','Fuente de la imagen'),
'pubindex':tri('Index of publications by year','按年份排列的论文索引','Índice de publicaciones por año'),
'pubindexhint':tri('One line per paper, by year of publication. Taller lines mark selected work.','每条线代表一篇论文，按发表年份排列；较长的线为代表作。','Una línea por artículo, por año de publicación. Las líneas altas señalan trabajos destacados.'),
'allyears':tri('All years','全部年份','Todos los años'),'allthemes':tri('All themes','全部主题','Todos los temas'),'result1':tri('publication shown','篇论文','publicación visible'),
'onpage':tri('On this page','本页内容','En esta página'),
'home':tri('Tian Lab home','Tian Lab 首页','Inicio de Tian Lab'),
'tagline':tri('Brain barriers & molecular imaging','脑屏障与分子影像','Barreras cerebrales e imagen'),
'pi':tri('Principal investigator','课题组负责人','Investigador principal'),
'storylink':tri('Research story','研究解读','Historia de investigación'),
'fromlab':tri('From the lab','研究动态','Actualidad del laboratorio'),
'journaldesk':tri('Journal submission links','期刊投稿导航','Enlaces de envío a revistas'),
'observed':tri('From the instruments','来自仪器的影像','Desde el microscopio'),
'observedlede':tri('Recordings and images from the lab’s experiments and archive.','课题组实验与存档中的影像。','Grabaciones e imágenes de los experimentos y el archivo del laboratorio.'),
'play':tri('Play','播放','Reproducir'),'pause':tri('Pause','暂停','Pausar'),'fullscreen':tri('Full screen','全屏','Pantalla completa'),'openimage':tri('Open the full image','查看完整图像','Abrir la imagen completa'),
'colophon':tri('Set in Bodoni Moda, Michroma and IBM Plex Mono.','字体：Bodoni Moda、Michroma、IBM Plex Mono。','Compuesto en Bodoni Moda, Michroma e IBM Plex Mono.'),
})
DESIGN='assets/design/'
ART='assets/images/design/'
def exists(rel): return (ROOT/rel).is_file()
_SIZES={}
def image_size(rel):
 """Pixel size from the file header, so every <img> reserves its true shape."""
 if rel in _SIZES:return _SIZES[rel]
 size=(800,800)
 try:
  with open(ROOT/rel,'rb') as f:
   head=f.read(32)
   if head[:8]==b'\x89PNG\r\n\x1a\n':size=struct.unpack('>II',head[16:24])
   elif head[:2]==b'\xff\xd8':
    f.seek(2)
    while True:
     b=f.read(1)
     if not b:break
     if b!=b'\xff':continue
     m=f.read(1)
     while m==b'\xff':m=f.read(1)
     if not m:break
     k=m[0]
     if k in (0xD8,0x01) or 0xD0<=k<=0xD7:continue
     n=struct.unpack('>H',f.read(2))[0]
     if k in (0xC0,0xC1,0xC2,0xC3,0xC5,0xC6,0xC7,0xC9,0xCA,0xCB,0xCD,0xCE,0xCF):
      d=f.read(5);h,w=struct.unpack('>HH',d[1:5]);size=(w,h);break
     f.seek(n-2,1)
   elif head[:4]==b'RIFF' and head[8:12]==b'WEBP':
    kind=head[12:16]
    if kind==b'VP8X':size=(1+int.from_bytes(head[24:27],'little'),1+int.from_bytes(head[27:30],'little'))
    elif kind==b'VP8L':v=int.from_bytes(head[21:25],'little');size=(1+(v&0x3FFF),1+((v>>14)&0x3FFF))
    elif kind==b'VP8 ':size=(int.from_bytes(head[26:28],'little')&0x3FFF,int.from_bytes(head[28:30],'little')&0x3FFF)
 except (OSError,struct.error):pass
 _SIZES[rel]=tuple(size);return _SIZES[rel]
_COPIES={}
def lighter(rel):
 """Optional smaller WebP copy of a supplied image, listed in assets/design/image-copies.json with the SHA-256 of the
 original it was made from. If the list is unreadable, or the original is replaced or missing, the original is served."""
 if 'list' not in _COPIES:
  try:data=json.loads((ROOT/DESIGN/'image-copies.json').read_text(encoding='utf-8'))
  except (OSError,ValueError):data={}
  _COPIES['list']=data if isinstance(data,dict) else {}
 if rel not in _COPIES:
  entry=_COPIES['list'].get(rel);entry=entry if isinstance(entry,dict) else {}
  copy=entry.get('copy');copy=copy if isinstance(copy,str) and copy.startswith(ART+'opt/') else ''
  _COPIES[rel]=copy if copy and exists(copy) and exists(rel) and sha256((ROOT/rel).read_bytes()).hexdigest()==entry.get('sha256') else ''
 return _COPIES[rel]
def mark_data():
 """The official mark's path data, handed to the homepage artwork so it always follows the logo file.
 Raises ValueError (or ParseError, OSError) when the file is not the expected kind of SVG."""
 root=ET.parse(ROOT/'assets/logo-mark.svg').getroot()
 box=[float(v) for v in (root.get('viewBox') or '').replace(',',' ').split()]
 if len(box)!=4 or box[2]<=0 or box[3]<=0:raise ValueError('logo viewBox')
 paths=[]
 for node in root.iter('{http://www.w3.org/2000/svg}path'):
  d=(node.get('d') or '').strip();move=re.fullmatch(r'\s*translate\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)\s*\)\s*',node.get('transform') or 'translate(0,0)')
  if not d or not move:raise ValueError('logo path')
  paths.append({'d':d,'tx':float(move.group(1)),'ty':float(move.group(2))})
 if not paths:raise ValueError('logo has no paths')
 return json.dumps({'viewBox':box[2:],'paths':paths},separators=(',',':'))
# Original line drawings for the three themes. Abstract, decorative, no data.
def ticks(y,gap=None):
 return ''.join(f'<path d="M{x} {y}v7"/>' for x in range(9,112,6) if not gap or not gap[0]<x<gap[1])
GLYPHS={
'barriers':'<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false"><g class="g-brass">'+ticks(50,(52,68))+ticks(63,(52,68))+'<circle cx="27" cy="30" r="3.2"/><path d="M27 34v12"/><circle cx="93" cy="36" r="3.2"/><path d="M93 40v6"/></g><g class="g-signal"><path d="M60 12v96"/><circle cx="60" cy="12" r="3.4" class="g-fill"/><circle cx="60" cy="108" r="3.4"/></g></svg>',
'imaging':'<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false"><g class="g-brass"><circle cx="60" cy="60" r="33"/><circle cx="60" cy="60" r="47" stroke-dasharray="1.5 5"/><path d="M60 4v9M60 107v9M4 60h9M107 60h9"/></g><g class="g-signal">'+''.join(f'<path d="M60 {44-(6 if a%60==0 else 0)}V49" transform="rotate({a} 60 60)"/>' for a in range(0,360,30))+'<circle cx="60" cy="60" r="5" class="g-fill"/></g></svg>',
'clearance':'<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false"><g class="g-brass"><path d="M8 34c34 0 44 26 104 26M8 86c34 0 44-26 104-26M8 60h104"/><circle cx="20" cy="34.6" r="2.6"/><circle cx="36" cy="38" r="2.6"/><circle cx="24" cy="60" r="2.6"/><circle cx="18" cy="85.4" r="2.6"/><circle cx="42" cy="80" r="2.6"/><circle cx="56" cy="60" r="2.6"/><circle cx="66" cy="53" r="2.2"/><circle cx="78" cy="60" r="1.8"/><circle cx="90" cy="60" r="1.2"/></g><g class="g-signal"><path d="M104 52v16"/><circle cx="112" cy="60" r="3.4" class="g-fill"/></g></svg>',
}

# Only records cleared for public distribution belong here.
MEDIA=[]
HOME_MEDIA=()
RESEARCH_MEDIA=()

def versioned(asset):
 return asset + '?v=' + sha256((ROOT/asset).read_bytes()).hexdigest()[:12]

class Site:
 def __init__(self,lang):
  self.lang=lang;self.prefix='./' if lang=='en' else '../'
  self.pubs=read('publications.json');self.people=read('people.json');self.contact=read('contact.json')
  self.pmap={p['id']:p for p in self.pubs['items']}
  self.profiles=load_profiles(ROOT,self.people['items'])
  self.membermap={p['id']:p for p in self.people['items']}
  self.count=0
 def tx(self,x): return e(t(x,self.lang))
 def u(self,k):return self.tx(UI[k])
 def asset(self,path):return self.prefix+path.removeprefix('./')
 def img(self,path,alt,cls='',eager=False):
  rel=path.removeprefix('./');w,h=image_size(rel)
  tag=f'<img src="{e(self.asset(path))}" alt="{self.tx(alt)}" class="{cls}" width="{w}" height="{h}" loading="{"eager" if eager else "lazy"}" decoding="async">'
  small=lighter(rel)
  return f'<picture><source srcset="{e(self.prefix+small)}" type="image/webp">{tag}</picture>' if small else tag
 def link(self,page,label,cls='text-link',anchor=''):
  return f'<a class="{cls}" href="{page}.html{anchor}">{label}<span aria-hidden="true"> ↗</span></a>'
 def email(self,subject=None,cls='button'):
  address=self.contact['pi']['email'];url='mailto:'+address+ ('?subject='+quote(subject) if subject else '')
  return f'<a class="{cls}" href="{e(url)}">{self.u("contact")} <span aria-hidden="true">↗</span></a>'
 def paperlink(self,pid):
  p=self.pmap[pid];return self.link('publications',e(p['journal'])+' · '+e(p['year']),'text-link','#paper-'+pid)
 def band(self,inner,tone='night',cls='',ident='',crossing=False):
  """A full-width band. Night bands are the unseen side of the barrier, plate bands the read-out side."""
  return f'<section class="band {tone}{" crossing" if crossing else ""}{" "+cls if cls else ""}"'+(f' id="{ident}"' if ident else '')+f'><div class="wrap">{inner}</div></section>'
 def heading(self,title,body='',kicker='',level=1):
  mark=''
  if level>1:
   self.count+=1;mark=f'<span class="idx">{self.count:02d}</span>'
  eyebrow=f'<p class="eyebrow">{mark}{("<span>"+kicker+"</span>") if kicker else ""}</p>' if (mark or kicker) else ''
  return f'<div class="heading">{eyebrow}<h{level}>{title}</h{level}>'+(f'<p class="lede">{body}</p>' if body else '')+'</div>'
 def theme_cards(self,level=3):
  return '<div class="theme-grid">'+''.join(f'<a class="theme-card" href="research.html#{v["id"]}"><span class="glyph">{GLYPHS[v["id"]]}</span><span class="index">0{i+1}</span><h{level}>{self.tx(v["title"])}</h{level}><p>{self.tx(v["short"])}</p><span class="arrow" aria-hidden="true">↗</span></a>' for i,v in enumerate(THEMES))+'</div>'
 def exhibit(self,image,caption,cls='',source=''):
  """A real image shown whole: no crop, caption and provenance always visible."""
  if not exists(image.removeprefix('./')):return ''
  joined=' · '+source.split('>',1)[1].rsplit('<',1)[0] if source.startswith('<span class="exhibit-source">STTT') else ''
  if joined:source=''
  return f'<figure class="exhibit {cls}"><div class="exhibit-image">{self.img(image,caption)}</div><figcaption><span>{self.tx(caption)}{joined}</span>{source}</figcaption></figure>'
 def story(self,v,full=False):
  parts=f'<p class="eyebrow"><span>{self.tx(next(x["title"] for x in THEMES if x["id"]==v["theme"]))}</span></p><h3>{self.tx(v["title"])}</h3>'
  if full:parts+=f'<h4>{self.u("question")}</h4><p class="story-question">{self.tx(v["question"])}</p>'
  parts+=f'<p>{self.tx(v["outcome"])}</p><p class="evidence"><strong>{self.u("evidence")}:</strong> {self.tx(v["limit"])}</p><p class="story-links">{self.paperlink(v["paper"])}'
  if not full:parts+=self.link('research',self.u('storylink'),'quiet-link','#'+v['id'])
  parts+='</p>'
  # The confocal fields are related work from doi:10.1016/j.snb.2026.140291; name that record beside the image.
  source=''
  if v.get('imageClass')=='story-confocal':
   origin=self.paperlink('snb-2026-ld-ttp') if 'snb-2026-ld-ttp' in self.pmap else '<a class="text-link" href="https://doi.org/10.1016/j.snb.2026.140291">doi:10.1016/j.snb.2026.140291<span aria-hidden="true"> ↗</span></a>'
   source=f'<span class="exhibit-source">{self.u("imagesource")}: {origin}</span>'
  kind='exhibit-field' if v.get('imageClass')=='story-confocal' else 'exhibit-cover'
  # The first story shows the STTT 2025 cover; name the issue beside it, as the previous homepage did.
  if v['image'].endswith('sttt-2025-november-cover.jpg'):source='<span class="exhibit-source">STTT 2025</span>'
  return f'<article class="story {"story-full" if full else ""}" id="{v["id"]}">{self.exhibit(v["image"],v["caption"],kind,source)}<div class="story-copy">{parts}</div></article>'
 def paper(self,p,compact=False,level=3):
  doi=p.get('doi',''); url=p.get('url') or 'https://doi.org/'+doi
  topics=' '.join(p['topics']); journal='<span class="paper-journal">'+e(p['journal'])+' · '+e(p['year'])
  if not compact:
   if p.get('volume'): journal+=' · '+e(p['volume'])+(':'+e(p['pages']) if p.get('pages') else '')
   kind={'research':tri('Research article','原创研究','Artículo de investigación'),'review':tri('Review','综述','Revisión'),'clinical':tri('Clinical study','临床研究','Estudio clínico')}
   journal+='</span><span class="paper-kind">'+self.tx(kind[p['type']])+('</span><span class="selected-label">'+self.u('featured') if p['selected'] else '')+'</span>'
  else:journal+='</span>'
  details=''
  if not compact:
   authors=p['authors'];authors='; '.join(authors) if isinstance(authors,list) else authors
   details=f'<p class="authors">{e(authors)}</p><p class="paper-summary">{self.tx(p.get("summary",{}))}</p><p class="paper-links"><a href="{e(url)}">{self.u("paper")} ↗</a>'+ (f'<span class="doi">DOI: {e(doi)}</span>' if doi else '')+'</p>'
  else:details=self.link('publications',self.u('paper'),'text-link','#paper-'+p['id'])
  return f'<article class="paper-row{" is-selected" if p["selected"] and not compact else ""}" id="paper-{p["id"]}" data-year="{p["year"]}" data-topics="{e(topics)}"><div class="paper-meta">{journal}</div><div class="paper-body"><h{level} lang="en">{e(p["title"])}</h{level}>{details}</div></article>'
 def spectrum(self):
  """Every record as one line, oldest to newest: an index that is also a way in. Links work without JavaScript."""
  items=sorted(self.pubs['items'],key=lambda p:(p['year'],p.get('publishedOnline','')))
  years=sorted(set(p['year'] for p in items))
  h=f'<nav class="spectrum" aria-label="{self.u("pubindex")}"><ol>'
  for y in years:
   group=[p for p in items if p['year']==y]
   h+=f'<li style="--n:{len(group)}"><span class="spectrum-lines">'+''.join(f'<a href="#paper-{p["id"]}" class="t-{e(p["topics"][0]) if p["topics"] else "unsorted"}{" is-selected" if p["selected"] else ""}" title="{e(p["journal"])} · {e(p["year"])} — {e(p["title"])}"><span class="visually-hidden">{e(p["journal"])} · {e(p["year"])} — <span lang="en">{e(p["title"])}</span></span></a>' for p in group)+f'</span><span class="spectrum-year" aria-hidden="true">{e(y)}</span></li>'
  key=[(v['id'],v['title']) for v in THEMES]+[('applications',UI['applications'])]
  h+='</ol><ul class="spectrum-key">'+''.join(f'<li class="t-{k}">{self.tx(label)}</li>' for k,label in key)+'</ul><p class="spectrum-note">'+self.u('pubindexhint')+'</p><p class="spectrum-readout" aria-hidden="true" hidden></p></nav>'
  return h
 def team_contacts(self,home=False):
  """Use the public contact directory to distinguish the lab office from other researchers."""
  pi=self.people['pi']
  admin=self.contact.get('admin')
  level=3 if home else 2
  def contact(kind,portrait,name,role,description,actions):
   anchor='' if home else kind
   alt=pi.get('imageAlt',name) if kind=='pi' and not home else name
   ident=f' id="{anchor}"' if anchor else ''
   detail=f'<p class="contact-detail">{description}</p>' if description else ''
   copy_id=f' id="person-{e(admin["memberId"])}"' if kind=='admin' and not home else ''
   return (f'<article class="team-contact {kind}-card"{ident}>'
           f'<div class="portrait {kind}-portrait">{self.img(portrait,alt,eager=not home)}</div>'
           f'<div class="contact-copy"{copy_id}><p class="contact-role">{role}</p>'
           f'<h{level}>{self.tx(name)}</h{level}>{detail}<div class="contact-links">{actions}</div></div></article>')
  pi_name=tri('Xiaohe Tian','田肖和','Xiaohe Tian') if home else tri('Xiaohe Tian, PhD','田肖和 博士','Xiaohe Tian, PhD')
  pi_links=(self.link('people',self.u('profile'),'text-link','#pi') if home else '')+self.email(cls='quiet-link' if home else 'text-link')
  # The PI title is already set above the name. Keep the other titles from the directory.
  titles=re.split(r'\s*·\s*|\s+/\s+',t(pi['role'],self.lang))
  credentials=' · '.join(title for title in titles if title.casefold()!=t(UI['pi'],self.lang).casefold())
  cards=contact('pi',pi['image'],pi_name,self.u('pi'),e(credentials),pi_links)
  if admin:
   label=self.tx(tri('Lab assistant','课题组助理','Asistente del laboratorio')) if home else self.tx(admin['role'])
   mail=e(admin['email'])
   action=self.tx(tri('Email the lab office','联系助理','Escribir al laboratorio')) if home else mail
   arrow='<span aria-hidden="true"> ↗</span>' if home else ''
   mail_link=f'<a class="text-link" href="mailto:{mail}">{action}{arrow}</a>'
   profile=self.link('person-'+admin['memberId'],self.u('profile'),'quiet-link')
   desc=self.tx(tri('Onboarding, scheduling and lab coordination','入组安排、排期与日常协调','Incorporación, agenda y coordinación')) if home else self.tx(admin['responsibilities'])
   cards+=contact('admin',admin['image'],admin['name'],label,desc,mail_link+profile)
  return '<div class="team-contacts">'+cards+'</div>'
 def member(self,p,mini=False):
  name=p['name'] if self.lang=='zh' else p.get('nameEn',p['name'])
  portrait='<div class="portrait">'+self.img(p['image'],name)+'</div>'
  s=portrait+f'<div class="member-copy"><h3>{e(name)}</h3><p class="member-role">{self.tx(p["role"])}</p>'
  if t(p.get('labNote'),self.lang):s+='<p class="member-role member-lab">'+self.tx(p['labNote'])+'</p>'
  if not mini:
   if t(p.get('focus'),self.lang):s+=f'<p class="member-focus">{self.tx(p["focus"])}</p>'
   s+='<details><summary>'+self.u('details')+'</summary><div class="member-details">'
   s+=f'<p>{self.tx(p["affiliation"])}</p>'
   if p.get('joined'):s+=f'<p>{self.u("joined")}: {e(p["joined"])}</p>'
   if p.get('qualification'):s+='<p>'+self.u('qualification')+': '+self.tx(p['qualification'])+'</p>'
   if p.get('employment'):s+='<p>'+self.u('employment')+': '+self.tx(p['employment'])+'</p>'
   if p.get('email'):s+=f'<a href="mailto:{e(p["email"])}">{e(p["email"])}</a>'
   s+='</div></details>'
  s+=self.link('person-'+p['id'],self.u('profile'),'quiet-link profile-member-link')
  return f'<article class="member {"member-mini" if mini else ""}"'+('' if mini else f' id="person-{p["id"]}"')+'>'+s+'</div></article>'
 def profile_value(self,content,key):
  primary=content.get(key,'');english=content.get(key+'_en','')
  if self.lang=='zh':return (primary,'zh-CN') if primary else (english,'en')
  return (english,'en') if english else (primary,'zh-CN')
 def profile_text(self,content,key,tag='p',cls='profile-text'):
  value,lang=self.profile_value(content,key)
  return f'<{tag} class="{e(cls)}" lang="{lang}">{e(value)}</{tag}>' if value else ''
 def person_page(self,member_id):
  p=self.membermap[member_id];record=self.profiles.get(member_id,{})
  content=record.get('content',{});name=p['name'] if self.lang=='zh' else p.get('nameEn',p['name'])
  role=self.contact['admin']['role'] if p['group']=='admin' and self.contact.get('admin',{}).get('memberId')==member_id else p['role']
  avatar=content.get('avatar_path') or p['image'];email=content.get('public_email') or p.get('email','')
  h='<section class="band night profile-top"><div class="wrap"><a class="profile-back" href="people.html#person-'+e(member_id)+'">← '+self.u('backpeople')+'</a><div class="profile-hero"><div class="portrait profile-portrait-frame">'+self.img(avatar,name,'profile-portrait',True)+'</div><div class="profile-hero-copy"><p class="eyebrow"><span>'+self.u('profile')+'</span></p><h1 lang="'+('zh-CN' if name==p['name'] and not name.isascii() else 'en')+'">'+e(name)+'</h1>'
  if self.lang!='zh' and name!=p['name']:h+='<p class="profile-native-name" lang="zh-CN">'+e(p['name'])+'</p>'
  h+='<p class="member-role">'+self.tx(role)+'</p>'
  if t(p.get('labNote'),self.lang):h+='<p class="member-role member-lab">'+self.tx(p['labNote'])+'</p>'
  if t(p.get('focus'),self.lang):h+='<p class="profile-focus">'+self.tx(p['focus'])+'</p>'
  h+='<dl class="profile-identity"><div><dt>'+self.u('affiliation')+'</dt><dd>'+self.tx(p['affiliation'])+'</dd></div>'
  if p.get('joined'):h+='<div><dt>'+self.u('joined')+'</dt><dd>'+e(p['joined'])+'</dd></div>'
  if p.get('qualification'):h+='<div><dt>'+self.u('qualification')+'</dt><dd>'+self.tx(p['qualification'])+'</dd></div>'
  if p.get('employment'):h+='<div><dt>'+self.u('employment')+'</dt><dd>'+self.tx(p['employment'])+'</dd></div>'
  h+='</dl>'
  if email:h+='<div class="profile-contact"><a href="mailto:'+e(quote(email,safe='@.+'))+'">'+e(email)+'</a></div>'
  h+='</div></div>'
  # Supplied English is optional; mark original languages rather than machine-translating research claims.
  pairs=[self.profile_value(content,k) for k in ('bio','interests','education')]
  for project in content.get('projects',[]):pairs.extend(self.profile_value(project,k) for k in ('title','question','approach','contribution','progress','image_caption'))
  for paper in content.get('papers',[]):pairs.append(self.profile_value(paper,'contribution'))
  used={lang for value,lang in pairs if value}
  if self.lang=='es' and used:
   h+='<p class="profile-language-note">'+self.tx(tri('','','Los textos de investigación se muestran en el inglés proporcionado por su autor o, si no está disponible, en el original chino.'))+'</p>'
  elif self.lang=='en' and 'zh-CN' in used:
   h+='<p class="profile-language-note">Some research details are shown in their original Chinese; an English version has not been supplied.</p>'
  elif self.lang=='zh' and 'en' in used:
   h+='<p class="profile-language-note">部分研究内容按成员提供的英文原文展示。</p>'
  sections=[]
  for key,label in [('bio','aboutmember'),('interests','focus'),('education','education')]:
   if self.profile_value(content,key)[0]:sections.append((key,label))
  if content.get('projects'):sections.append(('projects','projects'))
  if content.get('papers'):sections.append(('papers','memberpapers'))
  if content.get('links'):sections.append(('links','externallinks'))
  if sections:h+='<nav class="profile-nav" aria-label="'+self.u('profile')+'">'+''.join('<a href="#'+key+'">'+self.u(label)+'</a>' for key,label in sections)+'</nav>'
  h+='</div></section>'
  if not sections:return h
  h+='<div class="band plate crossing profile-body"><div class="wrap">'
  for key,label in [('bio','aboutmember'),('interests','focus'),('education','education')]:
   body=self.profile_text(content,key)
   if body:h+='<section class="profile-section" id="'+key+'"><h2>'+self.u(label)+'</h2>'+body+'</section>'
  if content.get('projects'):
   h+='<section class="profile-section" id="projects"><h2>'+self.u('projects')+'</h2>'
   for i,project in enumerate(content['projects'],1):
    h+='<article class="profile-project" id="project-'+str(i)+'">'+self.profile_text(project,'title','h3','')+'<div class="profile-project-grid'+(' has-image' if project.get('image_path') else '')+'"><dl>'
    for key,label in [('question','question'),('approach','approach'),('contribution','contribution'),('progress','progress')]:
     text=self.profile_text(project,key,'dd')
     if text:h+='<dt>'+self.u(label)+'</dt>'+text
    h+='</dl>'
    if project.get('image_path'):
     caption,lang=self.profile_value(project,'image_caption')
     h+='<figure class="exhibit exhibit-field"><div class="exhibit-image">'+self.img(project['image_path'],caption)+'</div><figcaption lang="'+lang+'"><span>'+e(caption)+'</span>'
     if project.get('image_source'):h+='<span class="profile-image-source exhibit-source">'+self.u('imagereference')+': '+e(project['image_source'])+'</span>'
     h+='</figcaption></figure>'
    h+='</div></article>'
   h+='</section>'
  if content.get('papers'):
   h+='<section class="profile-section" id="papers"><h2>'+self.u('memberpapers')+'</h2><ol class="profile-papers">'
   for paper in content['papers']:
    h+='<li class="profile-paper"><span class="profile-paper-context">'+self.u('inlab' if paper['context']=='in_lab' else 'beforelab')+'</span><h3>'+e(paper['title'])+'</h3>'
    if paper.get('authors'):h+='<p class="authors">'+e(paper['authors'])+'</p>'
    if paper.get('journal') or paper.get('year'):h+='<p class="profile-paper-journal">'+e(' · '.join(x for x in (paper.get('journal'),paper.get('year')) if x))+'</p>'
    if paper.get('doi'):h+='<p><a href="https://doi.org/'+e(quote(paper['doi'],safe='/():;'))+'" rel="noopener noreferrer">'+self.u('paper')+' ↗</a></p>'
    contribution=self.profile_text(paper,'contribution')
    if contribution:h+='<h4>'+self.u('contribution')+'</h4>'+contribution
    h+='</li>'
   h+='</ol></section>'
  if content.get('links'):
   h+='<section class="profile-section" id="links"><h2>'+self.u('externallinks')+'</h2><ul class="profile-external-links">'+''.join('<li><a href="'+e(link['url'])+'" rel="noopener noreferrer">'+e(link['label'])+' ↗</a></li>' for link in content['links'])+'</ul></section>'
  return h+'</div></div>'
 def actions(self):
  a=tri('A question worth exploring together.','从一个值得共同研究的问题开始。','Una pregunta para explorar juntos.')
  return self.band('<h2>'+self.tx(a)+'</h2><div class="action-links">'+self.link('join',self.u('join'),'button')+self.link('collaborate',self.u('collaborate'),'button button-outline')+'</div>','night','action-band',crossing=True)
 def gate(self):
  """Homepage opening: the mark as a monolith, light passing its channel. A still image carries every device; WebGL joins where it can."""
  lines=['理解脑屏障，','设计分子工具，','读出疾病变化。'] if self.lang=='zh' else [s for s in re.split(r'(?<=\.)\s+',t(HERO,self.lang)) if s]
  wide,tall=ART+'gate-still-wide.jpg',ART+'gate-still-tall.jpg';still=''
  first=wide if exists(wide) else tall if exists(tall) else ''
  if first:
   w,hh=image_size(first)
   narrow=f'<source media="(max-width: 899px)" srcset="{self.prefix}{tall}">' if first==wide and exists(tall) else ''
   still=f'<picture>{narrow}<img src="{self.prefix}{first}" alt="" width="{w}" height="{hh}" decoding="async" fetchpriority="high"></picture>'
  try:mark=mark_data()
  except (OSError,ValueError,ET.ParseError):mark=''
  h='<section class="gate" data-gate-host><div class="gate-view" aria-hidden="true">'+still+('<canvas data-gate data-mark="'+e(mark)+'"></canvas>' if mark else '')+'</div>'
  h+='<div class="gate-copy"><p class="eyebrow"><span>'+self.tx(source['copy']['heroEyebrow'])+'</span></p><h1>'+' '.join('<span>'+e(v)+'</span>' for v in lines)+'</h1><p class="hero-body">'+self.tx(INTRO)+'</p><div class="hero-actions">'+self.link('research',self.u('explore'),'button')+self.link('join',self.u('join'),'button button-outline')+'</div></div>'
  h+='</section>'
  return h
 def observed(self,ids,level=2):
  """Authentic recordings and images from the lab, each with its own caption and credit (see MEDIA)."""
  items=[m for m in MEDIA if m['id'] in ids and exists(m['src'])]
  if not items:return ''
  h=''
  for n,m in enumerate(items):
   caption='<figcaption><span class="observed-title">'+self.tx(m['title'])+'</span><span>'+self.tx(m['caption'])+'</span><span class="exhibit-source">'+self.tx(m['credit'])+'</span></figcaption>'
   if m['kind']=='video':
    poster=f' poster="{self.prefix}{m["poster"]}"' if m.get('poster') and exists(m['poster']) else ''
    w,hh=m.get('size',(1280,720))
    body=f'<div class="exhibit-image"><video src="{self.prefix}{m["src"]}"{poster} width="{w}" height="{hh}" muted loop playsinline preload="none" controls aria-label="{self.tx(m["title"])}"></video></div>'
   else:body='<div class="exhibit-image"><a class="exhibit-open" href="'+self.prefix+m['src']+'" aria-label="'+self.u('openimage')+': '+self.tx(m['title'])+'">'+self.img(m['src'],m['title'])+'</a></div>'
   h+=f'<figure class="exhibit observed observed-{m["kind"]}{" observed-lead" if n==0 and len(items)>1 else ""}" id="{m["id"]}" data-play="{self.u("play")}" data-pause="{self.u("pause")}" data-full="{self.u("fullscreen")}">{body}{caption}</figure>'
  return h
 def index(self):
  h=self.gate()
  h+=self.band(self.heading(self.tx(tri('Three connected questions.','三个相互连接的研究问题。','Tres preguntas conectadas.')),self.tx(tri('Molecular recognition shapes transport. Probes make its consequences measurable. Disease models reveal why it matters.','分子识别影响运输，探针使变化可测量，疾病研究揭示其生物学意义。','El reconocimiento molecular influye en el transporte. Las sondas permiten medir sus efectos. Los modelos de enfermedad revelan su relevancia.')),self.u('research'),2)+self.theme_cards(),'night','themes','research')
  seen=self.observed(HOME_MEDIA)
  if seen:h+=self.band(self.heading(self.u('observed'),self.u('observedlede'),'',2)+'<div class="observed-grid">'+seen+'</div>','night','observatory','observed',True)
  h+=self.band(self.heading(self.u('stories'),'','',2)+'<div class="story-grid">'+''.join(self.story(s) for s in STORIES)+'</div>','plate','stories','selected-work',True)
  h+=self.band('<div class="section-top">'+self.heading(self.u('recent'),'','',2)+self.link('publications',self.u('allpapers'))+'</div><div class="paper-list">'+''.join(self.paper(self.pmap[x],True) for x in self.pubs['recentIds'][:6])+'</div>','night','recent','publications',True)
  n_html='<div class="section-top">'+self.heading(self.u('fromlab'),'','',2)+self.link('news',self.u('news'))+'</div><div class="news-short">'
  for i,n in enumerate(source['news'][:3]):
   n_html+='<article>'
   if n.get('image'):n_html+='<figure class="dispatch-figure">'+self.img(n['image'],n['imageAlt'])+'</figure>'
   n_html+=f'<span class="date">{e(n["date"])}</span><h3><a href="news.html#news-{i+1}">{self.tx(n["title"])}</a></h3>'
   if n.get('image'):n_html+='<p>'+self.tx(n['body'])+'</p>'
   n_html+='</article>'
  h+=self.band(n_html+'</div>','night','dispatches','news')
  ids=['member-15','member-01','member-07']
  admin_id=(self.contact.get('admin') or {}).get('memberId')
  candidates=[p for p in self.people['items'] if p['group']!='admin' and p['id']!=admin_id]
  chosen=[p for i in ids for p in candidates if p['id']==i]
  chosen+=[p for p in candidates if p not in chosen][:len(ids)-len(chosen)]
  h+=self.band('<div class="section-top">'+self.heading(self.tx(tri('A team across disciplines.','一支跨学科的研究团队。','Un equipo entre disciplinas.')),self.tx(tri('Meet the people working across molecular design, imaging, and brain disease research.','认识参与分子设计、成像与脑疾病研究的团队成员。','Conoce a las personas que trabajan en diseño molecular, imagen y enfermedades cerebrales.')),self.u('people'),2)+self.link('people',self.u('allpeople'))+'</div>'+self.team_contacts(home=True)+'<div class="people-preview">'+''.join(self.member(p,True) for p in chosen)+'</div>','plate','team','people',True)
  return h+self.actions()
 def research(self):
  h=self.band(self.heading(self.u('research'),self.tx(INTRO),self.tx(tri('From interfaces to disease biology','从分子界面到疾病生物学','De interfaces a biología de la enfermedad')))+self.theme_cards(2),'night','intro intro-research')
  for i,v in enumerate(THEMES):
   self.count+=1
   h+=self.band(f'<div class="chamber-number" aria-hidden="true">0{i+1}</div><div class="chamber-title"><span class="glyph">{GLYPHS[v["id"]]}</span><h2>{self.tx(v["title"])}</h2></div><div class="chamber-copy"><h3>{self.u("question")}</h3><p class="lede">{self.tx(v["short"])}</p><h3>{self.u("approach")}</h3><p>{self.tx(v["approach"])}</p><div class="related-papers">'+''.join(self.paperlink(x) for x in v['papers'])+'</div></div>','night','chamber theme-detail',v['id'],True)
  seen=self.observed(RESEARCH_MEDIA)
  if seen:h+=self.band(self.heading(self.u('observed'),'','',2)+'<div class="observed-grid">'+seen+'</div>','night','observatory','observed',True)
  h+=self.band(self.heading(self.u('stories'),'','',2)+''.join(self.story(s,True) for s in STORIES),'plate','stories stories-full','',True)
  h+=self.band(self.heading(self.u('applications'),self.tx(tri('Related work extends molecular probes and intervention readouts to other biological settings, including liver and skin models, vaccine adjuvants, and cellular injury. These applications remain connected to specific publications rather than presented as separate core research programmes.','相关研究将分子探针与干预读出拓展到肝脏和皮肤模型、疫苗佐剂及细胞损伤等场景。这些应用通过具体论文呈现，作为主线之外的拓展与合作。','Otros trabajos extienden sondas y lecturas de intervención a modelos hepáticos y cutáneos, adyuvantes de vacunas y lesión celular. Estas aplicaciones se presentan mediante sus publicaciones como extensiones y colaboraciones.')),'',2)+self.link('publications',self.u('allpapers')),'night','applications','',True)
  return h+self.actions()
 def publications(self):
  description=tri('A curated record of the lab’s published work. Follow a scientific question, or browse by year.','沿着科学问题阅读代表作，也可以按年份浏览已发表研究。','Una selección del trabajo publicado. Sigue una pregunta científica o explora por año.')
  h='<section class="band night intro intro-index"><div class="wrap">'+self.heading(self.u('publications'),self.tx(description))+self.spectrum()
  h+='<div class="filters" hidden><label>'+self.u('year')+'<select id="filter-year"><option value="all">'+self.u('allyears')+'</option>'
  for y in sorted(set(x['year'] for x in self.pubs['items']),reverse=True):h+=f'<option value="{y}">{y}</option>'
  h+='</select></label><label>'+self.u('topic')+'<select id="filter-topic"><option value="all">'+self.u('allthemes')+'</option>'
  for v in THEMES:h+=f'<option value="{v["id"]}">{self.tx(v["title"])}</option>'
  h+='<option value="applications">'+self.u('applications')+'</option></select></label><button type="button" id="reset-filters">'+self.u('reset')+'</button><p id="filter-count" role="status" data-label="'+self.u('results')+'" data-one="'+self.u('result1')+'"></p></div></div></section>'
  h+='<section class="band plate crossing record"><div class="wrap"><p id="no-results" hidden>'+self.u('noresults')+'</p><div id="publication-list">'
  h+=''.join(self.paper(p,level=2) for p in sorted(self.pubs['items'],key=lambda p:(p['year'],p.get('publishedOnline','')),reverse=True))+'</div></div></section>'
  c='<div class="cover-grid">'
  for c_ in source['covers']:
   label=self.u('coverrecord') if '202070296' in c_['url'] else self.u('issue') if c_['linkType']=='issue' else self.u('paper')
   c+='<figure class="cover"><div class="cover-image">'+self.img(c_['image'],c_['alt'])+f'</div><figcaption><strong>{e(c_["journal"])}</strong><span>{e(c_["year"])}</span><p>{self.tx(c_["title"])}</p><a href="{e(c_["url"])}">{label} ↗</a>'
   if '202070296' in c_['url']:c+='<br><a href="https://doi.org/10.1002/adma.202003901">'+self.u('paper')+' ↗</a>'
   c+='</figcaption></figure>'
  h+=self.band(self.heading(self.u('covers'),self.tx(tri('Visual interpretations of published research. Cover art is distinct from experimental evidence.','以视觉语言表达研究主题。封面插画与实验结果具有不同用途。','Interpretaciones visuales de la investigación publicada. Las portadas se distinguen de la evidencia experimental.')),'',2)+c+'</div>','night','covers','covers',True)
  return h
 def people_page(self):
  pi=self.people['pi']
  h='<section class="band night intro intro-people"><div class="wrap">'+self.heading(self.u('people'),self.tx(tri('Researchers from different disciplines working together on brain barriers, molecular tools, and disease imaging.','不同学科背景的研究者，共同推进脑屏障、分子工具与疾病成像研究。','Investigadores de distintas disciplinas que trabajan juntos en barreras cerebrales, herramientas moleculares e imagen de la enfermedad.')))
  h+=self.team_contacts()
  h+='<section class="pi-details" aria-labelledby="pi-about"><div><h2 id="pi-about">'+self.tx(tri('About Xiaohe Tian','田肖和个人简介','Sobre Xiaohe Tian'))+'</h2><p>'+self.tx(pi['bio'])+'</p><div class="link-list">'+''.join(f'<a href="{e(l["url"])}">{self.tx(l["label"])} ↗</a>' for l in pi['links'])+'</div></div><div><dl class="pi-facts">'+''.join('<div><dt>'+self.tx(f['label'])+'</dt><dd>'+self.tx(f['value'])+'</dd></div>' for f in pi.get('facts',[])[:2])+'</dl><details class="pi-credentials"><summary>'+self.tx(tri('Appointments & recognition','任职与人才计划','Cargos y reconocimientos'))+'</summary><p>'+self.tx(pi['facts'][2]['value'])+'</p></details></div></section>'
  h+='<nav class="section-nav" aria-label="'+self.tx(tri('Team groups','成员分类','Grupos del equipo'))+'">'+''.join(f'<a href="#{g}">{self.u(g)} <span>{sum(p["group"]==g for p in self.people["items"])}</span></a>' for g in ('admin','clinical','postdoc','student','staff') if g!='admin' or self.contact.get('admin'))+'</nav></div></section>'
  first=True
  for g in ('clinical','postdoc','student','staff'):
   h+=f'<section class="band plate people-section{" crossing" if first else ""}" id="{g}"><div class="wrap"><h2>{self.u(g)} <span class="count">{sum(p["group"]==g for p in self.people["items"]):02d}</span></h2><div class="people-grid">'+''.join(self.member(p) for p in self.people['items'] if p['group']==g)+'</div></div></section>';first=False
  h+='<section class="band night crossing culture"><div class="wrap"><div>'+self.heading(self.tx(tri('Beyond the bench','科研之外','Más allá del laboratorio')),self.tx(tri('Music is part of Xiaohe Tian’s life outside research. The lab’s original “Nanoneuroscience in Rhythm” identity lives here, alongside the people behind the science.','音乐也是田肖和老师科研之外的生活组成部分。网站原有的“脑科学，有点节奏”留在这里，为严谨的研究介绍补充一点人的温度。','La música forma parte de la vida de Xiaohe Tian fuera de la investigación. La identidad original «Nanoneurociencia con ritmo» se conserva aquí, junto a las personas detrás de la ciencia.')),'',2)+'</div><figure class="exhibit">'+'<div class="exhibit-image">'+self.img('./assets/images/xiaohe-tian-drummer-hero.jpg',tri('Xiaohe Tian playing drums','田肖和演奏架子鼓','Xiaohe Tian tocando la batería'))+'</div></figure></div></section>'
  return h+self.actions()
 def join(self):
  h=self.band(self.heading(self.tx(tri('Bring a question. Find a research fit.','带着问题，寻找适合自己的研究方向。','Trae una pregunta. Encuentra afinidad científica.')),self.tx(tri('Start with our research themes and publications, then tell us which question interests you and how your background connects to it.','先了解研究方向与论文，再告诉我们：你对哪个问题感兴趣，已有经历与它有什么联系。','Conoce nuestras líneas y publicaciones; después cuéntanos qué pregunta te interesa y cómo se relaciona con tu experiencia.')),self.u('join')),'night','intro intro-narrow')
  g='<div class="join-ways"><h2>'+self.tx(tri('Ways to enquire','可以咨询的方向','Motivos de consulta'))+'</h2>'
  entries=[tri('Graduate study: describe your intended degree, relevant preparation, and research interests.','研究生学习：说明拟申请学位、已有研究准备和感兴趣的问题。','Estudios de posgrado: indica el título al que aspiras, tu preparación e intereses.'),tri('Postdoctoral research: outline a scientific question and how your experience could contribute.','博士后研究：围绕具体科学问题，介绍已有工作和可能的贡献。','Investigación posdoctoral: plantea una pregunta y cómo podría contribuir tu experiencia.'),tri('Research visits or student projects: explain your current affiliation, scope, and proposed dates.','科研访问或学生项目：说明当前单位、计划内容与拟参与时间。','Visitas o proyectos estudiantiles: explica tu institución, el alcance y las fechas propuestas.')]
  g+='<ul class="prose-list">'+''.join('<li>'+self.tx(x)+'</li>' for x in entries)+'</ul><p class="note">'+self.tx(tri('These are enquiry routes, not a list of confirmed vacancies. Availability, eligibility, and admissions procedures must be confirmed for the relevant programme.','以上是咨询类别，不代表当前均有空缺。具体名额、资格与录取程序，以对应项目及官方招生通知为准。','Son vías de consulta, no una lista de vacantes confirmadas. La disponibilidad, los requisitos y la admisión dependen del programa correspondiente.'))+'</p>'+self.link('research',self.u('explore'))+'</div><div class="callout"><h2>'+self.tx(tri('A useful first email','第一封邮件可以包含','Qué incluir en el primer correo'))+'</h2><ol class="prose-list">'
  for x in [tri('A short CV and current affiliation.','简历与当前学习或工作单位。','Un CV breve y tu institución actual.'),tri('One or two representative outputs, with your own contribution explained.','1–2 项代表性工作，并说明自己的具体贡献。','Uno o dos trabajos representativos y tu contribución.'),tri('A research question linked to a lab theme or paper.','与课题组方向或论文相关的具体研究兴趣。','Una pregunta vinculada a una línea o publicación.'),tri('The type of opportunity and your proposed start date.','希望咨询的类别与计划开始时间。','El tipo de oportunidad y la fecha de inicio prevista.')]:g+='<li>'+self.tx(x)+'</li>'
  g+='</ol>'+self.email('Tian Lab — research enquiry')+'</div>'
  h+=self.band(g,'plate','join-grid','',True)
  h+=self.band('<h2>'+self.tx(tri('Before applying','正式申请前','Antes de solicitar'))+'</h2><p>'+self.tx(tri('Discuss project fit, supervision arrangements, and practical requirements directly with the PI. Formal applications follow the university or hospital process.','请与 PI 沟通研究匹配度、指导安排及实际要求。正式申请仍需遵循大学或医院的相关流程。','Consulta con el investigador principal la afinidad del proyecto, la supervisión y los requisitos prácticos. Las solicitudes formales siguen el procedimiento universitario u hospitalario.'))+'</p><div class="link-list"><a href="https://yjs.cd120.com/">'+self.tx(tri('West China graduate education','华西研究生教育','Posgrado en West China'))+' ↗</a><a href="https://yz.scu.edu.cn/">'+self.tx(tri('Sichuan University admissions','四川大学研究生招生','Admisiones de la Universidad de Sichuan'))+' ↗</a></div>','night','before-applying narrow','',True)
  return h
 def collaborate(self):
  h=self.band(self.heading(self.tx(tri('Connect a question with complementary expertise.','让科学问题与互补的研究经验相遇。','Conectar preguntas y experiencia complementaria.')),self.tx(tri('We welcome conversations that connect brain-barrier biology, molecular design, imaging, and disease-related readouts. A clear shared question is the best starting point.','欢迎围绕脑屏障生物学、分子设计、成像及疾病相关读出开展交流。一个清楚的共同科学问题，是合作的起点。','Nos interesan conversaciones que conecten barreras cerebrales, diseño molecular, imagen y medidas relacionadas con enfermedades. El mejor punto de partida es una pregunta compartida.')),self.u('collaborate'))+self.theme_cards(2),'night','intro intro-collaborate')
  g='<div class="join-ways"><h2>'+self.tx(tri('What could we investigate together?','可以共同探讨什么？','¿Qué podríamos investigar juntos?'))+'</h2><ul class="prose-list">'
  for x in [tri('Relating ligand or carrier design to barrier recognition and transport.','将配体或载体设计与屏障识别、运输行为联系起来。','Relacionar ligandos o vehículos con reconocimiento y transporte por barreras.'),tri('Matching a molecular probe or imaging readout to a biological question.','让分子探针或成像读出匹配具体生物学问题。','Adaptar una sonda o lectura de imagen a una pregunta biológica.'),tri('Connecting clearance pathways and cell states to disease or intervention studies.','将清除通路、细胞状态与疾病或干预研究相连接。','Conectar vías de eliminación y estados celulares con estudios de enfermedad o intervención.')]:g+='<li>'+self.tx(x)+'</li>'
  g+='</ul><p>'+self.tx(tri('Our publications show the methods and settings in which we have worked. Access to particular resources and the feasibility of a new project need to be discussed case by case.','已发表论文展示了我们参与过的方法和研究场景。具体资源使用与新项目可行性，需要逐项讨论。','Las publicaciones muestran métodos y contextos de nuestra experiencia. El acceso a recursos concretos y la viabilidad de cada proyecto se acuerdan caso por caso.'))+'</p>'+self.link('publications',self.u('allpapers'))+'</div><div class="callout"><h2>'+self.tx(tri('Start a conversation','发起合作交流','Iniciar una conversación'))+'</h2><p>'+self.tx(tri('Send a brief description of the question, the evidence or materials already available, and where our contributions might complement one another. We can then discuss scope, responsibilities, and a realistic next step.','请简述科学问题、已有证据或材料，以及双方可能互补的部分，再共同明确研究范围、责任分工和下一步工作。','Envía una descripción breve de la pregunta, la evidencia o los materiales disponibles y las posibles contribuciones complementarias. Después podremos acordar el alcance, las responsabilidades y el siguiente paso.'))+'</p>'+self.email('Tian Lab — collaboration enquiry')+'</div>'
  h+=self.band(g,'plate','join-grid','',True)
  h+=self.band('<p class="eyebrow"><span>'+self.tx(tri('An established academic connection','已有学术合作','Un vínculo académico establecido'))+'</span></p><h2>IBEC Molecular Bionics</h2><p>'+self.tx(source['copy']['collabBody'])+'</p><a class="text-link" href="https://ibecbarcelona.eu/research-groups/molecular-bionics/">IBEC Molecular Bionics ↗</a>','night','partnership partnership-text','',True)
  h+=self.band('<div class="venture-mark">'+self.img('./assets/images/adcerebri-logo.png','Adcerebri')+'</div><div><h2>Adcerebri · 安赛巴瑞</h2><p>'+self.tx(source['copy']['ventureLabel'])+'</p><p>'+self.tx(tri('For questions about translational research or a specific project, please contact the PI to discuss the appropriate connection.','如希望了解转化相关工作或具体项目，请联系 PI 沟通。','Para consultas sobre traslación o un proyecto concreto, contacta con el investigador principal.'))+'</p></div>','plate','venture','',True)
  return h
 def news(self):
  h=self.band(self.heading(self.u('news'),self.tx(tri('Research updates and milestones from the lab.','课题组研究动态与阶段记录。','Actualizaciones e hitos del laboratorio.'))),'night','intro intro-news')
  a='<div class="news-archive">'
  for i,n in enumerate(source['news']):
   # The old implementation-only update remains in the preserved source, not public news.
   if 'Structured data file' in n['title'].get('en',''):continue
   a+=f'<article id="news-{i+1}"><div class="date">{e(n["date"])}</div><div class="news-copy"><h2>{self.tx(n["title"])}</h2>'
   if n.get('image'):a+='<figure class="dispatch-figure">'+self.img(n['image'],n['imageAlt'])+'</figure>'
   if n.get('body'):a+='<p>'+self.tx(n['body'])+'</p>'
   target=n.get('href')
   if target=='#publications':target='publications.html#paper-snb-2026-ld-ttp' if 'snb-2026-ld-ttp' in self.pmap else 'https://doi.org/10.1016/j.snb.2026.140291'
   if target:a+=f'<a class="text-link" href="{e(target)}">{self.u("paper")} ↗</a>'
   else:a+=self.link('publications',self.u('covers'),'text-link','#covers')
   a+='</div></article>'
  return h+self.band(a+'</div>','plate','archive','',True)
 def render(self,page):
  self.count=0
  person_id=page.removeprefix('person-') if page.startswith('person-member-') else None
  person=self.membermap.get(person_id) if person_id else None
  if person_id and not person:raise ValueError('Unknown member page: '+page)
  content=self.person_page(person_id) if person else self.people_page() if page=='people' else getattr(self,page)()
  path=('' if self.lang=='en' else self.lang+'/')+('' if page=='index' else page+'.html')
  title=(e(person['name'] if self.lang=='zh' else person.get('nameEn',person['name']))+' — Tian Lab') if person else 'Tian Lab — '+self.u(page)
  description=(t(person['role'],self.lang)+' · '+t(person['affiliation'],self.lang)+' · '+t(person.get('focus'),self.lang)) if person else t(INTRO,self.lang)
  description=e(description)
  share_image=(self.profiles.get(person_id,{}).get('content',{}).get('avatar_path') or person['image']) if person else 'assets/images/sttt-2025-november-cover.jpg'
  share_image=e(BASE+share_image.removeprefix('./'))
  og_type='profile' if person else 'website'
  langs=''.join(f'<a href="{self.prefix}{"" if l=="en" else l+"/"}{page}.html" lang="{l}" hreflang="{l}"'+(' aria-current="true"' if l==self.lang else '')+f' aria-label="{label}" data-short="{short}"><span class="lang-full">{label}</span></a>' for l,label,short in [('en','English','EN'),('zh','中文','中文'),('es','Español','ES')])
  nav=''.join('<a href="'+p+'.html"'+(' aria-current="page"' if p==page or (person and p=='people') else '')+'>'+self.u(p)+'</a>' for p in ('research','publications','people','join','collaborate'))
  head=f'<!doctype html>\n<html lang="{"zh-CN" if self.lang=="zh" else self.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title><meta name="description" content="{description}"><link rel="canonical" href="{BASE+path}">'
  for l in LANGS:head+=f'<link rel="alternate" hreflang="{"zh-CN" if l=="zh" else l}" href="{BASE}{"" if l=="en" else l+"/"}{"" if page=="index" else page+".html"}">'
  head+=f'<meta property="og:title" content="{title}"><meta property="og:description" content="{description}"><meta property="og:type" content="{og_type}"><meta property="og:url" content="{BASE+path}"><meta property="og:image" content="{share_image}"><meta name="theme-color" content="#0a0908"><meta name="color-scheme" content="dark"><link rel="icon" type="image/svg+xml" href="{self.prefix}assets/favicon.svg?v=threshold-20260920">'
  for font in ('BodoniModa-VF-latin','Michroma-Regular-latin'):
   if exists(DESIGN+'fonts/'+font+'.woff2'):head+=f'<link rel="preload" href="{self.prefix}{DESIGN}fonts/{font}.woff2" as="font" type="font/woff2" crossorigin>'
  # The page-to-page transition is declared in CSS. This one line must run before the first frame (so not in the
  # deferred script): if a browser skips a transition, its rejected promises stay out of the console.
  head+="<script>for(const t of['pageswap','pagereveal'])addEventListener(t,e=>{const v=e.viewTransition;if(v)for(const p of[v.ready,v.finished,v.updateCallbackDone])p&&p.catch(()=>{})})</script>"
  head+=f'<link rel="stylesheet" href="{self.prefix}{versioned("styles.css")}"><script src="{self.prefix}{versioned("script.js")}" defer></script>'+ (f'<link rel="stylesheet" href="{self.prefix}{versioned("member-profile.css")}">' if person else '')+(f'<script src="{self.prefix}{versioned(DESIGN+"gate.js")}" defer></script>' if page=='index' and exists(DESIGN+'gate.js') else '')+'</head>'
  header=f'<body data-page="{page}" data-lang="{self.lang}"><a class="skip-link" href="#main">{self.u("skip")}</a><div class="thread" aria-hidden="true"><i></i></div><header class="site-header"><div class="header-inner"><a class="brand" href="index.html" aria-label="{self.u("home")}"><img class="brand-mark" src="{self.prefix}assets/logo-mark.svg?v=threshold-20260920" width="40" height="40" alt="" aria-hidden="true"><span class="brand-name">Tian Lab<small>{self.u("tagline")}</small></span></a><button class="menu-button" id="menu-toggle" type="button" aria-expanded="false" aria-controls="site-nav" hidden>{self.u("menu")} <span aria-hidden="true"></span></button><div id="site-nav"><nav aria-label="{self.u("navigation")}">{nav}</nav><nav class="language-nav" aria-label="{self.u("languages")}">{langs}</nav></div></div></header><main id="main" tabindex="-1">'
  footer='<footer class="site-footer"><div class="wrap"><div class="footer-lead"><a class="footer-brand" href="index.html">Tian Lab</a><p>'+self.tx(source['copy']['footerAffiliation'])+'<br>'+self.tx(source['copy']['footerCenter'])+'<br>'+self.u('location')+'</p></div><div class="footer-reach"><a class="footer-mail" href="mailto:'+e(self.contact['pi']['email'])+'">'+e(self.contact['pi']['email'])+'</a><div class="footer-links">'+self.link('join',self.u('join'),'')+self.link('collaborate',self.u('collaborate'),'')+self.link('news',self.u('news'),'')+'<a href="'+self.prefix+'members/">'+self.u('memberlogin')+'</a><a href="'+self.prefix+'journal-desk/">'+self.u('journaldesk')+' ↗</a></div></div><p class="colophon">'+self.u('colophon')+'</p></div></footer></body></html>\n'
  return (head+header+content+'</main>'+footer).replace('><','>\n<')

if __name__=='__main__':
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--check',action='store_true');args=parser.parse_args();changed=[]
 for lang in LANGS:
  site=Site(lang)
  for page in (*PAGES,*('person-'+person['id'] for person in site.people['items'])):
   target=ROOT/('' if lang=='en' else lang)/(page+'.html');html=site.render(page)
   if args.check:
    if not target.exists() or target.read_text()!=html:changed.append(str(target.relative_to(ROOT)))
   else:target.parent.mkdir(parents=True,exist_ok=True);target.write_text(html)
 if changed:raise SystemExit('Out-of-date generated pages: '+', '.join(changed))
 namespace='http://www.sitemaps.org/schemas/sitemap/0.9'
 ET.register_namespace('',namespace);urls=ET.Element('{'+namespace+'}urlset')
 for lang in LANGS:
  for page in (*PAGES,*('person-'+person['id'] for person in site.people['items'])):
   entry=ET.SubElement(urls,'{'+namespace+'}url');ET.SubElement(entry,'{'+namespace+'}loc').text=BASE+('' if lang=='en' else lang+'/')+('' if page=='index' else page+'.html')
 ET.indent(urls,space='  ');sitemap=ET.tostring(urls,encoding='unicode',xml_declaration=False)+'\n'
 sitemap='<?xml version="1.0" encoding="UTF-8"?>\n'+sitemap
 if args.check:
  if not (ROOT/'sitemap.xml').exists() or (ROOT/'sitemap.xml').read_text()!=sitemap:raise SystemExit('Out-of-date generated sitemap.xml')
 else:(ROOT/'sitemap.xml').write_text(sitemap)
 print(str(len(LANGS)*(len(PAGES)+len(site.people['items'])))+' static pages '+('match sources' if args.check else 'built'))

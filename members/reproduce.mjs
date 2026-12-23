// Generic, inspectable local replay. Only validated numeric parameters and column names
// from the authenticated figure enter the template. No remote code is evaluated.
export function replayScript(q) {
  const model={columns:q.columns,cell:q.cell,neighbor:q.neighbor};
  if(!q.columns.every(x=>/^[a-zA-Z][a-zA-Z0-9_.-]{0,40}$/.test(x)) ||
     ![q.cell,q.neighbor].every(x=>Number.isFinite(x.offset) && x.weights.length===q.columns.length && x.weights.every(Number.isFinite))) {
    throw Error('无法核对模型参数。');
  }
  const spec=JSON.stringify(JSON.stringify(model));
  return String.raw`"""Local inspection only. Python 3.11, numpy 1.26.4, pandas 2.2.3, scipy 1.13.1.
python3 review.py example.csv ranked.csv --mode neighbor --within region celltype --fraction 0.10
No network calls. Review all ties and small groups. The score is not a probability.
"""
import argparse, csv, json, re
from pathlib import Path
import numpy as np
import pandas as pd
from scipy.spatial import Delaunay, QhullError
from scipy.sparse import csr_matrix

SPEC = json.loads(${spec})
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('source',type=Path)
parser.add_argument('output',type=Path)
parser.add_argument('--mode',choices=['cell','neighbor'],default='cell')
parser.add_argument('--within',nargs='+',choices=['region','celltype'],default=[])
parser.add_argument('--fraction',type=float,default=.1)
args=parser.parse_args()
if not 0 < args.fraction < 1 or len(set(args.within))!=len(args.within):
    parser.error('Check fraction and grouping.')
if args.output.exists():
    parser.error('Choose a new output path.')
sep='\t' if args.source.suffix.lower()=='.tsv' else ','
with args.source.open('r',encoding='utf-8-sig',newline='') as f:
    fields=next(csv.reader(f,delimiter=sep),[])
if len(fields)!=len(set(fields)) or '' in fields:
    parser.error('Empty or repeated headers.')
q=pd.read_csv(args.source,sep=sep,dtype=str,encoding='utf-8-sig',keep_default_na=False,index_col=False)
keys=['island',*args.within]
genes=SPEC['columns']
coords=['x','y'] if args.mode=='neighbor' or {'x','y'} & set(fields) else []
keep=[*keys,'id',*coords,*genes]
if q.empty or set(keep)-set(q.columns):
    parser.error('Empty input or missing columns '+str(set(keep)-set(q.columns)))
q=q[keep].copy()
for c in ['id',*keys]:
    q[c]=q[c].str.strip()
    if (q[c]=='').any() or q[c].str.contains(r'[\r\n]').any():
        parser.error('Missing or invalid identifiers.')
if q.duplicated(['island','id']).any():
    parser.error('Repeated id within an island.')
for c in genes+coords:
    if c in genes and not q[c].str.strip().str.fullmatch(r'[0-9]+(?:\.0+)?').all():
        parser.error('Provide measured non-negative whole counts for '+c)
    q[c]=pd.to_numeric(q[c],errors='coerce')
    if not np.isfinite(q[c]).all() or (c in genes and (q[c]>2**53-1).any()):
        parser.error('Missing or non-finite value in '+c)
score=np.zeros(len(q),dtype=float)
model=SPEC[args.mode]
for island,g in q.groupby('island',sort=False):
    if (g[genes].sum()==0).any():
        parser.error('An entire feature is zero within one island. Verify panel coverage.')
    x=np.log1p(g[genes].to_numpy(float))
    if args.mode=='neighbor':
        xy=g[coords].to_numpy(float)
        if len(g)<4 or g[coords].duplicated().any() or np.linalg.matrix_rank(xy-xy.mean(0))<2:
            parser.error('Need at least 4 unique, non-collinear coordinate pairs per island.')
        try:
            ptr,j=Delaunay(xy).vertex_neighbor_vertices
        except QhullError:
            parser.error('Check coordinate scale and geometry.')
        a=csr_matrix((np.ones(len(j)),j,ptr),shape=(len(g),len(g)))
        a.setdiag(1)
        for _ in range(2):
            x=(a@x)/np.asarray(a.sum(1))
    score[g.index]=x@np.asarray(model['weights'])+model['offset']
if not np.isfinite(score).all():
    parser.error('Non-finite score.')
q['score']=score
by=q.groupby(keys,sort=False)['score']
q['rank']=by.rank(ascending=False,method='min').astype(int)
q['nominal_n']=np.ceil(by.transform('size')*args.fraction).astype(int)
q['priority']=(q['rank']<=q['nominal_n']).astype(int)
q['zero_input']=(q[genes].sum(axis=1)==0).astype(int)
q['mode']=args.mode
q=q.sort_values([*keys,'rank','id'],kind='stable')
for c in [*keys,'id']:
    q[c]=q[c].map(lambda s:"'"+s if re.match(r'^[\s\x00-\x1f]*[=+\-@]',s) else s)
with args.output.open('x',encoding='utf-8-sig',newline='') as f:
    q.to_csv(f,index=False)
print('Rows',len(q),'selected',int(q.priority.sum()),'ties retained. Review rows with priority=1.')
`;
}

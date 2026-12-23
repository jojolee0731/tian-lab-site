// Stateless helpers for authenticated figures. Data and weights live with each protected image.
export function figurePath(account) {
  if (!account || !['member', 'admin'].includes(account.role)) throw Error('请重新登录工作台。');
  const prefix = account.member_id;
  if (typeof prefix === 'string' && /^member-[a-z0-9-]{1,50}$/.test(prefix)) {
    return prefix + '/resources/vol-01.png';
  }
  if (account.role === 'admin' && prefix == null) return 'desk-admin/resources/vol-01.png';
  throw Error('请核对成员权限。');
}

const assert = (ok, message = '资料不完整，请联系管理员。') => { if (!ok) throw Error(message); };
const text = v => typeof v === 'string' && v.length > 0 && v.length <= 3000;
const columns = list => Array.isArray(list) && list.length > 0 && list.every(text);
const validName = name => typeof name === 'string' && /^[a-zA-Z][a-zA-Z0-9_.-]{0,40}$/.test(name);
export function readFigure(info, path) {
  const m = info?.userMetadata ?? info?.metadata;
  assert(info?.name === path && (info.contentType ?? info.metadata?.mimetype) === 'image/png');
  assert(m?.format === 'spatial-figure-1' && /^[a-f0-9]{64}$/.test(m.checksum));
  assert([m.title,m.series,m.date,m.subtitle,m.summary,m.legend,m.figureLabel,m.credits,m.citation,m.target,m.unit,m.center].every(text));
  assert(columns(m.methods) && m.methods.length <= 12 && Array.isArray(m.dimensions) &&
    m.dimensions.length === 3 && m.dimensions.every(d => columns(d) && d.length > 1) &&
    m.dimensions[2].length === 3);
  assert([m.links,m.readings].every(list => Array.isArray(list) && list.every(x => columns(x) && x.length === 2)));
  assert(m.links.every(([,url]) => {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password;
  }));
  assert(columns(m.axes) && m.axes.length===2);
  assert(Array.isArray(m.fields) && m.fields.length === (m.dimensions[0].length-1)*(m.dimensions[1].length-1));
  const pairs = new Set();
  for (const f of m.fields) {
    assert([f.a,f.b].every((k,i) => Number.isInteger(k) && k>=0 && k<m.dimensions[i].length-1));
    pairs.add(f.a+'/'+f.b);
    assert(Array.isArray(f.points) && f.points.length && f.points.length<=100000 &&
      f.points.every(p => Array.isArray(p) && p.length===5 && p.every(Number.isFinite) &&
        p.slice(2).every((v,i) => Number.isInteger(v) && v>=0 && v < (i===0?4:2**m.methods.length))));
    assert(Array.isArray(f.centers) && f.centers.every(p => Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)));
  }
  assert(pairs.size===m.fields.length);
  const q=m.fit;
  assert([q.title,q.hint,q.note,q.demo,q.check].every(text));
  assert(columns(q.columns) && q.columns.every(validName) && q.columns.length<=50 &&
    new Set(q.columns).size===q.columns.length && validName(q.block));
  assert([q.cell,q.neighbor].every(model => Number.isFinite(model.offset) && Array.isArray(model.weights) &&
    model.weights.length===q.columns.length && model.weights.every(Number.isFinite)));
  assert([q.regions,q.classes].every(v=>columns(v)&&v.every(text)));
  assert(Array.isArray(q.values) && q.values.length>0 && q.values.every(row=>Array.isArray(row) &&
    row.length===q.columns.length+5 && row.every(Number.isFinite) && q.regions[row[3]] && q.classes[row[4]]));
  return m;
}

// The target is defined in the full field. Only the ranking population changes.
export function summarize(field, group, count) {
  const included = field.points.filter(p=>!group || (p[2]&2));
  const target = included.filter(p=>p[2]&1).length;
  const rows = Array.from({length:count},(_,i)=>{
    const picks = included.filter(p=>p[3+group]&(1<<i));
    const hits = picks.filter(p=>p[2]&1).length;
    return {n:included.length,target,k:picks.length,hits};
  });
  assert(rows.every(x=>x.k>0 && x.k===rows[0].k));
  return rows;
}

export function selectedCoordinates(m,field,group,method) {
  assert((group===0||group===1) && Number.isInteger(method) && method>=0 && method<m.methods.length);
  const context=[field.a,field.b,group].map((idx,i)=>m.dimensions[i][1+idx]);
  const chosen=field.points.filter(p=>(!group || (p[2]&2)) && (p[3+group]&(1<<method)));
  return [
    [...m.dimensions.map(d=>d[0]),'方法',...m.axes,'参考标签','原图复查记录'],
    ...chosen.map(p=>[...context,m.methods[method],p[0],p[1],(p[2]&1)?m.target:'非'+m.target,''])
  ];
}

export function exampleTable(q) {
  const header = ['island','id','x','y','region','celltype',...q.columns];
  return [header,...q.values.map(([id,x,y,reg,cell,...counts])=>[
    q.block,q.block+'_'+id,x,y,q.regions[reg],q.classes[cell],...counts
  ])];
}

export function asCSV(table) {
  const escape = value => {
    let s=String(value);
    if(typeof value==='string' && /^[\s\u0000-\u001f]*[=+\-@]/.test(s)) s="'"+s;
    return /[",\n\r]/.test(s) ? '"'+s.replaceAll('"','""')+'"' : s;
  };
  return '\ufeff'+table.map(row=>row.map(escape).join(',')).join('\r\n')+'\r\n';
}

export function readTable(raw, tsv=false) {
  assert(!raw.includes('\u0000') && !raw.includes('\ufffd'), '请使用 UTF-8 编码的 CSV 或 TSV 表格。');
  const source=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  const delim=tsv?'\t':',';
  let row=[],field='', quoted=false, ended=false;
  const rows=[];
  for (let i=0;i<=source.length;i++) {
    const ch=i===source.length?'\n':source[i];
    if (quoted) {
      if (ch!=='"') field+=ch;
      else if(source[i+1]==='"') {field+='"';i++;}
      else {quoted=false;ended=true;}
      continue;
    }
    if (ch===delim || ch==='\n') {
      row.push(field.trim());field='';ended=false;
      if (ch==='\n') {
        if (row.length!==1 || row[0]!=='') rows.push(row);
        row=[];
      }
    } else if (ch==='"' && !field && !ended) quoted=true;
    else {
      assert(!ended && ch!=='"', '表格引号不匹配，请检查导出格式。');
      field+=ch;
    }
    assert(row.length<=200 && rows.length<=100001, '请分批处理，每个文件最多 10 万行、200 列。');
  }
  assert(!quoted && rows.length>=2,'表格缺少数据行，或有未闭合的引号。');
  return rows;
}

const number = s => /^(?:\d+)(?:\.0+)?$/.test(String(s)) && Number.isSafeInteger(Number(s));
export function rankTable(table, q, grouping, fraction) {
  assert(Number.isFinite(fraction) && fraction>0 && fraction<1, '请检查筛选比例。');
  assert([0,1,2].includes(grouping));
  const head=table[0];
  assert(table.length>1 && table.length<=100001,'请提供 1 到 100,000 个观测值。');
  assert(head.every(Boolean) && new Set(head).size===head.length,'表头有重复或空列名。');
  const keys=['island',...['region','celltype'].slice(0,grouping)];
  const haveXY=head.includes('x') || head.includes('y');
  const fields=[...keys,'id',...(haveXY?['x','y']:[]),...q.columns];
  const missing=fields.filter(k=>!head.includes(k));
  assert(!missing.length,'缺少列 '+missing.join('、')+'。请核对表头和分组方式。');
  const at=Object.fromEntries(fields.map(k=>[k,head.indexOf(k)]));
  const ids=new Set(), measured=new Map(), groups=new Map();
  for (let i=1;i<table.length;i++) {
    const input=table[i], line='第 '+(i+1)+' 行';
    assert(input.length===head.length,line+'列数与表头不一致。');
    const get=k=>input[at[k]], island=get('island'),id=get('id');
    assert([...keys,'id'].every(k=>String(get(k)).trim().length>0 && !/[\r\n]/.test(get(k))),line+'缺少编号或分组。');
    const uid=JSON.stringify([island,id]);
    assert(!ids.has(uid),line+'在同一组织块内有重复编号。');
    ids.add(uid);
    if (haveXY) assert(['x','y'].every(k=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(get(k)) && Number.isFinite(+get(k))),line+'坐标缺失或有误。');
    if (!measured.has(island)) measured.set(island,new Set());
    const seen=measured.get(island);
    const counts=q.columns.map(k=>{
      const v=get(k);
      assert(number(v),line+'的 '+k+' 需要非负整数原始计数。');
      if (+v>0) seen.add(k);
      return +v;
    });
    const key=JSON.stringify(keys.map(get));
    if (!groups.has(key)) groups.set(key,[]);
    const score=counts.reduce((acc,n,j)=>acc+Math.log1p(n)*q.cell.weights[j],0)+q.cell.offset;
    assert(Number.isFinite(score), '分数异常，请核对计数。');
    const values=fields.map(k=>k==='x'||k==='y'?Number(get(k)):get(k));
    groups.get(key).push({score,values,zero:!counts.some(Boolean)});
  }
  for(const seen of measured.values()) {
    const missing=q.columns.filter(k=>!seen.has(k));
    assert(!missing.length,'有组织块的 '+missing.join('、')+' 整列为零，请先核实是否实测。');
  }
  const result=[[...fields,'score','rank','nominal_n','priority','zero_input']];
  let selected=0,zero=0,small=0,tied=0,flat=0;
  for(const group of groups.values()) {
    group.sort((a,b)=>b.score-a.score);
    const k=Math.ceil(group.length*fraction);
    if(group.length<100) small++;
    if(group[0].score===group.at(-1).score) flat++;
    if(group[k]?.score===group[k-1].score) tied++;
    let rank=0;
    group.forEach((r,i)=>{
      if(!i || r.score!==group[i-1].score) rank=i+1;
      if(rank<=k) {selected++;if(r.zero)zero++;}
      result.push([...r.values,r.score,rank,k,rank<=k?1:0,r.zero?1:0]);
    });
  }
  return {result,selected,total:ids.size,groups:groups.size,zero,small,tied,flat};
}

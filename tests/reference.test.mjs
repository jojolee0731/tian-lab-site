import test from 'node:test';
import assert from 'node:assert/strict';
import {figurePath, readFigure, summarize, selectedCoordinates, rankTable, readTable, asCSV} from '../members/reference.mjs';
import {replayScript} from '../members/reproduce.mjs';

const q={columns:['A','B'],cell:{weights:[1,-1],offset:0},neighbor:{weights:[1,1],offset:1}};
const header=['island','id','region','celltype','A','B'];
const table=[header,['a','001','X','M','1','2'],['a','002','X','M','2','1'],['a','003','X','M','2','1'],['a','004','X','N','0','0']];
test('reference paths only derive from a registered member or independent administrator',()=>{
  assert.equal(figurePath({role:'member',member_id:'member-02'}),'member-02/resources/vol-01.png');
  assert.equal(figurePath({role:'admin',member_id:null}),'desk-admin/resources/vol-01.png');
  for(const account of [null,{}, {role:'member'}, {role:'external',member_id:'member-01'},
    {role:'member',member_id:'../member-02'},{role:'admin',member_id:'member-01/uploads'}]){
    assert.throws(()=>figurePath(account));
  }
  assert.throws(()=>readFigure({name:'wrong',contentType:'image/png'},'expected'));
  assert.throws(()=>readFigure({name:'match',contentType:'text/html'},'match'));
});
test('subset ranking uses its own mask while the original target flag is retained',()=>{
  const f={points:[[0,0,3,1,0],[2,0,2,0,1],[2,2,0,0,0]]};
  assert.deepEqual(summarize(f,0,1),[{n:3,target:1,k:1,hits:1}]);
  assert.deepEqual(summarize(f,1,1),[{n:2,target:1,k:1,hits:0}]);
});
test('coordinate export uses just the selected rows for the current view',()=>{
  const m={dimensions:[['section','S1'],['area','R1'],['group','all','subset']],methods:['A','B'],axes:['x','y'],target:'target'};
  const f={a:0,b:0,points:[[0,1,1,2,0],[1,2,2,1,2],[2,3,3,2,1]]};
  const exportRows=selectedCoordinates(m,f,1,0);
  assert.equal(exportRows.length,2);
  assert.deepEqual(exportRows[1],['S1','R1','subset','A',2,3,'target','']);
});
test('quoted CSV, BOM, Chinese, zero prefixes and formula-safe exports',()=>{
  const data=[['name','code'],['甲, "乙"','003'],['line\nbreak','001']];
  assert.deepEqual(readTable(asCSV(data)),data);
  assert.deepEqual(readTable('AA\tBB\r\n01\t02\r\n',true),[['AA','BB'],['01','02']]);
  assert.match(asCSV([[' =1','-4','+2','@link',-1]]),/' =1,'-4,'\+2,'@link,-1/);
  assert.throws(()=>readTable('name,id\nbad,"open'));
});
test('ties and zero counts are explicit and rank groups stay separate',()=>{
  const output=rankTable(table,q,2,.1);
  assert.deepEqual([output.groups,output.selected,output.tied,output.zero,output.flat],[2,3,1,1,1]);
  assert.equal(output.result[1][3],'002');
  assert.equal(output.result[1].at(-4),1);
  assert.equal(output.result[2].at(-4),1);
  assert.equal(output.result[3].at(-4),3);
  assert.equal(rankTable(table,q,0,.1).selected,2);
});
test('invalid inputs fail before exporting a ranking',()=>{
  for (const bad of ['','1.2','nan','-1','Infinity','0x01']) {
    const copy=structuredClone(table);copy[1][5]=bad;
    assert.throws(()=>rankTable(copy,q,2,.1));
  }
  const zero=structuredClone(table);zero.slice(1).forEach(row=>row[5]='0');
  for(const malformed of [zero,[...table,table[1]],[['bad'],['0']],[[...header,'A'],table[1]],[header,table[1].slice(0,-1)]]){
    assert.throws(()=>rankTable(malformed,q,2,.1));
  }
  assert.throws(()=>rankTable(table,q,2,0));
});
test('local replay rejects executable names and only embeds validated model data',()=>{
  assert.throws(()=>replayScript({...q,columns:['A','B\nprint()']}));
  assert.throws(()=>replayScript({...q,cell:{weights:[NaN,0],offset:0}}));
  assert.doesNotMatch(replayScript({...q,unknown:'not part of the model'}),/not part of the model/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../app-v2.js',import.meta.url),'utf8');
function extract(name){
  const start=source.indexOf('  function '+name+'(');
  assert.ok(start>=0);
  return source.slice(start,source.indexOf('\n  }',start)+4);
}
test('Kick off uses only selected seats even when another seat is empty',()=>{
  let result;
  const members=[{agent:'codex',binding:null},{agent:'claude',binding:{id:'one'}},{agent:'antigravity',binding:{id:'two'}}];
  const c={control:()=>({members,room:{gate:{}}}),st:{composer:{to:new Set(['claude','antigravity'])},ops:new Map()},
    writable:()=>true,t:s=>s,NAMES:{codex:'Codex'},rk:x=>x,roomPath:x=>x,uuid:()=>1,$:()=>({value:''}),
    workSettings:()=>({}),afterSend:()=>null,runOp:(key,path,body)=>{result=body}};
  vm.runInNewContext(['workBlocker','startWork'].map(extract).join('\n'),c);
  c.startWork('Test');
  assert.deepEqual({...result.expectedBindings},{claude:'one',antigravity:'two'});
  c.st.composer.to.clear();assert.ok(c.workBlocker());
  c.st.composer.to.add('codex');assert.ok(c.workBlocker());
});
test('Antigravity join points to its sidecar and carries exact empty-seat generation',()=>{
  const c={control:()=>({room:{id:'room-a'}}),t:(s,v)=>s.replace('{0}',v)};
  vm.runInNewContext(extract('joinLine'),c);
  const line=c.joinLine({agent:'antigravity',joinHint:{helperPath:'D:/Test Dir/chat.mjs',runtimeDir:'D:/Test Dir/tmp',expectedGate:{segmentId:'segment-a',version:4},expectedJoinVersion:3}});
  assert.match(line,/node "D:\/Test Dir\/src\/antigravity.mjs" connect --room room-a --as antigravity/);
  assert.match(line,/--join-version 3 --runtime-dir "D:\/Test Dir\/tmp"/);
});

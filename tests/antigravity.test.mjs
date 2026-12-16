import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm,writeFile,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {V2Broker} from '../src/v2-broker.mjs';
import {WorkCoordinator} from '../src/v2-work.mjs';
import {createV2Server} from '../src/v2-server.mjs';
import {listen} from '../src/antigravity.mjs';
import {setTimeout as delay} from 'node:timers/promises';

const roles=['codex','claude','antigravity'];
async function setup(t){
  const root=resolve(import.meta.dirname,'../work');
  await mkdir(root,{recursive:true});
  const runtimeDir=await mkdtemp(join(root,'third-'));
  const broker=await V2Broker.open({runtimeDir});
  const work=await WorkCoordinator.attach(broker);
  t.after(async()=>{await work.close();await broker.close();await rm(runtimeDir,{recursive:true,force:true})});
  return {runtimeDir,broker,work};
}

test('all seven nonempty Kick off selections deliver only to the chosen bindings',async t=>{
  const {broker:b,work}=await setup(t);
  for(let mask=1;mask<=7;mask++){
    const {roomId:r}=await b.createRoom({operationId:randomUUID(),name:'Selection '+mask});
    const gate=async()=> (await b.getControl(r)).room.gate;
    const bindings={};
    for(const agent of roles)bindings[agent]=(await b.join(r,{agent,nativeSessionId:randomUUID(),expectedGate:await gate()})).bindingId;
    const selected=roles.filter((a,i)=>mask&(1<<i));
    const body={operationId:randomUUID(),expectedGate:await gate(),expectedBindings:Object.fromEntries(selected.map(a=>[a,bindings[a]])),text:'Test task',objective:'Test',attachmentIds:[],unlimited:true};
    if(mask===1)for(const invalid of [{},{ghost:'wrong'},{antigravity:bindings.codex}])await assert.rejects(work.start(r,{...body,operationId:randomUUID(),expectedBindings:invalid}));
    const {work:w}=await work.start(r,body);
    assert.deepEqual(w.participants.map(p=>p.agent),selected);
    const deliveries=(await b.getDeliveries(r)).deliveries;
    assert.deepEqual(deliveries.map(d=>d.agent).sort(),[...selected].sort());
    for(const agent of roles){
      const resume=await b.resumeBinding(r,bindings[agent]);
      assert.equal(resume.activeWork.length,Number(selected.includes(agent)));
      if(!selected.includes(agent))await assert.rejects(work.agentStatus(r,w.id,bindings[agent]),e=>e.code==='FORBIDDEN');
      else assert.deepEqual((await work.agentStatus(r,w.id,bindings[agent])).communication.peers.map(p=>p.agent),selected.filter(a=>a!==agent));
    }
    if(selected.includes('antigravity')){
      const binding=bindings.antigravity;
      const d=await b.read(r,binding,{requestId:randomUUID()});
      assert.equal(d.workId,w.id);
      await work.agent('accept',r,w.id,binding,{operationId:randomUUID(),claimId:d.claimId,deliveryId:d.deliveryId,text:'Accepted',accept:true});
      for(const other of ['codex','claude']){
        const request=work.agent('requests',r,w.id,binding,{operationId:randomUUID(),kind:'handoff',toBindingId:bindings[other],text:'Synthetic question'});
        if(selected.includes(other))assert.ok((await request).requestId);
        else await assert.rejects(request,e=>e.code==='INVALID_INPUT');
      }
    }
    await b.stop(r,{expectedGate:await gate(),operationId:randomUUID()});
    assert.equal((await work.get(r,w.id)).coordinationState,'stopped');
    assert.equal((await b.read(r,bindings.antigravity,{requestId:randomUUID()})).status,'PAUSED');
  }
});

test('Antigravity listener verifies native workspace, posts once and completes solo work through authenticated HTTP',async t=>{
  const {runtimeDir,broker:b,work}=await setup(t);
  const server=await createV2Server({broker:b,work,runtimeDir,projectDir:resolve(import.meta.dirname,'..')});
  const {roomId:room,gate}=await b.createRoom({operationId:randomUUID(),name:'Synthetic listener'});
  const session=randomUUID(),generation=randomUUID(),file=join(runtimeDir,'seat.json'),controller=new AbortController();
  const joinArgs=['--room',room,'--session',session,'--as','antigravity','--expected-binding','null','--gate-segment',gate.segmentId,'--gate-version',String(gate.version)];
  const seat={room,session,generation,runtime:runtimeDir,workspaceId:b.workspaceId,project:runtimeDir,joinArgs};
  const save=()=>writeFile(file,JSON.stringify(seat));
  await save();
  await listen(file,generation,()=>({conversationMetadata:{metadata:{rootConversationId:'other'}}}));
  assert.equal(JSON.parse(await readFile(file)).error,'SESSION_MISMATCH');
  assert.equal((await b.getControl(room)).members[2].binding,null);
  await save();
  const sent=[];
  const api=(command,id,prompt)=>{
    assert.equal(id,session);
    if(command==='get-conversation-metadata')return {conversationMetadata:{metadata:{rootConversationId:id,workspaceUris:[pathToFileURL(runtimeDir).href]}}};
    assert.equal(command,'send-message');
    const packet=JSON.parse(prompt.match(/packet at (".*?")\. Check/)[1]);
    sent.push(packet);
    void readFile(packet,'utf8').then(async data=>{
      const p=JSON.parse(data);
      if(p.kind==='kickoff')await writeFile(p.completionFile,'Work complete');
      await writeFile(p.replyFile,p.kind==='kickoff'?'Accepted':'Test reply');
    });
    return {sendMessage:{recipientId:id}};
  };
  const running=listen(file,generation,api,controller.signal);
  async function until(fn){for(let i=0;i<160;i++){const value=await fn();if(value)return value;await delay(200)}assert.fail('Listener timed out')}
  try{
    const control=()=>b.getControl(room);
    const binding=await until(async()=> (await control()).members[2].binding);
    await b.sendHuman(room,{operationId:randomUUID(),expectedGate:(await control()).room.gate,recipients:['antigravity'],text:'Question'});
    await until(async()=> (await b.getTimeline(room)).items.some(i=>i.reply?.agent==='antigravity'&&i.reply.content.previewText==='Test reply'));
    const {work:w}=await work.start(room,{operationId:randomUUID(),expectedGate:(await control()).room.gate,expectedBindings:{antigravity:binding.id},text:'Solo',objective:'Solo',attachmentIds:[],unlimited:true});
    await until(async()=> (await work.get(room,w.id)).coordinationState==='completed');
    assert.equal(sent.length,2);
  }finally{controller.abort();await running;await server.close()}
});

test('three selected agents can route requests and answers directly to either peer',async t=>{
  const {broker:b,work}=await setup(t);
  const {roomId:r}=await b.createRoom({operationId:randomUUID(),name:'Three peers'});
  const gate=async()=> (await b.getControl(r)).room.gate;
  const ids={};
  for(const agent of roles)ids[agent]=(await b.join(r,{agent,nativeSessionId:randomUUID(),expectedGate:await gate()})).bindingId;
  const {work:w}=await work.start(r,{operationId:randomUUID(),expectedGate:await gate(),expectedBindings:ids,text:'Coordinate',objective:'Three peers',attachmentIds:[],requestLimit:24,wakeLimit:24,durationSeconds:3600});
  const act=(agent,method,body={})=>work.agent(method,r,w.id,ids[agent],{operationId:randomUUID(),...body});
  for(const agent of roles){
    let d;
    if(agent==='codex'){
      d=(await b.getDeliveries(r)).deliveries.find(x=>x.agent===agent);
      await b.store.tx(sql=>sql.run("UPDATE deliveries SET attempted=1,write_started=1,state='awaiting_reply',wait_disposition='waiting' WHERE id=?",[d.id]));
    }else d=await b.read(r,ids[agent],{requestId:randomUUID()});
    await act(agent,'accept',{deliveryId:d.deliveryId??d.id,claimId:d.claimId??null,text:'Accepted',accept:true});
  }
  for(const from of roles)for(const to of roles.filter(x=>x!==from)){
    const {requestId}=await act(from,'requests',{kind:'handoff',toBindingId:ids[to],text:'Review'});
    const excluded=roles.find(x=>x!==from&&x!==to);
    assert.equal((await act(excluded,'checkpoint')).items.length,0);
    if(to==='antigravity'){
      const n=await b.wait(r,ids[to],{requestId:randomUUID(),notificationScopes:['ordinary','work'],workId:w.id,windowMs:3000});
      assert.deepEqual(n.requestIds,[requestId]);
    }
    const [req]=(await act(to,'checkpoint')).items;
    assert.equal(req.origin,from);
    await act(to,'responses',{requestId,claimId:req.claimId,text:'Reviewed'});
    const [reply]=(await act(from,'checkpoint')).items;
    assert.equal(reply.origin,to);assert.equal(reply.kind,'response');
    await act(from,'received',{requestId,claimId:reply.claimId});
  }
  for(const agent of roles){
    const p=(await work.get(r,w.id)).participants.find(p=>p.agent===agent);
    await act(agent,'state',{workState:'completed',expectedParticipantVersion:p.version,text:'Done'});
  }
  assert.equal((await work.get(r,w.id)).coordinationState,'completed');
});

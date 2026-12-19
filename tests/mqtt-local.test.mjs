import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {mqttSessions} from '../plugins/protocol-lab/service/mqtt.mjs';
import rules from '../plugins/protocol-lab/service/actions.json' with {type:'json'};
function fixture(authorized=true) {
 const writes=[];
 const socket=Object.assign(new EventEmitter(),{authorized,write(data){writes.push(data)},destroy(){this.killed=true}});
 const sessions=mqttSessions(opts=>{
  assert.equal(opts.host,'127.0.0.1');assert.equal(opts.rejectUnauthorized,true);return socket;
 });
 const sessionId=randomUUID();
 const req=(op,v={},owner=1)=>sessions.request('mqtt-'+op,{sessionId,port:8883,channel:'a',qos:1,...v},owner);
 const feed=(...args)=>socket.emit('data',Buffer.from(args));
 req('connect');
 socket.emit('secureConnect');
 return {sessions,req,socket,feed,writes};
}
test('desktop MQTT clean session, split ACK, scoped QoS1 publish and unsubscribe',()=>{
 const {sessions,req,socket,feed,writes}=fixture();
 try{
  assert.equal(writes[0][0],16);
  feed(32,2,0);feed(0);
  assert.equal(req('read').status,'connected');
  assert.throws(()=>req('read',{},2));
  assert.throws(()=>req('subscribe',{channel:'a/#'}));
  assert.equal(req('subscribe').waiting,1);
  feed(0x90,3,0,1,1);
  assert.equal(req('read').subscription,'a');
  req('publish',{mode:'hex',value:'41 42'});
  assert.deepEqual([...writes.at(-1)],[0x32,7,0,1,97,0,2,65,66]);
  feed(0x40,2,0,2,0x3a,6,0,1,97,0,9,67);
  assert.deepEqual([...writes.at(-1)],[0x40,2,0,9]);
  const last=req('read').messages.at(-1);
  assert.equal(last.dup,true);assert.equal(last.text,'C');
  for(let i=0;i<102;i++) feed(0x30,4,0,1,97,68);
  assert.equal(req('read').messages.length,100);
  assert.equal(req('read').dropped,4);
  req('unsubscribe');
  feed(0xb0,2,0,3);
  assert.equal(req('read').subscription,'');
  sessions.release(1);assert.equal(socket.killed,true);
  assert.throws(()=>req('read'));req('close');req('close');
 }finally{sessions.close()}
});
test('explicit reconnect starts empty, memory limits and owner shutdown apply to pending sessions',()=>{
 const sockets=[];
 const manager=mqttSessions(()=>{
  const socket=Object.assign(new EventEmitter(),{authorized:true,writes:[],write(data){this.writes.push(data)},destroy(){this.killed=true}});
  sockets.push(socket);return socket;
 });
 const sessionId=randomUUID();
 const req=(op,v={},owner=1)=>manager.request('mqtt-'+op,{sessionId,port:8883,channel:'a',qos:0,...v},owner);
 try{
  const open=()=>{
   req('connect');
   const socket=sockets.at(-1);socket.emit('secureConnect');socket.emit('data',Buffer.from([32,2,0,0]));
   assert.equal(req('read').status,'connected');
   return socket;
  };
  const a=open();
  const full='x'.repeat(64*1024);
  assert.throws(()=>req('publish',{value:full+'x'}),/64 KiB/);
  for(let i=0;i<4;i++)req('publish',{value:full});
  assert.equal(req('read').dropped,1);
  assert.equal(req('read').messages.length,3);
  req('subscribe');
  a.emit('close');
  assert.equal(sockets.length,1);
  assert.equal(req('read').status,'closed');
  const b=open();
  assert.equal(b.writes.length,1);
  assert.deepEqual(req('read').messages,[]);
  assert.equal(req('read').waiting,undefined);
  assert.equal(req('read').subscription,'');
  for(let i=0;i<11;i++)req('connect',{sessionId:randomUUID(),username:'test',password:'secret'},2);
  assert.throws(()=>req('connect',{sessionId:randomUUID()},2),/12/);
  manager.release(2);
  assert.ok(sockets.slice(2).every(socket=>socket.killed));
  assert.ok(!b.killed);
  req('close');manager.close();req('close');
  assert.ok(sockets.every(socket=>socket.killed));
 }finally{manager.close()}
});
test('reject invalid TLS and wipe sensitive buffers on disconnect or shutdown',()=>{
 const x=fixture(false);
 assert.equal(x.writes.length,0);assert.match(x.req('read').error,/TLS/);
 const a=fixture();a.feed(32,2,0,0);
 a.req('publish',{qos:0,value:'private'});
 a.socket.emit('close');
 assert.equal(a.req('read').messages.length,0);
 assert.throws(()=>a.req('publish',{value:'do not replay'}));
 const b=fixture();b.sessions.close();assert.equal(b.socket.killed,true);
 for(const [key,rule] of Object.entries(rules['workspaces/protocol-lab'])){
   if(key.startsWith('mqtt-'))assert.deepEqual(rule.surfaces,['desktop']);
 }
});

test('incremental reads update existing ACKs, skip hidden bodies and report the retained window', () => {
  const {sessions,req,feed}=fixture();
  try {
    feed(32,2,0,0);
    req('subscribe'); feed(0x90,3,0,1,1);
    const pending=req('publish',{mode:'text',value:'A'});
    feed(0x40,2,0,2);
    const confirmed=req('read',{revision:pending.revision,incremental:true});
    assert.equal(confirmed.delta.length,1);
    assert.equal(confirmed.delta[0].ack,'代理已确认');
    for (let i=0;i<105;i++) feed(0x30,4,0,1,97,67);
    const options={revision:confirmed.revision,incremental:true};
    const quiet=req('read',{...options,background:true});
    assert.equal(quiet.messages,undefined);
    assert.equal(quiet.delta,undefined);
    const resumed=req('read',options);
    assert.equal(resumed.delta.length,100);
    assert.equal(resumed.start,resumed.delta[0].serial);
    assert.equal(resumed.start,7);
  } finally { sessions.close(); }
});

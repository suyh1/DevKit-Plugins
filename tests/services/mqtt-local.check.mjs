import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createServer,connect} from 'node:tls';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {mqttSessions} from '../../plugins/protocol-lab/service/mqtt.mjs';

test('TLS loopback with temporary CA validates clean MQTT 3.1.1 session and rejects untrusted certificate',async t=>{
 const folder=await mkdtemp(join(tmpdir(),'devkit-mqtt-'));
 t.after(()=>rm(folder,{recursive:true,force:true}));
 const key=join(folder,'test.key'),cert=join(folder,'test.crt');
 execFileSync(process.env.DEVKIT_OPENSSL||'openssl',['req','-x509','-newkey','rsa:2048','-nodes','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert,'-days','1'],{stdio:'pipe'});
 const ca=await readFile(cert);
 const server=createServer({key:await readFile(key),cert:ca},socket=>{
  let pending=Buffer.alloc(0);
  socket.on('error',()=>{});
  socket.on('data',chunk=>{
   pending=Buffer.concat([pending,chunk]);
   while(pending.length>=2&&pending.length>=pending[1]+2){
    const packet=pending.subarray(0,pending[1]+2);pending=pending.subarray(packet.length);
    switch(packet[0]){
     case 16:assert.equal(packet[8],4);socket.write(Buffer.from([32,2,0,0]));break;
     case 130:socket.write(Buffer.from([144,3,...packet.subarray(2,4),1]));break;
     case 50:socket.write(Buffer.from([64,2,...packet.subarray(5,7)]));socket.write(packet);break;
     case 64:break;
     case 162:socket.write(Buffer.from([176,2,...packet.subarray(2,4)]));break;
     default:assert.fail('unexpected packet');
    }
   }
  });
 });
 await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));
 const port=server.address().port;
 const sessions=mqttSessions(opts=>connect({...opts,ca})),untrusted=mqttSessions();
 t.after(()=>{sessions.close();untrusted.close();server.close()});
 const sessionId=randomUUID();
 const request=(op,client=sessions)=>client.request('mqtt-'+op,{sessionId,port,channel:'a',qos:1,value:'hello'},1);
 async function until(ok){
   for(let i=0;i<150;i++){if(ok())return;await wait(20)}
   assert.fail('timeout');
 }
 request('connect',untrusted);await until(()=>request('read',untrusted).status==='closed');
 assert.match(request('read',untrusted).error,/TLS/);
 request('connect');await until(()=>request('read').status==='connected');
 request('subscribe');await until(()=>request('read').subscription==='a');
 request('publish');await until(()=>request('read').messages.some(x=>x.dir==='接收'&&x.text==='hello'));
 request('unsubscribe');await until(()=>!request('read').subscription);
 request('close');assert.throws(()=>request('read'));
});

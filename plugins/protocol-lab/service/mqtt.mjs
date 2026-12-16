// MQTT 3.1.1 clean sessions over TLS, exactly one explicitly selected topic.
// Only node: imports are accepted by the signed service loader.
import tls from 'node:tls';
import {randomUUID} from 'node:crypto';
const bytes=(...b)=>Buffer.from(b);
const word=n=>bytes(n>>>8,n&255);
const timer=fn=>setTimeout(fn,12000).unref();
const MAX=64*1024;
function frame(header,...chunks) {
  const data=Buffer.concat(chunks),len=[];
  let n=data.length;
  do {const digit=n%128;n=Math.floor(n/128);len.push(n?digit|128:digit)}while(n);
  return Buffer.concat([bytes(header,...len),data]);
}
function utf(value){
  if(typeof value!=='string'||!value.isWellFormed()||value.includes('\0')||Buffer.byteLength(value)>1024)
    throw Error('文本字段须为有效 UTF-8，最多 1024 字节。');
  const data=Buffer.from(value);
  return Buffer.concat([word(data.length),data]);
}
function topic(value){
  if(!value||typeof value!=='string'||/[#+]/.test(value))throw Error('请填写明确主题，不允许通配符。');
  return utf(value);
}
function payload(mode,value){
  if(typeof value!=='string'||value.length>MAX*3)throw Error('载荷上限 64 KiB。');
  const text=mode==='hex'?value.replace(/\s/g,''):value;
  if(mode==='hex'&&!/^(?:[a-fA-F\d]{2})*$/.test(text))throw Error('十六进制须为成对的字节。');
  const body=Buffer.from(text,mode==='hex'?'hex':'utf8');
  if(body.length>MAX)throw Error('载荷上限 64 KiB。');
  return body;
}
function session(port,username,password,connect){
  let input=Buffer.alloc(0), status='connecting', error='', next=0, subscription='', waiting, heartbeat, ping, timeout;
  let messages=[],count=0,dropped=0;
  const user=username?utf(username):null,pass=password?utf(password):null;
  if(pass&&!user)throw Error('使用密码时请同时填写用户名。');
  const clientId='dk'+randomUUID().replaceAll('-','').slice(0,20);
  const sock=connect({host:'127.0.0.1',port,rejectUnauthorized:true,minVersion:'TLSv1.2'});
  function close(reason=''){
    if(status==='closed')return;
    status='closed';error=reason;
    user?.fill(0);pass?.fill(0);
    clearInterval(heartbeat);clearTimeout(timeout);clearTimeout(ping);clearTimeout(waiting?.timer);
    waiting=undefined;subscription='';messages=[];count=0;input=Buffer.alloc(0);
    sock.destroy();
  }
  timeout=timer(()=>close('连接超时，请手动重新连接。'));
  sock.once('secureConnect',()=>{
    if(status!=='connecting')return;
    if(!sock.authorized){close('TLS 证书未通过校验。');return}
    const flags=2|(user?128:0)|(pass?64:0);
    const hello=frame(0x10,utf('MQTT'),bytes(4,flags),word(60),utf(clientId),...[user,pass].filter(Boolean));
    sock.write(hello,()=>hello.fill(0));
    user?.fill(0);pass?.fill(0);
  });
  sock.on('error',()=>close('连接失败，请检查本机代理端口和 TLS 证书。'));
  sock.on('close',()=>close('代理连接已断开，请手动重新连接。'));
  function add(dir,channel,data,qos,dup=false,retain=false) {
    const size=Buffer.byteLength(channel)+data.length;
    messages.push({dir,channel,bytes:data.length,hex:data.toString('hex'),text:data.toString('utf8'),qos,dup,retain,at:new Date().toISOString(),size});
    count+=size;
    while(count>256*1024||messages.length>100){count-=messages.shift().size;dropped++}
  }
  function packet(h,body){
    if(status==='connecting'){
      if(h!==32||body.length!==2||body[0]||body[1])return close('代理未接受新会话，请检查凭据与协议版本。');
      clearTimeout(timeout);status='connected';
      heartbeat=setInterval(()=>{
        sock.write(bytes(192,0));ping=timer(()=>close('代理心跳超时，请手动重新连接。'));
      },30000).unref();
      return;
    }
    if(h===208&&!body.length){clearTimeout(ping);return}
    if((h&240)===48){
      const qos=(h>>1)&3,len=body.readUInt16BE(0);
      if(qos>1||!len||len>1024||2+len+2*qos>body.length)throw Error();
      const name=new TextDecoder('utf-8',{fatal:true}).decode(body.subarray(2,2+len));
      topic(name);
      const data=body.subarray(2+len+2*qos);
      if(data.length>MAX)throw Error();
      if(qos){
        const id=body.readUInt16BE(2+len);
        if(!id)throw Error();
        sock.write(frame(0x40,word(id)));
      }
      if(name===subscription||waiting?.header===0x90&&waiting.channel===name)add('接收',name,data,qos,!!(h&8),!!(h&1));
      return;
    }
    if(!waiting||waiting.header!==h||body.length!==(h===0x90?3:2)||body.readUInt16BE(0)!==waiting.id)throw Error();
    clearTimeout(waiting.timer);
    if(h===0x90){
      if(body[2]===128)error='代理拒绝订阅。';
      else if(body[2]>waiting.qos)throw Error();
      else subscription=waiting.channel;
    }
    if(h===0xb0)subscription='';
    waiting=undefined;
  }
  sock.on('data',chunk=>{
    if(status==='closed')return;
    try{
      input=Buffer.concat([input,chunk]);
      while(input.length>=2&&status!=='closed'){
        let i=1,n=0;
        for(;;){
          if(i===input.length)return;
          const digit=input[i++];
          n+=(digit&127)*128**(i-2);
          if(n>MAX+1030||i>4)throw Error();
          if(!(digit&128))break;
        }
        if(input.length<i+n)return;
        const h=input[0],body=input.subarray(i,i+n);
        input=input.subarray(i+n);
        packet(h,body);
      }
    }catch{close('代理发送了不支持或过大的报文，会话已关闭。')}
  });
  function send(action,{channel,qos,mode,value}){
    if(status!=='connected'||waiting||sock.writableNeedDrain)throw Error('请等连接就绪或上一条报文确认。');
    if(![0,1].includes(qos))throw Error('只支持 QoS 0 或 1。');
    const name=topic(channel);
    error='';
    const ack=header=>{
      next=next%65535+1;
      waiting={id:next,header,channel,qos,timer:timer(()=>close('未收到确认，结果未知，未自动重发。'))};
      return word(next);
    };
    if(action==='mqtt-subscribe'){
      if(subscription)throw Error('请先取消当前订阅。');
      sock.write(frame(0x82,ack(0x90),name,bytes(qos)));
    }else if(action==='mqtt-unsubscribe'){
      if(!subscription||channel!==subscription)throw Error('请核对当前订阅主题。');
      sock.write(frame(0xa2,ack(0xb0),name));
    }else if(action==='mqtt-publish'){
      const data=payload(mode,value);
      sock.write(frame(0x30|(qos<<1),name,qos?ack(0x40):Buffer.alloc(0),data));
      add('发送',channel,data,qos);
    }else throw Error('不支持的 MQTT 操作。');
  }
  return {close,send,read:()=>({status,error,subscription,dropped,messages,waiting:waiting?.id})};
}
export function mqttSessions(connect=tls.connect) {
  const sessions=new Map();
  function remove(id){sessions.get(id)?.client.close();sessions.delete(id)}
  return {
    request(action,input,owner){
      const id=input?.sessionId;
      if(owner==null||typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('仅允许桌面会话操作。');
      let item=sessions.get(id);
      if(item&&item.owner!==owner)throw Error('该会话属于另一个桌面。');
      if(action==='mqtt-close'){remove(id);return {status:'closed',messages:[]}}
      if(action==='mqtt-connect'){
        if(!Number.isInteger(input.port)||input.port<1||input.port>65535)throw Error('端口范围为 1 到 65535。');
        if(item&&item.client.read().status!=='closed')throw Error('请先断开已有连接。');
        if(!item&&sessions.size>=12)throw Error('MQTT 会话最多 12 个。');
        item={owner,client:session(input.port,input.username,input.password,connect)};
        sessions.set(id,item);
      }
      if(!item)throw Error('会话已关闭，请重新连接。');
      if(!['mqtt-connect','mqtt-read'].includes(action))item.client.send(action,input);
      return item.client.read();
    },
    release(owner){for(const [id,item] of sessions)if(item.owner===owner)remove(id)},
    close(){for(const id of sessions.keys())remove(id)}
  };
}

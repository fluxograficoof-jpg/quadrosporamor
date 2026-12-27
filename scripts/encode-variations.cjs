'use strict';
// Re-encode generated PNGs for the website without cropping or changing the design.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');
const source=path.resolve('.admin-private/variants');
const destination=path.resolve('images/variacoes');
fs.mkdirSync(destination,{recursive:true});
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qpa-webp-'));
const browser=spawn(process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'
],{windowsHide:true,stdio:'ignore'});
let socket;
(async()=>{
 const portFile=path.join(profile,'DevToolsActivePort');
 for(let i=0;i<100&&!fs.existsSync(portFile);i++)await new Promise(r=>setTimeout(r,100));
 const port=fs.readFileSync(portFile,'utf8').split('\n')[0];
 const tabs=await(await fetch('http://127.0.0.1:'+port+'/json')).json();
 socket=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise(r=>socket.addEventListener('open',r,{once:true}));
 let id=0;const pending=new Map();
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}});
 const send=(method,params)=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params}))});
 for(const file of fs.readdirSync(source).filter(f=>/^variation-\d{2}\.png$/.test(f)&&(!process.argv[2]||f===process.argv[2]+'.png')).sort()){
  const uri='data:image/png;base64,'+fs.readFileSync(path.join(source,file)).toString('base64');
  const expression=`(async()=>{const img=new Image();img.src=${JSON.stringify(uri)};await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;c.getContext('2d').drawImage(img,0,0);return c.toDataURL('image/webp',0.90)})()`;
  const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));
  const data=result.result.value;
  if(!data.startsWith('data:image/webp;base64,'))throw Error('WebP encoding failed');
  fs.writeFileSync(path.join(destination,file.replace('.png','.webp')),Buffer.from(data.split(',')[1],'base64'));
 }
 console.log('Encoded '+fs.readdirSync(destination).length+' variants.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{if(socket)socket.close();browser.kill()});

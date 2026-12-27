'use strict';
const initial = require('../catalog.json');
const variations = require('../data/admin-variations.json');
const endpoint = 'https://api.github.com/repos/fluxograficoof-jpg/quadrosporamor/contents/catalog.json';
function headers() { return { Authorization: 'Bearer '+process.env.CATALOG_GITHUB_TOKEN, Accept:'application/vnd.github+json', 'X-GitHub-Api-Version':'2022-11-28' }; }
async function snapshot() {
 if(!process.env.CATALOG_GITHUB_TOKEN)return {rows:structuredClone(initial)};
 const response=await fetch(endpoint+'?ref=main',{headers:headers(),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Catalog read failed');
 const file=await response.json();
 let content=file.content;
 if(file.encoding==='none'){
  if(!/^[a-f0-9]{40}$/.test(file.sha))throw Error('Invalid catalog revision');
  const blobResponse=await fetch('https://api.github.com/repos/fluxograficoof-jpg/quadrosporamor/git/blobs/'+file.sha,{headers:headers(),signal:AbortSignal.timeout(15000)});
  if(!blobResponse.ok)throw Error('Catalog read failed');
  const blob=await blobResponse.json();content=blob.content;
 }
 return {rows:JSON.parse(Buffer.from(content,'base64').toString('utf8')),sha:file.sha};
}
function clean(item){
 if(!item||!['string','number'].includes(typeof item.id)||String(item.id).length>100||typeof item.name!=='string'||!item.name.trim()||item.name.length>100||!['Caixa','Kit'].includes(item.category)||!Array.isArray(item.photos)||!item.photos.length||item.photos.length>10||!item.photos.every(p=>typeof p==='string'&&p.length<3*1024*1024&&/^(images\/[\w/.-]+\.(?:webp|jpg|jpeg|png)|data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+)$/.test(p)))throw Error('Invalid product');
 const price=item.price==null?null:Number(item.price);
 if(price!==null&&(!Number.isFinite(price)||price<0||price>99999))throw Error('Invalid price');
 return {id:item.id,name:item.name.trim(),category:item.category,price,desc:String(item.desc||'').slice(0,1000),kind:item.kind==='mockup'?'mockup':'real',approvalStatus:'approved',photos:item.photos};
}
async function mutate(action,id,item){
 if(!process.env.CATALOG_GITHUB_TOKEN){const e=Error('Catalog write is not configured');e.status=503;throw e}
 if(!['approve','remove'].includes(action)||!['string','number'].includes(typeof id)) {const e=Error('Invalid action');e.status=400;throw e}
 const product=action==='approve'?clean(variations.find(m=>m.id===id)||item):null;
 if(product&&product.id!==id){const e=Error('Invalid product');e.status=400;throw e}
 for(let attempt=0;attempt<3;attempt++){
  const {rows,sha}=await snapshot();
  const next=rows.filter(m=>m.id!==id);
  if(product)next.push(product);
  if(!product&&next.length===rows.length)return rows;
  const response=await fetch(endpoint,{method:'PUT',headers:{...headers(),'Content-Type':'application/json'},signal:AbortSignal.timeout(20000),body:JSON.stringify({branch:'main',sha,message:(product?'Approve product ':'Remove product ')+String(id),content:Buffer.from(JSON.stringify(next,null,2)+'\n').toString('base64')})});
  if(response.status===409||response.status===422)continue;
  if(!response.ok)throw Error('Catalog write failed');
  return next;
 }
 const e=Error('Catalog changed, retry');e.status=409;throw e;
}
module.exports={snapshot,mutate};

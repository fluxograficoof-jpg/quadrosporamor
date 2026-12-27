'use strict';
let homePending=[],homeDB=null;
const homeURLs=[];
async function openHomeDB(){
 return new Promise((resolve,reject)=>{const r=indexedDB.open('quadros-por-amor-v2',2);r.onupgradeneeded=()=>{for(const name of ['models','metadata'])if(!r.result.objectStoreNames.contains(name))r.result.createObjectStore(name,name==='models'?{keyPath:'id',autoIncrement:true}:{keyPath:'id'})};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
}
function homeRead(store){return new Promise((resolve,reject)=>{const t=homeDB.transaction(store),r=t.objectStore(store).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function loadHomePending(){
 const response=await fetch('/api/admin?pending=1',{cache:'no-store'});
 if(response.status===401){adminSession=false;updateHomeAdmin();route();return}
 if(!response.ok)throw Error('Pending unavailable');
 const generated=await response.json();
 let local=[],meta=new Map();
 if(homeDB){local=await homeRead('models');meta=new Map((await homeRead('metadata')).map(m=>[m.id,m]));}
 homeURLs.splice(0).forEach(URL.revokeObjectURL);
 const published=new Set(publishedModels.map(m=>m.id));
 const entries=new Map(generated.map(m=>[m.id,m]));
 for(const m of local){
  if(published.has(m.id))continue;
  const patch=meta.get(m.id)||{};
  if((patch.approvalStatus||m.approvalStatus)==='rejected')continue;
  entries.set(m.id,{...m,...patch,photos:m.photos.map(blob=>{const url=URL.createObjectURL(blob);homeURLs.push(url);return url})});
 }
 homePending=[...entries.values()].filter(m=>!published.has(m.id)&&meta.get(m.id)?.approvalStatus!=='rejected');
 renderHomePending();
}
function updateHomeAdmin(){
 $('home-admin-tools').hidden=!adminSession;
 $('pending-view').hidden=!adminSession||location.hash!=='#pendentes';
 if(!adminSession){homePending=[];$('pending-grid').replaceChildren();}
 renderCatalog();
}
function renderHomePending(){
 $('home-pending-count').textContent=homePending.length;
 const target=$('pending-grid');target.replaceChildren();
 const category=$('home-pending-category').value;
 const rows=homePending.filter(m=>!category||categoryOf(m)===category);
 if(!rows.length){const empty=document.createElement('p');empty.className='empty';empty.textContent='Nenhum produto pendente.';target.append(empty)}
 for(const m of rows){
  const card=document.createElement('article');card.className='product-card';
  const img=new Image();img.src=m.photos[0];img.alt=m.name;img.loading='lazy';
  const info=document.createElement('div');info.className='product-info';
  const title=document.createElement('h3');title.textContent=m.name;
  const category=document.createElement('p');category.className='muted';category.textContent=categoryOf(m)==='Kit'?'Kits':'Caixas';
  const approve=button('Aprovar','btn full',()=>saveHomeProduct('approve',m));approve.disabled=homeBusy||!catalogWritable;
  const price=document.createElement('strong');price.textContent=money(m.price);
  info.append(title,category,price,approve);card.append(img,info);target.append(card);
 }
}
async function persistHomeApproval(m){
 if(!homeDB)return;
 await new Promise((resolve,reject)=>{const t=homeDB.transaction('metadata','readwrite');t.objectStore('metadata').put({id:m.id,price:m.price??null,category:categoryOf(m),approvalStatus:'approved'});t.oncomplete=resolve;t.onerror=()=>reject(t.error)});
}
async function homeProductData(m){
 return {id:m.id,name:m.name,desc:m.desc||'',category:categoryOf(m),kind:m.kind,price:m.price??null,photos:await Promise.all(m.photos.map(async src=>{
  if(!src.startsWith('blob:'))return src;
  const blob=await(await fetch(src)).blob();return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob)});
 }))};
}
async function saveHomeProduct(action,m){
 if(!adminSession||homeBusy||!catalogWritable)return;
 if(action==='remove'&&!confirm('Remover este produto do catálogo?'))return;
 homeBusy=true;renderCatalog();renderHomePending();
 const status=$('home-action-status');status.hidden=false;status.textContent='Salvando...';
 try{
  const response=await fetch('/api/admin?catalog=1',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id:m.id,...(action==='approve'?{product:await homeProductData(m)}:{})})});
  if(response.status===401){adminSession=false;updateHomeAdmin();route();throw Error('Entre novamente para continuar.')}
  if(!response.ok)throw Error('Não foi possível salvar. Tente novamente.');
  const result=await response.json();publishedModels=result.catalog;models=publishedModels;
  if(action==='approve')await persistHomeApproval(m).catch(()=>{});
  cart=cart.filter(item=>models.some(model=>model.id===item.id));renderCart();
  if(!models.some(item=>item.id===model.id)){model=models[0]||sample;location.hash='catalogo'}
  await loadHomePending();status.textContent=action==='approve'?'Produto aprovado.':'Produto removido do catálogo.';
 }catch(error){status.textContent=error.message}
 finally{homeBusy=false;renderCatalog();renderHomePending()}
}
async function initializeHomeAdmin(){
 try{
  const response=await fetch('/api/admin?session=1',{cache:'no-store'});
  if(!response.ok)return;
  const session=await response.json();if(session.authenticated!==true)return;
  adminSession=true;catalogWritable=session.canWrite===true;
  homeDB=await openHomeDB().catch(()=>null);
  await applyPlaceholderPrices(homeDB);
  await loadHomePending();updateHomeAdmin();route();
 }catch{if(adminSession){updateHomeAdmin();$('home-action-status').hidden=false;$('home-action-status').textContent='Não foi possível carregar os produtos pendentes.'}}
}
$('home-pending-category').onchange=renderHomePending;
initializeHomeAdmin();

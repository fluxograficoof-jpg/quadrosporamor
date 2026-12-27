'use strict';
async function applyPlaceholderPrices(database){
 if(!database)return;
 return new Promise((resolve,reject)=>{
  const transaction=database.transaction(['models','metadata'],'readwrite');
  const metadata=transaction.objectStore('metadata');
  const marker='__placeholder_price_35_v1';
  const request=metadata.get(marker);
  request.onsuccess=()=>{
   if(request.result)return;
   for(const name of ['models','metadata']){
    const cursor=transaction.objectStore(name).openCursor();
    cursor.onsuccess=()=>{const row=cursor.result;if(row){if(row.key!==marker)row.update({...row.value,price:35});row.continue()}};
   }
   metadata.put({id:marker,applied:true});
  };
  transaction.oncomplete=resolve;transaction.onabort=transaction.onerror=()=>reject(transaction.error);
 });
}

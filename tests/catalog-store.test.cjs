'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const store=require('../lib/catalog-store.cjs');
const initial=require('../catalog.json');
test('catalog updates preserve concurrent edits and fail without credentials',async()=>{
 delete process.env.CATALOG_GITHUB_TOKEN;
 await assert.rejects(store.mutate('remove','real-01'),error=>error.status===503);
 const originalFetch=global.fetch;
 let rows=structuredClone(initial),sha=1,conflict=true;
 process.env.CATALOG_GITHUB_TOKEN='test-only-token';
 global.fetch=async(url,options={})=>{
  assert.match(String(url),/^https:\/\/api.github.com\/repos\/fluxograficoof-jpg\/quadrosporamor\/contents\/catalog.json/);
  if(options.method==='PUT'){
   if(conflict){conflict=false;rows[0].name='Concurrent edit';sha++;return new Response('{}',{status:409})}
   const body=JSON.parse(options.body);
   assert.equal(body.sha,String(sha));
   rows=JSON.parse(Buffer.from(body.content,'base64').toString('utf8'));sha++;
   return new Response('{}',{status:200});
  }
  return new Response(JSON.stringify({sha:String(sha),content:Buffer.from(JSON.stringify(rows)).toString('base64')}),{status:200});
 };
 try{
  await store.mutate('approve','variation-01');
  assert.equal(rows.length,initial.length+1);
  assert.equal(rows[0].name,'Concurrent edit');
  assert.equal(rows.find(m=>m.id==='variation-01').approvalStatus,'approved');
  await store.mutate('remove','real-01');
  assert.equal(rows.some(m=>m.id==='real-01'),false);
  await store.mutate('remove','real-01');
  assert.equal(rows.length,initial.length);
 }finally{global.fetch=originalFetch;delete process.env.CATALOG_GITHUB_TOKEN}
});

test('catalogs with embedded photographs can be read through the blob endpoint',async()=>{
 const originalFetch=global.fetch;
 process.env.CATALOG_GITHUB_TOKEN='test-only-token';
 const sha='a'.repeat(40);
 global.fetch=async url=>new Response(JSON.stringify(String(url).includes('/git/blobs/')?
  {content:Buffer.from(JSON.stringify(initial)).toString('base64')}:{sha,encoding:'none',content:''}),{status:200});
 try{assert.deepEqual((await store.snapshot()).rows,initial)}finally{global.fetch=originalFetch;delete process.env.CATALOG_GITHUB_TOKEN}
});

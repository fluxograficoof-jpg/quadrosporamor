'use strict';
const store=require('../lib/catalog-store.cjs');
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Content-Type','application/json; charset=utf-8');
 if(!['GET','HEAD'].includes(req.method)){res.statusCode=405;res.setHeader('Allow','GET, HEAD');return res.end()}
 try{const {rows}=await store.snapshot();res.statusCode=200;return res.end(req.method==='HEAD'?undefined:JSON.stringify(rows))}catch{res.statusCode=503;return res.end(JSON.stringify({error:'Catálogo indisponível.'}))}
};

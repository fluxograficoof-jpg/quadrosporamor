'use strict';
const entries = require('../data/admin-variations.json');
// This metadata is loaded only after the handler authenticates the admin.
// The mockup files are public in the repository, as authorized by the owner.
async function respond(req, res, query) {
 if(query.has('asset')){res.statusCode=404;return res.end()}
 const {rows}=await require('./catalog-store.cjs').snapshot();
 const published=new Set(rows.map(m=>m.id));
 const result=entries.filter(row=>/^variation-\d{2}$/.test(row.id)&&row.kind==='mockup'&&row.approvalStatus==='pending'&&!published.has(row.id)).map(row=>({...row,approvalStatus:'pending'}));
 res.statusCode=200;
 res.setHeader('Content-Type','application/json; charset=utf-8');
 return res.end(req.method==='HEAD'?undefined:JSON.stringify(result));
}
module.exports={respond};

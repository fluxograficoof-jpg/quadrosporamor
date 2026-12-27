'use strict';
const fs=require('node:fs');
fs.mkdirSync('public',{recursive:true});
fs.copyFileSync('index.html','public/index.html');
fs.cpSync('images','public/images',{recursive:true});
if(fs.existsSync('catalog.json'))fs.copyFileSync('catalog.json','public/catalog.json');

fs.copyFileSync('home-admin.js','public/home-admin.js');

fs.copyFileSync('catalog-defaults.js','public/catalog-defaults.js');

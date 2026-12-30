"use strict";
// L'import réel du HTML, exécuté dans un contexte JS minimal. Aucune prétention de rendu.
const fs=require("fs"),path=require("path"),vm=require("vm"),assert=require("assert/strict");
const file=fs.readFileSync(process.argv[2]||path.resolve(__dirname,"../../web/index.html"),"utf8");
const once=n=>{const p=file.indexOf(n);assert(p>=0);return file.slice(p,file.indexOf("\n",p));};
const between=(a,b)=>{const p=file.indexOf(a),q=file.indexOf(b,p);assert(q>p);return file.slice(p,q);};
const state={items:[],albums:[],real:false},reads=[];
const env=vm.createContext({state,GBX:{base:"http://127.0.0.1"},bmSame:()=>false,gbxExtras:()=>({}),gbxMedia:id=>"media:"+id,jxFromServer:()=>({}),gbxTok:()=>"",gbxProgMerge:(L,items)=>reads.push(items.map(it=>[it.gbxId,it.id])),bmMark:()=>{},v104Import:()=>{},saveAll:()=>{},render:()=>{},toast:()=>{},console});
vm.runInContext(once("const hashStr =")+"\n"+once("const idOf =")+"\n"+once("const RATINGS =")+"\n"+between("function decorate(it)","  function demoItems()")+"\n"+between("async function gbxImport(quiet, mem)","  // « Lecture »"),env);
const a={id:"fa",kind:"film",title:"Même film",clientId:"d:film:Même film"},b={id:"fb",kind:"film",title:"Même film",clientId:"gbx:fb"};
env.fixture={items:[a,b]};
(async()=>{
 await vm.runInContext("gbxImport(true,fixture)",env);
 assert.equal(state.items[0].id,a.clientId,"alias historique conservé");
 assert.equal(state.items[1].id,b.clientId,"alias secondaire distinct");
 assert.notEqual(state.items[0].id,state.items[1].id,"pas de confusion favoris/reprise");
 env.fixture={items:[b,a]};await vm.runInContext("gbxImport(true,fixture)",env);
 assert.equal(state.items[0].id,b.clientId,"l'ordre d'import ne change pas les identifiants");
 assert.equal(state.items[1].id,a.clientId,"alias initial préservé");
 console.log("5 OK, 0 échec(s) (import JS exact, DOM simulé)");
})().catch(e=>{console.error(e.message);process.exit(1)});

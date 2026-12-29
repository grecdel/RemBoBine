// Tests de fonctions réelles du HTML dans un VM avec DOM minimal ; ni navigateur ni rendu.
"use strict";
process.env.TZ="Europe/Paris";
const vm=require("vm"),fs=require("fs"),assert=require("assert/strict");
const path=require("path");const file=fs.readFileSync(process.argv[2]||path.resolve(__dirname,"../../web/index.html"),"utf8");
const once=(needle)=>{let p=file.indexOf(needle);assert(p>=0,needle);return file.slice(p,file.indexOf("\n",p));};
const between=(a,b)=>{const p=file.indexOf(a),q=file.indexOf(b,p);assert(p>=0&&q>p,a);return file.slice(p,q);};
let n=0,f=0; const ck=(c,m)=>{console.log((c?"OK ":"ÉCHEC ")+m);if(c)n++;else f++};
let t, cfg={eraRandom:true},systemReduce=false;
class TestDate extends Date { constructor(...a){super(...(a.length?a:[t]));}static now(){return t;} }
const ctx=vm.createContext({Date:TestDate,C:(k,d)=>cfg[k]===undefined?d:cfg[k],matchMedia:()=>({matches:systemReduce}), console});
vm.runInContext(once("const ERA_ORDER =")+"\n"+once("const hashStr =")+"\n"+once("const pad2 =")+"\n"+once("const dayKey =")+"\n"+between("function rbsEraRandom()","  recordProgress =")+"\n"+once("const rbsSysReduce =")+"\n"+once("function rbsAnimMode()"),ctx);
function day(y,m,d,h){t=new Date(y,m,d,h,0,0).getTime();return vm.runInContext("rbsEraRandom()",ctx)}
ctx.localStorage={getItem:()=>JSON.stringify({cfg})};ctx.remote=false;
vm.runInContext("const DEM=Object.fromEntries(ERA_ORDER.map(k=>[k,k]));",ctx);
const splash=between("let EP = null;","  if (EP) try");
function splashTheme(){return vm.runInContext("(()=>{"+splash+";return EP;})()",ctx)}
let failures=[],splashFailures=0;
for(let m=0;m<12;m++)for(let d=1;d<=28;d++){
 const a=day(2026,m,d,0);if(a!==splashTheme())splashFailures++;const b=day(2026,m,d,12),c=day(2026,m,d,23);
 if(a!==b||b!==c)failures.push([m+1,d,a,b,c]);
}
ck(failures.length===0,"thème stable toute la journée sur 336 dates France (incluant heure d’été); "+failures.length+" jours différents");
ck(splashFailures===0,"thème du démarrage cohérent avec le salon sur 336 dates");
cfg={eraRandom:true,eraRandomSet:["Cyberpunk"]};ck(day(2026,6,1,13)==="Cyberpunk","thèmes choisis respectés");
cfg.eraRandomSkip="20260701";ck(day(2026,6,1,13)===null,"choix manuel du jour prioritaire");
ck(day(2026,6,2,13)==="Cyberpunk","tirage de nouveau actif lendemain");
cfg.eraRandom=false;ck(day(2026,6,1,13)===null,"thème aléatoire désactivé");
cfg={reduce:false};ck(vm.runInContext("rbsAnimMode()",ctx)==="normales","animations normales explicites");
cfg={reduce:true,reduceHow:"Ralenties"};ck(vm.runInContext("rbsAnimMode()",ctx)==="ralenties","animations ralenties");
systemReduce=true;ck(vm.runInContext("rbsAnimMode()",ctx)==="coupees","réduction mouvement système prioritaire");
if(file.includes("const usbKey =")){
 let current=null,prompts=0,clicks=[],timerId=0;
 const AC={usbSeen:new Set(),usbQueue:[],usbActive:null,usbBase:""},GBX={base:"http://localhost"};
 const env=vm.createContext({AC,GBX,$:()=>current,setTimeout:()=>++timerId,clearTimeout:()=>{},acRestoreFocus:()=>{},esc:x=>x,acT:x=>x,acTr:()=>{},acSay:()=>{},toast:()=>{},gbx:async(p,b)=>{clicks.push([p,b.path]);return {ok:true}},document:{body:{appendChild(el){current=el;prompts++;}},createElement(){return {setAttribute(){},addEventListener(_,cb){this.cb=cb;},remove(){if(current===this)current=null;}};}}});
 vm.runInContext(between("const usbKey =","    const DISC_TXT"),env);
 const go=(s)=>vm.runInContext(s,env);
 (async()=>{go('acUsbBubble({path:"/a",name:"A"});acUsbBubble({path:"/b",name:"B"});acUsbBubble({path:"/a",name:"A"})');
 ck(AC.usbActive.name==="A"&&AC.usbQueue.length===1&&prompts===1,"deux disques, le premier visible, doublon ignoré");
 go('acUsbGone({path:"/b"})');ck(AC.usbActive.name==="A"&&AC.usbQueue.length===0,"retirer B ne ferme pas la demande A");
 go('acUsbBubble({path:"/b",name:"B"})');const cb=current.cb;
 await cb({target:{closest:()=>({id:"acUsbGo"})}});
 ck(clicks.length===1&&clicks[0][1]==="/a"&&AC.usbActive.name==="B","Scanner A envoie A et fait place à B");
 await current.cb({target:{closest:()=>({id:"acUsbNo"})}});
 ck(AC.usbActive===null&&clicks.length===1,"Pas maintenant n’indexe rien");
 go('acUsbBubble({path:"/b",name:"B"})');ck(AC.usbActive===null,"reconnexion SSE sans débranchement ne répète pas la demande");
 go('acUsbGone({path:"/b"});acUsbBubble({path:"/b",name:"B"})');ck(AC.usbActive.name==="B","retrait/réinsertion réautorise la proposition");
 GBX.base="http://autre-serveur";go("acUsbServer()");
 ck(AC.usbActive===null&&AC.usbQueue.length===0&&AC.usbSeen.size===0,"changement de serveur efface les demandes périmées");
 go('acUsbBubble({path:"/b",name:"B"})');
 ck(AC.usbActive&&AC.usbActive.usbBase===GBX.base,"nouveau serveur garde sa propre proposition");
 console.log(n+" OK, "+f+" échec(s) (logique exacte, DOM simulé)");process.exit(f?1:0);
 })().catch(e=>{console.error(e);process.exit(1)});
}else{console.log(n+" OK, "+f+" échec(s)");process.exit(f?1:0)}

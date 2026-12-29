"use strict";
const fs=require('fs'),path=require('path'),os=require('os'),{spawnSync}=require('child_process'),{EventEmitter}=require('events'),S=require('../seul'),V=require('../lecteur/seul-visuels'),create=require('../seul_main');
const d=fs.mkdtempSync(path.join(os.tmpdir(),'beta-visuels-'));let ok=0,ko=0;const ck=(c,m)=>{console.log((c?'OK ':'ÉCHEC ')+m);c?ok++:ko++};
function put(n,a){const p=path.join(d,n);fs.writeFileSync(p,a);return p;}
const b=Buffer.alloc(134);b.writeUInt32LE(1,80);[0,0,0,1,0,0,0,1,0].forEach((v,i)=>b.writeFloatLE(v,96+4*i));const stl=put('triangle.stl',b);
const a=put('triangle-ascii.stl','solid triangle\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid triangle');
const arr=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),reject=(f)=>{try{f();return false}catch(_){return true}};
let handler,win,handlers={};class FakeWindow extends EventEmitter{constructor(){super();win=this;this.webContents=new EventEmitter;Object.assign(this.webContents,{setWindowOpenHandler(){},loadURL(){}});}removeMenu(){} isMinimized(){return false}show(){}focus(){} }
const reader=create({app:{getPath:()=>d},electron:{protocol:{handle(_,f){handler=f}},ipcMain:{handle(k,f){handlers[k]=f}},BrowserWindow:FakeWindow},roots:()=>[]});reader.protocole();const info=()=>handlers['seul:info']({sender:win.webContents});const get=url=>handler(new Request(url));
(async()=>{
 ck(S.genre(stl)==='modele'&&S.fichierDesArgs(['rembobine',stl])===stl,'association STL / entrée argv');
 const m=V.stl(arr(b));ck(m.triangles===1&&m.size.join(',')==='1,1,0'&&m.normals[2]===1,'STL binaire synthétique');
 ck(V.stl(arr(fs.readFileSync(a))).triangles===1,'STL ASCII synthétique');
 const bad=Buffer.from(b);bad.writeFloatLE(NaN,96);ck(reject(()=>V.stl(arr(bad))),'refus coordonnées non finies');ck(reject(()=>V.stl(arr(Buffer.alloc(100)))),'STL invalide');ck(reject(()=>V.stl(new ArrayBuffer(V.MAX+1))),'STL trop volumineux');
 reader.ouvrir(stl,'fenetre');let i=info();ck(i.genre==='modele'&&i.media&&i.octets===134,'point entrée lecteur : uniquement fichier demandé');const r=await get(i.media);ck(r.status===200&&Buffer.from(await r.arrayBuffer()).equals(b),'STL servi octets exacts');
 const last=i.media;reader.ouvrir(a,'fenetre');ck((await get(last)).status===404,'remplacement du fichier retire ancien jeton');
 fs.appendFileSync(a,' ');ck((await get(info().media)).status===409,'fichier modifié après sélection refuse transfert');
 const large=put('grand.stl','');fs.truncateSync(large,V.MAX+1);reader.ouvrir(large,'fenetre');ck(!!info().err&&!info().media&&!info().demander,'taille excessive refuse ouverture sans proposer import');
 for(const ext of ['png','jpg','webp']){const f=path.join(d,'image.'+ext),r=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','color=c=red:s=64x48','-frames:v','1',f]);if(r.status!==0)throw Error('FFmpeg fixture '+ext);const hash=fs.readFileSync(f);reader.ouvrir(f,'fenetre');i=info();ck(S.genre(f)==='image'&&i.dimensions.w===64&&i.dimensions.h===48&&i.media,'entrée image '+ext);ck(Buffer.from(await(await get(i.media)).arrayBuffer()).equals(hash),'image '+ext+' octets intacts');}
 ck(S.genre('f.svg')===null&&S.genre('f.gif')===null,'pas de format actif/animé non qualifié');ck(S.ligneMime().includes('model/stl;')&&S.regWindows('C:\\Rembobine.exe').includes('Rembobine.Modele'),'associations Linux / Windows sans définition par défaut');
 const x=Buffer.alloc(41);Buffer.from([137,80,78,71,13,10,26,10]).copy(x);x.write('IHDR',12);x.writeUInt32BE(13,8);x.writeUInt32BE(0,33);x.write("IDAT",37);x.writeUInt32BE(50000,16);x.writeUInt32BE(48000,20);ck(reject(()=>V.imageHeader(x)),'dimensions malveillantes refusées');x.writeUInt32BE(60,16);x.writeUInt32BE(40,20);x.write('acTL',37);ck(reject(()=>V.imageHeader(x)),'PNG animé refusé');
 ck((await get('rbbseul://app/seul-visuels.js')).status===200,'module visuel local accessible');
})().catch(e=>{console.error(e);ko++}).finally(()=>{fs.rmSync(d,{recursive:true,force:true});console.log(`${ok} OK, ${ko} échec(s) (protocole et fenêtre simulés, pas de GPU)`);process.exitCode=ko?1:0;});

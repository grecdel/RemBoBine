// Bêta locale du logiciel (Node + FFmpeg + Python). Option "usb" : vrai navigateur Playwright si disponible.
"use strict";
process.env.REMBOBINE_FICHES="0";
const fs=require("fs"),path=require("path"),os=require("os"),assert=require("assert/strict"),{spawnSync}=require("child_process"),{createServer}=require("./serveur");
const ROOT=path.resolve(__dirname,"../..");process.chdir(ROOT);
const mode=process.argv[2]||"all", label=process.argv[3]||"test";
if(mode==="all"){
 let failures=0;
 for(const sub of ["network","stream","api"]){
   const r=spawnSync(process.execPath,[__filename,sub,label],{stdio:"inherit"});
   if(r.status!==0)failures++;
 }
 process.exit(failures?1:0);
}
if(mode==="usb")fs.mkdirSync(".beta-qa/captures",{recursive:true});
// Les fixtures restent exclusivement dans un dossier temporaire; jamais de vrai disque utilisateur.
const T=fs.mkdtempSync(path.join(os.tmpdir(),"rbb-beta-")), USB=path.join(T,"USB"), M=path.join(T,"media"), drive=path.join(USB,"Disque été");
const http = require("node:http");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let checks=0, failures=0;
function ck(c,m){console.log((c?"OK ":"ÉCHEC ")+m);if(c)checks++;else failures++;}
function put(p,data){fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,data);return p;}
function ff(args){let r=spawnSync("ffmpeg",["-hide_banner","-loglevel","error","-y",...args],{encoding:"utf8"});assert.equal(r.status,0,r.stderr);}
async function until(f,ms=12000){let t=Date.now();while(Date.now()-t<ms){if(await f())return true;await sleep(100)}return false;}
const port=25320+(process.pid%7000), base="http://127.0.0.1:"+port;
let S,b;
async function req(p,body,headers){return fetch(base+p,{method:body?"POST":"GET",headers:{"Content-Type":"application/json",...headers},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(6000)});}
const json=async(p,x,h)=>await(await req(p,x,h)).json();
(async()=>{
fs.mkdirSync(M,{recursive:true});fs.mkdirSync(USB,{recursive:true});
if(mode==="network"){
  // Preserve actual environment if it already throws; inject this exact failure on unrestricted machines.
  const real=os.networkInterfaces;os.networkInterfaces=()=>{throw Object.assign(new Error("interfaces indisponibles"),{code:"EPERM"});};
  S=createServer({host:"127.0.0.1",port,webDir:path.resolve("web"),dataDir:path.join(T,"data"),mediaRoots:[M],voisinsPort:port+1,voisinsMs:200});
  await S.start();await sleep(800);ck((await req("/api/info")).ok,"serveur opérationnel sans interfaces réseau");
  const x=await json("/api/system");ck(x&&typeof x==="object","état système disponible");
  const remote=await json("/api/remote");ck(remote.url===base+"/remote"&&remote.tailscale==="","télécommande retombe sur loopback sans réseau");
  os.networkInterfaces=real;
}else{
const film=put(path.join(drive,"Films","Été Bleu (2026).mp4"),"");
ff(["-f","lavfi","-i","testsrc2=size=480x270:rate=25:duration=5","-f","lavfi","-i","sine=frequency=440:duration=5","-c:v","libx264","-pix_fmt","yuv420p","-c:a","aac","-shortest",film]);
const original=fs.readFileSync(film);
put(path.join(drive,"Films","Été Bleu (2026).fr.srt"),"1\n00:00:00,000 --> 00:00:02,000\nTest synthétique\n");
for(let i=1;i<=2;i++)put(path.join(drive,"Series","Série essai","Saison 1","Série.S01E0"+i+".mp4"),original);
const wav=put(path.join(drive,"Musique","Signal - Essai","01 - Signal.wav"),"");
ff(["-f","lavfi","-i","sine=frequency=270:duration=2","-c:a","pcm_s16le",wav]);
const image=put(path.join(drive,"Photos","Couleurs","Image.png"),"");
ff(["-f","lavfi","-i","testsrc2=size=128x128:rate=1","-frames:v","1",image]);
const p=spawnSync("python3",["outils/emulateurs/roms_test.py",path.join(T,"roms")],{encoding:"utf8"});assert.equal(p.status,0,p.stderr);
put(path.join(drive,"Jeux","NES","Essai maison.nes"),fs.readFileSync(path.join(T,"roms","test.nes")));
put(path.join(drive,"Livres","Essai.pdf"),"%PDF-1.0\n% synthetic structural placeholder\n%%EOF\n"); // index only; not a valid rendering fixture
put(path.join(drive,"Modèles","Cube.stl"),"solid triangle\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid\n");
const fakeFetch=async()=>{throw new Error("réseau externe bloqué");};
const start=async()=>{S=createServer({host:"127.0.0.1",port,webDir:path.resolve("web"),dataDir:path.join(T,"data"),mediaRoots:[M],voisins:false,usbBases:[USB],usbPoll:100,rootsPoll:150,discProbe:()=>({drive:false,present:false}),fetch:fakeFetch});await S.start();};
await start(); await json("/api/setup",{name:"Bêta locale",fiches:false}); ck((await json("/api/usb")).disks.some(d=>d.name==="Disque été"&&!d.inLib),"disque détecté, non importé");
if(mode==="stream"){
  await json("/api/usb/scan",{path:drive});
  await until(async()=> (await json("/api/library")).items.some(i=>i.kind==="film"));
  const id=(await json("/api/library")).items.find(i=>i.kind==="film").id;
  fs.chmodSync(film,0);
  const r=await req("/media/"+id).catch(e=>null);
  if(r)await r.arrayBuffer().catch(()=>{});
  ck(r&&r.status===403,"fichier inaccessible → 403 et non crash");
  ck((await req("/api/info")).ok,"serveur encore vivant après fichier illisible");
  fs.chmodSync(film,0o444);
  const q=await req("/media/"+id,undefined,{Range:"bytes=0-63"});
  ck(q.status===206&&Buffer.from(await q.arrayBuffer()).equals(original.subarray(0,64)),"lecture seule 206 octets exacts");
  const h=await fetch(base+"/media/"+id,{method:"HEAD"});ck(h.status===200&&Number(h.headers.get("content-length"))===original.length,"HEAD taille exacte sans corps");
  const bad=await req("/media/"+id,undefined,{Range:"bytes=999999999-"});ck(bad.status===416,"Range hors limites 416");
  const limited=await req("/media/"+id);await limited.body.cancel();ck((await req("/api/info")).ok,"fermer le lecteur ne ferme pas le serveur");

}else{
  let page=null,errs=[];
  const initial=[];const stream=http.get(base+"/api/stream",res=>{res.on("data",d=>{for(const l of String(d).split("\n"))if(l.startsWith("data: "))initial.push(JSON.parse(l.slice(6)));});}); await sleep(350);stream.destroy();
  ck(initial.some(e=>e.type==="usb"&&e.name==="Disque été"&&!e.inLib),"évènement initial du disque déjà branché sur SSE");
  const invitation=await json("/api/invite",{code:"BETAPI",at:Date.now()+10000});
  const guest=await json("/api/pair",{invite:invitation.code,name:"Invité test"},{"Origin":"https://intrus.invalid"});
  ck(guest.ok&&guest.guest,"invité synthétique relié");
  const guestEvents=[], homeEvents=[];
  const attachEvents=(out,guestToken)=>http.get(base+"/api/stream"+(guestToken?"?tok="+guestToken:""),{headers:guestToken?{"Origin":"https://intrus.invalid"}:{}},res=>{let b="";res.on("data",d=>{b+=d;let i;while((i=b.indexOf("\n\n"))>=0){const line=b.slice(0,i);b=b.slice(i+2);if(line.startsWith("data: "))out.push(JSON.parse(line.slice(6)));}})});
  const ge=attachEvents(guestEvents,guest.token),he=attachEvents(homeEvents);
  try{
    await sleep(350);fs.mkdirSync(path.join(USB,"Deuxième disque"));
    await until(()=>homeEvents.some(e=>e.type==="usb"&&e.name==="Deuxième disque"),2000);
    ck(homeEvents.some(e=>e.type==="usb"&&e.name==="Deuxième disque"),"second disque détecté à chaud");
    ck(guestEvents.some(e=>e.type==="hello")&&!guestEvents.some(e=>e.type==="usb"),"aucun chemin USB dans les évènements invité");
  }finally{ge.destroy();he.destroy();fs.rmdirSync(path.join(USB,"Deuxième disque"));}

  if(mode==="usb"){const {chromium}=require("playwright");b=await chromium.launch({executablePath:process.env.RBB_BROWSER||undefined,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--mute-audio"]});
  page=await b.newPage({viewport:{width:1280,height:800}});
  page.on("pageerror",e=>errs.push(e.message));
  await page.route("**/*",route=>route.request().url().startsWith(base)||/^(data:|blob:)/.test(route.request().url())?route.continue():route.abort());
  await page.goto(base+"/?kiosk=1",{waitUntil:"domcontentloaded",timeout:60000});
  await sleep(6000);await page.keyboard.press("Enter");await sleep(1500);
  const usb=page.locator("#acUsbGo");
  const present=await until(()=>usb.isVisible(),7000);
  await page.screenshot({path:".beta-qa/captures/"+label+"-usb-demarrage.png"});
  ck(present,"disque déjà branché proposé dans l'écran réel");
  if(present){await usb.click();} else {await json("/api/usb/scan",{path:drive});}
  }else await json("/api/usb/scan",{path:drive});
  ck(await until(async()=> (await json("/api/library")).items.some(i=>i.kind==="film")),"indexation");
  const lib=await json("/api/library"), get=k=>lib.items.find(i=>i.kind===k);
  for(const k of ["film","serie","album","photos","game","book"])ck(!!get(k),"index "+k);
  const f=get("film"),s=get("serie"),a=get("album"),g=get("game"),ph=get("photos");
  const probe=await json("/api/probe/"+f.id);ck(probe.video.codec==="h264"&&probe.dur>=4.9&&probe.subs.length===1,"analyse H264 + audio + sous-titres");
  const range=await req("/media/"+f.id,undefined,{Range:"bytes=0-4095"});ck(range.status===206&&Buffer.from(await range.arrayBuffer()).equals(original.subarray(0,4096)),"stream MP4 réel, octets exacts");
  const ep=await req("/media/"+s.episodes[0].id);ck(ep.ok&&Buffer.from(await ep.arrayBuffer()).equals(original),"épisode réel");
  const tr=await req("/track/"+a.id+"/0");ck(tr.ok&&Buffer.from(await tr.arrayBuffer()).subarray(0,4).toString()==="RIFF","audio WAV réel");
  const pp=await req("/photo/"+ph.id+"/0");ck(pp.ok&&Buffer.from(await pp.arrayBuffer()).subarray(1,4).toString()==="PNG","image PNG réelle");
  const rom=await req("/media/"+g.id);ck(rom.ok&&Buffer.from(await rom.arrayBuffer()).subarray(0,3).toString()==="NES","ROM maison servie (lancement émulateur non testé)");
  ck((await req("/api/library",undefined,{"Origin":"https://intrus.invalid"})).status===401,"page externe sans appairage refusée");
  if(page){await sleep(2200);await page.screenshot({path:".beta-qa/captures/"+label+"-bibliotheque.png"});}
  const moved=path.join(T,"débranché");fs.renameSync(drive,moved);
  ck(await until(async()=> (await json("/api/library")).items.some(i=>i.id===f.id&&i.unplugged)),"disque absent : titres conservés hors ligne");
  const off=await json("/api/play",{id:f.id});ck(off.unplugged===true,"lecture hors ligne refus explicite");
  await S.memoire.flush(); if(b)await b.close(); b=null;await S.stop(); S=null;
  await start();ck((await json("/api/library")).items.some(i=>i.id===f.id&&i.unplugged),"redémarrage sans disque conserve titre");
  fs.renameSync(moved,drive);
  ck(await until(async()=> (await json("/api/library")).items.some(i=>i.id===f.id&&!i.unplugged)),"reconnexion même titre réutilisable");
  if(page)ck(errs.length===0,"aucune erreur JS : "+errs.join("; "));
}
}
})().catch(e=>{console.error(e);failures++;}).finally(async()=>{if(b)await b.close();if(S)await S.stop();fs.rmSync(T,{recursive:true,force:true});console.log(checks+" OK, "+failures+" échec(s)");process.exit(failures?1:0);});

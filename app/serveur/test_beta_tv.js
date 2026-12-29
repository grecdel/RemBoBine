"use strict";
process.env.REMBOBINE_FICHES="0";
const fs=require("fs"),path=require("path"),os=require("os"),http=require("http"),{createServer}=require("./serveur");
const T=fs.mkdtempSync(path.join(os.tmpdir(),"rbb-beta-tv-")), M=path.join(T,"media");
const put=(rel,b)=>{const f=path.join(M,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,b);return f;};
const filmPath=put("Films/Vidéo de test.mp4",Buffer.alloc(64));
put("Séries/Série A/S01E01.mp4",Buffer.alloc(64,1));put("Séries/Série A/S01E02.mp4",Buffer.alloc(64,2));put("Séries/Série B/S01E01.mp4",Buffer.alloc(64,3));
put("Musique/Album/01 - Son.wav",Buffer.alloc(64,5));
const gamePath=put("Jeux/NES/Jeu maison.nes",Buffer.alloc(64,7));
const fake=path.join(T,"mpv"),argFile=path.join(T,"mpv.args");
fs.writeFileSync(fake,`#${"!"}${process.execPath}
const net=require("net"),fs=require("fs");const a=process.argv.slice(2),sock=(a.find(x=>x.startsWith("--input-ipc-server="))||"").split("=")[1];
let pos=Number((a.find(x=>x.startsWith("--start="))||"=0").split("=")[1]), pause=false;
fs.writeFileSync(${JSON.stringify(argFile)},JSON.stringify(a));process.on("uncaughtException", e=>fs.appendFileSync(${JSON.stringify(argFile+".errors")},String(e)+"\\n"));try{fs.unlinkSync(sock)}catch(_){}
const server=net.createServer(c=>{let b="";c.on("data",d=>{b+=d;let i;while((i=b.indexOf("\\n"))>=0){let l=b.slice(0,i);b=b.slice(i+1);let j=JSON.parse(l),cmd=j.command,data=null;
if(cmd[0]==="get_property")data={"time-pos":pos,duration:6000,pause}[cmd[1]];
if(cmd[0]==="set_property"&&cmd[1]==="pause")pause=!!cmd[2];if(cmd[0]==="cycle"&&cmd[1]==="pause")pause=!pause;
if(cmd[0]==="seek")pos=cmd[2]==="absolute"?cmd[1]:pos+cmd[1];
c.write(JSON.stringify({request_id:j.request_id,error:"success",data})+"\\n");if(cmd[0]==="quit")setTimeout(()=>process.exit(0),100);
}})}).listen(sock);
`);fs.chmodSync(fake,0o755);
const port=35000+process.pid%5000,base="http://127.0.0.1:"+port;let S,tok,es,ev=[],ok=0,ko=0;const ck=(c,m)=>{console.log((c?"OK ":"ÉCHEC ")+m);if(c)ok++;else ko++;},sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function get(p,data,remote=false){return fetch(base+p,{method:data?"POST":"GET",headers:{"Content-Type":"application/json",...(remote?{Origin:"https://beta.invalid",...(tok?{Authorization:"Bearer "+tok}:{})}:{})},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(6000)});}
const js=async(p,d,r)=>await(await get(p,d,r)).json();const until=async f=>{for(let i=0;i<80;i++){if(await f())return true;await sleep(100)}return false};
async function ipcPossible(){const srv=require("net").createServer();return new Promise(r=>{srv.once("error",e=>{console.log("NON QUALIFIE socket IPC : "+e.code);r(false)});srv.listen(path.join(T,"probe.sock"),()=>srv.close(()=>r(true)));});}
async function start(mpv=fake){S=createServer({host:"127.0.0.1",port,webDir:path.resolve(__dirname,"../../web"),dataDir:path.join(T,"state"),mediaRoots:[M],mpv,retroarch:"/nonexistent",voisins:false});await S.start();}
(async()=>{
 const ipc=await ipcPossible();await start();es=http.get(base+"/api/stream",res=>{let b="";res.on("data",d=>{b+=d;let i;while((i=b.indexOf("\n\n"))>=0){let l=b.slice(0,i);b=b.slice(i+2);if(l.startsWith("data: "))ev.push(JSON.parse(l.slice(6)));}})});
 ck((await get("/api/library",undefined,true)).status===401,"client non appairé refusé");
 await js("/api/pair/request",{name:"Téléphone bêta"},true);let pair=await js("/api/pair",{code:S.pairing.code,name:"Téléphone bêta"},true);tok=pair.token;
 ck(pair.ok&&tok,"appairage par code (client simulé sur loopback)");
 const items=(await js("/api/library",undefined,true)).items,film=items.find(i=>i.kind==="film"),sa=items.find(i=>i.title==="Série A"),sb=items.find(i=>i.title==="Série B"),game=items.find(i=>i.kind==="game"), album=items.find(i=>i.kind==="album");
 // Aucune lecture réservée ou erronée ne doit arrêter une lecture ni ouvrir un autre titre.
 let r=await js("/api/play",{id:sa.id,ep:sb.episodes[0].id},true);
 ck(!r.ok,"épisode d'une autre série refusé");
 if(r.ok){await sleep(200);await js("/api/play/cmd",{cmd:"stop"},true);await sleep(250)}
 fs.chmodSync(filmPath,0);r=await js("/api/play",{id:film.id},true);
 ck(!r.ok,"film devenu illisible refusé avant lancement");
 if(r.ok){await sleep(200);await js("/api/play/cmd",{cmd:"stop"},true);await sleep(250)}
 fs.chmodSync(filmPath,0o444);
 const old=gamePath+".old",outside=path.join(T,"pas-dans-bibliotheque");fs.writeFileSync(outside,"SYNTHETIQUE");fs.renameSync(gamePath,old);fs.symlinkSync(outside,gamePath);
 r=await js("/api/game",{id:game.id},true);ck(!r.ok,"jeu remplacé par lien hors bibliothèque refusé");
 fs.unlinkSync(gamePath);fs.renameSync(old,gamePath);
 r=await js("/api/play",{id:film.id},true);ck(r.ok&&await until(()=>fs.existsSync(argFile)),"film lisible : lancement du lecteur IPC simulé");
 if(ipc){
 await sleep(1200);ck((await js("/api/play/cmd",{cmd:"pause"},true)).ok,"pause");
 ck((await js("/api/play/cmd",{cmd:"seek",sec:600},true)).ok,"avance");
 ck(await until(async()=>{let x=await js("/api/now",undefined,true);return x.paused===true&&x.pos>=600;}),"position et pause remontées");
 ck((await js("/api/play/cmd",{cmd:"stop"},true)).ok,"stop");
 ck(await until(async()=>!(await js("/api/now",undefined,true)).playing),"arrêt constaté");
 r=await js("/api/play",{id:film.id},true);ck(r.ok&&r.start>=600,"reprise mémorisée");
 await sleep(1200);await js("/api/play/cmd",{cmd:"stop"},true);await sleep(300);
 r=await js("/api/play",{id:sa.id,ep:sa.episodes[0].id},true);ck(r.ok,"épisode correct autorisé");
 await sleep(1200);r=await js("/api/play/cmd",{cmd:"next"},true);ck(r.ok,"épisode suivant demandé");
 ck(await until(async()=> (await js("/api/now",undefined,true)).key===sa.episodes[1].id),"deuxième épisode sélectionné");
 await sleep(1200);await js("/api/play/cmd",{cmd:"stop"},true);await sleep(300);
 }else{console.log("NON QUALIFIE pause, seek, position, stop, reprise et episode suivant : socket IPC interdit");}
 r=await js("/api/play",{id:album.id},true);ck(r.ok,"album demandé au lecteur");
 await sleep(1200);await js("/api/play/cmd",{cmd:"stop"},true);await sleep(300);
 ck((await js("/api/key",{key:"up"},true)).ok&&await until(()=>ev.some(e=>e.type==="key"&&e.key==="up")),"touche de télécommande transmise à l'écran");
 const seat=await js("/api/pad",{dev:"beta-manette",name:"Bêta"},true);ck(seat.ok&&seat.seat===1,"manette virtuelle place 1");
 ck((await js("/api/pad/in",{s:seat.seat,e:[[1,1],[1,0]]},true)).ok&&await until(()=>ev.some(e=>e.type==="padin"&&e.s===1)),"touches manette transmises");
 const uid="TEST-SYNTHETIQUE";ck((await js("/api/cards",{set:{uid,id:film.id,title:film.title,kind:"film"}},true)).ok,"cartouche NFC virtuelle créée");
 ck((await js("/api/cards/tap",{uid,id:film.id},true)).ok&&await until(()=>ev.some(e=>e.type==="card"&&e.id===film.id)),"cartouche virtuelle déclenche l'évènement écran");
 es.destroy();es=null;await S.stop();S=null;await start("/inexistant/rembobine-player");
 r=await js("/api/play",{id:film.id});ck(!r.ok,"lecteur natif absent : erreur, pas faux succès");
 ck((await get("/api/info")).ok,"serveur toujours opérationnel");
})().catch(e=>{console.error(e);ko++}).finally(async()=>{if(es)es.destroy();if(S)await S.stop();fs.rmSync(T,{recursive:true,force:true});console.log(ok+" OK, "+ko+" échec(s) (lecteur IPC simulé, pas de sortie HDMI)");process.exit(ko?1:0)});

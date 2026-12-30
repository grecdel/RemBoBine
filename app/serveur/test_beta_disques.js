"use strict";
process.env.REMBOBINE_FICHES="0";
const fs=require("fs"),path=require("path"),os=require("os"),{createServer}=require("./serveur");
const T=fs.mkdtempSync(path.join(os.tmpdir(),"rbb-double-disque-")),A=path.join(T,"A"),USB=path.join(T,"usb"),B=path.join(USB,"B"),USB2=path.join(T,"usb2"),movedB=path.join(USB2,"B"),out=path.join(T,"A-debranche");
const put=(r,f,b)=>{const p=path.join(r,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,b);};
for(const [r,b] of [[A,"AAAA"],[B,"BBBB"]]){put(r,"Films/Même film (2026).mp4",b);put(r,"Series/Même série/Saison 1/Épisode.S01E01.mp4",b);put(r,"Jeux/NES/Même jeu.nes",b);}
let ok=0,ko=0,S;const ck=(c,m)=>{console.log((c?"OK ":"ÉCHEC ")+m);if(c)ok++;else ko++;},port=31100+(process.pid%8000),base="http://127.0.0.1:"+port;
async function get(p,data){return fetch(base+p,{method:data?"POST":"GET",headers:{"Content-Type":"application/json"},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(6000)});}
const js=async(p,d)=>await(await get(p,d)).json(),sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function start(){S=createServer({host:"127.0.0.1",port,webDir:path.resolve(__dirname,"../../web"),dataDir:path.join(T,"etat"),mediaRoots:[A],usbBases:[USB,USB2],usbPoll:100,rootsPoll:100,voisins:false,discProbe:()=>({drive:false,present:false})});await S.start();}
const until=async f=>{for(let i=0;i<60;i++){if(await f())return true;await sleep(100)}return false};
const lib=async(kind)=> (await js("/api/library")).items.filter(i=>i.kind===kind);
const read=async(id)=>{const q=await get("/media/"+id);return q.ok?await q.text():"["+q.status+"]"};
(async()=>{
 await start();await until(async()=> (await lib("film")).length===1);
 const filmA=(await lib("film"))[0],idA=filmA.id,aliasA=filmA.clientId, gameA=(await lib("game"))[0],serA=(await lib("serie"))[0],epA=serA.episodes[0].id;
 ck(await read(idA)==="AAAA"&&await read(epA)==="AAAA","premier disque : titre et épisode cohérents");
 ck(aliasA==="d:film:"+filmA.title,"alias d'origine des favoris/reprise conservé");
 const oldResume=await js("/api/resume",{p:"Bêta",entries:{[aliasA]:{pct:31,at:Date.now(),title:filmA.title}}});
 ck(oldResume.ok&&oldResume.entries[aliasA].pct===31,"reprise historique écrite avant import du deuxième disque");
 const save=(id,bytes)=>fetch(base+"/api/saves/"+id+"/srm/0?profil=beta",{method:"POST",body:Buffer.from(bytes)}).then(r=>r.json());
 const loadSave=async id=>await (await get("/api/saves/"+id+"/srm/0?profil=beta")).text();
 ck((await save(gameA.id,"ETAT-A")).ok,"sauvegarde test du premier jeu enregistrée");

 await js("/api/usb/scan",{path:B});await sleep(600);
 const films=await lib("film"),séries=await lib("serie");
 ck(films.length===2&&new Set(films.map(i=>i.id)).size===2,"deux films de même chemin relatif ont deux identifiants");
 ck(séries.length===2&&new Set(séries.flatMap(i=>i.episodes.map(e=>e.id))).size===2,"deux séries et deux épisodes distincts");
 ck(await read(idA)==="AAAA"&&await read(epA)==="AAAA","identifiants antérieurs conservent leurs octets");
 const other=films.find(i=>i.id!==idA), otherSer=séries.find(i=>i.id!==serA.id);
 ck(other&&await read(other.id)==="BBBB"&&otherSer&&await read(otherSer.episodes[0].id)==="BBBB","second disque lit exclusivement ses octets");
 const gameB=(await lib("game")).find(g=>g.id!==gameA.id);
 ck(other&&other.clientId!==aliasA&&films.find(f=>f.id===idA).clientId===aliasA,"deux cartes distinctes, ancien alias inchangé");
 ck(other&& (await js("/api/resume",{p:"Bêta",entries:{[other.clientId]:{pct:67,at:Date.now(),title:other.title}}})).ok,"seconde reprise enregistrée indépendamment");
 ck(gameB&&gameB.clientId!==gameA.clientId&&(await save(gameB.id,"ETAT-B")).ok&&await loadSave(gameA.id)==="ETAT-A"&&await loadSave(gameB.id)==="ETAT-B","sauvegardes de jeux homonymes séparées");

 fs.renameSync(A,out);await until(async()=> (await lib("film")).some(i=>i.id===idA&&i.unplugged));
 ck((await lib("film")).some(i=>i.id===idA&&i.unplugged)&&other&&(await lib("film")).some(i=>i.id===other.id&&!i.unplugged),"retrait A garde A hors ligne et B disponible");
 ck(other&&await read(other.id)==="BBBB"&&await read(idA)==="[404]","pas de substitution de média après retrait");
 await S.memoire.flush();await S.stop();S=null;await start();
 ck((await lib("film")).some(i=>i.id===idA&&i.unplugged)&&other&&(await lib("film")).some(i=>i.id===other.id&&!i.unplugged),"identifiants conservés à froid");
 fs.renameSync(out,A);await until(async()=> (await lib("film")).some(i=>i.id===idA&&!i.unplugged));
 ck(other&&await read(idA)==="AAAA"&&await read(other.id)==="BBBB","réinsertion conserve identifiants, fichiers et séparation");
 const resumes=(await js("/api/resume?p=Bêta")).entries;
 ck(other&&resumes[aliasA].pct===31&&resumes[other.clientId].pct===67,"les deux reprises restent distinctes après retrait et relance");
 ck(gameB&&await loadSave(gameA.id)==="ETAT-A"&&await loadSave(gameB.id)==="ETAT-B","sauvegardes des deux jeux conservées après relance");
 // Ancien cache 1.0.0, avant les tables de réservation et avant l'indexation correcte de B.
 await S.memoire.flush();await S.stop();S=null;
 const cf=path.join(T,"etat","bibliotheque.json"),j=JSON.parse(fs.readFileSync(cf,"utf8"));
 j.memo=j.memo.filter(([k])=>!k.startsWith("id-root|")&&!k.startsWith("client-id|"));
 j.items=j.items.filter(i=>i.root===A);for(const i of j.items)delete i.pub.clientId;
 fs.writeFileSync(cf,JSON.stringify(j));fs.renameSync(A,out);
 await start();await until(async()=> (await lib("film")).some(i=>i.id===other.id&&!i.unplugged));
 ck(other&&(await lib("film")).some(i=>i.id===idA&&i.unplugged&&i.clientId===aliasA)&&(await lib("film")).some(i=>i.id===other.id&&i.clientId===other.clientId),"migration d'un cache historique avec A déjà absent : pas d'appropriation de l'ID ou de la reprise par B");
 // Même étiquette système B, point de montage différent et identité physique non prouvable.
 fs.mkdirSync(USB2,{recursive:true});fs.renameSync(B,movedB);
 await until(async()=> (await js("/api/usb")).disks.some(d=>d.path===movedB));
 ck((await js("/api/usb")).disks.some(d=>d.path===movedB&&!d.inLib),"même nom de disque, nouvelle racine détectée comme non associée");
 await js("/api/usb/scan",{path:movedB});
 await until(async()=> (await lib("film")).some(i=>i.id!==idA&&i.id!==other.id&&!i.unplugged));
 const newB=(await lib("film")).find(i=>i.id!==idA&&i.id!==other.id&&!i.unplugged);
 ck(newB&&newB.clientId!==other.clientId&&await read(newB.id)==="BBBB"&&await read(other.id)==="[404]","sans identité physique, aucune réassociation hasardeuse de la reprise à une nouvelle racine");
 ck(other&&((await js("/api/resume?p=Bêta")).entries[other.clientId]||{}).pct===67,"reprise de l'ancienne racine non écrasée");

})().catch(e=>{console.error(e);ko++}).finally(async()=>{if(S)await S.stop();fs.rmSync(T,{recursive:true,force:true});console.log(ok+" OK, "+ko+" échec(s)");process.exit(ko?1:0)});

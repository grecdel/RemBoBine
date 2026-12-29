"use strict";
// Fixtures jamais jouables : seuls la taille, l'identité et les chemins sont testés.
const fs=require("fs"),path=require("path"),os=require("os"),crypto=require("crypto"),assert=require("assert/strict");
const J=require("./jeux");
const T=fs.mkdtempSync(path.join(os.tmpdir(),"rbb-firmware-test-")),M=path.join(T,"medias"),B=path.join(M,"BIOS");
fs.mkdirSync(B,{recursive:true});
let ok=0,ko=0;
function ck(c,m){console.log((c?"OK ":"ÉCHEC ")+m);if(c)ok++;else ko++;}
const file=path.join(M,"Jeux","FDS","Essai.fds");fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,Buffer.alloc(32));
(async()=>{try{
 ck(!J.biosFind("fds",[M],file),"BIOS absent refusé");
 const f=path.join(B,"disksys.rom");fs.writeFileSync(f,Buffer.alloc(8));
 ck(!J.biosFind("fds",[M],file),"nom exact, taille fausse : refus");
 fs.writeFileSync(f,Buffer.alloc(8192));
 ck(!J.biosFind("fds",[M],file),"taille exacte, octets factices : refus");
 const bad=J.biosEtat("nes",file,path.join(M,"Jeux"),[M]);
 ck(bad && !bad.ok && bad.requis,"BIOS obligatoire invalide bloque le jeu");
 fs.rmSync(f);fs.mkdirSync(f);ck(!J.biosFind("fds",[M],file),"répertoire nommé comme le BIOS refusé");fs.rmdirSync(f);
 const outside=path.join(T,"exterieur.rom");fs.writeFileSync(outside,Buffer.alloc(8192));fs.symlinkSync(outside,f);
 ck(!J.biosFind("fds",[M],file),"lien hors bibliothèque refusé");fs.unlinkSync(f);
 const ps=path.join(B,"scph5501.bin");fs.writeFileSync(ps,Buffer.alloc(524288));
 ck(!J.biosFind("psx",[M],file),"ROM PlayStation synthétique de taille exacte refusée");
 // Contrôle positif de l'algorithme avec une référence synthétique locale, jamais dans la table réelle.
 try{
  const {matchIdentity}=require("./firmware");
  const sample=Buffer.from("identité synthétique non jouable");
  const ref={size:sample.length,sha1:crypto.createHash("sha1").update(sample).digest("hex")};
  ck(matchIdentity(sample,ref),"contrôle positif : référence synthétique exacte");
  const alter=Buffer.from(sample);alter[0]^=1;ck(!matchIdentity(alter,ref),"un octet altéré change l'identité");
 }catch(_){ck(false,"vérification d'identité absente");}
 const fds=path.join(B,"disksys.rom");fs.writeFileSync(fds,Buffer.alloc(8192));process.env.REMBOBINE_FICHES="0";
 const {createServer}=require("./serveur"),port=27700+(process.pid%4000),base="http://127.0.0.1:"+port;
 const S=createServer({host:"127.0.0.1",port,webDir:path.resolve(__dirname,"../../web"),dataDir:path.join(T,"etat"),mediaRoots:[M],voisins:false});
 try {
   await S.start();const lib=await (await fetch(base+"/api/library")).json(),game=lib.items.find(x=>x.kind==="game"&&x.ext==="fds");
   ck(!!game&&game.bios.invalide&&!game.bios.ok,"véritable API bibliothèque signale le firmware non reconnu");
   const q=await fetch(base+"/api/game",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:game.id})}),x=await q.json();
   ck(!x.ok&&/BIOS.*non reconnu/.test(x.err),"véritable API lancement du jeu bloquée par le BIOS invalide");
   ck((await fetch(base+"/api/jeux/bios/"+game.id+"/disksys.rom")).status===404,"le fichier factice n'est pas servi à l'émulateur");
 }finally{await S.stop();}
}finally{fs.rmSync(T,{recursive:true,force:true});}
console.log(ok+" OK, "+ko+" échec(s)");process.exit(ko?1:0);
})().catch(e=>{console.error(e);process.exit(1);});

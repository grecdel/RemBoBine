"use strict";
const fs=require('fs'),path=require('path'),os=require('os'),{servir}=require('../seul_main');
const d=fs.mkdtempSync(path.join(os.tmpdir(),'beta-direct-')),f=path.join(d,'épisode.mp4');fs.writeFileSync(f,'0123456789');let ko=0,ok=0;
const ck=(c,m)=>{console.log((c?'OK ':'ÉCHEC ')+m);c?ok++:ko++};
const req=(range,method='GET')=>new Request('https://test.invalid/',{method,headers:range?{range}:{}});
(async()=>{
 fs.chmodSync(f,0);let r=servir(f,req());ck(r.status===403,'média illisible : refus avant en-têtes');try{await r.text()}catch(_){};
 fs.chmodSync(f,0o444);r=servir(f,req('bytes=2-5'));ck(r.status===206&&await r.text()==='2345','lecture seule et plage exacte');
 r=servir(f,req('bytes=-3'));ck(r.status===206&&await r.text()==='789','suffixe');
 r=servir(f,req('bytes=999-'));ck(r.status===416,'plage hors fichier');try{await r.text()}catch(_){};
 r=servir(f,req('bytes=1-2,5-6'));ck(r.status===416,'plage multiple non prise en charge : refus');try{await r.text()}catch(_){};
 r=servir(f,req('','HEAD'));ck(r.status===200&&r.headers.get('content-length')==='10'&&await r.text()==='','HEAD sans corps');
 r=servir(f,req());ck(r.status===200&&await r.text()==='0123456789','fichier entier après erreur');
 r=servir(path.join(d,'absent.mp4'),req());ck(r.status===404,'absent');
 const empty=path.join(d,'vide.mp4');fs.writeFileSync(empty,'');r=servir(empty,req('bytes=0-'));ck(r.status===416,'plage fichier vide');
})().catch(e=>{console.error(e);ko++}).finally(()=>{fs.rmSync(d,{recursive:true,force:true});console.log(`${ok} OK, ${ko} échec(s)`);process.exitCode=ko?1:0;});

// Identification locale des BIOS rétro de la liste de Rembobine.
// Aucun contenu de firmware, téléchargement ou URI de ROM dans cette table.
// Références publiques Libretro System.dat, blob 99693cc1ed35a3a3c5b9cec9d5b92c9d2651aec1.
// SHA-1/MD5 servent ici à reconnaître une édition connue, jamais de signature de sécurité.
"use strict";
const fs=require("fs"),path=require("path"),crypto=require("crypto");
const REF=Object.freeze({
  "scph1001.bin":{size:524288,sha1:"10155d8d6e6e832d6ea66db9bc098321fb5e8ebf"},
  "scph101.bin":{size:524288,sha1:"dcffe16bd90a723499ad46c641424981338d8378"},
  "scph5500.bin":{size:524288,sha1:"b05def971d8ec59f346f2d9ac21fb742e3eb6917"},
  "scph5501.bin":{size:524288,sha1:"0555c6fae8906f3f09baf5988f00e55f88e9f30b"},
  "scph5502.bin":{size:524288,sha1:"f6bc2d1f5eb6593de7d089c425ac681d6fffd3f0"},
  "scph7001.bin":{size:524288,sha1:"14df4f6c1e367ce097c11deae21566b4fe5647a9"},
  "ps1_rom.bin":{size:524288,sha1:"c40146361eb8cf670b19fdc9759190257803cab7"},
  "syscard1.pce":{size:262144,sha1:"a39a66da7de6ba94ab84d04eef7afeec7d4ee66a"},
  "syscard2.pce":{size:262144,sha1:"88da02e2503f7c32810f5d93a34849d470742b6d"},
  "syscard3.pce":{size:262144,sha1:"79f5ff55dd10187c7fd7b8daab0b3ffbd1f56a2c"},
  "bios_cd_e.bin":{size:131072,sha1:"f891e0ea651e2232af0c5c4cb46a0cae2ee8f356"},
  "bios_cd_j.bin":{size:131072,sha1:"4846f448160059a7da0215a5df12ca160f26dd69"},
  // Le core Genesis Plus GX documente cette autre révision US.
  "bios_cd_u.bin":{size:131072,sha1:"f4f315adcef9b8feb0364c21ab7f0eaf5457f3ed",md5:["854b9150240a198070150e4566ae1290"]},
  "disksys.rom":{size:8192,sha1:"57fe1bdee955bb48d357e463ccbf129496930b62"},
  // Une archive NeoGeo recompressée n'aura pas la même empreinte : reste non reconnue,
  // pas déclarée prête sans contrôle du contenu par le core et une référence ajoutée.
  "neogeo.zip":{size:1859335,sha1:"deb62b0074b8cae4f162c257662136733cfc76ad"}
});
function matchIdentity(buf,ref){
  if(!ref||!Buffer.isBuffer(buf)||buf.length!==ref.size)return false;
  const sha=crypto.createHash("sha1").update(buf).digest("hex");
  return sha===ref.sha1 || (!!ref.md5&&ref.md5.includes(crypto.createHash("md5").update(buf).digest("hex")));
}
const cache=new Map();
function inspect(file,allowed){
  const name=path.basename(file).toLowerCase(),ref=REF[name];
  if(!ref)return "non-reference";
  try{
    const st=fs.lstatSync(file);
    if(!st.isFile()||st.size!==ref.size)return "taille-ou-type";
    const real=fs.realpathSync(file);
    if(!allowed.some(d=>{
      try{const r=fs.realpathSync(d),rel=path.relative(r,real);return rel!==""&&rel!==".."&&!rel.startsWith(".."+path.sep)&&!path.isAbsolute(rel);}catch(_){return false;}
    }))return "hors-bibliotheque";
    const k=real+"|"+st.ino+"|"+st.dev+"|"+st.size+"|"+st.mtimeMs+"|"+st.ctimeMs;
    if(cache.has(k))return cache.get(k);
    // Une taille exacte est déjà contrôlée ; ouvrir et relire par descripteur,
    // avec une limite stricte même si le fichier est remplacé pendant l'ouverture.
    const fd=fs.openSync(real,"r");
    let state;
    try {
      const current=fs.fstatSync(fd);
      if(!current.isFile()||current.size!==ref.size||current.ino!==st.ino||current.dev!==st.dev)return "modifie";
      const buf=Buffer.alloc(ref.size);let n=0;
      while(n<buf.length){const got=fs.readSync(fd,buf,n,buf.length-n,n);if(!got)break;n+=got;}
      if(n!==buf.length||fs.fstatSync(fd).ctimeMs!==current.ctimeMs)return "modifie";
      state=matchIdentity(buf,ref)?"reconnu":"empreinte-inconnue";
    }finally{fs.closeSync(fd);}
    cache.set(k,state);if(cache.size>128)cache.delete(cache.keys().next().value);
    return state;
  }catch(_){return "illisible";}
}
module.exports={REF,matchIdentity,inspect};

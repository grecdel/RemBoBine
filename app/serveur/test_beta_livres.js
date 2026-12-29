"use strict";
process.env.REMBOBINE_FICHES="0";
const fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto'),{spawnSync}=require('child_process'),{createServer}=require('./serveur');
const d=fs.mkdtempSync(path.join(os.tmpdir(),'beta-livres-')),m=path.join(d,'media'),books=path.join(m,'Livres');fs.mkdirSync(books,{recursive:true});let s,ok=0,ko=0;const ck=(c,t)=>{console.log((c?'OK ':'ÉCHEC ')+t);c?ok++:ko++};
// Tous les contenus sont créés ici, sans téléchargement. PDF valide avec table xref, PNG synthétique dans CBZ, EPUB simple.
const code=`import os,sys,zipfile,struct,zlib
p=sys.argv[1]
objs=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>',b'<< /Length 22 >>\\nstream\\n10 10 80 80 re f\\nendstream']
# Corriger la longueur du stream exactement.
stream=b'10 10 80 80 re f\\n';objs[3]=b'<< /Length '+str(len(stream)).encode()+b' >>\\nstream\\n'+stream+b'endstream'
out=b'%PDF-1.4\\n';offs=[]
for i,obj in enumerate(objs,1):
 offs.append(len(out));out+=str(i).encode()+b' 0 obj\\n'+obj+b'\\nendobj\\n'
x=len(out);out+=b'xref\\n0 5\\n0000000000 65535 f \\n'+b''.join(('%010d 00000 n \\n'%o).encode() for o in offs)+b'trailer\\n<< /Size 5 /Root 1 0 R >>\\nstartxref\\n'+str(x).encode()+b'\\n%%EOF\\n';open(os.path.join(p,'Cahier.pdf'),'wb').write(out)
def chunk(t,b):return struct.pack('>I',len(b))+t+b+struct.pack('>I',zlib.crc32(t+b)&0xffffffff)
png=b'\\x89PNG\\r\\n\\x1a\\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',2,2,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b'\\x00'+b'\\xff\\x00\\x00'*2+b'\\x00'+b'\\x00\\xff\\x00'*2))+chunk(b'IEND',b'')
with zipfile.ZipFile(os.path.join(p,'BD test.cbz'),'w') as z:z.writestr('001.png',png);z.writestr('002.png',png)
with zipfile.ZipFile(os.path.join(p,'Récit.epub'),'w') as z:
 z.writestr('mimetype','application/epub+zip',compress_type=zipfile.ZIP_STORED)
 z.writestr('META-INF/container.xml','<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
 z.writestr('content.opf','<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Récit de test</dc:title><dc:language>fr</dc:language><dc:identifier id="id">test-1</dc:identifier><meta property="dcterms:modified">2026-12-29T00:00:00Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="chapter"/></spine></package>')
 z.writestr('nav.xhtml','<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Sommaire</title></head><body><nav epub:type="toc"><ol><li><a href="chapter.xhtml">Chapitre</a></li></ol></nav></body></html>');z.writestr('chapter.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapitre</title></head><body><p>Un carnet de test original.</p></body></html>')
`;
(async()=>{const p=spawnSync('python3',['-c',code,books]);if(p.status!==0)throw Error(String(p.stderr));const port=34000+process.pid%1000;s=createServer({host:'127.0.0.1',port,dataDir:path.join(d,'state'),mediaRoots:[m],webDir:path.resolve(__dirname,'../../web'),voisins:false});await s.start();const base='http://127.0.0.1:'+port,lib=await(await fetch(base+'/api/library')).json(),b=lib.items.filter(x=>x.kind==='book');ck(b.length===3,'trois livres indexés hors ligne');for(const [ext,filename,mime] of [['pdf','Cahier.pdf','application/pdf'],['cbz','BD test.cbz','application/vnd.comicbook+zip'],['epub','Récit.epub','application/epub+zip']]){const it=b.find(x=>x.ext===ext),f=path.join(books,filename),orig=fs.readFileSync(f);ck(!!it&&it.size===orig.length,ext+' taille et type');fs.chmodSync(f,0o444);const url=base+'/media/'+it.id,r=await fetch(url);ck(r.ok&&r.headers.get('content-type').includes(mime)&&Buffer.from(await r.arrayBuffer()).equals(orig),ext+' servi octets exacts lecture seule');const h=await fetch(url,{headers:{range:'bytes=0-9'}});ck(h.status===206&&Buffer.from(await h.arrayBuffer()).equals(orig.subarray(0,10)),ext+' lecture partielle');} })().catch(e=>{console.error(e);ko++}).finally(async()=>{if(s)await s.stop();fs.rmSync(d,{recursive:true,force:true});console.log(`${ok} OK, ${ko} échec(s) (index et HTTP, rendu de page non testé)`);process.exit(ko?1:0)});

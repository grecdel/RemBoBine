const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
for(const file of (process.argv.length>2?process.argv.slice(2):["web/index.html"])){
 const html=fs.readFileSync(file,'utf8');
 for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi))if(m[1].includes('scanFiles(e.target.files)'))new vm.Script(m[1]);
 const start=html.indexOf('  for (const input of [$("files"), $("selectionLocale")])');
 assert(start>=0);
 const handlers={},state={items:['initial']};let clicks=0,errors=0;
 vm.runInNewContext(html.slice(start,html.indexOf('\n  });',start)+6),{$:id=>({click(){assert.equal(id,'selectionLocale');clicks++},addEventListener(k,f){handlers[id]=f}}),state,music:{},vit:{},toast(){errors++},scanFiles(x){if(x[0]=='erreur')throw Error();return x},render(){},window:{scrollTo(){}},setTimeout(){}});
 const button=html.split('\n').find(l=>l.includes('if (b.id === "choisirFichiers")'));
 vm.runInNewContext('(function(){'+button+'})()', {b:{id:'choisirFichiers'},$:id=>({click(){assert.equal(id,'selectionLocale');clicks++}})});
 assert.equal(clicks,1);
 for(const id of ['selectionLocale','files']){
  const before=state.items;
  for(const files of [[],['erreur']]){handlers[id]({target:{files}});assert.equal(state.items,before)}
  const target={files:['film.mp4','son.ogg'],value:'choix'};handlers[id]({target});assert.equal(state.items,target.files);assert.equal(target.value,'');
 }
 assert.equal(errors,2);console.log(file,'sélection, annulation et exceptions OK');
}

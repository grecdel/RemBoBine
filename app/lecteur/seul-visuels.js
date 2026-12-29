/* Lecteur direct visuel : géométrie locale bornée, sans dépendance ni animation permanente. */
(function(root){
  "use strict";
  const LIMIT=100000, MAX=16*1024*1024;
  function stl(buffer){
    if(buffer.byteLength<15||buffer.byteLength>MAX)throw Error("STL trop volumineux ou invalide (16 Mio maximum).");
    const dv=new DataView(buffer);let pos;
    if(buffer.byteLength>=84 && 84+dv.getUint32(80,true)*50===buffer.byteLength){
      const n=dv.getUint32(80,true);if(!n||n>LIMIT)throw Error("STL : 100 000 triangles maximum.");pos=new Float32Array(n*9);
      for(let i=0;i<n;i++)for(let j=0;j<9;j++)pos[i*9+j]=dv.getFloat32(84+50*i+12+4*j,true);
    }else{
      const t=new TextDecoder().decode(buffer);if(!/^\s*solid(?:\s|$)/i.test(t)||!(/endsolid\b/i.test(t)))throw Error("STL non reconnu.");
      const re=/\bvertex\s+([^\s]+)\s+([^\s]+)\s+([^\s]+)/gi;let m,a=[];
      while((m=re.exec(t))){if(a.length+3>LIMIT*9)throw Error("STL : 100 000 triangles maximum.");a.push(+m[1],+m[2],+m[3]);}
      if(!a.length||a.length%9)throw Error("STL incomplet.");pos=Float32Array.from(a);
    }
    let lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=0;i<pos.length;i++){const v=pos[i],k=i%3;if(!Number.isFinite(v))throw Error("Coordonnées STL invalides.");lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v);}
    const size=hi.map((v,k)=>v-lo[k]),scale=2/Math.max(...size);if(!Number.isFinite(scale))throw Error("STL sans volume visible.");
    for(let i=0;i<pos.length;i++){const k=i%3;pos[i]=(pos[i]-(lo[k]+size[k]/2))*scale;}
    const normals=new Float32Array(pos.length);let useful=0;
    for(let i=0;i<pos.length;i+=9){const ax=pos[i+3]-pos[i],ay=pos[i+4]-pos[i+1],az=pos[i+5]-pos[i+2],bx=pos[i+6]-pos[i],by=pos[i+7]-pos[i+1],bz=pos[i+8]-pos[i+2],x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx,n=Math.hypot(x,y,z);if(n>0)useful++;for(let j=0;j<9;j+=3){normals[i+j]=x/(n||1);normals[i+j+1]=y/(n||1);normals[i+j+2]=z/(n||1);}}
    if(!useful)throw Error("STL sans triangle visible.");return {pos,normals,size,triangles:pos.length/9};
  }
  function imageHeader(a){
    const d=new DataView(a.buffer,a.byteOffset,a.byteLength);let w=0,h=0,type="";
    if(a.length>=24&&[137,80,78,71,13,10,26,10].every((v,k)=>a[k]===v)&&String.fromCharCode(...a.slice(12,16))==="IHDR"){w=d.getUint32(16);h=d.getUint32(20);type="png";let p=8,found=false;while(p+8<=a.length){const n=d.getUint32(p),k=String.fromCharCode(...a.slice(p+4,p+8));if(k==="acTL")throw Error("PNG animé non accepté dans ce lecteur direct.");if(k==="IDAT"){found=true;break;}if(n>a.length-p-12)break;p+=n+12;}if(!found)throw Error("En-tête PNG incomplet ou trop grand.");}
    else if(a[0]===255&&a[1]===216){let p=2;while(p+3<a.length){if(a[p++]!==255)break;while(a[p]===255)p++;const b=a[p++];if(b===217||b===218)break;const l=d.getUint16(p);if(l<2||p+l>a.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(b)&&l>=7){h=d.getUint16(p+3);w=d.getUint16(p+5);type="jpeg";break;}p+=l;}}
    else if(a.length>=30&&String.fromCharCode(...a.slice(0,4))==="RIFF"&&String.fromCharCode(...a.slice(8,12))==="WEBP"){
      const k=String.fromCharCode(...a.slice(12,16));if(k==="VP8X"&&!(a[20]&2)){w=1+a[24]+256*a[25]+65536*a[26];h=1+a[27]+256*a[28]+65536*a[29];type="webp";}
      else if(k==="VP8 "&&a[23]===157&&a[24]===1&&a[25]===42){w=d.getUint16(26,true)&16383;h=d.getUint16(28,true)&16383;type="webp";}
      else if(k==="VP8L"&&a[20]===47){const b=d.getUint32(21,true);w=1+(b&16383);h=1+((b>>>14)&16383);type="webp";}
    }
    if(!w||!h||w*h>16000000||w>8192||h>8192)throw Error("Image invalide, animée ou trop grande (16 mégapixels maximum).");return {w,h,type};
  }
  function view(canvas,m){
    const gl=canvas.getContext("webgl",{antialias:true});if(!gl)throw Error("Le rendu WebGL n'est pas disponible sur cet appareil.");
    const shader=(type,source)=>{let s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error("Rendu 3D indisponible.");return s;};
    const p=gl.createProgram();gl.attachShader(p,shader(gl.VERTEX_SHADER,"attribute vec3 p,n; uniform vec2 angle, ratio; uniform float zoom; varying float light; vec3 rot(vec3 q){float a=angle.x,b=angle.y; q=vec3(cos(a)*q.x+sin(a)*q.z,q.y,-sin(a)*q.x+cos(a)*q.z);return vec3(q.x,cos(b)*q.y-sin(b)*q.z,sin(b)*q.y+cos(b)*q.z);} void main(){vec3 v=rot(p); gl_Position=vec4(v.xy*ratio*zoom*.57,v.z*.35,1.);light=.28+.72*abs(dot(normalize(rot(n)),normalize(vec3(.4,.8,1.))));}"));gl.attachShader(p,shader(gl.FRAGMENT_SHADER,"precision mediump float;varying float light;void main(){gl_FragColor=vec4(vec3(.72,.76,.82)*light,1.);}"));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error("Rendu 3D indisponible.");gl.useProgram(p);
    const buffers=[];for(const [name,data] of [["p",m.pos],["n",m.normals]]){const b=gl.createBuffer();buffers.push(b);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);const i=gl.getAttribLocation(p,name);gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,0,0);}
    let a=.55,b=-.35,z=1;gl.enable(gl.DEPTH_TEST);gl.clearColor(.03,.035,.05,1);
    function draw(){const d=Math.min(devicePixelRatio||1,2),w=Math.max(1,Math.min(1920,Math.round(canvas.clientWidth*d))),h=Math.max(1,Math.min(1920,Math.round(canvas.clientHeight*d)));if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniform2f(gl.getUniformLocation(p,"angle"),a,b);gl.uniform2f(gl.getUniformLocation(p,"ratio"),Math.min(1,h/w),Math.min(1,w/h));gl.uniform1f(gl.getUniformLocation(p,"zoom"),z);gl.drawArrays(gl.TRIANGLES,0,m.pos.length/3);}
    const obs=new ResizeObserver(draw);obs.observe(canvas);let xy;
    canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);xy=[e.clientX,e.clientY];};canvas.onpointerup=canvas.onpointercancel=()=>{xy=null;};canvas.onpointermove=e=>{if(xy){turn((e.clientX-xy[0])*.012,(e.clientY-xy[1])*.012);xy=[e.clientX,e.clientY];}};canvas.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?1.12:.9);};
    function turn(x,y){a+=x;b+=y;draw();}function zoom(f){z=Math.max(.35,Math.min(4,z*f));draw();}function reset(){a=.55;b=-.35;z=1;draw();}draw();return {turn,zoom,reset,close:()=>{obs.disconnect();for(const buf of buffers)gl.deleteBuffer(buf);gl.deleteProgram(p);}};
  }
  const api={stl,imageHeader,view,MAX,LIMIT};if(typeof module!=="undefined")module.exports=api;else root.RbbVisuels=api;
})(globalThis);

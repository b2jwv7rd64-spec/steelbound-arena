import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const $=s=>document.querySelector(s), clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const isMobile=/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)||matchMedia('(pointer:coarse)').matches;
if(isMobile){$('#mobile').style.display='flex';$('#loader').style.display='none'}

const state={playing:false,paused:false,health:100,armor:50,dead:false,kills:0,deaths:0,headshots:0,shots:0,hits:0,scoreBot:0,time:300,difficulty:'normal',quality:'medium',sens:1,weapon:0,invincible:0};
const weapons=[
 {name:'AR-21 RIFLE',mag:30,reserve:120,damage:22,fire:60/700,spread:1.8,ads:.4,semi:false,pellets:1,range:220,reload:1.8},
 {name:'M8 SHOTGUN',mag:8,reserve:32,damage:9,fire:1.3,spread:7,ads:2.8,semi:true,pellets:8,range:38,reload:2.2},
 {name:'P-9 SIDEARM',mag:15,reserve:75,damage:18,fire:.2,spread:2.2,ads:.7,semi:true,pellets:1,range:180,reload:1.45}
];
let ammo=[[],[],[]]; ammo.forEach((a,i)=>{a[0]=weapons[i].mag;a[1]=weapons[i].reserve});

let scene,camera,renderer,composer,ssao,bloom,world={},bots=[],colliders=[],bullets=[],impacts=[],last=performance.now(),time=0,mouseX=0,mouseY=0,yaw=0,pitch=0,ads=false,fireHeld=false,curFire=0,reloadTimer=0,nextBotSpawn=0,lastShotAt=-99,lastDamage=0,gameTimerId;
let audioCtx;
function initAudio(){if(!audioCtx)audioCtx=new (window.AudioContext||window.webkitAudioContext)()}
function tone(freq,duration,volume,type='sine',slide=0){if(!audioCtx)return;const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type=type;o.frequency.setValueAtTime(freq,audioCtx.currentTime);if(slide)o.frequency.exponentialRampToValueAtTime(Math.max(20,freq+slide),audioCtx.currentTime+duration);g.gain.setValueAtTime(volume,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+duration);o.connect(g).connect(audioCtx.destination);o.start();o.stop(audioCtx.currentTime+duration)}
function shotSound(){initAudio();tone(90,.07,.12,'sawtooth',-45)}
function hitSound(head=false){initAudio();tone(head?1400:700,.055,head?.09:.055,'square',-180)}

function setLoad(v,t){$('#loadbar i').style.width=v+'%';$('#loadtext').textContent=t}
function canvasTexture(base,kind='concrete',size=256){
 const c=document.createElement('canvas');c.width=c.height=size;const g=c.getContext('2d');
 g.fillStyle=base;g.fillRect(0,0,size,size);
 for(let i=0;i<size*18;i++){const x=Math.random()*size,y=Math.random()*size,r=Math.random()*3+0.5,a=Math.random()*.14;g.fillStyle=kind==='rust'?'rgba(70,28,12,'+a+')':'rgba(20,28,30,'+a+')';g.fillRect(x,y,r,r)}
 if(kind==='concrete'||kind==='stone'||kind==='wood'||kind==='container'||kind==='floor'){
  g.globalAlpha=.25;g.strokeStyle='#cbd2cd';g.lineWidth=1;
  for(let i=0;i<12;i++){let x=Math.random()*size,y=Math.random()*size;g.beginPath();g.moveTo(x,y);for(let k=0;k<5;k++){x+=Math.random()*20-10;y+=Math.random()*20-10;g.lineTo(x,y)}g.stroke()}
  g.globalAlpha=1
 }
 if(kind==='wood'){g.strokeStyle='#302218';for(let y=0;y<size;y+=32){g.fillStyle='#2a1d14';g.fillRect(0,y,size,2)}}
 if(kind==='rust'){for(let i=0;i<28;i++){g.fillStyle=`rgba(${80+Math.random()*50},${30+Math.random()*25},12,.8)`;g.beginPath();g.arc(Math.random()*size,Math.random()*size,5+Math.random()*18,0,7);g.fill()}}
 if(kind==='container'){g.fillStyle='#c0a94e55';for(let i=0;i<22;i++)g.fillRect(Math.random()*size,Math.random()*size,Math.random()*20+3,2)}
 const tex=new THREE.CanvasTexture(c);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(2,2);tex.anisotropy=8;tex.generateMipmaps=true;tex.colorSpace=THREE.SRGBColorSpace;
 const h=document.createElement('canvas');h.width=h.height=size;const hg=h.getContext('2d'),data=hg.createImageData(size,size),img=new Uint8ClampedArray(size*size);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){let v=115+(Math.sin(x*.12)+Math.sin(y*.17)+Math.random()*2)*12;data.data[(y*size+x)*4]=data.data[(y*size+x)*4+1]=data.data[(y*size+x)*4+2]=v;data.data[(y*size+x)*4+3]=255}
 hg.putImageData(data,0,0);
 const gray=hg.getImageData(0,0,size,size).data,norm=document.createElement('canvas');norm.width=norm.height=size;const ng=norm.getContext('2d'),nd=ng.createImageData(size,size);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=(y*size+x)*4,l=gray[((y*size+Math.max(0,x-1))*4)],r=gray[((y*size+Math.min(size-1,x+1))*4)],u=gray[((Math.max(0,y-1)*size+x)*4)],d=gray[((Math.min(size-1,y+1)*size+x)*4)],dx=(l-r)/255,dy=(u-d)/255;let len=Math.sqrt(dx*dx+dy*dy+1);nd.data[i]=(dx/len*.5+.5)*255;nd.data[i+1]=(dy/len*.5+.5)*255;nd.data[i+2]=.5/len*255+.5*255;nd.data[i+3]=255}
 ng.putImageData(nd,0,0);const nm=new THREE.CanvasTexture(norm);nm.wrapS=nm.wrapT=THREE.RepeatWrapping;nm.repeat.copy(tex.repeat);nm.anisotropy=8;
 return {map:tex,normalMap:nm,roughness:kind==='glass'?.08:kind==='metal'||kind==='rust'||kind==='container'||kind==='steel'?.32:.78,metalness:kind==='metal'||kind==='rust'||kind==='container'||kind==='steel'?.82:0.05};
}

function mat(name){const defs={
 concrete:canvasTexture('#767b78','concrete'),rust:canvasTexture('#744128','rust'),container:canvasTexture('#4f6f72','container'),wood:canvasTexture('#75532f','wood'),stone:canvasTexture('#6f7467','stone'),steel:canvasTexture('#6b7477','steel'),floor:canvasTexture('#77776c','floor'),glass:canvasTexture('#99b5bf','glass'),grid:canvasTexture('#242a2d','steel')
};const d=defs[name]||defs.concrete; if(name==='glass')return new THREE.MeshPhysicalMaterial({color:'#a6d0da',map:d.map,normalMap:d.normalMap,transparent:true,opacity:.38,roughness:.12,metalness:.15,side:THREE.DoubleSide});
 if(name==='grid')return new THREE.MeshStandardMaterial({color:'#637078',map:d.map,normalMap:d.normalMap,alphaMap:d.map,transparent:true,roughness:.35,metalness:.75,side:THREE.DoubleSide});
 if(name==='panel')return new THREE.MeshStandardMaterial({color:'#79cbd8',map:d.map,emissive:'#1d7f91',emissiveIntensity:2.2,roughness:.25,metalness:.35});
 return new THREE.MeshStandardMaterial({color:0xffffff,map:d.map,normalMap:d.normalMap,roughness:d.roughness,metalness:d.metalness});}

function box(name,x,y,z,w,h,d,matName='concrete',rx=0,ry=0,rz=0){
 const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(matName));m.position.set(x,y,z);m.rotation.set(rx,ry,rz);m.castShadow=m.receiveShadow=true;scene.add(m);
 if(name==='core'||name==='coretop'){}else colliders.push({name,x:x-w/2,z:z-d/2,X:x+w/2,Z:z+d/2,y0:y-h/2,y1:y+h/2});return m}
function cylinder(x,y,z,r,h,matName='steel'){
 const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,12),mat(matName));m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;scene.add(m);return m}

function groundHeight(x,z){
 // central raised high point and container/platform levels
 let y=0;
 if(x>-24&&x<24&&z>-18&&z<18)y=Math.max(y,3);
 if(x>-50&&x<-27&&z>-8&&z<8)y=Math.max(y,6);
 if(x>27&&x<50&&z>-8&&z<8)y=Math.max(y,6);
 return y
}
function slopeHeight(x,z,x0,x1,zLevel){
 if(x>=x0&&x<=x1)return zLevel*((x-x0)/(x1-x0));
 return -1
}

function addRamp(x,z,side='x',length=8,width=6,h=3){
 const geo=new THREE.BoxGeometry(side==='x'?length:width,side==='x'?.35:.35,side==='x'?width:length);
 const m=new THREE.Mesh(geo,mat('concrete'));m.position.set(x,z,h/2);m.rotation.z=side==='x'?-Math.atan(h/length):0;m.rotation.x=side==='z'?Math.atan(h/length):0;m.castShadow=m.receiveShadow=true;scene.add(m)
}

function createGunModels(){
 const models=[];
 const metal=mat('steel'), rust=mat('rust'), wood=mat('wood'), panel=mat('panel');
 for(let i=0;i<3;i++){
  const g=new THREE.Group();
  g.position.set(.46,-.48,-.82);
  if(i===0){
   const body=new THREE.Mesh(new THREE.BoxGeometry(.22,.18,.78),metal);body.position.set(0,.03,.08);body.castShadow=true;g.add(body);
   const rail=new THREE.Mesh(new THREE.BoxGeometry(.15,.035,.58),rust);rail.position.set(0,.145,-.02);g.add(rail);
   const barrel=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,.62,10),metal);barrel.rotation.x=Math.PI/2;barrel.position.set(0,.04,-.58);g.add(barrel);
   const sight=new THREE.Mesh(new THREE.BoxGeometry(.08,.09,.05),mat('container'));sight.position.set(0,.22,-.28);g.add(sight);
   const stock=new THREE.Mesh(new THREE.BoxGeometry(.20,.17,.32),wood);stock.position.set(0,-.02,.48);g.add(stock);
   const grip=new THREE.Mesh(new THREE.BoxGeometry(.10,.24,.12),rust);grip.position.set(0,-.18,.30);grip.rotation.x=-.18;g.add(grip);
  }else if(i===1){
   const body=new THREE.Mesh(new THREE.BoxGeometry(.28,.19,.86),rust);body.position.set(0,.02,.05);g.add(body);
   const barrel=new THREE.Mesh(new THREE.CylinderGeometry(.055,.055,.78,12),metal);barrel.rotation.x=Math.PI/2;barrel.position.set(0,.05,-.55);g.add(barrel);
   const pump=new THREE.Mesh(new THREE.BoxGeometry(.24,.10,.28),wood);pump.position.set(0,-.08,-.45);g.add(pump);
   const stock=new THREE.Mesh(new THREE.BoxGeometry(.24,.20,.42),wood);stock.position.set(0,-.02,.52);g.add(stock);
  }else{
   const slide=new THREE.Mesh(new THREE.BoxGeometry(.18,.14,.48),metal);slide.position.set(0,.06,-.12);g.add(slide);
   const grip=new THREE.Mesh(new THREE.BoxGeometry(.16,.28,.18),rust);grip.position.set(0,-.16,.08);grip.rotation.x=-.12;g.add(grip);
   const barrel=new THREE.Mesh(new THREE.CylinderGeometry(.025,.025,.16,10),metal);barrel.rotation.x=Math.PI/2;barrel.position.set(0,.06,-.43);g.add(barrel);
  }
  // procedural glove and forearm add silhouette/depth
  const glove=new THREE.Mesh(new THREE.SphereGeometry(.13,10,8),mat('container'));glove.position.set(-.28,-.22,.20);glove.scale.set(1,.8,1.4);g.add(glove);
  const sleeve=new THREE.Mesh(new THREE.CapsuleGeometry(.10,.38,4,8),mat('container'));sleeve.position.set(-.38,-.38,.42);sleeve.rotation.z=.7;sleeve.rotation.x=.25;g.add(sleeve);
  g.visible=i===0;camera.add(g);models.push(g);
 }
 return models
}

function buildMap(){
 scene.background=new THREE.Color('#9bc1d2');scene.fog=new THREE.FogExp2('#9cb2b8',.0028);
 const sky=new THREE.Mesh(new THREE.SphereGeometry(140,24,12),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{top:{value:new THREE.Color('#77abd0')},bottom:{value:new THREE.Color('#d7e8df')},sun:{value:new THREE.Vector3(-.55,.75,-.35)}},vertexShader:'varying vec3 vWorld;void main(){vWorld=normalize((modelMatrix*vec4(position,1.0)).xyz);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:'varying vec3 vWorld;uniform vec3 top;uniform vec3 bottom;uniform vec3 sun;void main(){float h=clamp(vWorld.y*.5+.5,0.0,1.0);float glow=max(dot(normalize(vWorld),normalize(sun)),0.0);vec3 c=mix(bottom,top,h);c+=pow(glow,220.0)*vec3(1.0,.72,.32)*4.0;c+=pow(glow,18.0)*vec3(.45,.35,.18);gl_FragColor=vec4(c,1.0);}'}));scene.add(sky);
 const ground=new THREE.Mesh(new THREE.PlaneGeometry(120,120),mat('floor'));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
 // Outer walls
 box('outer',0,2,-60,120,4,1,'concrete');box('outer',0,2,60,120,4,1,'concrete');box('outer',-60,2,0,1,4,120,'concrete');box('outer',60,2,0,1,4,120,'concrete');
 // Three lanes: left industrial, center core, right bridge
 box('leftwall',-36,1.5,-25,18,3,1,'concrete');box('leftwall',-36,1.5,25,18,3,1,'concrete');
 box('rightwall',36,1.5,-25,18,3,1,'concrete');box('rightwall',36,1.5,25,18,3,1,'concrete');
 // central core + 3m platform
 box('core',0,1.5,0,48,3,36,'concrete');box('coretop',0,3.12,0,48,.25,36,'concrete');
 // ramps to central platform
 addRamp(-24,-12,'x',8,6,3);addRamp(24,12,'x',8,6,3);addRamp(0,-18,'z',8,6,3);addRamp(0,18,'z',8,6,3);
 // container high point +3m
 box('container',-9,4.5,-8,12,3,6,'container');box('container',9,4.5,8,12,3,6,'rust');
 // bridge towers and 6m bridge
 box('towerL',-38,3,-8,10,6,10,'steel');box('towerR',38,3,8,10,6,10,'steel');
 box('bridge',0,6.12,0,64,.25,5,'steel');
 box('rail',0,6.8,-2.5,64,.8,.18,'grid');box('rail',0,6.8,2.5,64,.8,.18,'grid');
 // access ramps to bridge (under 35 degrees)
 addRamp(-50,0,'x',12,5,6);addRamp(50,0,'x',12,5,6);
 // shelters / cover rhythm
 const cover=[[-20,-28],[-20,-20],[20,-28],[20,20],[-48,-32],[-48,32],[48,-32],[48,32],[-14,24],[14,-24]];
 cover.forEach((p,i)=>{box('cover',p[0],.55,p[1],i%2?5:4,1.1,1.2,i%3?'rust':'concrete')});
 // barrels and crate props
 for(let i=0;i<18;i++){let a=i*.9,r=18+(i%5)*6,x=Math.sin(a)*r,z=Math.cos(a)*r;cylinder(x,.65,z,.55,1.3,i%3?'rust':'steel')}
 // glass facades
 box('glass',-52,2,-18,1,4,12,'glass');box('glass',52,2,18,1,4,12,'glass');
 // emissive panels
 for(let i=0;i<8;i++)box('panel',-48+i*14,3.1,-48,5,.12,.8,'panel',0,0,0);
 // 8 spawn points
 world.spawns=[[-50,-50],[50,-50],[-50,50],[50,50],[-30,-42],[30,42],[-42,30],[42,-30]];
}

function initThree(){
 try{
  renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
 }catch(e){showWebGLError();return false}
 if(!renderer){showWebGLError();return false}
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setSize(innerWidth,innerHeight);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;renderer.outputColorSpace=THREE.SRGBColorSpace;
 $('#app').appendChild(renderer.domElement);
 scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(74,innerWidth/innerHeight,.05,300);
 scene.add(camera);
 const hemi=new THREE.HemisphereLight('#bfe3ff','#5b4b38',1.15);scene.add(hemi);
 const sun=new THREE.DirectionalLight('#fff1cf',3.2);sun.position.set(-38,58,-25);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-70;sun.shadow.camera.right=70;sun.shadow.camera.top=70;sun.shadow.camera.bottom=-70;sun.shadow.camera.near=1;sun.shadow.camera.far=150;sun.shadow.bias=-.00018;sun.shadow.normalBias=.025;scene.add(sun);
 const p1=new THREE.PointLight('#ff9b62',18,32);p1.position.set(-36,5,-32);scene.add(p1);const p2=new THREE.PointLight('#78baff',15,28);p2.position.set(38,7,28);scene.add(p2);const p3=new THREE.PointLight('#ffd6a0',12,24);p3.position.set(0,7,0);scene.add(p3);
 buildMap();
 world.guns=createGunModels();
 composer=new EffectComposer(renderer);composer.addPass(new RenderPass(scene,camera));ssao=new SSAOPass(scene,camera,innerWidth,innerHeight);ssao.kernelRadius=12;composer.addPass(ssao);bloom=new UnrealBloomPass(new THREE.Vector2(innerWidth,innerHeight),.28,.35,.82);composer.addPass(bloom);
 setQuality(state.quality);
 playerReset(world.spawns[0],true);return true
}
function showWebGLError(){const e=$('#webglError');e.style.display='flex';e.innerHTML='<div class="panel"><h2>无法启动 WebGL 2</h2><p>请启用硬件加速或换用支持 WebGL 2 的桌面浏览器。</p></div>';$('#loader').style.display='none'}

function setQuality(q){
 state.quality=q;
 let scale=q==='low'?Math.min(innerWidth,1280)/innerWidth:q==='medium'?.85:1;
 renderer.setPixelRatio(q==='low'?Math.min(devicePixelRatio,.75):q==='medium'?Math.min(devicePixelRatio,1):Math.min(devicePixelRatio,1.5));
 if(ssao){ssao.enabled=q!=='low';bloom.enabled=q!=='low'}
 if(composer)composer.setSize(innerWidth,innerHeight)
}
window.addQuality=setQuality;

const keys={};
addEventListener('keydown',e=>{keys[e.code]=true;if(e.code.startsWith('Digit'))switchWeapon(+e.code.slice(5)-1);if(e.code==='KeyR')reload();if(e.code==='Space'&&player.grounded)player.vy=6.6});
addEventListener('keyup',e=>{keys[e.code]=false});
addEventListener('mousedown',e=>{if(e.button===0)fireHeld=true;if(e.button===2)ads=true});
addEventListener('mouseup',e=>{if(e.button===0)fireHeld=false;if(e.button===2)ads=false});
addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('mousemove',e=>{if(document.pointerLockElement===renderer?.domElement){yaw-=e.movementX*.0022*state.sens;pitch-=e.movementY*.0022*state.sens;pitch=clamp(pitch,-Math.PI/2+.02,Math.PI/2-.02)}});
document.addEventListener('pointerlockchange',()=>{if(state.playing&&!document.pointerLockElement){state.paused=true;$('#pause').style.display='flex'}});
$('#resume').onclick=()=>{state.paused=false;$('#pause').style.display='none';renderer.domElement.requestPointerLock()};
$('#start').onclick=startGame;$('#again').onclick=startGame;$('#difficulty').onchange=e=>state.difficulty=e.target.value;$('#quality').onchange=e=>setQuality(e.target.value);$('#sense').oninput=e=>{$('#senseVal').textContent=Number(e.target.value).toFixed(1);state.sens=+e.target.value};

let player={pos:new THREE.Vector3(),vel:new THREE.Vector3(),vy:0,grounded:true,height:1.7,radius:.35};
function playerReset(pos,first=false){player.pos.set(pos[0],1.8,pos[1]);player.vy=0;player.grounded=true;camera.position.copy(player.pos);yaw=Math.atan2(-player.pos.x,-player.pos.z);pitch=0;if(!first){state.health=100;state.armor=50;state.dead=false;state.invincible=2}}
function switchWeapon(i){if(i<0||i>2)return;state.weapon=i;curFire=0;$('#weaponName').textContent=weapons[i].name;if(world.guns)world.guns.forEach((g,n)=>g.visible=n===i)}
function reload(){let w=weapons[state.weapon],a=ammo[state.weapon];if(reloadTimer||a[0]>=w.mag||a[1]<=0)return;reloadTimer=w.reload}
function finishReload(){let w=weapons[state.weapon],a=ammo[state.weapon],n=Math.min(w.mag-a[0],a[1]);a[0]+=n;a[1]-=n;reloadTimer=0;updateHUD()}
function updateHUD(){const a=ammo[state.weapon];$('#mag').textContent=a[0];$('#reserve').textContent=a[1];$('#health i').style.width=state.health+'%';$('#armor i').style.width=state.armor/50*100+'%';$('#healthText').textContent='HEALTH '+Math.ceil(state.health);$('#armorText').textContent='ARMOR '+Math.ceil(state.armor);$('#score').innerHTML=state.kills+' <span style="color:#6ec9ea">—</span> '+state.scoreBot+'　'+formatTime(state.time);$('#kills').textContent=state.kills?'连杀  '+state.kills:' ';$('#crosshair').style.width=(ads?16:32+(player.spread||0)*8)+'px';$('#crosshair').style.height=$('#crosshair').style.width}
function formatTime(s){let m=Math.floor(s/60),sec=Math.floor(s%60);return String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0')}

function createBot(i){
 let sp=world.spawns[(i+4)%world.spawns.length],color=i%2?'#b44d45':'#4f8ba5';
 const group=new THREE.Group();const body=new THREE.Mesh(new THREE.CapsuleGeometry(.38,1.05,4,8),new THREE.MeshStandardMaterial({color,roughness:.55,metalness:.12}));body.position.y=1.05;body.castShadow=true;group.add(body);
 const vest=new THREE.Mesh(new THREE.BoxGeometry(.82,.62,.42),mat('container'));vest.position.set(0,1.12,0);vest.castShadow=true;group.add(vest);
 for(let side of [-1,1]){
  const pad=new THREE.Mesh(new THREE.BoxGeometry(.18,.42,.48),mat('steel'));pad.position.set(side*.48,1.18,.02);pad.castShadow=true;group.add(pad);
  const arm=new THREE.Mesh(new THREE.CapsuleGeometry(.11,.58,4,8),mat('container'));arm.position.set(side*.56,.98,.12);arm.rotation.z=side*.18;arm.castShadow=true;group.add(arm);
  const leg=new THREE.Mesh(new THREE.CapsuleGeometry(.14,.62,4,8),mat('rust'));leg.position.set(side*.20,.45,0);leg.castShadow=true;group.add(leg)
 }
 const head=new THREE.Mesh(new THREE.SphereGeometry(.35,12,8),new THREE.MeshStandardMaterial({color:'#4f5658',roughness:.5}));head.position.y=1.75;head.castShadow=true;group.add(head);
 const helmet=new THREE.Mesh(new THREE.SphereGeometry(.39,12,6,0,Math.PI*2,0,Math.PI*.58),mat('steel'));helmet.position.y=1.82;helmet.castShadow=true;group.add(helmet);
 const visor=new THREE.Mesh(new THREE.BoxGeometry(.62,.11,.12),new THREE.MeshPhysicalMaterial({color:'#8db3ba',roughness:.12,metalness:.35,transparent:true,opacity:.72}));visor.position.set(0,1.78,.31);group.add(visor);
 const gun=new THREE.Mesh(new THREE.BoxGeometry(.12,.12,.85),mat('steel'));gun.position.set(.25,1.15,.45);gun.castShadow=true;group.add(gun);scene.add(group);
 group.position.set(sp[0],0,sp[1]);bots.push({group,health:100,alive:true,respawn:0,yaw:0,wp:i%10,lastSeen:0,stuck:0,lastPos:group.position.clone(),speed:.75+Math.random()*.2,reaction:state.difficulty==='easy'?600:state.difficulty==='hard'?200:380,error:state.difficulty==='easy'?4:state.difficulty==='hard'?0.8:2,fireTimer:Math.random()});
}
function playerResetBot(bot){bot.health=100;bot.alive=true;let sp=world.spawns[Math.floor(Math.random()*world.spawns.length)];bot.group.position.set(sp[0],0,sp[1]);bot.group.visible=true}

function rayPoint(dir,origin){
 const ray=new THREE.Raycaster(origin,dir,0,220);ray.far=220;
 const objs=[];
 scene.traverse(o=>{
  if(!o.isMesh||o===camera||o===world.hitDummy||!o.visible)return;
  if(bots.some(b=>b.group===o||b.group.getObjectById(o.id)))return;
  objs.push(o)
 });
 const hits=ray.intersectObjects(objs,false);return hits[0]||null
}
function shootBot(bot){
 const origin=bot.group.position.clone().add(new THREE.Vector3(0,1.35,0));const target=player.pos.clone().add(new THREE.Vector3((Math.random()-.5)*bot.error*.04,1.1,(Math.random()-.5)*bot.error*.04));
 const dir=target.clone().sub(origin).normalize();const hit=rayPoint(dir,origin);
 if(hit&&hit.point.distanceTo(origin)<origin.distanceTo(player.pos)+1&&hit.object?.userData.bot!==false){
  let d=state.difficulty==='easy'?9:state.difficulty==='hard'?14:12;damagePlayer(d,bot)
 }
 muzzle(origin,dir,.35)
}

function damagePlayer(d,bot){
 if(state.invincible>0||state.dead)return;let armor=clamp(state.armor-d*.5,0,50);let armorUsed=state.armor-arm;
 state.armor=armor;state.health-=d*(armorUsed>0?.5:1);lastDamage=time;$('#damageDir').style.opacity=1;setTimeout(()=>$('#damageDir').style.opacity=0,220);if(state.health<=0)killPlayer(bot)
}
function killPlayer(bot){state.dead=true;state.deaths++;state.scoreBot++;bot.kill=true;$('#endTitle')?.text?null:null;showFeed('PLAYER  被 '+(bot?.name||'Viper')+' 击杀');setTimeout(()=>{let sp=world.spawns[Math.floor(Math.random()*world.spawns.length)];playerReset(sp,false);ammo=ammo.map((a,i)=>[weapons[i].mag,a[1]])},3000)}
function showFeed(t){const d=document.createElement('div');d.className='feedline';d.textContent=t;$('#feed').append(d);setTimeout(()=>d.remove(),3500)}

function muzzle(origin,dir,power=.5){
 const geo=new THREE.SphereGeometry(.04,6,4),m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:'#ffd28a'}));m.position.copy(origin).add(dir*.5);scene.add(m);setTimeout(()=>scene.remove(m),45);
 const light=new THREE.PointLight('#ffbe72',power*8,4);light.position.copy(m.position);scene.add(light);setTimeout(()=>scene.remove(light),40)
}
function hitEffect(p,n,head=false){for(let i=0;i<impacts.length;i++)if(!impacts[i].used){impacts[i].used=true;impacts[i].mesh.position.copy(p).add(n*.015);impacts[i].mesh.lookAt(p.clone().add(n));impacts[i].life=12;return} if(impacts.length<64){const mesh=new THREE.Mesh(new THREE.CircleGeometry(.035,10),new THREE.MeshBasicMaterial({color:'#17191a',transparent:true,opacity:.75,side:THREE.DoubleSide,depthWrite:false}));mesh.position.copy(p).add(n*.015);mesh.lookAt(p.clone().add(n));scene.add(mesh);impacts.push({mesh,used:true,life:12})}}
function shot(){
 const w=weapons[state.weapon],a=ammo[state.weapon];if(reloadTimer||curFire>0||a[0]<=0)return;
 curFire=w.fire;a[0]--;updateHUD();state.shots+=w.pellets;
 shotSound();
 const origin=camera.position.clone(),base=new THREE.Vector3(0,0,-1).applyEuler(camera.rotation);let anyHit=false;
 for(let p=0;p<w.pellets;p++){const spread=(ads?w.ads:w.spread)*Math.PI/180;const dir=base.clone().applyAxisAngle(camera.up,(Math.random()-.5)*spread).applyAxisAngle(new THREE.Vector3(1,0,0),(Math.random()-.5)*spread).normalize();const ray=new THREE.Raycaster(origin,dir,0,w.range);
  const targets=bots.filter(b=>b.alive).map(b=>b.group);const hits=ray.intersectObjects(targets,true);const env=rayPoint(dir,origin);
  let minEnv=env?.distance||w.range;let bhits=hits.filter(h=>h.distance<minEnv);if(bhits.length){let botObj=bhits[0].object;let bot=bots.find(b=>b.group===botObj.parent||b.group===botObj);if(!bot)bot=bots.find(b=>b.group.children.includes(botObj)||b.group.children.some(c=>c===botObj));if(bot&&bot.alive){let head=bhits[0].object.position?.y>1.55||bhits[0].point.y>bot.group.position.y+1.55;let damage=w.damage*(head?2:1)*((w.name.includes('SHOTGUN')&&bhits[0].distance>15)?Math.max(.35,1-bhits[0].distance/38):1);bot.health-=damage;state.hits++;anyHit=true;headshot(head);hitEffect(bhits[0].point,bhits[0].face.normal,head);if(bot.health<=0)killBot(bot,head)}}
  else if(env){hitEffect(env.point,env.face.normal);hitSound(false)}
  const end=origin.clone().add(dir*(bhits.length?bhits[0].distance:minEnv));makeTracer(origin,end)
 }
 muzzle(origin,base,.7);gunRecoil(w.ads?-.018:-.028);$('#hitmarker').className=anyHit?'on':'';setTimeout(()=>{$('#hitmarker').className=''},120);setTimeout(()=>curFire=0,Math.max(30,w.fire*1000))
 if(a[0]===0)setTimeout(reload,300)
}
function gunRecoil(a){pitch+=a;if(world.guns){const g=world.guns[state.weapon];g.position.z+=.09;setTimeout(()=>g.position.z-=.09,55)}}
function makeTracer(a,b){const geo=new THREE.BufferGeometry().setFromPoints([a,b]);const line=new THREE.Line(geo,new THREE.LineBasicMaterial({color:'#ffd99a',transparent:true,opacity:.7}));scene.add(line);setTimeout(()=>scene.remove(line),55)}
function headshot(v){if(v)state.headshots++;hitSound(v)}
function killBot(bot,head){bot.alive=false;bot.group.visible=false;bot.respawn=4;state.kills++;showFeed('PLAYER  '+(head?'爆头击杀 ':'击杀 ')+' '+(bot.name||'Viper'));if(state.kills>=30)endGame(true)}

function addBotName(i){bots.forEach((b,i)=>b.name=['Viper','Nyx','Rook','Kestrel','Drift','Onyx'][i]||'Viper')}

function startGame(){
 if(isMobile)return;state.playing=true;state.paused=false;state.dead=false;state.health=100;state.armor=50;state.kills=0;state.deaths=0;state.scoreBot=0;state.time=300;state.shots=0;state.hits=0;state.headshots=0;state.difficulty=$('#difficulty').value;state.quality=$('#quality').value;setQuality(state.quality);ammo=weapons.map(w=>[w.mag,w.reserve]);switchWeapon(0);
 $('#menu').style.display='none';$('#end').style.display='none';$('#hud').style.display='block';playerReset(world.spawns[Math.floor(Math.random()*8)],true);bots.length=0;for(let i=0;i<6;i++)createBot(i);addBotName();clearInterval(gameTimerId);gameTimerId=setInterval(()=>{if(state.playing&&!state.paused&&state.time>0){state.time--;if(state.time<=0)endGame(state.kills>=state.scoreBot)}},1000);
 renderer.domElement.requestPointerLock();last=performance.now();animate()
}

function endGame(win){if(!state.playing)return;state.playing=false;clearInterval(gameTimerId);document.exitPointerLock();$('#hud').style.display='none';$('#end').style.display='flex';$('#endTitle').textContent=win?'胜利':'对局结束';const acc=state.shots?Math.round(state.hits/state.shots*100):0;const hr=state.kills?Math.round(state.headshots/state.kills*100):0;$('#stats').innerHTML=`击杀 ${state.kills}　死亡 ${state.deaths}<br>爆头率 ${hr}%　命中率 ${acc}%`}

function movePlayer(dt){
 if(state.dead)return;
 const crouch=keys.ControlLeft||keys.ControlRight,forward=(keys.KeyW?1:0)-(keys.KeyS?1:0),right=(keys.KeyD?1:0)-(keys.KeyA?1:0);
 let len=Math.hypot(forward,right)||1;forward/=len;right/=len;let speed=crouch?2.4:keys.ShiftLeft?7.2:5.2;
 const sx=-Math.sin(yaw),sz=-Math.cos(yaw),rx=Math.cos(yaw),rz=-Math.sin(yaw);
 let dx=(sx*forward+rx*right)*speed*dt,dz=(sz*forward+rz*right)*speed*dt;
 // AABB character radius, axis-separated
 player.pos.x+=dx;if(collideXZ(player.pos.x,player.pos.z,player.radius,player.pos.y))player.pos.x-=dx;
 player.pos.z+=dz;if(collideXZ(player.pos.x,player.pos.z,player.radius,player.pos.y))player.pos.z-=dz;
 let targetGround=getGroundHeight(player.pos.x,player.pos.z);
 player.vy-=18*dt;player.pos.y+=player.vy*dt;
 if(player.pos.y<=targetGround+1.7){player.pos.y=targetGround+1.7;player.vy=0;player.grounded=true}else player.grounded=false;
 camera.position.copy(player.pos);camera.position.y-=crouch?.45:0;camera.rotation.set(pitch,yaw,0,'YXZ')
}
function collideXZ(x,z,r,y){
 return colliders.some(c=>x+r>c.x&&x-r<c.X&&z+r>c.z&&z-r<c.Z&&y>c.y0-.2&&y<c.y1+.2)
}
function getGroundHeight(x,z){
 // stepped regions match the real ramps and platforms
 let y=0;
 // center core: ramps from west/east and north/south
 if(x>=-24&&x<=24&&z>=-18&&z<=18)y=3;
 if(x>=-28&&x<=-20&&z>=-15&&z<=-9)y=clamp((-x-20)/8*3,0,3);
 if(x>=20&&x<=28&&z>=9&&z<=15)y=clamp((x-20)/8*3,0,3);
 if(z>=-22&&z<=-14&&x>=-3&&x<=3)y=clamp((-z-14)/8*3,0,3);
 if(z>=14&&z<=22&&x>=-3&&x<=3)y=clamp((z-14)/8*3,0,3);
 // bridge: 12m ramps at each end, 6m deck
 if(x>=-38&&x<=38&&z>=-2.5&&z<=2.5)y=6;
 if(x>=-56&&x<=-38&&z>=-2.5&&z<=2.5)y=clamp((x+56)/18*6,0,6);
 if(x>=38&&x<=56&&z>=-2.5&&z<=2.5)y=clamp((56-x)/18*6,0,6);
 // left/right tower platforms
 if(x>=-43&&x<=-33&&z>=-13&&z<=-3)y=6;
 if(x>=33&&x<=43&&z>=3&&z<=13)y=6;
 return y
}

function updateBots(dt){
 bots.forEach(bot=>{
  if(!bot.alive){bot.respawn-=dt;if(bot.respawn<=0)playerResetBot(bot);return}
  if(bot.group.position.distanceTo(player.pos)>90||state.dead)return;
  let toPlayer=player.pos.clone().sub(bot.group.position),dist=toPlayer.length();let see=dist<32&&!rayPoint(toPlayer.normalize(),bot.group.position.clone().add(new THREE.Vector3(0,1.3,0)));
  if(see){bot.lastSeen=time;let dir=toPlayer.normalize();let targetYaw=Math.atan2(dir.x,dir.z);bot.yaw+=(targetYaw-bot.yaw)*Math.min(1,dt*5);bot.group.rotation.y=bot.yaw;
   if(dist>8){let strafe=Math.sin(time*1.7+bot.wp)*.35;let move=dir.multiplyScalar(dt*bot.speed*(state.difficulty==='hard'?1.35:1));move.x+=-dir.z*strafe*dt*2;move.z+=dir.x*strafe*dt*2;let old=bot.group.position.clone();bot.group.position.add(move);if(collideXZ(bot.group.position.x,bot.group.position.z,.4,1)){bot.group.position.copy(old);bot.stuck+=dt}else bot.stuck=0}
   bot.fireTimer-=dt;if(bot.fireTimer<=0&&dist<38){shootBot(bot);bot.fireTimer=.25+(state.difficulty==='easy'?1:.4)}
  }else{
   let a=bot.wp*.9+time*.05,b=38;let tx=Math.cos(a)*b,tz=Math.sin(a)*b;let dir=new THREE.Vector3(tx,0,tz).sub(bot.group.position);if(dir.length()<3){bot.wp=(bot.wp+1)%10}dir.y=0;dir.normalize();bot.yaw=Math.atan2(dir.x,dir.z);bot.group.rotation.y=bot.yaw;let old=bot.group.position.clone();
   bot.group.position.x+=dir.x*dt*bot.speed*1.1;bot.group.position.z+=dir.z*dt*bot.speed*1.1;
   if(collideXZ(bot.group.position.x,bot.group.position.z,.4,1)||bot.group.position.length()>56){bot.group.position.copy(old);bot.wp=(bot.wp+3)%10}
  }
  bot.lastPos.copy(bot.group.position)
 })
}

function updateImpacts(dt){impacts.forEach(i=>{if(i.life>0)i.life-=dt*60;if(i.life<=0&&i.used)i.used=false;i.mesh.visible=i.used})}
function updateMinimap(){const c=$('#minimap'),g=c.getContext('2d');g.clearRect(0,0,180,180);g.fillStyle='#10202a';g.fillRect(0,0,180,180);g.strokeStyle='#6f8790';g.lineWidth=1;g.strokeRect(5,5,170,170);g.fillStyle='#7d6b54';g.fillRect(75,58,30,64);g.fillStyle='#a79e80';g.fillRect(15,15,150,150);g.clearRect(20,20,140,140);g.fillStyle='#7695a0';g.fillRect(73,67,34,46);g.fillStyle='#71d9ff';g.beginPath();g.arc(90+player.pos.x*1.15,90+player.pos.z*1.15,3,0,7);g.fill();g.fillStyle='#ff4d55';bots.forEach(b=>{if(b.alive&&b.group.position.distanceTo(player.pos)<32){g.beginPath();g.arc(90+b.group.position.x*1.15,90+b.group.position.z*1.15,2.5,0,7);g.fill()}})}

function animate(now=performance.now()){if(!state.playing)return;requestAnimationFrame(animate);let dt=Math.min(.033,(now-last)/1000);last=now;time+=dt;
 curFire=Math.max(0,curFire-dt);if(reloadTimer){reloadTimer-=dt;if(reloadTimer<=0)finishReload()}
 if(state.invincible>0)state.invincible-=dt;
 if(fireHeld&&!weapons[state.weapon].semi)shot();if(fireHeld&&weapons[state.weapon].semi){ /* pistol/shotgun shot on held only one frame via key polling */ }
 if(time-lastShotAt>0.13&&fireHeld&&weapons[state.weapon].semi&&mouseDownJust){} 
 movePlayer(dt);updateBots(dt);updateImpacts(dt);updateHUD();updateMinimap();
 if(time-lastDamage>3.5&&state.health<100&&!state.dead)state.health=Math.min(100,state.health+4*dt);
 composer.render()
}

let mouseDownJust=false;addEventListener('mousedown',e=>{mouseDownJust=true;setTimeout(()=>mouseDownJust=false,40);if(e.button===0&&weapons[state.weapon].semi)shot();mouseDownJust=false});

setLoad(18,'生成混凝土 / 锈蚀 / 集装箱贴图');
setTimeout(()=>setLoad(48,'计算逐像素法线贴图'),180);
setTimeout(()=>setLoad(72,'构建三线型工业竞技场'),360);
setTimeout(()=>{setLoad(92,'启动光照与后处理');if(!isMobile){const ok=initThree();if(ok)setTimeout(()=>{setLoad(100,'就绪');$('#loader').style.display='none';$('#menu').style.display='flex'},300)}},620);

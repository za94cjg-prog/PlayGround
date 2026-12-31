import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#game-canvas');
const mini = $('#mini-map');
const miniCtx = mini.getContext('2d');
const coarse = matchMedia('(pointer: coarse)').matches;
const isMobile = coarse || innerWidth < 760;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isMobile ? 1.35 : 1.8));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = !isMobile;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9caa98);
scene.fog = new THREE.FogExp2(0x9caa98, 0.0031);
const camera = new THREE.PerspectiveCamera(63, innerWidth / innerHeight, 0.1, 420);
let quality = 'auto';
const clock = new THREE.Clock();
const world = new THREE.Group(); scene.add(world);
const colliders = [];
const bots = [];
const pickups = [];
const keys = new Set();
const raycaster = new THREE.Raycaster();
const v3 = (x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const rand=(a,b)=>a+Math.random()*(b-a);
let gameStarted=false, gameOver=false, firing=false, reloading=false;
let kills=0, matchTime=0, zoneRadius=87, zonePhase=0, lastUi=0, toastTimer=0, fireClock=0;
let yaw=0.25, pitch=-0.08, health=100, ammo=30, reserve=120, medkits=1, playerSpeed=0;
const arenaHalf=112;
const player={pos:v3(0,0,0),vel:v3(),mesh:null,body:[]};

function mat(color, rough=.82, metal=0){return new THREE.MeshStandardMaterial({color,roughness:rough,metalness:metal});}
const mats={ground:mat(0x607352),darkGrass:mat(0x536849),road:mat(0x77796c),roadLine:mat(0xc9c4a4),trunk:mat(0x554634),leaf:mat(0x526847),leaf2:mat(0x6d8050),sand:mat(0xb9a878),water:mat(0x497b80,.32,.15),roof:mat(0x665344),wall:mat(0xb4a98b),wall2:mat(0x747c70),metal:mat(0x39463d,.4,.6),lime:mat(0xc8ef62,.4,.1),orange:mat(0xff744e,.45,.05),white:mat(0xe4dfc8)};
function mesh(geo,material,parent=world,pos=v3(),rot=v3(),cast=true){const m=new THREE.Mesh(geo,material);m.position.copy(pos);m.rotation.set(rot.x,rot.y,rot.z);m.castShadow=cast;m.receiveShadow=true;parent.add(m);return m;}
function box(parent, pos, size, material, rotY=0){const m=mesh(new THREE.BoxGeometry(...size),material,parent,pos,v3(0,rotY,0));return m;}

// Soft morning sky, island basin, and a procedural terrain surface.
scene.add(new THREE.HemisphereLight(0xdce9d5,0x35402d,2.0));
const sun=new THREE.DirectionalLight(0xffe6bf,3.3);sun.position.set(-65,105,50);sun.castShadow=!isMobile;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-115;sun.shadow.camera.right=115;sun.shadow.camera.top=115;sun.shadow.camera.bottom=-115;sun.shadow.bias=-.00015;scene.add(sun);
const fill=new THREE.DirectionalLight(0xa6c8c0,0.8);fill.position.set(45,28,-80);scene.add(fill);
function terrainHeight(x,z){return Math.sin(x*.025)*1.25+Math.cos(z*.021)*1.3+Math.sin((x+z)*.038)*.65;}
const terrainGeo=new THREE.PlaneGeometry(230,230,110,110);terrainGeo.rotateX(-Math.PI/2);
const p=terrainGeo.attributes.position;
for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i);p.setY(i,terrainHeight(x,z));}
terrainGeo.computeVertexNormals();
const ground=mesh(terrainGeo,mats.ground,world,v3(),v3(),false);
const groundTexCanvas=document.createElement('canvas');groundTexCanvas.width=groundTexCanvas.height=256;const gc=groundTexCanvas.getContext('2d');
gc.fillStyle='#75815d';gc.fillRect(0,0,256,256);for(let i=0;i<6000;i++){const c=Math.random()>.5?'rgba(26,42,26,.14)':'rgba(220,204,139,.10)';gc.fillStyle=c;gc.fillRect(Math.random()*256,Math.random()*256,Math.random()*3+1,Math.random()*3+1);}const groundTex=new THREE.CanvasTexture(groundTexCanvas);groundTex.wrapS=groundTex.wrapT=THREE.RepeatWrapping;groundTex.repeat.set(10,10);groundTex.colorSpace=THREE.SRGBColorSpace;ground.material.map=groundTex;ground.material.color.set(0xffffff);ground.material.needsUpdate=true;
// Water border, rocky rim, and distant original island peaks.
const water=mesh(new THREE.CircleGeometry(177,96),mats.water,world,v3(0,-3.3,0),v3(-Math.PI/2,0,0),false);
for(let i=0;i<46;i++){const a=i/46*Math.PI*2;const r=rand(116,131);const rock=mesh(new THREE.DodecahedronGeometry(rand(4,9),0),i%3?mats.darkGrass:mats.trunk,world,v3(Math.cos(a)*r,-1,Math.sin(a)*r),v3(rand(0,1),rand(0,3),rand(0,1)),true);rock.scale.y=rand(.4,1.3);}
// Roads run through the settlement and give the map a readable center.
function road(x,z,w,d){box(world,v3(x,terrainHeight(x,z)+.04,z),[w,.08,d],mats.road);}
road(0,3,11,220);road(0,3,220,10);road(-43,-40,8,90);road(43,42,8,85);
for(let i=-100;i<100;i+=14){box(world,v3(.4,.1,i),[.18,.025,5.5],mats.roadLine);box(world,v3(i,.1,2),[5.5,.025,.18],mats.roadLine);}
// Compact but varied village buildings, each with simple collision footprints.
function building(x,z,w,d,h,style=0,rotation=0){
  const baseY=terrainHeight(x,z);const group=new THREE.Group();group.position.set(x,baseY,z);group.rotation.y=rotation;world.add(group);
  const wallmat=style%3===0?mats.wall:style%3===1?mats.wall2:mat(0x9d8064);
  const main=box(group,v3(0,h/2,0),[w,h,d],wallmat);main.castShadow=true;
  const roofmat=style%2?mats.metal:mats.roof;
  const roof=mesh(new THREE.ConeGeometry(Math.max(w,d)*.78,Math.max(1.2,h*.2),4),roofmat,group,v3(0,h+.5,0),v3(0,Math.PI/4,0));roof.scale.set(1,.7,1);
  const door=box(group,v3(0,1.05,d/2+.055),[.85,2.1,.12],mat(0x433d32));
  for(const side of [-1,1]){box(group,v3(side*w*.29,h*.63,d/2+.06),[.85,.76,.12],mat(0x6e8985,.35));box(group,v3(side*w*.29,h*.63,d/2+.13),[.045,.76,.04],mats.white);}
  const awning=box(group,v3(0,h*.53,d/2+.5),[w*.7,.16,.9],style%2?mats.orange:mats.lime);
  const b={x,z,w,d,rotation,group};colliders.push(b);
  return b;
}
const buildings=[];
const buildingPositions=[[-28,-24,14,12,8,0],[-54,-19,12,11,7,1],[29,-28,13,11,8,2],[57,-31,15,12,9,0],[-30,29,12,10,7,2],[28,31,16,13,9,1],[58,30,12,10,7,0],[-57,35,15,12,8,1],[-73,-57,19,15,10,2],[73,69,18,14,9,1],[2,-67,16,12,8,0],[1,67,13,10,7,2],[-79,9,13,11,7,0],[82,-4,14,12,8,2]];
for(const [x,z,w,d,h,s] of buildingPositions)buildings.push(building(x,z,w,d,h,s,rand(-.08,.08)));
// Pine and broadleaf trees, rocks, shrubs and beach grass make the island legible at distance.
function tree(x,z,scale=1,kind=0){const y=terrainHeight(x,z);const g=new THREE.Group();g.position.set(x,y,z);world.add(g);mesh(new THREE.CylinderGeometry(.24*scale,.48*scale,3.1*scale,7),mats.trunk,g,v3(0,1.55*scale,0));if(kind===0){for(let j=0;j<3;j++){const cone=mesh(new THREE.ConeGeometry((2.3-j*.43)*scale,2.8*scale,7),j===1?mats.leaf2:mats.leaf,g,v3(0,(3.4+j*1.35)*scale,0));cone.castShadow=true;}}else{const ball=mesh(new THREE.IcosahedronGeometry(2.1*scale,1),mats.leaf2,g,v3(0,4.2*scale,0));ball.scale.set(1,.83,1);mesh(new THREE.IcosahedronGeometry(1.45*scale,1),mats.leaf,g,v3(1.1*scale,4.4*scale,.3*scale));}return g;}
for(let i=0;i<140;i++){let x,z;do{x=rand(-104,104);z=rand(-104,104);}while((Math.abs(x)<13||Math.abs(z)<12)&&Math.random()<.93);if(Math.hypot(x,z)>104)continue;tree(x,z,rand(.65,1.45),Math.random()<.35?1:0);}
for(let i=0;i<140;i++){const x=rand(-105,105),z=rand(-105,105);if(Math.hypot(x,z)>104)continue;const rock=mesh(new THREE.DodecahedronGeometry(rand(.4,1.5),0),i%3?mats.darkGrass:mats.trunk,world,v3(x,terrainHeight(x,z)+.1,z),v3(rand(0,2),rand(0,3),rand(0,2)),true);rock.scale.y=rand(.45,1.1);}
// Small docks and a water tower landmark.
for(let i=0;i<3;i++){const z=-91+i*4;box(world,v3(0,terrainHeight(0,z),z),[8,.3,3.5],mats.trunk);}
const tower=new THREE.Group();tower.position.set(87,terrainHeight(87,80),80);world.add(tower);for(const x of [-1.4,1.4])for(const z of [-1.4,1.4])mesh(new THREE.CylinderGeometry(.12,.17,9,6),mats.metal,tower,v3(x,4.5,z));mesh(new THREE.CylinderGeometry(2.8,2.8,2.2,12),mats.metal,tower,v3(0,10,0));mesh(new THREE.ConeGeometry(3.2,1.7,12),mats.orange,tower,v3(0,12,0));
// Simple distant mountain silhouettes around the island skyline.
for(let i=0;i<16;i++){const a=i/16*Math.PI*2,r=155;const peak=mesh(new THREE.ConeGeometry(rand(12,21),rand(25,48),6),i%2?mat(0x6e816e):mat(0x82917e),world,v3(Math.cos(a)*r,rand(1,8),Math.sin(a)*r),v3(0,rand(0,3),0),false);peak.material.flatShading=true;}

function makeCharacter(color,playerChar=false){const root=new THREE.Group();const outfit=mat(color,.68),dark=mat(0x26312c),skin=mat(playerChar?0xb78365:0xc3997a),strap=mat(0x9f9e79);const torso=mesh(new THREE.CapsuleGeometry(.43,.62,4,8),outfit,root,v3(0,1.47,0));torso.scale.set(.9,1, .58);mesh(new THREE.SphereGeometry(.28,12,10),skin,root,v3(0,2.25,0));mesh(new THREE.CylinderGeometry(.29,.31,.16,10),dark,root,v3(0,2.49,0));mesh(new THREE.BoxGeometry(.8,.12,.19),strap,root,v3(0,1.58,.29),v3(0,0,.24));
 const limbs=[];for(const x of [-.23,.23]){const leg=new THREE.Group();leg.position.set(x,.98,0);root.add(leg);mesh(new THREE.CapsuleGeometry(.15,.55,3,7),dark,leg,v3(0,-.32,0));limbs.push(leg);const arm=new THREE.Group();arm.position.set(x*1.9,1.9,.05);root.add(arm);mesh(new THREE.CapsuleGeometry(.12,.45,3,7),outfit,arm,v3(0,-.25,0));limbs.push(arm);}
 const gun=new THREE.Group();gun.position.set(.28,1.65,.53);root.add(gun);mesh(new THREE.BoxGeometry(.18,.18,.75),dark,gun,v3(0,0,.23));mesh(new THREE.CylinderGeometry(.035,.035,.68,6),mats.metal,gun,v3(0,.01,.77),v3(Math.PI/2,0,0));mesh(new THREE.BoxGeometry(.09,.24,.14),mat(0x5a4935),gun,v3(0,-.18,.05));
 return {root,limbs,gun,torso};}
const playerVisual=makeCharacter(0x435b43,true);player.mesh=playerVisual.root;player.body=playerVisual;scene.add(player.mesh);
function makeBot(i){const colors=[0x8c553c,0x536477,0x715a87,0x917d45,0x426e65,0x845d63,0x67684a,0x6d4d39,0x456577,0x756348,0x576b50];const vis=makeCharacter(colors[i%colors.length]);vis.root.scale.setScalar(rand(.92,1.05));scene.add(vis.root);let x,z;do{x=rand(-96,96);z=rand(-96,96);}while(Math.hypot(x,z)<13||buildings.some(b=>Math.abs(x-b.x)<b.w*.7&&Math.abs(z-b.z)<b.d*.7));return {id:i,name:['NORTHWIND','ASHFOX','RUSTLINE','MOTH','CINDER','DRIFTER','KITE','DUSTJACK','LOWTIDE','SABLE','RIVET','THORN'][i],pos:v3(x,0,z),vel:v3(),visual:vis,hp:100,alive:true,fire:rand(.8,2.5),target:null,wander:rand(0,Math.PI*2),phase:rand(0,10),speed:rand(2.4,3.4),color:colors[i%colors.length]};}
function createPickup(type,x,z){const g=new THREE.Group();g.position.set(x,terrainHeight(x,z)+.55,z);world.add(g);const c=type==='med'?mats.orange:type==='ammo'?mats.lime:mats.white;mesh(new THREE.BoxGeometry(.75,.4,.55),c,g,v3(),v3(0,0,0));mesh(new THREE.TorusGeometry(.48,.035,6,14),mats.lime,g,v3(0,.08,0),v3(Math.PI/2,0,0));pickups.push({type,pos:v3(x,0,z),group:g,active:true,phase:rand(0,6)});}
for(const b of buildings){createPickup(Math.random()<.48?'ammo':Math.random()<.5?'med':'ammo',b.x+rand(-6,6),b.z+rand(-6,6));}
for(let i=0;i<9;i++)createPickup(i%3?'ammo':'med',rand(-80,80),rand(-80,80));

// Zone ring is a luminous, animated boundary, mirrored on the tactical map.
const zoneGeo=new THREE.BufferGeometry();const zonePos=new Float32Array(181*3);zoneGeo.setAttribute('position',new THREE.BufferAttribute(zonePos,3));const zoneLine=new THREE.Line(zoneGeo,new THREE.LineBasicMaterial({color:0xb9ed63,transparent:true,opacity:.75}));scene.add(zoneLine);
function updateZoneLine(){for(let i=0;i<=180;i++){const a=i/180*Math.PI*2;zonePos[i*3]=Math.cos(a)*zoneRadius;zonePos[i*3+1]=terrainHeight(Math.cos(a)*zoneRadius,Math.sin(a)*zoneRadius)+.35;zonePos[i*3+2]=Math.sin(a)*zoneRadius;}zoneGeo.attributes.position.needsUpdate=true;}
updateZoneLine();

function setHealth(value){health=clamp(value,0,100);$('#health-fill').style.width=health+'%';$('#health-number').textContent=Math.ceil(health);}
function showToast(text){const el=$('#toast');el.textContent=text;el.classList.add('show');toastTimer=2.2;}
function feed(killer,victim){const el=document.createElement('div');el.className='feed-item';el.innerHTML=`<b>${killer}</b> <span>eliminated</span> <b>${victim}</b>`;$('#kill-feed').prepend(el);while($('#kill-feed').children.length>4)$('#kill-feed').lastChild.remove();setTimeout(()=>el.remove(),6200);}
function finish(won){if(gameOver)return;gameOver=true;firing=false;$('#end-title').textContent=won?'FIELD SURVIVOR':'SIGNAL LOST';$('#end-copy').textContent=won?'The island is yours. A clean extraction.':'The island keeps its secrets. Rally and drop again.';$('#end-kills').textContent=kills;$('#end-placement').textContent=won?'#1':`#${Math.max(2,bots.filter(b=>b.alive).length+1)}`;$('#end-screen').classList.remove('hidden');document.exitPointerLock?.();}
function setAliveUI(){const alive=1+bots.filter(b=>b.alive).length;$('#alive-count').textContent=alive;if(alive<=1)finish(true);}
function eliminateBot(bot,killer='FIELD RUNNER'){if(!bot.alive)return;bot.alive=false;bot.visual.root.visible=false;feed(killer,bot.name);if(killer==='FIELD RUNNER'){kills++;createPickup(Math.random()<.5?'ammo':'med',bot.pos.x,bot.pos.z);}setAliveUI();}
function startGame(){
  if(gameStarted){resetGame();return;}gameStarted=true;gameOver=false;$('#title-screen').classList.add('hidden');$('#hud').classList.remove('hidden');
  const startPos=v3(-5,terrainHeight(-5,9),9);player.pos.copy(startPos);player.mesh.position.copy(startPos);player.mesh.rotation.y=yaw;
  for(let i=0;i<12;i++)bots.push(makeBot(i));
  resetMatchValues();showToast('DEPLOYMENT COMPLETE · FIND COVER AND GEAR');
  if(!coarse)canvas.requestPointerLock?.();
}
function resetMatchValues(){kills=0;matchTime=0;zoneRadius=87;zonePhase=0;health=100;ammo=30;reserve=120;medkits=1;setHealth(100);$('#ammo-count').textContent=ammo;$('#reserve-count').textContent=reserve;$('#med-count').textContent=medkits;$('#end-screen').classList.add('hidden');$('#kill-feed').innerHTML='';gameOver=false;}
function resetGame(){for(const b of bots){scene.remove(b.visual.root);}bots.length=0;for(const p of pickups){scene.remove(p.group);}pickups.length=0;for(const b of buildings){createPickup(Math.random()<.4?'med':'ammo',b.x+rand(-6,6),b.z+rand(-6,6));}gameStarted=false;$('#hud').classList.add('hidden');$('#title-screen').classList.remove('hidden');$('#end-screen').classList.add('hidden');player.pos.set(0,0,0);camera.position.set(0,50,95);camera.lookAt(0,0,0);}
$('#deploy-button').addEventListener('click',startGame);$('#again-button').addEventListener('click',resetGame);
$('#quality-select').addEventListener('change',e=>{quality=e.target.value;const dpr=quality==='low'?0.8:quality==='medium'?1:quality==='high'?1.5:quality==='ultra'?2:quality==='4k'?2.4:Math.min(devicePixelRatio||1,isMobile?1.35:1.8);renderer.setPixelRatio(Math.min(dpr,2.5));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=!isMobile&&['high','ultra','4k','auto'].includes(quality);showToast(`${e.target.options[e.target.selectedIndex].text} GRAPHICS SELECTED`);});
window.addEventListener('keydown',e=>{keys.add(e.code);if(e.code==='KeyR')reload();if(e.code==='KeyF')useMedkit();if(e.code==='Space'){e.preventDefault();player.vel.y=7.2;}if(e.code==='KeyE')tryPickup();});window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('mousemove',e=>{if(document.pointerLockElement===canvas&&gameStarted){yaw-=e.movementX*.0022;pitch=clamp(pitch-e.movementY*.0018,-.52,.38);}});
let dragging=false,lastX=0,lastY=0;canvas.addEventListener('mousedown',e=>{if(!gameStarted)return;if(document.pointerLockElement!==canvas){dragging=true;lastX=e.clientX;lastY=e.clientY;}if(e.button===0){firing=true;shoot();}});window.addEventListener('mouseup',()=>{dragging=false;firing=false;});window.addEventListener('mousemove',e=>{if(dragging&&gameStarted){yaw-=(e.clientX-lastX)*.004;pitch=clamp(pitch-(e.clientY-lastY)*.003,-.52,.38);lastX=e.clientX;lastY=e.clientY;}});canvas.addEventListener('contextmenu',e=>e.preventDefault());
// Touch controls: floating movement stick, drag-to-look, and large fire/reload/jump buttons.
const moveStick=$('#move-stick'), moveRing=document.querySelector('.stick-ring');let touchMove=null,moveVec={x:0,y:0},lookTouch=null;
function stickAt(e){const r=moveRing.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,dx=e.clientX-cx,dy=e.clientY-cy,len=Math.hypot(dx,dy),max=33,k=Math.min(1,max/(len||1));moveVec={x:dx*k/max,y:dy*k/max};moveStick.style.transform=`translate(${dx*k}px,${dy*k}px)`;}
moveRing.addEventListener('pointerdown',e=>{touchMove=e.pointerId;moveRing.setPointerCapture(e.pointerId);stickAt(e);});moveRing.addEventListener('pointermove',e=>{if(e.pointerId===touchMove)stickAt(e);});function releaseStick(){touchMove=null;moveVec={x:0,y:0};moveStick.style.transform='translate(0,0)';}moveRing.addEventListener('pointerup',releaseStick);moveRing.addEventListener('pointercancel',releaseStick);
$('#look-pad').addEventListener('pointerdown',e=>{if(!gameStarted)return;lookTouch=e.pointerId;lastX=e.clientX;lastY=e.clientY;$('#look-pad').setPointerCapture(e.pointerId);});$('#look-pad').addEventListener('pointermove',e=>{if(e.pointerId===lookTouch){yaw-=(e.clientX-lastX)*.006;pitch=clamp(pitch-(e.clientY-lastY)*.004,-.5,.35);lastX=e.clientX;lastY=e.clientY;}});$('#look-pad').addEventListener('pointerup',()=>lookTouch=null);$('#fire-touch').addEventListener('pointerdown',e=>{e.preventDefault();firing=true;shoot();});$('#fire-touch').addEventListener('pointerup',()=>firing=false);$('#fire-touch').addEventListener('pointercancel',()=>firing=false);$('#reload-touch').addEventListener('click',reload);$('#jump-touch').addEventListener('pointerdown',()=>{player.vel.y=7.2;});
function reload(){if(reloading||ammo>=30||reserve<=0||!gameStarted)return;reloading=true;showToast('RELOADING');setTimeout(()=>{if(!gameStarted)return;const n=Math.min(30-ammo,reserve);ammo+=n;reserve-=n;$('#ammo-count').textContent=ammo;$('#reserve-count').textContent=reserve;reloading=false;},1000);}
function useMedkit(){if(medkits<=0||health>=95)return;medkits--;setHealth(health+48);$('#med-count').textContent=medkits;showToast('MEDKIT USED · +48 HEALTH');}
function tryPickup(){let best=null,dist=2.8;for(const p of pickups){if(!p.active)continue;const d=Math.hypot(player.pos.x-p.pos.x,player.pos.z-p.pos.z);if(d<dist){dist=d;best=p;}}if(!best)return;best.active=false;best.group.visible=false;if(best.type==='ammo'){reserve+=30;$('#reserve-count').textContent=reserve;showToast('RIFLE AMMO +30');}else{medkits++;$('#med-count').textContent=medkits;showToast('MEDKIT PICKED UP');}}
function shoot(){if(!gameStarted||gameOver||reloading||fireClock>0)return;if(ammo<=0){showToast('OUT OF AMMO · PRESS R');return;}ammo--;$('#ammo-count').textContent=ammo;fireClock=.13;
  const origin=camera.position.clone();const direction=new THREE.Vector3();camera.getWorldDirection(direction);raycaster.set(origin,direction);raycaster.far=95;const targets=[];for(const b of bots)if(b.alive)targets.push(b.visual.root);const hit=raycaster.intersectObjects(targets,true)[0];
  // Aiming tolerance is forgiving on touch screens while retaining third-person shooting.
  if(hit){let owner=null;for(const b of bots)if(b.alive&&b.visual.root===hit.object.parent?.parent?.parent)owner=b; if(!owner)owner=bots.find(b=>b.alive&&b.visual.root.getObjectById(hit.object.id));if(!owner){let nearest=Infinity;for(const b of bots){if(!b.alive)continue;const d=hit.point.distanceTo(b.pos);if(d<nearest){nearest=d;owner=b;}}}if(owner){owner.hp-=rand(24,38);if(owner.hp<=0)eliminateBot(owner);}}
  else if(isMobile){let closest=null,score=.11;const dir=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));for(const b of bots){if(!b.alive)continue;const to=b.pos.clone().sub(player.pos);to.y=0;const d=to.length();const dot=dir.dot(to.normalize());if(d<38&&dot>score){score=dot;closest=b;}}if(closest&&score>.965){closest.hp-=rand(18,30);if(closest.hp<=0)eliminateBot(closest);}}
}
function moveEntity(pos,dir,speed,dt){const nx=pos.x+dir.x*speed*dt,nz=pos.z+dir.z*speed*dt;let blocked=false;for(const b of colliders){const dx=nx-b.x,dz=nz-b.z;const ca=Math.cos(b.rotation),sa=Math.sin(b.rotation),lx=dx*ca-dz*sa,lz=dx*sa+dz*ca;if(Math.abs(lx)<b.w/2+.8&&Math.abs(lz)<b.d/2+.8){blocked=true;break;}}if(!blocked){pos.x=clamp(nx,-108,108);pos.z=clamp(nz,-108,108);} }
function botUpdate(bot,dt,t){if(!bot.alive)return;bot.phase+=dt;bot.fire-=dt;let target=player.pos,nearest=player.pos.distanceTo(bot.pos),targetIsPlayer=true;
 for(const other of bots){if(other===bot||!other.alive)continue;const d=bot.pos.distanceTo(other.pos);if(d<nearest&&d<42){nearest=d;target=other.pos;targetIsPlayer=false;}}
 const to=target.clone().sub(bot.pos);to.y=0;const d=to.length();let move=v3();if(d>11){move.copy(to.normalize());}else if(d<6){move.copy(to.normalize()).multiplyScalar(-.7);}else{bot.wander+=dt*.32;move.set(Math.cos(bot.wander),0,Math.sin(bot.wander)).multiplyScalar(.22);}if(bot.pos.length()>zoneRadius-7){const inward=v3(-bot.pos.x,0,-bot.pos.z).normalize();move.add(inward.multiplyScalar(1.1));}
 if(move.lengthSq()>0){move.normalize();moveEntity(bot.pos,move,bot.speed,dt);bot.visual.root.rotation.y=Math.atan2(move.x,move.z);}
 bot.pos.y=terrainHeight(bot.pos.x,bot.pos.z);bot.visual.root.position.copy(bot.pos);const walk=Math.sin(t*7+bot.phase)*.38;bot.visual.limbs[0].rotation.x=walk;bot.visual.limbs[2].rotation.x=-walk;bot.visual.limbs[1].rotation.x=-walk*.6;bot.visual.limbs[3].rotation.x=walk*.6;
 if(nearest<34&&bot.fire<=0&&Math.random()<.44){bot.fire=rand(1.15,2.4);if(targetIsPlayer){const accuracy=nearest<12?.2:.1;if(Math.random()<accuracy){setHealth(health-rand(6,13));if(health<=0)finish(false);}}else{const victim=bots.find(b=>b.alive&&b.pos.distanceTo(target)<2.8);if(victim&&Math.random()<.18){victim.hp-=25;if(victim.hp<=0)eliminateBot(victim,bot.name);}}}
}
function updatePlayer(dt,t){if(!gameStarted)return;const forward=(keys.has('KeyW')?1:0)-(keys.has('KeyS')?1:0)-moveVec.y;const side=(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0)+moveVec.x;const dir=v3(Math.sin(yaw)*forward+Math.cos(yaw)*side,0,Math.cos(yaw)*forward-Math.sin(yaw)*side);if(dir.lengthSq()>1)dir.normalize();const running=keys.has('ShiftLeft')||keys.has('ShiftRight');playerSpeed=running?8.2:5.2;moveEntity(player.pos,dir,playerSpeed,dt);player.vel.y-=18*dt;player.pos.y+=player.vel.y*dt;const floor=terrainHeight(player.pos.x,player.pos.z);if(player.pos.y<floor){player.pos.y=floor;player.vel.y=0;}player.mesh.position.copy(player.pos);player.mesh.rotation.y=yaw;const moving=dir.lengthSq()>.01,step=moving?Math.sin(t*(running?11:8))*.5:0;player.body.limbs[0].rotation.x=step;player.body.limbs[2].rotation.x=-step;player.body.limbs[1].rotation.x=-step*.58;player.body.limbs[3].rotation.x=step*.58;
 const dist=6.9, shoulder=v3(Math.cos(yaw)*1.1,2.35,Math.sin(yaw)*1.1);const target=player.pos.clone().add(shoulder);const forwardVec=v3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));const desired=target.clone().addScaledVector(forwardVec,-dist);desired.y+=1.05;camera.position.lerp(desired,1-Math.exp(-dt*9));camera.lookAt(target.clone().addScaledVector(forwardVec,22));
 if(firing){fireClock-=dt;if(fireClock<=0)shoot();}else fireClock=Math.max(0,fireClock-dt);
 for(const b of bots)botUpdate(b,dt,t);
 for(const p of pickups){if(p.active){p.phase+=dt;p.group.position.y=terrainHeight(p.pos.x,p.pos.z)+.55+Math.sin(p.phase*2.5)*.12;p.group.rotation.y+=dt*.55;}}
 if(matchTime>24){zonePhase=Math.min(1,(matchTime-24)/165);zoneRadius=87-64*zonePhase;updateZoneLine();if(Math.hypot(player.pos.x,player.pos.z)>zoneRadius){setHealth(health-dt*3.4);if(health<=0)finish(false);if(Math.floor(t*2)%4===0)showToast('OUTSIDE SAFE ZONE · RETURN NOW');}}
 if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)$('#toast').classList.remove('show');}
 if(t-lastUi>.18){lastUi=t;const remain=Math.max(0,Math.floor(189-matchTime));$('#zone-timer').textContent=`${String(Math.floor(remain/60)).padStart(2,'0')}:${String(remain%60).padStart(2,'0')}`;drawMap();}
}
function drawMap(){const w=mini.width,h=mini.height;miniCtx.clearRect(0,0,w,h);miniCtx.fillStyle='#25382a';miniCtx.fillRect(0,0,w,h);miniCtx.strokeStyle='#7d826a';miniCtx.lineWidth=7;miniCtx.beginPath();miniCtx.moveTo(w/2,0);miniCtx.lineTo(w/2,h);miniCtx.moveTo(0,h/2);miniCtx.lineTo(w,h/2);miniCtx.stroke();miniCtx.fillStyle='#987e5c';for(const b of buildings){const x=(b.x/220+.5)*w,y=(b.z/220+.5)*h;miniCtx.fillRect(x-3,y-3,6,6);}miniCtx.strokeStyle='#d3ee76';miniCtx.lineWidth=1.5;miniCtx.beginPath();miniCtx.arc(w/2,h/2,zoneRadius/220*w,0,Math.PI*2);miniCtx.stroke();for(const b of bots){if(!b.alive)continue;miniCtx.fillStyle='#ff7653';miniCtx.beginPath();miniCtx.arc((b.pos.x/220+.5)*w,(b.pos.z/220+.5)*h,2.2,0,Math.PI*2);miniCtx.fill();}miniCtx.fillStyle='#e7ff9a';miniCtx.beginPath();miniCtx.arc((player.pos.x/220+.5)*w,(player.pos.z/220+.5)*h,3.5,0,Math.PI*2);miniCtx.fill();}

// Cinematic title camera gently glides over the handmade island until deployment.
let menuTime=0;
function menuCamera(dt){menuTime+=dt;if(!gameStarted){const a=menuTime*.035;camera.position.lerp(v3(Math.sin(a)*100,62,Math.cos(a)*100),1-Math.exp(-dt*.32));camera.lookAt(0,1,0);}}
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.04),t=clock.elapsedTime;if(gameStarted&&!gameOver){matchTime+=dt;updatePlayer(dt,t);}else menuCamera(dt);renderer.render(scene,camera);}
function resize(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(renderer.getPixelRatio(),isMobile?1.5:2));}
window.addEventListener('resize',resize);
$('#loading-note').textContent='ISLAND READY · ORIGINAL FIELD TEST BUILD';setTimeout(()=>$('#loading-note').style.opacity='0',2400);
// Menu preview character is visible against the 3D terrain before the match starts.
player.pos.set(0,terrainHeight(0,0),0);player.mesh.position.copy(player.pos);player.mesh.rotation.y=.6;
animate();

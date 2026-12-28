import * as THREE from 'three';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.161.0/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinnedModel } from 'https://cdn.jsdelivr.net/npm/three@0.161.0/examples/jsm/utils/SkeletonUtils.js';
import { EffectComposer } from 'https://cdn.jsdelivr.net/npm/three@0.161.0/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'https://cdn.jsdelivr.net/npm/three@0.161.0/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'https://cdn.jsdelivr.net/npm/three@0.161.0/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'https://cdn.jsdelivr.net/npm/three@0.161.0/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'https://cdn.jsdelivr.net/npm/three@0.161.0/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'https://cdn.jsdelivr.net/npm/three@0.161.0/examples/jsm/environments/RoomEnvironment.js';
const $=s=>document.querySelector(s);
const menu=$('#menu'),game=$('#game'),viewport=$('#viewport'),startOverlay=$('#startOverlay');
let renderer,composer,scene,camera,active=false,keys={},heldMovement=new Set(),yaw=0,pitch=0,last=performance.now(),sound=true,audioCtx,audioMaster,audioCompressor,audioAmbience,audioVoices=0,footstepDistance=0;
let ammo=30,reserve=120,hp=100,armor=50,kills=0,deaths=0,shots=0,round=1,allyRounds=0,enemyRounds=0,roundLeft=120,roundState='prep',roundClock=0,fireAt=0,reloadAt=0,playerRespawn=0,gameMode='UNRANKED',matchLimit=5;
let screenShake=0,moveBob=0,landingPulse=0,damagePulse=0;
let allies=[],enemies=[],allUnits=[],enemyMeshes=[],obstacles=[],tracers=[],particles=[],weapon,weaponKick=0,muzzle,muzzleFlash,playerVelocity=new THREE.Vector3(),recoilPitch=0,recoilYaw=0,reloadProgress=0,fireHeld=false,weaponSway=0;
const ray=new THREE.Raycaster(),clock=new THREE.Clock();
let lowSpecMode=false,transientLights=[],lastRoundTimerText='',mobileMoveX=0,mobileMoveY=0;
const mat=(c,r=.82,m=0)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:m});
const operatorModelPaths=['infantry-soldier','winter-soldier','desert-soldier','combat-medic','tank-crewman','military-pilot','radio-operator','field-officer','paratrooper','jungle-scout'].map(n=>'/assets/operators/'+n+'.glb');
const operatorModels=[];let operatorModelsPromise=null,weaponModel=null,weaponModelPromise=null;
function loadOperatorModels(){if(operatorModelsPromise)return operatorModelsPromise;const loader=new GLTFLoader();operatorModelsPromise=Promise.allSettled(operatorModelPaths.map((path,i)=>loader.loadAsync(path).then(gltf=>{operatorModels[i]=gltf;return gltf})));return operatorModelsPromise;}
function loadWeaponModel(){if(weaponModelPromise)return weaponModelPromise;weaponModelPromise=new GLTFLoader().loadAsync('/assets/weapons/assault-rifle.glb').then(gltf=>{weaponModel=gltf;return gltf}).catch(()=>null);return weaponModelPromise;}
function toast(t){const el=$('#toast');el.textContent=t;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),1500)}
async function enter(){menu.classList.add('hidden');game.classList.remove('hidden');if(renderer)renderer.setAnimationLoop(tick);$('#overlayTitle').textContent='LOADING GAME…';$('#overlayText').textContent='Preparing the arena and weapon.';startOverlay.classList.remove('hidden');initAudio();await loadWeaponModel();if(!renderer)initScene();prepareRound();startAmbience();startOverlay.classList.remove('hidden');$('#overlayTitle').textContent='READY UP.';$('#overlayText').textContent='Five operators. Five hostiles. Clear the Dustline sector. Click deploy when ready.'}
$('#playBtn').onclick=enter;
$('#exitBtn').onclick=()=>{active=false;renderer?.setAnimationLoop(null);document.exitPointerLock?.();game.classList.add('hidden');menu.classList.remove('hidden');keys={};heldMovement.clear()};
$('#howBtn').onclick=()=>$('#modal').classList.remove('hidden');$('#closeModal').onclick=()=>$('#modal').classList.add('hidden');
$('#soundToggle').onclick=e=>{sound=!sound;if(audioCtx&&audioMaster)audioMaster.gain.setTargetAtTime(sound?.82:0,audioCtx.currentTime,.035);e.currentTarget.style.opacity=sound?'1':'.4';toast(sound?'SOUND ENABLED':'SOUND MUTED')};
// Deploy input is bound once below; avoid duplicate pointer-lock requests.
$('#scoreBtn').onclick=()=>toggleScore(true);
document.addEventListener('pointerlockchange',()=>{const locked=document.pointerLockElement===renderer?.domElement;if(locked){startOverlay.classList.add('hidden')}else if(game.classList.contains('hidden')){active=false}});
function handleGameKey(e,pressed){const code=e.code||'';const key=(e.key||'').toLowerCase();const aliases={w:'KeyW',a:'KeyA',s:'KeyS',d:'KeyD',arrowup:'ArrowUp',arrowleft:'ArrowLeft',arrowdown:'ArrowDown',arrowright:'ArrowRight',shift:'ShiftLeft',control:'ControlLeft',' ':'Space'};const moveCode=aliases[key]||code;const movement=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];if(pressed){if(!game.classList.contains('hidden')&&roundState!=='result'){keys[code]=true;keys[moveCode]=true;if(key)keys[key]=true;if(movement.includes(moveCode))heldMovement.add(moveCode);if(moveCode==='Space')keys.Space=true;}if(active&&([...movement,'Space','ShiftLeft','ShiftRight','ControlLeft','ControlRight','Tab'].includes(moveCode)))e.preventDefault();if(active&&(code==='KeyR'||key==='r'))reload();if(active&&(code==='Tab'||key==='tab'))toggleScore(true);if(active&&(code==='Escape'||key==='escape')){e.preventDefault();openPause();}}else{keys[code]=false;keys[moveCode]=false;if(key)keys[key]=false;heldMovement.delete(moveCode);if(moveCode==='Space')keys.Space=false;if(code==='Tab'||key==='tab')toggleScore(false);}}
document.addEventListener('keydown',e=>handleGameKey(e,true),true);
document.addEventListener('keyup',e=>handleGameKey(e,false),true);
document.addEventListener('visibilitychange',()=>{if(document.hidden){keys={};heldMovement.clear();if(playerVelocity)playerVelocity.set(0,0,0)}});
document.addEventListener('mousemove',e=>{if(document.pointerLockElement!==renderer?.domElement)return;yaw-=e.movementX*.0021;pitch-=e.movementY*.0021;pitch=THREE.MathUtils.clamp(pitch,-1.25,1.25);camera.rotation.set(THREE.MathUtils.clamp(pitch+recoilPitch,-1.25,1.25),yaw+recoilYaw,0,'YXZ')});
document.addEventListener('mousedown',e=>{if(e.button===0&&active&&roundState==='live'){fireHeld=true;shoot()}});document.addEventListener('mouseup',e=>{if(e.button===0)fireHeld=false});window.addEventListener('blur',()=>{fireHeld=false});
function initScene(){
 scene=new THREE.Scene();scene.background=new THREE.Color(0x9aa3a1);scene.fog=new THREE.FogExp2(0x9aa3a1,.012);
 camera=new THREE.PerspectiveCamera(76,Math.max(1,viewport.clientWidth)/Math.max(1,viewport.clientHeight),.1,150);camera.position.set(0,1.7,17);camera.rotation.order='YXZ';
 const lowSpec=(navigator.deviceMemory&&navigator.deviceMemory<=4)||(navigator.hardwareConcurrency&&navigator.hardwareConcurrency<=4);lowSpecMode=!!lowSpec;
 const pixelRatio=Math.min(window.devicePixelRatio||1,lowSpec?1.15:1.6);
 renderer=new THREE.WebGLRenderer({antialias:false,powerPreference:'high-performance',alpha:false,stencil:false,depth:true});renderer.domElement.tabIndex=0;renderer.domElement.setAttribute('aria-label','PROJECT STRIKE game viewport');renderer.setPixelRatio(pixelRatio);renderer.setSize(Math.max(1,viewport.clientWidth),Math.max(1,viewport.clientHeight));renderer.shadowMap.enabled=!lowSpec;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=!lowSpec;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.18;viewport.appendChild(renderer.domElement);
 // Image-based environment lighting gives metal and glass subtle reflections. Keep it optional
 // so unsupported GPUs still get the complete playable scene.
 try{const pmrem=new THREE.PMREMGenerator(renderer);const env=pmrem.fromScene(new RoomEnvironment(),.04);scene.environment=env.texture;pmrem.dispose();}catch(error){console.warn('Environment reflections unavailable; using direct lighting.',error)}
 // Cinematic post-processing is optional: always retain the direct renderer as a safe fallback.
 composer=null;
 try{if(!lowSpec){const fx=new EffectComposer(renderer);fx.addPass(new RenderPass(scene,camera));fx.addPass(new UnrealBloomPass(new THREE.Vector2(viewport.clientWidth,viewport.clientHeight),.16,.38,.88));fx.addPass(new SMAAPass(viewport.clientWidth*pixelRatio,viewport.clientHeight*pixelRatio));fx.addPass(new OutputPass());composer=fx;}}catch(error){console.warn('Post-processing unavailable; using optimized direct rendering.',error);composer=null}
 scene.add(new THREE.HemisphereLight(0xdce8e7,0x343a35,1.35));const sun=new THREE.DirectionalLight(0xffdfb7,3.1);sun.position.set(-18,28,12);sun.castShadow=!lowSpec;const shadowSize=lowSpec?512:1536;sun.shadow.mapSize.set(shadowSize,shadowSize);sun.shadow.camera.left=-42;sun.shadow.camera.right=42;sun.shadow.camera.top=42;sun.shadow.camera.bottom=-42;sun.shadow.camera.near=.5;sun.shadow.camera.far=100;sun.shadow.bias=-.00015;sun.shadow.normalBias=.025;scene.add(sun);const fill=new THREE.DirectionalLight(0x9bb8d2,1.05);fill.position.set(24,12,-18);scene.add(fill);const warm=new THREE.PointLight(0xffbd78,38,34,2);warm.position.set(-20,5,-17);scene.add(warm);const cool=new THREE.PointLight(0x72b9d0,28,30,2);cool.position.set(20,5,-17);scene.add(cool);
 buildMap();buildMapDetails();buildWeapon();buildAtmosphere();window.addEventListener('resize',resize);last=performance.now();renderer.setAnimationLoop(tick);installMobileControls();
}
function box(x,y,z,w,h,d,m,collide=true){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;scene.add(o);if(collide)obstacles.push({x,y,z,w,h,d});return o}
function buildMap(){
 const concrete=mat(0x777d78),dark=mat(0x303a39),sand=mat(0xa1947d),metal=mat(0x465250,.42,.7),yellow=mat(0xb98d43),brick=mat(0x625d52),glass=new THREE.MeshStandardMaterial({color:0x8ca6a1,metalness:.65,roughness:.2,transparent:true,opacity:.38});
 const grain=document.createElement('canvas');grain.width=512;grain.height=512;const gx=grain.getContext('2d');gx.fillStyle='#777d74';gx.fillRect(0,0,512,512);for(let i=0;i<9000;i++){const v=75+Math.random()*65;gx.fillStyle='rgba('+v+','+v+','+Math.max(55,v-8)+','+(Math.random()*.16)+')';gx.fillRect(Math.random()*512,Math.random()*512,1+Math.random()*3,1+Math.random()*3)}const floorTex=new THREE.CanvasTexture(grain);floorTex.wrapS=floorTex.wrapT=THREE.RepeatWrapping;floorTex.repeat.set(8,8);floorTex.colorSpace=THREE.SRGBColorSpace;const floorMat=new THREE.MeshStandardMaterial({color:0x999b91,map:floorTex,roughness:.96});const floor=new THREE.Mesh(new THREE.PlaneGeometry(100,100),floorMat);floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
 const grid=new THREE.GridHelper(100,50,0x9ca397,0x8a9288);grid.position.y=.012;grid.material.opacity=.08;grid.material.transparent=true;scene.add(grid);
 // perimeter and industrial skyline
 box(0,3,-35,72,6,1.2,concrete);box(-36,3,0,1.2,6,72,concrete);box(36,3,0,1.2,6,72,concrete);box(0,3,36,72,6,1.2,concrete);
 // three-lane architecture: left A approach, central MID, right B approach
 // A SITE / west warehouse with open entry
 box(-25,2.8,-17,1,5.6,19,brick);box(-15,2.8,-25,21,5.6,1,brick);box(-15,2.8,-9,21,5.6,1,brick);
 box(-15,5.7,-17,21,.5,17,dark,false);box(-25,1,-17,1.2,2,5,metal,false);
 // B SITE / east loading bay
 box(25,2.8,-17,1,5.6,19,brick);box(15,2.8,-25,21,5.6,1,brick);box(15,2.8,-9,21,5.6,1,brick);
 box(15,5.7,-17,21,.5,17,dark,false);
 // mid courtyard walls and gate structures
 box(-8,2,-3,1,4,14,concrete);box(8,2,-3,1,4,14,concrete);
 box(-15,2,5,10,4,1,concrete);box(15,2,5,10,4,1,concrete);
 box(0,1.5,-11,8,3,1.2,dark);box(0,1.5,10,8,3,1.2,dark);
 // attacker/defender spawn architecture and protected corners
 box(-22,2,27,12,4,1,concrete);box(22,2,27,12,4,1,concrete);
 box(-29,2,18,1,4,12,concrete);box(29,2,18,1,4,12,concrete);
 // site containers, stacked crates, sandbag nests
 for(const [x,z,w,d,h] of [[-22,-17,4,3,2.3],[-13,-18,3,3,1.7],[-19,-27,5,2,1.5],[22,-17,4,3,2.3],[13,-18,3,3,1.7],[19,-27,5,2,1.5],[0,-2,3,3,1.8],[-13,12,5,2,1.2],[13,12,5,2,1.2],[-22,20,4,3,1.5],[22,20,4,3,1.5]])box(x,h/2,z,w,h,d,h>2?metal:sand);
 // upright cargo stacks and concrete barriers
 for(const [x,z] of [[-29,-3],[-12,-2],[12,-2],[29,-3],[-5,17],[5,17],[-30,9],[30,9]]){box(x,.7,z,2.4,1.4,2.4,dark);box(x,1.55,z,1.8,.3,1.8,yellow,false)}
 // steel barrels and light poles
 for(const [x,z] of [[-30,-21],[-10,-18],[10,-18],[30,-21],[-30,14],[30,14],[-6,25],[6,25]]){const b=new THREE.Mesh(new THREE.CylinderGeometry(.48,.48,1.3,12),metal);b.position.set(x,.65,z);b.castShadow=true;scene.add(b)}
 for(const x of [-32,-18,0,18,32]){box(x,4,-32,.18,8,.18,metal,false);box(x,7.7,-32,.8,.18,.8,yellow,false)}
 // overhead beams, industrial roof ribs and site markings
 for(const z of [-29,-5,19]){box(0,6.2,z,68,.22,.22,metal,false)}
 for(const [x,z,label] of [[-20,-17,'A'],[20,-17,'B']]){const pad=new THREE.Mesh(new THREE.CylinderGeometry(4.2,4.2,.08,32),mat(0x777d70));pad.position.set(x,.06,z);scene.add(pad);const ring=new THREE.Mesh(new THREE.TorusGeometry(3.7,.08,8,40),yellow);ring.rotation.x=Math.PI/2;ring.position.set(x,.13,z);scene.add(ring)}
 for(let z=-28;z<30;z+=7){const line=new THREE.Mesh(new THREE.BoxGeometry(.12,.015,3),yellow);line.position.set(0,.025,z);scene.add(line)}
}
function buildMapDetails(){
 const steel=mat(0x394847,.48,.72),edge=mat(0x78827a,.4,.68),black=mat(0x171f21,.78,.25),hazard=mat(0xb28a43,.72,.12),glass=new THREE.MeshPhysicalMaterial({color:0x6c9b9d,roughness:.12,metalness:.4,transparent:true,opacity:.42});
 const detailGeometryCache=new Map(),detailBatches=new Map(),detailTransform=new THREE.Object3D();const add=(geo,m,x,y,z,rx=0,ry=0,rz=0)=>{const key=geo.type+JSON.stringify(geo.parameters||{});const cached=detailGeometryCache.get(key);if(cached){geo.dispose();geo=cached;}else detailGeometryCache.set(key,geo);const batchKey=key+'|'+m.uuid;let batch=detailBatches.get(batchKey);if(!batch){batch={geometry:geo,material:m,matrices:[]};detailBatches.set(batchKey,batch);}detailTransform.position.set(x,y,z);detailTransform.rotation.set(rx,ry,rz);detailTransform.scale.set(1,1,1);detailTransform.updateMatrix();batch.matrices.push(detailTransform.matrix.clone());};
 // Repeated steel ribs, service panels and recessed door frames give the sites real scale.
 for(const z of [-35.58,35.58])for(let x=-33;x<=33;x+=2.6){add(new THREE.BoxGeometry(.075,5.7,.12),edge,x,2.9,z);if(x%5.2<1)add(new THREE.BoxGeometry(2.3,.12,.16),steel,x,5.35,z);}
 for(const x of [-35.58,35.58])for(let z=-33;z<=33;z+=2.6)add(new THREE.BoxGeometry(.12,5.7,.075),edge,x,2.9,z);
 // Warehouse shutter slats, lintels, vents and utility conduits.
 for(const x of [-25,25]){const z=-17;for(let y=.45;y<4.5;y+=.34)add(new THREE.BoxGeometry(7.2,.055,.11),edge,x,y,z+5.1);add(new THREE.BoxGeometry(7.8,.22,.35),steel,x,4.8,z+5.1);for(let y=1.1;y<3.8;y+=.65){add(new THREE.BoxGeometry(1.15,.42,.12),black,x-4.8,y,z+5.05);add(new THREE.BoxGeometry(1.15,.42,.12),black,x+4.8,y,z+5.05)}}
 for(const [x,z] of [[-29,-17],[-11,-17],[11,-17],[29,-17],[-29,17],[29,17]]){add(new THREE.BoxGeometry(1.1,.12,.42),steel,x,4.4,z);for(let n=0;n<5;n++)add(new THREE.BoxGeometry(.06,.72,.38),edge,x-.4+n*.2,3.95,z);}
 // Corrugated cargo containers and reinforced corner castings.
 for(const [x,z] of [[-22,-17],[22,-17],[-13,-18],[13,-18],[-19,-27],[19,-27]])for(let n=0;n<13;n++){const xx=x-1.85+n*.31;add(new THREE.BoxGeometry(.045,1.8,.07),edge,xx,1.18,z-1.53);}
 // Industrial pipes, overhead cable trays, junction boxes and CCTV housings.
 for(const x of [-31,-18,18,31]){add(new THREE.CylinderGeometry(.09,.09,27,10),steel,x,3.7,-2,Math.PI/2,0,0);for(const z of [-28,-15,-2,11,24])add(new THREE.BoxGeometry(.42,.42,.35),black,x,3.7,z);}
 for(const z of [-30,-7,17,30]){add(new THREE.CylinderGeometry(.055,.055,64,8),steel,0,6.5,z,0,0,Math.PI/2);for(const x of [-30,-15,0,15,30])add(new THREE.BoxGeometry(.22,.2,.22),black,x,6.25,z);}
 for(const [x,z,rot] of [[-33,-12,.35],[33,-12,-.35],[-33,20,.35],[33,20,-.35]]){const cam=add(new THREE.BoxGeometry(.42,.22,.3),black,x,4.8,z,0,rot,0);add(new THREE.CylinderGeometry(.07,.07,.12,12),glass,x,4.72,z+.16,Math.PI/2,0,0);}
 // Floor drain grates and painted hazard chevrons near both site entrances.
 for(const [x,z] of [[-25,-7],[25,-7],[-25,-27],[25,-27]]){add(new THREE.BoxGeometry(2.2,.025,.75),black,x,.025,z);for(let n=0;n<7;n++)add(new THREE.BoxGeometry(.035,.03,.72),edge,x-.9+n*.3,.045,z);}
 for(const x of [-9,9]){add(new THREE.CylinderGeometry(.18,.18,2.5,12),steel,x,1.25,0);add(new THREE.TorusGeometry(.24,.045,8,20),hazard,x,2.4,0,Math.PI/2,0,0);}
 // Batch repeated static detail meshes into instanced draws to reduce CPU and GPU submissions.
 for(const batch of detailBatches.values()){const instanced=new THREE.InstancedMesh(batch.geometry,batch.material,batch.matrices.length);instanced.instanceMatrix.setUsage(THREE.StaticDrawUsage);for(let i=0;i<batch.matrices.length;i++)instanced.setMatrixAt(i,batch.matrices[i]);instanced.castShadow=false;instanced.receiveShadow=false;scene.add(instanced);}
}
let dustPoints=null,dustPositions=null;
function buildAtmosphere(){
 const count=850;dustPositions=new Float32Array(count*3);for(let i=0;i<count;i++){dustPositions[i*3]=(Math.random()-.5)*68;dustPositions[i*3+1]=.3+Math.random()*8;dustPositions[i*3+2]=(Math.random()-.5)*68;}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(dustPositions,3));const points=new THREE.Points(geo,new THREE.PointsMaterial({color:0xd8d4c5,size:.035,transparent:true,opacity:.32,depthWrite:false,sizeAttenuation:true}));scene.add(points);dustPoints=points;
 // Ground grime, spent shell casings, broken concrete and low industrial warning lights.
 const grit=mat(0x454943,.98),rust=mat(0x76553d,.88,.18),rubber=mat(0x181d1c,.96);
 for(let i=0;i<95;i++){const x=(Math.random()-.5)*64,z=(Math.random()-.5)*64;if(Math.abs(x)<9&&Math.abs(z)<8)continue;const g=new THREE.Mesh(new THREE.DodecahedronGeometry(.08+Math.random()*.2,0),Math.random()>.5?grit:rust);g.position.set(x,.035+Math.random()*.06,z);g.rotation.set(Math.random(),Math.random()*6,Math.random());g.scale.y=.35;g.castShadow=true;scene.add(g);}
 for(const [x,z] of [[-30,-29],[-10,-29],[10,-29],[30,-29],[-30,29],[30,29]]){const lamp=new THREE.PointLight(0xffbd79,13,13,2);lamp.position.set(x,4.8,z);scene.add(lamp);const fixture=new THREE.Mesh(new THREE.BoxGeometry(.7,.12,.7),mat(0x222b2b,.4,.7));fixture.position.set(x,5.8,z);scene.add(fixture);}
 // Concrete surface micro-detail.
 const canvas=document.createElement('canvas');canvas.width=canvas.height=512;const ctx=canvas.getContext('2d');ctx.fillStyle='#888780';ctx.fillRect(0,0,512,512);for(let i=0;i<18000;i++){const n=Math.floor(70+Math.random()*125);ctx.fillStyle='rgba('+n+','+n+','+Math.max(60,n-5)+','+(Math.random()*.22)+')';ctx.fillRect(Math.random()*512,Math.random()*512,1+Math.random()*2,1+Math.random()*3);}for(let i=0;i<90;i++){ctx.strokeStyle='rgba(38,42,40,'+(Math.random()*.18)+')';ctx.lineWidth=.5+Math.random()*2;ctx.beginPath();const x=Math.random()*512,y=Math.random()*512;ctx.moveTo(x,y);ctx.lineTo(x+(Math.random()-.5)*70,y+Math.random()*55);ctx.stroke();}
 const surface=new THREE.CanvasTexture(canvas);surface.wrapS=surface.wrapT=THREE.RepeatWrapping;surface.repeat.set(2,2);surface.colorSpace=THREE.SRGBColorSpace;
 scene.traverse(o=>{if(o.isMesh&&o.material&&o.material.color&&o.material.color.getHex()===0x777d78){o.material.map=surface;o.material.bumpMap=surface;o.material.bumpScale=.12;o.material.roughness=.97;o.material.needsUpdate=true;}});
}
function buildWeapon(){
 weapon=new THREE.Group();
 if(weaponModel){const model=weaponModel.scene.clone(true);const bounds=new THREE.Box3().setFromObject(model),center=bounds.getCenter(new THREE.Vector3());model.position.sub(center);model.scale.setScalar(.92);model.rotation.y=Math.PI;model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});weapon.add(model);weapon.userData.realModel=true;}
 else {const gun=mat(0x252d30,.42,.7),edge=mat(0x59615e,.38,.72),grip=mat(0x151a1c,.9),glass=new THREE.MeshStandardMaterial({color:0x111b1d,metalness:.8,roughness:.18});const part=(geo,m,x,y,z)=>{const o=new THREE.Mesh(geo,m);o.position.set(x,y,z);weapon.add(o);return o};part(new THREE.BoxGeometry(.19,.19,.85),gun,.34,-.28,-.66);part(new THREE.BoxGeometry(.22,.1,.55),edge,.34,-.17,-.68);part(new THREE.CylinderGeometry(.045,.045,.8,10),gun,.34,-.27,-1.17).rotation.x=Math.PI/2;part(new THREE.BoxGeometry(.16,.28,.2),grip,.34,-.48,-.42);part(new THREE.BoxGeometry(.13,.28,.24),grip,.34,-.48,-.84);part(new THREE.BoxGeometry(.22,.09,.18),edge,.34,-.08,-.52);part(new THREE.BoxGeometry(.12,.07,.25),glass,.34,-.06,-.7);const handmat=mat(0x8a755e);part(new THREE.BoxGeometry(.17,.16,.3),handmat,.12,-.44,-.35);}
 muzzle=new THREE.PointLight(0xffa34c,0,5);muzzle.position.set(weaponModel?0:.34,weaponModel?-.02:-.26,weaponModel?-.48:-1.62);weapon.add(muzzle);muzzleFlash=new THREE.Mesh(new THREE.ConeGeometry(.075,.34,8),new THREE.MeshBasicMaterial({color:0xffc36b,transparent:true,opacity:.95,blending:THREE.AdditiveBlending,depthWrite:false}));muzzleFlash.rotation.x=-Math.PI/2;muzzleFlash.position.copy(muzzle.position);muzzleFlash.visible=false;weapon.add(muzzleFlash);
 camera.add(weapon);weapon.position.set(.34,-.32,-.55);scene.add(camera);
}
function createProceduralOperator(team,index){
 const group=new THREE.Group(),palette=[0x52685d,0x454e69,0x6b5145,0x4b6570,0x66516d,0x62634f,0x81513b,0x3e6672,0x527487,0x694654],accent=team==='enemy'?0x653c35:palette[index%palette.length],armor=team==='enemy'?0x252a2d:0x20292b;
 const uniform=mat(accent),vest=mat(armor),dark=mat(0x171e21),skin=mat([0xb58d70,0x80614e,0xc49b7a,0x9b765e][index%4]),metal=mat(0x77817d,.65,.42),visor=mat(team==='enemy'?0xe16b55:0x83c4bd,.28,.25);
 const mesh=(geo,material,x,y,z,rx=0,ry=0,rz=0)=>{const m=new THREE.Mesh(geo,material);m.position.set(x,y,z);m.rotation.set(rx,ry,rz);m.castShadow=true;m.receiveShadow=true;group.add(m);return m};
 const torso=mesh(new THREE.CapsuleGeometry(.34,.66,6,10),uniform,0,1.08,0);
 mesh(new THREE.BoxGeometry(.64,.58,.34),vest,0,1.16,.055);
 mesh(new THREE.BoxGeometry(.39,.23,.37),dark,0,1.42,.04);
 mesh(new THREE.BoxGeometry(.23,.32,.055),metal,0,1.18,.24);
 for(let n=0;n<3;n++)mesh(new THREE.BoxGeometry(.11,.13,.045),dark,(n-1)*.14,1.12,.275);
 const head=mesh(new THREE.SphereGeometry(.22,16,12),skin,0,1.72,0);
 mesh(new THREE.SphereGeometry(.255,16,10,0,Math.PI*2,0,Math.PI*.56),team==='enemy'?mat(0x382b29):mat(index%2?0x293b3c:0x303735),0,1.83,0);
 mesh(new THREE.BoxGeometry(.34,.095,.075),visor,0,1.72,.19);
 mesh(new THREE.BoxGeometry(.3,.1,.12),dark,0,1.61,.17);
 // articulated tactical rig: independent shoulder, elbow, hip and knee pivots
 const rig={arms:[],legs:[]};
 for(const side of [-1,1]){
  mesh(new THREE.SphereGeometry(.2,16,12),vest,side*.43,1.36,.015,0,0,side*.1);
  const arm=new THREE.Group();arm.position.set(side*.43,1.34,.035);group.add(arm);
  const upper=new THREE.Mesh(new THREE.CapsuleGeometry(.105,.27,6,10),uniform);upper.position.set(side*.025,-.19,.035);upper.rotation.z=side*.08;upper.castShadow=true;arm.add(upper);
  const elbow=new THREE.Mesh(new THREE.SphereGeometry(.105,12,10),dark);elbow.position.set(side*.045,-.38,.07);arm.add(elbow);
  const fore=new THREE.Mesh(new THREE.CapsuleGeometry(.085,.25,6,10),vest);fore.position.set(side*.045,-.54,.105);fore.rotation.z=-side*.08;fore.castShadow=true;arm.add(fore);
  const glove=new THREE.Mesh(new THREE.BoxGeometry(.15,.13,.17),dark);glove.position.set(side*.045,-.71,.14);arm.add(glove);
  rig.arms.push(arm);
  const leg=new THREE.Group();leg.position.set(side*.19,.72,0);group.add(leg);
  const thigh=new THREE.Mesh(new THREE.CapsuleGeometry(.135,.31,6,10),uniform);thigh.position.y=-.2;thigh.castShadow=true;leg.add(thigh);
  const knee=new THREE.Mesh(new THREE.BoxGeometry(.23,.19,.23),metal);knee.position.set(0,-.41,.1);leg.add(knee);
  const shin=new THREE.Mesh(new THREE.CapsuleGeometry(.105,.29,6,10),vest);shin.position.set(0,-.59,.015);shin.castShadow=true;leg.add(shin);
  const boot=new THREE.Mesh(new THREE.BoxGeometry(.23,.14,.36),dark);boot.position.set(0,-.79,.095);leg.add(boot);
  rig.legs.push(leg);
 }
 // field pack and radio antenna
 mesh(new THREE.BoxGeometry(.48,.58,.22),dark,0,1.18,-.23);
 mesh(new THREE.BoxGeometry(.28,.22,.08),metal,0,1.35,-.36);
 mesh(new THREE.CylinderGeometry(.012,.012,.38,6),dark,-.17,1.72,-.3,0,0,-.12);
 // rifle held across the chest with stock, receiver and barrel
 mesh(new THREE.BoxGeometry(.13,.14,.58),dark,.27,1.08,.36,0,0,-.18);
 mesh(new THREE.BoxGeometry(.09,.09,.55),metal,.27,1.1,.75,0,0,0);
 mesh(new THREE.BoxGeometry(.12,.19,.18),vest,.27,1.08,.31);
 mesh(new THREE.BoxGeometry(.1,.23,.13),dark,.27,.91,.39,-.2);
 // extra field gear: magazine pouches, knee guards, radio and reinforced boots
 for(let n=0;n<3;n++)mesh(new THREE.BoxGeometry(.13,.16,.09),dark,(n-1)*.16,.98,.245);
 for(const side of [-1,1]){mesh(new THREE.SphereGeometry(.15,12,8),metal,side*.2,.36,.12);mesh(new THREE.BoxGeometry(.22,.12,.24),vest,side*.2,.56,.08);}
 mesh(new THREE.BoxGeometry(.16,.34,.12),dark,-.39,1.05,-.12);mesh(new THREE.BoxGeometry(.16,.34,.12),dark,.39,1.05,-.12);
 const bar=new THREE.Mesh(new THREE.PlaneGeometry(.85,.08),new THREE.MeshBasicMaterial({color:team==='enemy'?0xe45b4e:0x5ac49b,side:THREE.DoubleSide}));bar.position.y=2.18;group.add(bar);
 const tiers=[{name:'RECRUIT',detect:21,accuracy:.32,fireRate:1.75,speed:2.05,aggression:.35,damageRoll:7},{name:'REGULAR',detect:26,accuracy:.43,fireRate:1.4,speed:2.35,aggression:.52,damageRoll:9},{name:'VETERAN',detect:30,accuracy:.55,fireRate:1.18,speed:2.7,aggression:.68,damageRoll:11},{name:'ELITE',detect:34,accuracy:.66,fireRate:1.02,speed:2.95,aggression:.78,damageRoll:13},{name:'ELITE',detect:36,accuracy:.7,fireRate:.95,speed:3.05,aggression:.84,damageRoll:14}];const aiProfile=tiers[index%tiers.length];group.userData={team,index,hp:100,alive:true,shoot:Math.random()*1.2,think:0,waypoint:new THREE.Vector3(),bar,body:torso,respawn:0,damageFlash:0,rig,gait:Math.random()*6,prevPos:new THREE.Vector3(),aiProfile,lastKnown:new THREE.Vector3(),coverTarget:null,coverThink:0,strafeClock:0,strafeDir:1};group.userData.prevPos.copy(group.position);
 return group;
}
function createOperator(team,index){const unit=createProceduralOperator(team,index);unit.traverse(o=>{if(o.isMesh){o.userData.unit=unit;if(team==='enemy')enemyMeshes.push(o)}});return unit;}
function removeUnit(unit){scene.remove(unit);unit.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material.dispose();}});}
function createOperatorLegacy(team,index){
 const modelIndex=team==='enemy'?(index+5)%10:(selectedAgent+index)%10;
 const gltf=operatorModels[modelIndex];
 if(!gltf)return createProceduralOperator(team,index);
 const group=new THREE.Group(),model=cloneSkinnedModel(gltf.scene);
 const bounds=new THREE.Box3().setFromObject(model),height=Math.max(.1,bounds.max.y-bounds.min.y);
 const scale=1.82/height;model.scale.setScalar(scale);model.position.y=-bounds.min.y*scale;
 model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;if(o.material){const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach(m=>{m.roughness=Math.max(.55,m.roughness??.8);m.metalness=Math.min(.35,m.metalness??0)})}}});
 group.add(model);
 // Compact original rifle prop, aligned across the operator's chest.
 const rifle=new THREE.Group(),gun=mat(0x20282a,.38,.72),steel=mat(0x56615f,.34,.78),rubber=mat(0x111719,.9);
 const part=(geo,m,x,y,z)=>{const o=new THREE.Mesh(geo,m);o.position.set(x,y,z);o.castShadow=true;rifle.add(o);return o};
 part(new THREE.BoxGeometry(.13,.14,.62),gun,0,0,0);
 part(new THREE.BoxGeometry(.09,.09,.42),steel,0,.035,-.47);
 part(new THREE.CylinderGeometry(.025,.025,.48,8),gun,0,.02,-.79).rotation.x=Math.PI/2;
 part(new THREE.BoxGeometry(.12,.22,.16),rubber,0,-.16,.12);
 part(new THREE.BoxGeometry(.1,.18,.13),rubber,0,-.16,-.22);
 rifle.position.set(.26,1.12,.36);rifle.rotation.x=-.08;rifle.rotation.z=-.12;group.add(rifle);
 const mixer=new THREE.AnimationMixer(model),clips=gltf.animations||[];
 const idleClip=clips.find(c=>/idle|stand/i.test(c.name))||clips[0];
 const walkClip=clips.find(c=>/walk/i.test(c.name))||idleClip;
 const runClip=clips.find(c=>/run|sprint/i.test(c.name))||walkClip;
 const actions={idle:idleClip?mixer.clipAction(idleClip):null,walk:walkClip?mixer.clipAction(walkClip):null,run:runClip?mixer.clipAction(runClip):null};
 if(actions.idle)actions.idle.play();
 const bar=new THREE.Mesh(new THREE.PlaneGeometry(.85,.07),new THREE.MeshBasicMaterial({color:team==='enemy'?0xe45b4e:0x5ac49b,side:THREE.DoubleSide}));
 bar.position.y=2.12;group.add(bar);
 group.userData={team,index,hp:100,alive:true,shoot:Math.random()*1.2,think:0,waypoint:new THREE.Vector3(),bar,body:model,respawn:0,damageFlash:0,rig:null,gait:Math.random()*6,prevPos:new THREE.Vector3(),mixer,actions,currentAction:'idle',model:true,modelRoot:model,modelBaseY:model.position.y};
 return group;
}
function darkMat(){return mat(0x252c2b)}
function spawnTeams(){enemyMeshes.length=0;if(gameMode==='PRACTICE'){for(const u of allUnits)removeUnit(u);allUnits=[];allies=[];enemies=[];for(let i=0;i<8;i++){const t=createOperator('enemy',i);t.position.set(-21+(i%4)*14,0,-12-Math.floor(i/4)*13);scene.add(t);enemies.push(t);allUnits.push(t)}return}if(gameMode==='DEATHMATCH'){for(const u of allUnits)removeUnit(u);allUnits=[];allies=[];enemies=[];for(let i=0;i<9;i++){const b=createOperator('enemy',i);b.position.set(-27+(i%3)*27,0,-24+Math.floor(i/3)*18);scene.add(b);enemies.push(b);allUnits.push(b)}return}
 for(const u of allUnits)removeUnit(u);allUnits=[];allies=[];enemies=[];
 const allySpawns=[[-7,20],[-2,19],[3,20],[8,19]],enemySpawns=[[-5,-25],[0,-27],[5,-25],[-10,-28],[10,-28]];
 for(let i=0;i<4;i++){const a=createOperator('ally',i);a.position.set(allySpawns[i][0],0,allySpawns[i][1]);a.rotation.y=Math.PI;scene.add(a);allies.push(a);allUnits.push(a)}
 for(let i=0;i<5;i++){const b=createOperator('enemy',i);b.position.set(enemySpawns[i][0],0,enemySpawns[i][1]);b.rotation.y=0;scene.add(b);enemies.push(b);allUnits.push(b)}
}
function prepareRound(){spawnTeams();playerVelocity.set(0,0,0);jumpVelocity=0;jumpHeight=0;playerEyeHeight=1.68;camera.position.set(0,1.68,30);camera.userData.targetFov=76;camera.fov=76;camera.updateProjectionMatrix();yaw=0;pitch=0;keys={};heldMovement.clear();camera.rotation.set(0,0,0,'YXZ');hp=100;armor=50;ammo=30;reserve=gameMode==='PRACTICE'?9999:120;roundLeft=gameMode==='DEATHMATCH'?300:gameMode==='PRACTICE'?9999:120;roundState='prep';roundClock=0;updateHUD();$('#phaseLabel').textContent=gameMode==='PRACTICE'?'TRAINING // TARGET COURSE':gameMode==='DEATHMATCH'?'DEATHMATCH // 20 ELIMINATIONS':'ROUND '+String(round).padStart(2,'0')+' · PREPARE TO DEPLOY';$('#objectiveText').textContent=gameMode==='PRACTICE'?'SHOOT THE TARGETS · NO DAMAGE':gameMode==='DEATHMATCH'?'FIRST TO 20 ELIMINATIONS':'ELIMINATE THE HOSTILE TEAM';}
function startRound(){roundState='live';roundClock=0;$('#phaseLabel').textContent=gameMode==='PRACTICE'?'TRAINING RANGE // LIVE':gameMode==='DEATHMATCH'?'DEATHMATCH // LIVE':'ROUND '+String(round).padStart(2,'0')+' · LIVE ENGAGEMENT';toast(gameMode==='PRACTICE'?'RANGE ACTIVE':gameMode==='DEATHMATCH'?'HUNT THE HOSTILES':'HOSTILES IN THE SECTOR');}
function updateHUD(){$('#hp').innerHTML=hp+' <small>HP</small>';$('#armor').textContent=armor;$('#healthFill').style.width=hp+'%';$('#ammo').innerHTML=ammo+' <small>/ '+reserve+'</small>';$('#killCount').textContent=String(kills).padStart(2,'0');$('#deathCount').textContent=String(deaths).padStart(2,'0');$('#roundScore').textContent='YOUR TEAM '+allyRounds+' — '+enemyRounds+' HOSTILES';}
function initAudio(){try{audioCtx??=new (window.AudioContext||window.webkitAudioContext)();if(audioCtx.state==='suspended')audioCtx.resume();if(!audioMaster){audioMaster=audioCtx.createGain();audioMaster.gain.value=sound?.82:0;audioCompressor=audioCtx.createDynamicsCompressor();audioCompressor.threshold.value=-20;audioCompressor.knee.value=18;audioCompressor.ratio.value=4;audioCompressor.attack.value=.004;audioCompressor.release.value=.18;audioMaster.connect(audioCompressor);audioCompressor.connect(audioCtx.destination)}return true}catch{return false}}
function updateAudioListener(){if(!audioCtx||!camera)return;const l=audioCtx.listener,dir=new THREE.Vector3();camera.getWorldDirection(dir);const t=audioCtx.currentTime;try{l.positionX.setTargetAtTime(camera.position.x,t,.025);l.positionY.setTargetAtTime(camera.position.y,t,.025);l.positionZ.setTargetAtTime(camera.position.z,t,.025);l.forwardX.setTargetAtTime(dir.x,t,.025);l.forwardY.setTargetAtTime(dir.y,t,.025);l.forwardZ.setTargetAtTime(dir.z,t,.025);l.upX.setTargetAtTime(0,t,.025);l.upY.setTargetAtTime(1,t,.025);l.upZ.setTargetAtTime(0,t,.025)}catch{l.setPosition?.(camera.position.x,camera.position.y,camera.position.z);l.setOrientation?.(dir.x,dir.y,dir.z,0,1,0)}}
function audioPan(position){if(!initAudio())return audioMaster;const p=audioCtx.createPanner();p.panningModel='HRTF';p.distanceModel='inverse';p.refDistance=2;p.maxDistance=90;p.rolloffFactor=1.25;if(position){p.positionX.setValueAtTime(position.x,audioCtx.currentTime);p.positionY.setValueAtTime(position.y??0,audioCtx.currentTime);p.positionZ.setValueAtTime(position.z,audioCtx.currentTime)}p.connect(audioMaster);return p}
function audioNoise(duration,filterType,cutoff,gain,position,rate=1){if(!sound||!initAudio()||audioVoices>48)return;const t=audioCtx.currentTime,len=Math.max(1,Math.floor(audioCtx.sampleRate*duration)),buffer=audioCtx.createBuffer(1,len,audioCtx.sampleRate),data=buffer.getChannelData(0);for(let i=0;i<len;i++)data[i]=(Math.random()*2-1)*Math.pow(1-i/len,2);const src=audioCtx.createBufferSource(),filter=audioCtx.createBiquadFilter(),amp=audioCtx.createGain(),pan=audioPan(position);src.buffer=buffer;src.playbackRate.value=rate;filter.type=filterType;filter.frequency.setValueAtTime(cutoff,t);amp.gain.setValueAtTime(Math.max(.0001,gain),t);amp.gain.exponentialRampToValueAtTime(.0001,t+duration);src.connect(filter);filter.connect(amp);amp.connect(pan);src.onended=()=>{audioVoices=Math.max(0,audioVoices-1);src.disconnect();filter.disconnect();amp.disconnect();pan.disconnect()};audioVoices++;src.start(t);src.stop(t+duration)}
function audioTone(freq,endFreq,duration,wave,gain,position,filterFreq=4200){if(!sound||!initAudio()||audioVoices>48)return;const t=audioCtx.currentTime,o=audioCtx.createOscillator(),filter=audioCtx.createBiquadFilter(),amp=audioCtx.createGain(),pan=audioPan(position);o.type=wave;o.frequency.setValueAtTime(freq,t);o.frequency.exponentialRampToValueAtTime(Math.max(1,endFreq),t+duration);filter.type='lowpass';filter.frequency.setValueAtTime(filterFreq,t);filter.frequency.exponentialRampToValueAtTime(Math.max(100,filterFreq*.22),t+duration);amp.gain.setValueAtTime(Math.max(.0001,gain),t);amp.gain.exponentialRampToValueAtTime(.0001,t+duration);o.connect(filter);filter.connect(amp);amp.connect(pan);o.onended=()=>{audioVoices=Math.max(0,audioVoices-1);o.disconnect();filter.disconnect();amp.disconnect();pan.disconnect()};audioVoices++;o.start(t);o.stop(t+duration)}
function startAmbience(){if(!sound||audioAmbience||!initAudio())return;const len=audioCtx.sampleRate*3,buffer=audioCtx.createBuffer(1,len,audioCtx.sampleRate),data=buffer.getChannelData(0);for(let i=0;i<len;i++)data[i]=(Math.random()*2-1)*.32;const src=audioCtx.createBufferSource(),filter=audioCtx.createBiquadFilter(),gain=audioCtx.createGain(),lfo=audioCtx.createOscillator(),lfoGain=audioCtx.createGain();src.buffer=buffer;src.loop=true;filter.type='lowpass';filter.frequency.value=520;filter.Q.value=.35;gain.gain.value=.035;lfo.type='sine';lfo.frequency.value=.12;lfoGain.gain.value=130;lfo.connect(lfoGain);lfoGain.connect(filter.frequency);src.connect(filter);filter.connect(gain);gain.connect(audioMaster);src.start();lfo.start();audioAmbience={src,lfo,filter,gain}}
function soundShot(enemy=false,position=null){const p=position||camera?.position;if(!sound)return;audioTone(enemy?112:185,enemy?34:48,.19,'sawtooth',enemy?.075:.15,p,enemy?1250:2600);audioNoise(.105,'highpass',enemy?650:1050,enemy?.12:.2,p,enemy?.85:1.05);audioNoise(.045,'bandpass',2400,.055,p,1.4)}
function playReloadSound(){if(!sound)return;const p=camera?.position;audioNoise(.12,'bandpass',1250,.075,p,.72);setTimeout(()=>audioNoise(.16,'bandpass',720,.09,p,.62),390);setTimeout(()=>{audioNoise(.075,'highpass',3400,.075,p,1.3);audioTone(680,280,.1,'triangle',.035,p,2800)},980)}
function playFootstep(position,sprint=false,enemy=false){if(!sound)return;audioNoise(sprint?.105:.13,'lowpass',sprint?260:190,enemy?.065:sprint?.105:.085,position,sprint?1.18:.82);audioNoise(.035,'highpass',enemy?850:1150,enemy?.025:.035,position,1.1)}
function playImpactSound(position){audioNoise(.075,'bandpass',1450,.09,position,.8);audioTone(230,85,.085,'triangle',.035,position,850)}
function playExplosionSound(position,radius=3){audioNoise(.72,'lowpass',520,.34,position,.55);audioNoise(.24,'highpass',950,.17,position,.72);audioTone(74,25,.58,'sine',.23,position,260);setTimeout(()=>audioNoise(.38,'lowpass',310,.12,position,.42),110)}
function playEnemyVocal(position,death=false){audioTone(death?155:280,death?62:190,death?.48:.18,'sawtooth',death?.075:.035,position,death?550:1200);audioNoise(death?.2:.07,'bandpass',death?430:1500,death?.045:.018,position,.72)}
function reload(){if(!active||ammo===30||reserve<=0||reloadAt>0)return;reloadAt=1.65;reloadProgress=0;fireHeld=false;playReloadSound();toast('RELOADING');}

function doReload(){const n=Math.min(30-ammo,reserve);ammo+=n;reserve-=n;reloadAt=0;reloadProgress=0;updateHUD();toast('MAGAZINE READY')}
function spawnImpact(point,normal=new THREE.Vector3(0,1,0),color=0xffc36b){playImpactSound(point);if(particles.length>90){const old=particles.shift();scene.remove(old.mesh);old.mesh.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose()});}const group=new THREE.Group();group.position.copy(point);for(let i=0;i<(lowSpecMode?4:6);i++){const material=new THREE.MeshBasicMaterial({color,transparent:true,opacity:1});const bit=new THREE.Mesh(new THREE.SphereGeometry(.018+Math.random()*.025,6,5),material);bit.position.set((Math.random()-.5)*.14,(Math.random()-.5)*.14,(Math.random()-.5)*.14);group.add(bit)}scene.add(group);particles.push({mesh:group,life:.3,maxLife:.3,velocity:normal.clone().multiplyScalar(1.1).add(new THREE.Vector3((Math.random()-.5)*2.8,Math.random()*2.2,(Math.random()-.5)*2.8))});}
function spawnExplosion(point,radius=3,color=0xff873c){playExplosionSound(point,radius);while(particles.length>=(lowSpecMode?12:24)){const old=particles.shift();scene.remove(old.mesh);old.mesh.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose()});}const group=new THREE.Group();group.position.copy(point);const core=new THREE.Mesh(new THREE.SphereGeometry(.28,10,8),new THREE.MeshBasicMaterial({color:0xffd18a,transparent:true,opacity:.95}));group.add(core);for(let i=0;i<(lowSpecMode?9:14);i++){const material=new THREE.MeshBasicMaterial({color:i%3===0?0x4c4b48:color,transparent:true,opacity:.82,depthWrite:false});const puff=new THREE.Mesh(new THREE.SphereGeometry(.12+Math.random()*.22,7,6),material);puff.position.set((Math.random()-.5)*.9,(Math.random()-.5)*.65,(Math.random()-.5)*.9);group.add(puff)}scene.add(group);particles.push({mesh:group,life:.85,maxLife:.85,velocity:new THREE.Vector3(0,.65,0),expansion:radius});screenShake=Math.max(screenShake,.22);const light=new THREE.PointLight(0xff9a52,lowSpecMode?18:26,radius*4,2);light.position.copy(point);scene.add(light);transientLights.push({light,life:.18});}
function shoot(){if(performance.now()<fireAt||reloadAt>0)return;if(gameMode==='PRACTICE'&&ammo<=0){ammo=30;reserve=9999}if(ammo<=0){fireHeld=false;toast('MAGAZINE EMPTY · PRESS R');return}fireAt=performance.now()+105;ammo--;shots++;soundShot();weaponKick=Math.min(weaponKick+.105,.28);recoilPitch=Math.min(recoilPitch+.012,.085);screenShake=Math.max(screenShake,.035);recoilYaw+=(Math.random()-.5)*.009;if(muzzle)muzzle.intensity=22;if(muzzleFlash){muzzleFlash.visible=true;muzzleFlash.rotation.z=Math.random()*6.28;muzzleFlash.scale.setScalar(.75+Math.random()*.6);clearTimeout(muzzleFlash.userData.hideTimer);muzzleFlash.userData.hideTimer=setTimeout(()=>{if(muzzleFlash)muzzleFlash.visible=false},55)}$('#crosshair').style.transform='translate(-50%,-50%) scale(1.28)';setTimeout(()=>$('#crosshair').style.transform='translate(-50%,-50%) scale(1)',85);
 ray.setFromCamera(new THREE.Vector2((Math.random()-.5)*.003,(Math.random()-.5)*.003),camera);const hit=ray.intersectObjects(enemyMeshes,false)[0];let wallDistance=Infinity;for(const obstacle of obstacles)wallDistance=Math.min(wallDistance,rayBoxDistance(ray.ray.origin,ray.ray.direction,obstacle));if(wallDistance<65&&(!hit||wallDistance<hit.distance)){const point=ray.ray.at(wallDistance,new THREE.Vector3());spawnImpact(point,new THREE.Vector3(0,1,0),0xffa65c)}else if(hit&&hit.distance<65){const unit=hit.object.userData.unit;if(unit&&unit.userData.alive){const headshot=hit.point.y>unit.position.y+1.48;damageUnit(unit,headshot?100:42,false);spawnImpact(hit.point,hit.face?.normal||new THREE.Vector3(0,1,0),headshot?0xffe08a:0xffa65c);$('#hitMarker').classList.add('show');$('#hitMarker').classList.toggle('headshot',headshot);setTimeout(()=>{$('#hitMarker').classList.remove('show','headshot')},120)}}updateHUD()}
function damageUnit(u,amount,byEnemy){if(!u.userData.alive)return;if(Math.random()<.28)playEnemyVocal(u.position,false);u.userData.hp-=amount;u.userData.bar.scale.x=Math.max(.01,u.userData.hp/100);u.userData.damageFlash=.12;if(u.userData.hp<=0){playEnemyVocal(u.position,true);u.userData.alive=false;u.visible=false;if(gameMode==='PRACTICE'||gameMode==='DEATHMATCH')u.userData.respawn=gameMode==='PRACTICE'?1.2:2.4;if(u.userData.team==='enemy'){if(!byEnemy){kills++;showKillFeed('HOSTILE-'+(enemies.indexOf(u)+1),false)}}else deaths++;checkRound()} }
function hitPlayer(amount){if(gameMode==='PRACTICE'||roundState!=='live'||hp<=0)return;audioNoise(.16,'lowpass',430,.16,camera?.position,.62);audioTone(92,42,.22,'sine',.11,camera?.position,240);let d=amount;if(armor>0){const absorb=Math.min(armor,Math.ceil(d*.55));armor-=absorb;d-=absorb}hp=Math.max(0,hp-d);screenShake=Math.max(screenShake,.18+Math.min(.12,d*.006));damagePulse=.35;$('#damageVignette').style.opacity='.8';setTimeout(()=>$('#damageVignette').style.opacity='0',130);updateHUD();if(hp<=0){deaths++;playerRespawn=gameMode==='DEATHMATCH'?2:3;toast('OPERATOR DOWN · RESPAWNING');if(gameMode!=='DEATHMATCH'){active=false;document.exitPointerLock?.();$('#overlayTitle').textContent='OPERATOR DOWN';$('#overlayText').textContent='Your squad is holding the sector. Click deploy to respawn.';startOverlay.classList.remove('hidden');}}}
function showKillFeed(name='HOSTILE',headshot=false){const feed=$('#killFeed');if(!feed)return;const item=document.createElement('div');item.className='kill-entry';item.innerHTML='<b>YOU</b><span>✕</span><span>'+String(name).replace(/[&<>"]/g,'')+'</span>'+(headshot?'<em>HEADSHOT</em>':'');feed.prepend(item);while(feed.children.length>4)feed.lastElementChild.remove();setTimeout(()=>{item.style.opacity='0';item.style.transform='translateX(12px)';setTimeout(()=>item.remove(),220)},2800)}
function showGameOver(title,description,status='AFTER ACTION REPORT'){active=false;fireHeld=false;document.exitPointerLock?.();$('#gameOverTitle').textContent=title;$('#gameOverText').textContent=description;$('#gameOverStatus').textContent=status;$('#resultKills').textContent=String(kills).padStart(2,'0');$('#resultDeaths').textContent=String(deaths).padStart(2,'0');$('#resultRounds').textContent=String(allyRounds).padStart(2,'0');$('#gameOverScreen').classList.remove('hidden');$('#pauseMenu').classList.add('hidden');$('#startOverlay').classList.add('hidden')}
function applyCrosshairSettings(){const el=$('#crosshair');if(!el)return;const style=$('#crosshairStyle')?.value||'classic',color=$('#crosshairColor')?.value||'#f3f5ee',gap=Number($('#crosshairGap')?.value||6),size=Number($('#crosshairSize')?.value||6);el.classList.remove('dot','tactical');if(style!=='classic')el.classList.add(style);el.style.setProperty('--ch-color',color);el.style.setProperty('--ch-gap',gap+'px');el.style.setProperty('--ch-size',size+'px');try{localStorage.setItem('strike-crosshair',JSON.stringify({style,color,gap,size}))}catch{}}
function loadCrosshairSettings(){try{const v=JSON.parse(localStorage.getItem('strike-crosshair')||'{}');if(v.style&&$('#crosshairStyle'))$('#crosshairStyle').value=v.style;if(v.color&&$('#crosshairColor'))$('#crosshairColor').value=v.color;if(v.gap&&$('#crosshairGap'))$('#crosshairGap').value=v.gap;if(v.size&&$('#crosshairSize'))$('#crosshairSize').value=v.size}catch{}applyCrosshairSettings()}
function openPause(){if(game.classList.contains('hidden')||roundState==='result')return;active=false;fireHeld=false;keys={};heldMovement.clear();document.exitPointerLock?.();$('#pauseMenu').classList.remove('hidden');$('#combatSettings').classList.add('hidden')}
$('#resumeBtn').onclick=()=>{if(!renderer)return;$('#pauseMenu').classList.add('hidden');active=true;renderer.domElement.focus?.({preventScroll:true});try{const p=renderer.domElement.requestPointerLock?.();if(p?.catch)p.catch(()=>{})}catch{}};
$('#pauseSettingsBtn').onclick=()=>$('#combatSettings').classList.remove('hidden');$('#closeCombatSettings').onclick=()=>$('#combatSettings').classList.add('hidden');['crosshairStyle','crosshairColor','crosshairGap','crosshairSize'].forEach(id=>{const el=$('#'+id);el?.addEventListener('input',applyCrosshairSettings);el?.addEventListener('change',applyCrosshairSettings)});loadCrosshairSettings();
$('#pauseQuitBtn').onclick=()=>{active=false;fireHeld=false;document.exitPointerLock?.();$('#pauseMenu').classList.add('hidden');game.classList.add('hidden');$('#lobby').classList.remove('hidden')};
$('#gameOverAgain').onclick=()=>{kills=0;deaths=0;round=1;allyRounds=0;enemyRounds=0;$('#gameOverScreen').classList.add('hidden');prepareRound();$('#overlayTitle').textContent='READY FOR DEPLOYMENT';$('#overlayText').textContent='Loadout confirmed. Enter Dustline when ready.';$('#deployBtn').textContent='DEPLOY TO SECTOR ↗';startOverlay.classList.remove('hidden')};
$('#gameOverLobby').onclick=()=>{$('#gameOverScreen').classList.add('hidden');active=false;renderer?.setAnimationLoop(null);game.classList.add('hidden');$('#lobby').classList.remove('hidden')};
function checkRound(){if(gameMode==='PRACTICE')return;if(gameMode==='DEATHMATCH'){if(kills>=20)endRound('ally');return}const aliveE=enemies.filter(x=>x.userData.alive).length,aliveA=allies.filter(x=>x.userData.alive).length+(hp>0?1:0);if(aliveE===0)endRound('ally');else if(aliveA===0)endRound('enemy')}
function endRound(winner){if(roundState!=='live')return;roundState='result';if(gameMode==='PRACTICE'){return;}if(gameMode==='DEATHMATCH'){const result=kills>=20?'WIN':'LOSS';$('#phaseLabel').textContent=result==='WIN'?'DEATHMATCH COMPLETE':'TIME EXPIRED';showGameOver(result==='WIN'?'20 ELIMINATIONS':'TIME EXPIRED','You scored '+kills+' eliminations and '+deaths+' deaths. Review your combat report or deploy again.',result==='WIN'?'MISSION SUCCESS':'MISSION FAILED');window.strikeApi('/api/matches',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({result,kills,deaths,mode:gameMode,map_name:'DUSTLINE'})}).catch(()=>{});return;}if(winner==='ally')allyRounds++;else enemyRounds++;updateHUD();$('#phaseLabel').textContent=winner==='ally'?'ROUND WON · SECTOR SECURED':'ROUND LOST · SQUAD ELIMINATED';$('#overlayTitle').textContent=winner==='ally'?'SECTOR SECURED':'SQUAD ELIMINATED';const matchOver=allyRounds>=matchLimit||enemyRounds>=matchLimit;$('#overlayText').textContent=matchOver?'MATCH COMPLETE · '+(allyRounds>enemyRounds?'VICTORY':'DEFEAT')+' — Start a fresh match to play again.':'Next round begins when you deploy. First team to '+matchLimit+' rounds wins.';$('#deployBtn').textContent=matchOver?'NEW MATCH ↗':'NEXT ROUND ↗';startOverlay.classList.remove('hidden');active=false;document.exitPointerLock?.();if(matchOver){const result=allyRounds>enemyRounds?'WIN':'LOSS';showGameOver(result==='WIN'?'VICTORY':'DEFEAT','Match complete. '+allyRounds+' rounds secured. '+kills+' eliminations and '+deaths+' deaths recorded.',result==='WIN'?'SECTOR SECURED':'SQUAD OVERRUN');window.strikeApi('/api/matches',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({result,kills,deaths,mode:gameMode,map_name:'DUSTLINE'})}).catch(()=>{});round=1;allyRounds=0;enemyRounds=0;kills=0;deaths=0}else round++;}
function toggleScore(show){if(!game.classList.contains('hidden'))$('#scoreboard').classList.toggle('hidden',!show);if(show)renderScore()}
function renderScore(){const row=(u,i)=>'<div class="player-row '+(u.userData.team==='ally'&&i===0?'me':'')+'"><span>'+(u.userData.team==='ally'?(i===0?'YOU':'STRIKE-'+(i+1)):'HOSTILE-'+(i+1))+'</span><span>'+(u.userData.alive?'ALIVE':'DOWN')+'</span><span>'+Math.max(0,Math.floor(u.userData.hp))+' HP</span><span>'+(u.userData.alive?'ACTIVE':'OUT')+'</span></div>';$('#allyRows').innerHTML=allies.map(row).join('');$('#enemyRows').innerHTML=enemies.map(row).join('');$('#allyScore').textContent=allyRounds;$('#enemyScore').textContent=enemyRounds}
function segmentHitsObstacle(ax,az,bx,bz,o,pad=.18){
 const minX=o.x-o.w/2-pad,maxX=o.x+o.w/2+pad,minZ=o.z-o.d/2-pad,maxZ=o.z+o.d/2+pad;
 let t0=0,t1=1;const dx=bx-ax,dz=bz-az;
 for(const [p,q] of [[-dx,ax-minX],[dx,maxX-ax],[-dz,az-minZ],[dz,maxZ-az]]){if(Math.abs(p)<1e-8){if(q<0)return false;}else{const r=q/p;if(p<0){if(r>t1)return false;t0=Math.max(t0,r)}else{if(r<t0)return false;t1=Math.min(t1,r)}}}
 return t1>t0+.025&&t0<.98;
}
function hasClearSight(a,b){
 for(const o of obstacles)if(segmentHitsObstacle(a.x,a.z,b.x,b.z,o,.08))return false;
 return true;
}
function pointBlocked(x,z,pad=.35){
 return obstacles.some(o=>x>o.x-o.w/2-pad&&x<o.x+o.w/2+pad&&z>o.z-o.d/2-pad&&z<o.z+o.d/2+pad);
}
function rayBoxDistance(origin,direction,o){const min=[o.x-o.w/2,o.y-o.h/2,o.z-o.d/2],max=[o.x+o.w/2,o.y+o.h/2,o.z+o.d/2],p=[origin.x,origin.y,origin.z],d=[direction.x,direction.y,direction.z];let near=0,far=Infinity;for(let i=0;i<3;i++){if(Math.abs(d[i])<1e-8){if(p[i]<min[i]||p[i]>max[i])return Infinity;continue;}let a=(min[i]-p[i])/d[i],b=(max[i]-p[i])/d[i];if(a>b){const t=a;a=b;b=t;}near=Math.max(near,a);far=Math.min(far,b);if(far<near)return Infinity;}return far>=0?near:Infinity;}
function findBotCover(u,target){
 let best=null,bestScore=Infinity;
 for(const o of obstacles){
  const vx=o.x-target.x,vz=o.z-target.z,len=Math.hypot(vx,vz)||1,nx=vx/len,nz=vz/len;
  const candidates=[
   [o.x+nx*(Math.max(o.w,o.d)/2+1.05),o.z+nz*(Math.max(o.w,o.d)/2+1.05)],
   [o.x-nz*(o.d/2+1.0),o.z+nx*(o.w/2+1.0)],
   [o.x+nz*(o.d/2+1.0),o.z-nx*(o.w/2+1.0)]
  ];
  for(const [x,z] of candidates){
   if(Math.abs(x)>32||Math.abs(z)>32||pointBlocked(x,z,.3))continue;
   const candidate={x,y:0,z};
   if(hasClearSight(candidate,target))continue;
   const score=Math.hypot(x-u.position.x,z-u.position.z)+Math.hypot(x-target.x,z-target.z)*.12;
   if(score<bestScore){bestScore=score;best=new THREE.Vector3(x,0,z)}
  }
 }
 return best;
}
function steerBot(u,d,target,dt,speed,slowFactor){
 const dx=target.x-u.position.x,dz=target.z-u.position.z,dist=Math.hypot(dx,dz)||.001;
 const desired=new THREE.Vector3(dx/dist,0,dz/dist);
 const side=new THREE.Vector3(-desired.z,0,desired.x);
 let sx=desired.x,sz=desired.z;
 // Local obstacle avoidance probes keep bots from walking directly into walls.
 for(const o of obstacles){
  const ox=u.position.x-o.x,oz=u.position.z-o.z,nearX=o.w/2+1.05,nearZ=o.d/2+1.05;
  if(Math.abs(ox)<nearX&&Math.abs(oz)<nearZ){
   const pushX=Math.sign(ox||((u.userData.index%2)?1:-1))*(nearX-Math.abs(ox));
   const pushZ=Math.sign(oz||1)*(nearZ-Math.abs(oz));
   sx+=pushX*1.8;sz+=pushZ*1.8;
  }
 }
 const steer=new THREE.Vector3(sx,0,sz);
 if(steer.lengthSq()>.001)steer.normalize();
 d.botVelocity??=new THREE.Vector3();
 d.botVelocity.x=THREE.MathUtils.damp(d.botVelocity.x,steer.x*speed*slowFactor,5.5,dt);
 d.botVelocity.z=THREE.MathUtils.damp(d.botVelocity.z,steer.z*speed*slowFactor,5.5,dt);
 const nx=THREE.MathUtils.clamp(u.position.x+d.botVelocity.x*dt,-33,33);
 const nz=THREE.MathUtils.clamp(u.position.z+d.botVelocity.z*dt,-33,33);
 if(!pointBlocked(nx,u.position.z,.38))u.position.x=nx;else d.botVelocity.x=0;
 if(!pointBlocked(u.position.x,nz,.38))u.position.z=nz;else d.botVelocity.z=0;
}
function botAI(u,dt){
 const d=u.userData;if(!d.alive)return;
 const now=performance.now();
 if((d.disabledUntil||0)>now){d.shoot-=dt;return}
 const slowFactor=(d.slowUntil||0)>now?.35:1;
 d.shoot-=dt;d.think-=dt;d.coverThink=(d.coverThink||0)-dt;d.strafeClock=(d.strafeClock||0)-dt;
 const isEnemy=d.team==='enemy';
 const targets=isEnemy?[{position:camera.position,isPlayer:true}]:enemies.filter(e=>e.userData.alive).map(e=>({position:e.position,unit:e}));
 if(!targets.length)return;
 let visible=targets.map(t=>({...t,dist:u.position.distanceTo(t.position),visible:hasClearSight(u.position,t.position)})).filter(t=>t.visible);
 // Enemies must detect the player before engaging; difficulty changes awareness range.
 const profile=d.aiProfile||{name:'STANDARD',detect:29,accuracy:.42,fireRate:1.35,speed:2.5,aggression:.55};
 let target=visible.sort((a,b)=>a.dist-b.dist)[0];
 if(isEnemy&&target&&target.dist>profile.detect)target=null;
 if(!target){
  d.alerted=false;d.lastKnown??=new THREE.Vector3();
  if(d.lastKnown.lengthSq()>0.01){
   if(d.positionToLastKnown?.distanceTo(d.lastKnown)>.8||!d.positionToLastKnown)d.positionToLastKnown=d.lastKnown.clone();
   steerBot(u,d,d.lastKnown,dt,profile.speed*.78,slowFactor);
   if(u.position.distanceTo(d.lastKnown)<1.2){d.lastKnown.set(0,0,0);d.coverTarget=null}
  }else{
   if(d.think<=0){d.think=2+Math.random()*2.5;const angle=Math.random()*Math.PI*2,r=3+Math.random()*8;d.waypoint.set(THREE.MathUtils.clamp(u.position.x+Math.cos(angle)*r,-30,30),0,THREE.MathUtils.clamp(u.position.z+Math.sin(angle)*r,-30,30))}
   if(d.waypoint.lengthSq()>0.01)steerBot(u,d,d.waypoint,dt,profile.speed*.55,slowFactor);
  }
  d.shoot=Math.max(d.shoot,0);u.position.y=0;return;
 }
 d.alerted=true;d.lastKnown.copy(target.position);
 const dx=target.position.x-u.position.x,dz=target.position.z-u.position.z,dist=Math.hypot(dx,dz);
 const targetYaw=Math.atan2(dx,dz);let yawDelta=(targetYaw-u.rotation.y+Math.PI)%(Math.PI*2);if(yawDelta<0)yawDelta+=Math.PI*2;yawDelta-=Math.PI;
 u.rotation.y+=yawDelta*(1-Math.exp(-(5.5+profile.accuracy*3)*dt));
 if(d.coverThink<=0||!d.coverTarget||d.coverTarget.distanceTo(u.position)<1.1){
  d.coverThink=2.4+Math.random()*1.6;
  d.coverTarget=(isEnemy&&dist>7&&Math.random()<(.48+profile.aggression*.25))?findBotCover(u,target.position):null;
 }
 if(d.coverTarget){
  steerBot(u,d,d.coverTarget,dt,profile.speed*1.05,slowFactor);
 }else{
  const ideal=isEnemy?10+profile.aggression*4:8;
  if(dist>ideal+2){steerBot(u,d,target.position,dt,profile.speed,slowFactor)}
  else if(dist<ideal-3){const retreat=new THREE.Vector3(u.position.x-dx,0,u.position.z-dz).add(new THREE.Vector3(-dz,0,dx).multiplyScalar(.35));steerBot(u,d,retreat,dt,profile.speed*.72,slowFactor)}
  else{
   if(d.strafeClock<=0){d.strafeClock=.8+Math.random()*1.1;d.strafeDir=Math.random()<.5?-1:1}
   const strafe=new THREE.Vector3(-dz,0,dx).normalize().multiplyScalar(d.strafeDir*3).add(u.position);
   steerBot(u,d,strafe,dt,profile.speed*.62,slowFactor);
  }
 }
 // Suppress fire through walls; visible targets receive difficulty-scaled, paced shots.
 if(dist<profile.detect&&d.shoot<=0){
  d.shoot=profile.fireRate*(.82+Math.random()*.48);
  const rangePenalty=THREE.MathUtils.clamp(dist/Math.max(1,profile.detect),0,1)*.22;
  const hitChance=THREE.MathUtils.clamp(profile.accuracy-rangePenalty,.12,.88);
  soundShot(!isEnemy,u.position);
  if(Math.random()<hitChance){
   if(isEnemy)hitPlayer(5+Math.floor(profile.damageRoll*Math.random()));
   else if(target.unit)damageUnit(target.unit,10+Math.floor(profile.damageRoll*.65),true);
  }
 }
 u.position.x=THREE.MathUtils.clamp(u.position.x,-31,31);u.position.z=THREE.MathUtils.clamp(u.position.z,-31,31);u.position.y=0;
}

function animateOperator(u,dt){const d=u.userData;if(!d.alive)return;const dx=u.position.x-d.prevPos.x,dz=u.position.z-d.prevPos.z,speed=Math.hypot(dx,dz)/Math.max(dt,.001);if(speed>.8){d.audioStep=(d.audioStep??Math.random())-dt;if(d.audioStep<=0){playFootstep(u.position,speed>3.5,true);d.audioStep=speed>3.5?.38:.58}}d.prevPos.copy(u.position);if(d.mixer){const next=speed>3.5?'run':speed>.12?'walk':'idle';if(next!==d.currentAction&&d.actions[next]){const from=d.actions[d.currentAction],to=d.actions[next];to.reset().fadeIn(.2).play();if(from)from.fadeOut(.2);d.currentAction=next;}d.mixer.update(dt);if(d.modelRoot){d.modelRoot.position.set(0,d.modelBaseY||0,0);}u.position.y=0;return;}if(!d.rig)return;const moving=speed>.12;d.gait+=dt*(moving?Math.min(13,speed*2.2):3);const swing=moving?Math.sin(d.gait)*Math.min(.62,speed*.075):0;d.rig.legs[0].rotation.x=swing;d.rig.legs[1].rotation.x=-swing;d.rig.arms[0].rotation.x=-swing*.55-.08;d.rig.arms[1].rotation.x=swing*.55-.08;d.rig.arms[0].rotation.z=THREE.MathUtils.damp(d.rig.arms[0].rotation.z,0,9,dt);d.rig.arms[1].rotation.z=THREE.MathUtils.damp(d.rig.arms[1].rotation.z,0,9,dt);u.position.y=0;}function movePlayer(dt){const down=(...names)=>names.some(name=>keys[name]===true);const forward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw));const right=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));const input=new THREE.Vector3();if(heldMovement.has('KeyW')||heldMovement.has('ArrowUp'))input.add(forward);if(heldMovement.has('KeyS')||heldMovement.has('ArrowDown'))input.sub(forward);if(heldMovement.has('KeyD')||heldMovement.has('ArrowRight'))input.add(right);if(heldMovement.has('KeyA')||heldMovement.has('ArrowLeft'))input.sub(right);if(Math.abs(mobileMoveX)>.04)input.add(right.clone().multiplyScalar(mobileMoveX));if(Math.abs(mobileMoveY)>.04)input.add(forward.clone().multiplyScalar(-mobileMoveY));const hasInput=input.lengthSq()>0.0001;if(hasInput)input.normalize();const sprint=down('ShiftLeft','ShiftRight','Shift')&&hasInput;const crouch=down('ControlLeft','ControlRight','Control')&&!sprint;const boost=performance.now()<abilityActiveUntil?1.25:1;const speed=(crouch?2.5:sprint?8:5.6)*boost;const targetVelocity=input.clone().multiplyScalar(speed);playerVelocity.x=THREE.MathUtils.damp(playerVelocity.x,targetVelocity.x,hasInput?(sprint?13:17):11,dt);playerVelocity.z=THREE.MathUtils.damp(playerVelocity.z,targetVelocity.z,hasInput?(sprint?13:17):11,dt);if(Math.abs(playerVelocity.x)<.015)playerVelocity.x=0;if(Math.abs(playerVelocity.z)<.015)playerVelocity.z=0;if(Math.abs(playerVelocity.x)+Math.abs(playerVelocity.z)>.01){const nextX=THREE.MathUtils.clamp(camera.position.x+playerVelocity.x*dt,-33,33);if(!pointBlocked(nextX,camera.position.z,.38))camera.position.x=nextX;else playerVelocity.x=0;const nextZ=THREE.MathUtils.clamp(camera.position.z+playerVelocity.z*dt,-33,33);if(!pointBlocked(camera.position.x,nextZ,.38))camera.position.z=nextZ;else playerVelocity.z=0;}const eyeTarget=crouch?1.18:1.68;playerEyeHeight=THREE.MathUtils.damp(playerEyeHeight,eyeTarget,16,dt);if(keys.Space&&jumpHeight<=.001&&!crouch){jumpVelocity=6.4;keys.Space=false;landingPulse=0;}if(jumpHeight>0||jumpVelocity>0){const wasAirborne=jumpHeight>0;jumpVelocity-=18.5*dt;jumpHeight=Math.max(0,jumpHeight+jumpVelocity*dt);if(wasAirborne&&jumpHeight===0){jumpVelocity=0;landingPulse=.16;screenShake=Math.max(screenShake,.045);}}const moving=hasInput?speed:0;if(jumpHeight===0&&moving>.6){footstepDistance+=Math.hypot(playerVelocity.x,playerVelocity.z)*dt;const stepLength=crouch?1.7:sprint?1.02:1.34;if(footstepDistance>=stepLength){footstepDistance%=stepLength;playFootstep(camera.position,sprint,false)}}else if(jumpHeight>0)footstepDistance=0;const bob=moving>.35&&jumpHeight===0?Math.sin(performance.now()*.012*(sprint?1.25:1))*(sprint?.035:.018):0;camera.position.y=playerEyeHeight+jumpHeight+bob;camera.userData.targetFov=sprint?79:76;camera.fov=THREE.MathUtils.damp(camera.fov,camera.userData.targetFov,8,dt);camera.updateProjectionMatrix();if(weapon){const gait=performance.now()*.012*(sprint?1.35:1);moveBob=THREE.MathUtils.damp(moveBob,hasInput?1:0,10,dt);weapon.position.x=THREE.MathUtils.damp(weapon.position.x,.34+(moving>.3?Math.sin(gait)*(sprint?.026:.012):0),12,dt);weapon.position.y=THREE.MathUtils.damp(weapon.position.y,-.32+(moving>.3?Math.abs(Math.sin(gait))*(sprint?.042:.018):0)-landingPulse*.22,12,dt);weapon.rotation.z=THREE.MathUtils.damp(weapon.rotation.z,(hasInput?input.dot(right)*-.045:0)+(sprint?-.025:0),10,dt);weapon.rotation.x=THREE.MathUtils.damp(weapon.rotation.x,(sprint?-.035:0)+jumpHeight*.018,10,dt);landingPulse=Math.max(0,landingPulse-dt);}}
function tick(now){if(!renderer||game.classList.contains('hidden')){last=now;return;}const dt=Math.min((now-last)/1000,.04);last=now;if(active&&roundState==='prep'){roundClock+=dt;if(roundClock>3)startRound()}if(active){movePlayer(dt);if(roundState==='live'){if(gameMode!=='PRACTICE')roundLeft-=dt;allUnits.forEach(u=>{if(u.userData.respawn>0){u.userData.respawn-=dt;if(u.userData.respawn<=0){u.userData.hp=100;u.userData.alive=true;u.visible=true;u.userData.bar.scale.x=1;}}else if(gameMode!=='PRACTICE')botAI(u,dt)});allUnits.forEach(u=>animateOperator(u,dt));if(gameMode!=='PRACTICE'&&roundLeft<=0)endRound('enemy');if(hp<=0&&playerRespawn>0){playerRespawn-=dt;if(playerRespawn<=0){hp=100;armor=50;camera.position.set(0,1.68,30);updateHUD()}}}}if(reloadAt>0){reloadAt-=dt;reloadProgress=1-reloadAt/1.65;if(reloadAt<=0)doReload()}if(active&&roundState==='live'&&fireHeld&&performance.now()>=fireAt)shoot();weaponKick=THREE.MathUtils.damp(weaponKick,0,15,dt);recoilPitch=THREE.MathUtils.damp(recoilPitch,0,8,dt);recoilYaw=THREE.MathUtils.damp(recoilYaw,0,10,dt);if(camera){camera.position.x-=camera.userData.vfxShakeX||0;camera.position.y-=camera.userData.vfxShakeY||0;camera.rotation.set(THREE.MathUtils.clamp(pitch+recoilPitch,-1.25,1.25),yaw+recoilYaw,0,'YXZ');const shake=screenShake;camera.userData.vfxShakeX=(Math.random()-.5)*shake*.035;camera.userData.vfxShakeY=(Math.random()-.5)*shake*.025;camera.position.x+=camera.userData.vfxShakeX;camera.position.y+=camera.userData.vfxShakeY;camera.rotation.z=(Math.random()-.5)*shake*.22;screenShake=THREE.MathUtils.damp(screenShake,0,13,dt);damagePulse=Math.max(0,damagePulse-dt);}if(weapon){const reloadDip=reloadAt>0?Math.sin(reloadProgress*Math.PI)*.34:0;const reloadRoll=reloadAt>0?Math.sin(reloadProgress*Math.PI)*.16:0;weapon.position.z=-.55+weaponKick;weapon.position.y=THREE.MathUtils.damp(weapon.position.y,-.32-reloadDip,12,dt);weapon.rotation.x=THREE.MathUtils.damp(weapon.rotation.x,-reloadDip*.5,12,dt);weapon.rotation.z=THREE.MathUtils.damp(weapon.rotation.z,reloadRoll,12,dt);if(muzzle)muzzle.intensity=THREE.MathUtils.damp(muzzle.intensity,0,38,dt)}for(let i=transientLights.length-1;i>=0;i--){const entry=transientLights[i];entry.life-=dt;entry.light.intensity=Math.max(0,entry.light.intensity*(entry.life/.18));if(entry.life<=0){scene.remove(entry.light);entry.light.dispose?.();transientLights.splice(i,1)}}for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt;p.mesh.position.addScaledVector(p.velocity,dt);p.velocity.multiplyScalar(Math.max(0,1-dt*5));p.mesh.scale.multiplyScalar(p.expansion?1+dt*2.6:.96);p.mesh.children.forEach((c,index)=>{c.material.opacity=Math.max(0,p.life/p.maxLife);if(p.expansion)c.scale.multiplyScalar(1+dt*(index===0?4:1.4));});if(p.life<=0){scene.remove(p.mesh);p.mesh.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material.dispose();}});particles.splice(i,1)}}if(active)updateAudioListener();const timerText=gameMode==='PRACTICE'?'∞':String(Math.floor(roundLeft/60)).padStart(2,'0')+':'+String(Math.floor(roundLeft%60)).padStart(2,'0');if(timerText!==lastRoundTimerText){$('#roundTimer').textContent=timerText;lastRoundTimerText=timerText;}if(composer){try{composer.render()}catch(error){console.warn('Post-processing failed; switching to direct renderer.',error);composer=null;renderer.render(scene,camera)}}else renderer.render(scene,camera)}
function installMobileControls(){
 if(!(navigator.maxTouchPoints>0||('ontouchstart' in window))||$('#touchControls'))return;
 const root=document.createElement('div');root.id='touchControls';root.innerHTML='<div id="touchLookZone" class="touch-look-zone" aria-label="Touch to look"></div><div class="touch-stick-base"><div id="touchStick" class="touch-stick"></div></div><div class="touch-action-cluster"><button type="button" data-touch="fire" class="touch-fire">FIRE</button><button type="button" data-touch="jump">JUMP</button><button type="button" data-touch="reload">RELOAD</button><button type="button" data-touch="q">Q</button><button type="button" data-touch="e">E</button><button type="button" data-touch="c">C</button><button type="button" data-touch="x">X</button></div>';
 game.appendChild(root);
 const stickBase=root.querySelector('.touch-stick-base'),stick=root.querySelector('#touchStick'),look=root.querySelector('#touchLookZone');
 let stickId=null,lookId=null,lookX=0,lookY=0;
 const resetStick=()=>{mobileMoveX=0;mobileMoveY=0;stick.style.transform='translate(0,0)';stickId=null};
 stickBase.addEventListener('pointerdown',e=>{e.preventDefault();stickId=e.pointerId;stickBase.setPointerCapture(e.pointerId);moveStick(e)});
 stickBase.addEventListener('pointermove',e=>{if(e.pointerId===stickId)moveStick(e)});
 const moveStick=e=>{const r=stickBase.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,dx=e.clientX-cx,dy=e.clientY-cy,max=r.width*.34,len=Math.hypot(dx,dy)||1,scale=Math.min(1,max/len),x=dx*scale,y=dy*scale;mobileMoveX=x/max;mobileMoveY=y/max;stick.style.transform='translate('+x+'px,'+y+'px)'};
 for(const ev of ['pointerup','pointercancel','lostpointercapture'])stickBase.addEventListener(ev,e=>{if(e.pointerId===stickId)resetStick()});
 look.addEventListener('pointerdown',e=>{e.preventDefault();lookId=e.pointerId;lookX=e.clientX;lookY=e.clientY;look.setPointerCapture(e.pointerId)});
 look.addEventListener('pointermove',e=>{if(e.pointerId!==lookId||!active)return;e.preventDefault();const dx=e.clientX-lookX,dy=e.clientY-lookY;lookX=e.clientX;lookY=e.clientY;yaw-=dx*.0042;pitch=THREE.MathUtils.clamp(pitch-dy*.0042,-1.25,1.25);camera.rotation.set(THREE.MathUtils.clamp(pitch+recoilPitch,-1.25,1.25),yaw+recoilYaw,0,'YXZ')});
 for(const ev of ['pointerup','pointercancel','lostpointercapture'])look.addEventListener(ev,e=>{if(e.pointerId===lookId)lookId=null});
 root.querySelectorAll('[data-touch]').forEach(btn=>{
  const action=btn.dataset.touch;
  btn.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();btn.setPointerCapture(e.pointerId);if(action==='fire'){fireHeld=true;shoot()}else if(action==='jump')keys.Space=true;else if(action==='reload')reload();else useAbility({q:0,e:1,c:2,x:3}[action]);});
  const release=()=>{if(action==='fire')fireHeld=false};
  btn.addEventListener('pointerup',release);btn.addEventListener('pointercancel',release);btn.addEventListener('lostpointercapture',release);
 });
}
function resize(){if(!renderer)return;const w=Math.max(1,viewport.clientWidth),h=Math.max(1,viewport.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);composer?.setSize(w,h)}
$('#deployBtn').onclick=()=>{$('#gameOverScreen').classList.add('hidden');$('#pauseMenu').classList.add('hidden');if(roundState==='result')prepareRound();if(hp<=0){hp=100;armor=50;camera.position.set(0,1.68,30);updateHUD()}keys={};heldMovement.clear();playerVelocity.set(0,0,0);active=true;renderer?.domElement?.focus?.({preventScroll:true});startOverlay.classList.add('hidden');if(roundState==='prep'){roundClock=0;startRound()}if(renderer?.domElement?.requestPointerLock){try{const p=renderer.domElement.requestPointerLock();if(p&&p.catch)p.catch(()=>{})}catch{}}};

// Lobby, queue and original operator roster
const lobby=$('#lobby'),agentSelect=$('#agentSelect');
const roster=[
{name:'VANGUARD',role:'DUELIST',color:'#c85b4f',bio:'Frontline entry specialist built to take first contact.',skills:['Q · BREACH DASH','E · FLASH CHARGE','C · COMBAT STIM','X · OVERDRIVE']},
{name:'SHADE',role:'CONTROLLER',color:'#6674a8',bio:'Cuts sightlines and isolates fights with tactical smoke.',skills:['Q · PHASE STEP','E · VEIL SMOKE','C · DARK SCREEN','X · NIGHTFALL']},
{name:'PATCH',role:'SENTINEL',color:'#4e9d83',bio:'Defensive anchor who restores and protects the squad.',skills:['Q · REPAIR KIT','E · BARRIER NODE','C · TRIP SENSOR','X · FIELD MEDIC']},
{name:'VOLT',role:'INITIATOR',color:'#b69b50',bio:'Disrupts enemy positions with electric reconnaissance.',skills:['Q · ARC BOLT','E · PULSE SCAN','C · STATIC FIELD','X · THUNDER RUN']},
{name:'MIRAGE',role:'DUELIST',color:'#9a6bb1',bio:'An elusive infiltrator who confuses enemy targeting.',skills:['Q · BLINK','E · DECOY','C · PHANTOM STEP','X · AFTERIMAGE']},
{name:'BASTION',role:'SENTINEL',color:'#8b8b72',bio:'Heavy defender who creates safe ground for teammates.',skills:['Q · FORTIFY','E · COVER WALL','C · WATCH DRONE','X · IRON SHELL']},
{name:'EMBER',role:'CONTROLLER',color:'#bf7549',bio:'Area denial expert who controls dangerous choke points.',skills:['Q · IGNITE','E · FIRE CLOUD','C · ASH VEIL','X · INFERNO']},
{name:'TRACE',role:'INITIATOR',color:'#4c91ad',bio:'Recon operator who tracks movement and exposes threats.',skills:['Q · TRACKER DART','E · REVEAL PULSE','C · SCOUT CAM','X · HUNTER MARK']},
{name:'FROST',role:'SENTINEL',color:'#6d9db4',bio:'Slows enemy pushes and locks down key routes.',skills:['Q · ICE SNARE','E · FROST FIELD','C · COLD WALL','X · GLACIER']},
{name:'REVENANT',role:'DUELIST',color:'#9b5f70',bio:'Aggressive finisher who thrives on close-range engagements.',skills:['Q · SHADOW LUNGE','E · BLOOD SIGHT','C · QUICK RECOVER','X · LAST STAND']}
];
let selectedAgent=-1,queueTimer=null,selectInterval=null,selectSeconds=60,abilityCooldowns=[0,0,0,0],jumpVelocity=0,playerEyeHeight=1.68,jumpHeight=0,smokeObjects=[],abilityActiveUntil=0;
function showScreen(which){menu.classList.add('hidden');lobby.classList.add('hidden');agentSelect.classList.add('hidden');game.classList.add('hidden');which.classList.remove('hidden')}
function renderAgents(){const grid=$('#agentGrid');grid.innerHTML=roster.map((a,i)=>'<button class="agent-card '+(i===selectedAgent?'selected':'')+'" data-agent="'+i+'" style="--agent-color:'+a.color+'"><span class="agent-art"></span><span class="agent-sil"></span><span class="agent-head"></span><span class="agent-number">0'+(i+1)+'</span><span class="agent-card-name">'+a.name+'</span><span class="agent-role">'+a.role+'</span></button>').join('');grid.querySelectorAll('.agent-card').forEach(b=>b.onclick=()=>selectAgent(Number(b.dataset.agent)));$('#agentName').textContent='SELECT AN OPERATOR';$('#agentBio').textContent='Choose one operator before the 60-second timer expires.';$('#agentAbilities').innerHTML='';$('#lockAgent').disabled=true}
function selectAgent(i){if(!Number.isInteger(i)||i<0||i>=roster.length)return;selectedAgent=i;const a=roster[i];$('#agentGrid').querySelectorAll('.agent-card').forEach((c,n)=>c.classList.toggle('selected',n===i));$('#agentName').textContent=a.name;$('#agentBio').textContent=a.bio;$('#agentAbilities').innerHTML=a.skills.map((s,n)=>'<span class="ability-chip"><b>'+'QECX'[n]+'</b>'+s.split(' · ')[1]+'</span>').join('');$('#lockAgent').disabled=false}
function openAgentSelect(){showScreen(agentSelect);selectedAgent=-1;selectSeconds=60;renderAgents();$('#selectTimer').textContent='AGENT SELECT // 01:00';clearInterval(selectInterval);selectInterval=setInterval(()=>{selectSeconds=Math.max(0,selectSeconds-1);$('#selectTimer').textContent='AGENT SELECT // 00:'+String(selectSeconds).padStart(2,'0');if(selectSeconds<=0){clearInterval(selectInterval);if(selectedAgent>=0){lockAgent()}else{$('#selectTimer').textContent='DODGED // NO OPERATOR SELECTED';$('#overlayTitle').textContent='MATCH DODGED';$('#overlayText').textContent='No operator selected. Queue cancelled; search again to retry.';showScreen(lobby)}}},1000)}
function startQueue(mode=window.SELECTED_MODE||'UNRANKED'){gameMode=mode;window.SELECTED_MODE=mode;showScreen(lobby);let veil=document.createElement('div');veil.id='queueVeil';veil.className='queue-veil';veil.innerHTML='<div class="queue-box"><span class="live-dot"></span><small>PROJECT STRIKE // '+mode+'</small><h2>'+(mode==='PRACTICE'?'PREPARING RANGE':'MATCH FOUND')+'</h2><div class="queue-spin"></div><p>Preparing selected mode · Unranked · Dustline</p><button id="stopQueue" class="secondary-btn">CANCEL SEARCH</button></div>';lobby.appendChild(veil);$('#stopQueue').onclick=()=>{clearTimeout(queueTimer);veil.remove()};queueTimer=setTimeout(()=>{veil.remove();openAgentSelect()},mode==='PRACTICE'?650:1800)}
$('#playBtn').onclick=()=>showScreen(lobby);
$('#queueBtn').onclick=startQueue;
$('#agentsBtn').onclick=openAgentSelect;
$('#cancelQueue').onclick=()=>{clearInterval(selectInterval);showScreen(lobby)};
$('#lockAgent').onclick=()=>{if(selectedAgent>=0)lockAgent()};
window.openAgentSelect=openAgentSelect;window.startQueue=startQueue;window.selectAgent=selectAgent;window.STRIKE_ROSTER=roster;
async function lockAgent(){if(selectedAgent<0||selectedAgent>=roster.length)return;clearInterval(selectInterval);const a=roster[selectedAgent];gameMode=window.SELECTED_MODE||gameMode||'UNRANKED';matchLimit=gameMode==='COMPETITIVE'?7:5;kills=0;deaths=0;round=1;allyRounds=0;enemyRounds=0;fetch('/api/player',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({display_name:document.querySelector('#playerDisplay')?.textContent||'Operator',selected_agent:a.name})}).catch(()=>{});$('#phaseLabel').textContent='AGENT '+a.name+' · ROUND 01';$('#overlayTitle').textContent='AGENT '+a.name+' LOCKED';$('#overlayText').textContent=gameMode==='PRACTICE'?'Unlimited ammo · 8 respawning targets · no incoming damage. Click deploy to start training.':gameMode==='DEATHMATCH'?'Nine hostile bots · respawns enabled · first to 20 eliminations. Click deploy to fight.':a.bio+' Your squad is ready. Click deploy to enter Dustline.';$('#deployBtn').textContent='ENTER MATCH ↗';lobby.classList.add('hidden');agentSelect.classList.add('hidden');menu.classList.add('hidden');await enter();installAbilityHud();abilityCooldowns=[0,0,0,0];$('#overlayTitle').textContent=a.name+' LOCKED';$('#overlayText').textContent=a.bio+' Your squad is ready. Click deploy to enter Dustline.';$('#deployBtn').textContent='ENTER MATCH ↗';$('#mapName').textContent='DUSTLINE // '+(gameMode==='PRACTICE'?'TRAINING RANGE':gameMode==='DEATHMATCH'?'BOT DEATHMATCH':gameMode==='COMPETITIVE'?'COMPETITIVE BOT QUEUE':'5V5 UNRANKED');}
$('#exitBtn').onclick=()=>{active=false;renderer?.setAnimationLoop(null);document.exitPointerLock?.();game.classList.add('hidden');lobby.classList.remove('hidden');keys={};heldMovement.clear()};
function installAbilityHud(){document.querySelector('#abilityHud')?.remove();const hud=document.createElement('div');hud.id='abilityHud';hud.className='ability-hud';hud.innerHTML=roster[selectedAgent].skills.map((s,i)=>'<div class="ability-slot" id="ability'+i+'"><b>'+'QECX'[i]+'</b><span>'+s.split(' · ')[1]+'</span><small>READY</small></div>').join('');game.appendChild(hud)}
const abilityDefs={
'VANGUARD':['dash','flash','stim','overdrive'],'SHADE':['phase','smoke','darkwall','nightfall'],'PATCH':['heal','wall','tripwire','fieldmedic'],'VOLT':['arc','scan','static','thunderrun'],'MIRAGE':['blink','decoy','afterimage','phantasm'],'BASTION':['fortify','wall','drone','ironshell'],'EMBER':['ignite','firecloud','ashveil','inferno'],'TRACE':['tracker','reveal','scoutcam','huntermark'],'FROST':['snare','frostfield','icewall','glacier'],'REVENANT':['lunge','bloodsight','recover','laststand']};
function abilityEffect(pos,color,type='pulse',radius=3,life=1.4){
 const group=new THREE.Group();group.position.copy(pos);const glow=new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:2.1,transparent:true,opacity:.5,roughness:.3,metalness:.15});
 const ring=new THREE.Mesh(new THREE.TorusGeometry(.35,.055,8,48),glow);ring.rotation.x=Math.PI/2;group.add(ring);
 const orb=new THREE.Mesh(new THREE.SphereGeometry(.22,16,12),glow);group.add(orb);
 if(type==='wall'){const panel=new THREE.Mesh(new THREE.BoxGeometry(5,2.6,.22),glow);panel.position.y=1.3;group.add(panel)}
 if(type==='smoke'){const cloud=new THREE.Mesh(new THREE.SphereGeometry(radius,20,16),new THREE.MeshStandardMaterial({color,transparent:true,opacity:.25,roughness:1,depthWrite:false}));cloud.position.y=1;group.add(cloud)}
 if(type==='field'){const field=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,.12,48,1,true),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.22,side:THREE.DoubleSide,depthWrite:false}));field.position.y=.08;group.add(field)}
 scene.add(group);smokeObjects.push({mesh:group,life});
 const light=new THREE.PointLight(color,18,radius*4,2);light.position.copy(pos).add(new THREE.Vector3(0,1,0));scene.add(light);smokeObjects.push({mesh:light,life:Math.min(life,1.1)});
 return group;
}
function affectEnemies(pos,radius,damage,disable=0,slow=0){
 for(const e of enemies.filter(x=>x.userData.alive)){if(e.position.distanceTo(pos)<=radius){if(damage>0)damageUnit(e,damage,false);e.userData.disabledUntil=Math.max(e.userData.disabledUntil||0,performance.now()+disable);e.userData.slowUntil=Math.max(e.userData.slowUntil||0,performance.now()+slow);}}
}
function useAbility(index){
 if(!active||roundState!=='live'||abilityCooldowns[index]>0)return;
 const a=roster[selectedAgent],type=abilityDefs[a.name][index],forward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw)),origin=camera.position.clone(),pos=origin.clone().add(forward.clone().multiplyScalar(type==='wall'||type==='icewall'?4:7));pos.y=0;
 abilityCooldowns[index]=[9,15,20,48][index];const color=new THREE.Color(a.color);
 const dash=(distance=8)=>{const from=camera.position.clone();camera.position.addScaledVector(forward,distance);camera.position.x=THREE.MathUtils.clamp(camera.position.x,-33,33);camera.position.z=THREE.MathUtils.clamp(camera.position.z,-33,33);abilityEffect(from,color,'pulse',2,.45)};
 const scan=()=>{abilityEffect(pos,0x71d9ff,'field',13,2);enemies.filter(e=>e.userData.alive).forEach(e=>{e.userData.bar.material.color.set(0xffd36a);e.userData.markedUntil=performance.now()+4500})};
 const wall=(c=color)=>abilityEffect(pos,c,'wall',5,8);
 const smoke=(c=color)=>abilityEffect(pos,c,'smoke',3.4,8);
 const heal=(amount=35)=>{hp=Math.min(100,hp+amount);armor=Math.min(50,armor+8);updateHUD();abilityEffect(origin,0x65e6a5,'pulse',3,1.2)};
 if(['dash','thunderrun','lunge'].includes(type)){dash(type==='thunderrun'?12:8);if(type==='thunderrun')abilityActiveUntil=performance.now()+5000;toast('MOBILITY BURST')}
 else if(['phase','blink'].includes(type)){dash(type==='blink'?11:7);abilityEffect(pos,0x9a8bff,'pulse',4,1);toast('PHASE SHIFT')}
 else if(type==='flash'){abilityEffect(pos,0xffefad,'pulse',5,.8);affectEnemies(pos,15,0,2600);toast('FLASH DETONATED')}
 else if(['smoke','darkwall','ashveil','firecloud','nightfall'].includes(type)){smoke(type==='firecloud'?0xff8b38:type==='ashveil'?0x4b4140:0x8b9aa8);if(type==='darkwall'||type==='nightfall')wall(0x454b80);toast('SIGHTLINE CONTROL DEPLOYED')}
 else if(['heal','fieldmedic','recover'].includes(type)){heal(type==='fieldmedic'?55:35);toast('FIELD SUPPORT ACTIVE')}
 else if(['wall','icewall'].includes(type)){wall(type==='icewall'?0x8feaff:color);toast('BARRIER DEPLOYED')}
 else if(type==='tripwire'){abilityEffect(pos,0x6de3c0,'pulse',4,10);affectEnemies(pos,7,18,3200);toast('TRIP SENSOR ARMED')}
 else if(type==='arc'){abilityEffect(pos,0x66eaff,'pulse',5,1.5);affectEnemies(pos,13,32,2200);toast('ARC BOLT')}
 else if(['scan','drone','reveal','tracker','scoutcam','bloodsight','huntermark'].includes(type)){scan();if(type==='huntermark'||type==='tracker')affectEnemies(pos,35,24,0);toast('RECON NETWORK PING')}
 else if(type==='static'){abilityEffect(pos,0x7cecff,'field',7,5);affectEnemies(pos,8,12,1800,4000);toast('STATIC FIELD')}
 else if(['decoy','afterimage','phantasm'].includes(type)){const dummy=createOperator('ally',selectedAgent);dummy.position.copy(pos);dummy.rotation.y=yaw+Math.PI;dummy.scale.setScalar(.96);scene.add(dummy);smokeObjects.push({mesh:dummy,life:type==='phantasm'?9:6});affectEnemies(pos,18,0,1800);abilityEffect(pos,color,'pulse',2,1);toast('HOLOGRAPHIC DECOY')}
 else if(['fortify','ironshell','laststand'].includes(type)){armor=Math.min(100,armor+(type==='laststand'?50:35));hp=Math.min(100,hp+10);abilityActiveUntil=performance.now()+6500;updateHUD();abilityEffect(origin,0xe5c77d,'pulse',3,2);toast('ARMOR SYSTEM ENGAGED')}
 else if(['ignite','inferno'].includes(type)){spawnExplosion(pos,type==='inferno'?6:3.5,0xff6a2d);abilityEffect(pos,0xff6a2d,'field',type==='inferno'?10:6,5);affectEnemies(pos,type==='inferno'?13:8,type==='inferno'?55:28,0,2500);toast('INCENDIARY ZONE')}
 else if(['frostfield','snare','glacier'].includes(type)){abilityEffect(pos,0x82dcff,'field',type==='glacier'?12:7,5);affectEnemies(pos,type==='glacier'?13:8,type==='glacier'?35:18,900,type==='glacier'?9000:6000);toast('CRYO FIELD')}
 else if(type==='stim'||type==='overdrive'){abilityActiveUntil=performance.now()+7000;abilityEffect(origin,color,'pulse',3,1.5);toast('COMBAT STIM ACTIVE')}
}
document.addEventListener('keydown',e=>{if(e.code==='KeyQ')useAbility(0);if(e.code==='KeyE')useAbility(1);if(e.code==='KeyC')useAbility(2);if(e.code==='KeyX')useAbility(3);});
const oldTick=tick;
tick=function(now){const dt=Math.min((now-last)/1000,.04);oldTick(now);if(active&&dustPoints){const arr=dustPoints.geometry.attributes.position.array;for(let n=1;n<arr.length;n+=3){arr[n]+=.004;if(arr[n]>8.5)arr[n]=.25;}dustPoints.geometry.attributes.position.needsUpdate=true;}for(let i=0;i<4;i++){if(abilityCooldowns[i]>0)abilityCooldowns[i]=Math.max(0,abilityCooldowns[i]-dt);const el=$('#ability'+i);if(el){el.querySelector('small').textContent=abilityCooldowns[i]>0?Math.ceil(abilityCooldowns[i])+'s':'READY';el.classList.toggle('cooling',abilityCooldowns[i]>0)}}for(let i=smokeObjects.length-1;i>=0;i--){smokeObjects[i].life-=dt;if(smokeObjects[i].life<=0){const expired=smokeObjects[i].mesh;scene.remove(expired);if(expired.traverse)expired.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material.dispose();}});smokeObjects.splice(i,1)}}if(abilityActiveUntil>performance.now()){}};if(renderer)renderer.setAnimationLoop(tick);


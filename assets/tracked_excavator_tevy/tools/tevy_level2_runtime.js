import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/environments/RoomEnvironment.js';

const $ = (id) => document.getElementById(id);
const ASSEMBLY_LEVEL = '2';
let assemblyReportedProgress = 4;
function assemblyFormatBytes(value){
  const bytes = Number(value) || 0;
  if(bytes < 1024) return bytes + ' B';
  if(bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1024 / 1024).toFixed(2) + ' MB';
}
function assemblyEmit(type, progress, stage, extra = {}){
  if(window.parent === window) return;
  const value = Math.max(0, Math.min(100, Number(progress) || 0));
  if(type === 'assembly-progress') assemblyReportedProgress = Math.max(assemblyReportedProgress, value);
  window.parent.postMessage({type, level: ASSEMBLY_LEVEL, progress: Math.round(type === 'assembly-progress' ? assemblyReportedProgress : value), stage, ...extra}, location.origin);
}
function assemblyByteGroup(base, span, label){
  const items = new Map();
  return (key, loaded, total, stage = label) => {
    const item = items.get(key) || {loaded:0,total:0};
    item.loaded = Math.max(0, Number(loaded) || 0);
    item.total = Math.max(0, Number(total) || 0);
    items.set(key, item);
    const totalBytes = [...items.values()].reduce((sum, entry) => sum + entry.total, 0);
    const loadedBytes = [...items.values()].reduce((sum, entry) => sum + Math.min(entry.loaded, entry.total || entry.loaded), 0);
    const ratio = totalBytes ? loadedBytes / totalBytes : 0;
    assemblyEmit('assembly-progress', base + ratio * span, stage + '  ' + assemblyFormatBytes(loadedBytes) + (totalBytes ? ' / ' + assemblyFormatBytes(totalBytes) : ''), {loaded: loadedBytes, total: totalBytes});
  };
}
async function assemblyFetchBuffer(url, onProgress){
  const response = await fetch(url, {cache:'force-cache'});
  if(!response.ok) throw Error('资源加载失败 ' + response.status + ' ' + url);
  const total = Number(response.headers.get('content-length')) || 0;
  if(!response.body){
    const buffer = await response.arrayBuffer();
    onProgress?.(buffer.byteLength, total || buffer.byteLength);
    return {buffer, total: total || buffer.byteLength};
  }
  const reader = response.body.getReader();
  const chunks = [];
  let loaded = 0;
  while(true){
    const part = await reader.read();
    if(part.done) break;
    chunks.push(part.value);
    loaded += part.value.byteLength;
    onProgress?.(loaded, total);
  }
  const merged = new Uint8Array(loaded);
  let offset = 0;
  for(const chunk of chunks){ merged.set(chunk, offset); offset += chunk.byteLength; }
  onProgress?.(loaded, total || loaded);
  return {buffer: merged.buffer, total: total || loaded};
}
function assemblyWaitForImage(image){
  return new Promise(resolve => {
    let settled = false;
    const finish = () => { if(settled) return; settled = true; resolve(image); };
    if(image.complete){ Promise.resolve(image.decode?.()).catch(()=>{}).finally(finish); return; }
    image.addEventListener('load', () => Promise.resolve(image.decode?.()).catch(()=>{}).finally(finish), {once:true});
    image.addEventListener('error', finish, {once:true});
    window.setTimeout(finish, 12000);
  });
}
function assemblyWaitForMedia(media){
  return new Promise(resolve => {
    let settled = false;
    const finish = () => { if(settled) return; settled = true; resolve(media); };
    if(media.readyState >= 2){ finish(); return; }
    media.addEventListener('canplay', finish, {once:true});
    media.addEventListener('loadeddata', finish, {once:true});
    media.addEventListener('error', finish, {once:true});
    window.setTimeout(finish, 15000);
    media.load();
  });
}
function assemblyImageMime(url){const clean=String(url||'').split('?')[0].toLowerCase();if(clean.endsWith('.webp'))return 'image/webp';if(clean.endsWith('.jpg')||clean.endsWith('.jpeg'))return 'image/jpeg';return 'image/png';}
async function assemblyLoadImage(selector, url, report, sceneBackground = false){
  const result = await assemblyFetchBuffer(url, report);
  const objectUrl = URL.createObjectURL(new Blob([result.buffer], {type:assemblyImageMime(url)}));
  if(sceneBackground) document.body.style.setProperty('--assembly-scene-bg', 'url("' + objectUrl + '")');
  const image = sceneBackground ? null : document.querySelector(selector);
  if(image){ image.src = objectUrl; await assemblyWaitForImage(image); }
  return result;
}
async function assemblyLoadAudio(audio, url, report){
  const result = await assemblyFetchBuffer(url, report);
  const objectUrl = URL.createObjectURL(new Blob([result.buffer], {type:'audio/mpeg'}));
  audio.src = objectUrl;
  audio.preload = 'auto';
  await assemblyWaitForMedia(audio);
  return result;
}
assemblyEmit('assembly-progress', 4, '正在载入第二关脚本');
const assemblyImageReport = assemblyByteGroup(6, 12, '正在准备首屏图片');
const openingImagesReady = Promise.all([
  assemblyLoadImage('.opening-logo', 'l02_assets/author-logo.webp', (loaded,total)=>assemblyImageReport('logo',loaded,total), false),
  assemblyLoadImage('.opening-wordmark', 'l02_assets/author-wordmark.webp', (loaded,total)=>assemblyImageReport('wordmark',loaded,total), false),
  assemblyLoadImage('body', 'l02_assets/scene-bg.webp', (loaded,total)=>assemblyImageReport('scene',loaded,total), true)
]).then(result => { assemblyEmit('assembly-progress', 18, '首屏图片准备完成'); return result; });
const steps = [
  {title:'左履带总成', short:'左履带', icon:'track', desc:'把左履带拖到左边亮亮的点点。', nodes:['track_L']},
  {title:'右履带总成', short:'右履带', icon:'track', desc:'把右履带放到右边亮亮的点点。', nodes:['track_R']},
  {title:'上车体与驾驶室', short:'上车体', icon:'cab', desc:'把车身放到圆圆的底座上。', nodes:['upper_body']},
  {title:'动臂总成', short:'动臂', icon:'boom', desc:'把动臂对准大圆点。', nodes:['boom']},
  {title:'斗杆总成', short:'斗杆', icon:'stick', desc:'把斗杆接到动臂前面。', nodes:['stick']},
  {title:'铲斗总成', short:'铲斗', icon:'bucket', desc:'把铲斗装到最前面。', nodes:['bucket']},
  {title:'动臂液压缸', short:'动臂油缸', icon:'ram', desc:'把两根大油缸装上。', nodes:['boom_ram_L_barrel','boom_ram_R_barrel','boom_ram_L_rod','boom_ram_R_rod']},
  {title:'斗杆液压缸', short:'斗杆油缸', icon:'ram', desc:'把斗杆油缸装好。', nodes:['stick_ram_barrel','stick_ram_rod']},
  {title:'铲斗液压缸', short:'铲斗油缸', icon:'ram', desc:'把铲斗油缸装好。', nodes:['bucket_ram_barrel','bucket_ram_rod']},
  {title:'驾驶室门与最终检查', short:'驾驶室门', icon:'door', desc:'把门装上，挖掘机完成啦！', nodes:['door_cab']}
];
const cardGroups = [0,0,0,1,1,1,1,1,1,2];
let activeCardGroup = 0;

document.body.classList.add('opening');
document.body.insertAdjacentHTML('beforeend', '<style id="excavator-level2-overrides">\n#rail{display:flex;flex-direction:column;gap:.42em;align-items:stretch;justify-content:center;padding:1.1em .7em;max-height:48vh;overflow:auto}.exc-rail-step{display:flex;align-items:center;gap:.55em;color:#b7d7df;font-size:.72em;opacity:.65}.exc-rail-step i{width:1.25em;height:1.25em;border:1px solid #76d8cc99;border-radius:50%;display:grid;place-items:center;font-style:normal;font-size:.78em}.exc-rail-step.active{opacity:1;color:#fff}.exc-rail-step.active i{background:#ffbe36;color:#152432;border-color:#ffbe36}.exc-rail-step.done i{background:#74f4d6;color:#14313b;border-color:#74f4d6}.exc-rail-step.done{opacity:.92}.exc-rail-step b{font-weight:700}.exc-card{min-width:7.8em;max-width:11em;padding:.62em .72em;border:1px solid #78dcca55;border-radius:1em;background:linear-gradient(145deg,#123d4eea,#0c2538e8);display:grid;gap:.2em;text-align:left;box-shadow:0 8px 22px #00131f55;transition:transform .16s,border-color .16s,background .16s}.exc-card:hover{transform:translateY(-4px);border-color:#7bffe2}.exc-card b{font:900 .75em Arial;color:#77ead9}.exc-card span{font-size:.86em;color:#e9ffff}.exc-card small{display:none}.exc-card.done{background:linear-gradient(145deg,#185247e8,#123b39e8);border-color:#65e5bc}.exc-card.active{border-color:#ffca57;box-shadow:0 0 0 2px #ffca5730,0 12px 28px #00131f77}.exc-card:disabled{opacity:.55}.exc-tab{padding:.45em .7em;color:#a8d0d5;font-size:.72em;border-bottom:2px solid transparent}.exc-tab.active{color:#fff;border-color:#ffbd3b}.exc-muted{color:#8eb4bb!important}.exc-pulse{animation:excPulse 1.1s ease-in-out infinite}@keyframes excPulse{0%,100%{filter:brightness(1)}50%{filter:brightness(1.35)}}.exc-icon{width:100%;height:4.55em;display:grid;place-items:center;border-radius:.65em;background:linear-gradient(145deg,#0a2334,#102f42);color:#7ff3df;margin-bottom:.12em;overflow:hidden}.exc-icon svg,.exc-icon img{width:100%;height:100%;object-fit:contain;display:block}.exc-icon svg{width:1.7em;height:1.7em;stroke:currentColor;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}.exc-icon img{filter:drop-shadow(0 4px 4px #00131f99)}.exc-collision{margin-top:.65em;padding:.55em .7em;border:1px solid #76d8cc55;border-radius:.7em;color:#b9d7de;background:#08213199;font-size:.72em;line-height:1.35}.exc-collision.good{border-color:#65e5bc;color:#9dffe2;background:#11483c99}.exc-collision.bad{border-color:#ff806d;color:#ffb0a2;background:#4b1d2699}.exc-motion{margin-top:.7em;padding:.75em;border:1px solid #72d6c755;border-radius:.8em;background:#082131dd}.exc-motion h3{margin:0 0 .45em;font-size:.8em;color:#e9ffff}.exc-motion label{display:grid;grid-template-columns:4.1em 1fr 3em;gap:.4em;align-items:center;font-size:.68em;color:#b8d6dc;margin:.34em 0}.exc-motion input{accent-color:#ffbf3e;width:100%}.exc-motion output{text-align:right;color:#ffdb80}.exc-motion .motion-actions{display:flex;gap:.4em;margin-top:.55em}.exc-motion button{flex:1;padding:.42em .3em;border:1px solid #6dd7c866;border-radius:.55em;background:#12394a;color:#dff;font-size:.68em}.exc-motion button:hover{border-color:#ffbf3e}.exc-motion.exc-discover{position:relative;z-index:8;animation:excMotionDiscover 1.9s ease-out 0s 2}.exc-motion.exc-discover::after{content:"";position:absolute;inset:-.7em;border:2px solid #ffd45d;border-radius:1.05em;box-shadow:0 0 1.6em #ffd45dcc,0 0 3.2em #ff9e3d66;pointer-events:none;animation:excMotionRing 1.9s ease-out 0s 2}@keyframes excMotionDiscover{0%,100%{box-shadow:0 0 0 0 #ffd45d00,0 0 0 #ffb13b00}35%,65%{box-shadow:0 0 0 .45em #ffd45d99,0 0 2em #ffb13bcc;transform:translateY(-.12em)}}@keyframes excMotionRing{0%,100%{opacity:0;transform:scale(.96)}35%,65%{opacity:1;transform:scale(1)}}.exc-guide{border-color:#ffbf3e!important;color:#ffe5a9!important}\n</style>');
document.body.insertAdjacentHTML('beforeend','<style id="excavator-level2-ui-extra">#snow{display:block!important}.exc-mascot{display:none!important}#dyes{display:flex!important;flex-direction:column;gap:.4em;padding:.55em .35em!important}#dyes button{width:1.55em!important;height:1.55em!important;display:block!important;border:2px solid #ffffff99!important}</style>');
document.body.insertAdjacentHTML('beforeend','<style id="excavator-level2-first-shell">.exc-card{position:relative;background:linear-gradient(157deg,#fff,#cfe2ea);border:2px solid #f3ffff;color:#13384a;box-shadow:0 3px 0 #7397a6,0 6px 11px #042b4940;border-radius:1.08em;cursor:grab}.exc-card:hover{transform:translateY(-.27em)}.exc-card b{color:#1d5d69}.exc-card span{color:#13384a;font-weight:800}.exc-card .exc-icon{background:linear-gradient(145deg,#f9fdff,#d5e8ef);border:1px solid #c4e0e8}.exc-card.active{background:linear-gradient(#fffde7,#ffe281);border-color:#ffdc7d;box-shadow:inset 0 0 0 1px #ffe79b,0 0 0 2px #ffbf38,0 4px 14px #0003}.exc-card.done{background:linear-gradient(#def6ff,#b4d4e4);border-color:#b9e8f1}.exc-card:disabled{opacity:.55}</style>');
$('guide')?.insertAdjacentHTML('afterbegin','<span class="exc-mascot" aria-hidden="true"><span class="hat"></span><span class="head"><i class="eye left"></i><i class="eye right"></i><i class="smile"></i></span><span class="body"><i class="badge">理</i></span><i class="arm left"></i><i class="arm right"></i></span>');const toolGlyphs={all:'<path d="M4 6h16M4 12h16M4 18h16"/>',lights:'<path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.2 2.2m8.4 8.4 2.2 2.2m0-12.6-2.2 2.2M7.8 16.2l-2.2 2.2"/><circle cx="12" cy="12" r="3.5"/>',horn:'<path d="M4 13h4l8 5V6l-8 5H4z"/><path d="M19 9c1.4 1.7 1.4 4.3 0 6M21 7c2.2 2.8 2.2 7.2 0 10"/>',music:'<path d="M8 18V6l11-2v12"/><circle cx="5.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',sound:'<path d="M4 14h4l5 4V6L8 10H4z"/><path d="M17 10c1.8 1.2 1.8 2.8 0 4"/>',clean:'<path d="M4 5h16v14H4z"/><circle cx="12" cy="12" r="3"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4.2 1.8c-1.2.9-1.7 1.3-1.7 2.7M12 17h.01"/>',trace:'<path d="M4 18 10 6l4 7 2-4 4 9"/>',room:'<path d="M5 19V7l7-4 7 4v12M8 19v-5h8v5"/>',plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',home:'<path d="m4 11 8-7 8 7v8H4zM9 19v-5h6v5"/>',level2:'<path d="M4 6h16v12H4z"/><path d="M8 10h8M8 14h5"/>'};
function setToolGlyph(id,key,label){const el=$(id);if(!el)return;el.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+(toolGlyphs[key]||'')+'</svg>';if(label){el.title=label;el.setAttribute('aria-label',label)}}
[['all','all','总览'],['lights','lights','切换星环灯'],['horn','horn','鸣笛'],['music','music','背景音乐'],['sound','sound','提示音与配音'],['clean','clean','拍照模式'],['help','help','玩法说明'],['fullscreenTool','help','切换全屏'],['level2','level2','当前第二关'],['trace','trace','实时光线追踪'],['room','room','施工场地'],['plus','plus','放大'],['minus','minus','缩小'],['home','home','恢复视角']].forEach(([id,key,label])=>setToolGlyph(id,key,label));
toolGlyphs.fullscreen = '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>';
setToolGlyph('fullscreenTool','fullscreen','切换全屏');
document.body.insertAdjacentHTML('beforeend','<style id="excavator-level2-decompose-style">.exc-rail-decompose{display:flex;align-items:center;justify-content:center;gap:.42em;margin-top:.55em;padding:.58em .55em;border:1px solid #78dcca66;border-radius:.8em;background:linear-gradient(145deg,#123d4eea,#0c2538e8);color:#dff;font-weight:800;font-size:.72em;box-shadow:0 7px 18px #00131f55;transition:transform .16s,border-color .16s,background .16s}.exc-rail-decompose svg{width:1.45em;height:1.45em;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}.exc-rail-decompose:not(:disabled):hover{transform:translateY(-.15em);border-color:#ffd45d}.exc-rail-decompose:not(:disabled).active{background:linear-gradient(#fffde7,#ffdc86);border-color:#ffbd38;color:#173344;box-shadow:0 0 0 2px #ffbd3844,0 5px 16px #00131f66}.exc-rail-decompose:disabled{opacity:.45;cursor:not-allowed}</style>');
const dyeColors=[0xe6a72d,0x3c7f98,0xc9553f,0x69757a];
if($('dyes')){$('dyes').innerHTML=dyeColors.map((c,i)=>'<button type="button" data-dye="'+c.toString(16)+'" aria-label="车漆颜色 '+(i+1)+'" title="车漆颜色 '+(i+1)+'" style="background:#'+c.toString(16)+'"></button>').join('')}$('tabs').innerHTML = '<button class="exc-tab active">底盘</button><button class="exc-tab">工作装置</button><button class="exc-tab">收尾</button>';
$('all').textContent = '总览';
$('qty').textContent = '0 / 10';
$('rest').textContent = '从左边开始，把小零件拖到亮亮的点点上。';
$('promptLine').textContent = '小朋友，按住零件，拖到亮亮的点点！';
($('right') || document.body).insertAdjacentHTML('beforeend','<section id="motionPanel" class="panel exc-motion" hidden><h3>工作装置动作</h3><label>回转<input id="motionSwing" type="range" min="-70" max="70" value="0"><output id="motionSwingOut">0°</output></label><label>动臂<input id="motionBoom" type="range" min="-45" max="45" value="0"><output id="motionBoomOut">0°</output></label><label>斗杆<input id="motionStick" type="range" min="-55" max="55" value="0"><output id="motionStickOut">0°</output></label><label>铲斗<input id="motionBucket" type="range" min="-65" max="65" value="0"><output id="motionBucketOut">0°</output></label><div class="motion-actions"><button id="motionDemo">自动演示</button><button id="motionReset">复位动作</button></div></section>');

const canvas = $('view');
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
// Keep the authored Blender lookdev within a readable real-time exposure range.
// The earlier value clipped the yard materials to a nearly white frame.
renderer.toneMappingExposure = .94;
// Three r160 uses physically correct lights by default. Keeping the default avoids
// the deprecated useLegacyLights property and the warning it emits in the console.
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x3b4d53);
scene.fog = new THREE.Fog(0x52666d, 48, 125);
const camera = new THREE.PerspectiveCamera(42, 1, .04, 160);
camera.position.set(10, 14, 9);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.enablePan = true;
controls.target.set(0, 0, 1.2);
const hemi = new THREE.HemisphereLight(0xbcecff, 0x18252e, 1.55);
scene.add(hemi);
const key = new THREE.DirectionalLight(0xffd49a, 2.45);
key.position.set(8,-10,13);
key.castShadow = true;
key.shadow.mapSize.set(3072,3072);
key.shadow.radius = 5;
key.shadow.bias = -0.00025;
key.shadow.normalBias = .025;
Object.assign(key.shadow.camera,{left:-34,right:34,top:34,bottom:-34,near:.1,far:90});
key.shadow.camera.updateProjectionMatrix();
scene.add(key);
const fill = new THREE.DirectionalLight(0x78b6ff, .95);
fill.position.set(-8,-4,7);
scene.add(fill);
const rim = new THREE.DirectionalLight(0x82d8ff, .78);
rim.position.set(1,9,10);
scene.add(rim);
const bounce = new THREE.PointLight(0xffb968, .65, 34, 1.8);
bounce.position.set(-12,5,4);
scene.add(bounce);
const pmrem = new THREE.PMREMGenerator(renderer);
const roomEnvironment = new RoomEnvironment(renderer);
scene.environment = pmrem.fromScene(roomEnvironment, .04).texture;
roomEnvironment.traverse?.((node)=>{ if(node.geometry) node.geometry.dispose?.(); });
function yardTexture(base='#737978', accent='#4a514f', detail='concrete'){
  const c=document.createElement('canvas'); c.width=c.height=512; const q=c.getContext('2d');
  q.fillStyle=base; q.fillRect(0,0,512,512);
  let seed=7319; const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  for(let i=0;i<2600;i++){const x=rand()*512,y=rand()*512,r=.3+rand()*2.4;q.fillStyle=rand()>.5?'rgba(255,255,255,.045)':'rgba(10,16,18,.055)';q.beginPath();q.arc(x,y,r,0,Math.PI*2);q.fill();}
  if(detail==='grass'){
    // Low-frequency meadow color with sparse blades and worn patches. The
    // lighting still supplies the directional shading and contact shadows.
    for(let i=0;i<720;i++){
      const x=rand()*512,y=rand()*512,h=1.5+rand()*5.5;
      q.strokeStyle=rand()>.55?'rgba(139,166,86,.30)':'rgba(24,49,25,.28)';
      q.lineWidth=.7+rand()*1.1;
      q.beginPath();q.moveTo(x,y);q.lineTo(x+(rand()-.5)*2,y-h);q.stroke();
    }
    q.globalAlpha=.18;q.fillStyle='#a8b86c';
    for(let i=0;i<28;i++){q.beginPath();q.arc(rand()*512,rand()*512,5+rand()*18,0,Math.PI*2);q.fill();}
    q.globalAlpha=1;
  }else if(detail==='concrete'){
    q.strokeStyle='rgba(35,45,44,.28)';q.lineWidth=2;
    for(let x=64;x<512;x+=128){q.beginPath();q.moveTo(x,0);q.lineTo(x,512);q.stroke();}
    for(let y=64;y<512;y+=128){q.beginPath();q.moveTo(0,y);q.lineTo(512,y);q.stroke();}
    q.strokeStyle='rgba(255,255,255,.12)';q.lineWidth=1;
    for(let x=68;x<512;x+=128){q.beginPath();q.moveTo(x,0);q.lineTo(x,512);q.stroke();}
  }else{
    q.strokeStyle=accent;q.globalAlpha=.26;q.lineWidth=4;
    for(let i=-512;i<1024;i+=30){q.beginPath();q.moveTo(i,0);q.lineTo(i+512,512);q.stroke();}
    q.globalAlpha=1;
  }
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(4,4);t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy?.()||1);return t;
}
const grassMap=yardTexture('#4f6f3e','#2f4c2e','grass');
const ground = new THREE.Mesh(new THREE.PlaneGeometry(92,76,1,1), new THREE.MeshStandardMaterial({color:0x78985a,map:grassMap,roughness:.97,metalness:.01,normalScale:new THREE.Vector2(.12,.12)}));
ground.rotation.x = -Math.PI/2;
ground.position.y = -.025;
ground.receiveShadow = true;
scene.add(ground);
const yard = new THREE.Group();
yard.name = 'construction-yard';
scene.add(yard);
let detailedYardRoot = null;
let constructionVisible = true;
function yardBox(size, position, color, roughness=.82){
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0],size[1],size[2]), new THREE.MeshStandardMaterial({color,roughness,metalness:.04}));
  mesh.position.set(position[0],position[1],position[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  yard.add(mesh);
  return mesh;
}
function yardCylinder(radius, height, position, color){
  const r = Number.isFinite(Number(radius)) && Number(radius) > 0 ? Number(radius) : .1;
  const h = Number.isFinite(Number(height)) && Number(height) > 0 ? Number(height) : 1;
  const p = Array.isArray(position) && position.length >= 3 ? position.map(Number) : [0,h/2,0];
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,16), new THREE.MeshStandardMaterial({color,roughness:.82,metalness:.05}));
  mesh.position.set(Number.isFinite(p[0])?p[0]:0,Number.isFinite(p[1])?p[1]:h/2,Number.isFinite(p[2])?p[2]:0);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  yard.add(mesh);
  return mesh;
}
function yardPlane(size,position,material,rotationX=-Math.PI/2){
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(size[0],size[1]),material);mesh.rotation.x=rotationX;mesh.position.set(position[0],position[1],position[2]);mesh.receiveShadow=true;yard.add(mesh);return mesh;
}
function yardCone(radius,height,position,color){
  const cone=new THREE.Mesh(new THREE.ConeGeometry(radius,height,20),new THREE.MeshStandardMaterial({color,roughness:.58,metalness:.05}));cone.position.set(position[0],position[1]+height/2,position[2]);cone.castShadow=true;cone.receiveShadow=true;yard.add(cone);return cone;
}
function yardCable(a,b,color=0x1c2428,r=.035){
  const va=new THREE.Vector3(...a),vb=new THREE.Vector3(...b),d=vb.clone().sub(va),mid=va.clone().add(vb).multiplyScalar(.5);
  const length=Number.isFinite(d.length)&&d.length>.001?d.length:.001;
  const mesh=new THREE.Mesh(new THREE.CylinderGeometry(Math.max(.005,Number(r)||.035),Math.max(.005,Number(r)||.035),length,10),new THREE.MeshStandardMaterial({color,roughness:.42,metalness:.42}));mesh.position.copy(mid);if(d.length>.001)mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());mesh.castShadow=true;yard.add(mesh);return mesh;
}
function buildConstructionYard(){
  const asphaltMap=yardTexture('#3d4748','#a58a49','asphalt');
  const asphaltMat=new THREE.MeshStandardMaterial({color:0x4b5555,map:asphaltMap,roughness:.86,metalness:.04});
  yardPlane([46,15],[0,.086,13],asphaltMat);
  yardPlane([15,44],[-22,.088,-1],asphaltMat);
  const lineMat=new THREE.MeshStandardMaterial({color:0xf0be4a,roughness:.56,metalness:.12,emissive:0x241707,emissiveIntensity:.24});
  for(const x of [-15,15]) yardBox([.13,.025,42],[x,.12,-1],0xf0be4a,.56);
  for(const z of [6,14,22]) yardBox([42,.025,.13],[0,.12,z],0xd9aa47,.56);
  const puddleMat=new THREE.MeshPhysicalMaterial({color:0x284e5b,roughness:.08,metalness:.22,transmission:.15,transparent:true,opacity:.42,clearcoat:.9,clearcoatRoughness:.08});
  yardPlane([8,3],[18,.11,9],puddleMat);yardPlane([5,2],[-16,.112,12],puddleMat);
  yardBox([115,.16,96],[0,-.13,0],0x5d564b,.98).name='fallback-yard-base';
  // The apron is deliberately dark so it reads as damp asphalt beneath the
  // lighter concrete staging slab and does not clip to white under ACES.
  yardBox([60,.10,46],[0,.025,0],0x30393a,.92).name='fallback-yard-apron';
  for(const x of [-28,-21,-14,14,21,28]){
    yardCylinder(.16,3.0,[x,1.5,-22],0xd58f3f);
    yardBox([.08,2.4,.08],[x,1.35,-22],0xf1bd55,.7);
  }
  yardBox([58,.12,.12],[0,2.25,-22],0xe8a63f,.72);
  yardBox([58,.12,.12],[0,.78,-22],0xe8a63f,.72);
  for(const x of [-28,-21,-14,14,21,28]) yardBox([.12,1.35,.08],[x,.85,-22],0x9c5d2c,.8);
  const containerA=yardBox([12,4.2,5],[-23,2.1,-30],0xb85b3d,.86);
  const containerB=yardBox([11,4.2,5],[-9,2.1,-30],0x3e6871,.82);
  for(const x of [-28.6,-26.2,-23.8,-21.4,-19]) yardBox([.08,3.7,.06],[x,2.1,-27.48],0xe0a15c,.48);
  for(const x of [-14.2,-12,-9.8,-7.6,-5.4]) yardBox([.08,3.7,.06],[x,2.1,-27.48],0x8cb4b7,.5);
  for(const x of [-28.6,-26.2,-23.8,-21.4,-19]) yardBox([.16,3.9,.12],[x,2.1,-32.52],0x6e392b,.58);
  for(const x of [-14.2,-12,-9.8,-7.6,-5.4]) yardBox([.16,3.9,.12],[x,2.1,-32.52],0x23464f,.58);
  for(const x of [-28.8,-17.2,-14.5,-3.8]) for(const z of [-32.5,-27.5]) yardBox([.32,.32,.32],[x,4.3,z],0x32383b,.4);
  yardBox([3.2,3.3,.09],[-23,2.05,-27.43],0xd9a04d,.62);yardBox([.12,3.0,2.5],[-24.6,2.1,-27.38],0x6e3a2d,.58);
  yardBox([2.8,3.3,.09],[-9,2.05,-27.43],0x78a7ac,.62);yardBox([.12,3.0,2.5],[-10.4,2.1,-27.38],0x244a53,.58);
  // Keep the procedural fallback low-profile. The previous tall scaffold and
  // overhead cable pass read as floating fragments when the Blender yard was
  // rotated into the browser coordinate system. Containers, fence rails and
  // work lights come from the authored GLB, so only grounded staging props are
  // kept here as a safe fallback.
  for(const z of [-8,-12,-16]) yardBox([2.8,1.0,1.2],[28,.5,z],0x9c9e98,.98);
  for(const z of [-18,-14,-10,-6]) yardBox([2.2,.5,2.2],[28,.25,z],0xb2b1a5,.97);
  for(const x of [-20,-15,-10]) yardBox([3.2,.8,1.6],[x,.4,18],0x8a8b84,.98);
  yardBox([22,.6,1.2],[12,.3,18],0xc7b18a,.96);
  for(const x of [-30,-24,-18]) yardCylinder(.09,2.2,[x,1.1,-12],0x4e5a59);
  // traffic cones and timber pallets give the yard scale
  for(const [x,z] of [[-5,10],[3,13],[14,5],[25,-4]]){yardCone(.34,1.05,[x,.04,z],0xe56d2e);yardBox([.52,.08,.52],[x,.28,z],0xf5d068,.65);}
  for(const [x,z] of [[-16,18],[-12,18],[6,17]]){yardBox([2.8,.16,1.8],[x,.16,z],0x806044,.82);for(const dx of [-1.1,0,1.1])yardBox([.1,.4,1.72],[x+dx,.38,z],0x9b704f,.78);}
}
buildConstructionYard();

let model = null;
let motionModel = null;
let decomposeModel = null;
let decomposeActive = false;
let decomposeAnim = null;
let decomposeEntries = [];
let modelCenter = new THREE.Vector3();
let modelSize = new THREE.Vector3(8,4,4);
const partMap = new Map();
const targetState = new Map();
const raycaster = new THREE.Raycaster();
const dragPlane = new THREE.Plane();
const dragHit = new THREE.Vector3();
const dragNormal = new THREE.Vector3();
const dragAnchor = new THREE.Vector3();
const dragLocalAnchor = new THREE.Vector3();
const dragBatch = [];
let guideGroup = null;
let activeDragStep = null;
let current = 0;
let completed = 0;
let lightWarm = true;
let motionActive = false;
let motionDemo = false;
let motionTime = 0;
let guidePulseTime = 0;
let motionNodes = {};
let motionBase = {};
// Hydraulic links are kept as explicit kinematic pairs.  The source GLB stores
// each barrel and rod as separate children, so rotating only the boom/stick/bucket
// leaves the cylinders at their rest pose and causes visible intersections.
const hydraulicLinks = [
  // Axes follow the authored GLB meshes. Boom and bucket pistons run along
  // local Z, while the stick piston runs along local Y.
  {barrel:'boom_ram_L_barrel', rod:'boom_ram_L_rod', axis:'z'},
  {barrel:'boom_ram_R_barrel', rod:'boom_ram_R_rod', axis:'z'},
  {barrel:'stick_ram_barrel', rod:'stick_ram_rod', axis:'y'},
  {barrel:'bucket_ram_barrel', rod:'bucket_ram_rod', axis:'z'}
];
let hydraulicState = [];
const clock = new THREE.Clock();
let speechReady = false;
let voiceEnabled = true;
let musicEnabled = true;
const qaMode = new URLSearchParams(window.location.search).has('qa');
const stepVoiceLines = [
  '左履带，拖这里！',
  '右履带，放这里！',
  '车身放上去，咔哒！',
  '动臂来啦，对准点点！',
  '斗杆放这里！',
  '铲斗装上去！',
  '大油缸，装好啦！',
  '小油缸，放这里！',
  '铲斗油缸，装好啦！',
  '门门装好啦！'
];
const bgAudio = new Audio();
bgAudio.loop = true;
bgAudio.preload = 'none';
bgAudio.volume = .18;
const assemblyAudioReport = assemblyByteGroup(18, 10, '正在准备背景音乐');
let bgAudioReady = Promise.resolve(true);
let bgAudioLoaded = false;
const completeAudio = $('win') || new Audio('audio/complete.mp3');
completeAudio.preload = 'auto';
completeAudio.volume = .5;
const level2VoiceAudio = new Audio();
level2VoiceAudio.preload = 'auto';
level2VoiceAudio.volume = .94;
const level2VoiceMap = new Map([
  ['左履带，拖这里！ 按住小零件，拖过来！','audio/level2_voice/level2_01_normal.mp3'],
  ['右履带，放这里！ 按住小零件，拖过来！','audio/level2_voice/level2_02_normal.mp3'],
  ['车身放上去，咔哒！ 按住小零件，拖过来！','audio/level2_voice/level2_03_normal.mp3'],
  ['动臂来啦，对准点点！ 按住小零件，拖过来！','audio/level2_voice/level2_04_normal.mp3'],
  ['斗杆放这里！ 按住小零件，拖过来！','audio/level2_voice/level2_05_normal.mp3'],
  ['铲斗装上去！ 按住小零件，拖过来！','audio/level2_voice/level2_06_normal.mp3'],
  ['大油缸，装好啦！ 按住小零件，拖过来！','audio/level2_voice/level2_07_normal.mp3'],
  ['小油缸，放这里！ 按住小零件，拖过来！','audio/level2_voice/level2_08_normal.mp3'],
  ['铲斗油缸，装好啦！ 按住小零件，拖过来！','audio/level2_voice/level2_09_normal.mp3'],
  ['门门装好啦！ 按住小零件，拖过来！','audio/level2_voice/level2_10_normal.mp3'],
  ['左履带，拖这里！ 放手就好！','audio/level2_voice/level2_01_drop.mp3'],
  ['右履带，放这里！ 放手就好！','audio/level2_voice/level2_02_drop.mp3'],
  ['车身放上去，咔哒！ 放手就好！','audio/level2_voice/level2_03_drop.mp3'],
  ['动臂来啦，对准点点！ 放手就好！','audio/level2_voice/level2_04_drop.mp3'],
  ['斗杆放这里！ 放手就好！','audio/level2_voice/level2_05_drop.mp3'],
  ['铲斗装上去！ 放手就好！','audio/level2_voice/level2_06_drop.mp3'],
  ['大油缸，装好啦！ 放手就好！','audio/level2_voice/level2_07_drop.mp3'],
  ['小油缸，放这里！ 放手就好！','audio/level2_voice/level2_08_drop.mp3'],
  ['铲斗油缸，装好啦！ 放手就好！','audio/level2_voice/level2_09_drop.mp3'],
  ['门门装好啦！ 放手就好！','audio/level2_voice/level2_10_drop.mp3'],
  ['装好啦！现在可以拖右边的小滑杆了。','audio/level2_voice/level2_complete.mp3'],
  ['装好啦！拖右边的小滑杆，让挖掘机动起来！','audio/level2_voice/level2_prompt_complete.mp3'],
  ['拖右边的小滑杆，挖掘机动起来！','audio/level2_voice/level2_guide_complete.mp3'],
  ['挖掘机鸣笛，准备开始作业。','audio/level2_voice/level2_horn.mp3']
]);
const spokenVoiceLines = new Set();
function speakLine(text){
  if(!speechReady || !voiceEnabled) return;
  if(spokenVoiceLines.has(text)) return;
  const audioSrc = level2VoiceMap.get(text);
  if(audioSrc){
    spokenVoiceLines.add(text);
    if('speechSynthesis' in window) speechSynthesis.cancel();
    level2VoiceAudio.pause();
    level2VoiceAudio.src = audioSrc;
    level2VoiceAudio.currentTime = 0;
    level2VoiceAudio.play().catch(()=>{});
    return;
  }
  if(!('speechSynthesis' in window)) return;
  spokenVoiceLines.add(text);
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'zh-CN';
  utterance.rate = .92;
  utterance.pitch = 1.08;
  speechSynthesis.speak(utterance);
}
function startWorkshopAudio(){
  speechReady = true;
  if(!bgAudioLoaded){ bgAudioLoaded = true; bgAudio.src = 'l02_audio/score.mp3'; bgAudio.load(); }
  if(musicEnabled) bgAudio.play().catch(()=>{});
}

function resize(){
  const r = canvas.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  camera.aspect = Math.max(.1, r.width / Math.max(1,r.height));
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
new ResizeObserver(resize).observe(canvas);
resize();

function iconSvg(type){
  const common = 'viewBox="0 0 24 24" aria-hidden="true"';
  const paths = {
    track:'<rect x="3" y="6" width="18" height="12" rx="5"/><path d="M7 9v6M10 8v8M14 8v8M17 9v6"/>',
    cab:'<path d="M4 18V8l4-3h7l5 5v8"/><path d="M8 8v5h8v-3l-2-2M4 18h16M7 18v2M17 18v2"/>',
    boom:'<path d="M4 16 8 7h11M8 7l4 9M12 16h8"/><circle cx="4" cy="16" r="2"/><circle cx="20" cy="16" r="2"/>',
    stick:'<path d="M4 16 9 8l10 3-5 5H4Z"/><circle cx="4" cy="16" r="2"/><circle cx="19" cy="11" r="2"/>',
    bucket:'<path d="m5 6 14 3-3 10H8L5 6Z"/><path d="m7 19-2 2M11 19v2M16 19l2 2"/>',
    ram:'<path d="M4 17 18 7"/><path d="m7 19 2 2M17 5l2 2"/><rect x="3" y="15" width="5" height="3" rx="1" transform="rotate(-35 3 15)"/>',
    door:'<path d="M6 20V4h10v16M6 4l7 3v13M16 20h3M13 13h1"/>'
  };
  return '<svg '+common+'>'+ (paths[type] || paths.cab) +'</svg>';
}
function mountMascot(){
  const canvasMascot = $('snow');
  if(!canvasMascot) return;
  canvasMascot.style.display='block';
  // Keep the mascot canvas genuinely transparent.  Straight-alpha output avoids
  // the dark premultiplied fringe that was visible around the fur when it sat on
  // the pale speech bubble.
  const rendererMascot = new THREE.WebGLRenderer({canvas:canvasMascot,alpha:true,antialias:true,premultipliedAlpha:false,powerPreference:'low-power'});
  rendererMascot.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  rendererMascot.setClearColor(0x000000,0);
  const world = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1.82,1.82,1.69,-1.69,.1,25);
  cam.position.set(0,.35,6); cam.lookAt(0,.24,0);
  const tau=Math.PI*2, pi=Math.PI, sides=[1,-1];
  const c=Math.cos, s=Math.sin, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const range=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n));
  const group=(parent=world,x=0,y=0,z=0)=>{const g=new THREE.Group();parent.add(g);g.position.set(x,y,z);return g};
  const mat=(color,metalness=0,roughness=.4,props={})=>new THREE.MeshStandardMaterial({color,metalness,roughness,side:THREE.DoubleSide,...props});
  const plain=(color)=>new THREE.MeshBasicMaterial({color,toneMapped:false,side:THREE.DoubleSide});
  const mesh=(parent,geo,material)=>{const o=new THREE.Mesh(geo,material);parent.add(o);return o};
  const ball=(parent,material,x,y,z,a,b=a,d=a)=>{const o=mesh(parent,new THREE.SphereGeometry(1,24,14),material);o.position.set(x,y,z);o.scale.set(a,b,d);return o};
  const path=(parent,material,points,r=.005,closed=false,div=5)=>{const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)),closed);return mesh(parent,new THREE.TubeGeometry(curve,Math.max(8,(points.length-1)*div),r,6,closed),material)};
  const sheet=(parent,material,nu,nv,fn)=>{const v=[],idx=[],uv=[];for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){v.push(...fn(i/nu,j/nv));uv.push(i/nu,j/nv);if(i&&j){const a=j*(nu+1)+i,b=a-nu-1;idx.push(b-1,b,a,a,a-1,b-1)}}const g=new THREE.BufferGeometry();g.setIndex(idx);g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();return mesh(parent,g,material)};
  const makeFabric=()=>{const textureCanvas=document.createElement('canvas');textureCanvas.width=textureCanvas.height=256;const q=textureCanvas.getContext('2d');const image=q.createImageData(256,256);let seed=91257;for(let i=0;i<image.data.length;i+=4){seed=Math.imul(1664525,seed)+1013904223>>>0;const v=138+117*(seed/4294967296);image.data.set([v,v,v,255],i)}q.putImageData(image,0,0);const tex=new THREE.CanvasTexture(textureCanvas);tex.colorSpace=THREE.NoColorSpace;tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(3,2);return tex};
  const fabric=makeFabric();
  const felt=mat(0xc7782d,.02,.94,{map:fabric,bumpMap:fabric,bumpScale:.0036});
  const band=mat(0x5b3020,.04,.53),edge=mat(0xe9a356,0,.8),fluff=mat(0xfff6ec,0,1,{emissive:0x241812,emissiveIntensity:.12}),cocoa=mat(0x35180e,.02,.265,{emissive:0x160806,emissiveIntensity:.08}),glint=plain(0xfffdf7);
  const mascot=group(world),body=group(mascot),hat=group(body,0,.598,0);
  let seed=12731;const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const tuft=(parent,rx,ry,rz,num)=>{const base=mesh(parent,new THREE.SphereGeometry(1,44,28),fluff);base.scale.set(rx,ry,rz);const xyz=[],rgb=[],norms=[];for(let j=0;j<num;j++){const y=rand()*2-1,ang=tau*rand(),a=Math.sqrt(1-y*y),x=a*c(ang),z=a*s(ang);if(z<-.61)continue;const t=(.042+rand()*.066)*rx,dx=(rand()-.5)*.46,dz=(rand()-.5)*.46,light=.76+.29*rand()-.42*clamp((y-.24)*2.2,0,1),w=(.0032+rand()*.0048)*rx;for(const f of [-1,1,0]){const tip=f===0;xyz.push(rx*x+(tip?(x+dx)*t:w*f),ry*y+(tip?(y-.52)*t:w*f*dx),rz*z+(tip?(z+dz)*t:-w*f*x));norms.push(x,y,z);const bright=light*(tip?1.09:.91);rgb.push(bright,bright*.926,bright*.822)}}const geo=new THREE.BufferGeometry();for(const [key,arr] of [['position',xyz],['color',rgb],['normal',norms]])geo.setAttribute(key,new THREE.Float32BufferAttribute(arr,3));mesh(parent,geo,mat(0xffffff,0,1,{vertexColors:true}))};
  tuft(body,1.01,.909,.865,26300);
  const hands=[],eyes=[],smiles=[];
  for(const side of sides){const hand=group(body,side*1.091,-.243,.294);hands.push(hand);tuft(hand,.232,.241,.229,2222);const pupil=group(body,side*.288,.137,.842);eyes.push(pupil);ball(pupil,cocoa,0,0,0,.117,.226,.078);ball(pupil,glint,-.031,.094,.067,.031,.04,.021);smiles.push(path(body,cocoa,range(21,t=>[side*.297+(t-.5)*.293,.076+.125*s(t*pi),.884-.011*c(t*pi)]),.034,false,2))}
  const brim=(u,v)=>{const a=tau*u,f=1+.57*v,lip=v**2;return [c(a)*f,.018+lip*(.354*c(a)**4-.083*s(a)**2)+.037*c(2*a),.81*s(a)*(1+.58*v)]};
  sheet(hat,felt,104,26,brim);path(hat,edge,range(105,u=>brim(u,1)).slice(0,-1),.028,true,2);
  const crown=(u,v,d=0)=>{const a=tau*u,R=1-.23*v-.065*v**8+d;return [R*c(a),.003+v*(.751-.107*s(a)**2)+.021*c(2*a),R*.81*s(a)]};
  sheet(hat,felt,92,28,crown);sheet(hat,felt,92,20,(u,v)=>{const [x,y,z]=crown(u,1);return [x*v,.523+(y-.523)*v*v,z*v]});sheet(hat,band,96,12,(u,v)=>crown(u,.073+.249*v,.015));for(const v of [.074,.322])path(hat,band,range(91,t=>crown(t,v,.015)),.009);hat.rotation.x=.145;hat.rotation.z=.061;
  world.add(new THREE.HemisphereLight(0xfff4ea,0xffdcc1,1.72));
  // A broad frontal fill keeps the fuzzy silhouette warm instead of reading as
  // a black cutout against the white UI panel.
  const frontFill=new THREE.DirectionalLight(0xffead8,1.55);frontFill.position.set(0,1.5,6);world.add(frontFill);
  for(const [x,y,z,p] of [[-3,5,4,1.66],[3,1,2,.43],[1,2,-2,2.71]]){const light=new THREE.DirectionalLight(0xfff8ee,p);light.position.set(x,y,z);world.add(light)}
  const resizeMascot=()=>{const rect=canvasMascot.getBoundingClientRect();rendererMascot.setSize(Math.max(1,rect.width),Math.max(1,rect.height),false);};resizeMascot();new ResizeObserver(resizeMascot).observe(canvasMascot);
  let last=-1,act=-10000,sign=1,cheer=false;const reduced=window.matchMedia('(prefers-reduced-motion:reduce)');
  const draw=(now)=>{requestAnimationFrame(draw);if(document.hidden||now-last<(reduced.matches?460:42))return;last=now;const t=now*.001,dt=Math.max(0,(now-act)*.001),k=reduced.matches?0:1,wave=k*clamp(1-dt/1.6,0,1),happy=cheer&&dt<.94;mascot.position.y=-.061+.049*k*s(t*2.71)+wave*.127*Math.abs(s(dt*6));body.rotation.set(-.045+.056*wave*s(dt*10),.115*sign+.071*k*s(t*1.54),.097+.035*k*s(t*2)+wave*.091*s(dt*10));for(const [i,side] of sides.entries()){const pointing=side===sign;hands[i].position.set(side*(1.026+.08*c(2.6*t)*k*.32),happy?.154+wave*.22*Math.abs(s(dt*10)):pointing?-.26+.103*k*s(3*t)+wave*(.24+.41*s(dt*14)):-.242+.048*k*s(t*3),.295);eyes[i].scale.y=.08+.92*clamp(Math.abs(((t+.8)%3.6)-.2)*12,0,1);eyes[i].visible=!happy;smiles[i].visible=happy}rendererMascot.render(world,cam)};requestAnimationFrame(draw);
}

function detachAssemblyGroups(root){
  const names = ['track_L','track_R','upper_body','boom','stick','bucket','boom_ram_L_barrel','boom_ram_R_barrel','boom_ram_L_rod','boom_ram_R_rod','stick_ram_barrel','stick_ram_rod','bucket_ram_barrel','bucket_ram_rod','door_cab'];
  for(const name of names){
    const node = findAssemblyNode(root,name);
    if(node){
      root.attach(node);
      // GLB node names are prefixed with the asset identifier. Keep the
      // logical assembly key beside the node so snap math never depends on
      // the exporter-specific name.
      node.userData.excAssemblyKey = name;
      partMap.set(name, node);
    }
  }
  const body = findAssemblyNode(root,'body');
  if(body) partMap.set('body', body);
  for(const [name,node] of partMap){
    node.updateWorldMatrix(true,true);
    const box = new THREE.Box3().setFromObject(node);
    targetState.set(name,{position:node.position.clone(), quaternion:node.quaternion.clone(), scale:node.scale.clone(), worldPosition:new THREE.Vector3().setFromMatrixPosition(node.matrixWorld), box:box.clone()});
  }
}
function getAssemblyTarget(node){
  if(!node) return null;
  return targetState.get(node.userData?.excAssemblyKey || node.name) || null;
}
function findAssemblyNode(root,name){
  if(!root) return null;
  const exact = root.getObjectByName(name);
  if(exact) return exact;
  let found = null;
  root.traverse((node)=>{
    if(found || !node.name) return;
    if(node.name === name || node.name.endsWith('_'+name) || node.name.endsWith(name)) found = node;
  });
  return found;
}
function activeSceneModel(){ return decomposeActive && decomposeModel ? decomposeModel : (motionActive && motionModel ? motionModel : model); }
const cameraFollowTarget = new THREE.Vector3();
const cameraFollowOffset = new THREE.Vector3();
let cameraFollowActive = false;
function setWorldPosition(node, worldPosition){
  if(!node) return;
  if(node.parent){ node.parent.updateWorldMatrix(true,false); node.position.copy(node.parent.worldToLocal(worldPosition.clone())); }
  else node.position.copy(worldPosition);
}
function collectDecomposeNodes(){
  if(!decomposeModel) return [];
  const nodes=[];
  for(const step of steps){
    for(const name of step.nodes){
      const node=findAssemblyNode(decomposeModel,name);
      if(!node || nodes.includes(node)) continue;
      // Keep both assembly groups and their named subcomponents. Hydraulic
      // barrels and rods are often children of the boom/stick/bucket groups,
      // and they must receive their own split position too.
      nodes.push(node);
    }
  }
  // World-space placement must be parent-first so a child can be corrected
  // after its parent moves during each animation frame.
  return nodes.sort((a,b)=>{
    const depth=(node)=>{let d=0;for(let p=node.parent;p;p=p.parent)d++;return d;};
    return depth(a)-depth(b);
  });
}
function updateDecomposeButton(){
  const button=$('assemblyExplode');
  if(button){
    button.disabled=completed<10;
    button.classList.toggle('active',decomposeActive);
    button.title=completed<10?'完成拼装后查看分解动画':(decomposeActive?'还原整车':'播放分解动画');
    const label=button.querySelector('span');
    if(label) label.textContent=decomposeActive?'还原整车':'分解展示';
    button.setAttribute('aria-label',decomposeActive?'还原整车':'分解展示');
  }
  const whole=$('assemblyWhole');
  if(whole) whole.classList.toggle('active',!decomposeActive);
}
function startDecompose(target){
  if(completed<10 || !motionModel) return toast('先把挖掘机装好，再看分解动画！');
  const entering=target===1;
  if(!entering){
    if(!decomposeActive || !decomposeModel || !decomposeEntries.length) return;
    if(decomposeAnim) return;
    motionModel.visible=false;
    decomposeModel.visible=true;
    decomposeAnim={from:1,to:0,time:performance.now(),entries:decomposeEntries,reverse:true,duration:620,stagger:115};
    updateDecomposeButton();
    return;
  }
  if(decomposeAnim) return;
  // Start from the neutral authored pose so the hydraulic links and all
  // assembly pieces separate from a predictable, readable configuration.
  motionDemo=false;
  resetMotionValues();
  if(entering && decomposeModel){ scene.remove(decomposeModel); decomposeModel=null; }
  if(!decomposeModel){
    decomposeModel=motionModel.clone(true);
    decomposeModel.visible=false;
    decomposeModel.traverse((o)=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
    scene.add(decomposeModel);
  }
  const nodes=collectDecomposeNodes();
  if(!nodes.length) return toast('分解展示还在准备中，请稍等。');
  const entries=[];
  nodes.forEach((node,index)=>{
    node.updateWorldMatrix(true,true);
    const home=new THREE.Vector3().setFromMatrixPosition(node.matrixWorld);
    const box=new THREE.Box3().setFromObject(node);
    const angle=(index/nodes.length)*Math.PI*2;
    const radius=1.35+(index%3)*.42;
    const lift=Math.max(1.35+(index%4)*.3,.85-box.min.y);
    const far=home.clone().add(new THREE.Vector3(Math.cos(angle)*radius,lift,Math.sin(angle)*radius));
    entries.push({node,home,far});
  });
  decomposeEntries=entries;
  decomposeActive=true;
  motionModel.visible=false;
  decomposeModel.visible=true;
  decomposeAnim={from:0,to:1,time:performance.now(),entries,reverse:false,duration:620,stagger:115};
  if(entering){
    // Fit the camera to the fully separated bounds before the first frame.
    // This keeps every component visible throughout the outward motion.
    for(const entry of entries) setWorldPosition(entry.node,entry.far);
    frameModel();
    for(const entry of entries) setWorldPosition(entry.node,entry.home);
  }
  updateDecomposeButton();
}
function updateDecomposeAnimation(now=performance.now()){
  if(!decomposeAnim) return;
  const elapsed=Math.max(0,now-decomposeAnim.time);
  const duration=decomposeAnim.duration || 620;
  const stagger=decomposeAnim.stagger || 115;
  const lastDelay=Math.max(0,(decomposeAnim.entries.length-1)*stagger);
  let allDone=true;
  for(const [index,entry] of decomposeAnim.entries.entries()){
    const rank=decomposeAnim.reverse ? decomposeAnim.entries.length-1-index : index;
    const p=Math.min(1,Math.max(0,(elapsed-rank*stagger)/duration));
    const eased=p*p*(3-2*p);
    const value=decomposeAnim.from+(decomposeAnim.to-decomposeAnim.from)*eased;
    const pos=entry.home.clone().lerp(entry.far,value);
    setWorldPosition(entry.node,pos);
    if(p<1) allDone=false;
  }
  if(allDone && elapsed>=duration+lastDelay){
    const doneTo=decomposeAnim.to;
    decomposeAnim=null;
    if(doneTo===0){ decomposeActive=false; decomposeModel.visible=false; motionModel.visible=true; frameModel(); }
    else frameModel();
    updateDecomposeButton();
  }
}
function queueCameraFocus(point, immediate=false){
  if(!point) return;
  cameraFollowOffset.copy(camera.position).sub(controls.target);
  cameraFollowTarget.copy(point);
  cameraFollowActive = true;
  if(immediate){
    controls.target.copy(cameraFollowTarget);
    camera.position.copy(cameraFollowTarget).add(cameraFollowOffset);
    cameraFollowActive = false;
  }
}
function focusVisibleAssembly(immediate=false){
  const box = new THREE.Box3();
  for(const [,node] of partMap){ if(node.visible) box.expandByObject(node); }
  if(!box.isEmpty()) queueCameraFocus(box.getCenter(new THREE.Vector3()), immediate);
}
function updateCameraFollow(dt){
  if(!cameraFollowActive || motionActive) return;
  const blend = 1 - Math.exp(-Math.max(.001,dt) * 4.6);
  const desiredCamera = cameraFollowTarget.clone().add(cameraFollowOffset);
  controls.target.lerp(cameraFollowTarget,blend);
  camera.position.lerp(desiredCamera,blend);
  if(controls.target.distanceTo(cameraFollowTarget) < .008) cameraFollowActive = false;
}
function frameModel(){
  const targetModel = activeSceneModel();
  if(!targetModel) return;
  const box = new THREE.Box3().setFromObject(targetModel);
  modelCenter.copy(box.getCenter(new THREE.Vector3()));
  modelSize.copy(box.getSize(new THREE.Vector3()));
  const maxDim = Math.max(modelSize.x, modelSize.y, modelSize.z);
  controls.target.copy(modelCenter);
  controls.target.y = Math.max(1.1, modelCenter.y);
  // Face the authored bucket/warehouse side of the scene. This avoids the
  // previous upward-looking rear view and keeps the worksite in frame.
  // The exploded view needs extra breathing room because its parts spread
  // beyond the assembled footprint and the lower HUD occupies the canvas.
  const viewFactor = decomposeActive ? 1.72 : 1.35;
  const heightFactor = decomposeActive ? 1.32 : 1.05;
  const depthFactor = decomposeActive ? 1.14 : .92;
  camera.position.set(modelCenter.x + maxDim*viewFactor, modelCenter.y + maxDim*heightFactor, modelCenter.z + maxDim*depthFactor);
  camera.lookAt(controls.target);
  controls.minDistance = Math.max(2.5, maxDim*.42);
  controls.maxDistance = maxDim*4;
}
function hideAllParts(){
  for(const [,node] of partMap) node.visible = false;
  const body = partMap.get('body');
  if(body) body.visible = true;
}
function showNodes(names){
  for(const name of names){ const node = partMap.get(name); if(node) node.visible = true; }
}
function restoreAllTransforms(){
  for(const [name,node] of partMap){ const t = targetState.get(name); if(!t) continue; node.position.copy(t.position); node.quaternion.copy(t.quaternion); node.scale.copy(t.scale); }
}
function setCardGroup(group){
  activeCardGroup = Math.max(0, Math.min(2, Number(group) || 0));
  [...document.querySelectorAll('.exc-tab')].forEach((tab,i)=>tab.classList.toggle('active', i === activeCardGroup));
  [...document.querySelectorAll('.exc-card')].forEach((card)=>{ card.hidden = Number(card.dataset.group) !== activeCardGroup; });
}
function setProgress(){
  $('qty').textContent = completed + ' / 10';
  $('line').querySelector('i').style.width = (completed/10*100) + '%';
  [...document.querySelectorAll('.exc-card')].forEach((el,i)=>{ el.classList.toggle('done', i < completed); el.classList.toggle('active', i === current && completed < 10); el.classList.toggle('hint', i === current && completed < 10 && activeDragStep === null); el.classList.toggle('dragging', i === activeDragStep); el.disabled = i > completed || completed >= 10; });
  [...document.querySelectorAll('.exc-rail-step')].forEach((el,i)=>{ el.classList.toggle('done', i < completed); el.classList.toggle('active', i === current && completed < 10); });
  setCardGroup(cardGroups[current] ?? 0);
  updateDecomposeButton();
}
function promptForCurrent(){
  if(completed >= 10){ $('rest').textContent = '全部装好啦！拖右边滑杆，让挖掘机动起来。'; $('promptLine').textContent = '装好啦！拖右边滑杆，让挖掘机动起来！'; $('start').textContent = '重新拼装'; speakLine('装好啦！拖右边的小滑杆，让挖掘机动起来！'); return; }
  const s = steps[current];
  $('rest').textContent = s.desc;
  const line = activeDragStep === current && dragSpawned ? stepVoiceLines[current] + ' 放手就好！' : stepVoiceLines[current] + ' 按住小零件，拖过来！';
  $('promptLine').textContent = line;
  $('piece').textContent = s.title;
  $('note').textContent = s.desc;
  $('start').textContent = current === 0 ? '第一步' : '安装下一件';
  speakLine(line);
}
function stageModel(){
  hideAllParts();
  for(let i=0;i<completed;i++) showNodes(steps[i].nodes);
  setProgress();
  focusVisibleAssembly();
  promptForCurrent();
}
function clearGuides(){
  if(!guideGroup) return;
  scene.remove(guideGroup);
  guideGroup.traverse((o)=>{ if(o.geometry) o.geometry.dispose(); });
  guideGroup = null;
}
function followDragView(){
  if(!dragBatch.length || !model) return;
  const movingBox = new THREE.Box3();
  for(const node of dragBatch) movingBox.expandByObject(node);
  const movingCenter = movingBox.getCenter(new THREE.Vector3());
  queueCameraFocus(modelCenter.clone().lerp(movingCenter,.24));
}
function collisionState(text, kind){
  const el = $('collisionState');
  if(!el) return;
  el.textContent = '碰撞检查：' + text;
  el.classList.toggle('good', kind === 'good');
  el.classList.toggle('bad', kind === 'bad');
}
function prepareDragStep(index, spawnPart = true){
  if(!model) return toast('模型还在加载，请稍等。');
  if(index !== current || completed >= 10){
    if(index < completed) toast('这件已经装好了，可以继续下一件。');
    else if(index > completed) toast('请先按顺序完成前面的零件。');
    return;
  }
  clearGuides();
  activeDragStep = index;
  dragSpawned = spawnPart;
  dragBatch.length = 0;
  if(spawnPart){
    const offset = new THREE.Vector3(-4.1, .72 + index*.08, .22);
    for(const name of steps[index].nodes){
      const node = partMap.get(name);
      const t = targetState.get(name);
      if(!node || !t) continue;
      node.visible = true;
      node.position.copy(t.position).add(offset);
      node.quaternion.copy(t.quaternion);
      node.scale.copy(t.scale);
      dragBatch.push(node);
    }
  }
  guideGroup = new THREE.Group();
  guideGroup.name = 'snap-guides';
  for(const name of steps[index].nodes){
    const t = targetState.get(name);
    if(!t) continue;
    const helper = new THREE.Box3Helper(t.box.clone(), 0x72f4d4);
    helper.material.transparent = true;
    helper.material.opacity = .78;
    guideGroup.add(helper);
    const center = t.box.getCenter(new THREE.Vector3());
    const ring = new THREE.Mesh(new THREE.RingGeometry(.32,.52,32), new THREE.MeshBasicMaterial({color:0xffd04a,transparent:true,opacity:.92,side:THREE.DoubleSide,depthTest:false}));
    ring.position.copy(center).addScaledVector(camera.getWorldDirection(new THREE.Vector3()),-.14);
    ring.quaternion.copy(camera.quaternion);
    ring.renderOrder = 20;
    ring.userData.excSnapRing = true;
    guideGroup.add(ring);
  }
  scene.add(guideGroup);
  const focusBox = new THREE.Box3();
  for(const name of steps[index].nodes){ const t=targetState.get(name); if(t) focusBox.union(t.box); }
  if(!focusBox.isEmpty()) queueCameraFocus(focusBox.getCenter(new THREE.Vector3()));
  collisionState(spawnPart ? '拖动零件到主体上的发光组装点' : '等待从底部按钮拖出零件', '');
  $('fly')?.classList.add('exc-pulse');
  promptForCurrent();
  setProgress();
}
function nearSnap(){
  if(activeDragStep === null || !dragBatch.length) return false;
  let worst = 0;
  let worstScreen = 0;
  const rect = canvas.getBoundingClientRect();
  for(const node of dragBatch){
    const t = getAssemblyTarget(node);
    if(!t) continue;
    node.updateWorldMatrix(true,true);
    const p = new THREE.Vector3().setFromMatrixPosition(node.matrixWorld);
    worst = Math.max(worst, p.distanceTo(t.worldPosition));
    const a = p.clone().project(camera);
    const b = t.worldPosition.clone().project(camera);
    const sx = (a.x-b.x) * rect.width / 2;
    const sy = (a.y-b.y) * rect.height / 2;
    worstScreen = Math.max(worstScreen, Math.hypot(sx,sy));
  }
  return worst < 2.4 || worstScreen < Math.max(78, Math.min(rect.width,rect.height)*.14);
}
function collisionAgainstAssembly(){
  if(!dragBatch.length) return false;
  const obstacles = [];
  const body = partMap.get('body');
  if(body && body.visible) obstacles.push(body);
  for(let i=0;i<completed;i++) for(const name of steps[i].nodes){ const n=partMap.get(name); if(n && n.visible) obstacles.push(n); }
  for(const moving of dragBatch){
    const movingBox = new THREE.Box3().setFromObject(moving);
    for(const obstacle of obstacles){
      if(dragBatch.includes(obstacle)) continue;
      const obstacleBox = new THREE.Box3().setFromObject(obstacle);
      if(movingBox.intersectsBox(obstacleBox)) return true;
    }
  }
  return false;
}
function snapBatch(){
  for(const node of dragBatch){
    const t = getAssemblyTarget(node);
    if(!t) continue;
    node.position.copy(t.position);
    node.quaternion.copy(t.quaternion);
    node.scale.copy(t.scale);
  }
  clearGuides();
  $('fly')?.classList.remove('exc-pulse');
}
function installStep(index){
  if(index !== current || completed >= 10){
    if(index < completed) toast('这件已经装好了，可以继续下一件。');
    else if(index > completed) toast('请先按顺序完成前面的零件。');
    return;
  }
  snapBatch();
  showNodes(steps[index].nodes);
  completed = index + 1;
  current = Math.min(completed, 9);
  activeDragStep = null;
  dragSpawned = false;
  collisionState('吸附成功，零件已锁定', 'good');
  if(completed >= 10){ finishAssembly(); return; }
  stageModel();
  toast('已安装：' + steps[index].title);
}
let motionHighlightTimer = null;
let completionFxTimer = null;
let completionDialogTimer = null;
function confetti(){
  const host = $('spark');
  if(!host) return;
  host.replaceChildren();
  const colors = ['#ffd450','#58f8d3','#fff','#ff744b'];
  for(let i=0;i<94;i++){
    const chip = document.createElement('i');
    host.append(chip);
    chip.style.background = colors[i % colors.length];
    const x = Math.random()*106 - 53;
    chip.animate([
      {transform:'translate(0,10vh)'},
      {transform:`translate(${x}vw,-${30+Math.random()*44}vh) rotate(250deg)`,offset:.42},
      {transform:`translate(${x*1.25}vw,60vh) rotate(720deg)`}
    ],{duration:1800+Math.random()*1290,easing:'ease-out'}).onfinish = ()=>chip.remove();
  }
}
function highlightMotionPanel(){
  const panel = $('motionPanel');
  if(!panel) return;
  clearTimeout(motionHighlightTimer);
  panel.classList.remove('exc-discover');
  void panel.offsetWidth;
  panel.classList.add('exc-discover');
  motionHighlightTimer = setTimeout(()=>panel.classList.remove('exc-discover'),4200);
  setProgress();
}
function finishAssembly(){
  clearGuides();
  activeDragStep = null;
  completed = 10;
  current = 9;
  for(const [,node] of partMap) node.visible = false;
  motionActive = true;
  if(motionModel) motionModel.visible = true;
  $('motionPanel').hidden = false;
  highlightMotionPanel();
  setProgress();
  promptForCurrent();
  frameModel();
  collisionState('全部零件通过碰撞检查', 'good');
  $('rest').textContent = '全部装好啦！拖右边滑杆，让挖掘机动起来。';
  $('promptLine').textContent = '装好啦！拖右边滑杆，让挖掘机动起来！';
  $('start').textContent = '重新拼装';
  completeAudio.pause();
  completeAudio.currentTime = 0;
  level2VoiceAudio.pause();
  level2VoiceAudio.currentTime = 0;
  spokenVoiceLines.clear();
  speakLine('装好啦！现在可以拖右边的小滑杆了。');
  // Keep the completion menu in lockstep with level one.  The first-level
  // dialog uses the same star award, copy rhythm and action order, so the
  // excavator variant follows that pattern while keeping its own 10-piece
  // wording.  `欣赏整车` leaves the completed model and motion console open.
  clearTimeout(completionFxTimer);
  clearTimeout(completionDialogTimer);
  const completionButtons = [['再玩一次',resetGame],['欣赏整车',()=>{ if(model) frameModel(); highlightMotionPanel(); }]];
  // Match level one timing. The confetti gets a short head start, then the
  // completion menu appears while the last pieces are still falling.
  completionFxTimer = setTimeout(()=>{
    confetti();
    const win = $('win');
    if(win){ win.volume = .5; win.currentTime = 0; win.play().catch(()=>{}); }
  },480);
  completionDialogTimer = setTimeout(()=>showDialog('装配成功！','10 个零件全部装好啦。<br>点「欣赏整车」，一起看看挖掘机的样子！',completionButtons,true),2240);
}
function runInternalQa(){
  if(!qaMode || !model || !motionModel) return;
  const report = {steps:[], yard:{loaded:!!detailedYardRoot,visibleMeshes:0}, hydraulics:{links:hydraulicState.length, samples:[],finite:true}};
  detailedYardRoot?.traverse((node)=>{ if(node.isMesh && node.visible) report.yard.visibleMeshes++; });
  resetGame();
  for(let index=0; index<steps.length; index++){
    // Exercise the same state transitions used by the tray pointerup handler.
    prepareDragStep(index,false);
    prepareDragStep(index,true);
    snapBatch();
    installStep(index);
    let alignmentError = 0;
    for(const name of steps[index].nodes){
      const node = partMap.get(name);
      const target = targetState.get(name);
      if(node && target) alignmentError = Math.max(alignmentError,node.position.distanceTo(target.position));
    }
    report.steps.push({index:index+1,completed,ok:completed===index+1,alignmentError:Number(alignmentError.toFixed(6)),aligned:alignmentError<1e-5});
  }
  const tests = [
    {s:-70,b:-45,st:-55,bu:-65},
    {s:70,b:45,st:55,bu:65},
    {s:0,b:0,st:0,bu:0}
  ];
  for(const test of tests){
    applyMotion('upper',test.s); applyMotion('boom',test.b); applyMotion('stick',test.st); applyMotion('bucket',test.bu);
    motionModel.updateWorldMatrix(true,true);
    const sample={...test,distances:[]};
    for(const link of hydraulicState){
      const a=new THREE.Vector3().setFromMatrixPosition(link.barrel.matrixWorld);
      const b=new THREE.Vector3().setFromMatrixPosition(link.rod.matrixWorld);
      const distance=a.distanceTo(b);
      const finite=Number.isFinite(distance) && distance>.001;
      sample.distances.push(Number(distance.toFixed(4)));
      report.hydraulics.finite = report.hydraulics.finite && finite;
    }
    report.hydraulics.samples.push(sample);
  }
  resetMotionValues();
  console.info('TEVY_QA_RESULT',JSON.stringify(report));
}
function resetMotionValues(){
  for(const key of ['Swing','Boom','Stick','Bucket']){ const input=$('motion'+key); if(input) input.value='0'; }
  applyMotion('upper',0); applyMotion('boom',0); applyMotion('stick',0); applyMotion('bucket',0);
  $('motionSwingOut').textContent='0°'; $('motionBoomOut').textContent='0°'; $('motionStickOut').textContent='0°'; $('motionBucketOut').textContent='0°';
}
function setupMotion(){
  if(!motionModel) return;
  motionNodes = {upper:findAssemblyNode(motionModel,'upper_body'), boom:findAssemblyNode(motionModel,'boom'), stick:findAssemblyNode(motionModel,'stick'), bucket:findAssemblyNode(motionModel,'bucket')};
  motionBase = {upper:motionNodes.upper?.rotation.y || 0, boom:motionNodes.boom?.rotation.x || 0, stick:motionNodes.stick?.rotation.x || 0, bucket:motionNodes.bucket?.rotation.x || 0};
  motionModel.updateWorldMatrix(true,true);
  hydraulicState = hydraulicLinks.map((link)=>({
    ...link,
    barrel:findAssemblyNode(motionModel,link.barrel),
    rod:findAssemblyNode(motionModel,link.rod)
  })).filter((link)=>link.barrel && link.rod);
  hydraulicState.forEach((link)=>{
    const barrelOrigin = new THREE.Vector3().setFromMatrixPosition(link.barrel.matrixWorld);
    const rodOrigin = new THREE.Vector3().setFromMatrixPosition(link.rod.matrixWorld);
    link.restDirection = rodOrigin.sub(barrelOrigin).normalize();
    link.restDistance = barrelOrigin.distanceTo(new THREE.Vector3().setFromMatrixPosition(link.rod.matrixWorld));
    link.rodRestScale = link.rod.scale.clone();
    link.barrelRestWorldQuaternion = new THREE.Quaternion();
    link.rodRestWorldQuaternion = new THREE.Quaternion();
    link.barrel.getWorldQuaternion(link.barrelRestWorldQuaternion);
    link.rod.getWorldQuaternion(link.rodRestWorldQuaternion);
  });
  syncHydraulics();
  resetMotionValues();
}
function setHydraulicWorldQuaternion(node,worldRotation){
  if(!node) return;
  if(node.parent){
    const parentRotation = new THREE.Quaternion();
    node.parent.getWorldQuaternion(parentRotation);
    parentRotation.invert();
    worldRotation.premultiply(parentRotation);
  }
  node.quaternion.copy(worldRotation);
}
function syncHydraulics(){
  if(!motionModel || !hydraulicState.length) return;
  motionModel.updateWorldMatrix(true,true);
  for(const link of hydraulicState){
    const barrelOrigin = new THREE.Vector3().setFromMatrixPosition(link.barrel.matrixWorld);
    const rodOrigin = new THREE.Vector3().setFromMatrixPosition(link.rod.matrixWorld);
    const direction = rodOrigin.clone().sub(barrelOrigin);
    if(direction.lengthSq() < 1e-8 || !link.restDirection) continue;
    direction.normalize();
    const distance = barrelOrigin.distanceTo(rodOrigin);
    const ratio = link.restDistance > 1e-5 ? Math.max(.62,Math.min(1.48,distance/link.restDistance)) : 1;
    const axisIndex = link.axis === 'z' ? 'z' : 'y';
    if(link.rodRestScale) link.rod.scale[axisIndex] = link.rodRestScale[axisIndex] * ratio;
    const delta = new THREE.Quaternion().setFromUnitVectors(link.restDirection,direction);
    // Rotate both halves by the same delta from their authored rest pose. This
    // keeps the fittings on the correct side of the cylinder while each parent
    // linkage moves through its own local rotation.
    setHydraulicWorldQuaternion(link.barrel,delta.clone().multiply(link.barrelRestWorldQuaternion));
    setHydraulicWorldQuaternion(link.rod,delta.clone().multiply(link.rodRestWorldQuaternion));
  }
}
function applyMotion(key, degrees){
  const node = motionNodes[key];
  if(!node) return;
  const radians = Number(degrees) * Math.PI / 180;
  if(key === 'upper') node.rotation.y = motionBase.upper + radians;
  else node.rotation.x = motionBase[key] + radians;
  syncHydraulics();
}
function bindMotion(){
  const map = {Swing:'upper', Boom:'boom', Stick:'stick', Bucket:'bucket'};
  for(const suffix of Object.keys(map)){
    const input = $('motion'+suffix);
    const output = $('motion'+suffix+'Out');
    input?.addEventListener('input',()=>{ const value=Number(input.value); applyMotion(map[suffix],value); if(output) output.textContent=value+'°'; });
  }
  $('motionDemo')?.addEventListener('click',()=>{ motionDemo=!motionDemo; $('motionDemo').textContent=motionDemo?'停止演示':'自动演示'; });
  $('motionReset')?.addEventListener('click',()=>{ motionDemo=false; $('motionDemo').textContent='自动演示'; resetMotionValues(); });
}
function resetGame(){
  clearTimeout(completionFxTimer);
  clearTimeout(completionDialogTimer);
  $('spark')?.replaceChildren();
  decomposeAnim = null;
  decomposeActive = false;
  decomposeEntries = [];
  if(decomposeModel) decomposeModel.visible = false;
  completeAudio.pause();
  completeAudio.currentTime = 0;
  level2VoiceAudio.pause();
  level2VoiceAudio.currentTime = 0;
  closeDialog();
  clearGuides();
  activeDragStep = null;
  dragSpawned = false;
  dragBatch.length = 0;
  motionDemo = false; motionTime = 0; motionActive = false;
  if(motionModel) motionModel.visible = false;
  if(model){ model.visible = true; restoreAllTransforms(); }
  $('motionPanel').hidden = true;
  resetMotionValues();
  completed = 0; current = 0;
  stageModel();
  if(model) frameModel();
  collisionState('等待取件', '');
  toast('已重置，重新从左履带开始。');
}
function toast(msg){
  $('toast').textContent = msg;
  $('toast').classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(()=>$('toast').classList.remove('show'),2300);
}
function showDialog(title, copy, buttons, winning=false){
  $('title').textContent = title;
  $('copy').innerHTML = copy;
  const award = $('award');
  if(award) award.hidden = !winning;
  $('buttons').innerHTML = '';
  for(const [label,fn] of buttons){
    const b=document.createElement('button');
    b.className='cta';
    b.textContent=label;
    b.addEventListener('click',()=>{ $('dialog').hidden=true; fn?.(); });
    $('buttons').appendChild(b);
  }
  $('dialog').hidden = false;
  $('buttons').lastElementChild?.focus();
}
function closeDialog(){ $('dialog').hidden = true; }
let partThumbRenderer = null;
function makePartThumbnail(nodes){
  if(!nodes.length) return '';
  if(!partThumbRenderer){
    partThumbRenderer = new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
    partThumbRenderer.setPixelRatio(1);
    partThumbRenderer.setSize(150,88,false);
    partThumbRenderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  const thumbScene = new THREE.Scene();
  const key = new THREE.HemisphereLight(0xfff3d0,0x183246,2.4); thumbScene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff,2.1); fill.position.set(4,7,6); thumbScene.add(fill);
  const group = new THREE.Group();
  for(const node of nodes){ const clone=node.clone(true); clone.visible=true; clone.traverse((o)=>{ if(o.isMesh){ o.castShadow=false; o.receiveShadow=false; } }); group.add(clone); }
  thumbScene.add(group);
  const box = new THREE.Box3().setFromObject(group);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x,size.y,size.z) || 1;
  group.position.sub(center);
  const thumbCamera = new THREE.PerspectiveCamera(28,150/88,.01,100);
  thumbCamera.position.set(maxDim*1.65,maxDim*.85,maxDim*1.65);
  thumbCamera.lookAt(0,0,0);
  partThumbRenderer.render(thumbScene,thumbCamera);
  return partThumbRenderer.domElement.toDataURL('image/png');
}
function mountPartThumbnails(){
  if(!model) return;
  document.querySelectorAll('.exc-card').forEach((card,index)=>{
    const holder=card.querySelector('.exc-icon');
    if(!holder) return;
    const nodes=steps[index].nodes.map(name=>partMap.get(name)).filter(Boolean);
    const src=makePartThumbnail(nodes);
    if(src) holder.innerHTML='<img src="'+src+'" alt="'+steps[index].short+'模型缩略图">';
  });
  partThumbRenderer?.dispose?.();
  partThumbRenderer=null;
}
function fillCards(){
  $('rail').innerHTML = steps.map((s,i)=>'<div class="exc-rail-step" data-step="'+i+'"><i>'+(i+1)+'</i><b>'+s.short+'</b></div>').join('')+'<button id="assemblyExplode" class="exc-rail-decompose" type="button" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 2 7l10 5 10-5zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg><span>分解展示</span></button>';
  $('cards').innerHTML = steps.map((s,i)=>'<button class="exc-card" data-step="'+i+'" data-group="'+cardGroups[i]+'" title="'+s.title+'"><span class="exc-icon">'+iconSvg(s.icon)+'</span><b>0'+(i+1)+'</b><span>'+s.short+'</span></button>').join('');
  document.querySelectorAll('.exc-card').forEach(btn=>{
    btn.style.touchAction = 'none';
    btn.addEventListener('click',()=>{
      if(btn.dataset.trayPressed === '1'){ delete btn.dataset.trayPressed; return; }
      prepareDragStep(Number(btn.dataset.step), false);
      toast('请按住这个零件按钮拖到主体上的发光组装点。');
    });
    btn.addEventListener('pointerdown',beginTrayPointer);
  });
  document.querySelectorAll('.exc-tab').forEach((tab,i)=>tab.addEventListener('click',()=>setCardGroup(i)));
  $('assemblyExplode')?.addEventListener('click',()=>{
    if(decomposeActive){
      startDecompose(0);
    }else startDecompose(1);
  });
  setProgress();
}
function resetView(){ frameModel(); }
fillCards();
bindMotion();
mountMascot();
const dragStartPositions = new Map();
let dragSession = false;
let trayPointer = null;
let dragSpawned = false;
function pointerNdc(event){
  const rect = canvas.getBoundingClientRect();
  return {x:((event.clientX-rect.left)/Math.max(1,rect.width))*2-1, y:-((event.clientY-rect.top)/Math.max(1,rect.height))*2+1};
}
canvas.style.touchAction = 'none';
function trayTargetScreen(index){
  const box = new THREE.Box3();
  for(const name of steps[index]?.nodes || []){ const t=targetState.get(name); if(t) box.union(t.box); }
  if(box.isEmpty()) return null;
  const p = box.getCenter(new THREE.Vector3()).project(camera);
  const rect = canvas.getBoundingClientRect();
  return {x:rect.left+(p.x+1)*rect.width/2, y:rect.top+(1-p.y)*rect.height/2, visible:p.z>-1&&p.z<1};
}
function trayTargetHit(index,x,y){
  const target=trayTargetScreen(index); if(!target?.visible) return false;
  return Math.hypot(x-target.x,y-target.y) < Math.max(54,Math.min(innerWidth,innerHeight)*.155);
}
function updateTrayGhost(event){
  if(!trayPointer?.moved) return;
  const fly=$('fly'), pin=$('pin');
  const source=trayPointer.btn.querySelector('img');
  if(fly && source){ fly.src=source.src; fly.hidden=false; fly.style.left=event.clientX+'px'; fly.style.top=event.clientY+'px'; }
  const target=trayTargetScreen(trayPointer.index);
  if(pin && target){ pin.hidden=false; pin.style.left=target.x+'px'; pin.style.top=target.y+'px'; pin.classList.toggle('good',trayTargetHit(trayPointer.index,event.clientX,event.clientY)); }
}
function hideTrayGhost(){ $('fly')?.setAttribute('hidden',''); $('pin')?.setAttribute('hidden',''); $('pin')?.classList.remove('good'); }
function beginDragAtPointer(event, anchorPoint){
  if(activeDragStep === null || !dragBatch.length || motionActive) return false;
  dragSession = true;
  controls.enabled = false;
  camera.getWorldDirection(dragNormal);
  const center = new THREE.Box3().setFromObject(dragBatch[0]).getCenter(new THREE.Vector3());
  dragPlane.setFromNormalAndCoplanarPoint(dragNormal, anchorPoint || center);
  if(anchorPoint) dragAnchor.copy(anchorPoint);
  else {
    const p = pointerNdc(event);
    raycaster.setFromCamera(new THREE.Vector2(p.x,p.y),camera);
    if(!raycaster.ray.intersectPlane(dragPlane,dragAnchor)) dragAnchor.copy(center);
  }
  dragStartPositions.clear();
  for(const node of dragBatch) dragStartPositions.set(node.name,node.position.clone());
  collisionState('正在检测零件间距与碰撞', '');
  return true;
}
function moveDrag(event){
  if(!dragSession) return;
  const p = pointerNdc(event);
  raycaster.setFromCamera(new THREE.Vector2(p.x,p.y),camera);
  if(!raycaster.ray.intersectPlane(dragPlane,dragHit)) return;
  const worldDelta = dragHit.clone().sub(dragAnchor);
  const localA = model.worldToLocal(dragAnchor.clone());
  const localB = model.worldToLocal(dragAnchor.clone().add(worldDelta));
  const localDelta = localB.sub(localA);
  for(const node of dragBatch){ const start=dragStartPositions.get(node.name); if(start) node.position.copy(start).add(localDelta); }
  followDragView();
  const snapped = nearSnap();
  const blocked = collisionAgainstAssembly();
  if(snapped){ collisionState('位置正确，可以松手吸附', 'good'); }
  else if(blocked){ collisionState('发生碰撞，请退回后再对准', 'bad'); }
  else { collisionState('未碰撞，继续拖向主体上的发光组装点', ''); }
}
function beginTrayPointer(event){
  if(event.button !== 0) return;
  const btn = event.currentTarget;
  const index = Number(btn.dataset.step);
  if(index !== current || completed >= 10) return;
  event.preventDefault();
  btn.dataset.trayPressed = '1';
  prepareDragStep(index, false);
  trayPointer = {id:event.pointerId, btn, index, x:event.clientX, y:event.clientY, moved:false};
  btn.setPointerCapture?.(event.pointerId);
  collisionState('按住按钮，把零件拖出到舞台', '');
}
canvas.addEventListener('pointerdown',(event)=>{
  if(activeDragStep === null || !dragBatch.length || motionActive) return;
  const p = pointerNdc(event);
  raycaster.setFromCamera(new THREE.Vector2(p.x,p.y),camera);
  const hit = raycaster.intersectObjects(dragBatch,true)[0];
  if(!hit) return;
  let root = hit.object;
  while(root.parent && !dragBatch.includes(root)) root = root.parent;
  if(!dragBatch.includes(root)) return;
  event.preventDefault();
  beginDragAtPointer(event,hit.point);
  canvas.setPointerCapture?.(event.pointerId);
});
canvas.addEventListener('pointermove',(event)=>{
  moveDrag(event);
});
function endDrag(event){
  if(trayPointer && event?.pointerId === trayPointer.id) return;
  if(!dragSession) return;
  dragSession = false;
  controls.enabled = true;
  canvas.releasePointerCapture?.(event?.pointerId);
  const snapped = nearSnap();
  if(snapped){ installStep(activeDragStep); }
  else if(collisionAgainstAssembly()){
    collisionState('发生碰撞，请重新从按钮拖出', 'bad');
    toast('碰撞判定未通过，请重新按住底部按钮拖出。');
    activeDragStep = null;
    dragSpawned = false;
    dragBatch.length = 0;
    clearGuides();
    stageModel();
  }
  else {
    collisionState('距离发光组装点太远，请重新从按钮拖出', 'bad');
    toast('还没有对准组装点，请重新按住底部按钮拖出。');
    activeDragStep = null;
    dragSpawned = false;
    dragBatch.length = 0;
    clearGuides();
    stageModel();
  }
}
canvas.addEventListener('pointerup',endDrag);
canvas.addEventListener('pointercancel',endDrag);
window.addEventListener('pointermove',(event)=>{
  if(trayPointer && event.pointerId === trayPointer.id){
    if(!dragSession){
      const moved = Math.hypot(event.clientX-trayPointer.x,event.clientY-trayPointer.y) > 8;
      if(moved){ trayPointer.moved=true; collisionState('拖着零件，放到舞台上的金色组装点'); }
    }
    if(trayPointer.moved) updateTrayGhost(event);
  }
});
window.addEventListener('pointerup',endDrag);
window.addEventListener('pointerup',(event)=>{
  if(!trayPointer || event.pointerId !== trayPointer.id) return;
  const tray = trayPointer;
  trayPointer = null;
  tray.btn.releasePointerCapture?.(event.pointerId);
  if(!tray.moved){
    hideTrayGhost();
    activeDragStep=null; dragSpawned=false; dragBatch.length=0; clearGuides(); stageModel();
    collisionState('等待从底部按钮拖出零件', '');
    return;
  }
  const hit=trayTargetHit(tray.index,event.clientX,event.clientY);
  hideTrayGhost();
  if(hit){
    prepareDragStep(tray.index,true);
    snapBatch();
    installStep(tray.index);
  }else{
    activeDragStep = null;
    dragSpawned = false;
    dragBatch.length = 0;
    clearGuides();
    stageModel();
    collisionState('距离组装点太远，请从按钮重新拖出', 'bad');
    toast('请把零件拖到舞台上的金色组装点。');
  }
});
window.addEventListener('pointercancel',(event)=>{
  if(!trayPointer || event.pointerId !== trayPointer.id) return;
  trayPointer.btn.releasePointerCapture?.(event.pointerId);
  trayPointer = null;
  hideTrayGhost();
  dragSession = false;
  activeDragStep = null;
  dragBatch.length = 0;
  clearGuides();
  stageModel();
  collisionState('等待从底部按钮拖出零件', '');
});

$('enterGame').addEventListener('click',()=>{$('opening').classList.add('leaving'); document.body.classList.remove('opening'); startWorkshopAudio(); toast('开始装配，请按住底部左履带按钮拖到主体上的发光组装点。'); promptForCurrent();});
$('start').addEventListener('click',()=>completed>=10 ? resetGame() : (prepareDragStep(current,false), toast('请按住底部零件按钮，把零件拖到主体上的发光点。')));
$('all').addEventListener('click',()=>{if(motionActive && motionModel){motionModel.visible=true; frameModel();} else {for(const [,node] of partMap) node.visible=true;} toast('已显示完整模型，继续拼装时请按顺序拖动零件。');});
$('home').addEventListener('click',resetView);
$('plus').addEventListener('click',()=>{camera.position.lerp(controls.target,.12);});
$('minus').addEventListener('click',()=>{camera.position.lerp(controls.target,.12); camera.position.addScaledVector(camera.position.clone().sub(controls.target).normalize(),2.2);});
$('help').addEventListener('click',()=>showDialog('怎么玩？','按住下方托盘中的零件按钮，直接拖到挖掘机主体上的发光组装点。组装点变绿后松手，系统会进行距离和包围盒碰撞检查。按顺序完成 10 件，完成后可操作回转平台、动臂、斗杆和铲斗。',[['知道了',closeDialog]]));
$('guide')?.addEventListener('click',()=>{speechReady=true; const line=completed>=10?'拖右边的小滑杆，挖掘机动起来！':(activeDragStep===current?stepVoiceLines[current]+' 放手就好！':stepVoiceLines[current]+' 按住小零件，拖过来！'); $('promptLine').textContent=line; speakLine(line); toast('理想同学提示已更新。');});
$('fullscreenOpen').addEventListener('click',()=>document.documentElement.requestFullscreen?.());
$('fullscreenTool').addEventListener('click',()=>document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.());
$('lights').addEventListener('click',()=>{lightWarm=!lightWarm; key.color.set(lightWarm?0xffd49a:0x9ec8ff); toast(lightWarm?'已切换暖色工厂灯光。':'已切换冷色检修灯光。');});
  $('sound').addEventListener('click',()=>{voiceEnabled=!voiceEnabled; completeAudio.muted=!voiceEnabled; level2VoiceAudio.muted=!voiceEnabled; if(!voiceEnabled&&'speechSynthesis' in window)speechSynthesis.cancel(); $('sound').classList.toggle('exc-muted',!voiceEnabled); toast(voiceEnabled?'理想同学配音已开启。':'理想同学配音已关闭。');});
$('music').addEventListener('click',()=>{musicEnabled=!musicEnabled; if(musicEnabled) startWorkshopAudio(); else {bgAudio.pause();$('score')?.pause?.();} $('music').setAttribute('aria-pressed',String(musicEnabled)); toast(musicEnabled?'建筑工地背景音乐已开启。':'背景音乐已关闭。');});
$('horn').addEventListener('click',()=>{speechReady=true; speakLine('挖掘机鸣笛，准备开始作业。'); toast('挖掘机鸣笛。');});
$('clean').addEventListener('click',()=>{ $('photo').hidden=false; document.body.classList.add('clear'); });
$('back').addEventListener('click',()=>{ $('photo').hidden=true; document.body.classList.remove('clear'); });
$('trace')?.addEventListener('click',()=>{renderer.toneMapping=renderer.toneMapping===THREE.ACESFilmicToneMapping?THREE.NoToneMapping:THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=renderer.toneMapping===THREE.NoToneMapping?1:1.18; toast(renderer.toneMapping===THREE.NoToneMapping?'实时光线追踪预览已关闭。':'实时光线追踪预览已开启。');});
$('dyes')?.addEventListener('click',(event)=>{const button=event.target.closest?.('[data-dye]'); if(!button)return; const color=Number.parseInt(button.dataset.dye,16); for(const root of [model,motionModel]) root?.traverse((o)=>{if(!o.isMesh)return; if(!o.userData.excDyeMaterial)o.userData.excDyeMaterial=o.material; o.material=o.userData.excDyeMaterial.clone(); o.material.color.setHex(color);}); toast('已切换挖掘机车漆。');});
$('angle')?.addEventListener('click',()=>{frameModel();toast('已切换整车视角。');});
$('lightset')?.addEventListener('click',()=>{lightWarm=!lightWarm;key.color.set(lightWarm?0xffd49a:0x9ec8ff);toast(lightWarm?'已切换日光。':'已切换冷光。');});
$('doors')?.addEventListener('click',()=>{const door=partMap.get('door_cab');if(door)door.visible=!door.visible;toast('已切换驾驶室门展示。');});
$('snap')?.addEventListener('click',()=>toast('高清图保存功能已准备，可使用浏览器截图保存当前画面。'));
$('room').addEventListener('click',()=>{constructionVisible=!constructionVisible; ground.visible=constructionVisible; yard.visible=constructionVisible; if(constructionVisible&&!detailedYardRoot) loadDetailedYard(); if(detailedYardRoot) detailedYardRoot.visible=constructionVisible; toast(constructionVisible?'已显示建筑工地院子。':'已隐藏建筑工地院子。');});
$('close').addEventListener('click',()=>{$('focus').hidden=true;});
$('level2').addEventListener('click',()=>toast('当前已经是第二关。'));
$('dialog').addEventListener('click',(e)=>{if(e.target === $('dialog')) closeDialog();});

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const yardLoader = new GLTFLoader();
yardLoader.setMeshoptDecoder(MeshoptDecoder);
 let yardLoading = false;
 const loadDetailedYard = () => {
  if(yardLoading || detailedYardRoot) return;
  yardLoading = true;
  yardLoader.load('game_ready/tracked_excavator_tevy_yard_optimized.glb?rev=yard-optimized-1',(gltf)=>{
  detailedYardRoot = gltf.scene;
  detailedYardRoot.name = 'construction-yard-realistic';
  // The yard was authored in Blender with Y as the ground-up axis. GLTF's
  // exporter converts that to Z-up, so restore the browser's Y-up frame before
  // placing the props. This keeps containers, rails and lamps on the ground
  // instead of leaving their small parts scattered through the sky.
  detailedYardRoot.rotation.set(Math.PI / 2, 0, 0);
  detailedYardRoot.updateMatrixWorld(true);
  detailedYardRoot.traverse((node)=>{
    if(!node.isMesh) return;
    const worldBox = new THREE.Box3().setFromObject(node);
    const worldSize = worldBox.getSize(new THREE.Vector3());
    // Keep large building silhouettes, but discard tiny high-altitude helper
    // meshes that would otherwise show up as isolated pieces in the sky.
    if(worldBox.min.y > 6.5 && worldSize.length() < 8){ node.visible = false; return; }
    // These authored helper meshes were intended for a Blender camera test.
    // In the game camera they sit high in the frame and read as unexplained
    // floating debris, so remove the whole helper family while retaining the
    // grounded warehouse, containers, lamps, pallets and pipes.
    if(/^SM_YARD_(Cable|Scaffold_|Rail|Grass_Clumps|Pipe|Lamp_)/.test(node.name)){ node.visible = false; return; }
    if(/Base_Slab|Service_Apron|Concrete_Joint|Lane_Line/.test(node.name)){ node.visible = false; return; }
    // The yard is static scenery. Receiving light keeps the materials grounded
    // while skipping shadow-map submission reduces the first interactive frame.
    node.castShadow = false;
    node.receiveShadow = true;
    node.frustumCulled = true;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for(const mat of materials){
      if(!mat) continue;
      const label = ((mat.name || '') + ' ' + (node.name || '')).toLowerCase();
      // Tone down the imported PBR values in the high-key browser lighting.
      // Keep the material families distinct so concrete, wet asphalt, steel,
      // safety paint and wood remain readable in the yard.
      mat.envMapIntensity = .42;
      if(/concrete/.test(label)){ mat.color.set(0x5b6563); mat.roughness = .92; mat.metalness = 0; }
      else if(/asphalt/.test(label)){ mat.color.set(0x202a2c); mat.roughness = .88; mat.metalness = 0; }
      else if(/steel|galvanized/.test(label)){ mat.color.set(0x596467); mat.roughness = .46; mat.metalness = .78; }
      else if(/industrial.orange|safety.red/.test(label)){ mat.color.set(0x7a321b); mat.roughness = .56; }
      else if(/industrial.yellow|hazard.yellow/.test(label)){ mat.color.set(0xb4771c); mat.roughness = .54; }
      else if(/hazard.black/.test(label)){ mat.color.set(0x171c1d); mat.roughness = .64; mat.metalness = .12; }
      else if(/pallet.wood|wood/.test(label)){ mat.color.set(0x68401f); mat.roughness = .78; mat.metalness = 0; }
      else if(/puddle|water/.test(label)){ mat.color.set(0x174651); mat.roughness = .16; mat.metalness = .22; }
      else if(/grass|blade|foliage/.test(label)){ mat.color.set(0x2f6f36); mat.roughness = .96; mat.metalness = 0; mat.envMapIntensity = .18; }
      mat.needsUpdate = true;
    }
  });
  scene.add(detailedYardRoot);
  // Keep the procedural slab as a low-frequency foundation under the authored
  // GLB. It prevents the far construction set from reading as an empty void
  // when the camera is zoomed toward the machine.
  ground.visible = constructionVisible;
  // The detailed GLB supplies the yard props. Hide the old asphalt fallback so
  // the player reads one continuous grass field under the excavator.
  yard.userData.fallbackDisabled = false;
  yard.traverse((node)=>{
    if(!node.isMesh) return;
    const gp=node.geometry?.parameters;
    const isFallbackLane=gp && gp.height < .05 && (gp.width > 20 || gp.depth > 20);
    if(node.geometry?.type === 'PlaneGeometry' || isFallbackLane || /fallback-yard-(base|apron)/.test(node.name)) node.visible = false;
  });
  yard.visible = constructionVisible;
  detailedYardRoot.visible = constructionVisible;
  const yardBounds = new THREE.Box3().setFromObject(detailedYardRoot);
  let visibleYardMeshes = 0;
  detailedYardRoot.traverse((node)=>{ if(node.isMesh && node.visible) visibleYardMeshes++; });
  yardLoading = false;
  document.documentElement.dataset.tevyEnvironmentMode = 'glb';
  assemblyEmit('assembly-progress',100,'工地环境已准备完成',{resource:'tracked_excavator_tevy_yard_optimized.glb'});
  console.info('Detailed construction yard loaded',detailedYardRoot.children.length,'meshes',visibleYardMeshes,'bounds',yardBounds.min.toArray(),yardBounds.max.toArray());
  },(xhr)=>{
    const loaded = Number(xhr?.loaded) || 0;
    const total = Number(xhr?.total) || 0;
    assemblyEmit('assembly-progress',100,'工地环境后台加载  '+assemblyFormatBytes(loaded)+(total?' / '+assemblyFormatBytes(total):''),{resource:'tracked_excavator_tevy_yard_optimized.glb',loaded,total});
  },(err)=>{
    yardLoading = false;
  document.documentElement.dataset.tevyEnvironmentMode = 'procedural';
  console.warn('Detailed construction yard failed to load, keeping procedural fallback.',err);
  });
 };
 const scheduleDetailedYard = () => {
  if('requestIdleCallback' in window) requestIdleCallback(loadDetailedYard,{timeout:900});
  else setTimeout(loadDetailedYard,2500);
 };
const materialTextureCache = new Map();
function makeExcavatorTexture(kind){
  if(materialTextureCache.has(kind)) return materialTextureCache.get(kind);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const palette = {
    paint:['#b87818','#edc24a','#70460f'],
    rubber:['#111820','#27333a','#060b10'],
    steel:['#697982','#b5c4c8','#33464e'],
    glass:['#183a4c','#5fa8b8','#102631'],
    signal:['#a7382d','#ee6d47','#5d151a']
  }[kind] || ['#697982','#b5c4c8','#33464e'];
  const gradient = ctx.createLinearGradient(0,0,256,256);
  gradient.addColorStop(0,palette[0]); gradient.addColorStop(.46,palette[1]); gradient.addColorStop(1,palette[2]);
  ctx.fillStyle = gradient; ctx.fillRect(0,0,256,256);
  ctx.globalAlpha = kind === 'rubber' ? .42 : .2;
  for(let i=-256;i<512;i+=18){ ctx.strokeStyle = palette[2]; ctx.lineWidth = kind === 'rubber' ? 7 : 2; ctx.beginPath(); ctx.moveTo(i,0); ctx.lineTo(i+256,256); ctx.stroke(); }
  if(kind === 'rubber'){
    ctx.globalAlpha = .55; ctx.strokeStyle = '#46535a'; ctx.lineWidth = 5;
    for(let y=18;y<256;y+=36){ ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(256,y); ctx.stroke(); }
  }
  if(kind === 'steel'){
    ctx.globalAlpha = .35; ctx.strokeStyle = '#e5f4f2'; ctx.lineWidth = 1;
    for(let y=8;y<256;y+=10){ ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(256,y+18); ctx.stroke(); }
  }
  // Industrial paint carries small chips, abrasion marks and grime streaks.
  // They remain subtle so the excavator keeps its readable yellow finish.
  if(kind === 'paint'){
    let seed = 49271;
    const random = ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    ctx.save();
    ctx.globalAlpha=.24; ctx.strokeStyle='#3a2616'; ctx.lineCap='round';
    for(let i=0;i<46;i++){
      const x=random()*256, y=random()*256, length=5+random()*32;
      ctx.lineWidth=.45+random()*1.25;
      ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x+length*(.4+random()),y+(random()-.5)*2.4); ctx.stroke();
    }
    ctx.globalAlpha=.18; ctx.fillStyle='#1d2427';
    for(let i=0;i<160;i++){
      const x=random()*256,y=random()*256,r=.35+random()*1.55;
      ctx.beginPath();ctx.ellipse(x,y,r,Math.max(.2,r*.35),random()*Math.PI,0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=.23; ctx.strokeStyle='#754314'; ctx.lineWidth=2.2;
    for(let i=0;i<12;i++){
      const y=18+random()*220, x=-12+random()*210;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+18+random()*44,y+1+random()*4);ctx.stroke();
    }
    // A compact worn safety decal gives broad panels an industrial identity.
    ctx.globalAlpha=.82; ctx.translate(176,34); ctx.rotate(-.12);
    ctx.fillStyle='#e7d7a6';ctx.fillRect(-33,-11,66,22);
    ctx.globalAlpha=.9;ctx.fillStyle='#191f22';
    for(let x=-30;x<34;x+=12){ctx.save();ctx.translate(x,0);ctx.rotate(-.58);ctx.fillRect(-2,-18,4,36);ctx.restore();}
    ctx.globalAlpha=.95;ctx.fillStyle='#22292c';ctx.font='bold 7px Arial';ctx.textAlign='center';ctx.fillText('HEAVY DUTY',0,2);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(kind === 'rubber' ? 2.8 : 2, kind === 'rubber' ? 2.8 : 2);
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 1);
  materialTextureCache.set(kind, texture);
  return texture;
}
function makeExcavatorRoughnessTexture(){
  const key='roughness';
  if(materialTextureCache.has(key)) return materialTextureCache.get(key);
  const canvas=document.createElement('canvas'); canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d'); ctx.fillStyle='#a6a6a6';ctx.fillRect(0,0,256,256);
  let seed=9187;const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  for(let i=0;i<1100;i++){const x=random()*256,y=random()*256,r=.3+random()*2.1;const v=Math.floor(85+random()*125);ctx.fillStyle=`rgb(${v},${v},${v})`;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();}
  ctx.globalAlpha=.35;ctx.strokeStyle='#555';ctx.lineWidth=2;for(let y=12;y<256;y+=24){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(256,y+random()*8);ctx.stroke();}
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.NoColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(2,2);texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy?.()||1);materialTextureCache.set(key,texture);return texture;
}
function applyExcavatorMaterials(root){
  const roughnessMap=makeExcavatorRoughnessTexture();
  const mats = {
    paint:new THREE.MeshPhysicalMaterial({map:makeExcavatorTexture('paint'),roughnessMap,color:0xd39a2d,metalness:.14,roughness:.46,clearcoat:.24,clearcoatRoughness:.24,bumpMap:roughnessMap,bumpScale:.028}),
    rubber:new THREE.MeshStandardMaterial({map:makeExcavatorTexture('rubber'),color:0x1c252a,metalness:.05,roughness:.9}),
    steel:new THREE.MeshPhysicalMaterial({map:makeExcavatorTexture('steel'),roughnessMap,color:0x66747a,metalness:.94,roughness:.28,clearcoat:.28,clearcoatRoughness:.18,bumpMap:roughnessMap,bumpScale:.035}),
    glass:new THREE.MeshPhysicalMaterial({map:makeExcavatorTexture('glass'),color:0x6fb9c6,metalness:.08,roughness:.12,transmission:.22,transparent:true,opacity:.82,clearcoat:.75}),
    signal:new THREE.MeshStandardMaterial({map:makeExcavatorTexture('signal'),color:0xd34a39,metalness:.18,roughness:.3,emissive:0x300704,emissiveIntensity:.3})
  };
  root.traverse((o)=>{
    if(!o.isMesh) return;
    const source = Array.isArray(o.material) ? o.material[0] : o.material;
    const label = ((o.name || '')+' '+(source?.name || '')).toLowerCase();
    let kind = 'paint';
    if(/track|crawler|chain|tread|rubber|wheel/.test(label)) kind = 'rubber';
    else if(/glass|window|screen|mirror/.test(label)) kind = 'glass';
    else if(/red|beacon|warning|lamp/.test(label)) kind = 'signal';
    else if(/chrome|steel|metal|rod|barrel|bolt|pin/.test(label)) kind = 'steel';
    o.material = mats[kind];
    if(kind==='paint' || kind==='steel'){
      o.material=o.material.clone();
      const variation=((o.name||'').length%7)*.012;
      o.material.roughness=Math.min(.62,o.material.roughness+variation);
      o.material.metalness=Math.min(1,o.material.metalness+(kind==='steel'?.015:.01));
    }
    o.userData.excMaterialKind = kind;
    o.castShadow = true;
    o.receiveShadow = true;
  });
}
loader.load('game_ready/tracked_excavator_tevy_LOD1_REALISTIC.glb?rev=lod1-meshopt-1',(gltf)=>{
  model = gltf.scene;
  // Preserve the Blender-authored industrial paint, steel, rubber and glass.
  // Runtime material replacement remains available for the dye controls, but
  // it must not overwrite the calibrated lookdev on load.
  model.traverse((o)=>{
    if(!o.isMesh) return;
    const materials = Array.isArray(o.material) ? o.material : [o.material];
    for(const mat of materials){ if(mat) mat.envMapIntensity = .72; }
  });
  // The compact LOD1 export keeps the assembly hierarchy and material slots,
  // while the browser-side industrial palette restores the excavator's yellow
  // paint, rubber tracks, steel rods and smoked glass without texture files.
  applyExcavatorMaterials(model);
  motionModel = model.clone(true);
  motionModel.visible = false;
  model.traverse((o)=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  motionModel.traverse((o)=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  scene.add(model);
  scene.add(motionModel);
  detachAssemblyGroups(model);
  setupMotion();
  frameModel();
  stageModel();
  mountPartThumbnails();
  if(qaMode) setTimeout(runInternalQa,700);
  $('assetStat')?.remove?.();
  toast('模型已加载，按住左履带按钮并拖到主体上的发光组装点。');

  assemblyEmit('assembly-progress', 91, '正在整理挖掘机装配节点');
  openingImagesReady.then(() => {
    assemblyEmit('assembly-progress', 97, '正在准备首帧场景');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      assemblyEmit('assembly-progress', 100, '关卡准备完成');
      assemblyEmit('assembly-ready', 100, '关卡准备完成');
      scheduleDetailedYard();
    }));
  }).catch((error) => {
    console.error(error);
    assemblyEmit('assembly-error', assemblyReportedProgress, '首屏资源准备失败，请重新加载');
  });
},(xhr)=>{
  const loaded = Number(xhr?.loaded) || 0;
  const total = Number(xhr?.total) || 0;
  const ratio = total ? Math.max(0, Math.min(1, loaded / total)) : 0;
  assemblyEmit('assembly-progress', 30 + ratio * 58, '正在下载挖掘机模型  ' + assemblyFormatBytes(loaded) + (total ? ' / ' + assemblyFormatBytes(total) : ''), {resource:'tracked_excavator_tevy_LOD1_REALISTIC.glb', loaded, total});
},(err)=>{
  console.error(err);
  assemblyEmit('assembly-error', assemblyReportedProgress, '挖掘机模型加载失败，请检查网络或资源路径');
  toast('模型加载失败，请检查 game_ready 文件路径。');
  $('promptLine').textContent = '模型加载失败，请检查资源目录。';
});

function animate(){
  requestAnimationFrame(animate);
  const dt = Math.min(.05,clock.getDelta());
  guidePulseTime += dt;
  if(guideGroup){
    const opacity = .42 + (Math.sin(guidePulseTime*4.2)+1)*.18;
    guideGroup.traverse((node)=>{
      if(node.material && node.material.transparent) node.material.opacity = opacity;
      if(node.userData.excSnapRing){ node.scale.setScalar(1 + .18*Math.sin(guidePulseTime*4.2)); node.quaternion.copy(camera.quaternion); }
    });
  }
  if(motionActive && motionDemo){
    motionTime += dt;
    applyMotion('upper',Math.sin(motionTime*.75)*28);
    applyMotion('boom',Math.sin(motionTime*.9)*18);
    applyMotion('stick',Math.sin(motionTime*1.05+1.1)*24);
    applyMotion('bucket',Math.sin(motionTime*1.25+2.1)*30);
  }
  updateDecomposeAnimation(performance.now());
  updateCameraFollow(dt);
  controls.update();
  renderer.render(scene,camera);
}
animate();










document.body.insertAdjacentHTML('beforeend', '<style id="excavator-level2-card-hints">.exc-card{position:relative}.exc-card.hint{border-color:#fff8c9;background:linear-gradient(#fffde8,#ffdc86);box-shadow:0 0 0 3px #ffb52b,0 4px 5px #3d29077d,0 0 22px #fdc53388;transform:translateY(-.18em)}.exc-card.hint:before{content:"";position:absolute;right:.12em;top:-.6em;width:1.82em;height:1.82em;border-radius:50%;background:#ffbd2f url("data:image/svg+xml,%3Csvg viewBox=%220 0 24 24%22 xmlns=%22http://www.w3.org/2000/svg%22%3E%3Cpath d=%22M12 5v14m-6-6 6 6 6-6%22 stroke=%22%232a3236%22 stroke-width=%223%22 stroke-linecap=%22round%22 stroke-linejoin=%22round%22 fill=%22none%22/%3E%3C/svg%3E") center/88% no-repeat;box-shadow:0 1px 5px #17263655;border:2px solid #fff6bf;animation:excAsk 1.24s infinite;pointer-events:none;z-index:8}.exc-card.dragging.hint:before{display:none}@keyframes excAsk{0%,100%{transform:translateY(0)}44%{transform:translateY(-.46em)}}</style>');


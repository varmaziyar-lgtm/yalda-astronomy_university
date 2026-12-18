const container = document.getElementById('canvas-container');
const introOverlay = document.getElementById('intro-overlay');
const fortuneOverlay = document.getElementById('fortune-overlay');
const startBtn = document.getElementById('start-btn');
const retryBtn = document.getElementById('retry-btn');
const planetBadge = document.getElementById('planet-badge');
const fortuneTitle = document.getElementById('fortune-title');
const fortunePoem = document.getElementById('fortune-poem');
const fortuneInterpretation = document.getElementById('fortune-interpretation');

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
container.appendChild(renderer.domElement);

const sunViewPos = new THREE.Vector3(0, 6, 26);
const sunLookTarget = new THREE.Vector3(0, 0, 0);
camera.position.copy(sunViewPos);

let targetCamPos = sunViewPos.clone();
let targetLookAt = sunLookTarget.clone();
let currentLookAt = sunLookTarget.clone();
let isTraveling = false;
let arrivedCallback = null;

function createStars() {
  const starGeo = new THREE.BufferGeometry();
  const starCount = 2500;
  const positions = new Float32Array(starCount * 3);

  for (let i = 0; i < starCount * 3; i++) {
    positions[i] = (Math.random() - 0.5) * 400;
  }

  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.45,
    transparent: true,
    opacity: 0.85
  });
  scene.add(new THREE.Points(starGeo, starMat));
}
createStars();

// Deep-space layers: distant star field, subtle nebula haze and orbital guides.
function addDeepSpace() {
  const makeStarLayer = (count, spread, size, opacity, color) => {
    const g = new THREE.BufferGeometry();
    const arr = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      arr[i*3] = (Math.random() - .5) * spread;
      arr[i*3+1] = (Math.random() - .5) * spread * .62;
      arr[i*3+2] = (Math.random() - .5) * spread;
      sizes[i] = size * (.45 + Math.random() * 1.4);
    }
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    const m = new THREE.PointsMaterial({ color, size, transparent:true, opacity, sizeAttenuation:true, depthWrite:false });
    const pts = new THREE.Points(g, m); scene.add(pts); return pts;
  };
  const far = makeStarLayer(4200, 520, .34, .72, 0xb9c9ef);
  const near = makeStarLayer(950, 260, .72, .9, 0xffffff);
  const warm = makeStarLayer(260, 360, .55, .7, 0xffd9a1);
  return { far, near, warm };
}
const starLayers = addDeepSpace();

function addOrbit(radius) {
  const curve = new THREE.EllipseCurve(0, 0, radius, radius * .78, 0, Math.PI * 2, false, 0);
  const points = curve.getPoints(220).map(p => new THREE.Vector3(p.x, -.7, p.y));
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineBasicMaterial({ color: 0x8295bc, transparent:true, opacity:.105, depthWrite:false });
  const line = new THREE.LineLoop(geometry, material); scene.add(line);
}
PLANETS_DATA.forEach(p => addOrbit(p.distance));

// A restrained asteroid belt between Mars and Jupiter, built as a single draw call.
(function addAsteroidBelt(){
  const count = 2100, positions = new Float32Array(count * 3);
  for(let i=0;i<count;i++){
    const a=Math.random()*Math.PI*2, r=PLANETS_DATA[3].distance + 3.5 + Math.random()*3.8;
    positions[i*3]=Math.cos(a)*r;
    positions[i*3+1]=(Math.random()-.5)*.75;
    positions[i*3+2]=Math.sin(a)*r*.78;
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(positions,3));
  const m=new THREE.PointsMaterial({color:0x9a8d7d,size:.095,transparent:true,opacity:.52,sizeAttenuation:true});
  scene.add(new THREE.Points(g,m));
})();


// Procedural planetary maps: lightweight, generated locally, no external texture downloads.
function hashNoise(x, y, seed) {
  let n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}
function smoothNoise(x, y, seed) {
  const ix=Math.floor(x), iy=Math.floor(y), fx=x-ix, fy=y-iy;
  const u=fx*fx*(3-2*fx), v=fy*fy*(3-2*fy);
  const a=hashNoise(ix,iy,seed), b=hashNoise(ix+1,iy,seed), c=hashNoise(ix,iy+1,seed), d=hashNoise(ix+1,iy+1,seed);
  return (a*(1-u)+b*u)*(1-v)+(c*(1-u)+d*u)*v;
}
function fbm(x,y,seed,octaves=5){
  let value=0, amplitude=.5, total=0, frequency=1;
  for(let i=0;i<octaves;i++){ value+=smoothNoise(x*frequency,y*frequency,seed+i*13)*amplitude; total+=amplitude; amplitude*=.52; frequency*=2.03; }
  return value/total;
}
function makeDetailedMap(kind, baseColor) {
  const w=512,h=256, canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d'), image=ctx.createImageData(w,h), data=image.data;
  const seed={mercury:3,venus:8,earth:12,mars:18,jupiter:22,saturn:27,uranus:31}[kind]||4;
  const base=[(baseColor>>16)&255,(baseColor>>8)&255,baseColor&255];
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const u=x/w,v=y/h, lat=Math.abs(v-.5)*2;
    const n=fbm(u*5,v*3,seed,4), fine=fbm(u*48,v*24,seed+41,2), micro=fbm(u*150,v*80,seed+89,1);
    let r=base[0],g=base[1],b=base[2], shade=(n-.5)*48+(fine-.5)*20+(micro-.5)*9;
    if(kind==='earth'){
      const land=fbm(u*5.2+1.4,v*3.2+.7,seed+5,4)+.10*Math.sin(u*34+v*13);
      if(land>.515){ const high=fbm(u*14,v*8,seed+70,4); r=high>.66?177:74+high*38;g=high>.66?169:100+high*45;b=high>.66?150:61+high*25; }
      else {r=10+n*22;g=42+n*48;b=92+n*78;}
      if(lat>.82){r=190+fine*40;g=210+fine*35;b=220+fine*30;}
      shade += (fine-.5)*18;
    } else if(kind==='mars'){
      r=142+shade*.85;g=65+shade*.48;b=42+shade*.32;
      const dark=fbm(u*12,v*8,seed+10,4); if(dark>.62){r-=28;g-=17;b-=11;}
      if(lat>.9){r+=36;g+=31;b+=24;}
    } else if(kind==='mercury'){
      r=105+shade*.75;g=101+shade*.72;b=98+shade*.7;
    } else if(kind==='venus'){
      const bands=Math.sin(v*76+fbm(u*9,v*6,seed+2,4)*8)*10;
      r=192+shade*.55+bands;g=157+shade*.48+bands*.8;b=103+shade*.35+bands*.45;
    } else if(kind==='jupiter'||kind==='saturn'){
      const band=Math.sin(v*(kind==='jupiter'?128:88)+fbm(u*8,v*7,seed+4,4)*8);
      const storm=fbm(u*18,v*10,seed+60,4);
      const t=band*17+(storm-.5)*24+shade*.25;
      if(kind==='jupiter'){r=188+t;g=145+t*.78;b=111+t*.58;}
      else {r=190+t*.7;g=170+t*.68;b=132+t*.5;}
    } else if(kind==='uranus'){
      r=87+shade*.22;g=174+shade*.25;b=190+shade*.28;
    }
    const i=(y*w+x)*4;data[i]=Math.max(0,Math.min(255,r));data[i+1]=Math.max(0,Math.min(255,g));data[i+2]=Math.max(0,Math.min(255,b));data[i+3]=255;
  }
  ctx.putImageData(image,0,0);
  // Planet-specific surface marks layered over the fractal base.
  if(kind==='mercury'||kind==='mars'){
    for(let i=0;i<(kind==='mercury'?190:85);i++){
      const x=Math.random()*w,y=Math.random()*h,r=kind==='mercury'?2+Math.random()*17:3+Math.random()*13;
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.strokeStyle=kind==='mercury'?'rgba(35,32,31,.22)':'rgba(78,31,22,.2)';ctx.lineWidth=1+Math.random()*2;ctx.stroke();
      ctx.beginPath();ctx.arc(x-r*.16,y-r*.18,r*.78,0,Math.PI*2);ctx.strokeStyle='rgba(235,210,190,.16)';ctx.lineWidth=1;ctx.stroke();
    }
  }
  if(kind==='jupiter'){
    ctx.save();ctx.translate(720,292);ctx.rotate(-.12);ctx.scale(1,.38);
    const storm=ctx.createRadialGradient(0,0,4,0,0,74);storm.addColorStop(0,'#a9563e');storm.addColorStop(.65,'#bd7252');storm.addColorStop(1,'rgba(190,120,85,0)');
    ctx.fillStyle=storm;ctx.beginPath();ctx.arc(0,0,74,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  const tex=new THREE.CanvasTexture(canvas);tex.encoding=THREE.sRGBEncoding;tex.anisotropy=renderer.capabilities.getMaxAnisotropy();return tex;
}

function makePlanetTexture(kind, baseColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const base = '#' + baseColor.toString(16).padStart(6, '0');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const rand = (min, max) => min + Math.random() * (max - min);
  const hex = (n) => '#' + Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

  if (kind === 'earth') {
    // Ocean base with restrained blue variation.
    const ocean = ctx.createLinearGradient(0, 0, 0, 512);
    ocean.addColorStop(0, '#174b78'); ocean.addColorStop(.5, '#176b9d'); ocean.addColorStop(1, '#0d355d');
    ctx.fillStyle = ocean; ctx.fillRect(0, 0, 1024, 512);
    // Simplified continent silhouettes, softened to avoid a toy-like map.
    const land = (points, color='#56845a') => {
      ctx.beginPath(); points.forEach((p,i)=> i ? ctx.lineTo(p[0],p[1]) : ctx.moveTo(p[0],p[1]));
      ctx.closePath(); ctx.fillStyle=color; ctx.fill();
    };
    land([[90,90],[145,65],[190,82],[220,125],[204,164],[230,190],[210,235],[178,255],[160,310],[130,286],[115,230],[88,190],[70,140]], '#638c60');
    land([[220,300],[258,315],[275,360],[255,425],[230,468],[208,420],[195,365]], '#9b865c');
    land([[430,85],[480,65],[535,95],[560,135],[535,175],[500,190],[475,240],[440,210],[420,155]], '#6f8d5c');
    land([[500,235],[550,250],[570,310],[548,390],[520,445],[490,385],[470,310]], '#a18a60');
    land([[620,105],[700,80],[770,112],[810,165],[780,215],[720,225],[680,195],[640,155]], '#66895c');
    land([[760,300],[810,282],[850,320],[830,375],[790,400],[760,355]], '#8b8b5d');
    // Polar ice caps.
    const ice=ctx.createLinearGradient(0,0,0,80); ice.addColorStop(0,'#e7f5f5'); ice.addColorStop(1,'rgba(220,240,245,0)');
    ctx.fillStyle=ice; ctx.fillRect(0,0,1024,90);
    ctx.save(); ctx.translate(0,512); ctx.scale(1,-1); ctx.fillStyle=ice; ctx.fillRect(0,0,1024,70); ctx.restore();
    // Fine cloud wisps.
    for(let i=0;i<75;i++){ const x=rand(0,1024), y=rand(20,492); ctx.beginPath(); ctx.ellipse(x,y,rand(12,48),rand(2,7),rand(-.3,.3),0,Math.PI*2); ctx.fillStyle=`rgba(225,239,242,${rand(.035,.12)})`; ctx.fill(); }
  } else if (kind === 'mars') {
    for(let i=0;i<90;i++){ const x=rand(0,1024),y=rand(0,512),r=rand(3,22); ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=`rgba(70,28,18,${rand(.06,.22)})`;ctx.fill();ctx.beginPath();ctx.arc(x-r*.18,y-r*.18,r*.72,0,Math.PI*2);ctx.strokeStyle=`rgba(255,190,145,${rand(.08,.2)})`;ctx.lineWidth=rand(1,3);ctx.stroke(); }
    ctx.fillStyle='rgba(235,205,175,.22)'; ctx.fillRect(0,0,1024,24); ctx.fillRect(0,488,1024,24);
  } else if (kind === 'jupiter' || kind === 'saturn') {
    const colors = kind === 'jupiter' ? ['#b88c68','#e4c5a0','#9b7058','#e7d1b2','#c49a75'] : ['#a68e69','#d9c6a1','#b59b72','#e3d5b7'];
    let y=0, i=0;
    while(y<512){ const h=rand(12,55); ctx.fillStyle=colors[i++%colors.length];ctx.globalAlpha=rand(.28,.7);ctx.fillRect(0,y,1024,h);y+=h; }
    ctx.globalAlpha=1;
    if(kind==='jupiter'){ ctx.beginPath();ctx.ellipse(700,290,62,24,-.12,0,Math.PI*2);ctx.fillStyle='#a95f45';ctx.fill();ctx.strokeStyle='rgba(255,220,190,.35)';ctx.lineWidth=5;ctx.stroke(); }
    for(let i=0;i<90;i++){ const y=rand(0,512);ctx.beginPath();ctx.moveTo(0,y);ctx.bezierCurveTo(300,y+rand(-8,8),700,y+rand(-8,8),1024,y+rand(-5,5));ctx.strokeStyle=`rgba(70,48,34,${rand(.025,.09)})`;ctx.lineWidth=rand(1,4);ctx.stroke(); }
  } else if (kind === 'mercury') {
    for(let i=0;i<140;i++){ const x=rand(0,1024),y=rand(0,512),r=rand(2,16);ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=`rgba(45,42,43,${rand(.08,.24)})`;ctx.fill();ctx.beginPath();ctx.arc(x-r*.15,y-r*.15,r*.72,0,Math.PI*2);ctx.strokeStyle='rgba(235,224,214,.2)';ctx.lineWidth=1.5;ctx.stroke(); }
  } else if (kind === 'venus') {
    for(let i=0;i<45;i++){ ctx.beginPath();const y=rand(0,512);ctx.moveTo(0,y);ctx.bezierCurveTo(280,y+rand(-35,35),700,y+rand(-30,30),1024,y+rand(-20,20));ctx.strokeStyle=`rgba(255,238,190,${rand(.08,.23)})`;ctx.lineWidth=rand(5,22);ctx.stroke(); }
  } else if (kind === 'uranus') {
    for(let i=0;i<35;i++){const y=rand(0,512);ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(1024,y+rand(-5,5));ctx.strokeStyle=`rgba(210,255,255,${rand(.025,.09)})`;ctx.lineWidth=rand(2,8);ctx.stroke();}
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

function makeRing(planet, inner, outer, color, opacity) {
  const ringGeo = new THREE.RingGeometry(inner, outer, 160);
  const pos = ringGeo.attributes.position;
  const uv = ringGeo.attributes.uv;
  for (let i=0; i<uv.count; i++) {
    const radius = Math.sqrt(pos.getX(i)*pos.getX(i)+pos.getY(i)*pos.getY(i));
    uv.setXY(i, (radius-inner)/(outer-inner), .5);
  }
  const ringCanvas=document.createElement('canvas'); ringCanvas.width=512; ringCanvas.height=8;
  const rc=ringCanvas.getContext('2d');
  const grad=rc.createLinearGradient(0,0,512,0);
  grad.addColorStop(0,'rgba(160,140,110,.12)'); grad.addColorStop(.12,'rgba(220,205,170,.8)');
  grad.addColorStop(.2,'rgba(90,78,65,.25)'); grad.addColorStop(.34,'rgba(230,215,185,.85)');
  grad.addColorStop(.48,'rgba(130,112,88,.35)'); grad.addColorStop(.62,'rgba(225,210,180,.75)');
  grad.addColorStop(.78,'rgba(95,80,62,.22)'); grad.addColorStop(1,'rgba(205,190,160,.6)');
  rc.fillStyle=grad;rc.fillRect(0,0,512,8);
  const ringTex=new THREE.CanvasTexture(ringCanvas);
  const mat=new THREE.MeshStandardMaterial({map:ringTex,color,side:THREE.DoubleSide,transparent:true,opacity,roughness:1,metalness:0});
  const ring=new THREE.Mesh(ringGeo,mat); ring.rotation.x=-Math.PI/2.25; ring.rotation.z=.08; planet.add(ring);
}

const sunGeo = new THREE.SphereGeometry(5.5, 96, 96);
const sunCanvas=document.createElement('canvas');sunCanvas.width=1024;sunCanvas.height=512;
const sunCtx=sunCanvas.getContext('2d');
const sunImg=sunCtx.createImageData(1024,512);
for(let y=0;y<512;y++)for(let x=0;x<1024;x++){
  const n=fbm(x/1024*18,y/512*9,71,5), f=fbm(x/1024*65,y/512*32,91,3), v=Math.max(0,Math.min(1,.62+n*.48+(f-.5)*.32));
  const i=(y*1024+x)*4;sunImg.data[i]=255;sunImg.data[i+1]=Math.round(95+v*135);sunImg.data[i+2]=Math.round(18+v*42);sunImg.data[i+3]=255;
}
sunCtx.putImageData(sunImg,0,0);
const sunTexture=new THREE.CanvasTexture(sunCanvas);sunTexture.encoding=THREE.sRGBEncoding;
const sunMat = new THREE.MeshBasicMaterial({ map:sunTexture, color:0xffe2a0 });
const sun = new THREE.Mesh(sunGeo, sunMat);
scene.add(sun);

const sunGlow = new THREE.Mesh(
  new THREE.SphereGeometry(6.35, 64, 64),
  new THREE.MeshBasicMaterial({ color: 0xff8a35, transparent: true, opacity: 0.12, side: THREE.BackSide })
);
scene.add(sunGlow);
const glowGeo = new THREE.SphereGeometry(7.2, 64, 64);
const glowMat = new THREE.MeshBasicMaterial({ color: 0xd92638, transparent: true, opacity: 0.16, side: THREE.BackSide });
scene.add(new THREE.Mesh(glowGeo, glowMat));

// Layered solar corona with soft radial falloff (no harsh neon outline).
const coronaCanvas=document.createElement('canvas');coronaCanvas.width=256;coronaCanvas.height=256;
const coronaCtx=coronaCanvas.getContext('2d');
const coronaGrad=coronaCtx.createRadialGradient(128,128,24,128,128,126);
coronaGrad.addColorStop(0,'rgba(255,220,150,.32)');coronaGrad.addColorStop(.28,'rgba(255,160,75,.18)');coronaGrad.addColorStop(.62,'rgba(255,105,45,.055)');coronaGrad.addColorStop(1,'rgba(255,70,25,0)');
coronaCtx.fillStyle=coronaGrad;coronaCtx.fillRect(0,0,256,256);
const coronaTexture=new THREE.CanvasTexture(coronaCanvas);
const coronaSprite=new THREE.Sprite(new THREE.SpriteMaterial({map:coronaTexture,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:.9}));
coronaSprite.scale.set(25,25,1);scene.add(coronaSprite);

const sunLight = new THREE.PointLight(0xffd9a6, 4.2, 360);
scene.add(sunLight);
const ambientLight = new THREE.AmbientLight(0x26344f, 0.22);
scene.add(ambientLight);

const planets = [];
const planetKinds = { 'عطارد':'mercury', 'زهره':'venus', 'زمین':'earth', 'مریخ':'mars', 'مشتری':'jupiter', 'زحل':'saturn', 'اورانوس':'uranus' };

PLANETS_DATA.forEach((data, index) => {
  const angle = (index / PLANETS_DATA.length) * Math.PI * 2 + Math.random() * 0.5;
  const kind = planetKinds[data.name] || 'venus';
  const texture = makeDetailedMap(kind, data.color);
  const geo = new THREE.SphereGeometry(data.size, 96, 96);
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    color: 0xffffff,
    roughness: kind === 'earth' ? 0.82 : 0.96,
    metalness: 0.0
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(Math.cos(angle) * data.distance, (Math.random() - 0.5) * 6, Math.sin(angle) * data.distance);

  // Subtle atmospheric rim, kept restrained so the surface remains readable.
  if (['earth','venus','uranus'].includes(kind)) {
    const atmosphereColor = kind === 'earth' ? 0x65b9ff : (kind === 'venus' ? 0xe8c58b : 0x8be9f2);
    const atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(data.size * 1.025, 64, 64),
      new THREE.MeshBasicMaterial({ color: atmosphereColor, transparent: true, opacity: kind === 'earth' ? .10 : .055, side: THREE.BackSide })
    );
    mesh.add(atmosphere);
  }

  if (kind === 'earth') {
    const cloudCanvas=document.createElement('canvas'); cloudCanvas.width=1024; cloudCanvas.height=512;
    const cc=cloudCanvas.getContext('2d');
    for(let i=0;i<170;i++){const x=Math.random()*1024,y=Math.random()*512;cc.beginPath();cc.ellipse(x,y,10+Math.random()*35,2+Math.random()*6,Math.random()*.4,0,Math.PI*2);cc.fillStyle=`rgba(255,255,255,${.05+Math.random()*.14})`;cc.fill();}
    const cloudTex=new THREE.CanvasTexture(cloudCanvas);
    const clouds=new THREE.Mesh(new THREE.SphereGeometry(data.size*1.012,64,64),new THREE.MeshStandardMaterial({map:cloudTex,transparent:true,opacity:.42,depthWrite:false}));
    mesh.add(clouds);
    mesh.userData.clouds=clouds;
  }

  if (kind === 'saturn') makeRing(mesh, data.size * 1.38, data.size * 2.45, 0xd9c6a1, .92);
  if (kind === 'uranus') makeRing(mesh, data.size * 1.45, data.size * 1.95, 0x9ed9df, .28);

  scene.add(mesh);
  planets.push({ mesh, data });
});

function splitPoemAndInterpretation(fortune) {
  if (fortune.poem && fortune.interpretation) {
    return { poem: fortune.poem, interpretation: fortune.interpretation };
  }

  const rawText = (fortune.text || '').trim();

  const tabirIndex = rawText.indexOf('تعبیر');
  if (tabirIndex > 0) {
    return {
      poem: rawText.slice(0, tabirIndex).trim(),
      interpretation: rawText.slice(tabirIndex).trim()
    };
  }

  const parts = rawText.split(/\n\s*\n/);
  if (parts.length >= 2) {
    return {
      poem: parts[0].trim(),
      interpretation: parts.slice(1).join('\n\n').trim()
    };
  }

  return { poem: rawText, interpretation: '' };
}

function pickRandomPlanetAndFortune() {
  introOverlay.classList.add('hidden');
  fortuneOverlay.classList.add('hidden');

  const chosen = planets[Math.floor(Math.random()* planets.length)];
  const planetPos = chosen.mesh.position;

  const fortunes = chosen.data.fortunes;
  const chosenFortune = fortunes[Math.floor(Math.random() * fortunes.length)];

  const dirFromOrigin = planetPos.clone().normalize();
  targetCamPos = planetPos.clone().add(dirFromOrigin.multiplyScalar(chosen.data.size * 4.5));
  targetCamPos.y += chosen.data.size * 0.8;
  targetLookAt = planetPos.clone();

  isTraveling = true;
  arrivedCallback = () => {
    planetBadge.textContent = `سیاره ${chosen.data.name}`;
    fortuneTitle.textContent = chosenFortune.title;

    const { poem, interpretation } = splitPoemAndInterpretation(chosenFortune);
    fortunePoem.textContent = poem;
    fortuneInterpretation.textContent = interpretation;
    fortuneInterpretation.style.display = interpretation ? 'block' : 'none';

    fortuneOverlay.classList.remove('hidden');
  };
}

function resetToSun() {
  fortuneOverlay.classList.add('hidden');
  targetCamPos = sunViewPos.clone();
  targetLookAt = sunLookTarget.clone();
  isTraveling = true;
  arrivedCallback = () => {
    introOverlay.classList.remove('hidden');
  };
}

startBtn.addEventListener('click', pickRandomPlanetAndFortune);
retryBtn.addEventListener('click', resetToSun);

function animate() {
  requestAnimationFrame(animate);

  sun.rotation.y += 0.0015;
  coronaSprite.material.rotation += 0.0008;
  starLayers.far.rotation.y += 0.000015;
  starLayers.near.rotation.y -= 0.000035;
  planets.forEach(p => {
    p.mesh.rotation.y += p.data.name === 'مشتری' ? 0.0032 : 0.0018;
    if (p.mesh.userData.clouds) p.mesh.userData.clouds.rotation.y += 0.0007;
  });

  camera.position.lerp(targetCamPos, 0.026);
  currentLookAt.lerp(targetLookAt, 0.038);
  camera.lookAt(currentLookAt);

  if (isTraveling && camera.position.distanceTo(targetCamPos) < 0.35) {
    isTraveling = false;
    if (arrivedCallback) {
      arrivedCallback();
      arrivedCallback = null;
    }
  }

  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const bgMusic = document.getElementById('bg-music');
const musicToggle = document.getElementById('music-toggle');
bgMusic.volume = 0.4;

let isMusicPlaying = false;

startBtn.addEventListener('click', () => {
  if (!isMusicPlaying) {
    bgMusic.play().then(() => {
      isMusicPlaying = true;
      musicToggle.textContent = '🔊';
    }).catch(() => {});
  }
});

musicToggle.addEventListener('click', () => {
  if (bgMusic.paused) {
    bgMusic.play();
    isMusicPlaying = true;
    musicToggle.textContent = '🔊';
  } else {
    bgMusic.pause();
    isMusicPlaying = false;
    musicToggle.textContent = '🔇';
  }
});
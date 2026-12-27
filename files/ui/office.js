// مكتب المعهد ثلاثي الأبعاد. كل الإضاءة مخبوزة، ومفيش ظلال لحظية ولا تأثيرات بعد الرسم.
import * as THREE from '/vendor/three.module.js';
import { GLTFLoader } from '/vendor/addons/loaders/GLTFLoader.js';
import { OrbitControls } from '/vendor/addons/controls/OrbitControls.js';

const BASE = '/assets/office/';
const MAX_AGENTS = 30;
const TRI_BUDGET = 285000;          // سقف المثلثات (الشرط 300 ألف)
const WALK_SPEED = 1.0;             // متر في الثانية
const STRIDE = 1.16;                // متر لكل دورة مشي
const SIT_TIME = 0.95;
const BG = [241 / 255, 240 / 255, 236 / 255];
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const hex = (h) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// الوش + لون الجبة + درجة البشرة. أول أربع عمال زي ألوان الصور المرجعية.
const LOOK = {
  manager: { face: 0, robe: '#28324c', tone: 1 },
  reviewer: { face: 1, robe: '#5b3f2c', tone: 1 },
  worker: [
    { face: 2, robe: '#26304e', tone: 1 }, { face: 3, robe: '#23452f', tone: 1 }, { face: 4, robe: '#2c2c30', tone: 1 }, { face: 5, robe: '#6b4128', tone: 1 },
    { face: 3, robe: '#4a4f57', tone: 0.93 }, { face: 2, robe: '#5a4a36', tone: 0.9 }, { face: 5, robe: '#2b3b46', tone: 1.05 }, { face: 4, robe: '#3d4a37', tone: 1.1 },
    { face: 2, robe: '#4d2f33', tone: 1.04 }, { face: 5, robe: '#33363d', tone: 0.95 }, { face: 3, robe: '#374766', tone: 1.03 }, { face: 4, robe: '#6a5a44', tone: 0.95 },
  ],
};
const ROOMS = {
  manager: { rect: [1.36, 5.32, 6.98, 9.8], near: 0.3 },
  reviewer: { rect: [-6.98, 5.32, -1.36, 9.8], cut: 5.78, near: 0.3 },
  work: { rect: [-3.54, 0.32, 3.66, 5.2], near: 0.3 },
  meeting: { rect: [-6.98, 0.32, -3.54, 5.2], near: 0.3, pos: [-4.75, -1.75, 5.5], look: [-5.25, 2.85, 0.6], f: 760 },
  library: { rect: [3.66, 0.32, 6.98, 5.2], near: 0.3, pos: [4.35, -1.75, 5.5], look: [5.35, 2.85, 0.6], f: 760 },
};
const FALLBACK = { idle: 'فاضي', working: 'شغّال', waiting_owner: 'مستني موافقتك', failed: 'فشل' };

/* ------------------------------------------------------------------ الشيدرات */
const TONE = `
vec3 toScreen(vec3 c){ c=max(c,0.); vec3 k=vec3(.72); c=mix(c,k+.28*(1.-exp(-(c-k)/.28)),step(k,c)); return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c)); }`;
const ENV = `
uniform sampler2D uEnv; uniform float uEnvRange;
vec3 envMap(vec3 d,float lod){ vec2 u=vec2(atan(d.x,-d.z)*.15915494+.5, .5-asin(clamp(d.y,-1.,1.))*.31830989); return textureLod(uEnv,u,lod).rgb*uEnvRange; }`;
const STATIC_VS = `precision highp float; precision highp int;
in vec3 position; in vec3 normal; in vec2 uv; in vec2 uv1; in vec4 color; in vec4 _light; in vec4 _mat;
uniform mat4 viewMatrix, projectionMatrix; uniform float uVC;
out vec2 vUv; out vec2 vUv1; out vec3 vTint; out vec3 vL; out vec3 vN; out vec3 vP; out vec3 vM; out float vLM;
void main(){ vUv=uv; vUv1=uv1; vTint=color.rgb*color.rgb*1.5; vL=_light.rgb*_light.rgb*uVC; vLM=_light.a; vN=normal; vP=position; vM=vec3(_mat.r,_mat.g,_mat.b*8.); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
const STATIC_FS = `precision highp float; precision highp int;
in vec2 vUv; in vec2 vUv1; in vec3 vTint; in vec3 vL; in vec3 vN; in vec3 vP; in vec3 vM; in float vLM; out vec4 frag;
uniform sampler2D uMap, uLight; uniform float uRange; uniform vec3 cameraPosition, uBG, uGround; uniform vec4 uCut;
${ENV}${TONE}
void main(){
#ifdef CUT
  if(vP.x<uCut.x||vP.x>uCut.z||-vP.z<uCut.y||-vP.z>uCut.w) discard;
#endif
#ifdef GLASS
  vec3 V=normalize(cameraPosition-vP), N=normalize(vN); if(dot(N,V)<0.)N=-N; float F=pow(1.-max(dot(N,V),0.),4.);
  frag=vec4(toScreen(envMap(reflect(-V,N),2.)*.6+vec3(.10,.12,.12)),.06+.42*F);
#elif defined(GROUND)
  vec3 g=texture(uLight,vUv1).rgb*uRange/uGround; float far=smoothstep(9.,15.,length((vP.xz-vec2(0.,-5.))*vec2(.72,1.)));
  vec3 c=uBG*mix(min(g,vec3(1.)),vec3(1.),far); frag=vec4(1.055*pow(max(c,vec3(.0031)),vec3(1./2.4))-.055,1.);
#else
  vec4 t=texture(uMap,vUv);
#ifdef LEAF
  if(t.a<.38) discard; t.rgb=mix(t.rgb,vec3(dot(t.rgb,vec3(.4,.5,.1))),.22);
#endif
  vec3 L=mix(vL,texture(uLight,vUv1).rgb*uRange,step(.5,vLM)), alb=t.rgb*vTint;
  vec3 V=normalize(cameraPosition-vP), N=normalize(vN); float nv=max(dot(N,V),0.), occ=clamp(dot(L,vec3(.33))*.9,.08,1.);
  vec3 c=alb*L*(1.-vM.y*.75);
  if(vM.x>.02){ float F=.04+.9*pow(1.-nv,5.); vec3 r=envMap(reflect(-V,N),mix(5.,1.6,vM.x)); c+=r*occ*(vM.y*alb*1.25+vM.x*F*.75); }
  if(vM.z>.1) c=t.rgb*vTint*vec3(1.5,1.22,.86)*(.62+.45*nv);
#ifdef CUT
  c=mix(vec3(.10,.065,.045),c,smoothstep(.01,.05,dot(L,vec3(.33))+vM.z));
#endif
  frag=vec4(toScreen(c),1.);
#endif
}`;
const FETCH = `uniform highp sampler2D uData; vec4 D(int c,int r){ return texelFetch(uData,ivec2(c,r),0); }`;
const PEOPLE_VS = (nb) => `precision highp float; precision highp int; precision highp sampler2D;
#define X ${nb * 3}
in vec3 position; in vec3 normal; in vec2 uv; in vec4 skinIndex; in vec4 skinWeight; in vec4 color; in vec3 _dpos; in vec3 _dnor; in vec4 _mat; in float aRow;
uniform mat4 viewMatrix, projectionMatrix; ${FETCH}
out vec2 vUv; out vec3 vTint; out vec3 vL; out vec3 vN; out vec3 vP; out float vG;
void main(){ int r=int(aRow+.5); vec4 a=D(X,r), b=D(X+1,r), f=D(X+2,r); float sit=b.w, flag=floor(_mat.a*2.55+.5);
  vec4 p=vec4(position+sit*_dpos,1.); vec3 n=normal+sit*2.*_dnor; mat3x4 M=mat3x4(0.);
  for(int i=0;i<4;i++){ int j=int(skinIndex[i]+.5)*3; float w=skinWeight[i]; if(w>0.){ M[0]+=D(j,r)*w; M[1]+=D(j+1,r)*w; M[2]+=D(j+2,r)*w; } }
  p=vec4(p*M,1.); n=vec3(dot(M[0].xyz,n),dot(M[1].xyz,n),dot(M[2].xyz,n));
  float c=cos(a.w), s=sin(a.w); p.xy=vec2(c*p.x-s*p.y,s*p.x+c*p.y); n.xy=vec2(c*n.x-s*n.y,s*n.x+c*n.y); n=normalize(vec3(n.x,n.z,-n.y));
  vP=vec3(p.x+a.x,p.z+a.z,-(p.y+a.y)); vN=n; vUv=uv; vG=_mat.b;
  vec3 q=n*n; vec3 L=q.x*(n.x>0.?D(X+3,r).rgb:D(X+4,r).rgb)+q.y*(n.y>0.?D(X+5,r).rgb:D(X+6,r).rgb)+q.z*(n.z>0.?D(X+7,r).rgb:D(X+8,r).rgb);
  vL=L*mix(_mat.r,_mat.g,sit); vTint=color.rgb*color.rgb*mix(vec3(f.z),b.rgb,color.a);
  bool hide=(flag>.5&&flag<1.5&&f.x<.5)||(flag>1.5&&f.y<.5); gl_Position=hide?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const PEOPLE_FS = `precision highp float; precision highp int;
in vec2 vUv; in vec3 vTint; in vec3 vL; in vec3 vN; in vec3 vP; in float vG; out vec4 frag; uniform sampler2D uMap; uniform vec3 cameraPosition;
${ENV}${TONE}
void main(){ vec4 t=texture(uMap,vUv); if(t.a<.38) discard; vec3 V=normalize(cameraPosition-vP), N=normalize(vN); float nv=dot(N,V), back=gl_FrontFacing?1.:.4; vec3 c=t.rgb*vTint*vL*back;
  float rim=pow(1.-clamp(abs(nv),0.,1.),3.); c+=vTint*vL*rim*.10*back; if(vG>.05){ c+=envMap(reflect(-V,N),2.5)*vG*(.05+.5*rim); } frag=vec4(toScreen(c),1.); }`;
const BLOB_VS = (nb) => `precision highp float; precision highp int; precision highp sampler2D;
in vec3 position; in float aRow; uniform mat4 viewMatrix, projectionMatrix; ${FETCH} out vec2 vQ; out float vA;
void main(){ int r=int(aRow+.5); vec4 a=D(${nb * 3},r); float sit=D(${nb * 3 + 1},r).w; vec2 q=position.xy; vQ=q; vA=mix(.46,.30,sit); vec2 s=mix(vec2(.42,.36),vec2(.52,.62),sit); vec2 p=q*s+vec2(0.,-.16*sit); float c=cos(a.w), n=sin(a.w); p=vec2(c*p.x-n*p.y,n*p.x+c*p.y); gl_Position=projectionMatrix*viewMatrix*vec4(p.x+a.x,.022,-(p.y+a.y),1.); }`;
const BLOB_FS = `precision highp float; in vec2 vQ; in float vA; out vec4 frag; void main(){ float d=1.-min(length(vQ),1.); frag=vec4(.05,.03,.02,vA*d*d*(3.-2.*d)); }`;

/* ------------------------------------------------------------------ حساب الحالات (زي المواصفات بالظبط) */
function statuses(state) {
  const running = new Set((state.tasks || []).filter((t) => t.status === 'running').map((t) => t.id));
  const waiting = new Set((state.approvals || []).filter((a) => a.status === undefined || a.status === 'pending' || a.status === 'waiting').map((a) => a.agent_id));
  const last = new Map();
  for (const s of state.steps || []) if (running.has(s.task_id)) last.set(s.agent_id, s.status);
  const out = new Map();
  for (const a of state.agents || []) { const s = last.get(a.id); out.set(a.id, waiting.has(a.id) ? 'waiting' : s === 'running' ? 'working' : s === 'failed' ? 'failed' : 'idle'); }
  return out;
}

/* ------------------------------------------------------------------ المشي: A* على شبكة 10 سم */
class Nav {
  constructor(n) { Object.assign(this, { x: n.x, y: n.y, s: n.s, nx: n.nx, ny: n.ny }); const N = n.nx * n.ny; this.ok = new Uint8Array(N); this.cost = new Float32Array(N); for (let j = 0; j < n.ny; j++) for (let i = 0; i < n.nx; i++) { const k = j * n.nx + i; this.ok[k] = +n.ok[j][i]; this.cost[k] = 1 + Math.max(0, 8 - +n.near[j][i]) * 0.22; } this.g = new Float32Array(N); this.from = new Int32Array(N); }
  cell(x, y) { return [clamp(Math.floor((x - this.x) / this.s), 0, this.nx - 1), clamp(Math.floor((y - this.y) / this.s), 0, this.ny - 1)]; }
  free(x, y) { const [i, j] = this.cell(x, y); return this.ok[j * this.nx + i] === 1; }
  nearest(x, y) { const [i, j] = this.cell(x, y); for (let r = 0; r < 25; r++) { let b = -1, bd = 1e9; for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue; const a = i + di, c = j + dj; if (a < 0 || c < 0 || a >= this.nx || c >= this.ny || !this.ok[c * this.nx + a]) continue; const d = di * di + dj * dj; if (d < bd) { bd = d; b = c * this.nx + a; } } if (b >= 0) return b; } return -1; }
  sight(a, b) { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / 0.04); for (let i = 0; i <= n; i++) { const t = n ? i / n : 0; if (!this.free(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) return false; } return true; }
  path(ax, ay, bx, by) {
    const S = this.nearest(ax, ay), T = this.nearest(bx, by); if (S < 0 || T < 0) return null; const { nx, ny, g, from } = this; g.fill(Infinity); from.fill(-1); const tx = T % nx, ty = (T / nx) | 0; const H = []; const h = (k) => Math.hypot((k % nx) - tx, ((k / nx) | 0) - ty);
    const push = (k, f) => { let i = H.length; H.push([f, k]); while (i) { const p = (i - 1) >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } };
    const pop = () => { const r = H[0], e = H.pop(); if (H.length) { H[0] = e; let i = 0; for (;;) { let m = i; const l = 2 * i + 1; if (l < H.length && H[l][0] < H[m][0]) m = l; if (l + 1 < H.length && H[l + 1][0] < H[m][0]) m = l + 1; if (m === i) break; [H[m], H[i]] = [H[i], H[m]]; i = m; } } return r; };
    g[S] = 0; push(S, h(S));
    while (H.length) { const [f, k] = pop(); if (k === T) break; if (f > g[k] + h(k) + 1e-3) continue; const i = k % nx, j = (k / nx) | 0; for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) { if (!di && !dj) continue; const a = i + di, c = j + dj; if (a < 0 || c < 0 || a >= nx || c >= ny) continue; const q = c * nx + a; if (!this.ok[q] || (di && dj && (!this.ok[j * nx + a] || !this.ok[c * nx + i]))) continue; const n = g[k] + (di && dj ? 1.4142 : 1) * this.cost[q]; if (n < g[q] - 1e-4) { g[q] = n; from[q] = k; push(q, n + h(q)); } } }
    if (T !== S && from[T] < 0) return null; let P = []; for (let k = T; k >= 0; k = from[k]) P.push([this.x + ((k % nx) + 0.5) * this.s, this.y + (((k / nx) | 0) + 0.5) * this.s]); P.reverse();
    // شد الخيط على مسافات قصيرة عشان يفضل ماشي في نص الطريق مش لازق في الحيطة
    const R = [P[0]]; let i = 0; while (i < P.length - 1) { let j = Math.min(P.length - 1, i + 14); while (j > i + 1 && !this.sight(P[i], P[j])) j--; R.push(P[j]); i = j; }
    let Q = R; for (let it = 0; it < 2; it++) { const C = [Q[0]]; for (let k = 0; k < Q.length - 1; k++) { const a = Q[k], b = Q[k + 1]; C.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } C.push(Q[Q.length - 1]); let good = true; for (let k = 0; k < C.length - 1 && good; k++) good = this.sight(C[k], C[k + 1]); if (!good) break; Q = C; }
    return Q;
  }
}

/* ------------------------------------------------------------------ الحركات: من glTF لمصفوفات جاهزة */
function bakeClips(gltf) {
  let skinned = null; gltf.scene.traverse((o) => { if (o.isSkinnedMesh && !skinned) skinned = o; }); const bones = skinned.skeleton.bones, nb = bones.length, idx = new Map(bones.map((b, i) => [b.name, i])), par = bones.map((b) => (idx.has(b.parent.name) ? idx.get(b.parent.name) : -1)), inv = skinned.skeleton.boneInverses, rest = bones.map((b) => b.position.clone());
  const clips = {}, q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), G = bones.map(() => new THREE.Matrix4()), m = new THREE.Matrix4();
  for (const a of gltf.animations) {
    const rot = new Array(nb); let pos = null, n = 0; for (const t of a.tracks) { const d = t.name.lastIndexOf('.'), b = idx.get(t.name.slice(0, d)); if (t.name.endsWith('position')) pos = t; else rot[b] = t; n = Math.max(n, t.times.length); }
    const data = new Float32Array(n * nb * 12);
    for (let f = 0; f < n; f++) for (let b = 0; b < nb; b++) { q.fromArray(rot[b].values, f * 4); if (par[b] < 0) p.fromArray(pos.values, f * 3); else p.copy(rest[b]); m.compose(p, q, one); if (par[b] < 0) G[b].copy(m); else G[b].multiplyMatrices(G[par[b]], m); m.multiplyMatrices(G[b], inv[b]); const e = m.elements, o = (f * nb + b) * 12; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) data[o + r * 4 + c] = e[c * 4 + r]; }
    clips[a.name] = { data, n, dur: a.duration };
  }
  return { clips, nb, head: idx.get('head'), headRest: bones[idx.get('head')] && inv[idx.get('head')].clone().invert() };
}

/* ================================================================== الموديول */
export async function createOffice({ labels, onTalk, onApprovals } = {}) {
  /* ---- عناصر الصفحة */
  const root = document.createElement('div'); root.className = 'wk-office'; root.dir = 'rtl';
  const canvas = document.createElement('canvas'); canvas.className = 'wk-canvas'; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'مكتب المعهد ثلاثي الأبعاد');
  const layer = document.createElement('div'); layer.className = 'wk-labels';
  const back = document.createElement('button'); back.type = 'button'; back.className = 'wk-back'; back.textContent = 'المنظر العام'; back.hidden = true;
  const bar = document.createElement('div'); bar.className = 'wk-bar';
  const panel = document.createElement('div'); panel.className = 'wk-panel'; panel.hidden = true;
  const btn = (text, fn, cls = '') => { const b = document.createElement('button'); b.type = 'button'; b.className = 'wk-btn ' + cls; b.textContent = text; b.addEventListener('click', fn); return b; };
  const walkBtn = btn('امشي جوه المكتب', () => (walk ? go('overview') : startWalk1()));
  const waitBtn = btn('روح للي مستنيك', () => goWaiting(), 'hot'); waitBtn.hidden = true;
  bar.append(walkBtn, waitBtn);
  root.append(canvas, layer, back, bar, panel);
  const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = BASE + 'office.css';
  await new Promise((ok) => { link.onload = link.onerror = ok; document.head.append(link); });

  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false }); } catch (e) { link.remove(); throw new Error('المتصفح ده مش مشغّل WebGL2: ' + e.message); }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;      // الشيدر بيطلّع ألوان شاشة جاهزة
  renderer.setClearColor(new THREE.Color().setRGB(...BG, THREE.LinearSRGBColorSpace), 1);

  /* ---- تحميل */
  const texs = new Set(), geos = new Set(), mats = new Set(); let info, office, people, envTex;
  try {
    const gl = new GLTFLoader(); const get = async (u) => { const r = await fetch(BASE + u); if (!r.ok) throw new Error(`الملف ${u} مش موجود (${r.status})`); return r.json(); };
    [info, office, people, envTex] = await Promise.all([get('office.json'), gl.loadAsync(BASE + 'office.gltf'), gl.loadAsync(BASE + 'people.gltf'), new THREE.TextureLoader().loadAsync(BASE + 'light/env.jpg')]);
  } catch (e) { renderer.dispose(); renderer.forceContextLoss(); link.remove(); throw e; }
  const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const keep = (t, srgb, mip) => { if (!t) return null; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = mip ? aniso : 1; t.needsUpdate = true; texs.add(t); return t; };
  keep(envTex, true, true); envTex.wrapS = THREE.RepeatWrapping; envTex.flipY = false; envTex.anisotropy = 1;

  const scene = new THREE.Scene(); scene.matrixAutoUpdate = false; const env = { uEnv: { value: envTex }, uEnvRange: { value: info.envRange } }; let staticTris = 0;
  const bgLin = new THREE.Vector3(...BG.map(lin)), white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true; texs.add(white);
  const LMS = { floor: 'lm_floor', rugs: 'lm_floor', plaster: 'lm_walls', wood: 'lm_wood', atlas: 'lm_wood', ground: 'lm_ground' }, order = { floor: 5, ground: 6, rugs: 4, plaster: 3, wood: 1, atlas: 2, leaf: 2, glass: 20 };
  const cut = { value: new THREE.Vector4(-99, -99, 99, 99) }, swaps = []; const parts = []; office.scene.traverse((o) => { if (o.isMesh) parts.push(o); });
  for (const o of parts) {
    const k = o.material.name, def = {}; if (k === 'glass') def.GLASS = 1; if (k === 'ground') def.GROUND = 1; if (k === 'leaf') def.LEAF = 1;
    const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: STATIC_VS, fragmentShader: STATIC_FS, defines: def, side: k === 'leaf' || k === 'glass' ? THREE.DoubleSide : THREE.FrontSide, transparent: k === 'glass', depthWrite: k !== 'glass',
      uniforms: { ...env, uCut: cut, uMap: { value: keep(o.material.map, true, true) || white }, uLight: { value: keep(o.material.aoMap, true, false) || white }, uRange: { value: info.light[LMS[k]] || 1 }, uVC: { value: info.vcRange }, uBG: { value: bgLin }, uGround: { value: new THREE.Vector3(...info.groundRef) } } });
    o.material.dispose(); mats.add(m); geos.add(o.geometry); const mesh = new THREE.Mesh(o.geometry, m); mesh.name = k; if (k !== 'ground' && k !== 'floor' && k !== 'rugs') { const c = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: STATIC_VS, fragmentShader: STATIC_FS, defines: { ...def, CUT: 1 }, side: m.side, transparent: m.transparent, depthWrite: m.depthWrite, uniforms: m.uniforms }); mats.add(c); swaps.push([mesh, m, c]); } mesh.renderOrder = order[k] ?? 5; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; scene.add(mesh); staticTris += o.geometry.index.count / 3;
  }

  /* ---- الشخصيات: كل (وش × دقة) نداء رسم واحد، والعضم في خامة أرقام */
  const { clips, nb, head } = bakeClips(people), COLS = nb * 3 + 9, ROWS = MAX_AGENTS + 2, data = new Float32Array(COLS * ROWS * 4), dataTex = new THREE.DataTexture(data, COLS, ROWS, THREE.RGBAFormat, THREE.FloatType); dataTex.minFilter = dataTex.magFilter = THREE.NearestFilter; dataTex.needsUpdate = true; texs.add(dataTex);
  const crowd = []; const src = []; people.scene.traverse((o) => { if (o.isMesh) src.push(o); });
  const faceMat = new Map();
  for (const o of src) {
    const [, f, l] = /p(\d)_(\d)/.exec(o.name).map(Number); if (!faceMat.has(f)) { const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: PEOPLE_VS(nb), fragmentShader: PEOPLE_FS, side: THREE.DoubleSide, uniforms: { ...env, uData: { value: dataTex }, uMap: { value: keep(o.material.map, true, true) } } }); faceMat.set(f, m); mats.add(m); }
    const g = new THREE.InstancedBufferGeometry(); g.index = o.geometry.index; for (const [n, a] of Object.entries(o.geometry.attributes)) g.setAttribute(n, a); const row = new THREE.InstancedBufferAttribute(new Float32Array(ROWS), 1); row.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aRow', row); g.instanceCount = 0; o.material.dispose(); geos.add(g);
    const mesh = new THREE.Mesh(g, faceMat.get(f)); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.renderOrder = 0; scene.add(mesh); (crowd[f] ||= [])[l] = { mesh, row, tris: g.index.count / 3, n: 0 };
  }
  people.scene.traverse((o) => o.skeleton?.dispose());
  const blobG = new THREE.InstancedBufferGeometry(); blobG.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); blobG.setIndex([0, 1, 2, 0, 2, 3]); const blobRow = new THREE.InstancedBufferAttribute(new Float32Array(ROWS), 1); blobRow.setUsage(THREE.DynamicDrawUsage); blobG.setAttribute('aRow', blobRow); blobG.instanceCount = 0; geos.add(blobG);
  const blobM = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: BLOB_VS(nb), fragmentShader: BLOB_FS, uniforms: { uData: { value: dataTex } }, transparent: true, depthWrite: false }); mats.add(blobM); const blob = new THREE.Mesh(blobG, blobM); blob.frustumCulled = false; blob.matrixAutoUpdate = false; blob.renderOrder = 10; scene.add(blob);

  /* ---- أماكن الناس */
  const nav = new Nav(info.nav), S = info.seats, SP = info.spots; const spot = (s) => ({ x: s.x, y: s.y, a: s.a, z: 0, at: s.at, kind: 'stand' });
  const SLOT = { manager: S.manager[0], reviewer: S.reviewer[0], desks: S.desk, extra: [...S.library, ...[1, 4, 6, 3].map((i) => S.meeting[i]), ...SP.work.map(spot), ...SP.library.map(spot), ...SP.corridor.map(spot)] };
  const meetingOwn = new Set([1, 4, 6, 3]), meetSeats = [0, 2, 5, 7].map((i) => S.meeting[i]), meetExtra = SP.meeting.map(spot);
  const ang = (d) => (d + 90) * Math.PI / 180, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const agents = new Map(), freeRows = Array.from({ length: MAX_AGENTS }, (_, i) => MAX_AGENTS - 1 - i); let first = true, review = false, overflow = 0, lastState = { agents: [], tasks: [], steps: [], approvals: [] };

  function takeSlot(a) {
    const used = new Set([...agents.values()].map((q) => q.slot)); if (a.role === 'manager' && !used.has('manager')) return ['manager', SLOT.manager]; if (a.role === 'reviewer' && !used.has('reviewer')) return ['reviewer', SLOT.reviewer];
    if (a.role === 'worker') {
      const d = looks[a.id]?.desk - 1; if (d >= 0 && !used.has('d' + d)) return ['d' + d, SLOT.desks[d]];
      const taken = new Set(Object.values(looks).map((l) => l.desk - 1));
      for (let i = 0; i < 4; i++) if (!used.has('d' + i) && !taken.has(i)) return ['d' + i, SLOT.desks[i]];
    }
    for (let i = 0; i < SLOT.extra.length; i++) if (!used.has('e' + i)) return ['e' + i, SLOT.extra[i]]; return null;
  }
  function makeLabel() { const el = document.createElement('div'); el.className = 'wk-label'; const n = document.createElement('b'), s = document.createElement('span'); el.append(n, s); layer.append(el); return { el, n, s, w: 0, h: 0, name: null, text: null, st: null, on: null }; }
  function dressing(a, slot) { if (a.role === 'manager') return LOOK.manager; if (a.role === 'reviewer') return LOOK.reviewer; const W = LOOK.worker; return slot[0] === 'd' ? W[+slot.slice(1)] : W[4 + (+slot.slice(1) % (W.length - 4))]; }
  const clipFor = (g) => {      // الحركة المناسبة للمكان والحالة
    const k = g.goal.kind; if (g.status === 'waiting') return 'wait'; if (k === 'stand') return g.meeting && g.status !== 'working' ? 'wait' : 'standread'; if (k === 'lounge') return 'lounge'; if (g.status === 'failed') return 'fail'; if (g.status === 'working') return g.slot === 'd2' || g.slot === 'd3' ? 'type' : 'write'; return 'read';
  };
  function setClip(g, name, fade = 0.45) { if (g.clip === name) return; g.prev = g.clip; g.prevT = g.time; g.clip = name; g.time = g.phase * clips[name].dur; if (name === 'walk') g.time = 0; g.mix = g.prev ? 0 : 1; g.fade = fade; }
  /* وضع الشخصية الحالي: mode = seat | stand | rise | settle | walk */
  function goalOf(g) { return g.summoned || g.meeting || g.home; }
  function settleNow(g) { const s = g.goal, sitting = s.kind !== 'stand' && g.status !== 'waiting'; g.x = sitting ? s.x : s.at[0]; g.y = sitting ? s.y : s.at[1]; g.z = sitting ? s.z - 0.49 : 0; g.a = ang(s.a); g.sit = sitting ? 1 : 0; g.mode = sitting ? 'seat' : 'stand'; g.at = s; g.path = null; setClip(g, clipFor(g)); }
  function steer(g) {      // يقرر الخطوة الجاية لما الهدف يتغير
    const s = g.goal, wantSit = s.kind !== 'stand' && g.status !== 'waiting';
    if (g.mode === 'walk') { if (g.to !== s) startWalk(g); return; }
    if (g.mode === 'rise' || g.mode === 'settle') return;
    if (g.at === s) { if (g.mode === 'seat' && !wantSit) rise(g); else if (g.mode === 'stand' && wantSit) settle(g); else setClip(g, clipFor(g)); return; }
    if (g.wait > 0) return; if (g.mode === 'seat') rise(g); else startWalk(g);
  }
  function rise(g) { g.mode = 'rise'; g.t = 0; g.f = [g.x, g.y, g.z, g.a]; setClip(g, 'wait', SIT_TIME * 0.9); }
  function settle(g) { g.mode = 'settle'; g.t = 0; g.f = [g.x, g.y, g.z, g.a]; setClip(g, clipFor(g), SIT_TIME * 0.9); }
  function startWalk(g) { const s = g.goal, p = nav.path(g.x, g.y, s.at[0], s.at[1]); if (!p) { settleNow(g); return; } g.to = s; g.path = p; g.pi = 1; g.mode = 'walk'; g.stuck = 0; setClip(g, 'walk', 0.3); }

  let lookKey = '{}', looks = {};
  function update(state) {
    if (disposed) return; state = state || {}; lastState = state; looks = state.settings?.office || {};
    if (JSON.stringify(looks) !== lookKey) { lookKey = JSON.stringify(looks); for (const g of agents.values()) { g.label.el.remove(); freeRows.push(g.row); } agents.clear(); first = true; }
    const st = statuses(state), list = (state.agents || []).slice(0, MAX_AGENTS).sort((a, b) => (looks[a.id]?.desk || 9) - (looks[b.id]?.desk || 9)); overflow = Math.max(0, (state.agents || []).length - MAX_AGENTS); const ids = new Set(list.map((a) => a.id));
    for (const [id, g] of agents) if (!ids.has(id) || g.role !== list.find((a) => a.id === id).role) { g.label.el.remove(); freeRows.push(g.row); agents.delete(id); }
    for (const a of list) {
      let g = agents.get(a.id);
      if (!g) { const s = takeSlot(a); if (!s) { overflow++; continue; } let h = 7; for (const c of String(a.id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; const look = { ...dressing(a, s[0]) }, own = looks[a.id] || {}; if (own.face >= 0) look.face = own.face; if (own.robe) look.robe = own.robe; else if (String(a.id).startsWith('custom-')) look.robe = ['#26304e', '#4a2c2a', '#1f4d3a', '#3d2e5c', '#5a4a26', '#27505c', '#5c2746'][h % 7]; if (!(own.face >= 0) && String(a.id).startsWith('custom-')) look.face = h % 6; g = { id: a.id, role: a.role, slot: s[0], home: s[1], row: freeRows.pop(), look, robe: hex(look.robe), phase: (h % 997) / 997, status: 'idle', goal: s[1], at: s[1], mode: 'seat', clip: null, prev: null, mix: 1, time: 0, wait: 0, meeting: null, label: makeLabel(), isNew: true }; agents.set(a.id, g); }
      g.name = a.name; g.status = st.get(a.id);
    }
    review = [...agents.values()].some((g) => g.role === 'reviewer' && g.status === 'working') || (state.tasks || []).some((t) => t.status === 'review');
    const W = [...agents.values()].filter((g) => g.role === 'worker'); let k = 0;
    for (const g of W) if (!review || g.status === 'waiting') g.meeting = null;
    if (review) { const used = new Set(W.map((g) => g.meeting).filter(Boolean)), pool = [...meetSeats, ...meetExtra]; W.sort((a, b) => (a.slot < b.slot ? -1 : 1)); for (const g of W) { if (g.status === 'waiting' || g.meeting) continue; if (g.slot[0] === 'e' && S.meeting.includes(g.home)) { g.meeting = g.home; continue; } const m = pool.find((q) => !used.has(q)); if (m) { used.add(m); g.meeting = m; } } }
    for (const g of agents.values()) {
      const goal = goalOf(g); if (goal !== g.goal) { g.goal = goal; g.wait = 0.25 + 0.55 * k++ + 0.5 * g.phase; }
      if (g.isNew) { g.isNew = false; g.goal = goal; g.wait = 0; if (first) settleNow(g); else { g.x = 0.1 * (g.phase - 0.5); g.y = 9.3; g.z = 0; g.a = ang(-90); g.sit = 0; g.mode = 'stand'; g.at = null; setClip(g, 'wait'); } }
      steer(g);
    }
    if (agents.size) first = false; dirty = true; waitBtn.hidden = ![...agents.values()].some((g) => g.status === 'waiting'); fillPanel(); if (!running) render(0);
  }

  function step(g, dt) {
    g.time += dt; if (g.mix < 1) { g.mix = Math.min(1, g.mix + dt / g.fade); g.prevT += dt; } if (g.wait > 0) { g.wait -= dt; if (g.wait <= 0) steer(g); }
    if (g.mode === 'rise' || g.mode === 'settle') {
      g.t += dt / SIT_TIME; const s = g.mode === 'rise' ? g.at : g.goal, up = g.mode === 'rise', k = smooth(g.t); const tx = up ? s.at[0] : s.x, ty = up ? s.at[1] : s.y, tz = up ? 0 : s.z - 0.49, ta = ang(s.a); g.x = g.f[0] + (tx - g.f[0]) * k; g.y = g.f[1] + (ty - g.f[1]) * k; g.z = g.f[2] + (tz - g.f[2]) * k; g.a = g.f[3] + wrap(ta - g.f[3]) * smooth(g.t * 1.6); g.sit = up ? 1 - k : k;
      if (g.t >= 1) { g.mode = up ? 'stand' : 'seat'; g.at = s; steer(g); }
    } else if (g.mode === 'walk') {
      let go = true; g.stuck -= dt;      // تفادي بسيط: اللي قدامه حد قريب يستنى شوية
      if (g.stuck <= 0) for (const o of agents.values()) { if (o === g || o.mode !== 'walk') continue; const dx = o.x - g.x, dy = o.y - g.y, d = Math.hypot(dx, dy); if (d < 0.62 && (dx * Math.sin(g.a) - dy * Math.cos(g.a)) / (d || 1) > 0.45 && o.row > g.row) { go = false; break; } }
      if (!go) { g.held = (g.held || 0) + dt; if (g.held > 1.4) { g.held = 0; g.stuck = 1.6; } if (g.clip === 'walk') setClip(g, 'wait', 0.25); return; } if (g.clip !== 'walk') setClip(g, 'walk', 0.25); g.held = 0;
      let L = WALK_SPEED * dt; g.time += (L / STRIDE) * clips.walk.dur - dt;
      while (L > 0 && g.pi < g.path.length) { const q = g.path[g.pi], dx = q[0] - g.x, dy = q[1] - g.y, d = Math.hypot(dx, dy); if (d <= L) { g.x = q[0]; g.y = q[1]; L -= d; g.pi++; } else { g.x += (dx / d) * L; g.y += (dy / d) * L; L = 0; } if (d > 1e-4) g.want = Math.atan2(dy, dx) + Math.PI / 2; }
      g.a += wrap(g.want - g.a) * (1 - Math.exp(-9 * dt));
      if (g.pi >= g.path.length) { g.mode = 'stand'; g.at = g.to; steer(g); }
    }
    if (g.mode === 'stand' && g.at && g.wait <= 0) g.a += wrap(ang(g.at.a) - g.a) * (1 - Math.exp(-5 * dt));
  }
  function sampleInto(c, t, w, o, add) { const n = c.n - 1, f = (((t % c.dur) + c.dur) % c.dur) / c.dur * n, i = Math.min(n - 1, Math.floor(f)), k = f - i, D = c.data, A = i * nb * 12, B = A + nb * 12, N = nb * 12, wa = (1 - k) * w, wb = k * w; if (add) for (let j = 0; j < N; j++) data[o + j] += D[A + j] * wa + D[B + j] * wb; else for (let j = 0; j < N; j++) data[o + j] = D[A + j] * wa + D[B + j] * wb; }
  const pr = info.probe;
  function pose(g) {
    const o = g.row * COLS * 4; if (g.mix < 1 && g.prev) { const w = smooth(g.mix); sampleInto(clips[g.prev], g.prevT, 1 - w, o, false); sampleInto(clips[g.clip], g.time, w, o, true); } else sampleInto(clips[g.clip], g.time, 1, o, false);
    let e = o + nb * 12; data[e] = g.x; data[e + 1] = g.y; data[e + 2] = g.z; data[e + 3] = g.a; data[e + 4] = g.robe[0]; data[e + 5] = g.robe[1]; data[e + 6] = g.robe[2]; data[e + 7] = g.sit; data[e + 8] = (g.clip === 'lounge' || g.clip === 'standread') && g.mix > 0.6 ? 1 : 0; data[e + 9] = g.clip === 'write' && g.mix > 0.6 ? 1 : 0; data[e + 10] = g.look.tone;
    const fx = clamp((g.x - pr.x) / pr.s, 0, pr.nx - 1.001), fy = clamp((g.y - pr.y) / pr.s, 0, pr.ny - 1.001), i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, V = pr.v, at = (a, b) => (b * pr.nx + a) * 18, q0 = at(i, j), q1 = at(i + 1, j), q2 = at(i, j + 1), q3 = at(i + 1, j + 1); e += 12;
    for (let d = 0; d < 6; d++) for (let c = 0; c < 3; c++) { const n = d * 3 + c; data[e + d * 4 + c] = 0.05 + (V[q0 + n] * (1 - u) + V[q1 + n] * u) * (1 - v) + (V[q2 + n] * (1 - u) + V[q3 + n] * u) * v; }
    const h = o + head * 12, hx = data[h + 3], hy = data[h + 7], hz = data[h + 11], hr = 1.60, cx = data[h + 2] * hr + hx, cy = data[h + 6] * hr + hy, cz = data[h + 10] * hr + hz, c = Math.cos(g.a), s = Math.sin(g.a); g.hx = g.x + c * cx - s * cy; g.hy = g.y + s * cx + c * cy; g.hz = g.z + cz;
  }

  /* ---- الكاميرا */
  const camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.6, 90), controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = 1.42; controls.screenSpacePanning = false; controls.zoomSpeed = 0.8; controls.rotateSpeed = 0.55;
  const V3 = (x, y, z) => new THREE.Vector3(x, z, -y); let W = 1, H = 1, room = null, viewF = info.cams.overview[5], tween = null, near = 6;
  function preset(n) {
    const c = info.cams[n], r = ROOMS[n]; if (c) { const [x, y, z, yaw, pit, f] = c, k = Math.cos(pit), d = [Math.sin(yaw) * k, Math.cos(yaw) * k, -Math.sin(pit)], t = (z - (r ? 0.7 : 0.4)) / -d[2]; return { pos: V3(x, y, z), tgt: V3(x + d[0] * t, y + d[1] * t, z + d[2] * t), f, near: r ? r.near : 5 }; }
    return { pos: V3(...r.pos), tgt: V3(...r.look), f: r.f, near: r.near };
  }
  function cutWalls() {      // في منظر الأوضة: أي حاجة بين الكاميرا والأوضة بتتشال
    const u = cut.value; u.set(-99, -99, 99, 99); if (room && !tween) { const r = ROOMS[room].rect, p = camera.position, y = -p.z, e = 0.02, high = p.y > 0.5; if (high) { if (p.x < r[0]) u.x = r[0] + e; if (p.x > r[2]) u.z = r[2] - e; if (y < r[1]) u.y = (ROOMS[room].cut || r[1]) + e; if (y > r[3]) u.w = r[3] - e; } }
    const on = u.x > -99 || u.y > -99 || u.z < 99 || u.w < 99; for (const [m, a, b] of swaps) m.material = on ? b : a;
  }
  function applyProj() { const a = W / H, v = 281.25 / viewF, h = 500 / viewF; camera.fov = 2 * Math.atan(Math.max(v, h / a)) * 180 / Math.PI; camera.aspect = a; camera.near = near; camera.updateProjectionMatrix(); }
  function go(n, instant) {
    if (!ROOMS[n] && !info.cams[n]) return; leave(); room = ROOMS[n] ? n : null; back.hidden = !room; root.dataset.room = room || ''; const p = preset(n), quick = instant || matchMedia('(prefers-reduced-motion: reduce)').matches;
    controls.minDistance = room ? 1.6 : 5; controls.maxDistance = room ? 9 : 27; controls.enabled = false; tween = { t: quick ? 1 : 0, p0: camera.position.clone(), t0: controls.target.clone(), f0: viewF, n0: near, p }; if (quick) moveCam(0); dirty = true;
  }
  function moveCam(dt) { if (!tween) return; tween.t = Math.min(1, tween.t + dt / 1.25); const k = smooth(tween.t), p = tween.p; camera.position.lerpVectors(tween.p0, p.pos, k); controls.target.lerpVectors(tween.t0, p.tgt, k); viewF = tween.f0 + (p.f - tween.f0) * k; near = tween.t >= 1 ? p.near : Math.min(tween.n0, p.near); camera.lookAt(controls.target); applyProj(); if (tween.t >= 1) { tween = null; controls.enabled = true; controls.update(); } }
  const onChange = () => { if (tween) return; const t = controls.target, b = room ? ROOMS[room].rect : [-7.3, 0, 7.3, 10.1]; t.x = clamp(t.x, b[0], b[2]); t.z = clamp(t.z, -b[3], -b[1]); t.y = clamp(t.y, 0, 1.6); }; controls.addEventListener('change', onChange);
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null;
  function roomAt(ev) { const r = canvas.getBoundingClientRect(); ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2); ray.setFromCamera(ndc, camera); const o = ray.ray.origin, d = ray.ray.direction; if (d.y >= 0) return null; for (const h of [0.75, 0]) { const t = (h - o.y) / d.y, x = o.x + d.x * t, y = -(o.z + d.z * t); for (const [n, q] of Object.entries(ROOMS)) if (x > q.rect[0] && x < q.rect[2] && y > q.rect[1] && y < q.rect[3]) return n; } return null; }
  const ac = new AbortController(), sig = { signal: ac.signal };
  canvas.addEventListener('pointerdown', (e) => { down = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY, performance.now()] : null; }, sig);
  canvas.addEventListener('pointerup', (e) => { if (!down || tween || walk) return; const m = Math.hypot(e.clientX - down[0], e.clientY - down[1]), t = performance.now() - down[2]; down = null; if (m > 6 || t > 600) return; const n = roomAt(e); if (n && n !== room) go(n); }, sig);
  canvas.addEventListener('pointermove', (e) => { if (walk) { if (e.buttons) { walk.p = clamp(walk.p + e.movementY * 0.004, -1, 0.8); if (walk.eye) walk.turn = clamp(walk.turn + e.movementX * 0.004, -1.6, 1.6); else walk.h += e.movementX * 0.004; } return; } if (e.buttons || tween) return; const n = roomAt(e); canvas.classList.toggle('wk-can', !!n && n !== room); }, sig);
  back.addEventListener('click', () => go('overview'), sig); root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && room && !walk) go('overview'); }, sig); root.tabIndex = -1;
  root.addEventListener('wokala:view', (e) => go(e.detail.view, e.detail.instant), sig);

  /* ---- المشي بمنظورك وبعين العامل */
  let walk = null, picked = null; const held = new Set(), KEYS = { KeyW: [1, 0], ArrowUp: [1, 0], KeyS: [-1, 0], ArrowDown: [-1, 0], KeyA: [0, 1], KeyD: [0, -1], ArrowLeft: [0, 0, 1], ArrowRight: [0, 0, -1] };
  function enter(w) { walk = w; room = null; tween = null; controls.enabled = false; back.hidden = false; root.dataset.room = ''; root.classList.add('wk-walking'); viewF = 420; near = 0.08; applyProj(); walkBtn.textContent = 'اخرج من المشي'; held.clear(); root.focus({ preventScroll: true }); dirty = true; if (!running) render(0); }
  function leave() { if (!walk) return; const w = walk; walk = null; held.clear(); root.classList.remove('wk-walking'); walkBtn.textContent = 'امشي جوه المكتب'; controls.target.copy(V3(w.x + Math.cos(w.h) * 2, w.y + Math.sin(w.h) * 2, 1)); }
  function startWalk1() { const k = nav.nearest(0.2, 2.6); const x = nav.x + ((k % nav.nx) + 0.5) * nav.s, y = nav.y + (((k / nav.nx) | 0) + 0.5) * nav.s; closePanel(); enter({ x, y, h: Math.PI / 2, p: -0.06, eye: null }); }
  function moveWalk(dt) {
    const w = walk, g = w.eye && agents.get(w.eye);
    if (g) { const h = g.a - Math.PI / 2; w.h = h + w.turn; w.x = g.x + Math.cos(h) * 0.16; w.y = g.y + Math.sin(h) * 0.16; w.z = g.hz + 0.02; }
    else {
      if (w.eye) w.eye = null; let f = 0, s = 0, t = 0; for (const c of held) { const k = KEYS[c]; f += k[0]; s += k[1]; t += k[2] || 0; }
      w.h += t * 1.9 * dt; const n = Math.hypot(f, s) || 1, v = 1.8 * dt / n, dx = (Math.cos(w.h) * f - Math.sin(w.h) * s) * v, dy = (Math.sin(w.h) * f + Math.cos(w.h) * s) * v;
      if (nav.free(w.x + dx, w.y)) w.x += dx; if (nav.free(w.x, w.y + dy)) w.y += dy; w.z = 1.55;
    }
    camera.position.copy(V3(w.x, w.y, w.z)); camera.lookAt(V3(w.x + Math.cos(w.h) * Math.cos(w.p), w.y + Math.sin(w.h) * Math.cos(w.p), w.z + Math.sin(w.p)));
  }
  window.addEventListener('keydown', (e) => { if (!walk || !running || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return; if (e.code === 'Escape') go('overview'); else if (KEYS[e.code] && !e.ctrlKey && !e.altKey) { held.add(e.code); e.preventDefault(); } }, sig);
  window.addEventListener('keyup', (e) => held.delete(e.code), sig); window.addEventListener('blur', () => held.clear(), sig);
  function goWaiting() {
    const g = [...agents.values()].find((q) => q.status === 'waiting'); if (!g) return;
    const n = Object.keys(ROOMS).find((k) => { const r = ROOMS[k].rect; return g.x >= r[0] && g.x <= r[2] && g.y >= r[1] && g.y <= r[3]; });
    if (walk) go('overview'); if (n) go(n); openPanel(g.id);
  }
  function summon(g) {
    if (g.summoned) { g.summoned = null; }
    else {
      // لو إنت ماشي جوه المكتب بيجيلك، غير كده بيقف قدام أوضة المدير.
      const tx = walk && !walk.eye ? walk.x + Math.cos(walk.h) * 1.1 : 0.3, ty = walk && !walk.eye ? walk.y + Math.sin(walk.h) * 1.1 : 5.0, k = nav.nearest(tx, ty), x = nav.x + ((k % nav.nx) + 0.5) * nav.s, y = nav.y + (((k / nav.nx) | 0) + 0.5) * nav.s;
      g.summoned = { x, y, z: 0, at: [x, y], kind: 'stand', a: walk && !walk.eye ? Math.atan2(walk.y - y, walk.x - x) * 180 / Math.PI : -90 };
    }
    g.goal = goalOf(g); g.wait = 0; steer(g); fillPanel(); dirty = true; if (!running) render(0);
  }
  const reportOf = (g) => [...(lastState.steps || [])].reverse().find((s) => s.agent_id === g.id && s.output)?.output;
  function fillPanel() {
    const g = picked && agents.get(picked); if (!g) { panel.hidden = true; return; }
    const T = { ...FALLBACK, ...(typeof labels === 'function' ? labels() : labels || {}) }, typed = panel.querySelector('input'), keepText = typed?.value ?? '', focus = document.activeElement === typed;
    const head = document.createElement('b'); head.textContent = `${g.name} - ${T[TXT[g.status]] ?? ''}`;
    const rep = document.createElement('p'); rep.className = 'wk-report'; rep.textContent = reportOf(g)?.slice(0, 1200) ?? 'لسه ماسلّمش حاجة.';
    const row = document.createElement('div'); row.className = 'wk-row';
    row.append(btn('بعينه', () => { enter({ x: g.x, y: g.y, z: 1.5, h: 0, p: -0.12, turn: 0, eye: g.id }); }), btn(g.summoned ? 'رجّعه مكانه' : 'هاته عندك', () => summon(g)));
    if (g.status === 'waiting' && onApprovals) row.append(btn('شوف طلبه', () => onApprovals(), 'hot'));
    row.append(btn('اقفل', () => closePanel()));
    const form = document.createElement('form'); form.className = 'wk-row';
    const input = document.createElement('input'); input.placeholder = 'كلّمه وهو واقف...'; input.value = keepText; input.maxLength = 2000;
    const send = document.createElement('button'); send.type = 'submit'; send.className = 'wk-btn'; send.textContent = 'ابعت';
    form.append(input, send); form.addEventListener('submit', (e) => { e.preventDefault(); if (input.value.trim() && onTalk) { onTalk(g.id, input.value.trim()); input.value = ''; } });
    const said = document.createElement('p'); said.className = 'wk-report'; const last = lastState.persona === `a-${g.id}` ? (lastState.chat || []).at(-1) : null; said.hidden = !last; if (last) said.textContent = (last.role === 'me' ? 'إنت: ' : `${g.name}: `) + last.text.slice(0, 1200);
    panel.replaceChildren(head, rep, row, said, ...(onTalk ? [form] : [])); panel.hidden = false; if (focus) input.focus();
  }
  function openPanel(id) { picked = id; fillPanel(); }
  function closePanel() { picked = null; panel.hidden = true; }
  layer.addEventListener('click', (e) => { const el = e.target.closest('.wk-label'); if (!el) return; const g = [...agents.values()].find((q) => q.label.el === el); if (g) openPanel(g.id); }, sig);

  /* ---- الأسماء */
  const TXT = { idle: 'idle', working: 'working', waiting: 'waiting_owner', failed: 'failed' }, v = new THREE.Vector3();
  function drawLabels() {
    let T; try { T = { ...FALLBACK, ...(typeof labels === 'function' ? labels() : labels || {}) }; } catch { T = FALLBACK; } const dense = agents.size > 10; layer.classList.toggle('wk-dense', dense && !room); const vis = [];
    for (const g of agents.values()) {
      const L = g.label, tx = String(T[TXT[g.status]] ?? ''); if (L.name !== g.name || L.text !== tx || L.st !== g.status || L.dense !== (dense && !room)) { L.name = g.name; L.text = tx; L.st = g.status; L.dense = dense && !room; L.n.textContent = g.name ?? ''; L.s.textContent = tx; L.el.dataset.status = g.status; L.w = 0; }
      v.set(g.hx, g.hz + 0.34, -g.hy).project(camera); let on = walk?.eye !== g.id && v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.08; if (on && room) { const r = ROOMS[room].rect; on = g.x > r[0] - 0.15 && g.x < r[2] + 0.15 && g.y > r[1] - 0.15 && g.y < r[3] + 0.15; }
      if (on !== L.on) { L.on = on; L.el.classList.toggle('wk-off', !on); L.w = 0; } if (!on) continue; L.x = (v.x * 0.5 + 0.5) * W; L.y = (0.5 - v.y * 0.5) * H - (room ? 6 : 12); vis.push(L);
    }
    for (const L of vis) if (!L.w) { L.w = L.el.offsetWidth; L.h = L.el.offsetHeight; }
    vis.sort((a, b) => b.y - a.y); const done = []; for (const L of vis) { let y = L.y; for (let k = 0; k < 6; k++) { const c = done.find((o) => Math.abs(o.x - L.x) < (o.w + L.w) / 2 + 2 && y > o.py - o.h - 1 && y - L.h < o.py + 1); if (!c) break; y = c.py - c.h - 2; } L.py = Math.max(L.h + 2, y); done.push(L); const x = clamp(L.x, L.w / 2 + 2, W - L.w / 2 - 2); L.el.style.transform = `translate(${(x - L.w / 2).toFixed(1)}px,${(L.py - L.h).toFixed(1)}px)`; }
  }

  /* ---- الحلقة */
  let running = false, wanted = false, disposed = false, raf = 0, last = 0, dirty = true, inView = true, ratio = 1, slow = 0, fast = 0, fps = 0, lost = false; const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 1.15);
  function resize() { const w = Math.max(1, root.clientWidth), h = Math.max(1, root.clientHeight); if (w === W && h === H && !dirty) return; W = w; H = h; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1) * ratio); renderer.setSize(W, H, false); applyProj(); }
  function render(dt) {
    if (disposed || lost) return; for (const g of agents.values()) { if (dt) step(g, dt); pose(g); } if (walk) moveWalk(dt); else if (tween) moveCam(dt); else controls.update(dt); camera.updateMatrixWorld(); cutWalls(); pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
    const vis = []; for (const g of agents.values()) { sph.center.set(g.x, 0.9, -g.y); if (walk?.eye === g.id) continue; if (frustum.intersectsSphere(sph) && g.x > cut.value.x - 0.2 && g.x < cut.value.z + 0.2 && g.y > cut.value.y - 0.2 && g.y < cut.value.w + 0.2) { g.d = camera.position.distanceTo(sph.center); vis.push(g); } } vis.sort((a, b) => a.d - b.d); let tri = staticTris + vis.length * 2; for (const g of vis) tri += crowd[g.look.face][1].tris; for (const f of crowd) for (const l of f) l.n = 0; let b = 0;
    for (const g of vis) { const f = crowd[g.look.face], up = f[0].tris - f[1].tris; let l = 1; if (tri + up <= TRI_BUDGET) { l = 0; tri += up; } f[l].row.array[f[l].n++] = g.row; blobRow.array[b++] = g.row; }
    for (const f of crowd) for (const l of f) { l.mesh.visible = l.n > 0; l.mesh.geometry.instanceCount = l.n; if (l.n) l.row.needsUpdate = true; } blob.visible = b > 0; blobG.instanceCount = b; blobRow.needsUpdate = true; dataTex.needsUpdate = true; renderer.render(scene, camera); drawLabels(); dirty = false;
  }
  function frame(now) {
    raf = requestAnimationFrame(frame); const raw = (now - last) / 1000; if (raw < 0.0145) return; last = now; const dt = Math.min(0.1, raw); fps = fps ? fps * 0.95 + (1 / Math.max(raw, 1e-3)) * 0.05 : 1 / Math.max(raw, 1e-3);
    if (raw < 0.5) { if (raw > 1 / 31) { slow += raw; fast = 0; } else { fast += raw; slow = Math.max(0, slow - raw * 2); } if (slow > 1.5 && ratio > 0.6) { ratio = Math.max(0.6, ratio - 0.1); slow = 0; dirty = true; resize(); } else if (fast > 25 && ratio < 1) { ratio = Math.min(1, ratio + 0.1); fast = 0; dirty = true; resize(); } }
    render(dt);
  }
  function sync() { const on = wanted && !disposed && !lost && inView && !document.hidden; if (on === running) return; running = on; if (on) { last = performance.now(); fps = 0; raf = requestAnimationFrame(frame); } else cancelAnimationFrame(raf); }
  document.addEventListener('visibilitychange', sync, sig); const io = new IntersectionObserver((e) => { inView = e[e.length - 1].isIntersecting; sync(); }); io.observe(root); const ro = new ResizeObserver(() => { resize(); dirty = true; if (!running) render(0); }); ro.observe(root);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; sync(); }, sig); canvas.addEventListener('webglcontextrestored', () => { lost = false; dirty = true; sync(); }, sig);

  const o0 = preset('overview'); camera.position.copy(o0.pos); controls.target.copy(o0.tgt); near = o0.near; go('overview', true); W = 1366; H = 768; renderer.setSize(W, H, false); applyProj();
  for (const [m, , c] of swaps) m.material = c; await renderer.compileAsync(scene, camera); for (const [m, a] of swaps) m.material = a; await renderer.compileAsync(scene, camera); for (const f of crowd) for (const l of f) l.mesh.visible = false; render(0);
  for (const g of [office.scene, people.scene]) g.clear();

  /* ---- الأرقام */
  const roomOf = (g) => { for (const [n, r] of Object.entries(ROOMS)) if (g.x >= r.rect[0] && g.x <= r.rect[2] && g.y >= r.rect[1] && g.y <= r.rect[3]) return n; return 'corridor'; };
  const read = { fps: () => Math.round(fps), drawCalls: () => renderer.info.render.calls, triangles: () => renderer.info.render.triangles, geometries: () => renderer.info.memory.geometries, textures: () => renderer.info.memory.textures, pixelRatio: () => +(renderer.getPixelRatio()).toFixed(2), running: () => running, walking: () => walk && { x: +walk.x.toFixed(2), y: +walk.y.toFixed(2), eye: walk.eye }, room: () => room, review: () => review, agents: () => agents.size, hiddenAgents: () => overflow, people: () => [...agents.values()].map((g) => ({ id: g.id, role: g.role, status: g.status, mode: g.mode, clip: g.clip, slot: g.slot, x: +g.x.toFixed(3), y: +g.y.toFixed(3), room: roomOf(g) })) };
  const stats = () => Object.fromEntries(Object.entries(read).map(([k, f]) => [k, f()])); for (const [k, f] of Object.entries(read)) Object.defineProperty(stats, k, { get: f, enumerable: true });

  function dispose() {
    if (disposed) return; wanted = false; sync(); disposed = true; ac.abort(); io.disconnect(); ro.disconnect(); controls.removeEventListener('change', onChange); controls.dispose(); for (const g of agents.values()) g.label.el.remove(); agents.clear();
    for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); for (const t of texs) { t.dispose(); t.image?.close?.(); } scene.clear(); renderer.renderLists.dispose(); renderer.dispose(); renderer.forceContextLoss(); link.remove(); root.remove(); canvas.width = canvas.height = 1;
  }
  return { root, update, start() { if (disposed) return; wanted = true; resize(); sync(); }, stop() { wanted = false; sync(); }, dispose, stats };
}

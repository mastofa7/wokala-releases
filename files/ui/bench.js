// المرحلة سبعة: 10 شخصيات بسيطة بهيكل عظمي متحرك، وقياس حقيقي للسرعة على الجهاز.
import * as THREE from '/vendor/three.module.js';
import { BUDGET } from './budget.js';

// ?office=1 بيقيس المكتب الحقيقي بعشر شخصيات.
if (new URLSearchParams(location.search).has('office')) {
  const { createOffice } = await import('./office.js');
  const { TEXT } = await import('./i18n.js');
  const office = await createOffice({ labels: () => TEXT.ar });
  document.getElementById('stage').append(office.root);
  Object.assign(document.getElementById('stage').style, { width: '100vw', height: '100vh' });
  const agents = Array.from({ length: 10 }, (_, i) => ({ id: `a${i}`, name: `وكيل ${i + 1}`, role: i === 0 ? 'manager' : i === 1 ? 'reviewer' : 'worker' }));
  office.start();
  office.update({ agents, tasks: [], steps: [], approvals: [] });
  await new Promise((r) => setTimeout(r, 20_000));
  const result = { characters: 10, scene: 'office', width: innerWidth, height: innerHeight, ...office.stats() };
  document.getElementById('out').textContent = JSON.stringify(result);
  await fetch('/api/bench.save', { method: 'POST', headers: { 'x-ui-token': new URLSearchParams(location.hash.slice(1)).get('t') }, body: JSON.stringify(result) });
  await new Promise(() => {});
}

const params = new URLSearchParams(location.search);
const count = Number(params.get('n') || BUDGET.maxCharacters);
const seconds = Number(params.get('s') || 30);
const token = new URLSearchParams(location.hash.slice(1)).get('t');
const out = document.getElementById('out');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
renderer.setPixelRatio(Math.min(devicePixelRatio, BUDGET.maxPixelRatio));
renderer.setSize(innerWidth, innerHeight);
document.getElementById('stage').append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x20242a);
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 100);
camera.position.set(0, 6, 11);
camera.lookAt(0, 0.8, 0);
scene.add(new THREE.HemisphereLight(0xfff2dd, 0x404048, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(4, 8, 5);
scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 14), new THREE.MeshLambertMaterial({ color: 0x8a6d4b }));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

// جسم بعظمتين وحوالي 8 آلاف مثلث: قريب من تكلفة الشخصية الحقيقية.
function character(i) {
  const geo = new THREE.CylinderGeometry(0.25, 0.45, 1.8, 64, 64);
  const y = geo.attributes.position;
  const index = []; const weight = [];
  for (let v = 0; v < y.count; v++) {
    const w = THREE.MathUtils.clamp((y.getY(v) + 0.3) / 0.9, 0, 1);
    index.push(0, 1, 0, 0);
    weight.push(1 - w, w, 0, 0);
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
  const low = new THREE.Bone(); low.position.y = -0.9;
  const high = new THREE.Bone(); high.position.y = 0.9;
  low.add(high);
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshLambertMaterial({ color: new THREE.Color().setHSL(i / 10, 0.35, 0.45) }));
  mesh.add(low);
  mesh.bind(new THREE.Skeleton([low, high]));
  mesh.position.set((i % 5) * 2 - 4, 0.9, Math.floor(i / 5) * 2.4 - 1.2);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 16), new THREE.MeshLambertMaterial({ color: 0xc99b77 }));
  head.position.y = 1.12;
  high.add(head);
  scene.add(mesh);
  return high;
}
const bones = Array.from({ length: count }, (_, i) => character(i));

const gl = renderer.getContext();
const info = gl.getExtension('WEBGL_debug_renderer_info');
const gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'غير معروف';

const frames = [];
let start = 0; let last = 0;
function loop(t) {
  start ||= t;
  if (last && t - start > 2000) frames.push(t - last); // أول ثانيتين تسخين
  last = t;
  bones.forEach((b, i) => { b.rotation.z = Math.sin(t / 600 + i) * 0.18; });
  renderer.render(scene, camera);
  if (t - start < (seconds + 2) * 1000) return requestAnimationFrame(loop);
  report();
}

async function report() {
  const sorted = [...frames].sort((a, b) => a - b);
  const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
  const result = {
    characters: count, seconds, gpu, width: innerWidth, height: innerHeight,
    fps: +(1000 / avg).toFixed(1),
    p95Ms: +sorted[Math.floor(sorted.length * 0.95)].toFixed(1),
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    heapMb: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
  };
  result.pass = result.fps >= BUDGET.targetFps && result.drawCalls <= BUDGET.maxDrawCalls && result.triangles <= BUDGET.maxTriangles;
  out.textContent = JSON.stringify(result, null, 1);
  await fetch('/api/bench.save', { method: 'POST', headers: { 'x-ui-token': token }, body: JSON.stringify(result) });
}
requestAnimationFrame(loop);

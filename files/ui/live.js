// الحاجات اللحظية في المتصفح: الميكروفون (تنقية وتغيير صوت وتسجيل)، والمحادثة الصوتية، وعارض المجسمات.
import { h } from './dom.js';

export const VOICES = [['clean', 1, 0], ['deep', 0.75, 0], ['high', 1.4, 0], ['robot', 1, 1]];
let session = null;

export async function startMic({ voice = 'clean', listen = false, output = '' }, onStop) {
  stopMic();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true } });
  const ctx = new AudioContext();
  await ctx.audioWorklet.addModule('/pitch-worklet.js');
  const [, ratio, robot] = VOICES.find((v) => v[0] === voice) ?? VOICES[0];
  const source = ctx.createMediaStreamSource(stream);
  const cut = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 90 });
  // بوابة ضوضاء بسيطة: أي صوت واطي جدًا بيتكتم.
  const meter = new AnalyserNode(ctx, { fftSize: 1024 });
  const gate = new GainNode(ctx);
  const pitch = new AudioWorkletNode(ctx, 'wokala-pitch', { parameterData: { ratio, robot } });
  const comp = new DynamicsCompressorNode(ctx, { threshold: -20, ratio: 4 });
  const dest = ctx.createMediaStreamDestination();
  source.connect(cut); cut.connect(meter); cut.connect(gate); gate.connect(pitch); pitch.connect(comp); comp.connect(dest);
  const samples = new Float32Array(meter.fftSize);
  const timer = setInterval(() => {
    meter.getFloatTimeDomainData(samples);
    const level = Math.sqrt(samples.reduce((a, v) => a + v * v, 0) / samples.length);
    gate.gain.setTargetAtTime(level > 0.012 ? 1 : 0.05, ctx.currentTime, 0.03);
  }, 30);
  let player = null;
  if (listen || output) {
    player = new Audio(); player.srcObject = dest.stream;
    if (output && player.setSinkId) await player.setSinkId(output);
    await player.play();
  }
  const chunks = [];
  const recorder = new MediaRecorder(dest.stream);
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.onstop = () => onStop?.(new Blob(chunks, { type: recorder.mimeType }));
  recorder.start();
  session = { stream, ctx, recorder, timer, player };
}

export function stopMic() {
  if (!session) return;
  const { stream, ctx, recorder, timer, player } = session;
  session = null;
  clearInterval(timer);
  if (recorder.state !== 'inactive') recorder.stop();
  player?.pause();
  stream.getTracks().forEach((x) => x.stop());
  setTimeout(() => ctx.close(), 300);
}
export const micOn = () => !!session;

export async function outputs() {
  return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput' && d.deviceId).map((d) => [d.deviceId, d.label || d.deviceId.slice(0, 8)]);
}

// STL ثنائي من المشهد (للطباعة)، و OBJ بالألوان.
export async function shapeViewer(spec) {
  const THREE = await import('/vendor/three.module.js');
  const { OrbitControls } = await import('/vendor/addons/controls/OrbitControls.js');
  const make = (p) => {
    const [x, y, z] = p.size;
    const g = p.kind === 'sphere' ? new THREE.SphereGeometry(0.5, 24, 16) : p.kind === 'cylinder' ? new THREE.CylinderGeometry(0.5, 0.5, 1, 24)
      : p.kind === 'cone' ? new THREE.ConeGeometry(0.5, 1, 24) : new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: p.color }));
    mesh.scale.set(x, y, z); mesh.position.set(...p.at); mesh.rotation.set(...p.turn.map((d) => (d * Math.PI) / 180));
    return mesh;
  };
  const scene = new THREE.Scene();
  const group = new THREE.Group(); group.add(...spec.parts.map(make)); scene.add(group);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x404050, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(3, 5, 4); scene.add(sun);
  const box = new THREE.Box3().setFromObject(group);
  const center = box.getCenter(new THREE.Vector3()); const radius = box.getSize(new THREE.Vector3()).length() || 1;
  const camera = new THREE.PerspectiveCamera(45, 4 / 3, radius / 100, radius * 20);
  camera.position.copy(center).add(new THREE.Vector3(1, 0.7, 1).normalize().multiplyScalar(radius * 1.4));
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(560, 420);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(center); controls.update();
  const paint = () => renderer.render(scene, camera);
  controls.addEventListener('change', paint);
  paint();

  const triangles = () => {
    const list = [];
    group.updateMatrixWorld(true);
    for (const mesh of group.children) {
      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i += 3) list.push({ color: mesh.material.color, v: [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, i + k).applyMatrix4(mesh.matrixWorld)) });
    }
    return list;
  };
  const stl = () => {
    const tris = triangles();
    const data = new DataView(new ArrayBuffer(84 + tris.length * 50));
    data.setUint32(80, tris.length, true);
    tris.forEach((t, n) => t.v.forEach((v, k) => [v.x, v.y, v.z].forEach((c, j) => data.setFloat32(84 + n * 50 + 12 + k * 12 + j * 4, c, true))));
    return new Blob([data.buffer]);
  };
  const obj = () => {
    let out = ''; let i = 1;
    for (const t of triangles()) {
      for (const v of t.v) out += `v ${v.x} ${v.y} ${v.z} ${t.color.r.toFixed(3)} ${t.color.g.toFixed(3)} ${t.color.b.toFixed(3)}\n`;
      out += `f ${i} ${i + 1} ${i + 2}\n`; i += 3;
    }
    return new Blob([out]);
  };
  return { element: h('div', { class: 'viewer' }, renderer.domElement), stl, obj, dispose: () => { controls.dispose(); renderer.dispose(); renderer.forceContextLoss(); } };
}

// تتبّع الوش والجسم من الكاميرا أو من فيديو: شخصية مرسومة بتقلّدك، وتسجيل فيديو، وتصدير الحركة. كله على جهازك.
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];

export function drawAvatar(g, w, h_, face, pose) {
  g.fillStyle = '#17202b'; g.fillRect(0, 0, w, h_);
  g.lineCap = 'round';
  if (pose) {
    g.strokeStyle = '#4f9d8f'; g.lineWidth = 14;
    for (const [a, b] of BONES) {
      if ((pose[a].visibility ?? 1) < 0.4 || (pose[b].visibility ?? 1) < 0.4) continue;
      g.beginPath(); g.moveTo((1 - pose[a].x) * w, pose[a].y * h_); g.lineTo((1 - pose[b].x) * w, pose[b].y * h_); g.stroke();
    }
  }
  if (!face && !pose) return;
  // الراس: مكانه من الأنف، وتعبيراته من قيم الوش.
  const nose = face?.points?.[1] ?? pose[0];
  const x = (1 - nose.x) * w; const y = nose.y * h_;
  const left = face?.points?.[234]; const right = face?.points?.[454];
  const r = left && right ? Math.max(Math.hypot((left.x - right.x) * w, (left.y - right.y) * h_) * 0.65, 30) : w / 9;
  const tilt = left && right ? Math.atan2((left.y - right.y) * h_, (right.x - left.x) * w) : 0;
  const s = face?.shapes ?? {};
  g.save(); g.translate(x, y); g.rotate(tilt);
  g.fillStyle = '#e8c39e'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
  g.fillStyle = '#4a3527'; g.beginPath(); g.arc(0, -r * 0.25, r * 1.02, Math.PI, 0); g.fill();
  for (const [dx, blink] of [[-0.38, s.eyeBlinkRight ?? 0], [0.38, s.eyeBlinkLeft ?? 0]]) {
    g.fillStyle = '#222'; g.beginPath(); g.ellipse(dx * r, -r * 0.05, r * 0.11, r * 0.11 * Math.max(1 - blink * 1.6, 0.08), 0, 0, 7); g.fill();
    g.strokeStyle = '#4a3527'; g.lineWidth = r * 0.07;
    const brow = -r * (0.28 + (s.browInnerUp ?? 0) * 0.18);
    g.beginPath(); g.moveTo(dx * r - r * 0.17, brow); g.lineTo(dx * r + r * 0.17, brow); g.stroke();
  }
  const open = s.jawOpen ?? 0; const smile = ((s.mouthSmileLeft ?? 0) + (s.mouthSmileRight ?? 0)) / 2;
  g.strokeStyle = '#8c2f2f'; g.fillStyle = '#6d1f22'; g.lineWidth = r * 0.07;
  g.beginPath();
  g.moveTo(-r * 0.3, r * 0.42 - smile * r * 0.12);
  g.quadraticCurveTo(0, r * 0.42 + smile * r * 0.22, r * 0.3, r * 0.42 - smile * r * 0.12);
  if (open > 0.05) { g.quadraticCurveTo(0, r * 0.42 + open * r * 0.55, -r * 0.3, r * 0.42 - smile * r * 0.12); g.fill(); }
  g.stroke();
  g.restore();
}

export async function createLandmarkers(mode = 'VIDEO') {
  const vision = await import('/vendor/vision/bundle.mjs');
  const files = { wasmLoaderPath: '/vendor/vision/wasm/vision_wasm_internal.js', wasmBinaryPath: '/vendor/vision/wasm/vision_wasm_internal.wasm' };
  const face = await vision.FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: '/vendor/vision/face.task' }, runningMode: mode, outputFaceBlendshapes: true, numFaces: 1 });
  const pose = await vision.PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: '/vendor/vision/pose.task' }, runningMode: mode, numPoses: 1 });
  return { face, pose, close: () => { face.close(); pose.close(); } };
}

export const readFrame = (faceResult, poseResult) => {
  const points = faceResult.faceLandmarks?.[0];
  return {
    face: points ? { points, shapes: Object.fromEntries((faceResult.faceBlendshapes?.[0]?.categories ?? []).map((c) => [c.categoryName, c.score])) } : null,
    pose: poseResult.landmarks?.[0] ?? null,
  };
};

let tracker = null;
export const trackerOn = () => !!tracker;

export async function startTracker(canvas, file, onStop, { body = true } = {}) {
  stopTracker();
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true;
  let stream = null;
  if (file) video.src = URL.createObjectURL(file);
  else { stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } }); video.srcObject = stream; }
  const marks = await createLandmarkers();
  await video.play();
  const chunks = []; const frames = [];
  const recorder = new MediaRecorder(canvas.captureStream(30));
  recorder.ondataavailable = (e) => chunks.push(e.data);
  const started = performance.now();
  recorder.onstop = () => onStop?.({
    video: new Blob(chunks, { type: recorder.mimeType }),
    motion: new Blob([JSON.stringify({ frames })], { type: 'application/json' }),
    count: frames.length,
  });
  recorder.start();
  const g = canvas.getContext('2d');
  let last = -1; let busy = true; let n = 0; let seenPose = { landmarks: [] };
  const tick = () => {
    if (!busy) return;
    if (video.ended) return stopTracker();
    if (video.currentTime !== last && video.readyState >= 2) {
      last = video.currentTime;
      const now = performance.now();
      // الجسم أتقل من الوش، فبيتحسب مرة كل تلات لقطات عشان الأجهزة الضعيفة.
      if (body && n++ % 3 === 0) seenPose = marks.pose.detectForVideo(video, now);
      const frame = readFrame(marks.face.detectForVideo(video, now), seenPose);
      drawAvatar(g, canvas.width, canvas.height, frame.face, frame.pose);
      if (frames.length < 9000) frames.push({ t: Math.round(now - started), face: frame.face?.shapes ?? null, pose: frame.pose?.map((p) => [+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)]) ?? null });
    }
    setTimeout(tick, 33);
  };
  tick();
  tracker = () => {
    busy = false;
    if (recorder.state !== 'inactive') recorder.stop();
    video.pause();
    stream?.getTracks().forEach((x) => x.stop());
    marks.close();
  };
}

export function stopTracker() { const stop = tracker; tracker = null; stop?.(); }

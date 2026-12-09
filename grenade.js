/* 픽셀 프론트 — 수류탄 (투척·비행·튕김·굴러감·폭발)
   - 던지는 힘: 목표 지점까지 거리로 비행 시간을 정해(0.55 + 0.045×거리 초) 포물선 초속도를 계산, 최대 사거리 30 m
   - 비행: 중력 9.8 m/s², 1/120초 단위로 쪼개 이동하면서 지형·건물·나무·차량·소품·병사와 충돌 검사
   - 튕김: 맞은 면의 법선으로 반사(반발 계수: 땅 0.28 · 콘크리트 0.38 · 금속 0.42 · 나무 0.3 · 잎 0.08), 접선 방향 마찰
   - 땅에 닿아 느려지면 굴러가기: 경사면 방향으로 미끄러지고 마찰로 멈춤
   - 안전손잡이를 놓은 순간부터 3.2초 뒤 폭발 → onExplode(위치)
   - 조준 미리보기: 같은 물리로 미리 계산한 궤적(점선) + 첫 착지점 + 피해 반경 고리 */
export function Grenades(THREE, scene, CB, hAt, OX, OZ, onExplode, onBounce) {
  const G = 9.8, FUSE = 3.2, RAD = .05, MAXR = 30, REST = { ground: .28, concrete: .38, metal: .42, wood: .3, leaf: .08, body: .15 };
  const list = [];
  // 몸체: 국방색 달걀형 + 안전손잡이(회색) + 위쪽 신관
  const geo = (() => { const parts = [];
    const b = new THREE.SphereGeometry(.045, 10, 8); b.scale(1, 1.25, 1); parts.push([b, 0x4b5a35]);
    const f = new THREE.CylinderGeometry(.017, .02, .035, 8); f.translate(0, .068, 0); parts.push([f, 0x6d6f70]);
    const l = new THREE.BoxGeometry(.016, .085, .012); l.translate(.03, .035, 0); l.rotateZ(-.18); parts.push([l, 0x8a8c8e]);
    const P = [], N = [], Cc = [], col = new THREE.Color();
    for (const [g0, c] of parts) { const g = g0.toNonIndexed(); col.setHex(c); for (let i = 0; i < g.attributes.position.count; i++) { P.push(...g.attributes.position.array.slice(i * 3, i * 3 + 3)); N.push(...g.attributes.normal.array.slice(i * 3, i * 3 + 3)); Cc.push(col.r, col.g, col.b) } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); return g })();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  function launchVel(from, to) {
    const d = new THREE.Vector3(to.x - from.x, 0, to.z - from.z), L = Math.min(MAXR, d.length()); if (d.length() > 1e-3) d.setLength(L);
    const T = .55 + .045 * L, dy = (to.y - from.y);
    return new THREE.Vector3(d.x / T, (dy + .5 * G * T * T) / T, d.z / T) }
  // 한 단계 물리(수류탄 g: {p, v, rest, spin, roll})
  const tmp = new THREE.Vector3();
  function step(g, h, skip) {
    if (g.roll) {   // 땅 위 굴러가기
      const n = CB.tNormal(g.p.x, g.p.z); const gt = new THREE.Vector3(0, -G, 0); gt.addScaledVector(n, -gt.dot(n));
      g.v.addScaledVector(gt, h); g.v.addScaledVector(n, -g.v.dot(n)); g.v.multiplyScalar(Math.max(0, 1 - 2.6 * h));
      tmp.copy(g.p).addScaledVector(g.v, h); const hit = CB.segment(g.p, tmp.clone().add(new THREE.Vector3(0, .02, 0)), skip);
      if (hit && hit.mat !== 'ground') { reflect(g, hit); return hit }
      g.p.copy(tmp); g.p.y = hAt(g.p.x + OX, g.p.z + OZ) + RAD; if (g.v.length() < .05 && gt.length() < 2.2) g.v.set(0, 0, 0); return null }
    g.v.y -= G * h; tmp.copy(g.p).addScaledVector(g.v, h);
    const hit = CB.segment(g.p, tmp, skip);
    if (!hit) { g.p.copy(tmp); return null }
    reflect(g, hit); return hit }
  function reflect(g, hit) {
    const n = hit.n, e = REST[hit.mat] ?? .3, vn = g.v.dot(n);
    if (vn < 0) { g.v.addScaledVector(n, -(1 + e) * vn); const vt = g.v.clone().addScaledVector(n, -g.v.dot(n)); g.v.addScaledVector(vt, -.35) }
    g.p.copy(hit.p).addScaledVector(n, RAD + .01);
    if (hit.mat === 'ground' && Math.abs(g.v.dot(n)) < 1.2) { g.roll = true; g.p.y = hAt(g.p.x + OX, g.p.z + OZ) + RAD } }
  function spawn(from, to, owner) {
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.position.copy(from); scene.add(m);
    const g = { p: from.clone(), v: launchVel(from, to), m, t: FUSE, owner, roll: false, spin: new THREE.Vector3(Math.random() * 14 - 7, Math.random() * 8, 10 + Math.random() * 6), bounces: 0 };
    // 폭발 지점 예측(같은 물리로 미리 계산) → 경고 원 위치
    const q = { p: g.p.clone(), v: g.v.clone(), roll: false }; let qt = FUSE, first = null; const H = 1 / 120;
    while (qt > 0) { const hit = step(q, H, qt > FUSE - .25 ? owner : null); if (hit && !first) first = q.p.clone(); qt -= H }
    g.land = q.p.clone(); g.first = first; g.tr = []; m.scale.setScalar(api.vis || 1);
    list.push(g); return g }
  /* 꼬리(연기 점): 수류탄마다 최근 위치 18개 */
  const TRN = 18 * 12, trPos = new Float32Array(TRN * 3), trAl = new Float32Array(TRN), trGeo = new THREE.BufferGeometry();
  trGeo.setAttribute('position', new THREE.BufferAttribute(trPos, 3)); trGeo.setAttribute('al', new THREE.BufferAttribute(trAl, 1));
  const trMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { sz: { value: 7 } },
    vertexShader: 'attribute float al;varying float vA;uniform float sz;void main(){vA=al;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=sz*(.5+.5*al);}',
    fragmentShader: 'varying float vA;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(1.,.93,.7,vA*.8*(1.-d*2.));}' });
  const trail = new THREE.Points(trGeo, trMat); trail.frustumCulled = false; trail.renderOrder = 8; scene.add(trail);
  function trailStep() { let k = 0; for (const g of list) { if (!api.vis) break; if (!g.roll) { g.tr.push(g.p.clone()); if (g.tr.length > 18) g.tr.shift() } else if (g.tr.length) g.tr.shift();
      g.tr.forEach((p, i) => { if (k >= TRN) return; trPos.set([p.x, p.y, p.z], k * 3); trAl[k] = (i + 1) / g.tr.length; k++ }) }
    trGeo.setDrawRange(0, k); trGeo.attributes.position.needsUpdate = trGeo.attributes.al.needsUpdate = true }
  function update(dt) {
    for (let i = list.length - 1; i >= 0; i--) { const g = list[i]; g.t -= dt;
      const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
      for (let k = 0; k < n; k++) { const hit = step(g, h, g.t > FUSE - .25 ? g.owner : null); if (hit) { g.bounces++; g.spin.multiplyScalar(.6); if (onBounce && !g.roll && (g.lastB ?? -1) < g.t - .06) { g.lastB = g.t; onBounce(g.p, hit.mat, g.v.length()) } } }
      if (g.roll) g.spin.set(g.v.z * 20, 0, -g.v.x * 20);
      g.m.position.copy(g.p); g.m.rotation.x += g.spin.x * dt; g.m.rotation.y += g.spin.y * dt; g.m.rotation.z += g.spin.z * dt;
      if (g.t <= 0) { scene.remove(g.m); list.splice(i, 1); onExplode && onExplode(g.p.clone(), g.owner) } } trailStep() }
  /* ---------- 조준 미리보기 ---------- */
  const PV = 90, pvPos = new Float32Array(PV * 3), pvGeo = new THREE.BufferGeometry(); pvGeo.setAttribute('position', new THREE.BufferAttribute(pvPos, 3));
  const pvLine = new THREE.Line(pvGeo, new THREE.LineDashedMaterial({ color: 0xffe08a, dashSize: .35, gapSize: .22, transparent: true, opacity: .95, depthTest: false }));
  pvLine.renderOrder = 10; pvLine.frustumCulled = false; pvLine.visible = false; scene.add(pvLine);
  const mk = (r0, r1, c, o) => { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide })); m.renderOrder = 9; m.visible = false; scene.add(m); return m };
  const ringIn = mk(.3, .42, 0xffe08a, .95), ringOut = mk(5.6, 6.0, 0xff4a3a, .55), ringHalf = mk(3.3, 3.45, 0xff7a3a, .5);
  function preview(from, to, skip) {
    if (!from) { pvLine.visible = ringIn.visible = ringOut.visible = ringHalf.visible = false; return null }
    const g = { p: from.clone(), v: launchVel(from, to), roll: false }; let k = 0, land = null;
    pvPos.set([g.p.x, g.p.y, g.p.z], 0); k = 1;
    for (let i = 0; i < 360 && k < PV; i++) { const hit = step(g, 1 / 60, skip); if (i % 2 === 1 || hit) { pvPos.set([g.p.x, g.p.y, g.p.z], k * 3); k++ } if (hit) { land = { p: g.p.clone(), n: hit.n.clone() }; break } }
    pvGeo.setDrawRange(0, k); pvGeo.attributes.position.needsUpdate = true; pvLine.computeLineDistances(); pvLine.visible = true;
    if (land) for (const r of [ringIn, ringOut, ringHalf]) { r.position.copy(land.p).addScaledVector(land.n, .08); r.lookAt(r.position.clone().add(land.n)); r.visible = true }
    return land }
  const api = { spawn, update, preview, list, launchVel, MAXR, vis: 0 }; return api }

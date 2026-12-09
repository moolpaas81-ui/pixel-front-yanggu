import { CAR_TYPES, carType } from './cars.js';
/* 픽셀 프론트 — 총알 막힘(충돌) + 맞은 재질별 이펙트
   - 충돌체: 지형, 건물(바닥 다각형 × 높이), 나무(줄기 원기둥 + 수관 타원체), 소나무, 주차 차량(회전 상자),
             현장 소품(동상·정문 기둥·후문 기둥·경비부스·석축·연결통로·가로등·벤치), 병사(캡슐)
   - 10 m 격자에 넣어 두고, 총알 경로를 0.25 m씩 따라가며 첫 충돌을 찾은 뒤 이분법으로 맞은 점을 다듬음
   - 이펙트(사실풍): 콘크리트(먼지 퍼프·돌 조각·탄흔), 금속(불꽃 줄기·연기·찍힘), 나무(가는 나무 조각·톱밥), 잎(팔랑이며 떨어지는 잎), 땅(흙먼지·흙덩이), 병사(천 먼지 + 움찔) */
export function Combat(THREE, scene, M, hAt, OX, OZ) {
  const W = M.W, H = M.H, CS = 10, GN = Math.ceil(W / CS), grid = new Map();
  const put = (c, x0, z0, x1, z1) => { for (let i = Math.max(0, Math.floor(x0 / CS)); i <= Math.min(GN - 1, Math.floor(x1 / CS)); i++) for (let j = Math.max(0, Math.floor(z0 / CS)); j <= Math.min(GN - 1, Math.floor(z1 / CS)); j++) { const k = j * GN + i; let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(c) } };
  const inPoly = (x, z, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, zi] = p[i], [xj, zj] = p[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c } return c };
  // 회전 상자: 중심(cx,cz), 바닥·윗면 높이, 반폭 hx(로컬 x)·hz(로컬 z), 회전 ry(three Y축 회전과 같은 부호)
  const obb = (mat, cx, cz, y0, y1, hx, hz, ry) => { const c = { k: 'obb', mat, cx, cz, y0, y1, hx, hz, c: Math.cos(ry), s: Math.sin(ry) }; const r = Math.hypot(hx, hz); put(c, cx - r, cz - r, cx + r, cz + r) };
  const cyl = (mat, x, z, y0, y1, r) => put({ k: 'cyl', mat, x, z, y0, y1, r }, x - r, z - r, x + r, z + r);
  const ell = (mat, x, y, z, rx, ry) => put({ k: 'ell', mat, x, y, z, rx, ry }, x - rx, z - rx, x + rx, z + rx);
  // 건물
  M.blds.forEach((b, bi) => { const c = { k: 'bld', mat: 'concrete', bi, p: b.p, y0: b.g0 - 1.2, y1: b.top ?? (b.g1 + b.lv * 3.3) }; const bb = b.bb; put(c, bb[0], bb[1], bb[2], bb[3]) })
  // 나무(뷰어의 나무 크기 공식과 같게)
  for (const [x, z, t] of M.trees) { const r = ((x * 7.13 + z * 3.71) % 1 + 1) % 1, k = t === 4 ? .85 : 1 + r * .5, y = hAt(x, z); cyl('wood', x, z, y - .5, y + 2.4 * k, .3 * k); ell('leaf', x, y + 3.8 * k, z, 2.1 * k, 2.3 * k) }
  // 주차 차량
  for (const [x, z, a, c] of (M.cars || [])) { const T = CAR_TYPES[carType(x, z, c)], y = hAt(x, z); obb('metal', x, z, y + .15, y + T.H * .62, T.W / 2, T.L / 2, a); obb('metal', x, z, y + .15, y + T.H, T.W / 2 - .12, T.L * .28, a) }   // 차체 + 실내(유리 높이)
  // 현장 소품
  for (const o of (M.props || [])) { const y0 = hAt(o.x ?? o.x0 ?? 0, o.z ?? o.z0 ?? 0), ry = -(o.a || 0) * Math.PI / 180;
    if (o.k === 'statue') { cyl('concrete', o.x, o.z, y0 - .5, y0 + .88, 9.2); obb('concrete', o.x, o.z, y0, y0 + 3.3, 2.6, 1.8, ry); ell('metal', o.x, y0 + 7.6, o.z, 1.9, 2.3); cyl('metal', o.x, o.z, y0 + 3.3, y0 + 6.2, 1.1) }
    else if (o.k === 'gpillar') obb('concrete', o.x, o.z, y0 - .5, y0 + Math.round(o.h / .9) * .9 + .3, o.w / 2 + .15, o.d / 2 + .15, ry);
    else if (o.k === 'spillar') obb('concrete', o.x, o.z, y0 - .5, y0 + 4.5, .85, .85, ry);
    else if (o.k === 'booth') obb('concrete', o.x, o.z, y0 - .5, y0 + 2.95, 1.7, 1.7, ry);
    else if (o.k === 'lamp') cyl('metal', o.x, o.z, y0, y0 + 4.4, .14);
    else if (o.k === 'bench') obb('wood', o.x, o.z, y0, y0 + .5, .3, .9, ry);
    else if (o.k === 'pine') { const y = hAt(o.x, o.z), h = 5.5 * (o.s || 1); cyl('wood', o.x, o.z, y - .5, y + h * .8, .45 * (o.s || 1)); ell('leaf', o.x, y + h * .85, o.z, 2.2 * (o.s || 1), 1.2 * (o.s || 1)) }
    else if (o.k === 'wall') for (let k = 1; k < o.p.length; k++) { const [ax, az] = o.p[k - 1], [bx, bz] = o.p[k], mx = (ax + bx) / 2, mz = (az + bz) / 2, L = Math.hypot(bx - ax, bz - az); obb('concrete', mx, mz, Math.min(hAt(ax, az), hAt(bx, bz)) - .6, hAt(mx, mz) + o.h, L / 2 + .15, .7, -Math.atan2(bz - az, bx - ax)) }
    else if (o.k === 'skybridge') obb('concrete', (o.x0 + o.x1) / 2, o.z, o.g + 4, o.g + 7.6, (o.x1 - o.x0) / 2, 2.2, 0) }
  // 충돌 검사(지도 좌표)
  const hitC = (c, x, y, z) => {
    if (y < c.y0 - 1e-6 && c.k !== 'ell') return false;
    switch (c.k) {
      case 'bld': return y <= c.y1 && inPoly(x, z, c.p);
      case 'cyl': return y <= c.y1 && (x - c.x) ** 2 + (z - c.z) ** 2 <= c.r * c.r;
      case 'ell': return ((x - c.x) / c.rx) ** 2 + ((y - c.y) / c.ry) ** 2 + ((z - c.z) / c.rx) ** 2 <= 1;
      case 'obb': { if (y > c.y1) return false; const dx = x - c.cx, dz = z - c.cz, lx = c.c * dx - c.s * dz, lz = c.s * dx + c.c * dz; return Math.abs(lx) <= c.hx && Math.abs(lz) <= c.hz } } return false };
  const normalOf = (c, x, y, z, dir) => {
    if (c.k === 'cyl') { if (y > c.y1 - .05) return [0, 1, 0]; const l = Math.hypot(x - c.x, z - c.z) || 1; return [(x - c.x) / l, 0, (z - c.z) / l] }
    if (c.k === 'ell') { const v = [(x - c.x) / c.rx ** 2, (y - c.y) / c.ry ** 2, (z - c.z) / c.rx ** 2], l = Math.hypot(...v) || 1; return v.map(a => a / l) }
    if (c.k === 'obb') { const dx = x - c.cx, dz = z - c.cz, lx = c.c * dx - c.s * dz, lz = c.s * dx + c.c * dz; const px = c.hx - Math.abs(lx), pz = c.hz - Math.abs(lz), py = c.y1 - y;
      if (py < px && py < pz) return [0, 1, 0]; let nl = px < pz ? [Math.sign(lx), 0] : [0, Math.sign(lz)]; return [c.c * nl[0] + c.s * nl[1], 0, -c.s * nl[0] + c.c * nl[1]] }
    if (c.k === 'bld') { if (y > c.y1 - .1) return [0, 1, 0]; let best = 1e9, n = [-dir[0], 0, -dir[2]];
      for (let i = 0, j = c.p.length - 1; i < c.p.length; j = i++) { const [ax, az] = c.p[j], [bx, bz] = c.p[i], ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / L2)), d = Math.hypot(ax + ex * t - x, az + ez * t - z);
        if (d < best) { best = d; const L = Math.sqrt(L2); n = [ez / L, 0, -ex / L]; if (n[0] * dir[0] + n[2] * dir[2] > 0) n = [-n[0], 0, -n[2]] } } return n }
    return [-dir[0], -dir[1], -dir[2]] };
  let soldiers = []; const dyn = [];
  function test(x, y, z, skip, gt = 0) {
    if (y < hAt(x, z) - gt) return { mat: 'ground', c: null };
    const a = grid.get(Math.floor(z / CS) * GN + Math.floor(x / CS)); if (a) for (const c of a) if (hitC(c, x, y, z)) return { mat: c.mat, c };
    for (const c of dyn) if (hitC(c, x, y, z)) return { mat: c.mat, c };
    for (const s of soldiers) { if (s === skip || s.off || s.dead) continue; const gy = s.yFix ?? hAt(s.x + OX, s.z + OZ), top = gy + (s.crouch ? 1.25 : 1.8); if (y > gy && y < top && (x - OX - s.x) ** 2 + (z - OZ - s.z) ** 2 < .36 * .36) return { mat: 'body', c: null, s } }
    return null }
  /* 선분 a→b(세계 좌표) 위에 있는 건물 번호를 out(Set)에 모음. 끝 1 m는 제외 */
  function bldsOn(a, b, out) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz); if (L < 1.5) return out; const n = Math.ceil(L / .6), e = 1 - 1 / L;
    for (let k = 1; k < n; k++) { const t = k / n * e, x = a.x + OX + dx * t, y = a.y + dy * t, z = a.z + OZ + dz * t, cl = grid.get(Math.floor(z / CS) * GN + Math.floor(x / CS));
      if (cl) for (const c of cl) if (c.k === 'bld' && !out.has(c.bi) && hitC(c, x, y, z)) out.add(c.bi) } return out }
  /* 총알 경로: 세계 좌표 p0, 방향 d(단위), 최대 거리 → {t, p, n, mat, s} 또는 null */
  function ray(p0, d, maxD, shooter, gt = .6) {
    const x0 = p0.x + OX, z0 = p0.z + OZ, STEP = .25; let prev = 0;
    for (let t = STEP; t <= maxD; t += STEP) { const h = test(x0 + d.x * t, p0.y + d.y * t, z0 + d.z * t, shooter, gt);
      if (h) { let a = prev, b = t; for (let k = 0; k < 6; k++) { const m = (a + b) / 2; if (test(x0 + d.x * m, p0.y + d.y * m, z0 + d.z * m, shooter, gt)) b = m; else a = m }
        const px = x0 + d.x * b, pz = z0 + d.z * b, py = h.mat === 'ground' ? Math.max(hAt(px, pz), p0.y + d.y * b) : p0.y + d.y * b; const n = h.mat === 'ground' ? [0, 1, 0] : h.mat === 'body' ? [-d.x, 0, -d.z] : normalOf(h.c, px, py, pz, [d.x, d.y, d.z]);
        return { t: b, p: new THREE.Vector3(px - OX, py, pz - OZ), n: new THREE.Vector3(...n), mat: h.mat, s: h.s, c: h.c } }
      prev = t }
    return null }
  /* ---------- 이펙트 (사실풍) ----------
     - 먼지·연기: 가장자리가 불규칙한 부드러운 퍼프(점 스프라이트, 회전·팽창·서서히 사라짐)
     - 불꽃: 속도 방향으로 늘어난 빛 줄기(선분, 가산 혼합), 땅에 튀면 약해짐
     - 파편: 2~5 cm 불규칙 조각(찌그러진 다면체, 회전하며 튀고 구름) / 나무는 가늘고 긴 조각 / 잎은 얇은 판이 팔랑이며 떨어짐
     - 탄흔: 가운데 구멍 + 깨진 테두리 텍스처(재질별) */
  const V = (x, y, z) => new THREE.Vector3(x, y, z), R = (a, b) => a + Math.random() * (b - a), pick = a => a[(Math.random() * a.length) | 0], C = h => new THREE.Color(h);
  const rv = (n, spread, sp) => V(R(-1, 1), R(-1, 1), R(-1, 1)).multiplyScalar(spread).add(n).normalize().multiplyScalar(sp * R(.35, 1));
  const cnv = (n, f) => { const c = document.createElement('canvas'); c.width = c.height = n; f(c.getContext('2d'), n); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t };
  // 퍼프 텍스처: 여러 개의 흐린 원을 겹쳐 가장자리가 울퉁불퉁하게
  const puffTex = cnv(64, (x, n) => { for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, r = Math.random() * 15, cx = 32 + Math.cos(a) * r, cy = 32 + Math.sin(a) * r, rr = R(7, 17), g = x.createRadialGradient(cx, cy, 0, cx, cy, rr);
    const v = 190 + (Math.random() * 65 | 0); g.addColorStop(0, `rgba(${v},${v},${v},.32)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); x.fillStyle = g; x.fillRect(0, 0, n, n) } });
  const PN = 1400, pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3), pSz = new Float32Array(PN), pAl = new Float32Array(PN), pRo = new Float32Array(PN);
  const pGeo = new THREE.BufferGeometry(); pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('aCol', new THREE.BufferAttribute(pCol, 3));
  pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSz, 1)); pGeo.setAttribute('aAlpha', new THREE.BufferAttribute(pAl, 1)); pGeo.setAttribute('aRot', new THREE.BufferAttribute(pRo, 1)); pGeo.setDrawRange(0, 0);
  const pMat = new THREE.ShaderMaterial({ uniforms: { map: { value: puffTex }, uScale: { value: 600 } }, transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 aCol; attribute float aSize, aAlpha, aRot; uniform float uScale; varying vec3 vC; varying float vA, vR;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_PointSize = aSize * uScale / max(.1, -mv.z); gl_Position = projectionMatrix * mv; vC = aCol; vA = aAlpha; vR = aRot; }`,
    fragmentShader: `uniform sampler2D map; varying vec3 vC; varying float vA, vR;
      void main(){ vec2 p = gl_PointCoord - .5; float c = cos(vR), s = sin(vR); p = mat2(c, -s, s, c) * p + .5; vec4 t = texture2D(map, p);
        float a = t.a * vA; if (a < .004) discard; gl_FragColor = vec4(vC * (.8 + .25 * t.r), a); }` });
  const puffs = new THREE.Points(pGeo, pMat); puffs.frustumCulled = false; puffs.renderOrder = 2; scene.add(puffs);
  puffs.onBeforeRender = (r, sc, cam) => { pMat.uniforms.uScale.value = r.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360)) };
  // 불꽃 줄기
  const SN = 400, sPos = new Float32Array(SN * 6), sCol = new Float32Array(SN * 6), sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3)); sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3)); sGeo.setDrawRange(0, 0);
  const sparks = new THREE.LineSegments(sGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); sparks.frustumCulled = false; scene.add(sparks);
  // 불규칙 조각(찌그러진 다면체, 평면 음영)
  const shardGeo = (() => { const g = new THREE.IcosahedronGeometry(1, 0), a = g.attributes.position, m = new Map();
    for (let i = 0; i < a.count; i++) { const k = `${a.getX(i).toFixed(3)},${a.getY(i).toFixed(3)},${a.getZ(i).toFixed(3)}`; if (!m.has(k)) m.set(k, R(.45, 1.15)); const f = m.get(k); a.setXYZ(i, a.getX(i) * f, a.getY(i) * f * .6, a.getZ(i) * f) }
    g.computeVertexNormals(); return g })();
  const DN = 700, debris = new THREE.InstancedMesh(shardGeo, new THREE.MeshLambertMaterial({ flatShading: true }), DN);
  debris.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(DN * 3), 3); debris.frustumCulled = false; debris.count = 0; debris.castShadow = false; scene.add(debris);
  const LN = 300, leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, .62), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), LN);
  leaves.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(LN * 3), 3); leaves.frustumCulled = false; leaves.count = 0; scene.add(leaves);
  const PA = [], SA = [], DA = [], LA = [];
  const COL = { cdust: [C(0xc9c4ba), C(0xb3aea4), C(0xd8d4cc)], chip: [C(0x8e8a84), C(0x77736d), C(0xa29e97), C(0x5f5c58)], dirt: [C(0x7d6a50), C(0x8f7c60), C(0x6b5a44)], clod: [C(0x4a3c2c), C(0x5c4a36), C(0x3a3026)],
    wdust: [C(0xa58a68), C(0x8f7558)], wood: [C(0xc79a68), C(0xa77a4e), C(0x6b4a30)], leaf: [C(0x4e6b3a), C(0x6b8445), C(0x5c7a40), C(0xd9772b), C(0xe0a632)],
    smoke: [C(0x8d8d8a), C(0x7a7a78)], cloth: [C(0x5a5d5f), C(0x4a4d50)], spark: [C(0xfff4c8), C(0xffd58a), C(0xffb060)] };
  const cap = (a, n) => { if (a.length >= n) a.shift() };
  function puff(p, v, life, s0, s1, a0, col, lift = .3, drag = 2.2) { cap(PA, PN); PA.push({ p: p.clone(), v, life, max: life, s0, s1, a0, col, lift, drag, r: R(0, 6.28), vr: R(-1.2, 1.2) }) }
  function spark(p, v, life, col) { cap(SA, SN); SA.push({ p: p.clone(), v, life, max: life, col }) }
  function shard(p, v, life, sz, col, shape = 0) { cap(DA, DN); DA.push({ p: p.clone(), v, life, max: life, sz, col, shape, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(R(0, 6), R(0, 6), R(0, 6))), w: V(R(-1, 1), R(-1, 1), R(-1, 1)).multiplyScalar(R(8, 22)), rest: false }) }
  function leaf(p, v, life, col) { cap(LA, LN); LA.push({ p: p.clone(), v, life, max: life, col, ph: R(0, 6.28), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(R(0, 6), R(0, 6), R(0, 6))), sz: R(.07, .11) }) }
  // 탄흔 텍스처
  const holeTex = (rim, cr) => cnv(64, (x, n) => { x.translate(32, 32);
    for (let i = 0; i < 14; i++) { x.rotate(R(0, 6.28)); x.fillStyle = rim; x.globalAlpha = R(.25, .55); x.beginPath(); x.moveTo(0, -R(6, 10)); x.lineTo(R(3, 6), 0); x.lineTo(0, R(14, 26)); x.lineTo(-R(3, 6), 0); x.fill() }
    x.globalAlpha = 1; const g = x.createRadialGradient(0, 0, 0, 0, 0, 10); g.addColorStop(0, cr); g.addColorStop(.6, cr); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 10, 0, 6.28); x.fill() });
  const HT = { concrete: holeTex('#7d7871', 'rgba(25,23,21,1)'), metal: holeTex('#c9ccd0', 'rgba(30,30,32,1)'), wood: holeTex('#d0a575', 'rgba(40,26,16,1)') };
  const decals = [], dGeo = new THREE.PlaneGeometry(.2, .2);
  function decal(p, n, mat) { const t = HT[mat]; if (!t) return; let d = decals.length >= 160 ? decals.shift() : null;
    if (!d) { d = { m: new THREE.Mesh(dGeo, new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })) }; scene.add(d.m) }
    d.m.material.map = t; d.m.material.needsUpdate = true; d.m.position.copy(p).addScaledVector(n, .012); d.m.lookAt(p.clone().add(n)); d.m.rotateZ(R(0, 6.28)); d.m.scale.setScalar(R(.7, 1.15)); d.t = 15; d.m.visible = true; decals.push(d) }
  // 순간 섬광(작게)
  const fl = []; const flTex = cnv(32, (x) => { const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,250,225,1)'); g.addColorStop(.35, 'rgba(255,205,120,.7)'); g.addColorStop(1, 'rgba(255,150,60,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32) });
  function flash(p, s) { let f = fl.find(f => f.t <= 0); if (!f) { if (fl.length > 12) return; f = { s: new THREE.Sprite(new THREE.SpriteMaterial({ map: flTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })) }; scene.add(f.s); fl.push(f) } f.s.position.copy(p); f.s.scale.setScalar(s); f.t = .045; f.s.visible = true }
  function impact(h, d) {
    const p = h.p, n = h.n, up = V(0, 1, 0);
    if (h.mat === 'concrete') { flash(p, .35);
      for (let i = 0; i < 6; i++) puff(p, rv(n, .55, R(2, 4.5)), R(1, 1.8), R(.14, .22), R(.9, 1.5), R(.7, .9), pick(COL.cdust), .25, 2.6);
      puff(p, rv(n, .3, 1), 2.6, .3, 2.0, .45, pick(COL.cdust), .15, 1.4);
      for (let i = 0; i < 9; i++) shard(p, rv(n, .8, R(3, 7)), R(.8, 1.6), R(.012, .035), pick(COL.chip));
      for (let i = 0; i < 3; i++) spark(p, rv(n, .5, R(8, 14)), R(.05, .1), pick(COL.spark)); decal(p, n, 'concrete') }
    else if (h.mat === 'metal') { flash(p, .7);
      for (let i = 0; i < 18; i++) spark(p, rv(n, 1.1, R(6, 16)), R(.15, .45), pick(COL.spark));
      for (let i = 0; i < 2; i++) puff(p, rv(n, .4, 1.2), 1.2, .1, .8, .45, pick(COL.smoke), .4, 2.5); for (let i = 0; i < 2; i++) shard(p, rv(n, .6, 4), .8, R(.008, .015), C(0x9a9ea4)); decal(p, n, 'metal') }
    else if (h.mat === 'wood') { for (let i = 0; i < 8; i++) shard(p, rv(n, .8, R(2.5, 6)), R(.9, 1.6), R(.01, .016), pick(COL.wood), 1);
      for (let i = 0; i < 4; i++) puff(p, rv(n, .6, 2), R(.9, 1.4), .1, .8, .65, pick(COL.wdust), .2, 2.8); decal(p, n, 'wood') }
    else if (h.mat === 'leaf') { for (let i = 0; i < 12; i++) leaf(p.clone().add(V(R(-.3, .3), R(-.3, .3), R(-.3, .3))), rv(up, 1.2, 1.4), R(2.5, 4), pick(COL.leaf));
      for (let i = 0; i < 4; i++) shard(p, rv(n, 1, 3), .8, R(.008, .012), C(0x5a4a32), 1) }
    else if (h.mat === 'ground') { const nn = V(n.x * .4 - d.x * .3, 1, n.z * .4 - d.z * .3).normalize();
      for (let i = 0; i < 6; i++) puff(p, rv(nn, .4, R(2, 4.5)), R(1.2, 2), R(.16, .24), R(1, 1.7), R(.7, .9), pick(COL.dirt), -.1, 2.2);
      for (let i = 0; i < 8; i++) shard(p, rv(nn, .35, R(3, 6.5)), R(.8, 1.4), R(.015, .04), pick(COL.clod)) }
    else if (h.mat === 'body') { for (let i = 0; i < 3; i++) puff(p, rv(n, .7, 1.2), .5, .05, .3, .45, pick(COL.cloth), .1, 3); h.s && h.s.onHit && h.s.onHit(h.s, d) } }
  const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), qw = new THREE.Quaternion(), sc = new THREE.Vector3(), tv = V(0, 0, 0), age = (arr, dt) => { for (let i = arr.length - 1; i >= 0; i--) if ((arr[i].life -= dt) <= 0) arr.splice(i, 1) };
  const gy = p => hAt(p.x + OX, p.z + OZ) + .01;
  function update(dt) {
    age(PA, dt); age(SA, dt); age(DA, dt); age(LA, dt);
    PA.forEach((a, k) => { a.v.multiplyScalar(Math.max(0, 1 - a.drag * dt)); a.v.y += a.lift * dt; a.p.addScaledVector(a.v, dt); a.r += a.vr * dt;
      const t = 1 - a.life / a.max, e = 1 - Math.pow(1 - t, 2.2); pPos.set([a.p.x, a.p.y, a.p.z], k * 3); pCol.set([a.col.r, a.col.g, a.col.b], k * 3); pSz[k] = a.s0 + (a.s1 - a.s0) * e; pAl[k] = a.a0 * Math.pow(1 - t, 1.6) * Math.min(1, t * 12 + .3); pRo[k] = a.r });
    pGeo.setDrawRange(0, PA.length); for (const n of ['position', 'aCol', 'aSize', 'aAlpha', 'aRot']) pGeo.attributes[n].needsUpdate = true;
    SA.forEach((a, k) => { a.v.y -= 9.8 * dt; a.v.multiplyScalar(1 - .6 * dt); a.p.addScaledVector(a.v, dt); const g = gy(a.p); if (a.p.y < g) { a.p.y = g; a.v.y = Math.abs(a.v.y) * .3; a.v.x *= .5; a.v.z *= .5; a.life *= .6 }
      const L = Math.min(.25, a.v.length() * .022), t = a.life / a.max, b = Math.min(1, t * 1.6); tv.copy(a.v).normalize();
      sPos.set([a.p.x, a.p.y, a.p.z, a.p.x - tv.x * L, a.p.y - tv.y * L, a.p.z - tv.z * L], k * 6); sCol.set([a.col.r * b, a.col.g * b, a.col.b * b, a.col.r * b * .25, a.col.g * b * .15, a.col.b * b * .05], k * 6) });
    sGeo.setDrawRange(0, SA.length * 2); sGeo.attributes.position.needsUpdate = true; sGeo.attributes.color.needsUpdate = true;
    const DC = debris.instanceColor.array; DA.forEach((a, k) => {
      if (!a.rest) { a.v.y -= 9.8 * dt; a.v.multiplyScalar(1 - .25 * dt); a.p.addScaledVector(a.v, dt); qw.setFromEuler(new THREE.Euler(a.w.x * dt, a.w.y * dt, a.w.z * dt)); a.q.multiply(qw);
        const g = gy(a.p) + a.sz * .4; if (a.p.y < g) { a.p.y = g; if (Math.abs(a.v.y) < 1) { a.rest = true } else { a.v.y = -a.v.y * .28; a.v.x *= .45; a.v.z *= .45; a.w.multiplyScalar(.5) } } }
      const f = Math.min(1, a.life / .4); a.shape ? sc.set(a.sz, a.sz, a.sz * 5.5).multiplyScalar(f) : sc.setScalar(a.sz * f); mt.compose(a.p, a.q, sc); debris.setMatrixAt(k, mt); DC.set([a.col.r, a.col.g, a.col.b], k * 3) });
    debris.count = DA.length; debris.instanceMatrix.needsUpdate = true; debris.instanceColor.needsUpdate = true;
    const LC = leaves.instanceColor.array; LA.forEach((a, k) => { a.ph += dt * 4.5; a.v.multiplyScalar(1 - 2.2 * dt); a.v.y -= 1.6 * dt; const sw = Math.sin(a.ph);
      a.p.x += (a.v.x + sw * .35) * dt; a.p.z += (a.v.z + Math.cos(a.ph * .7) * .3) * dt; a.p.y += Math.max(a.v.y, -.7) * dt; const g = gy(a.p); if (a.p.y < g) { a.p.y = g; a.v.set(0, 0, 0) } else a.q.multiply(qw.setFromEuler(new THREE.Euler(sw * 2.5 * dt, 1.5 * dt, Math.cos(a.ph) * 2 * dt)));
      const f = Math.min(1, a.life / .6); mt.compose(a.p, a.q, sc.set(a.sz * f, a.sz * f, a.sz * f)); leaves.setMatrixAt(k, mt); LC.set([a.col.r, a.col.g, a.col.b], k * 3) });
    leaves.count = LA.length; leaves.instanceMatrix.needsUpdate = true; leaves.instanceColor.needsUpdate = true;
    for (const f of fl) if (f.t > 0) { f.t -= dt; if (f.t <= 0) f.s.visible = false }
    for (const d of decals) if (d.t > 0) { d.t -= dt; d.m.material.opacity = Math.min(1, d.t / 3); if (d.t <= 0) d.m.visible = false } }
  /* ---------- 짧은 구간 충돌(수류탄용) + 지형 법선 ---------- */
  function tNormal(x, z) { const e = 1, a = hAt(x - e + OX, z + OZ), b = hAt(x + e + OX, z + OZ), c = hAt(x + OX, z - e + OZ), d = hAt(x + OX, z + e + OZ); return V(-(b - a) / (2 * e), 1, -(d - c) / (2 * e)).normalize() }
  function segment(p0, p1, skip) {   // p0→p1(세계 좌표) 사이 첫 충돌 → {p, n, mat} | null
    const L = p0.distanceTo(p1); if (L < 1e-5) return null; const n = Math.max(1, Math.ceil(L / .08)), d = p1.clone().sub(p0).divideScalar(L);
    const at = t => test(p0.x + OX + d.x * t, p0.y + d.y * t, p0.z + OZ + d.z * t, skip);
    let prev = 0;
    for (let i = 1; i <= n; i++) { const t = L * i / n, h = at(t); if (!h) { prev = t; continue }
      let a = prev, b = t; for (let k = 0; k < 6; k++) { const m = (a + b) / 2; if (at(m)) b = m; else a = m }
      const p = p0.clone().addScaledVector(d, a); let nn;
      if (h.mat === 'ground') nn = tNormal(p.x, p.z); else if (h.mat === 'body') nn = V(-d.x, .3, -d.z).normalize(); else { const q = normalOf(h.c, p.x + OX, p.y, p.z + OZ, [d.x, d.y, d.z]); nn = V(q[0], q[1], q[2]) }
      return { p, n: nn, mat: h.mat, t: a } }
    return null }
  /* ---------- 폭발 ----------
     섬광(스프라이트 + 순간 점광원) → 불덩이(가산 퍼프) → 충격파 고리 → 흙먼지 고리 → 검은 연기 기둥(4~6초) → 파편·불꽃 → 그을음 자국 */
  const FN = 300, fPos = new Float32Array(FN * 3), fCol = new Float32Array(FN * 3), fSz = new Float32Array(FN), fAl = new Float32Array(FN), fRo = new Float32Array(FN);
  const fGeo = new THREE.BufferGeometry(); fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3)); fGeo.setAttribute('aCol', new THREE.BufferAttribute(fCol, 3));
  fGeo.setAttribute('aSize', new THREE.BufferAttribute(fSz, 1)); fGeo.setAttribute('aAlpha', new THREE.BufferAttribute(fAl, 1)); fGeo.setAttribute('aRot', new THREE.BufferAttribute(fRo, 1)); fGeo.setDrawRange(0, 0);
  const fMat = pMat.clone(); fMat.uniforms = { map: { value: puffTex }, uScale: pMat.uniforms.uScale }; fMat.blending = THREE.AdditiveBlending;
  const fire = new THREE.Points(fGeo, fMat); fire.frustumCulled = false; fire.renderOrder = 3; scene.add(fire);
  const FA = [];
  function firePuff(p, v, life, s0, s1, col) { cap(FA, FN); FA.push({ p: p.clone(), v, life, max: life, s0, s1, col, r: R(0, 6.28), vr: R(-2, 2) }) }
  const light = new THREE.PointLight(0xffb060, 0, 32, 2); scene.add(light); let lightT = 0;
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const rings = [];
  const scorchTex = cnv(128, (x, n) => { x.translate(64, 64);
    for (let i = 0; i < 24; i++) { const a = R(0, 6.28), r = R(0, 34), rr = R(14, 34), g = x.createRadialGradient(Math.cos(a) * r, Math.sin(a) * r, 0, Math.cos(a) * r, Math.sin(a) * r, rr);
      g.addColorStop(0, 'rgba(22,18,14,.22)'); g.addColorStop(1, 'rgba(22,18,14,0)'); x.fillStyle = g; x.fillRect(-64, -64, 128, 128) }
    for (let i = 0; i < 22; i++) { x.save(); x.rotate(R(0, 6.28)); x.fillStyle = 'rgba(25,20,15,.3)'; x.beginPath(); x.moveTo(0, -3); x.lineTo(R(40, 62), 0); x.lineTo(0, 3); x.fill(); x.restore() } });
  const scorches = []; const scGeo = new THREE.PlaneGeometry(1, 1);
  function scorch(p, n) { let d = scorches.length >= 24 ? scorches.shift() : null;
    if (!d) { d = { m: new THREE.Mesh(scGeo, new THREE.MeshLambertMaterial({ map: scorchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })) }; scene.add(d.m) }
    d.m.position.copy(p).addScaledVector(n, .04); d.m.lookAt(p.clone().add(n)); d.m.rotateZ(R(0, 6.28)); d.m.scale.setScalar(R(4.2, 5.4)); d.t = 40; d.m.visible = true; scorches.push(d) }
  const FC = { core: [C(0xfff2c0), C(0xffd890)], fire: [C(0xff9a3c), C(0xff7a20), C(0xe85a18)], smoke: [C(0x55504a), C(0x625c55), C(0x4a4642), C(0x6e675e)], dust: [C(0x8a7a62), C(0x9a8c74), C(0x7a6c56)] };
  function explode(p0) {
    const g = hAt(p0.x + OX, p0.z + OZ), onG = p0.y - g < .6, n = onG ? tNormal(p0.x, p0.z) : V(0, 1, 0), p = p0.clone(); if (onG) p.y = Math.max(p.y, g + .15);
    flash(p.clone().addScaledVector(n, .6), 7); light.position.copy(p).addScaledVector(n, 1.2); light.intensity = 900; lightT = .28;
    for (let i = 0; i < 6; i++) firePuff(p, rv(n, .8, R(1, 3)), R(.12, .2), R(.6, 1), R(2.2, 3.2), pick(FC.core));
    for (let i = 0; i < 16; i++) firePuff(p, rv(n, .9, R(3, 7)), R(.35, .7), R(.6, 1), R(2.2, 3.8), pick(FC.fire));
    for (let i = 0; i < 14; i++) puff(p.clone().addScaledVector(n, .5), rv(n, .6, R(2, 5.5)), R(5, 8), R(.8, 1.4), R(3.6, 6.5), R(.5, .72), pick(FC.smoke), R(.7, 1.3), 1.3);
    if (onG) for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28 + R(-.2, .2); puff(p.clone().add(V(0, .3, 0)), V(Math.cos(a) * R(6, 10), R(.3, 1.2), Math.sin(a) * R(6, 10)), R(1.6, 2.6), .5, R(2.4, 3.4), R(.6, .8), pick(FC.dust), .1, 2.6) }
    for (let i = 0; i < 26; i++) shard(p.clone().addScaledVector(n, .2), rv(n, .7, R(6, 15)), R(1.4, 2.6), R(.025, .07), pick(COL.clod));
    for (let i = 0; i < 34; i++) spark(p, rv(n, 1.2, R(14, 30)), R(.18, .5), pick(COL.spark));
    let r = rings.find(r => r.t <= 0); if (!r) { r = { m: new THREE.Mesh(new THREE.RingGeometry(.94, 1, 64), ringMat.clone()) }; scene.add(r.m); rings.push(r) }
    r.m.position.copy(p).addScaledVector(n, .2); r.m.lookAt(r.m.position.clone().add(n)); r.t = .32; r.m.visible = true;
    if (onG) scorch(V(p.x, g, p.z), n) }
  function updateBoom(dt) {
    age(FA, dt);
    FA.forEach((a, k) => { a.v.multiplyScalar(Math.max(0, 1 - 3 * dt)); a.v.y += 1.5 * dt; a.p.addScaledVector(a.v, dt); a.r += a.vr * dt; const t = 1 - a.life / a.max, e = 1 - Math.pow(1 - t, 2.5), f = Math.pow(1 - t, 1.3);
      fPos.set([a.p.x, a.p.y, a.p.z], k * 3); fCol.set([a.col.r * f, a.col.g * f * (1 - .35 * t), a.col.b * f * (1 - .6 * t)], k * 3); fSz[k] = a.s0 + (a.s1 - a.s0) * e; fAl[k] = 1; fRo[k] = a.r });
    fGeo.setDrawRange(0, FA.length); for (const nm of ['position', 'aCol', 'aSize', 'aAlpha', 'aRot']) fGeo.attributes[nm].needsUpdate = true;
    if (lightT > 0) { lightT -= dt; light.intensity = 900 * Math.max(0, lightT / .28) ** 2 } else light.intensity = 0;
    for (const r of rings) if (r.t > 0) { r.t -= dt; const k = 1 - r.t / .32; r.m.scale.setScalar(.5 + 9 * (1 - (1 - k) ** 2)); r.m.material.opacity = .22 * (1 - k); if (r.t <= 0) r.m.visible = false }
    for (const d of scorches) if (d.t > 0) { d.t -= dt; d.m.material.opacity = Math.min(1, d.t / 6); if (d.t <= 0) d.m.visible = false } }
  const smoke = (p, fire) => { puff(p.clone().add(new THREE.Vector3(R(-.4, .4), 0, R(-.4, .4))), new THREE.Vector3(R(-.3, .3), R(1.2, 2.2), R(-.3, .3)), R(3, 5), R(.6, 1), R(2.6, 4.2), R(.45, .65), pick(FC.smoke), 1.2, 1.2); if (fire && Math.random() < .6) firePuff(p, new THREE.Vector3(R(-.3, .3), R(.8, 1.6), R(-.3, .3)), R(.25, .45), R(.3, .5), R(.6, 1.0), pick(FC.fire)) };
  return { ray, bldsOn, segment, tNormal, explode, impact, smoke, addDyn: l => dyn.push(...l), update: dt => { update(dt); updateBoom(dt) }, setSoldiers: l => soldiers = l, stats: () => ({ cells: grid.size }) } }

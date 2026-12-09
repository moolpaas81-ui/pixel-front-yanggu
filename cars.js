/* 픽셀 프론트 — 주차 차량 (사실풍 로우폴리)
   - 차종 3가지: 세단·SUV·소형 해치백. 측면 실루엣(보닛·앞유리 경사·지붕·뒷유리·트렁크)을 폭 방향으로 밀어 차체를 만듦
   - 도장(차체·지붕·미러)은 차마다 색을 바꾸고(국내 주차장 색 비율 참고: 흰색·회색·검정 위주), 유리·바퀴·등화·범퍼·번호판은 공통 색
   - 차종별로 InstancedMesh 2개(도장 / 고정 부품) → 978대도 그리기 호출 6번
   - 앞 = +z (변환기의 주차 각도와 같음) */
export const CAR_TYPES = [
  { n: 'sedan', L: 4.7, W: 1.84, H: 1.45, r: .32 },
  { n: 'suv', L: 4.65, W: 1.9, H: 1.72, r: .36 },
  { n: 'hatch', L: 4.05, W: 1.76, H: 1.5, r: .31 }];
export const carType = (x, z, c) => (c + ((Math.floor(x * 3.7 + z * 1.3) % 5 + 5) % 5)) % 5 < 2 ? 0 : ((c * 7 + Math.floor(z)) % 3 === 0 ? 1 : (c % 2 ? 0 : 2));

export function buildCars(THREE, scene, M, hAt, OX, OZ) {
  const cars = M.cars || []; if (!cars.length) return;
  // 측면 실루엣(u: 길이, 앞 +, v: 높이)
  const SIL = {
    sedan: { body: [[-2.35, .3], [2.3, .3], [2.36, .5], [2.32, .7], [2.15, .8], [1.0, .9], [-1.45, .93], [-2.25, .9], [-2.37, .72], [-2.38, .45]],
      glass: [[1.02, .89], [.25, 1.38], [-.95, 1.41], [-1.6, .93]], gw: 1.56 },
    suv: { body: [[-2.32, .34], [2.25, .34], [2.33, .55], [2.3, .85], [2.12, .98], [1.15, 1.07], [-2.22, 1.1], [-2.33, .95], [-2.34, .5]],
      glass: [[1.17, 1.06], [.45, 1.66], [-2.0, 1.69], [-2.2, 1.09]], gw: 1.66 },
    hatch: { body: [[-2.0, .3], [1.98, .3], [2.03, .5], [2.0, .7], [1.8, .82], [.85, .9], [-1.85, .94], [-2.02, .7], [-2.03, .45]],
      glass: [[.87, .89], [.05, 1.43], [-1.55, 1.45], [-1.9, .93]], gw: 1.52 } };
  const extr = (pts, w) => { const s = new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v)));
    const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelThickness: .04, bevelSize: .04, bevelSegments: 1 }); g.translate(0, 0, -w / 2); g.rotateY(-Math.PI / 2); return g.toNonIndexed() };
  const col = new THREE.Color();
  function merge(list) {   // [geo, color|null] → position/normal/color 하나로
    const P = [], N = [], C = [];
    for (const [g0, c] of list) { const g = g0.index ? g0.toNonIndexed() : g0; if (!g.attributes.normal) g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal; col.setHex(c ?? 0xffffff);
      for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(col.r, col.g, col.b) } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g }
  const B = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  function build(T) {
    const S = SIL[T.n], W = T.W, L2 = T.L / 2, front = Math.max(...S.body.map(p => p[0])), rear = Math.min(...S.body.map(p => p[0]));
    const paint = [[extr(S.body, W - .08), null]];
    const gl = S.glass, roofY = Math.max(gl[1][1], gl[2][1]);
    paint.push([B(S.gw - .02, .05, gl[1][0] - gl[2][0] + .1, 0, roofY + .02, (gl[1][0] + gl[2][0]) / 2), null]);                // 지붕 판
    for (const sx of [1, -1]) paint.push([B(.14, .09, .2, sx * (W / 2 + .02), gl[0][1] + .07, gl[0][0] - .12), null]);           // 사이드미러
    const fix = [[extr(gl, S.gw), 0x3a4b5e]];                                                                                       // 유리(어두운 청회색)
    for (const sx of [1, -1]) fix.push([B(.03, .02, (gl[0][0] - gl[3][0]) * .9, sx * (S.gw / 2 + .035), gl[0][1] + .01, (gl[0][0] + gl[3][0]) / 2), 0x2a2b2d]);   // 창틀 몰딩
    for (const u of [L2 - .82, -(L2 - .8)]) for (const sx of [1, -1]) {
      const t = new THREE.CylinderGeometry(T.r, T.r, .23, 14); t.rotateZ(Math.PI / 2); t.translate(sx * (W / 2 - .1), T.r, u); fix.push([t, 0x151617]);        // 타이어
      const h = new THREE.CylinderGeometry(T.r * .58, T.r * .58, .02, 10); h.rotateZ(Math.PI / 2); h.translate(sx * (W / 2 + .025), T.r, u); fix.push([h, 0x9a9da2]);   // 휠
      fix.push([B(.06, .05, T.r * 2.3, sx * (W / 2 - .04), T.r * 2 + .02, u), 0x1c1d1f]) }                                         // 휠하우스 테두리
    const bH = .17, bY = .4;
    fix.push([B(W - .02, bH, .12, 0, bY, front + .02), 0x2b2c2e], [B(W - .02, bH, .12, 0, bY, rear - .02), 0x2b2c2e]);             // 범퍼
    fix.push([B(.52, .12, .02, 0, bY + .02, front + .09), 0xe9e9e2], [B(.52, .12, .02, 0, bY + .14, rear - .09), 0xe9e9e2]);      // 번호판
    const fy = S.body.find(p => p[0] === front)[1] + .14, ry = S.body.find(p => p[0] === rear)[1] + .2;
    fix.push([B(.62, .05, .05, 0, fy - .08, front + .03), 0x141516]);                                                              // 그릴
    for (const sx of [1, -1]) {
      fix.push([B(.36, .09, .05, sx * (W / 2 - .3), fy, front - .01), 0xeef0f0]);                                                  // 전조등
      fix.push([B(.34, .1, .05, sx * (W / 2 - .28), ry, rear + .01), 0x9c1b1b]) }                                                   // 후미등
    fix.push([B(W - .2, .05, T.L - 1.1, 0, .2, 0), 0x1a1b1c]);                                                                       // 하부(바퀴 사이 그늘)
    return { paint: merge(paint), fix: merge(fix) } }
  // 국내 주차장 색 비율 느낌: 흰색 계열·회색·검정이 대부분
  const PAL = [0xedeeea, 0xe4e3dd, 0xb8bbbf, 0x8d9196, 0x55595e, 0x27292d, 0x2c2f34, 0x2a3c5a, 0x6b2126, 0xc2b8a5, 0x3f4a44].map(c => new THREE.Color(c));
  const WEI = [5, 3, 4, 2, 2, 3, 2, 1, 1, 1, .6], TW = WEI.reduce((a, b) => a + b, 0);
  const pickCol = r => { let a = r * TW; for (let i = 0; i < WEI.length; i++) { a -= WEI[i]; if (a <= 0) return PAL[i] } return PAL[0] };
  const groups = CAR_TYPES.map(() => []);
  cars.forEach((c, i) => groups[carType(c[0], c[1], c[3])].push(c));
  const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), ax = new THREE.Vector3(0, 1, 0);
  const mPaint = new THREE.MeshPhongMaterial({ color: 0xffffff, shininess: 70, specular: 0x555555 });
  const mFix = new THREE.MeshPhongMaterial({ color: 0xffffff, vertexColors: true, shininess: 40, specular: 0x333333 });
  CAR_TYPES.forEach((T, k) => { const list = groups[k]; if (!list.length) return; const G = build(T);
    const a = new THREE.InstancedMesh(G.paint, mPaint, list.length), b = new THREE.InstancedMesh(G.fix, mFix, list.length);
    list.forEach(([x, z, ang, c], i) => { const r = (((x * 12.9898 + z * 78.233) * 43758.5453) % 1 + 1) % 1;
      q.setFromAxisAngle(ax, ang); mt.compose(p.set(x - OX, hAt(x, z), z - OZ), q, one); a.setMatrixAt(i, mt); b.setMatrixAt(i, mt); a.setColorAt(i, pickCol(r)) });
    for (const m of [a, b]) { m.castShadow = true; m.receiveShadow = true; scene.add(m) } }) }

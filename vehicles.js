/* 픽셀 프론트 — 적 차량: 경전술 순찰차(4×4, 기관총 탑재) · 차륜형 장갑차(8×8, 포탑)
   - 특정 실차 복제가 아닌 범용 군용 차량 형태. 앞 = +z, 바닥 = y 0, 단위 m
   - 차체·포탑·승무원은 차량마다 메시 1~2개(정점 색), 바퀴는 전체 차량 공용 InstancedMesh 2개
   - 순찰차: 도로 경로(enemy_plan.json route)를 따라 주행. 곡선 앞에서 감속, 4바퀴 지형 높이로 앞뒤·좌우 기울기
     순환로는 계속 돌고, 왕복로는 끝에서 정차 → 제자리 선회 → 되돌아감
   - 장갑차: 교차로에 정차, 포탑이 천천히 좌우 경계
   - 수류탄: 순찰차 4.5 m 안 → 파괴(2차 폭발·검게 탐·연기), 장갑차는 3 m 안 3발 → 파괴 */
export function Vehicles(THREE, scene, hAt, OX, OZ, plan) {
  const C = h => new THREE.Color(h), col = new THREE.Color();
  function merge(list) {
    const P = [], N = [], Cc = [];
    for (const [g0, c] of list) { const g = g0.index ? g0.toNonIndexed() : g0; g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal; col.setHex(c);
      for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); Cc.push(col.r, col.g, col.b) } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); return g }
  const B = (w, h, d, x, y, z, rx = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z);
  const cyl = (r0, r1, h, x, y, z, ax = 'y', seg = 10) => { const g = new THREE.CylinderGeometry(r0, r1, h, seg); if (ax === 'x') g.rotateZ(Math.PI / 2); if (ax === 'z') g.rotateX(Math.PI / 2); return g.translate(x, y, z) };
  const sph = (r, x, y, z, sy = 1, half = false) => { const g = new THREE.SphereGeometry(r, 10, 7, 0, Math.PI * 2, 0, half ? Math.PI / 2 : Math.PI); g.scale(1, sy, 1); return g.translate(x, y, z) };
  const tube = (a, b, r, c) => { const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), L = va.distanceTo(vb), g = new THREE.CylinderGeometry(r, r, L, 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return [g, c] };
  // 옆 실루엣(z, y)을 폭 방향(x)으로 밀어 만든 덩어리
  const side = (pts, w, x = 0) => { const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelThickness: .03, bevelSize: .03, bevelSegments: 1 }); g.translate(0, 0, -w / 2); g.rotateY(-Math.PI / 2); return g.translate(x, 0, 0) };

  // ---------- 색 ----------
  const OD = 0x4b5228, OD2 = 0x3f4522, DK = 0x1d1e1c, MET = 0x55585a, SEAT = 0x35352b, GLS = 0x2c3a44, LITE = 0xf1eedf, RED = 0x9a1f1f, UNI = 0x3d4249, VEST = 0x2c3035, HEL = 0x2a2d31, SKIN = 0xc99a78, AP = 0x4e5540, AP2 = 0x434a37;

  // ---------- 승무원(적 병사 색: 회색 전투복·검은 방탄모·붉은 완장) ----------
  function crew(x, y, z, standing, ry = 0) {
    const L = [], t = (g, c) => { g.rotateY(ry); g.translate(x, y, z); L.push([g, c]) };
    if (standing) { t(B(.15, .5, .17, .1, .25, 0), UNI); t(B(.15, .5, .17, -.1, .25, 0), UNI) }
    else { t(B(.36, .16, .44, 0, .08, .16), UNI) }   // 앉은 허벅지
    const by = standing ? .5 : .05;
    t(B(.4, .52, .25, 0, by + .27, 0), UNI); t(B(.43, .38, .29, 0, by + .32, 0), VEST);
    t(B(.11, .42, .12, .26, by + .36, .1, -.6), UNI); t(B(.11, .42, .12, -.26, by + .36, .1, -.6), UNI);
    t(B(.115, .07, .125, .26, by + .45, 0), RED);
    t(sph(.11, 0, by + .66, .01, 1.12), SKIN); t(sph(.138, 0, by + .69, 0, 1, true), HEL); t(B(.2, .03, .06, 0, by + .64, .1), DK);
    return L }

  // ---------- 순찰차 ----------
  const J = { L: 4.3, W: 1.86, r: .4, fz: 1.36, rz: -1.26, tx: .79 };
  function jeepGeo() {
    const b = [], W = 1.76;
    b.push([side([[.78, .52], [2.06, .52], [2.17, .66], [2.15, 1.0], [1.96, 1.09], [.78, 1.13]], W), OD]);          // 보닛 덩어리
    b.push([B(W, .26, 2.92, 0, .65, -.68), OD]);                                                                       // 적재함 바닥
    for (const s of [1, -1]) {
      b.push([side([[-2.12, .78], [.78, .78], [.78, 1.13], [.2, 1.13], [-.05, 1.0], [-.55, 1.0], [-.75, 1.13], [-2.12, 1.13]], .06, s * .85), OD]);   // 옆벽(문 부분 낮음)
      b.push([B(.36, .07, 1.0, s * .82, 1.16, 1.5), OD2], [B(.34, .07, .9, s * .86, 1.16, -1.3), OD2]);              // 펜더 윗면
      b.push([B(.07, .5, .55, s * .95, .95, J.fz), OD2], [B(.07, .5, .6, s * .95, .95, J.rz), OD2]);                  // 휠하우스 테두리
      b.push([B(.14, .07, .32, s * .93, .87, .45), DK]);                                                                // 발판
      b.push([B(.01, .16, .16, s * .885, .95, -.4), RED]);                                                              // 소속 표지(문)
      b.push([cyl(.075, .075, .03, s * .6, .93, 2.17, 'z'), LITE], [B(.09, .05, .03, s * .78, .82, 2.17), 0xd08a2a]);  // 전조등·방향등
      b.push([B(.12, .12, .03, s * .75, .9, -2.15), 0x8b1d1d]);                                                         // 후미등
      b.push([B(.05, .16, .12, s * .98, 1.45, .72), DK]);                                                               // 사이드미러
      b.push(tube([s * .82, 1.13, -.62], [s * .82, 1.92, -.62], .035, DK), tube([s * .82, 1.13, -2.02], [s * .82, 1.72, -2.02], .035, DK), tube([s * .82, 1.92, -.62], [s * .82, 1.72, -2.02], .035, DK));   // 롤바
      b.push([B(.42, .1, .42, s * .42, .92, -.12), SEAT], [B(.42, .45, .09, s * .42, 1.12, -.36, -.08), SEAT]);  // 앞좌석
    }
    b.push(tube([.82, 1.92, -.62], [-.82, 1.92, -.62], .035, DK));
    b.push([B(1.62, .1, .5, 0, .92, -1.55), SEAT]);                                                                     // 뒤 벤치
    b.push([B(W, .4, .06, 0, .95, -2.12), OD]);                                                                         // 뒷벽
    b.push([B(1.6, .42, .1, 0, 1.0, .74), OD2]);                                                                        // 계기판
    b.push([new THREE.TorusGeometry(.16, .02, 4, 14).rotateX(-1.1).translate(.42, 1.2, .5), DK]);                     // 핸들
    // 앞유리 틀(약간 뒤로 누움) + 유리
    const wf = [[.86, 1.13, .78], [.86, 1.66, .66], [-.86, 1.66, .66], [-.86, 1.13, .78]];
    b.push(tube(wf[0], wf[1], .03, DK), tube(wf[1], wf[2], .03, DK), tube(wf[2], wf[3], .03, DK));
    b.push([B(1.66, .5, .02, 0, 1.4, .72).rotateX(0), GLS]);
    // 앞면: 그릴·범퍼·견인고리
    b.push([B(.9, .36, .04, 0, .82, 2.17), DK]); for (let i = -3; i <= 3; i++) b.push([B(.035, .3, .02, i * .12, .82, 2.2), OD2]);
    b.push([B(1.9, .16, .16, 0, .5, 2.22), DK], [B(1.86, .14, .14, 0, .55, -2.2), DK]);
    for (const s of [1, -1]) b.push([new THREE.TorusGeometry(.05, .015, 4, 8).translate(s * .55, .48, 2.32), MET]);
    // 뒤: 예비 타이어·기름통·안테나
    b.push([cyl(.38, .38, .24, 0, .98, -2.3, 'z', 14), DK], [cyl(.2, .2, .26, 0, .98, -2.3, 'z', 8), OD2]);
    b.push([B(.16, .45, .32, .72, 1.0, -2.3), OD2]);
    b.push(tube([-.8, 1.13, -2.05], [-.95, 3.1, -2.15], .012, DK));
    b.push([B(1.5, .22, 3.0, 0, .36, -.05), DK]);                                                                       // 하부 그늘
    b.push(...crew(.42, .86, -.18, false));                                                                             // 운전병
    return merge(b) }
  function jeepGun() {   // 포탑 원점 = 기관총 거치대 축(차체 기준 0, 1.72, -1.15)
    const g = [];
    g.push([cyl(.05, .07, .95, 0, -.47, 0), DK]);                                    // 거치 기둥
    g.push([B(.14, .17, .62, 0, .08, .12), DK], [cyl(.03, .03, 1.05, 0, .1, .9, 'z'), DK], [cyl(.045, .045, .12, 0, .1, 1.4, 'z'), DK]);   // 기관부·총열·소염기
    g.push([B(.17, .2, .25, .16, .0, .1), OD2]);                                    // 탄통
    g.push([B(.62, .38, .03, 0, .12, .42), OD2]);                                   // 방탄판
    g.push([B(.08, .1, .2, 0, .04, -.25), DK]);                                     // 손잡이
    return merge(g) }
  const jeepGunner = () => merge(crew(0, -.95, -.55, true));

  // ---------- 장갑차 ----------
  const A = { L: 7.2, W: 2.75, r: .56, az: [2.45, 1.05, -1.05, -2.45], tx: 1.2 };
  function apcGeo() {
    const b = [];
    b.push([side([[-3.58, .58], [2.85, .58], [3.62, 1.28], [3.5, 1.55], [2.05, 2.08], [-3.45, 2.12], [-3.62, 1.85], [-3.62, .95]], 2.3), AP]);   // 차체(앞 경사 장갑)
    for (const s of [1, -1]) {
      b.push([side([[-3.4, 1.3], [3.3, 1.3], [3.25, 1.4], [-3.35, 1.4]], .32, s * 1.29), AP2]);                     // 바퀴 위 펜더 선반
      b.push([side([[-3.4, 1.4], [3.0, 1.4], [2.0, 2.08], [-3.4, 2.08]], .1, s * 1.18).rotateZ(s * .0), AP]);       // 위쪽 옆판
      for (let i = 0; i < 4; i++) b.push([B(.06, .32, 1.0, s * 1.38, 1.12, -2.6 + i * 1.75), AP2]);                  // 옆 장갑판 이음
      b.push([B(.08, .35, .6, s * 1.25, 1.85, -2.6), AP2], [B(.08, .3, .5, s * 1.25, 1.85, -1.6), AP2]);           // 수납함
      b.push([B(.1, .2, .7, s * 1.25, 1.75, .9), DK]);                                                              // 배기 그릴
      b.push([cyl(.09, .09, .05, s * .95, 1.42, 3.5, 'z'), LITE], [B(.28, .26, .05, s * .95, 1.42, 3.55), DK]);    // 전조등+보호망
      b.push([B(.14, .14, .04, s * 1.05, 1.5, -3.63), 0x8b1d1d]);
      b.push([B(.01, .3, .3, s * 1.17, 1.75, 2.2), RED]);                                                           // 소속 표지
      b.push(tube([s * 1.0, 2.1, -3.2], [s * 1.08, 4.2, -3.35], .013, DK));                                         // 안테나
    }
    b.push([B(.55, .08, .6, .55, 2.12, 2.1), AP2], [B(.4, .07, .1, .55, 2.1, 2.45), GLS]);                          // 조종수 해치·잠망경
    b.push([B(1.3, 1.1, .08, 0, 1.3, -3.64), AP2], [B(.08, .5, .08, .5, 1.3, -3.7), DK]);                            // 뒷문·손잡이
    b.push([B(2.3, .2, 6.6, 0, .55, 0), DK]);                                                                       // 하부
    for (const s of [1, -1]) b.push([new THREE.TorusGeometry(.07, .02, 4, 8).translate(s * .7, .75, 3.6), MET]);
    for (const z of [2.0, -.4, -2.6]) b.push([B(.5, .05, .5, 0, 2.15, z), AP2]);                                   // 상판 점검구
    return merge(b) }
  function apcTurret() {   // 원점 = 포탑 링 중심(차체 0, 2.12, .35)
    const t = [];
    t.push([cyl(.95, .95, .14, 0, .07, 0, 'y', 18), AP2]);
    t.push([side([[-1.0, .1], [.85, .1], [1.05, .35], [.8, .62], [-.95, .62], [-1.05, .4]], 1.55), AP]);          // 포탑 몸체(앞 경사)
    t.push([B(.42, .36, .36, 0, .38, 1.12), AP2], [cyl(.07, .07, 2.4, 0, .4, 2.4, 'z'), DK], [cyl(.1, .1, .3, 0, .4, 3.55, 'z'), DK]);   // 포방패·주포·포구
    t.push([cyl(.03, .03, .7, .3, .42, 1.45, 'z'), DK]);                                                            // 공축 기관총
    for (const s of [1, -1]) for (let i = 0; i < 3; i++) t.push([new THREE.CylinderGeometry(.05, .05, .3, 8).rotateX(Math.PI / 2 - .5).translate(s * .85, .5 + i * .09, .5), DK]);   // 연막탄 발사관
    t.push([cyl(.32, .32, .1, -.35, .67, -.3, 'y', 12), AP2], [B(.25, .15, .2, .45, .72, .2), GLS]);              // 전차장 해치·조준경
    t.push([B(1.2, .25, .3, 0, .4, -1.05), AP2]);                                                                   // 뒤 바구니
    return merge(t) }

  // ---------- 바퀴(공용) ----------
  function wheelGeo(r, w, hub) {
    return merge([[cyl(r, r, w, 0, 0, 0, 'x', 16), 0x161717], [cyl(r * .78, r * .78, w + .01, 0, 0, 0, 'x', 16), 0x222322],
      [cyl(r * hub, r * hub, w + .03, 0, 0, 0, 'x', 10), OD2], [cyl(r * .16, r * .16, w + .05, 0, 0, 0, 'x', 6), MET]]) }
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const burnt = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x6a625a });
  const GJ = jeepGeo(), GJG = jeepGun(), GJC = jeepGunner(), GA = apcGeo(), GAT = apcTurret(), GAC = merge(crew(-.35, .12, -.3, true, Math.PI));   // 전차장(상반신이 해치 위로)

  // ---------- 경로 ----------
  const smooth = (p, closed) => {   // 차이킨 2회 → 모서리를 둥글게
    let q = p.map(a => [a[0], a[1]]);
    for (let it = 0; it < 2; it++) { const o = closed ? [] : [q[0]]; const n = q.length - (closed ? 0 : 1);
      for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % q.length]; o.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]) }
      if (!closed) o.push(q[q.length - 1]); q = o }
    const S = [0]; for (let i = 1; i < q.length; i++) S.push(S[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]));
    if (closed) S.push(S[S.length - 1] + Math.hypot(q[0][0] - q[q.length - 1][0], q[0][1] - q[q.length - 1][1]));
    return { q, S, L: S[S.length - 1], closed } };
  const at = (R, s) => { if (R.closed) s = ((s % R.L) + R.L) % R.L; else s = Math.max(0, Math.min(R.L, s));
    let lo = 0, hi = R.S.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (R.S[m] <= s) lo = m; else hi = m }
    const a = R.q[lo], b = R.q[(lo + 1) % R.q.length], k = (s - R.S[lo]) / ((R.S[lo + 1] - R.S[lo]) || 1); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k] };

  // ---------- 차량 생성 ----------
  const list = [], dyn = [];
  function mk(kind, hard, stage) {
    const g = new THREE.Group(); g.rotation.order = 'YXZ'; scene.add(g);
    const body = new THREE.Mesh(kind === 'jeep' ? GJ : GA, mat); body.castShadow = true; body.receiveShadow = true; g.add(body);
    const tur = new THREE.Group(); g.add(tur);
    if (kind === 'jeep') { tur.position.set(0, 1.72, -1.15); tur.add(new THREE.Mesh(GJG, mat)); const gn = new THREE.Mesh(GJC, mat); tur.add(gn) }
    else { tur.position.set(0, 2.12, .35); tur.add(new THREE.Mesh(GAT, mat)); tur.add(new THREE.Mesh(GAC, mat)) }
    tur.children.forEach(m => m.castShadow = true);
    const v = { kind, hard, stage, g, body, tur, x: 0, z: 0, yaw: 0, spd: 0, s: 0, dir: 1, st: 'drive', tt: 0, spin: 0, steer: 0, ph: Math.random() * 6.28, hp: kind === 'apc' ? 100 : 40, hpMax: kind === 'apc' ? 100 : 40, dmg: 0, dead: false, smokeT: 0,
      col: { k: 'obb', mat: 'metal', cx: 0, cz: 0, y0: 0, y1: 0, hx: kind === 'jeep' ? .93 : 1.38, hz: kind === 'jeep' ? 2.15 : 3.6, c: 1, s: 0 } };
    v.col.v = v; dyn.push(v.col); list.push(v); return v }
  for (const S of plan.stages) for (const [arr, hard] of [[S.vehicles, false], [S.hardVehicles, true]]) for (const d of arr) {
    const v = mk(d.k, hard, S.stage);
    if (d.k === 'jeep') { v.R = smooth(d.route.p, d.route.mode === 'loop'); v.s = v.R.L * ((d.start || 0) / Math.max(1, d.route.p.length)); const p = at(v.R, v.s), p2 = at(v.R, v.s + 2); v.x = p[0]; v.z = p[1]; v.yaw = Math.atan2(p2[0] - p[0], p2[1] - p[1]) }
    else { v.x = d.x; v.z = d.z; v.yaw = d.f; v.st = 'park' }
    v.ph2 = Math.random() * 6.28; pose(v, 0); if (hard) v.off = true }   // 어려움 차량: 처음부터 길목에 세워 둠(보이고 막고 부술 수 있음). 어려움이 되면 activate로 작동

  const WJ = wheelGeo(J.r, .3, .42), WA = wheelGeo(A.r, .42, .45);
  const nJ = list.filter(v => v.kind === 'jeep').length, nA = list.length - nJ;
  const IJ = new THREE.InstancedMesh(WJ, mat, Math.max(1, nJ * 4)), IA = new THREE.InstancedMesh(WA, mat, Math.max(1, nA * 8));
  for (const I of [IJ, IA]) { I.castShadow = true; I.frustumCulled = false; scene.add(I) }
  const m4 = new THREE.Matrix4(), mw = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), vp = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);

  function pose(v, dt) {
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw), T = v.kind === 'jeep' ? J : A, fz = v.kind === 'jeep' ? J.fz : A.az[0], rz = v.kind === 'jeep' ? J.rz : A.az[3], tx = T.tx;
    const P = (lx, lz) => hAt(v.x + lx * c + lz * s, v.z - lx * s + lz * c);
    const hf = (P(tx, fz) + P(-tx, fz)) / 2, hr = (P(tx, rz) + P(-tx, rz)) / 2, hl = (P(tx, fz) + P(tx, rz)) / 2, hR = (P(-tx, fz) + P(-tx, rz)) / 2;
    const y = (hf + hr) / 2;
    v.g.position.set(v.x - OX, y, v.z - OZ); v.g.rotation.set(-Math.atan2(hf - hr, fz - rz), v.yaw, Math.atan2(hl - hR, 2 * tx));
    // 순찰차 판정 상단 1.25→1.7 m: 근거리에서 총알이 차체 위로 지나가던 문제 보정 (화면 모델은 그대로)
    const k = v.col; k.cx = v.x; k.cz = v.z; k.y0 = y + .3; k.y1 = y + (v.kind === 'jeep' ? 1.7 : 2.15); k.c = Math.cos(v.yaw); k.s = Math.sin(v.yaw) }

  function drive(v, dt) {
    const R = v.R; v.tt -= dt;
    if (v.st === 'stop') { v.spd = Math.max(0, v.spd - 4 * dt); if (v.tt <= 0) { v.st = 'turn'; v.tt = 3.2; v.y0 = v.yaw } return }
    if (v.st === 'turn') { v.yaw = v.y0 + Math.PI * (1 - Math.max(0, v.tt) / 3.2); v.steer = .5; if (v.tt <= 0) { v.dir = -v.dir; v.st = 'drive'; v.yaw = v.y0 + Math.PI } return }
    // 앞쪽 8 m 사이의 방향 변화로 목표 속도
    const a0 = at(R, v.s), a1 = at(R, v.s + v.dir * 4), a2 = at(R, v.s + v.dir * 10);
    const h1 = Math.atan2(a1[0] - a0[0], a1[1] - a0[1]), h2 = Math.atan2(a2[0] - a1[0], a2[1] - a1[1]); let dh = Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1));
    // 경계 상태: 속도를 약 2.8~7 m/s 사이로 주기적으로 늘였다 줄임(순찰차 기동 변화)
    const pulse = v.alert ? .4 + .6 * (.5 + .5 * Math.sin(performance.now() / 1400 + (v.ph || 0))) : 1;
    const tgt = 7 * pulse * (1 - Math.min(.7, Math.abs(dh) / 1.2));
    v.spd += Math.max(-4 * dt, Math.min(2 * dt, tgt - v.spd));
    v.s += v.dir * v.spd * dt;
    if (!R.closed && (v.s <= 0 || v.s >= R.L)) { v.s = Math.max(0, Math.min(R.L, v.s)); v.st = 'stop'; v.tt = v.alert ? .6 : 2.5; return }
    const p = at(R, v.s), ah = at(R, v.s + v.dir * 3);
    const want = Math.atan2(ah[0] - p[0], ah[1] - p[1]); let d = Math.atan2(Math.sin(want - v.yaw), Math.cos(want - v.yaw));
    v.yaw += Math.max(-1.4 * dt, Math.min(1.4 * dt, d * Math.min(1, dt * 6))); v.steer = Math.max(-.5, Math.min(.5, d * 2.2));
    v.x = p[0]; v.z = p[1] }

  const tmpP = new THREE.Vector3();
  let tAll = 0, FX = null;
  function update(dt, cam) {
    tAll += dt; let ij = 0, ia = 0;
    for (const v of list) {
      const far = !!(cam && Math.hypot(v.x - OX - cam.x, v.z - OZ - cam.z) > 700);
      const turn = (want) => { let d = Math.atan2(Math.sin(want - v.tur.rotation.y), Math.cos(want - v.tur.rotation.y)); v.tur.rotation.y += Math.max(-1.6 * dt, Math.min(1.6 * dt, d)) };
      if (v.off) { } else if (!v.dead) {
        if (v.kind === 'jeep') { if (v.net) { } else if (v.hold) v.spd = Math.max(0, v.spd - 5 * dt); else drive(v, dt); v.spin += v.spd * v.dir * dt / J.r; turn(v.aimYaw != null ? v.aimYaw : Math.sin(tAll * .35 + v.ph) * .9) }
        else turn(v.aimYaw != null ? v.aimYaw : Math.sin(tAll * .18 + v.ph) * 1.1 + Math.sin(tAll * .05 + v.ph2) * .6)
        if (FX && !far && v.dmg >= .5) { v.sm = (v.sm || 0) - dt; if (v.sm <= 0) { v.sm = .35; tmpP.set(v.x - OX, v.col.y1 + .1, v.z - OZ); FX.smoke(tmpP, false) } }   // 손상 연기
      } else if (FX && v.smokeT > 0) { v.smokeT -= dt; v.sm = (v.sm || 0) - dt; if (v.sm <= 0 && !far) { v.sm = v.smokeT > 18 ? .12 : .25; tmpP.set(v.x - OX, v.col.y1 + .2, v.z - OZ); FX.smoke(tmpP, v.smokeT > 18) } }
      v.g.visible = !far; if (!far && (v.kind !== 'jeep' || !v.dead || dt === 0)) pose(v, dt);
      // 바퀴
      v.g.updateMatrix(); const T = v.kind === 'jeep' ? J : A, zs = v.kind === 'jeep' ? [J.fz, J.rz] : A.az;
      for (let zi = 0; zi < zs.length; zi++) for (const sx of [1, -1]) {
        const st = zi === 0 || (v.kind === 'apc' && zi === 1) ? v.steer * (zi === 0 ? 1 : .6) : 0;
        e.set(v.spin, st, 0); q.setFromEuler(e); vp.set(sx * T.tx, T.r, zs[zi]);
        m4.compose(vp, q, one); mw.multiplyMatrices(v.g.matrix, m4); if (far) mw.makeScale(0, 0, 0);
        if (v.kind === 'jeep') IJ.setMatrixAt(ij++, mw); else IA.setMatrixAt(ia++, mw) } }
    IJ.instanceMatrix.needsUpdate = true; IA.instanceMatrix.needsUpdate = true }

  // 폭발: p = 세계 좌표
  function blast(p, explode) {
    const out = [];
    for (const v of list) { if (v.dead) continue; const d = Math.hypot(v.x - OX - p.x, v.z - OZ - p.z);
      if (v.kind === 'jeep' ? d < 6 : d < 5) { v.hp -= v.kind === 'jeep' ? 40 : 50; v.dmg = 1 - Math.max(0, v.hp) / v.hpMax; if (v.hp <= 0) { kill(v, explode); out.push(v) } } }
    return out }
  // 총알 1발 = 1. 순찰차 40발, 장갑차 100발 격파. 수류탄: 순찰차 1발, 장갑차 2발. 절반 손상부터 연기
  function shot(v, explode) { if (v.dead) return false; v.hp--; v.dmg = 1 - Math.max(0, v.hp) / v.hpMax; if (v.hp <= 0) { kill(v, explode); return true } return false }
  function kill(v, explode) {
    v.dead = true; v.dmg = 1; v.spd = 0; v.smokeT = 25; v.body.material = burnt; v.tur.children.forEach((m, i) => { if (i === 1) m.visible = false; else m.material = burnt });
    v.tur.rotation.z = .25; v.tur.rotation.x = v.kind === 'jeep' ? .5 : -.12;
    setTimeout(() => { if (explode) { tmpP.set(v.x - OX, v.col.y1 - .3, v.z - OZ); explode(tmpP) } }, 380) }
  function activate(v) { if (!v.off) return; v.off = false; pose(v, 0) }
  return { list, dyn, update, blast, shot, activate, kill: v => kill(v, null), setFX: f => FX = f, counts: () => ({ jeep: nJ, apc: nA }) } }

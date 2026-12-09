/* 픽셀 프론트 — 병사 (스키닝 메시 + 애니메이션 클립 섞기)
   - 뼈대 18개(Mixamo식 이름: Hips, Spine, Spine1, Neck, Head, LeftArm …). 나중에 모션캡처 glTF 클립으로 바꿔 끼울 수 있게 맞춤
   - 하체(이동)·상체(호흡·투척)·전신(구르기·쓰러짐) 클립을 AnimationMixer로 0.2~0.3초씩 섞어 전환
   - 이동 속도에 맞춰 재생 속도를 바꿔 발 미끄러짐을 줄이고, 옆걸음·뒷걸음은 골반을 돌리고 상체는 조준 방향 유지
   - 두 손은 2관절 IK로 총에 붙임(사격 반동·재장전·조준 전환 때도 손이 총에서 떨어지지 않음) */
export function Soldiers(THREE, scene, groundY) {
  const KIT = {
    player: { uni: 0x4f6b3a, dark: 0x3c5230, helm: 0x44582f, band: 0xffd23a, patch: 0xffd23a, skin: 0xd9ab84, gait: 0xa8936c, nvg: 1, mask: null, arm: null, gun: 0x1c1c1e },
    p1: { uni: 0x2d5f9e, dark: 0x22487a, helm: 0x2a4f80, band: 0x3fc0ff, patch: 0x3fc0ff, skin: 0xd9ab84, gait: 0x6c7f9a, nvg: 1, mask: null, arm: null, gun: 0x1c1c1e },
    p2: { uni: 0x60417e, dark: 0x4a3162, helm: 0x50366a, band: 0xd27aff, patch: 0xd27aff, skin: 0xd9ab84, gait: 0x8a7a9a, nvg: 1, mask: null, arm: null, gun: 0x1c1c1e },
    p3: { uni: 0x8a5a2a, dark: 0x6a4420, helm: 0x744c24, band: 0xff8a3c, patch: 0xff8a3c, skin: 0xd9ab84, gait: 0xa8936c, nvg: 1, mask: null, arm: null, gun: 0x1c1c1e },
    rifle: { uni: 0x4d5a66, dark: 0x3a444e, helm: 0x1c1f24, band: null, patch: null, skin: 0xc89f7c, gait: 0x2a2a2e, mask: 0x2a2a2e, arm: 0xe0262a, gun: 0x161618 },
    mg: { uni: 0x4a5560, dark: 0x343c44, helm: 0x1c1f24, band: null, patch: null, skin: 0xc89f7c, gait: 0x2a2a2e, mask: 0x2a2a2e, arm: 0xe0262a, gun: 0x161618, big: 1 },
    sniper: { uni: 0x565c4a, dark: 0x41473a, helm: null, boonie: 0x4b5240, skin: 0xc89f7c, gait: 0x3a3f33, mask: null, arm: 0xe0262a, gun: 0x1a1a1c, snp: 1 },
    gren: { uni: 0x4d5a66, dark: 0x3a444e, helm: 0x1c1f24, band: null, patch: null, skin: 0xc89f7c, gait: 0x2a2a2e, mask: 0x2a2a2e, arm: 0xe0262a, gun: 0x161618, gren: 1 },
    cmd: { uni: 0x55606c, dark: 0x3e4752, helm: null, beret: 0x8a1a1a, skin: 0xc89f7c, mask: null, arm: 0xe0262a, gun: 0x161618 } };
  /* ---------- 뼈대 정의 (기본 자세, 앞 = +z, 왼쪽 = +x) ---------- */
  const BDEF = [['Hips', null, 0, .95, 0], ['Spine', 'Hips', 0, .1, 0], ['Spine1', 'Spine', 0, .2, 0], ['Neck', 'Spine1', 0, .27, 0], ['Head', 'Neck', 0, .08, 0],
    ['LeftArm', 'Spine1', .2, .22, 0], ['LeftForeArm', 'LeftArm', 0, -.29, 0], ['LeftHand', 'LeftForeArm', 0, -.26, 0],
    ['RightArm', 'Spine1', -.2, .22, 0], ['RightForeArm', 'RightArm', 0, -.29, 0], ['RightHand', 'RightForeArm', 0, -.26, 0],
    ['LeftUpLeg', 'Hips', .1, -.04, 0], ['LeftLeg', 'LeftUpLeg', 0, -.43, 0], ['LeftFoot', 'LeftLeg', 0, -.4, 0],
    ['RightUpLeg', 'Hips', -.1, -.04, 0], ['RightLeg', 'RightUpLeg', 0, -.43, 0], ['RightFoot', 'RightLeg', 0, -.4, 0]];
  const BI = {}; BDEF.forEach((d, i) => BI[d[0]] = i);
  const REST = {}; for (const [n, p, x, y, z] of BDEF) { const pp = p ? REST[p] : [0, 0, 0]; REST[n] = [pp[0] + x, pp[1] + y, pp[2] + z] }
  const ARM_U = .29, ARM_F = .26, PI2 = Math.PI * 2;
  /* ---------- 몸 메시 (종류별 1개, 병사끼리 공유) ---------- */
  const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  function buildGeo(K) {
    const P = [], N = [], C = [], SI = [], SW = [];
    const col = new THREE.Color();
    function add(g, color, w) {   // w(i, pos) → [[뼈, 가중]…]
      g = g.index ? g.toNonIndexed() : g; const pa = g.attributes.position, na = g.attributes.normal; col.setHex(color);
      for (let i = 0; i < pa.count; i++) {
        P.push(pa.getX(i), pa.getY(i), pa.getZ(i)); N.push(na.getX(i), na.getY(i), na.getZ(i)); C.push(col.r, col.g, col.b);
        const ws = w(i, pa); const si = [0, 0, 0, 0], sw = [0, 0, 0, 0]; ws.forEach(([b, v], k) => { si[k] = BI[b]; sw[k] = v }); SI.push(...si); SW.push(...sw) } }
    const box = (bone, c, s, color, rx = 0) => { const g = new THREE.BoxGeometry(s[0], s[1], s[2]); if (rx) g.rotateX(rx); g.translate(c[0], c[1], c[2]); add(g, color, () => [[bone, 1]]) };
    // 관절 사이 원기둥: 윗고리는 부모와 반반 섞어 굽힐 때 이음매가 갈라지지 않게
    const seg = (bone, parent, p0, p1, r0, r1, color, sides = 6) => {
      const a = V3(p0), b = V3(p1), L = a.distanceTo(b); const g = new THREE.CylinderGeometry(r0, r1, L, sides, 2); g.translate(0, -L / 2, 0);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), b.clone().sub(a).normalize()); g.applyQuaternion(q); g.translate(a.x, a.y, a.z);
      const gi = g.toNonIndexed(), raw = new THREE.CylinderGeometry(r0, r1, L, sides, 2).translate(0, -L / 2, 0).toNonIndexed().attributes.position;
      add(gi, color, (i) => (parent && raw.getY(i) > -1e-3) ? [[bone, .5], [parent, .5]] : [[bone, 1]]) };
    const R = REST, s = (n, dx = 0, dy = 0, dz = 0) => [R[n][0] + dx, R[n][1] + dy, R[n][2] + dz];
    // 몸통
    box('Hips', s('Hips', 0, -.03), [.36, .2, .22], K.dark);
    box('Spine', s('Spine', 0, .06), [.33, .2, .2], K.uni);
    box('Spine1', s('Spine1', 0, .09), [.42, .32, .24], K.uni);
    box('Spine1', s('Spine1', 0, .06, .005), [.46, .27, .29], K.dark);                 // 조끼
    box('Spine1', s('Spine1', 0, .09, -.2), [.32, .3, .14], 0x4a3c28);                 // 배낭
    box('Spine1', s('Spine1', 0, -.04, .16), [.3, .07, .04], 0x2f2a22);                // 탄입대
    if (K.gren) { for (const dx of [-.15, -.05, .05, .15]) { add(new THREE.SphereGeometry(.042, 8, 6).scale(1, 1.25, 1).translate(...s('Spine1', dx, .03, .19)), 0x4a5a32, () => [['Spine1', 1]]);   // 가슴 수류탄 4개
        box('Spine1', s('Spine1', dx, .09, .19), [.02, .03, .02], 0x8a8a80) }
      box('Spine1', s('Spine1', 0, -.04, .17), [.42, .06, .04], 0x2f2a22) }                            // 수류탄 띠
    else for (const dx of [-.1, 0, .1]) box('Spine1', s('Spine1', dx, .0, .165), [.075, .11, .05], K.dark);   // 탄창 주머니
    seg('Neck', 'Spine1', s('Neck'), s('Head'), .055, .055, K.skin);
    // 머리 — 둥근 두상 + 고컷 헬멧·헤드셋·고글·넥게이터 (참고: 게임개발/전투요원.png·전투요원2.png 워리어플랫폼)
    const H = s('Head'), hb = (g, c) => add(g, c, () => [['Head', 1]]);
    const sph = (r, sx, sy, sz, c, ws = 10, hs = 8, t0 = 0, tl = Math.PI) => { const g = new THREE.SphereGeometry(r, ws, hs, 0, PI2, t0, tl); g.scale(sx, sy, sz); g.translate(c[0], c[1], c[2]); return g };
    const cylH = (r0, r1, h, c, col, rot = null, sides = 10, open = false, th0 = 0, thL = PI2) => { const g = new THREE.CylinderGeometry(r0, r1, h, sides, 1, open, th0, thL); if (rot) g.rotateZ(rot); g.translate(c[0], c[1], c[2]); hb(g, col) };
    hb(sph(.118, 1, 1.12, 1.06, [H[0], H[1] + .125, H[2] + .005]), K.skin);                               // 두상(달걀형)
    hb(sph(.03, 1, 1.2, 1, [H[0], H[1] + .115, H[2] + .125], 6, 4), K.skin);                              // 코
    // 넥게이터: 코 아래 얼굴과 목을 감쌈(앞쪽이 살짝 볼록)
    if (K.gait) { cylH(.112, .1, .12, [H[0], H[1] + .045, H[2] + .012], K.gait, null, 12);
      hb(sph(.122, 1, .55, 1.08, [H[0], H[1] + .085, H[2] + .01], 12, 6, Math.PI * .45, Math.PI * .55), K.gait) }
    else box('Head', [H[0], H[1] + .06, H[2] + .118], [.05, .012, .01], 0x8a5a48);              // 입
    // 고글: 앞쪽 반원 띠 + 렌즈
    cylH(.127, .127, .048, [H[0], H[1] + .148, H[2] + .008], 0x15171a, null, 14, true, -Math.PI * .5, Math.PI);
    cylH(.13, .13, .036, [H[0], H[1] + .148, H[2] + .008], 0x3d4650, null, 14, true, -Math.PI * .28, Math.PI * .56);
    if (K.helm) {
      hb(sph(.152, 1, .92, 1.06, [H[0], H[1] + .175, H[2] - .006], 14, 7, 0, Math.PI * .5), K.helm);    // 고컷 헬멧 돔
      cylH(.153, .153, .05, [H[0], H[1] + .165, H[2] - .006], K.helm, null, 14, true, Math.PI * .62, Math.PI * .76);   // 뒤·옆 테두리
      for (const sx of [1, -1]) {
        box('Head', [H[0] + sx * .148, H[1] + .19, H[2] - .01], [.022, .03, .17], 0x2a2c2e);             // 옆 레일
        cylH(.05, .05, .045, [H[0] + sx * .128, H[1] + .125, H[2] - .005], 0x26282a, Math.PI / 2, 10);   // 헤드셋 귀덮개
      }
      cylH(.012, .012, .27, [H[0], H[1] + .255, H[2] - .005], 0x26282a, Math.PI / 2, 6);               // 헤드셋 밴드
      box('Head', [H[0], H[1] + .25, H[2] + .135], [.07, .05, .035], 0x2a2c2e);                          // 야투경 마운트
      if (K.nvg) for (const sx of [1, -1]) { const g = new THREE.CylinderGeometry(.022, .026, .08, 8); g.rotateX(Math.PI / 2); g.translate(H[0] + sx * .035, H[1] + .29, H[2] + .14); hb(g, 0x1c1d1f) }   // 올린 야투경
      if (K.band) cylH(.154, .154, .03, [H[0], H[1] + .2, H[2] - .006], K.band, null, 14, true, Math.PI * .7, Math.PI * .6);   // 아군 식별띠(뒤)
    }
    if (K.boonie) { cylH(.24, .24, .014, [H[0], H[1] + .2, H[2] - .005], K.boonie, null, 16); cylH(.13, .14, .09, [H[0], H[1] + .25, H[2] - .005], K.boonie, null, 14);   // 정글모(챙 + 몸통)
      for (let i = 0; i < 10; i++) { const a = i / 10 * PI2; box('Head', [H[0] + Math.cos(a) * .2, H[1] + .17, H[2] + Math.sin(a) * .2], [.03, .07, .018], i % 2 ? 0x5b6a3e : 0x6d6446) } }   // 위장 끈
    if (K.beret) { const g = sph(.15, 1, .38, 1.02, [0, 0, 0], 12, 5); g.rotateZ(-.14); g.translate(H[0] + .02, H[1] + .225, H[2] - .01); hb(g, K.beret); box('Head', [H[0] - .1, H[1] + .23, H[2] + .06], [.03, .04, .025], 0xd4b14a) }   // 베레모 + 모표
    // 팔
    for (const [S, sx] of [['Left', 1], ['Right', -1]]) {
      seg(S + 'Arm', 'Spine1', s(S + 'Arm'), s(S + 'ForeArm'), .075, .066, K.uni);
      seg(S + 'ForeArm', S + 'Arm', s(S + 'ForeArm'), s(S + 'Hand'), .066, .052, K.uni);
      box(S + 'Hand', s(S + 'Hand', 0, -.04), [.08, .1, .09], K.helm ? 0x1d1e20 : K.skin);   // 전술장갑
      box(S + 'ForeArm', s(S + 'ForeArm', 0, -.01, -.015), [.11, .08, .1], 0x2a2c2e);       // 팔꿈치 보호대
      if (S === 'Left' && K.arm) seg(S + 'Arm', null, s(S + 'Arm', 0, -.08), s(S + 'Arm', 0, -.15), .083, .08, K.arm);
      if (K.patch) seg(S + 'Arm', null, s(S + 'Arm', 0, -.06), s(S + 'Arm', 0, -.12), .082, .079, K.patch);
      box(S + 'Arm', s(S + 'Arm', 0, .01), [.15, .07, .17], K.dark);              // 어깨 패드
      // 다리
      seg(S + 'UpLeg', 'Hips', s(S + 'UpLeg'), s(S + 'Leg'), .1, .08, K.uni);
      seg(S + 'Leg', S + 'UpLeg', s(S + 'Leg'), s(S + 'Foot'), .08, .066, K.dark);
      box(S + 'UpLeg', s(S + 'UpLeg', sx * .09, -.2), [.05, .12, .1], K.dark);     // 허벅지 주머니
      box(S + 'Foot', s(S + 'Foot', 0, -.035, .05), [.13, .1, .26], K.helm === 0x44582f ? 0x6e5a40 : 0x1a1a1a);   // 전투화
      box(S + 'Leg', s(S + 'Leg', 0, -.04, .06), [.13, .12, .06], 0x2a2c2e);                    // 무릎 보호대
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 2.2); return g }
  function buildGun(K) {   // 총 하나(로컬: 손잡이 0, 앞 +z)
    const parts = []; const bx = (c, s, color) => { const g = new THREE.BoxGeometry(...s).translate(...c).toNonIndexed(); const n = g.attributes.position.count, cc = new THREE.Color(color), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([cc.r, cc.g, cc.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(g) };
    const big = K.big ? 1.25 : 1;
    if (K.snp) {   // 볼트액션 저격총: 긴 총열 + 큰 조준경 + 노리쇠 손잡이 + 접은 양각대
      bx([0, .02, .14], [.065, .09, .66], K.gun); bx([0, .02, .62], [.032, .032, .5], K.gun); bx([0, .02, .9], [.045, .045, .07], K.gun);
      bx([0, -.07, .02], [.05, .14, .07], K.gun); bx([0, -.06, .14], [.05, .08, .06], 0x2a2a2c); bx([0, .0, -.27], [.06, .13, .26], 0x4a3a26);
      bx([0, .115, .1], [.05, .05, .34], 0x202022); bx([0, .115, .29], [.07, .07, .05], 0x202022); bx([0, .115, -.09], [.06, .06, .04], 0x202022);
      bx([0, .07, .06], [.03, .04, .03], 0x2a2a2c); bx([0, .07, .19], [.03, .04, .03], 0x2a2a2c); bx([-.055, .04, -.02], [.06, .018, .018], 0x2a2a2c);
      bx([.02, -.03, .5], [.015, .015, .22], K.gun); bx([-.02, -.03, .5], [.015, .015, .22], K.gun);
      return BufferGeometryUtilsMerge(parts) }
    bx([0, .02, .12], [.07 * big, .1 * big, .62 * big], K.gun); bx([0, .02, .5 * big], [.04, .04, .22], K.gun);        // 몸통·총열
    bx([0, -.07, .02], [.05, .14, .07], K.gun); bx([0, -.09, .12], [.05, .16, .07], 0x2a2a2c);                           // 손잡이·탄창
    bx([0, .0, -.27], [.06, .11, .24], 0x3a2a1e); bx([0, .1, .1], [.035, .05, .14], 0x2a2a2c);                           // 개머리·조준경
    if (K.big) bx([0, -.12, .45], [.14, .03, .03], K.gun);                                                                  // 양각대
    const m = (BufferGeometryUtilsMerge(parts)); return m }
  function BufferGeometryUtilsMerge(gs) { const P = [], N = [], C = []; for (const g of gs) { P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); C.push(...g.attributes.color.array) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g }
  const GEO = {}, GUN = {}; for (const k in KIT) { GEO[k] = buildGeo(KIT[k]); GUN[k] = buildGun(KIT[k]) }
  const bodyMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const olMat = new THREE.MeshBasicMaterial({ color: 0x0c0c10, side: THREE.BackSide });
  olMat.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = vec3( position ) + normal * 0.022;') };
  /* ---------- 애니메이션 클립 (함수를 1/24초 간격 키로 굽기) ---------- */
  const LOW = ['Hips', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
  const UP = ['Spine', 'Spine1', 'Neck', 'Head'];
  const ARMS = ['LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm'];
  const e2q = new THREE.Euler(), qq = new THREE.Quaternion();
  function bake(name, dur, fn, bones, loop, withPos) {
    const n = Math.max(2, Math.round(dur * 24)) + 1, times = [], vals = {}, pos = [];
    for (const b of bones) vals[b] = [];
    for (let k = 0; k < n; k++) { const t = k / (n - 1) * dur; times.push(t); const o = fn(loop ? t / dur : t);
      for (const b of bones) { const r = o[b] || [0, 0, 0]; e2q.set(r[0], r[1], r[2], 'YXZ'); qq.setFromEuler(e2q); vals[b].push(qq.x, qq.y, qq.z, qq.w) }
      if (withPos) { const p = o.hp || [0, 0, 0]; pos.push(p[0], REST.Hips[1] + p[1], p[2]) } }
    const tracks = bones.map(b => new THREE.QuaternionKeyframeTrack(b + '.quaternion', times, vals[b]));
    if (withPos) tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, pos));
    return new THREE.AnimationClip(name, dur, tracks) }
  const TAU = Math.PI * 2, S = Math.sin, Co = Math.cos, cl = (v, a, b) => Math.max(a, Math.min(b, v)), sm = t => t * t * (3 - 2 * t);
  // 걷기·뛰기·숙여걷기 한 주기(p: 0~1). 허벅지 +x 회전 = 발이 뒤로
  function gait(A, knee, bob, crouch, lean, run) {
    return p => { const o = {}; const legs = [['Left', 0], ['Right', .5]];
      for (const [Sd, off] of legs) { const ph = TAU * (p + off), sw = S(ph);
        const swing = Math.max(0, Co(ph)); // 앞으로 내딛는 구간
        const th = -A * sw - crouch * .95 + (run ? -.15 : 0);
        const kn = crouch * 1.55 + knee * Math.pow(swing, 1.4) + .12 + (run ? .35 * Math.max(0, -sw) : 0);
        const ft = -(th + kn) * .85 + (sw < -.6 ? .25 * (-.6 - sw) * 3 : 0);
        o[Sd + 'UpLeg'] = [th, 0, 0]; o[Sd + 'Leg'] = [kn, 0, 0]; o[Sd + 'Foot'] = [ft, 0, 0] }
      const yaw = .09 * S(TAU * p), roll = .05 * S(TAU * p);
      o.Hips = [lean + crouch * .25, yaw, roll]; o.hp = [0, -crouch * .33 - bob * (.5 + .5 * Co(TAU * 2 * p)), 0];
      return o } }
  const idleLow = p => ({ Hips: [0, .03 * S(TAU * p), 0], hp: [.012 * S(TAU * p), -.01 - .006 * S(TAU * 2 * p), 0], LeftUpLeg: [-.05, .12, .06], LeftLeg: [.12, 0, 0], LeftFoot: [-.07, -.1, 0], RightUpLeg: [.08, -.05, -.03], RightLeg: [.07, 0, 0], RightFoot: [-.15, 0, 0] });
  const cidleLow = p => ({ Hips: [.25, 0, 0], hp: [0, -.38 - .008 * S(TAU * p), 0], LeftUpLeg: [-1.25, .1, .05], LeftLeg: [1.75, 0, 0], LeftFoot: [-.5, 0, 0], RightUpLeg: [-.35, -.1, -.08], RightLeg: [1.95, 0, 0], RightFoot: [-.1, 0, 0] });
  const breath = p => ({ Spine: [.02 * S(TAU * p), 0, 0], Spine1: [.025 * S(TAU * p + 1), 0, 0], Neck: [0, 0, 0], Head: [-.03 * S(TAU * p + 2), .05 * S(TAU * p * .5), 0] });
  const throwUp = t => { const k = t / 1.0; const wind = sm(cl(k / .35, 0, 1)), rel = sm(cl((k - .35) / .2, 0, 1)), back = sm(cl((k - .6) / .4, 0, 1));
    const ry = .55 * wind - 1.0 * rel + .45 * back;
    return { Spine: [-.15 * wind + .35 * rel - .2 * back, ry * .5, 0], Spine1: [-.1 * wind + .25 * rel - .15 * back, ry * .5, 0], Neck: [0, -ry * .6, 0], Head: [.05, -ry * .3, 0],
      RightArm: [2.5 * wind + (4.41 - 2.5) * rel - (4.41 - .3) * back * 0, -.2 * wind, -.35 * wind + .2 * rel], RightForeArm: [-1.3 * wind + 1.2 * rel + .1, 0, 0],
      LeftArm: [-.9, .2, .4], LeftForeArm: [-.6, 0, 0] } };
  // 구르기: 몸을 웅크린 덩어리의 중심을 축으로 한 바퀴(엉덩이 축으로 돌리면 머리가 땅을 뚫고 빙글 도는 것처럼 보임)
  const rollFull = t => { const k = cl(t / .75, 0, 1), u = Math.pow(Math.sin(Math.PI * k), .6), th = TAU * sm(cl((k - .1) / .78, 0, 1));
    const oy = .06 * Math.cos(th) + .35 * Math.sin(th), oz = .06 * Math.sin(th) - .35 * Math.cos(th);
    return { Hips: [th, 0, 0], hp: [0, u * (-.45 + oy - .06), u * (oz + .35)],
      LeftUpLeg: [-2.0 * u - .05, 0, .05], RightUpLeg: [-1.85 * u - .05, 0, -.05], LeftLeg: [2.3 * u + .08, 0, 0], RightLeg: [2.2 * u + .08, 0, 0], LeftFoot: [-.4 * u, 0, 0], RightFoot: [-.4 * u, 0, 0],
      Spine: [.9 * u, 0, 0], Spine1: [.6 * u, 0, 0], Neck: [.5 * u, 0, 0], Head: [.15 * u, 0, 0] } };
  const dieFull = t => { const k = cl(t / 1.1, 0, 1), a = sm(cl(k / .35, 0, 1)), b = sm(cl((k - .25) / .55, 0, 1)), c = cl((k - .7) / .3, 0, 1);
    const bounce = .08 * S(Math.PI * c) * (1 - c);
    return { Hips: [-1.45 * b + .25 * a * (1 - b), .25 * b, .12 * b], hp: [.05 * b, -.18 * a - .6 * b + bounce, -.55 * b],
      LeftUpLeg: [-.35 * a - .6 * b, 0, .1 * b], LeftLeg: [.9 * a * (1 - b) + .25 * b, 0, 0], LeftFoot: [-.2, 0, 0], RightUpLeg: [-.1 * a - .2 * b, 0, -.15 * b], RightLeg: [.6 * a * (1 - b) + .4 * b, 0, 0], RightFoot: [-.3, 0, 0],
      Spine: [.2 * a - .25 * b, 0, 0], Spine1: [.1 * a - .2 * b, .1 * b, 0], Neck: [-.2 * b, 0, 0], Head: [-.3 * b + bounce, .4 * b, 0],
      LeftArm: [-.6 * a - .9 * b, 0, .5 + 1.0 * b], LeftForeArm: [-.8 * (1 - b), 0, 0], RightArm: [-.8 * a - .6 * b, 0, -.4 - 1.1 * b], RightForeArm: [-1.0 * (1 - b) - .2, 0, 0] } };
  // 앞으로 엎어짐: 무릎이 먼저 꺾이고 상체가 앞으로 숙여지며 두 팔을 앞으로 뻗어 짚음, 얼굴은 옆으로
  const dieFwd = t => { const k = cl(t / 1.0, 0, 1), a = sm(cl(k / .3, 0, 1)), b = sm(cl((k - .2) / .55, 0, 1)), c = cl((k - .7) / .3, 0, 1), bounce = .06 * S(Math.PI * c) * (1 - c);
    return { Hips: [1.48 * b + .2 * a * (1 - b), -.15 * b, .08 * b], hp: [-.04 * b, -.22 * a * (1 - b) - .74 * b + bounce, .62 * b],
      LeftUpLeg: [-.55 * a * (1 - b) + .05 * b, 0, .12 * b], LeftLeg: [1.2 * a * (1 - b) + .2 * b, 0, 0], LeftFoot: [.5 * b, 0, 0], RightUpLeg: [-.3 * a * (1 - b) - .12 * b, 0, -.1 * b], RightLeg: [.8 * a * (1 - b) + .45 * b, 0, 0], RightFoot: [.5 * b, 0, 0],
      Spine: [.25 * a - .1 * b, 0, 0], Spine1: [.15 * a - .1 * b, -.1 * b, 0], Neck: [-.45 * b, 0, 0], Head: [-.2 * b + bounce, 1.0 * b, 0],
      LeftArm: [-.9 * a - 1.5 * b, 0, .3 + .5 * b], LeftForeArm: [-.9 * (1 - b) - .4 * b, 0, 0], RightArm: [-1.1 * a - .9 * b, 0, -.3 - .8 * b], RightForeArm: [-.7 * (1 - b) - .6 * b, 0, 0] } };
  // 옆으로 쓰러짐(sg = +1: 왼쪽(+x) / -1: 오른쪽): 쓰러지는 쪽 무릎이 꺾이고 몸이 옆으로 누움, 위쪽 팔은 몸 위로 늘어짐
  const dieSide = sg => t => { const k = cl(t / 1.05, 0, 1), a = sm(cl(k / .3, 0, 1)), b = sm(cl((k - .2) / .55, 0, 1)), c = cl((k - .7) / .3, 0, 1), bounce = .06 * S(Math.PI * c) * (1 - c);
    const L = sg > 0 ? 'Left' : 'Right', U = sg > 0 ? 'Right' : 'Left';   // L: 땅 쪽, U: 위쪽
    const o = { Hips: [.15 * a * (1 - b) + .2 * b, .25 * sg * b, -1.5 * sg * b], hp: [.55 * sg * b, -.2 * a * (1 - b) - .74 * b + bounce, .05 * b],
      Spine: [.15 * a, 0, .12 * sg * b], Spine1: [.1 * a + .15 * b, 0, .1 * sg * b], Neck: [.1 * b, 0, .35 * sg * b], Head: [.1 * b, -.3 * sg * b, .25 * sg * b + bounce * sg] };
    o[L + 'UpLeg'] = [-.5 * a * (1 - b) - .35 * b, 0, .1 * sg * b]; o[L + 'Leg'] = [1.1 * a * (1 - b) + .7 * b, 0, 0]; o[L + 'Foot'] = [-.2, 0, 0];
    o[U + 'UpLeg'] = [-.2 * a * (1 - b) - .6 * b, 0, -.05 * sg * b]; o[U + 'Leg'] = [.5 * a * (1 - b) + .9 * b, 0, 0]; o[U + 'Foot'] = [-.3, 0, 0];
    o[L + 'Arm'] = [-.6 * a - 1.2 * b, 0, sg * (.4 + .9 * b)]; o[L + 'ForeArm'] = [-.6 * (1 - b) - .3 * b, 0, 0];
    o[U + 'Arm'] = [-.5 * a - .9 * b, 0, -sg * (.2 - .5 * b)]; o[U + 'ForeArm'] = [-.9 * (1 - b) - .9 * b, 0, 0];
    return o };
  const CLIPS = {
    idle: [bake('idle', 3.2, idleLow, LOW, true, true), 0],
    walk: [bake('walk', 1.05, gait(.48, .95, .035, 0, .04, 0), LOW, true, true), 1.45],
    run: [bake('run', .68, gait(.78, 1.55, .06, 0, .16, 1), LOW, true, true), 4.6],
    cidle: [bake('cidle', 3.0, cidleLow, LOW, true, true), 0],
    cwalk: [bake('cwalk', 1.2, gait(.36, .55, .02, 1, .05, 0), LOW, true, true), 1.1],
    breath: [bake('breath', 3.6, breath, UP, true, false), 0],
    throw: [bake('throw', 1.0, throwUp, [...UP, ...ARMS], false, false), 0],
    roll: [bake('roll', .75, rollFull, [...LOW, ...UP], false, true), 0],
    die: [bake('die', 1.1, dieFull, [...LOW, ...UP, ...ARMS], false, true), 0],
    dieF: [bake('dieF', 1.0, dieFwd, [...LOW, ...UP, ...ARMS], false, true), 0],
    dieL: [bake('dieL', 1.05, dieSide(1), [...LOW, ...UP, ...ARMS], false, true), 0],
    dieR: [bake('dieR', 1.05, dieSide(-1), [...LOW, ...UP, ...ARMS], false, true), 0] };
  /* ---------- 병사 하나 ---------- */
  const list = [];
  const DOWN = new THREE.Vector3(0, -1, 0), tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0);
  const flashTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,250,210,1)'); g.addColorStop(.35, 'rgba(255,190,80,.9)'); g.addColorStop(1, 'rgba(255,120,30,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c) })();
  const glintTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.15, 'rgba(220,240,255,.9)'); g.addColorStop(1, 'rgba(160,200,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    x.globalCompositeOperation = 'lighter'; x.fillStyle = 'rgba(230,245,255,.85)'; x.fillRect(0, 30, 64, 4); x.fillRect(30, 0, 4, 64); return new THREE.CanvasTexture(c) })();
  const NADE = (() => { const parts = [new THREE.SphereGeometry(.042, 8, 6).scale(1, 1.25, 1), new THREE.BoxGeometry(.02, .05, .02).translate(0, .06, 0), new THREE.BoxGeometry(.012, .07, .02).translate(-.035, .04, 0)].map((g, i) => { g = g.toNonIndexed(); const n = g.attributes.position.count, cc = new THREE.Color(i ? 0x8a8a80 : 0x4a5a32), a = new Float32Array(n * 3); for (let k = 0; k < n; k++) a.set([cc.r, cc.g, cc.b], k * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g });
    return BufferGeometryUtilsMerge(parts) })();
  const camP = new THREE.Vector3(), gF = new THREE.Vector3(), gP = new THREE.Vector3();
  function make(kind, x, z) {
    const K = KIT[kind], root = new THREE.Group(); root.rotation.order = 'YXZ'; scene.add(root);
    const bones = BDEF.map(([n, p, bx, by, bz]) => { const b = new THREE.Bone(); b.name = n; b.position.set(bx, by, bz); return b });
    BDEF.forEach(([n, p], i) => { if (p) bones[BI[p]].add(bones[i]) }); root.add(bones[0]);
    const sk = new THREE.Skeleton(bones);
    const body = new THREE.SkinnedMesh(GEO[kind], bodyMat); body.castShadow = true; root.add(body);
    const ol = new THREE.SkinnedMesh(GEO[kind], olMat); root.add(ol);
    root.updateMatrixWorld(true); body.bind(sk); ol.bind(sk);   // 원점에서 묶은 뒤 위치로 옮김
    root.position.set(x, groundY(x, z), z);
    const gun = new THREE.Mesh(GUN[kind], bodyMat); gun.castShadow = true; bones[BI.Spine1].add(gun);
    const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); fl.scale.setScalar(.7); fl.position.set(0, .02, K.snp ? .96 : .78 * (K.big ? 1.25 : 1)); fl.visible = false; gun.add(fl);
    let glint = null; if (K.snp) { glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, sizeAttenuation: false })); glint.position.set(0, .115, .32); glint.renderOrder = 12; glint.visible = false; gun.add(glint) }
    const nade = new THREE.Mesh(NADE, bodyMat); nade.position.set(0, -.11, .03); nade.visible = false; bones[BI.RightHand].add(nade);
    const mixer = new THREE.AnimationMixer(root), A = {};
    for (const k in CLIPS) { A[k] = mixer.clipAction(CLIPS[k][0]); if (['throw', 'roll', 'die', 'dieF', 'dieL', 'dieR'].includes(k)) { A[k].setLoop(THREE.LoopOnce); A[k].clampWhenFinished = true } }
    A.idle.play(); A.breath.play();
    const B = {}; bones.forEach(b => B[b.name] = b);
    const s = { kind, root, B, gun, fl, glint, nade, prepT: 0, mixer, A, low: 'idle', full: null, x, z, face: 0, hipYaw: 0, spd: 0, vx: 0, vz: 0, crouch: false, aimW: 0, aim: false, recoil: 0, fireT: 0, burst: 0, flT: 0,
      reloadT: 0, throwT: 0, flinch: 0, dead: false, ikW: 1, rIkW: 1, seed: Math.random() * 10, gunLift: 0, deadT: 0 };
    list.push(s); return s }
  function setLow(s, n) { if (s.low === n) return; s.A[n].reset().setEffectiveWeight(1).fadeIn(.25).play(); s.A[s.low].fadeOut(.25); s.low = n }
  function playFull(s, n) { if (s.full) s.A[s.full].fadeOut(.15); s.full = n; const a = s.A[n]; a.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(.12).play(); s.A[s.low].fadeOut(.15); s.A.breath.fadeOut(.15) }
  function endFull(s) { if (!s.full) return; s.A[s.full].fadeOut(.25); s.full = null; s.A[s.low].reset().fadeIn(.25).play(); s.A.breath.reset().fadeIn(.25).play() }
  // 총 위치(척추 위쪽 뼈 기준): 낮춰 든 자세 ↔ 견착 조준
  const GREADY = { p: new THREE.Vector3(-.12, .0, .24), r: new THREE.Euler(.62, .38, -.1) }, GAIM = { p: new THREE.Vector3(-.1, .17, .2), r: new THREE.Euler(0, 0, 0) };
  const eTmp = new THREE.Euler(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion();
  function ik(s, side, target, pole, w) {   // 2관절 IK (세계 좌표)
    if (w <= .001) return;
    const ua = s.B[side + 'Arm'], fa = s.B[side + 'ForeArm'];
    const S0 = ua.getWorldPosition(v1), T = v2.copy(target); const d0 = v3.subVectors(T, S0); let d = d0.length(); const dir = d0.normalize();
    d = cl(d, .05, ARM_U + ARM_F - .002); const cosA = cl((ARM_U * ARM_U + d * d - ARM_F * ARM_F) / (2 * ARM_U * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    const pd = v4.subVectors(pole, S0); pd.addScaledVector(dir, -pd.dot(dir)).normalize();
    const E = new THREE.Vector3().copy(S0).addScaledVector(dir, ARM_U * cosA).addScaledVector(pd, ARM_U * sinA);
    const aim = (bone, wdir) => { bone.parent.getWorldQuaternion(tmpQ).invert(); const l = wdir.clone().applyQuaternion(tmpQ).normalize(); qA.setFromUnitVectors(DOWN, l); bone.quaternion.slerp(qA, w); bone.updateMatrixWorld(true) };
    aim(ua, E.clone().sub(S0)); const E2 = fa.getWorldPosition(new THREE.Vector3()); const Tc = S0.clone().addScaledVector(dir, d); aim(fa, Tc.sub(E2)) }
  const gp = new THREE.Vector3(), poleV = new THREE.Vector3();
  const eL = new THREE.Euler(), qH = new THREE.Quaternion(), qR = new THREE.Quaternion(), qP = new THREE.Quaternion(), eH = new THREE.Euler(), yAx = new THREE.Vector3(0, 1, 0);
  function headLook(s, want, w) {   // 머리의 몸 기준 좌우 각을 want 쪽으로 맞추고, 최대 ±0.45 rad 안으로
    s.root.updateMatrixWorld(true); s.B.Head.getWorldQuaternion(qH); s.root.getWorldQuaternion(qR);
    eH.setFromQuaternion(qR.clone().invert().multiply(qH), 'YXZ'); const cur = eH.y, d = (cl(want, -.45, .45) - cur) * w; if (Math.abs(d) < 1e-4) return;
    const N = s.B.Neck; N.getWorldQuaternion(qH); qH.premultiply(qP.setFromAxisAngle(yAx, d)); N.parent.getWorldQuaternion(qP); N.quaternion.copy(qP.invert().multiply(qH)) }
  function limitJoint(b, yaw, pitchMin, pitchMax, roll) {   // 사람 목 가동 범위 안으로 자름(좌우 회전·숙임/젖힘·기울임)
    eL.setFromQuaternion(b.quaternion, 'YXZ'); eL.set(cl(eL.x, pitchMin, pitchMax), cl(eL.y, -yaw, yaw), cl(eL.z, -roll, roll), 'YXZ'); b.quaternion.setFromEuler(eL) }
  function update(dt) {
    for (const s of list) {
      if (s.off) continue;
      const { B, A } = s; s.mixer.timeScale = 1;
      // 이동 상태 → 하체 클립
      if (s.dead) { s.deadT += dt } else {
        const sp = s.spd; let n = s.crouch ? (sp > .15 ? 'cwalk' : 'cidle') : sp < .15 ? 'idle' : sp < 2.6 ? 'walk' : 'run';
        if (s.rollT > 0) { s.rollT -= dt; if (s.rollT <= 0) endFull(s) }
        if (s.rising > 0) { s.rising -= dt; if (s.rising <= 0) endFull(s) }
        if (!s.full) setLow(s, n);
        // 몸 방향 대비 이동 방향 → 골반 회전, 뒷걸음은 역재생
        let rel = 0; if (sp > .15) { rel = Math.atan2(s.vx, s.vz) - s.face; rel = Math.atan2(Math.sin(rel), Math.cos(rel)) }
        const back = s.back = Math.abs(rel) > (s.back ? 1.4 : 1.9); const hy = sp > .15 ? cl(back ? Math.atan2(Math.sin(rel - Math.PI), Math.cos(rel - Math.PI)) : rel, -1.1, 1.1) : 0;
        s.hipYaw += cl((hy - s.hipYaw) * Math.min(1, dt * 8), -4 * dt, 4 * dt);
        const nat = CLIPS[n][1]; if (nat) A[n].setEffectiveTimeScale((back ? -1 : 1) * cl(sp / nat, .55, 1.6));
      }
      s.mixer.update(dt);
      // 몸 위치·방향
      if (s.air) { const A2 = s.air; A2.t += dt; A2.vy -= 9.8 * dt;
        const nx = s.x + A2.vx * dt, nz = s.z + A2.vz * dt;
        if (api.collide && (A2.vx || A2.vz)) { const h = api.collide(new THREE.Vector3(s.x, groundY(s.x, s.z) + A2.y + .9, s.z), new THREE.Vector3(nx, groundY(nx, nz) + A2.y + .9, nz), s); if (h && h.mat !== 'ground') { A2.vx *= -.15; A2.vz *= -.15 } else { s.x = nx; s.z = nz } } else { s.x = nx; s.z = nz }
        A2.y += A2.vy * dt; if (A2.y <= 0 && A2.vy < 0) { if (A2.vy < -3 && !A2.b) { A2.b = 1; A2.vy = -A2.vy * .22; A2.vx *= .4; A2.vz *= .4; A2.y = 0 } else { A2.y = 0; A2.vx *= Math.max(0, 1 - dt * 8); A2.vz *= Math.max(0, 1 - dt * 8); if (Math.hypot(A2.vx, A2.vz) < .05) { s.air = null } } }
        const pr = cl(A2.t / Math.max(.3, A2.T), 0, 1), tb = A2.spin * S(Math.PI * pr) * (A2.y > 0 ? 1 : .3);
        s.root.rotation.x = A2.ax * tb; s.root.rotation.z = A2.az * tb }
      else if (s.root.rotation.x || s.root.rotation.z) { s.root.rotation.x *= Math.max(0, 1 - dt * 6); s.root.rotation.z *= Math.max(0, 1 - dt * 6) }
      s.root.position.set(s.x, (s.yFix ?? groundY(s.x, s.z)) + (s.air ? s.air.y : 0), s.z);
      let df = s.face - s.root.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df)); s.root.rotation.y += cl(df * Math.min(1, dt * 10), -7 * dt, 7 * dt); s.turn = df;
      if (!s.dead && !s.full) {   // 절차 보정: 골반 비틀기·상체 되돌리기·조준 숙임·피격 젖힘·반동
        tmpQ.setFromAxisAngle(yAxis, s.hipYaw); B.Hips.quaternion.premultiply(tmpQ);
        eTmp.set(-.05 * s.aimW - s.flinch * 1.6 + s.recoil * .25, -s.hipYaw * .55, 0, 'YXZ'); B.Spine.quaternion.multiply(qB.setFromEuler(eTmp));
        eTmp.set(-s.recoil * .15, -s.hipYaw * .45 + .12 * s.aimW, 0, 'YXZ'); B.Spine1.quaternion.multiply(qB.setFromEuler(eTmp));
        eTmp.set(.05 * s.aimW, -.12 * s.aimW, 0, 'YXZ'); B.Neck.quaternion.multiply(qB.setFromEuler(eTmp)) }
      limitJoint(B.Neck, .9, -.55, .75, .35); limitJoint(B.Head, .6, -.45, .45, .25);
      s.hw = (s.dead || s.full) ? 0 : Math.min(1, (s.hw || 0) + dt * 2.5);   // 일어나는 동안 서서히
      { let tn = s.turn || 0; if (Math.abs(tn) > 2.6 && s.lk && Math.sign(tn) !== Math.sign(s.lk)) tn = -tn;   // 뒤돌 때 방향이 뒤집히지 않게
        s.lk = (s.lk || 0) + (cl(tn * .5, -.45, .45) - (s.lk || 0)) * Math.min(1, dt * 7); }
      if (s.hw > 0) headLook(s, s.lk, s.hw);
      s.hitT = Math.max(0, (s.hitT || 0) - dt * 1.5); s.flinch += (s.hitT - s.flinch) * Math.min(1, dt * 22);   // 맞으면 3~4프레임에 걸쳐 젖힘
      // 사격·재장전·투척 타이머
      s.aimW += ((s.aim && !s.dead && s.reloadT <= 0 && !s.full ? 1 : 0) - s.aimW) * Math.min(1, dt * (s.quick ? 30 : 9));
      // 조준 높이로 총·팔 위아래 기울임(표시용)
      { let pw = 0; if (s.tgt && !s.dead) { const gy = s.root.position.y + 1.4; pw = Math.atan2(s.tgt.y - gy, Math.max(1, Math.hypot(s.tgt.x - s.x, s.tgt.z - s.z))) } s.pit = (s.pit || 0) + (cl(pw, -.6, .6) - (s.pit || 0)) * Math.min(1, dt * 10) }
      if (s.burst > 0 && (s.quick || s.aimW > .8) && !s.dead) { s.fireT -= dt; if (s.fireT <= 0) { s.fireT = s.rof || (s.kind === 'mg' ? .09 : s.kind === 'sniper' ? 1.6 : .14); s.lastShot = performance.now(); s.burst--; s.recoil = 1; s.flT = .045; s.fl.material.rotation = Math.random() * 6; s.onShot && s.onShot(s) } }
      s.recoil = Math.max(0, s.recoil - dt * 9); s.flT -= dt; s.fl.visible = s.flT > 0;
      if (s.reloadT > 0) s.reloadT -= dt;
      if (s.prepT > 0) { s.prepT -= dt; A.throw.time = .35; if (s.prepT <= 0) A.throw.paused = false }   // 투척 준비: 팔을 젖힌 채 멈춤
      else if (s.throwT > 0) { s.throwT -= dt; if (s.throwT <= 0) { A.throw.fadeOut(.3) } }
      s.nade.visible = !s.dead && (s.prepT > 0 || s.throwT > .55);   // 놓기 전까지 손에 수류탄
      if (s.glint) { let b = 0; if (api.cam && s.aimW > .4 && !s.dead) { s.gun.getWorldDirection(gF); s.glint.getWorldPosition(gP); api.cam.getWorldPosition(camP); const d = camP.sub(gP).normalize().dot(gF);
          b = Math.pow(Math.max(0, d), 6) * (.65 + .35 * Math.sin(performance.now() / 160 + s.seed)) }
        s.glint.visible = b > .03; if (b > .03) { s.glint.material.opacity = Math.min(1, b * 1.3); s.glint.scale.setScalar(.02 + .05 * b); s.glint.material.rotation = performance.now() / 900 } }
      // 총 자세
      const r = s.reloadT > 0 ? Math.sin(Math.PI * cl(1 - s.reloadT / (s.reloadDur || 1.8), 0, 1)) : 0;
      const w = s.aimW; s.gun.position.lerpVectors(GREADY.p, GAIM.p, w); s.gun.position.z -= s.recoil * .06; s.gun.position.y += r * .03;
      qA.setFromEuler(GREADY.r); qB.setFromEuler(GAIM.r); s.gun.quaternion.slerpQuaternions(qA, qB, w);
      eTmp.set(-s.recoil * .12 + r * .35 - (s.pit || 0) * w, r * .3, r * .7); s.gun.quaternion.multiply(qB.setFromEuler(eTmp));
      s.root.updateMatrixWorld(true);
      // 두 손 IK
      const ikOn = s.dead || (s.full && s.full.startsWith('die')) ? Math.max(0, 1 - s.deadT * 6) : 1; const rOn = s.throwT > 0 ? Math.max(0, 1 - Math.sin(Math.PI * cl(1 - s.throwT, 0, 1)) * 3) : 1;
      s.gun.updateMatrixWorld(true); const R0 = s.root;
      const side = (lx, ly, lz) => v1.set(lx, ly, lz).applyQuaternion(R0.quaternion).add(R0.position);
      gp.set(0, -.07, 0); s.gun.localToWorld(gp); poleV.copy(side(-.6, .6, -.4)); ik(s, 'Right', gp, poleV.clone(), ikOn * rOn);
      gp.set(0, -.05, .3 * (KIT[s.kind].big ? 1.15 : 1)); if (r > 0) gp.set(0, -.25 * r - .05, .12 + .15 * (1 - r)); s.gun.localToWorld(gp); poleV.copy(side(.7, .5, -.1)); ik(s, 'Left', gp, poleV.clone(), ikOn);
    } }
  /* ---------- 조작 ---------- */
  const api = {
    list, make, update, KIT,
    fire(s, n = 3) { s.aim = true; s.burst = n; s.fireT = s.quick ? Math.max(0, ((s.lastShot || -1e9) + (s.rof || .14) * 1000 - performance.now()) / 1000) : .12 },
    reload(s) { if (s.dead) return; s.reloadT = s.reloadDur || 1.8; s.burst = 0 },
    throw(s, prep = 0) { if (s.dead || s.full) return; s.throwT = 1.0; s.A.throw.reset().setEffectiveWeight(1).fadeIn(prep ? .25 : .12).play(); if (prep > 0) { s.prepT = prep; s.throwT = .65; s.A.throw.time = .35 } },
    roll(s) { if (s.dead || s.full) return; playFull(s, 'roll'); s.rollT = .75 },
    die(s, dir, blast = 0) { if (s.dead) return; s.dead = true; s.prepT = 0; s.deadT = 0; s.burst = 0; s.aim = false; s.A.throw.stop();
      let clip = 'die', lx = 0, lz = -1;
      if (dir && (dir.x || dir.z)) { const f = s.root.rotation.y, L = Math.hypot(dir.x, dir.z); lx = (dir.x * Math.cos(f) - dir.z * Math.sin(f)) / L; lz = (dir.x * Math.sin(f) + dir.z * Math.cos(f)) / L;
        clip = lz > .7 ? 'dieF' : lz < -.7 ? 'die' : lx > 0 ? 'dieL' : 'dieR' }
      s.dieClip = clip; playFull(s, clip);
      if (blast > 0 && dir) { const L = Math.hypot(dir.x, dir.z) || 1, hs = 3 + 4 * blast, vy = 3.2 + 2.6 * blast;
        s.air = { t: 0, T: 2 * vy / 9.8, y: .05, vy, vx: dir.x / L * hs, vz: dir.z / L * hs, spin: .9 + .7 * blast, ax: clip === 'dieF' ? 1 : clip === 'die' ? -1 : 0, az: clip === 'dieL' ? -1 : clip === 'dieR' ? 1 : 0 };
        s.A[clip].setEffectiveTimeScale(.7) } },
    revive(s) { s.dead = false; s.deadT = 0; s.flinch = 0; s.hitT = 0; s.air = null; const a = s.A[s.dieClip || 'die']; a.paused = false; a.setEffectiveTimeScale(-1.4); s.rising = .78 },   // 쓰러짐 동작을 거꾸로 = 일어나기
    hit(s) { s.hitT = .35 },
    remove(s) { const i = list.indexOf(s); if (i >= 0) list.splice(i, 1); scene.remove(s.root); s.mixer.stopAllAction(); s.mixer.uncacheRoot(s.root); s.off = true; s.dead = true } };
  return api }

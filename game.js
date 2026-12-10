/* 픽셀 프론트 — 게임 시험판
   - 플레이어: PC = WASD 이동 · 마우스 조준 · 왼쪽 버튼 사격 · R 재장전 · G 누르고 조준→떼면 수류탄 · C 앉기 · Space 구르기 · Shift 달리기 · Q/E 시점 회전 · 휠 확대
               휴대폰 = 왼쪽 막대 이동 · 오른쪽 막대 조준+사격 · 수류탄/재장전/앉기 버튼
   - 구역(1~23, 번호 = 권장 순서): 처음 들어가거나 교전하는 순간 난이도 결정
       권장 구역(남은 구역 중 가장 작은 번호) = 보통, 그 밖 = 어려움(어려움 병력·차량 추가, 정확도 ×1.35, 반응 ×0.7, 체력 ×1.3, 예비대 15초, 옆 구역 3명 지원)
   - 확보: 지휘관 처치 + 남은 병력 20 % 이하(지휘관 없는 구역은 병력 20 % 이하) → 남은 적은 후퇴, 탄약·수류탄 보급, 재투입 지점 갱신
   - 적 인공지능: 경계(시야 원뿔·총소리) → 교전(엄폐물로 이동, 일어나 쏘고 앉기, 재장전) → 놓치면 마지막 위치 수색
       저격수 = 조준 1.3초(조준경 반짝임) 뒤 한 발 / 척탄병 = 0.9초 준비 뒤 투척(경고 원) / 순찰차 = 멈추고 기관총 / 장갑차 = 포탑 돌려 기관포 */
export function Game(C) {
  const { THREE, scene, camera, ctl, renderer, M, hAt, OX, OZ, PLAN, ZN, zoneAt, inBld, SOL, CB, GR, VEH, AU, shoot, onShot, boom, warnFor } = C;
  const LIM = /[?&]limit/.test(location.search), NADE_CD = 20, NQ = 3, NCH = [0, 3, 10, 20];   // 수류탄 3발 연속 → 다 쓰면 20초 충전 후 3발 / 기본: 탄약·수류탄 무한(재장전·수류탄 5초 대기 유지) / ?limit = 제한 규칙
  GR.vis = 3.2;   // 게임 시점(38 m)에서 보이도록 수류탄 3.2배 + 꼬리
  const roofY = k => { const b = M.blds[k]; return b.top ?? (b.g1 + b.lv * 3.3) };
  const RU = PLAN.rules, V3 = (x, y, z) => new THREE.Vector3(x, y, z), R = (a, b) => a + Math.random() * (b - a), cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const gH = (x, z) => hAt(x + OX, z + OZ), mob = matchMedia('(pointer: coarse)').matches;
  const inPoly = (x, z, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c } return c };
  const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const G = { on: true, kills: 0, deaths: 0, t0: performance.now(), god: false, lastShooter: null, msgQ: [] };
  /* 여럿이 하기: 방장(HOST)이 적·판정을 계산, 참가자(GUEST)는 받아서 그림 + 자기 캐릭터만 직접 움직임 */
  const NET = C.NET || null, HOST = !!(NET && NET.role === 'host'), GUEST = !!(NET && NET.role === 'guest'), SL = C.SLOTS, ME = NET ? NET.me : 0; G.net = NET ? NET.role : null;
  const EVQ = [], ev = a => { if (HOST) EVQ.push(a) }, r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;

  /* ---------- 구역 난이도 ----------
     ZDIF[구역번호-1] = easy/normal/hard. 수정하려면 이 배열만 바꾸면 됨
     acc 정확도 배율 · react 반응시간 배율(작을수록 빠름) · hp 체력 배율 · reserveDelay 경보 후 예비대 출동(초) · resFrac 예비대 인원 비율
     hardFrac 증원(추가 병력) 비율 · hardVeh 증원 차량 가동 · neighborHelp 경보 때 옆 구역에서 오는 지원 인원 */
const ZMUL = [1, 1, 1.25, 1, 1.5, 1, 1.25, 2, 1.5, 2, 1.5, 1, 1.25, 1.25, 2, 1.5, 1.25, 1, 1, 1, 1, 2, 1.5]; // 구역별 적 체력 배수(무작위 1회 고정): 보통 9 · 1.25배 5 · 1.5배 5 · 2배 4
  const ZDIF = ['normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'hard', 'hard', 'hard', 'hard', 'hard', 'hard', 'hard'];
  const DIF = { 
    normal: { name: '보통', col: '#ffe08a', acc: 1, react: 1, hp: 1, reserveDelay: 30, resFrac: 1, hardFrac: .5, hardVeh: false, neighborHelp: 0 },
    hard: { name: '어려움', col: '#ff8a6a', acc: 1.35, react: .7, hp: 1.3, reserveDelay: 15, resFrac: 1, hardFrac: 1, hardVeh: true, neighborHelp: 3 } };
  /* ---------- 구역 ---------- */
  const ENT = new Map();   // 적 항목 번호(구역×1000+순번) → 항목. 방장·참가자가 같은 번호를 씀
  const Z = PLAN.stages.map(S => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const [x, z] of S.poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z) }
    S.normal = S.normal.filter(e => e.k !== 'sniper'); S.hard = S.hard.filter(e => e.k !== 'sniper');   // 저격수 게임 제외 확정(2026-12-09): 데이터·코드는 기록용으로 남기되 구역 목록에서 항상 걸러냄
    { // 구역별 난이도: 증원(hard 목록)·예비대 인원을 난이도 비율로 줄임
      const D = DIF[ZDIF[S.stage - 1] || 'normal']; S.hard = S.hard.slice(0, Math.round(S.hard.length * D.hardFrac));
      const rs = S.normal.filter(e => e.grp === 'reserve'), keep = new Set(rs.slice(0, Math.ceil(rs.length * D.resFrac))); S.normal = S.normal.filter(e => e.grp !== 'reserve' || keep.has(e)) }
    { let i = 0; for (const e of [...S.normal, ...S.hard]) { e.dead = false; e.unit = null; e.id = S.stage * 1000 + i++; ENT.set(e.id, e) } }
    const zn = (ZN || []).find(q => q.n === S.stage) || {}; return { n: S.stage, S, bl: zn.bl || [], rep: zn.rep || null, lp: zn.rep ? [zn.rep.cx, zn.rep.cz] : S.lab, poly: S.poly, bb: [x0, z0, x1, z1], st: 'idle', diff: null, alert: false, alertT: 0, resOut: false, units: [], nb: [], lab: S.lab, total: S.normal.length } });
  for (const a of Z) for (const b of Z) if (a !== b && !a.nb.includes(b)) { let near = false;
    for (const p of a.poly) { for (const q of b.poly) if (Math.abs(p[0] - q[0]) < 8 && Math.abs(p[1] - q[1]) < 8) { near = true; break } if (near) break }
    if (near) { a.nb.push(b); b.nb.push(a) } }
  const zDist = (zz, x, z) => Math.hypot(Math.max(zz.bb[0] - x, 0, x - zz.bb[2]), Math.max(zz.bb[1] - z, 0, z - zz.bb[3]));
  const recN = () => { const r = Z.find(z => z.st !== 'captured'); return r ? r.n : 0 };
  const mul = zz => DIF[zz.diff] || DIF.normal;
  for (const zz of Z) { zz.diff = ZDIF[zz.n - 1] || 'normal'; zz.hpM = ZMUL[zz.n - 1] || 1; zz.lvl = { 1: 0, 1.25: 1, 1.5: 2, 2: 3 }[zz.hpM] || 0 }   // 배수 단계: 명중률 +5%·사격 간격 -5% per 단계
  for (const v of VEH.list) if (v.hard && (DIF[ZDIF[v.stage - 1]] || {}).hardVeh) VEH.activate(v);
  VEH.list.forEach((v, i) => { v.i = i; if (GUEST) v.net = true });   // 어려움 구역은 증원 차량도 처음부터 가동

  /* ---------- 엄폐 지점: 주차 차량 둘레 · 건물 모서리 바깥 (10 m 격자) ---------- */
  const COV = new Map(), ck = (x, z) => Math.floor(z / 10) * 1000 + Math.floor(x / 10);
  const addCov = (x, z, low) => { if (inBld(x, z)) return; const k = ck(x, z); (COV.get(k) || COV.set(k, []).get(k)).push({ x: x - OX, z: z - OZ, low, by: null }) };
  for (const c of (M.cars || [])) { const [x, z, a] = c; for (const [dx, dz] of [[2.2, 0], [-2.2, 0], [0, 3.2], [0, -3.2]]) { const ca = Math.cos(a || 0), sa = Math.sin(a || 0); addCov(x + dx * ca + dz * sa, z - dx * sa + dz * ca, true) } }
  for (const b of M.blds) { const P = b.p, n = P.length; if (b.a < 60) continue;
    for (let i = 0; i < n; i++) { const p = P[i], pa = P[(i + n - 1) % n], pb = P[(i + 1) % n]; let ux = (p[0] - pa[0]) + (p[0] - pb[0]), uz = (p[1] - pa[1]) + (p[1] - pb[1]); const L = Math.hypot(ux, uz) || 1; ux /= L; uz /= L;
      let x = p[0] + ux * 1.3, z = p[1] + uz * 1.3; if (inBld(x, z)) { x = p[0] - ux * 1.3; z = p[1] - uz * 1.3 } addCov(x, z, false) } }
  function covNear(x, z, r) { const o = [], X = x + OX, Zz = z + OZ; for (let i = Math.floor((X - r) / 10); i <= Math.floor((X + r) / 10); i++) for (let j = Math.floor((Zz - r) / 10); j <= Math.floor((Zz + r) / 10); j++) { const a = COV.get(j * 1000 + i); if (a) for (const c of a) if (Math.hypot(c.x - x, c.z - z) < r) o.push(c) } return o }

  /* ---------- 시야 ---------- */
  const tA = V3(0, 0, 0), tB = V3(0, 0, 0), tD = V3(0, 0, 0);
  const eyeY = s => (s.yFix ?? gH(s.x, s.z)) + (s.crouch ? 1.05 : 1.55);
  function los(a, b, skip, tgt) { const d = a.distanceTo(b); if (d < .5) return true; tD.subVectors(b, a).normalize(); const h = CB.ray(a, tD, d, skip); return !h || h.s === tgt || h.t >= d - .5 || h.mat === 'leaf' && h.t > d * .7 }

  /* ---------- 플레이어 ---------- */
  const Z1 = Z[0], af = Z1.S.attackFrom || [0, 1]; let R0 = Math.sqrt((Z1.bb[2] - Z1.bb[0]) * (Z1.bb[3] - Z1.bb[1])) / 2;
  const ALLE = PLAN.stages.flatMap(S => [...S.normal, ...S.hard]), minE = (x, z) => ALLE.reduce((m, e) => Math.min(m, Math.hypot(e.x - x, e.z - z)), 1e9);
  let sx = Z1.lab[0] + af[0] * (R0 + 45), sz = Z1.lab[1] + af[1] * (R0 + 45), bs = 1e9;   // 출발: 1구역에 가장 가까운 도로점 중 모든 적에게서 110~170 m
  for (const r of M.roads) for (const [x, z] of r.p) { const m = minE(x, z); if (m < 110 || m > 170 || zoneAt(x, z) || inBld(x, z)) continue; const d = Math.hypot(x - Z1.lab[0], z - Z1.lab[1]); if (d < bs) { bs = d; sx = x; sz = z } }
  { // 출발: 정문 바깥 도로(정문에서 35~80 m, 캠퍼스 반대쪽, 구역·건물 밖, 적에게서 45 m 이상)
    const gt = (M.props || []).find(q => q.k === 'label' && (q.start || q.n === '정문')); if (gt && gt.start) { sx = gt.x; sz = gt.z; G.gate = { x: gt.x + Math.sin(gt.f || 0) * 10, z: gt.z + Math.cos(gt.f || 0) * 10 } }   // 지정 출발점(택지길 50-11 앞)
    else if (gt) { const ox = gt.x - Z1.lab[0], oz = gt.z - Z1.lab[1], ol = Math.hypot(ox, oz) || 1; let bg = 1e9;
      for (const r of M.roads) for (const [x, z] of r.p) { const d = Math.hypot(x - gt.x, z - gt.z); if (d < 28 || d > 80 || zoneAt(x, z) || inBld(x, z) || minE(x, z) < 45) continue; if (((x - gt.x) * ox + (z - gt.z) * oz) / ol / d < .3) continue; const sc = Math.abs(d - 38); if (sc < bg) { bg = sc; sx = x; sz = z } }
      G.gate = gt } }
  let CP = { x: sx - OX, z: sz - OZ };   // 재투입 지점
  const P = SOL.make(SL ? SL[ME].kind : 'player', CP.x + (ME % 2) * 1.6, CP.z + (ME >> 1) * 1.6); P.slot = ME; P.team = 'P'; P.hp = 100; P.face = G.gate ? Math.atan2(G.gate.x - sx, G.gate.z - sz) : Math.atan2(Z1.lab[0] - sx, Z1.lab[1] - sz); P.quick = true; P.rof = .107; P.reloadDur = 1.25; P.onShot = s => { onShot(s); G.ammo--; G.shots++; if (G.ammo <= 0) reload() };
  P.onHit = (s, d) => { if (GUEST) return; const sh = G.lastShooter; hurt(dmgOf(sh), d); if (sh && sh.team === 'E') hitDir(sh.x, sh.z) };
  const PL = [P]; G.PL = PL; let T = P;   // PL = 모든 플레이어, T = 지금 계산 중인 적이 노리는 플레이어
  const graceOf = q => q === P ? G.grace : (q.grace || 0);
  function pickT(x, z) { let b = null, bd = 1e9; for (const q of PL) { if (q.dead || q.off) continue; const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; b = q } } return b || P }
  const okT = q => q && !q.dead && PL.includes(q);
  Object.assign(G, { P, grace: performance.now() + 8000, shots: 0, hits: 0, ammo: 30, mag: 30, res: LIM ? 240 : Infinity, nades: LIM ? 4 : Infinity, nq: NQ, nadeCd: 0, lastDmg: 0, reloadT: 0, crouch: false, rollT: 0, gRel: 0, gTo: null });
  CB.setSoldiers(SOL.list);
  const DMG = { rifle: 5, cmd: 5, gren: 5, mg: 5, sniper: 40, jeep: 5, apc: 7 };
  function dmgOf(sh) { if (!sh || sh.team === 'P') return 0; const zz = sh.Z || (sh.v && zf(sh.v.stage)); return (DMG[sh.kind] || 10) * (zz && zz.diff === 'hard' ? 1.15 : 1) }
  const zf = n => Z[n - 1];
  /* ---------- 저장·이어하기: 구역을 확보할 때와 앱을 닫을 때 이 기기(localStorage)에 저장. 혼자 할 때·방장만 ---------- */
  const SK = C.saveK, SSIG = C.saveSig, anyCap = () => Z.some(z => z.st === 'captured');
  G.save = () => { if (GUEST || !SK) return; const caps = Z.filter(z => z.st === 'captured').map(z => z.n); if (!caps.length) return;
    try { if (caps.length >= Z.length) { localStorage.removeItem(SK); return }
      localStorage.setItem(SK, JSON.stringify({ v: 1, sig: SSIG, caps, kills: G.kills, deaths: G.deaths, el: Math.round((performance.now() - G.t0) / 1000), cp: [r1(CP.x), r1(CP.z)], at: Date.now() })) } catch (_) { } };
  if (C.cont && !GUEST && SK) { let s = null; try { s = JSON.parse(localStorage.getItem(SK) || 'null') } catch (_) { }
    if (s && s.sig === SSIG && s.caps && s.caps.length) {
      for (const n of s.caps) { const zz = zf(n); if (!zz) continue; zz.st = 'captured'; for (const e of [...zz.S.normal, ...zz.S.hard]) e.dead = true }
      G.kills = s.kills || 0; G.deaths = s.deaths || 0; G.t0 = performance.now() - (s.el || 0) * 1000; if (s.cp) CP = { x: s.cp[0], z: s.cp[1] }; P.x = CP.x; P.z = CP.z; G.resumed = s.caps.length } }
  { const onHide = () => { if (G.on) G.save() }; addEventListener('pagehide', onHide); document.addEventListener('visibilitychange', () => { if (document.hidden) onHide() }) }
  /* 재투입 지점: 확보한 구역이 있으면 마지막 확보 지점, 없으면 죽은 곳에서 가장 가까운 안전 지점
     안전 지점 = 차도 위, 건물·미확보 구역 밖, 살아 있는 적·아직 안 나온 배치·움직이는 적 차량에서 모두 60 m 넘게. 없으면 출발점 */
  let RPTS = null; const SX = sx, SZ = sz;
  function safePt(x, z) { const X = x + OX, Zz = z + OZ;
    if (!RPTS) { RPTS = []; for (const r of M.roads) { if (/footway|path|steps|cycleway|track/.test(r.t)) continue; for (const q of r.p) if (!inBld(q[0], q[1])) RPTS.push(q) } }
    const foes = []; for (const s of SOL.list) if (s.team === 'E' && !s.dead && !s.off) foes.push([s.x + OX, s.z + OZ]);
    for (const zz of Z) if (zz.st !== 'captured') for (const e of [...zz.S.normal, ...zz.S.hard]) if (!e.dead && !e.unit) foes.push([e.x, e.z]);
    for (const v of VEH.list) { const vz = zf(v.stage); if (!v.dead && !v.off && !(vz && vz.st === 'captured')) foes.push([v.x, v.z]) }
    let best = null, bd = 1e9;
    for (const q of RPTS) { const d = (q[0] - X) ** 2 + (q[1] - Zz) ** 2; if (d >= bd) continue; const zn = zoneAt(q[0], q[1]); if (zn && zf(zn) && zf(zn).st !== 'captured') continue;
      let ok = true; for (const f of foes) if ((f[0] - q[0]) ** 2 + (f[1] - q[1]) ** 2 < 3600) { ok = false; break } if (ok) { bd = d; best = q } }
    return best ? { x: best[0] - OX, z: best[1] - OZ } : { x: SX - OX, z: SZ - OZ } }
  const respawnPt = (x, z) => anyCap() ? CP : safePt(x, z);
  /* 예비대 집결지: 구역 뒤편(공격 방향 반대) 건물의 앞쪽 출입구 2 m 밖. 건물이 없으면 예비대 배치 중심 */
  for (const zz of Z) { const af = zz.S.attackFrom || [0, 1], [lx, lz] = zz.lab; let best = null, bv = -1e9;
    for (const i of zz.bl) { const b = M.blds[i], v = -((b.cx - lx) * af[0] + (b.cz - lz) * af[1]); if (v > bv) { bv = v; best = b } }
    if (best) { let cp = null, cd = 1e9; const p = best.p; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [ax, az] = p[j], [bx, bz] = p[i], ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((lx - ax) * ex + (lz - az) * ez) / L2)), qx = ax + ex * t, qz = az + ez * t, d = Math.hypot(qx - lx, qz - lz); if (d < cd) { cd = d; cp = [qx, qz] } }
      const ox = cp[0] - best.cx, oz = cp[1] - best.cz, ol = Math.hypot(ox, oz) || 1; let sx = cp[0] + ox / ol * 2.5, sz = cp[1] + oz / ol * 2.5; for (let k = 0; k < 10 && inBld(sx, sz); k++) { sx += ox / ol; sz += oz / ol } zz.stg = [sx, sz]; zz.stgB = best }
    else { const rs = zz.S.normal.filter(e => e.grp === 'reserve'); zz.stg = rs.length ? [rs.reduce((a, e) => a + e.x, 0) / rs.length, rs.reduce((a, e) => a + e.z, 0) / rs.length] : [lx, lz] } }
  function polyD(p, x, z) { let b = 1e9; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [ax, az] = p[j], [bx, bz] = p[i], ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / L2)); b = Math.min(b, Math.hypot(ax + ex * t - x, az + ez * t - z)) } return b }
  function hurt(d, dir) { if (P.dead || d <= 0 || G.god) return; P.hp -= d * .85; G.lastDmg = performance.now(); SOL.hit(P); flash(Math.min(1, d / 40));
    if (P.hp <= 0) { P.hp = 0; SOL.die(P, dir || { x: 0, z: 1 }, 0); G.deaths++; ev(['pd', P.slot, dir ? r2(dir.x) : 0, dir ? r2(dir.z) : 1]); msg(`전사 — 4초 뒤 ${anyCap() ? '마지막 확보 지점' : '가까운 안전 지점'}에서 재투입`, 3800, '#ff6a5a'); setTimeout(respawn, 4000) } }
  function respawn() { G.grace = performance.now() + 6000; SOL.revive(P); P.dead = false; P.air = null; { const rp = respawnPt(P.x, P.z); P.x = rp.x; P.z = rp.z } P.hp = 100; G.ammo = G.mag; G.res = Math.max(G.res, 120); G.nades = Math.max(G.nades, 2);
    ev(['rs', P.slot, r1(P.x), r1(P.z), 0]); if (PL.some(q => q !== P && !q.dead)) return;   // 다른 대원이 살아 있으면 적 경계는 그대로
    for (const zz of Z) if (zz.st === 'active') { zz.alert = false; for (const u of zz.units) if (!u.dead && u.ai.st !== 'roof') { u.ai.st = 'alert'; u.ai.aw = .3; u.ai.lk = null } } }
  /* 다른 플레이어(방장 쪽): 참가자가 보낸 위치로 움직이고, 적 총알·폭발 피해는 방장이 계산 */
  function hurtR(s, d, dir, sh) { if (s.dead || d <= 0) return; s.hp -= d * .85; s.lastDmg = performance.now(); SOL.hit(s);
    if (NET) NET.send(s.slot, { t: 'hd', x: sh && sh.x != null ? r1(sh.x) : null, z: sh && sh.z != null ? r1(sh.z) : null, d: Math.round(d) });
    if (s.hp <= 0) { s.hp = 0; SOL.die(s, dir || { x: 0, z: 1 }, 0); G.deaths++; ev(['pd', s.slot, dir ? r2(dir.x) : 0, dir ? r2(dir.z) : 1]); msg(`<span style="color:${SL[s.slot].col}">${s.pname}</span> 전사`, 2000, '#ffb27a'); setTimeout(() => respawnR(s), 4000) } }
  function respawnR(s) { if (!PL.includes(s)) return; SOL.revive(s); s.dead = false; s.air = null; { const rp = respawnPt(s.x, s.z); s.x = s.nx = rp.x + 1.5; s.z = s.nz = rp.z } s.hp = 100; s.grace = performance.now() + 6000; s.life = (s.life || 0) + 1; ev(['rs', s.slot, r1(s.x), r1(s.z), s.life]) }
  function addPlayer(slot, name) { if (slot === ME) return null; let s = PL.find(q => q.slot === slot); if (s) return s;
    s = SOL.make(SL[slot].kind, CP.x + (slot % 2) * 1.6, CP.z + (slot >> 1) * 1.6); s.team = 'P'; s.slot = slot; s.pname = name || SL[slot].name; s.cosm = true; s.hp = 100; s.quick = true; s.rof = .107; s.onShot = C.onShot;
    s.nx = s.x; s.nz = s.z; s.nf = 0; s.life = 0; s.grace = performance.now() + 6000; s.cam = new THREE.PerspectiveCamera(50, 1.6, 1, 3000); s.cam.position.set(s.x, 40, s.z + 30); s.cam.lookAt(s.x, 0, s.z); s.cam.updateMatrixWorld();
    s.onHit = (x, d) => { const sh = G.lastShooter; if (HOST && sh && sh.team === 'E' && !sh.cosm) hurtR(x, dmgOf(sh), d, sh) };
    PL.push(s); msg(`<span style="color:${SL[slot].col}">${s.pname}</span> 님이 함께합니다`, 2500); return s }
  function dropPlayer(slot) { const s = PL.find(q => q.slot === slot && q !== P); if (!s) return; PL.splice(PL.indexOf(s), 1); SOL.remove(s); msg(`${s.pname} 님이 나갔습니다`, 2500, '#ffb27a') }
  G.addPlayer = addPlayer; G.dropPlayer = dropPlayer;
  function reload() { if (G.reloadT > 0 || G.res <= 0 || G.ammo >= G.mag || P.dead) return; SOL.reload(P); G.reloadT = 1.25; if (AU) AU.play('reload', V3(P.x, gH(P.x, P.z) + 1.2, P.z), { delay: .2 }) }

  /* ---------- 적 병력 ---------- */
  // 인지거리(m): 화면 가시 깊이(모바일 가로 약 27 m·세로 약 31 m)에 맞춤. 저격수는 경고 연출 유지를 위해 원거리 유지
  const BOSS_HP = 680;   // 구역 보스(지휘관) 기본 체력. 근거리 소총 20발. 어려움 ×1.3 → 884
  const KR = { rifle: 24, cmd: 22, gren: 21, mg: 28, sniper: 140 };   // 2차 조정(-25%): 소총 24 · 지휘관 22 · 척탄병 21 · 기관총 28
  function spawnUnit(zz, e, mode, pos) {
    if (e.dead || e.unit) return; const s = SOL.make(e.k, (pos ? pos[0] : e.x) - OX, (pos ? pos[1] : e.z) - OZ); e.unit = s; s.team = 'E'; s.Z = zz; s.ent = e; s.face = e.f || 0;
    if (e.roof != null) s.yFix = roofY(e.roof);
    s.hp = (e.k === 'cmd' ? BOSS_HP : 100) * mul(zz).hp * zz.hpM; s.onShot = onShot; s.mag = e.k === 'mg' ? 60 : e.k === 'sniper' ? 5 : 30; s.reloadDur = e.k === 'mg' ? 1.8 : 1.2;   // 구역 보스 = 지휘관. 체력 680 = 근거리(30 m 이하) 소총 34피해 기준 20발
    s.onHit = (x, d) => { const sh = G.lastShooter; if (!sh || sh.team !== 'P' || sh.cosm) return; dmgU(x, d, sh, sh === P && offScr(x)) };
    s.ai = { st: e.roof != null ? 'roof' : e.patrol ? 'patrol' : 'idle', aw: 0, think: Math.random() * .4, seeT: -99, lk: null, cd: R(.5, 1.5), hold: 0, pi: 0, wait: 0, cov: null, nadeCd: R(3, 8), lostT: 0, stuck: 0, mv: null, roof: e.roof != null };
    if (mode) { s.ai.st = mode; s.ai.lk = zz.lk ? { ...zz.lk } : { x: zz.lab[0] - OX, z: zz.lab[1] - OZ } }
    if (e.k === 'cmd' && !mode) { s.ai.hide = true; s.ai.st = 'idle' }   // 구역 보스: 은폐 대기
    zz.units.push(s) }
  function spawnZone(zz) { zz.st = 'active'; const L = [...zz.S.normal.filter(e => e.grp !== 'reserve'), ...zz.S.hard]; for (const e of L) spawnUnit(zz, e);
    // 예비대: 집결지 건물 앞에 모여 앉아 쉬는 상태로 배치
    let k = 0; for (const e of zz.S.normal) { if (e.grp !== 'reserve' || zz.resOut) continue; const a = k * 2.1, r = 1.3 + .7 * (k % 3); let px = zz.stg[0] + Math.cos(a) * r, pz = zz.stg[1] + Math.sin(a) * r; if (inBld(px, pz)) { px = zz.stg[0]; pz = zz.stg[1] }
      spawnUnit(zz, e, null, [px, pz]); if (e.unit) { e.unit.ai.rest = true; e.unit.ai.res = true; e.unit.face = Math.atan2(zz.lab[0] - px, zz.lab[1] - pz) } k++ } }
  function zCnt(zz) { const all = [...zz.S.normal, ...zz.S.hard], d = all.filter(e => e.dead).length; return [d, all.length - d] }
  function despawnZone(zz) { for (const u of zz.units) { if (!u.dead) u.ent.unit = null; SOL.remove(u) } zz.units = []; zz.st = 'idle' }
  // 플레이어 사격 피해 규칙(2026-12-10): 40 m 이하 34 · 40~70 m 17 · 70 m 초과 0 · 화면 밖 표적은 절반
  const SHOT_FULL = 30, SHOT_MAX = 52;   // 2차 조정(-25%)
  // 화면 안 판정: m = 화면 반폭·반높이 비율(1 = 화면 가장자리). 자동조준은 .8 안쪽만 허용
  function inView(x, m) { scP.set(x.x, gH(x.x, x.z) + 1.2, x.z).project(camera); return scP.z < 1 && Math.abs(scP.x) < m && Math.abs(scP.y) < m }
  function offScr(x) { return !inView(x, .95) }
  function shotDmg(sh, x, off) { const d = Math.hypot(x.x - sh.x, x.z - sh.z); if (d > SHOT_MAX) return 0; return (d <= SHOT_FULL ? 34 : 17) * (off ? .5 : 1) }
  function dmgU(x, d, sh, off) { if (x.dead) return; const dm = shotDmg(sh, x, off); if (dm <= 0) return; SOL.hit(x); x.hp -= dm; if (sh === P) { G.hits++; hitMark(x.hp <= 0) } if (x.ai.st !== 'combat') { x.ai.lk = { x: sh.x, z: sh.z }; x.ai.tp = sh; enterCombat(x) } if (x.hp <= 0) killU(x, d) }
  function killU(s, d, blast = 0) { if (s.dead) return; SOL.die(s, d || { x: 0, z: 1 }, blast); s.ent.dead = true; G.kills++; s.deadAt = performance.now(); s.burst = 0;
    const L = d ? Math.hypot(d.x, d.z) || 1 : 1; ev(['k', s.ent.id, d ? r2(d.x / L) : 0, d ? r2(d.z / L) : 1, r2(blast)]) }
  function setDiff(zz) { }   // 난이도는 시작 때 구역별로 정해짐(ZDIF)
  function alertZone(zz, lk) { zz.lk = { ...lk }; if (zz.alert) return; zz.alert = true; zz.alertT = 0;
    for (const u of zz.units) if (!u.dead && !u.ai.rest && (u.ai.st === 'idle' || u.ai.st === 'patrol')) { u.ai.lk = { ...lk }; u.ai.aw = .5; if (u.kind === 'rifle' || u.kind === 'gren') { u.ai.st = 'combat'; u.ai.lostT = 3.5; u.ai.cd = R(1, 3) } else u.ai.st = 'alert' }
    for (const v of VEH.list) if (v.stage === zz.n) v.alert = true;
    if (mul(zz).neighborHelp) for (const nb of zz.nb) { if (nb.st !== 'active') continue; let k = 0; for (const u of nb.units) { if (k >= mul(zz).neighborHelp) break; if (u.dead || u.ai.roof || u.ai.st === 'combat') continue; u.ai.st = 'help'; u.ai.lk = { ...lk }; u.Z = zz; k++ } } }
  function enterCombat(s) { if (s.ai.st === 'roof') { s.ai.combat = true } else s.ai.st = 'combat'; s.ai.lostT = 0; s.ai.cd = R(.4, .9) * mul(s.Z).react; alertZone(s.Z, s.ai.lk || { x: T.x, z: T.z }) }

  /* ---------- 이동(건물·차량·나무 막힘, 미끄러지기) ---------- */
  const kA = V3(0, 0, 0), kB = V3(0, 0, 0);
  function blocked(s, nx, nz) { if (Math.abs(nx) > OX - 4 || Math.abs(nz) > OZ - 4) return true; if (inBld(nx + OX, nz + OZ)) return true;
    kA.set(s.x, gH(s.x, s.z) + .55, s.z); kB.set(nx, gH(nx, nz) + .55, nz); const h = CB.segment(kA, kB, s); return !!(h && h.mat !== 'body' && h.mat !== 'leaf' && h.mat !== 'ground') }
  function tryMove(s, dx, dz) { const L = Math.hypot(dx, dz); if (L < 1e-5) return 0; const ex = dx / L * .35, ez = dz / L * .35;
    if (!blocked(s, s.x + dx + ex, s.z + dz + ez)) { s.x += dx; s.z += dz; return 1 }
    if (Math.abs(dx) > 1e-4 && !blocked(s, s.x + dx + Math.sign(dx) * .35, s.z)) { s.x += dx; return .6 }
    if (Math.abs(dz) > 1e-4 && !blocked(s, s.x, s.z + dz + Math.sign(dz) * .35)) { s.z += dz; return .6 } return 0 }
  function walk(s, tx, tz, sp, dt, faceMove = true) { const dx = tx - s.x, dz = tz - s.z, L = Math.hypot(dx, dz); if (L < .4) { s.spd = 0; s.vx = s.vz = 0; return true }
    const A = s.ai; let ux = dx / L, uz = dz / L;
    if (A.sideT > 0) { A.sideT -= dt; const sx = -uz * A.sideS, sz = ux * A.sideS; ux = sx * .85 + ux * .15; uz = sz * .85 + uz * .15; const k = Math.hypot(ux, uz) || 1; ux /= k; uz /= k }   // 막히면 옆으로 빠짐
    const st = Math.min(L, sp * dt), m = tryMove(s, ux * st, uz * st); s.spd = sp * m; s.vx = ux * s.spd; s.vz = uz * s.spd;
    if (faceMove) s.face += angDiff(Math.atan2(dx, dz), s.face) * Math.min(1, dt * 8);
    if (m === 0) { A.stuck += dt; if (A.stuck > .35 && !(A.sideT > 0)) { A.sideS = Math.random() < .5 ? 1 : -1; A.sideT = 1.1; A.stuck = 0 } } else A.stuck = Math.max(0, A.stuck - dt); return false }
  const still = s => { s.spd = 0; s.vx = s.vz = 0 };

  /* ---------- 적 사격 ---------- */
  const SPR = { rifle: .08, cmd: .085, gren: .085, mg: .09, sniper: .014 };
  function chest(y = 1.25) { return V3(T.x + (T.vx || 0) * .15, gH(T.x, T.z) + (T.crouch ? .85 : y), T.z + (T.vz || 0) * .15) }
  function firing() { const t = performance.now(); let n = 0; for (const u of SOL.list) if (u.team === 'E' && !u.dead && (u.burst > 0 || t - (u.firedAt || 0) < 900)) n++; for (const v of VEH.list) if (!v.dead && (v.burst > 0 || t - (v.firedAt || 0) < 900)) n++; return n }
  function fireAt(s, n) { s.firedAt = performance.now(); const a = mul(s.Z).acc * (1 + .05 * (s.Z.lvl || 0)), mv = s.spd > .3 ? 1.8 : 1; s.spread = SPR[s.kind] * mv / a * (T.spd > 3 ? 1.3 : 1) * (s.kind === 'sniper' && !((s.scrT || 0) > .4) ? 3.5 : 1); s.tgt = chest(); tA.set(s.x, eyeY(s), s.z); if (!los(tA, s.tgt, s, T)) { const hd = chest(1.6); if (los(tA, hd, s, T)) s.tgt = hd } SOL.fire(s, n); s.mag -= n; ev(['f', s.ent.id, n, r1(s.tgt.x), r1(s.tgt.y), r1(s.tgt.z), Math.round(s.spread * 1000) / 1000]) }

  /* ---------- 적 판단 ---------- */
  function think(s, dt) {
    const A = s.ai, zz = s.Z; A.tp = T = pickT(s.x, s.z); const Pd = T.dead; const d = Math.hypot(T.x - s.x, T.z - s.z);
    const rng = KR[s.kind] * (zz.diff === 'hard' ? 1.15 : 1);
    let see = false;
    if (!Pd && d < rng && performance.now() > graceOf(T)) { const fwd = Math.atan2(T.x - s.x, T.z - s.z), inF = Math.abs(angDiff(fwd, s.face)) < 1.25 || d < 10 || A.st === 'combat' || A.combat;
      if (inF) { tA.set(s.x, eyeY(s), s.z); see = los(tA, chest(1.4), s, T) } }
    if (see) { A.seeT = performance.now(); A.lk = { x: T.x, z: T.z } }
    if (A.st === 'idle' || A.st === 'patrol' || A.st === 'alert' || (A.st === 'roof' && !A.combat)) {
      if (see) { A.aw += A.dt * (.25 + 1.8 * Math.max(0, 1 - d / rng)) * (A.st === 'alert' || A.st === 'roof' && zz.alert ? 2 : 1) / mul(zz).react; if (A.aw >= 1) enterCombat(s) }
      else A.aw = Math.max(0, A.aw - A.dt * .15) }
    if (A.st === 'combat' || A.st === 'help' || A.st === 'advance' || A.combat) {
      const seen = performance.now() - A.seeT < 700;
      if (seen) { A.lostT = 0; if ((A.st === 'help' || A.st === 'advance') && d < 45) A.st = 'combat' } else A.lostT += A.dt;
      // 엄폐 고르기
      // 엄폐 재선택(2차 조정): 엄폐가 없으면 1.2초마다, 있어도 4초마다 다시 고름 (기존 7초·50%)
      if (A.st === 'combat' && !A.roof && s.kind !== 'sniper' && ((!A.cov && A.covT > 1.2) || A.covT > 4 || A.stuck > 1.2)) { A.covT = 0; A.stuck = 0; pickCover(s) }
      // 척탄병
      if (s.kind === 'gren' && A.nadeCd <= 0 && A.lk && !s.full && !(s.gRel > 0) && (s.scrT || 0) > .4) { const dl = Math.hypot(A.lk.x - s.x, A.lk.z - s.z);
        if (dl > 9 && dl < 28 && (!seen || Math.random() < .4)) { A.nadeCd = zz.diff === 'hard' ? R(6, 9) : R(9, 14); const to = V3(A.lk.x + R(-1.5, 1.5), 0, A.lk.z + R(-1.5, 1.5)); to.y = gH(to.x, to.z);
          s.face = Math.atan2(to.x - s.x, to.z - s.z); s.gTo = to; s.gRel = 1.0; SOL.throw(s, .9); ev(['th', s.ent.id]); if (AU) AU.play('pin', V3(s.x, gH(s.x, s.z) + 1.3, s.z), { delay: .25, gain: 1.4 }) } }
      // 놓침 → 수색 → 경계로 복귀
      if (A.lostT > 18 && !A.roof) { A.st = 'alert'; A.cov = null } } }

  function pickCover(s) { const A = s.ai; const lk = A.lk || { x: T.x, z: T.z }; let best = null, bs = -1e9; const pe = V3(lk.x, gH(lk.x, lk.z) + 1.4, lk.z);
    const cs = covNear(s.x, s.z, 28); for (let i = 0; i < Math.min(cs.length, 14); i++) { const c = cs[(Math.random() * cs.length) | 0]; if (c.by && c.by !== s && !c.by.dead) continue;
      const dp = Math.hypot(c.x - lk.x, c.z - lk.z), dm = Math.hypot(c.x - s.x, c.z - s.z); if (dp < 8 || dp > 70) continue;
      tA.set(c.x, gH(c.x, c.z) + 1.5, c.z); const vis = los(tA, pe, s, T); let low = false; if (c.low) { tA.y -= .6; low = !los(tA, pe, s, T) }
      // 은폐(2차 조정): 체력 50 미만이면 플레이어 시선에서 가려지는 엄폐 가점
      const hid = s.hp < 50 && !los(V3(T.x, eyeY(T), T.z), tA, s, T);
      const sc = (vis ? 3 : -1) + (low ? 2.5 : 0) + (hid ? 3 : 0) - dm * .12 - Math.abs(dp - 28) * .03; if (sc > bs) { bs = sc; best = c } }
    if (A.cov) A.cov.by = null; A.cov = best; if (best) best.by = s }

  /* ---------- 적 한 프레임 ---------- */
  function stepU(s, dt) {
    const A = s.ai; if (s.dead) return; T = okT(A.tp) ? A.tp : (A.tp = pickT(s.x, s.z)); A.think -= dt; A.covT = (A.covT || 0) + dt; A.nadeCd -= dt; A.cd -= dt;
    if (A.think <= 0) { A.dt = .3 + Math.random() * .15; A.think = A.dt; think(s, dt) }
    if (s.gRel > 0) { s.gRel -= dt; still(s); if (s.gRel <= 0 && !s.dead) { const hp = handPos(s); const g = GR.spawn(hp, s.gTo, s); if (g) warnFor(g); ev(['g', r2(hp.x), r2(hp.y), r2(hp.z), r1(s.gTo.x), r1(s.gTo.y), r1(s.gTo.z), 'E', s.ent.id]); if (AU) AU.play('throw', hp) } return }
    const seen = performance.now() - A.seeT < 700, d = Math.hypot(T.x - s.x, T.z - s.z);
    // 사격
    const fighting = A.st === 'combat' || A.combat || ((A.st === 'help' || A.st === 'advance') && seen);
    const inS = onScr(s, s.x, eyeY(s), s.z, dt);
    if (fighting && seen && !T.dead && (inS || s.kind === 'sniper')) {   // 저격수만 화면 밖에서도 사격(대신 명중률 낮음)
 s.aim = s.reloadT <= 0; const want = Math.atan2(T.x - s.x, T.z - s.z); s.face += angDiff(want, s.face) * Math.min(1, dt * 7);
      if (s.kind === 'sniper') { A.hold += dt; if (A.hold > (s.Z.diff === 'hard' ? 1.0 : 1.3) && A.cd <= 0 && s.burst <= 0) { fireAt(s, 1); A.cd = R(3.2, 4.5) * mul(s.Z).react; A.hold = 0 } }
      else if (A.cd <= 0 && s.burst <= 0 && s.aimW > .7 && firing() >= (s.ent && s.ent.k === 'cmd' ? 99 : s.Z.diff === 'hard' ? 5 : 3)) A.cd = R(.3, .8);
      else if (A.cd <= 0 && s.burst <= 0 && s.aimW > .7) { const n = s.kind === 'mg' ? (6 + Math.random() * 5 | 0) : (3 + Math.random() * 3 | 0); fireAt(s, n);
        A.cd = (s.kind === 'mg' ? R(1.4, 2.4) : R(.9, 1.8)) * mul(s.Z).react * (1 - .05 * (s.Z.lvl || 0)) } }
    else { A.hold = Math.max(0, A.hold - dt * 2); if (!fighting) s.aim = A.st === 'alert' || A.st === 'combat' }
    if (s.mag <= 0 && s.reloadT <= 0) { SOL.reload(s); s.mag = s.kind === 'mg' ? 60 : s.kind === 'sniper' ? 5 : 30 }
    // 이동
    // 구역 보스(지휘관) 은폐(3차): 중심 건물 뒤에 웅크려 숨어 있다가, 30 m 이내 접근 또는 구역 경보 중 60 m 이내에서 등장
    if (A.hide) { if (d < 30 || A.st === 'combat' || (s.Z.alert && d < 60)) A.hide = false; else { still(s); s.crouch = true; return } }
    if (A.roof || A.st === 'idle') { still(s); s.crouch = (A.roof && !seen) || !!A.rest; return }
    if (A.st === 'patrol') { const pt = s.ent.patrol; if (A.wait > 0) { A.wait -= dt; still(s); return } const t = pt[A.pi % pt.length];
      if (walk(s, t[0] - OX, t[1] - OZ, 1.45, dt) || A.stuck > 2) { A.pi++; A.stuck = 0; if (Math.random() < .25) A.wait = R(1.5, 3) } s.aim = false; s.crouch = false; return }
    if (A.st === 'alert') { s.crouch = false; if (A.lk && Math.hypot(A.lk.x - s.x, A.lk.z - s.z) > 6 && Math.random() < .002) A.lk = null; still(s); if (!(A.scanT > 0)) { A.scanT = R(.9, 1.6); A.scanA = (Math.random() - .5) * 1.2 } A.scanT -= dt; const base = A.lk ? Math.atan2(A.lk.x - s.x, A.lk.z - s.z) : s.face; s.face += angDiff(base + A.scanA, s.face) * Math.min(1, dt * 3); return }
    if (A.st === 'help' || A.st === 'advance') { const t = A.lk || { x: T.x, z: T.z }; s.crouch = false; if (walk(s, t.x, t.z, 4.2, dt, !seen) || A.stuck > 2) { A.st = 'combat'; A.stuck = 0 } return }
    if (A.st === 'combat') {
      if (A.final && d > 20) { s.crouch = false; walk(s, T.x, T.z, seen ? 2.6 : 1.5, dt); return }   // 최종보스: 천천히 플레이어를 찾아다니며 교전
      if (seen && s.kind !== 'mg' && s.kind !== 'sniper' && (s.offT || 0) > 1.5) { A.cov = null; s.crouch = false; walk(s, T.x, T.z, 3.4, dt); return }   // 화면 밖이면 화면 안으로 다가옴
      if (s.kind === 'mg' || s.kind === 'sniper') { still(s); s.crouch = !seen && s.reloadT <= 0 ? true : s.reloadT > 0; return }
      if (A.cov) { const at = Math.hypot(A.cov.x - s.x, A.cov.z - s.z) < .8;
        if (!at) { s.crouch = false; walk(s, A.cov.x, A.cov.z, seen ? 2.6 : 4.2, dt, !seen); return }
        still(s); s.crouch = A.cov.low ? (s.burst <= 0 && (A.cd > .5 || s.reloadT > 0)) : s.reloadT > 0; return }
      // 엄폐 없음: 보이면 쏘며 천천히 접근, 안 보이면 마지막 위치로
      if (!seen && A.lk && A.lostT > 3) { s.crouch = false; if (walk(s, A.lk.x, A.lk.z, 2.4, dt)) A.lk = null; return }
      // 엄폐 없음(2차 조정): 제자리에 서 있지 않고 좌우 4~7 m를 옮겨 다니며 쏨, 주기적으로 몸을 낮춤
      if (seen) {
        if (!A.sx || Math.hypot(A.sx - s.x, A.sz - s.z) < .6 || A.stuck > 1.2 || (A.sT = (A.sT || 0) - dt) <= 0) {
          const lk = A.lk || { x: T.x, z: T.z }, ang = Math.atan2(lk.x - s.x, lk.z - s.z) + (Math.random() < .5 ? 1 : -1) * Math.PI / 2, r = 4 + Math.random() * 3;
          A.sx = s.x + Math.sin(ang) * r; A.sz = s.z + Math.cos(ang) * r; A.sT = 2.5 + Math.random() * 2 }
        s.crouch = s.reloadT <= 0 && Math.sin(performance.now() / 900 + (s.seed || 0)) > .4;
        walk(s, A.sx, A.sz, 2.2, dt); return }
      still(s); s.crouch = false } }

  /* ---------- 차량 ---------- */
  const vTmp = V3(0, 0, 0);
  function stepV(v, dt) { T = okT(v.tp) ? v.tp : (v.tp = pickT(v.x - OX, v.z - OZ)); const zz = zf(v.stage); if (v.dead || v.off || !zz || zz.st === 'captured') { if (v.aimYaw != null) { v.aimYaw = null; v.hold = false } return }
    const x = v.x - OX, z = v.z - OZ, d = Math.hypot(T.x - x, T.z - z), rng = (v.kind === 'jeep' ? 22 : 28) * (zz.diff === 'hard' ? 1.15 : 1), now = performance.now(); v.vt = (v.vt || 0) - dt; v.cd = (v.cd || R(1, 2)) - dt; v.cc = (v.cc || R(2, 4)) - dt;
    // 시야: 순찰차 40 m·차체 앞 ±60°, 장갑차 55 m·포탑 앞 ±60° / 1~2초에 걸쳐 알아챔 / 무적 시간 지킴 / 구역 경보는 내가 구역 안·경계 25 m 안일 때만
    if (v.vt <= 0) { v.vt = .2; v.see = false; let vis = false; v.tp = pickT(x, z);
      if (d < rng && !T.dead && now > graceOf(T)) { const wy0 = Math.atan2(T.x - x, T.z - z), fc = v.kind === 'jeep' ? v.yaw : v.yaw + v.tur.rotation.y, eng = v.alert && now - (v.lt || -1e9) < 6000;
        if (Math.abs(angDiff(wy0, fc)) < 1.05 || d < 10 || eng) { vTmp.set(x, v.col.y1 + .5, z); vis = los(vTmp, chest(1.3), null, T) } }
      if (vis) v.aw = (v.aw || 0) + .2 * (.5 + 1.5 * Math.max(0, 1 - d / rng)) / mul(zz).react; else v.aw = Math.max(0, (v.aw || 0) - .2 * .3);
      if (vis && (v.aw >= 1 || (v.alert && now - (v.lt || -1e9) < 6000))) { v.see = true; v.lt = now; v.alert = true; if (zoneAt(T.x + OX, T.z + OZ) === zz.n || polyD(zz.poly, T.x + OX, T.z + OZ) < 25) alertZone(zz, { x: T.x, z: T.z }) } }
    const seen = performance.now() - (v.lt || -1e9) < 1500;
    if (!v.alert) return; v.hold = false;   // 순찰차는 발견 후에도 멈추지 않고 계속 순찰(2차 조정)
    const wy = Math.atan2(T.x - x, T.z - z); v.aimYaw = angDiff(wy, v.yaw);
    const vin = onScr(v, x, v.col.y1, z, dt);
    if (!seen || !vin || Math.abs(angDiff(v.aimYaw, v.tur.rotation.y)) > .2) return;
    const zm = mul(zz);
    if (v.cd <= 0 && firing() >= (zz.diff === 'hard' ? 5 : 3)) v.cd = R(.4, .9);
    else if (v.cd <= 0) { v.firedAt = performance.now(); v.burst = v.kind === 'jeep' ? 6 : 5; v.cd = (v.kind === 'jeep' ? R(2, 3.2) : R(2.5, 3.5)) * zm.react; v.ft = 0 }
    if (v.burst > 0) { v.ft -= dt; if (v.ft <= 0) { v.ft = .1; v.burst--; v.tur.updateMatrixWorld(true); const o = v.tur.localToWorld(vTmp.set(v.kind === 'jeep' ? 0 : .35, v.kind === 'jeep' ? .35 : .25, 1.4));
        const t = chest(), dir = t.sub(o).normalize(), sp = .1 / zm.acc; dir.x += (Math.random() - .5) * sp; dir.y += (Math.random() - .5) * sp * .5; dir.z += (Math.random() - .5) * sp; dir.normalize();
        shoot(o.clone(), dir, { team: 'E', kind: v.kind === 'jeep' ? 'jeep' : 'apc', v, Z: zz, x: o.x, z: o.z }); ev(['vb', v.i, r2(o.x), r2(o.y), r2(o.z), r2(dir.x), r2(dir.y), r2(dir.z)]) } }
    if (v.kind === 'apc' && v.cc <= 0 && d > 12) { v.cc = R(5, 7) * zm.react; v.tur.updateMatrixWorld(true); const o = v.tur.localToWorld(V3(0, .2, 2.2)), t = chest(1), dir = t.clone().sub(o).normalize(); const sp = .03 / zm.acc;
      dir.x += (Math.random() - .5) * sp; dir.z += (Math.random() - .5) * sp; dir.normalize(); const h = CB.ray(o, dir, 150, null); const p = h ? h.p : o.clone().addScaledVector(dir, 150);
      if (AU) AU.play('sniper', o, { gain: 1.3, rate: .7 }); setTimeout(() => boom(p, .7), Math.min(400, o.distanceTo(p) / 600 * 1000)); ev(['ac', r1(o.x), r1(o.y), r1(o.z), r1(p.x), r1(p.y), r1(p.z)]) } }

  /* ---------- 폭발 피해(index의 onBoom에서 호출) ---------- */
  const bV = V3(0, 0, 0);
  G.blast = (p, k = 1, own) => { if (GUEST) return; const o = p.clone(); o.y += .3; const src = own && own.team === 'P' ? own : P;
    for (const s of SOL.list) { if (s.off || s.dead || !(s.team)) continue; bV.set(s.x, (s.yFix ?? gH(s.x, s.z)) + (s.crouch ? .8 : 1.1), s.z); const d = bV.distanceTo(o); if (d > 6 * k) continue;
      const h = CB.segment(o, bV, s); if (h && h.mat !== 'body' && h.t < d - .3) continue; const dir = { x: bV.x - o.x, z: bV.z - o.z };
      if (s.team === 'P') { if (own && own.team === 'P' && own !== s) continue; const dm = d < 2.2 * k ? 200 : 90 * (1 - d / (6 * k)) + 15; if (s === P) hurt(dm, dir); else hurtR(s, dm, dir, null) }
      else if (d < 3.3 * k) { if (!s.ent.dead) { killU(s, dir, Math.min(1, 1.25 - d / 3.3)) } }
      else { SOL.hit(s); s.hp -= 40; if (s.hp <= 0) killU(s, dir); else if (s.ai.st !== 'combat') { s.ai.lk = { x: src.x, z: src.z }; s.ai.tp = src; enterCombat(s) } } }
    // 차량 격파 = 처치 수
    for (const v of VEH.list) if (v.dead && !v.counted) { v.counted = true; G.kills++ } };
  const handPos = s => { const v = V3(0, 0, 0); s.B.RightHand.getWorldPosition(v); return v };

  /* ---------- 입력 ---------- */
  const key = {}, ms = { x: innerWidth / 2, y: innerHeight / 2, down: false, rdown: false }; let camAz = P.face + Math.PI, camD = mob ? 32 : 38, camPitch = .74;
  const onKey = e => { if (!G.on) return; const k = e.key.toLowerCase(); if (['w', 'a', 's', 'd', ' ', 'shift', 'q', 'e', 'r', 'g', 'c', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    if (e.type === 'keydown') { if (!key[k]) { if (k === 'r') reload(); if (k === 'g') nAim(true); if (k === 'c') G.crouch = !G.crouch; if (k === ' ') roll() } key[k] = true } else { if (k === 'g' && key.g) nade(); key[k] = false } };
  addEventListener('keydown', onKey); addEventListener('keyup', onKey);
  const cv = renderer.domElement;
  cv.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { ms.x = e.clientX; ms.y = e.clientY } });
  cv.addEventListener('pointerdown', e => { if (!G.on || e.pointerType !== 'mouse') return; if (e.button === 0) ms.down = true; if (e.button === 2) ms.rdown = true });
  addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') return; if (e.button === 0) ms.down = false; if (e.button === 2) ms.rdown = false });
  cv.addEventListener('contextmenu', e => { if (G.on) e.preventDefault() });
  cv.addEventListener('wheel', e => { if (!G.on) return; camD = cl(camD * (e.deltaY > 0 ? 1.1 : .9), 12, 70) }, { passive: true });
  // 휴대폰 막대
  const joy = { L: { x: 0, y: 0, id: null }, R: { x: 0, y: 0, id: null } };
  function nTo() { let to = G.aimPt ? G.aimPt.clone() : V3(P.x + Math.sin(P.face) * 15, 0, P.z + Math.cos(P.face) * 15);
    if (mob) { const D = G.nDrag, L = D ? Math.hypot(D.x, D.y) : 0;   // 휴대폰: 버튼을 끈 방향 = 방향, 끈 길이 = 거리(최대 30 m). 안 끌면 보는 방향 15 m
      if (L > .15) { const f = V3(0, 0, 0); camera.getWorldDirection(f); f.y = 0; f.normalize(); const rx = -f.z, rz = f.x, dx = f.x * -D.y + rx * D.x, dz = f.z * -D.y + rz * D.x, l = Math.hypot(dx, dz) || 1, r = Math.max(3, Math.min(1, L) * GR.MAXR);
        to = V3(P.x + dx / l * r, 0, P.z + dz / l * r) } else to = V3(P.x + Math.sin(P.face) * 15, 0, P.z + Math.cos(P.face) * 15) } const dx = to.x - P.x, dz = to.z - P.z, L = Math.hypot(dx, dz), k = L > GR.MAXR ? GR.MAXR / L : 1; to.set(P.x + dx * k, 0, P.z + dz * k); to.y = gH(to.x, to.z); return to }
  function nAim(on) { G.nAim = on && !P.dead && G.nades > 0 && !(G.gRel > 0) && G.nq > 0; if (!G.nAim) GR.preview(null) }
  function nade() { const was = G.nAim; nAim(false); if (was && P.full && !P.dead) { G.nPend = true; return } if (!was || P.dead || G.nades <= 0 || G.gRel > 0 || G.nq <= 0 || P.full) return; const to = nTo(), dx = to.x - P.x, dz = to.z - P.z;
    P.face = Math.atan2(dx, dz); SOL.throw(P); G.gRel = .45; G.gTo = to; G.nades--; G.nq = Math.max(0, G.nq - 1); G.nadeMax = NCH[NQ - G.nq]; G.nadeCd = G.nadeMax }   // 쓴 개수만큼 바로 충전: 1발 3초·2발 10초·3발 20초
  function roll() { if (P.dead || P.full || G.rollT > 0) return; SOL.roll(P); G.rollT = .75; G.rollDir = G.mv && (G.mv.x || G.mv.z) ? { ...G.mv } : { x: Math.sin(P.face), z: Math.cos(P.face) } }

  /* ---------- 화면(HUD · 미니맵 · 메시지) ---------- */
  const css = document.createElement('style'); css.textContent = `
  body.gaming #bar,body.gaming #solbar,body.gaming .hud:not(.g),body.gaming #help{display:none!important}
  #gMap{box-shadow:0 2px 8px rgba(0,0,0,.5)}
  body.gaming canvas{cursor:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12'><circle cx='6' cy='6' r='2.5' fill='white' stroke='black' stroke-width='1'/></svg>") 6 6,crosshair}
  .g{position:fixed;z-index:8;color:#fff;font:15px "Do Hyeon",sans-serif;text-shadow:0 1px 2px #000;pointer-events:none}
  #gHud{left:12px;bottom:12px;background:rgba(12,16,14,.32);border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:8px 12px;min-width:210px}
  #gHud .hp{height:10px;background:#2b2b2b;border-radius:5px;overflow:hidden;margin:4px 0 6px}#gHud .hp i{display:block;height:100%;background:linear-gradient(90deg,#d33,#f6c24a);width:100%}
  #gTop{left:50%;top:10px;transform:translateX(-50%);text-align:center;background:rgba(12,16,14,.6);border-radius:10px;padding:6px 14px;font-size:16px}
  #gMsg{left:50%;top:22%;transform:translateX(-50%);font-size:26px;text-align:center;transition:opacity .4s}
  #gMap{right:10px;top:10px;border:1px solid rgba(255,255,255,.2);border-radius:8px;background:rgba(10,14,12,.08)}
  #gVig{inset:0;box-shadow:inset 0 0 160px 40px rgba(210,0,0,.9);opacity:0;transition:opacity .25s}
  #gExit{right:10px;top:${mob ? Math.round(Math.max(125, Math.min(170, Math.min(innerWidth, innerHeight) * .22))) + 20 : 222}px;pointer-events:auto;background:rgba(20,20,20,.7);color:#fff;border:1px solid #666;border-radius:8px;padding:6px 10px;font:14px "Do Hyeon",sans-serif}
  #gHelp{left:12px;top:10px;font-size:13px;background:rgba(12,16,14,.55);border-radius:8px;padding:6px 10px;line-height:1.5}
  .gj{position:fixed;bottom:22px;width:140px;height:140px;border-radius:50%;background:rgba(255,255,255,.08);border:2px solid rgba(255,255,255,.25);z-index:9;touch-action:none}
  .gj i{position:absolute;left:45px;top:45px;width:50px;height:50px;border-radius:50%;background:rgba(255,255,255,.35)}
  ${mob ? `#gHud{left:8px;top:44px;bottom:auto;min-width:0;padding:5px 9px;font-size:13px}#gTop{left:8px;top:8px;transform:none;font-size:13px;padding:4px 9px;max-width:calc(100% - 160px)}#gMsg{font-size:19px;top:30%;width:90%}body.gaming #cred{bottom:auto;top:${Math.round(Math.max(125, Math.min(170, Math.min(innerWidth, innerHeight) * .22))) + 62}px;right:8px;max-width:150px;font-size:9px;text-align:right}` : ''}
  .gb{position:fixed;z-index:9;width:62px;height:62px;border-radius:50%;background:rgba(30,30,30,.6);border:2px solid rgba(255,255,255,.35);color:#fff;font:15px "Do Hyeon",sans-serif;touch-action:none;transition:transform .07s,background .07s,opacity .15s;-webkit-tap-highlight-color:transparent}
  .gb.dn{transform:scale(.84);background:rgba(255,210,60,.85);border-color:#ffe08a;color:#222}.gb.on{background:rgba(50,160,80,.85);border-color:#7dffa0}.gb.cd{opacity:.45}
  .gb.cg{background:radial-gradient(closest-side,#262626 78%,transparent 80%),conic-gradient(#ffd23c calc(var(--p)*1%),rgba(255,255,255,.16) 0);border-color:rgba(255,210,60,.5);font-size:19px}
  .gb.rdy{animation:gRdy .35s}@keyframes gRdy{0%{transform:scale(1.18);background:rgba(255,210,60,.95);color:#222}100%{transform:scale(1)}}
  .gg{display:inline-block;width:13px;height:13px;border-radius:50%;vertical-align:-2px;margin-left:4px;background:conic-gradient(#ffd23c calc(var(--p)*1%),rgba(255,255,255,.22) 0)}`;
  document.head.appendChild(css); document.body.classList.add('gaming');
  const mk = (tag, id, cls = 'g', html = '') => { const e = document.createElement(tag); e.id = id; e.className = cls; e.innerHTML = html; document.body.appendChild(e); return e };
  const ret = mk('div', 'gRet'); ret.style.cssText = 'width:34px;height:34px;margin:0;border:2px solid #fff;border-radius:50%;left:0;top:0;display:none;box-shadow:0 0 0 1px rgba(0,0,0,.45),inset 0 0 0 1px rgba(0,0,0,.35);box-sizing:border-box';
  ret.innerHTML = '<i style="position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.5)"></i>';
  const hm = mk('div', 'gHit'); hm.style.cssText = 'left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;opacity:0;font:bold 22px/22px sans-serif;text-align:center;transition:opacity .15s'; hm.textContent = '×';
  function hitMark(kill) { hm.style.color = kill ? '#ff3b30' : '#fff'; hm.style.fontSize = kill ? '28px' : '22px'; hm.style.opacity = 1; hm.style.transform = ret.style.transform.replace(/translate\(([-\d.]+)px,([-\d.]+)px\)/, (m, a, b) => `translate(${+a + parseFloat(ret.style.width) / 2}px,${+b + parseFloat(ret.style.width) / 2}px)`);
    clearTimeout(hitMark.t); hitMark.t = setTimeout(() => hm.style.opacity = 0, kill ? 320 : 140); if (AU) AU.play('imp_metal', null, { gain: kill ? .5 : .3, rate: kill ? 1.3 : 1.9, noOcc: true }) }
  const rl = mk('div', 'gRl'); rl.style.cssText = 'left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;display:none;-webkit-mask:radial-gradient(closest-side,transparent 72%,#000 74%);mask:radial-gradient(closest-side,transparent 72%,#000 74%)';
  // 차량 체력 막대: 손상된 차량 위(80 m 안)
  const vbE = []; const vbP = V3(0, 0, 0);
  function vbar() { let k = 0; for (const v of VEH.list) { if (v.dead || v.off && !v.dmg || !v.dmg) continue; vbP.set(v.x - OX, v.col.y1 + 1.2, v.z - OZ); if (vbP.distanceTo(V3(P.x, vbP.y, P.z)) > 80) continue; vbP.project(camera); if (vbP.z > 1 || Math.abs(vbP.x) > 1.05 || Math.abs(vbP.y) > 1.05) continue;
      let e = vbE[k]; if (!e) { e = vbE[k] = mk('div', 'gVb' + k); e.style.cssText = 'left:0;top:0;width:46px;height:6px;margin:-3px 0 0 -23px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.5);border-radius:3px;overflow:hidden'; e.innerHTML = '<i style="display:block;height:100%"></i>' }
      const f = 1 - v.dmg; e.style.display = ''; e.style.transform = `translate(${(vbP.x + 1) / 2 * innerWidth}px,${(1 - vbP.y) / 2 * innerHeight}px)`; e.firstChild.style.width = Math.round(f * 100) + '%'; e.firstChild.style.background = f > .5 ? '#f6c24a' : '#e5402a'; k++ }
    for (let i = k; i < vbE.length; i++) vbE[i].style.display = 'none' }
  const nDl = mk('div', 'gNd'); nDl.style.cssText = 'left:0;top:0;display:none;font-size:14px;color:#ffe08a';
  /* 화면 안 판정: 적이 플레이어 화면 안에 0.4초 이상 있어야 사격·투척 */
  const scP = V3(0, 0, 0);
  function onScr(o, x, y, z, dt) { scP.set(x, y, z).project(T === P ? camera : T.cam); const v = scP.z < 1 && Math.abs(scP.x) < .9 && Math.abs(scP.y) < .88; o.scrT = v ? (o.scrT || 0) + dt : 0; o.offT = v ? 0 : (o.offT || 0) + dt; return o.scrT > .4 }
  /* 화면 밖 적 표시: 나를 발견한 70 m 안 적을 화면 가장자리 빨간 꺾쇠로 */
  const edE = [];
  function edges() { let k = 0; const now = performance.now(), W = innerWidth, H = innerHeight;
    const put = (x, y, z, d) => { scP.set(x, y, z).project(camera); let px = scP.x, py = scP.y; if (scP.z < 1 && Math.abs(px) < .95 && Math.abs(py) < .95) return; if (scP.z > 1) { px = -px; py = -py }
      const m = Math.max(Math.abs(px), Math.abs(py)) || 1; px = px / m * .9; py = py / m * (H > W ? .8 : .86); const a = Math.atan2(px * W, py * H);
      let e = edE[k]; if (!e) { e = edE[k] = mk('div', 'gEd' + k); e.style.cssText = 'left:0;top:0;width:0;height:0;margin:-9px 0 0 -9px;border-left:9px solid transparent;border-right:9px solid transparent;border-bottom:16px solid #ff3b30' }
      e.style.display = ''; e.style.opacity = (.35 + .65 * (1 - d / 70)).toFixed(2); e.style.transform = `translate(${(px + 1) / 2 * W}px,${(1 - py) / 2 * H}px) rotate(${a}rad)`; k++ };
    if (!P.dead) { for (const s of SOL.list) { if (s.team !== 'E' || s.dead || s.off || !s.ai || now - s.ai.seeT > 3000) continue; const d = Math.hypot(s.x - P.x, s.z - P.z); if (d < 70) put(s.x, eyeY(s), s.z, d) }
      for (const v of VEH.list) { if (v.dead || v.off || !v.alert) continue; const x = v.x - OX, z = v.z - OZ, d = Math.hypot(x - P.x, z - P.z); if (d < 70) put(x, v.col.y1, z, d) } }
    for (let i = k; i < edE.length; i++) edE[i].style.display = 'none' }
  const aimO = V3(0, 0, 0), aimD = V3(0, 0, 0), aimIp = V3(0, 0, 0), aimR = V3(0, 0, 0), aimT = V3(0, 0, 0);
  const aLine = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: .5, gapSize: .5, transparent: true, opacity: .2, depthTest: false }));
  aLine.renderOrder = 10; aLine.frustumCulled = false; aLine.visible = false; scene.add(aLine);
  const hud = mk('div', 'gHud'), top = mk('div', 'gTop'), msgE = mk('div', 'gMsg'), vig = mk('div', 'gVig'); const map = mk('canvas', 'gMap'); const MS = mob ? Math.round(Math.max(125, Math.min(170, Math.min(innerWidth, innerHeight) * .22))) : 200; /* 큰 휴대폰 화면(폴드 펼침)은 미니맵도 조금 크게 */ map.width = map.height = MS * devicePixelRatio; map.style.width = map.style.height = MS + 'px';
  const ex = mk('button', 'gExit', 'g', '게임 나가기'); ex.onclick = () => { G.save(); location.reload() };
  if (!mob) mk('div', 'gHelp', 'g', 'WASD 이동 · 마우스 조준 · 왼쪽 버튼 사격<br>R 재장전 · G 누르고 조준→떼면 수류탄 · C 앉기 · Space 구르기 · Shift 달리기<br>Q/E 시점 회전 · 휠 확대·축소 · M 전체 지도');
  const arr = mk('div', 'gArr'); arr.style.cssText = 'left:50%;top:50%;width:0;height:0;border-left:16px solid transparent;border-right:16px solid transparent;border-bottom:34px solid rgba(255,40,30,.85);opacity:0;transition:opacity .3s';
  function hitDir(x, z) { const f = V3(0, 0, 0); camera.getWorldDirection(f); const a = Math.atan2(x - P.x, z - P.z) - Math.atan2(f.x, f.z); const r = Math.min(innerWidth, innerHeight) * .36;
    arr.style.transform = `translate(${-Math.sin(a) * r - 16}px,${-Math.cos(a) * r - 17}px) rotate(${-a}rad)`; arr.style.opacity = 1; clearTimeout(hitDir.t); hitDir.t = setTimeout(() => arr.style.opacity = 0, 900) }
  function flash(k) { vig.style.opacity = .25 + .6 * k; clearTimeout(flash.t); flash.t = setTimeout(() => vig.style.opacity = 0, 220) }
  let msgT = 0; function msg(t, ms_ = 2500, col = '#fff') { msgE.innerHTML = t; msgE.style.color = col; msgE.style.opacity = 1; msgT = performance.now() + ms_ } G.msg = msg;
  if (mob) { for (const side of ['L', 'R']) { const e = mk('div', 'gj' + side, 'gj', '<i></i>'); e.style[side === 'L' ? 'left' : 'right'] = '22px'; const J = joy[side], knob = e.firstChild;
      const upd = t => { const r = e.getBoundingClientRect(), cx = r.left + 70, cy = r.top + 70; let dx = (t.clientX - cx) / 55, dy = (t.clientY - cy) / 55; const L = Math.hypot(dx, dy); if (L > 1) { dx /= L; dy /= L } knob.style.transform = `translate(${dx * 45}px,${dy * 45}px)`;
        const Ln = Math.min(1, L), k = Ln < .15 ? 0 : (Ln - .15) / .85 / (Ln || 1); J.x = dx * k; J.y = dy * k };   // 무반응 15% → 남은 범위를 0~1로 다시 늘림
      e.addEventListener('pointerdown', ev => { J.id = ev.pointerId; try { e.setPointerCapture(ev.pointerId) } catch (_) { } upd(ev) }); e.addEventListener('pointermove', ev => { if (ev.pointerId === J.id) upd(ev) });
      const end = ev => { if (ev.pointerId !== J.id) return; J.id = null; J.x = J.y = 0; knob.style.transform = ''; if (side === 'L') { e.style.left = '22px'; e.style.bottom = '22px'; e.style.top = '' } }; e.addEventListener('pointerup', end); e.addEventListener('pointercancel', end);
      if (side === 'L') { // 떠 있는 이동 막대: 화면 왼쪽 아래 절반 아무 곳이나 누르면 그 자리에 막대가 생김
        const zn = mk('div', 'gjZone', 'g'); zn.style.cssText = 'left:0;bottom:0;width:50%;height:55%;pointer-events:auto;touch-action:none;z-index:7';
        zn.addEventListener('pointerdown', ev => { if (J.id != null) return; e.style.left = Math.max(4, ev.clientX - 70) + 'px'; e.style.bottom = Math.max(4, innerHeight - ev.clientY - 70) + 'px'; J.id = ev.pointerId; try { zn.setPointerCapture(ev.pointerId) } catch (_) { } upd(ev) });
        zn.addEventListener('pointermove', ev => { if (ev.pointerId === J.id) upd(ev) }); zn.addEventListener('pointerup', end); zn.addEventListener('pointercancel', end) } }
    // 조작 버튼(재장전은 자동이라 제외): 누르면 노랗게 작아짐 + 짧은 진동, 앉기는 켜지면 초록, 대기 중이면 흐림
    const vib = () => { try { navigator.vibrate && navigator.vibrate(12) } catch (_) { } };
    (innerHeight < 520 && innerWidth > innerHeight ? [['수류탄', 22, 172], ['구르기', 96, 186], ['앉기', 22, 244]] : [['수류탄', 186, 22], ['구르기', 186, 100], ['앉기', 262, 61]]).forEach(([t, b, r]) => { const e = mk('button', 'gb' + t, 'gb', t); e.style.bottom = b + 'px'; e.style.right = r + 'px';
      const up = ev => { e.classList.remove('dn'); e.style.transform = ''; if (t === '수류탄') { const D = G.nDrag, L = D ? Math.hypot(D.x, D.y) : 0, cancel = D && D.max > .3 && L < .15; if (ev.type === 'pointerup' && !cancel) nade(); else nAim(false); G.nDrag = null } };
      if (t === '수류탄') e.addEventListener('pointermove', ev => { const D = G.nDrag; if (!D) return; let x = (ev.clientX - D.x0) / 70, y = (ev.clientY - D.y0) / 70; const L = Math.hypot(x, y); if (L > 1) { x /= L; y /= L } D.x = x; D.y = y; D.max = Math.max(D.max, Math.min(1, L)); e.style.transform = `translate(${x * 30}px,${y * 30}px) scale(.84)` });
      e.addEventListener('pointerdown', ev => { ev.preventDefault(); try { e.setPointerCapture(ev.pointerId) } catch (_) { } e.classList.add('dn'); vib();
        if (t === '수류탄') { G.nDrag = { x0: ev.clientX, y0: ev.clientY, x: 0, y: 0, max: 0 }; nAim(true) } else if (t === '앉기') G.crouch = !G.crouch; else roll(); if (t !== '수류탄') setTimeout(() => e.classList.remove('dn'), 140) });
      e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up) }) }
  /* ---------- 미니맵: 실제 지도(녹지·숲·주차장·물·도로·건물) + 구역 경계·번호 ----------
     기본 = 플레이어 중심 반경 약 150 m, 카메라 방향이 위 / 미니맵을 누르거나 M = 캠퍼스 전체(북쪽 위) */
  const MW = 2 * OX, BGK = 1, BG = document.createElement('canvas'); BG.width = BG.height = MW * BGK;
  { const g = BG.getContext('2d'); g.scale(BGK, BGK); g.fillStyle = '#c9c6b8'; g.fillRect(0, 0, MW, MW);
    const AC = { grass: '#a9cf8f', wood: '#6f9f5c', pitch: '#8ccf7a', farm: '#c8d79b', play: '#b9d99a', bed: '#9cc77f', parking: '#b4b0a6', lot: '#bdb8aa', track: '#c8785a', plaza: '#d8d2c2', stone: '#cfc9bb', brick: '#c9a48a', redbrick: '#c58f78', rock: '#a9a59a', water: '#7fb6dc' };
    const poly = P => { g.beginPath(); P.forEach(([x, z], i) => i ? g.lineTo(x, z) : g.moveTo(x, z)); g.closePath() };
    for (const a of M.areas) { const c = AC[a.t]; if (!c || !a.p || a.p.length < 3) continue; poly(a.p); g.fillStyle = c; g.fill() }
    for (const w of M.waters || []) { if (!w.p) continue; if (w.w) { g.beginPath(); w.p.forEach(([x, z], i) => i ? g.lineTo(x, z) : g.moveTo(x, z)); g.strokeStyle = '#7fb6dc'; g.lineWidth = w.w; g.lineCap = 'round'; g.stroke() } else { poly(w.p); g.fillStyle = '#7fb6dc'; g.fill() } }
    const RW = { tertiary: 9, tertiary_link: 7, secondary: 10, primary: 12, residential: 6, living_street: 5, service: 4, unclassified: 5, pedestrian: 4, footway: 1.6, steps: 1.6, cycleway: 1.6 };
    for (const pass of [0, 1]) for (const r of M.roads) { const w = RW[r.t] || 2; g.beginPath(); r.p.forEach(([x, z], i) => i ? g.lineTo(x, z) : g.moveTo(x, z)); g.lineCap = g.lineJoin = 'round';
      if (pass === 0) { if (w < 3) continue; g.strokeStyle = '#8d8a82'; g.lineWidth = w + 2; g.stroke() } else { g.strokeStyle = w < 3 ? '#e9e2cf' : '#fbfaf5'; g.lineWidth = w; g.stroke() } }
    for (const bd of M.blds) { poly(bd.p); g.fillStyle = bd === M.blds[C.hqIdx] ? '#e0603c' : '#6e6a66'; g.fill(); g.strokeStyle = '#4a4744'; g.lineWidth = .8; g.stroke() } }
  let mapFull = false; map.style.pointerEvents = 'auto'; map.style.cursor = 'pointer'; map.title = '눌러서 전체 지도 / 주변 지도'; map.addEventListener('pointerdown', e => { e.stopPropagation(); mapFull = !mapFull });
  addEventListener('keydown', e => { if (G.on && e.key.toLowerCase() === 'm') mapFull = !mapFull });
  let mx0 = 1e9, mz0 = 1e9, mx1 = -1e9, mz1 = -1e9; for (const zz of Z) { mx0 = Math.min(mx0, zz.bb[0]); mz0 = Math.min(mz0, zz.bb[1]); mx1 = Math.max(mx1, zz.bb[2]); mz1 = Math.max(mz1, zz.bb[3]) }
  let mK = 1, mRot = 0, mCx = 0, mCz = 0;   // 축척(px/m), 회전, 중심(지도 좌표)
  const mp = (x, z) => { const dx = (x - mCx) * mK, dz = (z - mCz) * mK, c = Math.cos(mRot), s_ = Math.sin(mRot); return [dx * c - dz * s_ + MS / 2, dx * s_ + dz * c + MS / 2] };
  // 구역 보스(지휘관): 미니맵 ◆ 표시(150 m 이내), 60 m 접근 알림, 90 m 이내 상단 체력 바
  const bossList = () => SOL.list.filter(s => s.team === 'E' && !s.dead && !s.off && s.ent && s.ent.k === 'cmd');
  // 최종보스(3차): 구역 보스 23명을 모두 처치하면 경고와 함께 플레이어 250~500 m 안 무작위 위치에 등장. 천천히 플레이어를 찾아다니며 교전
  const FINAL_HP = 1560;   // 기본 1200 × 어려움 1.3 (구역 보스 680보다 강함)
  const FB = { id: 23900, k: 'cmd', x: 0, z: 0, f: 0, dead: false, unit: null, final: true, spawned: false };
  ENT.set(FB.id, FB);
  function spawnFinal() { FB.spawned = true; const zz = Z[Z.length - 1]; let x = P.x + 250, z = P.z;
    for (let k = 0; k < 200; k++) { const a = Math.random() * Math.PI * 2, r = 250 + Math.random() * 250, cx = P.x + Math.sin(a) * r, cz = P.z + Math.cos(a) * r; if (Math.abs(cx) > OX - 20 || Math.abs(cz) > OZ - 20 || inBld(cx + OX, cz + OZ)) continue; x = cx; z = cz; break }
    const s = SOL.make('cmd', x, z); s.team = 'E'; s.Z = zz; s.ent = FB; FB.unit = s; s.face = Math.atan2(P.x - x, P.z - z);
    s.hp = FINAL_HP; s.onShot = onShot; s.mag = 60; s.onHit = (x2, d) => { const sh = G.lastShooter; if (!sh || sh.team !== 'P' || sh.cosm) return; dmgU(x2, d, sh, sh === P && offScr(x2)) };
    s.ai = { st: 'combat', aw: 0, think: 0, seeT: -99, lk: null, cd: 1, hold: 0, pi: 0, wait: 0, cov: null, nadeCd: 9, lostT: 0, stuck: 0, mv: null, roof: false, final: true };
    zz.units.push(s); msg('<span style="font-size:22px;color:#ff5040">⚠ 최종 보스 출현</span> — 가까운 곳 어딘가에서 당신을 찾고 있습니다', 6000, '#ffd0c0'); if (AU) AU.play('radio_static') }
  let bossEl = null;
  function bossFrame() { let near = null;
    for (const b of bossList()) { const d = Math.hypot(b.x - P.x, b.z - P.z); if (d < 60 && !b.ent.bw) { b.ent.bw = true; bmsg(`${b.ent.final ? '최종 보스' : b.Z.n + '구역 보스'} 접근 · 미니맵 ◆ 확인`, 3000, '#ffd23c') } if (d < 90 && !near) near = b }
    if (!bossEl) { bossEl = document.createElement('div'); bossEl.style.cssText = 'position:fixed;left:50%;top:92px;transform:translateX(-50%);width:min(70vw,380px);padding:6px 10px;border-radius:8px;background:rgba(0,0,0,.6);border:1px solid #ffd23c;color:#ffd23c;font:bold 13px sans-serif;text-align:center;pointer-events:none;z-index:5;display:none';
      bossEl.innerHTML = '<b></b><div style="height:8px;background:#333;border-radius:4px;overflow:hidden;margin-top:4px"><i style="display:block;height:100%;background:#ffd23c"></i></div>'; document.body.appendChild(bossEl) }
    if (near) { bossEl.style.display = 'block'; bossEl.firstChild.textContent = near.ent.final ? '최종 보스' : `${near.Z.n}구역 지휘관(보스)`; bossEl.lastChild.firstChild.style.width = Math.max(0, Math.min(100, near.hp / (near.ent.final ? FINAL_HP : BOSS_HP * mul(near.Z).hp * near.Z.hpM) * 100)).toFixed(1) + '%' } else bossEl.style.display = 'none' }
  const focusZ = () => curZ || Z.reduce((best, zz) => { const d = Math.hypot((zz.bb[0] + zz.bb[2]) / 2 - (P.x + OX), (zz.bb[1] + zz.bb[3]) / 2 - (P.z + OZ)); return !best || d < best.d ? { zz, d } : best }, null).zz;
  function drawMap() { bossFrame(); const g = map.getContext('2d'); g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); g.clearRect(0, 0, MS, MS); const rn = recN(), bl = (performance.now() / 300 | 0) % 2, now = performance.now();
    const fz = focusZ(), fzS = Math.max(fz.bb[2] - fz.bb[0], fz.bb[3] - fz.bb[1]);
    const inRange = zz => mapFull || zz === fz ;   // 미니맵: 현재 구역만
    if (mapFull) { mK = MS / (Math.max(mx1 - mx0, mz1 - mz0) + 60); mRot = 0; mCx = (mx0 + mx1) / 2; mCz = (mz0 + mz1) / 2 }
    else { mK = MS / (fzS * 1.1 + 30); const f = V3(0, 0, 0); camera.getWorldDirection(f); mRot = -Math.atan2(f.x, -f.z); mCx = (fz.bb[0] + fz.bb[2]) / 2; mCz = (fz.bb[1] + fz.bb[3]) / 2 }   // 현재 구역 중심
    g.save(); g.beginPath(); g.roundRect ? g.roundRect(0, 0, MS, MS, 8) : g.rect(0, 0, MS, MS); g.clip();
    g.save(); g.translate(MS / 2, MS / 2); g.rotate(mRot); g.scale(mK, mK); g.translate(-mCx, -mCz); g.globalAlpha = mapFull ? 1 : .42; g.drawImage(BG, 0, 0, MW, MW);
    for (const zz of Z) { const col = zz.st === 'captured' ? '#3cc85a' : zz.diff === 'hard' ? '#e63c32' : null; if (!col || !inRange(zz)) continue; g.fillStyle = col;
      for (const i of zz.bl) { const bd = M.blds[i]; g.beginPath(); bd.p.forEach(([x, z], k) => k ? g.lineTo(x, z) : g.moveTo(x, z)); g.closePath(); g.fill() } }
    if (!mapFull) { g.fillStyle = 'rgba(255,210,60,.45)'; for (const i of fz.bl) { const bd = M.blds[i]; g.beginPath(); bd.p.forEach(([x, z], k) => k ? g.lineTo(x, z) : g.moveTo(x, z)); g.closePath(); g.fill() } }   // 현재 구역 강조
    g.globalAlpha = 1; g.restore();
    g.font = `bold ${mapFull ? (mob ? 8 : 10) : 12}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const zz of Z) { if (!inRange(zz)) continue; const [a, b] = mp(zz.lp[0], zz.lp[1]); if (a < -10 || b < -10 || a > MS + 10 || b > MS + 10) continue; g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.85)'; g.strokeText(zz.n, a, b); g.fillStyle = zz.n === rn ? '#8a5a00' : '#222'; g.fillText(zz.n, a, b) }
    for (const s of SOL.list) if (s.team === 'E' && !s.dead && !s.off && now - s.ai.seeT < 4000) { const [a, b] = mp(s.x + OX, s.z + OZ); g.fillStyle = '#e02020'; g.beginPath(); g.arc(a, b, 2.6, 0, 7); g.fill() }
    for (const zz of Z) { if (!zz.stg || zz.st === 'captured') continue; const [a, b] = mp(zz.stg[0], zz.stg[1]); if (a < -8 || b < -8 || a > MS + 8 || b > MS + 8) continue;
      const go = zz.resOut && SOL.list.some(u => u.ai && u.ai.res && !u.dead && u.Z === zz && u.ai.st === 'advance'); g.fillStyle = go ? (bl ? '#ff8a1a' : '#ffd0a0') : 'rgba(70,60,50,.85)'; g.strokeStyle = '#fff'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(a, b - 5); g.lineTo(a + 5, b + 4); g.lineTo(a - 5, b + 4); g.closePath(); g.fill(); g.stroke() }
    for (const s of SOL.list) if (s.team === 'E' && !s.dead && !s.off && s.ai && s.ai.res && s.ai.st === 'advance') { const [a, b] = mp(s.x + OX, s.z + OZ); const t = s.ai.lk || { x: P.x, z: P.z }, [a2, b2] = mp(t.x + OX, t.z + OZ), l = Math.hypot(a2 - a, b2 - b) || 1;
      g.strokeStyle = '#ff8a1a'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(a, b); g.lineTo(a + (a2 - a) / l * 7, b + (b2 - b) / l * 7); g.stroke(); g.fillStyle = '#ff8a1a'; g.beginPath(); g.arc(a, b, 2.8, 0, 7); g.fill() }
    for (const b of bossList()) { if (!mapFull && Math.hypot(b.x - P.x, b.z - P.z) > 150) continue; const [a, c] = mp(b.x + OX, b.z + OZ), p = 1 + .3 * Math.sin(now / 200);
      g.save(); g.translate(a, c); g.rotate(Math.PI / 4); g.fillStyle = '#ffd23c'; g.strokeStyle = '#000'; g.lineWidth = 1.2; g.fillRect(-4 * p, -4 * p, 8 * p, 8 * p); g.strokeRect(-4 * p, -4 * p, 8 * p, 8 * p); g.restore() }
    for (const v of VEH.list) if (!v.dead && !v.off && v.see) { const [a, b] = mp(v.x, v.z); g.fillStyle = '#ff8a1a'; g.fillRect(a - 3.5, b - 3.5, 7, 7) }
    for (const q of PL) { if (q === P || q.off) continue; const [a, b] = mp(q.x + OX, q.z + OZ); g.fillStyle = q.dead ? '#777' : SL[q.slot].col; g.strokeStyle = '#000'; g.lineWidth = 1.2; g.beginPath(); g.arc(a, b, 4.2, 0, 7); g.fill(); g.stroke() }
    // 플레이어 화살표
    const [a, b] = mp(P.x + OX, P.z + OZ), [a2, b2] = mp(P.x + OX + Math.sin(P.face), P.z + OZ + Math.cos(P.face)), ang = Math.atan2(a2 - a, -(b2 - b));
    g.save(); g.translate(a, b); g.rotate(ang); g.fillStyle = NET ? SL[ME].col : '#1d8fff'; g.strokeStyle = NET ? '#000' : '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -8); g.lineTo(6, 6); g.lineTo(0, 3); g.lineTo(-6, 6); g.closePath(); g.fill(); g.stroke(); g.restore();
    if (!mapFull) { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(MS - 56, MS - 16, 54, 14); g.fillStyle = '#fff'; g.font = '10px sans-serif'; g.fillText(mob ? '눌러서 전체' : 'M 전체', MS - 27, MS - 9) }
    g.restore() }

  /* ---------- 조준 ---------- */
  const ray = new THREE.Raycaster(), mv2 = new THREE.Vector2(), sp3 = V3(0, 0, 0);
  function aim() { G.lock = null;
    if (mob) { const J = joy.R; if (Math.hypot(J.x, J.y) > .08) { const f = V3(0, 0, 0); camera.getWorldDirection(f); f.y = 0; f.normalize(); const rx = -f.z, rz = f.x;
        const dx = f.x * -J.y + rx * J.x, dz = f.z * -J.y + rz * J.x, L = Math.hypot(dx, dz); P.face = Math.atan2(dx, dz);
        let best = null, ba = .35; for (const s of SOL.list) { if (s.team !== 'E' || s.dead || s.off) continue; const d = Math.hypot(s.x - P.x, s.z - P.z); if (d > SHOT_MAX || !inView(s, .8)) continue; const a = Math.abs(angDiff(Math.atan2(s.x - P.x, s.z - P.z), P.face)); if (a < ba) { ba = a; best = s } }
        if (best) { G.lock = best; P.face = Math.atan2(best.x - P.x, best.z - P.z) } G.aimPt = V3(P.x + dx / L * 18, 0, P.z + dz / L * 18); G.aimPt.y = gH(G.aimPt.x, G.aimPt.z) + 1.2; return !!(G.lock && G.lockVis) || Math.hypot(J.x, J.y) > .92 } return false }
    mv2.set(ms.x / innerWidth * 2 - 1, -(ms.y / innerHeight) * 2 + 1); ray.setFromCamera(mv2, camera);
    const tg = ray.intersectObjects(C.chunks(), false)[0]; if (tg) G.aimPt = tg.point.clone().setY(tg.point.y + 1.2);
    // 보조 조준: 커서 45 px 안 적
    let best = null, bd = 45; for (const s of SOL.list) { if (s.team !== 'E' || s.dead || s.off) continue; sp3.set(s.x, eyeY(s) - .3, s.z).project(camera); if (sp3.z > 1 || Math.abs(sp3.x) > .8 || Math.abs(sp3.y) > .8) continue;
      const dx = (sp3.x + 1) / 2 * innerWidth - ms.x, dy = (1 - sp3.y) / 2 * innerHeight - ms.y, d = Math.hypot(dx, dy); if (d < bd) { bd = d; best = s } }
    if (best) G.lock = best; return ms.down }

  /* ---------- 한 프레임 ---------- */
  let mapT = 0, fadeT = 0, zoneT = 0, curZ = null, done = false;
  G.step = (dt, now) => {
    if (!G.on) return;
    // 플레이어
    let firing = aim();
    if (G.lock) { if (G.lock !== G.hiFor) { G.hiFor = G.lock; G.aimHi = false } G.aimPt = V3(G.lock.x, eyeY(G.lock) - (G.aimHi ? .05 : .35), G.lock.z) }
    const f = V3(0, 0, 0); camera.getWorldDirection(f); f.y = 0; f.normalize(); const rx = -f.z, rz = f.x;
    let ix = 0, iy = 0; if (mob) { ix = joy.L.x; iy = -joy.L.y } else { ix = (key.d || key.arrowright ? 1 : 0) - (key.a || key.arrowleft ? 1 : 0); iy = (key.w || key.arrowup ? 1 : 0) - (key.s || key.arrowdown ? 1 : 0) }
    let mx = f.x * iy + rx * ix, mz = f.z * iy + rz * ix; const ml = Math.hypot(mx, mz); G.mv = ml > .05 ? { x: mx / Math.max(1, ml), z: mz / Math.max(1, ml) } : null;
    if (!P.dead) {
      const run = (mob ? ml > .82 : key.shift) && !firing && !G.crouch, sp = G.rollT > 0 ? 5.5 : G.crouch ? 1.5 : run ? 5.2 : 3.0;
      if (G.rollT > 0) { G.rollT -= dt; tryMove(P, G.rollDir.x * sp * dt, G.rollDir.z * sp * dt); P.spd = sp; P.vx = G.rollDir.x * sp; P.vz = G.rollDir.z * sp }
      else if (G.mv) { const m = tryMove(P, G.mv.x * sp * dt, G.mv.z * sp * dt); P.spd = sp * Math.min(1, ml) * m; P.vx = G.mv.x * P.spd; P.vz = G.mv.z * P.spd } else { P.spd = 0; P.vx = P.vz = 0 }
      P.crouch = G.crouch && G.rollT <= 0;
      if (G.aimPt && (!mob || G.lock || firing)) { const want = Math.atan2(G.aimPt.x - P.x, G.aimPt.z - P.z); P.face += angDiff(want, P.face) * Math.min(1, dt * 14) }
      else if (G.mv) P.face += angDiff(Math.atan2(G.mv.x, G.mv.z), P.face) * Math.min(1, dt * 10);
      P.tgt = G.aimPt; P.spread = (P.spd > 3.5 ? .045 : P.spd > .3 ? .028 : .014) * (P.crouch ? .7 : 1);
      if (firing) G.fireHold = .9; else G.fireHold = Math.max(0, (G.fireHold || 0) - dt);
      P.aim = G.fireHold > 0 || ms.rdown || (mob && !!G.lock);
      if (firing && G.ammo > 0 && G.reloadT <= 0 && P.burst <= 0 && !P.full) SOL.fire(P, 1);
      if (firing && G.ammo <= 0) reload();
      if (G.reloadT > 0) { G.reloadT -= dt; if (G.reloadT <= 0) { const n = Math.min(G.mag - G.ammo, G.res); G.ammo += n; G.res -= n } }
      if (G.gRel > 0) { G.gRel -= dt; if (G.gRel <= 0) { const hp = handPos(P); const g = GR.spawn(hp, G.gTo, P); if (g) warnFor(g, true); if (AU) AU.play('throw', hp);
        const ga = [r2(hp.x), r2(hp.y), r2(hp.z), r1(G.gTo.x), r1(G.gTo.y), r1(G.gTo.z)]; if (HOST) ev(['g', ...ga, ME]); if (GUEST) NET.send(0, { t: 'gt', a: ga }) } }
      if (G.nadeCd > 0) { G.nadeCd -= dt; if (G.nadeCd <= 0) { G.nadeCd = 0; G.nq = NQ; const nb = document.getElementById('gb수류탄'); if (nb) { nb.classList.remove('rdy'); void nb.offsetWidth; nb.classList.add('rdy') } try { mob && navigator.vibrate && navigator.vibrate([10, 40, 10]) } catch (_) { } } }
      if (G.nPend && !P.full) { G.nPend = false; G.nAim = true; nade() }
      if (G.nAim) { if (P.dead || G.nades <= 0) nAim(false); else { const to = nTo(); GR.preview(V3(P.x, gH(P.x, P.z) + 1.6, P.z), to, P); P.face = Math.atan2(to.x - P.x, to.z - P.z);   // 캐릭터가 던질 방향으로 돌아섬
          const pr = to.clone().project(camera); nDl.style.display = ''; nDl.textContent = Math.round(Math.hypot(to.x - P.x, to.z - P.z)) + ' m'; nDl.style.transform = `translate(${(pr.x + 1) / 2 * innerWidth + 14}px,${(1 - pr.y) / 2 * innerHeight - 10}px)` } }
      else nDl.style.display = 'none';
      if (!GUEST && now - G.lastDmg > 8000 && P.hp < 100) P.hp = Math.min(100, P.hp + 5 * dt) }   // 회복: 피격 후 8초 뒤 초당 5(전체 약 20초)
    if (P.dead && G.nAim) nAim(false);
    // 구역 상태
    zoneT -= dt; if (zoneT <= 0) { zoneT = .5; const px = P.x + OX, pz = P.z + OZ;
      let nAct = SOL.list.filter(s => s.team === 'E' && !s.dead).length; const nCap = 90 + 25 * (PL.length - 1);
      if (!GUEST) for (const zz of Z) { if (zz.st === 'captured') continue; let dz = 1e9, inside = false; for (const q of PL) { dz = Math.min(dz, zDist(zz, q.x + OX, q.z + OZ)); if (!q.dead && inPoly(q.x + OX, q.z + OZ, zz.poly)) inside = true }
        if (zz.st === 'idle' && dz < 150 && nAct < nCap) { spawnZone(zz); nAct += zz.units.length }
        else if (zz.st === 'active' && dz > 260 && !zz.alert) despawnZone(zz);
        if (zz.st !== 'active') continue;
        if (zz.alert) { zz.alertT += .5; if (!zz.resOut && zz.alertT >= mul(zz).reserveDelay) { zz.resOut = true; for (const e of zz.S.normal) if (e.grp === 'reserve') { if (!e.unit && !e.dead) spawnUnit(zz, e, null, zz.stg); const u = e.unit; if (u && !u.dead) { u.ai.rest = false; u.ai.res = true; if (u.ai.st === 'idle' || u.ai.st === 'patrol' || u.ai.st === 'alert') { u.ai.st = 'advance'; u.ai.lk = zz.lk ? { ...zz.lk } : { x: P.x, z: P.z } } } }
          bmsg(`${zz.n}구역 예비대 출동 — 미니맵 주황 표시`, 2500, '#ffb27a') } }
        // 확보 판정
        const all = [...zz.S.normal, ...zz.S.hard], alive = all.filter(e => !e.dead).length, cmd = zz.S.normal.find(e => e.k === 'cmd');
        if (alive === 0 || inside && (!cmd || cmd.dead) && alive <= Math.ceil(all.length * .2)) capture(zz) }
      const cz = Z.find(zz => inPoly(px, pz, zz.poly)); if (cz !== curZ) { curZ = cz; if (cz) { const D = mul(cz), [k, left] = zCnt(cz); msg(cz.st === 'captured' ? `${cz.n}구역에 진입했습니다 <span style="font-size:17px;color:#7dffa0">(확보됨)</span>` : `${cz.n}구역에 진입했습니다<br><span style="font-size:18px">처치 ${k}명 · 남은 적 ${left}명</span>`, 3000, '#fff') } } }
    // 적
    // 최종보스: 구역 보스 23명 모두 처치 시 1회 등장(방장·솔로). 격파 시 작전 완료
    if (!GUEST && !FB.spawned && Z.every(zz => [...zz.S.normal, ...zz.S.hard].some(e => e.k === 'cmd' && e.dead))) spawnFinal();
    if (FB.unit && FB.unit.dead && !G.won) { G.won = true; msg('<span style="font-size:22px;color:#7dffa0">최종 보스 격파 — 작전 완료</span>', 8000, '#fff') }
    for (const s of [...SOL.list]) { if (s.team !== 'E') continue; if (s.dead) { if (now - s.deadAt > 20000) { if (s.ent) s.ent.unit = null; SOL.remove(s); const zz = s.Z; zz.units = zz.units.filter(u => u !== s) } continue } if (GUEST) repStep(s, dt, now); else stepU(s, dt) }
    if (GUEST) vehRepStep(dt); else { for (const v of VEH.list) stepV(v, dt);
      for (const v of VEH.list) if (v.dead && !v.counted) { v.counted = true; G.kills++ } }   // 총·수류탄 격파 모두 처치 수
    for (const q of PL) if (q !== P) { remStep(q, dt, now); if (HOST && !q.dead && now - (q.lastDmg || 0) > 4000 && q.hp < 100) q.hp = Math.min(100, q.hp + 12 * dt) }
    P.firing = !P.dead && (P.burst > 0 || now - (P.lastShot || -1e9) < 160);
    if (!P.pRing) { P.pRing = new THREE.Mesh(new THREE.RingGeometry(.8, .864, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff27a, transparent: true, opacity: .9, depthWrite: false, fog: false })); P.pRing.renderOrder = 5; scene.add(P.pRing) }   // 플레이어 발밑 표시(식별용)
    P.pRing.visible = !P.dead; P.pRing.position.set(P.x, gH(P.x, P.z) + .2, P.z);
    if (NET) { G.netT = (G.netT || 0) - dt; if (G.netT <= 0) { G.netT = HOST ? (NET.relayAny ? .2 : .083) : .05; if (HOST) sendSnap(now); else sendInput() } }
    tags();
    vbar(); edges();
    // 조준 표시: 고정된 적 위 원(초록 = 맞힐 수 있음, 회색 = 지형·엄폐물에 가림)
    // 조준선 + 조준점: 총구→조준 방향으로 처음 닿는 곳(실제 착탄 지점). 크기 = 탄 퍼짐, 색: 흰=보통 · 초록=적에 바로 맞음 · 주황=앞이 막힘
    if (!P.dead && G.aimPt) { G.lvT = (G.lvT || 0) - dt;
      if (G.lvT <= 0) { G.lvT = .05; P.fl.getWorldPosition(aimO); aimD.subVectors(G.aimPt, aimO); const aL = aimD.length(); aimD.normalize(); const h = CB.ray(aimO, aimD, 180, P);
        const hitE = !!(h && h.s && h.s.team === 'E' && h.t < aL + 1.5), blk = !!(h && !hitE && h.t < aL - .8); if (blk || hitE) aimIp.copy(h.p); else aimIp.copy(G.aimPt);
        G.lockVis = !!(G.lock && hitE && h.s === G.lock); G.aimSt = hitE ? 1 : blk ? 2 : 0;
        if (G.lock && !G.lockVis && !G.aimHi && h && h.mat === 'ground') { tB.set(G.lock.x, eyeY(G.lock) - .05, G.lock.z); aimD.subVectors(tB, aimO); const L2 = aimD.length(); aimD.normalize(); const h2 = CB.ray(aimO, aimD, L2 + 1, P); if (h2 && h2.s === G.lock) G.aimHi = true } }
      const col = G.aimSt === 1 ? '#5f5' : G.aimSt === 2 ? '#ffa23c' : '#fff', act = !mob || Math.hypot(joy.R.x, joy.R.y) > .25;
      P.fl.getWorldPosition(aimO); const pa = aLine.geometry.attributes.position; pa.setXYZ(0, aimO.x, aimO.y, aimO.z); pa.setXYZ(1, aimIp.x, aimIp.y, aimIp.z); pa.needsUpdate = true; aLine.computeLineDistances();
      aLine.material.color.set(col); aLine.visible = act;
      sp3.copy(aimIp).project(camera); const sx = (sp3.x + 1) / 2 * innerWidth, sy = (1 - sp3.y) / 2 * innerHeight; aimR.setFromMatrixColumn(camera.matrixWorld, 0);
      const rm = Math.max(.15, (P.spread || .014) * aimO.distanceTo(aimIp)); aimT.copy(aimIp).addScaledVector(aimR, rm).project(camera); const rp = Math.max(7, Math.min(60, Math.hypot((aimT.x + 1) / 2 * innerWidth - sx, (1 - aimT.y) / 2 * innerHeight - sy)));
      ret.style.display = sp3.z < 1 ? '' : 'none'; ret.style.width = ret.style.height = 2 * rp + 'px'; ret.style.transform = `translate(${sx - rp}px,${sy - rp}px)`; ret.style.borderColor = col; ret.style.opacity = act ? .55 : .3; ret.firstChild.style.background = col;
      if (G.reloadT > 0) { rl.style.display = ''; rl.style.transform = `translate(${sx}px,${sy}px)`; rl.style.background = `conic-gradient(#ffd23c ${Math.round((1 - G.reloadT / 1.25) * 100)}%,rgba(255,255,255,.2) 0)` } else rl.style.display = 'none' }
    else { ret.style.display = 'none'; rl.style.display = 'none'; aLine.visible = false }
    // 화면
    const hp = Math.round(P.hp), rn = recN();
    hud.innerHTML = `체력 ${hp}<div class="hp"><i style="width:${hp}%"></i></div>탄약 <b>${G.ammo}</b> / ${LIM ? G.res : '∞'}${G.reloadT > 0 ? ' · 재장전…' : ''}<br>수류탄 <b>${G.nq}/${NQ}</b>${LIM ? ` (남은 ${G.nades})` : ''}${G.nadeCd > 0 ? `<span class="gg" style="--p:${Math.round((1 - G.nadeCd / (G.nadeMax || NADE_CD)) * 100)}"></span> <span style="color:#ffb27a">${Math.ceil(G.nadeCd)}초</span>` : ''} · 처치 <b>${G.kills}</b> · 전사 ${G.deaths}`;
    if (mob) { const nb = document.getElementById('gb수류탄'), cb = document.getElementById('gb앉기'), rb = document.getElementById('gb구르기');
      if (nb) { const t = G.nAim ? '조준' : G.nq <= 0 ? String(Math.ceil(G.nadeCd)) : `수류탄<br><b style="font-size:17px;color:#ffd23c">${G.nq}</b>`; if (nb.dataset.t !== t) { nb.dataset.t = t; nb.innerHTML = t; nb.style.lineHeight = '1.05' } nb.classList.toggle('cg', G.nadeCd > 0); if (G.nadeCd > 0) nb.style.setProperty('--p', Math.round((1 - G.nadeCd / (G.nadeMax || NADE_CD)) * 100)) }
      if (cb) { cb.classList.toggle('on', !!G.crouch); const t = G.crouch ? '앉음' : '앉기'; if (cb.textContent !== t) cb.textContent = t }
      if (rb) rb.classList.toggle('cd', G.rollT > 0) }
    const cap = Z.filter(z => z.st === 'captured').length;
    top.innerHTML = `${curZ ? `<b>${curZ.n}구역</b> ${curZ.st === 'captured' ? '확보됨' : `<span style="color:${mul(curZ).col}">${mul(curZ).name}</span> · 처치 ${zCnt(curZ)[0]} · 남은 적 <b>${zCnt(curZ)[1]}</b>`} · ` : ''}확보 ${cap}/23`;
    if (msgT && now > msgT) { msgE.style.opacity = 0; msgT = 0 }
    mapT -= dt; if (mapT <= 0) { mapT = .12; drawMap() }
    // 가리는 건물 흐림(②안): 카메라→플레이어, 그리고 플레이어와 서로 보이는데 카메라에서 가려진 적
    fadeT -= dt; if (fadeT <= 0) { fadeT = .15; const fs = new Set(), cp = camera.position; CB.bldsOn(cp, V3(P.x, gH(P.x, P.z) + 1.2, P.z), fs);
      if (!P.dead) { const pe = V3(P.x, eyeY(P), P.z), tmp = new Set(); let n = 0;
        for (const s of SOL.list) { if (s.team !== 'E' || s.dead || s.off || n > 40) continue; const d = Math.hypot(s.x - P.x, s.z - P.z); if (d > 95) continue;
          const ec = V3(s.x, eyeY(s) - .3, s.z), pr = ec.clone().project(camera); if (pr.z > 1 || Math.abs(pr.x) > 1.05 || Math.abs(pr.y) > 1.05) continue; n++;
          tmp.clear(); CB.bldsOn(cp, ec, tmp); if (!tmp.size) continue; if (los(pe, ec, P, s)) for (const i of tmp) fs.add(i) } }
      G.fadeSet = [...fs] }
    // 카메라: 플레이어 뒤 위, 조준 방향으로 조금 앞
    if (!mob) { if (key.q) camAz += dt * 1.6; if (key.e) camAz -= dt * 1.6 }
    const ay = gH(P.x, P.z) + 1; let lx = 0, lz = 0; if (G.aimPt) { lx = cl((G.aimPt.x - P.x) * .35, -12, 12); lz = cl((G.aimPt.z - P.z) * .35, -12, 12) }
    { // 이동 방향 앞보기: 화면 기준 좌우·위(앞)·아래(뒤)별 한도 = 그 반대쪽 화면 여유의 약 70%
      const port = innerWidth < innerHeight, hw = camD * Math.tan(camera.fov * Math.PI / 360) * camera.aspect, SID = Math.min(18, Math.max(5, hw * .66)), FWD = port ? 8 : 10, BCK = 15;   // 좌우 한도 = 실제 화면 반폭의 66%(폴드 등 비율이 달라도 캐릭터가 화면 안)
      const fx = -Math.sin(camAz), fz = -Math.cos(camAz), rx = -fz, rz = fx;   // fx,fz = 화면 위쪽(먼 쪽), rx,rz = 화면 오른쪽
      const sp = Math.hypot(P.vx || 0, P.vz || 0), w = Math.min(1, sp / 3), ux = sp > .3 ? P.vx / sp : 0, uz = sp > .3 ? P.vz / sp : 0;
      const ms = (ux * rx + uz * rz) * w, mf = (ux * fx + uz * fz) * w;
      G.ld = G.ld || { s: 0, f: 0 }; const kk = Math.min(1, dt * 1.5); G.ld.s += (ms * SID - G.ld.s) * kk; G.ld.f += (mf * (mf > 0 ? FWD : BCK) - G.ld.f) * kk;
      const as = lx * rx + lz * rz, af = lx * fx + lz * fz, ts = cl(as + G.ld.s, -SID, SID), tf = cl(af + G.ld.f, -BCK, FWD);   // 조준 앞보기와 합쳐도 한도 안
      lx = rx * ts + fx * tf; lz = rz * ts + fz * tf }
    { const port = innerWidth < innerHeight, fv = mob ? (port ? 50 : 42) : (port ? 55.4 : 44),   // 모바일: 화면 확대(세로 50°·가로 42°, 기존 55.4°·44°). PC는 기존 값 유지
      pt = port ? .82 : .74; camPitch = pt; if (camera.fov !== fv) { camera.fov = fv; camera.updateProjectionMatrix() } }
    G.cam = G.cam || V3(P.x, ay, P.z); const k = Math.min(1, dt * 5); G.cam.x += (P.x + lx - G.cam.x) * k; G.cam.z += (P.z + lz - G.cam.z) * k; G.cam.y += (ay - G.cam.y) * k;
    ctl.target.copy(G.cam); camera.position.set(G.cam.x + Math.sin(camAz) * Math.cos(camPitch) * camD, G.cam.y + Math.sin(camPitch) * camD, G.cam.z + Math.cos(camAz) * Math.cos(camPitch) * camD); camera.lookAt(G.cam);
    if (!done && cap === 23) { done = true; const t = (performance.now() - G.t0) / 1000; msg(`작전 완료!<br><span style="font-size:18px">23개 구역 확보 · ${Math.floor(t / 60)}분 ${Math.round(t % 60)}초 · 처치 ${G.kills} · 전사 ${G.deaths}</span>`, 1e9, '#7dffa0') } };
  function capture(zz) { zz.st = 'captured'; zz.alert = false; for (const u of zz.units) { if (!u.dead) { SOL.remove(u); if (u.ent) u.ent.unit = null } } zz.units = zz.units.filter(u => u.dead); ev(['cap', zz.n]);
    for (const v of VEH.list) if (v.stage === zz.n) { v.alert = false; v.hold = false; v.aimYaw = null }
    CP = { x: zz.lab[0] - OX, z: zz.lab[1] - OZ }; for (let k = 0; k < 30 && inBld(CP.x + OX, CP.z + OZ); k++) CP.x += 2;
    if (LIM) { G.res = Math.min(360, G.res + 90); G.nades = Math.min(6, G.nades + 2) } for (const q of PL) if (!q.dead) q.hp = 100; const nx = recN();
    msg(`${zz.n}구역 확보!${nx ? `<br><span style="font-size:17px">${LIM ? '보급: 탄약 +90 · 수류탄 +2' : '체력 회복'} </span>` : ''}`, 3500, '#7dffa0'); G.save() }
  msg(NET ? `작전 개시 — ${PL.length > 1 || GUEST ? '함께 ' : ''}택지길에서 출발<br><span style="font-size:17px">내 색: <b style="color:${SL[ME].col}">${SL[ME].name}</b> · 23개 구역을 함께 확보하세요</span>` : '작전 개시 — 택지길에서 출발<br><span style="font-size:17px">23개 구역을 원하는 순서로 확보하세요</span>', 4500, '#ffe08a');
  if (NET) { for (const p of NET.players) if (p.slot !== ME) addPlayer(p.slot, p.name) }
  if (G.resumed) msg(`이어하기 — 확보 ${G.resumed}/${Z.length}<br><span style="font-size:17px">마지막 확보 지점에서 출발합니다</span>`, 4500, '#7dffa0');

  /* ---------- 여럿이 하기: 이름표 ---------- */
  const tagE = {}, tgP = V3(0, 0, 0);
  function tags() { for (const k in tagE) tagE[k].mark = false;
    for (const q of PL) { if (q === P || q.off) continue; tgP.set(q.x, gH(q.x, q.z) + 2.35, q.z).project(camera); if (tgP.z > 1 || Math.abs(tgP.x) > 1.05 || Math.abs(tgP.y) > 1.05) continue;
      let e = tagE[q.slot]; if (!e) { e = tagE[q.slot] = mk('div', 'gTag' + q.slot); e.style.cssText = `left:0;top:0;font-size:13px;padding:1px 7px;border-radius:8px;background:rgba(0,0,0,.45);border:1px solid ${SL[q.slot].col};color:${SL[q.slot].col};white-space:nowrap;transform-origin:0 0` }
      e.mark = true; const hp = Math.round(q.hp); e.innerHTML = `${q.pname}${q.dead ? ' ✖' : hp < 100 ? ` <span style="color:#fff;font-size:11px">${hp}</span>` : ''}`; e.style.display = ''; e.style.transform = `translate(${(tgP.x + 1) / 2 * innerWidth}px,${(1 - tgP.y) / 2 * innerHeight}px) translate(-50%,-100%)` }
    for (const k in tagE) if (!tagE[k].mark) tagE[k].style.display = 'none' }
  function bmsg(t, ms_, col) { msg(t, ms_, col); ev(['m', t, ms_, col]) }

  /* ---------- 다른 플레이어 움직임(받은 위치로 부드럽게) ---------- */
  function remStep(q, dt, now) { if (q.dead) { q.spd = 0; q.vx = q.vz = 0; q.burst = 0; return }
    const ox = q.x, oz = q.z, k = Math.min(1, dt * 12); if (Math.hypot(q.nx - q.x, q.nz - q.z) > 10) { q.x = q.nx; q.z = q.nz } else { q.x += (q.nx - q.x) * k; q.z += (q.nz - q.z) * k }
    const id = 1 / Math.max(dt, 1e-3), kv = Math.min(1, dt * 8); q.vx += ((q.x - ox) * id - (q.vx || 0)) * kv; q.vz += ((q.z - oz) * id - (q.vz || 0)) * kv; q.spd = Math.hypot(q.vx, q.vz); if (q.spd < .25) q.spd = 0;
    q.face = q.nf; if (q.firing && q.tgt && q.burst <= 0 && !q.full) SOL.fire(q, 1);
    if (q.rollN && !q.rollW) SOL.roll(q); q.rollW = q.rollN }

  /* ---------- 방장: 상태 보내기 ---------- */
  let snapN = 0; const ZST = { idle: 0, active: 1, captured: 2 };
  function sendSnap(now) { snapN++;
    const U = []; for (const s of SOL.list) { if (s.team !== 'E' || s.off || !s.ent) continue; if (s.dead && now - s.deadAt > 2500) continue; const A = s.ai || {};
      U.push([s.ent.id, Math.round(s.x * 10), Math.round(s.z * 10), Math.round(s.face * 100), (s.crouch ? 1 : 0) | (s.aim ? 2 : 0) | (s.dead ? 4 : 0) | (now - A.seeT < 3000 ? 8 : 0) | (A.res ? 16 : 0) | (A.st === 'advance' ? 32 : 0), Math.round(Math.max(0, s.hp))]) }
    const Pl = PL.map(q => [q.slot, Math.round(q.x * 10), Math.round(q.z * 10), Math.round(q.face * 100), (q.crouch ? 1 : 0) | (q.aim ? 2 : 0) | (q.dead ? 4 : 0) | (q.firing ? 8 : 0) | (q.full === 'roll' || q.rollN ? 16 : 0), Math.round(q.hp), q.tgt ? [Math.round(q.tgt.x * 10), Math.round(q.tgt.y * 10), Math.round(q.tgt.z * 10)] : 0, q.pname || NET.name]);
    const full = snapN % 24 === 1, Vh = []; for (const v of VEH.list) { const a = [v.i, Math.round(v.x * 10), Math.round(v.z * 10), Math.round(v.yaw * 100), Math.round(v.tur.rotation.y * 100), v.hp, (v.dead ? 1 : 0) | (v.off ? 2 : 0) | (v.alert ? 4 : 0) | (v.see ? 8 : 0), Math.round((v.spd || 0) * 10)], k = a.join(); if (full || k !== v._ls) { v._ls = k; Vh.push(a) } }
    const m = { t: 's', u: U, p: Pl, v: Vh, e: EVQ.splice(0) };
    if (snapN % 12 === 1) { const dd = []; for (const [id, e] of ENT) if (e.dead) dd.push(id); m.z = { s: Z.map(zz => ZST[zz.st] | (zz.alert ? 4 : 0) | (zz.resOut ? 8 : 0)), d: dd, k: G.kills, dt: G.deaths, cp: [r1(CP.x), r1(CP.z)] } }
    NET.bcast(m) }
  /* ---------- 참가자: 내 조작 보내기 ---------- */
  function sendInput() { const cp = camera.position, ct = ctl.target;
    NET.send(0, { t: 'i', x: r2(P.x), z: r2(P.z), f: r2(P.face), fl: (P.crouch ? 1 : 0) | (P.aim ? 2 : 0) | (P.firing ? 8 : 0) | (P.full === 'roll' ? 16 : 0), a: P.tgt ? [r1(P.tgt.x), r1(P.tgt.y), r1(P.tgt.z)] : 0,
      c: [r1(cp.x), r1(cp.y), r1(cp.z), r1(ct.x), r1(ct.y), r1(ct.z), r1(camera.fov), r2(camera.aspect)], l: G.life || 0 }) }

  /* ---------- 받은 메시지 ---------- */
  const v3a = (a, i = 0) => V3(a[i], a[i + 1], a[i + 2]);
  G.netMsg = (slot, m) => { if (!G.on) return;
    if (HOST) { const q = PL.find(q => q.slot === slot); if (!q) return;
      if (m.t === 'i') { if ((m.l || 0) !== (q.life || 0) || q.dead) return; q.nx = m.x; q.nz = m.z; q.nf = m.f; q.crouch = !!(m.fl & 1); q.aim = !!(m.fl & 2); q.firing = !!(m.fl & 8); q.rollN = !!(m.fl & 16); if (m.a) q.tgt = v3a(m.a); q.spread = .02;
        if (m.c) { const c = q.cam; c.position.set(m.c[0], m.c[1], m.c[2]); c.lookAt(m.c[3], m.c[4], m.c[5]); if (c.fov !== m.c[6] || c.aspect !== m.c[7]) { c.fov = m.c[6]; c.aspect = m.c[7]; c.updateProjectionMatrix() } c.updateMatrixWorld() } }
      else if (m.t === 'h') { const e = ENT.get(m.id); if (e && e.unit && !e.unit.dead && !q.dead) dmgU(e.unit, { x: m.dx, z: m.dz }, q, !!m.o) }
      else if (m.t === 'vh') { const v = VEH.list[m.i]; if (v && !v.dead) VEH.shot(v, p => { CB.explode(p); if (AU) AU.play('vehboom', p) }) }
      else if (m.t === 'gt') { const a = m.a, g = GR.spawn(v3a(a), v3a(a, 3), q); if (g) warnFor(g, true); if (AU) AU.play('throw', v3a(a)); SOL.throw(q); ev(['g', ...a, slot]) }
      return }
    // 참가자
    if (m.t === 'end') { if (C.onLost) C.onLost('방장이 게임을 끝냈습니다'); return }
    if (m.t === 'hd') { flash(Math.min(1, (m.d || 10) / 40)); if (m.x != null) hitDir(m.x, m.z); return }
    if (m.t === 's') applySnap(m) };
  G.vehHit = v => { if (!GUEST) return false; NET.send(0, { t: 'vh', i: v.i }); return true };

  function mkRep(e, a) { const zz = Z[Math.floor(e.id / 1000) - 1], s = SOL.make(e.k, a[1] / 10, a[2] / 10); e.unit = s; s.team = 'E'; s.Z = zz; s.ent = e; s.rep = true; s.cosm = true; s.face = a[3] / 100; s.root.rotation.y = s.face;
    if (e.roof != null) s.yFix = roofY(e.roof); s.hp = a[5]; s.onShot = C.onShot; s.ai = { seeT: -1e9, st: 'x', res: false }; s.nx = s.x; s.nz = s.z; s.nf = s.face; s.netT = performance.now(); s.vx = s.vz = 0;
    s.onHit = (x, d) => { SOL.hit(x); if (G.lastShooter !== P || x.dead) return; const off = offScr(x), dm = shotDmg(P, x, off); if (dm <= 0) return; x.hp -= dm; G.hits++; hitMark(x.hp <= 0); const L = d ? Math.hypot(d.x, d.z) || 1 : 1; NET.send(0, { t: 'h', id: e.id, dx: d ? r2(d.x / L) : 0, dz: d ? r2(d.z / L) : 1, o: off ? 1 : 0 }) };
    zz.units.push(s); return s }
  function remRep(s) { if (s.ent) s.ent.unit = null; SOL.remove(s); s.Z.units = s.Z.units.filter(u => u !== s) }
  function repStep(s, dt, now) { if (now - s.netT > 1500) { remRep(s); return } const ox = s.x, oz = s.z, k = Math.min(1, dt * 10);
    if (Math.hypot(s.nx - s.x, s.nz - s.z) > 12) { s.x = s.nx; s.z = s.nz } else { s.x += (s.nx - s.x) * k; s.z += (s.nz - s.z) * k }
    const id = 1 / Math.max(dt, 1e-3), kv = Math.min(1, dt * 8); s.vx += ((s.x - ox) * id - s.vx) * kv; s.vz += ((s.z - oz) * id - s.vz) * kv; s.spd = Math.hypot(s.vx, s.vz); if (s.spd < .25) s.spd = 0; s.face = s.nf;
    s.gRel = 0 }
  function vehRepStep(dt) { const k = Math.min(1, dt * 8); for (const v of VEH.list) { if (v.nx == null) continue; if (Math.hypot(v.nx - v.x, v.nz - v.z) > 15) { v.x = v.nx; v.z = v.nz } else { v.x += (v.nx - v.x) * k; v.z += (v.nz - v.z) * k } v.yaw += angDiff(v.nyaw, v.yaw) * k } }
  function captureLocal(zz) { if (zz.st === 'captured') return; zz.st = 'captured'; zz.alert = false; for (const u of [...zz.units]) if (!u.dead) remRep(u);
    CP = { x: zz.lab[0] - OX, z: zz.lab[1] - OZ }; for (let k = 0; k < 30 && inBld(CP.x + OX, CP.z + OZ); k++) CP.x += 2; msg(`${zz.n}구역 확보!<br><span style="font-size:17px">체력 회복</span>`, 3500, '#7dffa0') }
  function applySnap(m) { const now = performance.now();
    if (m.z) { m.z.s.forEach((c, i) => { const zz = Z[i]; if (!zz) return; if ((c & 3) === 2) captureLocal(zz); else zz.st = (c & 3) === 1 ? 'active' : 'idle'; zz.alert = !!(c & 4); zz.resOut = !!(c & 8) });
      const Dd = new Set(m.z.d); for (const [id, e] of ENT) e.dead = Dd.has(id); G.kills = m.z.k; G.deaths = m.z.dt; CP = { x: m.z.cp[0], z: m.z.cp[1] } }
    for (const a of m.u) { const e = ENT.get(a[0]); if (!e) continue; let s = e.unit; if (!s || s.off) { if (a[4] & 4) { e.dead = true; continue } s = mkRep(e, a) }
      s.nx = a[1] / 10; s.nz = a[2] / 10; s.nf = a[3] / 100; const f = a[4]; s.crouch = !!(f & 1); s.aim = !!(f & 2); if (f & 8) s.ai.seeT = now; s.ai.res = !!(f & 16); s.ai.st = f & 32 ? 'advance' : 'x'; s.hp = a[5]; s.netT = now;
      if ((f & 4) && !s.dead) { SOL.die(s, { x: 0, z: 1 }, 0); s.deadAt = now; e.dead = true } }
    for (const a of m.p) { if (a[0] === ME) { if (!P.dead) P.hp = a[5]; continue }
      const q = addPlayer(a[0], a[7]); if (!q) continue; q.pname = a[7] || q.pname; q.nx = a[1] / 10; q.nz = a[2] / 10; q.nf = a[3] / 100; const f = a[4]; q.crouch = !!(f & 1); q.aim = !!(f & 2); q.firing = !!(f & 8); q.rollN = !!(f & 16); q.hp = a[5]; if (a[6]) q.tgt = V3(a[6][0] / 10, a[6][1] / 10, a[6][2] / 10); q.spread = .02;
      if ((f & 4) && !q.dead) SOL.die(q, { x: 0, z: 1 }, 0); else if (!(f & 4) && q.dead) { SOL.revive(q); q.dead = false; q.x = q.nx; q.z = q.nz } }
    for (const k of [...PL]) if (k !== P && !m.p.some(a => a[0] === k.slot)) dropPlayer(k.slot);
    for (const a of m.v) { const v = VEH.list[a[0]]; if (!v) continue; v.nx = a[1] / 10; v.nz = a[2] / 10; v.nyaw = a[3] / 100; if (v.x === 0 && v.z === 0) { v.x = v.nx; v.z = v.nz }
      v.aimYaw = a[4] / 100; v.hp = a[5]; v.dmg = 1 - Math.max(0, v.hp) / v.hpMax; const f = a[6]; v.alert = !!(f & 4); v.see = !!(f & 8); v.spd = a[7] / 10;
      if (!(f & 2) && v.off) VEH.activate(v); if ((f & 1) && !v.dead) { VEH.kill(v); boom(V3(v.x - OX, v.col.y1 - .3, v.z - OZ), .6) } }
    for (const e of m.e || []) applyEv(e, now) }
  function applyEv(e, now) { const t = e[0], U = id => { const x = ENT.get(id); return x && x.unit && !x.unit.off ? x.unit : null };
    if (t === 'k') { const x = ENT.get(e[1]); if (!x) return; x.dead = true; const s = U(e[1]); if (s && !s.dead) { SOL.die(s, { x: e[2], z: e[3] }, e[4]); s.deadAt = now } }
    else if (t === 'f') { const s = U(e[1]); if (s && !s.dead) { s.tgt = V3(e[3], e[4], e[5]); s.spread = e[6]; s.aim = true; SOL.fire(s, e[2]) } }
    else if (t === 'th') { const s = U(e[1]); if (s && !s.dead) SOL.throw(s, .9) }
    else if (t === 'g') { if (e[7] === ME) return; const g = GR.spawn(v3a(e, 1), v3a(e, 4), null); if (g) warnFor(g, e[7] !== 'E'); if (AU) AU.play('throw', v3a(e, 1)); const q = PL.find(q => q.slot === e[7]); if (q && q !== P) SOL.throw(q) }
    else if (t === 'vb') { const v = VEH.list[e[1]]; if (v) C.shoot(v3a(e, 2), v3a(e, 5), { team: 'E', kind: v.kind === 'jeep' ? 'jeep' : 'apc', v, x: e[2], z: e[4], cosm: true }) }
    else if (t === 'ac') { const o = v3a(e, 1), p = v3a(e, 4); if (AU) AU.play('sniper', o, { gain: 1.3, rate: .7 }); setTimeout(() => boom(p, .7), Math.min(400, o.distanceTo(p) / 600 * 1000)) }
    else if (t === 'pd') { if (e[1] === ME) { if (!P.dead) { P.hp = 0; SOL.die(P, { x: e[2], z: e[3] }, 0); msg(`전사 — 4초 뒤 ${anyCap() ? '마지막 확보 지점' : '가까운 안전 지점'}에서 재투입`, 3800, '#ff6a5a') } } else { const q = PL.find(q => q.slot === e[1]); if (q && !q.dead) { SOL.die(q, { x: e[2], z: e[3] }, 0); msg(`<span style="color:${SL[q.slot].col}">${q.pname}</span> 전사`, 2000, '#ffb27a') } } }
    else if (t === 'rs') { if (e[1] === ME) { SOL.revive(P); P.dead = false; P.air = null; P.x = e[2]; P.z = e[3]; P.hp = 100; G.life = e[4]; G.ammo = G.mag; G.reloadT = 0 } else { const q = PL.find(q => q.slot === e[1]); if (q) { if (q.dead) SOL.revive(q); q.dead = false; q.x = q.nx = e[2]; q.z = q.nz = e[3] } } }
    else if (t === 'cap') { captureLocal(Z[e[1] - 1]); if (!P.dead) P.hp = 100 }
    else if (t === 'm') msg(e[1], e[2], e[3]) }
  G.Z = Z; G.ms = ms; G.key = key; G.blocked = (x, z) => blocked(P, x, z); G.capture = n => { const zz = zf(n); for (const e of [...zz.S.normal, ...zz.S.hard]) e.dead = true; for (const u of zz.units) if (!u.dead) killU(u); capture(zz) };
  return G }

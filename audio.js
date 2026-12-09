/* 픽셀 프론트 — 3D 사운드 엔진 (Web Audio)
   - 녹음 음원(snd/manifest.json) 재생. 분류(cat)마다 변형을 번갈아 고르고 음높이 ±6 %, 크기 ±2 dB 무작위
   - 입체 음향: PannerNode(PC = HRTF, 휴대폰 = equalpower), 거리 감쇠(inverse)
   - 공기 흡수: 거리가 멀수록 고음 감소(저역 통과 필터)
   - 건물 가림: 듣는 곳 ↔ 소리 난 곳 사이를 occ(a, b) 로 검사 → 고음 깎고 6 dB 감소
   - 잔향: 합성 임펄스 응답(실외 건물 사이 반사) 송출, 멀수록 잔향 비율 증가
   - 소리 도착 지연: 30 m 넘으면 거리/343 초 늦게 재생
   - 동시 재생 28개 제한(작은 소리부터 버림), 폭발 근처: 귀울림 + 먹먹함 + 환경음 줄임
   - 반복음(차량·불·환경): handle = loop(cat, pos) → setPos / setGain / setRate / stop */
export function Audio3D(THREE, opt = {}) {
  const base = opt.base || 'snd/', occ = opt.occ || null, mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  const ctx = new AC(); let on = true, ready = false;
  // 버스: 효과음 / 환경음 → 먹먹함 필터 → 압축기 → 출력
  const master = ctx.createGain(), comp = ctx.createDynamicsCompressor(), muff = ctx.createBiquadFilter();
  comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = .003; comp.release.value = .25;
  muff.type = 'lowpass'; muff.frequency.value = 20000; muff.Q.value = .5;
  const sfx = ctx.createGain(), amb = ctx.createGain(); sfx.gain.value = 1; amb.gain.value = .8;
  sfx.connect(muff); amb.connect(muff); muff.connect(comp); comp.connect(master); master.connect(ctx.destination); master.gain.value = .9;
  // 잔향: 초기 반사(건물 벽) 몇 개 + 지수 감쇠 꼬리(1.8초)
  const rev = ctx.createConvolver(), revG = ctx.createGain(); revG.gain.value = .55; rev.connect(revG); revG.connect(sfx);
  { const L = Math.floor(ctx.sampleRate * 1.8), ir = ctx.createBuffer(2, L, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c);
      for (let i = 0; i < L; i++) { const t = i / ctx.sampleRate; d[i] = (Math.random() * 2 - 1) * Math.exp(-t / .38) * (t < .012 ? t / .012 : 1) * .5 }
      for (const [t, a] of [[.019, .5], [.034, .35], [.052, .3], [.071, .22], [.095, .18], [.13, .12]]) { const i = Math.floor((t + c * .004) * ctx.sampleRate); d[i] += a; d[i + 1] -= a * .5 } }
    // 저역 위주로(실외 반사는 고음이 빨리 사라짐)
    rev.buffer = ir }
  const revLP = ctx.createBiquadFilter(); revLP.type = 'lowpass'; revLP.frequency.value = 3500; revLP.connect(rev);

  // ---------- 음원 ----------
  const BUF = {}, LAST = {}; let MAN = {};
  const trim = b => { const d = b.getChannelData(0); let a = 0, e = d.length - 1; while (a < d.length && Math.abs(d[a]) < 1e-4) a++; while (e > a && Math.abs(d[e]) < 1e-4) e--; return [a / b.sampleRate, (e + 1) / b.sampleRate] };
  async function load() {
    MAN = await (await fetch(base + 'manifest.json')).json();
    const jobs = []; for (const c in MAN) for (const it of MAN[c]) jobs.push(fetch(base + it.f).then(r => r.arrayBuffer()).then(a => ctx.decodeAudioData(a)).then(b => { it.b = b; it.tr = trim(b) }).catch(() => { }));
    await Promise.all(jobs); for (const c in MAN) MAN[c] = MAN[c].filter(it => it.b); ready = true }
  const loading = load();
  const pick = cat => { const L = MAN[cat]; if (!L || !L.length) return null; let i = Math.floor(Math.random() * L.length); if (L.length > 1 && i === LAST[cat]) i = (i + 1) % L.length; LAST[cat] = i; return L[i] };

  // 분류별 기준 거리(이 거리에서 원래 크기) · 최대 들리는 거리
  const REF = { rifle: 7, prifle: 5, mg: 9, mgtail: 9, sniper: 12, boom: 18, boomfar: 40, vehboom: 18, debris: 4, crack: 1, casing: .8, reload: 1, bolt: 1, pin: .8, throw: 1,
    gb_metal: 1.2, gb_hard: 1.2, gb_soft: 1, imp_concrete: 1.5, imp_ground: 1.5, imp_metal: 1.8, imp_wood: 1.5, imp_leaf: 1, imp_body: 1.2, step_soft: .7, step_hard: .7,
    jeep: 4, apc: 6, servo: 1.5, fire: 2.5, radio: 1, radio_static: 1, hatch: 1.5 };
  const MAXD = { rifle: 600, prifle: 600, mg: 700, mgtail: 700, sniper: 900, boom: 1200, boomfar: 1500, vehboom: 1200, crack: 40, casing: 15, step_soft: 25, step_hard: 25, reload: 25, bolt: 25, pin: 15 };

  // ---------- 듣는 곳 ----------
  const L0 = new THREE.Vector3(), fwd = new THREE.Vector3(), up = new THREE.Vector3(), lis = ctx.listener;
  function setListener(pos, cam) {
    L0.copy(pos); cam.getWorldDirection(fwd); up.set(0, 1, 0).applyQuaternion(cam.quaternion); const t = ctx.currentTime;
    if (lis.positionX) { lis.positionX.setTargetAtTime(pos.x, t, .02); lis.positionY.setTargetAtTime(pos.y, t, .02); lis.positionZ.setTargetAtTime(pos.z, t, .02);
      lis.forwardX.setTargetAtTime(fwd.x, t, .02); lis.forwardY.setTargetAtTime(fwd.y, t, .02); lis.forwardZ.setTargetAtTime(fwd.z, t, .02);
      lis.upX.setTargetAtTime(up.x, t, .02); lis.upY.setTargetAtTime(up.y, t, .02); lis.upZ.setTargetAtTime(up.z, t, .02) }
    else { lis.setPosition(pos.x, pos.y, pos.z); lis.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z) } }

  // ---------- 한 번 재생 ----------
  const voices = []; const MAXV = mobile ? 18 : 28;
  const lpFor = (d, blocked) => Math.max(blocked ? 450 : 700, Math.min(20000, 20000 * Math.exp(-d / 180)) * (blocked ? .22 : 1));
  function play(cat, pos, o = {}) {
    if (!on || !ready || ctx.state !== 'running') return null;
    const it = pick(cat); if (!it) return null;
    const ref = REF[cat] || 2, d = pos ? pos.distanceTo(L0) : 0; if (pos && d > (MAXD[cat] || 120)) return null;
    let g = it.g * (o.gain ?? 1) * Math.pow(10, (Math.random() * 4 - 2) / 20);
    const loud = g * ref / Math.max(ref, d);
    if (loud < .002) return null;
    if (voices.length >= MAXV) { let q = 0; for (let i = 1; i < voices.length; i++) if (voices[i].loud < voices[q].loud) q = i; if (voices[q].loud > loud) return null; try { voices[q].src.stop() } catch (_) { } voices.splice(q, 1) }
    let blocked = false; if (pos && occ && !o.noOcc && d > 2 && d < 220) blocked = occ(L0, pos);
    if (blocked) g *= .5;
    const src = ctx.createBufferSource(); src.buffer = it.b; src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() - .5) * .12);
    const gn = ctx.createGain(); gn.gain.value = g; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = lpFor(d, blocked); lp.Q.value = .4;
    src.connect(gn); gn.connect(lp); let out = lp;
    if (pos) { const p = ctx.createPanner(); p.panningModel = mobile ? 'equalpower' : 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1; p.maxDistance = 1e4;
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z } else p.setPosition(pos.x, pos.y, pos.z); lp.connect(p); out = p }
    out.connect(sfx);
    const wet = ctx.createGain(); wet.gain.value = Math.min(.9, .12 + d / 160) * (o.wet ?? 1) * (blocked ? 1.4 : 1); lp.connect(wet); wet.connect(revLP);
    const delay = pos && d > 30 ? d / 343 : 0, t0 = ctx.currentTime + delay + (o.delay || 0);
    src.start(t0, it.tr[0]);
    const v = { src, loud, end: t0 + it.b.duration }; voices.push(v); src.onended = () => { const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); try { lp.disconnect(); wet.disconnect(); out.disconnect() } catch (_) { } };
    return v }

  // ---------- 반복음 ----------
  const loops = new Set();
  function loop(cat, pos, o = {}) {
    const h = { cat, g: 0, stop() { }, setPos() { }, setGain() { }, setRate() { } }; if (!ready) return h; const it = pick(cat); if (!it) { console.warn('소리 없음', cat); return h }
    const src = ctx.createBufferSource(); src.buffer = it.b; src.loop = true; src.loopStart = it.tr[0]; src.loopEnd = it.tr[1];
    const gn = ctx.createGain(); gn.gain.value = 0; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 20000;
    src.connect(gn); gn.connect(lp); let p = null;
    if (pos) { p = ctx.createPanner(); p.panningModel = mobile ? 'equalpower' : 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = REF[cat] || 3; p.rolloffFactor = 1.2; lp.connect(p); p.connect(sfx) }
    else lp.connect(o.bus === 'sfx' ? sfx : amb);
    src.start(ctx.currentTime, it.tr[0] + Math.random() * Math.max(0, it.tr[1] - it.tr[0] - .1));
    Object.assign(h, { it, src, gn, lp, p, base: it.g,
      setPos(v) { if (!p) return; const t = ctx.currentTime; if (p.positionX) { p.positionX.setTargetAtTime(v.x, t, .05); p.positionY.setTargetAtTime(v.y, t, .05); p.positionZ.setTargetAtTime(v.z, t, .05) } else p.setPosition(v.x, v.y, v.z);
        const d = v.distanceTo(L0); lp.frequency.setTargetAtTime(lpFor(d, false), t, .1) },
      setGain(g, tc = .3) { gn.gain.setTargetAtTime(on ? g * it.g : 0, ctx.currentTime, tc); h.g = g },
      setRate(r) { src.playbackRate.setTargetAtTime(r, ctx.currentTime, .15) },
      stop(tc = .4) { gn.gain.setTargetAtTime(0, ctx.currentTime, tc); setTimeout(() => { try { src.stop() } catch (_) { } }, tc * 5000); loops.delete(h) } });
    if (pos) h.setPos(pos); h.setGain(o.gain ?? 1, o.fade ?? .5); loops.add(h); return h }

  // ---------- 폭발 근처: 귀울림·먹먹함 ----------
  let ring = null;
  function deafen(k) {   // k 0~1
    if (!ready || k <= 0) return; const t = ctx.currentTime;
    muff.frequency.cancelScheduledValues(t); muff.frequency.setValueAtTime(Math.max(350, 20000 * Math.pow(.02, k)), t); muff.frequency.setTargetAtTime(20000, t + .4 + 1.6 * k, .7 + k);
    amb.gain.cancelScheduledValues(t); amb.gain.setValueAtTime(.8 * (1 - .8 * k), t); amb.gain.setTargetAtTime(.8, t + 1, 1.2);
    // 귀울림: 좁은 대역 잡음(3.6 kHz 부근), 2~4초에 걸쳐 사라짐
    if (k > .35) { const n = Math.floor(ctx.sampleRate * 4), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const s = ctx.createBufferSource(); s.buffer = b; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3600; bp.Q.value = 40; const g = ctx.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.5 * k, t + .15); g.gain.setTargetAtTime(0, t + .6, .9 * k + .3); s.connect(bp); bp.connect(g); g.connect(master); s.start(t); s.stop(t + 4); ring = s } }

  // ---------- 켜기(브라우저는 사용자 조작 뒤에만 소리 허용) ----------
  const unlock = () => { if (ctx.state !== 'running') ctx.resume() };
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, unlock, { passive: true });
  function setOn(v) { on = v; master.gain.setTargetAtTime(v ? .9 : 0, ctx.currentTime, .1); if (v) unlock() }
  return { ctx, loading, get ready() { return ready && ctx.state === 'running' }, get on() { return on }, setOn, setListener, play, loop, deafen, unlock, voices, loops, manifest: () => MAN, listener: L0 } }

/* 픽셀 프론트 — 여럿이 하기(최대 4명, 방장 기준)
   연결: 방 번호(4자리)로 공개 MQTT 중계 서버에서 서로 찾고 → WebRTC 데이터 채널로 직접 연결
         직접 연결이 8초 안에 안 되면 같은 MQTT 중계로 게임 데이터를 주고받음(느림)
   자리: 0 = 방장, 1~3 = 참가자. 색: 노랑·파랑·보라·주황 */
export const SLOTS = [{ kind: 'player', name: '노랑', col: '#ffd23a' }, { kind: 'p1', name: '파랑', col: '#3fc0ff' }, { kind: 'p2', name: '보라', col: '#d27aff' }, { kind: 'p3', name: '주황', col: '#ff8a3c' }];
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081'];
const LT = 'pxyang1/';

/* 아주 작은 MQTT 3.1.1 클라이언트(웹소켓) */
function mqtt(url, cid) {
  const te = new TextEncoder(), td = new TextDecoder();
  const str = s => { const b = te.encode(s); return [b.length >> 8, b.length & 255, ...b] };
  const pkt = (h, body) => { const out = [h]; let n = body.length; do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; out.push(d) } while (n > 0); const u = new Uint8Array(out.length + body.length); u.set(out); u.set(body, out.length); return u };
  return new Promise((res, rej) => {
    let ws; try { ws = new WebSocket(url, ['mqtt']) } catch (e) { return rej(e) }
    ws.binaryType = 'arraybuffer'; let buf = new Uint8Array(0), ok = false, pid = 1;
    const C = { onmsg: null, onclose: null,
      pub(t, m) { if (ws.readyState === 1) ws.send(pkt(0x30, [...str(t), ...te.encode(m || '')])) },
      sub(t) { pid = (pid % 65000) + 1; if (ws.readyState === 1) ws.send(pkt(0x82, [pid >> 8, pid & 255, ...str(t), 0])) },
      close() { try { if (ws.readyState === 1) ws.send(new Uint8Array([0xE0, 0])); ws.close() } catch (e) { } } };
    const to = setTimeout(() => { if (!ok) { try { ws.close() } catch (e) { } rej(new Error('timeout')) } }, 4500);
    ws.onopen = () => ws.send(pkt(0x10, [...str('MQTT'), 4, 0x02, 0, 60, ...str(cid)]));
    ws.onmessage = e => { const nb = new Uint8Array(e.data), t = new Uint8Array(buf.length + nb.length); t.set(buf); t.set(nb, buf.length); buf = t;
      for (;;) { if (buf.length < 2) break; let i = 1, m = 1, len = 0, d; do { if (i >= buf.length) return; d = buf[i++]; len += (d & 127) * m; m *= 128 } while (d & 128);
        if (buf.length < i + len) break; const h = buf[0], b = buf.slice(i, i + len); buf = buf.slice(i + len); const ty = h >> 4;
        if (ty === 2) { clearTimeout(to); if (b[1] === 0) { ok = true; C.iv = setInterval(() => { try { ws.send(new Uint8Array([0xC0, 0])) } catch (e) { } }, 25000); res(C) } else rej(new Error('refused')) }
        else if (ty === 3) { const tl = (b[0] << 8) | b[1], tp = td.decode(b.slice(2, 2 + tl)); let p = 2 + tl; if ((h >> 1) & 3) p += 2; if (C.onmsg) try { C.onmsg(tp, td.decode(b.slice(p))) } catch (err) { console.warn(err) } } } };
    ws.onerror = () => { }; ws.onclose = () => { clearTimeout(to); clearInterval(C.iv); if (!ok) rej(new Error('closed')); else if (C.onclose) C.onclose() };
  })
}
async function brokerConnect() { const cid = 'pxf' + Math.random().toString(36).slice(2, 10); for (const u of (window.__PXF_BROKERS || BROKERS)) { try { return await mqtt(u, cid) } catch (e) { } } return null }
function waitIce(pc) { return new Promise(r => { if (pc.iceGatheringState === 'complete') return r(); const t = setTimeout(r, 2500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r() } }) }) }

/* NET: 게임과 주고받는 창구
   role 'host'|'guest' · me = 내 자리 · players = [{slot,name}] · send(slot,obj) · bcast(obj, exceptSlot) · onMsg(slot,obj) · onRoster() · onLost(why) */
export function makeNet() {
  const N = { role: null, me: 0, rid: null, players: [], peers: {}, mq: null, onMsg: null, onRoster: null, onLost: null, onStatus: null, started: false, relayAny: false };
  const status = t => { if (N.onStatus) N.onStatus(t) };
  const sendRaw = (P, s) => { try { if (P && P.dc && P.dc.readyState === 'open') P.dc.send(s) } catch (e) { } };
  N.send = (slot, o) => { const s = JSON.stringify(o); if (N.role === 'guest') sendRaw(N.host, s); else sendRaw(N.peers[slot], s) };
  N.bcast = (o, except) => { if (N.role !== 'host') return; const s = JSON.stringify(o); for (const k in N.peers) if (+k !== except) sendRaw(N.peers[k], s) };
  N.count = () => N.players.length;
  const relayDC = topic => ({ readyState: 'open', relay: true, onmessage: null, send(s) { if (this.readyState === 'open' && N.mq) N.mq.pub(topic, s) }, close() { this.readyState = 'closed' } });
  function roster() { N.players = [{ slot: 0, name: N.name }].concat(Object.values(N.peers).filter(P => P.open).map(P => ({ slot: P.slot, name: P.name }))).sort((a, b) => a.slot - b.slot);
    N.bcast({ t: 'roster', list: N.players, started: N.started }); if (N.onRoster) N.onRoster() }

  /* ----- 방장 ----- */
  N.host = null;
  N.hostStart = async name => {
    N.role = 'host'; N.me = 0; N.name = name; N.players = [{ slot: 0, name }]; status('중계 서버에 연결하는 중…');
    const c = await brokerConnect(); if (!c) { status('⚠️ 중계 서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요'); return false }
    N.mq = c; N.rid = String(1000 + Math.floor(Math.random() * 9000)); const base = LT + 'r/' + N.rid;
    c.onclose = () => status('⚠️ 중계 서버 연결이 끊겼습니다(이미 연결된 사람은 계속 할 수 있음)');
    c.onmsg = (t, m) => { if (t.startsWith(base + '/d/h/')) { const P = Object.values(N.peers).find(P => P.cid === t.slice((base + '/d/h/').length)); if (P && P.dc.relay && P.dc.onmessage) P.dc.onmessage({ data: m }); return }
      let o; try { o = JSON.parse(m) } catch (e) { return } hostSig(o) };
    c.sub(base + '/h'); c.sub(base + '/d/h/+');
    setInterval(() => { const t = performance.now(); for (const P of Object.values(N.peers)) if (P.open && t - (P.last || t) > 10000) dropPeer(P) }, 2000);   /* 10초 동안 소식 없으면 나간 것으로 */
    if (N.onRoster) N.onRoster(); status(`방 번호 <b>${N.rid}</b> — 같이 할 사람에게 알려 주세요`); return true };
  function freeSlot() { for (let s = 1; s < 4; s++) if (!Object.values(N.peers).some(P => P.slot === s)) return s; return 0 }
  async function hostSig(o) {
    const base = LT + 'r/' + N.rid, gt = cid => base + '/g/' + cid;
    if (o.t === 'req' && o.cid) { if (Object.values(N.peers).some(P => P.cid === o.cid)) return; const slot = freeSlot(); if (!slot) { N.mq.pub(gt(o.cid), JSON.stringify({ t: 'full' })); return }
      const pc = new RTCPeerConnection({ iceServers: ICE }), dc = pc.createDataChannel('g', { ordered: true }), P = { slot, cid: o.cid, name: String(o.name || '대원').slice(0, 8), pc, dc, open: false };
      N.peers[slot] = P; hookHostDC(P, dc);
      try { await pc.setLocalDescription(await pc.createOffer()); await waitIce(pc) } catch (e) { delete N.peers[slot]; return }
      N.mq.pub(gt(o.cid), JSON.stringify({ t: 'offer', sdp: pc.localDescription.sdp, slot }));
      setTimeout(() => { if (N.peers[slot] === P && !P.open) { try { pc.close() } catch (e) { } const r = relayDC(base + '/d/g/' + o.cid); P.dc = r; hookHostDC(P, r); N.relayAny = true; N.mq.pub(gt(o.cid), JSON.stringify({ t: 'relay', slot })) } }, 8000);
      setTimeout(() => { if (N.peers[slot] === P && !P.open) { delete N.peers[slot]; roster() } }, 25000) }
    else if (o.t === 'ans' && o.cid) { const P = Object.values(N.peers).find(P => P.cid === o.cid); if (P && P.pc && !P.pc.remoteDescription) try { await P.pc.setRemoteDescription({ type: 'answer', sdp: o.sdp }) } catch (e) { } }
    else if (o.t === 'bye' && o.cid) { const P = Object.values(N.peers).find(P => P.cid === o.cid); if (P) dropPeer(P) } }
  function dropPeer(P) { if (N.peers[P.slot] !== P) return; delete N.peers[P.slot]; try { P.pc && P.pc.close() } catch (e) { } const was = P.open; P.open = false; if (was) { roster(); if (N.onLeave) N.onLeave(P.slot, P.name) } }
  function hookHostDC(P, dc) {
    dc.onopen = () => { };
    dc.onmessage = e => { let m; try { m = JSON.parse(e.data) } catch (err) { return }
      if (m.t === 'hello') { P.last = performance.now(); if (!P.open) { P.open = true; P.name = String(m.name || P.name).slice(0, 8); sendRaw(P, JSON.stringify({ t: 'welcome', slot: P.slot, started: N.started })); roster(); if (N.started && N.onJoin) N.onJoin(P.slot, P.name) } return }
      if (m.t === 'bye') { dropPeer(P); return }
      P.last = performance.now(); if (m.t === 'ka') return; if (N.onMsg) N.onMsg(P.slot, m) };
    dc.onclose = () => dropPeer(P) }
  N.startGame = () => { N.started = true; N.bcast({ t: 'start' }); roster() };

  /* ----- 참가자 ----- */
  N.join = async (rid, name) => {
    N.role = 'guest'; N.name = name; N.rid = rid; status('중계 서버에 연결하는 중…');
    const c = await brokerConnect(); if (!c) { status('⚠️ 중계 서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요'); return false }
    N.mq = c; const cid = N.cid = 'g' + Math.random().toString(36).slice(2, 9), base = LT + 'r/' + rid; let got = false;
    c.onmsg = async (t, m) => {
      if (t === base + '/d/g/' + cid) { if (N.host && N.host.dc.relay && N.host.dc.onmessage) N.host.dc.onmessage({ data: m }); return }
      let o; try { o = JSON.parse(m) } catch (e) { return }
      if (o.t === 'full') { status('방이 가득 찼습니다(최대 4명)'); got = true }
      else if (o.t === 'offer') { got = true; status('방을 찾았습니다 · 연결하는 중…'); const pc = new RTCPeerConnection({ iceServers: ICE }); N.host = { pc, dc: null, slot: 0 };
        pc.ondatachannel = e => hookGuestDC(e.channel);
        try { await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp }); await pc.setLocalDescription(await pc.createAnswer()); await waitIce(pc) } catch (e) { status('연결 준비 실패'); return }
        c.pub(base + '/h', JSON.stringify({ t: 'ans', cid, sdp: pc.localDescription.sdp })) }
      else if (o.t === 'relay') { if (N.host && N.host.pc) { try { N.host.pc.close() } catch (e) { } } const r = relayDC(base + '/d/h/' + cid); N.host = { dc: r, slot: 0 }; hookGuestDC(r); status('직접 연결이 막혀 인터넷 중계로 연결합니다(조금 느릴 수 있음)') } };
    c.sub(base + '/g/' + cid); c.sub(base + '/d/g/' + cid);
    const ask = () => c.pub(base + '/h', JSON.stringify({ t: 'req', cid, name })); ask(); setTimeout(() => { if (!got) ask() }, 1500);
    setTimeout(() => { if (!got) status(`방 ${rid}을(를) 찾지 못했습니다. 번호를 확인하세요`) }, 6000);
    addEventListener('pagehide', () => { try { c.pub(base + '/h', JSON.stringify({ t: 'bye', cid })) } catch (e) { } });
    return true };
  function hookGuestDC(dc) {
    N.host.dc = dc; let welcomed = false;
    const hello = () => sendRaw(N.host, JSON.stringify({ t: 'hello', name: N.name }));
    const ka = setInterval(() => { if (dc.readyState !== 'open') return clearInterval(ka); sendRaw(N.host, '{"t":"ka"}') }, 3000);
    const onOpen = () => { hello(); const iv = setInterval(() => { if (welcomed || dc.readyState !== 'open') return clearInterval(iv); hello() }, 1000) };
    if (dc.relay) setTimeout(onOpen, 300); else { dc.onopen = onOpen; if (dc.readyState === 'open') onOpen() }
    dc.onmessage = e => { let m; try { m = JSON.parse(e.data) } catch (err) { return }
      if (m.t === 'welcome') { if (!welcomed) { welcomed = true; N.me = m.slot; status(`연결되었습니다 · 내 색: <b style="color:${SLOTS[m.slot].col}">${SLOTS[m.slot].name}</b>` + (m.started ? '' : ' · 방장이 시작하기를 기다리는 중')); if (m.started && N.onStart) N.onStart() } return }
      if (m.t === 'roster') { N.players = m.list; if (N.onRoster) N.onRoster(); return }
      if (m.t === 'start') { if (N.onStart) N.onStart(); return }
      if (N.onMsg) N.onMsg(0, m) };
    dc.onclose = () => { if (N.onLost) N.onLost('방장과 연결이 끊겼습니다') } }
  N.leave = () => { try { if (N.role === 'guest') N.send(0, { t: 'bye' }); else N.bcast({ t: 'end' }) } catch (e) { } };
  addEventListener('pagehide', () => N.leave());
  return N
}

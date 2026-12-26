// Sends the Live Watch camera (a laptop webcam) to other screens such as a phone, using WebRTC.
// The two sides first swap small setup messages through a Realtime channel; the video itself goes straight between them.
// shortcut: one camera per company and a public broadcast channel named by the company id; use a private channel with RLS and one channel per camera before real customers.
// shortcut: STUN only. A phone on mobile data can fail to connect; add a TURN server when that happens.
export const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
const EVENTS = ['hello', 'want', 'offer', 'answer', 'ice', 'bye', 'shelf', 'changed'];

// Wraps a Supabase Realtime broadcast channel as { ready, on(event, fn), send(event, payload), close() }.
export function realtimeChannel(supabase, name) {
  const ch = supabase.channel(name, { config: { broadcast: { self: false } } });
  const fns = {};
  EVENTS.forEach((e) => ch.on('broadcast', { event: e }, ({ payload }) => fns[e] && fns[e](payload)));
  const ready = new Promise((res, rej) => ch.subscribe((s) => {
    if (s === 'SUBSCRIBED') res();
    else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') rej(new Error(`Realtime ${s}`));
  }));
  ready.catch(() => {});
  return { ready, on: (e, fn) => { fns[e] = fn; }, send: (event, payload) => ch.send({ type: 'broadcast', event, payload }), close: () => supabase.removeChannel(ch) };
}

// A candidate can arrive before the other side's description; keep it until the description is set.
const addIce = async (pc, cand) => { if (!pc) return; if (!pc.remoteDescription) (pc.pend = pc.pend || []).push(cand); else try { await pc.addIceCandidate(cand); } catch { /* stale candidate */ } };
const flushIce = async (pc) => { for (const c of pc.pend || []) await addIce(pc, c); pc.pend = []; };
const desc = (d) => ({ type: d.type, sdp: d.sdp });

export function cameraSide(chan, getStream, PC = RTCPeerConnection) {
  const peers = new Map();
  let n = 0; // numbers each offer, so an answer to an older offer is ignored when two offers cross
  const drop = (id) => { const p = peers.get(id); if (p) { p.close(); peers.delete(id); } };
  async function offerTo(id) {
    drop(id);
    const s = getStream(); if (!s) return;
    const pc = new PC(ICE); pc.n = ++n; peers.set(id, pc);
    s.getTracks().forEach((t) => pc.addTrack(t, s));
    pc.onicecandidate = (e) => e.candidate && chan.send('ice', { to: id, from: 'camera', cand: e.candidate });
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') drop(id); };
    await pc.setLocalDescription(await pc.createOffer());
    chan.send('offer', { to: id, n: pc.n, sdp: desc(pc.localDescription) });
  }
  chan.on('want', ({ from }) => offerTo(from));
  chan.on('answer', async ({ from, n: num, sdp }) => { const pc = peers.get(from); if (pc && pc.n === num) { await pc.setRemoteDescription(sdp); await flushIce(pc); } });
  chan.on('ice', ({ to, from, cand }) => to === 'camera' && addIce(peers.get(from), cand));
  let up = false;
  chan.ready.then(() => { up = true; chan.send('hello', {}); });
  // shelf = the camera's steady counts and latest alerts; viewers show them (same public channel, so same shortcut as above)
  return { shelf(state) { if (up) chan.send('shelf', state); }, close() { try { chan.send('bye', {}); } catch { /* channel already gone */ } [...peers.keys()].forEach(drop); chan.close(); } };
}

export function viewerSide(chan, onStream, PC = RTCPeerConnection, onShelf = null) {
  const me = `v${Math.random().toString(36).slice(2, 8)}`;
  let pc = null;
  const reset = () => { if (pc) pc.close(); pc = null; onStream(null); };
  const want = () => chan.send('want', { from: me });
  chan.on('hello', want);
  chan.on('bye', reset);
  chan.on('shelf', (s) => onShelf && onShelf(s));
  chan.on('ice', ({ to, cand }) => to === me && addIce(pc, cand));
  chan.on('offer', async ({ to, n, sdp }) => {
    if (to !== me) return;
    if (pc) pc.close();
    const mine = pc = new PC(ICE);
    mine.n = n;
    mine.ontrack = (e) => onStream(e.streams[0]);
    mine.onicecandidate = (e) => e.candidate && chan.send('ice', { to: 'camera', from: me, cand: e.candidate });
    mine.onconnectionstatechange = () => { if (mine.connectionState === 'failed' && pc === mine) reset(); };
    await mine.setRemoteDescription(sdp); await flushIce(mine);
    await mine.setLocalDescription(await mine.createAnswer());
    chan.send('answer', { to: 'camera', from: me, n, sdp: desc(mine.localDescription) });
  });
  chan.ready.then(want);
  return { close() { reset(); chan.close(); } };
}

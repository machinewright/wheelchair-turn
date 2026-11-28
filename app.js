'use strict';
const $ = id => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
if (innerWidth < 600) { cv.width = 900; cv.height = 900; }
const D = self.DriveIn, M = self.Mobility;
let anim = null, live = [], runId = 0;

// Example devices (cm). Not any particular model: measure your own.
const TYPES = {
  manual: { kind: 'chair', L: 105, W: 66, Wf: 42, Lf: 35, A: 30, help: 'Manual wheelchair: drive wheels at the back. Width: across the push rims, plus your hands or elbows if they stick out further.' },
  rwd: { kind: 'chair', L: 115, W: 64, Wf: 45, Lf: 35, A: 35, help: 'Power chair with the drive wheels at the back.' },
  mwd: { kind: 'chair', L: 110, W: 64, Wf: 45, Lf: 35, A: 55, help: 'Power chair with the drive wheels in the middle (it turns round on the spot about the middle).' },
  fwd: { kind: 'chair', L: 115, W: 64, Wf: 45, Lf: 30, A: 80, help: 'Power chair with the drive wheels at the front (the back swings out when it turns).' },
  scooter: { kind: 'scooter', L: 125, W: 60, Wf: 40, Lf: 45, A: 20, X: 240, help: 'Mobility scooter: steered by the tiller, driven by the back wheels.' },
};
const LEN_IDS = ['dL', 'dW', 'dWf', 'dLf', 'dA', 'dX', 'hW', 'hG', 'hT', 'hSL', 'hSR', 'hE', 'hM'];
const U = () => $('units').value === 'in' ? 2.54 : 1; // entered unit in cm
let unitNow = 'cm';
function applyType() {
  const t = TYPES[$('dType').value];
  $('typeHelp').textContent = t.help;
  for (const [id, k] of [['dL', 'L'], ['dW', 'W'], ['dWf', 'Wf'], ['dLf', 'Lf'], ['dA', 'A'], ['dX', 'X']]) if (t[k] !== undefined) $(id).value = +(t[k] / U()).toFixed(U() === 1 ? 0 : 1);
  document.querySelectorAll('.scooterOnly').forEach(e => { e.hidden = t.kind !== 'scooter'; });
}
function applyPlace() {
  const corner = $('pKind').value === 'corner';
  document.querySelectorAll('.roomOnly').forEach(e => { e.hidden = corner; });
  $('gLabel').firstChild.textContent = corner ? 'Width of the hallway round the corner ' : 'Doorway, clear width ';
  $('gHint').textContent = corner ? 'wall to wall, after the corner' : 'with the door open, frame to door';
}
$('dType').addEventListener('change', applyType);
$('pKind').addEventListener('change', applyPlace);
$('units').addEventListener('change', () => {
  const from = unitNow === 'in' ? 2.54 : 1, to = U();
  for (const id of LEN_IDS) { const v = parseFloat($(id).value); if (v >= 0) $(id).value = +(v * from / to).toFixed(to === 1 ? 0 : 1); }
  unitNow = $('units').value;
  document.querySelectorAll('.uname').forEach(e => { e.textContent = unitNow === 'in' ? 'inches' : 'cm'; });
});

function read() {
  const n = id => parseFloat($(id).value) * U() / 100; // metres
  const t = TYPES[$('dType').value];
  const dev = { kind: t.kind, length: n('dL'), width: n('dW'), axleFromBack: n('dA'), frontWidth: n('dWf'), frontLength: n('dLf') };
  if (t.kind === 'scooter') dev.turnRadius = n('dX') / 2;
  const corner = $('pKind').value === 'corner';
  const end = $('hEnd').value === 'on' ? undefined : n('hE');
  let hall;
  if (corner) hall = { hallWidth: n('hW'), doorWidth: n('hG'), wall: 0.12, spaceLeft: 0, spaceRight: 0, depth: Math.max(2.5, dev.length + 1) };
  else {
    // the form asks by "the side you come from" / "the far side"; inside, left = smaller x = where you come from
    // when you come from the left
    const fromL = $('hA').value === 'left', hd = $('hDoor').value;
    const hinge = hd === 'none' ? 'none' : (hd === 'near') === fromL ? 'left' : 'right';
    hall = { hallWidth: n('hW'), doorWidth: n('hG'), wall: n('hT'), spaceLeft: fromL ? n('hSL') : n('hSR'), spaceRight: fromL ? n('hSR') : n('hSL'),
      // only the part of the room near the door matters for the turn; modelling less of it can only make the answer more cautious
      depth: dev.length + 0.5,
      door: hinge === 'none' ? undefined : { hinge, leaf: n('hG') } };
  }
  // the hallway's end beyond the doorway / corner, on the far side from where you come
  const from = $('hA').value;
  if (corner) { if (from === 'left') hall.endRight = 0; else hall.endLeft = 0; }
  else if (end !== undefined) { if (from === 'left') hall.endRight = end; else hall.endLeft = end; }
  return { dev, hall, margin: n('hM'), approach: from, corner };
}

function stopAll() { live.forEach(w => w.terminate()); live = []; runId++; }
const JOBS = [{ backward: true, offset: [0, 0, 0] }, { backward: true, offset: [0.5, 0.5, 0.5] }, { backward: false, offset: [0, 0, 0] }, { backward: false, offset: [0.5, 0.5, 0.5] }];
// grace: once one search has a route, how long the others get to find a better one (0 = only 'is there a way?')
function portfolio(input, grace = 3000) {
  const id = runId, par = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)), results = [];
  return new Promise(resolve => {
    let next = 0, done = 0, firstOk = null;
    const launch = () => {
      if (id !== runId || next >= JOBS.length) return;
      const job = JOBS[next++], w = new Worker('worker.js');
      live.push(w);
      w.onmessage = ({ data }) => {
        w.terminate(); live = live.filter(x => x !== w);
        if (id !== runId) return;
        results.push(data); done++;
        if (data.ok && !firstOk) firstOk = setTimeout(() => { if (id === runId && done < JOBS.length) { live.forEach(x => x.terminate()); live = []; next = JOBS.length; resolve(results); } }, grace);
        if (done === JOBS.length) { clearTimeout(firstOk); resolve(results); } else launch();
      };
      w.postMessage({ dev: input.dev, hall: input.hall, margin: input.margin, approach: input.approach, ...job });
    };
    for (let i = 0; i < par; i++) launch();
  });
}
// a turn on the spot (only chairs: k = 1/R = 100 per metre; no scooter turns tighter than ~8) is the same motion
// whether the search stored it as forward or back: it is not a switch between forward and back
const isSpin = g => Math.abs(g.k) >= 20;
function realShunts(segs) {
  let n = 0, prev = 0;
  for (const g of segs) { if (isSpin(g)) continue; if (prev && g.dir !== prev) n++; prev = g.dir; }
  return n;
}
// give each turn on the spot the direction of the move it belongs to (the next one, or else the one before);
// flipping dir and k together keeps the turn exactly the same
function spinsJoin(segs) {
  const out = segs.map(g => ({ ...g }));
  for (let i = 0; i < out.length; i++) if (isSpin(out[i])) {
    const nb = out.slice(i + 1).find(g => !isSpin(g)) ?? out.slice(0, i).reverse().find(g => !isSpin(g));
    if (nb && nb.dir !== out[i].dir) { out[i].dir = -out[i].dir; out[i].k = -out[i].k; }
  }
  return out;
}
function best(results) {
  results.forEach(r => { if (r.ok) r.shunts = realShunts(r.segs); });
  const ok = results.filter(r => r.ok).sort((a, b) => a.shunts - b.shunts || a.cost - b.cost);
  if (ok.length) return ok[0];
  const err = results.find(r => r.error); if (err) return err;
  const why = ['start', 'garage', 'exhausted', 'cap'].find(w => results.some(r => r.reason === w)) ?? 'exhausted';
  return { ok: false, reason: why };
}

// --- drawing ---
function view(sc, dev, poses) {
  const pts = poses ? poses.flatMap(p => D.bodyAt(dev, p.x, p.y, p.th)) : [];
  const xs = pts.map(p => p[0]).concat([sc.xi0 - 0.4, sc.xi1 + 0.4]);
  const x0 = Math.max(Math.min(...xs), sc.ox - 3.5) - 0.3, x1 = Math.min(Math.max(...xs), sc.ox + sc.g + 3.5) + 0.3;
  const y0 = Math.max(-sc.t - sc.d, -sc.t - 2.6, Math.min(...pts.map(p => p[1]), -sc.t - 1.2) - 0.2) - 0.15, y1 = sc.w + 0.15;
  const k = Math.min(cv.width / (x1 - x0), cv.height / (y1 - y0)), ox = (cv.width - (x1 - x0) * k) / 2;
  return { T: (x, y) => [ox + (x - x0) * k, (y1 - y) * k], k, x0, x1, y0, y1 };
}
function poly(pts, V) { ctx.beginPath(); pts.forEach(([x, y], i) => { const [a, b] = V.T(x, y); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.closePath(); }
function drawScene(sc, V, corner) {
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#cfc8b8';
  for (const o of sc.obstacles) {
    // the room is only modelled as deep as the turn needs; don't draw that cut-off as a wall
    if (!corner && o[0][1] < -100 && Math.abs(o[2][1] + sc.t + sc.d) < 1e-9 && o[0][0] < -100 && o[2][0] > 100) continue;
    const ax = Math.max(o[0][0], V.x0 - 50), ay = Math.max(o[0][1], V.y0 - 50), bx = Math.min(o[2][0], V.x1 + 50), by = Math.min(o[2][1], V.y1 + 50);
    if (ax >= bx || ay >= by) continue;
    const [p, q] = V.T(ax, by), [r, u] = V.T(bx, ay); ctx.fillRect(p, q, r - p, u - q);
  }
  if (sc.door) { ctx.fillStyle = '#8a6a3c'; const o = sc.obstacles.at(-1); poly(o, V); ctx.fill(); }
  ctx.fillStyle = '#5f6673'; ctx.font = `${cv.width < 1000 ? 32 : 22}px Inter, sans-serif`;
  const [lx, ly] = V.T(V.x0 + 0.15, sc.w / 2 - 0.05); ctx.fillText('hallway', lx, ly);
  const [gx, gy] = V.T(sc.cx - 0.2, -sc.t - Math.min(sc.d, 2.4) / 2); ctx.fillText(corner ? '' : 'room', gx, gy);
}
function drawDev(dev, V, p, ghost) {
  const pts = D.bodyAt(dev, p.x, p.y, p.th);
  poly(pts, V);
  if (ghost) { ctx.strokeStyle = 'rgba(30,91,156,.25)'; ctx.lineWidth = 1; ctx.stroke(); return; }
  ctx.fillStyle = 'rgba(30,91,156,.85)'; ctx.fill();
  // drive wheels (chair) or back wheels (scooter): two dark bars on the axle; a light mark at the front
  const c = Math.cos(p.th), s = Math.sin(p.th), at = (a, b) => [p.x + a * c - b * s, p.y + a * s + b * c];
  ctx.fillStyle = '#16304f';
  for (const sgn of [-1, 1]) { poly([[-0.15, sgn * dev.W / 2], [0.15, sgn * dev.W / 2], [0.15, sgn * (dev.W / 2 - 0.05)], [-0.15, sgn * (dev.W / 2 - 0.05)]].map(([a, b]) => at(a, b)), V); ctx.fill(); }
  ctx.fillStyle = '#e8eef6'; poly([[dev.front - 0.08, -0.08], [dev.front - 0.02, -0.08], [dev.front - 0.02, 0.08], [dev.front - 0.08, 0.08]].map(([a, b]) => at(a, b)), V); ctx.fill();
}

// --- words ---
function fmt(m) {
  if (U() === 1) return `${Math.round(m * 100)} cm`;
  const inch = Math.round(m / 0.0254 * 2) / 2; return `${inch} in`;
}
// reversing, "turning right" is easy to misread (the back swings the other way): say which way you end up facing
const turnTo = (deg, side, dir) => dir > 0 ? `turning about ${deg}° to the ${side}` : `so you end up facing about ${deg}° further to the ${side}`;
function stepText(dev, g, last) {
  const deg = Math.round(g.s * Math.abs(g.k) * 180 / Math.PI);
  // turning left or right, as the rider sees it: forward with k > 0 or backward with k < 0 turns the device anticlockwise = left
  const side = (g.dir * g.k > 0) ? 'left' : 'right';
  let t;
  if (dev.kind === 'chair' && Math.abs(g.k) >= 1 / dev.R - 1e-6) t = `Turn on the spot about ${deg}° to the ${side}`;
  else if (Math.abs(g.k) < 1e-9) t = `${g.dir > 0 ? 'Go forward' : 'Back up'} ${fmt(g.s)}, straight`;
  else {
    const how = dev.kind === 'scooter' ? `with the tiller turned ${Math.abs(g.k * dev.R) > 0.75 ? 'fully' : 'halfway'} ${g.k > 0 ? 'left' : 'right'}`
      : `on a ${Math.abs(g.k) > 2.4 ? 'tight' : Math.abs(g.k) > 1.2 ? 'moderate' : 'gentle'} curve`;
    t = `${g.dir > 0 ? 'Go forward' : 'Back up'} ${fmt(g.s)} ${how}, ${turnTo(deg, side, g.dir)}`;
  }
  return t + (last ? '. You\'re through.' : '.');
}
function groupText(dev, gr, last) {
  // parts in order: straight runs and turns (same-side neighbours added up); turns under 4 degrees count as straight
  const parts = [];
  for (const g of gr) {
    const deg = g.s * Math.abs(g.k) * 180 / Math.PI, side = g.dir * g.k > 0 ? 'left' : 'right';
    const spot = dev.kind === 'chair' && Math.abs(g.k) >= 1 / dev.R - 1e-6;
    const kind = deg < 4 && !spot ? 'straight' : side, p = parts.at(-1);
    if (p && p.kind === kind) { p.dist += g.s; p.deg += deg; p.spot = p.spot || spot; } else parts.push({ kind, dist: g.s, deg, spot });
  }
  // fold tiny straight bits (< 5 cm) into the turn before or after them
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i].kind === 'straight' && parts[i].dist < 0.05 && parts.length > 1) {
    const into = parts[i - 1] ?? parts[i + 1]; into.dist += parts[i].dist; parts.splice(i, 1);
  }
  for (let i = parts.length - 1; i > 0; i--) if (parts[i].kind === parts[i - 1].kind) { const a = parts[i - 1]; a.dist += parts[i].dist; a.deg += parts[i].deg; a.spot ||= parts[i].spot; parts.splice(i, 1); }
  const said = parts.map(p => p.kind === 'straight' ? `${fmt(p.dist)} straight`
    : p.dist < 0.03 && p.spot ? `turn on the spot about ${Math.round(p.deg)}° to the ${p.kind}`
    : `${fmt(p.dist)} ${turnTo(Math.round(p.deg), p.kind, gr[0].dir)}${p.spot ? ' (partly on the spot)' : ''}`);
  const verb = gr[0].dir > 0 ? 'go forward' : 'back up', end = last ? '. You\'re through.' : '.';
  const cap = t => t[0].toUpperCase() + t.slice(1);
  // a turn on the spot first: "Turn on the spot …, then go forward: …"
  if (said.length > 1 && said[0].startsWith('turn on the spot')) return `${cap(said[0])}, then ${verb}: ${said.slice(1).join(', then ')}${end}`;
  return `${cap(verb)}: ${said.join(', then ')}${end}`;
}
function describe(dev, sc, start, segs, piece) {
  const out = [], [x, y, th] = start, fromLeft = Math.cos(th) > 0;
  const hasLead = segs[0].k === 0 && segs[0].dir > 0, lead = hasLead ? segs[0] : { s: 0 }, rest = hasLead ? segs.slice(1) : segs;
  const [x1] = D.advance(x, y, th, lead.s, 0);
  const frontAt = x1 + (fromLeft ? 1 : -1) * dev.front;
  const near = fromLeft ? sc.ox : sc.ox + sc.g, dist = (fromLeft ? 1 : -1) * (frontAt - near);
  const count = g => Math.max(1, Math.ceil(g.s / piece), Math.ceil(Math.abs(g.k) * g.s / 0.25));
  let idx = hasLead ? count(lead) : 0;
  const where = Math.abs(dist) < 0.03 ? 'level with' : dist > 0 ? `${fmt(dist)} past` : `${fmt(-dist)} short of`;
  out.push({ text: `Come along the hallway ${fromLeft ? 'from the left' : 'from the right'}, with your side about ${fmt(y - dev.W / 2)} from the ${$('pKind').value === 'corner' ? 'side you\'ll turn towards' : 'doorway wall'}, and stop when your front is ${where} the edge of the ${$('pKind').value === 'corner' ? 'opening round the corner' : 'doorway'} you reach first.`, from: 0, to: idx });
  // one step per change between forward and back: the little curves inside it are told as one move with its turns
  // in order (the picture shows the exact path)
  const groups = [];
  for (const g of spinsJoin(rest)) { const last = groups.at(-1); if (last && last[0].dir === g.dir) last.push(g); else groups.push([g]); }
  groups.forEach((gr, q) => {
    const n = gr.reduce((a, g) => a + count(g), 0), lastStep = q === groups.length - 1;
    out.push({ text: gr.length === 1 ? stepText(dev, gr[0], lastStep) : groupText(dev, gr, lastStep), from: idx, to: idx + n });
    idx += n;
  });
  return out;
}

function showFail(input, r, wid) {
  const v = $('verdict'); v.className = 'bad';
  if (r.error) { v.textContent = r.error; return; }
  const what = input.corner ? 'round the corner' : 'through the doorway into the room';
  v.textContent = r.reason === 'start' ? 'It doesn\'t fit along the hallway with that gap on both sides.'
    : r.reason === 'garage' ? (input.corner ? 'It doesn\'t fit in the hallway round the corner with that gap on both sides.' : 'It doesn\'t fit through that doorway or into the room, straight, with that gap all round.')
    : r.reason === 'cap' ? `No way found ${what} in the time the search had (it gave up before finishing, so this is a weaker no).`
    : `No way found to get it ${what} with that gap all round.`;
  if (wid) { v.textContent = `Even ${fmt(wid)} wide, no way was found.`; return; }
  if (r.reason !== 'start') {
    const b = document.createElement('button'); b.type = 'button';
    b.textContent = input.corner ? 'How wide would the hallway need to be?' : 'How wide would the doorway need to be?';
    b.onclick = () => widen(input); v.append(document.createElement('br'), b);
  }
}
function spare(dev, sc, start, segs) {
  // the smallest gap anywhere along the route (sampled finely; the route itself is checked soundly by the search)
  let m = Infinity;
  let [x, y, th] = start;
  for (const g of segs) {
    const n = Math.max(1, Math.ceil(g.s / 0.005), Math.ceil(Math.abs(g.k) * g.s / 0.005)); // 5 mm or 0.3 degree
    for (let i = 1; i <= n; i++) { const [a, b, c] = D.advance(x, y, th, g.dir * g.s * i / n, g.k); m = Math.min(m, D.clearance(dev, sc, a, b, c)); }
    [x, y, th] = D.advance(x, y, th, g.dir * g.s, g.k);
  }
  return m;
}
function showRoute(input, r, widenedTo) {
  clearTimeout(anim);
  const dev = M.makeDevice(input.dev), sc = M.makeHall(input.hall);
  const segs = r.segs.map(g => ({ ...g })); let start = r.start;
  if (segs[0].k === 0 && segs[0].s > 1.2) { start = D.advance(...start, segs[0].dir * (segs[0].s - 1.2), 0); segs[0].s = 1.2; }
  const piece = 0.015, P = D.segPoses(start, segs, piece), V = view(sc, dev, P);
  const n = r.shunts, gap = spare(dev, sc, start, segs);
  const v = $('verdict'); v.className = 'good';
  const what = input.corner ? 'round the corner' : 'into the room';
  v.textContent = (widenedTo ? `At ${fmt(widenedTo)} wide it gets ${what}: ` : `Yes, it gets ${what}: `) +
    (n === 0 ? 'in one go, without backing up.' : `going forward and back ${n === 1 ? 'once' : n === 2 ? 'twice' : n + ' times'}.`) +
    ` The closest it comes to a wall or the door is ${fmt(gap)} (you asked for at least ${fmt(input.margin)}).`;
  if (!widenedTo) v.textContent += ' That is on paper, on a flat empty floor: try it for real before you buy or build.';
  if (widenedTo) v.textContent += ` Yours is ${fmt(input.orig)}: that's about ${fmt(widenedTo - input.orig)} short. This is the narrowest width the search found a way through, so allow more in real life.`;
  if (gap < 0.05 && !widenedTo) { const w = document.createElement('span'); w.className = 'warn'; w.textContent = ' That is very tight: real steering is never this exact, and knuckles, bags and feet that move need room too. Try a bigger gap to keep to see whether a more forgiving way exists.'; v.append(w); }
  const st = describe(dev, sc, start, segs, piece);
  const lis = st.map(x => { const li = document.createElement('li'); li.textContent = x.text; $('steps').append(li); return li; });
  const marks = st.map(x => x.from).concat([P.length - 1]);
  let i = 0;
  const frame = () => {
    drawScene(sc, V, input.corner);
    for (const j of marks) drawDev(dev, V, P[Math.min(j, P.length - 1)], true);
    const at = Math.min(i, P.length - 1);
    drawDev(dev, V, P[at]);
    lis.forEach((li, q) => li.classList.toggle('now', at >= st[q].from && (at < st[q].to || (q === st.length - 1))));
    i = i + 1 > P.length + 40 ? 0 : i + 1;
    anim = setTimeout(() => requestAnimationFrame(frame), 25);
  };
  frame();
}
function reset(input, msg) {
  stopAll(); clearTimeout(anim);
  $('steps').innerHTML = ''; $('verdict').className = ''; $('verdict').textContent = msg;
  try { const sc = M.makeHall(input.hall); drawScene(sc, view(sc, M.makeDevice(input.dev)), input.corner); } catch (e) { /* bad numbers */ }
}
let userAsked = false;
async function check(input) {
  reset(input, 'Working it out… (usually a few seconds)');
  const id = runId;
  try { M.makeDevice(input.dev); } catch (e) { showFail(input, { error: 'Those numbers don\'t fit together: ' + e.message.replace(/[^?.]$/, '$&.') }); return; }
  const r = best(await portfolio(input));
  if (id !== runId) return;
  if (r.ok) showRoute(input, r); else showFail(input, r);
  if (userAsked) { const b = $('verdict').getBoundingClientRect(); if (b.top < 0 || b.top > innerHeight * 0.4) $('verdict').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
}
// widen the doorway (both sides equally, room unchanged) or, round a corner, both legs of the hallway
function widened(input, g) {
  const h = input.hall, d = (g - h.doorWidth) / 2;
  if (input.corner) return { ...input, orig: h.doorWidth, hall: { ...h, hallWidth: g, doorWidth: g } };
  return { ...input, orig: h.doorWidth, hall: { ...h, doorWidth: g, spaceLeft: Math.max(0, h.spaceLeft - d), spaceRight: Math.max(0, h.spaceRight - d), door: h.door ? { ...h.door, leaf: g } : undefined } };
}
async function widen(input) {
  reset(input, 'Trying wider… (this can take a minute)');
  const id = runId, has = async g => best(await portfolio(widened(input, g), 0));
  // try 30 cm wider first, then 60; then halve the interval down to 1.5 cm. The probes only ask whether there is a
  // way at all; the route shown comes from a full search at the final width.
  let lo = input.hall.doorWidth, hi = Math.round((lo + 0.3) * 100) / 100;
  let good = await has(hi);
  if (id !== runId) return;
  if (!good.ok) {
    lo = hi; hi = Math.round((input.hall.doorWidth + 0.6) * 100) / 100;
    $('verdict').textContent = `Trying wider… now ${fmt(hi)}`;
    good = await has(hi);
    if (id !== runId) return;
    if (!good.ok) { showFail(input, good, hi); return; }
  }
  while (hi - lo > 0.015) {
    const mid = Math.round((lo + hi) / 2 * 100) / 100; if (mid <= lo || mid >= hi) break;
    $('verdict').textContent = `Trying wider… now ${fmt(mid)}`;
    const r = await has(mid);
    if (id !== runId) return;
    if (r.ok) { hi = mid; good = r; } else lo = mid;
  }
  const w = widened(input, hi);
  $('verdict').textContent = `Found a way at ${fmt(hi)}; looking for the simplest one…`;
  const full = best(await portfolio(w));
  if (id !== runId) return;
  showRoute(w, full.ok && full.shunts <= good.shunts ? full : good, hi);
}
$('form').addEventListener('submit', e => {
  e.preventDefault();
  const zeroOK = ['hSL', 'hSR', 'hM', 'hE', 'dLf'];
  const bad = [...document.querySelectorAll('#form input')].filter(el => !el.closest('[hidden]')).find(el => !(parseFloat(el.value) >= 0) || (!zeroOK.includes(el.id) && !(parseFloat(el.value) > 0)));
  if (bad) { $('verdict').className = 'bad'; $('verdict').textContent = `Please fill in “${bad.closest('label').firstChild.textContent.trim()}”.`; bad.focus(); return; }
  userAsked = true; check(read());
});
applyType(); applyPlace();
$('form').requestSubmit();

// The street network as a graph, and bus routes through it.
const near2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Closest point of a polyline: { d, i, t, p } (segment i, share t along it)
function closest(pts, q) {
  let best = { d: Infinity };
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az;
    const t = Math.min(1, Math.max(0, ((q[0] - ax) * dx + (q[1] - az) * dz) / (dx * dx + dz * dz || 1)));
    const p = [ax + dx * t, az + dz * t], d = near2(p, q);
    if (d < best.d) best = { d, i, t, p };
  }
  return best;
}

export function createNetwork(data) {
  const nodes = [], edges = []; // edge: { a, b, pts: [[x, z, width]], len, k }
  const nodeAt = (p, reach = 4.5) => {
    let best = -1, d = reach;
    nodes.forEach((n, i) => { const e = near2(n.p, p); if (e < d) { d = e; best = i; } });
    if (best >= 0) return best;
    nodes.push({ p: [p[0], p[1]], edges: [] });
    return nodes.length - 1;
  };
  const length = (pts) => pts.reduce((s, p, i) => (i ? s + near2(p, pts[i - 1]) : 0), 0);
  const addEdge = (a, b, pts, k) => {
    const len = length(pts);
    if (len < 0.5 || (a === b && len < 12)) return;
    edges.push({ a, b, pts, len, k });
    nodes[a].edges.push(edges.length - 1);
    nodes[b].edges.push(edges.length - 1);
  };
  const lines = data.roads.filter((r) => r.c !== 2).map((r) => ({ k: r.k, pts: r.p.map((p, i) => [p[0], p[1], r.ws ? r.ws[i] : r.w]) }));
  // where the end of one street touches another, or two of them cross
  const cuts = lines.map(() => []);
  const box = lines.map(({ pts }) => [Math.min(...pts.map((p) => p[0])) - 6, Math.min(...pts.map((p) => p[1])) - 6, Math.max(...pts.map((p) => p[0])) + 6, Math.max(...pts.map((p) => p[1])) + 6]);
  lines.forEach((l, i) => {
    for (const e of [l.pts[0], l.pts[l.pts.length - 1]]) {
      cuts[i].push(e);
      lines.forEach((m, j) => {
        if (i === j || e[0] < box[j][0] || e[1] < box[j][1] || e[0] > box[j][2] || e[1] > box[j][3]) return;
        const c = closest(m.pts, e);
        if (c.d < 5.5) cuts[j].push(e);
      });
    }
    for (let j = i + 1; j < lines.length; j++) {
      if (box[i][0] > box[j][2] || box[j][0] > box[i][2] || box[i][1] > box[j][3] || box[j][1] > box[i][3]) continue;
      const P = l.pts, Q = lines[j].pts;
      for (let a = 0; a < P.length - 1; a++) for (let b = 0; b < Q.length - 1; b++) {
        const r = [P[a + 1][0] - P[a][0], P[a + 1][1] - P[a][1]], s = [Q[b + 1][0] - Q[b][0], Q[b + 1][1] - Q[b][1]];
        const den = r[0] * s[1] - r[1] * s[0];
        if (Math.abs(den) < 1e-9) continue;
        const qp = [Q[b][0] - P[a][0], Q[b][1] - P[a][1]], t = (qp[0] * s[1] - qp[1] * s[0]) / den, u = (qp[0] * r[1] - qp[1] * r[0]) / den;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        const x = [P[a][0] + r[0] * t, P[a][1] + r[1] * t];
        cuts[i].push(x);
        cuts[j].push(x);
      }
    }
  });
  lines.forEach((l, i) => {
    const marks = cuts[i].map((c) => { const q = closest(l.pts, c); return { at: q.i + q.t, q, node: nodeAt(c) }; }).sort((a, b) => a.at - b.at);
    for (let m = 0; m < marks.length - 1; m++) {
      const A = marks[m], B = marks[m + 1];
      if (A.node === B.node) continue;
      const w = (q) => l.pts[q.i][2], pts = [[...nodes[A.node].p, w(A.q)]];
      for (let k = Math.floor(A.at) + 1; k <= Math.floor(B.at); k++) {
        const p = l.pts[k];
        if (near2(p, pts[pts.length - 1]) > 1 && near2(p, nodes[B.node].p) > 1) pts.push(p);
      }
      pts.push([...nodes[B.node].p, w(B.q)]);
      addEdge(A.node, B.node, pts, l.k);
    }
  });

  // a node on the street closest to a point; the edge is divided there
  function snap(p, reach = 60) {
    let best = null;
    edges.forEach((e, i) => { if (!e.dead) { const c = closest(e.pts, p); if (c.d < (best ? best.c.d : reach)) best = { i, c }; } });
    if (!best) return -1;
    const e = edges[best.i], { c } = best;
    if (near2(c.p, nodes[e.a].p) < 8) return e.a;
    if (near2(c.p, nodes[e.b].p) < 8) return e.b;
    nodes.push({ p: c.p, edges: [] });
    const n = nodes.length - 1, w = e.pts[c.i][2];
    e.dead = true;
    for (const v of [e.a, e.b]) nodes[v].edges = nodes[v].edges.filter((x) => x !== best.i);
    addEdge(e.a, n, [...e.pts.slice(0, c.i + 1), [...c.p, w]], e.k);
    addEdge(n, e.b, [[...c.p, w], ...e.pts.slice(c.i + 1)], e.k);
    return n;
  }

  // shortest way; `prefer(edge)` makes the streets chosen by the user cheaper
  function way(from, to, prefer = null) {
    const cost = nodes.map(() => Infinity), via = [], open = new Set([from]);
    cost[from] = 0;
    while (open.size) {
      let n = -1;
      for (const v of open) if (n < 0 || cost[v] < cost[n]) n = v;
      open.delete(n);
      if (n === to) break;
      for (const i of nodes[n].edges) {
        const e = edges[i], v = e.a === n ? e.b : e.a;
        const c = cost[n] + e.len * (e.k === 0 || e.k === 4 ? 1 : 1.2) * (prefer && prefer(e) ? 0.3 : 1);
        if (c < cost[v]) { cost[v] = c; via[v] = { i, n }; open.add(v); }
      }
    }
    if (cost[to] === Infinity) return null;
    const out = [];
    for (let v = to; v !== from; v = via[v].n) {
      const e = edges[via[v].i];
      out.unshift(e.b === v ? e.pts : [...e.pts].reverse());
    }
    return { pts: out.flat(), cost: cost[to] };
  }

  // the two far ends of a named street, and a test whether an edge belongs to it
  function street(s) {
    const ends = s.lines.flatMap((l) => [l[0], l[l.length - 1]]);
    let pair = [ends[0], ends[1]];
    for (const a of ends) for (const b of ends) if (near2(a, b) > near2(...pair)) pair = [a, b];
    const nodes_ = pair.map((p) => snap(p, 80));
    const mine = (e) => {
      if (e.own === undefined) e.own = new Map();
      if (!e.own.has(s)) { const q = e.pts[Math.floor(e.pts.length / 2)]; e.own.set(s, s.lines.some((l) => closest(l, q).d < 7)); }
      return e.own.get(s);
    };
    return { ends: nodes_, mine };
  }

  // picks: { street } or { point: [x, z] } in the order of travel. Returns points [x, z, width] or null.
  function route(picks, loop = true) {
    let at = -1, first = -1, pts = [];
    const go = (to, prefer) => {
      const w = way(at, to, prefer);
      if (!w) return false;
      pts = pts.concat(w.pts);
      at = to;
      return true;
    };
    for (let k = 0; k < picks.length; k++) {
      const p = picks[k];
      if (p.point) {
        const n = snap(p.point);
        if (n < 0) continue;
        if (at < 0) at = first = n; else if (!go(n)) return null;
        continue;
      }
      const { ends: [a, b], mine } = street(p.street);
      if (a < 0 || b < 0 || a === b) continue;
      let [start, end] = [a, b];
      if (at >= 0) {
        const wa = way(at, a), wb = way(at, b);
        if (wb && (!wa || wb.cost < wa.cost)) [start, end] = [b, a];
        if (at !== start && !go(start)) return null;
      } else {
        // begin the first street at the end that lies further from the next pick
        const next = picks[k + 1];
        const goal = next && (next.point || next.street.lines[0][0]);
        if (goal && near2(nodes[a].p, goal) < near2(nodes[b].p, goal)) [start, end] = [b, a];
        at = first = start;
      }
      if (!go(end, mine)) return null;
    }
    if (loop && at >= 0 && at !== first && !go(first)) return null;
    return pts.length > 1 ? pts : null;
  }
  return { route, nodes, edges, closest };
}

// Turns the middle lines of the streets into the track of a bus: right-hand lane, rounded corners, a point every metre,
// and the speed each bend allows. Returns { x, z, s, limit, length }.
export function createTrack(pts, loop) {
  const clean = pts.filter((p, i) => !i || near2(p, pts[i - 1]) > 0.4);
  if (loop && near2(clean[0], clean[clean.length - 1]) > 0.4) clean.push(clean[0]);
  const raw = [];
  for (let i = 0; i < clean.length - 1; i++) {
    const a = clean[i], b = clean[i + 1], L = near2(a, b), n = Math.max(1, Math.round(L));
    for (let k = 0; k < n; k++) { const t = k / n; raw.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  }
  if (!loop) raw.push(clean[clean.length - 1]);
  const n = raw.length, at = (i) => (loop ? raw[(i + n * 4) % n] : raw[Math.min(n - 1, Math.max(0, i))]);
  // to the right of the middle, as far as the width of the road allows
  const lane = raw.map((p, i) => {
    const a = at(i - 3), b = at(i + 3), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    const off = l < 1.5 ? 0 : Math.min(1.45, Math.max(0, p[2] / 2 - 1.35));
    return [p[0] - dz / (l || 1) * off, p[1] + dx / (l || 1) * off];
  });
  const K = 9, w = Array.from({ length: 2 * K + 1 }, (_, i) => Math.exp(-(((i - K) / 4.2) ** 2))), sum = w.reduce((a, b) => a + b);
  const pick = (i) => (loop ? lane[(i + n * 4) % n] : lane[Math.min(n - 1, Math.max(0, i))]);
  const x = [], z = [];
  for (let i = 0; i < n; i++) {
    let sx = 0, sz = 0;
    for (let k = -K; k <= K; k++) { const p = pick(i + k); sx += p[0] * w[k + K]; sz += p[1] * w[k + K]; }
    x.push(sx / sum);
    z.push(sz / sum);
  }
  const s = [0], m = loop ? n : n - 1, X = (i) => (loop ? (i + n * 4) % n : Math.min(n - 1, Math.max(0, i)));
  for (let i = 0; i < m; i++) s.push(s[i] + Math.hypot(x[X(i + 1)] - x[i], z[X(i + 1)] - z[i]));
  const total = s[s.length - 1];
  // speed for a sideways push of 1.6 m/s2, then braking distances backwards
  const limit = x.map((_, i) => {
    const a = X(i - 5), b = X(i + 5), u = [x[i] - x[a], z[i] - z[a]], v = [x[b] - x[i], z[b] - z[i]];
    const turn = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])), l = (Math.hypot(...u) + Math.hypot(...v)) / 2;
    return Math.max(1.5, Math.sqrt(1.6 * l / Math.max(turn, 1e-4)));
  });
  for (let r = 0; r < 2; r++) for (let i = n - 1; i >= 0; i--) { const j = X(i + 1); if (j !== i) limit[i] = Math.min(limit[i], Math.sqrt(limit[j] ** 2 + 2 * 1.3 * Math.max(0.05, Math.hypot(x[j] - x[i], z[j] - z[i])))); }
  const locate = (d) => { // index and share for a distance along the track
    const q = loop ? ((d % total) + total) % total : Math.min(total, Math.max(0, d));
    let lo = 0, hi = s.length - 1;
    while (hi - lo > 1) { const c = (lo + hi) >> 1; if (s[c] <= q) lo = c; else hi = c; }
    return [lo, (q - s[lo]) / (s[lo + 1] - s[lo] || 1)];
  };
  return {
    x, z, length: total, loop,
    at(d) { const [i, t] = locate(d), j = X(i + 1), a = X(i); return [x[a] + (x[j] - x[a]) * t, z[a] + (z[j] - z[a]) * t]; },
    limit(d) { return limit[X(locate(d)[0])]; },
    nearest(px, pz) { let best = 0, dist = Infinity; for (let i = 0; i < n; i++) { const e = Math.hypot(x[i] - px, z[i] - pz); if (e < dist) { dist = e; best = i; } } return { d: s[best], dist }; },
  };
}

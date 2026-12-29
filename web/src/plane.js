// Drawing on the walls of hand-made buildings: at(u, v, y) turns metres along and across the building into a point.
export function wallPlanes(m, at) {
  // A wall plane: s to the right for someone who looks at the wall, q out of it.
  return (u, v, a) => {
    const nu = Math.cos(a), nv = Math.sin(a), p = (s, y, q = 0) => at(u + nu * q + nv * s, v + nv * q - nu * s, y);
    const face = (pts, q, col) => { for (let i = 1; i < pts.length - 1; i++) m.tri(p(...pts[0], q), p(...pts[i], q), p(...pts[i + 1], q), col); };
    const rect = (s0, s1, a0, a1, q, col) => m.quad(p(s0, a0, q), p(s1, a0, q), p(s1, a1, q), p(s0, a1, q), col);
    // a raised slab: a convex outline drawn forward by q1
    const slab = (pts, q0, q1, col) => {
      face(pts, q1, col);
      pts.forEach((a0, i) => { const b0 = pts[(i + 1) % pts.length]; m.quad(p(...b0, q1), p(...a0, q1), p(...a0, q0), p(...b0, q0), col); });
    };
    const bar = (s0, s1, a0, a1, q0, q1, col) => slab([[s0, a0], [s1, a0], [s1, a1], [s0, a1]], q0, q1, col);
    // the outline of an opening with a pointed arch: up the right side, over the top, down the left one
    const arch = (s, a0, spring, w, tip = 0.32, n = 7) => {
      const pts = [[s + w, a0]];
      for (let i = 0; i <= 2 * n; i++) { const t = i * Math.PI / (2 * n), k = Math.max(0, 1 - Math.abs(t - Math.PI / 2) / 0.75); pts.push([s + Math.cos(t) * w, spring + Math.sin(t) * w + k * k * w * tip]); }
      pts.push([s - w, a0]);
      return pts;
    };
    const fill = (pts, q, col) => face(pts, q, col);
    // a moulding between two outlines of the same length
    const band = (a, b, q0, q1, col) => {
      for (let i = 0; i < a.length - 1; i++) {
        m.quad(p(...a[i], q1), p(...a[i + 1], q1), p(...b[i + 1], q1), p(...b[i], q1), col);
        m.quad(p(...a[i + 1], q1), p(...a[i], q1), p(...a[i], q0), p(...a[i + 1], q0), col);
        m.quad(p(...b[i], q1), p(...b[i + 1], q1), p(...b[i + 1], q0), p(...b[i], q0), '#dcd8cf');
      }
    };
    return { p, face, rect, slab, bar, arch, fill, band };
  };
}

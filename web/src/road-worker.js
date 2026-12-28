import { roadField } from './road-field.js';

onmessage = (e) => {
  const r = roadField(...e.data);
  postMessage(r, [r.pos, r.up, r.ground, r.a, r.b, r.sq, ...r.tiles.flatMap((t) => t.slice(1))].map((v) => v.buffer));
};

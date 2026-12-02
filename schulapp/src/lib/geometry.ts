import type { Shape, Stroke } from '../db/schema';

export const distSeg = (px: number, py: number, x1: number, y1: number, x2: number, y2: number) => {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
};

export const hitStroke = (s: Stroke, x: number, y: number, r: number) => {
  const p = s.points;
  if (p.length === 1) return Math.hypot(p[0][0] - x, p[0][1] - y) < r;
  for (let i = 1; i < p.length; i++) if (distSeg(x, y, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) < r) return true;
  return false;
};

export const hitShape = (s: Shape, x: number, y: number, r: number) => {
  if (s.type === 'line' || s.type === 'arrow') return distSeg(x, y, s.x1, s.y1, s.x2, s.y2) < r;
  const l = Math.min(s.x1, s.x2), t = Math.min(s.y1, s.y2), rr = Math.max(s.x1, s.x2), b = Math.max(s.y1, s.y2);
  if (s.type === 'rect')
    return [[l, t, rr, t], [rr, t, rr, b], [rr, b, l, b], [l, b, l, t]].some(([a, b2, c, d]) => distSeg(x, y, a, b2, c, d) < r);
  const rx = (rr - l) / 2, ry = (b - t) / 2;
  if (rx < 1 || ry < 1) return false;
  const d = Math.hypot((x - (l + rr) / 2) / rx, (y - (t + b) / 2) / ry);
  return Math.abs(d - 1) * Math.min(rx, ry) < r;
};

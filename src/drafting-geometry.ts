import type { Point } from './types';

const xyPairs = [['x', 'y'], ['x1', 'y1'], ['x2', 'y2'], ['cx', 'cy'], ['dimX', 'dimY']];
const lengths = ['r', 'rx', 'ry', 'height', 'width', 'offsetDist', 'textHeight', 'arrowSize', 'landingLength', 'leaderArrowSize', 'textOffset', 'extLineOvershoot', 'extLineOffset', 'extLineExtension', 'leaderLandingLength'];
export const unitMM: Record<string, number> = { mm: 1, m: 1000, in: 25.4, ft: 304.8, unitless: 1 };
export function scaleEntityUnits(e: any, f: number) {
  for (const [x, y] of xyPairs) {
    if (typeof e[x] === 'number') e[x] *= f;
    if (typeof e[y] === 'number') e[y] *= f;
  }
  for (const key of lengths) if (typeof e[key] === 'number') e[key] *= f;
  for (const key of ['points', 'boundaryPoints']) if (Array.isArray(e[key])) e[key] = e[key].map((p: Point) => ({ ...p, x: p.x * f, y: p.y * f }));
  if (Array.isArray(e.extraBoundaries)) e.extraBoundaries = e.extraBoundaries.map((r: any) => Array.isArray(r) ? r.map((p: Point) => ({ ...p, x: p.x * f, y: p.y * f })) : r);
  if (e.type === 'hatch' && typeof e.scale === 'number') e.scale *= f;
  // Insert scales are dimensionless: block definitions are converted separately.
  return e;
}
export function scaleAnnotationStyle(style: any, f: number) {
  if (!style) return;
  for (const key of new Set(lengths)) if (typeof style[key] === 'number') style[key] *= f;
}
export function translateDrawingEntity(e: any, dx: number, dy: number) {
  for (const [x, y] of xyPairs) {
    if (typeof e[x] === 'number') e[x] += dx;
    if (typeof e[y] === 'number') e[y] += dy;
  }
  for (const key of ['points', 'boundaryPoints']) if (Array.isArray(e[key])) e[key] = e[key].map((p: Point) => ({ ...p, x: p.x + dx, y: p.y + dy }));
  if (Array.isArray(e.extraBoundaries)) e.extraBoundaries = e.extraBoundaries.map((r: any) => Array.isArray(r) ? r.map((p: Point) => ({ ...p, x: p.x + dx, y: p.y + dy })) : r);
  return e;
}

// Expand block geometry with the same uniform scale/base point/rotation used by rendering.
// Bound traversal and stop cyclic definitions without modifying the original block.
export function expandBlockGeometry(entities: any[], blocks: any, includeInsertionPoints = false): any[] {
  const result: any[] = [];
  const visit = (items: any[], m: any, seen: Set<string>, ownerLayer?: string, depth = 0) => {
    if (depth > 16) return;
    for (const raw of items) {
      if (result.length >= 20000) return;
      const layer = ['0', 'layer_0'].includes(raw.layer) ? (ownerLayer || raw.layer) : raw.layer;
      if (raw.type === 'insert') {
        if (includeInsertionPoints) result.push({ type: 'point', id: raw.id, layer, x: m.a * raw.x + m.c * raw.y + m.tx, y: m.b * raw.x + m.d * raw.y + m.ty });
        if (seen.has(raw.blockName)) continue;
        const def = blocks?.[raw.blockName];
        if (!def || !Array.isArray(def.entities)) continue;
        const s = raw.scale ?? 1, a = (raw.rotation || 0) * Math.PI / 180, c = Math.cos(a) * s, n = Math.sin(a) * s, b = def.basePoint || { x: 0, y: 0 };
        const mx=raw.mirrored?-1:1;
        const tx = raw.x - c * mx * b.x + n * b.y, ty = raw.y - n * mx * b.x - c * b.y;
        const flip=raw.mirrored?-1:1;
        const next = { a: (m.a * c + m.c * n)*flip, b: (m.b * c + m.d * n)*flip, c: -m.a * n + m.c * c, d: -m.b * n + m.d * c, tx: m.a * tx + m.c * ty + m.tx, ty: m.b * tx + m.d * ty + m.ty };
        visit(def.entities, next, new Set([...seen, raw.blockName]), layer, depth + 1);
        continue;
      }
      if (depth === 0) {
        result.push(raw);
        continue;
      }
      const reflected=m.a*m.d-m.b*m.c<0;
      const e = { ...raw, layer }, map = (p: Point) => ({ ...p,x: m.a * p.x + m.c * p.y + m.tx, y: m.b * p.x + m.d * p.y + m.ty, ...(p.bulge?{bulge:p.bulge*(reflected?-1:1)}:{}) });
      const scale = Math.hypot(m.a, m.b), angle = Math.atan2(m.b, m.a);
      if (e.type === 'rectangle') {
        e.type = 'polyline';
        e.closed = true;
        e.points = [{ x: raw.x, y: raw.y }, { x: raw.x + raw.width, y: raw.y }, { x: raw.x + raw.width, y: raw.y + raw.height }, { x: raw.x, y: raw.y + raw.height }].map(map);
      } else {
        for (const [x, y] of xyPairs) if (typeof raw[x] === 'number' && typeof raw[y] === 'number') {
          const p = map({ x: raw[x], y: raw[y] });
          e[x] = p.x;
          e[y] = p.y;
        }
        for (const key of ['points', 'boundaryPoints']) if (Array.isArray(raw[key])) e[key] = raw[key].map(map);
        if (Array.isArray(raw.extraBoundaries)) e.extraBoundaries = raw.extraBoundaries.map((loop: any[]) => loop.map(map));
        for (const key of ['r', 'rx', 'ry', 'height', 'textHeight']) if (typeof raw[key] === 'number') e[key] = raw[key] * scale;
        if (e.type === 'arc') {
          const direction=(a:number)=>Math.atan2(m.b*Math.cos(a)+m.d*Math.sin(a),m.a*Math.cos(a)+m.c*Math.sin(a));
          e.startAngle=direction(raw.startAngle);e.endAngle=direction(raw.endAngle);if(reflected)e.ccw=raw.ccw===false;
        }
        if (e.type === 'ellipse') { const a=raw.rotation||0;e.rotation=Math.atan2(m.b*Math.cos(a)+m.d*Math.sin(a),m.a*Math.cos(a)+m.c*Math.sin(a)); }
        if (e.type === 'text') { const a=(raw.rotation||0)*Math.PI/180;e.rotation=Math.atan2(m.b*Math.cos(a)+m.d*Math.sin(a),m.a*Math.cos(a)+m.c*Math.sin(a))*180/Math.PI;e.mirrored=!!raw.mirrored!==reflected; }
      }
      result.push(e);
    }
  };
  visit(entities, { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }, new Set());
  return result;
}

export function offsetOpenPolyline(points: Point[], distance: number, side: Point): Point[] | null {
  const pts = points.filter((p, i) => i === 0 || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 1e-12);
  if (pts.length < 2) return null;
  let nearest = Infinity, sign = 1;
  for (let i = 1;i < pts.length;i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy), t = Math.max(0, Math.min(1, ((side.x - a.x) * dx + (side.y - a.y) * dy) / (l * l)));
    const d = Math.hypot(side.x - a.x - t * dx, side.y - a.y - t * dy);
    if (d < nearest) {
      nearest = d;
      sign = ((side.x - a.x) * (-dy) + (side.y - a.y) * dx) >= 0 ? 1 : -1;
    }
  }
  const segments = pts.slice(1).map((b, i) => {
    const a = pts[i], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy), ox = -dy / l * distance * sign, oy = dx / l * distance * sign;
    return { a: { x: a.x + ox, y: a.y + oy }, b: { x: b.x + ox, y: b.y + oy } };
  });
  const out: Point[] = [segments[0].a];
  for (let i = 1;i < segments.length;i++) {
    const u = segments[i - 1], v = segments[i], dx = u.b.x - u.a.x, dy = u.b.y - u.a.y, ex = v.b.x - v.a.x, ey = v.b.y - v.a.y, den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) {
      out.push(u.b);
      continue;
    }
    const t = ((v.a.x - u.a.x) * ey - (v.a.y - u.a.y) * ex) / den, p = { x: u.a.x + t * dx, y: u.a.y + t * dy };
    if (Math.hypot(p.x - pts[i].x, p.y - pts[i].y) > distance * 8) {
      out.push(u.b, v.a);
    } else out.push(p);
  }
  out.push(segments[segments.length - 1].b);
  return out;
}

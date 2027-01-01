import type { Point } from './types';
export type Vertex = Point & { bulge?: number };
const tau = 2 * Math.PI;
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export function bulgeArc(a: Vertex, b: Vertex) {
  const bulge = a.bulge || 0, chord = distance(a, b);
  if (Math.abs(bulge) < 1e-12 || chord < 1e-12) return null;
  const off = chord * (1 - bulge * bulge) / (4 * bulge), cx = (a.x + b.x) / 2 - (b.y - a.y) / chord * off, cy = (a.y + b.y) / 2 + (b.x - a.x) / chord * off;
  const startAngle = Math.atan2(a.y - cy, a.x - cx), sweep = 4 * Math.atan(bulge);
  return { cx, cy, r: chord * (1 + bulge * bulge) / (4 * Math.abs(bulge)), startAngle, endAngle: startAngle + sweep, sweep, ccw: sweep > 0 };
}
export function pathVertices(e: any): Vertex[] {
  if (e.type === 'rectangle') return [{ x: e.x, y: e.y }, { x: e.x + e.width, y: e.y }, { x: e.x + e.width, y: e.y + e.height }, { x: e.x, y: e.y + e.height }];
  return e.points || [];
}
export function pathEdges(e: any) {
  const pts = pathVertices(e), closed = e.type === 'rectangle' || e.closed, count = closed ? pts.length : pts.length - 1;
  return Array.from({ length: Math.max(0, count) }, (_, index) => {
    const a = pts[index], b = pts[(index + 1) % pts.length];
    return { index, a, b, arc: bulgeArc(a, b) };
  });
}
export function arcContains(arc: any, angle: number) {
  const delta = arc.sweep > 0 ? ((angle - arc.startAngle) % tau + tau) % tau : ((arc.startAngle - angle) % tau + tau) % tau;
  return delta <= Math.abs(arc.sweep) + 1e-9;
}
export function nearestOnEdge(edge: any, p: Point): Point {
  if (edge.arc) {
    const a = edge.arc, angle = Math.atan2(p.y - a.cy, p.x - a.cx);
    if (arcContains(a, angle)) return { x: a.cx + a.r * Math.cos(angle), y: a.cy + a.r * Math.sin(angle) };
    return distance(p, edge.a) < distance(p, edge.b) ? edge.a : edge.b;
  }
  const dx = edge.b.x - edge.a.x, dy = edge.b.y - edge.a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - edge.a.x) * dx + (p.y - edge.a.y) * dy) / l)) : 0;
  return { x: edge.a.x + dx * t, y: edge.a.y + dy * t };
}
export function nearestPathEdge(e: any, p: Point) {
  return pathEdges(e).reduce((best, edge) => !best || distance(p, nearestOnEdge(edge, p)) < distance(p, nearestOnEdge(best, p)) ? edge : best, null as any);
}
export function pathSamples(e: any) {
  const result: Vertex[] = [];
  for (const edge of pathEdges(e)) {
    if (!result.length) result.push({ ...edge.a, bulge: 0 });
    if (edge.arc) {
      const a = edge.arc, n = Math.max(2, Math.ceil(Math.abs(a.sweep) / (Math.PI / 64)));
      for (let i = 1;i <= n;i++) {
        const t = a.startAngle + a.sweep * i / n;
        result.push({ x: a.cx + a.r * Math.cos(t), y: a.cy + a.r * Math.sin(t) });
      }
    } else result.push({ ...edge.b, bulge: 0 });
  }
  if ((e.closed || e.type === 'rectangle') && result.length > 1 && distance(result[0], result[result.length - 1]) < 1e-8) result.pop();
  return result;
}
export function filletLineGeometry(e1: any, p1: Point, e2: any, p2: Point, r: number) {
  if (!Number.isFinite(r) || r < 0) return null;
  const a = { x: e1.x1, y: e1.y1 }, b = { x: e1.x2, y: e1.y2 }, c = { x: e2.x1, y: e2.y1 }, d = { x: e2.x2, y: e2.y2 };
  const dx = b.x - a.x, dy = b.y - a.y, ex = d.x - c.x, ey = d.y - c.y, den = dx * ey - dy * ex, l1 = distance(a, b), l2 = distance(c, d), eps = Math.max(l1, l2, 1) * 1e-10;
  if (l1 < eps || l2 < eps || Math.abs(den) < l1 * l2 * 1e-10 || r > Math.min(l1, l2) + eps) return null;
  const t = ((c.x - a.x) * ey - (c.y - a.y) * ex) / den, corner = { x: a.x + t * dx, y: a.y + t * dy };
  const keep = (u: Point, v: Point, p: Point) => {
    if (distance(u, corner) < eps) return { p: v, index: 1 };
    if (distance(v, corner) < eps) return { p: u, index: 0 };
    const sx = p.x - corner.x, sy = p.y - corner.y, du = (u.x - corner.x) * sx + (u.y - corner.y) * sy, dv = (v.x - corner.x) * sx + (v.y - corner.y) * sy;
    return du > dv ? { p: u, index: 0 } : { p: v, index: 1 };
  };
  const k1 = keep(a, b, p1), k2 = keep(c, d, p2), s1 = distance(k1.p, corner), s2 = distance(k2.p, corner);
  if (s1 < eps || s2 < eps) return null;
  const u = { x: (k1.p.x - corner.x) / s1, y: (k1.p.y - corner.y) / s1 }, v = { x: (k2.p.x - corner.x) / s2, y: (k2.p.y - corner.y) / s2 }, angle = Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y)));
  if (angle < 1e-8 || Math.PI - angle < 1e-8) return null;
  const tangent = r / Math.tan(angle / 2);
  if (r > 0 && (tangent >= s1 - eps || tangent >= s2 - eps)) return null;
  const t1 = { x: corner.x + u.x * tangent, y: corner.y + u.y * tangent }, t2 = { x: corner.x + v.x * tangent, y: corner.y + v.y * tangent };
  const onSegment = (p: Point, x: Point, y: Point) => Math.abs(distance(x, p) + distance(p, y) - distance(x, y)) < eps * 10;
  if (r > 0 && (!onSegment(t1, a, b) || !onSegment(t2, c, d))) return null;
  const trim = (e: any, k: any, p: Point) => ({ ...e, ...(k.index === 0 ? { x2: p.x, y2: p.y } : { x1: p.x, y1: p.y }) });
  let arc: any = null;
  if (r > 0) {
    const bx = u.x + v.x, by = u.y + v.y, bl = Math.hypot(bx, by), offset = r / Math.sin(angle / 2), cx = corner.x + bx / bl * offset, cy = corner.y + by / bl * offset, sa = Math.atan2(t1.y - cy, t1.x - cx), ea = Math.atan2(t2.y - cy, t2.x - cx);
    let sweep = ((ea - sa) % tau + tau) % tau;
    if (sweep > Math.PI) sweep -= tau;
    arc = { cx, cy, r, startAngle: sa, endAngle: sa + sweep, ccw: sweep > 0, sweep };
  }
  return { lines: [trim(e1, k1, t1), trim(e2, k2, t2)], t1, t2, arc, corner };
}
export function filletPathCorner(e: any, index1: number, index2: number, r: number) {
  const edges = pathEdges(e), pts = pathVertices(e);
  let i = index1, j = index2;
  if ((i + 1) % edges.length !== j) {
    if ((j + 1) % edges.length !== i) return null;
    [i, j] = [j, i];
  }
  if (!e.closed && e.type !== 'rectangle' && j === 0) return null;
  const one = edges[i], two = edges[j];
  if (one.arc || two.arc || distance(one.b, two.a) > 1e-8) return null;
  const line = (edge: any) => ({ x1: edge.a.x, y1: edge.a.y, x2: edge.b.x, y2: edge.b.y });
  const result = filletLineGeometry(line(one), one.a, line(two), two.b, r);
  if (!result || !result.arc) return null;
  const incoming = { ...result.t1, bulge: Math.tan(result.arc.sweep / 4) }, outgoing = { ...result.t2, bulge: pts[j].bulge || 0 };
  const points = j === 0 ? [outgoing, ...pts.slice(1).map(p => ({ ...p })), incoming] : [...pts.slice(0, j).map(p => ({ ...p })), incoming, outgoing, ...pts.slice(j + 1).map(p => ({ ...p }))];
  return { ...e, type: 'polyline', closed: e.type === 'rectangle' || e.closed, points };
}
export function reverseVertices(points: Vertex[], closed = false) {
  return [...points].reverse().map((p, i, a) => ({ ...p, bulge: i < a.length - 1 ? -(points[points.length - 2 - i].bulge || 0) : (closed ? -(points[points.length - 1].bulge || 0) : 0) }));
}
export function joinPaths(entities: any[], allowRectangle = false) {
  entities = entities.map(e => {
    if (e.type !== 'arc') return e;
    const sweep = signedSweep(e);
    if (!(e.r>0) || Math.abs(sweep)<1e-10 || Math.abs(sweep)>=tau-1e-10) return e;
    const at = (a:number) => ({x:e.cx+e.r*Math.cos(a),y:e.cy+e.r*Math.sin(a)});
    return {type:'polyline',closed:false,points:[
      {...at(e.startAngle),bulge:Math.tan(sweep/4)},at(e.endAngle)
    ]};
  });
  if (entities.length < 2 || entities.some(e => !['line', 'polyline', ...(allowRectangle ? ['rectangle'] : [])].includes(e.type))) return null;
  // A closed boundary has no free endpoint. Never cut it open or discard its closing edge.
  if (!allowRectangle && entities.some(e => e.type === 'rectangle' || e.closed)) return null;
  const endpoints = entities.flatMap(e => e.type === 'line' ? [{ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 }] : (e.type === 'polyline' && !e.closed ? [e.points[0], e.points[e.points.length - 1]] : []));
  const paths = entities.map(e => {
    if (e.type === 'line') return [{ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 }] as Vertex[];
    const pts = pathVertices(e).map(p => ({ ...p }));
    if (e.type === 'rectangle' || e.closed) {
      const index = pts.findIndex(p => endpoints.some(q => distance(p, q) < 1e-7));
      if (index < 0) return [];
      const rotated = [...pts.slice(index), ...pts.slice(0, index)];
      return [...rotated, { ...rotated[0], bulge: 0 }];
    }
    return pts;
  });
  if (paths.some(p => p.length < 2)) return null;
  const tol = 1e-7;
  const ends = paths.flatMap((p, i) => [{ point: p[0], i }, { point: p[p.length - 1], i }]);
  if (ends.some(e => new Set(ends.filter(o => o.i !== e.i && distance(e.point, o.point) < tol).map(o => o.i)).size > 1)) return null;
  // branching selection
  let points = paths.shift()!;
  while (paths.length) {
    let found = false;
    for (let i = 0;i < paths.length;i++) {
      let p = paths[i];
      const start = points[0], end = points[points.length - 1];
      if (distance(end, p[0]) < tol) {
        points[points.length - 1].bulge = p[0].bulge || 0;
        points.push(...p.slice(1));
      }
      else if (distance(end, p[p.length - 1]) < tol) {
        p = reverseVertices(p);
        points[points.length - 1].bulge = p[0].bulge || 0;
        points.push(...p.slice(1));
      }
      else if (distance(start, p[p.length - 1]) < tol) points = [...p.slice(0, -1), ...points];
      else if (distance(start, p[0]) < tol) {
        p = reverseVertices(p);
        points = [...p.slice(0, -1), ...points];
      } else continue;
      paths.splice(i, 1);
      found = true;
      break;
    }
    if (!found) return null;
  }
  const closed = distance(points[0], points[points.length - 1]) < tol;
  if (closed) points.pop();
  return { points, closed };
}
export function filletWholePath(e: any, r: number) {
  const points = pathVertices(e), closed = e.type === 'rectangle' || e.closed;
  if (!(r > 0) || points.length < 3 || pathEdges(e).some(edge => edge.arc)) return null;
  const corners = points.map((b, i) => {
    if (!closed && (i === 0 || i === points.length - 1)) return null;
    const a = points[(i - 1 + points.length) % points.length], c = points[(i + 1) % points.length];
    return filletLineGeometry({ x1: a.x, y1: a.y, x2: b.x, y2: b.y }, a, { x1: b.x, y1: b.y, x2: c.x, y2: c.y }, c, r);
  });
  if (corners.some((c, i) => (closed || (i > 0 && i < points.length - 1)) && !c)) return null;
  for (let i = 0;i < (closed ? points.length : points.length - 1);i++) {
    const j = (i + 1) % points.length, a = corners[i]?.t2 || points[i], b = corners[j]?.t1 || points[j], dx = points[j].x - points[i].x, dy = points[j].y - points[i].y;
    if ((b.x - a.x) * dx + (b.y - a.y) * dy <= 1e-12) return null;
  }
  const result: Vertex[] = [];
  for (let i = 0;i < points.length;i++) {
    const c = corners[i];
    if (c) result.push({ ...c.t1, bulge: Math.tan(c.arc.sweep / 4) }, { ...c.t2, bulge: 0 }); else result.push({ ...points[i] });
  }
  return { ...e, type: 'polyline', closed, points: result };
}
export function pathMetrics(e: any) {
  let area = 0, length = 0;
  for (const edge of pathEdges(e)) {
    area += (edge.a.x * edge.b.y - edge.b.x * edge.a.y) / 2;
    if (edge.arc) {
      area += edge.arc.r * edge.arc.r * (edge.arc.sweep - Math.sin(edge.arc.sweep)) / 2;
      length += edge.arc.r * Math.abs(edge.arc.sweep);
    } else length += distance(edge.a, edge.b);
  }
  return { area: Math.abs(area), length };
}

// Endpoint angles can straddle zero or be normalized by a block transform.
export function signedSweep(arc: {startAngle:number; endAngle:number; ccw?:boolean}) {
  const sign = arc.ccw === false ? -1 : 1;
  const raw = sign * (arc.endAngle - arc.startAngle);
  return sign * (Math.abs(raw) >= tau - 1e-10 ? tau : ((raw % tau) + tau) % tau);
}
export function arcMidAngle(arc: Parameters<typeof signedSweep>[0]) {
  return arc.startAngle + signedSweep(arc) / 2;
}
export function pointAlongEdge(edge:ReturnType<typeof pathEdges>[number],t:number):Point {
  const {a,b,arc}=edge;
  if (!arc) return {x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y)};
  const angle=arc.startAngle+arc.sweep*t;
  return {x:arc.cx+arc.r*Math.cos(angle),y:arc.cy+arc.r*Math.sin(angle)};
}
export function edgeMidpoint(edge: ReturnType<typeof pathEdges>[number]) {
  return pointAlongEdge(edge,0.5);
}

// Parallel curves for tangent fillets. Keep the arc centers and signed bulges.
// Sharp line-line corners use a miter. Reject topology changes before committing.
export function offsetFilletedPath(e: {points:Vertex[]; closed?:boolean}, amount:number, side:Point): Vertex[] | null {
  const edges = pathEdges(e);
  if (!edges.length || !(amount>0) || !Number.isFinite(amount)) return null;
  const eps = 1e-9;
  const normal = (edge:typeof edges[number], p:Point) => {
    const {a,b,arc} = edge;
    if (arc) {
      const k = -Math.sign(arc.sweep)/arc.r;
      return {x:(p.x-arc.cx)*k, y:(p.y-arc.cy)*k};
    }
    const len = distance(a,b);
    return {x:(a.y-b.y)/len, y:(b.x-a.x)/len};
  };
  let nearest = Infinity, projection = 0;
  for (const edge of edges) {
    if (distance(edge.a,edge.b)<=eps) return null;
    const p = nearestOnEdge(edge,side), d = distance(p,side), n = normal(edge,p);
    const dot = n.x*(side.x-p.x)+n.y*(side.y-p.y);
    if (d<nearest-eps || (Math.abs(d-nearest)<=eps && Math.abs(dot)>Math.abs(projection))) {
      nearest=d; projection=dot;
    }
  }
  if (Math.abs(projection)<eps) return null;
  const offset = Math.sign(projection)*amount;
  const points: Vertex[] = [];
  let totalTurn = 0;
  for (let i=0; i<e.points.length; i++) {
    const p = e.points[i], prev = edges[i-1] ?? (e.closed ? edges.at(-1) : undefined), next = edges[i];
    const u = normal(prev ?? next,p), v = normal(next ?? prev,p);
    const dot = u.x*v.x+u.y*v.y, cross = u.x*v.y-u.y*v.x;
    if (dot < -0.96875) return null;
    if ((prev?.arc || next?.arc) && Math.abs(cross)>eps) return null;
    if (next?.arc && next.arc.r - Math.sign(next.arc.sweep)*offset <= eps) return null;
    totalTurn += Math.abs(Math.atan2(cross,dot)) + Math.abs(next?.arc?.sweep ?? 0);
    const k = offset/(1+dot);
    points.push({...p, x:p.x+k*(u.x+v.x), y:p.y+k*(u.y+v.y)});
  }
  if (e.closed && Math.abs(totalTurn-tau)>1e-7) return null;
  for (const {a,b,index} of edges) {
    const p = points[index], q = points[(index+1)%points.length];
    if (!((q.x-p.x)*(b.x-a.x)+(q.y-p.y)*(b.y-a.y)>eps*distance(a,b))) return null;
  }
  return points;
}

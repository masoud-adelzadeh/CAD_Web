// --- 2D Geometry & Math Engine ---
import { Point, BBox } from './types';
import { cad } from './state';
import Flatten from 'flatten-js';
import * as Clipper2 from 'clipper2-js';

export function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

export function distSq(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1, dy = y2 - y1;
  return dx * dx + dy * dy;
}

export function pointToSegmentDistance(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const l2 = distSq(x1, y1, x2, y2);
  if (l2 === 0) return dist(px, py, x1, y1);
  let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
  t = Math.max(0, Math.min(1, t));
  return dist(px, py, x1 + t * (x2 - x1), y1 + t * (y2 - y1));
}

export function projectPointOntoSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): Point {
  const l2 = distSq(x1, y1, x2, y2);
  if (l2 === 0) return { x: x1, y: y1 };
  let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
  t = Math.max(0, Math.min(1, t));
  return { x: x1 + t * (x2 - x1), y: y1 + t * (y2 - y1) };
}

export function lineLineIntersection(x1: number, y1: number, x2: number, y2: number,
                                     x3: number, y3: number, x4: number, y4: number): Point | null {
  const denom = (y4 - y3) * (x2 - x1) - (x4 - x3) * (y2 - y1);
  if (Math.abs(denom) < 1e-9) return null;
  const ua = ((x4 - x3) * (y1 - y3) - (y4 - y3) * (x1 - x3)) / denom;
  const ub = ((x2 - x1) * (y1 - y3) - (y2 - y1) * (x1 - x3)) / denom;
  if (ua >= 0 && ua <= 1 && ub >= 0 && ub <= 1) {
    return {
      x: x1 + ua * (x2 - x1),
      y: y1 + ua * (y2 - y1)
    };
  }
  return null;
}

export function lineLineIntersectionEx(x1: number, y1: number, x2: number, y2: number,
                                       x3: number, y3: number, x4: number, y4: number): { x: number; y: number; ua: number; ub: number } | null {
  const denom = (y4 - y3) * (x2 - x1) - (x4 - x3) * (y2 - y1);
  if (Math.abs(denom) < 1e-10) return null;
  const ua = ((x4 - x3) * (y1 - y3) - (y4 - y3) * (x1 - x3)) / denom;
  const ub = ((x2 - x1) * (y1 - y3) - (y2 - y1) * (x1 - x3)) / denom;
  return {
    x: x1 + ua * (x2 - x1),
    y: y1 + ua * (y2 - y1),
    ua,
    ub
  };
}

export function infiniteLineIntersection(x1: number, y1: number, x2: number, y2: number,
                                         x3: number, y3: number, x4: number, y4: number): Point | null {
  const denom = (y4 - y3) * (x2 - x1) - (x4 - x3) * (y2 - y1);
  if (Math.abs(denom) < 1e-10) return null;
  const ua = ((x4 - x3) * (y1 - y3) - (y4 - y3) * (x1 - x3)) / denom;
  return {
    x: x1 + ua * (x2 - x1),
    y: y1 + ua * (y2 - y1)
  };
}

export function mirrorPoint(p: Point, p1: Point, p2: Point): Point {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const d2 = dx * dx + dy * dy;
  if (d2 === 0) return { x: p.x, y: p.y };
  const a = (dx * dx - dy * dy) / d2;
  const b = (2 * dx * dy) / d2;
  const x = a * (p.x - p1.x) + b * (p.y - p1.y) + p1.x;
  const y = b * (p.x - p1.x) - a * (p.y - p1.y) + p1.y;
  return { x, y };
}

export function normalizeAngle(a: number): number {
  let res = a % (Math.PI * 2);
  if (res < 0) res += Math.PI * 2;
  return res;
}

export function solve3PointArc(p1: Point, p2: Point, p3: Point): { cx: number; cy: number; r: number; startAngle: number; endAngle: number; ccw: boolean } | null {
  const D = 2 * (p1.x * (p2.y - p3.y) + p2.x * (p3.y - p1.y) + p3.x * (p1.y - p2.y));
  if (Math.abs(D) < 1e-7) return null;

  const p1Sq = p1.x * p1.x + p1.y * p1.y;
  const p2Sq = p2.x * p2.x + p2.y * p2.y;
  const p3Sq = p3.x * p3.x + p3.y * p3.y;

  const cx = (p1Sq * (p2.y - p3.y) + p2Sq * (p3.y - p1.y) + p3Sq * (p1.y - p2.y)) / D;
  const cy = (p1Sq * (p3.x - p2.x) + p2Sq * (p1.x - p3.x) + p3Sq * (p2.x - p1.x)) / D;
  const r = Math.hypot(p1.x - cx, p1.y - cy);

  const a1 = Math.atan2(p1.y - cy, p1.x - cx);
  const a2 = Math.atan2(p2.y - cy, p2.x - cx);
  const a3 = Math.atan2(p3.y - cy, p3.x - cx);

  const norm1 = normalizeAngle(a1);
  const norm2 = normalizeAngle(a2);
  const norm3 = normalizeAngle(a3);

  let isCCW = true;
  if (norm1 < norm3) {
    isCCW = (norm2 > norm1 && norm2 < norm3);
  } else {
    isCCW = (norm2 > norm1 || norm2 < norm3);
  }

  return { cx, cy, r, startAngle: a1, endAngle: a3, ccw: isCCW };
}

let worldToScreenOverride: ((wx: number, wy: number) => Point) | null = null;
export function setWorldToScreenOverride(fn: ((wx: number, wy: number) => Point) | null): void {
  worldToScreenOverride = fn;
}

export function worldToScreen(wx: number, wy: number): Point {
  if (worldToScreenOverride) return worldToScreenOverride(wx, wy);
  const canvas = cad.canvas || { width: 1200, height: 800 };
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  const vx = isFinite(cad.viewport.x) ? cad.viewport.x : 0;
  const vy = isFinite(cad.viewport.y) ? cad.viewport.y : 0;
  const vz = (isFinite(cad.viewport.zoom) && cad.viewport.zoom > 0) ? cad.viewport.zoom : 1;
  return {
    x: cx + (wx - vx) * vz,
    y: cy - (wy - vy) * vz
  };
}

export function screenToWorld(sx: number, sy: number): Point {
  const canvas = cad.canvas || { width: 1200, height: 800 };
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  const vx = isFinite(cad.viewport.x) ? cad.viewport.x : 0;
  const vy = isFinite(cad.viewport.y) ? cad.viewport.y : 0;
  const vz = (isFinite(cad.viewport.zoom) && cad.viewport.zoom > 0) ? cad.viewport.zoom : 1;
  return {
    x: vx + (sx - cx) / vz,
    y: vy - (sy - cy) / vz
  };
}

export function ortho(baseX: number, baseY: number): { x: number; y: number; dist: number; angle: number } {
  const cur = cad.mouse;
  const dx = cur.worldX - baseX;
  const dy = cur.worldY - baseY;
  if (Math.abs(dx) > Math.abs(dy)) {
    return { x: cur.worldX, y: baseY, dist: Math.abs(dx), angle: dx >= 0 ? 0 : 180 };
  } else {
    return { x: baseX, y: cur.worldY, dist: Math.abs(dy), angle: dy >= 0 ? 90 : 270 };
  }
}

export function applyGridSnap(pos: Point): Point {
  const sz = cad.settings.minorGridSize || 10;
  return {
    x: Math.round(pos.x / sz) * sz,
    y: Math.round(pos.y / sz) * sz
  };
}

export function pointInPolygon(px: number, py: number, polygon: Point[]): boolean {
  if (!polygon || polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x, yi = polygon[i].y;
    const xj = polygon[j].x, yj = polygon[j].y;
    const intersect = ((yi > py) !== (yj > py)) &&
                      (px < (xj - xi) * (py - yi) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export function polygonArea(pts: Point[]): number {
  if (!pts || pts.length < 3) return 0;
  let area = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    area += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y);
  }
  return Math.abs(area / 2);
}

export function polygonPerimeter(pts: Point[]): number {
  if (!pts || pts.length < 2) return 0;
  let perim = 0;
  for (let i = 0; i < pts.length; i++) {
    const next = pts[(i + 1) % pts.length];
    perim += dist(pts[i].x, pts[i].y, next.x, next.y);
  }
  return perim;
}

export function lineCircleIntersections(x1: number, y1: number, x2: number, y2: number,
                                        cx: number, cy: number, r: number): Point[] {
  const dx = x2 - x1, dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return [];
  const fx = x1 - cx, fy = y1 - cy;
  const a = lenSq;
  const b = 2 * (fx * dx + fy * dy);
  const c = (fx * fx + fy * fy) - r * r;
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return [];
  const pts: Point[] = [];
  const discRoot = Math.sqrt(discriminant);
  const t1 = (-b - discRoot) / (2 * a);
  const t2 = (-b + discRoot) / (2 * a);
  if (t1 >= 0 && t1 <= 1) pts.push({ x: x1 + t1 * dx, y: y1 + t1 * dy });
  if (t2 >= 0 && t2 <= 1 && Math.abs(t2 - t1) > 1e-4) pts.push({ x: x1 + t2 * dx, y: y1 + t2 * dy });
  return pts;
}

export function circleCircleIntersections(c1x: number, c1y: number, r1: number,
                                          c2x: number, cy2: number, r2: number): Point[] {
  const d = dist(c1x, c1y, c2x, cy2);
  if (d > r1 + r2 || d < Math.abs(r1 - r2) || d === 0) return [];
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const x2 = c1x + a * (c2x - c1x) / d;
  const y2 = c1y + a * (cy2 - c1y) / d;
  if (h === 0) return [{ x: x2, y: y2 }];
  return [
    { x: x2 + h * (cy2 - c1y) / d, y: y2 - h * (c2x - c1x) / d },
    { x: x2 - h * (cy2 - c1y) / d, y: y2 + h * (c2x - c1x) / d }
  ];
}

export function circleTangentsFromPoint(px: number, py: number, cx: number, cy: number, r: number): Point[] {
  const d = dist(px, py, cx, cy);
  if (d <= r) return [];
  const alpha = Math.atan2(py - cy, px - cx);
  const beta = Math.acos(r / d);
  return [
    { x: cx + r * Math.cos(alpha + beta), y: cy + r * Math.sin(alpha + beta) },
    { x: cx + r * Math.cos(alpha - beta), y: cy + r * Math.sin(alpha - beta) }
  ];
}

export function pointInBox(px: number, py: number, x1: number, y1: number, x2: number, y2: number): boolean {
  return px >= Math.min(x1, x2) && px <= Math.max(x1, x2) &&
         py >= Math.min(y1, y2) && py <= Math.max(y1, y2);
}

export function makeTransform(kind: string, base: Point, param?: any, p2?: any): (p: Point) => Point {
  if (kind === 'translate') return (p: Point) => ({ x: p.x + param.x, y: p.y + param.y });
  if (kind === 'rotate') {
    const c = Math.cos(param), s = Math.sin(param);
    return (p: Point) => ({
      x: base.x + (p.x - base.x) * c - (p.y - base.y) * s,
      y: base.y + (p.x - base.x) * s + (p.y - base.y) * c
    });
  }
  if (kind === 'scale') return (p: Point) => ({ x: base.x + (p.x - base.x) * param, y: base.y + (p.y - base.y) * param });
  if (kind === 'mirror') return (p: Point) => mirrorPoint(p, base, p2);
  return (p: Point) => p;
}

// --- Flatten-JS Integration ---
export function flattenIntersectSegments(p1: Point, p2: Point, p3: Point, p4: Point): Point[] {
  const { point, segment } = Flatten;
  const s1 = segment(point(p1.x, p1.y), point(p2.x, p2.y));
  const s2 = segment(point(p3.x, p3.y), point(p4.x, p4.y));
  const ips = s1.intersect(s2);
  return ips.map((ip: any) => ({ x: ip.x, y: ip.y }));
}

export function flattenDistancePointToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const { point, segment } = Flatten;
  const pt = point(px, py);
  const seg = segment(point(x1, y1), point(x2, y2));
  const [d] = pt.distanceTo(seg);
  return d;
}

// --- Clipper2 Integration ---
export function clipperPolygonOffset(points: Point[], offsetDist: number, closed: boolean = true): Point[][] {
  const maxCoord=Math.max(1,...points.flatMap(p=>[Math.abs(p.x),Math.abs(p.y)]),Math.abs(offsetDist));
  const scale = Math.min(1e8,1e13/maxCoord);
  const path = new Clipper2.Path64();
  points.forEach(p => path.push(new Clipper2.Point64(Math.round(p.x * scale), Math.round(p.y * scale))));
  const paths = new Clipper2.Paths64();
  paths.push(path);
  const endType = closed ? Clipper2.EndType.Polygon : Clipper2.EndType.Square;
  // clipper2-js 1.2.4 translates the C# ref-index literally: offsetPolygon
  // passes the last vertex for every join. Supply the actual previous vertex
  // on this instance, retaining Clipper's winding, cleanup and split handling.
  const offsetter:any = new Clipper2.ClipperOffset();
  const originalPoint = offsetter.offsetPoint;
  if(closed)offsetter.offsetPoint=function(group:any,path:any,j:number,k:number){return originalPoint.call(this,group,path,j,(j+path.length-1)%path.length);};
  offsetter.addPaths(paths,Clipper2.JoinType.Miter,endType);
  const inflated=new Clipper2.Paths64();
  offsetter.execute(offsetDist*scale,inflated);
  const result: Point[][] = [];
  for (let i = 0; i < inflated.length; i++) {
    const poly: Point[] = [];
    const p64 = inflated[i];
    for (let j = 0; j < p64.length; j++) {
      poly.push({ x: Number(p64[j].x) / scale, y: Number(p64[j].y) / scale });
    }
    result.push(poly);
  }
  return result;
}

export function clipperPolygonClip(subjPts: Point[], clipPts: Point[], clipType: 'intersection' | 'union' | 'difference' = 'intersection'): Point[][] {
  const scale = 1000.0;
  const subj = new Clipper2.Path64();
  subjPts.forEach(p => subj.push(new Clipper2.Point64(Math.round(p.x * scale), Math.round(p.y * scale))));
  const clip = new Clipper2.Path64();
  clipPts.forEach(p => clip.push(new Clipper2.Point64(Math.round(p.x * scale), Math.round(p.y * scale))));

  const subjPaths = new Clipper2.Paths64();
  subjPaths.push(subj);
  const clipPaths = new Clipper2.Paths64();
  clipPaths.push(clip);

  let ct = Clipper2.ClipType.Intersection;
  if (clipType === 'union') ct = Clipper2.ClipType.Union;
  else if (clipType === 'difference') ct = Clipper2.ClipType.Difference;

  const sol = Clipper2.Clipper.BooleanOp(ct, subjPaths, clipPaths, Clipper2.FillRule.NonZero);
  const result: Point[][] = [];
  for (let i = 0; i < sol.length; i++) {
    const poly: Point[] = [];
    const p64 = sol[i];
    for (let j = 0; j < p64.length; j++) {
      poly.push({ x: Number(p64[j].x) / scale, y: Number(p64[j].y) / scale });
    }
    result.push(poly);
  }
  return result;
}

export function entityToFlattenShapes(e: any): any[] {
  if (!e) return [];
  if (e.type === 'line') {
    return [new Flatten.Segment(new Flatten.Point(e.x1, e.y1), new Flatten.Point(e.x2, e.y2))];
  } else if (e.type === 'circle') {
    return [new Flatten.Circle(new Flatten.Point(e.cx, e.cy), e.r)];
  } else if (e.type === 'arc') {
    return [new Flatten.Arc(new Flatten.Point(e.cx, e.cy), e.r, e.startAngle, e.endAngle, e.ccw !== false)];
  } else if (e.type === 'rectangle') {
    const p1 = new Flatten.Point(e.x, e.y);
    const p2 = new Flatten.Point(e.x + e.width, e.y);
    const p3 = new Flatten.Point(e.x + e.width, e.y + e.height);
    const p4 = new Flatten.Point(e.x, e.y + e.height);
    return [
      new Flatten.Segment(p1, p2),
      new Flatten.Segment(p2, p3),
      new Flatten.Segment(p3, p4),
      new Flatten.Segment(p4, p1)
    ];
  } else if (e.type === 'polyline' && e.points && e.points.length > 1) {
    const segs: any[] = [];
    for (let i = 0; i < e.points.length - 1; i++) {
      segs.push(new Flatten.Segment(
        new Flatten.Point(e.points[i].x, e.points[i].y),
        new Flatten.Point(e.points[i + 1].x, e.points[i + 1].y)
      ));
    }
    if (e.closed) {
      const last = e.points[e.points.length - 1];
      const first = e.points[0];
      segs.push(new Flatten.Segment(new Flatten.Point(last.x, last.y), new Flatten.Point(first.x, first.y)));
    }
    return segs;
  }
  return [];
}

export function findEntityIntersections(e1: any, e2: any): Point[] {
  const s1List = entityToFlattenShapes(e1);
  const s2List = entityToFlattenShapes(e2);
  const results: Point[] = [];
  s1List.forEach(s1 => {
    s2List.forEach(s2 => {
      try {
        const pts = s1.intersect(s2);
        pts.forEach((p: any) => {
          if (!results.some(existing => dist(existing.x, existing.y, p.x, p.y) < 1e-7)) {
            results.push({ x: p.x, y: p.y });
          }
        });
      } catch (err) {}
    });
  });
  return results;
}

/**
 * Universal CAD Coordinate Parser (Phase 2)
 * Supports:
 * - Absolute Cartesian: "#x,y" or "x,y"
 * - Relative Cartesian: "@dx,dy"
 * - Relative Polar:     "@d<angleDeg" or "d<angleDeg"
 * - Absolute Polar:     "#d<angleDeg"
 */
export function parseCoordinateInput(raw: string, refPt?: Point | null): Point | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const base = refPt || cad.lastPoint || { x: 0, y: 0 };

  // 1. Explicit Absolute Cartesian: #x,y
  let m = /^#([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)$/i.exec(s);
  if (m) {
    return { x: parseFloat(m[1]), y: parseFloat(m[2]) };
  }

  // 2. Relative Cartesian: @dx,dy
  m = /^@([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)$/i.exec(s);
  if (m) {
    return { x: base.x + parseFloat(m[1]), y: base.y + parseFloat(m[2]) };
  }

  // 3. Polar: @d<a, #d<a, or d<a
  m = /^([@#])?([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*<\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)$/i.exec(s);
  if (m) {
    const prefix = m[1] || '@';
    const d = parseFloat(m[2]);
    const angRad = (parseFloat(m[3]) * Math.PI) / 180;
    const origin = prefix === '#' ? { x: 0, y: 0 } : base;
    return {
      x: origin.x + d * Math.cos(angRad),
      y: origin.y + d * Math.sin(angRad)
    };
  }

  // 4. Standard Cartesian: x,y
  m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)$/i.exec(s);
  if (m) {
    return { x: parseFloat(m[1]), y: parseFloat(m[2]) };
  }

  return null;
}

/**
 * Polar Tracking (F10) Engine
 * Constrains or snaps cursor position to angular increments (15°, 30°, 45°, 90°, or custom) from refPt.
 */
export function applyPolarTracking(
  wx: number,
  wy: number,
  refPt?: Point | null,
  toleranceDeg = 6
): { x: number; y: number; snapped: boolean; angleDeg: number; dist: number } {
  const base = refPt || cad.commandData?.p1 || (cad.commandData?.points?.length ? cad.commandData.points[cad.commandData.points.length - 1] : cad.commandData?.basePoint) || cad.lastPoint;
  if (!base || !cad.settings.polar) {
    return { x: wx, y: wy, snapped: false, angleDeg: 0, dist: 0 };
  }
  const dx = wx - base.x;
  const dy = wy - base.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) {
    return { x: wx, y: wy, snapped: false, angleDeg: 0, dist: 0 };
  }
  const inc = Math.max(1, Number(cad.settings.polarAngle) || 45);
  let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  const nearest = Math.round(deg / inc) * inc;
  const diff = Math.abs(deg - nearest);
  if (diff <= toleranceDeg || Math.abs(diff - 360) <= toleranceDeg) {
    const snapDeg = ((nearest % 360) + 360) % 360;
    const rad = (snapDeg * Math.PI) / 180;
    return {
      x: base.x + d * Math.cos(rad),
      y: base.y + d * Math.sin(rad),
      snapped: true,
      angleDeg: snapDeg,
      dist: d
    };
  }
  return { x: wx, y: wy, snapped: false, angleDeg: deg, dist: d };
}

// Global exposure for backward compatibility
if (typeof window !== 'undefined') {
  const g = window as any;
  g.dist = dist;
  g.distSq = distSq;
  g.pointToSegmentDistance = pointToSegmentDistance;
  g.projectPointOntoSegment = projectPointOntoSegment;
  g.lineLineIntersection = lineLineIntersection;
  g.lineLineIntersectionEx = lineLineIntersectionEx;
  g.mirrorPoint = mirrorPoint;
  g.solve3PointArc = solve3PointArc;
  g.normalizeAngle = normalizeAngle;
  g.worldToScreen = worldToScreen;
  g.screenToWorld = screenToWorld;
  g.ortho = ortho;
  g.applyGridSnap = applyGridSnap;
  g.pointInPolygon = pointInPolygon;
  g.polygonArea = polygonArea;
  g.polygonPerimeter = polygonPerimeter;
  g.lineCircleIntersections = lineCircleIntersections;
  g.circleCircleIntersections = circleCircleIntersections;
  g.circleTangentsFromPoint = circleTangentsFromPoint;
  g.pointInBox = pointInBox;
  g.makeTransform = makeTransform;
  g.setWorldToScreenOverride = setWorldToScreenOverride;
  g.infiniteLineIntersection = infiniteLineIntersection;
  g.entityToFlattenShapes = entityToFlattenShapes;
  g.findEntityIntersections = findEntityIntersections;
  g.parseCoordinateInput = parseCoordinateInput;
  g.applyPolarTracking = applyPolarTracking;
  g.Flatten = Flatten;
  g.Clipper2 = Clipper2;
}

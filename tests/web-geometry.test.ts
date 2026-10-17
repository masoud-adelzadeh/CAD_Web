import { it, expect } from 'vitest';
import { filletLineGeometry, filletPathCorner, filletWholePath, pathEdges, joinPaths, bulgeArc, nearestOnEdge, pathMetrics } from '../src/polyline-geometry';
import { expandBlockGeometry } from '../src/drafting-geometry';
const square = { id: 'square', type: 'rectangle', x: 0, y: 0, width: 100, height: 100 };
it('fillet retains endpoint orientation and tangent radius', () => {
  const a = { x1: 100, y1: 100, x2: 0, y2: 100 }, b = { x1: 100, y1: 100, x2: 100, y2: 0 };
  const r = filletLineGeometry(a, { x: 50, y: 100 }, b, { x: 100, y: 50 }, 10)!;
  expect(r.lines[0]).toMatchObject({ x1: 90, y1: 100, x2: 0, y2: 100 });
  expect(r.lines[1]).toMatchObject({ x1: 100, y1: 90, x2: 100, y2: 0 });
  expect(r.arc.cx).toBeCloseTo(90);
  expect(r.arc.cy).toBeCloseTo(90);
  expect(r.arc.r).toBe(10);
});
it('oversized and geometrically non-fitting radii never mutate source lines', () => {
  const a = { x1: 0, y1: 0, x2: 10, y2: 0 }, b = { x1: 10, y1: 0, x2: 10, y2: 10 };
  for (const r of [11, 20, Infinity, -1, NaN]) expect(filletLineGeometry(a, { x: 0, y: 0 }, b, { x: 10, y: 10 }, r)).toBeNull();
  expect(a.x2).toBe(10);
  expect(b.y1).toBe(0);
});
it('a radius smaller than line length can still fail an acute corner without extending edges', () => {
  const a = { x1: 0, y1: 0, x2: 10, y2: 0 }, b = { x1: 0, y1: 0, x2: 10, y2: 1 };
  expect(filletLineGeometry(a, { x: 8, y: 0 }, b, { x: 8, y: .8 }, 2)).toBeNull();
});
it('square fillet creates a closed polyline with an exact circular edge', () => {
  const e = filletPathCorner(square, 0, 1, 10)!;
  expect(e.closed).toBe(true);
  expect(e.type).toBe('polyline');
  expect(e.points).toHaveLength(5);
  const arc = pathEdges(e).find(x => x.arc)!.arc!;
  expect(arc.r).toBeCloseTo(10);
  expect(arc.cx).toBeCloseTo(90);
  expect(arc.cy).toBeCloseTo(10);
  expect(square).not.toHaveProperty('points');
});
it('last-to-first corners and reversed selection preserve winding', () => {
  const a = filletPathCorner(square, 3, 0, 10)!, b = filletPathCorner(square, 0, 3, 10)!;
  expect(a.points).toEqual(b.points);
  expect(pathEdges(a).filter(e => e.arc)).toHaveLength(1);
  expect(a.points[0].x).toBeCloseTo(10);
});
it('whole-polyline fillet is atomic when neighboring corner trims overlap', () => {
  expect(filletWholePath(square, 60)).toBeNull();
  const e = filletWholePath(square, 10)!;
  expect(pathEdges(e).filter(x => x.arc)).toHaveLength(4);
  expect(pathMetrics(e).length).toBeCloseTo(320 + 20 * Math.PI);
  expect(pathMetrics(e).area).toBeCloseTo(10000 - 400 + 100 * Math.PI);
});
it('bulges support exact nearest-point queries without selecting the removed sharp corner', () => {
  const arc = bulgeArc({ x: 90, y: 0, bulge: Math.tan(Math.PI / 8) }, { x: 100, y: 10 })!;
  const p = nearestOnEdge({ arc, a: { x: 90, y: 0 }, b: { x: 100, y: 10 } }, { x: 100, y: 0 });
  expect(p.x).toBeCloseTo(90 + Math.sqrt(50));
  expect(p.y).toBeCloseTo(10 - Math.sqrt(50));
});
it('join rejects unsupported, disconnected and branching input rather than discarding it', () => {
  const l = { type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 };
  expect(joinPaths([l, square])).toBeNull();
  expect(joinPaths([l, { type: 'circle' }])).toBeNull();
  expect(joinPaths([l, { type: 'line', x1: 20, y1: 0, x2: 30, y2: 0 }])).toBeNull();
  expect(joinPaths([l, { type: 'line', x1: 10, y1: 0, x2: 10, y2: 10 }, { type: 'line', x1: 10, y1: 0, x2: 10, y2: -10 }])).toBeNull();
});
it('explicit rectangle conversion retains every closing edge and the attached line', () => {
  const e = joinPaths([square, { type: 'line', x1: 0, y1: 0, x2: -20, y2: 0 }], true)!;
  expect(e.closed).toBe(false);
  expect(e.points).toHaveLength(6);
  expect(pathMetrics({ type: 'polyline', ...e }).length).toBeCloseTo(420);
  expect(joinPaths([square, { type: 'line', x1: 200, y1: 0, x2: 220, y2: 0 }], true)).toBeNull();
});
it('block reflection transforms geometry and arc handedness with its base point', () => {
  const blocks = { b: { basePoint: { x: 5, y: 0 }, entities: [{ type: 'line', x1: 5, y1: 0, x2: 15, y2: 5 }, { type: 'arc', cx: 5, cy: 0, r: 10, startAngle: 0, endAngle: Math.PI / 2, ccw: true }] } };
  const e = expandBlockGeometry([{ type: 'insert', blockName: 'b', x: 100, y: 0, rotation: 0, scale: 2, mirrored: true }], blocks);
  expect(e[0]).toMatchObject({ x1: 100, y1: 0, x2: 80, y2: 10 });
  expect(e[1].ccw).toBe(false);
  expect(e[1].startAngle).toBeCloseTo(Math.PI);
  expect(e[1].endAngle).toBeCloseTo(Math.PI / 2);
});

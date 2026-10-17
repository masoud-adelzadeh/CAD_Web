import { it, expect } from 'vitest';
import { expandBlockGeometry, scaleEntityUnits, translateDrawingEntity, offsetOpenPolyline } from '../src/drafting-geometry';
import { clipperPolygonOffset, polygonArea } from '../src/geometry';
it('converts annotations and every hatch loop once, retaining dimensionless insert scales', () => {
  const e: any = { type: 'hatch', extLineOffset: 2, scale: 8, boundaryPoints: [{ x: 1000, y: 0 }], extraBoundaries: [[{ x: 2000, y: 3000 }]] };
  scaleEntityUnits(e, .001);
  expect(e.extLineOffset).toBe(.002);
  expect(e.scale).toBe(.008);
  expect(e.extraBoundaries[0][0]).toEqual({ x: 2, y: 3 });
  translateDrawingEntity(e, 10, 20);
  expect(e.extraBoundaries[0][0]).toEqual({ x: 12, y: 23 });
  const i: any = { type: 'insert', x: 1000, y: 0, scale: 2 };
  scaleEntityUnits(i, .001);
  expect(i.scale).toBe(2);
});
it('transforms nested blocks with bases, scale and rotation without changing definitions', () => {
  const blocks: any = { inner: { basePoint: { x: 5, y: 5 }, entities: [{ type: 'line', layer: 'layer_0', x1: 5, y1: 5, x2: 15, y2: 5 }] }, outer: { basePoint: { x: 10, y: 0 }, entities: [{ type: 'insert', blockName: 'inner', layer: 'layer_0', x: 10, y: 0, scale: 2, rotation: 90 }] } };
  const e = expandBlockGeometry([{ type: 'insert', blockName: 'outer', x: 100, y: 50, scale: 3, rotation: 90, layer: 'layer_outline' }], blocks)[0];
  expect(e.x1).toBeCloseTo(100);
  expect(e.y1).toBeCloseTo(50);
  expect(e.x2).toBeCloseTo(40);
  expect(e.y2).toBeCloseTo(50);
  expect(e.layer).toBe('layer_outline');
  expect(blocks.inner.entities[0].x2).toBe(15);
});
it('stops cyclic block references', () => {
  expect(expandBlockGeometry([{ type: 'insert', blockName: 'x', x: 0, y: 0 }], { x: { entities: [{ type: 'insert', blockName: 'x', x: 0, y: 0 }] } })).toEqual([]);
});
it('joins open offsets at infinite intersections while retaining endpoints', () => {
  const p = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
  expect(offsetOpenPolyline(p, 2, { x: 5, y: -2 })).toEqual([{ x: 0, y: -2 }, { x: 12, y: -2 }, { x: 12, y: 10 }]);
  expect(offsetOpenPolyline(p, 2, { x: 5, y: 2 })).toEqual([{ x: 0, y: 2 }, { x: 8, y: 2 }, { x: 8, y: 10 }]);
});
it('offsets all edges in both windings at metre precision and detects collapse', () => {
  const s = [{ x: 0, y: 0 }, { x: .01, y: 0 }, { x: .01, y: .01 }, { x: 0, y: .01 }];
  for (const p of [s, [...s].reverse()]) {
    expect(Math.abs(polygonArea(clipperPolygonOffset(p, .001, true)[0]))).toBeCloseTo(.000144, 10);
    expect(Math.abs(polygonArea(clipperPolygonOffset(p, -.001, true)[0]))).toBeCloseTo(.000064, 10);
    expect(clipperPolygonOffset(p, -.006, true)).toEqual([]);
  }
});
it('keeps concave L offsets correct and splits collapsed necks into separate paths', () => {
  const l = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 4 }, { x: 4, y: 4 }, { x: 4, y: 10 }, { x: 0, y: 10 }];
  expect(Math.abs(polygonArea(clipperPolygonOffset(l, 1, true)[0]))).toBeCloseTo(108);
  expect(Math.abs(polygonArea(clipperPolygonOffset(l, -1, true)[0]))).toBeCloseTo(28);
  const dumbbell = [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 2 }, { x: 10, y: 2 }, { x: 10, y: 0 }, { x: 16, y: 0 }, { x: 16, y: 6 }, { x: 10, y: 6 }, { x: 10, y: 4 }, { x: 6, y: 4 }, { x: 6, y: 6 }, { x: 0, y: 6 }];
  expect(clipperPolygonOffset(dumbbell, -1.1, true)).toHaveLength(2);
});

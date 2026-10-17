import { describe, it, expect } from 'vitest';
import {
  dist,
  distSq,
  pointToSegmentDistance,
  projectPointOntoSegment,
  lineLineIntersection,
  lineLineIntersectionEx,
  mirrorPoint,
  solve3PointArc,
  normalizeAngle,
  pointInPolygon,
  polygonArea,
  polygonPerimeter,
  lineCircleIntersections,
  circleCircleIntersections,
  circleTangentsFromPoint,
  pointInBox,
  makeTransform,
  flattenIntersectSegments,
  flattenDistancePointToSegment,
  clipperPolygonOffset,
  clipperPolygonClip
} from '../src/geometry';

describe('Basic Metric and Distance Functions', () => {
  it('calculates Euclidean distance and squared distance', () => {
    expect(dist(0, 0, 3, 4)).toBeCloseTo(5, 6);
    expect(distSq(0, 0, 3, 4)).toBeCloseTo(25, 6);
  });

  it('calculates point-to-segment distance correctly', () => {
    // Point directly above segment midpoint
    expect(pointToSegmentDistance(50, 20, 0, 0, 100, 0)).toBeCloseTo(20, 6);
    // Point past segment endpoint
    expect(pointToSegmentDistance(120, 0, 0, 0, 100, 0)).toBeCloseTo(20, 6);
    // Point before segment start
    expect(pointToSegmentDistance(-15, 0, 0, 0, 100, 0)).toBeCloseTo(15, 6);
  });

  it('projects a point onto a line segment clamped', () => {
    const proj = projectPointOntoSegment(50, 45, 0, 0, 100, 0);
    expect(proj.x).toBeCloseTo(50, 6);
    expect(proj.y).toBeCloseTo(0, 6);

    const clampedEnd = projectPointOntoSegment(150, 10, 0, 0, 100, 0);
    expect(clampedEnd.x).toBeCloseTo(100, 6);
    expect(clampedEnd.y).toBeCloseTo(0, 6);
  });
});

describe('Line and Segment Intersections', () => {
  it('finds intersection of two crossing segments', () => {
    const pt = lineLineIntersection(0, 50, 100, 50, 50, 0, 50, 100);
    expect(pt).not.toBeNull();
    expect(pt!.x).toBeCloseTo(50, 6);
    expect(pt!.y).toBeCloseTo(50, 6);
  });

  it('returns null for non-intersecting segments within bounds', () => {
    const pt = lineLineIntersection(0, 0, 10, 0, 20, 20, 20, 30);
    expect(pt).toBeNull();
  });

  it('returns null for parallel lines', () => {
    const pt = lineLineIntersection(0, 0, 100, 0, 0, 10, 100, 10);
    expect(pt).toBeNull();
  });

  it('finds infinite line intersection parameters using lineLineIntersectionEx', () => {
    // Segments do not cross, but infinite lines do at (100, 100)
    const res = lineLineIntersectionEx(0, 0, 50, 50, 0, 100, 50, 100);
    expect(res).not.toBeNull();
    expect(res!.x).toBeCloseTo(100, 6);
    expect(res!.y).toBeCloseTo(100, 6);
    expect(res!.ua).toBeCloseTo(2.0, 6);
    expect(res!.ub).toBeCloseTo(2.0, 6);
  });
});

describe('Geometric Transforms and Mirroring', () => {
  it('mirrors point across horizontal and diagonal lines', () => {
    // Mirror (10, 20) across y = 0
    const m1 = mirrorPoint({ x: 10, y: 20 }, { x: 0, y: 0 }, { x: 100, y: 0 });
    expect(m1.x).toBeCloseTo(10, 6);
    expect(m1.y).toBeCloseTo(-20, 6);

    // Mirror (0, 10) across x = y
    const m2 = mirrorPoint({ x: 0, y: 10 }, { x: 0, y: 0 }, { x: 50, y: 50 });
    expect(m2.x).toBeCloseTo(10, 6);
    expect(m2.y).toBeCloseTo(0, 6);
  });

  it('creates translation, rotation, and scale transform functions', () => {
    const tr = makeTransform('translate', { x: 0, y: 0 }, { x: 10, y: -5 });
    expect(tr({ x: 20, y: 30 })).toEqual({ x: 30, y: 25 });

    const rot = makeTransform('rotate', { x: 0, y: 0 }, Math.PI / 2);
    const pRot = rot({ x: 10, y: 0 });
    expect(pRot.x).toBeCloseTo(0, 6);
    expect(pRot.y).toBeCloseTo(10, 6);

    const sc = makeTransform('scale', { x: 10, y: 10 }, 2);
    expect(sc({ x: 20, y: 30 })).toEqual({ x: 30, y: 50 });
  });
});

describe('Circles and Arcs', () => {
  it('solves 3-point circular arc center, radius, and sweep angles', () => {
    // Arc through (0, 0), (50, 50), (100, 0)
    const arc = solve3PointArc({ x: 0, y: 0 }, { x: 50, y: 50 }, { x: 100, y: 0 });
    expect(arc).not.toBeNull();
    expect(arc!.cx).toBeCloseTo(50, 6);
    expect(arc!.cy).toBeCloseTo(0, 6);
    expect(arc!.r).toBeCloseTo(50, 6);
  });

  it('computes line-circle intersections', () => {
    // Horizontal chord through circle at (0, 0) radius 10 at y = 6
    const ips = lineCircleIntersections(-20, 6, 20, 6, 0, 0, 10);
    expect(ips.length).toBe(2);
    expect(ips[0].y).toBeCloseTo(6, 6);
    expect(ips[1].y).toBeCloseTo(6, 6);
    expect(Math.abs(ips[0].x)).toBeCloseTo(8, 6);
    expect(Math.abs(ips[1].x)).toBeCloseTo(8, 6);
  });

  it('computes circle-circle intersections', () => {
    // Two circles radius 5 at (0, 0) and (6, 0)
    const ips = circleCircleIntersections(0, 0, 5, 6, 0, 5);
    expect(ips.length).toBe(2);
    expect(ips[0].x).toBeCloseTo(3, 6);
    expect(ips[1].x).toBeCloseTo(3, 6);
    expect(Math.abs(ips[0].y)).toBeCloseTo(4, 6);
  });
});

describe('Polygons and Boundaries', () => {
  it('computes polygon area and perimeter', () => {
    const box = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }];
    expect(polygonArea(box)).toBeCloseTo(5000, 6);
    expect(polygonPerimeter(box)).toBeCloseTo(300, 6);
  });

  it('determines if a point is inside or outside a polygon', () => {
    const box = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }];
    expect(pointInPolygon(50, 25, box)).toBe(true);
    expect(pointInPolygon(150, 25, box)).toBe(false);
  });
});

describe('Flatten-js Integration', () => {
  it('finds segment intersections via Flatten-js wrapper', () => {
    const ips = flattenIntersectSegments({ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }, { x: 100, y: 0 });
    expect(ips.length).toBe(1);
    expect(ips[0].x).toBeCloseTo(50, 6);
    expect(ips[0].y).toBeCloseTo(50, 6);
  });

  it('computes point to segment distance via Flatten-js wrapper', () => {
    const d = flattenDistancePointToSegment(50, 30, 0, 0, 100, 0);
    expect(d).toBeCloseTo(30, 6);
  });
});

describe('Clipper2 Integration', () => {
  it('inflates/offsets polygon outwards using Clipper2', () => {
    const box = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const offset = clipperPolygonOffset(box, 10);
    expect(offset.length).toBeGreaterThan(0);
    // Inflated polygon area must be strictly greater than original area 10,000
    const outerArea = polygonArea(offset[0]);
    expect(outerArea).toBeGreaterThan(10000);
  });

  it('computes polygon intersection clipping using Clipper2', () => {
    const box1 = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const box2 = [{ x: 50, y: 50 }, { x: 150, y: 50 }, { x: 150, y: 150 }, { x: 50, y: 150 }];
    const clipped = clipperPolygonClip(box1, box2, 'intersection');
    expect(clipped.length).toBe(1);
    // Overlap is [50, 100] x [50, 100] = 50 * 50 = 2500 area
    const area = polygonArea(clipped[0]);
    expect(area).toBeCloseTo(2500, 1);
  });
});

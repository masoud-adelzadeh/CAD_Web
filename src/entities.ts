import {annotationPreview,currentDimensionStyle} from './dimension-style';
import {pathEdges,pathVertices,pathSamples,nearestPathEdge,nearestOnEdge,arcContains,filletLineGeometry,filletPathCorner,joinPaths,distance as pointDistance} from './polyline-geometry';
import {offsetOpenPolyline, expandBlockGeometry} from './drafting-geometry';
// --- Entity System, Constructors, Rendering, Grips & Hit Testing ---
import {
  CadEntity,
  LineEntity,
  PolylineEntity,
  RectangleEntity,
  CircleEntity,
  ArcEntity,
  EllipseEntity,
  SplineEntity,
  XLineEntity,
  RayEntity,
  PointEntity,
  TextEntity,
  DimensionEntity,
  LeaderEntity,
  HatchEntity,
  InsertEntity,
  Point,
  BBox,
  GripPoint,
  Layer
} from './types';
import { cad, uid, getLayer, recordState, isEntityEditable } from './state';
import {
  clipperPolygonOffset,
  dist,
  distSq,
  pointToSegmentDistance,
  projectPointOntoSegment,
  mirrorPoint,
  solve3PointArc,
  normalizeAngle,
  pointInPolygon,
  polygonArea,
  polygonPerimeter,
  worldToScreen,
  lineLineIntersection,
  lineLineIntersectionEx,
  infiniteLineIntersection,
  lineCircleIntersections,
  pointInBox,
  findEntityIntersections
} from './geometry';
import {
  STEEL_CATALOG,
  buildWShapeOutline,
  buildChannelOutline,
  buildWTOutline,
  buildAngleOutline,
  roundedRectOutline,
  computeDrawnShapeArea
} from './data/steel';

    // --- Entity Constructors ---
    function createLine(x1, y1, x2, y2, layerId = cad.activeLayerId, lineType = cad.activeLineType, lineTypeScale = cad.activeLineTypeScale || 1.0) {
      return {
        id: uid(),
        type: 'line',
        layer: layerId,
        x1, y1, x2, y2,
        color: null,
        lineWidth: null,
        lineType: lineType,
        lineTypeScale: (typeof lineTypeScale === 'number' && lineTypeScale > 0) ? lineTypeScale : 1.0
      };
    }

    function createPolyline(points = [], closed = false, layerId = cad.activeLayerId, lineType = cad.activeLineType, lineTypeScale = cad.activeLineTypeScale || 1.0) {
      return {
        id: uid(),
        type: 'polyline',
        layer: layerId,
        points,
        closed,
        color: null,
        lineWidth: null,
        lineType: lineType,
        lineTypeScale: (typeof lineTypeScale === 'number' && lineTypeScale > 0) ? lineTypeScale : 1.0
      };
    }

    function createRectangle(x, y, width, height, layerId = cad.activeLayerId, lineType = cad.activeLineType, lineTypeScale = cad.activeLineTypeScale || 1.0) {
      return {
        id: uid(),
        type: 'rectangle',
        layer: layerId,
        x, y, width, height,
        color: null,
        lineWidth: null,
        lineType: lineType,
        lineTypeScale: (typeof lineTypeScale === 'number' && lineTypeScale > 0) ? lineTypeScale : 1.0
      };
    }

    function createCircle(cx, cy, r, layerId = cad.activeLayerId, lineType = cad.activeLineType, lineTypeScale = cad.activeLineTypeScale || 1.0) {
      return {
        id: uid(),
        type: 'circle',
        layer: layerId,
        cx, cy, r,
        color: null,
        lineWidth: null,
        lineType: lineType,
        lineTypeScale: (typeof lineTypeScale === 'number' && lineTypeScale > 0) ? lineTypeScale : 1.0
      };
    }

    function createArc(cx, cy, r, startAngle, endAngle, ccw = true, layerId = cad.activeLayerId, lineType = cad.activeLineType, lineTypeScale = cad.activeLineTypeScale || 1.0) {
      return {
        id: uid(),
        type: 'arc',
        layer: layerId,
        cx, cy, r,
        startAngle,
        endAngle,
        ccw,
        color: null,
        lineWidth: null,
        lineType: lineType,
        lineTypeScale: (typeof lineTypeScale === 'number' && lineTypeScale > 0) ? lineTypeScale : 1.0
      };
    }

    function createEllipse(cx: number, cy: number, rx: number, ry: number, rotation = 0, layerId = cad.activeLayerId, lineType = cad.activeLineType, lineTypeScale = cad.activeLineTypeScale || 1.0): EllipseEntity {
      return {
        id: uid(),
        type: 'ellipse',
        layer: layerId,
        cx, cy,
        rx: Math.max(0.001, Math.abs(rx)),
        ry: Math.max(0.001, Math.abs(ry)),
        rotation: rotation || 0,
        color: null,
        lineWidth: null,
        lineType: lineType,
        lineTypeScale: (typeof lineTypeScale === 'number' && lineTypeScale > 0) ? lineTypeScale : 1.0
      };
    }

    function createSpline(points: Point[] = [], closed = false, layerId = cad.activeLayerId, lineType = cad.activeLineType, lineTypeScale = cad.activeLineTypeScale || 1.0): SplineEntity {
      return {
        id: uid(),
        type: 'spline',
        layer: layerId,
        points: points.map(p => ({ x: p.x, y: p.y })),
        closed: !!closed,
        color: null,
        lineWidth: null,
        lineType: lineType,
        lineTypeScale: (typeof lineTypeScale === 'number' && lineTypeScale > 0) ? lineTypeScale : 1.0
      };
    }

    // Catmull-Rom / Cardinal Cubic Spline interpolation through fit points
    function tessellateSpline(points: Point[], closed = false, segmentsPerSpan = 16): Point[] {
      if (!points || points.length === 0) return [];
      if (points.length === 1) return [{ x: points[0].x, y: points[0].y }];
      if (points.length === 2) return [{ x: points[0].x, y: points[0].y }, { x: points[1].x, y: points[1].y }];

      const n = points.length;
      const out: Point[] = [];
      const spans = closed ? n : n - 1;

      const getPt = (idx: number): Point => {
        if (closed) {
          return points[((idx % n) + n) % n];
        }
        if (idx < 0) {
          return { x: 2 * points[0].x - points[1].x, y: 2 * points[0].y - points[1].y };
        }
        if (idx >= n) {
          return { x: 2 * points[n - 1].x - points[n - 2].x, y: 2 * points[n - 1].y - points[n - 2].y };
        }
        return points[idx];
      };

      for (let i = 0; i < spans; i++) {
        const p0 = getPt(i - 1);
        const p1 = getPt(i);
        const p2 = getPt(i + 1);
        const p3 = getPt(i + 2);

        for (let s = 0; s < segmentsPerSpan; s++) {
          const t = s / segmentsPerSpan;
          const t2 = t * t;
          const t3 = t2 * t;
          const x = 0.5 * (
            (2 * p1.x) +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3
          );
          const y = 0.5 * (
            (2 * p1.y) +
            (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3
          );
          out.push({ x, y });
        }
      }
      if (closed) {
        out.push({ x: points[0].x, y: points[0].y });
      } else {
        out.push({ x: points[n - 1].x, y: points[n - 1].y });
      }
      return out;
    }

    function createPolygon(cx: number, cy: number, radius: number, sides = 6, inscribed = true, rotation = 0, layerId = cad.activeLayerId, lineType = cad.activeLineType, lineTypeScale = cad.activeLineTypeScale || 1.0): PolylineEntity {
      const n = Math.max(3, Math.min(1024, Math.round(sides || 6)));
      const vertexR = inscribed ? radius : (radius / Math.cos(Math.PI / n));
      const pts: Point[] = [];
      for (let i = 0; i < n; i++) {
        const ang = rotation + (i * 2 * Math.PI) / n;
        pts.push({
          x: cx + vertexR * Math.cos(ang),
          y: cy + vertexR * Math.sin(ang)
        });
      }
      return createPolyline(pts, true, layerId, lineType, lineTypeScale) as PolylineEntity;
    }

    function createXLine(x1: number, y1: number, x2: number, y2: number, layerId = cad.activeLayerId, lineType = cad.activeLineType, lineTypeScale = cad.activeLineTypeScale || 1.0): XLineEntity {
      return {
        id: uid(),
        type: 'xline',
        layer: layerId,
        x1, y1, x2, y2,
        color: null,
        lineWidth: null,
        lineType: lineType,
        lineTypeScale: (typeof lineTypeScale === 'number' && lineTypeScale > 0) ? lineTypeScale : 1.0
      };
    }

    function createRay(x1: number, y1: number, x2: number, y2: number, layerId = cad.activeLayerId, lineType = cad.activeLineType, lineTypeScale = cad.activeLineTypeScale || 1.0): RayEntity {
      return {
        id: uid(),
        type: 'ray',
        layer: layerId,
        x1, y1, x2, y2,
        color: null,
        lineWidth: null,
        lineType: lineType,
        lineTypeScale: (typeof lineTypeScale === 'number' && lineTypeScale > 0) ? lineTypeScale : 1.0
      };
    }

    function createPoint(x: number, y: number, layerId = cad.activeLayerId): PointEntity {
      return {
        id: uid(),
        type: 'point',
        layer: layerId,
        x, y,
        color: null,
        lineWidth: null,
        lineType: 'continuous'
      };
    }

    function createText(x, y, text = 'Text', height = 12, rotation = 0, layerId = cad.activeLayerId) {
      return {
        id: uid(),
        type: 'text',
        layer: layerId,
        x, y,
        text,
        height,
        rotation,
        color: null
      };
    }

    function createDimension(x1, y1, x2, y2, offsetDist = 15, layerId = 'layer_dims', dimType = 'aligned', linearOrientation = 'horizontal', dimX = null, dimY = null) {
      return {
        id: uid(),
        type: 'dimension',
        dimType: dimType || 'aligned',
        linearOrientation: linearOrientation || 'horizontal',
        layer: layerId,
        x1, y1, x2, y2,
        offsetDist: offsetDist !== undefined ? offsetDist : 15,
        dimX: dimX !== undefined ? dimX : null,
        dimY: dimY !== undefined ? dimY : null,
        color: null,
        lineWidth: null,
        lineType: 'continuous'
      };
    }

    function createRadialDimension(cx, cy, r, angle, targetEntityId = null, layerId = 'layer_dims') {
      return {
        id: uid(),
        type: 'dimension',
        dimType: 'radial',
        layer: layerId,
        cx, cy, r, angle,
        targetEntityId,
        color: null,
        lineWidth: null,
        lineType: 'continuous'
      };
    }

    function createDiameterDimension(cx, cy, r, angle, targetEntityId = null, layerId = 'layer_dims') {
      return {
        id: uid(),
        type: 'dimension',
        dimType: 'diameter',
        layer: layerId,
        cx, cy, r, angle,
        targetEntityId,
        color: null,
        lineWidth: null,
        lineType: 'continuous'
      };
    }

    function createAngularDimension(cx: number, cy: number, r: number, startAngle: number, endAngle: number, layerId = 'layer_dims'): DimensionEntity {
      return {
        id: uid(),
        type: 'dimension',
        dimType: 'angular',
        layer: layerId,
        cx, cy,
        r: Math.max(2, r),
        startAngle,
        endAngle,
        ccw: true,
        color: null,
        lineWidth: null,
        lineType: 'continuous'
      };
    }

    function createOrdinateDimension(x1: number, y1: number, x2: number, y2: number, ordinateAxis: 'x' | 'y' = 'x', layerId = 'layer_dims'): DimensionEntity {
      return {
        id: uid(),
        type: 'dimension',
        dimType: 'ordinate',
        ordinateAxis,
        layer: layerId,
        x1, y1, x2, y2,
        color: null,
        lineWidth: null,
        lineType: 'continuous'
      };
    }

    function createArcLengthDimension(cx: number, cy: number, r: number, startAngle: number, endAngle: number, ccw = true, offsetR = 15, layerId = 'layer_dims'): DimensionEntity {
      return {
        id: uid(),
        type: 'dimension',
        dimType: 'arclength',
        layer: layerId,
        cx, cy, r,
        startAngle,
        endAngle,
        ccw,
        offsetDist: offsetR,
        color: null,
        lineWidth: null,
        lineType: 'continuous'
      };
    }

    function createLeader(points: any[] = [], text = 'NOTE', options: any = {}, layerId = 'layer_annotations') {
      const ds: any = cad.settings.dimStyle || {};
      return {
        id: uid(),
        type: 'leader',
        layer: layerId || cad.activeLayerId,
        points: points.map((p: any) => ({ x: p.x, y: p.y })),
        text: text || 'NOTE',
        arrowStyle: options.arrowStyle || ds.leaderArrowStyle || ds.arrowStyle || 'closedFilled',
        arrowSize: options.arrowSize || ds.leaderArrowSize || ds.arrowSize || 8,
        textHeight: options.textHeight || ds.textHeight || 11,
        landingLength: options.landingLength || ds.leaderLandingLength || 12,
        color: options.color || null,
        textColor: options.textColor || null,
        lineWidth: options.lineWidth || null,
        lineType: options.lineType || 'continuous'
      };
    }

    function createInsert(blockName, x, y, scale = 1, rotation = 0, layerId = cad.activeLayerId) {
      return {
        id: uid(),
        type: 'insert',
        blockName,
        x, y,
        scale,
        rotation,
        layer: layerId,
        color: null,
        lineWidth: null,
        lineType: 'ByLayer'
      };
    }

    function createHatch(boundaryEntityId = null, pattern = 'ANSI31', scale = 8, angle = 45, layerId = cad.activeLayerId, boundaryPoints = null) {
      if (Array.isArray(boundaryEntityId)) {
        boundaryPoints = boundaryEntityId;
        boundaryEntityId = null;
      }
      let pts = boundaryPoints ? boundaryPoints.map(p => ({ x: p.x, y: p.y })) : null;
      if (!pts && boundaryEntityId) {
        const bound = cad.entities.find(e => e.id === boundaryEntityId);
        if (bound) {
          if (bound.type === 'rectangle') {
            const x1 = bound.x, y1 = bound.y, x2 = bound.x + bound.width, y2 = bound.y + bound.height;
            pts = [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }];
          } else if (bound.type === 'polyline' && bound.points) {
            pts = pathSamples(bound);
          } else if (bound.type === 'circle') {
            pts = [];
            const segs = 36;
            for (let i = 0; i < segs; i++) {
              const a = (i / segs) * Math.PI * 2;
              pts.push({ x: bound.cx + bound.r * Math.cos(a), y: bound.cy + bound.r * Math.sin(a) });
            }
          }
        }
      }
      return {
        id: uid(),
        type: 'hatch',
        boundaryId: boundaryEntityId,
        boundaryPoints: pts,
        pattern: pattern || 'ANSI31',
        scale: scale || 8,
        angle: angle !== undefined ? angle : 45,
        layer: layerId,
        color: null,
        lineWidth: null,
        lineType: 'continuous'
      };
    }

    // --- Hatch Helpers ---
    function getHatchPolygon(hatchEnt) {
      if (!hatchEnt) return null;
      if (hatchEnt.boundaryPoints && hatchEnt.boundaryPoints.length >= 3) {
        return hatchEnt.boundaryPoints;
      }
      if (hatchEnt.boundaryId) {
        const bound = cad.entities.find(e => e.id === hatchEnt.boundaryId);
        if (bound) {
          if (bound.type === 'rectangle') {
            const x1 = bound.x, y1 = bound.y, x2 = bound.x + bound.width, y2 = bound.y + bound.height;
            return [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }];
          }
          if (bound.type === 'polyline' && bound.points && bound.points.length >= 3) {
            return pathSamples(bound);
          }
          if (bound.type === 'circle') {
            const pts = [];
            const segs = 48;
            for (let i = 0; i < segs; i++) {
              const a = (i / segs) * Math.PI * 2;
              pts.push({ x: bound.cx + bound.r * Math.cos(a), y: bound.cy + bound.r * Math.sin(a) });
            }
            return pts;
          }
        }
      }
      return null;
    }

    function getHatchPolygons(hatchEnt): Point[][] {
      const loops: Point[][] = [];
      const primary = getHatchPolygon(hatchEnt);
      if (primary && primary.length >= 3) loops.push(primary);
      if (hatchEnt && Array.isArray(hatchEnt.extraBoundaries)) {
        hatchEnt.extraBoundaries.forEach((loop: Point[]) => {
          if (Array.isArray(loop) && loop.length >= 3) loops.push(loop);
        });
      }
      return loops;
    }

    function addHatchRegion(hatchEnt: any, boundaryPts: Point[]): boolean {
      if (!hatchEnt || hatchEnt.type !== 'hatch' || !boundaryPts || boundaryPts.length < 3) return false;
      if (!hatchEnt.boundaryPoints || hatchEnt.boundaryPoints.length < 3) {
        hatchEnt.boundaryPoints = boundaryPts.map(p => ({ x: p.x, y: p.y }));
        return true;
      }
      if (!Array.isArray(hatchEnt.extraBoundaries)) {
        hatchEnt.extraBoundaries = [];
      }
      hatchEnt.extraBoundaries.push(boundaryPts.map(p => ({ x: p.x, y: p.y })));
      return true;
    }

    // Comprehensive Dimension Geometry Calculator (Aligned + Ortho Linear Horizontal / Vertical)
    function getDimensionGeometry(dim) {
      if (!dim || dim.x1 === undefined || dim.x2 === undefined) return null;
      const p1 = { x: dim.x1, y: dim.y1 };
      const p2 = { x: dim.x2, y: dim.y2 };
      const dimType = dim.dimType || 'aligned';

      if (dimType === 'linear') {
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        let orientation = dim.linearOrientation || 'auto';
        if (orientation === 'auto') {
          orientation = Math.abs(dy) > Math.abs(dx) ? 'vertical' : 'horizontal';
        }

        if (orientation === 'horizontal') {
          const midY = (p1.y + p2.y) / 2;
          const dimY = (dim.dimY !== null && dim.dimY !== undefined)
            ? dim.dimY
            : (midY + (dim.offsetDist !== undefined ? dim.offsetDist : 15));
          const d1 = { x: p1.x, y: dimY };
          const d2 = { x: p2.x, y: dimY };
          return {
            dimType: 'linear',
            orientation: 'horizontal',
            p1, p2, d1, d2,
            textCenter: { x: (p1.x + p2.x) / 2, y: dimY },
            measuredLength: Math.abs(p2.x - p1.x),
            textAngle: 0
          };
        } else {
          const midX = (p1.x + p2.x) / 2;
          const dimX = (dim.dimX !== null && dim.dimX !== undefined)
            ? dim.dimX
            : (midX + (dim.offsetDist !== undefined ? dim.offsetDist : 15));
          const d1 = { x: dimX, y: p1.y };
          const d2 = { x: dimX, y: p2.y };
          return {
            dimType: 'linear',
            orientation: 'vertical',
            p1, p2, d1, d2,
            textCenter: { x: dimX, y: (p1.y + p2.y) / 2 },
            measuredLength: Math.abs(p2.y - p1.y),
            textAngle: -Math.PI / 2
          };
        }
      }

      // Aligned dimension
      const dx = p2.x - p1.x, dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      if (len === 0) {
        return {
          dimType: 'aligned',
          orientation: 'aligned',
          p1, p2,
          d1: { ...p1 }, d2: { ...p2 },
          textCenter: { ...p1 },
          measuredLength: 0,
          textAngle: 0
        };
      }
      const offset = dim.offsetDist !== undefined ? dim.offsetDist : 15;
      const nx = -dy / len, ny = dx / len;
      const d1 = { x: p1.x + nx * offset, y: p1.y + ny * offset };
      const d2 = { x: p2.x + nx * offset, y: p2.y + ny * offset };
      return {
        dimType: 'aligned',
        orientation: 'aligned',
        p1, p2, d1, d2,
        textCenter: { x: (d1.x + d2.x) / 2, y: (d1.y + d2.y) / 2 },
        measuredLength: len,
        textAngle: Math.atan2(d2.y - d1.y, d2.x - d1.x)
      };
    }

    // --- Planar Arrangement & DCEL Boundary Recognition Engine (AutoCAD BHATCH Pick Internal Point) ---
    function findEnclosingBoundary(clickPt: Point | null) {
      if (!clickPt) return null;
      const wx = clickPt.x, wy = clickPt.y;

      // 1. Gather all boundary segments from visible, non-frozen layers (including lines, rectangles, polylines, circles, arcs, ellipses, splines, and blocks)
      const segments: Array<{ x1: number; y1: number; x2: number; y2: number; entId: string }> = [];

      function pushEntitySegments(ent: any, entId: string, mapPt?: (x: number, y: number) => Point) {
        if(ent.type==='polyline'&&ent.points.some(p=>p.bulge))ent={...ent,points:pathSamples(ent)};
        const tr = mapPt || ((x: number, y: number) => ({ x, y }));
        if (ent.type === 'line') {
          const p1 = tr(ent.x1, ent.y1), p2 = tr(ent.x2, ent.y2);
          if (Math.hypot(p2.x - p1.x, p2.y - p1.y) > 1e-4) {
            segments.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, entId });
          }
        } else if (ent.type === 'rectangle') {
          const rx1 = ent.x, ry1 = ent.y, rx2 = ent.x + ent.width, ry2 = ent.y + ent.height;
          const c1 = tr(rx1, ry1), c2 = tr(rx2, ry1), c3 = tr(rx2, ry2), c4 = tr(rx1, ry2);
          segments.push({ x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y, entId });
          segments.push({ x1: c2.x, y1: c2.y, x2: c3.x, y2: c3.y, entId });
          segments.push({ x1: c3.x, y1: c3.y, x2: c4.x, y2: c4.y, entId });
          segments.push({ x1: c4.x, y1: c4.y, x2: c1.x, y2: c1.y, entId });
        } else if (ent.type === 'polyline' && ent.points && ent.points.length > 1) {
          for (let i = 0; i < ent.points.length - 1; i++) {
            const p1 = tr(ent.points[i].x, ent.points[i].y);
            const p2 = tr(ent.points[i + 1].x, ent.points[i + 1].y);
            if (Math.hypot(p2.x - p1.x, p2.y - p1.y) > 1e-4) {
              segments.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, entId });
            }
          }
          if (ent.closed && ent.points.length > 2) {
            const pLast = tr(ent.points[ent.points.length - 1].x, ent.points[ent.points.length - 1].y);
            const pFirst = tr(ent.points[0].x, ent.points[0].y);
            if (Math.hypot(pFirst.x - pLast.x, pFirst.y - pLast.y) > 1e-4) {
              segments.push({ x1: pLast.x, y1: pLast.y, x2: pFirst.x, y2: pFirst.y, entId });
            }
          }
        } else if (ent.type === 'circle') {
          const segs = 48;
          for (let i = 0; i < segs; i++) {
            const a1 = (i / segs) * Math.PI * 2;
            const a2 = ((i + 1) / segs) * Math.PI * 2;
            const p1 = tr(ent.cx + ent.r * Math.cos(a1), ent.cy + ent.r * Math.sin(a1));
            const p2 = tr(ent.cx + ent.r * Math.cos(a2), ent.cy + ent.r * Math.sin(a2));
            segments.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, entId });
          }
        } else if (ent.type === 'arc') {
          const segs = 32;
          let s = ent.startAngle, e = ent.endAngle;
          const ccw = ent.ccw !== false;
          let sweep = ccw ? (e - s) : (s - e);
          while (sweep <= 0) sweep += Math.PI * 2;
          while (sweep > Math.PI * 2) sweep -= Math.PI * 2;
          for (let i = 0; i < segs; i++) {
            const a1 = ccw ? s + (i / segs) * sweep : s - (i / segs) * sweep;
            const a2 = ccw ? s + ((i + 1) / segs) * sweep : s - ((i + 1) / segs) * sweep;
            const p1 = tr(ent.cx + ent.r * Math.cos(a1), ent.cy + ent.r * Math.sin(a1));
            const p2 = tr(ent.cx + ent.r * Math.cos(a2), ent.cy + ent.r * Math.sin(a2));
            segments.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, entId });
          }
        } else if (ent.type === 'ellipse') {
          const segs = 48;
          const rot = ent.rotation || 0;
          const cosR = Math.cos(rot), sinR = Math.sin(rot);
          for (let i = 0; i < segs; i++) {
            const a1 = (i / segs) * Math.PI * 2;
            const a2 = ((i + 1) / segs) * Math.PI * 2;
            const lx1 = ent.rx * Math.cos(a1), ly1 = ent.ry * Math.sin(a1);
            const lx2 = ent.rx * Math.cos(a2), ly2 = ent.ry * Math.sin(a2);
            const p1 = tr(ent.cx + lx1 * cosR - ly1 * sinR, ent.cy + lx1 * sinR + ly1 * cosR);
            const p2 = tr(ent.cx + lx2 * cosR - ly2 * sinR, ent.cy + lx2 * sinR + ly2 * cosR);
            segments.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, entId });
          }
        }
      }

      cad.entities.forEach(ent=>{const layer=getLayer(ent.layer);if(!layer||!layer.visible||layer.frozen)return;for(const child of expandBlockGeometry([ent],cad.blocks))pushEntitySegments(child,ent.id);});

      // 2. Standalone closed shapes containing clickPt (used as candidate fallback)
      const candidateClosed: Array<{ area: number; pts: Point[]; ent: any }> = [];
      cad.entities.forEach(original => {
        const ent=original.type==='polyline'&&original.points.some(p=>p.bulge)?{...original,points:pathSamples(original)}:original;
        const l = getLayer(ent.layer);
        if (!l || !l.visible || l.frozen) return;
        if (ent.type === 'rectangle') {
          const rx1 = Math.min(ent.x, ent.x + ent.width), rx2 = Math.max(ent.x, ent.x + ent.width);
          const ry1 = Math.min(ent.y, ent.y + ent.height), ry2 = Math.max(ent.y, ent.y + ent.height);
          if (wx >= rx1 && wx <= rx2 && wy >= ry1 && wy <= ry2) {
            candidateClosed.push({
              area: (rx2 - rx1) * (ry2 - ry1),
              pts: [{ x: rx1, y: ry1 }, { x: rx2, y: ry1 }, { x: rx2, y: ry2 }, { x: rx1, y: ry2 }],
              ent
            });
          }
        } else if (ent.type === 'circle') {
          const d = dist(wx, wy, ent.cx, ent.cy);
          if (d <= ent.r) {
            const pts: Point[] = [];
            const segs = 48;
            for (let i = 0; i < segs; i++) {
              const a = (i / segs) * Math.PI * 2;
              pts.push({ x: ent.cx + ent.r * Math.cos(a), y: ent.cy + ent.r * Math.sin(a) });
            }
            candidateClosed.push({
              area: Math.PI * ent.r * ent.r,
              pts,
              ent
            });
          }
        } else if (ent.type === 'polyline' && ent.points && ent.points.length >= 3) {
          const isClosed = ent.closed || Math.hypot(ent.points[ent.points.length - 1].x - ent.points[0].x, ent.points[ent.points.length - 1].y - ent.points[0].y) < 1e-2;
          if (isClosed && pointInPolygon(wx, wy, ent.points)) {
            candidateClosed.push({
              area: polygonArea(ent.points),
              pts: ent.points.map((p: Point) => ({ x: p.x, y: p.y })),
              ent
            });
          }
        }
      });
      candidateClosed.sort((a, b) => a.area - b.area);

      // 3. Planar arrangement subdivision: split segments at all intersections and near-endpoint T-junctions
      const snapTol = 0.25;
      const splitPointsBySeg: Point[][] = segments.map(() => []);

      for (let i = 0; i < segments.length; i++) {
        const s1 = segments[i];
        for (let j = i + 1; j < segments.length; j++) {
          const s2 = segments[j];
          const hit = lineLineIntersection(s1.x1, s1.y1, s1.x2, s1.y2, s2.x1, s2.y1, s2.x2, s2.y2);
          if (hit) {
            splitPointsBySeg[i].push(hit);
            splitPointsBySeg[j].push(hit);
          } else {
            // Check near-endpoint T-junctions (endpoint of s1 close to s2 or vice versa)
            const endpoints1 = [{ x: s1.x1, y: s1.y1 }, { x: s1.x2, y: s1.y2 }];
            for (const ep of endpoints1) {
              const proj = projectPointOntoSegment(ep.x, ep.y, s2.x1, s2.y1, s2.x2, s2.y2);
              if (proj && Math.hypot(proj.x - ep.x, proj.y - ep.y) <= snapTol) {
                splitPointsBySeg[i].push({ x: proj.x, y: proj.y });
                splitPointsBySeg[j].push({ x: proj.x, y: proj.y });
              }
            }
            const endpoints2 = [{ x: s2.x1, y: s2.y1 }, { x: s2.x2, y: s2.y2 }];
            for (const ep of endpoints2) {
              const proj = projectPointOntoSegment(ep.x, ep.y, s1.x1, s1.y1, s1.x2, s1.y2);
              if (proj && Math.hypot(proj.x - ep.x, proj.y - ep.y) <= snapTol) {
                splitPointsBySeg[i].push({ x: proj.x, y: proj.y });
                splitPointsBySeg[j].push({ x: proj.x, y: proj.y });
              }
            }
          }
        }
      }

      const subSegs: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
      segments.forEach((seg, idx) => {
        const pts = [{ x: seg.x1, y: seg.y1 }, ...splitPointsBySeg[idx], { x: seg.x2, y: seg.y2 }];
        const dirX = seg.x2 - seg.x1, dirY = seg.y2 - seg.y1;
        pts.sort((a, b) => ((a.x - seg.x1) * dirX + (a.y - seg.y1) * dirY) - ((b.x - seg.x1) * dirX + (b.y - seg.y1) * dirY));
        const unique: Point[] = [];
        pts.forEach(p => {
          if (!unique.some(u => Math.hypot(u.x - p.x, u.y - p.y) < 1e-3)) {
            unique.push(p);
          }
        });
        for (let k = 0; k < unique.length - 1; k++) {
          if (Math.hypot(unique[k + 1].x - unique[k].x, unique[k + 1].y - unique[k].y) > 1e-3) {
            subSegs.push({ x1: unique[k].x, y1: unique[k].y, x2: unique[k + 1].x, y2: unique[k + 1].y });
          }
        }
      });

      // 4. Weld vertices within snapTol and build undirected adjacency graph
      const vertices: Point[] = [];
      function getVertexId(p: Point): number {
        for (let i = 0; i < vertices.length; i++) {
          if (Math.hypot(vertices[i].x - p.x, vertices[i].y - p.y) <= snapTol) {
            return i;
          }
        }
        vertices.push({ x: p.x, y: p.y });
        return vertices.length - 1;
      }

      const adjSet = new Map<number, Set<number>>();
      subSegs.forEach(s => {
        const u = getVertexId({ x: s.x1, y: s.y1 });
        const v = getVertexId({ x: s.x2, y: s.y2 });
        if (u === v) return;
        if (!adjSet.has(u)) adjSet.set(u, new Set());
        if (!adjSet.has(v)) adjSet.set(v, new Set());
        adjSet.get(u)!.add(v);
        adjSet.get(v)!.add(u);
      });

      // 5. Iteratively prune all degree-1 (dangling) filaments so dead-end segments never corrupt face cycles
      let pruned = true;
      while (pruned) {
        pruned = false;
        for (const [u, neighbors] of adjSet.entries()) {
          if (neighbors.size <= 1) {
            for (const v of neighbors) {
              adjSet.get(v)?.delete(u);
            }
            adjSet.delete(u);
            pruned = true;
          }
        }
      }

      // 6. DCEL Half-Edge Face Extraction
      // At each vertex u, sort neighbors by outgoing angle ascending
      const sortedNeighbors = new Map<number, Array<{ v: number; angle: number }>>();
      for (const [u, neighbors] of adjSet.entries()) {
        if (neighbors.size < 2) continue;
        const pU = vertices[u];
        const list = Array.from(neighbors).map(v => {
          const pV = vertices[v];
          return { v, angle: Math.atan2(pV.y - pU.y, pV.x - pU.x) };
        });
        list.sort((a, b) => a.angle - b.angle);
        sortedNeighbors.set(u, list);
      }

      const visitedHalfEdges = new Set<string>();
      const validFaces: Array<{ area: number; pts: Point[] }> = [];

      function signedPolygonArea(pts: Point[]): number {
        let sum = 0;
        for (let i = 0; i < pts.length; i++) {
          const p1 = pts[i];
          const p2 = pts[(i + 1) % pts.length];
          sum += p1.x * p2.y - p2.x * p1.y;
        }
        return sum * 0.5;
      }

      function evaluateCycle(cycleVerts: number[]) {
        if (cycleVerts.length < 3) return;
        const pts = cycleVerts.map(idx => ({ x: vertices[idx].x, y: vertices[idx].y }));
        const sArea = signedPolygonArea(pts);
        // Interior faces traced via left-hand rule have positive signed area (CCW)
        if (sArea > 0.05 && pointInPolygon(wx, wy, pts)) {
          validFaces.push({ area: sArea, pts });
        }
      }

      for (const [startU, nbrs] of sortedNeighbors.entries()) {
        for (const { v: startV } of nbrs) {
          const heKey = `${startU}->${startV}`;
          if (visitedHalfEdges.has(heKey)) continue;

          const path: number[] = [];
          const indexInPath = new Map<number, number>();
          let currU = startU;
          let currV = startV;
          let steps = 0;
          const maxSteps = 500;

          while (!visitedHalfEdges.has(`${currU}->${currV}`) && steps < maxSteps) {
            steps++;
            visitedHalfEdges.add(`${currU}->${currV}`);

            if (indexInPath.has(currU)) {
              const splitIdx = indexInPath.get(currU)!;
              const subCycle = path.slice(splitIdx);
              evaluateCycle(subCycle);
              // Collapse the sub-cycle from path stack
              for (let k = splitIdx; k < path.length; k++) {
                indexInPath.delete(path[k]);
              }
              path.length = splitIdx;
            }

            indexInPath.set(currU, path.length);
            path.push(currU);

            const vNbrs = sortedNeighbors.get(currV);
            if (!vNbrs || vNbrs.length < 2) break;

            // Find twin half-edge (currV -> currU) in currV's CCW-sorted outgoing list
            const twinIdx = vNbrs.findIndex(item => item.v === currU);
            if (twinIdx === -1) break;

            // Step to the next clockwise outgoing edge from currV -> currU, which is the sharpest LEFT turn for currU -> currV
            const nextEdge = vNbrs[(twinIdx - 1 + vNbrs.length) % vNbrs.length];
            currU = currV;
            currV = nextEdge.v;
          }

          if (currU === startU && path.length >= 3) {
            evaluateCycle(path);
          } else if (indexInPath.has(currU)) {
            const splitIdx = indexInPath.get(currU)!;
            evaluateCycle(path.slice(splitIdx));
          }
        }
      }

      // Combine valid DCEL faces with standalone closed candidates and return the smallest enclosing region
      const allCandidates: Array<{ area: number; pts: Point[] }> = [...validFaces];
      for (const cand of candidateClosed) {
        allCandidates.push({ area: cand.area, pts: cand.pts });
      }

      if (allCandidates.length > 0) {
        allCandidates.sort((a, b) => a.area - b.area);
        return allCandidates[0].pts;
      }

      return null;
    }

    // --- Hatch Geometry Generation ---
    function getEntityBounds(e) {
      if (e.type === 'rectangle') {
        const xMin = Math.min(e.x, e.x + e.width), xMax = Math.max(e.x, e.x + e.width);
        const yMin = Math.min(e.y, e.y + e.height), yMax = Math.max(e.y, e.y + e.height);
        return { xMin, yMin, xMax, yMax, width: xMax - xMin, height: yMax - yMin };
      }
      if (e.type === 'circle') {
        return { xMin: e.cx - e.r, yMin: e.cy - e.r, xMax: e.cx + e.r, yMax: e.cy + e.r, width: e.r * 2, height: e.r * 2 };
      }
      if (e.type === 'arc') {
        const tau=2*Math.PI, raw=e.ccw===false?e.startAngle-e.endAngle:e.endAngle-e.startAngle;
        const magnitude=Math.abs(raw)>=tau-1e-10?tau:((raw%tau)+tau)%tau;
        const arc={startAngle:e.startAngle,sweep:(e.ccw===false?-1:1)*magnitude};
        const angles=[e.startAngle,e.endAngle,...[0,Math.PI/2,Math.PI,3*Math.PI/2].filter(a=>arcContains(arc,a))];
        const xs=angles.map(a=>e.cx+e.r*Math.cos(a)),ys=angles.map(a=>e.cy+e.r*Math.sin(a));
        const xMin=Math.min(...xs),xMax=Math.max(...xs),yMin=Math.min(...ys),yMax=Math.max(...ys);
        return {xMin,xMax,yMin,yMax,width:xMax-xMin,height:yMax-yMin};
      }
      if (e.type === 'ellipse') {
        const rot = e.rotation || 0;
        const cos = Math.cos(rot), sin = Math.sin(rot);
        const hw = Math.hypot(e.rx * cos, e.ry * sin);
        const hh = Math.hypot(e.rx * sin, e.ry * cos);
        return { xMin: e.cx - hw, yMin: e.cy - hh, xMax: e.cx + hw, yMax: e.cy + hh, width: hw * 2, height: hh * 2 };
      }
      if (e.type === 'spline' && e.points && e.points.length > 0) {
        const pts = tessellateSpline(e.points, !!e.closed, 12);
        let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity;
        pts.forEach(p => {
          xMin = Math.min(xMin, p.x); yMin = Math.min(yMin, p.y);
          xMax = Math.max(xMax, p.x); yMax = Math.max(yMax, p.y);
        });
        return { xMin, yMin, xMax, yMax, width: xMax - xMin, height: yMax - yMin };
      }
      if (e.type === 'point') {
        const s = (cad.settings.pdsize || 5) * 0.5;
        return { xMin: e.x - s, yMin: e.y - s, xMax: e.x + s, yMax: e.y + s, width: s * 2, height: s * 2 };
      }
      if (e.type === 'xline' || e.type === 'ray') {
        const xMin = Math.min(e.x1, e.x2) - 25, xMax = Math.max(e.x1, e.x2) + 25;
        const yMin = Math.min(e.y1, e.y2) - 25, yMax = Math.max(e.y1, e.y2) + 25;
        return { xMin, yMin, xMax, yMax, width: xMax - xMin, height: yMax - yMin };
      }
      if (e.type === 'polyline' && e.points && e.points.length > 0) {
        let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity;
        const extrema=e.points.map(p=>({...p}));
        for(const edge of pathEdges(e))if(edge.arc)for(const angle of [0,Math.PI/2,Math.PI,Math.PI*1.5])if(arcContains(edge.arc,angle))extrema.push({x:edge.arc.cx+edge.arc.r*Math.cos(angle),y:edge.arc.cy+edge.arc.r*Math.sin(angle)});
        extrema.forEach(p => {
          xMin = Math.min(xMin, p.x); yMin = Math.min(yMin, p.y);
          xMax = Math.max(xMax, p.x); yMax = Math.max(yMax, p.y);
        });
        return { xMin, yMin, xMax, yMax, width: xMax - xMin, height: yMax - yMin };
      }
      if (e.type === 'line') {
        const xMin = Math.min(e.x1, e.x2), xMax = Math.max(e.x1, e.x2);
        const yMin = Math.min(e.y1, e.y2), yMax = Math.max(e.y1, e.y2);
        return { xMin, yMin, xMax, yMax, width: xMax - xMin, height: yMax - yMin };
      }
      if (e.type === 'dimension') {
        const pad=e.textHeight || cad.settings.dimStyle?.textHeight || 11;
        if (e.dimType === 'radial' || e.dimType === 'diameter' || e.dimType === 'angular' || e.dimType === 'arclength') {
          const r = (e.r !== undefined && e.r > 0 ? e.r : 10) + Math.abs(e.offsetDist || pad) + pad;
          const cx = e.cx !== undefined ? e.cx : 0, cy = e.cy !== undefined ? e.cy : 0;
          return { xMin: cx - r, yMin: cy - r, xMax: cx + r, yMax: cy + r, width: r * 2, height: r * 2 };
        }
        const geom = getDimensionGeometry(e);
        if (geom) {
          const xMin = Math.min(geom.p1.x, geom.p2.x, geom.d1.x, geom.d2.x) - pad;
          const xMax = Math.max(geom.p1.x, geom.p2.x, geom.d1.x, geom.d2.x) + pad;
          const yMin = Math.min(geom.p1.y, geom.p2.y, geom.d1.y, geom.d2.y) - pad;
          const yMax = Math.max(geom.p1.y, geom.p2.y, geom.d1.y, geom.d2.y) + pad;
          return { xMin, yMin, xMax, yMax, width: xMax - xMin, height: yMax - yMin };
        }
        if (e.x1 !== undefined && e.x2 !== undefined && e.y1 !== undefined && e.y2 !== undefined) {
          const xMin = Math.min(e.x1, e.x2) - pad, xMax = Math.max(e.x1, e.x2) + pad;
          const yMin = Math.min(e.y1, e.y2) - pad, yMax = Math.max(e.y1, e.y2) + pad;
          return { xMin, yMin, xMax, yMax, width: xMax - xMin, height: yMax - yMin };
        }
        return { xMin: -50, yMin: -50, xMax: 50, yMax: 50, width: 100, height: 100 };
      }
      if (e.type === 'text') {
        const h = e.height || 10;
        const w = (e.text ? e.text.length : 4) * h * 0.6;
        return { xMin: e.x, yMin: e.y, xMax: e.x + w, yMax: e.y + h, width: w, height: h };
      }
      if (e.type === 'hatch') {
        const loops = getHatchPolygons(e);
        if (loops.length > 0) {
          let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity;
          loops.forEach(poly => {
            poly.forEach(p => {
              xMin = Math.min(xMin, p.x); yMin = Math.min(yMin, p.y);
              xMax = Math.max(xMax, p.x); yMax = Math.max(yMax, p.y);
            });
          });
          return { xMin, yMin, xMax, yMax, width: xMax - xMin, height: yMax - yMin };
        }
        const bound = cad.entities.find(b => b.id === e.boundaryId);
        if (bound) return getEntityBounds(bound);
      }
      if (e.type === 'insert') {
        const parts=expandBlockGeometry([e],cad.blocks).map(getEntityBounds);
        if(!parts.length)return {xMin:e.x,yMin:e.y,xMax:e.x,yMax:e.y,width:0,height:0};
        const xMin=Math.min(...parts.map(b=>b.xMin)),xMax=Math.max(...parts.map(b=>b.xMax)),yMin=Math.min(...parts.map(b=>b.yMin)),yMax=Math.max(...parts.map(b=>b.yMax));
        return {xMin,yMin,xMax,yMax,width:xMax-xMin,height:yMax-yMin};
      }
      if (e.type === 'leader') {
        if (!e.points || e.points.length === 0) return { xMin: 0, yMin: 0, xMax: 10, yMax: 10, width: 10, height: 10 };
        let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity;
        e.points.forEach(p => {
          xMin = Math.min(xMin, p.x); yMin = Math.min(yMin, p.y);
          xMax = Math.max(xMax, p.x); yMax = Math.max(yMax, p.y);
        });
        const h = e.textHeight || 11;
        const w = (e.text ? e.text.length : 6) * h * 0.6;
        const last = e.points[e.points.length - 1];
        xMax = Math.max(xMax, last.x + w + 10);
        xMin = Math.min(xMin, last.x - w - 10);
        yMax = Math.max(yMax, last.y + h + 5);
        yMin = Math.min(yMin, last.y - h - 5);
        return { xMin: xMin - 5, yMin: yMin - 5, xMax: xMax + 5, yMax: yMax + 5, width: xMax - xMin + 10, height: yMax - yMin + 10 };
      }
      return { xMin: 0, yMin: 0, xMax: 10, yMax: 10, width: 10, height: 10 };
    }

    function generateHatchLines(hatchEnt) {
      const loops = getHatchPolygons(hatchEnt);
      const bound = hatchEnt.boundaryId ? cad.entities.find(e => e.id === hatchEnt.boundaryId) : null;
      if (loops.length === 0 && !bound) return [];

      const bb = getEntityBounds(hatchEnt);
      const lines = [];
      const pattern = hatchEnt.pattern || 'ANSI31';
      const spacing = Math.max(1e-12, hatchEnt.scale || 8, Math.hypot(bb.width,bb.height)/10000);
      const rad = ((hatchEnt.angle || 45) * Math.PI) / 180;

      if (pattern === 'SOLID') {
        return [];
      }

      const diag = Math.hypot(bb.width, bb.height) * 1.5;
      const cx = (bb.xMin + bb.xMax) / 2, cy = (bb.yMin + bb.yMax) / 2;
      const cos = Math.cos(rad), sin = Math.sin(rad);

      // Clip line against all polygon boundaries of the hatch
      function addClippedLine(x1, y1, x2, y2) {
        if (loops.length > 0) {
          loops.forEach(poly => {
            if (!poly || poly.length < 3) return;
            const inters = [];
            for (let i = 0; i < poly.length; i++) {
              const next = poly[(i + 1) % poly.length];
              const hit = lineLineIntersection(x1, y1, x2, y2, poly[i].x, poly[i].y, next.x, next.y);
              if (hit) inters.push(hit);
            }
            if (inters.length >= 2) {
              const ldx = x2 - x1, ldy = y2 - y1;
              inters.sort((a, b) => ((a.x - x1) * ldx + (a.y - y1) * ldy) - ((b.x - x1) * ldx + (b.y - y1) * ldy));
              for (let k = 0; k < inters.length - 1; k += 2) {
                lines.push({ x1: inters[k].x, y1: inters[k].y, x2: inters[k + 1].x, y2: inters[k + 1].y });
              }
            }
          });
        } else if (bound && bound.type === 'circle') {
          const d = pointToSegmentDistance(bound.cx, bound.cy, x1, y1, x2, y2);
          if (d < bound.r) {
            const halfChord = Math.sqrt(bound.r * bound.r - d * d);
            const ldx = x2 - x1, ldy = y2 - y1, len = Math.hypot(ldx, ldy);
            const ux = ldx / len, uy = ldy / len;
            const t = (bound.cx - x1) * ux + (bound.cy - y1) * uy;
            const px = x1 + t * ux, py = y1 + t * uy;
            lines.push({ x1: px - ux * halfChord, y1: py - uy * halfChord, x2: px + ux * halfChord, y2: py + uy * halfChord });
          }
        } else {
          lines.push({ x1, y1, x2, y2 });
        }
      }

      const count = Math.ceil(diag / spacing);
      for (let i = -count; i <= count; i++) {
        const offset = i * spacing;
        const px = cx - sin * offset;
        const py = cy + cos * offset;
        const lx1 = px - cos * diag, ly1 = py - sin * diag;
        const lx2 = px + cos * diag, ly2 = py + sin * diag;
        addClippedLine(lx1, ly1, lx2, ly2);

        if (pattern === 'ANSI32' || pattern === 'CROSS' || pattern === 'NET') {
          const qx = cx - cos * offset, qy = cy - sin * offset;
          const kx1 = qx + sin * diag, ky1 = qy - cos * diag;
          const kx2 = qx - sin * diag, ky2 = qy + cos * diag;
          addClippedLine(kx1, ky1, kx2, ky2);
        }
      }

      return lines;
    }

    // --- Explode Engine ---
    function explodeEntity(ent) {
      if (ent.type === 'insert') {
        let count=0;
        const valid=(name:string,seen=new Set<string>(),depth=0):boolean=>{
          const def=cad.blocks[name];if(!def||seen.has(name)||depth>16||!Array.isArray(def.entities))return false;
          const next=new Set([...seen,name]);
          return def.entities.every(child=>++count<=20000&&(child.type!=='insert'||valid(child.blockName,next,depth+1)));
        };
        if(!valid(ent.blockName))return null;
        return expandBlockGeometry([ent],cad.blocks).map(child=>({...child,id:uid(),color:child.color||ent.color}));
      }
      if (ent.type === 'rectangle') {
        const x1 = ent.x, y1 = ent.y;
        const x2 = ent.x + ent.width, y2 = ent.y + ent.height;
        return [
          createLine(x1, y1, x2, y1, ent.layer, ent.lineType),
          createLine(x2, y1, x2, y2, ent.layer, ent.lineType),
          createLine(x2, y2, x1, y2, ent.layer, ent.lineType),
          createLine(x1, y2, x1, y1, ent.layer, ent.lineType)
        ];
      }
      if (ent.type === 'polyline') {
        return pathEdges(ent).map(edge=>edge.arc?{...ent,...edge.arc,id:uid(),type:'arc'}:{...ent,id:uid(),type:'line',x1:edge.a.x,y1:edge.a.y,x2:edge.b.x,y2:edge.b.y});
      }
      if (ent.type === 'spline' && ent.points && ent.points.length > 1) {
        const tess = tessellateSpline(ent.points, !!ent.closed, 12);
        const lines = [];
        for (let i = 0; i < tess.length - 1; i++) {
          lines.push(createLine(tess[i].x, tess[i].y, tess[i + 1].x, tess[i + 1].y, ent.layer, ent.lineType));
        }
        return lines;
      }
      if (ent.type === 'hatch') {
        const hatchLines = generateHatchLines(ent);
        return hatchLines.map(l => createLine(l.x1, l.y1, l.x2, l.y2, ent.layer, 'continuous'));
      }
      return null;
    }


    function findEntityDragAnchor(ent, wx, wy) {
      if (!ent) return { x: wx, y: wy };
      const tol = 16 / cad.viewport.zoom;
      const candidates = [];

      if (ent.type === 'line' || ent.type === 'xline' || ent.type === 'ray') {
        candidates.push({ x: ent.x1, y: ent.y1 });
        candidates.push({ x: ent.x2, y: ent.y2 });
        candidates.push({ x: (ent.x1 + ent.x2) / 2, y: (ent.y1 + ent.y2) / 2 });
      } else if (ent.type === 'rectangle') {
        candidates.push({ x: ent.x, y: ent.y });
        candidates.push({ x: ent.x + ent.width, y: ent.y });
        candidates.push({ x: ent.x + ent.width, y: ent.y + ent.height });
        candidates.push({ x: ent.x, y: ent.y + ent.height });
        candidates.push({ x: ent.x + ent.width / 2, y: ent.y });
        candidates.push({ x: ent.x + ent.width, y: ent.y + ent.height / 2 });
        candidates.push({ x: ent.x + ent.width / 2, y: ent.y + ent.height });
        candidates.push({ x: ent.x, y: ent.y + ent.height / 2 });
        candidates.push({ x: ent.x + ent.width / 2, y: ent.y + ent.height / 2 });
      } else if (ent.type === 'circle') {
        candidates.push({ x: ent.cx, y: ent.cy });
        candidates.push({ x: ent.cx + ent.r, y: ent.cy });
        candidates.push({ x: ent.cx - ent.r, y: ent.cy });
        candidates.push({ x: ent.cx, y: ent.cy + ent.r });
        candidates.push({ x: ent.cx, y: ent.cy - ent.r });
      } else if (ent.type === 'ellipse') {
        const rot = ent.rotation || 0;
        const cos = Math.cos(rot), sin = Math.sin(rot);
        candidates.push({ x: ent.cx, y: ent.cy });
        candidates.push({ x: ent.cx + ent.rx * cos, y: ent.cy + ent.rx * sin });
        candidates.push({ x: ent.cx - ent.rx * cos, y: ent.cy - ent.rx * sin });
        candidates.push({ x: ent.cx - ent.ry * sin, y: ent.cy + ent.ry * cos });
        candidates.push({ x: ent.cx + ent.ry * sin, y: ent.cy - ent.ry * cos });
      } else if (ent.type === 'arc') {
        candidates.push({ x: ent.cx, y: ent.cy });
        candidates.push({ x: ent.cx + ent.r * Math.cos(ent.startAngle), y: ent.cy + ent.r * Math.sin(ent.startAngle) });
        candidates.push({ x: ent.cx + ent.r * Math.cos(ent.endAngle), y: ent.cy + ent.r * Math.sin(ent.endAngle) });
        const midA = (ent.startAngle + ent.endAngle) / 2;
        candidates.push({ x: ent.cx + ent.r * Math.cos(midA), y: ent.cy + ent.r * Math.sin(midA) });
      } else if (ent.type === 'polyline' || ent.type === 'spline') {
        ent.points.forEach((p, idx) => {
          candidates.push({ x: p.x, y: p.y });
          if (idx < ent.points.length - 1) {
            const next = ent.points[idx + 1];
            candidates.push({ x: (p.x + next.x) / 2, y: (p.y + next.y) / 2 });
          }
        });
      } else if (ent.type === 'text' || ent.type === 'insert' || ent.type === 'point') {
        candidates.push({ x: ent.x, y: ent.y });
      } else if (ent.type === 'dimension') {
        const geom = getDimensionGeometry(ent);
        if (geom) {
          candidates.push({ x: ent.x1, y: ent.y1 });
          candidates.push({ x: ent.x2, y: ent.y2 });
          candidates.push({ x: geom.d1.x, y: geom.d1.y });
          candidates.push({ x: geom.d2.x, y: geom.d2.y });
          candidates.push({ x: geom.textCenter.x, y: geom.textCenter.y });
        } else if (ent.cx !== undefined && ent.cy !== undefined) {
          candidates.push({ x: ent.cx, y: ent.cy });
        }
      } else if (ent.type === 'hatch') {
        const poly = getHatchPolygon(ent);
        if (poly && poly.length >= 3) {
          let sumX = 0, sumY = 0;
          poly.forEach(p => {
            candidates.push({ x: p.x, y: p.y });
            sumX += p.x; sumY += p.y;
          });
          candidates.push({ x: sumX / poly.length, y: sumY / poly.length });
        }
      }

      let closest = null, minD = tol;
      candidates.forEach(c => {
        const d = dist(wx, wy, c.x, c.y);
        if (d < minD) {
          minD = d;
          closest = c;
        }
      });

      if (closest) return { x: closest.x, y: closest.y };

      if (ent.type === 'line') {
        const proj = projectPointOntoSegment(wx, wy, ent.x1, ent.y1, ent.x2, ent.y2);
        if (proj) return proj;
      } else if (ent.type === 'circle') {
        const ang = Math.atan2(wy - ent.cy, wx - ent.cx);
        return { x: ent.cx + ent.r * Math.cos(ang), y: ent.cy + ent.r * Math.sin(ang) };
      }

      return { x: wx, y: wy };
    }


    // --- Comprehensive AISC Shapes Database v16.0 Structural Steel & Engineering Library ---
    // Populated from src/data/steel.ts (AISC Shapes Database v16.0)
    const wShapesMap: Record<string, any> = {};
    const hssRectMap: Record<string, any> = {};
    const pipeMap: Record<string, any> = {};
    const channelsMap: Record<string, any> = {};
    const anglesMap: Record<string, any> = {};
    const teesMap: Record<string, any> = {};

    Object.entries(STEEL_CATALOG).forEach(([_categoryKey, list]) => {
      list.forEach((spec) => {
        const key = spec.name;
        if (spec.category === 'W') {
          wShapesMap[key] = {
            name: spec.name,
            d: spec.d, bf: spec.bf, tw: spec.tw, tf: spec.tf, kdes: spec.tf,
            A: spec.A, W: 0,
            desc: `AISC v16.0 Wide Flange (${spec.A} in²)`
          };
        } else if (spec.category === 'HSS') {
          hssRectMap[key] = {
            name: spec.name,
            B: spec.bf, H: spec.d, Ht: spec.d, t: spec.tw, tdes: spec.tw,
            A: spec.A, W: 0,
            desc: `AISC v16.0 Hollow Structural Section (${spec.A} in²)`
          };
        } else if (spec.category === 'PIPE') {
          pipeMap[key] = {
            name: spec.name,
            OD: spec.d, t: spec.tw, tdes: spec.tw, ID: (spec.d || 0) - 2 * (spec.tw || 0),
            A: spec.A, W: 0,
            desc: `AISC v16.0 Structural Pipe (${spec.A} in²)`
          };
        } else if (spec.category === 'C') {
          channelsMap[key] = {
            name: spec.name,
            d: spec.d, bf: spec.bf, tw: spec.tw, tf: spec.tf, kdes: spec.tf,
            A: spec.A, W: 0,
            desc: `AISC v16.0 American Standard Channel (${spec.A} in²)`
          };
        } else if (spec.category === 'L') {
          anglesMap[key] = {
            name: spec.name,
            L1: spec.bf, L2: spec.d, d: spec.d, b: spec.bf, t: spec.tw,
            A: spec.A, W: 0,
            desc: `AISC v16.0 Structural Angle (${spec.A} in²)`
          };
        } else if (spec.category === 'WT') {
          teesMap[key] = {
            name: spec.name,
            d: spec.d, bf: spec.bf, tw: spec.tw, tf: spec.tf, kdes: spec.tf,
            A: spec.A, W: 0,
            desc: `AISC v16.0 Structural Tee (${spec.A} in²)`
          };
        }
      });
    });

    cad.steelLibrary = {
      w_shapes: wShapesMap,
      hss_rect: hssRectMap,
      pipe: pipeMap,
      channels: channelsMap,
      angles: anglesMap,
      tees: teesMap,
      details: {
        'BASEPLATE_14x14': { name: 'Baseplate 14"x14"', width: 14, height: 14, boltPitch: 10, boltDia: 1.0, desc: 'Column Baseplate with 4 Anchor Bolts & Centerlines' },
        'CLIP_ANGLE_2L': { name: 'Beam Clip Angle', L: 4, t: 0.375, height: 8.5, desc: 'Beam-to-Column Double Clip Angle Shear Connection' },
        'FLANGE_SPLICE': { name: 'Bolted Splice', width: 8, height: 16, bolts: 8, desc: 'Standard Bolted Beam Splice Plates' },
        'REBAR_HOOK_90': { name: 'Rebar #5 Hook 90°', barDia: 0.625, hookLen: 8, barLen: 24, desc: 'Standard Structural Rebar with 90° Bend Hook' },
        'REBAR_HOOK_180': { name: 'Rebar #5 Stirrup 180°', barDia: 0.625, hookLen: 6, barLen: 20, desc: 'Standard Deformed Rebar with 180° Stirrup Hook' }
      },
      fasteners: {
        'BOLT_A325_3/4': { name: 'Bolt A325 3/4"', dia: 0.75, headWidth: 1.25, length: 3.0, desc: 'AISC Standard High-Strength Hex Bolt with Nut & Washer' },
        'WELD_FILLET_ARROW': { name: 'Fillet Weld Symbol', size: 0.25, desc: 'AWS A2.4 Standard Fillet Weld Callout Symbol' },
        'ELEV_MARKER': { name: 'Elevation Marker', size: 1.5, desc: 'Architectural / Civil Elevation Datum Target Symbol' },
        'GRID_BUBBLE': { name: 'Grid Line Bubble', radius: 1.5, text: 'A1', desc: 'Structural Column Grid Line Bubble with Centerlines' },
        'NORTH_ARROW_PRO': { name: 'North Compass Arrow', radius: 2.0, desc: 'Architectural & Civil Drawing North Arrow' }
      }
    };

    // --- Generate Vector Entities for Any Steel Profile or Engineering Item ---
    function generateSteelProfileEntities(cat, key, unitMode = 'in', basePointPos = 'center') {
      const data = cad.steelLibrary[cat]?.[key] || STEEL_CATALOG[key];
      if (!data) return [];

      // Determine unit scale factor
      let S = 1.0;
      if (unitMode === 'auto') {
        if (cad.settings.units === 'mm') S = 25.4;
        else if (cad.settings.units === 'm') S = 0.0254;
        else if (cad.settings.units === 'ft') S = 1.0 / 12.0;
        else S = 1.0;
      } else if (unitMode === 'mm') {
        S = 25.4;
      } else if (unitMode === 'in') {
        S = 1.0;
      }

      const layerOut = 'layer_outline', layerCenter = 'layer_center';
      const entities = [];

      // Helper to shift points according to basePointPos
      function applyBaseOffset(ents, totalW, totalH, offX, offY) {
        let dx = 0, dy = 0;
        if (basePointPos === 'center') {
          dx = -offX; dy = -offY;
        } else if (basePointPos === 'top_center') {
          dx = -offX; dy = -offY - totalH / 2;
        } else if (basePointPos === 'bottom_center') {
          dx = -offX; dy = -offY + totalH / 2;
        } else if (basePointPos === 'bottom_left') {
          dx = -offX + totalW / 2; dy = -offY + totalH / 2;
        }
        ents.forEach(e => {
          if (e.x !== undefined) e.x += dx;
          if (e.y !== undefined) e.y += dy;
          if (e.x1 !== undefined) { e.x1 += dx; e.y1 += dy; e.x2 += dx; e.y2 += dy; }
          if (e.cx !== undefined) { e.cx += dx; e.cy += dy; }
          if (e.points) e.points.forEach(p => { p.x += dx; p.y += dy; });
        });
        return ents;
      }

      if (cat === 'w_shapes') {
        const d = data.d * S, bf = data.bf * S;
        const pts = buildWShapeOutline(data, S);
        entities.push({ type: 'polyline', closed: true, points: pts, layer: layerOut, lineWidth: 0.50, lineType: 'continuous' });
        const ext = 8 * (S > 5 ? 1 : 0.2);
        entities.push({ type: 'line', x1: 0, y1: -d / 2 - ext, x2: 0, y2: d / 2 + ext, layer: layerCenter, lineWidth: 0.18, lineType: 'center' });
        entities.push({ type: 'line', x1: -bf / 2 - ext, y1: 0, x2: bf / 2 + ext, y2: 0, layer: layerCenter, lineWidth: 0.18, lineType: 'center' });
        return applyBaseOffset(entities, bf, d, 0, 0);

      } else if (cat === 'hss_rect') {
        const B = (data.B || data.bf) * S, H = (data.H || data.Ht) * S, t = (data.t || data.tdes) * S;
        const rOut = Math.min(2.0 * t, Math.min(B, H) * 0.25);
        const rIn = Math.max(0.1 * t, rOut - t);
        const outerPts = roundedRectOutline(B, H, rOut);
        const innerPts = roundedRectOutline(B - 2 * t, H - 2 * t, rIn);
        entities.push({ type: 'polyline', closed: true, points: outerPts, layer: layerOut, lineWidth: 0.50, lineType: 'continuous' });
        entities.push({ type: 'polyline', closed: true, points: innerPts, layer: layerOut, lineWidth: 0.35, lineType: 'continuous' });
        const ext = 6 * (S > 5 ? 1 : 0.2);
        entities.push({ type: 'line', x1: 0, y1: -H / 2 - ext, x2: 0, y2: H / 2 + ext, layer: layerCenter, lineWidth: 0.18, lineType: 'center' });
        entities.push({ type: 'line', x1: -B / 2 - ext, y1: 0, x2: B / 2 + ext, y2: 0, layer: layerCenter, lineWidth: 0.18, lineType: 'center' });
        return applyBaseOffset(entities, B, H, 0, 0);

      } else if (cat === 'pipe') {
        const ro = (data.OD / 2) * S;
        const ri = ((data.ID !== undefined ? data.ID : (data.OD - 2 * data.tdes)) / 2) * S;
        entities.push({ type: 'circle', cx: 0, cy: 0, r: ro, layer: layerOut, lineWidth: 0.50, lineType: 'continuous' });
        entities.push({ type: 'circle', cx: 0, cy: 0, r: ri, layer: layerOut, lineWidth: 0.35, lineType: 'continuous' });
        const ext = ro * 1.25;
        entities.push({ type: 'line', x1: -ext, y1: 0, x2: ext, y2: 0, layer: layerCenter, lineWidth: 0.18, lineType: 'center' });
        entities.push({ type: 'line', x1: 0, y1: -ext, x2: 0, y2: ext, layer: layerCenter, lineWidth: 0.18, lineType: 'center' });
        return applyBaseOffset(entities, ro * 2, ro * 2, 0, 0);

      } else if (cat === 'channels') {
        const d = data.d * S, bf = data.bf * S;
        const pts = buildChannelOutline(data, S).map(p => ({ x: p.x + bf / 2, y: p.y }));
        entities.push({ type: 'polyline', closed: true, points: pts, layer: layerOut, lineWidth: 0.50, lineType: 'continuous' });
        const ext = 6 * (S > 5 ? 1 : 0.2);
        entities.push({ type: 'line', x1: bf / 2, y1: -d / 2 - ext, x2: bf / 2, y2: d / 2 + ext, layer: layerCenter, lineWidth: 0.18, lineType: 'center' });
        return applyBaseOffset(entities, bf, d, bf / 2, 0);

      } else if (cat === 'angles') {
        const L1 = (data.L1 || data.b) * S, L2 = (data.L2 || data.d) * S;
        const pts = buildAngleOutline({ ...data, d: data.L2 || data.d, b: data.L1 || data.b, t: data.t } as any, S);
        entities.push({ type: 'polyline', closed: true, points: pts, layer: layerOut, lineWidth: 0.50, lineType: 'continuous' });
        return applyBaseOffset(entities, L2, L1, 0, 0);

      } else if (cat === 'tees') {
        const d = data.d * S, bf = data.bf * S;
        const pts = buildWTOutline(data, S).map(p => ({ x: p.x, y: p.y - d / 2 }));
        entities.push({ type: 'polyline', closed: true, points: pts, layer: layerOut, lineWidth: 0.50, lineType: 'continuous' });
        const ext = 6 * (S > 5 ? 1 : 0.2);
        entities.push({ type: 'line', x1: 0, y1: ext, x2: 0, y2: -d - ext, layer: layerCenter, lineWidth: 0.18, lineType: 'center' });
        return applyBaseOffset(entities, bf, d, 0, -d / 2);

      } else if (cat === 'details') {
        if (key.includes('BASEPLATE')) {
          const W = data.width * S, H = data.height * S, P = data.boltPitch * S, br = (data.boltDia / 2) * S;
          entities.push({ type: 'rectangle', x: -W / 2, y: -H / 2, width: W, height: H, layer: layerOut, lineWidth: 0.60, lineType: 'continuous' });
          // 4 Anchor bolts
          entities.push({ type: 'circle', cx: -P / 2, cy: -P / 2, r: br, layer: layerOut, lineWidth: 0.35, lineType: 'continuous' });
          entities.push({ type: 'circle', cx: P / 2, cy: -P / 2, r: br, layer: layerOut, lineWidth: 0.35, lineType: 'continuous' });
          entities.push({ type: 'circle', cx: P / 2, cy: P / 2, r: br, layer: layerOut, lineWidth: 0.35, lineType: 'continuous' });
          entities.push({ type: 'circle', cx: -P / 2, cy: P / 2, r: br, layer: layerOut, lineWidth: 0.35, lineType: 'continuous' });
          // Crosshair centerlines
          entities.push({ type: 'line', x1: -W / 2 - 8, y1: 0, x2: W / 2 + 8, y2: 0, layer: layerCenter, lineWidth: 0.18, lineType: 'center' });
          entities.push({ type: 'line', x1: 0, y1: -H / 2 - 8, x2: 0, y2: H / 2 + 8, layer: layerCenter, lineWidth: 0.18, lineType: 'center' });
          return applyBaseOffset(entities, W, H, 0, 0);
        } else if (key.includes('REBAR')) {
          const bl = data.barLen * S, hl = data.hookLen * S;
          entities.push({ type: 'line', x1: 0, y1: 0, x2: bl, y2: 0, layer: layerOut, lineWidth: 0.70, lineType: 'continuous' });
          entities.push({ type: 'arc', cx: bl, cy: hl / 2, r: hl / 2, startAngle: -Math.PI / 2, endAngle: 0, ccw: false, layer: layerOut, lineWidth: 0.70, lineType: 'continuous' });
          entities.push({ type: 'line', x1: bl + hl / 2, y1: hl / 2, x2: bl + hl / 2, y2: hl, layer: layerOut, lineWidth: 0.70, lineType: 'continuous' });
          return applyBaseOffset(entities, bl + hl, hl, bl / 2, hl / 2);
        } else {
          // Generic Detail / Splice
          const W = 8 * S, H = 16 * S;
          entities.push({ type: 'rectangle', x: -W / 2, y: -H / 2, width: W, height: H, layer: layerOut, lineWidth: 0.50, lineType: 'continuous' });
          for (let y = -H / 2 + 2 * S; y <= H / 2 - 2 * S; y += 4 * S) {
            entities.push({ type: 'circle', cx: -W / 4, cy: y, r: 0.4 * S, layer: layerOut, lineWidth: 0.30, lineType: 'continuous' });
            entities.push({ type: 'circle', cx: W / 4, cy: y, r: 0.4 * S, layer: layerOut, lineWidth: 0.30, lineType: 'continuous' });
          }
          return applyBaseOffset(entities, W, H, 0, 0);
        }

      } else if (cat === 'fasteners') {
        if (key.includes('BOLT')) {
          const d = data.dia * S, hw = data.headWidth * S, L = data.length * S;
          entities.push({ type: 'rectangle', x: -hw / 2, y: 0, width: hw, height: d * 0.7, layer: layerOut, lineWidth: 0.50, lineType: 'continuous' });
          entities.push({ type: 'rectangle', x: -d / 2, y: d * 0.7, width: d, height: L, layer: layerOut, lineWidth: 0.40, lineType: 'continuous' });
          entities.push({ type: 'line', x1: 0, y1: -4, x2: 0, y2: L + d * 0.7 + 4, layer: layerCenter, lineWidth: 0.18, lineType: 'center' });
          return applyBaseOffset(entities, hw, L + d * 0.7, 0, (L + d * 0.7) / 2);
        } else if (key.includes('WELD')) {
          const s = 1.5 * S;
          entities.push({ type: 'line', x1: 0, y1: 0, x2: 4 * s, y2: 0, layer: layerOut, lineWidth: 0.35, lineType: 'continuous' });
          entities.push({ type: 'line', x1: 0, y1: 0, x2: -2 * s, y2: -2 * s, layer: layerOut, lineWidth: 0.35, lineType: 'continuous' });
          entities.push({ type: 'line', x1: 1.5 * s, y1: 0, x2: 1.5 * s, y2: s, layer: layerOut, lineWidth: 0.35, lineType: 'continuous' });
          entities.push({ type: 'line', x1: 1.5 * s, y1: s, x2: 2.5 * s, y2: 0, layer: layerOut, lineWidth: 0.35, lineType: 'continuous' });
          entities.push({ type: 'line', x1: 4 * s, y1: s * 0.5, x2: 4.8 * s, y2: 0, layer: layerOut, lineWidth: 0.35, lineType: 'continuous' });
          entities.push({ type: 'line', x1: 4 * s, y1: -s * 0.5, x2: 4.8 * s, y2: 0, layer: layerOut, lineWidth: 0.35, lineType: 'continuous' });
          return applyBaseOffset(entities, 7 * s, 3 * s, 2 * s, 0);
        } else if (key.includes('ELEV')) {
          const s = data.size * S;
          entities.push({ type: 'polyline', closed: true, points: [{ x: 0, y: 0 }, { x: -s, y: s }, { x: s, y: s }], layer: layerOut, lineWidth: 0.45, lineType: 'continuous' });
          entities.push({ type: 'line', x1: -s * 1.5, y1: s, x2: s * 1.5, y2: s, layer: layerOut, lineWidth: 0.35, lineType: 'continuous' });
          entities.push({ type: 'text', x: -s * 0.8, y: s * 1.3, text: 'EL. +0.00', height: s * 0.6, rotation: 0, layer: 'layer_annotations' });
          return applyBaseOffset(entities, s * 3, s * 2, 0, s / 2);
        } else if (key.includes('GRID')) {
          const r = data.radius * S;
          entities.push({ type: 'circle', cx: 0, cy: 0, r: r, layer: layerOut, lineWidth: 0.45, lineType: 'continuous' });
          entities.push({ type: 'line', x1: 0, y1: -r, x2: 0, y2: -r * 3, layer: layerCenter, lineWidth: 0.20, lineType: 'center' });
          entities.push({ type: 'text', x: -r * 0.35, y: -r * 0.3, text: '1', height: r * 0.9, rotation: 0, layer: 'layer_annotations' });
          return applyBaseOffset(entities, r * 2, r * 3, 0, 0);
        } else {
          // North Arrow Pro
          const r = (data.radius || 2) * S;
          entities.push({ type: 'circle', cx: 0, cy: 0, r: r, layer: layerOut, lineWidth: 0.40, lineType: 'continuous' });
          entities.push({ type: 'polyline', closed: true, points: [{ x: -r * 0.25, y: 0 }, { x: 0, y: r * 1.3 }, { x: r * 0.25, y: 0 }], layer: layerOut, lineWidth: 0.50, lineType: 'continuous' });
          entities.push({ type: 'text', x: -r * 0.2, y: r * 1.5, text: 'N', height: r * 0.5, rotation: 0, layer: 'layer_annotations' });
          return applyBaseOffset(entities, r * 2, r * 3, 0, 0);
        }
      }

      return entities;
    }



    // --- Drawing Stroke Styling ---
    function setupStrokeStyle(ctx, ent, isSelected) {
      const layer = getLayer(ent.layer);
      if (!layer.visible || layer.frozen) return false;

      // Locked layers render dimmed (~45% opacity) like AutoCAD
      ctx.globalAlpha = layer.locked ? 0.45 : 1.0;

      // Independent Linetype (Entity-level overrides Layer-level)
      const ltype = (ent.lineType && ent.lineType !== 'ByLayer') ? ent.lineType : layer.lineType;
      const entScale = (ent.lineTypeScale !== undefined && ent.lineTypeScale !== null && Number.isFinite(ent.lineTypeScale) && ent.lineTypeScale > 0) ? ent.lineTypeScale : 1.0;
      const globalScale = (cad.settings && cad.settings.ltscale > 0) ? cad.settings.ltscale : 1.0;
      const s = entScale * globalScale;

      let baseDash = [];
      if (ltype === 'dashed') baseDash = [8, 6];
      else if (ltype === 'center') baseDash = [16, 4, 4, 4];
      else if (ltype === 'phantom') baseDash = [18, 4, 4, 4, 4, 4];
      else if (ltype === 'dotted') baseDash = [3, 4];
      else if (ltype === 'dashdot') baseDash = [12, 4, 3, 4];

      // Color & Selection highlighting (DASHED in AutoCAD style)
      if (isSelected) {
        ctx.strokeStyle = '#00e5ff';
        ctx.fillStyle = '#00e5ff';
        ctx.shadowColor = 'rgba(0, 229, 255, 0.7)';
        ctx.shadowBlur = 6;
        if (baseDash.length > 0) {
          ctx.setLineDash(baseDash.map(v => Math.max(0.5, v * s)));
        } else {
          ctx.setLineDash([6, 4]); // AutoCAD signature dashed highlight for continuous lines
        }
      } else {
        let baseCol = (ent.color && ent.color !== 'ByLayer') ? ent.color : layer.color;
        // AutoCAD Color 7 Behavior: White on dark canvas, Black on white paper/canvas!
        if (cad.theme === 'light' || ctx._isExportWhite) {
          if (baseCol === '#ffffff' || baseCol.toLowerCase() === '#fff' || baseCol.toLowerCase() === 'white') {
            baseCol = '#0f172a'; // Crisp Black for white paper
          } else if (baseCol === '#00e5ff') {
            baseCol = '#0284c7'; // Darker cyan for high contrast on white
          } else if (baseCol === '#f59e0b') {
            baseCol = '#d97706'; // Darker amber for readability on white
          }
        }
        ctx.strokeStyle = baseCol;
        ctx.fillStyle = baseCol;
        ctx.shadowBlur = 0;

        if (baseDash.length > 0) {
          ctx.setLineDash(baseDash.map(v => Math.max(0.5, v * s)));
        } else {
          ctx.setLineDash([]);
        }
      }

      // Lineweight
      if (cad.settings.showLineweights) {
        const weight = (ent.lineWidth !== null && ent.lineWidth !== undefined && ent.lineWidth !== 'ByLayer') ? ent.lineWidth : layer.lineWidth;
        ctx.lineWidth = Math.max(1, weight * 4.5);
      } else {
        ctx.lineWidth = 1;
      }
      return true;
    }

    // --- Entity Rendering ---
    function renderEntity(ctx, ent, isSelected) {
      ent=annotationPreview(ent);
      if (!setupStrokeStyle(ctx, ent, isSelected)) return;

      if (ent.type === 'line') {
        const s1 = worldToScreen(ent.x1, ent.y1), s2 = worldToScreen(ent.x2, ent.y2);
        ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
      } else if (ent.type === 'polyline') {
        const edges=pathEdges(ent);if(!edges.length)return;ctx.beginPath();const start=worldToScreen(edges[0].a.x,edges[0].a.y);ctx.moveTo(start.x,start.y);
        for(const edge of edges){if(edge.arc){const a=edge.arc,c=worldToScreen(a.cx,a.cy);ctx.arc(c.x,c.y,a.r*cad.viewport.zoom,-a.startAngle,-a.endAngle,a.ccw);}else{const p=worldToScreen(edge.b.x,edge.b.y);ctx.lineTo(p.x,p.y);}}
        if(ent.closed)ctx.closePath();ctx.stroke();
      } else if (ent.type === 'rectangle') {
        const p1 = worldToScreen(ent.x, ent.y + ent.height);
        const w = ent.width * cad.viewport.zoom, h = ent.height * cad.viewport.zoom;
        ctx.strokeRect(p1.x, p1.y, w, h);
      } else if (ent.type === 'circle') {
        const c = worldToScreen(ent.cx, ent.cy), rScreen = ent.r * cad.viewport.zoom;
        ctx.beginPath(); ctx.arc(c.x, c.y, rScreen, 0, Math.PI * 2); ctx.stroke();
      } else if (ent.type === 'arc') {
        const c = worldToScreen(ent.cx, ent.cy), rScreen = ent.r * cad.viewport.zoom;
        ctx.beginPath();
        ctx.arc(c.x, c.y, rScreen, -ent.startAngle, -ent.endAngle, ent.ccw);
        ctx.stroke();
      } else if (ent.type === 'ellipse') {
        const c = worldToScreen(ent.cx, ent.cy);
        ctx.beginPath();
        if ((ctx as any).ellipse) {
          (ctx as any).ellipse(c.x, c.y, Math.max(0.1, ent.rx * cad.viewport.zoom), Math.max(0.1, ent.ry * cad.viewport.zoom), -(ent.rotation || 0), 0, Math.PI * 2);
        } else {
          const segs = 48;
          for (let i = 0; i <= segs; i++) {
            const a = (i / segs) * Math.PI * 2;
            const cosR = Math.cos(ent.rotation || 0), sinR = Math.sin(ent.rotation || 0);
            const lx = ent.rx * Math.cos(a), ly = ent.ry * Math.sin(a);
            const wx = ent.cx + lx * cosR - ly * sinR, wy = ent.cy + lx * sinR + ly * cosR;
            const sp = worldToScreen(wx, wy);
            if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
          }
        }
        ctx.stroke();
      } else if (ent.type === 'spline') {
        const pts = tessellateSpline(ent.points, !!ent.closed, 16);
        if (pts.length >= 2) {
          ctx.beginPath();
          const start = worldToScreen(pts[0].x, pts[0].y);
          ctx.moveTo(start.x, start.y);
          for (let i = 1; i < pts.length; i++) {
            const sp = worldToScreen(pts[i].x, pts[i].y);
            ctx.lineTo(sp.x, sp.y);
          }
          if (ent.closed) ctx.closePath();
          ctx.stroke();
        }
      } else if (ent.type === 'xline' || ent.type === 'ray') {
        const dx = ent.x2 - ent.x1, dy = ent.y2 - ent.y1;
        const len = Math.hypot(dx, dy);
        if (len > 1e-6) {
          const ux = dx / len, uy = dy / len;
          const far = 50000;
          const startPt = ent.type === 'ray' ? { x: ent.x1, y: ent.y1 } : { x: ent.x1 - ux * far, y: ent.y1 - uy * far };
          const endPt = { x: ent.x1 + ux * far, y: ent.y1 + uy * far };
          const s1 = worldToScreen(startPt.x, startPt.y);
          const s2 = worldToScreen(endPt.x, endPt.y);
          ctx.beginPath();
          ctx.moveTo(s1.x, s1.y);
          ctx.lineTo(s2.x, s2.y);
          ctx.stroke();
        }
      } else if (ent.type === 'point') {
        renderPoint(ctx, ent, isSelected);
      } else if (ent.type === 'dimension') {
        if (ent.dimType === 'radial') renderRadialDimension(ctx, ent, isSelected);
        else if (ent.dimType === 'diameter') renderDiameterDimension(ctx, ent, isSelected);
        else if (ent.dimType === 'angular') renderAngularDimension(ctx, ent, isSelected);
        else if (ent.dimType === 'ordinate') renderOrdinateDimension(ctx, ent, isSelected);
        else if (ent.dimType === 'arclength') renderArcLengthDimension(ctx, ent, isSelected);
        else renderDimension(ctx, ent, isSelected);
      } else if (ent.type === 'text') {
        const pos = worldToScreen(ent.x, ent.y);
        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.rotate(-ent.rotation * Math.PI / 180);
        if(ent.mirrored)ctx.scale(1,-1);
        const fontSize = Math.max(2, ent.height * cad.viewport.zoom);
        ctx.font = `${fontSize}px "Segoe UI", Arial, sans-serif`;
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        ctx.fillText(ent.text, 0, 0);
        ctx.restore();
      } else if (ent.type === 'insert') {
        renderBlockInsert(ctx, ent, isSelected);
      } else if (ent.type === 'hatch') {
        renderHatch(ctx, ent, isSelected);
      } else if (ent.type === 'leader') {
        renderLeader(ctx, ent, isSelected);
      }

      ctx.setLineDash([]);
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1.0;
    }

    // --- Render Block Insert ---
    function renderBlockInsert(ctx, insertEnt, isSelected) {
      for(const child of expandBlockGeometry([insertEnt],cad.blocks)) {
        if(!child.color)child.color=insertEnt.color;
        renderEntity(ctx,child,isSelected);
      }
    }

    // --- Render Hatch ---
    function renderHatch(ctx, hatchEnt, isSelected) {
      const polys = getHatchPolygons(hatchEnt);
      const bound = hatchEnt.boundaryId ? cad.entities.find(e => e.id === hatchEnt.boundaryId) : null;
      if (polys.length === 0 && !bound) return;

      const layer = getLayer(hatchEnt.layer);
      ctx.save();
      ctx.globalAlpha = layer.locked ? 0.3 : (hatchEnt.opacity || 0.65);
      ctx.strokeStyle = isSelected ? '#00e5ff' : (hatchEnt.color || layer.color);
      ctx.fillStyle = isSelected ? '#00e5ff' : (hatchEnt.color || layer.color);
      ctx.lineWidth = 1;
      if (isSelected) ctx.setLineDash([4, 4]);

      if (hatchEnt.pattern === 'SOLID') {
        if (polys.length > 0) {
          ctx.beginPath();
          for (const poly of polys) {
            if (!poly || poly.length < 3) continue;
            const p0 = worldToScreen(poly[0].x, poly[0].y);
            ctx.moveTo(p0.x, p0.y);
            for (let i = 1; i < poly.length; i++) {
              const pt = worldToScreen(poly[i].x, poly[i].y);
              ctx.lineTo(pt.x, pt.y);
            }
            ctx.closePath();
          }
          ctx.fill();
        } else if (bound && bound.type === 'circle') {
          const c = worldToScreen(bound.cx, bound.cy);
          ctx.beginPath(); ctx.arc(c.x, c.y, bound.r * cad.viewport.zoom, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        // Patterned hatch: clip to all boundary polygons or circle using Canvas2D
        ctx.save();
        ctx.beginPath();
        if (polys.length > 0) {
          for (const poly of polys) {
            if (!poly || poly.length < 3) continue;
            const p0 = worldToScreen(poly[0].x, poly[0].y);
            ctx.moveTo(p0.x, p0.y);
            for (let i = 1; i < poly.length; i++) {
              const pt = worldToScreen(poly[i].x, poly[i].y);
              ctx.lineTo(pt.x, pt.y);
            }
            ctx.closePath();
          }
        } else if (bound && bound.type === 'circle') {
          const c = worldToScreen(bound.cx, bound.cy);
          ctx.arc(c.x, c.y, bound.r * cad.viewport.zoom, 0, Math.PI * 2);
        }
        ctx.clip();

        const lines = generateHatchLines(hatchEnt);
        ctx.beginPath();
        lines.forEach(l => {
          const s1 = worldToScreen(l.x1, l.y1), s2 = worldToScreen(l.x2, l.y2);
          ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y);
        });
        ctx.stroke();

        // Stippled DOTS pattern
        if (hatchEnt.pattern === 'DOTS') {
          const bb = getEntityBounds(hatchEnt);
          const spacing = Math.max(1e-12, hatchEnt.scale || 8, Math.max(bb.width,bb.height)/200);
          ctx.fillStyle = ctx.strokeStyle;
          for (let gx = bb.xMin; gx <= bb.xMax; gx += spacing) {
            for (let gy = bb.yMin; gy <= bb.yMax; gy += spacing) {
              const sp = worldToScreen(gx, gy);
              ctx.beginPath();
              ctx.arc(sp.x, sp.y, 1.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        ctx.restore();
      }

      // Draw dashed outline if selected so user clearly sees all boundary regions
      if (isSelected && polys.length > 0) {
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        for (const poly of polys) {
          if (!poly || poly.length < 3) continue;
          const p0 = worldToScreen(poly[0].x, poly[0].y);
          ctx.moveTo(p0.x, p0.y);
          for (let i = 1; i < poly.length; i++) {
            const pt = worldToScreen(poly[i].x, poly[i].y);
            ctx.lineTo(pt.x, pt.y);
          }
          ctx.closePath();
        }
        ctx.stroke();
      }

      ctx.restore();
    }


    // --- Architectural Fractional Formatter ---
    function formatFraction(valInches) {
      const feet = Math.floor(valInches / 12);
      const remInches = Math.max(0, valInches - feet * 12);
      const wholeInches = Math.floor(remInches);
      const frac = remInches - wholeInches;
      const sixteenths = Math.round(frac * 16);

      let fracStr = '';
      if (sixteenths === 16) {
        return feet > 0 ? `${feet}'-${wholeInches + 1}"` : `${wholeInches + 1}"`;
      } else if (sixteenths === 8) fracStr = '1/2';
      else if (sixteenths === 4) fracStr = '1/4';
      else if (sixteenths === 12) fracStr = '3/4';
      else if (sixteenths === 2) fracStr = '1/8';
      else if (sixteenths === 6) fracStr = '3/8';
      else if (sixteenths === 10) fracStr = '5/8';
      else if (sixteenths === 14) fracStr = '7/8';
      else if (sixteenths > 0) fracStr = `${sixteenths}/16`;

      let inchPart = wholeInches.toString();
      if (fracStr) {
        inchPart = wholeInches > 0 ? `${wholeInches} ${fracStr}"` : `${fracStr}"`;
      } else {
        inchPart = `${wholeInches}"`;
      }
      return feet > 0 ? `${feet}'-${inchPart}` : inchPart;
    }

    // --- Dimension Text Formatter (Units, Dual Units, Scales, Suffixes) ---
    function formatDimensionValue(rawLen, dim, prefix = '', printUnit = null) {
      if (dim && dim.text && dim.text.trim() !== '') {
        if (!dim.text.includes('<>')) return dim.text;
      }

      const drawUnit = cad.settings.units || 'unitless';
      const previewStyle=(cad as any).dimStylePreview?.style;
      let targetUnit = printUnit || dim?.dimUnit || previewStyle?.dimUnit || cad.settings.dimUnit || 'byDrawing';
      if (targetUnit === 'byDrawing') targetUnit = drawUnit;

      const scale = (dim?.dimScale || cad.settings.dimScale || 1.0);
      const prec = (dim?.precision !== undefined ? dim.precision : (previewStyle?.precision ?? (cad.settings.dimPrecision !== undefined ? cad.settings.dimPrecision : 2)));
      const suffix = (dim?.dimSuffix !== undefined ? dim.dimSuffix : (previewStyle?.suffix ?? cad.settings.dimSuffix ?? ''));

      // Convert rawLen (in drawing units) to mm and inches standard
      let lenInMm = rawLen;
      if (drawUnit === 'mm') lenInMm = rawLen;
      else if (drawUnit === 'm') lenInMm = rawLen * 1000;
      else if (drawUnit === 'in') lenInMm = rawLen * 25.4;
      else if (drawUnit === 'ft') lenInMm = rawLen * 304.8;
      else lenInMm = rawLen; // unitless

      let lenInInches = lenInMm / 25.4;

      let result = '';
      if (targetUnit === 'unitless') {
        result = `${(rawLen * scale).toFixed(prec)}`;
      } else if (targetUnit === 'mm') {
        const v = (drawUnit === 'unitless' ? rawLen * scale : lenInMm * scale);
        result = `${v.toFixed(prec)} mm`;
      } else if (targetUnit === 'm') {
        const v = (drawUnit === 'unitless' ? (rawLen * scale) / 1000 : (lenInMm * scale) / 1000);
        result = `${v.toFixed(prec + 1)} m`;
      } else if (targetUnit === 'in') {
        const v = (drawUnit === 'unitless' ? rawLen * scale : lenInInches * scale);
        result = `${v.toFixed(prec)}"`;
      } else if (targetUnit === 'arch') {
        const v = (drawUnit === 'unitless' ? rawLen * scale : lenInInches * scale);
        result = formatFraction(v);
      } else if (targetUnit === 'ft') {
        const v = (drawUnit === 'unitless' ? (rawLen * scale) / 12 : (lenInInches * scale) / 12);
        result = `${v.toFixed(prec)}'`;
      } else if (targetUnit === 'dual_mm_in') {
        const mmVal = lenInMm * scale, inVal = lenInInches * scale;
        result = `${mmVal.toFixed(prec)} mm [${inVal.toFixed(prec)}"]`;
      } else if (targetUnit === 'dual_in_mm') {
        const mmVal = lenInMm * scale, inVal = lenInInches * scale;
        result = `${inVal.toFixed(prec)}" [${mmVal.toFixed(prec)} mm]`;
      } else {
        result = `${(rawLen * scale).toFixed(prec)} ${drawUnit}`;
      }

      if (suffix) result += ` ${suffix}`;
      const userPrefix=dim?.dimPrefix??previewStyle?.prefix??cad.settings.dimPrefix??'';
      if(userPrefix)result=`${userPrefix} ${result}`;
      if (prefix) result = `${prefix} ${result}`;

      if (dim && dim.text && dim.text.includes('<>')) {
        return dim.text.replace('<>', result);
      }
      return result;
    }

    // --- Universal Arrowhead Renderer for Dimensions & Leaders ---
    function drawArrowhead(ctx, tipX, tipY, fromX, fromY, style = 'closedFilled', size = 8, isSelected = false) {
      const adx = tipX - fromX, ady = tipY - fromY;
      const alen = Math.hypot(adx, ady);
      if (alen === 0 || style === 'none') return;
      const ux = adx / alen, uy = ady / alen;
      const px = -uy, py = ux;

      if (style === 'open') {
        ctx.beginPath();
        ctx.moveTo(tipX - ux * size - px * (size * 0.35), tipY - uy * size - py * (size * 0.35));
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(tipX - ux * size + px * (size * 0.35), tipY - uy * size + py * (size * 0.35));
        ctx.stroke();
      } else if (style === 'dot') {
        ctx.beginPath();
        ctx.arc(tipX, tipY, size * 0.35, 0, Math.PI * 2);
        ctx.fill();
      } else if (style === 'tick') {
        const tickLen = size * 0.6;
        const d45x = 0.7071, d45y = 0.7071;
        ctx.beginPath();
        ctx.moveTo(tipX - d45x * tickLen, tipY - d45y * tickLen);
        ctx.lineTo(tipX + d45x * tickLen, tipY + d45y * tickLen);
        const oldW = ctx.lineWidth;
        ctx.lineWidth = Math.max(oldW + 1, 2);
        ctx.stroke();
        ctx.lineWidth = oldW;
      } else {
        // Default: 'closedFilled'
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX - ux * size - px * (size * 0.35), tipY - uy * size - py * (size * 0.35));
        ctx.lineTo(tipX - ux * size + px * (size * 0.35), tipY - uy * size + py * (size * 0.35));
        ctx.closePath();
        ctx.fill();
      }
    }

    // --- Aligned & Ortho Linear Dimension Renderer ---
    function renderDimension(ctx, dim, isSelected) {
      const geom = getDimensionGeometry(dim);
      if (!geom) return;

      const layer = getLayer(dim.layer);
      ctx.save();
      ctx.strokeStyle = isSelected ? '#00e5ff' : (dim.color || layer.color);
      ctx.fillStyle = isSelected ? '#00e5ff' : (dim.color || layer.color);
      ctx.lineWidth = 1;
      if (isSelected) ctx.setLineDash([4, 4]);

      const sd1 = worldToScreen(geom.d1.x, geom.d1.y);
      const sd2 = worldToScreen(geom.d2.x, geom.d2.y);
      const sp1 = worldToScreen(geom.p1.x, geom.p1.y);
      const sp2 = worldToScreen(geom.p2.x, geom.p2.y);

      // Extension lines
      ctx.beginPath();
      const style=currentDimensionStyle();
      const gap=(dim.extLineOffset??style.extLineOffset??2)*cad.viewport.zoom,overshoot=(dim.extLineOvershoot??style.extLineOvershoot??3)*cad.viewport.zoom;
      const extension=(a:any,b:any)=>{const dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy);if(l<1e-9)return;const ux=dx/l,uy=dy/l,g=Math.min(gap,l);ctx.moveTo(a.x+ux*g,a.y+uy*g);ctx.lineTo(b.x+ux*overshoot,b.y+uy*overshoot);};
      extension(sp1,sd1);extension(sp2,sd2);
      ctx.stroke();

      // Dimension line
      ctx.beginPath();
      ctx.moveTo(sd1.x, sd1.y); ctx.lineTo(sd2.x, sd2.y);
      ctx.stroke();

      // Arrowheads (style and size configurable globally or per-dimension)
      const ds = currentDimensionStyle();
      const arrStyle = dim.arrowStyle || ds.arrowStyle || 'closedFilled';
      const arrSize = (dim.arrowSize || ds.arrowSize || 8) * cad.viewport.zoom;
      drawArrowhead(ctx, sd1.x, sd1.y, sd2.x, sd2.y, arrStyle, arrSize, isSelected);
      drawArrowhead(ctx, sd2.x, sd2.y, sd1.x, sd1.y, arrStyle, arrSize, isSelected);

      // Measurement text
      const mid = { x: (sd1.x + sd2.x) / 2, y: (sd1.y + sd2.y) / 2 };
      const valStr = formatDimensionValue(geom.measuredLength, dim, '', ctx._dimPrintUnit);
      ctx.save();
      ctx.translate(mid.x, mid.y);
      let ang = Math.atan2(sd2.y - sd1.y, sd2.x - sd1.x);
      if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;
      ctx.rotate(ang);
      const textH = (dim.textHeight || ds.textHeight || 11) * cad.viewport.zoom;
      const textOff = (dim.textOffset !== undefined ? dim.textOffset : (ds.textOffset !== undefined ? ds.textOffset : 4)) * cad.viewport.zoom;
      ctx.font = `${Math.max(1, textH)}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(valStr, 0, -textOff);
      ctx.restore();

      ctx.restore();
    }

    // --- Radial Dimension Renderer (DRA) ---
    function renderRadialDimension(ctx, dim, isSelected) {
      const cx = dim.cx, cy = dim.cy, r = dim.r, ang = dim.angle || 0.785;
      const px = cx + r * Math.cos(ang), py = cy + r * Math.sin(ang);
      const leaderLen = 22 / cad.viewport.zoom;
      const shelfLen = 18 / cad.viewport.zoom;
      const lx = px + leaderLen * Math.cos(ang), ly = py + leaderLen * Math.sin(ang);
      const shelfDir = Math.cos(ang) >= 0 ? 1 : -1;
      const sx = lx + shelfLen * shelfDir, sy = ly;

      const sp = worldToScreen(px, py);
      const sl = worldToScreen(lx, ly);
      const ss = worldToScreen(sx, sy);

      // Leader and horizontal dogleg shelf
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y);
      ctx.lineTo(sl.x, sl.y);
      ctx.lineTo(ss.x, ss.y);
      ctx.stroke();

      // Arrowhead on circumference
      const ds = currentDimensionStyle();
      const arrStyle = dim.arrowStyle || ds.arrowStyle || 'closedFilled';
      const arrSize = (dim.arrowSize || ds.arrowSize || 8) * cad.viewport.zoom;
      drawArrowhead(ctx, sp.x, sp.y, sl.x, sl.y, arrStyle, arrSize, isSelected);

      // Radius text
      const valStr = formatDimensionValue(r, dim, 'R', ctx._dimPrintUnit);
      ctx.save();
      const textH = (dim.textHeight || ds.textHeight || 11) * cad.viewport.zoom;
      ctx.font = `${Math.max(1, textH)}px monospace`;
      ctx.textAlign = shelfDir > 0 ? 'left' : 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(valStr, ss.x + shelfDir * 2, ss.y - 3);
      ctx.restore();
    }

    // --- Diameter Dimension Renderer (DDI) ---
    function renderDiameterDimension(ctx, dim, isSelected) {
      const cx = dim.cx, cy = dim.cy, r = dim.r, ang = dim.angle || 0.785;
      const p1 = { x: cx - r * Math.cos(ang), y: cy - r * Math.sin(ang) };
      const p2 = { x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) };

      const sp1 = worldToScreen(p1.x, p1.y);
      const sp2 = worldToScreen(p2.x, p2.y);

      // Diametric chord line through center
      ctx.beginPath();
      ctx.moveTo(sp1.x, sp1.y);
      ctx.lineTo(sp2.x, sp2.y);
      ctx.stroke();

      // Dual opposed arrowheads
      const ds = currentDimensionStyle();
      const arrStyle = dim.arrowStyle || ds.arrowStyle || 'closedFilled';
      const arrSize = (dim.arrowSize || ds.arrowSize || 8) * cad.viewport.zoom;
      drawArrowhead(ctx, sp1.x, sp1.y, sp2.x, sp2.y, arrStyle, arrSize, isSelected);
      drawArrowhead(ctx, sp2.x, sp2.y, sp1.x, sp1.y, arrStyle, arrSize, isSelected);

      // Diameter text
      const mid = { x: (sp1.x + sp2.x) / 2, y: (sp1.y + sp2.y) / 2 };
      const valStr = formatDimensionValue(r * 2, dim, '\u00D8', ctx._dimPrintUnit);
      ctx.save();
      ctx.translate(mid.x, mid.y);
      let textAng = Math.atan2(sp2.y - sp1.y, sp2.x - sp1.x);
      if (textAng > Math.PI / 2 || textAng < -Math.PI / 2) textAng += Math.PI;
      ctx.rotate(textAng);
      const textH = (dim.textHeight || ds.textHeight || 11) * cad.viewport.zoom;
      ctx.font = `${Math.max(1, textH)}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(valStr, 0, -4);
      ctx.restore();
    }

    // --- Point Renderer (PDMODE & PDSIZE) ---
    function renderPoint(ctx, ent, isSelected) {
      const sp = worldToScreen(ent.x, ent.y);
      const mode = cad.settings.pdmode !== undefined ? cad.settings.pdmode : 34;
      if (mode === 1) return; // Mode 1 = invisible
      const sz = Math.max(3, (cad.settings.pdsize || 5) * (cad.viewport.zoom * 0.5));
      ctx.save();
      const baseMode = mode % 32;
      const hasCircle = (mode & 32) !== 0 || (mode >= 32 && mode < 64);
      const hasSquare = (mode & 64) !== 0 || mode >= 64;

      if (hasCircle) {
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sz, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (hasSquare) {
        ctx.strokeRect(sp.x - sz, sp.y - sz, sz * 2, sz * 2);
      }

      if (baseMode === 0 || mode === 0) {
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (baseMode === 2) {
        ctx.beginPath();
        ctx.moveTo(sp.x - sz, sp.y); ctx.lineTo(sp.x + sz, sp.y);
        ctx.moveTo(sp.x, sp.y - sz); ctx.lineTo(sp.x, sp.y + sz);
        ctx.stroke();
      } else if (baseMode === 3) {
        const d = sz * 0.7071;
        ctx.beginPath();
        ctx.moveTo(sp.x - d, sp.y - d); ctx.lineTo(sp.x + d, sp.y + d);
        ctx.moveTo(sp.x - d, sp.y + d); ctx.lineTo(sp.x + d, sp.y - d);
        ctx.stroke();
      } else if (baseMode === 4) {
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y - sz); ctx.lineTo(sp.x, sp.y + sz);
        ctx.stroke();
      }
      ctx.restore();
    }

    // --- Angular Dimension Renderer (DAN / DIMANGULAR) ---
    function renderAngularDimension(ctx, dim, isSelected) {
      const cx = dim.cx || 0, cy = dim.cy || 0;
      const r = dim.r || 30;
      let s = dim.startAngle || 0, e = dim.endAngle || 0;
      let sweep = e >= s ? (e - s) : (e + 2 * Math.PI - s);
      const midA = s + sweep / 2;

      const sc = worldToScreen(cx, cy);
      const rScr = r * cad.viewport.zoom;

      ctx.beginPath();
      ctx.arc(sc.x, sc.y, rScr, -s, -e, true);
      ctx.stroke();

      const p1 = { x: cx + r * Math.cos(s), y: cy + r * Math.sin(s) };
      const p2 = { x: cx + r * Math.cos(e), y: cy + r * Math.sin(e) };
      const sp1 = worldToScreen(p1.x, p1.y);
      const sp2 = worldToScreen(p2.x, p2.y);

      // Tangent arrowheads
      const ds = currentDimensionStyle();
      const arrStyle = dim.arrowStyle || ds.arrowStyle || 'closedFilled';
      const arrSize = (dim.arrowSize || ds.arrowSize || 8) * cad.viewport.zoom;
      const t1x = -Math.sin(s), t1y = Math.cos(s);
      const t2x = Math.sin(e), t2y = -Math.cos(e);
      drawArrowhead(ctx, sp1.x, sp1.y, sp1.x + t1x * 10, sp1.y - t1y * 10, arrStyle, arrSize, isSelected);
      drawArrowhead(ctx, sp2.x, sp2.y, sp2.x + t2x * 10, sp2.y - t2y * 10, arrStyle, arrSize, isSelected);

      const deg = (sweep * 180 / Math.PI);
      const valStr = `${deg.toFixed(1)}°`;
      const textPt = worldToScreen(cx + (r + 12 / cad.viewport.zoom) * Math.cos(midA), cy + (r + 12 / cad.viewport.zoom) * Math.sin(midA));

      ctx.save();
      const textH = (dim.textHeight || ds.textHeight || 11) * cad.viewport.zoom;
      ctx.font = `${Math.max(1, textH)}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(valStr, textPt.x, textPt.y);
      ctx.restore();
    }

    // --- Ordinate Dimension Renderer (DOR / DIMORDINATE) ---
    function renderOrdinateDimension(ctx, dim, isSelected) {
      const axis = dim.ordinateAxis || 'x';
      const p1 = { x: dim.x1, y: dim.y1 };
      const p2 = { x: dim.x2 !== undefined ? dim.x2 : dim.x1, y: dim.y2 !== undefined ? dim.y2 : dim.y1 + 25 };
      const sp1 = worldToScreen(p1.x, p1.y);
      const sp2 = worldToScreen(p2.x, p2.y);

      // Dogleg leader line
      ctx.beginPath();
      ctx.moveTo(sp1.x, sp1.y);
      if (axis === 'x') {
        const midY = (sp1.y + sp2.y) / 2;
        ctx.lineTo(sp1.x, midY);
        ctx.lineTo(sp2.x, midY);
        ctx.lineTo(sp2.x, sp2.y);
      } else {
        const midX = (sp1.x + sp2.x) / 2;
        ctx.lineTo(midX, sp1.y);
        ctx.lineTo(midX, sp2.y);
        ctx.lineTo(sp2.x, sp2.y);
      }
      ctx.stroke();

      const measured = axis === 'x' ? p1.x : p1.y;
      const valStr = formatDimensionValue(measured, dim, `${axis.toUpperCase()}=`, ctx._dimPrintUnit);

      ctx.save();
      const ds = currentDimensionStyle();
      const textH = (dim.textHeight || ds.textHeight || 11) * cad.viewport.zoom;
      ctx.font = `${Math.max(1, textH)}px monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(valStr, sp2.x + 4, sp2.y);
      ctx.restore();
    }

    // --- Arc Length Dimension Renderer (DAR / DIMARC) ---
    function renderArcLengthDimension(ctx, dim, isSelected) {
      const cx = dim.cx || 0, cy = dim.cy || 0;
      const r = dim.r || 10;
      const offset = dim.offsetDist !== undefined ? dim.offsetDist : 15;
      const arcR = Math.max(1, r + offset);
      let s = dim.startAngle || 0, e = dim.endAngle || 0;
      let sweep = e >= s ? (e - s) : (e + 2 * Math.PI - s);
      const midA = s + sweep / 2;

      const sc = worldToScreen(cx, cy);
      const rScr = arcR * cad.viewport.zoom;

      ctx.beginPath();
      ctx.arc(sc.x, sc.y, rScr, -s, -e, true);
      ctx.stroke();

      const sp1 = worldToScreen(cx + arcR * Math.cos(s), cy + arcR * Math.sin(s));
      const sp2 = worldToScreen(cx + arcR * Math.cos(e), cy + arcR * Math.sin(e));
      const ds = currentDimensionStyle();
      const arrStyle = dim.arrowStyle || ds.arrowStyle || 'closedFilled';
      const arrSize = (dim.arrowSize || ds.arrowSize || 8) * cad.viewport.zoom;
      const t1x = -Math.sin(s), t1y = Math.cos(s);
      const t2x = Math.sin(e), t2y = -Math.cos(e);
      drawArrowhead(ctx, sp1.x, sp1.y, sp1.x + t1x * 10, sp1.y - t1y * 10, arrStyle, arrSize, isSelected);
      drawArrowhead(ctx, sp2.x, sp2.y, sp2.x + t2x * 10, sp2.y - t2y * 10, arrStyle, arrSize, isSelected);

      const arcLen = r * sweep;
      const valStr = formatDimensionValue(arcLen, dim, '\u2312', ctx._dimPrintUnit);
      const textPt = worldToScreen(cx + (arcR + 10 / cad.viewport.zoom) * Math.cos(midA), cy + (arcR + 10 / cad.viewport.zoom) * Math.sin(midA));

      ctx.save();
      const textH = (dim.textHeight || ds.textHeight || 11) * cad.viewport.zoom;
      ctx.font = `${Math.max(1, textH)}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(valStr, textPt.x, textPt.y);
      ctx.restore();
    }

    // --- Annotation Leader / Multileader Renderer (LEADER / MLEADER / LD) ---
    function renderLeader(ctx, ent, isSelected) {
      if (!ent.points || ent.points.length < 2) return;
      const layer = getLayer(ent.layer);
      const color = isSelected ? '#00e5ff' : (ent.color || layer.color || '#38bdf8');
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = ent.lineWidth || 1;
      if (isSelected) ctx.setLineDash([4, 4]);

      const p1 = ent.points[0]; // Arrow tip
      const p2 = ent.points[1]; // Shoulder
      const sp1 = worldToScreen(p1.x, p1.y);
      const sp2 = worldToScreen(p2.x, p2.y);

      const ds = currentDimensionStyle();
      const landingLen = (ent.landingLength !== undefined ? ent.landingLength : (ds.leaderLandingLength || 12));
      const dir = (p2.x >= p1.x) ? 1 : -1;
      let p3 = ent.points[2];
      if (!p3) {
        p3 = { x: p2.x + landingLen * dir, y: p2.y };
      }
      const sp3 = worldToScreen(p3.x, p3.y);

      // Leader angled line + landing shelf
      ctx.beginPath();
      ctx.moveTo(sp1.x, sp1.y);
      ctx.lineTo(sp2.x, sp2.y);
      ctx.lineTo(sp3.x, sp3.y);
      ctx.stroke();

      // Arrowhead at tip
      const arrStyle = ent.arrowStyle || ds.leaderArrowStyle || ds.arrowStyle || 'closedFilled';
      const arrSize = (ent.arrowSize || ds.leaderArrowSize || ds.arrowSize || 8) * cad.viewport.zoom;
      drawArrowhead(ctx, sp1.x, sp1.y, sp2.x, sp2.y, arrStyle, arrSize, isSelected);

      // Text note
      if (ent.text) {
        ctx.save();
        const thWorld = ent.textHeight || ds.textHeight || 11;
        const thScreen = Math.max(1, thWorld * cad.viewport.zoom);
        ctx.font = `${thScreen}px monospace`;
        ctx.textBaseline = 'bottom';
        const textDir = (sp3.x >= sp2.x) ? 1 : -1;
        ctx.textAlign = textDir > 0 ? 'left' : 'right';
        ctx.fillStyle = isSelected ? '#00e5ff' : (ent.textColor || ent.color || layer.color || '#ffffff');
        ctx.fillText(ent.text, sp3.x + textDir * 4, sp3.y - 2);
        ctx.restore();
      }

      ctx.restore();
    }

    // --- Grips Engine (AutoCAD Signature Blue Square Grips) ---
    function getEntityGrips(ent) {
      const grips = [];
      if (ent.type === 'line') {
        grips.push({ entId: ent.id, type: 'endpoint', idx: 1, x: ent.x1, y: ent.y1 });
        grips.push({ entId: ent.id, type: 'midpoint', idx: 0, x: (ent.x1 + ent.x2) / 2, y: (ent.y1 + ent.y2) / 2 });
        grips.push({ entId: ent.id, type: 'endpoint', idx: 2, x: ent.x2, y: ent.y2 });
      } else if (ent.type === 'polyline') {
        const edges=pathEdges(ent);
        ent.points.forEach((pt, i) => {
          grips.push({ entId: ent.id, type: 'vertex', idx: i, x: pt.x, y: pt.y });
          const edge=edges[i];
          if (edge) {
            const mid={x:(edge.a.x+edge.b.x)/2,y:(edge.a.y+edge.b.y)/2};
            grips.push({ entId: ent.id, type: 'midpoint', idx: i, ...mid });
          }
        });
      } else if (ent.type === 'rectangle') {
        const x = ent.x, y = ent.y, w = ent.width, h = ent.height;
        grips.push({ entId: ent.id, type: 'corner', idx: 0, x: x, y: y });
        grips.push({ entId: ent.id, type: 'midpoint', idx: 0, x: x + w / 2, y: y });
        grips.push({ entId: ent.id, type: 'corner', idx: 1, x: x + w, y: y });
        grips.push({ entId: ent.id, type: 'midpoint', idx: 1, x: x + w, y: y + h / 2 });
        grips.push({ entId: ent.id, type: 'corner', idx: 2, x: x + w, y: y + h });
        grips.push({ entId: ent.id, type: 'midpoint', idx: 2, x: x + w / 2, y: y + h });
        grips.push({ entId: ent.id, type: 'corner', idx: 3, x: x, y: y + h });
        grips.push({ entId: ent.id, type: 'midpoint', idx: 3, x: x, y: y + h / 2 });
      } else if (ent.type === 'circle') {
        grips.push({ entId: ent.id, type: 'center', idx: 0, x: ent.cx, y: ent.cy });
        grips.push({ entId: ent.id, type: 'quadrant', idx: 1, x: ent.cx + ent.r, y: ent.cy });
        grips.push({ entId: ent.id, type: 'quadrant', idx: 2, x: ent.cx, y: ent.cy + ent.r });
        grips.push({ entId: ent.id, type: 'quadrant', idx: 3, x: ent.cx - ent.r, y: ent.cy });
        grips.push({ entId: ent.id, type: 'quadrant', idx: 4, x: ent.cx, y: ent.cy - ent.r });
      } else if (ent.type === 'arc') {
        grips.push({ entId: ent.id, type: 'center', idx: 0, x: ent.cx, y: ent.cy });
        grips.push({ entId: ent.id, type: 'endpoint', idx: 1, x: ent.cx + ent.r * Math.cos(ent.startAngle), y: ent.cy + ent.r * Math.sin(ent.startAngle) });
        const midA = (ent.startAngle + ent.endAngle) / 2;
        grips.push({ entId: ent.id, type: 'midpoint', idx: 2, x: ent.cx + ent.r * Math.cos(midA), y: ent.cy + ent.r * Math.sin(midA) });
        grips.push({ entId: ent.id, type: 'endpoint', idx: 3, x: ent.cx + ent.r * Math.cos(ent.endAngle), y: ent.cy + ent.r * Math.sin(ent.endAngle) });
      } else if (ent.type === 'ellipse') {
        const rot = ent.rotation || 0;
        const cos = Math.cos(rot), sin = Math.sin(rot);
        grips.push({ entId: ent.id, type: 'center', idx: 0, x: ent.cx, y: ent.cy });
        grips.push({ entId: ent.id, type: 'quadrant', idx: 1, x: ent.cx + ent.rx * cos, y: ent.cy + ent.rx * sin });
        grips.push({ entId: ent.id, type: 'quadrant', idx: 2, x: ent.cx - ent.ry * sin, y: ent.cy + ent.ry * cos });
        grips.push({ entId: ent.id, type: 'quadrant', idx: 3, x: ent.cx - ent.rx * cos, y: ent.cy - ent.rx * sin });
        grips.push({ entId: ent.id, type: 'quadrant', idx: 4, x: ent.cx + ent.ry * sin, y: ent.cy - ent.ry * cos });
      } else if (ent.type === 'spline') {
        if (ent.points) {
          ent.points.forEach((p, idx) => {
            grips.push({ entId: ent.id, type: 'vertex', idx, x: p.x, y: p.y });
          });
        }
      } else if (ent.type === 'xline' || ent.type === 'ray') {
        grips.push({ entId: ent.id, type: 'origin1', idx: 1, x: ent.x1, y: ent.y1 });
        grips.push({ entId: ent.id, type: 'origin2', idx: 2, x: ent.x2, y: ent.y2 });
      } else if (ent.type === 'point') {
        grips.push({ entId: ent.id, type: 'node', idx: 0, x: ent.x, y: ent.y });
      } else if (ent.type === 'dimension') {
        if (ent.dimType === 'radial' || ent.dimType === 'diameter') {
          const cx = ent.cx, cy = ent.cy, r = ent.r, ang = ent.angle !== undefined ? ent.angle : 0.785;
          const px = cx + r * Math.cos(ang), py = cy + r * Math.sin(ang);
          const leaderLen = 22 / cad.viewport.zoom;
          const lx = px + leaderLen * Math.cos(ang), ly = py + leaderLen * Math.sin(ang);
          grips.push({ entId: ent.id, type: 'center', idx: 0, x: cx, y: cy });
          grips.push({ entId: ent.id, type: 'contact', idx: 1, x: px, y: py });
          grips.push({ entId: ent.id, type: 'dimline', idx: 2, x: lx, y: ly });
        } else if (ent.dimType === 'angular') {
          const s = ent.startAngle || 0, e = ent.endAngle || 0;
          const sweep = e >= s ? (e - s) : (e + 2 * Math.PI - s);
          const midA = s + sweep / 2;
          grips.push({ entId: ent.id, type: 'center', idx: 0, x: ent.cx, y: ent.cy });
          grips.push({ entId: ent.id, type: 'contact', idx: 1, x: ent.cx + ent.r * Math.cos(s), y: ent.cy + ent.r * Math.sin(s) });
          grips.push({ entId: ent.id, type: 'contact', idx: 2, x: ent.cx + ent.r * Math.cos(e), y: ent.cy + ent.r * Math.sin(e) });
          grips.push({ entId: ent.id, type: 'dimline', idx: 3, x: ent.cx + ent.r * Math.cos(midA), y: ent.cy + ent.r * Math.sin(midA) });
        } else if (ent.dimType === 'ordinate') {
          grips.push({ entId: ent.id, type: 'origin1', idx: 1, x: ent.x1, y: ent.y1 });
          grips.push({ entId: ent.id, type: 'dimline', idx: 2, x: ent.x2 !== undefined ? ent.x2 : ent.x1, y: ent.y2 !== undefined ? ent.y2 : ent.y1 + 25 });
        } else if (ent.dimType === 'arclength') {
          const s = ent.startAngle || 0, e = ent.endAngle || 0;
          const r = (ent.r || 10) + (ent.offsetDist !== undefined ? ent.offsetDist : 15);
          const sweep = e >= s ? (e - s) : (e + 2 * Math.PI - s);
          const midA = s + sweep / 2;
          grips.push({ entId: ent.id, type: 'center', idx: 0, x: ent.cx, y: ent.cy });
          grips.push({ entId: ent.id, type: 'dimline', idx: 3, x: ent.cx + r * Math.cos(midA), y: ent.cy + r * Math.sin(midA) });
        } else {
          // Linear & Aligned 5-Grip System (AutoCAD Standard)
          const geom = getDimensionGeometry(ent);
          if (geom) {
            grips.push({ entId: ent.id, type: 'origin1', idx: 1, x: ent.x1, y: ent.y1 });
            grips.push({ entId: ent.id, type: 'origin2', idx: 2, x: ent.x2, y: ent.y2 });
            grips.push({ entId: ent.id, type: 'dimline', idx: 3, x: geom.textCenter.x, y: geom.textCenter.y });
            grips.push({ entId: ent.id, type: 'arrow1', idx: 4, x: geom.d1.x, y: geom.d1.y });
            grips.push({ entId: ent.id, type: 'arrow2', idx: 5, x: geom.d2.x, y: geom.d2.y });
          } else {
            grips.push({ entId: ent.id, type: 'origin1', idx: 1, x: ent.x1, y: ent.y1 });
            grips.push({ entId: ent.id, type: 'origin2', idx: 2, x: ent.x2, y: ent.y2 });
          }
        }
      } else if (ent.type === 'hatch') {
        // Hatch grips: Centroid (center translation) + Vertex points + Edge midpoints
        const poly = getHatchPolygon(ent);
        if (poly && poly.length >= 3) {
          let sumX = 0, sumY = 0;
          poly.forEach((pt, i) => {
            sumX += pt.x; sumY += pt.y;
            grips.push({ entId: ent.id, type: 'vertex', idx: i, x: pt.x, y: pt.y });
            const next = poly[(i + 1) % poly.length];
            grips.push({ entId: ent.id, type: 'midpoint', idx: i, x: (pt.x + next.x) / 2, y: (pt.y + next.y) / 2 });
          });
          grips.unshift({ entId: ent.id, type: 'center', idx: 0, x: sumX / poly.length, y: sumY / poly.length });
        }
      } else if (ent.type === 'insert') {
        grips.push({ entId: ent.id, type: 'base', idx: 0, x: ent.x, y: ent.y });
      } else if (ent.type === 'text') {
        grips.push({ entId: ent.id, type: 'insertion', idx: 0, x: ent.x, y: ent.y });
      } else if (ent.type === 'leader') {
        if (ent.points && ent.points.length >= 2) {
          grips.push({ entId: ent.id, type: 'tip', idx: 0, x: ent.points[0].x, y: ent.points[0].y });
          grips.push({ entId: ent.id, type: 'shoulder', idx: 1, x: ent.points[1].x, y: ent.points[1].y });
          const p3 = ent.points[2] || { x: ent.points[1].x + (ent.landingLength || 12) * (ent.points[1].x >= ent.points[0].x ? 1 : -1), y: ent.points[1].y };
          grips.push({ entId: ent.id, type: 'landing', idx: 2, x: p3.x, y: p3.y });
        }
      }
      return grips;
    }

    function renderGrips(ctx) {
      if (cad.selectedIds.size === 0 || cad.tool !== 'select') return;
      ctx.save();
      const baseSize = 8;
      cad.entities.forEach(e => {
        if (!cad.selectedIds.has(e.id)) return;
        const grips = getEntityGrips(e);
        grips.forEach(g => {
          const s = worldToScreen(g.x, g.y);
          const isHot = cad.hotGrip && cad.hotGrip.entId === g.entId && cad.hotGrip.type === g.type && cad.hotGrip.idx === g.idx;
          const isHovered = !cad.hotGrip && cad.hoveredGrip && cad.hoveredGrip.entId === g.entId && cad.hoveredGrip.type === g.type && cad.hoveredGrip.idx === g.idx;

          const sz = isHot ? 10 : (isHovered ? 10 : baseSize);
          ctx.fillStyle = isHot ? '#ef4444' : (isHovered ? '#00e5ff' : '#2563eb');
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.rect(Math.round(s.x - sz / 2), Math.round(s.y - sz / 2), sz, sz);
          ctx.fill();
          ctx.stroke();
        });
      });
      ctx.restore();
    }

    // Hit test grips: accepts (sx, sy). Checks selected entities, or all entities if checkAll is true
    function findGripAt(p1, p2, checkAll = false) {
      const tolPx = 14; // Generous 14 screen pixels tolerance
      const targetEntities = checkAll
        ? cad.entities.filter(e => {
            const l = getLayer(e.layer);
            return l && l.visible && !l.frozen && !l.locked;
          })
        : cad.entities.filter(e => cad.selectedIds.has(e.id));

      for (const ent of targetEntities) {
        const grips = getEntityGrips(ent);
        for (const g of grips) {
          const s = worldToScreen(g.x, g.y);
          const d = Math.hypot(p1 - s.x, p2 - s.y);
          if (d <= tolPx) {
            return { ...g, screenX: s.x, screenY: s.y, entity: ent };
          }
        }
      }
      return null;
    }

    function applyGripStretch(grip, newPos, snap = null) {
      const ent = cad.entities.find(e => e.id === grip.entId);
      if (!ent || !isEntityEditable(ent) || !Number.isFinite(newPos?.x) || !Number.isFinite(newPos?.y)) return;
      const s = snap || ent; // Anchor to snapshot if available for jitter-free dragging

      // A rectangle corner becomes a free vertex. Recompute from the original
      // rectangle snapshot on EVERY preview frame, including after type conversion.
      if (s.type === 'rectangle' && grip.type === 'corner') {
        const points = pathVertices(s).map(p => ({...p}));
        if (!Number.isInteger(grip.idx) || !points[grip.idx]) return;
        if (pointDistance(points[grip.idx],newPos)<1e-10) {
          const original=JSON.parse(JSON.stringify(s));
          for (const key of Object.keys(ent)) delete ent[key];
          Object.assign(ent,original);
        } else {
          points[grip.idx]={x:newPos.x,y:newPos.y};
          Object.assign(ent,{type:'polyline',closed:true,points});
          for (const key of ['x','y','width','height']) delete ent[key];
        }
        return;
      }

      if (ent.type === 'line') {
        if (grip.type === 'endpoint') {
          if (grip.idx === 1) { ent.x1 = newPos.x; ent.y1 = newPos.y; ent.x2 = s.x2; ent.y2 = s.y2; }
          else if (grip.idx === 2) { ent.x2 = newPos.x; ent.y2 = newPos.y; ent.x1 = s.x1; ent.y1 = s.y1; }
        } else if (grip.type === 'midpoint') {
          const origMidX = (s.x1 + s.x2) / 2, origMidY = (s.y1 + s.y2) / 2;
          const dx = newPos.x - origMidX, dy = newPos.y - origMidY;
          ent.x1 = s.x1 + dx; ent.y1 = s.y1 + dy;
          ent.x2 = s.x2 + dx; ent.y2 = s.y2 + dy;
        }
      } else if (ent.type === 'circle') {
        if (grip.type === 'center') {
          ent.cx = newPos.x; ent.cy = newPos.y; ent.r = s.r;
        } else if (grip.type === 'quadrant') {
          ent.cx = s.cx; ent.cy = s.cy;
          ent.r = Math.max(0.5, dist(s.cx, s.cy, newPos.x, newPos.y));
        }
      } else if (ent.type === 'ellipse') {
        if (grip.type === 'center') {
          ent.cx = newPos.x; ent.cy = newPos.y;
        } else if (grip.type === 'quadrant') {
          const d = dist(s.cx, s.cy, newPos.x, newPos.y);
          if (grip.idx === 1 || grip.idx === 3) {
            ent.rx = Math.max(0.5, d);
          } else {
            ent.ry = Math.max(0.5, d);
          }
        }
      } else if (ent.type === 'spline') {
        if (grip.type === 'vertex' && s.points && s.points[grip.idx]) {
          ent.points = s.points.map((p, idx) => idx === grip.idx ? { ...p,x: newPos.x, y: newPos.y } : { ...p });
        }
      } else if (ent.type === 'xline' || ent.type === 'ray') {
        if (grip.idx === 1) { ent.x1 = newPos.x; ent.y1 = newPos.y; }
        else if (grip.idx === 2) { ent.x2 = newPos.x; ent.y2 = newPos.y; }
      } else if (ent.type === 'point') {
        ent.x = newPos.x; ent.y = newPos.y;
      } else if (ent.type === 'arc') {
        if (grip.type === 'center') {
          ent.cx = newPos.x; ent.cy = newPos.y;
        } else if (grip.type === 'endpoint') {
          const ang = Math.atan2(newPos.y - s.cy, newPos.x - s.cx);
          if (grip.idx === 1) ent.startAngle = ang;
          else if (grip.idx === 3) ent.endAngle = ang;
        } else if (grip.type === 'midpoint') {
          ent.r = Math.max(0.5, dist(s.cx, s.cy, newPos.x, newPos.y));
        }
      } else if (ent.type === 'rectangle') {
        if (grip.type === 'midpoint') {
          if (grip.idx === 0) { // Bottom edge
            const oppY = s.y + s.height;
            ent.y = Math.min(newPos.y, oppY);
            ent.height = Math.max(0.1, Math.abs(newPos.y - oppY));
          } else if (grip.idx === 1) { // Right edge
            ent.width = Math.max(0.1, newPos.x - s.x);
          } else if (grip.idx === 2) { // Top edge
            ent.height = Math.max(0.1, newPos.y - s.y);
          } else if (grip.idx === 3) { // Left edge
            const oppX = s.x + s.width;
            ent.x = Math.min(newPos.x, oppX);
            ent.width = Math.max(0.1, Math.abs(newPos.x - oppX));
          }
        }
      } else if (ent.type === 'polyline') {
        if ((grip.type === 'vertex' || grip.type === 'corner') && s.points && s.points[grip.idx]) {
          ent.points = s.points.map((p, idx) => idx === grip.idx ? { ...p,x: newPos.x, y: newPos.y } : { ...p });
        } else if (grip.type === 'midpoint' && s.points && grip.idx>=0 && grip.idx < s.points.length-(s.closed?0:1)) {
          const p1 = s.points[grip.idx], p2 = s.points[(grip.idx + 1)%s.points.length];
          const curMidX = (p1.x + p2.x) / 2, curMidY = (p1.y + p2.y) / 2;
          const dx = newPos.x - curMidX, dy = newPos.y - curMidY;
          ent.points = s.points.map((p, idx) => (idx === grip.idx || idx === (grip.idx + 1)%s.points.length) ? { ...p,x: p.x + dx, y: p.y + dy } : { ...p });
        }
      } else if (ent.type === 'dimension') {
        if (ent.dimType === 'radial' || ent.dimType === 'diameter') {
          if (grip.type === 'center') {
            ent.cx = newPos.x; ent.cy = newPos.y;
          } else {
            ent.angle = Math.atan2(newPos.y - ent.cy, newPos.x - ent.cx);
          }
        } else if (ent.dimType === 'angular') {
          if (grip.type === 'center') {
            ent.cx = newPos.x; ent.cy = newPos.y;
          } else if (grip.type === 'contact') {
            const a = Math.atan2(newPos.y - ent.cy, newPos.x - ent.cx);
            if (grip.idx === 1) ent.startAngle = a;
            else if (grip.idx === 2) ent.endAngle = a;
          } else if (grip.type === 'dimline') {
            ent.r = Math.max(5, dist(ent.cx, ent.cy, newPos.x, newPos.y));
          }
        } else if (ent.dimType === 'ordinate') {
          if (grip.type === 'origin1') {
            ent.x1 = newPos.x; ent.y1 = newPos.y;
          } else {
            ent.x2 = newPos.x; ent.y2 = newPos.y;
          }
        } else if (ent.dimType === 'arclength') {
          if (grip.type === 'center') {
            ent.cx = newPos.x; ent.cy = newPos.y;
          } else if (grip.type === 'dimline') {
            ent.offsetDist = Math.max(1, dist(ent.cx, ent.cy, newPos.x, newPos.y) - ent.r);
          }
        } else {
          // Stretch reference points or adjust dimension line offset
          if (grip.type === 'origin1') {
            ent.x1 = newPos.x; ent.y1 = newPos.y;
          } else if (grip.type === 'origin2') {
            ent.x2 = newPos.x; ent.y2 = newPos.y;
          } else if (grip.type === 'dimline' || grip.type === 'arrow1' || grip.type === 'arrow2') {
            if (ent.dimType === 'linear') {
              const midY = (ent.y1 + ent.y2) / 2, midX = (ent.x1 + ent.x2) / 2;
              let orient = ent.linearOrientation || 'auto';
              if (orient === 'horizontal' || (orient === 'auto' && Math.abs(newPos.y - midY) >= Math.abs(newPos.x - midX))) {
                ent.linearOrientation = 'horizontal';
                ent.dimY = newPos.y;
                ent.offsetDist = newPos.y - midY;
              } else {
                ent.linearOrientation = 'vertical';
                ent.dimX = newPos.x;
                ent.offsetDist = newPos.x - midX;
              }
            } else {
              // Aligned: calculate perpendicular offset from line p1 -> p2
              const dx = ent.x2 - ent.x1, dy = ent.y2 - ent.y1;
              const len = Math.hypot(dx, dy);
              if (len > 0) {
                const nx = -dy / len, ny = dx / len;
                ent.offsetDist = (newPos.x - ent.x1) * nx + (newPos.y - ent.y1) * ny;
              }
            }
          }
        }
      } else if (ent.type === 'hatch') {
        if (!ent.boundaryPoints) ent.boundaryPoints = getHatchPolygon(s);
        if (ent.boundaryPoints && ent.boundaryPoints.length >= 3) {
          if (grip.type === 'center') {
            let origX = 0, origY = 0;
            s.boundaryPoints.forEach(p => { origX += p.x; origY += p.y; });
            const origCx = origX / s.boundaryPoints.length, origCy = origY / s.boundaryPoints.length;
            const dx = newPos.x - origCx, dy = newPos.y - origCy;
            ent.boundaryPoints = s.boundaryPoints.map(p => ({ x: p.x + dx, y: p.y + dy }));
          } else if (grip.type === 'vertex') {
            ent.boundaryPoints = s.boundaryPoints.map((p, idx) => idx === grip.idx ? { ...p,x: newPos.x, y: newPos.y } : { ...p });
          } else if (grip.type === 'midpoint') {
            const N = s.boundaryPoints.length;
            const p1 = s.boundaryPoints[grip.idx], p2 = s.boundaryPoints[(grip.idx + 1) % N];
            const origMidX = (p1.x + p2.x) / 2, origMidY = (p1.y + p2.y) / 2;
            const dx = newPos.x - origMidX, dy = newPos.y - origMidY;
            ent.boundaryPoints = s.boundaryPoints.map((p, idx) => {
              if (idx === grip.idx || idx === (grip.idx + 1) % N) return { x: p.x + dx, y: p.y + dy };
              return { x: p.x, y: p.y };
            });
          }
        }
      } else if (ent.type === 'insert' || ent.type === 'text') {
        ent.x = newPos.x; ent.y = newPos.y;
      } else if (ent.type === 'leader') {
        if (!ent.points) ent.points = [];
        const sPts = (s && s.points) ? s.points : ent.points;
        if (grip.type === 'tip') {
          ent.points[0] = { x: newPos.x, y: newPos.y };
        } else if (grip.type === 'shoulder') {
          const origX = sPts[1] ? sPts[1].x : newPos.x;
          const origY = sPts[1] ? sPts[1].y : newPos.y;
          const dx = newPos.x - origX, dy = newPos.y - origY;
          ent.points[1] = { x: newPos.x, y: newPos.y };
          if (ent.points[2] && sPts[2]) {
            ent.points[2] = { x: sPts[2].x + dx, y: sPts[2].y + dy };
          }
        } else if (grip.type === 'landing') {
          ent.points[2] = { x: newPos.x, y: newPos.y };
          if (ent.points[1]) {
            ent.landingLength = Math.hypot(newPos.x - ent.points[1].x, newPos.y - ent.points[1].y);
          }
        }
      }
    }

    // Direct in-place displacement of any CAD entity
    function translateEntity(e, dx, dy) {
      if (e.type === 'line' || e.type === 'xline' || e.type === 'ray') {
        e.x1 += dx; e.y1 += dy;
        e.x2 += dx; e.y2 += dy;
      } else if (e.type === 'dimension') {
        if (e.x1 !== undefined) { e.x1 += dx; e.y1 += dy; }
        if (e.x2 !== undefined) { e.x2 += dx; e.y2 += dy; }
        if (e.dimX !== null && e.dimX !== undefined) e.dimX += dx;
        if (e.dimY !== null && e.dimY !== undefined) e.dimY += dy;
        if (e.cx !== undefined) { e.cx += dx; e.cy += dy; }
      } else if (e.type === 'rectangle' || e.type === 'text' || e.type === 'insert' || e.type === 'point') {
        e.x += dx; e.y += dy;
      } else if (e.type === 'circle' || e.type === 'arc' || e.type === 'ellipse') {
        e.cx += dx; e.cy += dy;
      } else if (e.type === 'polyline' || e.type === 'spline') {
        e.points.forEach(p => { p.x += dx; p.y += dy; });
      } else if (e.type === 'hatch') {
        if (!e.boundaryPoints) e.boundaryPoints = getHatchPolygon(e);
        if (e.boundaryPoints) {
          e.boundaryPoints.forEach(p => { p.x += dx; p.y += dy; });
        }
        if (Array.isArray(e.extraBoundaries)) {
          e.extraBoundaries.forEach(loop => {
            if (Array.isArray(loop)) loop.forEach(p => { p.x += dx; p.y += dy; });
          });
        }
      } else if (e.type === 'leader') {
        if (e.points) e.points.forEach(p => { p.x += dx; p.y += dy; });
      }
      return e;
    }

    // --- Entity Hit Testing ---
    function hitTestEntity(ent, wx, wy) {
      const tol = 8 / cad.viewport.zoom;
      if (ent.type === 'line') {
        return pointToSegmentDistance(wx, wy, ent.x1, ent.y1, ent.x2, ent.y2) <= tol;
      }
      if (ent.type === 'polyline') {
        const edge=nearestPathEdge(ent,{x:wx,y:wy});return !!edge&&pointDistance({x:wx,y:wy},nearestOnEdge(edge,{x:wx,y:wy}))<=tol;
      }
      if (ent.type === 'rectangle') {
        const x1 = ent.x, y1 = ent.y, x2 = ent.x + ent.width, y2 = ent.y + ent.height;
        return (
          pointToSegmentDistance(wx, wy, x1, y1, x2, y1) <= tol ||
          pointToSegmentDistance(wx, wy, x2, y1, x2, y2) <= tol ||
          pointToSegmentDistance(wx, wy, x2, y2, x1, y2) <= tol ||
          pointToSegmentDistance(wx, wy, x1, y2, x1, y1) <= tol
        );
      }
      if (ent.type === 'circle') {
        const d = dist(wx, wy, ent.cx, ent.cy);
        return Math.abs(d - ent.r) <= tol;
      }
      if (ent.type === 'arc') {
        const d = dist(wx, wy, ent.cx, ent.cy);
        if (Math.abs(d - ent.r) > tol) return false;
        let ang = Math.atan2(wy - ent.cy, wx - ent.cx);
        while (ang < 0) ang += Math.PI * 2;
        let s = ent.startAngle, e = ent.endAngle;
        while (s < 0) s += Math.PI * 2; while (s >= Math.PI * 2) s -= Math.PI * 2;
        while (e < 0) e += Math.PI * 2; while (e >= Math.PI * 2) e -= Math.PI * 2;
        if (ent.ccw) {
          return s <= e ? (ang >= s && ang <= e) : (ang >= s || ang <= e);
        } else {
          return s <= e ? (ang <= s || ang >= e) : (ang <= s && ang >= e);
        }
      }
      if (ent.type === 'dimension') {
        if (ent.dimType === 'radial' || ent.dimType === 'diameter') {
          return dist(wx, wy, ent.cx, ent.cy) <= tol * 2;
        }
        if (ent.dimType === 'angular') {
          const d1 = dist(wx, wy, ent.cx || 0, ent.cy || 0);
          const r = ent.r || 30;
          return Math.abs(d1 - r) <= tol * 2 || dist(wx, wy, ent.x1 || 0, ent.y1 || 0) <= tol * 2 || dist(wx, wy, ent.x2 || 0, ent.y2 || 0) <= tol * 2;
        }
        if (ent.dimType === 'ordinate') {
          return dist(wx, wy, ent.x1 || 0, ent.y1 || 0) <= tol * 2 || dist(wx, wy, ent.x2 || 0, ent.y2 || 0) <= tol * 2 || pointToSegmentDistance(wx, wy, ent.x1 || 0, ent.y1 || 0, ent.x2 || 0, ent.y2 || 0) <= tol;
        }
        if (ent.dimType === 'arclength') {
          const d1 = dist(wx, wy, ent.cx || 0, ent.cy || 0);
          const r = (ent.r || 30) + (ent.offsetDist || 15);
          return Math.abs(d1 - r) <= tol * 2;
        }
        const geom = getDimensionGeometry(ent);
        if (geom) {
          return (
            dist(wx, wy, ent.x1, ent.y1) <= tol * 2 ||
            dist(wx, wy, ent.x2, ent.y2) <= tol * 2 ||
            pointToSegmentDistance(wx, wy, ent.x1, ent.y1, geom.d1.x, geom.d1.y) <= tol ||
            pointToSegmentDistance(wx, wy, ent.x2, ent.y2, geom.d2.x, geom.d2.y) <= tol ||
            pointToSegmentDistance(wx, wy, geom.d1.x, geom.d1.y, geom.d2.x, geom.d2.y) <= tol ||
            dist(wx, wy, geom.textCenter.x, geom.textCenter.y) <= tol * 3
          );
        }
        return dist(wx, wy, ent.x1, ent.y1) <= tol * 2 || dist(wx, wy, ent.x2, ent.y2) <= tol * 2;
      }
      if (ent.type === 'ellipse') {
        const rad = (ent.rotation || 0) * Math.PI / 180;
        const cos = Math.cos(-rad), sin = Math.sin(-rad);
        const dx = wx - ent.cx, dy = wy - ent.cy;
        const unrotX = dx * cos - dy * sin;
        const unrotY = dx * sin + dy * cos;
        const rx = Math.max(0.001, ent.rx), ry = Math.max(0.001, ent.ry);
        const val = (unrotX * unrotX) / (rx * rx) + (unrotY * unrotY) / (ry * ry);
        const approxDist = Math.abs(Math.sqrt(val) - 1) * Math.min(rx, ry);
        return approxDist <= tol;
      }
      if (ent.type === 'spline') {
        const pts = tessellateSpline(ent.points || [], ent.closed);
        for (let i = 0; i < pts.length - 1; i++) {
          if (pointToSegmentDistance(wx, wy, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= tol) return true;
        }
        return false;
      }
      if (ent.type === 'xline') {
        const dx = ent.x2 - ent.x1, dy = ent.y2 - ent.y1;
        const len = Math.hypot(dx, dy);
        if (len < 1e-9) return dist(wx, wy, ent.x1, ent.y1) <= tol;
        const distToLine = Math.abs((wy - ent.y1) * dx - (wx - ent.x1) * dy) / len;
        return distToLine <= tol;
      }
      if (ent.type === 'ray') {
        const dx = ent.x2 - ent.x1, dy = ent.y2 - ent.y1;
        const len = Math.hypot(dx, dy);
        if (len < 1e-9) return dist(wx, wy, ent.x1, ent.y1) <= tol;
        const t = ((wx - ent.x1) * dx + (wy - ent.y1) * dy) / (len * len);
        if (t < 0) return dist(wx, wy, ent.x1, ent.y1) <= tol;
        const projX = ent.x1 + t * dx, projY = ent.y1 + t * dy;
        return dist(wx, wy, projX, projY) <= tol;
      }
      if (ent.type === 'point') {
        return dist(wx, wy, ent.x, ent.y) <= Math.max(tol, (cad.pdsize || 10) / cad.viewport.zoom);
      }
      if (ent.type === 'insert') {
        const b = getEntityBounds(ent);
        return wx >= b.xMin - tol && wx <= b.xMax + tol && wy >= b.yMin - tol && wy <= b.yMax + tol;
      }
      if (ent.type === 'hatch') {
        const polys = getHatchPolygons(ent);
        if (polys.length > 0) {
          for (const poly of polys) {
            if (!poly || poly.length < 3) continue;
            if (pointInPolygon(wx, wy, poly)) return true;
            for (let i = 0; i < poly.length; i++) {
              const next = poly[(i + 1) % poly.length];
              if (pointToSegmentDistance(wx, wy, poly[i].x, poly[i].y, next.x, next.y) <= tol) return true;
            }
          }
          return false;
        }
        const bound = cad.entities.find(e => e.id === ent.boundaryId);
        if (!bound) return false;
        return hitTestEntity(bound, wx, wy);
      }
      if (ent.type === 'text') {
        return dist(wx, wy, ent.x, ent.y) <= tol * 3;
      }
      if (ent.type === 'leader') {
        if (!ent.points || ent.points.length < 2) return false;
        for (let i = 0; i < ent.points.length - 1; i++) {
          if (pointToSegmentDistance(wx, wy, ent.points[i].x, ent.points[i].y, ent.points[i + 1].x, ent.points[i + 1].y) <= tol) return true;
        }
        if (dist(wx, wy, ent.points[0].x, ent.points[0].y) <= tol * 2) return true;
        const last = ent.points[ent.points.length - 1];
        if (dist(wx, wy, last.x, last.y) <= tol * 3) return true;
        return false;
      }
      return false;
    }

    // Comprehensive Crossing Box Selection (Right-to-Left "Left Drag"):
    // Selects entity if ANY point of that entity is inside or touches the box!
    function entityCrossesBox(e, minX, minY, maxX, maxY) {
      if(e.type==='polyline'&&e.points?.some(p=>p.bulge))e={...e,points:pathSamples(e)};
      const boxSegs = [
        [minX, minY, maxX, minY], [maxX, minY, maxX, maxY],
        [maxX, maxY, minX, maxY], [minX, maxY, minX, minY]
      ];
      const boxCorners = [
        { x: minX, y: minY }, { x: maxX, y: minY },
        { x: maxX, y: maxY }, { x: minX, y: maxY }
      ];

      function segCrosses(x1, y1, x2, y2) {
        if (pointInBox(x1, y1, minX, minY, maxX, maxY) || pointInBox(x2, y2, minX, minY, maxX, maxY)) return true;
        return boxSegs.some(([sx1, sy1, sx2, sy2]) => lineLineIntersection(x1, y1, x2, y2, sx1, sy1, sx2, sy2) !== null);
      }

      if (e.type === 'line') {
        return segCrosses(e.x1, e.y1, e.x2, e.y2);
      }

      if (e.type === 'rectangle') {
        const rx1 = Math.min(e.x, e.x + e.width);
        const rx2 = Math.max(e.x, e.x + e.width);
        const ry1 = Math.min(e.y, e.y + e.height);
        const ry2 = Math.max(e.y, e.y + e.height);
        // Overlap: If any point of the rectangle is in the box, or box is inside rectangle!
        return !(maxX < rx1 || minX > rx2 || maxY < ry1 || minY > ry2);
      }

      if (e.type === 'polyline') {
        const pts = e.points || [];
        if (pts.some(p => pointInBox(p.x, p.y, minX, minY, maxX, maxY))) return true;
        for (let i = 0; i < pts.length - 1; i++) {
          if (segCrosses(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y)) return true;
        }
        if (e.closed && pts.length > 2) {
          if (segCrosses(pts[pts.length - 1].x, pts[pts.length - 1].y, pts[0].x, pts[0].y)) return true;
        }
        return false;
      }

      if (e.type === 'circle') {
        // Center in box
        if (pointInBox(e.cx, e.cy, minX, minY, maxX, maxY)) return true;
        // Any box corner inside circle
        if (boxCorners.some(c => distSq(c.x, c.y, e.cx, e.cy) <= e.r * e.r)) return true;
        // Circumference intersects any box edge
        for (let s of boxSegs) {
          if (lineCircleIntersections(s[0], s[1], s[2], s[3], e.cx, e.cy, e.r).length > 0) return true;
        }
        return false;
      }

      if (e.type === 'arc') {
        // Center in box
        if (pointInBox(e.cx, e.cy, minX, minY, maxX, maxY)) return true;
        // Start, end, or mid-arc point in box
        const pStart = { x: e.cx + e.r * Math.cos(e.startAngle), y: e.cy + e.r * Math.sin(e.startAngle) };
        const pEnd = { x: e.cx + e.r * Math.cos(e.endAngle), y: e.cy + e.r * Math.sin(e.endAngle) };
        if (pointInBox(pStart.x, pStart.y, minX, minY, maxX, maxY) || pointInBox(pEnd.x, pEnd.y, minX, minY, maxX, maxY)) return true;
        const midA = (e.startAngle + e.endAngle) / 2;
        const pMid = { x: e.cx + e.r * Math.cos(midA), y: e.cy + e.r * Math.sin(midA) };
        if (pointInBox(pMid.x, pMid.y, minX, minY, maxX, maxY)) return true;
        // Arc curve intersects box segment
        for (let s of boxSegs) {
          const inters = lineCircleIntersections(s[0], s[1], s[2], s[3], e.cx, e.cy, e.r);
          for (let pt of inters) {
            let ang = Math.atan2(pt.y - e.cy, pt.x - e.cx);
            while (ang < 0) ang += Math.PI * 2;
            let sa = e.startAngle, ea = e.endAngle;
            while (sa < 0) sa += Math.PI * 2; while (sa >= Math.PI * 2) sa -= Math.PI * 2;
            while (ea < 0) ea += Math.PI * 2; while (ea >= Math.PI * 2) ea -= Math.PI * 2;
            const onArc = e.ccw ? (sa <= ea ? (ang >= sa && ang <= ea) : (ang >= sa || ang <= ea))
                                : (sa <= ea ? (ang <= sa || ang >= ea) : (ang <= sa && ang >= ea));
            if (onArc) return true;
          }
        }
        return false;
      }

      if (e.type === 'dimension') {
        if (pointInBox(e.x1, e.y1, minX, minY, maxX, maxY) || pointInBox(e.x2, e.y2, minX, minY, maxX, maxY)) return true;
        if (segCrosses(e.x1, e.y1, e.x2, e.y2)) return true;
        const db = getEntityBounds(e);
        return !(db.xMax < minX || db.xMin > maxX || db.yMax < minY || db.yMin > maxY);
      }

      if (e.type === 'text') {
        if (pointInBox(e.x, e.y, minX, minY, maxX, maxY)) return true;
        const tb = getEntityBounds(e);
        return !(tb.xMax < minX || tb.xMin > maxX || tb.yMax < minY || tb.yMin > maxY);
      }

      if (e.type === 'insert') {
        if (pointInBox(e.x, e.y, minX, minY, maxX, maxY)) return true;
        const ib = getEntityBounds(e);
        return !(ib.xMax < minX || ib.xMin > maxX || ib.yMax < minY || ib.yMin > maxY);
      }

      if (e.type === 'leader') {
        if (e.points && e.points.length >= 2) {
          if (e.points.some(p => pointInBox(p.x, p.y, minX, minY, maxX, maxY))) return true;
          for (let i = 0; i < e.points.length - 1; i++) {
            if (segCrosses(e.points[i].x, e.points[i].y, e.points[i + 1].x, e.points[i + 1].y)) return true;
          }
        }
        const lb = getEntityBounds(e);
        return !(lb.xMax < minX || lb.xMin > maxX || lb.yMax < minY || lb.yMin > maxY);
      }

      if (e.type === 'hatch') {
        const poly = getHatchPolygon(e);
        if (poly && poly.length >= 3) {
          // 1. Any vertex inside box
          if (poly.some(p => pointInBox(p.x, p.y, minX, minY, maxX, maxY))) return true;
          // 2. Any boundary segment crosses box edges
          for (let i = 0; i < poly.length; i++) {
            const next = poly[(i + 1) % poly.length];
            if (segCrosses(poly[i].x, poly[i].y, next.x, next.y)) return true;
          }
          // 3. Any box corner inside hatch polygon
          if (boxCorners.some(c => pointInPolygon(c.x, c.y, poly))) return true;
          // 4. Box center inside hatch polygon
          const midX = (minX + maxX) / 2, midY = (minY + maxY) / 2;
          if (pointInPolygon(midX, midY, poly)) return true;
        }
        if (e.boundaryId) {
          const bound = cad.entities.find(b => b.id === e.boundaryId);
          if (bound && entityCrossesBox(bound, minX, minY, maxX, maxY)) return true;
        }
        const hb = getEntityBounds(e);
        return !(hb.xMax < minX || hb.xMin > maxX || hb.yMax < minY || hb.yMin > maxY);
      }

      if (e.type === 'ellipse') {
        if (pointInBox(e.cx, e.cy, minX, minY, maxX, maxY)) return true;
        const pts: Point[] = [];
        const rad = (e.rotation || 0) * Math.PI / 180;
        const cos = Math.cos(rad), sin = Math.sin(rad);
        for (let i = 0; i < 32; i++) {
          const th = (i * 2 * Math.PI) / 32;
          const px = e.rx * Math.cos(th), py = e.ry * Math.sin(th);
          pts.push({ x: e.cx + px * cos - py * sin, y: e.cy + px * sin + py * cos });
        }
        if (pts.some(p => pointInBox(p.x, p.y, minX, minY, maxX, maxY))) return true;
        for (let i = 0; i < pts.length; i++) {
          const next = pts[(i + 1) % pts.length];
          if (segCrosses(pts[i].x, pts[i].y, next.x, next.y)) return true;
        }
        return false;
      }

      if (e.type === 'spline') {
        const pts = tessellateSpline(e.points || [], e.closed);
        if (pts.some(p => pointInBox(p.x, p.y, minX, minY, maxX, maxY))) return true;
        for (let i = 0; i < pts.length - 1; i++) {
          if (segCrosses(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y)) return true;
        }
        return false;
      }

      if (e.type === 'xline') {
        return boxSegs.some(([sx1, sy1, sx2, sy2]) => {
          return lineLineIntersection(e.x1, e.y1, e.x2, e.y2, sx1, sy1, sx2, sy2) !== null;
        }) || pointInBox(e.x1, e.y1, minX, minY, maxX, maxY);
      }

      if (e.type === 'ray') {
        if (pointInBox(e.x1, e.y1, minX, minY, maxX, maxY)) return true;
        const dx = e.x2 - e.x1, dy = e.y2 - e.y1;
        const farPt = { x: e.x1 + dx * 1e6, y: e.y1 + dy * 1e6 };
        return segCrosses(e.x1, e.y1, farPt.x, farPt.y);
      }

      if (e.type === 'point') {
        return pointInBox(e.x, e.y, minX, minY, maxX, maxY);
      }

      const b = getEntityBounds(e);
      return !(b.xMax < minX || b.xMin > maxX || b.yMax < minY || b.yMin > maxY);
    }


    function transformEntity(ent: any, kind: string, fn: any, opts: any = {}) {
      const e = JSON.parse(JSON.stringify(ent));
      const mapXY = (x, y) => fn({ x, y });
      const isMirror = kind === 'mirror';
      const factor = opts.factor || 1;

      if (e.type === 'line' || e.type === 'dimension') {
        const a = mapXY(e.x1, e.y1), b = mapXY(e.x2, e.y2);
        e.x1 = a.x; e.y1 = a.y; e.x2 = b.x; e.y2 = b.y;
        if (e.type === 'dimension') {
          if (isMirror) e.offsetDist = -e.offsetDist;
          if (kind === 'scale') e.offsetDist *= factor;
        }
      } else if (e.type === 'xline' || e.type === 'ray') {
        const a = mapXY(e.x1, e.y1), b = mapXY(e.x2, e.y2);
        e.x1 = a.x; e.y1 = a.y; e.x2 = b.x; e.y2 = b.y;
      } else if (e.type === 'point') {
        const p = mapXY(e.x, e.y);
        e.x = p.x; e.y = p.y;
      } else if (e.type === 'polyline') {
        e.points = e.points.map(p => ({...p,...fn(p),...(isMirror&&p.bulge?{bulge:-p.bulge}:{})}));
      } else if (e.type === 'spline') {
        if (e.points) e.points = e.points.map(p => fn(p));
      } else if (e.type === 'ellipse') {
        const c = mapXY(e.cx, e.cy);
        e.cx = c.x; e.cy = c.y;
        e.rx *= factor; e.ry *= factor;
        if (kind === 'rotate') {
          e.rotation = ((e.rotation || 0) + ((opts.angle || 0) * 180 / Math.PI)) % 360;
        }
      } else if (e.type === 'rectangle') {
        if (kind === 'rotate' || isMirror) {
          const pts = [
            { x: e.x, y: e.y }, { x: e.x + e.width, y: e.y },
            { x: e.x + e.width, y: e.y + e.height }, { x: e.x, y: e.y + e.height }
          ].map(p => fn(p));
          return { id: e.id, type: 'polyline', layer: e.layer, points: pts, closed: true,
                   color: e.color, lineWidth: e.lineWidth, lineType: e.lineType };
        }
        const a = mapXY(e.x, e.y);
        e.x = a.x; e.y = a.y; e.width *= factor; e.height *= factor;
      } else if (e.type === 'circle') {
        const c = mapXY(e.cx, e.cy);
        e.cx = c.x; e.cy = c.y; e.r *= factor;
      } else if (e.type === 'arc') {
        const s = mapXY(e.cx + e.r * Math.cos(e.startAngle), e.cy + e.r * Math.sin(e.startAngle));
        const en = mapXY(e.cx + e.r * Math.cos(e.endAngle), e.cy + e.r * Math.sin(e.endAngle));
        const midA = (e.startAngle + e.endAngle) / 2;
        const m = mapXY(e.cx + e.r * Math.cos(midA), e.cy + e.r * Math.sin(midA));
        if (isMirror) {
          // Exact 3-Point Arc solver on reflected points
          const solved = solve3PointArc(s, m, en);
          if (solved) {
            e.cx = solved.cx; e.cy = solved.cy; e.r = solved.r;
            e.startAngle = solved.startAngle; e.endAngle = solved.endAngle; e.ccw = solved.ccw;
          }
        } else {
          const c = mapXY(e.cx, e.cy);
          e.cx = c.x; e.cy = c.y; e.r *= factor;
          e.startAngle = Math.atan2(s.y - c.y, s.x - c.x);
          e.endAngle = Math.atan2(en.y - c.y, en.x - c.x);
        }
      } else if (e.type === 'text') {
        const p = mapXY(e.x, e.y);
        e.x = p.x; e.y = p.y;
        if (kind === 'rotate') e.rotation += (opts.angle || 0) * 180 / Math.PI;
        if (kind === 'scale') e.height *= factor;
      } else if (e.type === 'insert') {
        const p = mapXY(e.x, e.y);
        e.x = p.x; e.y = p.y;
        if (kind === 'scale') e.scale = (e.scale || 1) * factor;
        if (kind === 'rotate') e.rotation = ((e.rotation || 0) + (opts.angle || 0) * 180 / Math.PI) % 360;
        if(isMirror){const a=(ent.rotation||0)*Math.PI/180,q=mapXY(ent.x+Math.cos(a),ent.y+Math.sin(a));e.rotation=(Math.atan2(q.y-p.y,q.x-p.x)*180/Math.PI+180)%360;e.mirrored=!ent.mirrored;}
      } else if (e.type === 'leader') {
        if (e.points) e.points = e.points.map(p => fn(p));
        if (kind === 'scale') {
          if (e.arrowSize) e.arrowSize *= factor;
          if (e.textHeight) e.textHeight *= factor;
          if (e.landingLength) e.landingLength *= factor;
        }
      }
      return e;
    }

    // --- Phase 1: Core Modify Algorithms ---

    function trimEntity(targetEntity: any, cuttingEdges: any[], pickPoint: Point): { modified: any[]; added?: any[]; removedId?: string } | null {
      if(targetEntity?.type==='polyline'&&targetEntity.points?.some(p=>p.bulge))return null;
      if (!targetEntity || !isEntityEditable(targetEntity)) return null;

      if (targetEntity.type === 'line') {
        const x1 = targetEntity.x1, y1 = targetEntity.y1;
        const x2 = targetEntity.x2, y2 = targetEntity.y2;
        const lenSq = distSq(x1, y1, x2, y2);
        if (lenSq < 1e-12) return null;

        const tParams: number[] = [];
        cuttingEdges.forEach(ce => {
          if (ce.id === targetEntity.id) return;
          const pts = findEntityIntersections(targetEntity, ce);
          pts.forEach(p => {
            const dx = x2 - x1, dy = y2 - y1;
            const t = Math.abs(dx) > Math.abs(dy) ? (p.x - x1) / dx : (p.y - y1) / dy;
            if (t > 1e-6 && t < 1 - 1e-6) {
              if (!tParams.some(existing => Math.abs(existing - t) < 1e-5)) {
                tParams.push(t);
              }
            }
          });
        });

        if (tParams.length === 0) return null;
        tParams.sort((a, b) => a - b);
        const allT = [0, ...tParams, 1];

        const dx = x2 - x1, dy = y2 - y1;
        const tPick = ((pickPoint.x - x1) * dx + (pickPoint.y - y1) * dy) / lenSq;

        let foundIdx = 0;
        let minIntervalDist = Infinity;
        for (let i = 0; i < allT.length - 1; i++) {
          const midT = (allT[i] + allT[i + 1]) / 2;
          const d = Math.abs(tPick - midT);
          if (tPick >= allT[i] - 1e-5 && tPick <= allT[i + 1] + 1e-5) {
            foundIdx = i;
            break;
          }
          if (d < minIntervalDist) {
            minIntervalDist = d;
            foundIdx = i;
          }
        }

        const tStart = allT[foundIdx];
        const tEnd = allT[foundIdx + 1];

        if (foundIdx === 0) {
          targetEntity.x1 = x1 + tEnd * dx;
          targetEntity.y1 = y1 + tEnd * dy;
          return { modified: [targetEntity] };
        } else if (foundIdx === allT.length - 2) {
          targetEntity.x2 = x1 + tStart * dx;
          targetEntity.y2 = y1 + tStart * dy;
          return { modified: [targetEntity] };
        } else {
          const secondPiece = JSON.parse(JSON.stringify(targetEntity));
          secondPiece.id = uid();
          targetEntity.x2 = x1 + tStart * dx;
          targetEntity.y2 = y1 + tStart * dy;
          secondPiece.x1 = x1 + tEnd * dx;
          secondPiece.y1 = y1 + tEnd * dy;
          secondPiece.x2 = x2;
          secondPiece.y2 = y2;
          return { modified: [targetEntity], added: [secondPiece] };
        }
      } else if (targetEntity.type === 'circle') {
        const angleList: number[] = [];
        cuttingEdges.forEach(ce => {
          if (ce.id === targetEntity.id) return;
          const pts = findEntityIntersections(targetEntity, ce);
          pts.forEach(p => {
            const a = normalizeAngle(Math.atan2(p.y - targetEntity.cy, p.x - targetEntity.cx));
            if (!angleList.some(existing => Math.abs(existing - a) < 1e-5)) {
              angleList.push(a);
            }
          });
        });

        if (angleList.length < 2) return null;
        angleList.sort((a, b) => a - b);

        const aPick = normalizeAngle(Math.atan2(pickPoint.y - targetEntity.cy, pickPoint.x - targetEntity.cx));
        let cutStart = angleList[angleList.length - 1];
        let cutEnd = angleList[0];
        for (let i = 0; i < angleList.length; i++) {
          const a1 = angleList[i];
          const a2 = (i === angleList.length - 1) ? (angleList[0] + 2 * Math.PI) : angleList[i + 1];
          let testA = aPick;
          if (testA < a1) testA += 2 * Math.PI;
          if (testA >= a1 && testA <= a2) {
            cutStart = a1;
            cutEnd = normalizeAngle(a2);
            break;
          }
        }

        const newArc = createArc(
          targetEntity.cx,
          targetEntity.cy,
          targetEntity.r,
          cutEnd,
          cutStart,
          true,
          targetEntity.layer
        );
        newArc.color = targetEntity.color;
        newArc.lineWidth = targetEntity.lineWidth;
        newArc.lineType = targetEntity.lineType;
        newArc.lineTypeScale = targetEntity.lineTypeScale;
        return { modified: [], added: [newArc], removedId: targetEntity.id };
      } else if (targetEntity.type === 'arc') {
        const angles: number[] = [];
        cuttingEdges.forEach(ce => {
          if (ce.id === targetEntity.id) return;
          const pts = findEntityIntersections(targetEntity, ce);
          pts.forEach(p => {
            const a = normalizeAngle(Math.atan2(p.y - targetEntity.cy, p.x - targetEntity.cx));
            angles.push(a);
          });
        });
        if (angles.length === 0) return null;

        const sa = normalizeAngle(targetEntity.startAngle);
        const ea = normalizeAngle(targetEntity.endAngle);
        const span = ea >= sa ? (ea - sa) : (ea + 2 * Math.PI - sa);

        const validRels: number[] = [];
        angles.forEach(a => {
          let rel = a - sa;
          if (rel < 0) rel += 2 * Math.PI;
          if (rel > 1e-5 && rel < span - 1e-5) validRels.push(rel);
        });

        if (validRels.length === 0) return null;
        validRels.sort((a, b) => a - b);
        const allRels = [0, ...validRels, span];

        let pickRel = normalizeAngle(Math.atan2(pickPoint.y - targetEntity.cy, pickPoint.x - targetEntity.cx)) - sa;
        if (pickRel < 0) pickRel += 2 * Math.PI;

        let foundIdx = 0;
        for (let i = 0; i < allRels.length - 1; i++) {
          if (pickRel >= allRels[i] - 1e-5 && pickRel <= allRels[i + 1] + 1e-5) {
            foundIdx = i;
            break;
          }
        }

        if (foundIdx === 0) {
          targetEntity.startAngle = normalizeAngle(sa + allRels[1]);
          return { modified: [targetEntity] };
        } else if (foundIdx === allRels.length - 2) {
          targetEntity.endAngle = normalizeAngle(sa + allRels[foundIdx]);
          return { modified: [targetEntity] };
        } else {
          const secondArc = JSON.parse(JSON.stringify(targetEntity));
          secondArc.id = uid();
          targetEntity.endAngle = normalizeAngle(sa + allRels[foundIdx]);
          secondArc.startAngle = normalizeAngle(sa + allRels[foundIdx + 1]);
          return { modified: [targetEntity], added: [secondArc] };
        }
      } else if (targetEntity.type === 'polyline' && targetEntity.points && targetEntity.points.length > 1) {
        // Trim clicked segment of polyline
        const pts = targetEntity.points;
        let bestSegIdx = 0;
        let minD = Infinity;
        for (let i = 0; i < pts.length - 1; i++) {
          const d = pointToSegmentDistance(pickPoint.x, pickPoint.y, pts[i].x, pts[i].y, pts[i+1].x, pts[i+1].y);
          if (d < minD) {
            minD = d;
            bestSegIdx = i;
          }
        }
        const tempLine = createLine(pts[bestSegIdx].x, pts[bestSegIdx].y, pts[bestSegIdx+1].x, pts[bestSegIdx+1].y);
        const trimRes = trimEntity(tempLine, cuttingEdges, pickPoint);
        if (trimRes && trimRes.modified && trimRes.modified.length > 0) {
          const mod = trimRes.modified[0];
          pts[bestSegIdx] = { x: mod.x1, y: mod.y1 };
          pts[bestSegIdx + 1] = { x: mod.x2, y: mod.y2 };
          return { modified: [targetEntity] };
        }
      }
      return null;
    }

    function extendEntity(targetEntity: any, boundaryEdges: any[], pickPoint: Point): boolean {
      if(targetEntity?.type==='polyline'&&targetEntity.points?.some(p=>p.bulge))return false;
      if (!targetEntity || !isEntityEditable(targetEntity)) return false;
      if (targetEntity.type === 'line') {
        const x1 = targetEntity.x1, y1 = targetEntity.y1;
        const x2 = targetEntity.x2, y2 = targetEntity.y2;
        const d1 = dist(pickPoint.x, pickPoint.y, x1, y1);
        const d2 = dist(pickPoint.x, pickPoint.y, x2, y2);
        const extendP2 = d2 < d1;

        const origin = extendP2 ? { x: x2, y: y2 } : { x: x1, y: y1 };
        const other = extendP2 ? { x: x1, y: y1 } : { x: x2, y: y2 };
        const l = dist(origin.x, origin.y, other.x, other.y);
        if (l < 1e-10) return false;
        const dir = { x: (origin.x - other.x) / l, y: (origin.y - other.y) / l };

        const farPt = { x: origin.x + dir.x * 50000, y: origin.y + dir.y * 50000 };
        const testLine = { type: 'line', x1: origin.x, y1: origin.y, x2: farPt.x, y2: farPt.y };

        let closestT = Infinity;
        let bestPt: Point | null = null;

        boundaryEdges.forEach(be => {
          if (be.id === targetEntity.id) return;
          const pts = findEntityIntersections(testLine, be);
          pts.forEach(p => {
            const d = dist(origin.x, origin.y, p.x, p.y);
            if (d > 1e-4 && d < closestT) {
              closestT = d;
              bestPt = p;
            }
          });
        });

        if (bestPt) {
          if (extendP2) {
            targetEntity.x2 = (bestPt as Point).x;
            targetEntity.y2 = (bestPt as Point).y;
          } else {
            targetEntity.x1 = (bestPt as Point).x;
            targetEntity.y1 = (bestPt as Point).y;
          }
          return true;
        }
      } else if (targetEntity.type === 'polyline' && targetEntity.points && targetEntity.points.length >= 2 && !targetEntity.closed) {
        const pts = targetEntity.points;
        const dStart = dist(pickPoint.x, pickPoint.y, pts[0].x, pts[0].y);
        const dEnd = dist(pickPoint.x, pickPoint.y, pts[pts.length - 1].x, pts[pts.length - 1].y);
        if (dEnd <= dStart) {
          const tempLine = createLine(pts[pts.length - 2].x, pts[pts.length - 2].y, pts[pts.length - 1].x, pts[pts.length - 1].y);
          tempLine.id = targetEntity.id;
          if (extendEntity(tempLine, boundaryEdges, pts[pts.length - 1])) {
            pts[pts.length - 1] = { x: tempLine.x2, y: tempLine.y2 };
            return true;
          }
        } else {
          const tempLine = createLine(pts[0].x, pts[0].y, pts[1].x, pts[1].y);
          tempLine.id = targetEntity.id;
          if (extendEntity(tempLine, boundaryEdges, pts[0])) {
            pts[0] = { x: tempLine.x1, y: tempLine.y1 };
            return true;
          }
        }
      } else if (targetEntity.type === 'arc') {
        const fullCircle = { type: 'circle', cx: targetEntity.cx, cy: targetEntity.cy, r: targetEntity.r };
        const intAngles: number[] = [];
        boundaryEdges.forEach(be => {
          if (be.id === targetEntity.id) return;
          const pts = findEntityIntersections(fullCircle, be);
          pts.forEach(p => {
            intAngles.push(normalizeAngle(Math.atan2(p.y - targetEntity.cy, p.x - targetEntity.cx)));
          });
        });
        if (intAngles.length === 0) return false;
        const sa = normalizeAngle(targetEntity.startAngle);
        const ea = normalizeAngle(targetEntity.endAngle);
        const pStart = { x: targetEntity.cx + targetEntity.r * Math.cos(sa), y: targetEntity.cy + targetEntity.r * Math.sin(sa) };
        const pEnd = { x: targetEntity.cx + targetEntity.r * Math.cos(ea), y: targetEntity.cy + targetEntity.r * Math.sin(ea) };
        const extendEnd = dist(pickPoint.x, pickPoint.y, pEnd.x, pEnd.y) <= dist(pickPoint.x, pickPoint.y, pStart.x, pStart.y);

        if (extendEnd) {
          let bestDelta = Infinity;
          let bestA: number | null = null;
          for (const a of intAngles) {
            let delta = targetEntity.ccw !== false ? normalizeAngle(a - ea) : normalizeAngle(ea - a);
            if (delta > 1e-4 && delta < bestDelta) {
              bestDelta = delta;
              bestA = a;
            }
          }
          if (bestA !== null) {
            targetEntity.endAngle = bestA;
            return true;
          }
        } else {
          let bestDelta = Infinity;
          let bestA: number | null = null;
          for (const a of intAngles) {
            let delta = targetEntity.ccw !== false ? normalizeAngle(sa - a) : normalizeAngle(a - sa);
            if (delta > 1e-4 && delta < bestDelta) {
              bestDelta = delta;
              bestA = a;
            }
          }
          if (bestA !== null) {
            targetEntity.startAngle = bestA;
            return true;
          }
        }
      }
      return false;
    }

    function extractClosestPolylineSegment(ent: any, pickPt: Point): { segIndex: number; tempLine: any } | null {
      if (ent.type !== 'polyline' || !ent.points || ent.points.length < 2) return null;
      let bestIdx = 0;
      let bestD = Infinity;
      const n = ent.closed ? ent.points.length : ent.points.length - 1;
      for (let i = 0; i < n; i++) {
        const pA = ent.points[i];
        const pB = ent.points[(i + 1) % ent.points.length];
        const d = pointToSegmentDistance(pickPt.x, pickPt.y, pA.x, pA.y, pB.x, pB.y);
        if (d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      }
      const pA = ent.points[bestIdx];
      const pB = ent.points[(bestIdx + 1) % ent.points.length];
      const tempLine = createLine(pA.x, pA.y, pB.x, pB.y, ent.layer);
      tempLine.color = ent.color;
      tempLine.lineWidth = ent.lineWidth;
      tempLine.lineType = ent.lineType;
      return { segIndex: bestIdx, tempLine };
    }

    function filletEntities(e1:any,p1:Point,e2:any,p2:Point,radius=0):{modified:any[];added?:any[]}|null {
      if(!e1||!e2||!isEntityEditable(e1)||!isEntityEditable(e2))return null;
      const isPath=(e:any)=>['polyline','rectangle'].includes(e.type);
      if(e1.id===e2.id){
        if(!isPath(e1))return null;
        const a=nearestPathEdge(e1,p1),b=nearestPathEdge(e1,p2);if(!a||!b||a.index===b.index)return null;
        const changed=filletPathCorner(e1,a.index,b.index,radius);if(!changed)return null;
        Object.assign(e1,changed);return {modified:[e1]};
      }
      const edge1=isPath(e1)?nearestPathEdge(e1,p1):null,edge2=isPath(e2)?nearestPathEdge(e2,p2):null;
      if((edge1?.arc)||(edge2?.arc)||(!edge1&&e1.type!=='line')||(!edge2&&e2.type!=='line'))return null;
      const line=(e:any,edge:any)=>edge?{...e,type:'line',x1:edge.a.x,y1:edge.a.y,x2:edge.b.x,y2:edge.b.y}:e;
      const result=filletLineGeometry(line(e1,edge1),p1,line(e2,edge2),p2,radius);if(!result)return null;
      const replace=(e:any,edge:any,changed:any)=>{
        if(!edge)return changed;
        if(e.closed||e.type==='rectangle')return null;
        const copy=JSON.parse(JSON.stringify(e)),a={x:changed.x1,y:changed.y1},b={x:changed.x2,y:changed.y2};
        const moveA=pointDistance(edge.a,a)>1e-9,moveB=pointDistance(edge.b,b)>1e-9;
        if((moveA&&edge.index!==0)||(moveB&&edge.index!==copy.points.length-2))return null;
        if(moveA)copy.points[0]={...copy.points[0],...a};if(moveB)copy.points[copy.points.length-1]={...copy.points[copy.points.length-1],...b};return copy;
      };
      const one=replace(e1,edge1,result.lines[0]),two=replace(e2,edge2,result.lines[1]);if(!one||!two)return null;
      Object.assign(e1,one);Object.assign(e2,two);
      const added=result.arc?[{...e1,...result.arc,id:uid(),type:'arc'}]:[];
      return {modified:[e1,e2],added};
    }

    function chamferEntities(e1: any, p1: Point, e2: any, p2: Point, dist1: number, dist2: number): { modified: any[]; added?: any[] } | null {
      if (!e1 || !e2 || !isEntityEditable(e1) || !isEntityEditable(e2)) return null;
      if([e1,e2].some(e=>e.type==='polyline'&&e.points?.some(p=>p.bulge)))return null;
      if (e1.type === 'polyline' || e2.type === 'polyline') {
        const s1 = e1.type === 'polyline' ? extractClosestPolylineSegment(e1, p1) : null;
        const s2 = e2.type === 'polyline' ? extractClosestPolylineSegment(e2, p2) : null;
        const l1 = s1 ? s1.tempLine : e1;
        const l2 = s2 ? s2.tempLine : e2;
        if (l1.type !== 'line' || l2.type !== 'line') return null;
        const res = chamferEntities(l1, p1, l2, p2, dist1, dist2);
        if (!res) return null;
        if (s1) {
          e1.points[s1.segIndex] = { x: l1.x1, y: l1.y1 };
          e1.points[(s1.segIndex + 1) % e1.points.length] = { x: l1.x2, y: l1.y2 };
        }
        if (s2) {
          e2.points[s2.segIndex] = { x: l2.x1, y: l2.y1 };
          e2.points[(s2.segIndex + 1) % e2.points.length] = { x: l2.x2, y: l2.y2 };
        }
        return { modified: [e1, e2], added: res.added };
      }
      if (e1.type !== 'line' || e2.type !== 'line') return null;

      const corner = infiniteLineIntersection(e1.x1, e1.y1, e1.x2, e1.y2, e2.x1, e2.y1, e2.x2, e2.y2);
      if (!corner) return null;

      const d1a = dist(p1.x, p1.y, e1.x1, e1.y1);
      const d1b = dist(p1.x, p1.y, e1.x2, e1.y2);
      const d1aCorner = dist(corner.x, corner.y, e1.x1, e1.y1);
      const d1bCorner = dist(corner.x, corner.y, e1.x2, e1.y2);
      let keepP1: Point;
      if (d1aCorner < 1e-4) keepP1 = { x: e1.x2, y: e1.y2 };
      else if (d1bCorner < 1e-4) keepP1 = { x: e1.x1, y: e1.y1 };
      else if (Math.abs(d1a - d1b) < 1e-4) keepP1 = d1aCorner > d1bCorner ? { x: e1.x1, y: e1.y1 } : { x: e1.x2, y: e1.y2 };
      else keepP1 = d1a < d1b ? { x: e1.x1, y: e1.y1 } : { x: e1.x2, y: e1.y2 };

      const d2a = dist(p2.x, p2.y, e2.x1, e2.y1);
      const d2b = dist(p2.x, p2.y, e2.x2, e2.y2);
      const d2aCorner = dist(corner.x, corner.y, e2.x1, e2.y1);
      const d2bCorner = dist(corner.x, corner.y, e2.x2, e2.y2);
      let keepP2: Point;
      if (d2aCorner < 1e-4) keepP2 = { x: e2.x2, y: e2.y2 };
      else if (d2bCorner < 1e-4) keepP2 = { x: e2.x1, y: e2.y1 };
      else if (Math.abs(d2a - d2b) < 1e-4) keepP2 = d2aCorner > d2bCorner ? { x: e2.x1, y: e2.y1 } : { x: e2.x2, y: e2.y2 };
      else keepP2 = d2a < d2b ? { x: e2.x1, y: e2.y1 } : { x: e2.x2, y: e2.y2 };

      if (dist1 <= 1e-6 && dist2 <= 1e-6) {
        e1.x1 = keepP1.x; e1.y1 = keepP1.y;
        e1.x2 = corner.x; e1.y2 = corner.y;
        e2.x1 = keepP2.x; e2.y1 = keepP2.y;
        e2.x2 = corner.x; e2.y2 = corner.y;
        return { modified: [e1, e2] };
      }

      const v1 = { x: keepP1.x - corner.x, y: keepP1.y - corner.y };
      const v2 = { x: keepP2.x - corner.x, y: keepP2.y - corner.y };
      const len1 = Math.hypot(v1.x, v1.y), len2 = Math.hypot(v2.x, v2.y);
      if (len1 < 1e-7 || len2 < 1e-7) return null;
      const u1 = { x: v1.x / len1, y: v1.y / len1 };
      const u2 = { x: v2.x / len2, y: v2.y / len2 };

      const t1 = { x: corner.x + u1.x * dist1, y: corner.y + u1.y * dist1 };
      const t2 = { x: corner.x + u2.x * dist2, y: corner.y + u2.y * dist2 };

      e1.x1 = keepP1.x; e1.y1 = keepP1.y;
      e1.x2 = t1.x; e1.y2 = t1.y;

      e2.x1 = keepP2.x; e2.y1 = keepP2.y;
      e2.x2 = t2.x; e2.y2 = t2.y;

      const chamferLine = createLine(t1.x, t1.y, t2.x, t2.y, e1.layer);
      chamferLine.color = e1.color;
      chamferLine.lineWidth = e1.lineWidth;
      chamferLine.lineType = e1.lineType;

      return { modified: [e1, e2], added: [chamferLine] };
    }

    function arrayEntitiesRectangular(entities: any[], rows: number, cols: number, rowSpacing: number, colSpacing: number): any[] {
      const copies: any[] = [];
      const valid = entities.filter(e => isEntityEditable(e));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (r === 0 && c === 0) continue;
          const dx = c * colSpacing;
          const dy = r * rowSpacing;
          valid.forEach(ent => {
            const clone = JSON.parse(JSON.stringify(ent));
            translateEntity(clone, dx, dy);
            clone.id = uid();
            copies.push(clone);
          });
        }
      }
      return copies;
    }

    function arrayEntitiesPolar(entities: any[], center: Point, count: number, fillAngleDeg: number = 360, rotateItems: boolean = true): any[] {
      if (count < 2) return [];
      const copies: any[] = [];
      const valid = entities.filter(e => isEntityEditable(e));
      const totalRad = (fillAngleDeg * Math.PI) / 180;
      const angleStep = Math.abs(fillAngleDeg - 360) < 1e-4 ? (totalRad / count) : (totalRad / (count - 1));

      for (let i = 1; i < count; i++) {
        const theta = i * angleStep;
        valid.forEach(ent => {
          let clone: any;
          if (rotateItems) {
            clone = transformEntity(ent, 'rotate', (p: Point) => {
              const dx = p.x - center.x, dy = p.y - center.y;
              return {
                x: center.x + dx * Math.cos(theta) - dy * Math.sin(theta),
                y: center.y + dx * Math.sin(theta) + dy * Math.cos(theta)
              };
            }, { angle: theta });
          } else {
            const b = getEntityBounds(ent);
            const cx = (b.xMin + b.xMax) / 2, cy = (b.yMin + b.yMax) / 2;
            const dx = cx - center.x, dy = cy - center.y;
            const targetX = center.x + dx * Math.cos(theta) - dy * Math.sin(theta);
            const targetY = center.y + dx * Math.sin(theta) + dy * Math.cos(theta);
            clone = JSON.parse(JSON.stringify(ent));
            translateEntity(clone, targetX - cx, targetY - cy);
          }
          clone.id = uid();
          copies.push(clone);
        });
      }
      return copies;
    }

    function stretchEntities(entities: any[], minX: number, minY: number, maxX: number, maxY: number, dx: number, dy: number): void {
      entities.forEach(ent => {
        if (!isEntityEditable(ent)) return;
        if (ent.type === 'line') {
          if (pointInBox(ent.x1, ent.y1, minX, minY, maxX, maxY)) {
            ent.x1 += dx; ent.y1 += dy;
          }
          if (pointInBox(ent.x2, ent.y2, minX, minY, maxX, maxY)) {
            ent.x2 += dx; ent.y2 += dy;
          }
        } else if (ent.type === 'polyline') {
          ent.points.forEach((p: Point) => {
            if (pointInBox(p.x, p.y, minX, minY, maxX, maxY)) {
              p.x += dx; p.y += dy;
            }
          });
        } else if (ent.type === 'rectangle') {
          const in1 = pointInBox(ent.x, ent.y, minX, minY, maxX, maxY);
          const in2 = pointInBox(ent.x + ent.width, ent.y, minX, minY, maxX, maxY);
          const in3 = pointInBox(ent.x + ent.width, ent.y + ent.height, minX, minY, maxX, maxY);
          const in4 = pointInBox(ent.x, ent.y + ent.height, minX, minY, maxX, maxY);
          if (in1 && in2 && in3 && in4) {
            ent.x += dx; ent.y += dy;
          }
        } else if (ent.type === 'circle' || ent.type === 'arc') {
          if (pointInBox(ent.cx, ent.cy, minX, minY, maxX, maxY)) {
            ent.cx += dx; ent.cy += dy;
          }
        } else if (ent.type === 'dimension') {
          if (ent.x1 !== undefined && pointInBox(ent.x1, ent.y1, minX, minY, maxX, maxY)) {
            ent.x1 += dx; ent.y1 += dy;
          }
          if (ent.x2 !== undefined && pointInBox(ent.x2, ent.y2, minX, minY, maxX, maxY)) {
            ent.x2 += dx; ent.y2 += dy;
          }
        } else if (ent.type === 'text') {
          if (pointInBox(ent.x, ent.y, minX, minY, maxX, maxY)) {
            ent.x += dx; ent.y += dy;
          }
        }
      });
    }

    function breakEntity(entity: any, p1: Point, p2: Point): { modified: any[]; added?: any[]; removedId?: string } | null {
      if(entity?.type==='polyline'&&entity.points?.some(p=>p.bulge))return null;
      if (!entity || !isEntityEditable(entity)) return null;
      if (entity.type === 'line') {
        const x1 = entity.x1, y1 = entity.y1;
        const x2 = entity.x2, y2 = entity.y2;
        const lenSq = distSq(x1, y1, x2, y2);
        if (lenSq < 1e-12) return null;

        const dx = x2 - x1, dy = y2 - y1;
        let t1 = ((p1.x - x1) * dx + (p1.y - y1) * dy) / lenSq;
        let t2 = ((p2.x - x1) * dx + (p2.y - y1) * dy) / lenSq;
        t1 = Math.max(0, Math.min(1, t1));
        t2 = Math.max(0, Math.min(1, t2));
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }

        if (Math.abs(t1 - t2) < 1e-5) {
          const secondPiece = JSON.parse(JSON.stringify(entity));
          secondPiece.id = uid();
          entity.x2 = x1 + t1 * dx; entity.y2 = y1 + t1 * dy;
          secondPiece.x1 = x1 + t1 * dx; secondPiece.y1 = y1 + t1 * dy;
          return { modified: [entity], added: [secondPiece] };
        } else {
          if (t1 <= 1e-5 && t2 >= 1 - 1e-5) {
            return { modified: [], removedId: entity.id };
          } else if (t1 <= 1e-5) {
            entity.x1 = x1 + t2 * dx; entity.y1 = y1 + t2 * dy;
            return { modified: [entity] };
          } else if (t2 >= 1 - 1e-5) {
            entity.x2 = x1 + t1 * dx; entity.y2 = y1 + t1 * dy;
            return { modified: [entity] };
          } else {
            const secondPiece = JSON.parse(JSON.stringify(entity));
            secondPiece.id = uid();
            entity.x2 = x1 + t1 * dx; entity.y2 = y1 + t1 * dy;
            secondPiece.x1 = x1 + t2 * dx; secondPiece.y1 = y1 + t2 * dy;
            return { modified: [entity], added: [secondPiece] };
          }
        }
      } else if (entity.type === 'circle') {
        const a1 = normalizeAngle(Math.atan2(p1.y - entity.cy, p1.x - entity.cx));
        const a2 = normalizeAngle(Math.atan2(p2.y - entity.cy, p2.x - entity.cx));
        const newArc = createArc(entity.cx, entity.cy, entity.r, a2, a1, true, entity.layer);
        newArc.color = entity.color;
        newArc.lineWidth = entity.lineWidth;
        newArc.lineType = entity.lineType;
        return { modified: [], added: [newArc], removedId: entity.id };
      } else if (entity.type === 'arc') {
        const sa = normalizeAngle(entity.startAngle);
        const ea = normalizeAngle(entity.endAngle);
        const span = ea >= sa ? (ea - sa) : (ea + 2 * Math.PI - sa);
        let r1 = normalizeAngle(Math.atan2(p1.y - entity.cy, p1.x - entity.cx) - sa);
        let r2 = normalizeAngle(Math.atan2(p2.y - entity.cy, p2.x - entity.cx) - sa);
        r1 = Math.max(0, Math.min(span, r1));
        r2 = Math.max(0, Math.min(span, r2));
        if (r1 > r2) { const tmp = r1; r1 = r2; r2 = tmp; }
        const secondArc = JSON.parse(JSON.stringify(entity));
        secondArc.id = uid();
        entity.endAngle = normalizeAngle(sa + r1);
        secondArc.startAngle = normalizeAngle(sa + r2);
        return { modified: [entity], added: [secondArc] };
      }
      return null;
    }

    function joinEntities(entities:any[],convertOutlines=false):{joined:any;removedIds:string[]}|null {
      if(!entities||entities.length<2||entities.some(e=>!isEntityEditable(e)))return null;
      const valid=entities;
      if(valid.every(e=>e.type==='line')){
        const first=valid[0],dx=first.x2-first.x1,dy=first.y2-first.y1,len=Math.hypot(dx,dy);if(len<1e-12)return null;
        const ux=dx/len,uy=dy/len;
        const collinear=valid.every(e=>[{x:e.x1,y:e.y1},{x:e.x2,y:e.y2}].every(p=>Math.abs((p.x-first.x1)*uy-(p.y-first.y1)*ux)<1e-7));
        if(collinear){
          const ranges=valid.map(e=>{const a=(e.x1-first.x1)*ux+(e.y1-first.y1)*uy,b=(e.x2-first.x1)*ux+(e.y2-first.y1)*uy;return [Math.min(a,b),Math.max(a,b)];}).sort((a,b)=>a[0]-b[0]);
          let end=ranges[0][1];for(const range of ranges.slice(1)){if(range[0]>end+1e-7)return null;end=Math.max(end,range[1]);}
          const joined={...first,id:uid(),x1:first.x1+ux*ranges[0][0],y1:first.y1+uy*ranges[0][0],x2:first.x1+ux*end,y2:first.y1+uy*end};
          return {joined,removedIds:valid.map(e=>e.id)};
        }
      }
      const result=joinPaths(valid,convertOutlines);if(!result)return null;
      return {joined:{...valid[0],id:uid(),type:'polyline',...result},removedIds:valid.map(e=>e.id)};
    }

    function lengthenEntity(entity: any, pickPoint: Point, mode: 'delta' | 'percent' | 'total', value: number): boolean {
      if (!entity || !isEntityEditable(entity)) return false;
      if (entity.type === 'line') {
        const x1 = entity.x1, y1 = entity.y1;
        const x2 = entity.x2, y2 = entity.y2;
        const curLen = dist(x1, y1, x2, y2);
        if (curLen < 1e-9) return false;

        let newLen = curLen;
        if (mode === 'delta') newLen = curLen + value;
        else if (mode === 'percent') newLen = curLen * (value / 100);
        else if (mode === 'total') newLen = value;

        if (newLen <= 0) return false;

        const d1 = dist(pickPoint.x, pickPoint.y, x1, y1);
        const d2 = dist(pickPoint.x, pickPoint.y, x2, y2);
        const extendP2 = d2 < d1;

        if (extendP2) {
          const u = { x: (x2 - x1) / curLen, y: (y2 - y1) / curLen };
          entity.x2 = x1 + u.x * newLen;
          entity.y2 = y1 + u.y * newLen;
        } else {
          const u = { x: (x1 - x2) / curLen, y: (y1 - y2) / curLen };
          entity.x1 = x2 + u.x * newLen;
          entity.y1 = y2 + u.y * newLen;
        }
        return true;
      } else if (entity.type === 'arc') {
        const sa = normalizeAngle(entity.startAngle);
        const ea = normalizeAngle(entity.endAngle);
        const span = ea >= sa ? (ea - sa) : (ea + 2 * Math.PI - sa);
        const curLen = entity.r * span;
        if (curLen < 1e-9) return false;
        let newLen = curLen;
        if (mode === 'delta') newLen = curLen + value;
        else if (mode === 'percent') newLen = curLen * (value / 100);
        else if (mode === 'total') newLen = value;
        if (newLen <= 0) return false;
        const newSpan = Math.min(2 * Math.PI - 1e-4, newLen / entity.r);
        const pStart = { x: entity.cx + entity.r * Math.cos(sa), y: entity.cy + entity.r * Math.sin(sa) };
        const pEnd = { x: entity.cx + entity.r * Math.cos(ea), y: entity.cy + entity.r * Math.sin(ea) };
        const extendEnd = dist(pickPoint.x, pickPoint.y, pEnd.x, pEnd.y) <= dist(pickPoint.x, pickPoint.y, pStart.x, pStart.y);
        if (extendEnd) {
          entity.endAngle = normalizeAngle(sa + newSpan);
        } else {
          entity.startAngle = normalizeAngle(ea - newSpan);
        }
        return true;
      }
      return false;
    }

    function matchProperties(source: any, targets: any[]): void {
      if (!source || !targets) return;
      targets.forEach(t => {
        if (!isEntityEditable(t)) return;
        t.layer = source.layer;
        t.color = source.color;
        t.lineWidth = source.lineWidth;
        t.lineType = source.lineType;
        t.lineTypeScale = source.lineTypeScale;
        if (source.textHeight !== undefined && t.textHeight !== undefined) {
          t.textHeight = source.textHeight;
        }
        if (source.styleOverrides && t.styleOverrides !== undefined) {
          t.styleOverrides = JSON.parse(JSON.stringify(source.styleOverrides));
        }
      });
    }

    function alignEntities(entities: any[], src1: Point, dst1: Point, src2: Point, dst2: Point, scale: boolean = false): void {
      if (!entities || entities.length === 0) return;
      const dSrc = dist(src1.x, src1.y, src2.x, src2.y);
      const dDst = dist(dst1.x, dst1.y, dst2.x, dst2.y);
      if (dSrc < 1e-9) return;

      const scaleFactor = scale ? (dDst / dSrc) : 1.0;
      const aSrc = Math.atan2(src2.y - src1.y, src2.x - src1.x);
      const aDst = Math.atan2(dst2.y - dst1.y, dst2.x - dst1.x);
      const rot = aDst - aSrc;

      const transformPt = (p: Point) => {
        const dx = (p.x - src1.x) * scaleFactor;
        const dy = (p.y - src1.y) * scaleFactor;
        return {
          x: dst1.x + dx * Math.cos(rot) - dy * Math.sin(rot),
          y: dst1.y + dx * Math.sin(rot) + dy * Math.cos(rot)
        };
      };

      entities.forEach((ent) => {
        if (!isEntityEditable(ent)) return;
        const transformed = transformEntity(ent, 'rotate', transformPt, { angle: rot, factor: scaleFactor });
        const oldId = ent.id;
        Object.assign(ent, transformed);
        ent.id = oldId;
      });
    }


    function offsetEntity(ent:any,amount:number,side:Point):any|null {
      if(!ent||!isEntityEditable(ent)||!Number.isFinite(amount)||amount<=0)return null;
      if(ent.type==='polyline'&&ent.points?.some(p=>p.bulge))return null;
      const copy=JSON.parse(JSON.stringify(ent));copy.id=uid();
      if(ent.type==='circle'||ent.type==='arc'){
        copy.r=ent.r+(Math.hypot(side.x-ent.cx,side.y-ent.cy)>=ent.r?amount:-amount);
        return copy.r>0?copy:null;
      }
      if(ent.type==='rectangle'){
        const minX=Math.min(ent.x,ent.x+ent.width),maxX=Math.max(ent.x,ent.x+ent.width),minY=Math.min(ent.y,ent.y+ent.height),maxY=Math.max(ent.y,ent.y+ent.height);
        const inside=side.x>minX&&side.x<maxX&&side.y>minY&&side.y<maxY,d=inside?-amount:amount;
        if(maxX-minX+2*d<=0||maxY-minY+2*d<=0)return null;
        return {...copy,x:minX-d,y:minY-d,width:maxX-minX+2*d,height:maxY-minY+2*d};
      }
      if(ent.type==='polyline'){
        let pts=(ent.points||[]).filter((p:any,i:number,a:any[])=>i===0||Math.hypot(p.x-a[i-1].x,p.y-a[i-1].y)>1e-12);
        if(pts.length>2&&Math.hypot(pts[0].x-pts[pts.length-1].x,pts[0].y-pts[pts.length-1].y)<1e-12)pts=pts.slice(0,-1);
        if(pts.length<2)return null;
        if(ent.closed){
          const paths=clipperPolygonOffset(pts,pointInPolygon(side.x,side.y,pts)?-amount:amount,true);
          const results=paths.filter(p=>p.length>=3).map(p=>({...copy,id:uid(),points:p,closed:true}));
          return results.length===1?results[0]:(results.length?results:null);
        }
        const points=offsetOpenPolyline(pts,amount,side);return points?{...copy,points}:null;
      }
      return legacyOffsetEntity(ent,amount,side);
    }

    function legacyOffsetEntity(ent: any, offsetDist: number, sidePoint: Point): any | null {
      if (!ent || !isEntityEditable(ent)) return null;
      const copy = JSON.parse(JSON.stringify(ent));
      copy.id = uid();

      if (ent.type === 'line') {
        const dx = ent.x2 - ent.x1, dy = ent.y2 - ent.y1;
        const len = Math.hypot(dx, dy);
        if (len < 1e-9) return null;
        const nx = -dy / len, ny = dx / len;
        const side = (sidePoint.x - ent.x1) * nx + (sidePoint.y - ent.y1) * ny;
        const sign = side >= 0 ? 1 : -1;
        copy.x1 += nx * offsetDist * sign;
        copy.y1 += ny * offsetDist * sign;
        copy.x2 += nx * offsetDist * sign;
        copy.y2 += ny * offsetDist * sign;
        return copy;
      }
      if (ent.type === 'circle') {
        const d = dist(sidePoint.x, sidePoint.y, ent.cx, ent.cy);
        if (d > ent.r) {
          copy.r = ent.r + offsetDist;
        } else {
          copy.r = Math.max(0.001, ent.r - offsetDist);
        }
        return copy;
      }
      if (ent.type === 'arc') {
        const d = dist(sidePoint.x, sidePoint.y, ent.cx, ent.cy);
        if (d > ent.r) {
          copy.r = ent.r + offsetDist;
        } else {
          copy.r = Math.max(0.001, ent.r - offsetDist);
        }
        return copy;
      }
      if (ent.type === 'ellipse') {
        const d = dist(sidePoint.x, sidePoint.y, ent.cx, ent.cy);
        const avgR = (ent.rx + ent.ry) / 2;
        if (d > avgR) {
          copy.rx = ent.rx + offsetDist;
          copy.ry = ent.ry + offsetDist;
        } else {
          copy.rx = Math.max(0.001, ent.rx - offsetDist);
          copy.ry = Math.max(0.001, ent.ry - offsetDist);
        }
        return copy;
      }
      if (ent.type === 'spline') {
        const pts = ent.points || [];
        if (pts.length < 2) return null;
        copy.points = pts.map((p: Point, i: number) => {
          let nx = 0, ny = 0;
          if (i === 0) {
            const dx = pts[1].x - p.x, dy = pts[1].y - p.y, l = Math.hypot(dx, dy) || 1;
            nx = -dy / l; ny = dx / l;
          } else if (i === pts.length - 1) {
            const dx = p.x - pts[i - 1].x, dy = p.y - pts[i - 1].y, l = Math.hypot(dx, dy) || 1;
            nx = -dy / l; ny = dx / l;
          } else {
            const dx = pts[i + 1].x - pts[i - 1].x, dy = pts[i + 1].y - pts[i - 1].y, l = Math.hypot(dx, dy) || 1;
            nx = -dy / l; ny = dx / l;
          }
          const side = (sidePoint.x - p.x) * nx + (sidePoint.y - p.y) * ny;
          const sign = side >= 0 ? 1 : -1;
          return { x: p.x + nx * offsetDist * sign, y: p.y + ny * offsetDist * sign };
        });
        return copy;
      }
      if (ent.type === 'polyline') {
        const pts = ent.points || [];
        if (pts.length < 2) return null;
        const dx0 = pts[1].x - pts[0].x, dy0 = pts[1].y - pts[0].y, l0 = Math.hypot(dx0, dy0) || 1;
        const nx0 = -dy0 / l0, ny0 = dx0 / l0;
        const side = (sidePoint.x - pts[0].x) * nx0 + (sidePoint.y - pts[0].y) * ny0;
        const sign = side >= 0 ? 1 : -1;

        const offsetSegs: Array<{ p1: Point; p2: Point }> = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const dx = pts[i + 1].x - pts[i].x, dy = pts[i + 1].y - pts[i].y;
          const len = Math.hypot(dx, dy);
          if (len > 1e-9) {
            const nx = (-dy / len) * offsetDist * sign;
            const ny = (dx / len) * offsetDist * sign;
            offsetSegs.push({
              p1: { x: pts[i].x + nx, y: pts[i].y + ny },
              p2: { x: pts[i + 1].x + nx, y: pts[i + 1].y + ny }
            });
          }
        }
        if (offsetSegs.length === 0) return null;
        const newPts: Point[] = [offsetSegs[0].p1];
        for (let i = 0; i < offsetSegs.length - 1; i++) {
          const s1 = offsetSegs[i], s2 = offsetSegs[i + 1];
          const inter = lineLineIntersection(s1.p1.x, s1.p1.y, s1.p2.x, s1.p2.y, s2.p1.x, s2.p1.y, s2.p2.x, s2.p2.y);
          if (inter) {
            newPts.push(inter);
          } else {
            newPts.push(s1.p2);
          }
        }
        newPts.push(offsetSegs[offsetSegs.length - 1].p2);
        copy.points = newPts;
        return copy;
      }
      return null;
    }

    function divideEntity(ent: any, count: number, layerId = '0'): PointEntity[] {
      if (!ent || count < 2) return [];
      const result: PointEntity[] = [];

      if (ent.type === 'line') {
        for (let i = 1; i < count; i++) {
          const t = i / count;
          result.push(createPoint(ent.x1 + (ent.x2 - ent.x1) * t, ent.y1 + (ent.y2 - ent.y1) * t, layerId));
        }
      } else if (ent.type === 'circle') {
        for (let i = 0; i < count; i++) {
          const a = (i * 2 * Math.PI) / count;
          result.push(createPoint(ent.cx + ent.r * Math.cos(a), ent.cy + ent.r * Math.sin(a), layerId));
        }
      } else if (ent.type === 'arc') {
        let s = ent.startAngle, e = ent.endAngle;
        let span = e - s;
        if (ent.ccw && span < 0) span += 2 * Math.PI;
        if (!ent.ccw && span > 0) span -= 2 * Math.PI;
        for (let i = 1; i < count; i++) {
          const a = s + span * (i / count);
          result.push(createPoint(ent.cx + ent.r * Math.cos(a), ent.cy + ent.r * Math.sin(a), layerId));
        }
      } else if (ent.type === 'polyline') {
        const pts = ent.points || [];
        let totalLen = 0;
        const segLens: number[] = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const l = dist(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
          segLens.push(l);
          totalLen += l;
        }
        if (ent.closed && pts.length > 2) {
          const l = dist(pts[pts.length - 1].x, pts[pts.length - 1].y, pts[0].x, pts[0].y);
          segLens.push(l);
          totalLen += l;
        }
        const step = totalLen / count;
        for (let i = 1; i < count; i++) {
          const targetDist = step * i;
          let cum = 0;
          for (let j = 0; j < segLens.length; j++) {
            if (cum + segLens[j] >= targetDist) {
              const frac = (targetDist - cum) / segLens[j];
              const p1 = pts[j], p2 = (j === pts.length - 1) ? pts[0] : pts[j + 1];
              result.push(createPoint(p1.x + (p2.x - p1.x) * frac, p1.y + (p2.y - p1.y) * frac, layerId));
              break;
            }
            cum += segLens[j];
          }
        }
      } else if (ent.type === 'spline') {
        const pts = tessellateSpline(ent.points || [], ent.closed);
        const poly = { type: 'polyline', points: pts, closed: ent.closed };
        return divideEntity(poly, count, layerId);
      }
      return result;
    }

    function measureEntity(ent: any, interval: number, pickPt?: Point, layerId = '0'): PointEntity[] {
      if (!ent || interval <= 0) return [];
      const result: PointEntity[] = [];

      if (ent.type === 'line') {
        const totalLen = dist(ent.x1, ent.y1, ent.x2, ent.y2);
        let reverse = false;
        if (pickPt && distSq(pickPt.x, pickPt.y, ent.x2, ent.y2) < distSq(pickPt.x, pickPt.y, ent.x1, ent.y1)) {
          reverse = true;
        }
        const xStart = reverse ? ent.x2 : ent.x1, yStart = reverse ? ent.y2 : ent.y1;
        const xEnd = reverse ? ent.x1 : ent.x2, yEnd = reverse ? ent.y1 : ent.y2;
        const dx = xEnd - xStart, dy = yEnd - yStart;
        let d = interval;
        while (d < totalLen) {
          const t = d / totalLen;
          result.push(createPoint(xStart + dx * t, yStart + dy * t, layerId));
          d += interval;
        }
      } else if (ent.type === 'circle') {
        const totalLen = 2 * Math.PI * ent.r;
        let d = interval;
        while (d < totalLen) {
          const a = (d / ent.r);
          result.push(createPoint(ent.cx + ent.r * Math.cos(a), ent.cy + ent.r * Math.sin(a), layerId));
          d += interval;
        }
      } else if (ent.type === 'arc') {
        let s = ent.startAngle, e = ent.endAngle;
        let span = e - s;
        if (ent.ccw && span < 0) span += 2 * Math.PI;
        if (!ent.ccw && span > 0) span -= 2 * Math.PI;
        const totalLen = Math.abs(span) * ent.r;
        let d = interval;
        while (d < totalLen) {
          const a = s + (span >= 0 ? 1 : -1) * (d / ent.r);
          result.push(createPoint(ent.cx + ent.r * Math.cos(a), ent.cy + ent.r * Math.sin(a), layerId));
          d += interval;
        }
      } else if (ent.type === 'polyline') {
        const pts = ent.points || [];
        let totalLen = 0;
        const segLens: number[] = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const l = dist(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
          segLens.push(l);
          totalLen += l;
        }
        let d = interval;
        while (d < totalLen) {
          let cum = 0;
          for (let j = 0; j < segLens.length; j++) {
            if (cum + segLens[j] >= d) {
              const frac = (d - cum) / segLens[j];
              const p1 = pts[j], p2 = pts[j + 1];
              result.push(createPoint(p1.x + (p2.x - p1.x) * frac, p1.y + (p2.y - p1.y) * frac, layerId));
              break;
            }
            cum += segLens[j];
          }
          d += interval;
        }
      } else if (ent.type === 'spline') {
        const pts = tessellateSpline(ent.points || [], ent.closed);
        const poly = { type: 'polyline', points: pts, closed: ent.closed };
        return measureEntity(poly, interval, pickPt, layerId);
      }
      return result;
    }


// Expose on window for tests and backward compatibility
if (typeof window !== 'undefined') {
  const g = window as any;
  g.createLine = createLine;
  g.createPolyline = createPolyline;
  g.createRectangle = createRectangle;
  g.createCircle = createCircle;
  g.createArc = createArc;
  g.createEllipse = createEllipse;
  g.createSpline = createSpline;
  g.tessellateSpline = tessellateSpline;
  g.createPolygon = createPolygon;
  g.createXLine = createXLine;
  g.createRay = createRay;
  g.createPoint = createPoint;
  g.createText = createText;
  g.createDimension = createDimension;
  g.createRadialDimension = createRadialDimension;
  g.createDiameterDimension = createDiameterDimension;
  g.createAngularDimension = createAngularDimension;
  g.createOrdinateDimension = createOrdinateDimension;
  g.createArcLengthDimension = createArcLengthDimension;
  g.createLeader = createLeader;
  g.createInsert = createInsert;
  g.createHatch = createHatch;
  g.getEntityBounds = getEntityBounds;
  g.hitTestEntity = hitTestEntity;
  g.explodeEntity = explodeEntity;
  g.transformEntity = transformEntity;
  g.translateEntity = translateEntity;
  g.offsetEntity = offsetEntity;
  g.divideEntity = divideEntity;
  g.measureEntity = measureEntity;
  g.getEntityGrips = getEntityGrips;
  g.findGripAt = findGripAt;
  g.applyGripStretch = applyGripStretch;
  g.renderEntity = renderEntity;
  g.drawEntity = renderEntity;
  g.generateSteelProfileEntities = generateSteelProfileEntities;
  g.findEnclosingBoundary = findEnclosingBoundary;
  g.getDimensionGeometry = getDimensionGeometry;
  g.getHatchPolygon = getHatchPolygon;
  g.getHatchPolygons = getHatchPolygons;
  g.addHatchRegion = addHatchRegion;
  g.entityCrossesBox = entityCrossesBox;
  g.findEntityDragAnchor = findEntityDragAnchor;
  g.renderBlockInsert = renderBlockInsert;
  g.renderHatch = renderHatch;
  g.renderDimension = renderDimension;
  g.renderRadialDimension = renderRadialDimension;
  g.renderDiameterDimension = renderDiameterDimension;
  g.renderLeader = renderLeader;
  g.drawArrowhead = drawArrowhead;
  g.renderGrips = renderGrips;
  g.generateHatchLines = generateHatchLines;
  g.trimEntity = trimEntity;
  g.extendEntity = extendEntity;
  g.filletEntities = filletEntities;
  g.chamferEntities = chamferEntities;
  g.arrayEntitiesRectangular = arrayEntitiesRectangular;
  g.arrayEntitiesPolar = arrayEntitiesPolar;
  g.stretchEntities = stretchEntities;
  g.breakEntity = breakEntity;
  g.joinEntities = joinEntities;
  g.lengthenEntity = lengthenEntity;
  g.matchProperties = matchProperties;
  g.alignEntities = alignEntities;
}

export {
  createLine,
  createPolyline,
  createRectangle,
  createCircle,
  createArc,
  createEllipse,
  createSpline,
  tessellateSpline,
  createPolygon,
  createXLine,
  createRay,
  createPoint,
  createText,
  createDimension,
  createRadialDimension,
  createDiameterDimension,
  createAngularDimension,
  createOrdinateDimension,
  createArcLengthDimension,
  createLeader,
  createInsert,
  createHatch,
  getEntityBounds,
  hitTestEntity,
  explodeEntity,
  transformEntity,
  translateEntity,
  offsetEntity,
  divideEntity,
  measureEntity,
  getEntityGrips,
  findGripAt,
  applyGripStretch,
  renderEntity,
  generateSteelProfileEntities,
  findEnclosingBoundary,
  getDimensionGeometry,
  getHatchPolygon,
  getHatchPolygons,
  addHatchRegion,
  entityCrossesBox,
  findEntityDragAnchor,
  renderBlockInsert,
  renderHatch,
  renderDimension,
  renderRadialDimension,
  renderDiameterDimension,
  renderLeader,
  drawArrowhead,
  renderGrips,
  generateHatchLines,
  trimEntity,
  extendEntity,
  filletEntities,
  chamferEntities,
  arrayEntitiesRectangular,
  arrayEntitiesPolar,
  stretchEntities,
  breakEntity,
  joinEntities,
  lengthenEntity,
  matchProperties,
  alignEntities
};


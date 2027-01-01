import {pathEdges, signedSweep, arcContains} from './polyline-geometry';
import {expandBlockGeometry} from './drafting-geometry';
// --- OSNAP Object Snap & OTRACK Engine ---
import { SnapPoint, Point } from './types';
import { cad, getLayer, requestRedraw } from './state';
import {
  dist,
  distSq,
  pointToSegmentDistance,
  projectPointOntoSegment,
  lineLineIntersection,
  lineCircleIntersections,
  circleCircleIntersections,
  circleTangentsFromPoint,
  worldToScreen
} from './geometry';
import { getDimensionGeometry, getHatchPolygon, tessellateSpline } from './entities';

    const OSNAP_MODES = [
      { id: 'endpoint', name: 'Endpoint', shortcut: 'END', desc: 'Closest endpoint of a line, arc, polyline, or rectangle.', glyph: 'square' },
      { id: 'midpoint', name: 'Midpoint', shortcut: 'MID', desc: 'Midpoint of a line, arc, polyline segment, or rectangle edge.', glyph: 'triangle' },
      { id: 'center', name: 'Center', shortcut: 'CEN', desc: 'Center of a circle or arc.', glyph: 'circle' },
      { id: 'geometric_center', name: 'Geometric Center', shortcut: 'GCEN', desc: 'Centroid of a rectangle or closed polyline.', glyph: 'gcenter' },
      { id: 'quadrant', name: 'Quadrant', shortcut: 'QUA', desc: 'Quadrant point (0°, 90°, 180°, 270°) of a circle or arc.', glyph: 'diamond' },
      { id: 'intersection', name: 'Intersection', shortcut: 'INT', desc: 'Geometric intersection between two entities.', glyph: 'cross' },
      { id: 'perpendicular', name: 'Perpendicular', shortcut: 'PER', desc: 'Perpendicular point to entity from active base point.', glyph: 'perp' },
      { id: 'tangent', name: 'Tangent', shortcut: 'TAN', desc: 'Tangent point on circle or arc from active base point.', glyph: 'tangent' },
      { id: 'nearest', name: 'Nearest', shortcut: 'NEA', desc: 'Nearest point on entity perimeter/contour.', glyph: 'hourglass' },
      { id: 'node', name: 'Node / Point', shortcut: 'NOD', desc: 'Point entity, text insertion, or dimension origin.', glyph: 'node' }
    ];

    // --- OSNAP Object Snap Engine ---
    function calculateSnap(wx: number, wy: number, options: any = {}) {
      if (!cad.settings.osnap && !cad.snapOverride) return null;
      if (cad.snapOverride === 'none') return null;

      const snapRadius = 16 / cad.viewport.zoom;
      let closestSnap = null;
      let minDistance = snapRadius;
      let closestNearest = null;
      let minNearestDistance = snapRadius;

      const isModeActive = (type) => {
        if (cad.snapOverride) return cad.snapOverride === type;
        return !!cad.settings.snaps[type];
      };

      function checkSnap(pt, type, label = '') {
        if (!pt || !isModeActive(type)) return;
        const d = dist(wx, wy, pt.x, pt.y);
        if (d < minDistance) {
          minDistance = d;
          closestSnap = { x: pt.x, y: pt.y, type, label: label || type };
        }
      }

      function checkNearest(pt) {
        if (!pt || !isModeActive('nearest')) return;
        const d = dist(wx, wy, pt.x, pt.y);
        if (d < minNearestDistance) {
          minNearestDistance = d;
          closestNearest = { x: pt.x, y: pt.y, type: 'nearest', label: 'Nearest' };
        }
      }

      const isDraggingEntities = (options.isDraggingEntities !== undefined)
        ? options.isDraggingEntities
        : (cad.mouse && cad.mouse.isDraggingEntities);

      const hotGrip = (options.hotGrip !== undefined)
        ? options.hotGrip
        : cad.hotGrip;

      // Filter active entities:
      // When dragging entities directly, exclude all dragged entities so they snap to OTHER entities!
      const activeEntities = expandBlockGeometry(cad.entities.filter(e => {
        const layer = getLayer(e.layer);
        if (!layer || !layer.visible || layer.frozen) return false;
        if (isDraggingEntities && cad.selectedIds && cad.selectedIds.has(e.id)) return false;
        return true;
      }),cad.blocks,true).flatMap(e=>e.type==='polyline'&&e.points?.some(p=>p.bulge)?pathEdges(e).map(edge=>edge.arc?{...e,...edge.arc,type:'arc'}:{...e,type:'line',x1:edge.a.x,y1:edge.a.y,x2:edge.b.x,y2:edge.b.y}):[e]).filter(e=>{const layer=getLayer(e.layer);return layer&&layer.visible&&!layer.frozen;});

      const segs = [];
      const circles = [];

      activeEntities.forEach(e => {
        const isTargetStretching = hotGrip && e.id === hotGrip.entId;

        if (e.type === 'line') {
          if (isTargetStretching) {
            // When stretching an endpoint, snap to the opposite anchor point, but NOT to the moving grip!
            if (hotGrip.type === 'endpoint') {
              if (hotGrip.idx === 1) checkSnap({ x: e.x2, y: e.y2 }, 'endpoint', 'Endpoint');
              else if (hotGrip.idx === 2) checkSnap({ x: e.x1, y: e.y1 }, 'endpoint', 'Endpoint');
            }
          } else {
            checkSnap({ x: e.x1, y: e.y1 }, 'endpoint', 'Endpoint');
            checkSnap({ x: e.x2, y: e.y2 }, 'endpoint', 'Endpoint');
            checkSnap({ x: (e.x1 + e.x2) / 2, y: (e.y1 + e.y2) / 2 }, 'midpoint', 'Midpoint');
            segs.push({ x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, ent: e });
          }
        } else if (e.type === 'polyline') {
          if (isTargetStretching) {
            e.points.forEach((pt, idx) => {
              if ((hotGrip.type === 'vertex'||hotGrip.type === 'corner') && idx === hotGrip.idx) return;
              checkSnap(pt, 'endpoint', 'Vertex');
            });
          } else {
            e.points.forEach((pt, idx) => {
              checkSnap(pt, 'endpoint', 'Vertex');
              if (idx < e.points.length - 1) {
                const next = e.points[idx + 1];
                checkSnap({ x: (pt.x + next.x) / 2, y: (pt.y + next.y) / 2 }, 'midpoint', 'Midpoint');
                segs.push({ x1: pt.x, y1: pt.y, x2: next.x, y2: next.y, ent: e });
              }
            });
            if (e.closed && e.points.length > 2) {
              const first = e.points[0], last = e.points[e.points.length - 1];
              checkSnap({ x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 }, 'midpoint', 'Midpoint');
              segs.push({ x1: last.x, y1: last.y, x2: first.x, y2: first.y, ent: e });
              let sumX = 0, sumY = 0;
              e.points.forEach(p => { sumX += p.x; sumY += p.y; });
              checkSnap({ x: sumX / e.points.length, y: sumY / e.points.length }, 'geometric_center', 'Geometric Center');
            }
          }
        } else if (e.type === 'rectangle') {
          const corners = [
            { x: e.x, y: e.y }, { x: e.x + e.width, y: e.y },
            { x: e.x + e.width, y: e.y + e.height }, { x: e.x, y: e.y + e.height }
          ];
          if (isTargetStretching) {
            corners.forEach((c, idx) => {
              if (hotGrip.type === 'corner' && idx === hotGrip.idx) return;
              checkSnap(c, 'endpoint', 'Endpoint');
            });
          } else {
            corners.forEach((c, idx) => {
              checkSnap(c, 'endpoint', 'Endpoint');
              const next = corners[(idx + 1) % 4];
              checkSnap({ x: (c.x + next.x) / 2, y: (c.y + next.y) / 2 }, 'midpoint', 'Midpoint');
              segs.push({ x1: c.x, y1: c.y, x2: next.x, y2: next.y, ent: e });
            });
            checkSnap({ x: e.x + e.width / 2, y: e.y + e.height / 2 }, 'geometric_center', 'Geometric Center');
          }
        } else if (e.type === 'circle') {
          if (isTargetStretching) {
            if (hotGrip.type === 'quadrant') {
              checkSnap({ x: e.cx, y: e.cy }, 'center', 'Center');
            }
          } else {
            checkSnap({ x: e.cx, y: e.cy }, 'center', 'Center');
            checkSnap({ x: e.cx + e.r, y: e.cy }, 'quadrant', 'Quadrant');
            checkSnap({ x: e.cx - e.r, y: e.cy }, 'quadrant', 'Quadrant');
            checkSnap({ x: e.cx, y: e.cy + e.r }, 'quadrant', 'Quadrant');
            checkSnap({ x: e.cx - e.r, y: e.cy }, 'quadrant', 'Quadrant');
            circles.push(e);
          }
        } else if (e.type === 'arc') {
          if (isTargetStretching) {
            checkSnap({ x: e.cx, y: e.cy }, 'center', 'Center');
            if (hotGrip.type === 'endpoint') {
              if (hotGrip.idx === 1) {
                const pEnd = { x: e.cx + e.r * Math.cos(e.endAngle), y: e.cy + e.r * Math.sin(e.endAngle) };
                checkSnap(pEnd, 'endpoint', 'Endpoint');
              } else if (hotGrip.idx === 3) {
                const pStart = { x: e.cx + e.r * Math.cos(e.startAngle), y: e.cy + e.r * Math.sin(e.startAngle) };
                checkSnap(pStart, 'endpoint', 'Endpoint');
              }
            }
          } else {
            checkSnap({ x: e.cx, y: e.cy }, 'center', 'Center');
            const pStart = { x: e.cx + e.r * Math.cos(e.startAngle), y: e.cy + e.r * Math.sin(e.startAngle) };
            const pEnd = { x: e.cx + e.r * Math.cos(e.endAngle), y: e.cy + e.r * Math.sin(e.endAngle) };
            checkSnap(pStart, 'endpoint', 'Endpoint');
            checkSnap(pEnd, 'endpoint', 'Endpoint');
            const sweep = signedSweep(e);
            const midA = e.startAngle + sweep / 2;
            checkSnap({ x: e.cx + e.r * Math.cos(midA), y: e.cy + e.r * Math.sin(midA) }, 'midpoint', 'Midpoint');
            const arc = { ...e, sweep };
            for (const a of [0, Math.PI/2, Math.PI, 3*Math.PI/2]) {
              if (arcContains(arc, a)) checkSnap({x:e.cx+e.r*Math.cos(a), y:e.cy+e.r*Math.sin(a)}, 'quadrant', 'Quadrant');
            }
            circles.push(arc);
          }
        } else if (e.type === 'dimension') {
          checkSnap({ x: e.x1, y: e.y1 }, 'node', 'Node');
          checkSnap({ x: e.x2, y: e.y2 }, 'node', 'Node');
        } else if (e.type === 'text' || e.type === 'insert') {
          checkSnap({ x: e.x, y: e.y }, 'node', 'Node');
        } else if (e.type === 'point') {
          checkSnap({ x: e.x, y: e.y }, 'node', 'Node');
        } else if (e.type === 'ellipse') {
          checkSnap({ x: e.cx, y: e.cy }, 'center', 'Center');
          const rad = e.rotation || 0;
          const cos = Math.cos(rad), sin = Math.sin(rad);
          const quads = [
            { x: e.cx + e.rx * cos, y: e.cy + e.rx * sin },
            { x: e.cx - e.rx * cos, y: e.cy - e.rx * sin },
            { x: e.cx - e.ry * sin, y: e.cy + e.ry * cos },
            { x: e.cx + e.ry * sin, y: e.cy - e.ry * cos }
          ];
          quads.forEach(q => checkSnap(q, 'quadrant', 'Quadrant'));
          for (let i = 0; i < 32; i++) {
            const a1 = (i * 2 * Math.PI) / 32, a2 = ((i + 1) * 2 * Math.PI) / 32;
            const px1 = e.rx * Math.cos(a1), py1 = e.ry * Math.sin(a1);
            const px2 = e.rx * Math.cos(a2), py2 = e.ry * Math.sin(a2);
            segs.push({
              x1: e.cx + px1 * cos - py1 * sin, y1: e.cy + px1 * sin + py1 * cos,
              x2: e.cx + px2 * cos - py2 * sin, y2: e.cy + px2 * sin + py2 * cos,
              ent: e
            });
          }
        } else if (e.type === 'spline') {
          if (e.points && e.points.length > 0) {
            checkSnap(e.points[0], 'endpoint', 'Fit Point');
            checkSnap(e.points[e.points.length - 1], 'endpoint', 'Fit Point');
            for (let i = 1; i < e.points.length - 1; i++) {
              checkSnap(e.points[i], 'node', 'Fit Point');
            }
            const tess = tessellateSpline(e.points, e.closed);
            for (let i = 0; i < tess.length - 1; i++) {
              segs.push({ x1: tess[i].x, y1: tess[i].y, x2: tess[i + 1].x, y2: tess[i + 1].y, ent: e });
            }
          }
        } else if (e.type === 'xline') {
          checkSnap({ x: e.x1, y: e.y1 }, 'node', 'Base Point');
          const dx = e.x2 - e.x1, dy = e.y2 - e.y1;
          const len = Math.hypot(dx, dy);
          if (len > 1e-9) {
            const uX = dx / len, uY = dy / len;
            segs.push({ x1: e.x1 - uX * 1e5, y1: e.y1 - uY * 1e5, x2: e.x1 + uX * 1e5, y2: e.y1 + uY * 1e5, ent: e });
          }
        } else if (e.type === 'ray') {
          checkSnap({ x: e.x1, y: e.y1 }, 'endpoint', 'Origin');
          const dx = e.x2 - e.x1, dy = e.y2 - e.y1;
          const len = Math.hypot(dx, dy);
          if (len > 1e-9) {
            const uX = dx / len, uY = dy / len;
            segs.push({ x1: e.x1, y1: e.y1, x2: e.x1 + uX * 1e5, y2: e.y1 + uY * 1e5, ent: e });
          }
        }
      });

      const onCurve = (c, pt) => c.type !== 'arc' || arcContains(c, Math.atan2(pt.y-c.cy, pt.x-c.cx));
      // Only intersect objects that pass through the cursor aperture.
      // Keep the full lists for other snap modes.

      if (isModeActive('intersection')) {
        const lines = segs.filter(s => pointToSegmentDistance(wx,wy,s.x1,s.y1,s.x2,s.y2) <= snapRadius);
        const rounds = circles.filter(c => Math.abs(dist(wx,wy,c.cx,c.cy)-c.r) <= snapRadius);
        for (let i = 0; i < lines.length; i++) {
          for (let j = i + 1; j < lines.length; j++) {
            if (lines[i].ent && lines[j].ent && lines[i].ent === lines[j].ent) continue;
            const inter = lineLineIntersection(lines[i].x1, lines[i].y1, lines[i].x2, lines[i].y2, lines[j].x1, lines[j].y1, lines[j].x2, lines[j].y2);
            if (inter) checkSnap(inter, 'intersection', 'Intersection');
          }
          for (let c of rounds) {
            const inters = lineCircleIntersections(lines[i].x1, lines[i].y1, lines[i].x2, lines[i].y2, c.cx, c.cy, c.r);
            inters.filter(pt => onCurve(c, pt)).forEach(pt => checkSnap(pt, 'intersection', 'Intersection'));
          }
        }
        for (let i = 0; i < rounds.length; i++) {
          for (let j = i + 1; j < rounds.length; j++) {
            const inters = circleCircleIntersections(rounds[i].cx, rounds[i].cy, rounds[i].r, rounds[j].cx, rounds[j].cy, rounds[j].r);
            inters.filter(pt => onCurve(rounds[i], pt) && onCurve(rounds[j], pt)).forEach(pt => checkSnap(pt, 'intersection', 'Intersection'));
          }
        }
      }

      // Perpendicular & Tangent Snaps from Active Base Point
      const activeBase = (hotGrip && cad.hotGripStartPos) ||
                         (isDraggingEntities && cad.mouse && cad.mouse.dragStartWorld) ||
                         cad.commandData.basePoint ||
                         cad.lastPoint ||
                         (cad.commandData.points && cad.commandData.points[0]);

      if (activeBase) {
        if (isModeActive('perpendicular')) {
          segs.forEach(s => {
            const dx = s.x2-s.x1, dy = s.y2-s.y1;
            const t = ((activeBase.x-s.x1)*dx + (activeBase.y-s.y1)*dy)/(dx*dx+dy*dy);
            if (!(t >= 0 && t <= 1)) return;
            const perp = projectPointOntoSegment(activeBase.x, activeBase.y, s.x1, s.y1, s.x2, s.y2);
            if (perp) checkSnap(perp, 'perpendicular', 'Perpendicular');
          });
          for (const c of circles) {
            const dx = activeBase.x-c.cx, dy = activeBase.y-c.cy, length = Math.hypot(dx,dy);
            if (!length) continue;
            for (const k of [c.r/length, -c.r/length]) {
              const foot = {x:c.cx+dx*k, y:c.cy+dy*k};
              if (onCurve(c,foot)) checkSnap(foot,'perpendicular','Perpendicular');
            }
          }
        }
        if (isModeActive('tangent')) {
          circles.forEach(c => {
            const tans = circleTangentsFromPoint(activeBase.x, activeBase.y, c.cx, c.cy, c.r);
            tans.filter(t => onCurve(c,t)).forEach(t => checkSnap(t, 'tangent', 'Tangent'));
          });
        }
      }

      // Nearest Snap (Evaluated along segments and curves of other entities)
      if (isModeActive('nearest')) {
        segs.forEach(s => {
          const pt = projectPointOntoSegment(wx, wy, s.x1, s.y1, s.x2, s.y2);
          checkNearest(pt);
        });
        circles.forEach(c => {
          const ang = Math.atan2(wy - c.cy, wx - c.cx);
          const pt = { x: c.cx + c.r * Math.cos(ang), y: c.cy + c.r * Math.sin(ang) };
          if (onCurve(c,pt)) checkNearest(pt);
          else for (const a of [c.startAngle,c.endAngle]) {
            checkNearest({x:c.cx+c.r*Math.cos(a), y:c.cy+c.r*Math.sin(a)});
          }
        });
      }

      // Exact geometric snaps take priority over nearest snap
      return closestSnap || closestNearest;
    }

    // --- AutoCAD Object Snap Tracking (OTRACK / F11) & Extension Engine ---
    function updateObjectSnapTracking(wx, wy) {
      if (!cad.settings.osnap || !cad.settings.otrack) {
        cad.activeTrackingSnap = null;
        return;
      }

      const snapRadius = 18 / cad.viewport.zoom;

      // 1. If currently hovering over an exact geometric snap point, acquire it!
      if (cad.activeSnap && cad.activeSnap.type !== 'nearest') {
        const snap = cad.activeSnap;
        const existingIdx = cad.trackedPoints.findIndex(tp => dist(tp.x, tp.y, snap.x, snap.y) < 3 / cad.viewport.zoom);
        if (existingIdx === -1) {
          // Add new tracked point (store up to 6 most recent points)
          if (cad.trackedPoints.length >= 6) cad.trackedPoints.shift();
          cad.trackedPoints.push({
            x: snap.x,
            y: snap.y,
            type: snap.type,
            label: snap.label || snap.type.toUpperCase()
          });
        }
        cad.activeTrackingSnap = null;
        return;
      }

      if (cad.trackedPoints.length === 0) {
        cad.activeTrackingSnap = null;
        return;
      }

      let bestTracking = null;
      let minTrackDist = snapRadius;

      // 2. CHECK TWO-POINT ORTHOGONAL INTERSECTION ("second psnap point hover over and extension")
      if (cad.trackedPoints.length >= 2) {
        for (let i = 0; i < cad.trackedPoints.length; i++) {
          for (let j = i + 1; j < cad.trackedPoints.length; j++) {
            const p1 = cad.trackedPoints[i];
            const p2 = cad.trackedPoints[j];

            // Intersection Option A: (p1.x, p2.y)
            const intA = { x: p1.x, y: p2.y };
            const distA = dist(wx, wy, intA.x, intA.y);
            if (distA < minTrackDist && dist(intA.x, intA.y, p1.x, p1.y) > 3 / cad.viewport.zoom && dist(intA.x, intA.y, p2.x, p2.y) > 3 / cad.viewport.zoom) {
              minTrackDist = distA;
              const ang1 = intA.x >= p2.x ? 0 : 180;
              const ang2 = intA.y >= p1.y ? 90 : 270;
              bestTracking = {
                x: intA.x,
                y: intA.y,
                type: 'otrack_intersection',
                label: `${p2.label}: < ${ang1}\u00B0 \u2715 ${p1.label}: < ${ang2}\u00B0`,
                p1, p2,
                lines: [
                  { x1: p1.x, y1: p1.y, x2: intA.x, y2: intA.y, dir: 'vertical' },
                  { x1: p2.x, y1: p2.y, x2: intA.x, y2: intA.y, dir: 'horizontal' }
                ]
              };
            }

            // Intersection Option B: (p2.x, p1.y)
            const intB = { x: p2.x, y: p1.y };
            const distB = dist(wx, wy, intB.x, intB.y);
            if (distB < minTrackDist && dist(intB.x, intB.y, p1.x, p1.y) > 3 / cad.viewport.zoom && dist(intB.x, intB.y, p2.x, p2.y) > 3 / cad.viewport.zoom) {
              minTrackDist = distB;
              const ang1 = intB.x >= p1.x ? 0 : 180;
              const ang2 = intB.y >= p2.y ? 90 : 270;
              bestTracking = {
                x: intB.x,
                y: intB.y,
                type: 'otrack_intersection',
                label: `${p1.label}: < ${ang1}\u00B0 \u2715 ${p2.label}: < ${ang2}\u00B0`,
                p1, p2,
                lines: [
                  { x1: p1.x, y1: p1.y, x2: intB.x, y2: intB.y, dir: 'horizontal' },
                  { x1: p2.x, y1: p2.y, x2: intB.x, y2: intB.y, dir: 'vertical' }
                ]
              };
            }
          }
        }
      }

      // 3. CHECK SINGLE-POINT ALIGNMENT (Horizontal or Vertical extension from any tracked point)
      if (!bestTracking) {
        for (let i = cad.trackedPoints.length - 1; i >= 0; i--) {
          const pt = cad.trackedPoints[i];

          // Horizontal alignment (same Y)
          const dy = Math.abs(wy - pt.y);
          if (dy < minTrackDist) {
            const dx = wx - pt.x;
            if (Math.abs(dx) > 3 / cad.viewport.zoom) {
              minTrackDist = dy;
              const angle = dx >= 0 ? 0 : 180;
              const len = Math.abs(dx);
              bestTracking = {
                x: wx,
                y: pt.y,
                type: 'otrack_alignment',
                label: `${pt.label}: ${len.toFixed(2)} < ${angle}\u00B0`,
                p1: pt,
                lines: [
                  { x1: pt.x, y1: pt.y, x2: wx, y2: pt.y, dir: 'horizontal' }
                ]
              };
            }
          }

          // Vertical alignment (same X)
          const dx = Math.abs(wx - pt.x);
          if (dx < minTrackDist) {
            const dyVal = wy - pt.y;
            if (Math.abs(dyVal) > 3 / cad.viewport.zoom) {
              minTrackDist = dx;
              const angle = dyVal >= 0 ? 90 : 270;
              const len = Math.abs(dyVal);
              bestTracking = {
                x: pt.x,
                y: wy,
                type: 'otrack_alignment',
                label: `${pt.label}: ${len.toFixed(2)} < ${angle}\u00B0`,
                p1: pt,
                lines: [
                  { x1: pt.x, y1: pt.y, x2: pt.x, y2: wy, dir: 'vertical' }
                ]
              };
            }
          }
        }
      }

      // 4. CHECK LINEAR EXTENSION (Extension of lines beyond endpoints)
      if (!bestTracking) {
        const activeEntities = cad.entities.filter(e => {
          const layer = getLayer(e.layer);
          return layer && layer.visible && !layer.frozen;
        });
        for (const ent of activeEntities) {
          if (ent.type === 'line') {
            // Extension beyond (x2, y2)
            const v12 = { x: ent.x2 - ent.x1, y: ent.y2 - ent.y1 };
            const len12 = Math.hypot(v12.x, v12.y);
            if (len12 > 0.001) {
              const u12 = { x: v12.x / len12, y: v12.y / len12 };
              const v2c = { x: wx - ent.x2, y: wy - ent.y2 };
              const proj = v2c.x * u12.x + v2c.y * u12.y;
              if (proj > 2 / cad.viewport.zoom) {
                const perp = Math.abs(v2c.x * (-u12.y) + v2c.y * u12.x);
                if (perp < minTrackDist) {
                  minTrackDist = perp;
                  const extPt = { x: ent.x2 + proj * u12.x, y: ent.y2 + proj * u12.y };
                  let angDeg = Math.round((Math.atan2(u12.y, u12.x) * 180 / Math.PI + 360) % 360);
                  bestTracking = {
                    x: extPt.x,
                    y: extPt.y,
                    type: 'otrack_alignment',
                    label: `Extension: ${proj.toFixed(2)} < ${angDeg}\u00B0`,
                    lines: [
                      { x1: ent.x2, y1: ent.y2, x2: extPt.x, y2: extPt.y, dir: 'extension' }
                    ]
                  };
                }
              }

              // Extension beyond (x1, y1)
              const u21 = { x: -u12.x, y: -u12.y };
              const v1c = { x: wx - ent.x1, y: wy - ent.y1 };
              const proj1 = v1c.x * u21.x + v1c.y * u21.y;
              if (proj1 > 2 / cad.viewport.zoom) {
                const perp1 = Math.abs(v1c.x * (-u21.y) + v1c.y * u21.x);
                if (perp1 < minTrackDist) {
                  minTrackDist = perp1;
                  const extPt1 = { x: ent.x1 + proj1 * u21.x, y: ent.y1 + proj1 * u21.y };
                  let angDeg1 = Math.round((Math.atan2(u21.y, u21.x) * 180 / Math.PI + 360) % 360);
                  bestTracking = {
                    x: extPt1.x,
                    y: extPt1.y,
                    type: 'otrack_alignment',
                    label: `Extension: ${proj1.toFixed(2)} < ${angDeg1}\u00B0`,
                    lines: [
                      { x1: ent.x1, y1: ent.y1, x2: extPt1.x, y2: extPt1.y, dir: 'extension' }
                    ]
                  };
                }
              }
            }
          }
        }
      }

      cad.activeTrackingSnap = bestTracking;
    }

    // Grid Snap helper (F9 / cad.settings.snap)
    function applyGridSnap(pt) {
      if (!cad.settings.snap) return pt;
      const g = cad.settings.minorGridSize || 10;
      return {
        x: Math.round(pt.x / g) * g,
        y: Math.round(pt.y / g) * g
      };
    }

    // Determine the closest grab anchor on an entity when starting a direct drag

    function renderSnapIndicator(ctx) {
      const isLight = cad.theme === 'light';

      // 1. Render acquired OTRACK points (small '+' markers at tracked locations)
      if (cad.settings.osnap && cad.settings.otrack && cad.trackedPoints && cad.trackedPoints.length > 0) {
        ctx.save();
        ctx.strokeStyle = isLight ? '#0284c7' : '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([]);
        cad.trackedPoints.forEach(tp => {
          const stp = worldToScreen(tp.x, tp.y);
          ctx.beginPath();
          ctx.moveTo(stp.x - 5, stp.y); ctx.lineTo(stp.x + 5, stp.y);
          ctx.moveTo(stp.x, stp.y - 5); ctx.lineTo(stp.x, stp.y + 5);
          ctx.stroke();
        });
        ctx.restore();
      }

      // 2. Render dynamic OTRACK tracking lines & intersection/alignment indicator
      if (cad.settings.osnap && cad.settings.otrack && cad.activeTrackingSnap && !cad.activeSnap) {
        const trk = cad.activeTrackingSnap;
        const st = worldToScreen(trk.x, trk.y);
        ctx.save();

        // Draw green dashed extension / tracking alignment rays
        ctx.strokeStyle = isLight ? '#16a34a' : '#22c55e';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 4]);

        trk.lines.forEach(line => {
          const s1 = worldToScreen(line.x1, line.y1);
          const s2 = worldToScreen(line.x2, line.y2);

          let ex1 = s1.x, ey1 = s1.y, ex2 = s2.x, ey2 = s2.y;
          const dx = s2.x - s1.x, dy = s2.y - s1.y;
          const len = Math.hypot(dx, dy);
          if (len > 0.01) {
            const ux = dx / len, uy = dy / len;
            ex2 = s2.x + ux * 80;
            ex1 = s1.x - ux * 40;
            ey2 = s2.y + uy * 80;
            ey1 = s1.y - uy * 40;
          }

          ctx.beginPath();
          ctx.moveTo(ex1, ey1);
          ctx.lineTo(ex2, ey2);
          ctx.stroke();
        });

        // Tracking Intersection Glyph (large '✛' cross) or Alignment Glyph
        ctx.setLineDash([]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (trk.type === 'otrack_intersection') {
          ctx.moveTo(st.x - 8, st.y); ctx.lineTo(st.x + 8, st.y);
          ctx.moveTo(st.x, st.y - 8); ctx.lineTo(st.x, st.y + 8);
          ctx.stroke();
          ctx.strokeRect(st.x - 4, st.y - 4, 8, 8);
        } else {
          ctx.arc(st.x, st.y, 4, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Floating Tracking Badge
        const label = trk.label || 'TRACKING';
        ctx.font = '10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.95)' : 'rgba(15, 23, 42, 0.92)';
        ctx.fillRect(st.x + 14, st.y - 8, tw + 8, 16);
        ctx.strokeStyle = isLight ? '#16a34a' : '#22c55e';
        ctx.lineWidth = 1;
        ctx.strokeRect(st.x + 14, st.y - 8, tw + 8, 16);
        ctx.fillStyle = isLight ? '#15803d' : '#4ade80';
        ctx.fillText(label, st.x + 18, st.y + 4);

        ctx.restore();
      }

      // 3. Render active OSNAP geometric snap glyph and badge
      if (cad.activeSnap) {
        const s = worldToScreen(cad.activeSnap.x, cad.activeSnap.y);
        const sz = 8;
        ctx.save();
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([]);
        ctx.beginPath();

        if (cad.activeSnap.type === 'endpoint') {
          ctx.strokeRect(s.x - sz, s.y - sz, sz * 2, sz * 2);
        } else if (cad.activeSnap.type === 'midpoint') {
          ctx.moveTo(s.x, s.y - sz); ctx.lineTo(s.x - sz, s.y + sz); ctx.lineTo(s.x + sz, s.y + sz); ctx.closePath(); ctx.stroke();
        } else if (cad.activeSnap.type === 'center') {
          ctx.arc(s.x, s.y, sz, 0, Math.PI * 2); ctx.stroke();
        } else if (cad.activeSnap.type === 'geometric_center') {
          ctx.arc(s.x, s.y, sz, 0, Math.PI * 2); ctx.stroke();
          ctx.moveTo(s.x, s.y - sz); ctx.lineTo(s.x, s.y + sz);
          ctx.moveTo(s.x - sz, s.y); ctx.lineTo(s.x + sz, s.y); ctx.stroke();
        } else if (cad.activeSnap.type === 'quadrant') {
          ctx.moveTo(s.x, s.y - sz); ctx.lineTo(s.x + sz, s.y); ctx.lineTo(s.x, s.y + sz); ctx.lineTo(s.x - sz, s.y); ctx.closePath(); ctx.stroke();
        } else if (cad.activeSnap.type === 'intersection') {
          ctx.moveTo(s.x - sz, s.y - sz); ctx.lineTo(s.x + sz, s.y + sz);
          ctx.moveTo(s.x + sz, s.y - sz); ctx.lineTo(s.x - sz, s.y + sz); ctx.stroke();
        } else if (cad.activeSnap.type === 'perpendicular') {
          ctx.moveTo(s.x - sz, s.y + sz); ctx.lineTo(s.x + sz, s.y + sz); ctx.lineTo(s.x + sz, s.y - sz); ctx.stroke();
          ctx.strokeRect(s.x, s.y, sz, sz);
        } else if (cad.activeSnap.type === 'tangent') {
          ctx.arc(s.x, s.y + 2, sz - 2, 0, Math.PI * 2); ctx.stroke();
          ctx.moveTo(s.x - sz, s.y - sz + 2); ctx.lineTo(s.x + sz, s.y - sz + 2); ctx.stroke();
        } else if (cad.activeSnap.type === 'nearest') {
          ctx.moveTo(s.x - sz, s.y - sz); ctx.lineTo(s.x + sz, s.y - sz);
          ctx.lineTo(s.x - sz, s.y + sz); ctx.lineTo(s.x + sz, s.y + sz); ctx.closePath(); ctx.stroke();
        } else if (cad.activeSnap.type === 'node') {
          ctx.arc(s.x, s.y, sz - 2, 0, Math.PI * 2); ctx.stroke();
          ctx.moveTo(s.x - sz, s.y); ctx.lineTo(s.x + sz, s.y);
          ctx.moveTo(s.x, s.y - sz); ctx.lineTo(s.x, s.y + sz); ctx.stroke();
        }

        // AutoCAD Floating Snap Label Badge
        const label = cad.activeSnap.label || cad.activeSnap.type.toUpperCase();
        ctx.font = '10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.95)' : 'rgba(15, 23, 42, 0.92)';
        ctx.fillRect(s.x + sz + 6, s.y - 8, tw + 8, 16);
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 1;
        ctx.strokeRect(s.x + sz + 6, s.y - 8, tw + 8, 16);
        ctx.fillStyle = isLight ? '#15803d' : '#4ade80';
        ctx.fillText(label, s.x + sz + 10, s.y + 4);

        ctx.restore();
      }
    }


    function setAllSnaps(val) {
      OSNAP_MODES.forEach(m => {
        cad.settings.snaps[m.id] = val;
      });
      saveAndSyncOsnapUI();
      logConsole(`OSNAP: All modes ${val ? 'selected' : 'cleared'}.`, 'info');
    }

    function saveAndSyncOsnapUI() {
      try {
        localStorage.setItem('cad_v2_osnap_settings', JSON.stringify(cad.settings.snaps));
      } catch (err) {}

      // Update sidebar checkboxes
      const sidebarMap = {
        endpoint: 'snapEndpoint', midpoint: 'snapMidpoint', center: 'snapCenter',
        geometric_center: 'snapGeometricCenter', quadrant: 'snapQuadrant',
        intersection: 'snapIntersection', perpendicular: 'snapPerpendicular',
        tangent: 'snapTangent', nearest: 'snapNearest', node: 'snapNode'
      };
      Object.entries(sidebarMap).forEach(([mode, id]) => {
        const el = document.getElementById(id);
        if (el) el.checked = !!cad.settings.snaps[mode];
      });

      // Update quick list checkboxes
      OSNAP_MODES.forEach(m => {
        const chk = document.getElementById(`chkQuick_${m.id}`);
        if (chk) chk.checked = !!cad.settings.snaps[m.id];
      });

      requestRedraw();
    }

    function setSnapOverride(key) {
      const overrideMap = {
        'END': 'endpoint', 'ENDPOINT': 'endpoint',
        'MID': 'midpoint', 'MIDPOINT': 'midpoint',
        'CEN': 'center', 'CENTER': 'center',
        'GCEN': 'geometric_center', 'GEOMETRICCENTER': 'geometric_center',
        'QUA': 'quadrant', 'QUADRANT': 'quadrant',
        'INT': 'intersection', 'INTERSECTION': 'intersection',
        'PER': 'perpendicular', 'PERPENDICULAR': 'perpendicular',
        'TAN': 'tangent', 'TANGENT': 'tangent',
        'NEA': 'nearest', 'NEAREST': 'nearest',
        'NOD': 'node', 'NODE': 'node',
        'NON': 'none', 'NONE': 'none'
      };
      const mode = overrideMap[key.toUpperCase()] || key.toLowerCase();
      cad.snapOverride = mode;
      const display = mode === 'none' ? 'None (Snap suppressed for next point)' : `${mode.toUpperCase()} snap override active for next point`;
      logConsole(`_${mode} of (${display})`, 'prompt-text');
      requestRedraw();
    }

    function showOsnapCursorMenu(x, y) {
      const menu = document.getElementById('osnapCursorMenu');
      if (!menu) return;
      menu.style.left = `${Math.min(window.innerWidth - 230, x)}px`;
      menu.style.top = `${Math.min(window.innerHeight - 340, y)}px`;
      menu.classList.add('show');
    }

    function hideOsnapCursorMenu() {
      const menu = document.getElementById('osnapCursorMenu');
      if (menu) menu.classList.remove('show');
    }

    function openOsnapSettingsModal() {
      const modal = document.getElementById('modalOsnapSettings');
      if (modal) {
        document.getElementById('modalOsnapMasterToggle').checked = cad.settings.osnap;
        OSNAP_MODES.forEach(m => {
          const chk = document.getElementById(`chkModal_${m.id}`);
          if (chk) chk.checked = !!cad.settings.snaps[m.id];
        });
        modal.style.display = 'flex';
      }
    }

    function initOsnapUI() {
      try {
        const saved = localStorage.getItem('cad_v2_osnap_settings');
        if (saved) {
          const parsed = JSON.parse(saved);
          Object.assign(cad.settings.snaps, parsed);
        }
      } catch (err) {}

      const GLYPH_SVGS = {
        endpoint: '<svg width="14" height="14" viewBox="0 0 16 16"><rect x="2" y="2" width="12" height="12" fill="none" stroke="#22c55e" stroke-width="2.5"/></svg>',
        midpoint: '<svg width="14" height="14" viewBox="0 0 16 16"><polygon points="8,2 15,14 1,14" fill="none" stroke="#22c55e" stroke-width="2.5"/></svg>',
        center: '<svg width="14" height="14" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="none" stroke="#22c55e" stroke-width="2.5"/></svg>',
        geometric_center: '<svg width="14" height="14" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="none" stroke="#22c55e" stroke-width="2"/><line x1="8" y1="3" x2="8" y2="13" stroke="#22c55e" stroke-width="2"/><line x1="3" y1="8" x2="13" y2="8" stroke="#22c55e" stroke-width="2"/></svg>',
        quadrant: '<svg width="14" height="14" viewBox="0 0 16 16"><polygon points="8,1 15,8 8,15 1,8" fill="none" stroke="#22c55e" stroke-width="2.5"/></svg>',
        intersection: '<svg width="14" height="14" viewBox="0 0 16 16"><line x1="2" y1="2" x2="14" y2="14" stroke="#22c55e" stroke-width="2.5"/><line x1="14" y1="2" x2="2" y2="14" stroke="#22c55e" stroke-width="2.5"/></svg>',
        perpendicular: '<svg width="14" height="14" viewBox="0 0 16 16"><polyline points="2,14 14,14 14,2" fill="none" stroke="#22c55e" stroke-width="2.5"/><rect x="8" y="8" width="6" height="6" fill="none" stroke="#22c55e" stroke-width="1.5"/></svg>',
        tangent: '<svg width="14" height="14" viewBox="0 0 16 16"><circle cx="8" cy="9" r="5" fill="none" stroke="#22c55e" stroke-width="2"/><line x1="1" y1="4" x2="15" y2="4" stroke="#22c55e" stroke-width="2.5"/></svg>',
        nearest: '<svg width="14" height="14" viewBox="0 0 16 16"><polygon points="2,2 14,14 2,14 14,2" fill="none" stroke="#22c55e" stroke-width="2"/></svg>',
        node: '<svg width="14" height="14" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="none" stroke="#22c55e" stroke-width="2"/><line x1="4" y1="4" x2="12" y2="12" stroke="#22c55e" stroke-width="2"/><line x1="12" y1="4" x2="4" y2="12" stroke="#22c55e" stroke-width="2"/></svg>'
      };

      const quickList = document.getElementById('osnapQuickList');
      if (quickList) {
        quickList.innerHTML = OSNAP_MODES.map(m => `
          <div class="osnap-flyout-item" data-mode="${m.id}">
            <input type="checkbox" id="chkQuick_${m.id}" ${cad.settings.snaps[m.id] ? 'checked' : ''} style="pointer-events: none;">
            <div class="osnap-flyout-glyph">${GLYPH_SVGS[m.id] || ''}</div>
            <span class="osnap-flyout-name">${m.name}</span>
            <span class="osnap-flyout-shortcut">${m.shortcut}</span>
          </div>
        `).join('');

        quickList.querySelectorAll('.osnap-flyout-item').forEach(el => {
          el.onclick = (e) => {
            e.stopPropagation();
            const mode = el.dataset.mode;
            cad.settings.snaps[mode] = !cad.settings.snaps[mode];
            saveAndSyncOsnapUI();
          };
        });
      }

      const cursorList = document.getElementById('osnapCursorList');
      if (cursorList) {
        cursorList.innerHTML = OSNAP_MODES.map(m => `
          <div class="osnap-flyout-item" data-override="${m.id}">
            <div class="osnap-flyout-glyph">${GLYPH_SVGS[m.id] || ''}</div>
            <span class="osnap-flyout-name">${m.name}</span>
            <span class="osnap-flyout-shortcut">${m.shortcut}</span>
          </div>
        `).join('');

        cursorList.querySelectorAll('.osnap-flyout-item').forEach(el => {
          el.onclick = () => {
            const ov = el.dataset.override;
            setSnapOverride(ov);
            hideOsnapCursorMenu();
          };
        });
      }

      const modalGrid = document.getElementById('modalOsnapGrid');
      if (modalGrid) {
        modalGrid.innerHTML = OSNAP_MODES.map(m => `
          <div class="osnap-card" data-mode="${m.id}">
            <input type="checkbox" id="chkModal_${m.id}" ${cad.settings.snaps[m.id] ? 'checked' : ''}>
            <div class="osnap-card-info">
              <div class="osnap-card-title">
                <span style="display: inline-flex; align-items: center; color: #22c55e;">${GLYPH_SVGS[m.id] || ''}</span>
                <span>${m.name}</span>
                <span class="osnap-flyout-shortcut">${m.shortcut}</span>
              </div>
              <div class="osnap-card-desc">${m.desc}</div>
            </div>
          </div>
        `).join('');

        modalGrid.querySelectorAll('.osnap-card').forEach(card => {
          card.onclick = (e) => {
            if (e.target.tagName !== 'INPUT') {
              const chk = card.querySelector('input[type="checkbox"]');
              chk.checked = !chk.checked;
            }
          };
        });
      }

      const sidebarMap = {
        endpoint: 'snapEndpoint', midpoint: 'snapMidpoint', center: 'snapCenter',
        geometric_center: 'snapGeometricCenter', quadrant: 'snapQuadrant',
        intersection: 'snapIntersection', perpendicular: 'snapPerpendicular',
        tangent: 'snapTangent', nearest: 'snapNearest', node: 'snapNode'
      };

      Object.entries(sidebarMap).forEach(([mode, id]) => {
        const el = document.getElementById(id);
        if (el) {
          el.checked = !!cad.settings.snaps[mode];
          el.onchange = () => {
            cad.settings.snaps[mode] = el.checked;
            saveAndSyncOsnapUI();
          };
        }
      });

      const arrowBtn = document.getElementById('btnOsnapArrow');
      const osnapChip = document.getElementById('btnToggleOsnap');
      const quickMenu = document.getElementById('osnapQuickMenu');

      if (arrowBtn && quickMenu) {
        arrowBtn.onclick = (e) => {
          e.stopPropagation();
          quickMenu.classList.toggle('show');
        };
      }
      if (osnapChip && quickMenu) {
        osnapChip.oncontextmenu = (e) => {
          e.preventDefault();
          e.stopPropagation();
          quickMenu.classList.toggle('show');
        };
      }

      window.addEventListener('click', (e) => {
        if (quickMenu && !quickMenu.contains(e.target as Node) && e.target !== arrowBtn) {
          quickMenu.classList.remove('show');
        }
        hideOsnapCursorMenu();
      });

      document.getElementById('quickSnapSelectAll')?.addEventListener('click', (e) => {
        e.stopPropagation();
        setAllSnaps(true);
      });
      document.getElementById('quickSnapClearAll')?.addEventListener('click', (e) => {
        e.stopPropagation();
        setAllSnaps(false);
      });

      document.getElementById('sidebarSnapSelectAll')?.addEventListener('click', () => setAllSnaps(true));
      document.getElementById('sidebarSnapClearAll')?.addEventListener('click', () => setAllSnaps(false));

      const openModal = () => {
        if (quickMenu) quickMenu.classList.remove('show');
        hideOsnapCursorMenu();
        openOsnapSettingsModal();
      };

      document.getElementById('btnOpenOsnapModalFromQuick')?.addEventListener('click', openModal);
      document.getElementById('btnOpenOsnapModalFromCursor')?.addEventListener('click', openModal);
      document.getElementById('btnOpenOsnapDialogFromSidebar')?.addEventListener('click', openModal);

      document.getElementById('modalSnapSelectAll')?.addEventListener('click', () => {
        OSNAP_MODES.forEach(m => {
          const chk = document.getElementById(`chkModal_${m.id}`);
          if (chk) chk.checked = true;
        });
      });

      document.getElementById('modalSnapClearAll')?.addEventListener('click', () => {
        OSNAP_MODES.forEach(m => {
          const chk = document.getElementById(`chkModal_${m.id}`);
          if (chk) chk.checked = false;
        });
      });

      document.getElementById('btnCloseOsnapModal')?.addEventListener('click', () => {
        document.getElementById('modalOsnapSettings').style.display = 'none';
      });
      document.getElementById('btnCancelOsnapSettings')?.addEventListener('click', () => {
        document.getElementById('modalOsnapSettings').style.display = 'none';
      });

      document.getElementById('btnSaveOsnapSettings')?.addEventListener('click', () => {
        cad.settings.osnap = document.getElementById('modalOsnapMasterToggle').checked;
        document.getElementById('btnToggleOsnap')?.classList.toggle('active', cad.settings.osnap);
        OSNAP_MODES.forEach(m => {
          const chk = document.getElementById(`chkModal_${m.id}`);
          if (chk) cad.settings.snaps[m.id] = chk.checked;
        });
        saveAndSyncOsnapUI();
        document.getElementById('modalOsnapSettings').style.display = 'none';
        logConsole(`OSNAP: Settings applied (${Object.values(cad.settings.snaps).filter(Boolean).length} modes active).`, 'success');
      });

      document.querySelector('#osnapCursorMenu [data-override="none"]')?.addEventListener('click', () => {
        setSnapOverride('none');
        hideOsnapCursorMenu();
      });

      saveAndSyncOsnapUI();
    }


// Expose on window
if (typeof window !== 'undefined') {
  const g = window as any;
  g.OSNAP_MODES = OSNAP_MODES;
  g.calculateSnap = calculateSnap;
  g.updateObjectSnapTracking = updateObjectSnapTracking;
  g.renderSnapIndicator = renderSnapIndicator;
  g.setAllSnaps = setAllSnaps;
  g.saveAndSyncOsnapUI = saveAndSyncOsnapUI;
  g.setSnapOverride = setSnapOverride;
  g.showOsnapCursorMenu = showOsnapCursorMenu;
  g.hideOsnapCursorMenu = hideOsnapCursorMenu;
  g.openOsnapSettingsModal = openOsnapSettingsModal;
  g.initOsnapUI = initOsnapUI;
}

export {
  OSNAP_MODES,
  calculateSnap,
  updateObjectSnapTracking,
  renderSnapIndicator,
  setAllSnaps,
  saveAndSyncOsnapUI,
  setSnapOverride,
  showOsnapCursorMenu,
  hideOsnapCursorMenu,
  openOsnapSettingsModal,
  initOsnapUI
};

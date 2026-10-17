import {filletWholePath,pathMetrics} from './polyline-geometry';
import {initDraftingWorkflow, handleWorkflowPoint, renderWorkflowPreview, serializeWorkspace, restoreWorkspace} from './drafting-workflow';
// --- Antigravity 2D CAD Studio Pro Main Entry Point ---
import './types';
import { cad, recordState, undo, redo, uid, getLayer, isEntityEditable, setRedrawHandler } from './state';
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
  worldToScreen,
  screenToWorld,
  ortho,
  applyGridSnap,
  pointInPolygon,
  polygonArea,
  polygonPerimeter,
  lineCircleIntersections,
  circleCircleIntersections,
  circleTangentsFromPoint,
  pointInBox,
  makeTransform,
  applyPolarTracking,
  parseCoordinateInput
} from './geometry';
import {
  createLine,
  createPolyline,
  createRectangle,
  createCircle,
  createArc,
  createText,
  createDimension,
  createRadialDimension,
  createDiameterDimension,
  createLeader,
  createInsert,
  createHatch,
  createEllipse,
  createSpline,
  tessellateSpline,
  createPolygon,
  createXLine,
  createRay,
  createPoint,
  createAngularDimension,
  createOrdinateDimension,
  createArcLengthDimension,
  divideEntity,
  measureEntity,
  getEntityBounds,
  hitTestEntity,
  explodeEntity,
  transformEntity,
  translateEntity,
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
} from './entities';
import { initWorkspaceDock } from './ui/workspace';
import { installLayoutTabs } from './ui/paperspace';
import { initializeRecovery } from './state/autosave';
import {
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
} from './snap';
import {
  MODIFY_TOOLS,
  setTool,
  startModifyTool,
  confirmObjectSelection,
  initiateToolExecution,
  cancelCurrentTool,
  executeExplode,
  executeCommand,
  handleTypedInput,
  getCommandSuggestions,
  handleRightClickEnter,
  openCreateBlockModal,
  updateBlockModalUI,
  startSelectBlockObjects,
  finishBlockObjectSelection,
  startPickBlockBasePoint,
  finishBlockBasePointPick,
  restoreCreateBlockModal,
  closeCreateBlockModal,
  confirmCreateBlock,
  openInsertBlockModal,
  closeInsertBlockModal,
  confirmInsertBlock,
  openHatchOptionsBar,
  hideHatchOptionsBar,
  applyHatchToSelection,
  finishHatchSession,
  cancelHatchSession,
  updateToolbarActiveState,
  executeModifyCommit,
  commitMirrorWithChoice,
  finishPolyline,
  finishSpline,
  executeList,
  startDimContinue,
  startDimBaseline,
  cancelGripStretch,
  isModalOpen,
  closeAllModals,
  updateDynamicInputHud,
  executeArrayRectangular,
  initiateArrayPolar,
  executeArrayPolar,
  executeAlign,
  confirmCuttingEdges,
  confirmBoundaryEdges,
  promptFilletRadius,
  promptChamferDistances,
  setLengthenMode
} from './commands';

import {
  exportDXF,
  importDXF,
  exportSVG,
  importSVG,
  importCSV,
  handleFileImport,
  openExportPNGModal,
  closeExportPNGModal,
  executePNGDownload
} from './io';
import {
  logConsole,
  setPromptText,
  clearPromptActions,
  formatFraction,
  formatDimensionValue,
  switchSidebarTab,
  updateSelectionUI,
  updateLayersUI,
  initRichTooltips,
  openUnitsModal,
  closeUnitsModal,
  applyUnitsSettings,
  convertDrawingUnits,
  updateStatusBarUnits,
  openDimStyleModal,
  closeDimStyleModal,
  applyDimStyleSettings,
  openSteelLibraryModal,
  closeSteelLibraryModal,
  renderSteelProfileList,
  confirmInsertSteel,
  loadSample,
  zoomExtents,
  toggleTheme,
  toggleCleanScreen,
  toggleLeftToolbar,
  toggleRightSidebar,
  resizeCanvas,
  initPanelResizersAndToggles
} from './ui';

    function drawGrid(ctx, w, h) {
      if (!cad.settings.grid) return;
      let major = cad.settings.majorGridSize;
      let minor = cad.settings.minorGridSize;
      const zoom = cad.viewport.zoom;

      if (minor * zoom < 5) minor *= 5;
      if (minor * zoom < 5) minor *= 2;

      const topLeft = screenToWorld(0, 0);
      const botRight = screenToWorld(w, h);

      const startX = Math.floor(topLeft.x / minor) * minor;
      const endX = Math.ceil(botRight.x / minor) * minor;
      const startY = Math.floor(botRight.y / minor) * minor;
      const endY = Math.ceil(topLeft.y / minor) * minor;

      const isLight = cad.theme === 'light' || ctx._isExportWhite;
      ctx.lineWidth = 1;
      // Minor Grid
      ctx.strokeStyle = isLight ? '#f1f5f9' : '#1a1c22';
      ctx.beginPath();
      for (let x = startX; x <= endX; x += minor) {
        if (Math.abs(x % major) > 1e-6) {
          const s = worldToScreen(x, 0);
          ctx.moveTo(s.x, 0); ctx.lineTo(s.x, h);
        }
      }
      for (let y = startY; y <= endY; y += minor) {
        if (Math.abs(y % major) > 1e-6) {
          const s = worldToScreen(0, y);
          ctx.moveTo(0, s.y); ctx.lineTo(w, s.y);
        }
      }
      ctx.stroke();

      // Major Grid
      ctx.strokeStyle = isLight ? '#e2e8f0' : '#282b34';
      ctx.beginPath();
      for (let x = startX; x <= endX; x += minor) {
        if (Math.abs(x % major) <= 1e-6) {
          const s = worldToScreen(x, 0);
          ctx.moveTo(s.x, 0); ctx.lineTo(s.x, h);
        }
      }
      for (let y = startY; y <= endY; y += minor) {
        if (Math.abs(y % major) <= 1e-6) {
          const s = worldToScreen(0, y);
          ctx.moveTo(0, s.y); ctx.lineTo(w, s.y);
        }
      }
      ctx.stroke();

      // Origin Axes (X: Red, Y: Green)
      const origin = worldToScreen(0, 0);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#ef4444';
      ctx.beginPath(); ctx.moveTo(0, origin.y); ctx.lineTo(w, origin.y); ctx.stroke();
      ctx.strokeStyle = isLight ? '#16a34a' : '#22c55e';
      ctx.beginPath(); ctx.moveTo(origin.x, 0); ctx.lineTo(origin.x, h); ctx.stroke();
    }

    // Dynamic Live Preview (Ghost preview during Move, Copy, Rotate, Scale, Mirror, and Line creation)
    function renderDynamicPreview(ctx) {
      if (cad.toolPhase === 'SELECT_OBJECTS') return;
      const baseForOrtho = (cad.tool === 'line' || cad.tool === 'mirror') ? cad.commandData.p1 :
                           (cad.tool === 'polyline' && cad.commandData.points) ? cad.commandData.points[cad.commandData.points.length - 1] :
                           (cad.tool === 'move' || cad.tool === 'copy' || cad.tool === 'stretch') ? cad.commandData.basePoint : null;
      const wpos = { x: cad.mouse.worldX, y: cad.mouse.worldY };
      const curSnap = cad.activeSnap || cad.activeTrackingSnap;
      const cur = curSnap || (cad.settings.ortho && baseForOrtho ? ortho(baseForOrtho.x, baseForOrtho.y) : (cad.settings.snap ? applyGridSnap(wpos) : wpos));

      ctx.save();

      // 1. Mirror Dynamic Preview: Dashed Amber Axis Line + Ghost Mirrored Entities
      if (cad.tool === 'mirror' && cad.commandStep === 1) {
        const p1 = cad.commandData.p1;
        const target = cur;
        const s1 = worldToScreen(p1.x, p1.y), s2 = worldToScreen(target.x, target.y);

        // Mirror Axis line
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([8, 5]);
        ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();

        // Ghost Mirrored Objects
        const sel = cad.entities.filter(e => cad.selectedIds.has(e.id));
        const mirrorFn = makeTransform('mirror', p1, null, target);
        ctx.globalAlpha = 0.55;
        sel.forEach(e => {
          const mirroredTemp = transformEntity(e, 'mirror', mirrorFn, {});
          renderEntity(ctx, mirroredTemp, false);
        });
      }

      // 2. Line Creation Preview
      else if (cad.tool === 'line' && cad.commandStep === 1 && cad.commandData.p1) {
        const p1 = cad.commandData.p1;
        const target = cur;
        const s1 = worldToScreen(p1.x, p1.y), s2 = worldToScreen(target.x, target.y);
        const layer = getLayer(cad.activeLayerId);
        const col = layer ? layer.color : '#38bdf8';

        // Draw small start vertex marker
        ctx.fillStyle = col;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([]);
        ctx.fillRect(s1.x - 3, s1.y - 3, 6, 6);
        ctx.strokeRect(s1.x - 3, s1.y - 3, 6, 6);

        // Dynamic rubberband dashed line
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
      }

      // 3. Polyline Creation Live Continuous Preview
      else if (cad.tool === 'polyline' && cad.commandStep >= 1 && cad.commandData.points && cad.commandData.points.length > 0) {
        const pts = cad.commandData.points;
        const target = cur;
        const layer = getLayer(cad.activeLayerId);
        const col = layer ? layer.color : '#38bdf8';
        const lw = Math.max(1.8, ((layer && layer.lineWidth) || 0.25) * cad.viewport.zoom);

        // 3a. Render all already-placed segments continuously
        if (pts.length >= 2) {
          ctx.strokeStyle = col;
          ctx.lineWidth = lw;
          ctx.setLineDash([]);
          ctx.beginPath();
          const p0 = worldToScreen(pts[0].x, pts[0].y);
          ctx.moveTo(p0.x, p0.y);
          for (let i = 1; i < pts.length; i++) {
            const pi = worldToScreen(pts[i].x, pts[i].y);
            ctx.lineTo(pi.x, pi.y);
          }
          ctx.stroke();
        }

        // 3b. Render vertex markers at each placed vertex
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([]);
        pts.forEach((pt, idx) => {
          const sp = worldToScreen(pt.x, pt.y);
          const sz = idx === 0 ? 6 : 4;
          ctx.fillRect(sp.x - sz / 2, sp.y - sz / 2, sz, sz);
          ctx.strokeRect(sp.x - sz / 2, sp.y - sz / 2, sz, sz);
        });

        // 3c. Render dynamic rubberband segment from last placed vertex to cursor
        const last = pts[pts.length - 1];
        const s1 = worldToScreen(last.x, last.y);
        const s2 = worldToScreen(target.x, target.y);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(s1.x, s1.y);
        ctx.lineTo(s2.x, s2.y);
        ctx.stroke();

        // 3d. If close to starting vertex (pts.length >= 3), show subtle closing hint
        if (pts.length >= 3) {
          const pStart = pts[0];
          const sStart = worldToScreen(pStart.x, pStart.y);
          const dToStart = Math.hypot(s2.x - sStart.x, s2.y - sStart.y);
          if (dToStart < 18) {
            ctx.strokeStyle = '#22c55e';
            ctx.lineWidth = 1.4;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.arc(sStart.x, sStart.y, 8, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      // 4. Rectangle Preview
      else if (cad.tool === 'rectangle' && cad.commandStep === 1) {
        const p1 = cad.commandData.p1;
        const target = cur;
        const s1 = worldToScreen(p1.x, p1.y), s2 = worldToScreen(target.x, target.y);
        ctx.strokeStyle = getLayer(cad.activeLayerId).color;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(Math.min(s1.x, s2.x), Math.min(s1.y, s2.y), Math.abs(s2.x - s1.x), Math.abs(s2.y - s1.y));
      }

      // 5. Circle Preview
      else if (cad.tool === 'circle' && cad.commandStep === 1) {
        const c = cad.commandData.center;
        const r = dist(c.x, c.y, cur.x, cur.y);
        const sc = worldToScreen(c.x, c.y);
        ctx.strokeStyle = getLayer(cad.activeLayerId).color;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(sc.x, sc.y, r * cad.viewport.zoom, 0, Math.PI * 2); ctx.stroke();
      }

      // 6. Arc Preview
      else if (cad.tool === 'arc' && cad.commandStep === 2) {
        const p1 = cad.commandData.p1, p2 = cad.commandData.p2, p3 = cur;
        const solved = solve3PointArc(p1, p2, p3);
        if (solved) {
          const sc = worldToScreen(solved.cx, solved.cy);
          ctx.strokeStyle = getLayer(cad.activeLayerId).color;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(sc.x, sc.y, solved.r * cad.viewport.zoom, -solved.startAngle, -solved.endAngle, solved.ccw);
          ctx.stroke();
        }
      }

      // 7. Insert Block Placement Preview
      else if (cad.tool === 'insert' && cad.commandStep === 1) {
        const blkName = cad.commandData.blockName;
        const ghostInsert = createInsert(blkName, cur.x, cur.y, cad.commandData.scale || 1, cad.commandData.rotation || 0, cad.activeLayerId);
        ctx.globalAlpha = 0.65;
        renderBlockInsert(ctx, ghostInsert, false);
      }
      else if (cad.tool === 'insert_regular' && cad.commandStep === 1) {
        const ents = cad.commandData.entities || [];
        ctx.save();
        ctx.globalAlpha = 0.65;
        const pos = worldToScreen(cur.x, cur.y);
        ctx.translate(pos.x, pos.y);
        const rot = (-(cad.commandData.rotation || 0) * Math.PI) / 180;
        ctx.rotate(rot);
        const sc = (cad.commandData.scale || 1) * cad.viewport.zoom;
        ctx.scale(sc, sc);
        ents.forEach(sub => {
          ctx.strokeStyle = '#00e5ff';
          ctx.lineWidth = 1;
          if (sub.type === 'line') {
            ctx.beginPath(); ctx.moveTo(sub.x1, -sub.y1); ctx.lineTo(sub.x2, -sub.y2); ctx.stroke();
          } else if (sub.type === 'rectangle') {
            ctx.strokeRect(sub.x, -(sub.y + sub.height), sub.width, sub.height);
          } else if (sub.type === 'circle') {
            ctx.beginPath(); ctx.arc(sub.cx, -sub.cy, sub.r, 0, Math.PI * 2); ctx.stroke();
          } else if (sub.type === 'polyline') {
            ctx.beginPath();
            ctx.moveTo(sub.points[0].x, -sub.points[0].y);
            for (let k = 1; k < sub.points.length; k++) ctx.lineTo(sub.points[k].x, -sub.points[k].y);
            if (sub.closed) ctx.closePath();
            ctx.stroke();
          }
        });
        ctx.restore();
      }

      // 8. Move / Copy / Rotate / Scale Ghost Previews
      else if ((cad.tool === 'move' || cad.tool === 'copy' || cad.tool === 'rotate' || cad.tool === 'scale') && cad.commandStep === 1) {
        const b = cad.commandData.basePoint;
        const target = cur;
        const sel = cad.entities.filter(e => cad.selectedIds.has(e.id));
        let transformFn = null;
        let kind = cad.tool;
        let opts = {};

        if (cad.tool === 'move' || cad.tool === 'copy') {
          transformFn = makeTransform('translate', b, { x: target.x - b.x, y: target.y - b.y });
          kind = 'translate';
          // Draw tracking vector line
          const s1 = worldToScreen(b.x, b.y), s2 = worldToScreen(target.x, target.y);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
        } else if (cad.tool === 'rotate') {
          const ang = Math.atan2(cur.y - b.y, cur.x - b.x);
          transformFn = makeTransform('rotate', b, ang);
          opts = { angle: ang };
        } else if (cad.tool === 'scale') {
          const d1 = dist(b.x, b.y, cad.commandData.refPoint ? cad.commandData.refPoint.x : b.x + 20, cad.commandData.refPoint ? cad.commandData.refPoint.y : b.y);
          const d2 = dist(b.x, b.y, cur.x, cur.y);
          const f = d1 > 0 ? (d2 / d1) : 1;
          transformFn = makeTransform('scale', b, f);
          opts = { factor: f };
        }

        if (transformFn) {
          ctx.globalAlpha = 0.55;
          sel.forEach(e => {
            const transformed = transformEntity(e, kind, transformFn, opts);
            renderEntity(ctx, transformed, false);
          });
        }
      }

      // 9. Dimension Live Dynamic Preview (DIM / DLI)
      else if ((cad.tool === 'dimension' || cad.tool === 'dimlin')) {
        if (cad.commandStep === 1 && cad.commandData.p1) {
          const p1 = cad.commandData.p1;
          const s1 = worldToScreen(p1.x, p1.y), s2 = worldToScreen(cur.x, cur.y);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
        } else if (cad.commandStep === 2 && cad.commandData.p1 && cad.commandData.p2) {
          const p1 = cad.commandData.p1, p2 = cad.commandData.p2;
          const isLinear = cad.tool === 'dimlin' || cad.settings.ortho;
          let tempDim = createDimension(p1.x, p1.y, p2.x, p2.y, 15);
          if (isLinear) {
            tempDim.dimType = 'linear';
            const midY = (p1.y + p2.y) / 2, midX = (p1.x + p2.x) / 2;
            if (Math.abs(cur.y - midY) >= Math.abs(cur.x - midX)) {
              tempDim.linearOrientation = 'horizontal';
              tempDim.dimY = cur.y;
              tempDim.offsetDist = cur.y - midY;
            } else {
              tempDim.linearOrientation = 'vertical';
              tempDim.dimX = cur.x;
              tempDim.offsetDist = cur.x - midX;
            }
          } else {
            tempDim.dimType = 'aligned';
            const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy);
            if (len > 0) {
              const nx = -dy / len, ny = dx / len;
              tempDim.offsetDist = (cur.x - p1.x) * nx + (cur.y - p1.y) * ny;
            }
          }
          ctx.globalAlpha = 0.65;
          renderDimension(ctx, tempDim, false);
        }
      }

      // 10. Leader Live Dynamic Preview (LEADER / MLEADER / LD)
      else if (cad.tool === 'leader' && cad.commandStep === 1 && cad.commandData.p1) {
        const p1 = cad.commandData.p1;
        const p2 = cur;
        const landingLen = (cad.settings.dimStyle && cad.settings.dimStyle.leaderLandingLength) || 12;
        const dir = (p2.x >= p1.x) ? 1 : -1;
        const p3 = { x: p2.x + landingLen * dir, y: p2.y };
        const tempLead = createLeader([p1, p2, p3], 'NOTE', {}, cad.activeLayerId);
        ctx.globalAlpha = 0.75;
        renderLeader(ctx, tempLead, false);
      }

      // 11. Stretch Preview: Crossing Box during corner 2, rubberband line during displacement
      else if (cad.tool === 'stretch') {
        if (cad.commandStep === 1 && cad.commandData.c1) {
          const c1 = cad.commandData.c1;
          const s1 = worldToScreen(c1.x, c1.y), s2 = worldToScreen(cur.x, cur.y);
          const x = Math.min(s1.x, s2.x), y = Math.min(s1.y, s2.y);
          const w = Math.abs(s2.x - s1.x), h = Math.abs(s2.y - s1.y);
          ctx.fillStyle = 'rgba(34, 197, 94, 0.18)';
          ctx.fillRect(x, y, w, h);
          ctx.strokeStyle = '#22c55e';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.strokeRect(x, y, w, h);
        } else if (cad.commandStep === 3 && cad.commandData.basePoint) {
          const bp = cad.commandData.basePoint;
          const s1 = worldToScreen(bp.x, bp.y), s2 = worldToScreen(cur.x, cur.y);
          ctx.strokeStyle = '#22c55e';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
        }
      }

      // 12. Align Live Dynamic Preview: Vector lines from source to cursor
      else if (cad.tool === 'align') {
        if (cad.commandStep === 1 && cad.commandData.src1) {
          const s1 = worldToScreen(cad.commandData.src1.x, cad.commandData.src1.y), s2 = worldToScreen(cur.x, cur.y);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
        } else if (cad.commandStep === 3 && cad.commandData.src2) {
          const s1 = worldToScreen(cad.commandData.src2.x, cad.commandData.src2.y), s2 = worldToScreen(cur.x, cur.y);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
        }
      }

      // 13. Hatch Live Region Detection Preview
      else if (cad.tool === 'hatch') {
        const hoverBound = findEnclosingBoundary(cur);
        if (hoverBound && hoverBound.length >= 3) {
          ctx.save();
          ctx.beginPath();
          const p0 = worldToScreen(hoverBound[0].x, hoverBound[0].y);
          ctx.moveTo(p0.x, p0.y);
          for (let i = 1; i < hoverBound.length; i++) {
            const pt = worldToScreen(hoverBound[i].x, hoverBound[i].y);
            ctx.lineTo(pt.x, pt.y);
          }
          ctx.closePath();
          ctx.fillStyle = 'rgba(0, 229, 255, 0.14)';
          ctx.fill();
          ctx.strokeStyle = '#00e5ff';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([5, 3]);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 14. Ellipse Live Preview
      else if (cad.tool === 'ellipse') {
        if (cad.commandStep === 1 && cad.commandData.center) {
          const s1 = worldToScreen(cad.commandData.center.x, cad.commandData.center.y);
          const s2 = worldToScreen(cur.x, cur.y);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
        } else if (cad.commandStep === 2 && cad.commandData.center && cad.commandData.majorEnd) {
          const c = cad.commandData.center, m = cad.commandData.majorEnd;
          const r1 = Math.hypot(m.x - c.x, m.y - c.y);
          const rot = Math.atan2(m.y - c.y, m.x - c.x);
          const r2 = Math.max(0.1, pointToSegmentDistance(cur.x, cur.y, c.x, c.y, m.x, m.y) || Math.hypot(cur.x - c.x, cur.y - c.y) * 0.5);
          const tempEl = createEllipse(c.x, c.y, r1, r2, rot);
          ctx.globalAlpha = 0.65;
          renderEntity(ctx, tempEl, false);
        }
      }

      // 15. Spline Live Preview
      else if (cad.tool === 'spline' && cad.commandData.fitPoints && cad.commandData.fitPoints.length > 0) {
        const pts = [...cad.commandData.fitPoints, cur];
        if (pts.length >= 2) {
          ctx.save();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          const s0 = worldToScreen(pts[0].x, pts[0].y);
          ctx.moveTo(s0.x, s0.y);
          for (let i = 1; i < pts.length; i++) {
            const sp = worldToScreen(pts[i].x, pts[i].y);
            ctx.lineTo(sp.x, sp.y);
          }
          ctx.stroke();
          ctx.restore();
        }
      }

      // 16. Polygon Live Preview
      else if (cad.tool === 'polygon' && cad.commandStep === 1 && cad.commandData.center) {
        const c = cad.commandData.center;
        const r = Math.hypot(cur.x - c.x, cur.y - c.y);
        if (r > 0) {
          const sides = cad.commandData.sides || 5;
          const rot = Math.atan2(cur.y - c.y, cur.x - c.x);
          const poly = createPolygon(c.x, c.y, r, sides, true, rot);
          ctx.globalAlpha = 0.65;
          renderEntity(ctx, poly, false);
        }
      }

      // 17. XLine & Ray Live Preview
      else if ((cad.tool === 'xline' || cad.tool === 'ray') && cad.commandStep >= 1 && cad.commandData.base) {
        const b = cad.commandData.base;
        const dx = cur.x - b.x, dy = cur.y - b.y;
        if (Math.hypot(dx, dy) > 1e-4) {
          const tempEnt = cad.tool === 'xline' ? createXLine(b.x, b.y, dx, dy) : createRay(b.x, b.y, dx, dy);
          ctx.globalAlpha = 0.6;
          renderEntity(ctx, tempEnt, false);
        }
      }

      // 18. Distance Inquiry Live Preview
      else if (cad.tool === 'dist' && cad.commandStep === 1 && cad.commandData.p1) {
        const p1 = cad.commandData.p1;
        const s1 = worldToScreen(p1.x, p1.y), s2 = worldToScreen(cur.x, cur.y);
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
      }

      ctx.restore();
    }

    // Box Selection (Window vs Crossing)
    function renderBoxSelection(ctx) {
      if (!cad.mouse.isBoxSelecting) return;
      const anchor = cad.mouse.selectionStart ? worldToScreen(cad.mouse.selectionStart.x, cad.mouse.selectionStart.y) : {x:cad.mouse.downScreenX,y:cad.mouse.downScreenY};
      const sx1 = anchor.x, sy1 = anchor.y;
      const sx2 = cad.mouse.screenX, sy2 = cad.mouse.screenY;
      const x = Math.min(sx1, sx2), y = Math.min(sy1, sy2);
      const w = Math.abs(sx2 - sx1), h = Math.abs(sy2 - sy1);

      ctx.save();
      const isWindowSelection = sx2 >= sx1;
      if (isWindowSelection) {
        ctx.fillStyle = 'rgba(37, 99, 235, 0.16)';
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 1;
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = 'rgba(34, 197, 94, 0.18)';
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 4]);
      }
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }

    // OSNAP Indicator Glyphs, Object Snap Tracking (OTRACK) & Floating Snap Labels

    function redrawCanvas() {
      const w = cad.canvas.width;
      const h = cad.canvas.height;
      const ctx = cad.ctx;
      if (!ctx) return;

      ctx.clearRect(0, 0, w, h);
      if (cad.theme === 'light') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }
      drawGrid(ctx, w, h);

      // Render all entities (Dashed highlight for selected)
      cad.entities.forEach(ent => {
        const isSel = cad.selectedIds.has(ent.id);
        renderEntity(ctx, ent, isSel);
      });

      // Render Grips
      renderGrips(ctx);

      // Dynamic Tool & Modify Previews
      renderDynamicPreview(ctx);

      renderWorkflowPreview(ctx);

      // Box Selection
      renderBoxSelection(ctx);

      // OSNAP Glyphs
      renderSnapIndicator(ctx);
    }

    let redrawScheduled = false;
    function requestRedraw() {
      if (!redrawScheduled) {
        redrawScheduled = true;
        requestAnimationFrame(() => {
          redrawCanvas();
          redrawScheduled = false;
        });
      }
    }


setRedrawHandler(requestRedraw);

    let lastMiddleClick = 0, middleStart = null;
    function onMouseDown(e) {
      if(e.button===1){
        if(Date.now()-lastMiddleClick<350){e.preventDefault();lastMiddleClick=0;zoomExtents();return;}
        middleStart={x:e.clientX,y:e.clientY};
      }
      if (e.button === 1 || (e.button === 0 && cad.tool === 'pan')) {
        e.preventDefault();
        const panRect = cad.canvas.getBoundingClientRect();
        cad.mouse.isPanning = true;
        cad.mouse.downScreenX = e.clientX - panRect.left;
        cad.mouse.downScreenY = e.clientY - panRect.top;
        document.getElementById('canvasContainer').classList.add('panning');
        return;
      }

      if (e.button === 2) {
        // Right click: acts as Enter to commit/end active command, or Shift+Right Click for OSNAP menu
        e.preventDefault();
        if (cad.mouse.isBoxSelecting) {
          cad.mouse.isBoxSelecting=false;
          cad.mouse.boxSelectionAnchored=false;
          cad.mouse.selectionStart=null;
          requestRedraw();
          return;
        }
        handleRightClickEnter(e);
        return;
      }

      if (e.button !== 0) return;

      const rect = cad.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const wpos = screenToWorld(sx, sy);
      cad.mouse.screenX = sx; cad.mouse.screenY = sy;
      if (cad.mouse.isBoxSelecting && cad.mouse.boxSelectionAnchored) {
        finishBoxSelection(e);
        return;
      }

      if (cad.settings.osnap) {
        cad.activeSnap = calculateSnap(wpos.x, wpos.y);
      } else {
        cad.activeSnap = null;
      }
      const curSnap = cad.activeSnap || cad.activeTrackingSnap;
      const baseForOrtho = (cad.commandData && (cad.commandData.p1 || cad.commandData.basePoint || (cad.commandData.points && cad.commandData.points[cad.commandData.points.length - 1]))) || (cad.hotGrip && cad.hotGripStartPos) || (cad.mouse.isDraggingEntities && cad.mouse.dragStartWorld);
      const cur = curSnap || (cad.settings.ortho && baseForOrtho ? ortho(baseForOrtho.x, baseForOrtho.y) : (cad.settings.snap ? applyGridSnap(wpos) : wpos));

      const isViewWindow=cad.tool==='zoomwindow'||cad.tool==='zoom';
      const firstViewCorner=isViewWindow&&!cad.commandData.p1;
      if (handleWorkflowPoint(isViewWindow?wpos:cur,wpos)) {
        if (firstViewCorner&&cad.tool==='zoomwindow') cad.commandData.windowPress={x:sx,y:sy};
        requestRedraw(); return;
      }

      // 0. Base Point Pick Mode for Block Creation
      if (cad.tool === 'block' && cad.toolPhase === 'PICK_BASE_POINT') {
        finishBlockBasePointPick(cur);
        return;
      }

      // 1. If a Hot Grip is ALREADY ACTIVE, this click PLACES the stretched point! (only in select mode)
      if (cad.hotGrip && cad.tool === 'select') {
        const target = cur;
        applyGripStretch(cad.hotGrip, target, cad.hotGripEntitySnapshot);
        logConsole('** STRETCH ** Point placed.', 'success');
        cad.hotGrip = null;
        cad.hotGripStartPos = null;
        cad.hotGripEntitySnapshot = null;
        cad.gripDragMode = false;
        clearPromptActions();
        requestRedraw();
        return;
      } else if (cad.hotGrip && cad.tool !== 'select') {
        cad.hotGrip = null;
        cad.hotGripStartPos = null;
        cad.hotGripEntitySnapshot = null;
        cad.gripDragMode = false;
      }

      // 2. Check for Clicking on Grips of ALREADY SELECTED entities (only in select mode)
      let gripHit = (cad.selectedIds.size > 0 && cad.tool === 'select') ? findGripAt(sx, sy, false) : null;

      // 3. If no selected grip, check if clicking on the body of an ALREADY SELECTED entity (Direct Drag of Selection Set)
      if (!gripHit && cad.selectedIds.size > 0 && cad.tool === 'select') {
        const clickedSelected = [...cad.entities].reverse().find(ent => cad.selectedIds.has(ent.id) && hitTestEntity(ent, wpos.x, wpos.y));
        if (clickedSelected) {
          if (e.shiftKey) {
            cad.selectedIds.delete(clickedSelected.id);
            updateSelectionUI();
            requestRedraw();
            return;
          }
          // Start dragging all selected entities!
          cad.mouse.isDraggingEntities = true;
          const anchor = findEntityDragAnchor(clickedSelected, wpos.x, wpos.y);
          cad.mouse.dragStartWorld = { x: anchor.x, y: anchor.y };
          cad.mouse.dragStartScreen = { x: sx, y: sy };
          cad.mouse.dragHasMoved = false;
          cad.mouse.dragEntitySnapshots = cad.entities
            .filter(e => cad.selectedIds.has(e.id))
            .map(e => JSON.parse(JSON.stringify(e)));
          return;
        }
      }

      // 4. Check for Clicking on Grips of any visible entity (Instant Grip Grab in select mode)
      if (!gripHit && cad.tool === 'select') {
        gripHit = findGripAt(sx, sy, true);
        if (gripHit) {
          cad.selectedIds.clear();
          cad.selectedIds.add(gripHit.entId);
          updateSelectionUI();
        }
      }

      if (gripHit && cad.tool === 'select') {
        cad.tool = 'select';
        cad.hotGrip = gripHit;
        cad.hotGripStartPos = { x: gripHit.x, y: gripHit.y };
        cad.hotGripMouseDown = { x: sx, y: sy };
        cad.gripDragMode = false;
        const targetEnt = cad.entities.find(e => e.id === gripHit.entId);
        cad.hotGripEntitySnapshot = targetEnt ? JSON.parse(JSON.stringify(targetEnt)) : null;
        recordState('Grip Stretch');
        logConsole(`** STRETCH ** ${gripHit.type.toUpperCase()} point active. Drag, click new position, or type distance:`, 'prompt-text');
        setPromptText('STRETCH Specify new point:', [
          { label: 'Cancel (Esc)', callback: () => cancelGripStretch() }
        ]);
        requestRedraw();
        return;
      }

      // SELECT_OBJECTS Phase in Modify Tools & Block
      if (cad.toolPhase === 'SELECT_OBJECTS') {
        const clicked = [...cad.entities].reverse().find(ent => hitTestEntity(ent, wpos.x, wpos.y));
        if (clicked) {
          if (cad.selectedIds.has(clicked.id)) cad.selectedIds.delete(clicked.id);
          else cad.selectedIds.add(clicked.id);
          logConsole(`Select objects: ${cad.selectedIds.size} found.`, 'prompt-text');
          if (cad.tool === 'block') {
            setPromptText(`BLOCK Select objects (${cad.selectedIds.size} selected):`, [
              { label: 'Finish Selection (Enter)', callback: () => finishBlockObjectSelection() },
              { label: 'Return to Dialog (Esc)', callback: () => restoreCreateBlockModal() }
            ]);
          }
          updateSelectionUI();
          requestRedraw();
          return;
        }
        // Start Box Selection
        cad.mouse.isBoxSelecting = true;
        cad.mouse.boxSelectionAnchored = false;
        cad.mouse.selectionStart = {x:wpos.x,y:wpos.y};
        cad.mouse.downScreenX = sx; cad.mouse.downScreenY = sy;
        cad.mouse.downWorldX = wpos.x; cad.mouse.downWorldY = wpos.y;
        return;
      }

      // 5. Normal Select Tool & Direct Object Grab-and-Drag of unselected entity
      if (cad.tool === 'select') {
        const clicked = [...cad.entities].reverse().find(ent => hitTestEntity(ent, wpos.x, wpos.y));
        if (clicked) {
          if (e.shiftKey) {
            if (cad.selectedIds.has(clicked.id)) cad.selectedIds.delete(clicked.id);
            else cad.selectedIds.add(clicked.id);
          } else {
            cad.selectedIds.clear();
            cad.selectedIds.add(clicked.id);
          }

          // Enable instant Grab-and-Drag of the entity (or selection set)!
          cad.mouse.isDraggingEntities = true;
          const anchor = findEntityDragAnchor(clicked, wpos.x, wpos.y);
          cad.mouse.dragStartWorld = { x: anchor.x, y: anchor.y };
          cad.mouse.dragStartScreen = { x: sx, y: sy };
          cad.mouse.dragHasMoved = false;
          cad.mouse.dragEntitySnapshots = cad.entities
            .filter(e => cad.selectedIds.has(e.id))
            .map(e => JSON.parse(JSON.stringify(e)));

          updateSelectionUI();
          requestRedraw();
          return;
        }
        // Start Box Selection (Window or Crossing)
        cad.mouse.isBoxSelecting = true;
        cad.mouse.boxSelectionAnchored = false;
        cad.mouse.selectionStart = {x:wpos.x,y:wpos.y};
        cad.mouse.downScreenX = sx; cad.mouse.downScreenY = sy;
        cad.mouse.downWorldX = wpos.x; cad.mouse.downWorldY = wpos.y;
        return;
      }

      // Insert Block Placement
      if (cad.tool === 'insert' && cad.commandStep === 1) {
        recordState('Insert Block');
        const ins = createInsert(cad.commandData.blockName, cur.x, cur.y, cad.commandData.scale, cad.commandData.rotation, cad.activeLayerId);
        cad.entities.push(ins);
        cad.selectedIds.clear();
        cad.selectedIds.add(ins.id);
        logConsole(`INSERT: Placed block "${cad.commandData.blockName}" at (${cur.x.toFixed(1)}, ${cur.y.toFixed(1)}).`, 'success');
        cancelCurrentTool();
        return;
      }

      // Insert Regular Geometry Placement
      if (cad.tool === 'insert_regular' && cad.commandStep === 1) {
        recordState('Insert Regular Geometry');
        const ents = cad.commandData.entities || [];
        const rad = ((cad.commandData.rotation || 0) * Math.PI) / 180;
        const cos = Math.cos(rad), sin = Math.sin(rad);
        const sc = cad.commandData.scale || 1;
        cad.selectedIds.clear();

        ents.forEach(sub => {
          function tf(lx, ly) {
            const sx = lx * sc, sy = ly * sc;
            return {
              x: cur.x + (sx * cos - sy * sin),
              y: cur.y + (sx * sin + sy * cos)
            };
          }
          let placed = null;
          if (sub.type === 'line') {
            const p1 = tf(sub.x1, sub.y1), p2 = tf(sub.x2, sub.y2);
            placed = createLine(p1.x, p1.y, p2.x, p2.y, sub.layer || cad.activeLayerId);
            placed.lineType = sub.lineType;
          } else if (sub.type === 'rectangle') {
            const p1 = tf(sub.x, sub.y);
            placed = createRectangle(p1.x, p1.y, sub.width * sc, sub.height * sc, sub.layer || cad.activeLayerId);
          } else if (sub.type === 'circle') {
            const c = tf(sub.cx, sub.cy);
            placed = createCircle(c.x, c.y, sub.r * sc, sub.layer || cad.activeLayerId);
          } else if (sub.type === 'arc') {
            const c = tf(sub.cx, sub.cy);
            placed = createArc(c.x, c.y, sub.r * sc, sub.startAngle, sub.endAngle, sub.ccw, sub.layer || cad.activeLayerId);
          } else if (sub.type === 'polyline') {
            const pts = sub.points.map(p => tf(p.x, p.y));
            placed = createPolyline(pts, sub.layer || cad.activeLayerId);
            placed.closed = sub.closed;
          } else if (sub.type === 'text') {
            const p = tf(sub.x, sub.y);
            placed = createText(p.x, p.y, sub.text, sub.height * sc, (sub.rotation || 0) + (cad.commandData.rotation || 0), sub.layer || cad.activeLayerId);
          }
          if (placed) {
            cad.entities.push(placed);
            cad.selectedIds.add(placed.id);
          }
        });

        logConsole(`STEEL: Placed ${ents.length} vector objects at (${cur.x.toFixed(1)}, ${cur.y.toFixed(1)}).`, 'success');
        cancelCurrentTool();
        return;
      }

      // Line Tool
      if (cad.tool === 'line') {
        if (cad.commandStep === 0) {
          cad.commandData.p1 = cur;
          cad.commandStep = 1;
          logConsole(`LINE: From (${cur.x.toFixed(2)}, ${cur.y.toFixed(2)}). Specify next point:`, 'prompt-text');
        } else {
          const target = cur;
          recordState('Line');
          const line = createLine(cad.commandData.p1.x, cad.commandData.p1.y, target.x, target.y);
          cad.entities.push(line);
          cad.lastPoint = target;
          logConsole('LINE: Created. Ready to select.', 'success');
          cancelCurrentTool();
        }
        requestRedraw();
        return;
      }

      // Polyline Tool
      if (cad.tool === 'polyline') {
        if (cad.commandStep === 0) {
          cad.commandData.points = [cur];
          cad.commandStep = 1;
          logConsole(`PLINE: Start point (${cur.x.toFixed(2)}, ${cur.y.toFixed(2)}). Specify next point:`, 'prompt-text');
        } else {
          const pts = cad.commandData.points;
          const target = cur;
          // If clicked directly back on start point when 3+ vertices exist, close and finish polyline!
          if (pts && pts.length >= 3 && Math.hypot(target.x - pts[0].x, target.y - pts[0].y) < 1e-2) {
            finishPolyline(true);
            return;
          }
          pts.push(target);
          cad.commandStep = pts.length;
          logConsole('PLINE: Specify next point (Enter/Space/Right-click to finish, C to close):', 'prompt-text');
        }
        requestRedraw();
        return;
      }

      // Rectangle Tool
      if (cad.tool === 'rectangle') {
        if (cad.commandStep === 0) {
          cad.commandData.p1 = cur;
          cad.commandStep = 1;
          logConsole('RECTANGLE: Specify opposite corner:', 'prompt-text');
        } else {
          recordState('Rectangle');
          const p1 = cad.commandData.p1;
          const rect = createRectangle(
            Math.min(p1.x, cur.x), Math.min(p1.y, cur.y),
            Math.abs(cur.x - p1.x), Math.abs(cur.y - p1.y)
          );
          cad.entities.push(rect);
          cancelCurrentTool();
          logConsole('RECTANGLE: Created.', 'success');
        }
        requestRedraw();
        return;
      }

      // Circle Tool
      if (cad.tool === 'circle') {
        if (cad.commandStep === 0) {
          cad.commandData.center = cur;
          cad.commandStep = 1;
          logConsole('CIRCLE: Specify radius:', 'prompt-text');
        } else {
          const c = cad.commandData.center;
          const r = dist(c.x, c.y, cur.x, cur.y);
          if (r > 0) {
            recordState('Circle');
            cad.entities.push(createCircle(c.x, c.y, r));
            cancelCurrentTool();
            logConsole(`CIRCLE: Created (R: ${r.toFixed(2)}).`, 'success');
          }
        }
        requestRedraw();
        return;
      }

      // 3-Point Arc Tool
      if (cad.tool === 'arc') {
        if (cad.commandStep === 0) {
          cad.commandData.p1 = cur;
          cad.commandStep = 1;
          logConsole('ARC: Specify second / midpoint:', 'prompt-text');
        } else if (cad.commandStep === 1) {
          cad.commandData.p2 = cur;
          cad.commandStep = 2;
          logConsole('ARC: Specify endpoint:', 'prompt-text');
        } else if (cad.commandStep === 2) {
          const solved = solve3PointArc(cad.commandData.p1, cad.commandData.p2, cur);
          if (solved) {
            recordState('Arc');
            cad.entities.push(createArc(solved.cx, solved.cy, solved.r, solved.startAngle, solved.endAngle, solved.ccw));
            cancelCurrentTool();
            logConsole('ARC: Created.', 'success');
          }
        }
        requestRedraw();
        return;
      }

      // Mirror Tool Execution
      if (cad.tool === 'mirror') {
        if (cad.commandStep === 0) {
          cad.commandData.p1 = cur;
          cad.commandStep = 1;
          logConsole('MIRROR: Specify second point of mirror line:', 'prompt-text');
          setPromptText('MIRROR Second point:', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
        } else if (cad.commandStep === 1) {
          cad.commandData.p2 = cur;
          cad.commandStep = 2;
          logConsole('MIRROR: Erase source objects? [Yes/No] <N>:', 'prompt-text');
          setPromptText('Erase source objects?', [
            { label: 'No (Keep / Copy)', callback: () => commitMirrorWithChoice(false) },
            { label: 'Yes (Erase / Move)', callback: () => commitMirrorWithChoice(true) }
          ]);
        }
        requestRedraw();
        return;
      }

      // Modify Tools: Move, Copy, Rotate, Scale
      if (cad.tool === 'move' || cad.tool === 'copy' || cad.tool === 'rotate' || cad.tool === 'scale') {
        const d = cad.commandData;
        if (cad.commandStep === 0) {
          d.basePoint = cur;
          cad.commandStep = 1;
          logConsole(`${cad.tool.toUpperCase()}: Base point set. Specify target destination point:`, 'prompt-text');
        } else {
          const target = cur;
          let op = null;
          if (cad.tool === 'move' || cad.tool === 'copy') {
            op = { kind: 'translate', fn: makeTransform('translate', d.basePoint, { x: target.x - d.basePoint.x, y: target.y - d.basePoint.y }), opts: {} };
          } else if (cad.tool === 'rotate') {
            const a = Math.atan2(cur.y - d.basePoint.y, cur.x - d.basePoint.x);
            op = { kind: 'rotate', fn: makeTransform('rotate', d.basePoint, a), opts: { angle: a } };
          } else if (cad.tool === 'scale') {
            const d1 = dist(d.basePoint.x, d.basePoint.y, d.refPoint ? d.refPoint.x : d.basePoint.x + 20, d.refPoint ? d.refPoint.y : d.basePoint.y);
            const d2 = dist(d.basePoint.x, d.basePoint.y, cur.x, cur.y);
            const f = d1 > 0 ? (d2 / d1) : 1;
            op = { kind: 'scale', fn: makeTransform('scale', d.basePoint, f), opts: { factor: f } };
          }
          if (op) executeModifyCommit(op);
        }
        requestRedraw();
        return;
      }

      // Radial Dimension Tool (DRA)
      if (cad.tool === 'dimrad') {
        const hit = [...cad.entities].reverse().find(e => (e.type === 'circle' || e.type === 'arc') && hitTestEntity(e, cur.x, cur.y));
        if (hit) {
          const ang = Math.atan2(cur.y - hit.cy, cur.x - hit.cx);
          recordState('Radial Dimension');
          cad.entities.push(createRadialDimension(hit.cx, hit.cy, hit.r, ang, hit.id));
          logConsole(`DRA: Radial dimension added (R: ${hit.r.toFixed(2)}).`, 'success');
          cancelCurrentTool();
        }
        return;
      }

      // Diameter Dimension Tool (DDI)
      if (cad.tool === 'dimdia') {
        const hit = [...cad.entities].reverse().find(e => (e.type === 'circle' || e.type === 'arc') && hitTestEntity(e, cur.x, cur.y));
        if (hit) {
          const ang = Math.atan2(cur.y - hit.cy, cur.x - hit.cx);
          recordState('Diameter Dimension');
          cad.entities.push(createDiameterDimension(hit.cx, hit.cy, hit.r, ang, hit.id));
          logConsole(`DDI: Diameter dimension added (\u00D8: ${(hit.r * 2).toFixed(2)}).`, 'success');
          cancelCurrentTool();
        }
        return;
      }

      // Hatch Tool (Additive BHATCH Pick Internal Point + Multi-Region Support)
      if (cad.tool === 'hatch') {
        const boundary = findEnclosingBoundary(cur);
        if (boundary && boundary.length >= 3) {
          const pattern = (document.getElementById('hatchPatternSelect') as HTMLSelectElement)?.value || 'ANSI31';
          const scale = parseFloat((document.getElementById('hatchScaleInput') as HTMLInputElement)?.value) || 8;
          const angle = parseFloat((document.getElementById('hatchAngleInput') as HTMLInputElement)?.value) || 45;

          const appendId = cad.commandData.appendToHatchId || (cad.commandData.combineRegions && cad.stagedHatchIds?.length ? cad.stagedHatchIds[0] : null);
          const existingHatch = appendId ? cad.entities.find(ent => ent.id === appendId && ent.type === 'hatch') : null;

          if (existingHatch) {
            recordState('Add Hatch Region');
            addHatchRegion(existingHatch, boundary);
            const loopCount = getHatchPolygons(existingHatch).length;
            logConsole(`HATCH: Added region (${boundary.length} vertices, Area: ${polygonArea(boundary).toFixed(1)}) to Hatch (${loopCount} regions total). Click more regions or press Enter/Esc to finish.`, 'success');
            setPromptText(`HATCH: ${loopCount} region(s) in Hatch. Click more regions or finish:`, [
              { label: 'Finish Hatch (Enter)', callback: () => finishHatchSession() },
              { label: 'Cancel (Esc)', callback: () => cancelHatchSession() }
            ]);
            updateSelectionUI(false);
          } else {
            const newHatch = createHatch(null, pattern, scale, angle, cad.activeLayerId, boundary);
            cad.entities.push(newHatch);
            if (!cad.stagedHatchIds) cad.stagedHatchIds = [];
            cad.stagedHatchIds.push(newHatch.id);

            logConsole(`HATCH: Recognized enclosed area (${boundary.length} vertices, Area: ${polygonArea(boundary).toFixed(1)}). Added to session (${cad.stagedHatchIds.length} hatched). Click next area or press Enter/Space/Right-click to finish.`, 'success');
            setPromptText(`HATCH: ${cad.stagedHatchIds.length} area(s) hatched. Click next point or finish:`, [
              { label: 'Merge Regions into 1 Hatch', callback: () => {
                  if (cad.stagedHatchIds && cad.stagedHatchIds.length > 1) {
                    const primary = cad.entities.find(ent => ent.id === cad.stagedHatchIds[0]);
                    if (primary) {
                      for (let i = 1; i < cad.stagedHatchIds.length; i++) {
                        const other = cad.entities.find(ent => ent.id === cad.stagedHatchIds[i]);
                        if (other) {
                          getHatchPolygons(other).forEach(p => addHatchRegion(primary, p));
                        }
                      }
                      const removeIds = new Set(cad.stagedHatchIds.slice(1));
                      cad.entities = cad.entities.filter(ent => !removeIds.has(ent.id));
                      cad.stagedHatchIds = [primary.id];
                      cad.commandData.appendToHatchId = primary.id;
                      logConsole(`HATCH: Merged all regions into a single multi-region Hatch (${getHatchPolygons(primary).length} loops).`, 'success');
                      requestRedraw();
                    }
                  } else {
                    cad.commandData.combineRegions = true;
                    logConsole('HATCH: Combine Regions mode enabled — subsequent clicks will add loops to the current Hatch.', 'info');
                  }
                }
              },
              { label: 'Finish Hatch (Enter)', callback: () => finishHatchSession() },
              { label: 'Cancel (Esc)', callback: () => cancelHatchSession() }
            ]);
          }
        } else {
          logConsole('HATCH: No closed boundary detected at cursor point. Click inside a closed shape or line network.', 'warning');
        }
        requestRedraw();
        return;
      }

      // Linear Dimension Tool (DLI) & Aligned Dimension Tool (DIM / DAL)
      if (cad.tool === 'dimension' || cad.tool === 'dimlin') {
        const isLinearTool = cad.tool === 'dimlin';
        const toolLabel = isLinearTool ? 'DLI' : 'DIM';

        if (cad.commandStep === 0) {
          if (!isLinearTool) {
            // Check if user clicked an arc/circle for smart auto-dimension
            const hit = [...cad.entities].reverse().find(e => (e.type === 'circle' || e.type === 'arc') && hitTestEntity(e, cur.x, cur.y));
            if (hit) {
              const ang = Math.atan2(cur.y - hit.cy, cur.x - hit.cx);
              recordState('Diameter Dimension');
              cad.entities.push(createDiameterDimension(hit.cx, hit.cy, hit.r, ang, hit.id));
              cancelCurrentTool();
              return;
            }
          }
          cad.commandData.p1 = cur;
          cad.commandStep = 1;
          logConsole(`${toolLabel}: Specify second extension line origin:`, 'prompt-text');
        } else if (cad.commandStep === 1) {
          cad.commandData.p2 = cur;
          cad.commandStep = 2;
          logConsole(`${toolLabel}: Position dimension line offset:`, 'prompt-text');
        } else if (cad.commandStep === 2) {
          const p1 = cad.commandData.p1, p2 = cad.commandData.p2;
          const isLinear = isLinearTool || cad.settings.ortho;
          let dimType = isLinear ? 'linear' : 'aligned';
          let linearOrientation = 'horizontal';
          let dimX = null, dimY = null, offsetDist = 15;

          if (isLinear) {
            const midY = (p1.y + p2.y) / 2, midX = (p1.x + p2.x) / 2;
            if (Math.abs(cur.y - midY) >= Math.abs(cur.x - midX)) {
              linearOrientation = 'horizontal';
              dimY = cur.y;
              offsetDist = cur.y - midY;
            } else {
              linearOrientation = 'vertical';
              dimX = cur.x;
              offsetDist = cur.x - midX;
            }
          } else {
            offsetDist = pointToSegmentDistance(cur.x, cur.y, p1.x, p1.y, p2.x, p2.y);
            const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy);
            if (len > 0) {
              const nx = -dy / len, ny = dx / len;
              const sgn = (cur.x - p1.x) * nx + (cur.y - p1.y) * ny;
              if (sgn < 0) offsetDist = -offsetDist;
            }
          }

          recordState(isLinear ? 'Linear Dimension' : 'Aligned Dimension');
          const newDim = createDimension(p1.x, p1.y, p2.x, p2.y, offsetDist, 'layer_dims', dimType, linearOrientation, dimX, dimY);
          cad.entities.push(newDim);
          cancelCurrentTool();
          logConsole(`${toolLabel}: Created (${dimType} ${linearOrientation || ''}).`, 'success');
        }
        requestRedraw();
        return;
      }

      // Annotation Leader Tool (LEADER / MLEADER / LD)
      if (cad.tool === 'leader') {
        if (cad.commandStep === 0) {
          cad.commandData.p1 = cur;
          cad.commandStep = 1;
          logConsole(`LEADER: Arrowhead set at (${cur.x.toFixed(1)}, ${cur.y.toFixed(1)}). Specify shoulder point:`, 'prompt-text');
          setPromptText('LEADER Specify shoulder point:', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
        } else if (cad.commandStep === 1) {
          const p1 = cad.commandData.p1;
          const p2 = cur;
          const ds = cad.settings.dimStyle || {};
          const landingLen = ds.leaderLandingLength || 12;
          const dir = (p2.x >= p1.x) ? 1 : -1;
          const p3 = { x: p2.x + landingLen * dir, y: p2.y };
          
          const val = prompt('Enter multileader annotation text:', 'NOTE: SPECIFIED DETAIL');
          if (val !== null) {
            recordState('Leader');
            const leadEnt = createLeader([p1, p2, p3], val || 'NOTE', {}, 'layer_annotations');
            cad.entities.push(leadEnt);
            cad.selectedIds.clear();
            cad.selectedIds.add(leadEnt.id);
            logConsole(`LEADER: Created multileader "${leadEnt.text}".`, 'success');
            updateSelectionUI();
          }
          cancelCurrentTool();
        }
        requestRedraw();
        return;
      }

      // Text Tool
      if (cad.tool === 'text') {
        const val = prompt('Enter annotation text:', 'NOTE: SPECIFIED MATERIAL');
        if (val) {
          recordState('Text');
          cad.entities.push(createText(cur.x, cur.y, val, cad.settings.textHeight || 12, 0, cad.activeLayerId));
          logConsole(`TEXT: "${val}" placed at (${cur.x.toFixed(1)}, ${cur.y.toFixed(1)}).`, 'success');
        }
        cancelCurrentTool();
        return;
      }

      // Trim Tool (TR / TRIM)
      if (cad.tool === 'trim') {
        if (cad.commandStep === 0) {
          const hit = [...cad.entities].reverse().find(ent => (hitTestEntity(ent, cur.x, cur.y) || hitTestEntity(ent, wpos.x, wpos.y)) && isEntityEditable(ent));
          if (hit) {
            if (!cad.commandData.cutters) cad.commandData.cutters = [];
            if (!cad.commandData.cutters.some(c => c.id === hit.id)) {
              cad.commandData.cutters.push(hit);
              cad.selectedIds.add(hit.id);
              updateSelectionUI();
              logConsole(`TRIM: Cutting edge added (${hit.type}). Select more or press Enter to begin trimming:`, 'prompt-text');
            }
          }
        } else if (cad.commandStep === 1) {
          const hit = [...cad.entities].reverse().find(ent => (hitTestEntity(ent, cur.x, cur.y) || hitTestEntity(ent, wpos.x, wpos.y)) && isEntityEditable(ent));
          if (hit) {
            const cutters = (cad.commandData.cutters && cad.commandData.cutters.length > 0) ? cad.commandData.cutters : cad.entities.filter(ent => isEntityEditable(ent));
            if (e.shiftKey) {
              const ok = extendEntity(hit, cutters, cur);
              if (ok) {
                recordState('Extend');
                logConsole(`EXTEND (Shift-Trim): Extended ${hit.type}.`, 'success');
              } else {
                logConsole('EXTEND (Shift-Trim): No intersecting boundary found in projection.', 'warning');
              }
            } else {
              const res = trimEntity(hit, cutters, cur);
              if (res) {
                recordState('Trim');
                if (res.removedId) {
                  cad.entities = cad.entities.filter(ent => ent.id !== res.removedId);
                }
                if (res.added && res.added.length > 0) {
                  cad.entities.push(...res.added);
                }
                logConsole(`TRIM: Trimmed ${hit.type}.`, 'success');
              } else {
                logConsole('TRIM: Object does not intersect cutting edge(s).', 'warning');
              }
            }
          }
        }
        requestRedraw();
        return;
      }

      // Extend Tool (EX / EXTEND)
      if (cad.tool === 'extend') {
        if (cad.commandStep === 0) {
          const hit = [...cad.entities].reverse().find(ent => (hitTestEntity(ent, cur.x, cur.y) || hitTestEntity(ent, wpos.x, wpos.y)) && isEntityEditable(ent));
          if (hit) {
            if (!cad.commandData.boundaries) cad.commandData.boundaries = [];
            if (!cad.commandData.boundaries.some(b => b.id === hit.id)) {
              cad.commandData.boundaries.push(hit);
              cad.selectedIds.add(hit.id);
              updateSelectionUI();
              logConsole(`EXTEND: Boundary edge added (${hit.type}). Select more or press Enter to begin extending:`, 'prompt-text');
            }
          }
        } else if (cad.commandStep === 1) {
          const hit = [...cad.entities].reverse().find(ent => (hitTestEntity(ent, cur.x, cur.y) || hitTestEntity(ent, wpos.x, wpos.y)) && isEntityEditable(ent));
          if (hit) {
            const boundaries = (cad.commandData.boundaries && cad.commandData.boundaries.length > 0) ? cad.commandData.boundaries : cad.entities.filter(ent => isEntityEditable(ent));
            if (e.shiftKey) {
              const res = trimEntity(hit, boundaries, cur);
              if (res) {
                recordState('Trim');
                if (res.removedId) {
                  cad.entities = cad.entities.filter(ent => ent.id !== res.removedId);
                }
                if (res.added && res.added.length > 0) {
                  cad.entities.push(...res.added);
                }
                logConsole(`TRIM (Shift-Extend): Trimmed ${hit.type}.`, 'success');
              } else {
                logConsole('TRIM (Shift-Extend): Object does not intersect cutting edge(s).', 'warning');
              }
            } else {
              const ok = extendEntity(hit, boundaries, cur);
              if (ok) {
                recordState('Extend');
                logConsole(`EXTEND: Extended ${hit.type}.`, 'success');
              } else {
                logConsole('EXTEND: No intersecting boundary found in projection.', 'warning');
              }
            }
          }
        }
        requestRedraw();
        return;
      }

      // FILLET commits only validated replacement geometry, after the undo snapshot.
      if(cad.tool==='fillet'){
        const hit=[...cad.entities].reverse().find(ent=>hitTestEntity(ent,wpos.x,wpos.y)&&isEntityEditable(ent));
        if(hit){
          const r=cad.settings.filletRadius??0;
          if(cad.commandData.wholePolyline){
            const replacement=filletWholePath(hit,r);
            if(replacement){recordState('Fillet Polyline');cad.entities=cad.entities.map(e=>e.id===hit.id?replacement:e);logConsole('FILLET: Rounded all corners.','success');}
            else logConsole('FILLET: No change. Radius must fit every corner and adjoining edge.','warning');
            cancelCurrentTool();
          }else if(cad.commandStep===0){
            cad.commandData.e1=hit;cad.commandData.p1=wpos;cad.commandStep=1;
            setPromptText('FILLET: Select the other edge. For a square/polyline, pick an adjacent side.',[{label:'Cancel (Esc)',callback:()=>cancelCurrentTool()}]);
          }else{
            const first=JSON.parse(JSON.stringify(cad.commandData.e1)),second=hit.id===first.id?first:JSON.parse(JSON.stringify(hit));
            const res=filletEntities(first,cad.commandData.p1,second,wpos,r);
            if(res){recordState('Fillet');const changed=new Map(res.modified.map(e=>[e.id,e]));cad.entities=cad.entities.map(e=>changed.get(e.id)||e);cad.entities.push(...(res.added||[]));logConsole(`FILLET: Radius ${r}; original edge directions preserved.`,'success');}
            else logConsole('FILLET: No change. Pick adjacent straight edges, use an open-path endpoint, and choose a radius that fits both edges.','warning');
            cancelCurrentTool();
          }
        }requestRedraw();return;
      }

      // Chamfer Tool (CHA / CHAMFER)
      if (cad.tool === 'chamfer') {
        const hit = [...cad.entities].reverse().find(ent => (hitTestEntity(ent, cur.x, cur.y) || hitTestEntity(ent, wpos.x, wpos.y)) && isEntityEditable(ent));
        if (hit) {
          if (cad.commandStep === 0) {
            cad.commandData.e1 = hit;
            cad.commandData.p1 = cur;
            cad.commandStep = 1;
            logConsole(`CHAMFER: First entity selected (${hit.type}). Select second entity:`, 'prompt-text');
            setPromptText('CHAMFER Select second entity:', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
          } else if (cad.commandStep === 1) {
            const d1 = (cad.settings.chamferDist1 !== undefined) ? cad.settings.chamferDist1 : 10;
            const d2 = (cad.settings.chamferDist2 !== undefined) ? cad.settings.chamferDist2 : 10;
            const res = chamferEntities(cad.commandData.e1, cad.commandData.p1, hit, cur, d1, d2);
            if (res) {
              recordState('Chamfer');
              if (res.added && res.added.length > 0) {
                cad.entities.push(...res.added);
              }
              logConsole(`CHAMFER: Chamfered corner with distances ${d1}, ${d2}.`, 'success');
              cancelCurrentTool();
            } else {
              logConsole('CHAMFER: Entities could not be chamfered (must be non-parallel lines).', 'error');
              cancelCurrentTool();
            }
          }
        }
        requestRedraw();
        return;
      }

      // Stretch Tool (S / STRETCH)
      if (cad.tool === 'stretch') {
        if (cad.commandStep === 0) {
          cad.commandData.c1 = cur;
          cad.commandStep = 1;
          logConsole('STRETCH: Specify opposite corner of crossing window:', 'prompt-text');
          setPromptText('STRETCH Opposite corner (Crossing):', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
        } else if (cad.commandStep === 1) {
          cad.commandData.c2 = cur;
          cad.commandData.box = {
            minX: Math.min(cad.commandData.c1.x, cur.x),
            minY: Math.min(cad.commandData.c1.y, cur.y),
            maxX: Math.max(cad.commandData.c1.x, cur.x),
            maxY: Math.max(cad.commandData.c1.y, cur.y)
          };
          cad.commandStep = 2;
          logConsole('STRETCH: Crossing window specified. Specify base point:', 'prompt-text');
          setPromptText('STRETCH Base point:', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
        } else if (cad.commandStep === 2) {
          cad.commandData.basePoint = cur;
          cad.commandStep = 3;
          logConsole('STRETCH: Base point set. Specify second point or displacement:', 'prompt-text');
          setPromptText('STRETCH Second point:', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
        } else if (cad.commandStep === 3) {
          const bp = cad.commandData.basePoint;
          const dx = cur.x - bp.x, dy = cur.y - bp.y;
          const b = cad.commandData.box || {
            minX: Math.min(cad.commandData.c1.x, cad.commandData.c2.x),
            minY: Math.min(cad.commandData.c1.y, cad.commandData.c2.y),
            maxX: Math.max(cad.commandData.c1.x, cad.commandData.c2.x),
            maxY: Math.max(cad.commandData.c1.y, cad.commandData.c2.y)
          };
          recordState('Stretch');
          stretchEntities(cad.entities, b.minX, b.minY, b.maxX, b.maxY, dx, dy);
          logConsole(`STRETCH: Displaced enclosed vertices by (${dx.toFixed(2)}, ${dy.toFixed(2)}).`, 'success');
          cancelCurrentTool();
        }
        requestRedraw();
        return;
      }

      // Break Tool (BR / BREAK)
      if (cad.tool === 'break') {
        if (cad.commandStep === 0) {
          const hit = [...cad.entities].reverse().find(ent => (hitTestEntity(ent, cur.x, cur.y) || hitTestEntity(ent, wpos.x, wpos.y)) && isEntityEditable(ent));
          if (hit) {
            cad.commandData.target = hit;
            cad.commandData.entity = hit;
            cad.commandData.p1 = cur;
            cad.commandStep = 1;
            logConsole(`BREAK: Selected ${hit.type}. Specify second break point or type @ for break at point:`, 'prompt-text');
            setPromptText('BREAK Second point (or @ for break at point):', [
              {
                label: 'Break at Point (@)',
                callback: () => {
                  const res = breakEntity(cad.commandData.target, cad.commandData.p1, cad.commandData.p1);
                  if (res) {
                    recordState('Break');
                    if (res.added) cad.entities.push(...res.added);
                    logConsole('BREAK: Entity broken at point.', 'success');
                  }
                  cancelCurrentTool();
                  requestRedraw();
                }
              },
              { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
            ]);
          }
        } else if (cad.commandStep === 1) {
          const ent = cad.commandData.target || cad.commandData.entity;
          const p1 = cad.commandData.p1;
          const p2 = cur;
          const res = breakEntity(ent, p1, p2);
          if (res) {
            recordState('Break');
            if (res.removedId) {
              cad.entities = cad.entities.filter(e => e.id !== res.removedId);
            }
            if (res.added && res.added.length > 0) {
              cad.entities.push(...res.added);
            }
            logConsole('BREAK: Object broken between points.', 'success');
          }
          cancelCurrentTool();
        }
        requestRedraw();
        return;
      }

      // Lengthen Tool (LEN / LENGTHEN)
      if (cad.tool === 'lengthen') {
        const hit = [...cad.entities].reverse().find(ent => (hitTestEntity(ent, cur.x, cur.y) || hitTestEntity(ent, wpos.x, wpos.y)) && isEntityEditable(ent) && ent.type === 'line');
        if (hit) {
          const mode = (cad.commandData && cad.commandData.mode) || 'delta';
          const val = (cad.commandData && cad.commandData.val !== undefined) ? cad.commandData.val : 10;
          recordState('Lengthen');
          const ok = lengthenEntity(hit, cur, mode, val);
          if (ok) {
            logConsole(`LENGTHEN: Changed line length (mode: ${mode}, val: ${val}). Select next line or press Enter/Esc to finish:`, 'success');
          } else {
            logConsole('LENGTHEN: Could not lengthen line with given parameters.', 'error');
          }
        }
        requestRedraw();
        return;
      }

      // Match Properties Tool (MA / MATCHPROP)
      if (cad.tool === 'matchprop') {
        const hit = [...cad.entities].reverse().find(ent => (hitTestEntity(ent, cur.x, cur.y) || hitTestEntity(ent, wpos.x, wpos.y)) && isEntityEditable(ent));
        if (hit) {
          if (cad.commandStep === 0) {
            cad.commandData.source = hit;
            cad.commandStep = 1;
            logConsole(`MATCHPROP: Source object selected (${hit.type}). Select destination object(s) [Enter/Esc to finish]:`, 'prompt-text');
            setPromptText('MATCHPROP Select destination object:', [
              { label: 'Finish (Enter)', callback: () => cancelCurrentTool() },
              { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
            ]);
          } else if (cad.commandStep === 1) {
            recordState('Match Properties');
            matchProperties(cad.commandData.source, [hit]);
            logConsole(`MATCHPROP: Applied properties to ${hit.type}.`, 'success');
          }
        }
        requestRedraw();
        return;
      }

      // Align Tool (AL / ALIGN)
      if (cad.tool === 'align') {
        if (cad.commandStep === 0) {
          cad.commandData.src1 = cur;
          cad.commandStep = 1;
          logConsole('ALIGN: 1st source point set. Specify 1st destination point:', 'prompt-text');
          setPromptText('ALIGN 1st destination point:', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
        } else if (cad.commandStep === 1) {
          cad.commandData.dst1 = cur;
          cad.commandStep = 2;
          logConsole('ALIGN: 1st destination point set. Specify 2nd source point:', 'prompt-text');
          setPromptText('ALIGN 2nd source point:', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
        } else if (cad.commandStep === 2) {
          cad.commandData.src2 = cur;
          cad.commandStep = 3;
          logConsole('ALIGN: 2nd source point set. Specify 2nd destination point:', 'prompt-text');
          setPromptText('ALIGN 2nd destination point:', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
        } else if (cad.commandStep === 3) {
          cad.commandData.dst2 = cur;
          cad.commandStep = 4;
          logConsole('ALIGN: Scale objects based on alignment points? [Yes/No] <N>:', 'prompt-text');
          setPromptText('ALIGN Scale objects?', [
            { label: 'No (Keep Scale)', callback: () => executeAlign(false) },
            { label: 'Yes (Scale)', callback: () => executeAlign(true) }
          ]);
        }
        requestRedraw();
        return;
      }

      // Polar Array Tool (AR / ARRAY)
      if (cad.tool === 'array') {
        if (cad.commandData && cad.commandData.arrayType === 'polar' && cad.commandStep === 1) {
          cad.commandData.center = cur;
          cad.commandStep = 2;
          logConsole('ARRAY: Center point set. Enter number of items <6>:', 'prompt-text');
          setPromptText('ARRAY Number of items <6>:', [
            {
              label: 'Default (6 items, 360°)',
              callback: () => {
                cad.commandData.count = 6;
                cad.commandData.fillAngle = 360;
                executeArrayPolar(true);
              }
            },
            { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
          ]);
        }
        requestRedraw();
        return;
      }

      // Ellipse Tool (EL / ELLIPSE)
      if (cad.tool === 'ellipse') {
        if (cad.commandStep === 0) {
          cad.commandData.center = cur;
          cad.commandStep = 1;
          logConsole('ELLIPSE: Center point set. Specify endpoint of major axis:', 'prompt-text');
        } else if (cad.commandStep === 1) {
          cad.commandData.majorEnd = cur;
          cad.commandStep = 2;
          logConsole('ELLIPSE: Major axis endpoint set. Specify distance to minor axis:', 'prompt-text');
        } else if (cad.commandStep === 2) {
          const c = cad.commandData.center;
          const m = cad.commandData.majorEnd;
          const r1 = Math.hypot(m.x - c.x, m.y - c.y);
          const rot = Math.atan2(m.y - c.y, m.x - c.x);
          const r2 = Math.max(0.1, pointToSegmentDistance(cur.x, cur.y, c.x, c.y, m.x, m.y) || Math.hypot(cur.x - c.x, cur.y - c.y) * 0.5);
          recordState('Ellipse');
          const ent = createEllipse(c.x, c.y, r1, r2, rot, 0, Math.PI * 2, cad.activeLayerId);
          cad.entities.push(ent);
          cad.selectedIds.clear();
          cad.selectedIds.add(ent.id);
          logConsole(`ELLIPSE: Created ellipse (rx: ${r1.toFixed(2)}, ry: ${r2.toFixed(2)}).`, 'success');
          cancelCurrentTool();
        }
        requestRedraw();
        return;
      }

      // Spline Tool (SPL / SPLINE)
      if (cad.tool === 'spline') {
        if (cad.commandStep === 0) {
          cad.commandData.fitPoints = [cur];
          cad.commandStep = 1;
          logConsole(`SPLINE: Start fit point (${cur.x.toFixed(2)}, ${cur.y.toFixed(2)}). Specify next fit point:`, 'prompt-text');
        } else {
          const pts = cad.commandData.fitPoints;
          if (pts && pts.length >= 3 && Math.hypot(cur.x - pts[0].x, cur.y - pts[0].y) < 2) {
            finishSpline(true);
            return;
          }
          pts.push(cur);
          cad.commandStep = pts.length;
          logConsole(`SPLINE: Added fit point ${pts.length}. Click next point, press Enter/Right-click to finish, or click start to close:`, 'prompt-text');
        }
        requestRedraw();
        return;
      }

      // Regular Polygon Tool (POL / POLYGON)
      if (cad.tool === 'polygon') {
        if (cad.commandStep === 0) {
          cad.commandData.sides = cad.commandData.sides || 5;
          cad.commandData.center = cur;
          cad.commandStep = 1;
          logConsole(`POLYGON: Center point set (${cur.x.toFixed(2)}, ${cur.y.toFixed(2)}). Specify radius point:`, 'prompt-text');
        } else if (cad.commandStep === 1) {
          const c = cad.commandData.center;
          const r = Math.hypot(cur.x - c.x, cur.y - c.y);
          if (r > 0) {
            const sides = cad.commandData.sides || 5;
            const rot = Math.atan2(cur.y - c.y, cur.x - c.x);
            recordState('Polygon');
            const poly = createPolygon(c.x, c.y, r, sides, true, rot, cad.activeLayerId);
            cad.entities.push(poly);
            cad.selectedIds.clear();
            cad.selectedIds.add(poly.id);
            logConsole(`POLYGON: Created ${sides}-sided polygon (Radius: ${r.toFixed(2)}).`, 'success');
            cancelCurrentTool();
          }
        }
        requestRedraw();
        return;
      }

      // Construction Line (XL / XLINE)
      if (cad.tool === 'xline') {
        if (cad.commandStep === 0) {
          cad.commandData.base = cur;
          cad.commandStep = 1;
          logConsole('XLINE: Base point set. Specify through-point (Enter/Esc to finish):', 'prompt-text');
        } else {
          const b = cad.commandData.base;
          const dx = cur.x - b.x, dy = cur.y - b.y;
          if (Math.hypot(dx, dy) > 1e-4) {
            recordState('XLine');
            const xl = createXLine(b.x, b.y, dx, dy, cad.activeLayerId);
            cad.entities.push(xl);
            logConsole('XLINE: Created.', 'success');
            cancelCurrentTool();
          }
        }
        requestRedraw();
        return;
      }

      // Ray (RAY)
      if (cad.tool === 'ray') {
        if (cad.commandStep === 0) {
          cad.commandData.base = cur;
          cad.commandStep = 1;
          logConsole('RAY: Start point set. Specify through-point (Enter/Esc to finish):', 'prompt-text');
        } else {
          const b = cad.commandData.base;
          const dx = cur.x - b.x, dy = cur.y - b.y;
          if (Math.hypot(dx, dy) > 1e-4) {
            recordState('Ray');
            const r = createRay(b.x, b.y, dx, dy, cad.activeLayerId);
            cad.entities.push(r);
            logConsole('RAY: Created.', 'success');
            cancelCurrentTool();
          }
        }
        requestRedraw();
        return;
      }

      // Point (PO / POINT)
      if (cad.tool === 'point') {
        recordState('Point');
        const pt = createPoint(cur.x, cur.y, cad.activeLayerId);
        cad.entities.push(pt);
        logConsole(`POINT: Point placed at (${cur.x.toFixed(2)}, ${cur.y.toFixed(2)}).`, 'success');
        cancelCurrentTool();
        requestRedraw();
        return;
      }

      // Angular Dimension (DAN / DIMANGULAR)
      if (cad.tool === 'dimangular') {
        if (cad.commandStep === 0) {
          cad.commandData.pCenter = cur;
          cad.commandStep = 1;
          logConsole('DIMANGULAR: Vertex set. Specify first angle endpoint:', 'prompt-text');
        } else if (cad.commandStep === 1) {
          cad.commandData.p1 = cur;
          cad.commandStep = 2;
          logConsole('DIMANGULAR: First ray point set. Specify second angle endpoint:', 'prompt-text');
        } else if (cad.commandStep === 2) {
          cad.commandData.p2 = cur;
          cad.commandStep = 3;
          logConsole('DIMANGULAR: Specify dimension arc line location:', 'prompt-text');
        } else if (cad.commandStep === 3) {
          const { pCenter, p1, p2 } = cad.commandData;
          const arcR = Math.hypot(cur.x - pCenter.x, cur.y - pCenter.y) || 20;
          const startAngle = Math.atan2(p1.y - pCenter.y, p1.x - pCenter.x);
          const endAngle = Math.atan2(p2.y - pCenter.y, p2.x - pCenter.x);
          recordState('Angular Dimension');
          const dan = createAngularDimension(pCenter.x, pCenter.y, arcR, startAngle, endAngle, 'layer_dims');
          cad.entities.push(dan);
          cad.selectedIds.clear();
          cad.selectedIds.add(dan.id);
          logConsole('DIMANGULAR: Created angular dimension.', 'success');
          cancelCurrentTool();
        }
        requestRedraw();
        return;
      }

      // Ordinate Dimension (DOR / DIMORDINATE)
      if (cad.tool === 'dimordinate') {
        if (cad.commandStep === 0) {
          cad.commandData.p1 = cur;
          cad.commandStep = 1;
          logConsole('DIMORDINATE: Feature point set. Specify leader endpoint:', 'prompt-text');
        } else if (cad.commandStep === 1) {
          const p1 = cad.commandData.p1;
          const dx = Math.abs(cur.x - p1.x), dy = Math.abs(cur.y - p1.y);
          const axis = dx >= dy ? 'x' : 'y';
          recordState('Ordinate Dimension');
          const dor = createOrdinateDimension(p1.x, p1.y, cur.x, cur.y, axis, 'layer_dims');
          cad.entities.push(dor);
          cad.selectedIds.clear();
          cad.selectedIds.add(dor.id);
          logConsole(`DIMORDINATE: Created ${axis.toUpperCase()}-datum ordinate dimension.`, 'success');
          cancelCurrentTool();
        }
        requestRedraw();
        return;
      }

      // Arc Length Dimension (DAR / DIMARC)
      if (cad.tool === 'dimarc') {
        if (cad.commandStep === 0) {
          const hit = [...cad.entities].reverse().find(e => e.type === 'arc' && hitTestEntity(e, cur.x, cur.y));
          if (hit && hit.type === 'arc') {
            cad.commandData.arc = hit;
            cad.commandStep = 1;
            logConsole('DIMARC: Arc selected. Specify arc length dimension line location:', 'prompt-text');
          } else {
            logConsole('DIMARC: Select a circular arc segment.', 'warning');
          }
        } else if (cad.commandStep === 1) {
          const a = cad.commandData.arc;
          const arcR = Math.hypot(cur.x - a.cx, cur.y - a.cy) || (a.r + 15);
          const offsetR = Math.abs(arcR - a.r) || 15;
          recordState('Arc Length Dimension');
          const dar = createArcLengthDimension(a.cx, a.cy, a.r, a.startAngle, a.endAngle, a.ccw ?? true, offsetR, 'layer_dims');
          cad.entities.push(dar);
          cad.selectedIds.clear();
          cad.selectedIds.add(dar.id);
          logConsole('DIMARC: Created arc length dimension.', 'success');
          cancelCurrentTool();
        }
        requestRedraw();
        return;
      }

      // Distance Inquiry (DI / DIST)
      if (cad.tool === 'dist') {
        if (cad.commandStep === 0) {
          cad.commandData.p1 = cur;
          cad.commandStep = 1;
          logConsole(`DIST: First point (${cur.x.toFixed(4)}, ${cur.y.toFixed(4)}). Specify second point:`, 'prompt-text');
        } else if (cad.commandStep === 1) {
          const p1 = cad.commandData.p1;
          const p2 = cur;
          const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          const dx = p2.x - p1.x, dy = p2.y - p1.y;
          let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
          if (deg < 0) deg += 360;
          logConsole(`DIST: Distance = ${d.toFixed(4)} ${cad.settings.units}, Angle = ${deg.toFixed(2)}°, Delta X = ${dx.toFixed(4)}, Delta Y = ${dy.toFixed(4)}`, 'success');
          cancelCurrentTool();
        }
        requestRedraw();
        return;
      }

      // Point ID Inquiry (ID)
      if (cad.tool === 'id') {
        logConsole(`ID: X = ${cur.x.toFixed(4)} ${cad.settings.units}, Y = ${cur.y.toFixed(4)} ${cad.settings.units}, Z = 0.0000`, 'success');
        cancelCurrentTool();
        requestRedraw();
        return;
      }

      // Area Inquiry (AA / AREA)
      if (cad.tool === 'area') {
        const clicked = [...cad.entities].reverse().find(e => hitTestEntity(e, cur.x, cur.y));
        if (clicked && cad.commandStep === 0) {
          if (clicked.type === 'circle') {
            const a = Math.PI * clicked.r * clicked.r;
            const p = 2 * Math.PI * clicked.r;
            logConsole(`AREA (Object): Area = ${a.toFixed(4)} sq. ${cad.settings.units}, Circumference = ${p.toFixed(4)} ${cad.settings.units}`, 'success');
            cancelCurrentTool();
            return;
          } else if (clicked.type === 'rectangle') {
            const a = clicked.width * clicked.height;
            const p = 2 * (clicked.width + clicked.height);
            logConsole(`AREA (Object): Area = ${a.toFixed(4)} sq. ${cad.settings.units}, Perimeter = ${p.toFixed(4)} ${cad.settings.units}`, 'success');
            cancelCurrentTool();
            return;
          } else if (clicked.type === 'polyline' && clicked.closed && clicked.points) {
            const a = pathMetrics(clicked).area;
            const p = pathMetrics(clicked).length;
            logConsole(`AREA (Object): Area = ${a.toFixed(4)} sq. ${cad.settings.units}, Perimeter = ${p.toFixed(4)} ${cad.settings.units}`, 'success');
            cancelCurrentTool();
            return;
          }
        }
        if (!cad.commandData.points) cad.commandData.points = [];
        cad.commandData.points.push(cur);
        cad.commandStep = cad.commandData.points.length;
        if (cad.commandData.points.length >= 3) {
          const a = polygonArea(cad.commandData.points);
          const p = polygonPerimeter(cad.commandData.points);
          logConsole(`AREA: ${cad.commandData.points.length} points. Current Area = ${a.toFixed(4)}, Perimeter = ${p.toFixed(4)} (Enter to finish):`, 'prompt-text');
        } else {
          logConsole(`AREA: Point ${cad.commandData.points.length} specified. Specify next point (Enter to finish):`, 'prompt-text');
        }
        requestRedraw();
        return;
      }

      // Divide Curve (DIV / DIVIDE)
      if (cad.tool === 'divide') {
        const hit = [...cad.entities].reverse().find(e => hitTestEntity(e, cur.x, cur.y));
        if (hit) {
          const nStr = prompt('Enter number of segments <4>:', '4');
          const n = parseInt(nStr || '4', 10);
          if (n > 1) {
            const pts = divideEntity(hit, n);
            if (pts.length > 0) {
              recordState('Divide');
              cad.entities.push(...pts);
              logConsole(`DIVIDE: Placed ${pts.length} point markers along ${hit.type}.`, 'success');
            }
          }
          cancelCurrentTool();
        }
        requestRedraw();
        return;
      }

      // Measure Curve (ME / MEASURE)
      if (cad.tool === 'measure') {
        const hit = [...cad.entities].reverse().find(e => hitTestEntity(e, cur.x, cur.y));
        if (hit) {
          const lenStr = prompt('Enter segment length <20>:', '20');
          const l = parseFloat(lenStr || '20');
          if (l > 0) {
            const pts = measureEntity(hit, l);
            if (pts.length > 0) {
              recordState('Measure');
              cad.entities.push(...pts);
              logConsole(`MEASURE: Placed ${pts.length} point markers along ${hit.type} at ${l} intervals.`, 'success');
            }
          }
          cancelCurrentTool();
        }
        requestRedraw();
        return;
      }
    }

    function onMouseMove(e) {
      const rect = cad.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      cad.mouse.screenX = sx;
      cad.mouse.screenY = sy;
      const wpos = screenToWorld(sx, sy);
      cad.mouse.worldX = wpos.x;
      cad.mouse.worldY = wpos.y;
      cad.activeSnap = calculateSnap(wpos.x, wpos.y);
      if (cad.settings.otrack) {
        updateObjectSnapTracking(wpos.x, wpos.y);
      } else {
        cad.activeTrackingSnap = null;
      }
      if (cad.settings.polar && !cad.activeSnap && !cad.activeTrackingSnap) {
        const polarResult = applyPolarTracking(wpos.x, wpos.y);
        if (polarResult.snapped) {
          cad.activeTrackingSnap = {
            x: polarResult.x,
            y: polarResult.y,
            type: 'polar',
            angle: polarResult.angleDeg,
            dist: polarResult.dist
          } as any;
        }
      }
      const curSnap = cad.activeSnap || cad.activeTrackingSnap;

      // Handle Viewport Pan
      if (cad.mouse.isPanning) {
        const dx = (sx - cad.mouse.downScreenX) / cad.viewport.zoom;
        const dy = (sy - cad.mouse.downScreenY) / cad.viewport.zoom;
        cad.viewport.x -= dx;
        cad.viewport.y += dy;
        cad.mouse.downScreenX = sx;
        cad.mouse.downScreenY = sy;
        requestRedraw();
        return;
      }

      // Handle Hot Grip Stretch (only in select mode)
      if (cad.hotGrip && cad.tool === 'select') {
        if (e.buttons === 1 && cad.hotGripMouseDown) {
          if (Math.hypot(sx - cad.hotGripMouseDown.x, sy - cad.hotGripMouseDown.y) > 4) {
            cad.gripDragMode = true;
          }
        }
        const cur = curSnap || (cad.settings.ortho ? ortho(cad.hotGripStartPos.x, cad.hotGripStartPos.y) : (cad.settings.snap ? applyGridSnap(wpos) : wpos));
        applyGripStretch(cad.hotGrip, cur, cad.hotGripEntitySnapshot);
        requestRedraw();
        return;
      } else if (cad.hotGrip && cad.tool !== 'select') {
        cad.hotGrip = null;
      }

      // Handle Direct Entity Grab and Drag (only in select mode)
      if (cad.mouse.isDraggingEntities && cad.tool === 'select' && e.buttons === 1) {
        if (Math.hypot(sx - cad.mouse.dragStartScreen.x, sy - cad.mouse.dragStartScreen.y) > 4) {
          cad.mouse.dragHasMoved = true;
          cad.canvas.style.cursor = 'grabbing';
        }
        if (cad.mouse.dragHasMoved && cad.mouse.dragEntitySnapshots) {
          const target = curSnap || (cad.settings.ortho ? ortho(cad.mouse.dragStartWorld.x, cad.mouse.dragStartWorld.y) : (cad.settings.snap ? applyGridSnap(wpos) : wpos));
          const dx = target.x - cad.mouse.dragStartWorld.x;
          const dy = target.y - cad.mouse.dragStartWorld.y;

          cad.mouse.dragEntitySnapshots.forEach(snap => {
            const ent = cad.entities.find(e => e.id === snap.id);
            if (!ent) return;
            Object.assign(ent, JSON.parse(JSON.stringify(snap)));
            translateEntity(ent, dx, dy);
          });
          requestRedraw();
          return;
        }
      } else if (cad.mouse.isDraggingEntities && cad.tool !== 'select') {
        cad.mouse.isDraggingEntities = false;
        cad.mouse.dragEntitySnapshots = null;
      }

      // Cursor styling for Base Point Picking or Grips Hover
      if (cad.toolPhase === 'PICK_BASE_POINT') {
        cad.canvas.style.cursor = 'crosshair';
      } else if (cad.tool === 'select' && cad.selectedIds.size > 0 && !cad.mouse.isPanning && !cad.mouse.isBoxSelecting) {
        const gHover = findGripAt(sx, sy, false);
        if (gHover !== cad.hoveredGrip) {
          cad.hoveredGrip = gHover;
          cad.canvas.style.cursor = gHover ? 'pointer' : '';
          requestRedraw();
        }
      } else if (cad.hoveredGrip) {
        cad.hoveredGrip = null;
        cad.canvas.style.cursor = '';
        requestRedraw();
      }

      // Coordinate HUD Display
      const coordEl = document.getElementById('coordDisplay');
      const tooltipEl = document.getElementById('coordTooltip');

      if (cad.settings.ortho && (cad.tool === 'line' || cad.tool === 'polyline' || cad.tool === 'mirror' || cad.tool === 'move' || cad.tool === 'copy') && cad.commandStep >= 1) {
        const last = cad.commandData.p1 || (cad.commandData.points ? cad.commandData.points[cad.commandData.points.length - 1] : cad.commandData.basePoint);
        if (last) {
          const o = ortho(last.x, last.y);
          const txt = `Ortho Length: ${o.dist.toFixed(2)} ${cad.settings.units} (Angle: ${o.angle}\u00B0)`;
          if (coordEl) coordEl.textContent = txt;
          if (tooltipEl) {
            tooltipEl.style.display = 'block';
            tooltipEl.style.left = `${sx + 15}px`;
            tooltipEl.style.top = `${sy + 15}px`;
            tooltipEl.textContent = txt;
          }
        }
      } else {
        const txt = `X: ${wpos.x.toFixed(2)}, Y: ${wpos.y.toFixed(2)} ${cad.settings.units}`;
        if (coordEl) coordEl.textContent = txt;
        if (tooltipEl) {
          tooltipEl.style.display = 'block';
          tooltipEl.style.left = `${sx + 15}px`;
          tooltipEl.style.top = `${sy + 15}px`;
          tooltipEl.textContent = txt;
        }
      }

      const dynHud = document.getElementById('dynamicInputHud');
      if (dynHud && dynHud.style.display !== 'none') {
        dynHud.style.left = `${sx + 16}px`;
        dynHud.style.top = `${sy + 18}px`;
      }

      requestRedraw();
    }

    function onMouseUp(e) {
      if (e.button===0&&cad.tool==='zoomwindow'&&cad.commandData.windowPress) {
        const start=cad.commandData.windowPress;delete cad.commandData.windowPress;
        const rect=cad.canvas.getBoundingClientRect(),sx=e.clientX-rect.left,sy=e.clientY-rect.top;
        if (Math.hypot(sx-start.x,sy-start.y)>=4) {
          const p=screenToWorld(sx,sy);handleWorkflowPoint(p,p);requestRedraw();return;
        }
      }
      if(e.button===1&&middleStart){lastMiddleClick=Math.hypot(e.clientX-middleStart.x,e.clientY-middleStart.y)<4?Date.now():0;middleStart=null;}
      if (cad.mouse.isPanning) {
        cad.mouse.isPanning = false;
        document.getElementById('canvasContainer').classList.remove('panning');
      }

      if (cad.hotGrip && cad.tool === 'select') {
        if (cad.gripDragMode) {
          logConsole('** STRETCH ** Point placed.', 'success');
          cad.hotGrip = null;
          cad.hotGripStartPos = null;
          cad.hotGripEntitySnapshot = null;
          cad.gripDragMode = false;
          clearPromptActions();
          requestRedraw();
        } else {
          // User clicked grip once: retain in click-to-stretch mode!
        }
        return;
      } else if (cad.hotGrip && cad.tool !== 'select') {
        cad.hotGrip = null;
        cad.hotGripStartPos = null;
        cad.hotGripEntitySnapshot = null;
        cad.gripDragMode = false;
      }

      // Finish Direct Entity Grab-and-Drag
      if (cad.mouse.isDraggingEntities) {
        if (cad.mouse.dragHasMoved) {
          recordState('Drag Move');
          logConsole(`Moved ${cad.selectedIds.size} object(s).`, 'success');
        }
        cad.mouse.isDraggingEntities = false;
        cad.mouse.dragEntitySnapshots = null;
        cad.canvas.style.cursor = '';
        updateSelectionUI();
        requestRedraw();
        return;
      }

      if (e.button !== 0) return;
      if (cad.mouse.isBoxSelecting) {
        if (cad.mouse.boxSelectionAnchored) return; // The second canvas press completes a two-click box.
        const rect = cad.canvas.getBoundingClientRect();
        cad.mouse.screenX = e.clientX - rect.left;
        cad.mouse.screenY = e.clientY - rect.top;
        const anchor = cad.mouse.selectionStart ? worldToScreen(cad.mouse.selectionStart.x,cad.mouse.selectionStart.y) : {x:cad.mouse.downScreenX,y:cad.mouse.downScreenY};
        if (Math.hypot(cad.mouse.screenX-anchor.x,cad.mouse.screenY-anchor.y)<4) {
          cad.mouse.boxSelectionAnchored = true;
          logConsole('Selection: Specify opposite corner (click again); Esc cancels.', 'prompt-text');
          requestRedraw();
          return;
        }
        finishBoxSelection(e);
      }
    }


    // One completion path for both press-drag-release and click-move-click boxes.
    function finishBoxSelection(e) {
      const anchor = cad.mouse.selectionStart ? worldToScreen(cad.mouse.selectionStart.x,cad.mouse.selectionStart.y) : {x:cad.mouse.downScreenX,y:cad.mouse.downScreenY};
      const sx1=anchor.x, sy1=anchor.y, sx2=cad.mouse.screenX, sy2=cad.mouse.screenY;
      cad.mouse.isBoxSelecting=false;
      cad.mouse.boxSelectionAnchored=false;
      cad.mouse.selectionStart=null;
      const w1 = screenToWorld(Math.min(sx1, sx2), Math.min(sy1, sy2));
      const w2 = screenToWorld(Math.max(sx1, sx2), Math.max(sy1, sy2));

      const minX = Math.min(w1.x, w2.x), maxX = Math.max(w1.x, w2.x);
      const minY = Math.min(w1.y, w2.y), maxY = Math.max(w1.y, w2.y);

      const isWindowSelection = sx2 >= sx1; // Left-to-Right is Window, Right-to-Left is Crossing

      let newlySelected = 0;
      cad.entities.forEach(ent => {
        const l = getLayer(ent.layer);
        if (!l.visible || l.frozen || l.locked) return;

        let matches = false;
        if (isWindowSelection) {
          // Completely Enclosed (Window Selection: Left to Right)
          if (ent.type === 'hatch') {
            const poly = getHatchPolygon(ent);
            if (poly && poly.length >= 3) {
              matches = poly.every(p => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY);
            } else {
              const b = getEntityBounds(ent);
              matches = b && b.xMin >= minX && b.xMax <= maxX && b.yMin >= minY && b.yMax <= maxY;
            }
          } else {
            const b = getEntityBounds(ent);
            matches = b && b.xMin >= minX && b.xMax <= maxX && b.yMin >= minY && b.yMax <= maxY;
          }
        } else {
          // Crossing Selection (Left Drag: Right to Left): ANY point of object in box or touching box!
          matches = entityCrossesBox(ent, minX, minY, maxX, maxY);
        }

        if (matches) {
          if (e.shiftKey) {
            cad.selectedIds.delete(ent.id);
          } else {
            cad.selectedIds.add(ent.id);
          }
          newlySelected++;
        }
      });

      if (cad.toolPhase === 'SELECT_OBJECTS') {
        logConsole(`Select objects: ${cad.selectedIds.size} total found.`, 'prompt-text');
        if (cad.tool === 'block') {
          setPromptText(`BLOCK Select objects (${cad.selectedIds.size} selected):`, [
            { label: 'Finish Selection (Enter)', callback: () => finishBlockObjectSelection() },
            { label: 'Return to Dialog (Esc)', callback: () => restoreCreateBlockModal() }
          ]);
        }
      } else {
        logConsole(`Selection: ${cad.selectedIds.size} object(s) selected (Esc to clear).`);
      }
      updateSelectionUI();
      requestRedraw();
    }


    function init() {
      cad.canvas = document.getElementById('cadCanvas');
      cad.ctx = cad.canvas.getContext('2d');

      window.addEventListener('resize', resizeCanvas);
      resizeCanvas();

      // Mouse Listeners
      cad.canvas.addEventListener('mousedown', onMouseDown);
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
      cad.canvas.addEventListener('contextmenu', e => e.preventDefault());

      cad.canvas.addEventListener('wheel', e => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : 0.85;
        const rect = cad.canvas.getBoundingClientRect();
        const mouseX = e.clientX - rect.left, mouseY = e.clientY - rect.top;
        const wBefore = screenToWorld(mouseX, mouseY);
        cad.viewport.zoom = Math.max(1e-8, Math.min(1e8, cad.viewport.zoom * factor));
        const wAfter = screenToWorld(mouseX, mouseY);
        cad.viewport.x += (wBefore.x - wAfter.x);
        cad.viewport.y += (wBefore.y - wAfter.y);
        const zEl = document.getElementById('zoomDisplay');
        if (zEl) zEl.textContent = `Zoom: ${Math.round(cad.viewport.zoom * 100)}%`;
        requestRedraw();
      }, { passive: false });

      // --- AutoCAD Global Everywhere Command Entry Listener ---
      window.addEventListener('keydown', e => {
        // 1. If an open modal is visible, handle Escape or isolate typing to modal
        if (isModalOpen()) {
          if (e.key === 'Escape') {
            closeAllModals();
            e.preventDefault();
          }
          return;
        }

        const cmdInput = document.getElementById('cmdInput');

        // 1.5 If an input, textarea or select (other than cmdInput) has focus, allow normal editing
        if (document.activeElement && document.activeElement !== cmdInput &&
            (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA' || document.activeElement.tagName === 'SELECT')) {
          if (e.key === 'Escape') {
            document.activeElement.blur();
            e.preventDefault();
          }
          return;
        }

        // 2. Escape: universal cancel, drop hot grips, clear selection, clear command line
        if (e.key === 'Escape') {
          e.preventDefault();
          if (cad.hotGrip) {
            cancelGripStretch();
            return;
          }
          if (cmdInput) {
            cmdInput.value = '';
            cmdInput.blur();
          }
          updateDynamicInputHud();
          if (cad.tool === 'block' && (cad.blockSubMode === 'SELECT_OBJECTS' || cad.blockSubMode === 'PICK_BASE_POINT')) {
            restoreCreateBlockModal();
            return;
          }
          cad.selectedIds.clear();
          cad.trackedPoints = [];
          cad.activeTrackingSnap = null;
          cancelCurrentTool();
          updateSelectionUI();
          requestRedraw();
          logConsole('*Cancel*', 'dim');
          return;
        }

        // 3. Hotkeys with modifiers (Ctrl+Z, Ctrl+Y, Ctrl+P, Ctrl+1, Ctrl+0)
        if (e.ctrlKey || e.metaKey) {
          const k = e.key.toLowerCase();
          if (k === 'z') { e.preventDefault(); undo(); return; }
          if (k === 'y') { e.preventDefault(); redo(); return; }
          if (k === 'p') { e.preventDefault(); openExportPNGModal(); return; }
          if (k === '1') { e.preventDefault(); toggleRightSidebar(); return; }
          if (k === '0') { e.preventDefault(); toggleCleanScreen(); return; }
          return;
        }

        // 4. Function Keys (F3, F7, F8, F9, F11)
        if (e.key === 'F3') {
          e.preventDefault();
          cad.settings.osnap = !cad.settings.osnap;
          document.getElementById('btnToggleOsnap')?.classList.toggle('active', cad.settings.osnap);
          logConsole(`OSNAP: ${cad.settings.osnap ? 'ON' : 'OFF'}`);
          requestRedraw();
          return;
        }
        if (e.key === 'F11') {
          e.preventDefault();
          cad.settings.otrack = !cad.settings.otrack;
          document.getElementById('btnToggleOtrack')?.classList.toggle('active', cad.settings.otrack);
          logConsole(`AUTOSNAP TRACKING (OTRACK): ${cad.settings.otrack ? 'ON' : 'OFF'}`);
          if (!cad.settings.otrack) {
            cad.trackedPoints = [];
            cad.activeTrackingSnap = null;
          }
          requestRedraw();
          return;
        }
        if (e.key === 'F8') {
          e.preventDefault();
          cad.settings.ortho = !cad.settings.ortho;
          document.getElementById('btnToggleOrtho')?.classList.toggle('active', cad.settings.ortho);
          logConsole(`ORTHO: ${cad.settings.ortho ? 'ON (Direct Distance Entry enabled)' : 'OFF'}`);
          requestRedraw();
          return;
        }
        if (e.key === 'F7') {
          e.preventDefault();
          cad.settings.grid = !cad.settings.grid;
          document.getElementById('btnToggleGrid')?.classList.toggle('active', cad.settings.grid);
          requestRedraw();
          return;
        }
        if (e.key === 'F9') {
          e.preventDefault();
          cad.settings.snap = !cad.settings.snap;
          document.getElementById('btnToggleSnap')?.classList.toggle('active', cad.settings.snap);
          return;
        }
        if (e.key === 'F10') {
          e.preventDefault();
          cad.settings.polar = !cad.settings.polar;
          document.getElementById('btnTogglePolar')?.classList.toggle('active', cad.settings.polar);
          logConsole(`POLAR TRACKING (F10): ${cad.settings.polar ? 'ON' : 'OFF'} (Angle: ${cad.settings.polarAngle || 45}°)`);
          requestRedraw();
          return;
        }

        // 5. Enter or Spacebar (AutoCAD Space = Enter)
        if (e.key === 'Enter' || e.key === ' ') {
          const val = cmdInput ? cmdInput.value.trim() : '';
          if (val.length > 0) {
            e.preventDefault();
            cmdInput.value = '';
            if (document.activeElement === cmdInput) cmdInput.blur();
            updateDynamicInputHud();
            executeCommand(val);
            return;
          } else {
            // Nothing typed in command line
            if (cad.hotGrip && cad.tool === 'select') {
              e.preventDefault();
              const curSnap = cad.activeSnap || cad.activeTrackingSnap;
              const baseForOrtho = cad.hotGripStartPos;
              const wpos = { x: cad.mouse.worldX, y: cad.mouse.worldY };
              const cur = curSnap || (cad.settings.ortho && baseForOrtho ? ortho(baseForOrtho.x, baseForOrtho.y) : (cad.settings.snap ? applyGridSnap(wpos) : wpos));
              applyGripStretch(cad.hotGrip, cur, cad.hotGripEntitySnapshot);
              cad.hotGrip = null;
              cad.hotGripStartPos = null;
              cad.hotGripEntitySnapshot = null;
              cad.gripDragMode = false;
              clearPromptActions();
              requestRedraw();
              return;
            } else if (cad.toolPhase === 'SELECT_OBJECTS') {
              e.preventDefault();
              confirmObjectSelection();
              return;
            } else if (cad.tool === 'line' && cad.commandStep > 0) {
              e.preventDefault();
              logConsole('LINE: Command finished.', 'success');
              cancelCurrentTool();
              return;
            } else if (cad.tool === 'polyline') {
              e.preventDefault();
              if (cad.commandData.points && cad.commandData.points.length >= 2) {
                finishPolyline(false);
              } else {
                cancelCurrentTool();
              }
              return;
            } else if (cad.tool === 'hatch') {
              e.preventDefault();
              finishHatchSession();
              return;
            } else if (e.key === 'Enter' && cad.lastExecutedCommand) {
              e.preventDefault();
              executeCommand(cad.lastExecutedCommand);
              return;
            }
          }
        }

        // 6. Delete / Backspace
        if (e.key === 'Backspace') {
          if (cmdInput && cmdInput.value.length > 0) {
            if (document.activeElement !== cmdInput) {
              e.preventDefault();
              cmdInput.value = cmdInput.value.slice(0, -1);
              updateDynamicInputHud();
            }
            return;
          }
        }

        if (e.key === 'Delete') {
          if (cad.selectedIds.size > 0 && (!cmdInput || cmdInput.value === '')) {
            e.preventDefault();
            recordState('Delete');
            cad.entities = cad.entities.filter(ent => !cad.selectedIds.has(ent.id));
            logConsole(`ERASE: Deleted ${cad.selectedIds.size} object(s).`, 'success');
            cad.selectedIds.clear();
            updateSelectionUI();
            requestRedraw();
            return;
          }
        }

        // 7. Universal Typing: Route any printable key directly to command line everywhere!
        if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
          if (document.activeElement && document.activeElement !== cmdInput &&
              (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA' || document.activeElement.tagName === 'SELECT')) {
            return;
          }

          if (cmdInput) {
            if (document.activeElement !== cmdInput) {
              e.preventDefault();
              cmdInput.value += e.key;
            }
            updateDynamicInputHud();
          }
        }
      });

      // Command Line Direct Input Listeners
      const cmdInput = document.getElementById('cmdInput');
      if (cmdInput) {
        cmdInput.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
            const val = cmdInput.value.trim();
            if (val.length > 0) {
              e.preventDefault();
              cmdInput.value = '';
              cmdInput.blur();
              updateDynamicInputHud();
              executeCommand(val);
            }
          } else if (e.key === 'Escape') {
            e.stopPropagation();
            e.preventDefault();
            if (cad.hotGrip) {
              cancelGripStretch();
              return;
            }
            cmdInput.value = '';
            cmdInput.blur();
            updateDynamicInputHud();
            cancelCurrentTool();
            cad.selectedIds.clear();
            updateSelectionUI();
            requestRedraw();
          }
        });

        cmdInput.addEventListener('input', () => {
          updateDynamicInputHud();
        });
      }

      // Toolbar Buttons
      document.querySelectorAll('.tool-btn').forEach(btn => {
        btn.onclick = () => {
          const t = btn.dataset.tool;
          if (t === 'block') openCreateBlockModal();
          else if (t === 'insert') openInsertBlockModal();
          else if (t === 'steel') openSteelLibraryModal();
          else setTool(t);
        };
      });

      // Header Buttons
      document.getElementById('btnNewDoc').onclick = () => {
        if (confirm('Start new drawing? All unsaved work will be cleared.')) {
          recordState('New Drawing');
          cad.entities = [];
          cad.selectedIds.clear();
          requestRedraw();
        }
      };

      document.getElementById('activeLinetypeSelect').onchange = (e) => {
        cad.activeLineType = e.target.value;
        logConsole(`Active Linetype set to: ${cad.activeLineType}`, 'info');
      };

      const activeLtScaleEl = document.getElementById('activeLtScaleInput');
      if (activeLtScaleEl) {
        activeLtScaleEl.onchange = (e) => {
          const val = parseFloat(e.target.value);
          if (!isNaN(val) && val > 0) {
            cad.activeLineTypeScale = val;
            cad.settings.ltscale = val;
            logConsole(`Active Linetype Scale set to: ${val}`, 'info');
            requestRedraw();
          }
        };
      }

      document.getElementById('btnHeaderSteel').onclick = openSteelLibraryModal;
      document.getElementById('btnHeaderUnits').onclick = openUnitsModal;
      const btnDimStyle = document.getElementById('btnHeaderDimStyle');
      if (btnDimStyle) btnDimStyle.onclick = openDimStyleModal;
      const statusUnitsBtn = document.getElementById('btnStatusUnits');
      if (statusUnitsBtn) statusUnitsBtn.onclick = openUnitsModal;

      document.getElementById('btnHeaderInsertBlock').onclick = openInsertBlockModal;
      document.getElementById('btnHeaderHatch').onclick = () => setTool('hatch');
      document.getElementById('btnApplyHatch').onclick = applyHatchToSelection;
      const btnFinishHatch = document.getElementById('btnFinishHatchSession');
      if (btnFinishHatch) btnFinishHatch.onclick = finishHatchSession;
      document.getElementById('btnCloseHatchBar').onclick = hideHatchOptionsBar;

      document.getElementById('btnUndo').onclick = undo;
      document.getElementById('btnRedo').onclick = redo;
      document.getElementById('btnExportDXF').onclick = exportDXF;
      document.getElementById('btnExportSVG').onclick = exportSVG;

      // Import Drawing Button & File Picker
      document.getElementById('btnHeaderImport').onclick = () => {
        document.getElementById('modalImport').style.display = 'flex';
      };
      document.getElementById('fileInput').onchange = (e) => {
        if (e.target.files && e.target.files[0]) {
          handleFileImport(e.target.files[0]);
          e.target.value = '';
        }
      };

      // Theme Toggle Button
      document.getElementById('btnToggleTheme').onclick = toggleTheme;

      // Print-Ready PNG Exporter Modal
      document.getElementById('btnExportPNG').onclick = openExportPNGModal;
      document.getElementById('btnClosePNGModal').onclick = closeExportPNGModal;
      document.getElementById('btnCancelPNG').onclick = closeExportPNGModal;
      document.getElementById('btnConfirmPNGDownload').onclick = executePNGDownload;

      // Clean White Paper Plot / Print
      document.getElementById('btnPrint').onclick = () => {
        const wasDark = cad.theme === 'dark';
        if (wasDark) {
          cad.theme = 'light';
          document.body.classList.add('light-theme');
          redrawCanvas();
        }
        setTimeout(() => {
          window.print();
          if (wasDark) {
            cad.theme = 'dark';
            document.body.classList.remove('light-theme');
            redrawCanvas();
          }
        }, 150);
      };

      document.getElementById('btnSaveJSON').onclick = () => {
        const data = JSON.stringify({ entities: cad.entities, layers: cad.layers, blocks: cad.blocks, settings: cad.settings }, null, 2);
        const blob = new Blob([data], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `cad_project_${cad.settings.units}.json`;
        a.click();
        (window as any).cadAutosave?.explicitSave();
        logConsole('Saved CAD project JSON.', 'success');
      };

      document.getElementById('sampleDrawings').onchange = (e) => loadSample(e.target.value);

      // View Controls
      document.getElementById('btnZoomFit').onclick = () => executeCommand('ZE');
      document.getElementById('btnZoomWindow').onclick = () => executeCommand('ZW');
      document.getElementById('btnZoomPrevious').onclick = () => executeCommand('ZP');
      document.getElementById('btnZoomIn').onclick = () => { cad.viewport.zoom *= 1.25; requestRedraw(); };
      document.getElementById('btnZoomOut').onclick = () => { cad.viewport.zoom *= 0.8; requestRedraw(); };
      document.getElementById('btnResetView').onclick = () => { cad.viewport.x = 0; cad.viewport.y = 0; cad.viewport.zoom = 1; requestRedraw(); };

      // Status Bar Toggles
      document.getElementById('btnToggleGrid').onclick = () => {
        cad.settings.grid = !cad.settings.grid;
        document.getElementById('btnToggleGrid').classList.toggle('active', cad.settings.grid);
        requestRedraw();
      };
      document.getElementById('btnToggleSnap').onclick = () => {
        cad.settings.snap = !cad.settings.snap;
        document.getElementById('btnToggleSnap').classList.toggle('active', cad.settings.snap);
      };
      document.getElementById('btnToggleOrtho').onclick = () => {
        cad.settings.ortho = !cad.settings.ortho;
        document.getElementById('btnToggleOrtho').classList.toggle('active', cad.settings.ortho);
        logConsole(`ORTHO: ${cad.settings.ortho ? 'ON' : 'OFF'}`);
        requestRedraw();
      };
      const btnPolar = document.getElementById('btnTogglePolar');
      if (btnPolar) {
        btnPolar.onclick = () => {
          cad.settings.polar = !cad.settings.polar;
          btnPolar.classList.toggle('active', cad.settings.polar);
          logConsole(`POLAR TRACKING (F10): ${cad.settings.polar ? 'ON' : 'OFF'} (Angle: ${cad.settings.polarAngle || 45}°)`);
          requestRedraw();
        };
      }
      document.getElementById('btnToggleOsnap').onclick = () => {
        cad.settings.osnap = !cad.settings.osnap;
        document.getElementById('btnToggleOsnap').classList.toggle('active', cad.settings.osnap);
        requestRedraw();
      };
      const btnOtrack = document.getElementById('btnToggleOtrack');
      if (btnOtrack) {
        btnOtrack.onclick = () => {
          cad.settings.otrack = !cad.settings.otrack;
          btnOtrack.classList.toggle('active', cad.settings.otrack);
          logConsole(`AUTOSNAP TRACKING (OTRACK): ${cad.settings.otrack ? 'ON' : 'OFF'}`);
          if (!cad.settings.otrack) {
            cad.trackedPoints = [];
            cad.activeTrackingSnap = null;
          }
          requestRedraw();
        };
      }
      document.getElementById('btnToggleLwt').onclick = () => {
        cad.settings.showLineweights = !cad.settings.showLineweights;
        document.getElementById('btnToggleLwt').classList.toggle('active', cad.settings.showLineweights);
        requestRedraw();
      };

      // Drafting Settings Inputs
      const setUnits = document.getElementById('settingUnits');
      if (setUnits) {
        setUnits.onchange = (e) => {
          convertDrawingUnits(e.target.value, true);
        };
      }
      const setDimU = document.getElementById('settingDimUnit');
      if (setDimU) {
        setDimU.onchange = (e) => {
          cad.settings.dimUnit = e.target.value;
          requestRedraw();
          updateSelectionUI(false);
          logConsole(`DIMENSIONS: Display format set to ${e.target.value}.`, 'info');
        };
      }
      const setDimSc = document.getElementById('settingDimScale');
      if (setDimSc) {
        setDimSc.oninput = (e) => {
          cad.settings.dimScale = parseFloat(e.target.value) || 1.0;
          requestRedraw();
        };
      }
      const setDimSuff = document.getElementById('settingDimSuffix');
      if (setDimSuff) {
        setDimSuff.oninput = (e) => {
          cad.settings.dimSuffix = e.target.value;
          requestRedraw();
        };
      }

      // Sidebar Tabs
      document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.onclick = () => {
          document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
          document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
          btn.classList.add('active');
          document.getElementById(btn.dataset.tab).classList.add('active');
        };
      });

      // Modals
      document.getElementById('btnCloseBlockModal').onclick = closeCreateBlockModal;
      document.getElementById('btnCancelCreateBlock').onclick = closeCreateBlockModal;
      document.getElementById('btnConfirmCreateBlock').onclick = confirmCreateBlock;
      document.getElementById('btnPickBlockBasePoint').onclick = startPickBlockBasePoint;
      document.getElementById('btnSelectBlockObjects').onclick = startSelectBlockObjects;

      document.getElementById('btnCloseInsertModal').onclick = closeInsertBlockModal;
      document.getElementById('btnCancelInsertBlock').onclick = closeInsertBlockModal;
      document.getElementById('btnConfirmInsertBlock').onclick = confirmInsertBlock;

      // Steel Library Modal Wiring
      document.getElementById('btnCloseSteelModal').onclick = closeSteelLibraryModal;
      document.getElementById('btnCancelSteel').onclick = closeSteelLibraryModal;
      document.getElementById('btnConfirmInsertSteel').onclick = confirmInsertSteel;
      const steelSearch = document.getElementById('steelSearchInput');
      if (steelSearch) steelSearch.oninput = renderSteelProfileList;

      // Units Modal Wiring
      document.getElementById('btnCloseUnitsModal').onclick = closeUnitsModal;
      document.getElementById('btnCancelUnits').onclick = closeUnitsModal;
      document.getElementById('btnConfirmUnits').onclick = applyUnitsSettings;

      // Dim Style Modal Wiring
      const closeDimStyle = document.getElementById('btnCloseDimStyleModal');
      if (closeDimStyle) closeDimStyle.onclick = closeDimStyleModal;
      const cancelDimStyle = document.getElementById('btnCancelDimStyle');
      if (cancelDimStyle) cancelDimStyle.onclick = closeDimStyleModal;
      const confirmDimStyle = document.getElementById('btnConfirmDimStyle');
      if (confirmDimStyle) confirmDimStyle.onclick = applyDimStyleSettings;

      // Import Modal Wiring
      document.getElementById('btnCloseImportModal').onclick = () => document.getElementById('modalImport').style.display = 'none';
      document.getElementById('btnCancelImport').onclick = () => document.getElementById('modalImport').style.display = 'none';
      document.getElementById('btnBrowseImport').onclick = () => document.getElementById('fileInput').click();
      const dropzone = document.getElementById('importDropzone');
      if (dropzone) {
        dropzone.onclick = () => document.getElementById('fileInput').click();
        dropzone.ondragover = (e) => { e.preventDefault(); e.stopPropagation(); dropzone.style.borderColor = '#38bdf8'; };
        dropzone.ondragleave = (e) => { e.preventDefault(); e.stopPropagation(); dropzone.style.borderColor = 'var(--panel-border)'; };
        dropzone.ondrop = (e) => {
          e.preventDefault(); e.stopPropagation();
          dropzone.style.borderColor = 'var(--panel-border)';
          document.getElementById('modalImport').style.display = 'none';
          if (e.dataTransfer.files && e.dataTransfer.files[0]) {
            handleFileImport(e.dataTransfer.files[0]);
          }
        };
      }

      // Canvas Drag & Drop File Import
      const container = document.getElementById('canvasContainer');
      if (container) {
        container.ondragover = (e) => { e.preventDefault(); e.stopPropagation(); };
        container.ondrop = (e) => {
          e.preventDefault(); e.stopPropagation();
          if (e.dataTransfer.files && e.dataTransfer.files[0]) {
            handleFileImport(e.dataTransfer.files[0]);
          }
        };
      }

      // DWG Assistant Modal Wiring
      document.getElementById('btnCloseDWGHelp').onclick = () => document.getElementById('modalDWGHelp').style.display = 'none';
      document.getElementById('btnCloseDWGHelpBtn').onclick = () => document.getElementById('modalDWGHelp').style.display = 'none';
      document.getElementById('btnSelectDXFInstead').onclick = () => {
        document.getElementById('modalDWGHelp').style.display = 'none';
        document.getElementById('fileInput').click();
      };

      document.getElementById('btnDeleteSelected').onclick = () => {
        if (cad.selectedIds.size > 0) {
          recordState('Delete');
          cad.entities = cad.entities.filter(ent => !cad.selectedIds.has(ent.id));
          cad.selectedIds.clear();
          updateSelectionUI();
          requestRedraw();
        }
      };

      document.getElementById('btnExplodeSelected').onclick = () => {
        executeExplode(cad.selectedIds);
      };

      // Add Layer
      document.getElementById('btnAddLayer').onclick = () => {
        const name = prompt('Layer name:', `Layer_${cad.layers.length + 1}`);
        if (name) {
          const colors = ['#00e5ff', '#ef4444', '#22c55e', '#f59e0b', '#c084fc', '#e2e8f0'];
          const newLayer = {
            id: 'layer_' + uid(),
            name,
            color: colors[cad.layers.length % colors.length],
            lineWidth: 0.25,
            lineType: 'continuous',
            visible: true,
            frozen: false,
            locked: false
          };
          cad.layers.push(newLayer);
          cad.activeLayerId = newLayer.id;
          updateLayersUI();
          logConsole(`Layer "${name}" created.`, 'success');
        }
      };

      // Initialize subsystems
      updateLayersUI();
      updateStatusBarUnits();
      initRichTooltips();
      initOsnapUI();
      initPanelResizersAndToggles();
      initWorkspaceDock();
      installLayoutTabs(cad);

      // IndexedDB Crash Recovery & Autosave Engine
      try {
        const recovery = initializeRecovery({
          shouldRecover: () => window.confirm('Recover the last autosaved CAD v2 drawing?'),
          serialize: () => JSON.stringify({
            entities: cad.entities,
            layers: cad.layers,
            blocks: cad.blocks,
            settings: cad.settings,
            drawingWorkspace: serializeWorkspace()
          }),
          restore: (json: string) => {
            try {
              const data = JSON.parse(json);
              if (restoreWorkspace(data.drawingWorkspace)) { logConsole('Drawing tabs restored.', 'success'); return; }
              if (Array.isArray(data.entities)) cad.entities = data.entities;
              if (Array.isArray(data.layers)) cad.layers = data.layers;
              if (data.blocks) cad.blocks = data.blocks;
              if (data.settings) Object.assign(cad.settings, data.settings);
              updateLayersUI();
              updateStatusBarUnits();
              zoomExtents();
              requestRedraw();
              logConsole('Autosave drawing restored from recovery session.', 'success');
            } catch (err) {
              logConsole('Failed to restore recovered drawing.', 'error');
            }
          }
        });
        recovery.start();
        (window as any).recovery = recovery;
      } catch (e) {
        // IDB unavailable
      }

      loadSample('bracket');
      // Connect real edits only after sample initialization, preserving prior recovery.
      (window as any).cadAutosave = (window as any).recovery;
      initDraftingWorkflow();

      logConsole('Antigravity 2D CAD Studio Pro initialized.');
      logConsole('Features active: Steel Profiles (AISC v16.0), Units & Dimensions, OSNAP Modes & Drafting Settings, DXF/SVG Import & Export, Grips, Blocks, Explode, Paper Space Layouts, True-Scale Plot.', 'prompt-text');
    }

    window.addEventListener('DOMContentLoaded', init);

// Export global reference for backward compatibility and test runners
if (typeof window !== 'undefined') {
  (window as any).cad = cad;
  (window as any).requestRedraw = requestRedraw;
  (window as any).redrawCanvas = redrawCanvas;
  (window as any).onMouseDown = onMouseDown;
  (window as any).onMouseMove = onMouseMove;
  (window as any).onMouseUp = onMouseUp;
}

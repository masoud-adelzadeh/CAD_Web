import {pathMetrics} from './polyline-geometry';
import {handleWorkflowCommand} from './drafting-workflow';
// --- Unified Command Parser, CLI & Tool Engine ---
import { cad, recordState, undo, redo, uid, requestRedraw, isEntityEditable } from './state';
import {
  dist,
  ortho,
  applyGridSnap,
  lineLineIntersection,
  makeTransform,
  parseCoordinateInput,
  polygonArea,
  polygonPerimeter
} from './geometry';
import {
  createLine,
  createPolyline,
  createRectangle,
  createCircle,
  createArc,
  createText,
  createDimension,
  createInsert,
  createHatch,
  createEllipse,
  createSpline,
  createPolygon,
  createXLine,
  createRay,
  createPoint,
  createAngularDimension,
  createOrdinateDimension,
  createArcLengthDimension,
  divideEntity,
  measureEntity,
  transformEntity,
  translateEntity,
  explodeEntity,
  applyGripStretch,
  getEntityBounds,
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
import { setSnapOverride, showOsnapCursorMenu, hideOsnapCursorMenu, openOsnapSettingsModal } from './snap';
import { exportDXF, exportSVG, openExportPNGModal } from './io';
import {
  openUnitsModal,
  openDimStyleModal,
  zoomExtents,
  toggleTheme,
  toggleCleanScreen,
  toggleRightSidebar,
  switchSidebarTab,
  toggleLeftToolbar,
  logConsole,
  setPromptText,
  clearPromptActions,
  updateStatusBarUnits,
  updateSelectionUI
} from './ui';

    const MODIFY_TOOLS = ['move', 'copy', 'rotate', 'scale', 'mirror', 'delete', 'explode', 'block', 'hatch', 'array', 'join', 'align'];


    function startModifyTool(toolName) {
      cad.mouse.isBoxSelecting = false;
      cad.mouse.boxSelectionAnchored = false;
      cad.mouse.selectionStart = null;
      cad.tool = toolName;
      cad.commandData = {};
      cad.commandStep = 0;

      // Check if objects are already selected (Verb-Noun) or need selection (Noun-Verb)
      if (cad.selectedIds.size === 0) {
        cad.toolPhase = 'SELECT_OBJECTS';
        const name = toolName.toUpperCase();
        logConsole(`${name}: Select objects (Click objects, drag a box or pick two corners; then Enter):`, 'prompt-text');
        setPromptText(`${name} Select objects:`, [
          { label: 'Finish Selection (Enter)', callback: () => confirmObjectSelection() },
          { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
        ]);
      } else {
        cad.toolPhase = 'EXECUTE';
        initiateToolExecution();
      }
      updateToolbarActiveState();
      requestRedraw();
    }

    function confirmObjectSelection() {
      cad.mouse.isBoxSelecting = false;
      cad.mouse.boxSelectionAnchored = false;
      cad.mouse.selectionStart = null;
      if (cad.tool === 'block' && cad.blockSubMode === 'SELECT_OBJECTS') {
        finishBlockObjectSelection();
        return;
      }
      if (cad.selectedIds.size === 0) {
        logConsole('0 objects found. Command cancelled.');
        cancelCurrentTool();
        return;
      }
      logConsole(`${cad.selectedIds.size} object(s) selected.`, 'success');
      cad.toolPhase = 'EXECUTE';
      initiateToolExecution();
      requestRedraw();
    }

    function initiateToolExecution() {
      const name = cad.tool.toUpperCase();
      clearPromptActions();

      if (cad.tool === 'delete') {
        recordState('Delete Objects');
        cad.entities = cad.entities.filter(e => !cad.selectedIds.has(e.id));
        logConsole(`ERASE: Deleted ${cad.selectedIds.size} object(s).`, 'success');
        cad.selectedIds.clear();
        cancelCurrentTool();
      } else if (cad.tool === 'explode') {
        executeExplode(cad.selectedIds);
        cancelCurrentTool();
      } else if (cad.tool === 'block') {
        openCreateBlockModal();
      } else if (cad.tool === 'hatch') {
        openHatchOptionsBar();
      } else if (cad.tool === 'mirror') {
        cad.commandStep = 0;
        logConsole('MIRROR: Specify first point of mirror line:', 'prompt-text');
        setPromptText('MIRROR First point:', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
      } else if (cad.tool === 'join') {
        const sel=cad.entities.filter(e=>cad.selectedIds.has(e.id));
        const requiresConversion=sel.some(e=>e.type==='rectangle'||(e.type==='polyline'&&e.closed));
        const attempt=(convert:boolean)=>{
          const res=joinEntities(sel,convert);
          if(res?.joined){recordState('Join');cad.entities=cad.entities.filter(e=>!res.removedIds.includes(e.id));cad.entities.push(res.joined);cad.selectedIds=new Set([res.joined.id]);logConsole(`JOIN: Joined ${res.removedIds.length} objects; all edges preserved.`,'success');}
          else logConsole('JOIN: No change. Select one connected, unbranched chain of supported edges.','warning');
          cancelCurrentTool();requestRedraw();
        };
        if(requiresConversion&&joinEntities(sel,true)){
          cad.toolPhase='CONFIRM_JOIN_CONVERSION';
          logConsole('JOIN: Rectangle/closed outline conversion requires approval. Enter, Esc or right-click keeps originals.','prompt-text');
          setPromptText('Convert outline(s) to an open polyline and join? The full loop is retained.',[
            {label:'Keep originals (Enter / Esc)',callback:()=>cancelCurrentTool()},
            {label:'Convert and Join',callback:()=>attempt(true)}
          ]);
        }else attempt(false);
      } else if (cad.tool === 'array') {
        cad.commandStep = 0;
        logConsole('ARRAY: Enter array type [Rectangular/Polar] <R>:', 'prompt-text');
        setPromptText('ARRAY Type:', [
          { label: 'Rectangular (R)', callback: () => initiateArrayRectangular() },
          { label: 'Quick 3x3 (50x50)', callback: () => executeArrayRectangular(3, 3, 50, 50) },
          { label: 'Polar (P)', callback: () => initiateArrayPolar() },
          { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
        ]);
      } else if (cad.tool === 'align') {
        cad.commandStep = 0;
        logConsole('ALIGN: Specify 1st source point:', 'prompt-text');
        setPromptText('ALIGN 1st source point:', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
      } else {
        // Move, Copy, Rotate, Scale
        cad.commandStep = 0;
        logConsole(`${name}: Specify base point:`, 'prompt-text');
        setPromptText(`${name} Base point:`, [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
      }
    }

    function initiateArrayRectangular() {
      cad.commandData.arrayType = 'rectangular';
      cad.commandData.rows = 3;
      cad.commandData.cols = 3;
      cad.commandData.rowSpacing = 50;
      cad.commandData.colSpacing = 50;
      cad.commandStep = 1;
      logConsole('ARRAY (Rectangular): Enter number of rows <3>:', 'prompt-text');
      setPromptText('ARRAY Rows <3>:', [
        { label: 'Accept 3x3 (50, 50)', callback: () => executeArrayRectangular(3, 3, 50, 50) },
        { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
      ]);
      requestRedraw();
    }

    function executeArrayRectangular(rows = 3, cols = 3, rowSpacing = 50, colSpacing = 50) {
      const sel = cad.entities.filter(e => cad.selectedIds.has(e.id) && isEntityEditable(e));
      if (sel.length === 0) { cancelCurrentTool(); return; }
      const copies = arrayEntitiesRectangular(sel, rows, cols, rowSpacing, colSpacing);
      if (copies.length > 0) {
        recordState('Array Rectangular');
        cad.entities.push(...copies);
        cad.selectedIds.clear();
        copies.forEach(c => cad.selectedIds.add(c.id));
        logConsole(`ARRAY: Created ${copies.length} objects in ${rows}x${cols} rectangular array (spacing: ${rowSpacing}, ${colSpacing}).`, 'success');
      }
      cancelCurrentTool();
      requestRedraw();
    }

    function initiateArrayPolar() {
      cad.commandData.arrayType = 'polar';
      cad.commandStep = 1;
      logConsole('ARRAY: Specify center point of polar array:', 'prompt-text');
      setPromptText('ARRAY Center point:', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
      requestRedraw();
    }

    function executeArrayPolar(rotateItems = true) {
      const sel = cad.entities.filter(e => cad.selectedIds.has(e.id) && isEntityEditable(e));
      if (sel.length === 0 || !cad.commandData.center) { cancelCurrentTool(); return; }
      const count = cad.commandData.count || 6;
      const fillAngle = cad.commandData.fillAngle !== undefined ? cad.commandData.fillAngle : 360;
      const copies = arrayEntitiesPolar(sel, cad.commandData.center, count, fillAngle, rotateItems);
      if (copies.length > 0) {
        recordState('Array Polar');
        cad.entities.push(...copies);
        cad.selectedIds.clear();
        copies.forEach(c => cad.selectedIds.add(c.id));
        logConsole(`ARRAY: Created ${copies.length} objects in polar array (count: ${count}, angle: ${fillAngle}°).`, 'success');
      }
      cancelCurrentTool();
      requestRedraw();
    }

    function executeAlign(scale = false) {
      const sel = cad.entities.filter(e => cad.selectedIds.has(e.id) && isEntityEditable(e));
      const { src1, dst1, src2, dst2 } = cad.commandData;
      if (sel.length > 0 && src1 && dst1 && src2 && dst2) {
        recordState('Align');
        alignEntities(sel, src1, dst1, src2, dst2, scale);
        logConsole(`ALIGN: Aligned ${sel.length} object(s)${scale ? ' with scaling' : ''}.`, 'success');
      }
      cancelCurrentTool();
      requestRedraw();
    }

    function confirmCuttingEdges() {
      if (!cad.commandData.cutters || cad.commandData.cutters.length === 0) {
        cad.commandData.cutters = cad.entities.filter(e => isEntityEditable(e));
      }
      cad.commandStep = 1;
      logConsole('TRIM: Select object to trim or Shift-select to extend [Enter/Esc to finish]:', 'prompt-text');
      setPromptText('TRIM Select object to trim:', [
        { label: 'Finish (Enter)', callback: () => cancelCurrentTool() },
        { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
      ]);
      requestRedraw();
    }

    function confirmBoundaryEdges() {
      if (!cad.commandData.boundaries || cad.commandData.boundaries.length === 0) {
        cad.commandData.boundaries = cad.entities.filter(e => isEntityEditable(e));
      }
      cad.commandStep = 1;
      logConsole('EXTEND: Select object to extend or Shift-select to trim [Enter/Esc to finish]:', 'prompt-text');
      setPromptText('EXTEND Select object to extend:', [
        { label: 'Finish (Enter)', callback: () => cancelCurrentTool() },
        { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
      ]);
      requestRedraw();
    }

    function promptFilletRadius(val?: number) {
      if (val !== undefined && !isNaN(val) && val >= 0) {
        cad.settings.filletRadius = val;
        logConsole(`FILLET: Radius set to ${val}. Select first object:`, 'prompt-text');
      } else {
        const input = prompt('Enter fillet radius <0>:', (cad.settings.filletRadius ?? 0).toString());
        if (input !== null) {
          const parsed = parseFloat(input);
          if (!isNaN(parsed) && parsed >= 0) {
            cad.settings.filletRadius = parsed;
            logConsole(`FILLET: Radius set to ${parsed}. Select first object:`, 'prompt-text');
          }
        }
      }
      requestRedraw();
    }

    function promptChamferDistances(d1?: number, d2?: number) {
      if (d1 !== undefined && !isNaN(d1) && d1 >= 0) {
        cad.settings.chamferDist1 = d1;
        cad.settings.chamferDist2 = (d2 !== undefined && !isNaN(d2) && d2 >= 0) ? d2 : d1;
        logConsole(`CHAMFER: Distances set to ${cad.settings.chamferDist1}, ${cad.settings.chamferDist2}. Select first object:`, 'prompt-text');
      } else {
        const inp1 = prompt('Enter first chamfer distance <10>:', (cad.settings.chamferDist1 ?? 10).toString());
        if (inp1 !== null) {
          const p1 = parseFloat(inp1);
          if (!isNaN(p1) && p1 >= 0) cad.settings.chamferDist1 = p1;
        }
        const inp2 = prompt('Enter second chamfer distance <10>:', (cad.settings.chamferDist2 ?? cad.settings.chamferDist1 ?? 10).toString());
        if (inp2 !== null) {
          const p2 = parseFloat(inp2);
          if (!isNaN(p2) && p2 >= 0) cad.settings.chamferDist2 = p2;
        }
        logConsole(`CHAMFER: Distances set to ${cad.settings.chamferDist1}, ${cad.settings.chamferDist2}. Select first object:`, 'prompt-text');
      }
      requestRedraw();
    }

    function setLengthenMode(mode: 'delta' | 'percent' | 'total', val?: number) {
      if (!cad.commandData) cad.commandData = {};
      cad.commandData.mode = mode;
      if (val !== undefined && !isNaN(val)) {
        cad.commandData.val = val;
      }
      logConsole(`LENGTHEN: Mode set to ${mode.toUpperCase()} (${cad.commandData.val ?? 10}). Select line to lengthen:`, 'prompt-text');
      setPromptText(`LENGTHEN ${mode.toUpperCase()} (${cad.commandData.val ?? 10}):`, [
        { label: 'Delta (DE)', callback: () => setLengthenMode('delta') },
        { label: 'Percent (P)', callback: () => setLengthenMode('percent') },
        { label: 'Total (T)', callback: () => setLengthenMode('total') },
        { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
      ]);
      requestRedraw();
    }


    function cancelCurrentTool() {
      cad.mouse.isBoxSelecting = false;
      cad.mouse.boxSelectionAnchored = false;
      cad.mouse.selectionStart = null;
      if (cad.tool === 'block' && (cad.blockSubMode === 'SELECT_OBJECTS' || cad.blockSubMode === 'PICK_BASE_POINT')) {
        restoreCreateBlockModal();
        return;
      }
      cad.tool = 'select';
      cad.toolPhase = 'IDLE';
      cad.commandStep = 0;
      cad.commandData = {};
      cad.hotGrip = null;
      cad.snapOverride = null;
      cad.blockSubMode = null;
      cad.trackedPoints = [];
      cad.activeTrackingSnap = null;
      if (typeof hideOsnapCursorMenu === 'function') hideOsnapCursorMenu();
      clearPromptActions();
      hideHatchOptionsBar();
      updateToolbarActiveState();
      updateSelectionUI();
      requestRedraw();
    }

    // --- Explode Implementation ---
    function executeExplode(targetIds) {
      const targets = cad.entities.filter(e => targetIds.has(e.id));
      if (targets.length === 0) return;

      recordState('Explode');
      let explodedCount = 0;
      let newPrimitivesTotal = 0;
      const newEntities = [];
      const remainingEntities = [];

      cad.entities.forEach(e => {
        if (targetIds.has(e.id)&&isEntityEditable(e)) {
          const res = explodeEntity(e);
          if (res && res.length > 0) {
            newEntities.push(...res);
            explodedCount++;
            newPrimitivesTotal += res.length;
          } else {
            remainingEntities.push(e); // Couldn't explode (not compound)
          }
        } else {
          remainingEntities.push(e);
        }
      });

      cad.entities = [...remainingEntities, ...newEntities];
      cad.selectedIds.clear();
      // Select the newly exploded primitives
      newEntities.forEach(ne => cad.selectedIds.add(ne.id));

      logConsole(`EXPLODE: Exploded ${explodedCount} compound object(s) into ${newPrimitivesTotal} primitives.`, 'success');
      updateSelectionUI();
      requestRedraw();
    }

    // --- Block Modals & Interactive Creation Engine ---
    function openCreateBlockModal(preserveCache = false) {
      const modal = document.getElementById('modalCreateBlock');
      if (!modal) return;
      modal.style.display = 'flex';

      const nameInput = document.getElementById('blockNameInput') as HTMLInputElement | null;
      const baseXInput = document.getElementById('blockBaseX') as HTMLInputElement | null;
      const baseYInput = document.getElementById('blockBaseY') as HTMLInputElement | null;
      const convertCheck = document.getElementById('blockConvertCheck') as HTMLInputElement | null;

      if (!preserveCache || !cad.blockModalCache) {
        // Initialize fresh cache
        const defName = `BLOCK_${Object.keys(cad.blocks).length + 1}`;
        let bx = 0, by = 0;
        let count = 0, cx = 0, cy = 0;
        cad.entities.filter(e => cad.selectedIds.has(e.id)).forEach(e => {
          const b = getEntityBounds(e);
          cx += (b.xMin + b.xMax) / 2;
          cy += (b.yMin + b.yMax) / 2;
          count++;
        });
        if (count > 0) {
          bx = cx / count;
          by = cy / count;
        }

        cad.blockModalCache = {
          name: defName,
          baseX: bx.toFixed(2),
          baseY: by.toFixed(2),
          convert: true,
          basePointExplicit: false
        };
      }

      // Populate inputs from cache
      if (nameInput) nameInput.value = cad.blockModalCache.name || `BLOCK_${Object.keys(cad.blocks).length + 1}`;
      if (baseXInput) baseXInput.value = cad.blockModalCache.baseX;
      if (baseYInput) baseYInput.value = cad.blockModalCache.baseY;
      if (convertCheck && cad.blockModalCache.convert !== undefined) {
        convertCheck.checked = cad.blockModalCache.convert;
      }

      updateBlockModalUI();

      if (nameInput) {
        nameInput.focus();
        nameInput.select();
      }
    }

    function updateBlockModalUI() {
      const countBadge = document.getElementById('blockSelectedCountBadge');
      const baseStatus = document.getElementById('blockBasePointStatus');
      const count = cad.selectedIds.size;

      if (countBadge) {
        if (count === 0) {
          countBadge.textContent = 'No objects selected';
          countBadge.style.color = '#f87171';
          countBadge.style.borderColor = 'rgba(248, 113, 113, 0.4)';
          countBadge.style.background = 'rgba(248, 113, 113, 0.15)';
        } else {
          countBadge.textContent = `${count} object${count > 1 ? 's' : ''} selected`;
          countBadge.style.color = '#22c55e';
          countBadge.style.borderColor = 'rgba(34, 197, 94, 0.4)';
          countBadge.style.background = 'rgba(34, 197, 94, 0.15)';
        }
      }

      if (baseStatus) {
        if (cad.blockModalCache && cad.blockModalCache.basePointExplicit) {
          baseStatus.innerHTML = `<span style="color: #22c55e; font-weight: 600;">✓ Picked: (${cad.blockModalCache.baseX}, ${cad.blockModalCache.baseY})</span>`;
        } else if (count > 0) {
          baseStatus.textContent = 'Centroid of selection';
        } else {
          baseStatus.textContent = 'Origin (0, 0)';
        }
      }
    }

    function saveBlockModalToCache() {
      if (!cad.blockModalCache) cad.blockModalCache = {};
      const nameInput = document.getElementById('blockNameInput');
      const baseXInput = document.getElementById('blockBaseX');
      const baseYInput = document.getElementById('blockBaseY');
      const convertCheck = document.getElementById('blockConvertCheck');

      if (nameInput) cad.blockModalCache.name = nameInput.value.trim().toUpperCase();
      if (baseXInput && !isNaN(parseFloat(baseXInput.value))) cad.blockModalCache.baseX = baseXInput.value;
      if (baseYInput && !isNaN(parseFloat(baseYInput.value))) cad.blockModalCache.baseY = baseYInput.value;
      if (convertCheck) cad.blockModalCache.convert = convertCheck.checked;
    }

    // --- Interactive "Select Objects" Mode through Pop-up ---
    function startSelectBlockObjects() {
      saveBlockModalToCache();
      const modal = document.getElementById('modalCreateBlock');
      if (modal) modal.style.display = 'none';

      cad.tool = 'block';
      cad.toolPhase = 'SELECT_OBJECTS';
      cad.blockSubMode = 'SELECT_OBJECTS';

      logConsole(`BLOCK: Select objects on canvas (${cad.selectedIds.size} currently selected). Click entities or drag box, then Enter/Space when done:`, 'prompt-text');
      setPromptText(`BLOCK Select objects (${cad.selectedIds.size} selected):`, [
        { label: 'Finish Selection (Enter)', callback: () => finishBlockObjectSelection() },
        { label: 'Return to Dialog (Esc)', callback: () => restoreCreateBlockModal() }
      ]);
      requestRedraw();
    }

    function finishBlockObjectSelection() {
      cad.mouse.isBoxSelecting = false;
      cad.mouse.boxSelectionAnchored = false;
      cad.mouse.selectionStart = null;
      cad.toolPhase = 'IDLE';
      cad.blockSubMode = null;
      clearPromptActions();

      // If user selected objects and base point wasn't explicitly picked, calculate centroid
      if (cad.selectedIds.size > 0 && cad.blockModalCache && !cad.blockModalCache.basePointExplicit) {
        let cx = 0, cy = 0, count = 0;
        cad.entities.filter(e => cad.selectedIds.has(e.id)).forEach(e => {
          const b = getEntityBounds(e);
          cx += (b.xMin + b.xMax) / 2;
          cy += (b.yMin + b.yMax) / 2;
          count++;
        });
        if (count > 0) {
          cad.blockModalCache.baseX = (cx / count).toFixed(2);
          cad.blockModalCache.baseY = (cy / count).toFixed(2);
        }
      }

      logConsole(`BLOCK: ${cad.selectedIds.size} object(s) selected. Returning to Block Definition dialog.`, 'success');
      restoreCreateBlockModal();
    }

    // --- Interactive "Pick Base Point" Mode through Pop-up ---
    function startPickBlockBasePoint() {
      saveBlockModalToCache();
      const modal = document.getElementById('modalCreateBlock');
      if (modal) modal.style.display = 'none';

      cad.tool = 'block';
      cad.toolPhase = 'PICK_BASE_POINT';
      cad.blockSubMode = 'PICK_BASE_POINT';

      logConsole('BLOCK: Specify insertion base point (Click or snap to any point on canvas, or type X,Y):', 'prompt-text');
      setPromptText('BLOCK Specify insertion base point:', [
        { label: 'Return to Dialog (Esc)', callback: () => restoreCreateBlockModal() }
      ]);
      requestRedraw();
    }

    function finishBlockBasePointPick(pt) {
      if (!cad.blockModalCache) cad.blockModalCache = {};
      cad.blockModalCache.baseX = pt.x.toFixed(2);
      cad.blockModalCache.baseY = pt.y.toFixed(2);
      cad.blockModalCache.basePointExplicit = true;

      cad.toolPhase = 'IDLE';
      cad.blockSubMode = null;
      clearPromptActions();

      logConsole(`BLOCK: Insertion base point set to (${pt.x.toFixed(2)}, ${pt.y.toFixed(2)}).`, 'success');
      restoreCreateBlockModal();
    }

    function restoreCreateBlockModal() {
      cad.tool = 'select';
      cad.toolPhase = 'IDLE';
      cad.blockSubMode = null;
      clearPromptActions();
      openCreateBlockModal(true);
      requestRedraw();
    }

    function closeCreateBlockModal() {
      const modal = document.getElementById('modalCreateBlock');
      if (modal) modal.style.display = 'none';
      cad.blockModalCache = null;
      cad.blockSubMode = null;
      cancelCurrentTool();
    }

    function confirmCreateBlock() {
      saveBlockModalToCache();
      const name = (document.getElementById('blockNameInput').value || '').trim().toUpperCase();
      if (!name) {
        alert('Please enter a valid block name.');
        document.getElementById('blockNameInput')?.focus();
        return;
      }
      const bx = parseFloat(document.getElementById('blockBaseX').value) || 0;
      const by = parseFloat(document.getElementById('blockBaseY').value) || 0;
      const convert = document.getElementById('blockConvertCheck').checked;

      const selected = cad.entities.filter(e => cad.selectedIds.has(e.id));
      if (selected.length === 0) {
        logConsole('BLOCK: No objects selected for block. Starting object selection on canvas...', 'warning');
        startSelectBlockObjects();
        return;
      }

      recordState('Create Block');
      // Store block definition
      cad.blocks[name] = {
        name,
        desc: `User Created Block (${selected.length} entities)`,
        basePoint: { x: bx, y: by },
        entities: JSON.parse(JSON.stringify(selected))
      };

      if (convert) {
        // Remove original entities and place 1 insert entity
        cad.entities = cad.entities.filter(e => !cad.selectedIds.has(e.id));
        const ins = createInsert(name, bx, by, 1, 0, cad.activeLayerId);
        cad.entities.push(ins);
        cad.selectedIds.clear();
        cad.selectedIds.add(ins.id);
      }

      logConsole(`BLOCK: Block "${name}" created with ${selected.length} entities at base point (${bx.toFixed(2)}, ${by.toFixed(2)}).`, 'success');
      closeCreateBlockModal();
      requestRedraw();
    }

    function openInsertBlockModal() {
      const modal = document.getElementById('modalInsertBlock');
      if (!modal) return;
      const sel = document.getElementById('insertBlockSelect');
      if (sel) {
        sel.innerHTML = '';
        Object.keys(cad.blocks).forEach(k => {
          const opt = document.createElement('option');
          opt.value = k;
          opt.textContent = `${cad.blocks[k].name} - ${cad.blocks[k].desc || ''}`;
          sel.appendChild(opt);
        });
      }
      modal.style.display = 'flex';
    }

    function closeInsertBlockModal() {
      const modal = document.getElementById('modalInsertBlock');
      if (modal) modal.style.display = 'none';
    }

    function confirmInsertBlock() {
      const sel = document.getElementById('insertBlockSelect');
      const blkName = sel ? sel.value : null;
      if (!blkName || !cad.blocks[blkName]) {
        alert('Please select a valid block.');
        return;
      }
      const scale = parseFloat(document.getElementById('insertBlockScale').value) || 1;
      const rot = parseFloat(document.getElementById('insertBlockRotation').value) || 0;

      closeInsertBlockModal();
      cad.tool = 'insert';
      cad.commandStep = 1;
      cad.commandData = { blockName: blkName, scale, rotation: rot };
      logConsole(`INSERT: Click on canvas to specify insertion point for "${blkName}":`, 'prompt-text');
      setPromptText(`INSERT ${blkName}:`, [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
      updateToolbarActiveState();
      requestRedraw();
    }

    // --- Hatch Options Bar Management ---
    function openHatchOptionsBar() {
      const bar = document.getElementById('hatchOptionsBar');
      if (bar) bar.style.display = 'flex';
    }

    function hideHatchOptionsBar() {
      const bar = document.getElementById('hatchOptionsBar');
      if (bar) bar.style.display = 'none';
    }

    function applyHatchToSelection() {
      const pattern = document.getElementById('hatchPatternSelect').value;
      const scale = parseFloat(document.getElementById('hatchScaleInput').value) || 8;
      const angle = parseFloat(document.getElementById('hatchAngleInput').value) || 45;

      const closedEntities = cad.entities.filter(e => cad.selectedIds.has(e.id) &&
        (e.type === 'rectangle' || e.type === 'circle' || (e.type === 'polyline' && e.closed)));

      if (closedEntities.length === 0) {
        logConsole('HATCH: Please select at least one closed object (Rectangle, Circle, or Closed Polyline).', 'error');
        return;
      }

      recordState('Hatch');
      let created = 0;
      closedEntities.forEach(bound => {
        const h = createHatch(bound.id, pattern, scale, angle, cad.activeLayerId);
        cad.entities.push(h);
        created++;
      });

      logConsole(`HATCH: Applied pattern "${pattern}" to ${created} object(s).`, 'success');
      hideHatchOptionsBar();
      cancelCurrentTool();
      requestRedraw();
    }

    function finishHatchSession() {
      if (cad.stagedHatchIds && cad.stagedHatchIds.length > 0) {
        recordState('Hatch');
        logConsole(`HATCH: Session committed. Created ${cad.stagedHatchIds.length} hatch object(s).`, 'success');
        cad.stagedHatchIds = [];
      }
      hideHatchOptionsBar();
      cancelCurrentTool();
      requestRedraw();
    }

    function cancelHatchSession() {
      if (cad.stagedHatchIds && cad.stagedHatchIds.length > 0) {
        cad.entities = cad.entities.filter(e => !cad.stagedHatchIds.includes(e.id));
        cad.stagedHatchIds = [];
        logConsole('HATCH: Session canceled.', 'info');
      }
      hideHatchOptionsBar();
      cancelCurrentTool();
      requestRedraw();
    }

    // --- Modify Operations Execution ---
    function executeModifyCommit(op) {
      const tool = cad.tool;
      const sel = cad.entities.filter(e => cad.selectedIds.has(e.id));
      if (sel.length === 0) return;

      recordState(tool.toUpperCase());
      const keepOriginal = tool === 'copy';

      const results = sel.map(e => {
        const t = transformEntity(e, op.kind, op.fn, op.opts);
        if (keepOriginal) t.id = uid();
        return t;
      });

      if (keepOriginal) {
        cad.entities.push(...results);
      } else {
        const map = new Map(results.map(r => [r.id, r]));
        cad.entities = cad.entities.map(e => map.get(e.id) || e);
      }

      logConsole(`${tool.toUpperCase()} applied to ${sel.length} object(s).`, 'success');

      if (tool === 'copy') {
        logConsole('COPY: Specify next destination point (Enter or Esc to finish):', 'prompt-text');
        setPromptText('COPY Next point:', [{ label: 'Finish (Enter)', callback: () => cancelCurrentTool() }]);
      } else {
        cancelCurrentTool();
      }
      requestRedraw();
    }

    // --- Mirror Execution with Erase Source Prompt ---
    function commitMirrorWithChoice(eraseSource) {
      const sel = cad.entities.filter(e => cad.selectedIds.has(e.id)&&isEntityEditable(e));
      if (sel.length === 0) return;

      const p1 = cad.commandData.p1;
      const p2 = cad.commandData.p2;
      if(!p1||!p2||Math.hypot(p2.x-p1.x,p2.y-p1.y)<1e-10){logConsole('MIRROR: No change. Choose two distinct axis points.','warning');cancelCurrentTool();return;}

      recordState('Mirror');
      const mirrorFn = makeTransform('mirror', p1, null, p2);

      const mirrored = sel.map(e => {
        const t = transformEntity(e, 'mirror', mirrorFn, {});
        if (!eraseSource) t.id = uid();
        return t;
      });

      if (eraseSource) {
        const map = new Map(mirrored.map(r => [r.id, r]));
        cad.entities = cad.entities.map(e => map.get(e.id) || e);
        logConsole(`MIRROR: Reflected and moved ${sel.length} object(s).`, 'success');
      } else {
        cad.entities.push(...mirrored);
        logConsole(`MIRROR: Created ${sel.length} mirrored duplicate(s).`, 'success');
      }

      cancelCurrentTool();
      requestRedraw();
    }


    function setTool(toolName) {
      cad.mouse.isBoxSelecting = false;
      cad.mouse.boxSelectionAnchored = false;
      cad.mouse.selectionStart = null;
      if (toolName !== 'select') cad.lastExecutedCommand = ({dimlin:'DLI',dimension:'DAL',dimrad:'DRA',dimdia:'DDI',delete:'ERASE'}[toolName] || toolName).toUpperCase();
      // HATCH starts with an internal-point pick unless boundaries are preselected.
      if (MODIFY_TOOLS.includes(toolName) && (toolName !== 'hatch' || cad.selectedIds.size > 0)) {
        startModifyTool(toolName);
        return;
      }
      if (cad.hotGrip) {
        cancelGripStretch();
      }
      cad.hotGrip = null;
      cad.hotGripStartPos = null;
      cad.hotGripMouseDown = null;
      cad.hotGripEntitySnapshot = null;
      cad.gripDragMode = false;
      cad.hoveredGrip = null;
      cad.mouse.isDraggingEntities = false;
      cad.mouse.dragEntitySnapshots = null;
      cad.mouse.isBoxSelecting = false;

      // When activating any creation tool, clear existing selection so grips don't hijack drawing
      // Keep selection for trim and extend so selected edges can be used as cutting/boundary edges
      if (toolName !== 'select' && toolName !== 'trim' && toolName !== 'extend') {
        cad.selectedIds.clear();
        updateSelectionUI();
      }

      cad.tool = toolName;
      cad.toolPhase = 'IDLE';
      cad.commandStep = 0;
      cad.commandData = {};
      clearPromptActions();
      hideHatchOptionsBar();
      updateToolbarActiveState();

      const name = toolName.toUpperCase();
      if (toolName === 'line') logConsole('LINE: Specify first point:');
      else if (toolName === 'polyline') logConsole('POLYLINE: Specify start point:');
      else if (toolName === 'rectangle') logConsole('RECTANGLE: Specify first corner:');
      else if (toolName === 'circle') logConsole('CIRCLE: Specify center point:');
      else if (toolName === 'arc') logConsole('ARC: Specify start point of 3-point arc:');
      else if (toolName === 'dimlin') logConsole('DLI: Specify first extension line origin (Linear Ortho Dimension):');
      else if (toolName === 'dimension') logConsole('DIM: Click point 1 (Aligned Dimension) or select circle/arc:');
      else if (toolName === 'dimrad') logConsole('DRA: Select arc or circle for radius dimension:');
      else if (toolName === 'dimdia') logConsole('DDI: Select circle for diameter dimension:');
      else if (toolName === 'leader') logConsole('LEADER: Specify leader arrowhead location:');
      else if (toolName === 'text') logConsole('TEXT: Click insertion point:');
      else if (toolName === 'offset') logConsole('OFFSET: Specify offset distance:');
      else if (toolName === 'hatch') {
        openHatchOptionsBar();
        cad.stagedHatchIds = [];
        logConsole('HATCH: Click inside closed area(s) to hatch additively, or select boundary objects:');
        setPromptText('HATCH Pick internal point:', [
          { label: 'Finish Hatch (Enter)', callback: () => finishHatchSession() },
          { label: 'Cancel (Esc)', callback: () => cancelHatchSession() }
        ]);
      } else if (toolName === 'trim') {
        cad.commandStep = 0;
        cad.commandData = { cutters: [] };
        if (cad.selectedIds.size > 0) {
          cad.commandData.cutters = cad.entities.filter(e => cad.selectedIds.has(e.id) && isEntityEditable(e));
          cad.selectedIds.clear();
          updateSelectionUI();
          cad.commandStep = 1;
          logConsole(`TRIM: ${cad.commandData.cutters.length} cutting edge(s) selected. Select object to trim or Shift-select to extend [Enter to finish]:`, 'prompt-text');
          setPromptText('TRIM Select object to trim:', [
            { label: 'Finish (Enter)', callback: () => cancelCurrentTool() },
            { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
          ]);
        } else {
          logConsole('TRIM: Select cutting edges [Enter for all]:', 'prompt-text');
          setPromptText('TRIM Cutting edges:', [
            { label: 'All Boundaries (Enter)', callback: () => confirmCuttingEdges() },
            { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
          ]);
        }
      } else if (toolName === 'extend') {
        cad.commandStep = 0;
        cad.commandData = { boundaries: [] };
        if (cad.selectedIds.size > 0) {
          cad.commandData.boundaries = cad.entities.filter(e => cad.selectedIds.has(e.id) && isEntityEditable(e));
          cad.selectedIds.clear();
          updateSelectionUI();
          cad.commandStep = 1;
          logConsole(`EXTEND: ${cad.commandData.boundaries.length} boundary edge(s) selected. Select object to extend or Shift-select to trim [Enter to finish]:`, 'prompt-text');
          setPromptText('EXTEND Select object to extend:', [
            { label: 'Finish (Enter)', callback: () => cancelCurrentTool() },
            { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
          ]);
        } else {
          logConsole('EXTEND: Select boundary edges [Enter for all]:', 'prompt-text');
          setPromptText('EXTEND Boundary edges:', [
            { label: 'All Boundaries (Enter)', callback: () => confirmBoundaryEdges() },
            { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
          ]);
        }
      } else if (toolName === 'fillet') {
        cad.commandStep = 0;
        cad.commandData = {};
        const r = (cad.settings.filletRadius !== undefined) ? cad.settings.filletRadius : 0;
        logConsole(`FILLET: Select first object or [Radius] <${r}>:`, 'prompt-text');
        setPromptText(`FILLET Select first object (R=${r}):`, [
          { label: 'Set Radius (R)', callback: () => promptFilletRadius() },
          { label: 'Whole Polyline (P)', callback: () => {cad.commandData.wholePolyline=true;setPromptText('FILLET: Select polyline or rectangle to round all corners.',[{label:'Cancel (Esc)',callback:()=>cancelCurrentTool()}]);} },
          { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
        ]);
      } else if (toolName === 'chamfer') {
        cad.commandStep = 0;
        cad.commandData = {};
        const d1 = (cad.settings.chamferDist1 !== undefined) ? cad.settings.chamferDist1 : 10;
        const d2 = (cad.settings.chamferDist2 !== undefined) ? cad.settings.chamferDist2 : 10;
        logConsole(`CHAMFER: Select first object or [Distance] <${d1}, ${d2}>:`, 'prompt-text');
        setPromptText(`CHAMFER Select first object (D=${d1},${d2}):`, [
          { label: 'Set Distances (D)', callback: () => promptChamferDistances() },
          { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
        ]);
      } else if (toolName === 'stretch') {
        cad.commandStep = 0;
        cad.commandData = {};
        logConsole('STRETCH: Specify first corner of crossing window:', 'prompt-text');
        setPromptText('STRETCH First corner (Crossing):', [
          { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
        ]);
      } else if (toolName === 'break') {
        cad.commandStep = 0;
        cad.commandData = {};
        logConsole('BREAK: Select object to break:', 'prompt-text');
        setPromptText('BREAK Select object:', [
          { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
        ]);
      } else if (toolName === 'lengthen') {
        cad.commandStep = 0;
        cad.commandData = { mode: 'delta', val: 10 };
        logConsole('LENGTHEN: Select an object to change or [DElta/Percent/Total] <DElta 10>:', 'prompt-text');
        setPromptText('LENGTHEN Select object (Delta 10):', [
          { label: 'Delta (DE)', callback: () => setLengthenMode('delta') },
          { label: 'Percent (P)', callback: () => setLengthenMode('percent') },
          { label: 'Total (T)', callback: () => setLengthenMode('total') },
          { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
        ]);
      } else if (toolName === 'matchprop') {
        cad.commandStep = 0;
        cad.commandData = {};
        logConsole('MATCHPROP: Select source object:', 'prompt-text');
        setPromptText('MATCHPROP Select source object:', [
          { label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }
        ]);
      } else if (toolName === 'ellipse') {
        logConsole('ELLIPSE: Specify center point:');
      } else if (toolName === 'spline') {
        logConsole('SPLINE: Specify first fit point:');
      } else if (toolName === 'polygon') {
        cad.commandData.sides = 5;
        logConsole('POLYGON: Enter number of sides <5> or specify center point:');
      } else if (toolName === 'xline') {
        logConsole('XLINE: Specify base point:');
      } else if (toolName === 'ray') {
        logConsole('RAY: Specify start point:');
      } else if (toolName === 'point') {
        logConsole('POINT: Click to place point:');
      } else if (toolName === 'dimangular') {
        logConsole('DIMANGULAR: Select arc, circle, line, or specify vertex:');
      } else if (toolName === 'dimordinate') {
        logConsole('DIMORDINATE: Specify feature location:');
      } else if (toolName === 'dimarc') {
        logConsole('DIMARC: Select arc segment:');
      } else if (toolName === 'dist') {
        logConsole('DIST: Specify first point:');
      } else if (toolName === 'area') {
        logConsole('AREA: Specify first corner point or click closed object:');
      } else if (toolName === 'id') {
        logConsole('ID: Specify point to display coordinates:');
      } else if (toolName === 'divide') {
        logConsole('DIVIDE: Select object to divide:');
      } else if (toolName === 'measure') {
        logConsole('MEASURE: Select object to measure:');
      }


      requestRedraw();
    }

    function updateToolbarActiveState() {
      document.querySelectorAll('.tool-btn').forEach(btn => {
        if (btn.dataset.tool === cad.tool) btn.classList.add('active');
        else btn.classList.remove('active');
      });
    }

    // --- AutoCAD Right-Click as Enter Handler ---
    function handleRightClickEnter(e) {
      if (e && e.shiftKey) {
        showOsnapCursorMenu(e.clientX, e.clientY);
        return;
      }

      // 1. If text is typed in the command line or dynamic input HUD, right-click commits command like Enter!
      const cmdInput = document.getElementById('cmdInput');
      const val = cmdInput ? cmdInput.value.trim() : '';
      if (val.length > 0) {
        cmdInput.value = '';
        if (document.activeElement === cmdInput) cmdInput.blur();
        updateDynamicInputHud();
        executeCommand(val);
        return;
      }

      // 2. Hot Grip stretch active: right-click commits the stretch point like Enter!
      if (cad.hotGrip) {
        const curSnap = cad.activeSnap || cad.activeTrackingSnap;
        const baseForOrtho = cad.hotGripStartPos;
        const wpos = { x: cad.mouse.worldX, y: cad.mouse.worldY };
        const cur = curSnap || (cad.settings.ortho && baseForOrtho ? ortho(baseForOrtho.x, baseForOrtho.y) : (cad.settings.snap ? applyGridSnap(wpos) : wpos));
        applyGripStretch(cad.hotGrip, cur, cad.hotGripEntitySnapshot);
        logConsole('** STRETCH ** Point placed.', 'success');
        cad.hotGrip = null;
        cad.hotGripStartPos = null;
        cad.hotGripEntitySnapshot = null;
        cad.gripDragMode = false;
        clearPromptActions();
        requestRedraw();
        return;
      }

      // 3. Selection confirmation in Modify tools & Block creation
      if (cad.toolPhase === 'SELECT_OBJECTS') {
        confirmObjectSelection();
        return;
      }

      // 4. Base point pick in Block creation
      if (cad.tool === 'block' && cad.toolPhase === 'PICK_BASE_POINT') {
        restoreCreateBlockModal();
        return;
      }

      // 5. Line tool: End line command cleanly like AutoCAD Enter
      if (cad.tool === 'line') {
        if (cad.commandStep > 0) {
          logConsole('LINE: Command finished.', 'success');
          cancelCurrentTool();
        } else {
          cancelCurrentTool();
        }
        return;
      }

      // 6. Polyline tool: End polyline like AutoCAD Enter
      if (cad.tool === 'polyline') {
        if (cad.commandData.points && cad.commandData.points.length >= 2) {
          finishPolyline(false);
        } else {
          cancelCurrentTool();
        }
        return;
      }

      // 7. Mirror tool Step 2: "Erase source objects? <N>" -> Commit mirror with No
      if (cad.tool === 'mirror' && cad.commandStep === 2) {
        executeCommand('N');
        return;
      }

      // 7.5 Hatch tool: Finish additive hatch session cleanly like AutoCAD Enter
      if (cad.tool === 'hatch') {
        finishHatchSession();
        return;
      }

      // 7.6 Trim & Extend tools: Step 0 advances to trimming/extending with all edges; Step 1 finishes
      if (cad.tool === 'trim') {
        if (cad.commandStep === 0) { confirmCuttingEdges(); return; }
        else { cancelCurrentTool(); return; }
      }
      if (cad.tool === 'extend') {
        if (cad.commandStep === 0) { confirmBoundaryEdges(); return; }
        else { cancelCurrentTool(); return; }
      }

      // 7.7 Matchprop and Lengthen: Right-click / Enter finishes tool
      if (cad.tool === 'matchprop' || cad.tool === 'lengthen') {
        cancelCurrentTool();
        return;
      }

      // 7.8 Spline: Right-click / Enter finishes spline fit curve
      if (cad.tool === 'spline') {
        finishSpline(false);
        return;
      }

      // 7.9 Area inquiry: Right-click / Enter outputs final area
      if (cad.tool === 'area') {
        if (cad.commandData.points && cad.commandData.points.length >= 3) {
          const a = polygonArea(cad.commandData.points);
          const p = polygonPerimeter(cad.commandData.points);
          logConsole(`AREA: Final Area = ${a.toFixed(4)} sq. ${cad.settings.units}, Perimeter = ${p.toFixed(4)} ${cad.settings.units}`, 'success');
        }
        cancelCurrentTool();
        return;
      }

      // 7.10 Continuous tools: Right-click / Enter finishes
      if (['xline', 'ray', 'point', 'dimcontinue', 'dimbaseline'].includes(cad.tool)) {
        cancelCurrentTool();
        return;
      }

      // 8. Other active tools: cleanly cancel to select
      if (cad.tool && cad.tool !== 'select') {
        cancelCurrentTool();
        return;
      }

      // 9. Idle in select tool: AutoCAD Enter repeats last executed command!
      if (cad.tool === 'select') {
        if (cad.lastExecutedCommand) {
          logConsole(`Repeating command: ${cad.lastExecutedCommand}`, 'prompt-text');
          executeCommand(cad.lastExecutedCommand);
          return;
        } else if (cad.selectedIds.size > 0) {
          cad.selectedIds.clear();
          updateSelectionUI();
          requestRedraw();
          return;
        }
      }
    }


    function finishPolyline(closed = false) {
      const pts = cad.commandData.points;
      if (pts && pts.length >= 2) {
        recordState('Polyline');
        cad.entities.push(createPolyline(pts.map(p => ({ x: p.x, y: p.y })), closed, cad.activeLayerId));
        logConsole(`PLINE: Created polyline with ${pts.length} vertices${closed ? ' (Closed)' : ''}.`, 'success');
      }
      cad.tool = 'select';
      cad.commandStep = 0;
      cad.commandData = {};
      clearPromptActions();
      updateToolbarActiveState();
      requestRedraw();
    }

    function finishSpline(closed = false) {
      const pts = cad.commandData.fitPoints;
      if (pts && pts.length >= 2) {
        recordState('Spline');
        const spl = createSpline(pts.map(p => ({ x: p.x, y: p.y })), closed, 3, cad.activeLayerId);
        cad.entities.push(spl);
        cad.selectedIds.clear();
        cad.selectedIds.add(spl.id);
        logConsole(`SPLINE: Created spline through ${pts.length} fit points${closed ? ' (Closed)' : ''}.`, 'success');
      }
      cad.tool = 'select';
      cad.commandStep = 0;
      cad.commandData = {};
      clearPromptActions();
      updateToolbarActiveState();
      requestRedraw();
    }

    function executeList() {
      const sel = cad.entities.filter(e => cad.selectedIds.has(e.id));
      if (sel.length === 0) {
        logConsole('LIST: 0 objects selected. Select objects first, then run LIST.', 'prompt-text');
        return;
      }
      logConsole(`=== LIST: ${sel.length} Entity/Entities ===`, 'info');
      sel.forEach(e => {
        const b = getEntityBounds(e);
        logConsole(`[${e.type.toUpperCase()}] Layer: "${e.layer}", ID: ${e.id.slice(0, 8)}`, 'success');
        logConsole(`  Bounds: X[${b.xMin.toFixed(2)}, ${b.xMax.toFixed(2)}] Y[${b.yMin.toFixed(2)}, ${b.yMax.toFixed(2)}]`);
        if (e.type === 'line') {
          const len = Math.hypot(e.x2 - e.x1, e.y2 - e.y1);
          const ang = (Math.atan2(e.y2 - e.y1, e.x2 - e.x1) * 180) / Math.PI;
          logConsole(`  From: (${e.x1.toFixed(2)}, ${e.y1.toFixed(2)}) To: (${e.x2.toFixed(2)}, ${e.y2.toFixed(2)}) Length: ${len.toFixed(4)}, Angle: ${ang.toFixed(2)}°`);
        } else if (e.type === 'circle') {
          logConsole(`  Center: (${e.cx.toFixed(2)}, ${e.cy.toFixed(2)}), Radius: ${e.r.toFixed(4)}, Circumference: ${(2 * Math.PI * e.r).toFixed(4)}, Area: ${(Math.PI * e.r * e.r).toFixed(4)}`);
        } else if (e.type === 'ellipse') {
          logConsole(`  Center: (${e.cx.toFixed(2)}, ${e.cy.toFixed(2)}), Major: ${e.rx.toFixed(4)}, Minor: ${e.ry.toFixed(4)}, Area: ${(Math.PI * e.rx * e.ry).toFixed(4)}`);
        } else if (e.type === 'polyline' && e.points) {
          logConsole(`  Vertices: ${e.points.length}, Closed: ${!!e.closed}, Length: ${pathMetrics(e).length.toFixed(4)}${e.closed ? `, Area: ${pathMetrics(e).area.toFixed(4)}` : ''}`);
        }
      });
    }

    function startDimContinue() {
      const lastDim = [...cad.entities].reverse().find(e => e.type === 'dimension');
      if (!lastDim) {
        logConsole('DIMCONTINUE: No previous dimension found.', 'warning');
        setTool('dimension');
        return;
      }
      cad.tool = 'dimension';
      cad.commandStep = 1;
      cad.commandData = { p1: { x: lastDim.x2, y: lastDim.y2 }, continueFrom: lastDim.id };
      logConsole(`DIMCONTINUE: Continued from (${lastDim.x2.toFixed(2)}, ${lastDim.y2.toFixed(2)}). Specify second extension line origin:`, 'prompt-text');
      updateToolbarActiveState();
      requestRedraw();
    }

    function startDimBaseline() {
      const lastDim = [...cad.entities].reverse().find(e => e.type === 'dimension');
      if (!lastDim) {
        logConsole('DIMBASELINE: No previous dimension found.', 'warning');
        setTool('dimension');
        return;
      }
      cad.tool = 'dimension';
      cad.commandStep = 1;
      cad.commandData = { p1: { x: lastDim.x1, y: lastDim.y1 }, baselineFrom: lastDim.id, offsetDist: (lastDim.offsetDist || 15) + 12 };
      logConsole(`DIMBASELINE: Baseline from (${lastDim.x1.toFixed(2)}, ${lastDim.y1.toFixed(2)}). Specify second extension line origin:`, 'prompt-text');
      updateToolbarActiveState();
      requestRedraw();
    }

    function cancelGripStretch() {
      if (cad.hotGrip && cad.hotGripStartPos) {
        const original=cad.hotGripEntitySnapshot;
        const ent=cad.entities.find(e=>e.id===cad.hotGrip.entId);
        if (original&&ent) {
          const restored=JSON.parse(JSON.stringify(original));
          for (const key of Object.keys(ent)) delete ent[key];
          Object.assign(ent,restored);
        } else applyGripStretch(cad.hotGrip, cad.hotGripStartPos);
        cad.hotGrip = null;
        cad.hotGripStartPos = null;
        cad.hotGripEntitySnapshot = null;
        cad.gripDragMode = false;
        cad.snapOverride = null;
        if (typeof hideOsnapCursorMenu === 'function') hideOsnapCursorMenu();
        clearPromptActions();
        logConsole('*Cancel Grip Stretch*', 'dim');
        requestRedraw();
      }
    }

    // AutoCAD Direct Distance, Coordinate, and Tool Input Handler
    function handleTypedInput(raw) {
      const s = raw.trim();
      if (!s) return false;

      // Temporary Snap Override via Command Input (END, MID, CEN, QUA, INT, PER, TAN, NEA, NOD, NON)
      const snapOverrideMap = {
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
      const upper = s.toUpperCase();
      if (snapOverrideMap[upper]) {
        setSnapOverride(snapOverrideMap[upper]);
        return true;
      }

      // 0. Direct Distance Entry during Hot Grip Stretch
      const numMatch = s.match(/^[-+]?(?:\d+\.?\d*|\.\d+)$/);
      if (numMatch && cad.hotGrip && cad.hotGripStartPos) {
        const val = Math.abs(parseFloat(s));
        let rad = 0;
        if (cad.settings.ortho) {
          const o = ortho(cad.hotGripStartPos.x, cad.hotGripStartPos.y);
          rad = (o.angle * Math.PI) / 180;
        } else {
          rad = Math.atan2(cad.mouse.worldY - cad.hotGripStartPos.y, cad.mouse.worldX - cad.hotGripStartPos.x);
        }
        const target = {
          x: cad.hotGripStartPos.x + val * Math.cos(rad),
          y: cad.hotGripStartPos.y + val * Math.sin(rad)
        };
        applyGripStretch(cad.hotGrip, target, cad.hotGripEntitySnapshot);
        logConsole(`** STRETCH ** Displaced by ${val.toFixed(2)} ${cad.settings.units}.`, 'success');
        cad.hotGrip = null;
        cad.hotGripStartPos = null;
        cad.gripDragMode = false;
        clearPromptActions();
        requestRedraw();
        return true;
      }

      // 1. Handle Erase source prompt in Mirror tool
      if (cad.tool === 'mirror' && cad.commandStep === 2) {
        if (/^y(es)?$/i.test(s)) {
          commitMirrorWithChoice(true);
          return true;
        } else if (/^n(o)?$/i.test(s) || s === '') {
          commitMirrorWithChoice(false);
          return true;
        }
      }

      // Trim & Extend Step 0: Enter for all cutting/boundary edges
      if ((cad.tool === 'trim' || cad.tool === 'extend') && cad.commandStep === 0) {
        if (s === '' || /^a(ll)?$/i.test(s)) {
          if (cad.tool === 'trim') confirmCuttingEdges();
          else confirmBoundaryEdges();
          return true;
        }
      }

      // Fillet Radius input
      if (cad.tool === 'fillet') {
        if(/^p(?:olyline)?$/i.test(s)){cad.commandData.wholePolyline=true;setPromptText('FILLET: Select a polyline or rectangle to round all corners.',[]);return true;}
        if (/^r(?:\s+(.*))?$/i.test(s)) {
          const arg = s.replace(/^r\s*/i, '').trim();
          if (arg) {
            const val = parseFloat(arg);
            if (!isNaN(val) && val >= 0) promptFilletRadius(val);
          } else {
            promptFilletRadius();
          }
          return true;
        } else if (numMatch && cad.commandStep === 0) {
          promptFilletRadius(Math.abs(parseFloat(s)));
          return true;
        }
      }

      // Chamfer Distance input
      if (cad.tool === 'chamfer') {
        if (/^d(?:\s+(.*))?$/i.test(s)) {
          const arg = s.replace(/^d\s*/i, '').trim();
          if (arg) {
            const parts = arg.split(/\s+/).map(p => parseFloat(p)).filter(n => !isNaN(n));
            if (parts.length >= 2) promptChamferDistances(parts[0], parts[1]);
            else if (parts.length === 1) promptChamferDistances(parts[0], parts[0]);
          } else {
            promptChamferDistances();
          }
          return true;
        } else if (numMatch && cad.commandStep === 0) {
          const val = Math.abs(parseFloat(s));
          promptChamferDistances(val, val);
          return true;
        }
      }

      // Lengthen option input
      if (cad.tool === 'lengthen') {
        if (/^de(?:\s+(.*))?$/i.test(s)) {
          const val = parseFloat(s.replace(/^de\s*/i, ''));
          setLengthenMode('delta', !isNaN(val) ? val : undefined);
          return true;
        } else if (/^p(?:\s+(.*))?$/i.test(s)) {
          const val = parseFloat(s.replace(/^p\s*/i, ''));
          setLengthenMode('percent', !isNaN(val) ? val : undefined);
          return true;
        } else if (/^t(?:\s+(.*))?$/i.test(s)) {
          const val = parseFloat(s.replace(/^t\s*/i, ''));
          setLengthenMode('total', !isNaN(val) ? val : undefined);
          return true;
        } else if (numMatch) {
          const val = parseFloat(s);
          setLengthenMode(cad.commandData?.mode || 'delta', val);
          return true;
        }
      }

      // Array option input
      if (cad.tool === 'array') {
        if (cad.commandStep === 0) {
          if (/^r(ect(angular)?)?(?:\s+(.*))?$/i.test(s) || s === '') {
            const rest = s.replace(/^r(ect(angular)?)?\s*/i, '').trim();
            if (rest) {
              const parts = rest.split(/[\s,]+/).map(v => parseFloat(v)).filter(n => !isNaN(n));
              if (parts.length >= 4) {
                executeArrayRectangular(Math.max(1, Math.round(parts[0])), Math.max(1, Math.round(parts[1])), parts[2], parts[3]);
                return true;
              }
            }
            initiateArrayRectangular();
            return true;
          } else if (/^p(olar)?$/i.test(s)) {
            initiateArrayPolar();
            return true;
          }
        } else if (cad.commandData?.arrayType === 'rectangular') {
          if (cad.commandStep === 1) {
            const r = s === '' ? 3 : parseInt(s, 10);
            if (!isNaN(r) && r >= 1) {
              cad.commandData.rows = r;
              cad.commandStep = 2;
              logConsole('ARRAY (Rectangular): Enter number of columns <3>:', 'prompt-text');
              setPromptText('ARRAY Columns <3>:', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
              return true;
            }
          } else if (cad.commandStep === 2) {
            const c = s === '' ? 3 : parseInt(s, 10);
            if (!isNaN(c) && c >= 1) {
              cad.commandData.cols = c;
              cad.commandStep = 3;
              logConsole('ARRAY (Rectangular): Specify distance between rows <50>:', 'prompt-text');
              setPromptText('ARRAY Row spacing <50>:', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
              return true;
            }
          } else if (cad.commandStep === 3) {
            const rs = s === '' ? 50 : parseFloat(s);
            if (!isNaN(rs)) {
              cad.commandData.rowSpacing = rs;
              cad.commandStep = 4;
              logConsole('ARRAY (Rectangular): Specify distance between columns <50>:', 'prompt-text');
              setPromptText('ARRAY Column spacing <50>:', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
              return true;
            }
          } else if (cad.commandStep === 4) {
            const cs = s === '' ? 50 : parseFloat(s);
            if (!isNaN(cs)) {
              cad.commandData.colSpacing = cs;
              executeArrayRectangular(cad.commandData.rows, cad.commandData.cols, cad.commandData.rowSpacing, cad.commandData.colSpacing);
              return true;
            }
          }
        } else if (cad.commandData?.arrayType === 'polar') {
          if (cad.commandStep === 2 && (numMatch || s === '')) {
            const cnt = s === '' ? 6 : parseInt(s, 10);
            if (cnt >= 2) {
              cad.commandData.count = cnt;
              cad.commandStep = 3;
              logConsole(`ARRAY: Angle to fill <${cad.commandData.fillAngle || 360}>:`, 'prompt-text');
              return true;
            }
          } else if (cad.commandStep === 3 && (numMatch || s === '')) {
            const ang = s === '' ? 360 : parseFloat(s);
            cad.commandData.fillAngle = ang;
            cad.commandStep = 4;
            logConsole('ARRAY: Rotate arrayed items? [Yes/No] <Y>:', 'prompt-text');
            return true;
          } else if (cad.commandStep === 4) {
            const rot = !/^n(o)?$/i.test(s);
            executeArrayPolar(rot);
            return true;
          }
        }
      }

      // Align scale choice input
      if (cad.tool === 'align' && cad.commandStep === 4) {
        if (/^y(es)?$/i.test(s)) {
          executeAlign(true);
          return true;
        } else if (/^n(o)?$/i.test(s) || s === '') {
          executeAlign(false);
          return true;
        }
      }

      // Break at first point input (@)
      if (cad.tool === 'break' && cad.commandStep === 1 && s === '@') {
        const res = breakEntity(cad.commandData.target, cad.commandData.p1, cad.commandData.p1);
        if (res) {
          recordState('Break');
          if (res.added) cad.entities.push(...res.added);
          logConsole('BREAK: Entity broken at point.', 'success');
          requestRedraw();
        }
        cancelCurrentTool();
        return true;
      }

      // 2. Finish selection on Enter/Space
      if (cad.toolPhase === 'SELECT_OBJECTS') {
        confirmObjectSelection();
        return true;
      }

      // 3. Finish / Close Polyline
      if (cad.tool === 'polyline' && cad.commandStep >= 1) {
        if (/^c(lose)?$/i.test(s)) {
          finishPolyline(true);
          return true;
        }
      }

      // 3.1 Spline Finish / Close
      if (cad.tool === 'spline' && cad.commandStep >= 2) {
        if (/^c(lose)?$/i.test(s)) {
          finishSpline(true);
          return true;
        } else if (/^f(inish)?$/i.test(s) || s === '') {
          finishSpline(false);
          return true;
        }
      }

      // 3.2 Polygon Sides Input
      if (cad.tool === 'polygon' && cad.commandStep === 0 && numMatch) {
        const sides = Math.max(3, Math.min(1024, parseInt(s, 10)));
        cad.commandData.sides = sides;
        logConsole(`POLYGON: Number of sides set to ${sides}. Specify center point:`, 'prompt-text');
        return true;
      }

      // 3.3 Area Finish on Enter
      if (cad.tool === 'area' && s === '' && cad.commandData.points && cad.commandData.points.length >= 3) {
        const a = polygonArea(cad.commandData.points);
        const p = polygonPerimeter(cad.commandData.points);
        logConsole(`AREA: Final Area = ${a.toFixed(4)} sq. ${cad.settings.units}, Perimeter = ${p.toFixed(4)} ${cad.settings.units}`, 'success');
        cancelCurrentTool();
        return true;
      }

      // 4. Circle Radius Input
      if (numMatch && cad.tool === 'circle' && cad.commandStep === 1) {
        const r = Math.abs(parseFloat(s));
        const cp = cad.commandData.center;
        if (cp && r > 0) {
          recordState('Circle');
          cad.entities.push(createCircle(cp.x, cp.y, r));
          logConsole(`CIRCLE: Created circle with radius ${r.toFixed(2)} ${cad.settings.units}.`, 'success');
          cancelCurrentTool();
          requestRedraw();
          return true;
        }
      }

      // 5. Offset Distance Input
      if (numMatch && cad.tool === 'offset' && cad.commandStep === 0) {
        const off = Math.abs(parseFloat(s));
        if (off > 0) {
          cad.commandData.offsetDist = off;
          cad.commandStep = 1;
          logConsole(`OFFSET: Distance set to ${off.toFixed(2)} ${cad.settings.units}. Select object to offset:`, 'prompt-text');
          setPromptText('Select object to offset:', [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
          requestRedraw();
          return true;
        }
      }

      // 6. Direct Distance Entry (Lines, Polylines, Mirror, Move, Copy, Stretch)
      // Works in BOTH Ortho mode and Freehand cursor angle
      if (numMatch && cad.commandStep >= 1) {
        const val = Math.abs(parseFloat(s));
        const last = cad.commandData.p1 || (cad.commandData.points ? cad.commandData.points[cad.commandData.points.length - 1] : cad.commandData.basePoint);
        if (last) {
          let rad = 0;
          if (cad.settings.ortho) {
            const o = ortho(last.x, last.y);
            rad = (o.angle * Math.PI) / 180;
          } else {
            // Angle pointing toward current mouse cursor
            rad = Math.atan2(cad.mouse.worldY - last.y, cad.mouse.worldX - last.x);
          }
          const target = { x: last.x + val * Math.cos(rad), y: last.y + val * Math.sin(rad) };

          if (cad.tool === 'line') {
            recordState('Line');
            cad.entities.push(createLine(last.x, last.y, target.x, target.y));
            cad.lastPoint = target;
            cancelCurrentTool();
            logConsole(`LINE: Added segment length ${val.toFixed(2)} ${cad.settings.units}.`, 'success');
            requestRedraw();
            return true;
          } else if (cad.tool === 'polyline') {
            cad.commandData.points.push(target);
            cad.commandStep = cad.commandData.points.length;
            logConsole(`PLINE: Added vertex distance ${val.toFixed(2)} ${cad.settings.units}.`, 'success');
            requestRedraw();
            return true;
          } else if (cad.tool === 'mirror') {
            cad.commandData.p2 = target;
            cad.commandStep = 2;
            logConsole('MIRROR: Erase source objects? [Yes/No] <N>:', 'prompt-text');
            setPromptText('Erase source objects?', [
              { label: 'No (Keep / Copy)', callback: () => commitMirrorWithChoice(false) },
              { label: 'Yes (Erase / Move)', callback: () => commitMirrorWithChoice(true) }
            ]);
            requestRedraw();
            return true;
          } else if (cad.tool === 'move' && cad.commandStep === 2) {
            recordState('Move');
            const dx = target.x - last.x, dy = target.y - last.y;
            cad.selectedIds.forEach(id => {
              const ent = cad.entities.find(e => e.id === id);
              if (ent) translateEntity(ent, dx, dy);
            });
            logConsole(`MOVE: Displaced objects by (${dx.toFixed(2)}, ${dy.toFixed(2)}).`, 'success');
            cancelCurrentTool();
            requestRedraw();
            return true;
          } else if (cad.tool === 'copy' && cad.commandStep === 2) {
            recordState('Copy');
            const dx = target.x - last.x, dy = target.y - last.y;
            const newIds = new Set();
            cad.selectedIds.forEach(id => {
              const ent = cad.entities.find(e => e.id === id);
              if (ent) {
                const clone = JSON.parse(JSON.stringify(ent));
                clone.id = uid();
                translateEntity(clone, dx, dy);
                cad.entities.push(clone);
                newIds.add(clone.id);
              }
            });
            cad.selectedIds = newIds;
            logConsole(`COPY: Created duplicates at (${dx.toFixed(2)}, ${dy.toFixed(2)}).`, 'success');
            cancelCurrentTool();
            requestRedraw();
            return true;
          } else if (cad.tool === 'stretch' && cad.commandStep === 3) {
            recordState('Stretch');
            const dx = target.x - last.x, dy = target.y - last.y;
            const b = cad.commandData.box;
            if (b) stretchEntities(cad.entities, b.minX, b.minY, b.maxX, b.maxY, dx, dy);
            logConsole(`STRETCH: Displaced enclosed vertices by (${dx.toFixed(2)}, ${dy.toFixed(2)}).`, 'success');
            cancelCurrentTool();
            requestRedraw();
            return true;
          }
        }
      }

      // 7. Universal Coordinate Entry: #x,y, @dx,dy, @d<a, or x,y
      const ref = cad.commandData.p1 || (cad.commandData.points?.length ? cad.commandData.points[cad.commandData.points.length - 1] : cad.commandData.basePoint) || cad.lastPoint;
      const parsedCoord = parseCoordinateInput(s, ref);
      if (parsedCoord) {
        const { x, y } = parsedCoord;
        cad.lastPoint = { x, y };

        if (cad.tool === 'block' && cad.toolPhase === 'PICK_BASE_POINT') {
          finishBlockBasePointPick({ x, y });
          return true;
        }
        if (cad.tool === 'stretch' && cad.commandStep === 3) {
          const last = cad.commandData.basePoint || { x: 0, y: 0 };
          recordState('Stretch');
          const dx = x - last.x, dy = y - last.y;
          const b = cad.commandData.box;
          if (b) stretchEntities(cad.entities, b.minX, b.minY, b.maxX, b.maxY, dx, dy);
          logConsole(`STRETCH: Displaced enclosed vertices by (${dx.toFixed(2)}, ${dy.toFixed(2)}).`, 'success');
          cancelCurrentTool();
          requestRedraw();
          return true;
        }
        if (cad.tool === 'line') {
          if (cad.commandStep === 0) {
            cad.commandData.p1 = { x, y };
            cad.commandStep = 1;
            logConsole(`LINE: From (${x.toFixed(2)}, ${y.toFixed(2)}). Specify next point:`, 'prompt-text');
          } else {
            const last = cad.commandData.p1;
            recordState('Line');
            cad.entities.push(createLine(last.x, last.y, x, y));
            cad.lastPoint = { x, y };
            cancelCurrentTool();
            logConsole(`LINE: Point (${x.toFixed(2)}, ${y.toFixed(2)}) entered.`, 'success');
          }
          requestRedraw();
          return true;
        }
        if (cad.tool === 'polyline') {
          if (cad.commandStep === 0) {
            cad.commandData.points = [{ x, y }];
            cad.commandStep = 1;
            logConsole(`PLINE: Start point (${x.toFixed(2)}, ${y.toFixed(2)}). Specify next point:`, 'prompt-text');
          } else {
            cad.commandData.points.push({ x, y });
            cad.commandStep = cad.commandData.points.length;
            logConsole(`PLINE: Point (${x.toFixed(2)}, ${y.toFixed(2)}) entered.`, 'success');
          }
          requestRedraw();
          return true;
        }
        if (cad.tool === 'rectangle') {
          if (cad.commandStep === 0) {
            cad.commandData.p1 = {x,y}; cad.commandStep = 1;
            logConsole('RECTANGLE: Specify opposite corner:', 'prompt-text');
          } else {
            const a=cad.commandData.p1;
            if (Math.abs(x-a.x)<1e-12 || Math.abs(y-a.y)<1e-12) return true;
            recordState('Rectangle');
            cad.entities.push(createRectangle(Math.min(a.x,x),Math.min(a.y,y),Math.abs(x-a.x),Math.abs(y-a.y)));
            cancelCurrentTool(); logConsole('RECTANGLE: Created.', 'success');
          }
          requestRedraw(); return true;
        }
        if (cad.tool === 'circle') {
          if (cad.commandStep === 0) {
            cad.commandData.center = { x, y };
            cad.commandStep = 1;
            logConsole('CIRCLE: Specify radius:', 'prompt-text');
          } else {
            const c = cad.commandData.center;
            const r = dist(c.x, c.y, x, y);
            recordState('Circle');
            cad.entities.push(createCircle(c.x, c.y, r));
            logConsole(`CIRCLE: Created circle with radius ${r.toFixed(2)}.`, 'success');
            cancelCurrentTool();
          }
          requestRedraw();
          return true;
        }
        if (cad.tool === 'point') {
          recordState('Point');
          const pt = createPoint(x, y, cad.activeLayerId);
          cad.entities.push(pt);
          logConsole(`POINT: Point placed at (${x.toFixed(2)}, ${y.toFixed(2)}).`, 'success');
          cancelCurrentTool();
          requestRedraw();
          return true;
        }
        if (cad.tool === 'spline') {
          if (!cad.commandData.fitPoints) cad.commandData.fitPoints = [];
          cad.commandData.fitPoints.push({ x, y });
          cad.commandStep = cad.commandData.fitPoints.length;
          logConsole(`SPLINE: Fit point ${cad.commandStep} entered (${x.toFixed(2)}, ${y.toFixed(2)}).`, 'prompt-text');
          requestRedraw();
          return true;
        }
        if (cad.tool === 'xline' || cad.tool === 'ray') {
          if (cad.commandStep === 0) {
            cad.commandData.base = { x, y };
            cad.commandStep = 1;
            logConsole(`${cad.tool.toUpperCase()}: Base point set. Specify through-point:`, 'prompt-text');
          } else {
            const b = cad.commandData.base;
            const dx = x - b.x, dy = y - b.y;
            if (cad.tool === 'xline') cad.entities.push(createXLine(b.x, b.y, dx, dy, cad.activeLayerId));
            else cad.entities.push(createRay(b.x, b.y, dx, dy, cad.activeLayerId));
            logConsole(`${cad.tool.toUpperCase()}: Created.`, 'success');
            cancelCurrentTool();
          }
          requestRedraw();
          return true;
        }
        if (cad.tool === 'dist') {
          if (cad.commandStep === 0) {
            cad.commandData.p1 = { x, y };
            cad.commandStep = 1;
            logConsole(`DIST: First point (${x.toFixed(4)}, ${y.toFixed(4)}). Specify second point:`, 'prompt-text');
          } else {
            const p1 = cad.commandData.p1;
            const d = Math.hypot(x - p1.x, y - p1.y);
            const dx = x - p1.x, dy = y - p1.y;
            let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
            if (deg < 0) deg += 360;
            logConsole(`DIST: Distance = ${d.toFixed(4)} ${cad.settings.units}, Angle = ${deg.toFixed(2)}°, Delta X = ${dx.toFixed(4)}, Delta Y = ${dy.toFixed(4)}`, 'success');
            cancelCurrentTool();
          }
          requestRedraw();
          return true;
        }
        if (cad.tool === 'id') {
          logConsole(`ID: X = ${x.toFixed(4)} ${cad.settings.units}, Y = ${y.toFixed(4)} ${cad.settings.units}, Z = 0.0000`, 'success');
          cancelCurrentTool();
          requestRedraw();
          return true;
        }
      }


      return false;
    }


    function isModalOpen() {
      const ids = [
        'modalSteelLibrary', 'modalUnits', 'modalImport', 'modalDWGHelp',
        'modalCreateBlock', 'modalInsertBlock', 'modalExportPNG', 'modalOsnapSettings', 'modalDimStyle'
      ];
      return ids.some(id => {
        const el = document.getElementById(id);
        return el && el.style.display && el.style.display !== 'none';
      });
    }

    function closeAllModals() {
      const ids = [
        'modalSteelLibrary', 'modalUnits', 'modalImport', 'modalDWGHelp',
        'modalCreateBlock', 'modalInsertBlock', 'modalExportPNG', 'modalOsnapSettings', 'modalDimStyle'
      ];
      ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
      });
      if (cad.tool === 'block') {
        cad.blockModalCache = null;
        cad.blockSubMode = null;
        cancelCurrentTool();
      }
    }

    function getCommandSuggestions(prefix) {
      if (!prefix) return [];
      const dict = [
        { code: 'L', name: 'LINE' },
        { code: 'PL', name: 'PLINE' },
        { code: 'REC', name: 'RECTANGLE' },
        { code: 'C', name: 'CIRCLE' },
        { code: 'A', name: 'ARC' },
        { code: 'H', name: 'HATCH' },
        { code: 'O', name: 'OFFSET' },
        { code: 'M', name: 'MOVE' },
        { code: 'CO', name: 'COPY' },
        { code: 'RO', name: 'ROTATE' },
        { code: 'MI', name: 'MIRROR' },
        { code: 'SC', name: 'SCALE' },
        { code: 'TR', name: 'TRIM' },
        { code: 'EX', name: 'EXTEND' },
        { code: 'F', name: 'FILLET' },
        { code: 'CHA', name: 'CHAMFER' },
        { code: 'AR', name: 'ARRAY' },
        { code: 'S', name: 'STRETCH' },
        { code: 'BR', name: 'BREAK' },
        { code: 'J', name: 'JOIN' },
        { code: 'LEN', name: 'LENGTHEN' },
        { code: 'MA', name: 'MATCHPROP' },
        { code: 'AL', name: 'ALIGN' },
        { code: 'X', name: 'EXPLODE' },
        { code: 'E', name: 'ERASE' },
        { code: 'B', name: 'BLOCK' },
        { code: 'I', name: 'INSERT' },
        { code: 'STL', name: 'STEEL' },
        { code: 'UNITS', name: 'UNITS' },
        { code: 'LTSCALE', name: 'LINETYPE SCALE (LTS)' },
        { code: 'LTS', name: 'LINETYPE SCALE' },
        { code: 'OSNAP', name: 'DSETTINGS' },
        { code: 'DS', name: 'DSETTINGS' },
        { code: 'DIM', name: 'DIMALIGNED' },
        { code: 'DRA', name: 'DIMRAD' },
        { code: 'DDI', name: 'DIMDIA' },
        { code: 'DAN', name: 'DIMANGULAR' },
        { code: 'DCO', name: 'DIMCONTINUE' },
        { code: 'DBA', name: 'DIMBASELINE' },
        { code: 'DOR', name: 'DIMORDINATE' },
        { code: 'DAR', name: 'DIMARC' },
        { code: 'EL', name: 'ELLIPSE' },
        { code: 'SPL', name: 'SPLINE' },
        { code: 'POL', name: 'POLYGON' },
        { code: 'XL', name: 'XLINE' },
        { code: 'RAY', name: 'RAY' },
        { code: 'PO', name: 'POINT' },
        { code: 'DI', name: 'DIST' },
        { code: 'AA', name: 'AREA' },
        { code: 'LI', name: 'LIST' },
        { code: 'ID', name: 'ID' },
        { code: 'DIV', name: 'DIVIDE' },
        { code: 'ME', name: 'MEASURE' },
        { code: 'POLAR', name: 'POLAR TRACKING' },
        { code: 'T', name: 'TEXT' },
        { code: 'U', name: 'UNDO' },
        { code: 'REDO', name: 'REDO' },
        { code: 'Z', name: 'ZOOM' },
        { code: 'DXF', name: 'EXPORT DXF' },
        { code: 'SVG', name: 'EXPORT SVG' },
        { code: 'PNG', name: 'EXPORT PNG' },
        { code: 'PRINT', name: 'PRINT' },
        { code: 'THEME', name: 'THEME' },
        { code: 'IMPORT', name: 'IMPORT' }
      ];

      return dict
        .filter(c => c.code.startsWith(prefix) || c.name.startsWith(prefix))
        .map(c => `${c.code} [${c.name}]`)
        .slice(0, 3);
    }

    function updateDynamicInputHud() {
      const dynHud = document.getElementById('dynamicInputHud');
      const dynPrompt = document.getElementById('dynPrompt');
      const dynVal = document.getElementById('dynVal');
      const dynHint = document.getElementById('dynHint');
      const cmdInput = document.getElementById('cmdInput');
      if (!dynHud || !cmdInput) return;

      const val = cmdInput.value;
      if (!val) {
        dynHud.style.display = 'none';
        return;
      }

      let promptText = 'Command:';
      let hintText = '';

      if (cad.tool !== 'select' && cad.commandStep >= 1) {
        if (cad.tool === 'line' || cad.tool === 'polyline' || cad.tool === 'move' || cad.tool === 'copy' || cad.tool === 'offset') {
          promptText = 'Distance / Point:';
          hintText = '[Enter / Space]';
        } else if (cad.tool === 'circle') {
          promptText = 'Radius:';
          hintText = '[Enter / Space]';
        } else if (cad.tool === 'rotate') {
          promptText = 'Rotation Angle:';
          hintText = '[Enter degrees]';
        } else if (cad.tool === 'scale') {
          promptText = 'Scale Factor:';
          hintText = '[Enter factor]';
        } else if (cad.tool === 'mirror' && cad.commandStep === 2) {
          promptText = 'Erase Source? (Y/N):';
          hintText = '[Y=Yes, N=No]';
        }
      } else {
        const u = val.toUpperCase();
        const matches = getCommandSuggestions(u);
        if (matches.length > 0) {
          hintText = matches.join(' | ');
        }
      }

      if (dynPrompt) dynPrompt.textContent = promptText;
      if (dynVal) dynVal.textContent = val;
      if (dynHint) dynHint.textContent = hintText ? ` (${hintText})` : '';

      dynHud.style.display = 'flex';
      dynHud.style.left = `${cad.mouse.screenX + 16}px`;
      dynHud.style.top = `${cad.mouse.screenY + 18}px`;
    }

    function executeCommand(val) {
      if (!val) return;
      val = val.trim();
      if (!val) return;
      logConsole(`Command: ${val}`);

      if (!(cad.tool === 'fillet' && /^(p|polyline)$/i.test(val)) && handleWorkflowCommand(val)) return;

      // 1. Tool-specific input handler (mirror prompt, polyline close, distance, coordinate)
      if (handleTypedInput(val)) {
        return;
      }

      // 2. Command Aliases
      const u = val.toUpperCase();
      cad.lastExecutedCommand = u;

      if (u === 'L' || u === 'LINE') setTool('line');
      else if (u === 'PL' || u === 'PLINE' || u === 'POLYLINE') setTool('polyline');
      else if (u === 'REC' || u === 'RECT' || u === 'RECTANGLE') setTool('rectangle');
      else if (u === 'C' || u === 'CIRCLE') setTool('circle');
      else if (u === 'A' || u === 'ARC') setTool('arc');
      else if (u === 'EL' || u === 'ELLIPSE') setTool('ellipse');
      else if (u === 'SPL' || u === 'SPLINE') setTool('spline');
      else if (u === 'POL' || u === 'POLYGON') setTool('polygon');
      else if (u === 'XL' || u === 'XLINE') setTool('xline');
      else if (u === 'RAY') setTool('ray');
      else if (u === 'PO' || u === 'POINT') setTool('point');
      else if (u.startsWith('PDMODE')) {
        const parts = val.trim().split(/\s+/);
        if (parts.length > 1) {
          const mode = parseInt(parts[1], 10);
          if (!isNaN(mode)) {
            cad.settings.pdmode = mode;
            logConsole(`PDMODE: Point display mode set to ${mode}.`, 'success');
            requestRedraw();
            return;
          }
        }
        const input = prompt('Enter new value for PDMODE <0, 1, 2, 3, 4, 32..36, 64..68, 96..100>:', String(cad.settings.pdmode ?? 34));
        if (input !== null) {
          cad.settings.pdmode = parseInt(input, 10) || 0;
          logConsole(`PDMODE: Point display mode set to ${cad.settings.pdmode}.`, 'success');
          requestRedraw();
        }
        return;
      }
      else if (u.startsWith('PDSIZE')) {
        const parts = val.trim().split(/\s+/);
        if (parts.length > 1) {
          const sz = parseFloat(parts[1]);
          if (!isNaN(sz)) {
            cad.settings.pdsize = sz;
            logConsole(`PDSIZE: Point display size set to ${sz}.`, 'success');
            requestRedraw();
            return;
          }
        }
        const input = prompt('Enter new value for PDSIZE:', String(cad.settings.pdsize ?? 5));
        if (input !== null) {
          cad.settings.pdsize = parseFloat(input) || 5;
          logConsole(`PDSIZE: Point display size set to ${cad.settings.pdsize}.`, 'success');
          requestRedraw();
        }
        return;
      }
      else if (u === 'H' || u === 'HATCH' || u === 'BHATCH') setTool('hatch');
      else if (u === 'O' || u === 'OFFSET') setTool('offset');
      else if (u === 'M' || u === 'MOVE') setTool('move');
      else if (u === 'CO' || u === 'CP' || u === 'COPY') setTool('copy');
      else if (u === 'RO' || u === 'ROTATE') setTool('rotate');
      else if (u === 'MI' || u === 'MIRROR') setTool('mirror');
      else if (u === 'SC' || u === 'SCALE') setTool('scale');
      else if (u === 'TR' || u === 'TRIM') setTool('trim');
      else if (u === 'EX' || u === 'EXTEND') setTool('extend');
      else if (u === 'F' || u === 'FILLET') setTool('fillet');
      else if (u === 'CHA' || u === 'CHAMFER') setTool('chamfer');
      else if (u === 'AR' || u === 'ARRAY') setTool('array');
      else if (u === 'ARRAYRECT') {
        if (cad.selectedIds.size === 0) {
          cad.commandData = { arrayType: 'rectangular' };
          startModifyTool('array');
        } else {
          executeArrayRectangular();
        }
      }
      else if (u === 'ARRAYPOLAR') {
        if (cad.selectedIds.size === 0) {
          cad.commandData = { arrayType: 'polar' };
          startModifyTool('array');
        } else {
          initiateArrayPolar();
        }
      }
      else if (u === 'S' || u === 'STRETCH') setTool('stretch');
      else if (u === 'BR' || u === 'BREAK') setTool('break');
      else if (u === 'J' || u === 'JOIN') setTool('join');
      else if (u === 'LEN' || u === 'LENGTHEN') setTool('lengthen');
      else if (u === 'MA' || u === 'MATCHPROP') setTool('matchprop');
      else if (u === 'AL' || u === 'ALIGN') setTool('align');
      else if (u === 'X' || u === 'EXPLODE') setTool('explode');
      else if (u === 'E' || u === 'DEL' || u === 'DELETE' || u === 'ERASE') setTool('delete');

      else if (u === 'B' || u === 'BLOCK' || u === 'BMAKE') openCreateBlockModal();
      else if (u === 'I' || u === 'INSERT' || u === 'DDINSERT') openInsertBlockModal();
      else if (u.startsWith('UNITS') || u.startsWith('DDUNITS') || u.startsWith('-UNITS') || u.startsWith('UNIT') || u.startsWith('-DWGUNITS')) {
        const parts = val.trim().split(/\s+/);
        if (parts.length > 1) {
          const arg = parts[1].toLowerCase();
          const validUnits = ['mm', 'm', 'in', 'ft', 'unitless'];
          const matched = validUnits.find(vu => vu === arg || vu.startsWith(arg));
          if (matched) {
            convertDrawingUnits(matched, true);
            return;
          }
        }
        openUnitsModal();
      }
      else if (u === 'IMPORT' || u === 'OPEN' || u === 'DXFIN') document.getElementById('modalImport').style.display = 'flex';
      else if (u === 'EXPORT' || u === 'DXFOUT') exportDXF();
      else if (u === 'DXF') exportDXF();
      else if (u === 'SVG') exportSVG();
      else if (u === 'PNG') openExportPNGModal();
      else if (u === 'PRINT' || u === 'PLOT') openExportPNGModal();
      else if (u === 'OSNAP' || u === 'DS' || u === 'DSETTINGS' || u === 'SE') openOsnapSettingsModal();
      else if (u === 'OTRACK' || u === 'AUTOTRACK' || u === 'TRACK' || u === 'TRACKING') {
        cad.settings.otrack = !cad.settings.otrack;
        document.getElementById('btnToggleOtrack')?.classList.toggle('active', cad.settings.otrack);
        logConsole(`AUTOSNAP TRACKING (OTRACK): ${cad.settings.otrack ? 'ON' : 'OFF'}`, 'info');
        if (!cad.settings.otrack) {
          cad.trackedPoints = [];
          cad.activeTrackingSnap = null;
        }
        requestRedraw();
      }
      else if (['END', 'MID', 'CEN', 'GCEN', 'QUA', 'INT', 'PER', 'TAN', 'NEA', 'NOD', 'NON', 'NONE'].includes(u)) setSnapOverride(u);
      else if (u === 'DIM' || u === 'DIMALIGNED' || u === 'DAL') setTool('dimension');
      else if (u === 'DLI' || u === 'DIMLIN' || u === 'DIMLINEAR') setTool('dimlin');
      else if (u === 'DRA' || u === 'DIMRAD' || u === 'DIMRADIUS') setTool('dimrad');
      else if (u === 'DDI' || u === 'DIMDIA' || u === 'DIMDIAMETER') setTool('dimdia');
      else if (u === 'DAN' || u === 'DIMANGULAR' || u === 'DIMANG') setTool('dimangular');
      else if (u === 'DCO' || u === 'DIMCONTINUE') startDimContinue();
      else if (u === 'DBA' || u === 'DIMBASELINE') startDimBaseline();
      else if (u === 'DOR' || u === 'DIMORDINATE' || u === 'DIMORD') setTool('dimordinate');
      else if (u === 'DAR' || u === 'DIMARC' || u === 'DIMARCLENGTH') setTool('dimarc');
      else if (u === 'DI' || u === 'DIST') setTool('dist');
      else if (u === 'AA' || u === 'AREA') setTool('area');
      else if (u === 'LI' || u === 'LIST') executeList();
      else if (u === 'ID') setTool('id');
      else if (u === 'DIV' || u === 'DIVIDE') setTool('divide');
      else if (u === 'ME' || u === 'MEASURE') setTool('measure');
      else if (u === 'POLAR' || u === 'F10') {
        cad.settings.polar = !cad.settings.polar;
        document.getElementById('btnTogglePolar')?.classList.toggle('active', cad.settings.polar);
        logConsole(`POLAR TRACKING (F10): ${cad.settings.polar ? 'ON' : 'OFF'} (Angle: ${cad.settings.polarAngle || 45}°)`, 'info');
        requestRedraw();
      }
      else if (u.startsWith('POLARANG')) {
        const parts = val.trim().split(/\s+/);
        if (parts.length > 1) {
          const ang = parseFloat(parts[1]);
          if (!isNaN(ang) && ang > 0) {
            cad.settings.polarAngle = ang;
            logConsole(`POLARANG: Polar tracking increment set to ${ang}°.`, 'success');
            requestRedraw();
            return;
          }
        }
        const input = prompt('Enter polar angle increment <45>:', String(cad.settings.polarAngle || 45));
        if (input !== null) {
          cad.settings.polarAngle = parseFloat(input) || 45;
          logConsole(`POLARANG: Polar tracking increment set to ${cad.settings.polarAngle}°.`, 'success');
        }
        return;
      }
      else if (u === 'LEADER' || u === 'MLEADER' || u === 'LD' || u === 'LEAD') setTool('leader');
      else if (u === 'DIMSTYLE' || u === 'DDIM' || u === 'D' || u === 'STYLE' || u === 'MLEADERSTYLE') openDimStyleModal();
      else if (u === 'T' || u === 'TEXT' || u === 'MTEXT' || u === 'DT') setTool('text');
      else if (u === 'U' || u === 'UNDO') undo();
      else if (u === 'REDO') redo();
      else if (u === 'Z' || u === 'ZOOM' || u === 'ZE') zoomExtents();
      else if (u === 'THEME' || u === 'LIGHT' || u === 'DARK') toggleTheme();
      else if (u === 'CLEANSCREEN' || u === 'CLEAN' || u === 'FULLSCREEN' || u === 'MAXCANVAS') toggleCleanScreen();
      else if (u === 'PROPERTIES' || u === 'PROPS' || u === 'SIDEBAR' || u === 'PANELS') {
        toggleRightSidebar(true);
        switchSidebarTab('tabProperties');
      }
      else if (u === 'LAYERS' || u === 'LAYER' || u === 'LA') {
        toggleRightSidebar(true);
        switchSidebarTab('tabLayers');
      }
      else if (u.startsWith('LTSCALE') || u.startsWith('LTS')) {
        const parts = val.trim().split(/\s+/);
        if (parts.length > 1) {
          const num = parseFloat(parts[1]);
          if (!isNaN(num) && num > 0) {
            cad.settings.ltscale = num;
            cad.activeLineTypeScale = num;
            const inEl = document.getElementById('activeLtScaleInput');
            if (inEl) inEl.value = num;
            logConsole(`LTSCALE: Global linetype scale set to ${num}.`, 'success');
            requestRedraw();
            return;
          }
        }
        const promptVal = prompt('Enter new linetype scale factor <1.0>:', cad.settings.ltscale || 1.0);
        if (promptVal) {
          const num = parseFloat(promptVal);
          if (!isNaN(num) && num > 0) {
            cad.settings.ltscale = num;
            cad.activeLineTypeScale = num;
            const inEl = document.getElementById('activeLtScaleInput');
            if (inEl) inEl.value = num;
            logConsole(`LTSCALE: Global linetype scale set to ${num}.`, 'success');
            requestRedraw();
          }
        }
        return;
      }
      else if (u === 'TOOLBAR') toggleLeftToolbar();
      else if (u === 'PAN' || u === 'P') logConsole('Pan: Click and drag with Middle Mouse or hold Spacebar + Left Mouse Drag.', 'info');
      else if (u === 'HELP' || u === '?') {
        logConsole('Available Commands: LINE (L), PLINE (PL), RECTANGLE (REC), CIRCLE (C), ARC (A), HATCH (H), OFFSET (O), MOVE (M), COPY (CO), ROTATE (RO), MIRROR (MI), SCALE (SC), EXPLODE (X), ERASE (E), BLOCK (B), INSERT (I), STEEL (STL), UNITS, OSNAP (DS), LTSCALE (LTS), PROPERTIES (Ctrl+1), CLEANSCREEN (Ctrl+0), DIM, DRA, DDI, TEXT (T), UNDO (U), REDO, ZOOM (Z), THEME, PNG, DXF, SVG, IMPORT', 'prompt-text');
      } else {
        logConsole(`Unknown command "${val}". Type HELP for a list of commands, or L, C, REC, M, CO, MI, STL, UNITS, OSNAP...`, 'error');
      }
    }


// Expose on window for tests and UI callbacks
if (typeof window !== 'undefined') {
  const g = window as any;
  g.MODIFY_TOOLS = MODIFY_TOOLS;
  g.setTool = setTool;
  g.startModifyTool = startModifyTool;
  g.confirmObjectSelection = confirmObjectSelection;
  g.initiateToolExecution = initiateToolExecution;
  g.cancelCurrentTool = cancelCurrentTool;
  g.executeExplode = executeExplode;
  g.executeCommand = executeCommand;
  g.handleTypedInput = handleTypedInput;
  g.getCommandSuggestions = getCommandSuggestions;
  g.handleRightClickEnter = handleRightClickEnter;
  g.openCreateBlockModal = openCreateBlockModal;
  g.updateBlockModalUI = updateBlockModalUI;
  g.startSelectBlockObjects = startSelectBlockObjects;
  g.finishBlockObjectSelection = finishBlockObjectSelection;
  g.startPickBlockBasePoint = startPickBlockBasePoint;
  g.finishBlockBasePointPick = finishBlockBasePointPick;
  g.restoreCreateBlockModal = restoreCreateBlockModal;
  g.closeCreateBlockModal = closeCreateBlockModal;
  g.confirmCreateBlock = confirmCreateBlock;
  g.openInsertBlockModal = openInsertBlockModal;
  g.closeInsertBlockModal = closeInsertBlockModal;
  g.confirmInsertBlock = confirmInsertBlock;
  g.openHatchOptionsBar = openHatchOptionsBar;
  g.hideHatchOptionsBar = hideHatchOptionsBar;
  g.applyHatchToSelection = applyHatchToSelection;
  g.finishHatchSession = finishHatchSession;
  g.cancelHatchSession = cancelHatchSession;
  g.updateToolbarActiveState = updateToolbarActiveState;
  g.executeModifyCommit = executeModifyCommit;
  g.commitMirrorWithChoice = commitMirrorWithChoice;
  g.finishPolyline = finishPolyline;
  g.cancelGripStretch = cancelGripStretch;
  g.isModalOpen = isModalOpen;
  g.closeAllModals = closeAllModals;
  g.updateDynamicInputHud = updateDynamicInputHud;
  g.executeArrayRectangular = executeArrayRectangular;
  g.initiateArrayPolar = initiateArrayPolar;
  g.executeArrayPolar = executeArrayPolar;
  g.executeAlign = executeAlign;
  g.confirmCuttingEdges = confirmCuttingEdges;
  g.confirmBoundaryEdges = confirmBoundaryEdges;
  g.promptFilletRadius = promptFilletRadius;
  g.promptChamferDistances = promptChamferDistances;
  g.setLengthenMode = setLengthenMode;
  g.finishSpline = finishSpline;
  g.executeList = executeList;
  g.startDimContinue = startDimContinue;
  g.startDimBaseline = startDimBaseline;
}

export {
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
  setLengthenMode,
  finishSpline,
  executeList,
  startDimContinue,
  startDimBaseline
};


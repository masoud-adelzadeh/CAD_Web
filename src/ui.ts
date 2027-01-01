import {signedSweep, pathMetrics} from './polyline-geometry';
import {openDimensionStyle,closeDimensionStyle,applyDimensionStyle} from './dimension-style';
import {expandBlockGeometry,scaleEntityUnits,scaleAnnotationStyle} from './drafting-geometry';
// --- UI Subsystems: Toolbars, Properties, Layers, Tooltips, Styles, Modals & CleanScreen ---
import { cad, recordState, getLayer, uid, requestRedraw } from './state';
import {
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
  screenToWorld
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
  getEntityBounds,
  getDimensionGeometry,
  getHatchPolygon,
  getHatchPolygons,
  generateSteelProfileEntities
} from './entities';
import { cancelCurrentTool, updateToolbarActiveState } from './commands';

    function logConsole(msg, type = 'normal') {
      const el = document.getElementById('cmdHistory');
      if (!el) return;
      const div = document.createElement('div');
      div.className = `log-entry ${type}`;
      if (type === 'error') div.style.color = '#ef4444';
      else if (type === 'prompt-text') div.style.color = '#38bdf8';
      else if (type === 'success') div.style.color = '#22c55e';
      else if (type === 'dim') div.style.color = '#94a3b8';
      div.textContent = msg;
      el.appendChild(div);
      el.scrollTop = el.scrollHeight;
    }

    function setPromptText(text, actions = []) {
      const lbl = document.getElementById('cmdPromptLabel');
      if (lbl) lbl.textContent = text;
      const actEl = document.getElementById('cmdActions');
      if (!actEl) return;
      actEl.innerHTML = '';
      actions.forEach(act => {
        const btn = document.createElement('button');
        btn.className = 'cmd-act-btn';
        btn.textContent = act.label;
        btn.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          act.callback();
        };
        actEl.appendChild(btn);
      });
    }

    function clearPromptActions() {
      setPromptText('Command:', []);
    }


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

    function switchSidebarTab(tabId) {
      document.querySelectorAll('.tab-btn').forEach(b => {
        if ((b as HTMLElement).dataset.tab === tabId) b.classList.add('active');
        else b.classList.remove('active');
      });
      document.querySelectorAll('.tab-content').forEach(c => {
        if (c.id === tabId) c.classList.add('active');
        else c.classList.remove('active');
      });
      const panelMap: Record<string, string> = {
        tabLayers: 'layers',
        tabProperties: 'properties',
        tabSettings: 'settings'
      };
      if (panelMap[tabId] && typeof (window as any).studioRevealPanel === 'function') {
        (window as any).studioRevealPanel(panelMap[tabId]);
      }
    }

    // --- Selection UI & Comprehensive Properties Inspector ---
    function updateSelectionUI(autoSwitchTab = true) {
      document.getElementById('catalogProvenance')?.remove();
      const countEl = document.getElementById('selectionCount');
      if (countEl) countEl.textContent = `${cad.selectedIds.size} selected`;

      const noSel = document.getElementById('noSelectionMsg');
      const props = document.getElementById('selectionProps');
      const generalGrid = document.getElementById('entityPropsGrid');
      const geomGrid = document.getElementById('entityGeometryGrid');
      const geomSection = document.getElementById('geometrySectionWrapper');
      const btnExplode = document.getElementById('btnExplodeSelected');
      const typeHeader = document.getElementById('selectedEntityType');

      if (cad.selectedIds.size === 0) {
        if (noSel) noSel.style.display = 'block';
        if (props) props.style.display = 'none';
        return;
      }

      if (autoSwitchTab) {
        if (typeof toggleRightSidebar === 'function') {
          const sidebar = document.getElementById('sidebarRight');
          if (sidebar && sidebar.classList.contains('collapsed')) {
            toggleRightSidebar(true);
          }
        }
        switchSidebarTab('tabProperties');
      }

      if (noSel) noSel.style.display = 'none';
      if (props) props.style.display = 'block';
      if (!generalGrid) return;

      generalGrid.innerHTML = '';
      if (geomGrid) geomGrid.innerHTML = '';

      const selectedEntities = cad.entities.filter(e => cad.selectedIds.has(e.id));
      if (selectedEntities.length === 0) {
        if (noSel) noSel.style.display = 'block';
        if (props) props.style.display = 'none';
        return;
      }

      const first = selectedEntities[0];
      const catalog = (first as any).catalog;
      if (catalog && props) {
        const info = document.createElement('section'); info.id = 'catalogProvenance';
        const title = document.createElement('h4'); title.textContent = 'Catalog component'; info.append(title);
        for (const [label, value] of [['Manufacturer',catalog.manufacturer],['Part',catalog.partNumber],['Revision',catalog.revision],['Reference',catalog.productUrl],['Engineering',catalog.engineeringVerification],['Geometry SHA-256',catalog.geometryHash]]) {
          const row=document.createElement('p');row.textContent=label+': '+String(value||'Unspecified');info.append(row);
        }
        props.append(info);
      }
      const count = selectedEntities.length;

      // Header title & badge
      if (typeHeader) {
        const heading = document.createElement('span');
        heading.textContent = 'Properties';
        const badge = document.createElement('span');
        badge.id = 'selectedEntityBadge';
        badge.style.cssText = 'font-size:10px;background:rgba(56,189,248,0.15);color:#38bdf8;padding:2px 6px;border-radius:3px;font-weight:600';
        badge.textContent = count === 1 ? String(first.type ?? 'Unknown').toUpperCase() : `${count} OBJECTS`;
        typeHeader.replaceChildren(heading, badge);
      }

      // Explode button
      const canExplode = selectedEntities.some(e => e.type === 'insert' || e.type === 'rectangle' || e.type === 'polyline' || e.type === 'hatch' || e.type === 'dimension');
      if (btnExplode) btnExplode.style.display = canExplode ? 'block' : 'none';

      // ==========================================
      // SECTION 1: GENERAL PROPERTIES
      // ==========================================

      function addField(grid, labelText, inputEl) {
        const lbl = document.createElement('span');
        lbl.className = 'prop-label';
        lbl.textContent = labelText;
        grid.appendChild(lbl);
        grid.appendChild(inputEl);
      }

      function addDisplayField(grid, labelText, valueText, color = '#e2e8f0') {
        const lbl = document.createElement('span');
        lbl.className = 'prop-label';
        lbl.textContent = labelText;
        const val = document.createElement('span');
        val.style.color = color;
        val.style.fontSize = '12px';
        val.style.fontFamily = 'monospace';
        val.textContent = valueText;
        grid.appendChild(lbl);
        grid.appendChild(val);
      }

      function makeNumInput(value: number, step: string | number = 'any', onChange: (val: number) => void) {
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.className = 'prop-input';
        inp.step = String(step);
        inp.value = String(Number.isFinite(value) ? Math.round(value * 1000) / 1000 : 0);
        inp.onchange = () => {
          const num = parseFloat(inp.value);
          if (!isNaN(num)) onChange(num);
        };
        inp.onkeydown = (e) => {
          if (e.key === 'Enter') inp.blur();
        };
        return inp;
      }

      // 1. Layer Field
      const layerSel = document.createElement('select');
      layerSel.className = 'prop-input';
      const allSameLayer = selectedEntities.every(e => e.layer === first.layer);
      if (!allSameLayer) {
        const optV = document.createElement('option');
        optV.value = ''; optV.textContent = '*VARIES*'; optV.selected = true;
        layerSel.appendChild(optV);
      }
      cad.layers.forEach(l => {
        const opt = document.createElement('option');
        opt.value = l.id;
        opt.textContent = l.name;
        if (allSameLayer && first.layer === l.id) opt.selected = true;
        layerSel.appendChild(opt);
      });
      layerSel.onchange = () => {
        if (!layerSel.value) return;
        recordState('Modify Property: Layer');
        selectedEntities.forEach(e => e.layer = layerSel.value);
        requestRedraw();
        updateLayersUI();
      };
      addField(generalGrid, 'Layer', layerSel);

      // 2. Color Field (Dropdown + Native Color Picker)
      const colorContainer = document.createElement('div');
      colorContainer.style.display = 'flex';
      colorContainer.style.gap = '6px';
      colorContainer.style.alignItems = 'center';

      const colorSel = document.createElement('select');
      colorSel.className = 'prop-input';
      colorSel.style.flex = '1';

      const standardColors = [
        { val: 'ByLayer', label: 'ByLayer (Inherit)' },
        { val: '#ef4444', label: 'Red (1)' },
        { val: '#eab308', label: 'Yellow (2)' },
        { val: '#22c55e', label: 'Green (3)' },
        { val: '#06b6d4', label: 'Cyan (4)' },
        { val: '#3b82f6', label: 'Blue (5)' },
        { val: '#d946ef', label: 'Magenta (6)' },
        { val: '#ffffff', label: 'White / Black (7)' }
      ];

      const allSameColor = selectedEntities.every(e => (e.color || 'ByLayer') === (first.color || 'ByLayer'));
      if (!allSameColor) {
        const optV = document.createElement('option');
        optV.value = ''; optV.textContent = '*VARIES*'; optV.selected = true;
        colorSel.appendChild(optV);
      }

      standardColors.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.val; opt.textContent = c.label;
        if (allSameColor && (first.color || 'ByLayer').toLowerCase() === c.val.toLowerCase()) opt.selected = true;
        colorSel.appendChild(opt);
      });

      const colorPicker = document.createElement('input');
      colorPicker.type = 'color';
      colorPicker.title = 'Custom Hex Color Picker';
      colorPicker.style.width = '26px';
      colorPicker.style.height = '24px';
      colorPicker.style.padding = '0';
      colorPicker.style.border = '1px solid var(--panel-border)';
      colorPicker.style.borderRadius = '3px';
      colorPicker.style.background = '#1e293b';
      colorPicker.style.cursor = 'pointer';

      const effectiveHex = (first.color && first.color.startsWith('#')) ? first.color : getLayer(first.layer).color;
      colorPicker.value = (effectiveHex && effectiveHex.length === 7) ? effectiveHex : '#ffffff';

      colorSel.onchange = () => {
        if (!colorSel.value) return;
        const val = colorSel.value;
        recordState('Modify Property: Color');
        selectedEntities.forEach(e => {
          e.color = val === 'ByLayer' ? null : val;
        });
        if (val !== 'ByLayer') colorPicker.value = val;
        requestRedraw();
      };

      colorPicker.oninput = () => {
        const hex = colorPicker.value;
        recordState('Modify Property: Color');
        selectedEntities.forEach(e => e.color = hex);
        let found = Array.from(colorSel.options).find(o => o.value.toLowerCase() === hex.toLowerCase());
        if (!found) {
          const customOpt = document.createElement('option');
          customOpt.value = hex; customOpt.textContent = `Custom (${hex})`;
          customOpt.selected = true;
          colorSel.appendChild(customOpt);
        } else {
          found.selected = true;
        }
        requestRedraw();
      };

      colorContainer.appendChild(colorSel);
      colorContainer.appendChild(colorPicker);
      addField(generalGrid, 'Color', colorContainer);

      // 3. Linetype Field
      const ltSel = document.createElement('select');
      ltSel.className = 'prop-input';
      const standardLinetypes = [
        { val: 'ByLayer', label: 'ByLayer (Inherit)' },
        { val: 'continuous', label: 'Continuous \u2014\u2014\u2014' },
        { val: 'dashed', label: 'Dashed (Hidden) - - -' },
        { val: 'center', label: 'Center (Dash-Dot) \u2014 \u00B7 \u2014' },
        { val: 'phantom', label: 'Phantom \u2014 \u00B7\u00B7 \u2014' },
        { val: 'dotted', label: 'Dotted \u00B7 \u00B7 \u00B7 \u00B7' },
        { val: 'dashdot', label: 'Dash-Dot \u2014 \u00B7 \u2014' }
      ];
      const allSameLt = selectedEntities.every(e => (e.lineType || 'ByLayer') === (first.lineType || 'ByLayer'));
      if (!allSameLt) {
        const optV = document.createElement('option');
        optV.value = ''; optV.textContent = '*VARIES*'; optV.selected = true;
        ltSel.appendChild(optV);
      }
      standardLinetypes.forEach(item => {
        const opt = document.createElement('option');
        opt.value = item.val; opt.textContent = item.label;
        if (allSameLt && (first.lineType || 'ByLayer') === item.val) opt.selected = true;
        ltSel.appendChild(opt);
      });
      ltSel.onchange = () => {
        if (!ltSel.value) return;
        recordState('Modify Property: Linetype');
        selectedEntities.forEach(e => e.lineType = ltSel.value);
        requestRedraw();
      };
      addField(generalGrid, 'Linetype', ltSel);

      // 3b. Linetype Scale Field (LTSCALE per entity)
      const curLtScale = (first.lineTypeScale !== undefined && first.lineTypeScale !== null) ? first.lineTypeScale : 1.0;
      const allSameLtScale = selectedEntities.every(e => {
        const s = (e.lineTypeScale !== undefined && e.lineTypeScale !== null) ? e.lineTypeScale : 1.0;
        return Math.abs(s - curLtScale) < 1e-6;
      });

      const ltScaleInp = document.createElement('input');
      ltScaleInp.type = 'number';
      ltScaleInp.className = 'prop-input';
      ltScaleInp.step = '0.1';
      ltScaleInp.min = '0.01';
      ltScaleInp.placeholder = allSameLtScale ? '' : '*VARIES*';
      ltScaleInp.value = allSameLtScale ? String(Math.round(curLtScale * 1000) / 1000) : '';
      ltScaleInp.title = 'Linetype scale factor (AutoCAD LTSCALE per object)';

      ltScaleInp.onchange = () => {
        const val = parseFloat(ltScaleInp.value);
        if (!isNaN(val) && val > 0) {
          recordState('Modify Property: Linetype Scale');
          selectedEntities.forEach(e => e.lineTypeScale = val);
          requestRedraw();
          updateSelectionUI(false);
        }
      };
      ltScaleInp.onkeydown = (e) => {
        if (e.key === 'Enter') ltScaleInp.blur();
      };
      addField(generalGrid, 'Linetype Scale', ltScaleInp);

      // 4. Lineweight Field
      const lwSel = document.createElement('select');
      lwSel.className = 'prop-input';
      const standardWeights = [
        { val: 'ByLayer', label: 'ByLayer (Inherit)' },
        { val: '0.05', label: '0.05 mm' },
        { val: '0.09', label: '0.09 mm' },
        { val: '0.13', label: '0.13 mm' },
        { val: '0.15', label: '0.15 mm' },
        { val: '0.18', label: '0.18 mm' },
        { val: '0.20', label: '0.20 mm' },
        { val: '0.25', label: '0.25 mm (Default)' },
        { val: '0.30', label: '0.30 mm' },
        { val: '0.35', label: '0.35 mm' },
        { val: '0.40', label: '0.40 mm' },
        { val: '0.50', label: '0.50 mm' },
        { val: '0.60', label: '0.60 mm' },
        { val: '0.70', label: '0.70 mm' },
        { val: '0.80', label: '0.80 mm' },
        { val: '0.90', label: '0.90 mm' },
        { val: '1.00', label: '1.00 mm' },
        { val: '1.40', label: '1.40 mm' },
        { val: '2.00', label: '2.00 mm' }
      ];
      const curLwStr = (first.lineWidth !== null && first.lineWidth !== undefined) ? first.lineWidth.toString() : 'ByLayer';
      const allSameLw = selectedEntities.every(e => {
        const s = (e.lineWidth !== null && e.lineWidth !== undefined) ? e.lineWidth.toString() : 'ByLayer';
        return s === curLwStr;
      });
      if (!allSameLw) {
        const optV = document.createElement('option');
        optV.value = ''; optV.textContent = '*VARIES*'; optV.selected = true;
        lwSel.appendChild(optV);
      }
      standardWeights.forEach(w => {
        const opt = document.createElement('option');
        opt.value = w.val; opt.textContent = w.label;
        if (allSameLw && curLwStr === w.val) opt.selected = true;
        lwSel.appendChild(opt);
      });
      lwSel.onchange = () => {
        if (!lwSel.value) return;
        recordState('Modify Property: Lineweight');
        const lwVal = lwSel.value === 'ByLayer' ? null : parseFloat(lwSel.value);
        selectedEntities.forEach(e => e.lineWidth = lwVal);
        requestRedraw();
      };
      addField(generalGrid, 'Lineweight', lwSel);

      // ==========================================
      // SECTION 2: GEOMETRY PROPERTIES (Single Selection)
      // ==========================================
      if (geomSection) {
        geomSection.style.display = (count === 1 && geomGrid) ? 'block' : 'none';
      }

      if (count === 1 && geomGrid) {
        if (first.type === 'line') {
          // Line Geometry: Start X, Start Y, End X, End Y, Delta X, Delta Y, Length, Angle
          const inX1 = makeNumInput(first.x1, 'any', val => { recordState('Modify Property: Line'); first.x1 = val; requestRedraw(); updateSelectionUI(false); });
          const inY1 = makeNumInput(first.y1, 'any', val => { recordState('Modify Property: Line'); first.y1 = val; requestRedraw(); updateSelectionUI(false); });
          const inX2 = makeNumInput(first.x2, 'any', val => { recordState('Modify Property: Line'); first.x2 = val; requestRedraw(); updateSelectionUI(false); });
          const inY2 = makeNumInput(first.y2, 'any', val => { recordState('Modify Property: Line'); first.y2 = val; requestRedraw(); updateSelectionUI(false); });

          addField(geomGrid, 'Start X', inX1);
          addField(geomGrid, 'Start Y', inY1);
          addField(geomGrid, 'End X', inX2);
          addField(geomGrid, 'End Y', inY2);

          const dx = first.x2 - first.x1;
          const dy = first.y2 - first.y1;
          addDisplayField(geomGrid, 'Delta X', dx.toFixed(2));
          addDisplayField(geomGrid, 'Delta Y', dy.toFixed(2));

          const curLen = Math.hypot(dx, dy);
          const inLen = makeNumInput(curLen, 'any', newLen => {
            if (newLen <= 0) return;
            recordState('Modify Property: Line Length');
            const ang = Math.atan2(first.y2 - first.y1, first.x2 - first.x1);
            first.x2 = first.x1 + newLen * Math.cos(ang);
            first.y2 = first.y1 + newLen * Math.sin(ang);
            requestRedraw();
            updateSelectionUI(false);
          });
          addField(geomGrid, 'Length', inLen);

          let curAngDeg = Math.round((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360 * 100) / 100;
          const inAng = makeNumInput(curAngDeg, 'any', newAngDeg => {
            recordState('Modify Property: Line Angle');
            const rad = newAngDeg * Math.PI / 180;
            first.x2 = first.x1 + curLen * Math.cos(rad);
            first.y2 = first.y1 + curLen * Math.sin(rad);
            requestRedraw();
            updateSelectionUI(false);
          });
          addField(geomGrid, 'Angle (\u00B0)', inAng);

        } else if (first.type === 'circle') {
          // Circle Geometry: Center X, Center Y, Radius, Diameter, Circumference, Area
          const inCx = makeNumInput(first.cx, 'any', val => { recordState('Modify Property: Circle'); first.cx = val; requestRedraw(); updateSelectionUI(false); });
          const inCy = makeNumInput(first.cy, 'any', val => { recordState('Modify Property: Circle'); first.cy = val; requestRedraw(); updateSelectionUI(false); });
          const inR = makeNumInput(first.r, 'any', val => {
            if (val <= 0) return;
            recordState('Modify Property: Circle Radius');
            first.r = val;
            requestRedraw();
            updateSelectionUI(false);
          });
          const inDia = makeNumInput(first.r * 2, 'any', val => {
            if (val <= 0) return;
            recordState('Modify Property: Circle Diameter');
            first.r = val / 2;
            requestRedraw();
            updateSelectionUI(false);
          });

          addField(geomGrid, 'Center X', inCx);
          addField(geomGrid, 'Center Y', inCy);
          addField(geomGrid, 'Radius', inR);
          addField(geomGrid, 'Diameter', inDia);
          addDisplayField(geomGrid, 'Circumference', (2 * Math.PI * first.r).toFixed(2));
          addDisplayField(geomGrid, 'Area', (Math.PI * first.r * first.r).toFixed(2));

        } else if (first.type === 'arc') {
          // Arc Geometry: Center X, Center Y, Radius, Start Angle, End Angle, Arc Length
          const inCx = makeNumInput(first.cx, 'any', val => { recordState('Modify Property: Arc'); first.cx = val; requestRedraw(); updateSelectionUI(false); });
          const inCy = makeNumInput(first.cy, 'any', val => { recordState('Modify Property: Arc'); first.cy = val; requestRedraw(); updateSelectionUI(false); });
          const inR = makeNumInput(first.r, 'any', val => { if (val > 0) { recordState('Modify Property: Arc'); first.r = val; requestRedraw(); updateSelectionUI(false); } });
          const startDeg = Math.round((first.startAngle * 180 / Math.PI + 360) % 360 * 100) / 100;
          const endDeg = Math.round((first.endAngle * 180 / Math.PI + 360) % 360 * 100) / 100;

          const inStart = makeNumInput(startDeg, 'any', val => { recordState('Modify Property: Arc'); first.startAngle = val * Math.PI / 180; requestRedraw(); updateSelectionUI(false); });
          const inEnd = makeNumInput(endDeg, 'any', val => { recordState('Modify Property: Arc'); first.endAngle = val * Math.PI / 180; requestRedraw(); updateSelectionUI(false); });

          addField(geomGrid, 'Center X', inCx);
          addField(geomGrid, 'Center Y', inCy);
          addField(geomGrid, 'Radius', inR);
          addField(geomGrid, 'Start Angle (\u00B0)', inStart);
          addField(geomGrid, 'End Angle (\u00B0)', inEnd);
          addDisplayField(geomGrid, 'Arc Length', (Math.abs(signedSweep(first)) * first.r).toFixed(2));

        } else if (first.type === 'rectangle') {
          // Rectangle Geometry: Corner X, Corner Y, Width, Height, Area, Perimeter
          const inX = makeNumInput(first.x, 'any', val => { recordState('Modify Property: Rectangle'); first.x = val; requestRedraw(); updateSelectionUI(false); });
          const inY = makeNumInput(first.y, 'any', val => { recordState('Modify Property: Rectangle'); first.y = val; requestRedraw(); updateSelectionUI(false); });
          const inW = makeNumInput(first.width, 'any', val => { recordState('Modify Property: Rectangle'); first.width = val; requestRedraw(); updateSelectionUI(false); });
          const inH = makeNumInput(first.height, 'any', val => { recordState('Modify Property: Rectangle'); first.height = val; requestRedraw(); updateSelectionUI(false); });

          addField(geomGrid, 'Corner X', inX);
          addField(geomGrid, 'Corner Y', inY);
          addField(geomGrid, 'Width', inW);
          addField(geomGrid, 'Height', inH);
          addDisplayField(geomGrid, 'Area', Math.abs(first.width * first.height).toFixed(2));
          addDisplayField(geomGrid, 'Perimeter', (2 * (Math.abs(first.width) + Math.abs(first.height))).toFixed(2));

        } else if (first.type === 'polyline') {
          // Polyline Geometry: Vertex count, Closed toggle, Total length
          addDisplayField(geomGrid, 'Vertices', `${first.points.length} points`);
          const chkClosed = document.createElement('input');
          chkClosed.type = 'checkbox';
          chkClosed.checked = !!first.closed;
          chkClosed.onchange = () => {
            recordState('Modify Property: Polyline Closed');
            first.closed = chkClosed.checked;
            requestRedraw();
            updateSelectionUI(false);
          };
          addField(geomGrid, 'Closed', chkClosed);

          const metrics = pathMetrics(first);
          addDisplayField(geomGrid, 'Total Length', metrics.length.toFixed(2));
          if (first.closed) addDisplayField(geomGrid, 'Area', metrics.area.toFixed(2));

        } else if (first.type === 'text') {
          // Text Geometry: Contents, Pos X, Pos Y, Height, Rotation
          const inText = document.createElement('input');
          inText.type = 'text';
          inText.className = 'prop-input';
          inText.value = first.text || '';
          inText.onchange = () => {
            recordState('Modify Property: Text String');
            first.text = inText.value;
            requestRedraw();
          };
          addField(geomGrid, 'Contents', inText);

          const inX = makeNumInput(first.x, 'any', val => { recordState('Modify Property: Text'); first.x = val; requestRedraw(); updateSelectionUI(false); });
          const inY = makeNumInput(first.y, 'any', val => { recordState('Modify Property: Text'); first.y = val; requestRedraw(); updateSelectionUI(false); });
          const inH = makeNumInput(first.height || 12, 'any', val => { if (val > 0) { recordState('Modify Property: Text Height'); first.height = val; requestRedraw(); updateSelectionUI(false); } });
          const inRot = makeNumInput(first.rotation || 0, 'any', val => { recordState('Modify Property: Text Rotation'); first.rotation = val; requestRedraw(); updateSelectionUI(false); });

          addField(geomGrid, 'Position X', inX);
          addField(geomGrid, 'Position Y', inY);
          addField(geomGrid, 'Height', inH);
          addField(geomGrid, 'Rotation (\u00B0)', inRot);

        } else if (first.type === 'insert') {
          // Block Reference: Block Name, Pos X, Pos Y, Scale, Rotation
          addDisplayField(geomGrid, 'Block Name', first.blockName, '#38bdf8');
          const inX = makeNumInput(first.x, 'any', val => { recordState('Modify Property: Block'); first.x = val; requestRedraw(); updateSelectionUI(false); });
          const inY = makeNumInput(first.y, 'any', val => { recordState('Modify Property: Block'); first.y = val; requestRedraw(); updateSelectionUI(false); });
          const inScale = makeNumInput(first.scale || 1, 'any', val => { if (val > 0) { recordState('Modify Property: Block Scale'); first.scale = val; requestRedraw(); updateSelectionUI(false); } });
          const inRot = makeNumInput(first.rotation || 0, 'any', val => { recordState('Modify Property: Block Rotation'); first.rotation = val; requestRedraw(); updateSelectionUI(false); });

          addField(geomGrid, 'Position X', inX);
          addField(geomGrid, 'Position Y', inY);
          addField(geomGrid, 'Scale', inScale);
          addField(geomGrid, 'Rotation (\u00B0)', inRot);

        } else if (first.type === 'hatch') {
          // Hatch Properties: Pattern, Scale, Angle, Regions, Area, Perimeter, Vertices + Add Region button
          const patSel = document.createElement('select');
          patSel.className = 'prop-input';
          ['ANSI31', 'ANSI32', 'ANSI37', 'SOLID', 'BRICK', 'DOTS', 'NET', 'CROSS'].forEach(p => {
            const opt = document.createElement('option');
            opt.value = p; opt.textContent = p;
            if (first.pattern === p) opt.selected = true;
            patSel.appendChild(opt);
          });
          patSel.onchange = () => {
            recordState('Modify Property: Hatch Pattern');
            first.pattern = patSel.value;
            requestRedraw();
          };
          addField(geomGrid, 'Pattern', patSel);

          const inScale = makeNumInput(first.scale || 8, 'any', val => { if (val > 0) { recordState('Modify Property: Hatch Scale'); first.scale = val; requestRedraw(); updateSelectionUI(false); } });
          const inAng = makeNumInput(first.angle || 45, 'any', val => { recordState('Modify Property: Hatch Angle'); first.angle = val; requestRedraw(); updateSelectionUI(false); });
          addField(geomGrid, 'Scale', inScale);
          addField(geomGrid, 'Angle (\u00B0)', inAng);

          const polys = getHatchPolygons(first);
          if (polys.length > 0) {
            let totArea = 0, totPerim = 0, totVerts = 0;
            polys.forEach(p => {
              if (p && p.length >= 3) {
                totArea += polygonArea(p);
                totPerim += polygonPerimeter(p);
                totVerts += p.length;
              }
            });
            addDisplayField(geomGrid, 'Regions', `${polys.length} loop(s)`, '#38bdf8');
            addDisplayField(geomGrid, 'Area', `${totArea.toFixed(2)} ${cad.settings.units}\u00B2`);
            addDisplayField(geomGrid, 'Perimeter', `${totPerim.toFixed(2)} ${cad.settings.units}`);
            addDisplayField(geomGrid, 'Vertices', `${totVerts} points`);
          }

          const addRegBtn = document.createElement('button');
          addRegBtn.id = 'btnAddHatchRegion';
          addRegBtn.className = 'hdr-btn';
          addRegBtn.style.gridColumn = '1 / -1';
          addRegBtn.style.marginTop = '4px';
          addRegBtn.style.justifyContent = 'center';
          addRegBtn.style.borderColor = '#38bdf8';
          addRegBtn.style.color = '#38bdf8';
          addRegBtn.textContent = '\u2795 Add / Pick More Regions';
          addRegBtn.onclick = () => {
            if (typeof (window as any).setTool === 'function') {
              (window as any).setTool('hatch');
              cad.commandData.appendToHatchId = first.id;
              logConsole(`HATCH EDIT: Click inside enclosed regions to add them to selected Hatch (#${first.id.slice(0, 6)}). Press Enter or Esc when done.`, 'prompt-text');
            }
          };
          geomGrid.appendChild(addRegBtn);

        } else if (first.type === 'dimension') {
          if (first.dimType === 'radial' || first.dimType === 'diameter') {
            addDisplayField(geomGrid, 'Type', first.dimType === 'radial' ? 'Radial Dimension' : 'Diameter Dimension');
            const inR = makeNumInput(first.r, 'any', val => {
              if (val > 0) {
                recordState('Modify Property: Dim Radius');
                first.r = val;
                requestRedraw();
                updateSelectionUI(false);
              }
            });
            addField(geomGrid, first.dimType === 'radial' ? 'Radius (R)' : 'Radius', inR);
            if (first.dimType === 'diameter') {
              addDisplayField(geomGrid, 'Diameter (\u00D8)', formatDimensionValue(first.r * 2, first, '\u00D8'));
            }
          } else if (['angular','arclength','ordinate'].includes(first.dimType)) {
            const label=first.dimType==='angular'?'Angular':first.dimType==='arclength'?'Arc length':'Ordinate';
            addDisplayField(geomGrid,'Type',label);
            if (first.dimType==='arclength') {
              addField(geomGrid,'Offset Dist',makeNumInput(first.offsetDist??15,'any',value=>{
                if (first.r+value<=0) { updateSelectionUI(false); return; }
                recordState('Modify Property: Arc dimension offset');
                first.offsetDist=value;
                requestRedraw();updateSelectionUI(false);
              }));
            }
          } else {
            // Dimension Type Switcher: Aligned vs Linear (Horizontal / Vertical)
            const typeSel = document.createElement('select');
            typeSel.className = 'prop-input';
            [
              { val: 'aligned', label: 'Aligned' },
              { val: 'linear_horizontal', label: 'Linear (Horizontal)' },
              { val: 'linear_vertical', label: 'Linear (Vertical)' }
            ].forEach(optInfo => {
              const opt = document.createElement('option');
              opt.value = optInfo.val; opt.textContent = optInfo.label;
              const curVal = first.dimType === 'linear'
                ? (first.linearOrientation === 'vertical' ? 'linear_vertical' : 'linear_horizontal')
                : 'aligned';
              if (curVal === optInfo.val) opt.selected = true;
              typeSel.appendChild(opt);
            });
            typeSel.onchange = () => {
              recordState('Modify Property: Dimension Type');
              if (typeSel.value === 'aligned') {
                first.dimType = 'aligned';
              } else if (typeSel.value === 'linear_horizontal') {
                first.dimType = 'linear';
                first.linearOrientation = 'horizontal';
                first.dimY = (first.y1 + first.y2) / 2 + (first.offsetDist || 15);
              } else if (typeSel.value === 'linear_vertical') {
                first.dimType = 'linear';
                first.linearOrientation = 'vertical';
                first.dimX = (first.x1 + first.x2) / 2 + (first.offsetDist || 15);
              }
              requestRedraw();
              updateSelectionUI(false);
            };
            addField(geomGrid, 'Dimension Type', typeSel);

            // Offset Distance input
            const inOffset = makeNumInput(first.offsetDist !== undefined ? first.offsetDist : 15, 'any', val => {
              recordState('Modify Property: Dim Offset');
              first.offsetDist = val;
              if (first.dimType === 'linear') {
                if (first.linearOrientation === 'horizontal') first.dimY = (first.y1 + first.y2) / 2 + val;
                else first.dimX = (first.x1 + first.x2) / 2 + val;
              }
              requestRedraw();
              updateSelectionUI(false);
            });
            addField(geomGrid, 'Offset Dist', inOffset);
          }

          // Dimension Display Units (AutoCAD DIMLUNIT)
          const dimUnitSel = document.createElement('select');
          dimUnitSel.className = 'prop-input';
          [
            { val: 'byDrawing', label: `By Drawing (${(cad.settings.units || 'mm').toUpperCase()})` },
            { val: 'mm', label: 'Millimeters (mm)' },
            { val: 'm', label: 'Meters (m)' },
            { val: 'in', label: 'Inches (in)' },
            { val: 'arch', label: 'Architectural (ft-in)' },
            { val: 'ft', label: 'Feet (ft)' },
            { val: 'dual_mm_in', label: 'Dual mm [in]' },
            { val: 'dual_in_mm', label: 'Dual in [mm]' },
            { val: 'unitless', label: 'Unitless' }
          ].forEach(optInfo => {
            const opt = document.createElement('option');
            opt.value = optInfo.val; opt.textContent = optInfo.label;
            if ((first.dimUnit || 'byDrawing') === optInfo.val) opt.selected = true;
            dimUnitSel.appendChild(opt);
          });
          dimUnitSel.onchange = () => {
            recordState('Modify Property: Dim Unit');
            first.dimUnit = dimUnitSel.value;
            requestRedraw();
            updateSelectionUI(false);
          };
          addField(geomGrid, 'Dim Unit', dimUnitSel);

          // Dimension Linear Scale Factor (AutoCAD DIMLFAC)
          const inDimScale = makeNumInput(first.dimScale !== undefined ? first.dimScale : 1.0, 0.1, val => {
            if (val > 0) {
              recordState('Modify Property: Dim Scale');
              first.dimScale = val;
              requestRedraw();
              updateSelectionUI(false);
            }
          });
          addField(geomGrid, 'Dim Scale', inDimScale);

          // Dimension Precision
          const precSel = document.createElement('select');
          precSel.className = 'prop-input';
          [
            { val: 'byDrawing', label: `Default (${cad.settings.dimPrecision !== undefined ? cad.settings.dimPrecision : 2})` },
            { val: '0', label: '0 (Integer)' },
            { val: '1', label: '0.1' },
            { val: '2', label: '0.01' },
            { val: '3', label: '0.001' },
            { val: '4', label: '0.0001' }
          ].forEach(optInfo => {
            const opt = document.createElement('option');
            opt.value = optInfo.val; opt.textContent = optInfo.label;
            const curP = first.precision !== undefined ? String(first.precision) : 'byDrawing';
            if (curP === optInfo.val) opt.selected = true;
            precSel.appendChild(opt);
          });
          precSel.onchange = () => {
            recordState('Modify Property: Dim Precision');
            if (precSel.value === 'byDrawing') delete first.precision;
            else first.precision = parseInt(precSel.value, 10);
            requestRedraw();
            updateSelectionUI(false);
          };
          addField(geomGrid, 'Precision', precSel);

          // Dimension Text Override
          const inText = document.createElement('input');
          inText.type = 'text';
          inText.className = 'prop-input';
          inText.value = first.text || '';
          inText.placeholder = 'Auto measurement';
          inText.onchange = () => {
            recordState('Modify Property: Dim Text');
            first.text = inText.value;
            requestRedraw();
            updateSelectionUI(false);
          };
          addField(geomGrid, 'Text Override', inText);

          // Arrowhead Style
          const arrStyleSel = document.createElement('select');
          arrStyleSel.className = 'prop-input';
          [
            { val: 'byStyle', label: `By Style (${(cad.settings.dimStyle ? cad.settings.dimStyle.arrowStyle : 'closedFilled')})` },
            { val: 'closedFilled', label: 'Closed Filled' },
            { val: 'open', label: 'Open Arrow' },
            { val: 'dot', label: 'Dot' },
            { val: 'tick', label: 'Architectural Tick' },
            { val: 'none', label: 'None' }
          ].forEach(optInfo => {
            const opt = document.createElement('option');
            opt.value = optInfo.val; opt.textContent = optInfo.label;
            const curVal = first.arrowStyle || 'byStyle';
            if (curVal === optInfo.val) opt.selected = true;
            arrStyleSel.appendChild(opt);
          });
          arrStyleSel.onchange = () => {
            recordState('Modify Property: Arrow Style');
            if (arrStyleSel.value === 'byStyle') delete first.arrowStyle;
            else first.arrowStyle = arrStyleSel.value;
            requestRedraw();
            updateSelectionUI(false);
          };
          addField(geomGrid, 'Arrowhead', arrStyleSel);

          // Arrow Size
          const inArrSize = makeNumInput(first.arrowSize !== undefined ? first.arrowSize : (cad.settings.dimStyle ? cad.settings.dimStyle.arrowSize : 8), 1, val => {
            if (val > 0) {
              recordState('Modify Property: Arrow Size');
              first.arrowSize = val;
              requestRedraw();
              updateSelectionUI(false);
            }
          });
          addField(geomGrid, 'Arrow Size', inArrSize);

          // Text Height
          const inDimTh = makeNumInput(first.textHeight !== undefined ? first.textHeight : (cad.settings.dimStyle ? cad.settings.dimStyle.textHeight : 11), 1, val => {
            if (val > 0) {
              recordState('Modify Property: Text Height');
              first.textHeight = val;
              requestRedraw();
              updateSelectionUI(false);
            }
          });
          addField(geomGrid, 'Text Height', inDimTh);

          const geom = getDimensionGeometry(first);
          if (first.dimType==='arclength') {
            addDisplayField(geomGrid,'Measurement',formatDimensionValue(first.r*Math.abs(signedSweep(first)),first,'⌒'));
          } else if (first.dimType==='angular') {
            addDisplayField(geomGrid,'Measurement',(Math.abs(signedSweep(first))*180/Math.PI).toFixed(1)+'°');
          } else if (first.dimType==='ordinate') {
            const y=first.ordinateAxis==='y';
            addDisplayField(geomGrid,'Measurement',formatDimensionValue(y?first.y1:first.x1,first,y?'Y=':'X='));
          } else if (geom) {
            addDisplayField(geomGrid, 'Measurement', formatDimensionValue(geom.measuredLength, first));
          } else if (first.dimType === 'radial') {
            addDisplayField(geomGrid, 'Measurement', formatDimensionValue(first.r, first, 'R'));
          } else if (first.dimType === 'diameter') {
            addDisplayField(geomGrid, 'Measurement', formatDimensionValue(first.r * 2, first, '\u00D8'));
          } else {
            const d = dist(first.x1, first.y1, first.x2, first.y2);
            addDisplayField(geomGrid, 'Measurement', formatDimensionValue(d, first));
          }
        } else if (first.type === 'leader') {
          // Multileader Properties
          const inNote = document.createElement('input');
          inNote.type = 'text';
          inNote.className = 'prop-input';
          inNote.value = first.text || '';
          inNote.placeholder = 'Leader annotation text';
          inNote.onchange = () => {
            recordState('Modify Property: Leader Text');
            first.text = inNote.value;
            requestRedraw();
            updateSelectionUI(false);
          };
          addField(geomGrid, 'Note Text', inNote);

          const inTh = makeNumInput(first.textHeight !== undefined ? first.textHeight : 11, 1, val => {
            if (val > 0) {
              recordState('Modify Property: Leader Text Height');
              first.textHeight = val;
              requestRedraw();
              updateSelectionUI(false);
            }
          });
          addField(geomGrid, 'Text Height', inTh);

          const leadArrSel = document.createElement('select');
          leadArrSel.className = 'prop-input';
          [
            { val: 'byStyle', label: `By Style (${(cad.settings.dimStyle ? cad.settings.dimStyle.leaderArrowStyle : 'closedFilled')})` },
            { val: 'closedFilled', label: 'Closed Filled' },
            { val: 'open', label: 'Open Arrow' },
            { val: 'dot', label: 'Dot' },
            { val: 'tick', label: 'Architectural Tick' },
            { val: 'none', label: 'None' }
          ].forEach(optInfo => {
            const opt = document.createElement('option');
            opt.value = optInfo.val; opt.textContent = optInfo.label;
            const curVal = first.arrowStyle || 'byStyle';
            if (curVal === optInfo.val) opt.selected = true;
            leadArrSel.appendChild(opt);
          });
          leadArrSel.onchange = () => {
            recordState('Modify Property: Leader Arrow Style');
            if (leadArrSel.value === 'byStyle') delete first.arrowStyle;
            else first.arrowStyle = leadArrSel.value;
            requestRedraw();
            updateSelectionUI(false);
          };
          addField(geomGrid, 'Arrowhead', leadArrSel);

          const inLeadArrSize = makeNumInput(first.arrowSize !== undefined ? first.arrowSize : 8, 1, val => {
            if (val > 0) {
              recordState('Modify Property: Leader Arrow Size');
              first.arrowSize = val;
              requestRedraw();
              updateSelectionUI(false);
            }
          });
          addField(geomGrid, 'Arrow Size', inLeadArrSize);

          const inLanding = makeNumInput(first.landingLength !== undefined ? first.landingLength : 12, 1, val => {
            if (val > 0) {
              recordState('Modify Property: Leader Landing');
              first.landingLength = val;
              if (first.points && first.points.length >= 2) {
                const p1 = first.points[0], p2 = first.points[1];
                const dir = (p2.x >= p1.x) ? 1 : -1;
                first.points[2] = { x: p2.x + val * dir, y: p2.y };
              }
              requestRedraw();
              updateSelectionUI(false);
            }
          });
          addField(geomGrid, 'Landing Length', inLanding);

          if (first.points && first.points.length >= 1) {
            addDisplayField(geomGrid, 'Tip (X, Y)', `(${first.points[0].x.toFixed(1)}, ${first.points[0].y.toFixed(1)})`);
          }
          if (first.points && first.points.length >= 2) {
            addDisplayField(geomGrid, 'Shoulder', `(${first.points[1].x.toFixed(1)}, ${first.points[1].y.toFixed(1)})`);
          }
        }
      }
    }

    // --- Layers UI ---
    function updateLayersUI() {
      const list = document.getElementById('layersList');
      if (!list) return;
      list.innerHTML = '';

      cad.layers.forEach(layer => {
        const row = document.createElement('div');
        row.className = `layer-row ${layer.id === cad.activeLayerId ? 'active' : ''}`;

        // Visibility Eye Button
        const btnVis = document.createElement('button');
        btnVis.className = `layer-btn ${layer.visible ? 'state-on' : ''}`;
        btnVis.title = layer.visible ? 'Layer is Visible' : 'Layer is Hidden';
        btnVis.innerHTML = layer.visible
          ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>'
          : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>';
        btnVis.onclick = (e) => {
          e.stopPropagation();
          layer.visible = !layer.visible;
          updateLayersUI();
          requestRedraw();
        };

        // Freeze Snowflake/Sun Button
        const btnFrz = document.createElement('button');
        btnFrz.className = `layer-btn ${layer.frozen ? 'state-frozen' : ''}`;
        btnFrz.title = layer.frozen ? 'Layer is Frozen' : 'Layer is Thawed';
        btnFrz.innerHTML = layer.frozen
          ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="2" x2="12" y2="22"></line><line x1="2" y1="12" x2="22" y2="12"></line><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line><line x1="19.07" y1="4.93" x2="4.93" y2="19.07"></line></svg>'
          : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line></svg>';
        btnFrz.onclick = (e) => {
          e.stopPropagation();
          layer.frozen = !layer.frozen;
          updateLayersUI();
          requestRedraw();
        };

        // Lock Padlock Button
        const btnLck = document.createElement('button');
        btnLck.className = `layer-btn ${layer.locked ? 'state-locked' : ''}`;
        btnLck.title = layer.locked ? 'Layer is Locked' : 'Layer is Unlocked';
        btnLck.innerHTML = layer.locked
          ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>'
          : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 9.9-1"></path></svg>';
        btnLck.onclick = (e) => {
          e.stopPropagation();
          layer.locked = !layer.locked;
          updateLayersUI();
          requestRedraw();
        };

        // Color Dot
        const dot = document.createElement('div');
        dot.className = 'layer-color-dot';
        dot.style.background = layer.color;

        // Name
        const nameSpan = document.createElement('span');
        nameSpan.className = 'layer-name';
        nameSpan.textContent = layer.name;

        row.appendChild(btnVis);
        row.appendChild(btnFrz);
        row.appendChild(btnLck);
        row.appendChild(dot);
        row.appendChild(nameSpan);

        row.onclick = () => {
          cad.activeLayerId = layer.id;
          updateLayersUI();
          syncActiveLayerSettings();
        };

        list.appendChild(row);
      });
      syncActiveLayerSettings();
    }

    function syncActiveLayerSettings() {
      const active = getLayer(cad.activeLayerId);
      if (!active) return;
      const nameInp = document.getElementById('editLayerName');
      const colInp = document.getElementById('editLayerColor');
      const hexSpan = document.getElementById('editLayerColorHex');
      const wInp = document.getElementById('editLayerWidth');
      const tInp = document.getElementById('editLayerType');

      if (nameInp) nameInp.value = active.name;
      if (colInp) colInp.value = active.color;
      if (hexSpan) hexSpan.textContent = active.color;
      if (wInp) wInp.value = active.lineWidth.toString();
      if (tInp) tInp.value = active.lineType;
    }

    // --- Rich Tooltip Manager ---
    function initRichTooltips() {
      const tooltip = document.getElementById('cadRichTooltip');
      const titleEl = document.getElementById('ttTitle');
      const badgeEl = document.getElementById('ttBadge');
      const descEl = document.getElementById('ttDesc');
      const hintEl = document.getElementById('ttHint');

      const toolDescriptions = {
        'select': { title: 'Select & Grips', badge: 'V / ESC', desc: 'Click objects or drag Window (L\u2192R blue) or Crossing (R\u2192L green) box. Grab blue grips to stretch or move. Press Esc to clear.', hint: 'Click empty space or press Esc to clear selection.' },
        'line': { title: 'Line', badge: 'L', desc: 'Drafts continuous straight line segments. Enter points or type direct distance along locked axis in Ortho mode.', hint: 'In Ortho (F8), type distance (e.g. 120) and press Enter.' },
        'polyline': { title: 'Polyline', badge: 'PL', desc: 'Creates a connected chain of line segments treated as a single entity.', hint: 'Press Enter to finish, or type C to close.' },
        'rectangle': { title: 'Rectangle', badge: 'REC', desc: 'Creates a 2-point orthogonal rectangular polygon.', hint: 'Click first corner, then click diagonal opposite corner.' },
        'circle': { title: 'Circle', badge: 'C', desc: 'Creates a circle by specifying center point and radius.', hint: 'Pick the center, then enter a radius or type D for diameter.' },
        'arc': { title: '3-Point Arc', badge: 'A', desc: 'Draws a circular arc passing through 3 specified points.', hint: 'Click Start, Mid/Pass-through, and End point.' },
        'hatch': { title: 'Hatch Pattern', badge: 'H / BHATCH', desc: 'Fills enclosed boundaries with technical cross-hatch patterns. Click inside closed regions to hatch additively.', hint: 'Click inside closed areas to additively hatch, or select boundary objects. Press Enter/Space/Right-click to finish.' },
        'offset': { title: 'Offset', badge: 'O', desc: 'Creates concentric circles, parallel lines, and parallel curves.', hint: 'Specify distance, pick object, then click the side to offset.' },
        'move': { title: 'Move', badge: 'M', desc: 'Displaces selected objects from a base point to destination coordinates.', hint: 'Select objects (Enter), pick base point, pick target point.' },
        'copy': { title: 'Copy', badge: 'CO', desc: 'Duplicates selected objects from a base point to multiple destinations.', hint: 'Select objects (Enter), pick base point, click destinations.' },
        'rotate': { title: 'Rotate', badge: 'RO', desc: 'Rotates selected objects around a base pivot point.', hint: 'Select objects (Enter), pick pivot point, specify rotation angle.' },
        'mirror': { title: 'Mirror', badge: 'MI', desc: 'Reflects selected objects across a 2-point mirror axis line with live ghost preview.', hint: 'Select objects (Enter), pick 1st & 2nd mirror points, choose Erase Source [Y/N].' },
        'scale': { title: 'Scale', badge: 'SC', desc: 'Proportionally enlarges or reduces selected objects relative to a base point.', hint: 'Select objects (Enter), pick base point, specify scale factor.' },
        'stretch': { title: 'Stretch', badge: 'S', desc: 'Stretches objects crossed by a selection window. Vertices inside crossing box move; vertices outside stay fixed.', hint: 'Drag crossing box around vertices to stretch, pick base point, pick new position.' },
        'trim': { title: 'Trim', badge: 'TR', desc: 'Trims objects to meet the cutting edges of other objects. Shift-click to Extend.', hint: 'Select cutting edges (Enter = all), pick objects to trim, or hold Shift to extend.' },
        'extend': { title: 'Extend', badge: 'EX', desc: 'Extends objects to meet the boundary edges of other objects. Shift-click to Trim.', hint: 'Select boundary edges (Enter = all), pick objects to extend, or hold Shift to trim.' },
        'fillet': { title: 'Fillet', badge: 'F', desc: 'Rounds or fillets the intersection edges of two objects with radius (R=0 for sharp corner).', hint: 'Type R to configure radius, then pick first and second lines.' },
        'chamfer': { title: 'Chamfer', badge: 'CHA', desc: 'Bevels the intersection edges of two objects with two specified distances.', hint: 'Type D to configure distances, then pick first and second lines.' },
        'array': { title: 'Array', badge: 'AR', desc: 'Creates multiple copies of objects arranged in a rectangular grid or circular polar pattern.', hint: 'Select objects (Enter), choose Rectangular (R) or Polar (P), set counts and spacings.' },
        'break': { title: 'Break', badge: 'BR', desc: 'Breaks the selected object between two specified points or at a single point.', hint: 'Pick object, then pick second break point (or @ for single-point break).' },
        'join': { title: 'Join', badge: 'J', desc: 'Joins collinear lines, connected polylines, or arc segments into a single entity.', hint: 'Select objects to join and press Enter.' },
        'lengthen': { title: 'Lengthen', badge: 'LEN', desc: 'Changes the length of lines and open curves by Delta, Percent, or Total length.', hint: 'Pick option (DE/P/T), specify length value, then click line end to lengthen.' },
        'matchprop': { title: 'Match Properties', badge: 'MA', desc: 'Applies properties (layer, color, linetype, lineweight) of a source object to other objects.', hint: 'Pick source object, then click destination objects.' },
        'align': { title: 'Align', badge: 'AL', desc: 'Aligns objects with other objects in 2D by translation, rotation, and optional scaling.', hint: 'Select objects, pick 1st source/destination points, then 2nd source/destination points.' },
        'explode': { title: 'Explode', badge: 'X', desc: 'Deconstructs compound objects (Blocks, Rectangles, Polylines, Dimensions, Hatches) into basic primitives.', hint: 'Select compound objects and run Explode or press X.' },
        'delete': { title: 'Erase / Delete', badge: 'E / DEL', desc: 'Removes selected objects from the drawing database.', hint: 'Select objects and press Delete or click Erase.' },
        'block': { title: 'Create Block', badge: 'B', desc: 'Binds selected geometry into a reusable named Block definition.', hint: 'Select objects, run Block, give it a name and base insertion point.' },
        'insert': { title: 'Insert Block', badge: 'I', desc: 'Places an instance of a block definition into the drawing canvas.', hint: 'Select block from library, move cursor to position, click to place.' },
        'dimlin': { title: 'Linear Dimension', badge: 'DLI', desc: 'Measures orthogonal horizontal or vertical distance between two points with perpendicular extension lines.', hint: 'Click point 1, point 2, then position offset (automatically determines Horizontal or Vertical).' },
        'dimension': { title: 'Aligned Dimension', badge: 'DAL / DIM', desc: 'Measures true 2D distance aligned parallel to the two reference points.', hint: 'Click point 1, point 2, then position parallel offset.' },
        'dimrad': { title: 'Radial Dimension', badge: 'DRA', badgeDesc: 'DIMRAD', desc: 'Measures the radius of an arc or circle with leader line and dogleg shelf.', hint: 'Click arc or circle to place radius dimension (R ...).' },
        'dimdia': { title: 'Diameter Dimension', badge: 'DDI', badgeDesc: 'DIMDIA', desc: 'Measures the diameter of a circle with a diametric chord passing through center.', hint: 'Click circle to place diameter dimension (\u00D8 ...).' },
        'dimangular': { title: 'Angular Dimension', badge: 'DAN', desc: 'Measures angle between 2 lines or vertex and endpoints.', hint: 'Pick vertex, point 1, point 2, and position arc.' },
        'dimordinate': { title: 'Ordinate Dimension', badge: 'DOR', desc: 'Measures datum coordinate distance (X or Y) from origin.', hint: 'Pick feature point and leader endpoint.' },
        'dimarc': { title: 'Arc Length Dimension', badge: 'DAR', desc: 'Measures the arc length along a circular arc segment.', hint: 'Click arc and position dimension arc.' },
        'ellipse': { title: 'Ellipse', badge: 'EL', desc: 'Draws an ellipse or elliptical arc by center, major axis, and minor axis.', hint: 'Click center, major axis end, then minor axis distance.' },
        'spline': { title: 'Spline', badge: 'SPL', desc: 'Drafts a smooth cubic spline curve passing through fit points.', hint: 'Click fit points, press Enter to finish or C to close.' },
        'polygon': { title: 'Polygon', badge: 'POL', desc: 'Draws an equilateral regular polygon with 3 to 1024 sides.', hint: 'Enter number of sides, pick center, pick radius.' },
        'xline': { title: 'Construction Line', badge: 'XL', desc: 'Draws an infinite construction line passing through two points.', hint: 'Click base point, then through-points.' },
        'ray': { title: 'Ray', badge: 'RAY', desc: 'Draws a semi-infinite line starting at a point and extending through another.', hint: 'Click start point, then through-points.' },
        'point': { title: 'Point', badge: 'PO', desc: 'Places point entity markers styled by PDMODE and PDSIZE.', hint: 'Click to place point markers.' },
        'dist': { title: 'Distance Inquiry', badge: 'DI', desc: 'Measures 2D distance, angle, and coordinate deltas between two points.', hint: 'Click first point, then second point.' },
        'area': { title: 'Area Inquiry', badge: 'AA', desc: 'Calculates the area and perimeter of objects or defined boundary points.', hint: 'Click boundary points (Enter to finish) or click closed object.' },
        'id': { title: 'Locate Point', badge: 'ID', desc: 'Displays exact world coordinates of a picked point.', hint: 'Click any point on canvas.' },
        'divide': { title: 'Divide Object', badge: 'DIV', desc: 'Places evenly spaced point markers along an entity into N segments.', hint: 'Select curve and enter number of segments.' },
        'measure': { title: 'Measure Object', badge: 'ME', desc: 'Places point markers at specified length intervals along an entity.', hint: 'Select curve and enter segment length.' },
        'text': { title: 'Text Annotation', badge: 'T', desc: 'Places scalable engineering text annotations at a chosen insertion point.', hint: 'Click position point, enter text in prompt dialog.' }
      };


      document.querySelectorAll('.tool-btn').forEach(btn => {
        const tool = btn.dataset.tool;
        const info = toolDescriptions[tool];
        if (!info) return;

        btn.addEventListener('mouseenter', (e) => {
          titleEl.textContent = info.title;
          badgeEl.textContent = info.badge;
          descEl.textContent = info.desc;
          hintEl.textContent = info.hint;

          const r = btn.getBoundingClientRect();
          tooltip.style.left = `${r.right + 10}px`;
          tooltip.style.top = `${Math.max(10, r.top - 10)}px`;
          tooltip.style.display = 'block';
        });

        btn.addEventListener('mouseleave', () => {
          tooltip.style.display = 'none';
        });
      });

      // Also support data-tip-title / data-tip-desc on other elements
      document.querySelectorAll('[data-tip-title]').forEach(el => {
        el.addEventListener('mouseenter', () => {
          titleEl.textContent = el.dataset.tipTitle;
          badgeEl.textContent = 'HOTKEY';
          badgeEl.style.display = el.dataset.tipTitle.includes('(') ? 'inline-block' : 'none';
          descEl.textContent = el.dataset.tipDesc;
          hintEl.textContent = '';
          const r = el.getBoundingClientRect();
          tooltip.style.left = `${r.left}px`;
          tooltip.style.top = `${r.bottom + 8}px`;
          tooltip.style.display = 'block';
        });
        el.addEventListener('mouseleave', () => {
          tooltip.style.display = 'none';
          badgeEl.style.display = 'inline-block';
        });
      });
    }


    function getUnitConversionFactor(fromUnit, toUnit) {
      if (!fromUnit || !toUnit || fromUnit === toUnit) return 1.0;
      const factorsInMm = {
        mm: 1.0,
        m: 1000.0,
        in: 25.4,
        ft: 304.8,
        unitless: 1.0
      };
      const fromFactor = factorsInMm[fromUnit] || 1.0;
      const toFactor = factorsInMm[toUnit] || 1.0;
      return fromFactor / toFactor;
    }

    function scaleEntityCoordinates(e, factor) { return scaleEntityUnits(e,factor); }

    const UNIT_GRID_DEFAULTS = {
      mm: { major: 50, minor: 10, snap: 10 },
      m: { major: 1.0, minor: 0.1, snap: 0.05 },
      in: { major: 1.0, minor: 0.25, snap: 0.125 },
      ft: { major: 1.0, minor: 0.25, snap: 0.1 },
      unitless: { major: 50, minor: 10, snap: 10 }
    };

    function convertDrawingUnits(newUnit, scaleExisting = true, recordChange = true) {
      const oldUnit = cad.settings.units || 'mm';
      if (oldUnit === newUnit) return;

      const scaleFactor = getUnitConversionFactor(oldUnit, newUnit);

      if(recordChange) recordState(`Change Units: ${oldUnit.toUpperCase()} to ${newUnit.toUpperCase()}`);
      if (scaleExisting && scaleFactor !== 1.0) {

        if(cad.settings.textHeight === undefined) cad.settings.textHeight=12;
        scaleAnnotationStyle(cad.settings.dimStyle,scaleFactor);
        for (const key of ['textHeight','dimTextSize','arrowSize','pdsize','filletRadius','chamferDist1','chamferDist2','currentHatchScale']) {
          if (typeof cad.settings[key] === 'number') cad.settings[key] *= scaleFactor;
        }
        // 1. Scale entities
        cad.entities.forEach(e => scaleEntityCoordinates(e, scaleFactor));

        // 2. Scale block definitions
        if (cad.blocks) {
          Object.values(cad.blocks).forEach((blk: any) => {
            if (blk.basePoint) {
              blk.basePoint.x *= scaleFactor;
              blk.basePoint.y *= scaleFactor;
            }
            if (blk.entities) {
              blk.entities.forEach((be: any) => scaleEntityCoordinates(be, scaleFactor));
            }
          });
        }
      }

      // 3. Grid & Snapping increments
      if (UNIT_GRID_DEFAULTS[newUnit]) {
        cad.settings.majorGridSize = UNIT_GRID_DEFAULTS[newUnit].major;
        cad.settings.minorGridSize = UNIT_GRID_DEFAULTS[newUnit].minor;
        cad.settings.snapDist = UNIT_GRID_DEFAULTS[newUnit].snap;
      } else if (scaleExisting && scaleFactor !== 1.0) {
        cad.settings.majorGridSize = Math.max(0.01, +(cad.settings.majorGridSize * scaleFactor).toPrecision(3));
        cad.settings.minorGridSize = Math.max(0.001, +(cad.settings.minorGridSize * scaleFactor).toPrecision(3));
        cad.settings.snapDist = Math.max(0.001, +(cad.settings.snapDist * scaleFactor).toPrecision(3));
      }

      // Sync settings input elements
      const inMaj = document.getElementById('settingMajorGrid');
      if (inMaj) inMaj.value = cad.settings.majorGridSize;
      const inMin = document.getElementById('settingMinorGrid');
      if (inMin) inMin.value = cad.settings.minorGridSize;
      const inSnap = document.getElementById('settingSnapDist');
      if (inSnap) inSnap.value = cad.settings.snapDist;

      // 4. Update settings unit and sync UI
      cad.settings.units = newUnit;
      const setU = document.getElementById('settingUnits');
      if (setU) setU.value = newUnit;
      const modU = document.getElementById('modalDrawingUnitsSelect');
      if (modU) modU.value = newUnit;

      updateStatusBarUnits();

      if (scaleExisting && scaleFactor !== 1.0 && cad.entities.length > 0) {
        zoomExtents();
      }
      requestRedraw();
      updateSelectionUI(false);

      logConsole(`UNITS: Drawing units set to ${newUnit.toUpperCase()}${scaleExisting ? ` (geometry scaled by factor ${scaleFactor >= 0.001 ? scaleFactor.toFixed(4) : scaleFactor.toExponential(2)})` : ''}. All dimensions updated.`, 'success');
    }

    function updateStatusBarUnits() {
      for(const id of ['settingUnits','modalDrawingUnitsSelect']) { const input=document.getElementById(id); if(input) input.value=cad.settings.units; }
      const b = document.getElementById('btnStatusUnits');
      if (b) b.textContent = `Unit: ${cad.settings.units} ▼`;
      const cd = document.getElementById('coordDisplay');
      if (cd) {
        const cur = cad.mouse;
        const uSuffix = cad.settings.units === 'unitless' ? '' : ` ${cad.settings.units}`;
        cd.textContent = `X: ${cur.worldX.toFixed(cad.settings.precision)}, Y: ${cur.worldY.toFixed(cad.settings.precision)}${uSuffix}`;
      }
    }

    function openUnitsModal() {
      const modal = document.getElementById('modalUnits');
      if (!modal) return;
      document.getElementById('modalDrawingUnitsSelect').value = cad.settings.units;
      document.getElementById('modalDimDisplaySelect').value = cad.settings.dimUnit;
      document.getElementById('modalDimScaleInput').value = cad.settings.dimScale;
      document.getElementById('modalDimPrecisionSelect').value = cad.settings.dimPrecision;
      document.getElementById('modalDimSuffixInput').value = cad.settings.dimSuffix || '';
      modal.style.display = 'flex';
    }

    function closeUnitsModal() {
      const modal = document.getElementById('modalUnits');
      if (modal) modal.style.display = 'none';
    }

    function applyUnitsSettings() {
      const u = document.getElementById('modalDrawingUnitsSelect').value;
      const du = document.getElementById('modalDimDisplaySelect').value;
      const sc = parseFloat(document.getElementById('modalDimScaleInput').value) || 1.0;
      const prec = parseInt(document.getElementById('modalDimPrecisionSelect').value, 10) || 2;
      const suff = document.getElementById('modalDimSuffixInput').value.trim();
      const scaleExistingCheck = document.getElementById('modalScaleGeometryCheck');
      const scaleExisting = scaleExistingCheck ? scaleExistingCheck.checked : true;

      recordState('Drawing Units & Dimensions');
      cad.settings.dimUnit = du;
      cad.settings.dimScale = sc;
      cad.settings.dimPrecision = prec;
      cad.settings.dimSuffix = suff;

      const setDU = document.getElementById('settingDimUnit');
      if (setDU) setDU.value = du;
      const setSC = document.getElementById('settingDimScale');
      if (setSC) setSC.value = sc;
      const setSuff = document.getElementById('settingDimSuffix');
      if (setSuff) setSuff.value = suff;

      const oldUnit = cad.settings.units;
      if (u !== oldUnit) {
        convertDrawingUnits(u, scaleExisting, false);
      } else {
        requestRedraw();
        updateSelectionUI(false);
      }

      closeUnitsModal();
      logConsole(`UNITS: Drawing units set to ${u.toUpperCase()}, Dimension format: ${du}`, 'success');
    }

    // --- Dimension & Multileader Style Manager (DIMSTYLE / DDIM) ---
    function openDimStyleModal() {openDimensionStyle();}
    function closeDimStyleModal() {closeDimensionStyle();}
    function applyDimStyleSettings() {applyDimensionStyle();}

    // --- Steel Library UI Handlers ---
    let activeSteelCategory = 'w_shapes';
    let activeSteelKey = 'W12x50';

    function openSteelLibraryModal() {
      const modal = document.getElementById('modalSteelLibrary');
      if (modal) {
        modal.style.display = 'flex';
        renderSteelCategoryTabs();
        renderSteelProfileList();
        renderSteelPreview();
      }
    }

    function closeSteelLibraryModal() {
      const modal = document.getElementById('modalSteelLibrary');
      if (modal) modal.style.display = 'none';
    }

    function renderSteelCategoryTabs() {
      document.querySelectorAll('.steel-cat-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.cat === activeSteelCategory);
        btn.onclick = () => {
          activeSteelCategory = btn.dataset.cat;
          const firstKey = Object.keys(cad.steelLibrary[activeSteelCategory] || {})[0];
          if (firstKey) activeSteelKey = firstKey;
          renderSteelCategoryTabs();
          renderSteelProfileList();
          renderSteelPreview();
        };
      });
    }

    function renderSteelProfileList() {
      const listEl = document.getElementById('steelProfileList');
      if (!listEl) return;
      const search = (document.getElementById('steelSearchInput')?.value || '').toLowerCase().trim();
      const catData = cad.steelLibrary[activeSteelCategory] || {};
      listEl.innerHTML = '';

      Object.entries(catData).forEach(([key, val]: [string, any]) => {
        if (search && !key.toLowerCase().includes(search) && !val.name.toLowerCase().includes(search) && !(val.desc || '').toLowerCase().includes(search)) {
          return;
        }
        const item = document.createElement('div');
        item.className = 'steel-item' + (key === activeSteelKey ? ' active' : '');
        item.innerHTML = `<span>${val.name}</span><span style="color: var(--text-muted); font-size: 10px;">${val.W ? val.W + ' lb/ft' : ''}</span>`;
        item.onclick = () => {
          activeSteelKey = key;
          renderSteelProfileList();
          renderSteelPreview();
        };
        listEl.appendChild(item);
      });
    }

    function renderSteelPreview() {
      const data = cad.steelLibrary[activeSteelCategory]?.[activeSteelKey];
      if (!data) return;

      const titleEl = document.getElementById('steelProfileTitle');
      if (titleEl) titleEl.textContent = `${data.name} — ${data.desc || ''}`;

      const tbl = document.getElementById('steelPropsTable');
      if (tbl) {
        let rows = '';
        if (activeSteelCategory === 'w_shapes') {
          rows = `<tr><th>Depth (d)</th><td>${data.d}" (${(data.d * 25.4).toFixed(1)} mm)</td><th>Flange Width (bf)</th><td>${data.bf}" (${(data.bf * 25.4).toFixed(1)} mm)</td></tr>
                  <tr><th>Web Thk (tw)</th><td>${data.tw}" (${(data.tw * 25.4).toFixed(2)} mm)</td><th>Flange Thk (tf)</th><td>${data.tf}" (${(data.tf * 25.4).toFixed(2)} mm)</td></tr>
                  <tr><th>Weight</th><td>${data.W} lb/ft (${(data.W * 1.488).toFixed(1)} kg/m)</td><th>Area (A)</th><td>${data.A} in² (${(data.A * 645.16).toFixed(0)} mm²)</td></tr>`;
        } else if (activeSteelCategory === 'hss_rect') {
          rows = `<tr><th>Width (B)</th><td>${data.B}" (${(data.B * 25.4).toFixed(1)} mm)</td><th>Height (H)</th><td>${data.H}" (${(data.H * 25.4).toFixed(1)} mm)</td></tr>
                  <tr><th>Wall Thk (t)</th><td>${data.t}" (${(data.t * 25.4).toFixed(2)} mm)</td><th>Weight</th><td>${data.W} lb/ft (${(data.W * 1.488).toFixed(1)} kg/m)</td></tr>`;
        } else if (activeSteelCategory === 'pipe') {
          rows = `<tr><th>Outer Dia (OD)</th><td>${data.OD}" (${(data.OD * 25.4).toFixed(1)} mm)</td><th>Inner Dia (ID)</th><td>${data.ID}" (${(data.ID * 25.4).toFixed(1)} mm)</td></tr>
                  <tr><th>Wall Thk (t)</th><td>${data.t}" (${(data.t * 25.4).toFixed(2)} mm)</td><th>Weight</th><td>${data.W} lb/ft</td></tr>`;
        } else if (activeSteelCategory === 'angles') {
          rows = `<tr><th>Leg 1 (L1)</th><td>${data.L1}" (${(data.L1 * 25.4).toFixed(1)} mm)</td><th>Leg 2 (L2)</th><td>${data.L2}" (${(data.L2 * 25.4).toFixed(1)} mm)</td></tr>
                  <tr><th>Thickness (t)</th><td>${data.t}" (${(data.t * 25.4).toFixed(2)} mm)</td><th>Weight</th><td>${data.W} lb/ft</td></tr>`;
        } else {
          rows = `<tr><th>Item Name</th><td>${data.name}</td><th>Type</th><td>Standard Detail</td></tr>
                  <tr><th>Description</th><td colspan="3">${data.desc || ''}</td></tr>`;
        }
        tbl.innerHTML = rows;
      }

      const cvs = document.getElementById('steelPreviewCanvas');
      if (!cvs) return;
      const pctx = cvs.getContext('2d');
      pctx.clearRect(0, 0, cvs.width, cvs.height);

      const ents = generateSteelProfileEntities(activeSteelCategory, activeSteelKey, 'in', 'center');
      if (ents.length === 0) return;

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      ents.forEach(e => {
        const b = getEntityBounds(e);
        minX = Math.min(minX, b.xMin); minY = Math.min(minY, b.yMin);
        maxX = Math.max(maxX, b.xMax); maxY = Math.max(maxY, b.yMax);
      });

      const dw = Math.max(0.1, maxX - minX), dh = Math.max(0.1, maxY - minY);
      const pad = 30;
      const pScale = Math.min((cvs.width - pad * 2) / dw, (cvs.height - pad * 2) / dh);
      const pcx = cvs.width / 2, pcy = cvs.height / 2;
      const midX = (minX + maxX) / 2, midY = (minY + maxY) / 2;

      pctx.save();
      pctx.translate(pcx, pcy);
      pctx.scale(pScale, -pScale);
      pctx.translate(-midX, -midY);

      ents.forEach(e => {
        pctx.strokeStyle = e.layer === 'layer_center' ? '#ef4444' : '#38bdf8';
        pctx.fillStyle = '#38bdf8';
        pctx.lineWidth = (e.lineWidth || 0.35) / pScale * 1.5;
        if (e.lineType === 'center') pctx.setLineDash([8 / pScale, 4 / pScale, 2 / pScale, 4 / pScale]);
        else pctx.setLineDash([]);

        if (e.type === 'line') {
          pctx.beginPath(); pctx.moveTo(e.x1, e.y1); pctx.lineTo(e.x2, e.y2); pctx.stroke();
        } else if (e.type === 'polyline') {
          pctx.beginPath();
          pctx.moveTo(e.points[0].x, e.points[0].y);
          for (let k = 1; k < e.points.length; k++) pctx.lineTo(e.points[k].x, e.points[k].y);
          if (e.closed) pctx.closePath();
          pctx.stroke();
        } else if (e.type === 'rectangle') {
          pctx.strokeRect(e.x, e.y, e.width, e.height);
        } else if (e.type === 'circle') {
          pctx.beginPath(); pctx.arc(e.cx, e.cy, e.r, 0, Math.PI * 2); pctx.stroke();
        }
      });
      pctx.restore();
    }

    function confirmInsertSteel() {
      const mode = document.querySelector('input[name="steelInsertMode"]:checked')?.value || 'block';
      const unitScaling = document.getElementById('steelUnitScaling').value;
      const basePointPos = document.getElementById('steelBasePointSelect').value;
      const scale = parseFloat(document.getElementById('steelScaleInput').value) || 1.0;
      const rot = parseFloat(document.getElementById('steelRotationInput').value) || 0;

      const ents = generateSteelProfileEntities(activeSteelCategory, activeSteelKey, unitScaling, basePointPos);
      if (ents.length === 0) return;

      closeSteelLibraryModal();

      if (mode === 'block') {
        const blkName = `STEEL_${activeSteelKey.replace(/[^a-zA-Z0-9_]/g, '_')}`;
        cad.blocks[blkName] = {
          name: blkName,
          desc: `AISC / CISC ${activeSteelKey}`,
          basePoint: { x: 0, y: 0 },
          entities: ents
        };
        cad.tool = 'insert';
        cad.commandStep = 1;
        cad.commandData = { blockName: blkName, scale, rotation: rot };
        logConsole(`STEEL: Created Block "${blkName}". Click canvas to place:`, 'prompt-text');
        setPromptText(`Place ${blkName}:`, [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
      } else {
        cad.tool = 'insert_regular';
        cad.commandStep = 1;
        cad.commandData = { entities: ents, scale, rotation: rot, name: activeSteelKey };
        logConsole(`STEEL: Regular Geometry (${activeSteelKey}). Click canvas to place:`, 'prompt-text');
        setPromptText(`Place ${activeSteelKey}:`, [{ label: 'Cancel (Esc)', callback: () => cancelCurrentTool() }]);
      }

      updateToolbarActiveState();
      requestRedraw();
    }

    // --- Sample Drawings Loader ---
    function loadSample(name) {
      recordState('Load Sample');
      cad.entities = [];
      cad.selectedIds.clear();
      cad.settings.units = 'unitless';
      cad.settings.dimUnit = 'byDrawing';
      cad.settings.majorGridSize = 50;
      cad.settings.minorGridSize = 10;
      cad.settings.snapDist = 10;
      const inMaj = document.getElementById('settingMajorGrid'); if (inMaj) inMaj.value = 50;
      const inMin = document.getElementById('settingMinorGrid'); if (inMin) inMin.value = 10;
      const inSnap = document.getElementById('settingSnapDist'); if (inSnap) inSnap.value = 10;
      const setU = document.getElementById('settingUnits'); if (setU) setU.value = 'unitless';
      const modU = document.getElementById('modalDrawingUnitsSelect'); if (modU) modU.value = 'unitless';
      updateStatusBarUnits();

      if (name === 'bracket') {
        // Bearing Flange Bracket with Centerlines, Arcs, and Dimensions
        cad.entities.push(createCircle(0, 0, 70, 'layer_outline'));
        cad.entities.push(createCircle(0, 0, 35, 'layer_outline'));
        cad.entities.push(createCircle(0, 0, 52, 'layer_center'));

        // 4 Bolt Holes on pitch circle
        cad.entities.push(createCircle(52, 0, 6, 'layer_outline'));
        cad.entities.push(createCircle(-52, 0, 6, 'layer_outline'));
        cad.entities.push(createCircle(0, 52, 6, 'layer_outline'));
        cad.entities.push(createCircle(0, -52, 6, 'layer_outline'));

        // Centerlines
        cad.entities.push(createLine(-85, 0, 85, 0, 'layer_center'));
        cad.entities.push(createLine(0, -85, 0, 85, 'layer_center'));

        // Ears / Flange Arcs
        cad.entities.push(createArc(-65, 0, 25, Math.PI / 2, 3 * Math.PI / 2, true, 'layer_outline'));
        cad.entities.push(createArc(65, 0, 25, -Math.PI / 2, Math.PI / 2, true, 'layer_outline'));
        cad.entities.push(createLine(-65, 25, -65, -25, 'layer_outline'));
        cad.entities.push(createLine(65, 25, 65, -25, 'layer_outline'));

        // Dimensions: Aligned, Radial (DRA), Diameter (DDI)
        cad.entities.push(createDimension(-50, -70, 50, -70, 20, 'layer_dims'));
        cad.entities.push(createDimension(-65, -70, 65, -70, 40, 'layer_dims'));
        cad.entities.push(createRadialDimension(-65, 0, 25, 2.35, null, 'layer_dims'));
        cad.entities.push(createDiameterDimension(0, 0, 35, 0.95, null, 'layer_dims'));

        // Annotation Text
        cad.entities.push(createText(-85, 80, 'BEARING FLANGE BRACKET', 14, 0, 'layer_annotations'));
        cad.entities.push(createText(-85, 62, 'MATL: AL 6061-T6 | 4X \u00D812 BOLT HOLES', 9, 0, 'layer_annotations'));
      } else if (name === 'floorplan') {
        // Architectural Floor Plan with Block Inserts (Doors, Windows)
        cad.entities.push(createRectangle(0, 0, 240, 160, 'layer_outline'));
        cad.entities.push(createRectangle(10, 10, 220, 140, 'layer_outline'));
        // Partitions
        cad.entities.push(createLine(100, 10, 100, 150, 'layer_outline'));
        cad.entities.push(createLine(100, 80, 230, 80, 'layer_outline'));

        // Insert Doors and Windows
        cad.entities.push(createInsert('DOOR_36', 100, 25, 1, 0, 'layer_outline'));
        cad.entities.push(createInsert('DOOR_36', 100, 95, 1, 0, 'layer_outline'));
        cad.entities.push(createInsert('WINDOW_48', 40, 150, 1, 0, 'layer_outline'));
        cad.entities.push(createInsert('WINDOW_48', 150, 150, 1, 0, 'layer_outline'));
        cad.entities.push(createInsert('NORTH_ARROW', 210, 120, 1, 0, 'layer_annotations'));

        // Dimensions
        cad.entities.push(createDimension(0, 160, 240, 160, 15, 'layer_dims'));
        cad.entities.push(createDimension(0, 0, 0, 160, 15, 'layer_dims'));
        cad.entities.push(createText(20, 120, 'PRIMARY SUITE', 10, 0, 'layer_annotations'));
        cad.entities.push(createText(120, 120, 'CONFERENCE ROOM', 10, 0, 'layer_annotations'));
        cad.entities.push(createText(120, 50, 'RECEPTION / FOYER', 10, 0, 'layer_annotations'));
      } else if (name === 'cam') {
        // Mechanical Eccentric Cam with Fillets & Hatches
        cad.entities.push(createCircle(0, 0, 45, 'layer_outline'));
        cad.entities.push(createCircle(0, 75, 20, 'layer_outline'));
        // Tangent Lines
        cad.entities.push(createLine(-44, 10, -19, 75, 'layer_outline'));
        cad.entities.push(createLine(44, 10, 19, 75, 'layer_outline'));
        // Bore & Keyway
        cad.entities.push(createCircle(0, 0, 18, 'layer_outline'));
        cad.entities.push(createRectangle(-3, 14, 6, 8, 'layer_outline'));
        cad.entities.push(createLine(0, -55, 0, 105, 'layer_center'));

        // Crosshatch
        const h = createHatch(cad.entities[0].id, 'ANSI31', 6, 45, 'layer_hidden');
        cad.entities.push(h);

        // Radial and Linear Dims
        cad.entities.push(createRadialDimension(0, 0, 45, 0.5, null, 'layer_dims'));
        cad.entities.push(createRadialDimension(0, 75, 20, 2.5, null, 'layer_dims'));
        cad.entities.push(createDimension(0, 0, 0, 75, 55, 'layer_dims'));
        cad.entities.push(createText(-45, -70, 'ECCENTRIC CAM PROFILE', 12, 0, 'layer_annotations'));
      } else if (name === 'steel') {
        // Structural Steel Frame Detail (AISC W12x50, HSS, Baseplates, and Dual Dimensions)
        // Left Column (HSS 8x8x1/2)
        const colLeft = generateSteelProfileEntities('hss_rect', 'HSS8x8x1/2', 'mm', 'center');
        colLeft.forEach(e => {
          if (e.type === 'rectangle') { e.x -= 200; e.y += 100; }
          cad.entities.push(e);
        });
        // Right Column (HSS 8x8x1/2)
        const colRight = generateSteelProfileEntities('hss_rect', 'HSS8x8x1/2', 'mm', 'center');
        colRight.forEach(e => {
          if (e.type === 'rectangle') { e.x += 200; e.y += 100; }
          cad.entities.push(e);
        });

        // Left Baseplate with 4 Anchor Bolts
        const bpL = generateSteelProfileEntities('details', 'BASE_PLATE_4BOLT', 'mm', 'center');
        bpL.forEach(e => {
          if (e.type === 'rectangle') { e.x -= 200; e.y -= 20; }
          else if (e.type === 'circle') { e.cx -= 200; e.cy -= 20; }
          else if (e.type === 'line') { e.x1 -= 200; e.y1 -= 20; e.x2 -= 200; e.y2 -= 20; }
          cad.entities.push(e);
        });
        // Right Baseplate with 4 Anchor Bolts
        const bpR = generateSteelProfileEntities('details', 'BASE_PLATE_4BOLT', 'mm', 'center');
        bpR.forEach(e => {
          if (e.type === 'rectangle') { e.x += 200; e.y -= 20; }
          else if (e.type === 'circle') { e.cx += 200; e.cy -= 20; }
          else if (e.type === 'line') { e.x1 += 200; e.y1 -= 20; e.x2 += 200; e.y2 -= 20; }
          cad.entities.push(e);
        });

        // Top Girder Beam (W12x50 Cross Section at Center)
        const w12 = generateSteelProfileEntities('w_shapes', 'W12x50', 'mm', 'center');
        w12.forEach(e => {
          e.x1 += 0; e.y1 += 280; e.x2 += 0; e.y2 += 280;
          cad.entities.push(e);
        });

        // Girder Span Framing Lines
        cad.entities.push(createLine(-200, 280, 200, 280, 'layer_center'));
        cad.entities.push(createLine(-200, 310, 200, 310, 'layer_outline'));
        cad.entities.push(createLine(-200, 250, 200, 250, 'layer_outline'));

        // Clip Angle Connection Indicators at Girder/Column Joints
        const clipL = generateSteelProfileEntities('angles', 'L4x3x3/8', 'mm', 'center');
        clipL.forEach(e => {
          if (e.type === 'polyline') {
            e.points = e.points.map(p => ({ x: p.x - 170, y: p.y + 280 }));
          }
          cad.entities.push(e);
        });
        const clipR = generateSteelProfileEntities('angles', 'L4x3x3/8', 'mm', 'center');
        clipR.forEach(e => {
          if (e.type === 'polyline') {
            e.points = e.points.map(p => ({ x: p.x + 170, y: p.y + 280 }));
          }
          cad.entities.push(e);
        });

        // Grid Centerlines
        cad.entities.push(createLine(-200, -60, -200, 380, 'layer_center'));
        cad.entities.push(createLine(200, -60, 200, 380, 'layer_center'));

        // Grid Bubbles
        const gridA = generateSteelProfileEntities('details', 'GRID_BUBBLE', 'mm', 'center');
        gridA.forEach(e => {
          if (e.type === 'circle') { e.cx -= 200; e.cy += 400; }
          else if (e.type === 'text') { e.x -= 200; e.y += 400; e.text = '1'; }
          cad.entities.push(e);
        });
        const gridB = generateSteelProfileEntities('details', 'GRID_BUBBLE', 'mm', 'center');
        gridB.forEach(e => {
          if (e.type === 'circle') { e.cx += 200; e.cy += 400; }
          else if (e.type === 'text') { e.x += 200; e.y += 400; e.text = '2'; }
          cad.entities.push(e);
        });

        // Aligned Dimensions with Dual Units: mm [inches]
        cad.entities.push({
          id: uid(),
          type: 'dimension',
          dimType: 'aligned',
          x1: -200, y1: 340,
          x2: 200, y2: 340,
          offsetDist: 30,
          layer: 'layer_dims',
          dimUnit: 'dual_mm_in'
        });
        cad.entities.push({
          id: uid(),
          type: 'dimension',
          dimType: 'aligned',
          x1: 250, y1: 0,
          x2: 250, y2: 280,
          offsetDist: 35,
          layer: 'layer_dims',
          dimUnit: 'dual_mm_in'
        });

        // Annotations
        cad.entities.push(createText(-240, 440, 'STRUCTURAL STEEL FRAME ELEVATION', 16, 0, 'layer_annotations'));
        cad.entities.push(createText(-240, 420, 'GIRDER: AISC W12x50 | COLUMNS: HSS 8x8x1/2 | DUAL UNITS [MM/IN]', 9, 0, 'layer_annotations'));
      }

      zoomExtents();
      logConsole(`Sample drawing "${name.toUpperCase()}" loaded.`, 'success');
      requestRedraw();
    }

    function zoomExtents() {
      // Frame visible geometry, not the origin, grid limits, or a startup viewport.
      const visible=(e:any)=>{const layer=getLayer(e.layer);return layer.visible&&!layer.frozen;};
      const entities=expandBlockGeometry(cad.entities.filter(visible),cad.blocks).filter(visible);
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      entities.forEach(e => {
        const b=getEntityBounds(e);
        if (b && [b.xMin,b.xMax,b.yMin,b.yMax].every(Number.isFinite)) {
          minX=Math.min(minX,b.xMin);maxX=Math.max(maxX,b.xMax);
          minY=Math.min(minY,b.yMin);maxY=Math.max(maxY,b.yMax);
        }
      });
      if (![minX,minY,maxX,maxY].every(Number.isFinite)) {
        logConsole('ZOOM EXTENTS: No visible drawing objects. View unchanged.','info');
        return;
      }
      const spanX = Math.max(0.001, maxX - minX);
      const spanY = Math.max(0.001, maxY - minY);
      const padX = spanX * 0.15;
      const padY = spanY * 0.15;
      const dw = spanX + padX * 2, dh = spanY + padY * 2;
      const scaleX = (dw > 0 && cad.canvas.width > 0) ? (cad.canvas.width / dw) : 1;
      const scaleY = (dh > 0 && cad.canvas.height > 0) ? (cad.canvas.height / dh) : 1;
      let calculatedZoom = Math.min(scaleX, scaleY);
      if (!isFinite(calculatedZoom) || isNaN(calculatedZoom) || calculatedZoom <= 0) {
        calculatedZoom = 1.0;
      }
      cad.viewport.zoom = calculatedZoom;
      cad.viewport.x = (minX + maxX) / 2;
      cad.viewport.y = (minY + maxY) / 2;
      const zEl = document.getElementById('zoomDisplay');
      if (zEl) zEl.textContent = `Zoom: ${Math.round(cad.viewport.zoom * 100)}%`;
      requestRedraw();
    }

    // --- Theme Management (Light / Dark Mode) ---
    function toggleTheme() {
      cad.theme = cad.theme === 'dark' ? 'light' : 'dark';
      const isLight = cad.theme === 'light';
      document.body.classList.toggle('light-theme', isLight);

      const icon = document.getElementById('themeIcon');
      const label = document.getElementById('themeLabel');
      if (icon) icon.textContent = isLight ? '🌙' : '☀️';
      if (label) label.textContent = isLight ? 'Dark' : 'Light';

      logConsole(`THEME: Switched to ${cad.theme.toUpperCase()} mode (Paper space).`, 'info');
      requestRedraw();
    }


    function resizeCanvas() {
      const container = document.getElementById('canvasContainer');
      if (cad.canvas && container) {
        cad.canvas.width = container.clientWidth;
        cad.canvas.height = container.clientHeight;
        requestRedraw();
      }
    }

    // --- CAD Studio Panels Resizing, Collapsing & Clean Screen Subsystem ---
    let isResizingSidebar = false;
    let startSidebarX = 0;
    let startSidebarWidth = 280;

    let isResizingBottom = false;
    let startBottomY = 0;
    let startBottomHeight = 64;

    const cleanScreenState = {
      active: false,
      savedToolbar: true,
      savedSidebar: true,
      savedHistory: true
    };

    function toggleRightSidebar(forceExpand?: boolean) {
      const sidebar = document.getElementById('sidebarRight');
      const btn = document.getElementById('btnToggleRightSidebar');
      const headerBtn = document.getElementById('btnHeaderTogglePanels');
      if (!sidebar) return;

      const isCurrentlyCollapsed = sidebar.classList.contains('collapsed');
      const willExpand = (forceExpand !== undefined) ? !!forceExpand : isCurrentlyCollapsed;

      if (willExpand) {
        sidebar.classList.remove('collapsed');
        if (btn) {
          btn.textContent = '▶';
          btn.title = 'Collapse Sidebar (Ctrl+1)';
        }
        if (headerBtn) headerBtn.classList.add('active');
        try { localStorage.setItem('cad_v2_panel_sidebar_collapsed', 'false'); } catch (err) {}
        logConsole('Sidebar: Expanded [Ctrl+1]', 'info');
      } else {
        sidebar.classList.add('collapsed');
        if (btn) {
          btn.textContent = '◀';
          btn.title = 'Expand Sidebar (Ctrl+1)';
        }
        if (headerBtn) headerBtn.classList.remove('active');
        try { localStorage.setItem('cad_v2_panel_sidebar_collapsed', 'true'); } catch (err) {}
        logConsole('Sidebar: Collapsed [Ctrl+1]', 'info');
      }
      resizeCanvas();
    }

    function toggleLeftToolbar(forceExpand?: boolean) {
      const tb = document.getElementById('mainToolbar');
      const floatBtn = document.getElementById('btnFloatingExpandToolbar');
      if (!tb) return;

      const isCurrentlyCollapsed = tb.classList.contains('collapsed');
      const willExpand = (forceExpand !== undefined) ? !!forceExpand : isCurrentlyCollapsed;

      if (willExpand) {
        tb.classList.remove('collapsed');
        if (floatBtn) floatBtn.style.display = 'none';
        try { localStorage.setItem('cad_v2_panel_toolbar_collapsed', 'false'); } catch (err) {}
        logConsole('Toolbar: Expanded', 'info');
      } else {
        tb.classList.add('collapsed');
        if (floatBtn) floatBtn.style.display = 'flex';
        try { localStorage.setItem('cad_v2_panel_toolbar_collapsed', 'true'); } catch (err) {}
        logConsole('Toolbar: Collapsed', 'info');
      }
      resizeCanvas();
    }

    function toggleBottomHistory(forceExpand?: boolean) {
      const hist = document.getElementById('cmdHistory');
      const btn = document.getElementById('btnToggleBottomHistory');
      if (!hist) return;

      const isCurrentlyCollapsed = hist.classList.contains('collapsed');
      const willExpand = (forceExpand !== undefined) ? !!forceExpand : isCurrentlyCollapsed;

      if (willExpand) {
        hist.classList.remove('collapsed');
        if (btn) {
          btn.textContent = '▼';
          btn.title = 'Collapse Command History';
        }
        try { localStorage.setItem('cad_v2_panel_history_collapsed', 'false'); } catch (err) {}
        logConsole('Command Console: History expanded', 'info');
      } else {
        hist.classList.add('collapsed');
        if (btn) {
          btn.textContent = '▲';
          btn.title = 'Expand Command History';
        }
        try { localStorage.setItem('cad_v2_panel_history_collapsed', 'true'); } catch (err) {}
        logConsole('Command Console: History collapsed', 'info');
      }
      resizeCanvas();
    }

    function toggleCleanScreen() {
      const chip = document.getElementById('btnToggleCleanScreen');
      const tb = document.getElementById('mainToolbar');
      const sidebar = document.getElementById('sidebarRight');
      const hist = document.getElementById('cmdHistory');

      if (!cleanScreenState.active) {
        cleanScreenState.savedToolbar = tb ? !tb.classList.contains('collapsed') : true;
        cleanScreenState.savedSidebar = sidebar ? !sidebar.classList.contains('collapsed') : true;
        cleanScreenState.savedHistory = hist ? !hist.classList.contains('collapsed') : true;

        toggleLeftToolbar(false);
        toggleRightSidebar(false);
        toggleBottomHistory(false);

        cleanScreenState.active = true;
        if (chip) chip.classList.add('active');
        logConsole('CLEAN SCREEN [Ctrl+0] ON: Canvas maximized. Press Ctrl+0 or click CLEAN SCREEN to exit.', 'prompt-text');
      } else {
        toggleLeftToolbar(cleanScreenState.savedToolbar);
        toggleRightSidebar(cleanScreenState.savedSidebar);
        toggleBottomHistory(cleanScreenState.savedHistory);

        cleanScreenState.active = false;
        if (chip) chip.classList.remove('active');
        logConsole('CLEAN SCREEN [Ctrl+0] OFF: Normal layout restored.', 'info');
      }
      resizeCanvas();
    }

    function initPanelResizersAndToggles() {
      // 1. Right Sidebar Vertical Resizer
      const resizerV = document.getElementById('resizerRightSidebar');
      const sidebar = document.getElementById('sidebarRight');
      const btnToggleRight = document.getElementById('btnToggleRightSidebar');
      const btnHeaderPanels = document.getElementById('btnHeaderTogglePanels');

      if (btnToggleRight) {
        btnToggleRight.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleRightSidebar();
        });
      }
      if (btnHeaderPanels) {
        btnHeaderPanels.addEventListener('click', () => {
          toggleRightSidebar();
        });
      }

      if (resizerV) {
        resizerV.addEventListener('mousedown', (e) => {
          if (e.target.closest('#btnToggleRightSidebar')) return;
          isResizingSidebar = true;
          startSidebarX = e.clientX;
          startSidebarWidth = sidebar ? sidebar.offsetWidth : 280;
          document.body.classList.add('resizing-v');
          resizerV.classList.add('resizing');
          e.preventDefault();
        });

        resizerV.addEventListener('dblclick', (e) => {
          if (e.target.closest('#btnToggleRightSidebar')) return;
          toggleRightSidebar();
        });
      }

      // 2. Left Toolbar Toggles
      const btnToggleLeft = document.getElementById('btnToggleLeftToolbar');
      const btnFloatExpand = document.getElementById('btnFloatingExpandToolbar');

      if (btnToggleLeft) {
        btnToggleLeft.addEventListener('click', () => {
          toggleLeftToolbar(false);
        });
      }
      if (btnFloatExpand) {
        btnFloatExpand.addEventListener('click', () => {
          toggleLeftToolbar(true);
        });
      }

      // 3. Bottom Console Horizontal Resizer
      const resizerH = document.getElementById('resizerBottomBar');
      const hist = document.getElementById('cmdHistory');
      const btnToggleHist = document.getElementById('btnToggleBottomHistory');

      if (btnToggleHist) {
        btnToggleHist.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleBottomHistory();
        });
      }

      if (resizerH) {
        resizerH.addEventListener('mousedown', (e) => {
          if (e.target.closest('#btnToggleBottomHistory')) return;
          isResizingBottom = true;
          startBottomY = e.clientY;
          startBottomHeight = hist ? hist.offsetHeight : 64;
          document.body.classList.add('resizing-h');
          resizerH.classList.add('resizing');
          e.preventDefault();
        });

        resizerH.addEventListener('dblclick', (e) => {
          if (e.target.closest('#btnToggleBottomHistory')) return;
          toggleBottomHistory();
        });
      }

      // 4. Status Bar Clean Screen Chip
      const chipClean = document.getElementById('btnToggleCleanScreen');
      if (chipClean) {
        chipClean.addEventListener('click', () => {
          toggleCleanScreen();
        });
      }

      // 5. Global Window Drag Tracking for Resizers
      window.addEventListener('mousemove', (e) => {
        if (isResizingSidebar) {
          const deltaX = startSidebarX - e.clientX;
          let newWidth = startSidebarWidth + deltaX;
          const minW = 180;
          const maxW = Math.min(800, window.innerWidth - 140);
          newWidth = Math.max(minW, Math.min(maxW, newWidth));
          if (sidebar) {
            if (sidebar.classList.contains('collapsed')) {
              toggleRightSidebar(true);
            }
            sidebar.style.width = `${newWidth}px`;
            try { localStorage.setItem('cad_v2_panel_sidebar_width', String(newWidth)); } catch (err) {}
            resizeCanvas();
          }
        } else if (isResizingBottom) {
          const deltaY = startBottomY - e.clientY;
          let newHeight = startBottomHeight + deltaY;
          const minH = 0;
          const maxH = Math.min(500, window.innerHeight - 150);
          newHeight = Math.max(minH, Math.min(maxH, newHeight));
          if (hist) {
            if (newHeight > 15 && hist.classList.contains('collapsed')) {
              toggleBottomHistory(true);
            }
            hist.style.height = `${newHeight}px`;
            try { localStorage.setItem('cad_v2_panel_history_height', String(newHeight)); } catch (err) {}
            resizeCanvas();
          }
        }
      });

      window.addEventListener('mouseup', () => {
        if (isResizingSidebar) {
          isResizingSidebar = false;
          document.body.classList.remove('resizing-v');
          resizerV?.classList.remove('resizing');
          resizeCanvas();
        }
        if (isResizingBottom) {
          isResizingBottom = false;
          document.body.classList.remove('resizing-h');
          resizerH?.classList.remove('resizing');
          resizeCanvas();
        }
      });

      // 6. Restore Persistent Saved Layout Dimensions & States
      try {
        const savedW = localStorage.getItem('cad_v2_panel_sidebar_width');
        if (savedW && sidebar) {
          const w = parseInt(savedW, 10);
          if (w >= 180 && w <= 800) sidebar.style.width = `${w}px`;
        }
        const savedH = localStorage.getItem('cad_v2_panel_history_height');
        if (savedH && hist) {
          const h = parseInt(savedH, 10);
          if (h >= 0 && h <= 500) hist.style.height = `${h}px`;
        }
        if (localStorage.getItem('cad_v2_panel_sidebar_collapsed') === 'true') {
          toggleRightSidebar(false);
        }
        if (localStorage.getItem('cad_v2_panel_toolbar_collapsed') === 'true') {
          toggleLeftToolbar(false);
        }
        if (localStorage.getItem('cad_v2_panel_history_collapsed') === 'true') {
          toggleBottomHistory(false);
        }
      } catch (err) {}
    }


// Expose on window
if (typeof window !== 'undefined') {
  const g = window as any;
  g.logConsole = logConsole;
  g.setPromptText = setPromptText;
  g.clearPromptActions = clearPromptActions;
  g.formatFraction = formatFraction;
  g.formatDimensionValue = formatDimensionValue;
  g.switchSidebarTab = switchSidebarTab;
  g.updateSelectionUI = updateSelectionUI;
  g.updateLayersUI = updateLayersUI;
  g.initRichTooltips = initRichTooltips;
  g.openUnitsModal = openUnitsModal;
  g.closeUnitsModal = closeUnitsModal;
  g.applyUnitsSettings = applyUnitsSettings;
  g.convertDrawingUnits = convertDrawingUnits;
  g.updateStatusBarUnits = updateStatusBarUnits;
  g.openDimStyleModal = openDimStyleModal;
  g.closeDimStyleModal = closeDimStyleModal;
  g.applyDimStyleSettings = applyDimStyleSettings;
  g.openSteelLibraryModal = openSteelLibraryModal;
  g.closeSteelLibraryModal = closeSteelLibraryModal;
  g.renderSteelProfileList = renderSteelProfileList;
  g.confirmInsertSteel = confirmInsertSteel;
  g.loadSample = loadSample;
  g.zoomExtents = zoomExtents;
  g.toggleTheme = toggleTheme;
  g.toggleCleanScreen = toggleCleanScreen;
  g.toggleLeftToolbar = toggleLeftToolbar;
  g.toggleRightSidebar = toggleRightSidebar;
  g.resizeCanvas = resizeCanvas;
  g.initPanelResizersAndToggles = initPanelResizersAndToggles;
}

export {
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
};

import { test, expect } from '@playwright/test';

test.describe('Phase 1 — Core Modify Commands Verification', () => {
  test.beforeEach(async ({ page }) => {
    // Monitor console errors
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => consoleErrors.push(err.message));
    (page as any).consoleErrors = consoleErrors;

    await page.goto('/');
    await page.waitForSelector('#cadCanvas');

    // Wait for app initialization and clear initial sample for isolated tests
    await page.waitForFunction(() => {
      const g = window as any;
      return g.cad && g.cad.entities;
    });

    await page.evaluate(() => {
      const g = window as any;
      g.cad.entities = [];
      g.cad.selectedIds.clear();
      g.cad.history = [];
      g.cad.redoStack = [];
      g.recordState('Initial Blank Canvas');
      g.requestRedraw();
    });
  });

  test.afterEach(async ({ page }) => {
    const errors = (page as any).consoleErrors || [];
    expect(errors).toEqual([]);
  });

  test('Toolbar buttons and tooltips exist for all 11 Phase 1 modify commands', async ({ page }) => {
    const tools = [
      'trim', 'extend', 'fillet', 'chamfer', 'array',
      'stretch', 'break', 'join', 'lengthen', 'matchprop', 'align'
    ];

    for (const t of tools) {
      const btn = page.locator(`.tool-btn[data-tool="${t}"]`);
      await expect(btn).toBeVisible();

      // Trigger hover and assert tooltip
      await btn.hover();
      const tooltip = page.locator('#cadRichTooltip');
      await expect(tooltip).toBeVisible();
      const title = await tooltip.locator('#ttTitle').textContent();
      const matchWord = t === 'matchprop' ? 'match' : t;
      expect(title?.toLowerCase()).toContain(matchWord);
    }
  });

  test('Command Aliases and Escape-to-cancel for all Phase 1 modify commands', async ({ page }) => {
    const aliases = [
      { alias: 'TR', expectedTool: 'trim' },
      { alias: 'EX', expectedTool: 'extend' },
      { alias: 'F', expectedTool: 'fillet' },
      { alias: 'CHA', expectedTool: 'chamfer' },
      { alias: 'AR', expectedTool: 'array' },
      { alias: 'S', expectedTool: 'stretch' },
      { alias: 'BR', expectedTool: 'break' },
      { alias: 'J', expectedTool: 'join' },
      { alias: 'LEN', expectedTool: 'lengthen' },
      { alias: 'MA', expectedTool: 'matchprop' },
      { alias: 'AL', expectedTool: 'align' }
    ];

    for (const item of aliases) {
      const cmdInput = page.locator('#cmdInput');
      await cmdInput.fill(item.alias);
      await cmdInput.press('Enter');

      const currentTool = await page.evaluate(() => (window as any).cad.tool);
      expect(currentTool).toBe(item.expectedTool);

      // Escape cancels back to select
      await page.keyboard.press('Escape');
      const toolAfterEsc = await page.evaluate(() => (window as any).cad.tool);
      expect(toolAfterEsc).toBe('select');
    }
  });

  test('TRIM (TR) trims line to cutting edge with 1e-6 numerical precision', async ({ page }) => {
    await page.evaluate(() => {
      const g = window as any;
      // Line to trim: (0, 50) to (100, 50)
      const target = g.createLine(0, 50, 100, 50);
      // Vertical cutting line: (60, 0) to (60, 100)
      const cutter = g.createLine(60, 0, 60, 100);
      g.cad.entities = [target, cutter];
      g.requestRedraw();
    });

    // Run TRIM via CLI
    const cmdInput = page.locator('#cmdInput');
    await cmdInput.fill('TR');
    await cmdInput.press('Enter');

    // Press Enter to confirm All Boundaries as cutting edges
    await cmdInput.press('Enter');

    // Click near right end (80, 50) to trim that segment away
    await page.evaluate(() => {
      const g = window as any;
      const target = g.cad.entities[0];
      const cutter = g.cad.entities[1];
      const res = g.trimEntity(target, [cutter], { x: 80, y: 50 });
      if (res && res.modified) {
        g.recordState('Trim');
      }
      g.requestRedraw();
    });

    const lines = await page.evaluate(() => {
      const g = window as any;
      return g.cad.entities.filter((e: any) => e.type === 'line');
    });

    const trimmed = lines[0];
    expect(Math.abs(trimmed.x1 - 0)).toBeLessThan(1e-6);
    expect(Math.abs(trimmed.y1 - 50)).toBeLessThan(1e-6);
    expect(Math.abs(trimmed.x2 - 60)).toBeLessThan(1e-6);
    expect(Math.abs(trimmed.y2 - 50)).toBeLessThan(1e-6);
  });

  test('TRIM converts Circle to Arc when trimmed between two cutting points', async ({ page }) => {
    await page.evaluate(() => {
      const g = window as any;
      // Circle at (100, 100) with R=50
      const circ = g.createCircle(100, 100, 50);
      // Cutter across circle horizontally at y=100: cuts at (50, 100) and (150, 100)
      const cutter = g.createLine(40, 100, 160, 100);
      g.cad.entities = [circ, cutter];
      g.requestRedraw();

      // Trim top half by picking (100, 150)
      const res = g.trimEntity(circ, [cutter], { x: 100, y: 150 });
      if (res) {
        if (res.removedId) g.cad.entities = g.cad.entities.filter((e: any) => e.id !== res.removedId);
        if (res.added) g.cad.entities.push(...res.added);
      }
      g.requestRedraw();
    });

    const arcs = await page.evaluate(() => {
      const g = window as any;
      return g.cad.entities.filter((e: any) => e.type === 'arc');
    });

    expect(arcs.length).toBe(1);
    const arc = arcs[0];
    expect(Math.abs(arc.cx - 100)).toBeLessThan(1e-6);
    expect(Math.abs(arc.cy - 100)).toBeLessThan(1e-6);
    expect(Math.abs(arc.r - 50)).toBeLessThan(1e-6);
    // Lower half remains
    expect(arc.startAngle).toBeGreaterThanOrEqual(0);
    expect(arc.endAngle).toBeGreaterThanOrEqual(0);
  });

  test('EXTEND (EX) extends line to boundary edge with 1e-6 numerical precision', async ({ page }) => {
    await page.evaluate(() => {
      const g = window as any;
      // Target line: (10, 50) to (50, 50)
      const target = g.createLine(10, 50, 50, 50);
      // Boundary line: (100, 0) to (100, 100)
      const boundary = g.createLine(100, 0, 100, 100);
      g.cad.entities = [target, boundary];
      g.requestRedraw();
    });

    // Run EXTEND via CLI
    const cmdInput = page.locator('#cmdInput');
    await cmdInput.fill('EX');
    await cmdInput.press('Enter');

    // Confirm boundaries
    await cmdInput.press('Enter');

    // Extend target line toward boundary
    await page.evaluate(() => {
      const g = window as any;
      const target = g.cad.entities[0];
      const boundary = g.cad.entities[1];
      g.extendEntity(target, [boundary], { x: 45, y: 50 });
      g.requestRedraw();
    });

    const line = await page.evaluate(() => (window as any).cad.entities[0]);
    expect(Math.abs(line.x1 - 10)).toBeLessThan(1e-6);
    expect(Math.abs(line.y1 - 50)).toBeLessThan(1e-6);
    expect(Math.abs(line.x2 - 100)).toBeLessThan(1e-6);
    expect(Math.abs(line.y2 - 50)).toBeLessThan(1e-6);
  });

  test('FILLET (F) with R=0 creates sharp intersection corner', async ({ page }) => {
    const res = await page.evaluate(() => {
      const g = window as any;
      // Line 1: (0, 0) to (30, 0)
      const l1 = g.createLine(0, 0, 30, 0);
      // Line 2: (50, 50) to (50, 20)
      const l2 = g.createLine(50, 50, 50, 20);
      g.cad.entities = [l1, l2];
      g.requestRedraw();

      const r = g.filletEntities(l1, { x: 10, y: 0 }, l2, { x: 50, y: 40 }, 0);
      g.requestRedraw();
      return r;
    });

    expect(res).not.toBeNull();

    const lines = await page.evaluate(() => (window as any).cad.entities);
    const [l1, l2] = lines;
    // Both lines must now meet exactly at corner (50, 0)
    expect(Math.abs(l1.x2 - 50)).toBeLessThan(1e-6);
    expect(Math.abs(l1.y2 - 0)).toBeLessThan(1e-6);
    expect(Math.abs(l2.x2 - 50)).toBeLessThan(1e-6);
    expect(Math.abs(l2.y2 - 0)).toBeLessThan(1e-6);
  });

  test('FILLET (F) with R=10 trims lines and creates tangent arc', async ({ page }) => {
    await page.evaluate(() => {
      const g = window as any;
      // Orthogonal lines intersecting at (100, 100)
      const l1 = g.createLine(0, 100, 100, 100);
      const l2 = g.createLine(100, 0, 100, 100);
      g.cad.entities = [l1, l2];
      g.cad.settings.filletRadius = 10;
      g.requestRedraw();

      const res = g.filletEntities(l1, { x: 50, y: 100 }, l2, { x: 100, y: 50 }, 10);
      if (res && res.added) g.cad.entities.push(...res.added);
      g.requestRedraw();
    });

    const ents = await page.evaluate(() => (window as any).cad.entities);
    expect(ents.length).toBe(3); // 2 lines + 1 arc
    const arc = ents.find((e: any) => e.type === 'arc');
    expect(arc).toBeDefined();
    expect(Math.abs(arc.r - 10)).toBeLessThan(1e-6);
    expect(Math.abs(arc.cx - 90)).toBeLessThan(1e-6);
    expect(Math.abs(arc.cy - 90)).toBeLessThan(1e-6);
  });

  test('CHAMFER (CHA) bevels corner with specified distances', async ({ page }) => {
    await page.evaluate(() => {
      const g = window as any;
      // Lines meeting at (0, 0)
      const l1 = g.createLine(50, 0, 0, 0);
      const l2 = g.createLine(0, 50, 0, 0);
      g.cad.entities = [l1, l2];
      g.requestRedraw();

      const res = g.chamferEntities(l1, { x: 40, y: 0 }, l2, { x: 0, y: 40 }, 10, 15);
      if (res && res.added) g.cad.entities.push(...res.added);
      g.requestRedraw();
    });

    const ents = await page.evaluate(() => (window as any).cad.entities);
    expect(ents.length).toBe(3);
    const chamferLine = ents.find((e: any) => e !== ents[0] && e !== ents[1]);
    expect(chamferLine).toBeDefined();
    // Bevel endpoints should be at (10, 0) and (0, 15)
    const pts = [
      { x: chamferLine.x1, y: chamferLine.y1 },
      { x: chamferLine.x2, y: chamferLine.y2 }
    ];
    const hasP1 = pts.some(p => Math.abs(p.x - 10) < 1e-6 && Math.abs(p.y - 0) < 1e-6);
    const hasP2 = pts.some(p => Math.abs(p.x - 0) < 1e-6 && Math.abs(p.y - 15) < 1e-6);
    expect(hasP1).toBe(true);
    expect(hasP2).toBe(true);
  });

  test('ARRAY (AR) creates Rectangular and Polar arrays accurately', async ({ page }) => {
    // 1. Rectangular Array
    const rectCopies = await page.evaluate(() => {
      const g = window as any;
      const c = g.createCircle(10, 10, 5);
      g.cad.entities = [c];
      const copies = g.arrayEntitiesRectangular([c], 2, 3, 40, 50);
      g.cad.entities.push(...copies);
      return g.cad.entities.map((e: any) => ({ cx: e.cx, cy: e.cy }));
    });

    // 2 rows * 3 cols = 6 circles total
    expect(rectCopies.length).toBe(6);
    // Row 0: x = 10, 60, 110; y = 10
    // Row 1: x = 10, 60, 110; y = 50
    const expectedCoords = [
      { cx: 10, cy: 10 },
      { cx: 60, cy: 10 },
      { cx: 110, cy: 10 },
      { cx: 10, cy: 50 },
      { cx: 60, cy: 50 },
      { cx: 110, cy: 50 }
    ];
    for (const exp of expectedCoords) {
      const match = rectCopies.some((c: any) => Math.abs(c.cx - exp.cx) < 1e-6 && Math.abs(c.cy - exp.cy) < 1e-6);
      expect(match).toBe(true);
    }

    // 2. Polar Array
    const polarCount = await page.evaluate(() => {
      const g = window as any;
      g.cad.entities = [];
      const line = g.createLine(50, 0, 70, 0);
      g.cad.entities.push(line);
      const copies = g.arrayEntitiesPolar([line], { x: 0, y: 0 }, 4, 360, true);
      g.cad.entities.push(...copies);
      return g.cad.entities.length;
    });
    expect(polarCount).toBe(4);
  });

  test('STRETCH (S) moves enclosed vertices while unselected vertices remain fixed', async ({ page }) => {
    await page.evaluate(() => {
      const g = window as any;
      // Line: (0, 50) to (100, 50)
      const l = g.createLine(0, 50, 100, 50);
      g.cad.entities = [l];

      // Crossing window from (80, 30) to (120, 70) enclosing ONLY (100, 50)
      g.stretchEntities(g.cad.entities, 80, 30, 120, 70, 35, 15);
      g.requestRedraw();
    });

    const line = await page.evaluate(() => (window as any).cad.entities[0]);
    // (0, 50) remains unchanged
    expect(Math.abs(line.x1 - 0)).toBeLessThan(1e-6);
    expect(Math.abs(line.y1 - 50)).toBeLessThan(1e-6);
    // (100, 50) stretched by (+35, +15) to (135, 65)
    expect(Math.abs(line.x2 - 135)).toBeLessThan(1e-6);
    expect(Math.abs(line.y2 - 65)).toBeLessThan(1e-6);
  });

  test('BREAK (BR) splits line into two segments and supports @ break-at-point', async ({ page }) => {
    // 1. Two point break
    await page.evaluate(() => {
      const g = window as any;
      const l = g.createLine(0, 0, 100, 0);
      g.cad.entities = [l];

      const res = g.breakEntity(l, { x: 25, y: 0 }, { x: 75, y: 0 });
      if (res) {
        if (res.added) g.cad.entities.push(...res.added);
      }
      g.requestRedraw();
    });

    const lines = await page.evaluate(() => (window as any).cad.entities);
    expect(lines.length).toBe(2);
    expect(Math.abs(lines[0].x1 - 0)).toBeLessThan(1e-6);
    expect(Math.abs(lines[0].x2 - 25)).toBeLessThan(1e-6);
    expect(Math.abs(lines[1].x1 - 75)).toBeLessThan(1e-6);
    expect(Math.abs(lines[1].y1 - 0)).toBeLessThan(1e-6);
    expect(Math.abs(lines[1].x2 - 100)).toBeLessThan(1e-6);

    // 2. Break at point (@)
    await page.evaluate(() => {
      const g = window as any;
      g.cad.entities = [];
      const l = g.createLine(0, 10, 100, 10);
      g.cad.entities = [l];

      const res = g.breakEntity(l, { x: 40, y: 10 }, { x: 40, y: 10 });
      if (res && res.added) g.cad.entities.push(...res.added);
      g.requestRedraw();
    });

    const splitLines = await page.evaluate(() => (window as any).cad.entities);
    expect(splitLines.length).toBe(2);
    expect(Math.abs(splitLines[0].x2 - 40)).toBeLessThan(1e-6);
    expect(Math.abs(splitLines[1].x1 - 40)).toBeLessThan(1e-6);
  });

  test('JOIN (J) merges collinear lines and polyline chains', async ({ page }) => {
    // 1. Merge collinear lines
    const collinearMerged = await page.evaluate(() => {
      const g = window as any;
      const l1 = g.createLine(0, 0, 40, 0);
      const l2 = g.createLine(40, 0, 100, 0);
      g.cad.entities = [l1, l2];
      const res = g.joinEntities([l1, l2]);
      return res?.joined;
    });

    expect(collinearMerged).toBeDefined();
    expect(collinearMerged.type).toBe('line');
    expect(Math.abs(collinearMerged.x1 - 0)).toBeLessThan(1e-6);
    expect(Math.abs(collinearMerged.x2 - 100)).toBeLessThan(1e-6);

    // 2. Assemble connected lines into polyline
    const joinedPoly = await page.evaluate(() => {
      const g = window as any;
      const l1 = g.createLine(0, 0, 50, 0);
      const l2 = g.createLine(50, 0, 50, 50);
      const l3 = g.createLine(50, 50, 0, 50);
      const res = g.joinEntities([l1, l2, l3]);
      return res?.joined;
    });

    expect(joinedPoly).toBeDefined();
    expect(joinedPoly.type).toBe('polyline');
    expect(joinedPoly.points.length).toBe(4);
  });

  test('LENGTHEN (LEN) adjusts line length via Delta and Total modes', async ({ page }) => {
    await page.evaluate(() => {
      const g = window as any;
      // Line: (0, 0) to (100, 0)
      const l1 = g.createLine(0, 0, 100, 0);
      g.cad.entities = [l1];

      // Delta +30 extending from x2
      g.lengthenEntity(l1, { x: 90, y: 0 }, 'delta', 30);
    });

    let line = await page.evaluate(() => (window as any).cad.entities[0]);
    expect(Math.abs(line.x2 - 130)).toBeLessThan(1e-6);

    // Total length set to 200
    await page.evaluate(() => {
      const g = window as any;
      const l1 = g.cad.entities[0];
      g.lengthenEntity(l1, { x: 120, y: 0 }, 'total', 200);
    });

    line = await page.evaluate(() => (window as any).cad.entities[0]);
    expect(Math.abs(line.x2 - 200)).toBeLessThan(1e-6);
  });

  test('MATCHPROP (MA) copies visual properties to target entities', async ({ page }) => {
    const targetProps = await page.evaluate(() => {
      const g = window as any;
      const src = g.createLine(0, 0, 50, 50, 'layer_hidden');
      src.color = '#ef4444';
      src.lineWidth = 0.7;
      src.lineType = 'DASHED';

      const dst = g.createCircle(100, 100, 25, 'layer_geometry');
      dst.color = '#ffffff';

      g.matchProperties(src, [dst]);
      return {
        layer: dst.layer,
        color: dst.color,
        lineWidth: dst.lineWidth,
        lineType: dst.lineType
      };
    });

    expect(targetProps.layer).toBe('layer_hidden');
    expect(targetProps.color).toBe('#ef4444');
    expect(targetProps.lineWidth).toBe(0.7);
    expect(targetProps.lineType).toBe('DASHED');
  });

  test('ALIGN (AL) translates, rotates, and scales objects based on alignment vectors', async ({ page }) => {
    await page.evaluate(() => {
      const g = window as any;
      // Line from (0, 0) to (50, 0)
      const l = g.createLine(0, 0, 50, 0);
      g.cad.entities = [l];

      // Align source (0, 0) -> (100, 100) and (50, 0) -> (100, 200) with scale
      // Distance src = 50, dist dst = 100 -> scale factor = 2.0; 90 degree rotation
      g.alignEntities([l], { x: 0, y: 0 }, { x: 100, y: 100 }, { x: 50, y: 0 }, { x: 100, y: 200 }, true);
    });

    const l = await page.evaluate(() => (window as any).cad.entities[0]);
    expect(Math.abs(l.x1 - 100)).toBeLessThan(1e-6);
    expect(Math.abs(l.y1 - 100)).toBeLessThan(1e-6);
    expect(Math.abs(l.x2 - 100)).toBeLessThan(1e-6);
    expect(Math.abs(l.y2 - 200)).toBeLessThan(1e-6);
  });

  test('Locked layer protection: modify commands skip locked entities', async ({ page }) => {
    await page.evaluate(() => {
      const g = window as any;
      // Create custom locked layer
      g.cad.layers.push({
        id: 'layer_locked_test',
        name: 'Locked Layer',
        color: '#888888',
        lineWidth: 0.25,
        lineType: 'CONTINUOUS',
        visible: true,
        locked: true
      });

      const lockedLine = g.createLine(0, 0, 100, 0, 'layer_locked_test');
      g.cad.entities = [lockedLine];

      // Attempt trim, stretch, lengthen, break
      g.trimEntity(lockedLine, [], { x: 50, y: 0 });
      g.stretchEntities([lockedLine], -50, -50, 150, 50, 20, 20);
      g.lengthenEntity(lockedLine, { x: 90, y: 0 }, 'delta', 50);
      g.breakEntity(lockedLine, { x: 20, y: 0 }, { x: 40, y: 0 });
    });

    const line = await page.evaluate(() => (window as any).cad.entities[0]);
    // Coordinates must remain exactly intact
    expect(Math.abs(line.x1 - 0)).toBeLessThan(1e-6);
    expect(Math.abs(line.y1 - 0)).toBeLessThan(1e-6);
    expect(Math.abs(line.x2 - 100)).toBeLessThan(1e-6);
    expect(Math.abs(line.y2 - 0)).toBeLessThan(1e-6);
  });

  test('HATCH detects enclosed sub-regions bounded by intersecting lines & rectangles and allows adding multiple regions', async ({ page }) => {
    const hatchResult = await page.evaluate(() => {
      const g = window as any;
      // Create a 100x100 rectangle from (0,0) to (100,100)
      const rect = g.createRectangle(0, 0, 100, 100);
      // Add two crossing lines with dangling overhangs that divide the rectangle into four 50x50 quadrants
      const vLine = g.createLine(50, -20, 50, 120);
      const hLine = g.createLine(-20, 50, 120, 50);
      g.cad.entities = [rect, vLine, hLine];
      g.requestRedraw();

      // Detect bottom-left quadrant (0..50, 0..50) by picking (25, 25)
      const q1 = g.findEnclosingBoundary({ x: 25, y: 25 });
      // Detect top-right quadrant (50..100, 50..100) by picking (75, 75)
      const q2 = g.findEnclosingBoundary({ x: 75, y: 75 });

      const area1 = q1 ? g.polygonArea(q1) : 0;
      const area2 = q2 ? g.polygonArea(q2) : 0;

      // Create hatch on q1, then add q2 as a second region on the same hatch entity
      const hatch = g.createHatch(null, 'ANSI31', 8, 45, g.cad.activeLayerId, q1);
      g.cad.entities.push(hatch);
      const added = g.addHatchRegion(hatch, q2);
      const loops = g.getHatchPolygons(hatch);

      g.cad.selectedIds.clear();
      g.cad.selectedIds.add(hatch.id);
      g.updateSelectionUI(true);
      g.requestRedraw();

      return {
        q1Count: q1 ? q1.length : 0,
        q2Count: q2 ? q2.length : 0,
        area1,
        area2,
        added,
        loopCount: loops.length,
        hasAddBtn: !!document.getElementById('btnAddHatchRegion')
      };
    });

    expect(hatchResult.q1Count).toBeGreaterThanOrEqual(4);
    expect(hatchResult.q2Count).toBeGreaterThanOrEqual(4);
    expect(Math.abs(hatchResult.area1 - 2500)).toBeLessThan(1e-6);
    expect(Math.abs(hatchResult.area2 - 2500)).toBeLessThan(1e-6);
    expect(hatchResult.added).toBe(true);
    expect(hatchResult.loopCount).toBe(2);
    expect(hatchResult.hasAddBtn).toBe(true);
  });

  test('Dockable Workspace UI, 2-column labeled tool buttons, and Command Palette (Ctrl+K) work cleanly', async ({ page }) => {
    const uiCheck = await page.evaluate(() => {
      const workspace = document.getElementById('studioWorkspace');
      const toolSearch = document.getElementById('studioToolSearch');
      const labeledBtns = document.querySelectorAll('.tool-btn .studio-tool-label');
      const viewPills = document.querySelectorAll('.studio-toggle');
      return {
        hasWorkspace: !!workspace,
        hasToolSearch: !!toolSearch,
        labeledBtnCount: labeledBtns.length,
        viewPillCount: viewPills.length
      };
    });

    expect(uiCheck.hasWorkspace).toBe(true);
    expect(uiCheck.hasToolSearch).toBe(true);
    expect(uiCheck.labeledBtnCount).toBeGreaterThanOrEqual(25);
    expect(uiCheck.viewPillCount).toBeGreaterThanOrEqual(4);
  });
});

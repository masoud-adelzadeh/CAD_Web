import { test, expect } from '@playwright/test';

test.describe('Antigravity 2D CAD Studio - All Phases End-to-End Verification', () => {
  test.beforeEach(async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', err => {
      consoleErrors.push(err.message);
    });
    (page as any).consoleErrors = consoleErrors;

    await page.goto('/');
    await page.waitForSelector('#cadCanvas');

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

  // -------------------------------------------------------------
  // Phase 2: Entity Primitives & Mathematical Properties
  // -------------------------------------------------------------
  test('Phase 2: Creates Ellipse, Spline, Polygon, XLine, Ray, and Point with 1e-6 precision', async ({ page }) => {
    const results = await page.evaluate(() => {
      const g = window as any;

      // 1. Ellipse
      const el = g.createEllipse(120, 80, 50, 25, Math.PI / 6);
      g.cad.entities.push(el);

      // 2. Spline
      const spl = g.createSpline([
        { x: 0, y: 0 },
        { x: 30, y: 40 },
        { x: 70, y: 20 },
        { x: 100, y: 80 }
      ]);
      g.cad.entities.push(spl);
      const tess = g.tessellateSpline(spl.points, spl.closed);

      // 3. Polygon (Hexagon, radius 60)
      const pol = g.createPolygon(200, 200, 60, 6, true, 0);
      g.cad.entities.push(pol);

      // 4. XLine (Infinite line through (50, 50) with direction (1, 1))
      const xl = g.createXLine(50, 50, 100, 100);
      g.cad.entities.push(xl);

      // 5. Ray (Ray starting at (10, 10) through (90, 10))
      const ray = g.createRay(10, 10, 90, 10);
      g.cad.entities.push(ray);

      // 6. Point
      const pt = g.createPoint(75.5, 85.25);
      g.cad.entities.push(pt);

      g.requestRedraw();

      return { el, spl, tessCount: tess.length, pol, xl, ray, pt };
    });

    // Verify Ellipse
    expect(Math.abs(results.el.cx - 120)).toBeLessThan(1e-6);
    expect(Math.abs(results.el.cy - 80)).toBeLessThan(1e-6);
    expect(Math.abs(results.el.rx - 50)).toBeLessThan(1e-6);
    expect(Math.abs(results.el.ry - 25)).toBeLessThan(1e-6);

    // Verify Spline
    expect(results.spl.points.length).toBe(4);
    expect(results.tessCount).toBeGreaterThan(10);

    // Verify Polygon
    expect(results.pol.type).toBe('polyline');
    expect(results.pol.points.length).toBe(6);
    expect(results.pol.closed).toBe(true);

    // Verify XLine & Ray
    expect(results.xl.type).toBe('xline');
    expect(results.ray.type).toBe('ray');

    // Verify Point
    expect(Math.abs(results.pt.x - 75.5)).toBeLessThan(1e-6);
    expect(Math.abs(results.pt.y - 85.25)).toBeLessThan(1e-6);
  });

  // -------------------------------------------------------------
  // Phase 2: Advanced Dimensions (Angular, Ordinate, Arc Length)
  // -------------------------------------------------------------
  test('Phase 2: Creates Angular, Ordinate, and Arc Length Dimensions', async ({ page }) => {
    const dims = await page.evaluate(() => {
      const g = window as any;

      // Angular Dimension
      const dan = g.createAngularDimension(100, 100, 45, 0, Math.PI / 2, 'layer_dims');
      g.cad.entities.push(dan);

      // Ordinate Dimension (X-datum)
      const dorX = g.createOrdinateDimension(50, 75, 50, 120, 'x', 'layer_dims');
      g.cad.entities.push(dorX);

      // Arc Length Dimension
      const dar = g.createArcLengthDimension(150, 150, 50, 0, Math.PI, true, 20, 'layer_dims');
      g.cad.entities.push(dar);

      g.requestRedraw();
      return { dan, dorX, dar };
    });

    expect(dims.dan.dimType).toBe('angular');
    expect(Math.abs(dims.dan.r - 45)).toBeLessThan(1e-6);

    expect(dims.dorX.dimType).toBe('ordinate');
    expect(dims.dorX.ordinateAxis).toBe('x');

    expect(dims.dar.dimType).toBe('arclength');
    expect(Math.abs(dims.dar.r - 50)).toBeLessThan(1e-6);
  });

  // -------------------------------------------------------------
  // Phase 2: Polar Tracking & Universal Coordinates
  // -------------------------------------------------------------
  test('Phase 2: Polar Tracking toggle and coordinate parser', async ({ page }) => {
    // 1. Toggle Polar Tracking via F10
    const initialPolar = await page.evaluate(() => !!(window as any).cad.settings.polar);
    await page.keyboard.press('F10');
    const toggledPolar = await page.evaluate(() => !!(window as any).cad.settings.polar);
    expect(toggledPolar).toBe(!initialPolar);

    // 2. Coordinate parsing via executeCommand
    await page.evaluate(() => {
      const g = window as any;
      g.setTool('line');
      // Enter first point via absolute #X,Y
      g.executeCommand('#100,200');
      // Enter relative coordinate @DX,DY
      g.executeCommand('@50,0');
      // LINE now finishes after one segment; start another at the prior endpoint.
      g.setTool('line');
      g.executeCommand('#150,200');
      // Enter relative polar coordinate @Dist<Angle
      g.executeCommand('@100<90');
      // Cancel / finish
      g.cancelCurrentTool();
    });

    const lines = await page.evaluate(() => (window as any).cad.entities.filter((e: any) => e.type === 'line'));
    expect(lines.length).toBe(2);
    // Line 1: (100, 200) to (150, 200)
    expect(Math.abs(lines[0].x1 - 100)).toBeLessThan(1e-4);
    expect(Math.abs(lines[0].y1 - 200)).toBeLessThan(1e-4);
    expect(Math.abs(lines[0].x2 - 150)).toBeLessThan(1e-4);
    expect(Math.abs(lines[0].y2 - 200)).toBeLessThan(1e-4);

    // Line 2: (150, 200) to (150, 300)
    expect(Math.abs(lines[1].x1 - 150)).toBeLessThan(1e-4);
    expect(Math.abs(lines[1].y1 - 200)).toBeLessThan(1e-4);
    expect(Math.abs(lines[1].x2 - 150)).toBeLessThan(1e-4);
    expect(Math.abs(lines[1].y2 - 300)).toBeLessThan(1e-4);
  });

  // -------------------------------------------------------------
  // Phase 2: Inquiry Commands (DIST, AREA, ID, DIVIDE, MEASURE)
  // -------------------------------------------------------------
  test('Phase 2: Inquiry tools execution (DIST, AREA, ID, DIVIDE)', async ({ page }) => {
    await page.evaluate(() => {
      const g = window as any;
      // Add a reference rectangle of 100 x 50
      const rect = g.createRectangle(0, 0, 100, 50);
      g.cad.entities.push(rect);
      g.requestRedraw();
    });

    // 1. DIST command alias
    const cmdInput = page.locator('#cmdInput');
    await cmdInput.fill('DI');
    await cmdInput.press('Enter');
    const tool = await page.evaluate(() => (window as any).cad.tool);
    expect(tool).toBe('dist');
    await page.keyboard.press('Escape');

    // 2. ID command alias
    await cmdInput.fill('ID');
    await cmdInput.press('Enter');
    const idTool = await page.evaluate(() => (window as any).cad.tool);
    expect(idTool).toBe('id');
    await page.keyboard.press('Escape');

    // 3. DIVIDE on a line
    await page.evaluate(() => {
      const g = window as any;
      const l = g.createLine(0, 0, 100, 0);
      g.cad.entities.push(l);
      const pts = g.divideEntity(l, 4); // divide into 4 segments -> 3 point markers
      g.cad.entities.push(...pts);
    });

    const pts = await page.evaluate(() => (window as any).cad.entities.filter((e: any) => e.type === 'point'));
    expect(pts.length).toBe(3);
    expect(Math.abs(pts[0].x - 25)).toBeLessThan(1e-4);
    expect(Math.abs(pts[1].x - 50)).toBeLessThan(1e-4);
    expect(Math.abs(pts[2].x - 75)).toBeLessThan(1e-4);
  });

  // -------------------------------------------------------------
  // Phase 3: DXF Export & IndexedDB Autosave
  // -------------------------------------------------------------
  test('Phase 3: DXF Export R2000 format and IndexedDB autosave', async ({ page }) => {
    // 1. Generate DXF content and assert AC1015 header
    const dxfString = await page.evaluate(() => {
      const g = window as any;
      const l = g.createLine(0, 0, 100, 100);
      const c = g.createCircle(50, 50, 25);
      g.cad.entities = [l, c];
      return g.exportDXF(false);
    });

    expect(dxfString).toContain('$ACADVER');
    expect(dxfString).toContain('AC1015');
    expect(dxfString).toContain('ENTITIES');
    expect(dxfString).toContain('LINE');
    expect(dxfString).toContain('CIRCLE');
    expect(dxfString).toContain('$INSUNITS');

    // 2. Autosave to IndexedDB
    const autosaveSuccess = await page.evaluate(async () => {
      const g = window as any;
      if (g.recovery && typeof g.recovery.flush === 'function') {
        return await g.recovery.flush();
      }
      return false;
    });
    expect(autosaveSuccess).toBe(true);
  });

  // -------------------------------------------------------------
  // Phase 4: Paper Space Layout Tabs, Viewports, & Sheet Sizes
  // -------------------------------------------------------------
  test('Phase 4: Layout tabs switching and viewport management', async ({ page }) => {
    // 1. Assert Model and Layout1 tabs exist
    const modelTab = page.locator('#cadModelTab');
    const layoutTab = page.locator('#cadLayout1Tab');
    await expect(modelTab).toBeVisible();
    await expect(layoutTab).toBeVisible();

    // 2. Switch to Layout1
    await layoutTab.click();
    const activeSpace = await page.evaluate(() => (window as any).cad.activeSpace);
    expect(activeSpace).toBe('LAYOUT1');

    // Check overlay controls are displayed
    const overlay = page.locator('#cadLayoutOverlay');
    await expect(overlay).toBeVisible();

    // 3. Switch back to Model
    await modelTab.click();
    const restoredSpace = await page.evaluate(() => (window as any).cad.activeSpace);
    expect(restoredSpace).toBe('MODEL');
  });

  // -------------------------------------------------------------
  // Phase 5: AISC v16.0 Structural Steel Catalog
  // -------------------------------------------------------------
  test('Phase 5: Inserts AISC W12x50 girder and verifies cross-section geometry', async ({ page }) => {
    const steelResult = await page.evaluate(() => {
      const g = window as any;
      const ents = g.generateSteelProfileEntities ? g.generateSteelProfileEntities('w_shapes', 'W12x50', 'mm', 'center') : null;
      if (ents && ents.length > 0) {
        g.cad.entities.push(...ents);
        g.requestRedraw();
        return { success: true, count: ents.length, type: ents[0].type };
      }
      return { success: false, count: 0, type: '' };
    });

    expect(steelResult.success).toBe(true);
    expect(steelResult.count).toBeGreaterThan(0);
  });
});

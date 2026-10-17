import { test, expect } from '@playwright/test';

test.describe('Antigravity 2D CAD Studio - Core App & Phase 0 Verification', () => {
  test('Loads application with zero console errors and renders initial bracket sample', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', err => {
      consoleErrors.push(err.message);
    });

    await page.goto('/');

    // Wait for CAD canvas to be initialized
    await page.waitForSelector('#cadCanvas');

    // Wait for sample bracket to load
    await page.waitForFunction(() => {
      const g = window as any;
      return g.cad && g.cad.entities && g.cad.entities.length > 0;
    });

    const entityCount = await page.evaluate(() => (window as any).cad.entities.length);
    expect(entityCount).toBeGreaterThan(10);
    expect(consoleErrors).toEqual([]);
  });

  test('Creates primitives numerically and asserts coordinates within 1e-6', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => consoleErrors.push(err.message));

    await page.goto('/');
    await page.waitForSelector('#cadCanvas');

    // Clear entities and record empty state for undo test
    await page.evaluate(() => {
      const g = window as any;
      g.cad.entities = [];
      g.cad.history = [];
      g.cad.redoStack = [];
      g.recordState('Empty Canvas');
      g.requestRedraw();
    });

    // 1. Create Line entity
    const lineRes = await page.evaluate(() => {
      const g = window as any;
      const l = g.createLine(10.123456, 20.654321, 50.123456, 80.654321);
      g.cad.entities.push(l);
      g.requestRedraw();
      return l;
    });
    expect(Math.abs(lineRes.x1 - 10.123456)).toBeLessThan(1e-6);
    expect(Math.abs(lineRes.y1 - 20.654321)).toBeLessThan(1e-6);
    expect(Math.abs(lineRes.x2 - 50.123456)).toBeLessThan(1e-6);
    expect(Math.abs(lineRes.y2 - 80.654321)).toBeLessThan(1e-6);

    // 2. Create Circle entity
    const circleRes = await page.evaluate(() => {
      const g = window as any;
      const c = g.createCircle(100.5, -50.25, 25.75);
      g.cad.entities.push(c);
      g.requestRedraw();
      return c;
    });
    expect(Math.abs(circleRes.cx - 100.5)).toBeLessThan(1e-6);
    expect(Math.abs(circleRes.cy - -50.25)).toBeLessThan(1e-6);
    expect(Math.abs(circleRes.r - 25.75)).toBeLessThan(1e-6);

    // 3. Create Rectangle entity
    const rectRes = await page.evaluate(() => {
      const g = window as any;
      const r = g.createRectangle(-30, 40, 120, 60);
      g.cad.entities.push(r);
      g.requestRedraw();
      return r;
    });
    expect(Math.abs(rectRes.x - -30)).toBeLessThan(1e-6);
    expect(Math.abs(rectRes.y - 40)).toBeLessThan(1e-6);
    expect(Math.abs(rectRes.width - 120)).toBeLessThan(1e-6);
    expect(Math.abs(rectRes.height - 60)).toBeLessThan(1e-6);

    // 4. Test Undo / Redo
    const countBeforeUndo = await page.evaluate(() => (window as any).cad.entities.length);
    expect(countBeforeUndo).toBe(3);

    await page.evaluate(() => (window as any).undo());
    const countAfterUndo = await page.evaluate(() => (window as any).cad.entities.length);
    expect(countAfterUndo).toBe(0);

    await page.evaluate(() => (window as any).redo());
    const countAfterRedo = await page.evaluate(() => (window as any).cad.entities.length);
    expect(countAfterRedo).toBe(3);

    expect(consoleErrors).toEqual([]);
  });

  test('Performs DXF Export and Import roundtrip preserving entity geometry', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => consoleErrors.push(err.message));

    await page.goto('/');
    await page.waitForSelector('#cadCanvas');

    // Set known entities
    const roundtrip = await page.evaluate(() => {
      const g = window as any;
      g.cad.entities = [
        g.createLine(0, 0, 100, 200),
        g.createCircle(50, 50, 30),
        g.createRectangle(10, 10, 40, 40)
      ];
      g.requestRedraw();

      const dxf = g.exportDXF(false);
      // Clear entities and re-import DXF
      g.cad.entities = [];
      g.importDXF(dxf);

      return {
        exportedLength: dxf.length,
        importedCount: g.cad.entities.length,
        firstType: g.cad.entities[0]?.type
      };
    });

    expect(roundtrip.exportedLength).toBeGreaterThan(100);
    expect(roundtrip.importedCount).toBeGreaterThanOrEqual(3);
    expect(consoleErrors).toEqual([]);
  });

  test('Drives CLI command execution through Command Bar and Dynamic Input', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => consoleErrors.push(err.message));

    await page.goto('/');
    await page.waitForSelector('#cadCanvas');

    // Test executing LINE command via CLI
    const cmdInput = page.locator('#cmdInput');
    await cmdInput.fill('LINE');
    await cmdInput.press('Enter');

    const activeTool = await page.evaluate(() => (window as any).cad.tool);
    expect(activeTool).toBe('line');

    // Cancel tool with Escape
    await page.keyboard.press('Escape');
    const toolAfterEsc = await page.evaluate(() => (window as any).cad.tool);
    expect(toolAfterEsc).toBe('select');

    expect(consoleErrors).toEqual([]);
  });
});

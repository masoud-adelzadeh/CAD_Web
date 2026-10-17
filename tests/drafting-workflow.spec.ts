import { test, expect, Page } from '@playwright/test';
const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on('pageerror', e => list.push(e.message));
});
test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([]);
});
async function ready(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).drawingWorkspace);
  await page.evaluate(() => {
    const g = window as any;
    g.cad.entities = [];
    g.cad.history = [];
    g.cad.redoStack = [];
    Object.assign(g.cad.settings, { osnap: false, snap: false, ortho: false });
    g.cad.viewport = { x: 0, y: 0, zoom: 2 };
    g.requestRedraw();
  });
}
async function clickWorld(page: Page, x: number, y: number) {
  const p = await page.evaluate(({ x, y }) => {
    const g = window as any, p = g.worldToScreen(x, y), r = g.cad.canvas.getBoundingClientRect();
    return { x: p.x + r.left, y: p.y + r.top };
  }, { x, y });
  await page.mouse.click(p.x, p.y);
}
test('unit conversion scales annotation, hatches and blocks once with working undo', async ({ page }) => {
  await ready(page);
  const r = await page.evaluate(() => {
    const g = window as any, c = g.cad;
    c.settings.units = 'mm';
    c.settings.dimStyle.textHeight = 10;
    c.settings.dimStyle.extLineOffset = 2;
    c.entities = [g.createLine(0, 0, 1000, 0), g.createText(100, 100, 'note', 20), g.createDimension(0, 0, 1000, 0, 50), g.createInsert('test', 1000, 0, 2, 0), { id: 'h', type: 'hatch', layer: 'layer_0', scale: 8, boundaryPoints: [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 200 }], extraBoundaries: [[{ x: 300, y: 300 }, { x: 400, y: 300 }, { x: 400, y: 400 }]] }];
    c.blocks.test = { basePoint: { x: 10, y: 0 }, entities: [g.createLine(10, 0, 510, 0)] };
    const hatchBefore = g.generateHatchLines(c.entities[4]).length;
    g.convertDrawingUnits('m', true);
    const hatchAfter = g.generateHatchLines(c.entities[4]).length;
    const converted = JSON.parse(JSON.stringify({ e: c.entities, style: c.settings.dimStyle, b: c.blocks.test }));
    g.undo();
    const undone = { x: c.entities[0].x2, h: c.settings.dimStyle.textHeight, u: c.settings.units };
    g.redo();
    return { converted, undone, redo: c.settings.units, hatchBefore, hatchAfter };
  });
  expect(r.converted.e[0].x2).toBe(1);
  expect(r.converted.e[1].height).toBe(.02);
  expect(r.converted.e[2].offsetDist).toBe(.05);
  expect(r.converted.e[3].scale).toBe(2);
  expect(r.converted.b.entities[0].x2).toBe(.51);
  expect(r.converted.e[4].extraBoundaries[0][0]).toEqual({ x: .3, y: .3 });
  expect(r.converted.style.textHeight).toBe(.01);
  expect(r.converted.style.extLineOffset).toBe(.002);
  expect(r.undone).toEqual({ x: 1000, h: 10, u: 'mm' });
  expect(r.redo).toBe('m');
  expect(r.hatchAfter).toBe(r.hatchBefore);
});
test('block snaps include rotated corners, midpoints, nearest edges and intersections', async ({ page }) => {
  await ready(page);
  const r = await page.evaluate(() => {
    const g = window as any, c = g.cad;
    c.settings.osnap = true;
    c.viewport.zoom = 10;
    c.blocks = { box: { basePoint: { x: 5, y: 5 }, entities: [g.createRectangle(5, 5, 20, 10)] } };
    c.entities = [g.createInsert('box', 0, 0, 2, 90), g.createLine(-30, 10, 10, 10)];
    const f = (m: string, x: number, y: number) => {
      c.snapOverride = m;
      return g.calculateSnap(x, y);
    };
    return { end: f('endpoint', -20, 40), mid: f('midpoint', -20, 20), near: f('nearest', -20.1, 17), int: f('intersection', -20, 10) };
  });
  expect(r.end.x).toBeCloseTo(-20);
  expect(r.end.y).toBeCloseTo(40);
  expect(r.mid.x).toBeCloseTo(-20);
  expect(r.mid.y).toBeCloseTo(20);
  expect(r.near.x).toBeCloseTo(-20);
  expect(r.near.y).toBeCloseTo(17);
  expect(r.int.type).toBe('intersection');
  expect(r.int.x).toBeCloseTo(-20);
});
test('OFFSET click workflow handles rectangles and open and closed polylines', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    const g = window as any;
    g.cad.entities = [g.createRectangle(-60, -40, 40, 40), g.createPolyline([{ x: 0, y: -40 }, { x: 40, y: -40 }, { x: 40, y: 0 }], false), g.createPolyline([{ x: -60, y: 30 }, { x: -20, y: 30 }, { x: -20, y: 70 }, { x: -60, y: 70 }], true)];
    g.executeCommand('O');
    g.executeCommand('5');
    g.requestRedraw();
  });
  for (const [x, y] of [[-40, -40], [-40, -50], [20, -40], [20, -50], [-40, 30], [-40, 50]]) await clickWorld(page, x, y);
  const e = await page.evaluate(() => (window as any).cad.entities);
  expect(e).toHaveLength(6);
  expect(e[0]).toMatchObject({ x: -60, y: -40, width: 40, height: 40 });
  expect(e[3]).toMatchObject({ x: -65, y: -45, width: 50, height: 50 });
  expect(e[4].points).toEqual([{ x: 0, y: -45 }, { x: 45, y: -45 }, { x: 45, y: 0 }]);
  expect(Math.min(...e[5].points.map((p: any) => p.x))).toBe(-55);
  expect(Math.max(...e[5].points.map((p: any) => p.x))).toBe(-25);
});
test('drawing tabs keep independent history and units and recover together', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    const g = window as any;
    g.recordState('Line');
    g.cad.entities = [g.createLine(0, 0, 100, 0)];
    g.cad.settings.units = 'mm';
  });
  await page.locator('#drawingTabs').getByText('+ New drawing').click();
  expect(await page.evaluate(() => (window as any).cad.entities.length)).toBe(0);
  await page.evaluate(() => {
    const g = window as any;
    g.cad.settings.units = 'in';
    g.recordState('Circle');
    g.cad.entities = [g.createCircle(0, 0, 10)];
  });
  await page.getByRole('tab', { name: 'Drawing 1', exact: true }).click();
  expect(await page.evaluate(() => (window as any).cad.settings.units)).toBe('mm');
  await page.keyboard.press('Control+z');
  expect(await page.evaluate(() => (window as any).cad.entities.length)).toBe(0);
  await page.keyboard.press('Control+y');
  await page.getByRole('tab', { name: 'Drawing 2', exact: true }).click();
  expect(await page.evaluate(() => (window as any).cad.entities[0].type)).toBe('circle');
  await page.evaluate(async () => {
    await (window as any).recovery.flush();
  });
  page.on('dialog', d => d.accept());
  await page.reload();
  await page.waitForFunction(() => (window as any).cad?.entities[0]?.type === 'circle');
  await page.getByRole('tab', { name: 'Drawing 1', exact: true }).click();
  expect(await page.evaluate(() => (window as any).cad.entities[0].type)).toBe('line');
});
test('copy/paste requests insertion, supports base points and original coordinates across tabs', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    const g = window as any, e = g.createLine(10, 20, 30, 20);
    g.cad.entities = [e];
    g.cad.selectedIds = new Set([e.id]);
  });
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await page.waitForFunction(() => (window as any).cad.tool === 'pasteclip');
  expect(await page.evaluate(() => (window as any).cad.entities.length)).toBe(1);
  await page.evaluate(() => (window as any).executeCommand('50,60'));
  expect(await page.evaluate(() => (window as any).cad.entities[1])).toMatchObject({ x1: 50, y1: 60, x2: 70, y2: 60 });
  await page.keyboard.press('Control+Shift+c');
  await page.evaluate(() => (window as any).executeCommand('60,60'));
  await page.locator('#drawingTabs').getByText('+ New drawing').click();
  await page.keyboard.press('Control+v');
  await page.waitForFunction(() => (window as any).cad.tool === 'pasteclip');
  await page.evaluate(() => (window as any).executeCommand('100,100'));
  expect(await page.evaluate(() => (window as any).cad.entities[0])).toMatchObject({ x1: 90, y1: 100, x2: 110, y2: 100 });
  await page.locator('#draftingActions').getByText('Paste Origin', { exact: true }).click();
  await page.waitForFunction(() => (window as any).cad.entities.length === 2);
  expect(await page.evaluate(() => (window as any).cad.entities[1])).toMatchObject({ x1: 50, y1: 60, x2: 70, y2: 60 });
  await page.keyboard.press('Control+z');
  expect(await page.evaluate(() => (window as any).cad.entities.length)).toBe(1);
});
test('pan avoids jumps, zoom window and extents work, idle right-click repeats toolbar commands', async ({ page }) => {
  await ready(page);
  const b = (await page.locator('#cadCanvas').boundingBox())!, a = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await page.mouse.move(a.x, a.y);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(a.x + 20, a.y + 10);
  await page.mouse.up({ button: 'middle' });
  expect(await page.evaluate(() => (window as any).cad.viewport)).toEqual({ x: -10, y: 5, zoom: 2 });
  await page.locator('#draftingActions').getByText('Pan', { exact: true }).click();
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 10, a.y);
  await page.mouse.up();
  expect(await page.evaluate(() => (window as any).cad.viewport.x)).toBe(-15);
  await page.keyboard.press('Escape');
  await page.locator('#draftingActions').getByText('Zoom Window', { exact: true }).click();
  await page.evaluate(() => {
    const g = window as any;
    g.executeCommand('0,0');
    g.executeCommand('100,50');
  });
  expect(await page.evaluate(() => (window as any).cad.viewport.x)).toBe(50);
  await page.evaluate(() => {
    const g = window as any;
    g.cad.entities = [g.createLine(-100, -100, 100, 100)];
    g.executeCommand('Z');
    g.executeCommand('E');
  });
  expect(await page.evaluate(() => (window as any).cad.viewport.x)).toBe(0);
  await page.evaluate(() => (window as any).setTool('line'));
  await page.keyboard.press('Escape');
  await page.mouse.click(a.x, a.y, { button: 'right' });
  expect(await page.evaluate(() => (window as any).cad.tool)).toBe('line');
  expect(await page.locator('#cadCanvas').evaluate(e => getComputedStyle(e).cursor)).toContain('data:image/svg+xml');
});
test('clipboard preserves nested block geometry across units and name conflicts', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    const g = window as any, c = g.cad;
    c.settings.units = 'mm';
    c.blocks = { child: { name: 'child', basePoint: { x: 10, y: 0 }, entities: [g.createLine(10, 0, 1010, 0)] }, outer: { name: 'outer', basePoint: { x: 0, y: 0 }, entities: [g.createInsert('child', 0, 0, 2, 90)] } };
    const e = g.createInsert('outer', 1000, 2000, 1, 0);
    c.entities = [e];
    c.selectedIds = new Set([e.id]);
    g.copySelection({ x: 0, y: 0 });
    g.drawingWorkspace.newDocument();
    c.settings.units = 'm';
    c.blocks.outer = { name: 'outer', basePoint: { x: 0, y: 0 }, entities: [g.createCircle(0, 0, 50)] };
  });
  await page.locator('#draftingActions').getByText('Paste Origin', { exact: true }).click();
  await page.waitForFunction(() => (window as any).cad.entities.length === 1);
  const r = await page.evaluate(() => {
    const g = window as any, c = g.cad, e = c.entities[0];
    c.settings.osnap = true;
    c.snapOverride = 'endpoint';
    c.viewport.zoom = 100;
    return { e, existing: c.blocks.outer.entities[0].type, snap: g.calculateSnap(1, 4) };
  });
  expect(r.existing).toBe('circle');
  expect(r.e.blockName).not.toBe('outer');
  expect(r.e).toMatchObject({ x: 1, y: 2, scale: 1 });
  expect(r.snap.x).toBeCloseTo(1);
  expect(r.snap.y).toBeCloseTo(4);
});
test('mouse paste snaps insertion to a target endpoint and small screens retain scrollable controls', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    const g = window as any, a = g.createLine(0, 0, 10, 0), b = g.createLine(50, 60, 80, 60);
    g.cad.entities = [a, b];
    g.cad.selectedIds = new Set([a.id]);
    g.copySelection({ x: 0, y: 0 });
    g.cad.settings.osnap = true;
    g.cad.snapOverride = 'endpoint';
  });
  await page.keyboard.press('Control+v');
  await page.waitForFunction(() => (window as any).cad.tool === 'pasteclip');
  await clickWorld(page, 50.2, 60.2);
  expect(await page.evaluate(() => (window as any).cad.entities[2])).toMatchObject({ x1: 50, y1: 60, x2: 60, y2: 60 });
  await page.setViewportSize({ width: 640, height: 600 });
  await expect(page.locator('#draftingActions')).toBeVisible();
  expect(await page.locator('#cadCanvas').evaluate(e => e.getBoundingClientRect().height)).toBeGreaterThan(120);
});

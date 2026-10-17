import { test, expect, Page } from '@playwright/test';
async function at(page: Page, x: number, y: number) {
  const r = await page.locator('#cadCanvas').boundingBox();
  return { x: r!.x + x, y: r!.y + y };
}
async function click(page: Page, x: number, y: number) {
  const p = await at(page, x, y);
  await page.mouse.click(p.x, p.y);
}
async function reset(page: Page, tool: string) {
  await page.evaluate(tool => {
    const g = window as any, c = g.cad;
    g.cancelCurrentTool();
    c.entities = [];
    c.selectedIds.clear();
    c.history = [];
    c.redoStack = [];
    g.setTool(tool);
    g.requestRedraw();
  }, tool);
}
const errors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const e: string[] = [];
  errors.set(page, e);
  page.on('pageerror', x => e.push(x.message));
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).drawingWorkspace);
  await page.evaluate(() => {
    const g = window as any;
    Object.assign(g.cad.settings, { osnap: false, snap: false, ortho: false });
  });
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));
test('toolbar LINE creates one segment, becomes idle, and right-click explicitly repeats it', async ({ page }) => {
  await reset(page, 'select');
  await page.locator('[data-tool="line"]').click();
  await click(page, 100, 100);
  await click(page, 230, 170);
  expect(await page.evaluate(() => {
    const c = (window as any).cad;
    return { tool: c.tool, step: c.commandStep, data: c.commandData, count: c.entities.length };
  })).toEqual({ tool: 'select', step: 0, data: {}, count: 1 });
  await expect(page.locator('[data-tool="select"]')).toHaveClass(/active/);
  await click(page, 320, 260);
  expect(await page.evaluate(() => (window as any).cad.entities.length)).toBe(1);
  await page.keyboard.press('Escape');
  const p = await at(page, 320, 260);
  await page.mouse.click(p.x, p.y, { button: 'right' });
  expect(await page.evaluate(() => (window as any).cad.tool)).toBe('line');
});
test('rectangle, circle, arc, dimension and point return to Select once complete', async ({ page }) => {
  for (const [tool, points] of [['rectangle', [[100, 100], [230, 170]]], ['circle', [[100, 100], [170, 100]]], ['arc', [[100, 100], [160, 60], [230, 100]]], ['dimlin', [[100, 100], [230, 100], [170, 180]]], ['point', [[160, 100]]]] as const) {
    await reset(page, tool);
    for (const [x, y] of points) await click(page, x, y);
    expect(await page.evaluate(() => {
      const c = (window as any).cad;
      return { tool: c.tool, count: c.entities.length, data: c.commandData };
    })).toEqual({ tool: 'select', count: 1, data: {} });
  }
});
test('typed coordinates, relative points and direct line length also finish once', async ({ page }) => {
  const states = await page.evaluate(() => {
    const g = window as any, c = g.cad;
    g.cancelCurrentTool();
    c.entities = [];
    const out = [];
    for (const commands of [['L', '0,0', '@100,0'], ['REC', '10,10', '@20,30'], ['L', '0,0', '25']]) {
      for (const s of commands) g.executeCommand(s);
      out.push({ tool: c.tool, type: c.entities.at(-1).type });
    }
    return out;
  });
  expect(states).toEqual([{ tool: 'select', type: 'line' }, { tool: 'select', type: 'rectangle' }, { tool: 'select', type: 'line' }]);
});
test('polyline remains multi-point until explicitly finished', async ({ page }) => {
  await reset(page, 'polyline');
  await click(page, 100, 100);
  await click(page, 180, 100);
  await click(page, 180, 180);
  expect(await page.evaluate(() => (window as any).cad.tool)).toBe('polyline');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => ({ tool: (window as any).cad.tool, count: (window as any).cad.entities.length }))).toEqual({ tool: 'select', count: 1 });
});
test('side Window supports two corners or drag; Previous restores the view', async ({ page }) => {
  await reset(page, 'select');
  const before = await page.evaluate(() => ({ ...((window as any).cad.viewport) }));
  await page.locator('.view-controls').getByRole('button', { name: 'Zoom Window', exact: true }).click();
  await click(page, 100, 100);
  await click(page, 300, 250);
  const zoomed = await page.evaluate(() => ({ v: { ...(window as any).cad.viewport }, tool: (window as any).cad.tool }));
  expect(zoomed.tool).toBe('select');
  expect(zoomed.v.zoom).toBeGreaterThan(before.zoom);
  await page.getByRole('button', { name: 'Zoom Previous', exact: true }).click();
  expect(await page.evaluate(() => (window as any).cad.viewport)).toEqual(before);
  await page.locator('.view-controls').getByRole('button', { name: 'Zoom Window', exact: true }).click();
  const a = await at(page, 100, 100), b = await at(page, 300, 250);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  expect(await page.evaluate(() => (window as any).cad.viewport)).toEqual(zoomed.v);
});
test('Extents fits visible off-origin objects, includes locked objects, and ignores hidden/frozen layers and empty setup', async ({ page }) => {
  await reset(page, 'select');
  const r = await page.evaluate(() => {
    const g = window as any, c = g.cad;
    const base = c.layers[0];
    c.layers = [{ ...base, id: 'visible', visible: true, frozen: false, locked: true }, { ...base, id: 'off', visible: false }, { ...base, id: 'frozen', visible: true, frozen: true }];
    c.entities = [g.createRectangle(10000, 20000, 100, 50, 'visible'), g.createCircle(-1e7, -1e7, 100, 'off'), g.createCircle(1e7, 1e7, 100, 'frozen')];
    c.viewport = { x: -100, y: -200, zoom: 1 };
    return { w: c.canvas.width, h: c.canvas.height };
  });
  await page.getByRole('button', { name: 'Zoom Extents', exact: true }).click();
  const v = await page.evaluate(() => (window as any).cad.viewport);
  expect(v.x).toBe(10050);
  expect(v.y).toBe(20025);
  expect(v.zoom).toBeCloseTo(Math.min(r.w / 130, r.h / 65));
  await page.evaluate(() => (window as any).cad.entities = []);
  await page.getByRole('button', { name: 'Zoom Extents', exact: true }).click();
  expect(await page.evaluate(() => (window as any).cad.viewport)).toEqual(v);
});
test('arc extents use the actual sweep and nested visible block geometry', async ({ page }) => {
  await reset(page, 'select');
  const r = await page.evaluate(() => {
    const g = window as any, c = g.cad;
    const a = g.createArc(1000, 2000, 100, 0, Math.PI / 2, true);
    c.blocks = { b: { basePoint: { x: 0, y: 0 }, entities: [a] } };
    c.entities = [g.createInsert('b', 500, 500, 1, 0)];
    g.zoomExtents();
    return { v: c.viewport, b: g.getEntityBounds(a) };
  });
  expect(r.b.xMin).toBeCloseTo(1000);
  expect(r.b.yMin).toBeCloseTo(2000);
  expect(r.v.x).toBeCloseTo(1550);
  expect(r.v.y).toBeCloseTo(2550);
});
test('Previous does not transfer views across drawing tabs', async ({ page }) => {
  await reset(page, 'select');
  await page.locator('.view-controls').getByRole('button', { name: 'Zoom Window', exact: true }).click();
  await click(page, 100, 100);
  await click(page, 300, 250);
  await page.getByText('+ New drawing', { exact: true }).click();
  const before = await page.evaluate(() => ({ ...((window as any).cad.viewport) }));
  await page.getByRole('button', { name: 'Zoom Previous', exact: true }).click();
  expect(await page.evaluate(() => (window as any).cad.viewport)).toEqual(before);
});
test('Window uses raw view corners even when object and grid snapping are enabled',async({page})=>{await reset(page,'select');const expected=await page.evaluate(()=>{const g=window as any,c=g.cad,a=g.screenToWorld(100,100),b=g.screenToWorld(300,250);c.entities=[g.createLine(a.x,a.y,b.x,b.y)];Object.assign(c.settings,{osnap:true,snap:true});const p=g.screenToWorld(103,104),q=g.screenToWorld(297,245);return{x:(p.x+q.x)/2,y:(p.y+q.y)/2,zoom:Math.min(c.canvas.width/Math.abs(q.x-p.x),c.canvas.height/Math.abs(q.y-p.y))};});await page.locator('#btnZoomWindow').click();await click(page,103,104);await click(page,297,245);const actual=await page.evaluate(()=>(window as any).cad.viewport);expect(actual.x).toBeCloseTo(expected.x,8);expect(actual.y).toBeCloseTo(expected.y,8);expect(actual.zoom).toBeCloseTo(expected.zoom,8);});

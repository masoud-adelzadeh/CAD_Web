import { test, expect, Page } from '@playwright/test';
async function point(page: Page, x: number, y: number) {
  const r = await page.locator('#cadCanvas').boundingBox();
  return { x: r!.x + x, y: r!.y + y };
}
async function click(page: Page, x: number, y: number) {
  const p = await point(page, x, y);
  await page.mouse.click(p.x, p.y);
}
async function state(page: Page) {
  return page.evaluate(() => {
    const g = window as any;
    return { active: g.cad.mouse.isBoxSelecting, anchored: g.cad.mouse.boxSelectionAnchored, selected: [...g.cad.selectedIds], entities: g.cad.entities, phase: g.cad.toolPhase };
  });
}
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).drawingWorkspace);
  await page.evaluate(() => {
    const g = window as any, c = g.cad;
    g.cancelCurrentTool();
    c.entities = [];
    c.selectedIds.clear();
    Object.assign(c.settings, { osnap: false, snap: false, ortho: false });
    const a = g.screenToWorld(140, 140), b = g.screenToWorld(210, 210), u = g.screenToWorld(50, 180), v = g.screenToWorld(350, 180);
    c.entities = [{ ...g.createRectangle(a.x, a.y, b.x - a.x, b.y - a.y), id: 'inside' }, { ...g.createLine(u.x, u.y, v.x, v.y), id: 'crossing' }];
    g.requestRedraw();
  });
});
test('click move click retains an anchor and selects a window without moving geometry', async ({ page }) => {
  const before = (await state(page)).entities;
  await click(page, 100, 100);
  expect(await state(page)).toMatchObject({ active: true, anchored: true, selected: [] });
  const p = await point(page, 250, 250);
  await page.mouse.move(p.x, p.y);
  expect(await state(page)).toMatchObject({ active: true, selected: [] });
  await click(page, 250, 250);
  expect(await state(page)).toMatchObject({ active: false, anchored: false, selected: ['inside'], entities: before });
});
test('drag selection and right-to-left click crossing use the same rules', async ({ page }) => {
  let a = await point(page, 100, 100), b = await point(page, 250, 250);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  expect(await state(page)).toMatchObject({ active: false, selected: ['inside'] });
  await page.keyboard.press('Escape');
  await click(page, 250, 100);
  await click(page, 100, 250);
  expect((await state(page)).selected.sort()).toEqual(['crossing', 'inside']);
});
test('Shift removes window matches and Escape or a new tool cancels the anchor', async ({ page }) => {
  await click(page, 100, 100);
  await click(page, 250, 250);
  await page.keyboard.down('Shift');
  await click(page, 100, 100);
  await click(page, 250, 250);
  await page.keyboard.up('Shift');
  expect((await state(page)).selected).toEqual([]);
  await click(page, 100, 100);
  await page.keyboard.press('Escape');
  expect(await state(page)).toMatchObject({ active: false, anchored: false });
  await click(page, 100, 100);
  await page.evaluate(() => (window as any).executeCommand('L'));
  expect(await state(page)).toMatchObject({ active: false, anchored: false });
});
test('two-corner selection works inside a Modify command and preserves geometry until execution', async ({ page }) => {
  const before = (await state(page)).entities;
  await page.evaluate(() => (window as any).executeCommand('MOVE'));
  await click(page, 100, 100);
  await click(page, 250, 250);
  expect(await state(page)).toMatchObject({ active: false, selected: ['inside'], phase: 'SELECT_OBJECTS', entities: before });
  await page.keyboard.press('Enter');
  expect((await state(page)).phase).toBe('EXECUTE');
});
test('right-click cancels the pending box; panning retains the first world corner', async ({ page }) => {
  await click(page, 100, 100);
  let a = await point(page, 250, 100);
  await page.mouse.click(a.x, a.y, { button: 'right' });
  expect(await state(page)).toMatchObject({ active: false, anchored: false });
  await click(page, 100, 100);
  a = await point(page, 300, 300);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(a.x + 20, a.y + 10, { steps: 3 });
  await page.mouse.up({ button: 'middle' });
  expect(await state(page)).toMatchObject({ active: true, anchored: true });
  await click(page, 270, 260);
  expect(await state(page)).toMatchObject({ active: false, selected: ['inside'] });
});

import {test,expect} from '@playwright/test';
test('icons-only mode saves space, preserves tool names and commands, and persists',async({page})=>{
 await page.goto('/');await page.waitForFunction(()=>!!(window as any).drawingWorkspace);
 const toggle=page.getByRole('checkbox',{name:'Icons only'}),line=page.locator('#tool_line');
 await expect(toggle).not.toBeChecked();await expect(line.locator('.studio-tool-label')).toBeVisible();
 const original=await line.boundingBox();await toggle.check();
 await expect(line.locator('.studio-tool-label')).toBeHidden();await expect(line).toHaveAttribute('aria-label','Line');await expect(line).toHaveAttribute('title',/Line/);
 expect((await line.boundingBox())!.width).toBeLessThan(original!.width);
 await line.hover();await line.click();expect(await page.evaluate(()=>(window as any).cad.tool)).toBe('line');
 await page.keyboard.press('Escape');await page.waitForTimeout(150);await page.reload();await page.waitForFunction(()=>!!(window as any).drawingWorkspace);await expect(toggle).toBeChecked();
 await page.locator('#studioToolSearch').fill('fillet');await expect(page.locator('#tool_fillet')).toBeVisible();await expect(line).toBeHidden();await page.locator('#studioToolSearch').fill('');
 await page.setViewportSize({width:640,height:600});await expect(line).toBeVisible();expect((await line.boundingBox())!.width).toBeGreaterThanOrEqual(38);
 await toggle.uncheck();await expect(line.locator('.studio-tool-label')).toBeVisible();
});

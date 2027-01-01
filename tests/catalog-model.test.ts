import { it, expect, vi } from 'vitest';
import { publicURL, parseManifest, sourceDefinition, unitFactor, fetchPublicText } from '../src/catalog/model';
const source = sourceDefinition({ version: 1, id: 's', name: 'Catalog', url: 'https://catalog.example/index.json', kind: 'manifest', category: 'Mass Timber' });
it('converts physical units exactly without guessing missing units', () => {
  expect(unitFactor('in', 'mm')).toBe(25.4);
  expect(unitFactor('cm', 'm')).toBe(.01);
  expect(unitFactor('mm', 'in')).toBeCloseTo(1 / 25.4);
  expect(() => unitFactor('mm', 'unitless')).toThrow();
  expect(() => unitFactor('unknown' as any, 'mm')).toThrow();
});
it('rejects private/local/insecure URLs, credentials and nonstandard ports', () => {
  for (const u of ['http://catalog.example/', 'https://127.0.0.1/', 'https://[::1]/', 'https://localhost/', 'https://x.local/', 'https://user:secret@catalog.example/', 'https://catalog.example:9443/', 'javascript:alert(1)', 'https://100.64.0.1/', 'https://x.ts.net/', 'https://catalog.example/?api_key=secret']) expect(() => publicURL(u)).toThrow();
  expect(publicURL('https://catalog.example/p#x')).toBe('https://catalog.example/p');
});
it('validates manifest version, duplicates and data-only asset URLs', () => {
  const component = { id: 'x', name: 'Bracket', units: 'in', assets: [{ format: 'DXF', url: 'https://catalog.example/part.dxf' }] };
  const result = parseManifest({ schema: 'antigravity-catalog/v1', components: [component] }, source);
  expect(result[0]).toMatchObject({ units: 'in', sourceId: 's', manufacturer: 'Catalog', revision: 'Unspecified', assets: [{ format: 'dxf' }] });
  expect(() => parseManifest({ schema: 'wrong', components: [] }, source)).toThrow();
  expect(() => parseManifest({ schema: 'antigravity-catalog/v1', components: [component, component] }, source)).toThrow();
  expect(() => parseManifest({ schema: 'antigravity-catalog/v1', components: [{ ...component, assets: [{ format: 'dxf', url: 'javascript:alert(1)' }] }] }, source)).toThrow();
});
it('does not accept approval or verification claims from catalog metadata', () => {
  const [c] = parseManifest({ schema: 'antigravity-catalog/v1', components: [{ id: 'x', name: 'X', approved: true, engineeringVerification: 'Certified', assets: [{ format: 'step', url: 'https://catalog.example/x.step' }] }] }, source);
  expect(c).not.toHaveProperty('approved');
  expect(c).not.toHaveProperty('engineeringVerification');
  expect(c.units).toBeNull();
});
it('bounds fetches and omits credentials, referrers and redirects', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('abcdef'));
  await expect(fetchPublicText(source.url, new AbortController().signal, 3)).rejects.toThrow('size limit');
  expect(fetch).toHaveBeenCalledWith(source.url, expect.objectContaining({ credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' }));
  fetch.mockResolvedValue(new Response('', { status: 401 }));
  await expect(fetchPublicText(source.url, new AbortController().signal)).rejects.toThrow('authentication');
  fetch.mockRestore();
});

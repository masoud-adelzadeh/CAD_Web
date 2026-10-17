import { describe, it, expect } from 'vitest';
import {
  STEEL_CATALOG,
  STEEL_DATABASE_VERSION,
  findSteelShape,
  computeDrawnShapeArea,
  roundedRectOutline,
  polygonArea
} from '../src/data/steel';

describe(`Phase 5 — Steel Library Data Integrity (${STEEL_DATABASE_VERSION})`, () => {
  it('contains W12x50 with corrected A = 14.6 in² and all required AISC v16 shapes', () => {
    const w12x50 = findSteelShape('W12x50');
    expect(w12x50).not.toBeNull();
    expect(w12x50!.A).toBe(14.6);

    const requiredNames = [
      'W24x76',
      'W27x94',
      'W30x108',
      'HSS10x10x3/8',
      'HSS12x12x1/2',
      'C15x50',
      'WT4x9',
      'WT12x25',
      'Pipe 2 STD',
      'Pipe 12 STD',
      'Pipe 4 XS',
      'Pipe 8 XXS'
    ];
    for (const name of requiredNames) {
      const shape = findSteelShape(name);
      expect(shape, `Missing required shape ${name}`).not.toBeNull();
    }
  });

  const allShapes = Object.values(STEEL_CATALOG).flat();
  for (const spec of allShapes) {
    it(`${spec.name} (${spec.category}) drawn outline area matches tabulated A = ${spec.A} in² within 2%`, () => {
      const drawnArea = computeDrawnShapeArea(spec);
      const relError = Math.abs(drawnArea - spec.A) / spec.A;
      expect(relError).toBeLessThan(0.02);
    });
  }

  it('drawn rounded 12x12 HSS outline encloses less area than a sharp 12x12 rectangle', () => {
    expect(polygonArea(roundedRectOutline(12, 12, 1.03))).toBeLessThan(144);
  });
});

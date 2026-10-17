/**
 * Structural Steel Profiles Database
 * Source: AISC Shapes Database v16.0 (American Institute of Steel Construction, 16th Edition)
 * Reference: https://www.aisc.org/aisc/publications/steel-construction-manual/aisc-shapes-database-v160/
 *
 * All dimensions are in inches (in) and cross-sectional areas (A) are in square inches (in²),
 * matching the AISC Shapes Database v16.0 nominal/design values.
 */

import { Point } from '../types';

export interface SteelShapeSpec {
  name: string;
  category: 'W' | 'HSS' | 'C' | 'L' | 'WT' | 'PIPE';
  A: number; // Tabulated cross-sectional area (in²) from AISC v16.0
  d?: number; // Depth or Outer Diameter (in)
  bf?: number; // Flange width or HSS width (in)
  tw?: number; // Web thickness or design wall thickness t_des (in)
  tf?: number; // Flange thickness (in)
  rCorner?: number; // Corner radius for HSS (in)
}

/**
 * AISC Shapes Database v16.0 Catalog
 */
export const STEEL_DATABASE_VERSION = 'AISC Shapes Database v16.0';

export const STEEL_CATALOG: Record<string, SteelShapeSpec[]> = {
  W: [
    { name: 'W8x18', category: 'W', d: 8.14, bf: 5.25, tw: 0.230, tf: 0.330, A: 5.26 },
    { name: 'W8x31', category: 'W', d: 8.00, bf: 7.995, tw: 0.285, tf: 0.435, A: 9.13 },
    { name: 'W10x22', category: 'W', d: 10.17, bf: 5.75, tw: 0.240, tf: 0.360, A: 6.49 },
    { name: 'W10x33', category: 'W', d: 9.73, bf: 7.96, tw: 0.290, tf: 0.435, A: 9.71 },
    { name: 'W10x49', category: 'W', d: 9.98, bf: 10.00, tw: 0.340, tf: 0.560, A: 14.4 },
    { name: 'W12x26', category: 'W', d: 12.22, bf: 6.49, tw: 0.230, tf: 0.380, A: 7.65 },
    { name: 'W12x50', category: 'W', d: 12.19, bf: 8.08, tw: 0.370, tf: 0.640, A: 14.6 },
    { name: 'W14x30', category: 'W', d: 13.84, bf: 6.73, tw: 0.270, tf: 0.385, A: 8.85 },
    { name: 'W14x90', category: 'W', d: 14.02, bf: 14.52, tw: 0.440, tf: 0.710, A: 26.5 },
    { name: 'W16x36', category: 'W', d: 15.86, bf: 6.985, tw: 0.295, tf: 0.430, A: 10.6 },
    { name: 'W18x50', category: 'W', d: 17.99, bf: 7.495, tw: 0.355, tf: 0.570, A: 14.7 },
    { name: 'W21x62', category: 'W', d: 20.99, bf: 8.24, tw: 0.400, tf: 0.615, A: 18.3 },
    { name: 'W24x76', category: 'W', d: 23.90, bf: 8.99, tw: 0.440, tf: 0.680, A: 22.4 },
    { name: 'W27x94', category: 'W', d: 26.90, bf: 10.00, tw: 0.490, tf: 0.745, A: 27.6 },
    { name: 'W30x108', category: 'W', d: 29.80, bf: 10.50, tw: 0.545, tf: 0.760, A: 31.7 }
  ],
  HSS: [
    { name: 'HSS4x4x1/4', category: 'HSS', d: 4.0, bf: 4.0, tw: 0.233, rCorner: 0.466, A: 3.37 },
    { name: 'HSS4x4x3/8', category: 'HSS', d: 4.0, bf: 4.0, tw: 0.349, rCorner: 0.698, A: 4.78 },
    { name: 'HSS6x4x1/4', category: 'HSS', d: 6.0, bf: 4.0, tw: 0.233, rCorner: 0.466, A: 4.30 },
    { name: 'HSS6x6x3/8', category: 'HSS', d: 6.0, bf: 6.0, tw: 0.349, rCorner: 0.698, A: 7.58 },
    { name: 'HSS6x6x1/2', category: 'HSS', d: 6.0, bf: 6.0, tw: 0.465, rCorner: 0.930, A: 9.74 },
    { name: 'HSS8x8x3/8', category: 'HSS', d: 8.0, bf: 8.0, tw: 0.349, rCorner: 0.698, A: 10.4 },
    { name: 'HSS8x8x1/2', category: 'HSS', d: 8.0, bf: 8.0, tw: 0.465, rCorner: 0.930, A: 13.5 },
    { name: 'HSS10x10x3/8', category: 'HSS', d: 10.0, bf: 10.0, tw: 0.349, rCorner: 0.770, A: 13.2 },
    { name: 'HSS10x10x1/2', category: 'HSS', d: 10.0, bf: 10.0, tw: 0.465, rCorner: 0.930, A: 17.2 },
    { name: 'HSS12x12x3/8', category: 'HSS', d: 12.0, bf: 12.0, tw: 0.349, rCorner: 0.698, A: 16.0 },
    { name: 'HSS12x12x1/2', category: 'HSS', d: 12.0, bf: 12.0, tw: 0.465, rCorner: 1.030, A: 20.9 }
  ],
  C: [
    { name: 'C6x13', category: 'C', d: 6.0, bf: 2.157, tw: 0.437, tf: 0.343, A: 3.81 },
    { name: 'C8x18.75', category: 'C', d: 8.0, bf: 2.527, tw: 0.487, tf: 0.390, A: 5.51 },
    { name: 'C10x25', category: 'C', d: 10.0, bf: 2.886, tw: 0.526, tf: 0.436, A: 7.35 },
    { name: 'C12x30', category: 'C', d: 12.0, bf: 3.170, tw: 0.510, tf: 0.501, A: 8.81 },
    { name: 'C15x50', category: 'C', d: 15.0, bf: 3.716, tw: 0.716, tf: 0.650, A: 14.7 }
  ],
  L: [
    { name: 'L3x3x1/4', category: 'L', d: 3.0, bf: 3.0, tw: 0.250, tf: 0.250, A: 1.44 },
    { name: 'L4x4x3/8', category: 'L', d: 4.0, bf: 4.0, tw: 0.375, tf: 0.375, A: 2.86 },
    { name: 'L5x3x3/8', category: 'L', d: 5.0, bf: 3.0, tw: 0.375, tf: 0.375, A: 2.86 },
    { name: 'L6x6x1/2', category: 'L', d: 6.0, bf: 6.0, tw: 0.500, tf: 0.500, A: 5.77 },
    { name: 'L8x8x3/4', category: 'L', d: 8.0, bf: 8.0, tw: 0.750, tf: 0.750, A: 11.5 }
  ],
  WT: [
    { name: 'WT4x9', category: 'WT', d: 4.07, bf: 5.25, tw: 0.230, tf: 0.330, A: 2.63 },
    { name: 'WT5x11', category: 'WT', d: 5.085, bf: 5.75, tw: 0.240, tf: 0.360, A: 3.24 },
    { name: 'WT6x13', category: 'WT', d: 6.11, bf: 6.49, tw: 0.230, tf: 0.380, A: 3.82 },
    { name: 'WT7x15', category: 'WT', d: 6.92, bf: 6.73, tw: 0.270, tf: 0.385, A: 4.42 },
    { name: 'WT8x18', category: 'WT', d: 7.93, bf: 6.985, tw: 0.295, tf: 0.430, A: 5.28 },
    { name: 'WT9x20', category: 'WT', d: 8.95, bf: 6.015, tw: 0.315, tf: 0.525, A: 5.88 },
    { name: 'WT10.5x22', category: 'WT', d: 10.33, bf: 6.50, tw: 0.350, tf: 0.450, A: 6.49 },
    { name: 'WT12x25', category: 'WT', d: 11.95, bf: 7.01, tw: 0.380, tf: 0.475, A: 7.36 }
  ],
  PIPE: [
    // Pipe STD 2" - 12" (AISC v16.0 design wall thickness = 0.93 * t_nom)
    { name: 'Pipe 2 STD', category: 'PIPE', d: 2.375, tw: 0.143, A: 1.00 },
    { name: 'Pipe 3 STD', category: 'PIPE', d: 3.500, tw: 0.201, A: 2.08 },
    { name: 'Pipe 4 STD', category: 'PIPE', d: 4.500, tw: 0.220, A: 2.96 },
    { name: 'Pipe 6 STD', category: 'PIPE', d: 6.625, tw: 0.260, A: 5.20 },
    { name: 'Pipe 8 STD', category: 'PIPE', d: 8.625, tw: 0.300, A: 7.85 },
    { name: 'Pipe 10 STD', category: 'PIPE', d: 10.750, tw: 0.340, A: 11.1 },
    { name: 'Pipe 12 STD', category: 'PIPE', d: 12.750, tw: 0.349, A: 13.6 },
    // Pipe XS 2" - 12"
    { name: 'Pipe 2 XS', category: 'PIPE', d: 2.375, tw: 0.203, A: 1.38 },
    { name: 'Pipe 4 XS', category: 'PIPE', d: 4.500, tw: 0.313, A: 4.12 },
    { name: 'Pipe 6 XS', category: 'PIPE', d: 6.625, tw: 0.402, A: 7.86 },
    { name: 'Pipe 8 XS', category: 'PIPE', d: 8.625, tw: 0.465, A: 11.9 },
    { name: 'Pipe 10 XS', category: 'PIPE', d: 10.750, tw: 0.465, A: 15.0 },
    { name: 'Pipe 12 XS', category: 'PIPE', d: 12.750, tw: 0.465, A: 17.9 },
    // Pipe XXS 2" - 8"
    { name: 'Pipe 2 XXS', category: 'PIPE', d: 2.375, tw: 0.406, A: 2.51 },
    { name: 'Pipe 4 XXS', category: 'PIPE', d: 4.500, tw: 0.627, A: 7.63 },
    { name: 'Pipe 6 XXS', category: 'PIPE', d: 6.625, tw: 0.804, A: 14.7 },
    { name: 'Pipe 8 XXS', category: 'PIPE', d: 8.625, tw: 0.814, A: 20.0 }
  ]
};

export function findSteelShape(name: string): SteelShapeSpec | null {
  for (const list of Object.values(STEEL_CATALOG)) {
    const found = list.find(s => s.name === name);
    if (found) return found;
  }
  return null;
}

/**
 * Generates a rounded rectangle polygon with CCW vertices.
 */
export function roundedRectOutline(width: number, height: number, radius: number, steps = 24): Point[] {
  if (!(width > 0 && height > 0)) throw new RangeError('Dimensions must be positive');
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  if (!r) {
    return [
      { x: -width / 2, y: -height / 2 },
      { x: width / 2, y: -height / 2 },
      { x: width / 2, y: height / 2 },
      { x: -width / 2, y: height / 2 }
    ];
  }
  const corners = [
    { x: width / 2 - r, y: height / 2 - r, start: 0 },
    { x: -width / 2 + r, y: height / 2 - r, start: Math.PI / 2 },
    { x: -width / 2 + r, y: -height / 2 + r, start: Math.PI },
    { x: width / 2 - r, y: -height / 2 + r, start: Math.PI * 1.5 }
  ];
  const points: Point[] = [];
  for (const c of corners) {
    for (let i = 0; i <= steps; i++) {
      const a = c.start + (i * Math.PI) / (2 * steps);
      points.push({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
    }
  }
  return points;
}

export function polygonArea(points: Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

export function hssOutlinedArea(width: number, height: number, thickness: number, radius?: number): number {
  const rOut = radius !== undefined ? radius : 2 * thickness;
  const rIn = Math.max(0, rOut - thickness);
  return (
    polygonArea(roundedRectOutline(width, height, rOut)) -
    polygonArea(roundedRectOutline(width - 2 * thickness, height - 2 * thickness, rIn))
  );
}

export function wShapeOutlinedArea(s: { d: number; bf: number; tw: number; tf: number; A?: number }): number {
  return polygonArea(buildWShapeOutline(s));
}

export function channelOutlinedArea(s: { d: number; bf: number; tw: number; tf: number; A?: number }): number {
  return polygonArea(buildChannelOutline(s));
}

/**
 * Builds the closed polyline outline for a W-shape, including root fillet chamfers
 * when AISC tabulated area exceeds sharp flange+web rectangle area.
 */
export function buildWShapeOutline(s: { d: number; bf: number; tw: number; tf: number; A?: number }, scale = 1): Point[] {
  const hw = s.bf / 2;
  const hh = s.d / 2;
  const htw = s.tw / 2;
  const tf = s.tf;
  const baseArea = 2 * s.bf * tf + (s.d - 2 * tf) * s.tw;
  // 4 root fillets, each triangle of leg k adds k^2 / 2; total added = 2 * k^2
  const diff = s.A ? Math.max(0, s.A - baseArea) : 0;
  const k = Math.min(Math.sqrt(diff / 2), hw - htw, hh - tf);

  const result = (k > 1e-4) ? [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: -hh + tf },
      { x: htw + k, y: -hh + tf },
      { x: htw, y: -hh + tf + k },
      { x: htw, y: hh - tf - k },
      { x: htw + k, y: hh - tf },
      { x: hw, y: hh - tf },
      { x: hw, y: hh },
      { x: -hw, y: hh },
      { x: -hw, y: hh - tf },
      { x: -htw - k, y: hh - tf },
      { x: -htw, y: hh - tf - k },
      { x: -htw, y: -hh + tf + k },
      { x: -htw - k, y: -hh + tf },
      { x: -hw, y: -hh + tf }
    ] : [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: -hh + tf },
      { x: htw, y: -hh + tf },
      { x: htw, y: hh - tf },
      { x: hw, y: hh - tf },
      { x: hw, y: hh },
      { x: -hw, y: hh },
      { x: -hw, y: hh - tf },
      { x: -htw, y: hh - tf },
      { x: -htw, y: -hh + tf },
      { x: -hw, y: -hh + tf }
    ];
  return scale === 1 ? result : result.map(p => ({ x: p.x * scale, y: p.y * scale }));
}

export function buildChannelOutline(s: { d: number; bf: number; tw: number; tf: number; A?: number }, scale = 1): Point[] {
  const hw = s.bf / 2;
  const hh = s.d / 2;
  const tw = s.tw;
  const tf = s.tf;
  const baseArea = 2 * s.bf * tf + (s.d - 2 * tf) * tw;
  const diff = s.A ? Math.max(0, s.A - baseArea) : 0;
  // 2 inner root fillets, each adds k^2 / 2; total = k^2
  const k = Math.min(Math.sqrt(diff), s.bf - tw, hh - tf);

  const result = (k > 1e-4) ? [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: -hh + tf },
      { x: -hw + tw + k, y: -hh + tf },
      { x: -hw + tw, y: -hh + tf + k },
      { x: -hw + tw, y: hh - tf - k },
      { x: -hw + tw + k, y: hh - tf },
      { x: hw, y: hh - tf },
      { x: hw, y: hh },
      { x: -hw, y: hh }
    ] : [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: -hh + tf },
      { x: -hw + tw, y: -hh + tf },
      { x: -hw + tw, y: hh - tf },
      { x: hw, y: hh - tf },
      { x: hw, y: hh },
      { x: -hw, y: hh }
    ];
  return scale === 1 ? result : result.map(p => ({ x: p.x * scale, y: p.y * scale }));
}

export function buildWTOutline(s: { d: number; bf: number; tw: number; tf: number; A?: number }, scale = 1): Point[] {
  const hw = s.bf / 2;
  const hh = s.d / 2;
  const htw = s.tw / 2;
  const tf = s.tf;
  const baseArea = s.bf * tf + (s.d - tf) * s.tw;
  const diff = s.A ? (s.A - baseArea) : 0;
  // 2 root fillets, total = k^2
  const k = Math.min(Math.sqrt(Math.max(0, diff)), hw - htw, s.d - tf);

  let result: Point[];
  if (diff > 1e-4) {
    result = [
      { x: -hw, y: hh },
      { x: hw, y: hh },
      { x: hw, y: hh - tf },
      { x: htw + k, y: hh - tf },
      { x: htw, y: hh - tf - k },
      { x: htw, y: -hh },
      { x: -htw, y: -hh },
      { x: -htw, y: hh - tf - k },
      { x: -htw - k, y: hh - tf },
      { x: -hw, y: hh - tf }
    ];
  } else if (diff < -1e-4) {
    const stemCut = Math.min(-diff / s.tw, s.d - tf - 0.1);
    result = [
      { x: -hw, y: hh },
      { x: hw, y: hh },
      { x: hw, y: hh - tf },
      { x: htw, y: hh - tf },
      { x: htw, y: -hh + stemCut },
      { x: -htw, y: -hh + stemCut },
      { x: -htw, y: hh - tf },
      { x: -hw, y: hh - tf }
    ];
  } else {
    result = [
      { x: -hw, y: hh },
      { x: hw, y: hh },
      { x: hw, y: hh - tf },
      { x: htw, y: hh - tf },
      { x: htw, y: -hh },
      { x: -htw, y: -hh },
      { x: -htw, y: hh - tf },
      { x: -hw, y: hh - tf }
    ];
  }
  return scale === 1 ? result : result.map(p => ({ x: p.x * scale, y: p.y * scale }));
}

export function buildAngleOutline(s: { d: number; bf: number; tw: number; tf?: number; A?: number }, scale = 1): Point[] {
  const hw = s.bf / 2;
  const hh = s.d / 2;
  const t = s.tw;
  const baseArea = (s.d + s.bf - t) * t;
  const diff = s.A ? Math.max(0, s.A - baseArea) : 0;
  const k = Math.min(Math.sqrt(2 * diff), s.bf - t, s.d - t);

  const result = (k > 1e-4) ? [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: -hh + t },
      { x: -hw + t + k, y: -hh + t },
      { x: -hw + t, y: -hh + t + k },
      { x: -hw + t, y: hh },
      { x: -hw, y: hh }
    ] : [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: -hh + t },
      { x: -hw + t, y: -hh + t },
      { x: -hw + t, y: hh },
      { x: -hw, y: hh }
    ];
  return scale === 1 ? result : result.map(p => ({ x: p.x * scale, y: p.y * scale }));
}

/**
 * Computes the exact cross-sectional area of any SteelShapeSpec from its drawn outline.
 */
export function computeDrawnShapeArea(spec: SteelShapeSpec): number {
  if (spec.category === 'W') {
    return polygonArea(buildWShapeOutline(spec as any));
  } else if (spec.category === 'C') {
    return polygonArea(buildChannelOutline(spec as any));
  } else if (spec.category === 'WT') {
    return polygonArea(buildWTOutline(spec as any));
  } else if (spec.category === 'L') {
    return polygonArea(buildAngleOutline(spec as any));
  } else if (spec.category === 'HSS') {
    return hssOutlinedArea(spec.bf!, spec.d!, spec.tw!, spec.rCorner);
  } else if (spec.category === 'PIPE') {
    const rOut = spec.d! / 2;
    const rIn = Math.max(0, rOut - spec.tw!);
    return Math.PI * (rOut * rOut - rIn * rIn);
  }
  return 0;
}

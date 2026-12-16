import type { Spectrum } from './types';
import { SCIENTIFIC_PALETTE } from './types';

interface BandSpec {
  center: number;
  height: number;
  width: number;
  lorentzFraction?: number;
}

function generateVoigtSpectrum(
  xStart: number,
  xEnd: number,
  nPoints: number,
  bands: BandSpec[],
  options?: {
    baselineSlope?: number;
    baselineOffset?: number;
    baselineCurve?: number;
    noiseAmp?: number;
    seed?: number;
  }
): { x: Float64Array; y: Float64Array } {
  const x = new Float64Array(nPoints);
  const y = new Float64Array(nPoints);
  const step = (xEnd - xStart) / (nPoints - 1);

  let rng = options?.seed ?? 1337;
  const rand = () => {
    rng = (rng * 1664525 + 1013904223) >>> 0;
    return rng / 4294967296 - 0.5;
  };

  for (let i = 0; i < nPoints; i++) {
    const wn = xStart + i * step;
    x[i] = wn;
    const t = (wn - xStart) / (xEnd - xStart);

    let val =
      (options?.baselineOffset ?? 0.015) +
      (options?.baselineSlope ?? 0) * t +
      (options?.baselineCurve ?? 0) * t * t;

    for (const b of bands) {
      const dx = (wn - b.center) / b.width;
      const g = Math.exp(-0.693147 * dx * dx);
      const l = 1 / (1 + dx * dx);
      const lf = b.lorentzFraction ?? 0.35;
      val += b.height * (lf * l + (1 - lf) * g);
    }

    if (options?.noiseAmp) {
      val += rand() * options.noiseAmp;
    }

    y[i] = Math.max(0, val);
  }

  return { x, y };
}

export function createDemoSpectra(): Spectrum[] {
  // 1. Polystyrene NIST reference (4000-650 cm-1, Agilent Cary 630 1798 pts resolution 4 cm-1)
  const psBands: BandSpec[] = [
    { center: 3082, height: 0.28, width: 14 },
    { center: 3060, height: 0.36, width: 15 },
    { center: 3026, height: 0.62, width: 16 },
    { center: 2924, height: 0.78, width: 22 },
    { center: 2850, height: 0.34, width: 18 },
    { center: 1944, height: 0.14, width: 28 },
    { center: 1872, height: 0.11, width: 26 },
    { center: 1802, height: 0.12, width: 24 },
    { center: 1601, height: 0.56, width: 12 },
    { center: 1583, height: 0.22, width: 10 },
    { center: 1493, height: 0.88, width: 11 },
    { center: 1452, height: 0.94, width: 14 },
    { center: 1372, height: 0.19, width: 15 },
    { center: 1181, height: 0.18, width: 12 },
    { center: 1154, height: 0.21, width: 11 },
    { center: 1069, height: 0.24, width: 14 },
    { center: 1028, height: 0.42, width: 12 },
    { center: 906, height: 0.35, width: 13 },
    { center: 842, height: 0.14, width: 12 },
    { center: 756, height: 0.98, width: 16 },
    { center: 698, height: 1.32, width: 15 },
  ];

  // 2. Polystyrene with tilted baseline & detector noise (great to demonstrate ALS baseline + Savitzky-Golay)
  const psRaw = generateVoigtSpectrum(650, 4000, 1798, psBands, {
    baselineOffset: 0.08,
    baselineSlope: 0.26,
    baselineCurve: 0.14,
    noiseAmp: 0.042,
    seed: 2026,
  });

  const psRef = generateVoigtSpectrum(650, 4000, 1798, psBands, {
    baselineOffset: 0.012,
    noiseAmp: 0.004,
    seed: 42,
  });

  // 3. Acetylsalicylic acid (Aspirin) FTIR
  const aspirinBands: BandSpec[] = [
    { center: 3000, height: 0.34, width: 240, lorentzFraction: 0.6 }, // Broad carboxylic O-H
    { center: 2860, height: 0.22, width: 140 },
    { center: 1754, height: 1.05, width: 16 }, // Ester C=O
    { center: 1688, height: 1.18, width: 19 }, // Carboxylic C=O
    { center: 1605, height: 0.68, width: 13 }, // Aromatic C=C
    { center: 1483, height: 0.42, width: 13 },
    { center: 1458, height: 0.58, width: 15 },
    { center: 1370, height: 0.54, width: 14 }, // CH3 bend
    { center: 1306, height: 0.78, width: 18 },
    { center: 1220, height: 0.96, width: 20 }, // C-O stretch
    { center: 1188, height: 1.12, width: 17 }, // Ester C-O
    { center: 1094, height: 0.52, width: 14 },
    { center: 1013, height: 0.36, width: 13 },
    { center: 916, height: 0.64, width: 17 }, // O-H out-of-plane
    { center: 804, height: 0.38, width: 14 },
    { center: 754, height: 0.84, width: 15 }, // Ortho-disubstituted ring
    { center: 704, height: 0.46, width: 13 },
  ];
  const aspirin = generateVoigtSpectrum(650, 4000, 1798, aspirinBands, {
    baselineOffset: 0.02,
    baselineSlope: 0.04,
    noiseAmp: 0.008,
    seed: 777,
  });

  return [
    {
      id: 'demo-ps-raw',
      name: 'Полистирол_образец (дрейф + шум)',
      fileName: 'Polystyrene_Sample.a2r',
      sourceFormat: 'demo',
      color: SCIENTIFIC_PALETTE[0],
      visible: true,
      selected: true,
      x: psRaw.x,
      y: psRaw.y,
      yUnit: 'Abs',
      original: { x: psRaw.x.slice(), y: psRaw.y.slice(), yUnit: 'Abs' },
      history: [],
      metadata: {
        'Источник': 'Эталонный демонстрационный спектр',
        'Прибор': 'Agilent Cary 630 FTIR (модель)',
        'Оптика / ATR': 'Diamond ATR (45°)',
        'Разрешение': '4 см⁻¹',
        'Число сканов': '32',
        'Диапазон': '4000–650 см⁻¹',
      },
      peaks: [],
      integrals: [],
    },
    {
      id: 'demo-ps-ref',
      name: 'Полистирол_эталон (NIST)',
      fileName: 'Polystyrene_NIST_Ref.dx',
      sourceFormat: 'demo',
      color: SCIENTIFIC_PALETTE[2],
      visible: true,
      selected: false,
      x: psRef.x,
      y: psRef.y,
      yUnit: 'Abs',
      original: { x: psRef.x.slice(), y: psRef.y.slice(), yUnit: 'Abs' },
      history: [],
      metadata: {
        'Источник': 'Эталонный демонстрационный спектр',
        'Стандарт': 'NIST SRM 1921b (пленка полистирола)',
        'Разрешение': '4 см⁻¹',
        'Диапазон': '4000–650 см⁻¹',
      },
      peaks: [],
      integrals: [],
    },
    {
      id: 'demo-aspirin',
      name: 'Ацетилсалициловая кислота (Аспирин)',
      fileName: 'Aspirin_ATR.a2r',
      sourceFormat: 'demo',
      color: SCIENTIFIC_PALETTE[1],
      visible: false,
      selected: false,
      x: aspirin.x,
      y: aspirin.y,
      yUnit: 'Abs',
      original: { x: aspirin.x.slice(), y: aspirin.y.slice(), yUnit: 'Abs' },
      history: [],
      metadata: {
        'Источник': 'Эталонный демонстрационный спектр',
        'Вещество': 'C9H8O4 (Acetylsalicylic acid)',
        'Оптика / ATR': 'Diamond ATR (45°)',
        'Разрешение': '4 см⁻¹',
        'Диапазон': '4000–650 см⁻¹',
      },
      peaks: [],
      integrals: [],
    },
  ];
}

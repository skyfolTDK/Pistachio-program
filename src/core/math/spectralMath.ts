import type { IntegralRegion, Peak, Spectrum, YUnit } from '../types';

/**
 * Linear interpolation of spectrum (x, y) onto targetX (both assumed ascending).
 */
export function resampleToGrid(x: Float64Array, y: Float64Array, targetX: Float64Array): Float64Array {
  const n = x.length;
  const m = targetX.length;
  const out = new Float64Array(m);
  if (n === 0) return out;
  if (n === 1) {
    out.fill(y[0]);
    return out;
  }

  let j = 0;
  for (let i = 0; i < m; i++) {
    const tx = targetX[i];
    if (tx <= x[0]) {
      out[i] = y[0];
      continue;
    }
    if (tx >= x[n - 1]) {
      out[i] = y[n - 1];
      continue;
    }
    while (j < n - 2 && x[j + 1] < tx) j++;
    const x0 = x[j];
    const x1 = x[j + 1];
    const t = x1 === x0 ? 0 : (tx - x0) / (x1 - x0);
    out[i] = y[j] + t * (y[j + 1] - y[j]);
  }
  return out;
}

/**
 * Evaluate interpolated Y value at a given wavenumber.
 */
export function interpolateY(x: Float64Array, y: Float64Array, targetX: number): number {
  const n = x.length;
  if (n === 0) return 0;
  if (targetX <= x[0]) return y[0];
  if (targetX >= x[n - 1]) return y[n - 1];

  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (x[mid] <= targetX) lo = mid;
    else hi = mid;
  }
  const dx = x[hi] - x[lo];
  const t = dx === 0 ? 0 : (targetX - x[lo]) / dx;
  return y[lo] + t * (y[hi] - y[lo]);
}

/**
 * Solve symmetric positive-definite pentadiagonal system A * z = b in O(N) using Cholesky-like LDL^T factorization.
 * Used for Asymmetric Least Squares (ALS) baseline correction (Eilers & Boelens 2005):
 * A = diag(w) + lambda * D2^T * D2
 */
function solvePentadiagonalSPD(
  diag0: Float64Array,
  diag1: Float64Array,
  diag2: Float64Array,
  rhs: Float64Array
): Float64Array {
  const n = diag0.length;
  const d = new Float64Array(n);
  const l1 = new Float64Array(n);
  const l2 = new Float64Array(n);
  const z = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    let sum = diag0[i];
    if (i >= 1) sum -= l1[i - 1] * l1[i - 1] * d[i - 1];
    if (i >= 2) sum -= l2[i - 2] * l2[i - 2] * d[i - 2];
    d[i] = Math.abs(sum) < 1e-18 ? 1e-18 : sum;

    if (i + 1 < n) {
      let s1 = diag1[i];
      if (i >= 1) s1 -= l1[i - 1] * l2[i - 1] * d[i - 1];
      l1[i] = s1 / d[i];
    }
    if (i + 2 < n) {
      l2[i] = diag2[i] / d[i];
    }
  }

  // Forward substitution L * y = rhs
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let val = rhs[i];
    if (i >= 1) val -= l1[i - 1] * y[i - 1];
    if (i >= 2) val -= l2[i - 2] * y[i - 2];
    y[i] = val;
  }

  // Diagonal scaling
  for (let i = 0; i < n; i++) {
    y[i] /= d[i];
  }

  // Backward substitution L^T * z = y
  for (let i = n - 1; i >= 0; i--) {
    let val = y[i];
    if (i + 1 < n) val -= l1[i] * z[i + 1];
    if (i + 2 < n) val -= l2[i] * z[i + 2];
    z[i] = val;
  }

  return z;
}

/**
 * Asymmetric Least Squares (ALS) baseline estimation.
 * Handles both Absorbance (peaks pointing UP) and Transmittance (peaks pointing DOWN).
 */
export function computeALSBaseline(
  y: Float64Array,
  lambda = 1e5,
  p = 0.01,
  iterations = 10,
  isTransmittance = false
): Float64Array {
  const n = y.length;
  if (n < 5) return y.slice();

  // For transmittance, invert vertically so peaks point up, compute ALS, then invert back
  const workY = new Float64Array(n);
  if (isTransmittance) {
    for (let i = 0; i < n; i++) workY[i] = -y[i];
  } else {
    workY.set(y);
  }

  // Precompute D2^T * D2 bands (second difference penalty matrix)
  const base0 = new Float64Array(n);
  const base1 = new Float64Array(n);
  const base2 = new Float64Array(n);

  for (let i = 0; i < n - 2; i++) {
    // Row i of D2 has [1, -2, 1] at columns (i, i+1, i+2)
    base0[i] += 1;
    base0[i + 1] += 4;
    base0[i + 2] += 1;

    base1[i] += -2;
    base1[i + 1] += -2;

    base2[i] += 1;
  }

  const w = new Float64Array(n);
  w.fill(1);
  const diag0 = new Float64Array(n);
  const diag1 = new Float64Array(n);
  const diag2 = new Float64Array(n);
  const rhs = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    diag1[i] = lambda * base1[i];
    diag2[i] = lambda * base2[i];
  }

  let z: Float64Array = workY.slice();
  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < n; i++) {
      diag0[i] = w[i] + lambda * base0[i];
      rhs[i] = w[i] * workY[i];
    }
    z = solvePentadiagonalSPD(diag0, diag1, diag2, rhs);
    for (let i = 0; i < n; i++) {
      w[i] = workY[i] > z[i] ? p : 1 - p;
    }
  }

  if (isTransmittance) {
    for (let i = 0; i < n; i++) z[i] = -z[i];
  }
  return z;
}

/**
 * Rubberband (Convex Hull) baseline estimation.
 */
export function computeRubberbandBaseline(
  x: Float64Array,
  y: Float64Array,
  isTransmittance = false
): Float64Array {
  const n = x.length;
  if (n < 3) return y.slice();

  const hull: number[] = [];
  const cross = (o: number, a: number, b: number) => {
    const ya = isTransmittance ? -y[a] : y[a];
    const yb = isTransmittance ? -y[b] : y[b];
    const yo = isTransmittance ? -y[o] : y[o];
    return (x[a] - x[o]) * (yb - yo) - (ya - yo) * (x[b] - x[o]);
  };

  for (let i = 0; i < n; i++) {
    while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], i) <= 0) {
      hull.pop();
    }
    hull.push(i);
  }

  const baseline = new Float64Array(n);
  for (let h = 0; h < hull.length - 1; h++) {
    const i0 = hull[h];
    const i1 = hull[h + 1];
    const dx = x[i1] - x[i0];
    const dy = y[i1] - y[i0];
    for (let i = i0; i <= i1; i++) {
      const t = dx === 0 ? 0 : (x[i] - x[i0]) / dx;
      baseline[i] = y[i0] + t * dy;
    }
  }
  baseline[n - 1] = y[n - 1];
  return baseline;
}

/**
 * Solve small dense linear system (m x m) via Gaussian elimination with partial pivoting.
 */
function solveSmallLinearSystem(A: number[][], b: number[]): number[] {
  const m = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < m; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < m; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivotRow][col])) pivotRow = r;
    }
    [M[col], M[pivotRow]] = [M[pivotRow], M[col]];
    const pivot = M[col][col];
    if (Math.abs(pivot) < 1e-14) continue;
    for (let c = col; c <= m; c++) M[col][c] /= pivot;
    for (let r = 0; r < m; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= m; c++) M[r][c] -= factor * M[col][c];
    }
  }
  return M.map((row) => row[m]);
}

/**
 * Adaptive ModPoly (Lieber & Mahadevan) iterative polynomial baseline estimation.
 */
export function computePolyBaseline(
  x: Float64Array,
  y: Float64Array,
  degree = 3,
  iterations = 18,
  isTransmittance = false
): Float64Array {
  const n = x.length;
  if (n < degree + 2) return y.slice();

  const xMin = x[0];
  const xSpan = x[n - 1] - xMin || 1;
  const t = new Float64Array(n);
  for (let i = 0; i < n; i++) t[i] = ((x[i] - xMin) / xSpan) * 2 - 1;

  const workY = new Float64Array(n);
  for (let i = 0; i < n; i++) workY[i] = isTransmittance ? -y[i] : y[i];

  const m = degree + 1;
  // Precompute normal matrix X^T X (constant across iterations!)
  const XtX: number[][] = Array.from({ length: m }, () => new Array(m).fill(0));
  const powSums = new Float64Array(2 * m);
  for (let i = 0; i < n; i++) {
    let pVal = 1;
    for (let k = 0; k < 2 * m - 1; k++) {
      powSums[k] += pVal;
      pVal *= t[i];
    }
  }
  for (let r = 0; r < m; r++) {
    for (let c = 0; c < m; c++) {
      XtX[r][c] = powSums[r + c];
    }
    XtX[r][r] += 1e-9;
  }

  let env = workY.slice();
  const fit = new Float64Array(n);

  for (let iter = 0; iter < iterations; iter++) {
    const Xty = new Array(m).fill(0);
    for (let i = 0; i < n; i++) {
      let pVal = 1;
      for (let r = 0; r < m; r++) {
        Xty[r] += pVal * env[i];
        pVal *= t[i];
      }
    }
    const coeffs = solveSmallLinearSystem(XtX, Xty);
    for (let i = 0; i < n; i++) {
      let val = 0;
      let pVal = 1;
      for (let r = 0; r < m; r++) {
        val += coeffs[r] * pVal;
        pVal *= t[i];
      }
      fit[i] = val;
      if (val < env[i]) env[i] = val;
    }
  }

  if (isTransmittance) {
    for (let i = 0; i < n; i++) fit[i] = -fit[i];
  }
  return fit;
}

/**
 * Piecewise-linear baseline through manually placed anchor wavenumbers.
 */
export function computeAnchorBaseline(
  x: Float64Array,
  y: Float64Array,
  anchorWavenumbers: number[]
): Float64Array {
  const n = x.length;
  if (n < 2 || anchorWavenumbers.length < 2) {
    const out = new Float64Array(n);
    const y0 = y[0];
    const y1 = y[n - 1];
    const span = x[n - 1] - x[0] || 1;
    for (let i = 0; i < n; i++) {
      out[i] = y0 + ((x[i] - x[0]) / span) * (y1 - y0);
    }
    return out;
  }

  const sortedAnchors = [...anchorWavenumbers].sort((a, b) => a - b);
  const anchorPoints = sortedAnchors.map((wn) => ({ x: wn, y: interpolateY(x, y, wn) }));
  const out = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const xi = x[i];
    if (xi <= anchorPoints[0].x) {
      out[i] = anchorPoints[0].y;
    } else if (xi >= anchorPoints[anchorPoints.length - 1].x) {
      out[i] = anchorPoints[anchorPoints.length - 1].y;
    } else {
      let k = 0;
      while (k < anchorPoints.length - 2 && anchorPoints[k + 1].x < xi) k++;
      const p0 = anchorPoints[k];
      const p1 = anchorPoints[k + 1];
      const t = p1.x === p0.x ? 0 : (xi - p0.x) / (p1.x - p0.x);
      out[i] = p0.y + t * (p1.y - p0.y);
    }
  }
  return out;
}

/**
 * Apply baseline subtraction (handles both Absorbance subtraction and %T ratio normalization).
 */
export function applyBaselineCorrection(y: Float64Array, baseline: Float64Array, yUnit: YUnit): Float64Array {
  const n = y.length;
  const out = new Float64Array(n);
  if (yUnit === '%T') {
    for (let i = 0; i < n; i++) {
      const denom = Math.abs(baseline[i]) < 1e-6 ? 100 : baseline[i];
      out[i] = (y[i] / denom) * 100;
    }
  } else if (yUnit === 'T') {
    for (let i = 0; i < n; i++) {
      const denom = Math.abs(baseline[i]) < 1e-6 ? 1 : baseline[i];
      out[i] = y[i] / denom;
    }
  } else {
    for (let i = 0; i < n; i++) {
      out[i] = y[i] - baseline[i];
    }
  }
  return out;
}

/**
 * Exact Savitzky-Golay convolution weights for smoothing (deriv=0) or 1st/2nd derivatives (deriv=1,2).
 */
export function savitzkyGolayFilter(
  x: Float64Array,
  y: Float64Array,
  windowSize = 11,
  polyOrder = 3,
  derivOrder: 0 | 1 | 2 = 0
): Float64Array {
  const n = y.length;
  let win = Math.max(5, Math.min(windowSize, n % 2 === 0 ? n - 1 : n));
  if (win % 2 === 0) win += 1;
  const order = Math.max(derivOrder, Math.min(polyOrder, win - 2));
  const half = (win - 1) >> 1;
  const m = order + 1;

  // Build Vandermonde matrix J (win x m)
  const J: number[][] = [];
  for (let i = -half; i <= half; i++) {
    const row: number[] = [];
    let p = 1;
    for (let k = 0; k < m; k++) {
      row.push(p);
      p *= i;
    }
    J.push(row);
  }

  // Compute (J^T J)
  const JtJ: number[][] = Array.from({ length: m }, () => new Array(m).fill(0));
  for (let r = 0; r < m; r++) {
    for (let c = 0; c < m; c++) {
      let s = 0;
      for (let i = 0; i < win; i++) s += J[i][r] * J[i][c];
      JtJ[r][c] = s;
    }
  }

  // Solve (J^T J) * c = e_derivOrder * derivOrder!
  const e = new Array(m).fill(0);
  e[derivOrder] = derivOrder === 2 ? 2 : 1;
  const coeffsPoly = solveSmallLinearSystem(JtJ, e);

  // Convolution kernel: h[i] = sum_k coeffsPoly[k] * i^k
  const kernel = new Float64Array(win);
  for (let i = 0; i < win; i++) {
    let val = 0;
    for (let k = 0; k < m; k++) val += coeffsPoly[k] * J[i][k];
    kernel[i] = val;
  }

  const dx = n > 1 ? Math.abs(x[n - 1] - x[0]) / (n - 1) : 1;
  const scale = derivOrder === 0 ? 1 : 1 / Math.pow(dx || 1, derivOrder);

  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (let k = -half; k <= half; k++) {
      const idx = Math.max(0, Math.min(n - 1, i + k));
      acc += y[idx] * kernel[k + half];
    }
    out[i] = acc * scale;
  }
  return out;
}

/**
 * Moving average smoothing.
 */
export function movingAverageFilter(y: Float64Array, windowSize = 7): Float64Array {
  const n = y.length;
  const half = Math.max(1, Math.floor(windowSize / 2));
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const start = Math.max(0, i - half);
    const end = Math.min(n - 1, i + half);
    let sum = 0;
    for (let j = start; j <= end; j++) sum += y[j];
    out[i] = sum / (end - start + 1);
  }
  return out;
}

/**
 * Normalization modes.
 */
export function normalizeSpectrum(
  x: Float64Array,
  y: Float64Array,
  mode: 'minmax' | 'vector' | 'snv' | 'area' | 'peak',
  targetPeakWn?: number
): Float64Array {
  const n = y.length;
  const out = new Float64Array(n);
  if (n === 0) return out;

  if (mode === 'minmax') {
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < n; i++) {
      if (y[i] < min) min = y[i];
      if (y[i] > max) max = y[i];
    }
    const span = max - min || 1;
    for (let i = 0; i < n; i++) out[i] = (y[i] - min) / span;
    return out;
  }

  if (mode === 'vector') {
    let sq = 0;
    for (let i = 0; i < n; i++) sq += y[i] * y[i];
    const norm = Math.sqrt(sq) || 1;
    for (let i = 0; i < n; i++) out[i] = y[i] / norm;
    return out;
  }

  if (mode === 'snv') {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += y[i];
    const mean = sum / n;
    let varSum = 0;
    for (let i = 0; i < n; i++) varSum += (y[i] - mean) * (y[i] - mean);
    const std = Math.sqrt(varSum / n) || 1;
    for (let i = 0; i < n; i++) out[i] = (y[i] - mean) / std;
    return out;
  }

  if (mode === 'area') {
    let area = 0;
    for (let i = 1; i < n; i++) {
      area += 0.5 * (Math.abs(y[i]) + Math.abs(y[i - 1])) * Math.abs(x[i] - x[i - 1]);
    }
    const denom = area || 1;
    for (let i = 0; i < n; i++) out[i] = y[i] / denom;
    return out;
  }

  // Peak normalization around targetPeakWn (±25 cm-1)
  const wn = targetPeakWn ?? 1600;
  let peakVal = 0;
  for (let i = 0; i < n; i++) {
    if (Math.abs(x[i] - wn) <= 25 && Math.abs(y[i]) > Math.abs(peakVal)) {
      peakVal = y[i];
    }
  }
  if (Math.abs(peakVal) < 1e-9) peakVal = interpolateY(x, y, wn) || 1;
  for (let i = 0; i < n; i++) out[i] = y[i] / peakVal;
  return out;
}

/**
 * Convert between Absorbance, %Transmittance, and fractional Transmittance.
 */
export function convertYUnit(y: Float64Array, from: YUnit, to: 'Abs' | '%T' | 'T'): Float64Array {
  const n = y.length;
  const out = new Float64Array(n);
  if (from === to) {
    out.set(y);
    return out;
  }

  // Convert first to Absorbance
  const abs = new Float64Array(n);
  if (from === 'Abs' || from === 'arb' || from === 'd1' || from === 'd2') {
    abs.set(y);
  } else if (from === '%T') {
    for (let i = 0; i < n; i++) {
      const t = Math.max(1e-4, Math.min(200, y[i])) / 100;
      abs[i] = -Math.log10(t);
    }
  } else if (from === 'T') {
    for (let i = 0; i < n; i++) {
      const t = Math.max(1e-6, Math.min(2, y[i]));
      abs[i] = -Math.log10(t);
    }
  }

  if (to === 'Abs') return abs;
  if (to === '%T') {
    for (let i = 0; i < n; i++) out[i] = 100 * Math.pow(10, -abs[i]);
    return out;
  }
  for (let i = 0; i < n; i++) out[i] = Math.pow(10, -abs[i]);
  return out;
}

/**
 * Standard optical ATR penetration depth correction:
 * Scales absorbance proportionally to wavenumber relative to reference wavenumber (default 1000 cm-1)
 * and accounts for crystal/sample refractive index & incidence angle geometry.
 */
export function applyATRCorrection(
  x: Float64Array,
  y: Float64Array,
  yUnit: YUnit,
  nCrystal = 2.4,
  nSample = 1.5,
  angleDeg = 45,
  refWavenumber = 1000
): Float64Array {
  const rad = (angleDeg * Math.PI) / 180;
  const sinSq = Math.sin(rad) * Math.sin(rad);
  const radicand = nCrystal * nCrystal * sinSq - nSample * nSample;
  if (radicand <= 0.01) {
    throw new Error('Угол падения меньше критического угла полного внутреннего отражения (увеличьте n кристалла или угол).');
  }

  // Ensure working in Absorbance space for physical validity
  const abs = yUnit === '%T' || yUnit === 'T' ? convertYUnit(y, yUnit, 'Abs') : y;
  const n = x.length;
  const outAbs = new Float64Array(n);

  // Relative penetration depth factor normalized at refWavenumber (1000 cm-1)
  // Effective optical depth scales with 1/nu * 1/sqrt(n_c^2 sin^2(theta) - n_s^2),
  // plus empirical dispersion factor for high-index crystals
  const geomFactor = Math.sqrt(radicand) / Math.sqrt(Math.max(0.1, 2.4 * 2.4 * 0.5 - 1.5 * 1.5));

  for (let i = 0; i < n; i++) {
    const nu = Math.max(50, x[i]);
    outAbs[i] = abs[i] * (nu / refWavenumber) * Math.pow(geomFactor, 0.25);
  }

  if (yUnit === '%T') return convertYUnit(outAbs, 'Abs', '%T');
  if (yUnit === 'T') return convertYUnit(outAbs, 'Abs', 'T');
  return outAbs;
}

/**
 * Truncate / cut spectrum to [xMin, xMax].
 */
export function truncateSpectrum(
  x: Float64Array,
  y: Float64Array,
  minWn: number,
  maxWn: number
): { x: Float64Array; y: Float64Array } {
  const lo = Math.min(minWn, maxWn);
  const hi = Math.max(minWn, maxWn);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < x.length; i++) {
    if (x[i] >= lo && x[i] <= hi) {
      xs.push(x[i]);
      ys.push(y[i]);
    }
  }
  if (xs.length < 2) {
    return { x: x.slice(), y: y.slice() };
  }
  return { x: Float64Array.from(xs), y: Float64Array.from(ys) };
}

/**
 * Characteristic IR functional group assignment lookup table (Russian).
 */
const IR_GROUP_TABLE: { min: number; max: number; label: string }[] = [
  { min: 3580, max: 3700, label: 'O–H своб. (спирты/фенолы)' },
  { min: 3200, max: 3579, label: 'O–H связ. / N–H вал.' },
  { min: 3000, max: 3120, label: '=C–H вал. (аромат./алкены)' },
  { min: 2840, max: 2995, label: 'C–H алифат. (CH₂/CH₃)' },
  { min: 2500, max: 2839, label: 'O–H карбон. кислот / C–H альдегид' },
  { min: 2100, max: 2280, label: 'C≡N нитрил / C≡C алкин' },
  { min: 1735, max: 1815, label: 'C=O эфиры / ангидриды' },
  { min: 1680, max: 1734, label: 'C=O кислоты / кетоны / альдегиды' },
  { min: 1625, max: 1679, label: 'C=O амид I / C=C алкены' },
  { min: 1580, max: 1624, label: 'C=C аромат. кольцо / N–H деф.' },
  { min: 1475, max: 1579, label: 'C=C аромат. / NO₂ асим. / амид II' },
  { min: 1425, max: 1474, label: 'CH₂ ножничные / CH₃ асим. деф.' },
  { min: 1350, max: 1424, label: 'CH₃ симм. деф. / O–H деф.' },
  { min: 1200, max: 1349, label: 'C–O эфиры, кислоты / C–N вал.' },
  { min: 1020, max: 1199, label: 'C–O спирты, простые эфиры / Si–O' },
  { min: 880, max: 1019, label: '=C–H внеплоск. / O–H деф.' },
  { min: 670, max: 879, label: 'C–H аромат. внеплоск. / C–Cl' },
  { min: 450, max: 669, label: 'C–Br / C–I / скелетные колебания' },
];

export function assignFunctionalGroup(wavenumber: number): string {
  for (const g of IR_GROUP_TABLE) {
    if (wavenumber >= g.min && wavenumber <= g.max) return g.label;
  }
  return 'Область отпечатков пальцев';
}

/**
 * Automatic IR peak detection with prominence and spacing filtering.
 * Automatically searches maxima for Abs/arb and minima for %T/T.
 */
export function findPeaks(
  x: Float64Array,
  y: Float64Array,
  yUnit: YUnit,
  options: {
    minProminence: number;
    minDistanceCm: number;
    maxPeaks?: number;
  }
): Peak[] {
  const n = y.length;
  if (n < 5) return [];

  const invert = yUnit === '%T' || yUnit === 'T';
  const sig = new Float64Array(n);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = invert ? -y[i] : y[i];
    sig[i] = v;
    if (v < minY) minY = v;
    if (v > maxY) maxY = v;
  }
  const range = maxY - minY || 1;
  const promAbs = options.minProminence * range;

  const rawPeaks: Peak[] = [];
  for (let i = 2; i < n - 2; i++) {
    const v = sig[i];
    if (v > sig[i - 1] && v >= sig[i + 1] && v >= sig[i - 2] && v >= sig[i + 2]) {
      // Compute true topographic prominence
      let leftMin = v;
      for (let l = i - 1; l >= 0; l--) {
        if (sig[l] < leftMin) leftMin = sig[l];
        if (sig[l] > v) break;
      }
      let rightMin = v;
      for (let r = i + 1; r < n; r++) {
        if (sig[r] < rightMin) rightMin = sig[r];
        if (sig[r] > v) break;
      }
      const prominence = v - Math.max(leftMin, rightMin);
      if (prominence >= promAbs) {
        rawPeaks.push({
          index: i,
          wavenumber: x[i],
          intensity: y[i],
          prominence,
          assignment: assignFunctionalGroup(x[i]),
        });
      }
    }
  }

  // Sort by prominence descending and enforce minimum wavenumber spacing
  rawPeaks.sort((a, b) => b.prominence - a.prominence);
  const selected: Peak[] = [];
  for (const p of rawPeaks) {
    if (selected.every((s) => Math.abs(s.wavenumber - p.wavenumber) >= options.minDistanceCm)) {
      selected.push(p);
      if (options.maxPeaks && selected.length >= options.maxPeaks) break;
    }
  }

  // Sort final table from high wavenumber to low (standard IR order 4000 -> 400)
  selected.sort((a, b) => b.wavenumber - a.wavenumber);
  return selected;
}

/**
 * Integrate peak area over [xA, xB] using trapezoidal rule with linear or zero baseline.
 */
export function integrateRegion(
  x: Float64Array,
  y: Float64Array,
  yUnit: YUnit,
  xA: number,
  xB: number,
  baselineMode: 'linear' | 'zero' = 'linear'
): IntegralRegion {
  const xStart = Math.min(xA, xB);
  const xEnd = Math.max(xA, xB);
  const yStart = interpolateY(x, y, xStart);
  const yEnd = interpolateY(x, y, xEnd);

  const ptsX: number[] = [xStart];
  const ptsY: number[] = [yStart];
  for (let i = 0; i < x.length; i++) {
    if (x[i] > xStart && x[i] < xEnd) {
      ptsX.push(x[i]);
      ptsY.push(y[i]);
    }
  }
  ptsX.push(xEnd);
  ptsY.push(yEnd);

  const isT = yUnit === '%T' || yUnit === 'T';
  let grossArea = 0;
  let baselineArea = 0;
  let peakMaxX = ptsX[0];
  let peakMaxY = ptsY[0];

  const span = xEnd - xStart || 1;
  for (let i = 0; i < ptsX.length; i++) {
    if (isT ? ptsY[i] < peakMaxY : ptsY[i] > peakMaxY) {
      peakMaxY = ptsY[i];
      peakMaxX = ptsX[i];
    }
    if (i > 0) {
      const dx = ptsX[i] - ptsX[i - 1];
      grossArea += 0.5 * (ptsY[i] + ptsY[i - 1]) * dx;
      if (baselineMode === 'linear') {
        const b0 = yStart + ((ptsX[i - 1] - xStart) / span) * (yEnd - yStart);
        const b1 = yStart + ((ptsX[i] - xStart) / span) * (yEnd - yStart);
        baselineArea += 0.5 * (b0 + b1) * dx;
      }
    }
  }

  const netArea = isT ? baselineArea - grossArea : grossArea - baselineArea;

  return {
    id: `int-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    xStart,
    xEnd,
    area: grossArea,
    baselineArea,
    netArea,
    peakMaxX,
    peakMaxY,
    baselineMode,
  };
}

/**
 * Compute Hit Quality Index (HQI, 0..100%) and Pearson correlation coefficient r between two spectra.
 */
export function compareSpectraMetrics(
  ref: Spectrum,
  target: Spectrum,
  range?: [number, number],
  useFirstDerivative = false
): { hqi: number; pearsonR: number; rmse: number; overlapPoints: number } {
  const overlapMin = Math.max(ref.x[0], target.x[0], range ? Math.min(range[0], range[1]) : -Infinity);
  const overlapMax = Math.min(
    ref.x[ref.x.length - 1],
    target.x[target.x.length - 1],
    range ? Math.max(range[0], range[1]) : Infinity
  );
  if (overlapMax - overlapMin < 5) {
    return { hqi: 0, pearsonR: 0, rmse: 0, overlapPoints: 0 };
  }

  // Use ref grid inside overlap
  const gridX: number[] = [];
  for (let i = 0; i < ref.x.length; i++) {
    if (ref.x[i] >= overlapMin && ref.x[i] <= overlapMax) gridX.push(ref.x[i]);
  }
  if (gridX.length < 5) return { hqi: 0, pearsonR: 0, rmse: 0, overlapPoints: 0 };

  const gx = Float64Array.from(gridX);
  let a = resampleToGrid(ref.x, ref.y, gx);
  let b = resampleToGrid(target.x, target.y, gx);

  if (useFirstDerivative) {
    a = savitzkyGolayFilter(gx, a, 9, 3, 1);
    b = savitzkyGolayFilter(gx, b, 9, 3, 1);
  }

  const n = gx.length;
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < n; i++) {
    meanA += a[i];
    meanB += b[i];
  }
  meanA /= n;
  meanB /= n;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  let cov = 0;
  let varA = 0;
  let varB = 0;
  let sqErr = 0;

  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    cov += da * db;
    varA += da * da;
    varB += db * db;
    const diff = a[i] - b[i];
    sqErr += diff * diff;
  }

  const cosSim = normA > 0 && normB > 0 ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
  const pearsonR = varA > 0 && varB > 0 ? cov / (Math.sqrt(varA) * Math.sqrt(varB)) : 0;
  const hqi = Math.max(0, Math.min(100, cosSim * cosSim * 100));
  const rmse = Math.sqrt(sqErr / n);

  return { hqi, pearsonR, rmse, overlapPoints: n };
}

/**
 * Average multiple spectra onto their common overlapping wavenumber grid.
 */
export function averageSpectra(spectra: Spectrum[]): { x: Float64Array; y: Float64Array } | null {
  if (spectra.length === 0) return null;
  let minX = -Infinity;
  let maxX = Infinity;
  for (const s of spectra) {
    if (s.x[0] > minX) minX = s.x[0];
    if (s.x[s.x.length - 1] < maxX) maxX = s.x[s.x.length - 1];
  }
  if (maxX <= minX) return null;

  const base = spectra[0];
  const gridList: number[] = [];
  for (let i = 0; i < base.x.length; i++) {
    if (base.x[i] >= minX && base.x[i] <= maxX) gridList.push(base.x[i]);
  }
  if (gridList.length < 2) return null;

  const gx = Float64Array.from(gridList);
  const avgY = new Float64Array(gx.length);
  for (const s of spectra) {
    const ry = resampleToGrid(s.x, s.y, gx);
    for (let i = 0; i < gx.length; i++) avgY[i] += ry[i];
  }
  for (let i = 0; i < gx.length; i++) avgY[i] /= spectra.length;
  return { x: gx, y: avgY };
}

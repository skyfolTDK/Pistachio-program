import * as CFB from 'cfb';
import JSZip from 'jszip';
import type { A2RCandidateStream, A2RInspectionData, ParsedFileResult, YUnit } from '../types';
import { parseTextOrJcamp } from './textAndJcampParser';

const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];

function startsWithMagic(bytes: Uint8Array, magic: number[]): boolean {
  if (bytes.length < magic.length) return false;
  for (let i = 0; i < magic.length; i++) {
    if (bytes[i] !== magic[i]) return false;
  }
  return true;
}

export function sortSpectrumAscending(x: Float64Array, y: Float64Array): { x: Float64Array; y: Float64Array } {
  const n = Math.min(x.length, y.length);
  if (n <= 1) return { x: x.slice(0, n), y: y.slice(0, n) };
  if (x[0] <= x[n - 1]) {
    // Check if already monotonic ascending
    let sorted = true;
    for (let i = 1; i < n; i++) {
      if (x[i] < x[i - 1]) {
        sorted = false;
        break;
      }
    }
    if (sorted) return { x: x.slice(0, n), y: y.slice(0, n) };
  }
  // Check if monotonic descending -> fast reverse
  let descending = true;
  for (let i = 1; i < n; i++) {
    if (x[i] > x[i - 1]) {
      descending = false;
      break;
    }
  }
  if (descending) {
    const rx = new Float64Array(n);
    const ry = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      rx[i] = x[n - 1 - i];
      ry[i] = y[n - 1 - i];
    }
    return { x: rx, y: ry };
  }
  const idx = Array.from({ length: n }, (_, i) => i);
  idx.sort((a, b) => x[a] - x[b]);
  const sx = new Float64Array(n);
  const sy = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    sx[i] = x[idx[i]];
    sy[i] = y[idx[i]];
  }
  return { x: sx, y: sy };
}

export function guessYUnit(y: Float64Array, hint?: string): YUnit {
  const h = (hint || '').toLowerCase();
  if (h.includes('transmittance') || h.includes('%t') || h.includes('percent t')) {
    let maxVal = -Infinity;
    for (let i = 0; i < y.length; i++) if (y[i] > maxVal) maxVal = y[i];
    return maxVal > 2.5 ? '%T' : 'T';
  }
  if (h.includes('absorbance') || h.includes('abs')) return 'Abs';
  let minVal = Infinity;
  let maxVal = -Infinity;
  for (let i = 0; i < y.length; i++) {
    if (y[i] < minVal) minVal = y[i];
    if (y[i] > maxVal) maxVal = y[i];
  }
  if (maxVal > 12 && maxVal <= 125 && minVal >= -15) return '%T';
  if (maxVal <= 8 && minVal >= -1.5) return 'Abs';
  return 'arb';
}

function makeLinspace(start: number, end: number, n: number): Float64Array {
  const arr = new Float64Array(n);
  if (n <= 1) {
    if (n === 1) arr[0] = start;
    return arr;
  }
  const step = (end - start) / (n - 1);
  for (let i = 0; i < n; i++) {
    arr[i] = start + i * step;
  }
  return arr;
}

/**
 * Extract readable ASCII and UTF-16LE strings from binary buffers for Agilent / A2 Technologies metadata.
 */
function extractBinaryStrings(bytes: Uint8Array): string[] {
  const strings: string[] = [];
  const limit = Math.min(bytes.length, 512 * 1024);

  // ASCII strings
  let cur = '';
  for (let i = 0; i < limit; i++) {
    const b = bytes[i];
    if (b >= 32 && b <= 126) {
      cur += String.fromCharCode(b);
    } else {
      if (cur.length >= 4 && cur.length <= 240) {
        strings.push(cur.trim());
      }
      cur = '';
    }
  }
  if (cur.length >= 4 && cur.length <= 240) strings.push(cur.trim());

  // UTF-16LE strings (very common in .NET / Windows MicroLab binary streams)
  let u16 = '';
  for (let i = 0; i + 1 < limit; i += 2) {
    const lo = bytes[i];
    const hi = bytes[i + 1];
    if (hi === 0 && lo >= 32 && lo <= 126) {
      u16 += String.fromCharCode(lo);
    } else {
      if (u16.length >= 4 && u16.length <= 240) {
        strings.push(u16.trim());
      }
      u16 = '';
    }
  }
  if (u16.length >= 4 && u16.length <= 240) strings.push(u16.trim());

  return Array.from(new Set(strings));
}

function parseMetadataFromStrings(strings: string[]): {
  metadata: Record<string, string>;
  detectedXStart?: number;
  detectedXEnd?: number;
  detectedYHint?: string;
} {
  const metadata: Record<string, string> = {};
  let detectedXStart: number | undefined;
  let detectedXEnd: number | undefined;
  let detectedYHint: string | undefined;

  for (let i = 0; i < strings.length; i++) {
    const s = strings[i];
    const lower = s.toLowerCase();

    if (!metadata['Прибор'] && (lower.includes('cary 630') || lower.includes('agilent') || lower.includes('a2 technologies') || lower.includes('microlab'))) {
      metadata['Прибор'] = s.slice(0, 80);
    }
    if (!metadata['Оптика / ATR'] && (lower.includes('diamond') || lower.includes('znse') || lower.includes('dialpath') || lower.includes('tumblir') || lower.includes('atr'))) {
      if (s.length < 70) metadata['Оптика / ATR'] = s;
    }
    if (!detectedYHint && (lower.includes('absorbance') || lower.includes('transmittance'))) {
      detectedYHint = lower.includes('transmittance') ? 'Transmittance' : 'Absorbance';
      metadata['Тип оси Y (из файла)'] = detectedYHint;
    }

    // Key=Value or Key: Value or XML tags
    const kv = s.match(/^([A-Za-z][A-Za-z0-9 _/-]{1,32})\s*[:=]\s*(.{1,80})$/);
    if (kv) {
      const k = kv[1].trim();
      const v = kv[2].trim();
      const kl = k.toLowerCase();
      if (kl.includes('resolution')) metadata['Разрешение'] = v;
      else if (kl.includes('scan')) metadata['Число сканов'] = v;
      else if (kl.includes('sample') && !kl.includes('background')) metadata['Образец'] = v;
      else if (kl.includes('date') || kl.includes('time')) metadata['Дата съемки'] = v;
      else if (kl.includes('firstx') || kl.includes('xstart') || kl.includes('start wavenumber') || kl.includes('high wavenumber')) {
        const num = parseFloat(v);
        if (Number.isFinite(num) && num >= 50 && num <= 15000) detectedXStart = num;
      } else if (kl.includes('lastx') || kl.includes('xend') || kl.includes('end wavenumber') || kl.includes('low wavenumber')) {
        const num = parseFloat(v);
        if (Number.isFinite(num) && num >= 50 && num <= 15000) detectedXEnd = num;
      }
    }

    // XML tags like <StartWavenumber>650</StartWavenumber>
    const xmlTag = s.match(/<([A-Za-z0-9_]+)>([^<]{1,80})<\/\1>/);
    if (xmlTag) {
      const tag = xmlTag[1].toLowerCase();
      const val = xmlTag[2].trim();
      if (tag.includes('resolution')) metadata['Разрешение'] = val;
      if (tag.includes('scans')) metadata['Число сканов'] = val;
      if (tag.includes('samplename') || tag === 'name' || tag === 'title') metadata['Образец'] = val;
      if (tag.includes('startx') || tag.includes('firstx') || tag.includes('minwavenumber')) {
        const num = parseFloat(val);
        if (Number.isFinite(num) && num >= 50 && num <= 15000) detectedXStart = num;
      }
      if (tag.includes('endx') || tag.includes('lastx') || tag.includes('maxwavenumber')) {
        const num = parseFloat(val);
        if (Number.isFinite(num) && num >= 50 && num <= 15000) detectedXEnd = num;
      }
    }

    // ISO-like date string
    if (!metadata['Дата съемки']) {
      const dm = s.match(/\b(20\d{2}[-/.]\d{2}[-/.]\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?)\b/);
      if (dm) metadata['Дата съемки'] = dm[1];
    }
  }

  return { metadata, detectedXStart, detectedXEnd, detectedYHint };
}

/**
 * Galactic SPC binary decoder (commonly embedded inside Agilent/A2 Technologies .a2r containers or standalone .spc).
 */
export function tryParseSPC(bytes: Uint8Array, labelPrefix = 'SPC'): A2RCandidateStream | null {
  if (bytes.length < 544) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ftflgs = view.getUint8(0);
  const fversn = view.getUint8(1);

  // Standard new SPC format (0x4B = 75) or old SPC format (0x4D = 77)
  if (fversn !== 0x4b && fversn !== 0x4c) return null;

  const isLE = fversn === 0x4b;
  const fexp = view.getInt8(3);
  const fnpts = view.getUint32(4, isLE);
  const ffirst = view.getFloat64(8, isLE);
  const flast = view.getFloat64(16, isLE);
  const fnsub = view.getUint32(24, isLE);
  const fytype = view.getUint8(29);

  if (fnpts < 32 || fnpts > 250000) return null;
  if (!Number.isFinite(ffirst) || !Number.isFinite(flast)) return null;
  if (Math.abs(ffirst - flast) < 5 || Math.abs(ffirst) > 50000 || Math.abs(flast) > 50000) return null;

  const hasTXYXYS = (ftflgs & 0x80) !== 0;
  const hasTXVALS = (ftflgs & 0x40) !== 0;
  const is16Bit = (ftflgs & 0x01) !== 0;
  const isFloat = fexp === -128 || fexp === 0x80;

  let offset = 512;
  let xArr: Float64Array;

  if (hasTXVALS && !hasTXYXYS) {
    if (offset + fnpts * 4 > bytes.length) return null;
    xArr = new Float64Array(fnpts);
    for (let i = 0; i < fnpts; i++) {
      xArr[i] = view.getFloat32(offset + i * 4, isLE);
    }
    offset += fnpts * 4;
  } else {
    xArr = makeLinspace(ffirst, flast, fnpts);
  }

  // Subfile header is 32 bytes
  const subHeaderSize = 32;
  if (offset + subHeaderSize > bytes.length) return null;
  const subExp = view.getInt8(offset + 1);
  const effectiveExp = fnsub > 1 && subExp !== 0 ? subExp : fexp;
  const subIsFloat = effectiveExp === -128 || isFloat;
  offset += subHeaderSize;

  const bytesPerPoint = is16Bit ? 2 : 4;
  if (offset + fnpts * bytesPerPoint > bytes.length) return null;

  const yArr = new Float64Array(fnpts);
  if (subIsFloat && !is16Bit) {
    for (let i = 0; i < fnpts; i++) {
      yArr[i] = view.getFloat32(offset + i * 4, isLE);
    }
  } else {
    const scale = Math.pow(2, effectiveExp) / (is16Bit ? 65536 : 4294967296);
    for (let i = 0; i < fnpts; i++) {
      const raw = is16Bit ? view.getInt16(offset + i * 2, isLE) : view.getInt32(offset + i * 4, isLE);
      yArr[i] = raw * scale;
    }
  }

  // Verify finite values
  let finiteCount = 0;
  for (let i = 0; i < fnpts; i++) {
    if (Number.isFinite(xArr[i]) && Number.isFinite(yArr[i])) finiteCount++;
  }
  if (finiteCount < fnpts * 0.95) return null;

  const sorted = sortSpectrumAscending(xArr, yArr);
  let yUnitHint = '';
  if (fytype === 2) yUnitHint = 'Absorbance';
  else if (fytype === 4 || fytype === 5) yUnitHint = 'Transmittance';
  const yUnit = guessYUnit(sorted.y, yUnitHint);

  return {
    id: `spc-${labelPrefix}-${offset}`,
    label: `${labelPrefix} (Galactic SPC, ${fnpts} точек)`,
    container: labelPrefix,
    byteOffset: offset,
    pointCount: fnpts,
    dtype: 'spc',
    endian: isLE ? 'LE' : 'BE',
    xStart: Math.min(ffirst, flast),
    xEnd: Math.max(ffirst, flast),
    yUnit,
    x: sorted.x,
    y: sorted.y,
    confidence: 0.98,
    notes: `Распознан стандартный заголовок SPC (${Math.round(Math.max(ffirst, flast))}–${Math.round(Math.min(ffirst, flast))} см⁻¹)`,
  };
}

/**
 * Search for an embedded Galactic SPC block anywhere inside a binary stream.
 */
function findEmbeddedSPC(bytes: Uint8Array, streamName: string): A2RCandidateStream | null {
  // Fast check at offset 0 first
  const direct = tryParseSPC(bytes, streamName);
  if (direct) return direct;

  // Scan aligned offsets for SPC version magic 0x4B at +1 where byte 0 has valid flags
  const maxScan = Math.min(bytes.length - 544, 65536);
  for (let off = 4; off < maxScan; off += 4) {
    if (bytes[off + 1] === 0x4b && (bytes[off] & 0x02) === 0) {
      const sub = bytes.subarray(off);
      const parsed = tryParseSPC(sub, `${streamName} @0x${off.toString(16)}`);
      if (parsed) {
        parsed.byteOffset += off;
        return parsed;
      }
    }
  }
  return null;
}

/**
 * Look for plausible IR wavenumber range pair (e.g. 650..4000 or 400..4000) in header bytes before dataOffset.
 */
function inferXRangeNearOffset(bytes: Uint8Array, dataOffset: number, defaultStart: number, defaultEnd: number): { xStart: number; xEnd: number; foundInHeader: boolean } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const scanStart = Math.max(0, dataOffset - 512);
  const scanEnd = Math.min(bytes.length - 16, dataOffset);

  // Check float64 pairs first (very common in Agilent headers: firstX, lastX or deltaX)
  for (let i = scanStart; i <= scanEnd; i += 4) {
    if (i + 16 <= bytes.length) {
      const a = view.getFloat64(i, true);
      const b = view.getFloat64(i + 8, true);
      if (isValidIRRangePair(a, b)) {
        return { xStart: a, xEnd: b, foundInHeader: true };
      }
    }
  }
  // Check float32 pairs
  for (let i = scanStart; i <= scanEnd; i += 4) {
    if (i + 8 <= bytes.length) {
      const a = view.getFloat32(i, true);
      const b = view.getFloat32(i + 4, true);
      if (isValidIRRangePair(a, b)) {
        return { xStart: a, xEnd: b, foundInHeader: true };
      }
    }
  }
  return { xStart: defaultStart, xEnd: defaultEnd, foundInHeader: false };
}

function isValidIRRangePair(a: number, b: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return lo >= 200 && lo <= 1500 && hi >= 2500 && hi <= 12000 && hi - lo >= 1500;
}

/**
 * Evaluate how spectroscopic (smooth, continuous, non-random, non-constant) a numeric array is.
 */
function scoreSpectroscopicArray(arr: Float64Array): { score: number; min: number; max: number } {
  const n = arr.length;
  if (n < 100) return { score: 0, min: 0, max: 0 };

  let min = Infinity;
  let max = -Infinity;
  let sumAbsDiff = 0;
  let sumAbsSecondDiff = 0;
  let zeroCount = 0;
  let identicalRun = 0;

  for (let i = 0; i < n; i++) {
    const v = arr[i];
    if (!Number.isFinite(v) || Math.abs(v) > 1e6) return { score: 0, min: 0, max: 0 };
    if (v < min) min = v;
    if (v > max) max = v;
    if (v === 0) zeroCount++;
    if (i > 0) {
      const d1 = Math.abs(v - arr[i - 1]);
      sumAbsDiff += d1;
      if (d1 === 0) identicalRun++;
    }
    if (i > 1) {
      sumAbsSecondDiff += Math.abs(v - 2 * arr[i - 1] + arr[i - 2]);
    }
  }

  const range = max - min;
  if (range < 1e-4 || range > 50000) return { score: 0, min, max };
  if (zeroCount > n * 0.65 || identicalRun > n * 0.5) return { score: 0, min, max };

  const meanD1 = sumAbsDiff / (n - 1);
  const meanD2 = sumAbsSecondDiff / (n - 2);
  // Smooth spectra have tiny point-to-point differences relative to total dynamic range
  const smoothness1 = range / (meanD1 + 1e-9);
  const smoothness2 = range / (meanD2 + 1e-9);

  if (smoothness1 < 12 || smoothness2 < 18) return { score: 0, min, max };

  let score = Math.min(0.55, Math.log10(smoothness1) * 0.22) + Math.min(0.25, Math.log10(smoothness2) * 0.08);

  // Bonus for classic FTIR intensity ranges (Absorbance -0.5..5 or %T 0..115)
  if (min >= -1 && max <= 6) score += 0.14;
  else if (min >= -10 && max <= 120) score += 0.11;

  // Bonus for classic Cary 630 / FTIR point counts (e.g. ~899, ~1798, ~1868, ~3596)
  if (n >= 400 && n <= 16500) score += 0.08;

  return { score: Math.min(0.95, score), min, max };
}

/**
 * Scan a binary stream for smooth float32 or float64 spectroscopic arrays (and interleaved X-Y pairs).
 */
function scanBinaryFloatRuns(
  bytes: Uint8Array,
  streamName: string,
  metaHints: { detectedXStart?: number; detectedXEnd?: number; detectedYHint?: string }
): A2RCandidateStream[] {
  const candidates: A2RCandidateStream[] = [];
  if (bytes.length < 400) return candidates;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Common Agilent Cary 630 default range: 4000 -> 650 cm-1
  const fallbackStart = metaHints.detectedXStart ?? 650;
  const fallbackEnd = metaHints.detectedXEnd ?? 4000;

  // 1) Scan for interleaved (X, Y) float32 or float64 pairs where X is monotonic in IR range
  for (const dtype of ['float32', 'float64'] as const) {
    const stride = dtype === 'float32' ? 8 : 16;
    const elemSize = dtype === 'float32' ? 4 : 8;
    const maxOffset = Math.min(bytes.length - stride * 128, 131072);

    let off = 0;
    while (off <= maxOffset) {
      const x0 = dtype === 'float32' ? view.getFloat32(off, true) : view.getFloat64(off, true);
      const x1 = dtype === 'float32' ? view.getFloat32(off + stride, true) : view.getFloat64(off + stride, true);
      const dx = x1 - x0;
      if (
        Number.isFinite(x0) &&
        Number.isFinite(x1) &&
        x0 >= 150 &&
        x0 <= 12000 &&
        Math.abs(dx) >= 0.05 &&
        Math.abs(dx) <= 32
      ) {
        const dir = Math.sign(dx);
        let count = 2;
        let prevX = x1;
        while (off + count * stride + stride <= bytes.length && count < 40000) {
          const nx =
            dtype === 'float32'
              ? view.getFloat32(off + count * stride, true)
              : view.getFloat64(off + count * stride, true);
          const step = nx - prevX;
          if (!Number.isFinite(nx) || nx < 50 || nx > 15000 || Math.sign(step) !== dir || Math.abs(step) > Math.abs(dx) * 3) {
            break;
          }
          prevX = nx;
          count++;
        }
        if (count >= 128) {
          const xs = new Float64Array(count);
          const ys = new Float64Array(count);
          for (let i = 0; i < count; i++) {
            const p = off + i * stride;
            xs[i] = dtype === 'float32' ? view.getFloat32(p, true) : view.getFloat64(p, true);
            ys[i] = dtype === 'float32' ? view.getFloat32(p + elemSize, true) : view.getFloat64(p + elemSize, true);
          }
          const evalRes = scoreSpectroscopicArray(ys);
          if (evalRes.score > 0.35) {
            const sorted = sortSpectrumAscending(xs, ys);
            const yUnit = guessYUnit(sorted.y, metaHints.detectedYHint);
            candidates.push({
              id: `xy-${streamName}-${dtype}-${off}`,
              label: `${streamName} (пары X,Y ${dtype}, ${count} точек)`,
              container: streamName,
              streamName,
              byteOffset: off,
              pointCount: count,
              dtype,
              endian: 'LE',
              xStart: sorted.x[0],
              xEnd: sorted.x[sorted.x.length - 1],
              yUnit,
              x: sorted.x,
              y: sorted.y,
              confidence: Math.min(0.96, evalRes.score + 0.15),
              notes: `Обнаружены пары (X, Y) со смещения 0x${off.toString(16)}`,
            });
            off += count * stride;
            continue;
          }
        }
      }
      off += 4;
    }
  }

  // 2) Scan for contiguous Y-only float32 and float64 arrays
  for (const dtype of ['float32', 'float64'] as const) {
    const step = dtype === 'float32' ? 4 : 8;
    const isPlausible = (v: number) => Number.isFinite(v) && Math.abs(v) < 5000 && (v === 0 || Math.abs(v) > 1e-7);

    let off = 0;
    const limit = Math.min(bytes.length, 2 * 1024 * 1024);
    while (off + step * 128 <= limit) {
      // Quick check 8 consecutive values
      let ok = true;
      for (let k = 0; k < 8; k++) {
        const v = dtype === 'float32' ? view.getFloat32(off + k * step, true) : view.getFloat64(off + k * step, true);
        if (!isPlausible(v)) {
          ok = false;
          break;
        }
      }
      if (!ok) {
        off += 4;
        continue;
      }

      // Expand run
      let count = 8;
      while (off + (count + 1) * step <= limit && count < 65536) {
        const v = dtype === 'float32' ? view.getFloat32(off + count * step, true) : view.getFloat64(off + count * step, true);
        if (!isPlausible(v)) break;
        count++;
      }

      if (count >= 150) {
        const yRaw = new Float64Array(count);
        for (let i = 0; i < count; i++) {
          yRaw[i] = dtype === 'float32' ? view.getFloat32(off + i * step, true) : view.getFloat64(off + i * step, true);
        }
        // Trim noisy trailing/leading header/footer artifacts (max 16 values) if needed
        const evalRes = scoreSpectroscopicArray(yRaw);
        if (evalRes.score > 0.42) {
          const inferred = inferXRangeNearOffset(bytes, off, fallbackStart, fallbackEnd);
          const xArr = makeLinspace(inferred.xStart, inferred.xEnd, count);
          const sorted = sortSpectrumAscending(xArr, yRaw);
          const yUnit = guessYUnit(sorted.y, metaHints.detectedYHint);

          let nameBoost = 0;
          const sl = streamName.toLowerCase();
          if (sl.includes('sample') || sl.includes('spectrum') || sl.includes('abs') || sl.includes('result')) nameBoost += 0.12;
          if (sl.includes('background') || sl.includes('bkg') || sl.includes('interferogram')) nameBoost -= 0.14;
          if (inferred.foundInHeader) nameBoost += 0.08;

          candidates.push({
            id: `y-${streamName}-${dtype}-${off}`,
            label: `${streamName} (${dtype}, ${count} точек)`,
            container: streamName,
            streamName,
            byteOffset: off,
            pointCount: count,
            dtype,
            endian: 'LE',
            xStart: sorted.x[0],
            xEnd: sorted.x[sorted.x.length - 1],
            yUnit,
            x: sorted.x,
            y: sorted.y,
            confidence: Math.max(0.1, Math.min(0.94, evalRes.score + nameBoost)),
            notes: inferred.foundInHeader
              ? `Массив ${dtype} @0x${off.toString(16)}, диапазон из заголовка`
              : `Массив ${dtype} @0x${off.toString(16)}, калибровка ${Math.round(sorted.x[sorted.x.length - 1])}–${Math.round(sorted.x[0])} см⁻¹ (проверьте в Инспекторе .a2r)`,
          });
        }
        off += count * step;
      } else {
        off += Math.max(4, count * step);
      }
    }
  }

  return candidates;
}

/**
 * Manual re-extraction helper used by the interactive .a2r Stream Inspector modal.
 */
export function extractCustomA2RCandidate(
  rawBuffer: ArrayBuffer,
  options: {
    containerType: A2RInspectionData['containerType'];
    streamName?: string;
    byteOffset: number;
    pointCount: number;
    dtype: 'float32' | 'float64' | 'int32';
    endian: 'LE' | 'BE';
    xStart: number;
    xEnd: number;
    yUnit: YUnit;
    reverseOrder?: boolean;
  }
): { x: Float64Array; y: Float64Array } | null {
  let bytes = new Uint8Array(rawBuffer);

  if (options.containerType === 'OLE2/CFB' && options.streamName) {
    try {
      const cfb = CFB.read(bytes, { type: 'array' });
      const entry = cfb.FileIndex.find((e) => e.name === options.streamName && e.type === 2);
      if (entry && entry.content) {
        bytes = new Uint8Array(entry.content as Uint8Array);
      }
    } catch {
      return null;
    }
  }

  const step = options.dtype === 'float64' ? 8 : 4;
  const safeOffset = Math.max(0, Math.min(options.byteOffset, Math.max(0, bytes.length - step)));
  const maxPoints = Math.floor((bytes.length - safeOffset) / step);
  const count = Math.max(2, Math.min(options.pointCount, maxPoints));
  if (count < 2) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const isLE = options.endian === 'LE';
  const yRaw = new Float64Array(count);

  for (let i = 0; i < count; i++) {
    const pos = safeOffset + i * step;
    if (options.dtype === 'float32') yRaw[i] = view.getFloat32(pos, isLE);
    else if (options.dtype === 'float64') yRaw[i] = view.getFloat64(pos, isLE);
    else yRaw[i] = view.getInt32(pos, isLE);
    if (!Number.isFinite(yRaw[i])) yRaw[i] = 0;
  }

  const start = options.reverseOrder ? options.xEnd : options.xStart;
  const end = options.reverseOrder ? options.xStart : options.xEnd;
  const xRaw = makeLinspace(start, end, count);
  return sortSpectrumAscending(xRaw, yRaw);
}

/**
 * Extract uint16-LE length-prefixed UTF-8 strings (MicroLab PC Pascal string format).
 */
function extractMicroLabPascalStrings(bytes: Uint8Array, start: number, end: number): { offset: number; str: string }[] {
  const results: { offset: number; str: string }[] = [];
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const safeEnd = Math.min(bytes.length, end);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  for (let i = Math.max(0, start); i < safeEnd - 3; i++) {
    const len = view.getUint16(i, true);
    if (len >= 3 && len <= 160 && i + 2 + len <= safeEnd) {
      const slice = bytes.subarray(i + 2, i + 2 + len);
      // Reject buffers with control bytes
      let hasControl = false;
      for (let k = 0; k < slice.length; k++) {
        if (slice[k] < 0x20) {
          hasControl = true;
          break;
        }
      }
      if (hasControl) continue;
      const str = decoder.decode(slice);
      if (!str.includes('\uFFFD') && /[A-Za-zА-Яа-яЁё0-9]{3}/.test(str)) {
        results.push({ offset: i, str });
        i += len + 1;
      }
    }
  }
  return results;
}

function oleDateToIso(oleDate: number): string | null {
  if (!Number.isFinite(oleDate) || oleDate < 30000 || oleDate > 70000) return null;
  const ms = (oleDate - 25569) * 86400 * 1000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

/**
 * Native Agilent MicroLab PC / A2 Technologies binary .a2r decoder.
 *
 * Verified binary record layout (arbitrary byte alignment due to variable-length UTF-8 metadata strings):
 *   [off - 16 .. off - 9] : uint64 LE = N (point count)
 *   [off - 8  .. off - 1] : uint64 LE = N (point count / capacity)
 *   [off .. off + N*8 - 1]: float64[N] LE (spectral intensities in descending wavenumber order)
 *   [end + 8  .. end + 15]: float64 LE = xFirst (high wavenumber, e.g. 3999.43 cm-1)
 *   [end + 16 .. end + 23]: float64 LE = xLast  (low wavenumber, e.g. 350.37 cm-1)
 *   [end + 24 .. end + 31]: float64 LE = minY   (exact array minimum)
 *   [end + 32 .. end + 39]: float64 LE = maxY   (exact array maximum)
 *   [end + 40 .. end + 43]: uint32 LE  = flagA
 *   [end + 44 .. end + 47]: uint32 LE  = flagB (0x80 = processed sample spectrum, 0x00 = single-beam)
 *   [end + 48 .. end + 55]: float64 LE = OLE Automation Date (TDateTime)
 *   [end + 56 .. end + 59]: uint32 LE  = xUnitCode (3 = cm-1)
 *   [end + 60 .. end + 63]: uint32 LE  = yUnitCode (4 = Single-Beam, 8 = %T, 2/5/6/7 = Abs)
 */
export function parseNativeMicroLabA2R(bytes: Uint8Array): {
  candidates: A2RCandidateStream[];
  streams: { name: string; size: number }[];
  metadata: Record<string, string>;
  sampleTitle?: string;
} {
  const candidates: A2RCandidateStream[] = [];
  const streams: { name: string; size: number }[] = [];
  const metadata: Record<string, string> = {};
  let sampleTitle: string | undefined;

  if (bytes.length < 128) return { candidates, streams, metadata };

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const foundBlocks: {
    dataOffset: number;
    n: number;
    xFirst: number;
    xLast: number;
    yMin: number;
    yMax: number;
    flagB: number;
    yUnitCode: number;
    oleDate: number;
    yRaw: Float64Array;
  }[] = [];

  // Scan every byte offset (NOT 4-byte aligned, because Pascal strings shift alignment arbitrarily!)
  let off = 16;
  const maxOff = bytes.length - 64;
  while (off <= maxOff) {
    const n1 = view.getUint32(off - 16, true);
    if (n1 >= 64 && n1 <= 150000) {
      const hi1 = view.getUint32(off - 12, true);
      if (hi1 === 0) {
        const n2 = view.getUint32(off - 8, true);
        const hi2 = view.getUint32(off - 4, true);
        const end = off + n1 * 8;
        if (n2 === n1 && hi2 === 0 && end + 64 <= bytes.length) {
          const xFirst = view.getFloat64(end + 8, true);
          const xLast = view.getFloat64(end + 16, true);
          const trailerMinY = view.getFloat64(end + 24, true);
          const trailerMaxY = view.getFloat64(end + 32, true);

          if (
            Number.isFinite(xFirst) &&
            Number.isFinite(xLast) &&
            Number.isFinite(trailerMinY) &&
            Number.isFinite(trailerMaxY) &&
            Math.abs(xFirst - xLast) >= 20 &&
            Math.min(xFirst, xLast) >= 5 &&
            Math.max(xFirst, xLast) <= 30000 &&
            trailerMaxY >= trailerMinY
          ) {
            // Self-verifying check: compute actual min/max of float64[n1] and compare with trailer
            const yRaw = new Float64Array(n1);
            let actualMin = Infinity;
            let actualMax = -Infinity;
            let allFinite = true;
            for (let i = 0; i < n1; i++) {
              const v = view.getFloat64(off + i * 8, true);
              if (!Number.isFinite(v)) {
                allFinite = false;
                break;
              }
              yRaw[i] = v;
              if (v < actualMin) actualMin = v;
              if (v > actualMax) actualMax = v;
            }

            if (allFinite) {
              const span = Math.max(1, Math.abs(actualMax - actualMin));
              const tol = span * 1e-3 + 1e-4;
              if (Math.abs(actualMin - trailerMinY) <= tol && Math.abs(actualMax - trailerMaxY) <= tol) {
                foundBlocks.push({
                  dataOffset: off,
                  n: n1,
                  xFirst,
                  xLast,
                  yMin: actualMin,
                  yMax: actualMax,
                  flagB: view.getUint32(end + 44, true),
                  yUnitCode: view.getUint32(end + 60, true),
                  oleDate: view.getFloat64(end + 48, true),
                  yRaw,
                });
                off = end + 64;
                continue;
              }
            }
          }
        }
      }
    }
    off++;
  }

  if (foundBlocks.length === 0) {
    return { candidates, streams, metadata };
  }

  // Extract header & footer MicroLab UTF-8 metadata cleanly
  const firstDataOff = foundBlocks[0].dataOffset;
  const lastBlock = foundBlocks[foundBlocks.length - 1];
  const lastEnd = lastBlock.dataOffset + lastBlock.n * 8;

  // Header fixed operator + sampleName at byte 26 when magic is 0x97 (MicroLab PC .a2r)
  if (bytes.length > 40 && view.getUint32(0, true) === 0x97) {
    const decoder = new TextDecoder('utf-8', { fatal: false });
    const opLen = view.getUint16(26, true);
    if (opLen > 0 && opLen < 120 && 28 + opLen + 2 < firstDataOff) {
      const opStr = decoder.decode(bytes.subarray(28, 28 + opLen)).trim();
      if (opStr) metadata['Оператор'] = opStr;
      const nameOff = 28 + opLen;
      const nameLen = view.getUint16(nameOff, true);
      if (nameLen > 0 && nameLen < 200 && nameOff + 2 + nameLen <= firstDataOff) {
        const sName = decoder.decode(bytes.subarray(nameOff + 2, nameOff + 2 + nameLen)).trim();
        if (sName) {
          sampleTitle = sName;
          metadata['Образец'] = sName;
        }
      }
    }
  }

  const headerStrings = extractMicroLabPascalStrings(bytes, 0, firstDataOff);
  const footerStrings = extractMicroLabPascalStrings(bytes, lastEnd + 64, bytes.length);

  for (let i = 0; i < headerStrings.length; i++) {
    const s = headerStrings[i].str;
    if (s.includes('MicroLab')) {
      const next = headerStrings[i + 1]?.str;
      metadata['ПО прибора'] = next && /^\d+\.\d+/.test(next) ? `${s} ${next}` : s;
    }
  }
  // Look for Agilent serial number (e.g. MY17522003) in header ASCII
  const headerAscii = new TextDecoder('latin1').decode(bytes.subarray(0, firstDataOff));
  const serialMatch = headerAscii.match(/\b([A-Z]{2}\d{8})\b/);
  if (serialMatch) {
    metadata['Серийный номер'] = serialMatch[1];
  }

  if (footerStrings.length > 0 && !metadata['Метод']) {
    const methodCand = footerStrings.find(
      (f) => !f.str.includes('MicroLab') && !/^\d+\.\d+/.test(f.str) && !f.str.endsWith('.docx') && f.str !== 'administrator'
    );
    if (methodCand) metadata['Метод'] = methodCand.str;
  }

  // Convert each verified MicroLab block into a candidate stream
  foundBlocks.forEach((blk, idx) => {
    const isSingleBeam = blk.yUnitCode === 4 || (blk.flagB === 0 && blk.yMax > 1000);
    let yUnit: YUnit;
    let roleLabel: string;

    if (isSingleBeam) {
      yUnit = 'arb';
      roleLabel = 'Однолучевой фон (Single Beam)';
    } else if (blk.yUnitCode === 8) {
      yUnit = '%T';
      roleLabel = 'Спектр образца (%T Пропускание)';
    } else {
      yUnit = guessYUnit(blk.yRaw);
      roleLabel = yUnit === '%T' ? 'Спектр образца (%T)' : yUnit === 'Abs' ? 'Спектр образца (Abs)' : 'Спектр образца';
    }

    const xRaw = makeLinspace(blk.xFirst, blk.xLast, blk.n);
    const sorted = sortSpectrumAscending(xRaw, blk.yRaw);
    const stepCm = Math.abs(blk.xFirst - blk.xLast) / Math.max(1, blk.n - 1);
    const dateStr = oleDateToIso(blk.oleDate);

    if (!isSingleBeam && dateStr) {
      metadata['Дата съемки'] = dateStr;
      metadata['Шаг по волновым числам'] = `${stepCm.toFixed(3)} см⁻¹`;
    }

    const streamLabel = `Block #${idx + 1}: ${roleLabel}`;
    streams.push({ name: streamLabel, size: blk.n * 8 });

    candidates.push({
      id: `microlab-blk-${idx}-${blk.dataOffset}`,
      label: `${roleLabel} (${blk.n} точек, ${Math.round(Math.max(blk.xFirst, blk.xLast))}–${Math.round(Math.min(blk.xFirst, blk.xLast))} см⁻¹)`,
      container: 'Agilent MicroLab .a2r',
      streamName: streamLabel,
      byteOffset: blk.dataOffset,
      pointCount: blk.n,
      dtype: 'float64',
      endian: 'LE',
      xStart: sorted.x[0],
      xEnd: sorted.x[sorted.x.length - 1],
      yUnit,
      x: sorted.x,
      y: sorted.y,
      confidence: isSingleBeam ? 0.62 : 1.0,
      notes: `Точное совпадение заголовка MicroLab (float64 @0x${blk.dataOffset.toString(16)}, Δν=${stepCm.toFixed(2)} см⁻¹${dateStr ? `, ${dateStr}` : ''})`,
    });
  });

  return { candidates, streams, metadata, sampleTitle };
}

export function hasNativeMicroLabSignature(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 128) return false;
  const view = new DataView(buffer);
  if (view.getUint32(0, true) === 0x97) return true;
  const head = new TextDecoder('latin1').decode(new Uint8Array(buffer, 0, Math.min(1024, buffer.byteLength)));
  return head.includes('MicroLab PC') || head.includes('MicroLab Lite');
}

/**
 * Master multi-engine Agilent / A2 Technologies .a2r parser.
 */
export async function parseA2RFile(fileName: string, buffer: ArrayBuffer): Promise<ParsedFileResult> {
  const bytes = new Uint8Array(buffer);
  const warnings: string[] = [];
  const streams: { name: string; size: number }[] = [];
  let candidates: A2RCandidateStream[] = [];
  let containerType: A2RInspectionData['containerType'] = 'Binary';

  // Engine 0 (Primary): Exact Native Agilent MicroLab PC / A2 Technologies binary .a2r format!
  const nativeMicroLab = parseNativeMicroLabA2R(bytes);
  if (nativeMicroLab.candidates.length > 0) {
    const sortedCands = [...nativeMicroLab.candidates].sort((a, b) => b.confidence - a.confidence);
    const best = sortedCands[0];
    const baseName = fileName.replace(/\.[^.]+$/, '');
    const extractedMetadata: Record<string, string> = {
      'Исходный файл': fileName,
      'Размер файла': `${(buffer.byteLength / 1024).toFixed(1)} КБ`,
      'Контейнер': 'Agilent MicroLab Binary (.a2r)',
      ...nativeMicroLab.metadata,
    };

    const inspection: A2RInspectionData = {
      fileName,
      fileSize: buffer.byteLength,
      rawBuffer: buffer,
      containerType: 'Binary',
      streams: nativeMicroLab.streams,
      candidates: sortedCands,
      selectedCandidateId: best.id,
      extractedMetadata,
    };

    return {
      spectra: [
        {
          name: nativeMicroLab.sampleTitle || baseName,
          fileName,
          sourceFormat: 'a2r',
          x: best.x,
          y: best.y,
          yUnit: best.yUnit,
          original: {
            x: best.x.slice(),
            y: best.y.slice(),
            yUnit: best.yUnit,
          },
          history: [],
          metadata: {
            ...extractedMetadata,
            'Поток .a2r': best.label,
            'Примечание парсера': best.notes,
          },
          peaks: [],
          integrals: [],
          rawA2R: inspection,
        },
      ],
      warnings: [],
      a2rInspection: inspection,
    };
  }

  // Global string metadata pass for other container revisions (OLE2/ZIP/SPC/Text)
  const globalStrings = extractBinaryStrings(bytes);
  const globalHints = parseMetadataFromStrings(globalStrings);
  const extractedMetadata: Record<string, string> = {
    'Исходный файл': fileName,
    'Размер файла': `${(buffer.byteLength / 1024).toFixed(1)} КБ`,
    ...globalHints.metadata,
  };

  // Engine 1: OLE2 / Microsoft Compound File Binary (standard Agilent Cary 630 / MicroLab .a2r)
  if (startsWithMagic(bytes, OLE2_MAGIC)) {
    containerType = 'OLE2/CFB';
    extractedMetadata['Контейнер'] = 'OLE2 / Compound File Binary (.a2r)';
    try {
      const cfb = CFB.read(bytes, { type: 'array' });
      for (const entry of cfb.FileIndex) {
        if (entry.type !== 2 || !entry.content || entry.size <= 0) continue;
        const content = new Uint8Array(entry.content as Uint8Array);
        streams.push({ name: entry.name, size: content.length });

        // Extract per-stream metadata
        const stStrings = extractBinaryStrings(content);
        const stHints = parseMetadataFromStrings(stStrings);
        Object.assign(extractedMetadata, stHints.metadata);

        const mergedHints = {
          detectedXStart: stHints.detectedXStart ?? globalHints.detectedXStart,
          detectedXEnd: stHints.detectedXEnd ?? globalHints.detectedXEnd,
          detectedYHint: stHints.detectedYHint ?? globalHints.detectedYHint,
        };

        // Check embedded SPC inside OLE2 stream
        const spcCand = findEmbeddedSPC(content, entry.name);
        if (spcCand) {
          spcCand.streamName = entry.name;
          candidates.push(spcCand);
        }

        // Check text/JCAMP inside OLE2 stream
        if (content.length > 64 && content.length < 2 * 1024 * 1024) {
          const headText = new TextDecoder('utf-8', { fatal: false }).decode(content.subarray(0, 256));
          if (headText.includes('##TITLE') || headText.includes('##XYDATA')) {
            const textRes = parseTextOrJcamp(entry.name, new TextDecoder().decode(content), 'dx');
            if (textRes.spectra.length > 0) {
              const s = textRes.spectra[0];
              candidates.push({
                id: `cfb-jcamp-${entry.name}`,
                label: `${entry.name} (JCAMP-DX внутри .a2r, ${s.x.length} точек)`,
                container: entry.name,
                streamName: entry.name,
                byteOffset: 0,
                pointCount: s.x.length,
                dtype: 'ascii',
                endian: 'LE',
                xStart: s.x[0],
                xEnd: s.x[s.x.length - 1],
                yUnit: s.yUnit,
                x: s.x,
                y: s.y,
                confidence: 0.99,
                notes: 'Встроенный JCAMP-DX поток',
              });
            }
          }
        }

        // Scan binary floats inside stream
        const floatCands = scanBinaryFloatRuns(content, entry.name, mergedHints);
        candidates.push(...floatCands);
      }
    } catch (err) {
      warnings.push(`Ошибка разбора OLE2-контейнера: ${err instanceof Error ? err.message : 'неизвестная ошибка'}`);
    }
  }
  // Engine 2: ZIP / OOXML container (.a2r newer revisions)
  else if (startsWithMagic(bytes, ZIP_MAGIC)) {
    containerType = 'ZIP';
    extractedMetadata['Контейнер'] = 'ZIP-архив (.a2r)';
    try {
      const zip = await JSZip.loadAsync(buffer);
      const fileEntries = Object.values(zip.files).filter((f) => !f.dir);
      for (const zf of fileEntries) {
        const content = await zf.async('uint8array');
        streams.push({ name: zf.name, size: content.length });

        const spcCand = findEmbeddedSPC(content, zf.name);
        if (spcCand) candidates.push(spcCand);

        if (/\.(xml|txt|csv|dx|jdx|dpt|xy)$/i.test(zf.name)) {
          const text = new TextDecoder('utf-8', { fatal: false }).decode(content);
          const parsedText = parseTextOrJcamp(zf.name, text, zf.name.endsWith('.dx') ? 'dx' : 'csv');
          for (const sp of parsedText.spectra) {
            candidates.push({
              id: `zip-txt-${zf.name}-${sp.name}`,
              label: `${zf.name} (${sp.x.length} точек)`,
              container: zf.name,
              streamName: zf.name,
              byteOffset: 0,
              pointCount: sp.x.length,
              dtype: 'ascii',
              endian: 'LE',
              xStart: sp.x[0],
              xEnd: sp.x[sp.x.length - 1],
              yUnit: sp.yUnit,
              x: sp.x,
              y: sp.y,
              confidence: 0.97,
              notes: 'Текстовый/JCAMP поток внутри ZIP-контейнера .a2r',
            });
          }
        } else {
          const floatCands = scanBinaryFloatRuns(content, zf.name, globalHints);
          candidates.push(...floatCands);
        }
      }
    } catch (err) {
      warnings.push(`Ошибка разбора ZIP-контейнера: ${err instanceof Error ? err.message : 'неизвестная ошибка'}`);
    }
  }
  // Engine 3: Direct Galactic SPC or Text/JCAMP or Raw Binary .a2r
  else {
    const directSpc = findEmbeddedSPC(bytes, 'Основной поток');
    if (directSpc) {
      containerType = 'SPC';
      extractedMetadata['Контейнер'] = 'Бинарный SPC-поток (.a2r)';
      streams.push({ name: 'Основной поток', size: bytes.length });
      candidates.push(directSpc);
    } else {
      // Check if readable ASCII / XML / JCAMP
      const previewStr = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 512));
      const printableRatio =
        previewStr.split('').filter((c) => {
          const code = c.charCodeAt(0);
          return code === 9 || code === 10 || code === 13 || (code >= 32 && code <= 126);
        }).length / Math.max(1, previewStr.length);

      if (printableRatio > 0.85) {
        containerType = 'XML/Text';
        extractedMetadata['Контейнер'] = 'Текстовый / XML (.a2r)';
        const fullText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
        const textRes = parseTextOrJcamp(fileName, fullText, 'a2r');
        for (const sp of textRes.spectra) {
          candidates.push({
            id: `text-a2r-${sp.name}`,
            label: `Текстовые данные (${sp.x.length} точек)`,
            container: 'Text',
            byteOffset: 0,
            pointCount: sp.x.length,
            dtype: 'ascii',
            endian: 'LE',
            xStart: sp.x[0],
            xEnd: sp.x[sp.x.length - 1],
            yUnit: sp.yUnit,
            x: sp.x,
            y: sp.y,
            confidence: 0.92,
            notes: 'Текстовый поток данных внутри .a2r',
          });
        }
      }

      if (candidates.length === 0) {
        containerType = 'Binary';
        extractedMetadata['Контейнер'] = 'Проприетарный бинарный поток (.a2r)';
        streams.push({ name: 'Raw Binary', size: bytes.length });
        const floatCands = scanBinaryFloatRuns(bytes, 'Raw Binary', globalHints);
        candidates.push(...floatCands);
      }
    }
  }

  // Deduplicate & sort candidates by confidence descending
  candidates.sort((a, b) => b.confidence - a.confidence);
  candidates = candidates.slice(0, 12);

  // Fallback candidate if binary structure was unrecognizable so Inspector can still open
  if (candidates.length === 0) {
    warnings.push(
      `Не удалось автоматически определить смещение спектра в «${fileName}». Откройте «Инспектор .a2r» для ручной настройки потока и калибровки.`
    );
    const fallbackPoints = Math.min(1798, Math.max(64, Math.floor(bytes.length / 4)));
    const fallbackX = makeLinspace(650, 4000, fallbackPoints);
    const fallbackY = new Float64Array(fallbackPoints);
    const view = new DataView(buffer);
    for (let i = 0; i < fallbackPoints; i++) {
      const v = view.getFloat32(i * 4, true);
      fallbackY[i] = Number.isFinite(v) && Math.abs(v) < 1e4 ? v : 0;
    }
    candidates.push({
      id: 'fallback-raw',
      label: `Сырой поток (требуется калибровка, ${fallbackPoints} точек)`,
      container: 'Raw Binary',
      byteOffset: 0,
      pointCount: fallbackPoints,
      dtype: 'float32',
      endian: 'LE',
      xStart: 650,
      xEnd: 4000,
      yUnit: 'Abs',
      x: fallbackX,
      y: fallbackY,
      confidence: 0.15,
      notes: 'Автодетекция не нашла однозначный спектр — настройте смещение и поток в Инспекторе .a2r',
    });
  }

  const best = candidates[0];
  const baseName = fileName.replace(/\.[^.]+$/, '');
  const inspection: A2RInspectionData = {
    fileName,
    fileSize: buffer.byteLength,
    rawBuffer: buffer,
    containerType,
    streams,
    candidates,
    selectedCandidateId: best.id,
    extractedMetadata,
  };

  const spectrumName = extractedMetadata['Образец'] ? `${baseName} (${extractedMetadata['Образец']})` : baseName;

  return {
    spectra: [
      {
        name: spectrumName,
        fileName,
        sourceFormat: 'a2r',
        x: best.x,
        y: best.y,
        yUnit: best.yUnit,
        original: {
          x: best.x.slice(),
          y: best.y.slice(),
          yUnit: best.yUnit,
        },
        history: [],
        metadata: {
          ...extractedMetadata,
          'Поток .a2r': best.label,
          'Примечание парсера': best.notes,
        },
        peaks: [],
        integrals: [],
        rawA2R: inspection,
      },
    ],
    warnings,
    a2rInspection: inspection,
  };
}

/**
 * Формирует компактный текстовый диагностический дамп файла .a2r для отладки новых ревизий прибора.
 */
export function buildA2RDiagnosticReport(inspection: A2RInspectionData): string {
  const bytes = new Uint8Array(inspection.rawBuffer);
  const headLen = Math.min(64, bytes.length);
  const hexHead = Array.from(bytes.subarray(0, headLen), (b) => b.toString(16).padStart(2, '0')).join(' ');

  const lines: string[] = [
    `Файл: ${inspection.fileName}`,
    `Размер: ${inspection.fileSize} байт`,
    `Контейнер: ${inspection.containerType}`,
    `Заголовок (первые ${headLen} байт): ${hexHead}`,
    '',
    `Потоки (${inspection.streams.length}):`,
    ...inspection.streams.map((s) => `  - ${s.name}: ${s.size} байт`),
    '',
    `Кандидаты (${inspection.candidates.length}):`,
    ...inspection.candidates.map(
      (c) =>
        `  - ${c.label} | ${c.dtype} ${c.endian} @0x${c.byteOffset.toString(16)} | ${Math.round(c.xEnd)}–${Math.round(c.xStart)} см⁻¹ | ${c.yUnit} | ${Math.round(c.confidence * 100)}%`
    ),
    '',
    'Метаданные:',
    ...Object.entries(inspection.extractedMetadata).map(([k, v]) => `  ${k}: ${v}`),
  ];

  return lines.join('\n');
}


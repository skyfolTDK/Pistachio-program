import type { ParsedFileResult, SourceFormat, YUnit } from '../types';
import { guessYUnit, sortSpectrumAscending } from './a2rParser';

/**
 * Decode JCAMP-DX ASDF / AFFN numeric tokens from a single XYDATA line.
 */
function decodeJcampLine(line: string): number[] {
  // Handle basic AFFN (plain numbers separated by spaces, commas, or +/- signs)
  // and SQZ/DIF/DUP decompression used in JCAMP-DX 4.24 / 5.0
  const cleaned = line.trim();
  if (!cleaned) return [];

  // Fast path: plain AFFN numbers without ASDF letters
  if (!/[A-Za-z@%]/.test(cleaned)) {
    const matches = cleaned.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g);
    return matches ? matches.map(Number).filter(Number.isFinite) : [];
  }

  // ASDF decoding table
  const SQZ_POS: Record<string, number> = { '@': 0, A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, I: 9 };
  const SQZ_NEG: Record<string, number> = { a: -1, b: -2, c: -3, d: -4, e: -5, f: -6, g: -7, h: -8, i: -9 };
  const DIF_POS: Record<string, number> = { '%': 0, J: 1, K: 2, L: 3, M: 4, N: 5, O: 6, P: 7, Q: 8, R: 9 };
  const DIF_NEG: Record<string, number> = { j: -1, k: -2, l: -3, m: -4, n: -5, o: -6, p: -7, q: -8, r: -9 };
  const DUP: Record<string, number> = { S: 1, T: 2, U: 3, V: 4, W: 5, X: 6, Y: 7, Z: 8, s: 9 };

  const tokens = cleaned.match(/[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[@A-Ia-i%J-Rj-rS-Zs]\d*/g);
  if (!tokens || tokens.length === 0) return [];

  const values: number[] = [];
  let lastY = 0;
  let lastDiff: number | null = null;

  for (let tIdx = 0; tIdx < tokens.length; tIdx++) {
    const tok = tokens[tIdx];
    const first = tok[0];
    const rest = tok.slice(1);

    if (tIdx === 0) {
      // First token on line is X value
      const xNum = parseFloat(tok);
      if (Number.isFinite(xNum)) values.push(xNum);
      continue;
    }

    if (first in SQZ_POS) {
      const num = parseFloat(`${SQZ_POS[first]}${rest}`);
      lastY = num;
      lastDiff = null;
      values.push(num);
    } else if (first in SQZ_NEG) {
      const num = -parseFloat(`${Math.abs(SQZ_NEG[first])}${rest}`);
      lastY = num;
      lastDiff = null;
      values.push(num);
    } else if (first in DIF_POS) {
      const diff = parseFloat(`${DIF_POS[first]}${rest}`);
      lastY += diff;
      lastDiff = diff;
      values.push(lastY);
    } else if (first in DIF_NEG) {
      const diff = -parseFloat(`${Math.abs(DIF_NEG[first])}${rest}`);
      lastY += diff;
      lastDiff = diff;
      values.push(lastY);
    } else if (first in DUP) {
      const rep = parseInt(`${DUP[first]}${rest}`, 10) - 1;
      for (let r = 0; r < rep; r++) {
        if (lastDiff !== null) {
          lastY += lastDiff;
          values.push(lastY);
        } else {
          values.push(lastY);
        }
      }
    } else {
      const num = parseFloat(tok);
      if (Number.isFinite(num)) {
        lastY = num;
        lastDiff = null;
        values.push(num);
      }
    }
  }
  return values;
}

export function parseJcampDX(fileName: string, text: string, sourceFormat: SourceFormat = 'dx'): ParsedFileResult {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const metadata: Record<string, string> = { 'Исходный файл': fileName };
  let title = fileName.replace(/\.[^.]+$/, '');
  let xFactor = 1;
  let yFactor = 1;
  let firstX: number | null = null;
  let lastX: number | null = null;
  let deltaX: number | null = null;
  let nPoints: number | null = null;
  let yUnitsRaw = '';

  const xs: number[] = [];
  const ys: number[] = [];
  let mode: 'none' | 'xydata' | 'xypoints' = 'none';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('$$')) continue;

    if (line.startsWith('##')) {
      mode = 'none';
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;
      const key = line.slice(2, eqIdx).trim().toUpperCase();
      const val = line.slice(eqIdx + 1).trim();

      if (key === 'TITLE' && val) {
        title = val;
        metadata['Название (JCAMP)'] = val;
      } else if (key === 'XFACTOR') {
        const n = parseFloat(val);
        if (Number.isFinite(n)) xFactor = n;
      } else if (key === 'YFACTOR') {
        const n = parseFloat(val);
        if (Number.isFinite(n)) yFactor = n;
      } else if (key === 'FIRSTX') {
        const n = parseFloat(val);
        if (Number.isFinite(n)) firstX = n;
      } else if (key === 'LASTX') {
        const n = parseFloat(val);
        if (Number.isFinite(n)) lastX = n;
      } else if (key === 'DELTAX') {
        const n = parseFloat(val);
        if (Number.isFinite(n)) deltaX = n;
      } else if (key === 'NPOINTS') {
        const n = parseInt(val, 10);
        if (Number.isFinite(n)) nPoints = n;
      } else if (key === 'YUNITS') {
        yUnitsRaw = val;
        metadata['Единицы Y'] = val;
      } else if (key === 'XUNITS') {
        metadata['Единицы X'] = val;
      } else if (key === 'RESOLUTION') {
        metadata['Разрешение'] = val;
      } else if (key === 'DATE' || key === 'LONGDATE') {
        metadata['Дата съемки'] = val;
      } else if (key === 'SPECTROMETER/DATA SYSTEM' || key === 'ORIGIN') {
        metadata['Прибор'] = val;
      } else if (key === 'XYDATA') {
        mode = 'xydata';
      } else if (key === 'XYPOINTS' || key === 'PEAK TABLE') {
        mode = 'xypoints';
      }
      continue;
    }

    if (mode === 'xydata') {
      const nums = decodeJcampLine(line);
      if (nums.length >= 2) {
        const lineX = nums[0] * xFactor;
        const stepX =
          deltaX ??
          (firstX !== null && lastX !== null && nPoints && nPoints > 1 ? (lastX - firstX) / (nPoints - 1) : 1);

        // Check for JCAMP DIF checkpoint overlap (first Y of line matches previous last Y)
        const startIdx = xs.length > 0 && Math.abs(lineX - xs[xs.length - 1]) < Math.abs(stepX) * 0.25 ? 2 : 1;
        for (let i = startIdx; i < nums.length; i++) {
          const offsetCount = i - 1;
          xs.push(lineX + offsetCount * stepX);
          ys.push(nums[i] * yFactor);
        }
      }
    } else if (mode === 'xypoints') {
      const pairs = line.split(/[;\t]+/);
      for (const p of pairs) {
        const parts = p
          .trim()
          .split(/[,\s]+/)
          .map(Number)
          .filter(Number.isFinite);
        for (let i = 0; i + 1 < parts.length; i += 2) {
          xs.push(parts[i] * xFactor);
          ys.push(parts[i + 1] * yFactor);
        }
      }
    }
  }

  if (xs.length < 2) {
    return { spectra: [], warnings: [`Файл JCAMP-DX «${fileName}» не содержит валидных спектральных точек.`] };
  }

  const sorted = sortSpectrumAscending(Float64Array.from(xs), Float64Array.from(ys));
  const yUnit = guessYUnit(sorted.y, yUnitsRaw);

  return {
    spectra: [
      {
        name: title,
        fileName,
        sourceFormat,
        x: sorted.x,
        y: sorted.y,
        yUnit,
        original: { x: sorted.x.slice(), y: sorted.y.slice(), yUnit },
        history: [],
        metadata,
        peaks: [],
        integrals: [],
      },
    ],
    warnings: [],
  };
}

/**
 * Parse delimited ASCII formats (.csv, .txt, .dpt, .xy, .tsv) with European decimal comma & multi-column support.
 */
export function parseDelimitedText(fileName: string, text: string, sourceFormat: SourceFormat = 'csv'): ParsedFileResult {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const metadata: Record<string, string> = { 'Исходный файл': fileName };
  const warnings: string[] = [];

  // Detect delimiter and decimal separator from data lines
  const nonEmpty = lines.map((l) => l.trim()).filter((l) => l.length > 0 && !l.startsWith('#'));
  if (nonEmpty.length < 2) {
    return { spectra: [], warnings: [`Файл «${fileName}» пуст или содержит недостаточно строк.`] };
  }

  // Sample middle lines to determine delimiter cleanly
  const sampleStart = Math.min(Math.floor(nonEmpty.length * 0.2), Math.max(0, nonEmpty.length - 10));
  const sampleLines = nonEmpty.slice(sampleStart, sampleStart + 15);

  const countChar = (ch: string) => sampleLines.reduce((acc, l) => acc + (l.split(ch).length - 1), 0);
  const semis = countChar(';');
  const tabs = countChar('\t');
  const commas = countChar(',');

  let delimiter: 'semicolon' | 'tab' | 'comma' | 'whitespace' = 'whitespace';
  let decimalComma = false;

  if (semis >= sampleLines.length) {
    delimiter = 'semicolon';
    decimalComma = commas > 0;
  } else if (tabs >= sampleLines.length) {
    delimiter = 'tab';
    decimalComma = commas > 0;
  } else if (commas >= sampleLines.length) {
    // Distinguish comma-separated decimals vs whitespace-separated with decimal commas
    const firstSample = sampleLines[0];
    if (/\d,\d+\s+\d,\d+/.test(firstSample)) {
      delimiter = 'whitespace';
      decimalComma = true;
    } else {
      delimiter = 'comma';
      decimalComma = false;
    }
  } else {
    delimiter = 'whitespace';
    decimalComma = false;
  }

  const splitLine = (l: string): string[] => {
    if (delimiter === 'semicolon') return l.split(';').map((s) => s.trim());
    if (delimiter === 'tab') return l.split('\t').map((s) => s.trim());
    if (delimiter === 'comma') return l.split(',').map((s) => s.trim());
    return l.split(/\s+/).map((s) => s.trim());
  };

  const toNum = (token: string): number => {
    const clean = token.replace(/^["']|["']$/g, '');
    const normalized = decimalComma ? clean.replace(',', '.') : clean;
    return Number(normalized);
  };

  let headerColumns: string[] = [];
  const rows: number[][] = [];
  let yHint = '';

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('#')) {
      const m = trimmed.slice(1).match(/^([^:=]+)[:=](.+)$/);
      if (m) metadata[m[1].trim()] = m[2].trim();
      continue;
    }

    const parts = splitLine(trimmed).filter((p) => p.length > 0);
    if (parts.length < 2) continue;
    const nums = parts.map(toNum);
    const validNums = nums.every((n) => Number.isFinite(n));

    if (validNums) {
      rows.push(nums);
    } else if (rows.length === 0) {
      // Likely column header or metadata row
      headerColumns = parts.map((p) => p.replace(/^["']|["']$/g, ''));
      const joined = trimmed.toLowerCase();
      if (joined.includes('transmittance') || joined.includes('%t')) yHint = 'Transmittance';
      else if (joined.includes('absorbance') || joined.includes('abs')) yHint = 'Absorbance';
    }
  }

  if (rows.length < 2) {
    return { spectra: [], warnings: [`Не удалось найти числовые колонки (X, Y) в файле «${fileName}».`] };
  }

  const colCount = Math.min(...rows.slice(0, 20).map((r) => r.length));
  const yColCount = Math.max(1, colCount - 1);
  const baseName = fileName.replace(/\.[^.]+$/, '');
  const spectra: ParsedFileResult['spectra'] = [];

  for (let c = 1; c <= yColCount; c++) {
    const xs = new Float64Array(rows.length);
    const ys = new Float64Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
      xs[i] = rows[i][0];
      ys[i] = rows[i][c];
    }
    const sorted = sortSpectrumAscending(xs, ys);
    const colLabel = headerColumns[c];
    const yUnit: YUnit = guessYUnit(sorted.y, colLabel || yHint);
    const name =
      yColCount === 1
        ? baseName
        : colLabel && !/^y\d*$/i.test(colLabel)
          ? `${baseName} — ${colLabel}`
          : `${baseName} [${c}]`;

    spectra.push({
      name,
      fileName,
      sourceFormat,
      x: sorted.x,
      y: sorted.y,
      yUnit,
      original: { x: sorted.x.slice(), y: sorted.y.slice(), yUnit },
      history: [],
      metadata: {
        ...metadata,
        'Формат': sourceFormat.toUpperCase(),
        'Колонка Y': colLabel || `Колонка ${c + 1}`,
      },
      peaks: [],
      integrals: [],
    });
  }

  return { spectra, warnings };
}

export function parseTextOrJcamp(fileName: string, text: string, fallbackFormat: SourceFormat = 'csv'): ParsedFileResult {
  if (/##TITLE\s*=|##JCAMP-DX\s*=|##XYDATA\s*=/i.test(text)) {
    return parseJcampDX(fileName, text, 'dx');
  }
  return parseDelimitedText(fileName, text, fallbackFormat);
}

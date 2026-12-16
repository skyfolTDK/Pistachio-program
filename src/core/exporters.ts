import JSZip from 'jszip';
import type { PlotMode, Spectrum, ViewBounds } from './types';
import { resampleToGrid } from './math/spectralMath';

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function spectrumToCSV(
  spectrum: Spectrum,
  options: { delimiter?: ',' | ';'; decimalComma?: boolean; descendingX?: boolean } = {}
): string {
  const sep = options.delimiter ?? ',';
  const decComma = options.decimalComma ?? false;
  const desc = options.descendingX ?? true;
  const fmt = (n: number, d: number) => {
    const s = n.toFixed(d);
    return decComma ? s.replace('.', ',') : s;
  };

  const lines: string[] = [`Wavenumber (cm-1)${sep}${spectrum.name.replace(/[,;]/g, ' ')} (${spectrum.yUnit})`];
  const n = spectrum.x.length;
  for (let i = 0; i < n; i++) {
    const idx = desc ? n - 1 - i : i;
    lines.push(`${fmt(spectrum.x[idx], 3)}${sep}${fmt(spectrum.y[idx], 6)}`);
  }
  return lines.join('\r\n');
}

export function spectraToCombinedCSV(
  spectra: Spectrum[],
  options: { delimiter?: ',' | ';'; decimalComma?: boolean; descendingX?: boolean } = {}
): string {
  if (spectra.length === 0) return '';
  if (spectra.length === 1) return spectrumToCSV(spectra[0], options);

  const sep = options.delimiter ?? ',';
  const decComma = options.decimalComma ?? false;
  const desc = options.descendingX ?? true;
  const fmt = (n: number, d: number) => {
    const s = n.toFixed(d);
    return decComma ? s.replace('.', ',') : s;
  };

  const ref = spectra[0];
  const gridX = ref.x;
  const resampled = spectra.map((s) => resampleToGrid(s.x, s.y, gridX));
  const header = ['Wavenumber (cm-1)', ...spectra.map((s) => `${s.name.replace(/[,;]/g, ' ')} (${s.yUnit})`)].join(sep);

  const lines: string[] = [header];
  const n = gridX.length;
  for (let i = 0; i < n; i++) {
    const idx = desc ? n - 1 - i : i;
    const cols = [fmt(gridX[idx], 3), ...resampled.map((arr) => fmt(arr[idx], 6))];
    lines.push(cols.join(sep));
  }
  return lines.join('\r\n');
}

export function spectrumToJcampDX(spectrum: Spectrum): string {
  const n = spectrum.x.length;
  const firstX = spectrum.x[n - 1]; // Standard IR descending 4000 -> 400
  const lastX = spectrum.x[0];
  const deltaX = n > 1 ? (lastX - firstX) / (n - 1) : -1;

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    if (spectrum.y[i] < minY) minY = spectrum.y[i];
    if (spectrum.y[i] > maxY) maxY = spectrum.y[i];
  }

  const yUnitsJcamp =
    spectrum.yUnit === '%T'
      ? 'TRANSMITTANCE'
      : spectrum.yUnit === 'T'
        ? 'TRANSMITTANCE'
        : spectrum.yUnit === 'Abs'
          ? 'ABSORBANCE'
          : 'ARBITRARY UNITS';

  const lines: string[] = [
    `##TITLE=${spectrum.name}`,
    `##JCAMP-DX=4.24`,
    `##DATA TYPE=INFRARED SPECTRUM`,
    `##ORIGIN=Pistachio-IR Web Workstation`,
    `##DATE=${new Date().toISOString().slice(0, 10)}`,
    `##XUNITS=1/CM`,
    `##YUNITS=${yUnitsJcamp}`,
    `##FIRSTX=${firstX.toFixed(4)}`,
    `##LASTX=${lastX.toFixed(4)}`,
    `##DELTAX=${deltaX.toFixed(6)}`,
    `##NPOINTS=${n}`,
    `##FIRSTY=${spectrum.y[n - 1].toFixed(6)}`,
    `##MINY=${minY.toFixed(6)}`,
    `##MAXY=${maxY.toFixed(6)}`,
    `##XFACTOR=1.0`,
    `##YFACTOR=1.0`,
    `##XYDATA=(X++(Y..Y))`,
  ];

  // Write 5 Y-values per line in descending wavenumber order
  const perLine = 5;
  for (let i = n - 1; i >= 0; i -= perLine) {
    const xVal = spectrum.x[i].toFixed(3);
    const chunk: string[] = [];
    for (let k = 0; k < perLine && i - k >= 0; k++) {
      chunk.push(spectrum.y[i - k].toFixed(6));
    }
    lines.push(`${xVal} ${chunk.join(' ')}`);
  }

  lines.push('##END=');
  return lines.join('\r\n');
}

export async function exportBatchToZip(
  spectra: Spectrum[],
  format: 'csv' | 'dx',
  csvOptions?: { delimiter?: ',' | ';'; decimalComma?: boolean }
): Promise<Blob> {
  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const s of spectra) {
    const cleanBase = s.name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'spectrum';
    let ext = format === 'csv' ? 'csv' : 'dx';
    let candidate = `${cleanBase}.${ext}`;
    let counter = 2;
    while (usedNames.has(candidate)) {
      candidate = `${cleanBase}_${counter}.${ext}`;
      counter++;
    }
    usedNames.add(candidate);

    const content = format === 'csv' ? spectrumToCSV(s, csvOptions) : spectrumToJcampDX(s);
    zip.file(candidate, content);
  }

  return zip.generateAsync({ type: 'blob' });
}

function niceTicks(min: number, max: number, count: number): number[] {
  const span = max - min;
  if (span <= 0 || !Number.isFinite(span)) return [min];
  const rawStep = span / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  let niceStep = mag;
  if (norm <= 1.5) niceStep = 1 * mag;
  else if (norm <= 3) niceStep = 2 * mag;
  else if (norm <= 7) niceStep = 5 * mag;
  else niceStep = 10 * mag;

  const start = Math.ceil(min / niceStep) * niceStep;
  const ticks: number[] = [];
  for (let v = start; v <= max + niceStep * 0.001; v += niceStep) {
    ticks.push(Number(v.toPrecision(10)));
  }
  return ticks;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generate a clean publication-grade vector SVG of the current IR view.
 */
export function generatePublicationSVG(params: {
  spectra: Spectrum[];
  bounds: ViewBounds;
  invertedX: boolean;
  plotMode: PlotMode;
  stackOffset: number;
  normalizeView: boolean;
  showGrid: boolean;
  showPeaks: boolean;
  showLegend: boolean;
  title?: string;
  width?: number;
  height?: number;
}): string {
  const W = params.width ?? 1200;
  const H = params.height ?? 680;
  const pad = { top: params.title ? 52 : 28, right: 36, bottom: 58, left: 76 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const { bounds, invertedX, plotMode, stackOffset, normalizeView } = params;
  const visible = params.spectra.filter((s) => s.visible);

  const mapX = (wn: number) => {
    const t = (wn - bounds.xMin) / (bounds.xMax - bounds.xMin || 1);
    return pad.left + (invertedX ? 1 - t : t) * plotW;
  };
  const mapY = (val: number) => {
    const t = (val - bounds.yMin) / (bounds.yMax - bounds.yMin || 1);
    return pad.top + (1 - t) * plotH;
  };

  const xTicks = niceTicks(bounds.xMin, bounds.xMax, 8);
  const yTicks = niceTicks(bounds.yMin, bounds.yMax, 6);
  const primaryUnit = visible[0]?.yUnit ?? 'Abs';
  const yAxisTitle =
    primaryUnit === '%T'
      ? 'Пропускание (%T)'
      : primaryUnit === 'T'
        ? 'Пропускание (T)'
        : primaryUnit === 'd1'
          ? '1-я производная (dY/dν)'
          : primaryUnit === 'd2'
            ? '2-я производная (d²Y/dν²)'
            : 'Поглощение (Abs)';

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="background:#FFFFFF;font-family:'IBM Plex Sans',Arial,sans-serif;">`,
    `<defs><clipPath id="plot-clip"><rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" /></clipPath></defs>`,
    `<rect x="0" y="0" width="${W}" height="${H}" fill="#FFFFFF" />`,
  ];

  if (params.title) {
    parts.push(
      `<text x="${pad.left}" y="30" font-size="16" font-weight="600" fill="#0F172A">${escapeXml(params.title)}</text>`
    );
  }

  // Gridlines
  if (params.showGrid) {
    for (const xt of xTicks) {
      const px = mapX(xt);
      parts.push(`<line x1="${px.toFixed(1)}" y1="${pad.top}" x2="${px.toFixed(1)}" y2="${pad.top + plotH}" stroke="#E2E8F0" stroke-width="1" />`);
    }
    for (const yt of yTicks) {
      const py = mapY(yt);
      parts.push(`<line x1="${pad.left}" y1="${py.toFixed(1)}" x2="${pad.left + plotW}" y2="${py.toFixed(1)}" stroke="#E2E8F0" stroke-width="1" />`);
    }
  }

  // Plot frame
  parts.push(`<rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="none" stroke="#334155" stroke-width="1.2" />`);

  // Curves inside clip path
  parts.push(`<g clip-path="url(#plot-clip)">`);
  visible.forEach((sp, idx) => {
    let minY = Infinity;
    let maxY = -Infinity;
    if (normalizeView) {
      for (let i = 0; i < sp.y.length; i++) {
        if (sp.y[i] < minY) minY = sp.y[i];
        if (sp.y[i] > maxY) maxY = sp.y[i];
      }
    }
    const spanY = maxY - minY || 1;
    const offset = plotMode === 'stack' ? idx * stackOffset : 0;

    const getVal = (yVal: number) => (normalizeView ? (yVal - minY) / spanY : yVal) + offset;

    // Decimate smoothly if huge number of points for compact SVG
    const step = Math.max(1, Math.floor(sp.x.length / 2200));
    const dParts: string[] = [];
    for (let i = 0; i < sp.x.length; i += step) {
      const px = mapX(sp.x[i]);
      const py = mapY(getVal(sp.y[i]));
      dParts.push(`${i === 0 ? 'M' : 'L'}${px.toFixed(2)},${py.toFixed(2)}`);
    }
    parts.push(`<path d="${dParts.join(' ')}" fill="none" stroke="${sp.color}" stroke-width="1.6" stroke-linejoin="round" />`);

    // Peak annotations
    if (params.showPeaks && sp.peaks.length > 0) {
      for (const pk of sp.peaks) {
        if (pk.wavenumber < bounds.xMin || pk.wavenumber > bounds.xMax) continue;
        const px = mapX(pk.wavenumber);
        const py = mapY(getVal(pk.intensity));
        const isT = sp.yUnit === '%T' || sp.yUnit === 'T';
        const labelY = isT ? py + 18 : py - 10;
        parts.push(
          `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${px.toFixed(1)}" y2="${(isT ? py + 7 : py - 5).toFixed(1)}" stroke="${sp.color}" stroke-width="1" />`,
          `<text x="${px.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-family="'IBM Plex Mono',monospace" font-size="10" fill="#1E293B">${Math.round(pk.wavenumber)}</text>`
        );
      }
    }
  });
  parts.push(`</g>`);

  // X ticks and label
  for (const xt of xTicks) {
    const px = mapX(xt);
    parts.push(
      `<line x1="${px.toFixed(1)}" y1="${pad.top + plotH}" x2="${px.toFixed(1)}" y2="${pad.top + plotH + 5}" stroke="#334155" stroke-width="1.2" />`,
      `<text x="${px.toFixed(1)}" y="${pad.top + plotH + 20}" text-anchor="middle" font-family="'IBM Plex Mono',monospace" font-size="11" fill="#334155">${Math.round(xt)}</text>`
    );
  }
  parts.push(
    `<text x="${(pad.left + plotW / 2).toFixed(1)}" y="${H - 14}" text-anchor="middle" font-size="12" font-weight="600" fill="#0F172A">Волновое число (см⁻¹)</text>`
  );

  // Y ticks and label
  for (const yt of yTicks) {
    const py = mapY(yt);
    parts.push(
      `<line x1="${pad.left - 5}" y1="${py.toFixed(1)}" x2="${pad.left}" y2="${py.toFixed(1)}" stroke="#334155" stroke-width="1.2" />`,
      `<text x="${pad.left - 10}" y="${(py + 4).toFixed(1)}" text-anchor="end" font-family="'IBM Plex Mono',monospace" font-size="11" fill="#334155">${Number(yt.toPrecision(3))}</text>`
    );
  }
  parts.push(
    `<text x="20" y="${(pad.top + plotH / 2).toFixed(1)}" transform="rotate(-90 20 ${(pad.top + plotH / 2).toFixed(1)})" text-anchor="middle" font-size="12" font-weight="600" fill="#0F172A">${escapeXml(yAxisTitle)}</text>`
  );

  // Legend
  if (params.showLegend && visible.length > 0) {
    const lx = pad.left + 14;
    let ly = pad.top + 16;
    const boxW = Math.min(340, Math.max(180, ...visible.map((s) => s.name.length * 7 + 36)));
    const boxH = visible.length * 20 + 14;
    parts.push(
      `<rect x="${lx - 8}" y="${ly - 12}" width="${boxW}" height="${boxH}" fill="#FFFFFF" fill-opacity="0.92" stroke="#CBD5E1" stroke-width="1" />`
    );
    for (const sp of visible) {
      parts.push(
        `<line x1="${lx}" y1="${ly}" x2="${lx + 18}" y2="${ly}" stroke="${sp.color}" stroke-width="2.2" />`,
        `<text x="${lx + 26}" y="${ly + 4}" font-size="11" fill="#0F172A">${escapeXml(sp.name)}</text>`
      );
      ly += 20;
    }
  }

  parts.push(`</svg>`);
  return parts.join('\n');
}

/**
 * Render publication-grade PNG (2x / 300-DPI-like crisp output) from SVG.
 */
export async function exportSVGAsPNG(svgString: string, width = 2400, height = 1360): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG export failed'));
      }, 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to rasterize SVG'));
    };
    img.src = url;
  });
}

import JSZip from 'jszip';
import { getLineDashPattern, type LineStyle, type PlotAnnotation, type PlotMode, type Spectrum, type ViewBounds } from './types';
import { resampleToGrid } from './math/spectralMath';
import { computeScaleBar, computeStackLayout } from './stackLayout';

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

function svgDashAttr(style: LineStyle | undefined, width: number): string {
  const dash = getLineDashPattern(style, width);
  return dash.length > 0 ? ` stroke-dasharray="${dash.join(',')}"` : '';
}

function appendRectAnnotationsSvg(
  parts: string[],
  annotations: PlotAnnotation[],
  mapX: (wn: number) => number,
  mapY: (val: number) => number
): void {
  for (const ann of annotations) {
    if (ann.type !== 'rect') continue;
    const rx1 = mapX(ann.x1);
    const ry1 = mapY(ann.y1);
    const rx2 = mapX(ann.x2);
    const ry2 = mapY(ann.y2);
    const rx = Math.min(rx1, rx2);
    const ry = Math.min(ry1, ry2);
    const rw = Math.abs(rx2 - rx1);
    const rh = Math.abs(ry2 - ry1);
    const fillAttr =
      ann.fillOpacity > 0
        ? `fill="${escapeXml(ann.color)}" fill-opacity="${ann.fillOpacity.toFixed(2)}"`
        : 'fill="none"';
    parts.push(
      `<rect x="${rx.toFixed(2)}" y="${ry.toFixed(2)}" width="${rw.toFixed(2)}" height="${rh.toFixed(2)}" ${fillAttr} stroke="${escapeXml(ann.color)}" stroke-width="${ann.lineWidth.toFixed(2)}"${svgDashAttr(ann.lineStyle, ann.lineWidth)} />`
    );
  }
}

function appendForegroundAnnotationsSvg(
  parts: string[],
  annotations: PlotAnnotation[],
  mapX: (wn: number) => number,
  mapY: (val: number) => number,
  fontFamily: string
): void {
  for (const ann of annotations) {
    if (ann.type === 'line') {
      const lx1 = mapX(ann.x1);
      const ly1 = mapY(ann.y1);
      const lx2 = mapX(ann.x2);
      const ly2 = mapY(ann.y2);
      parts.push(
        `<line x1="${lx1.toFixed(2)}" y1="${ly1.toFixed(2)}" x2="${lx2.toFixed(2)}" y2="${ly2.toFixed(2)}" stroke="${escapeXml(ann.color)}" stroke-width="${ann.lineWidth.toFixed(2)}" stroke-linecap="round"${svgDashAttr(ann.lineStyle, ann.lineWidth)} />`
      );
      if (ann.arrowEnd) {
        const dx = lx2 - lx1;
        const dy = ly2 - ly1;
        if (Math.hypot(dx, dy) > 4) {
          const angle = Math.atan2(dy, dx);
          const headLen = Math.max(8, ann.lineWidth * 4.5);
          const ax1 = lx2 - headLen * Math.cos(angle - Math.PI / 6.5);
          const ay1 = ly2 - headLen * Math.sin(angle - Math.PI / 6.5);
          const ax2 = lx2 - headLen * Math.cos(angle + Math.PI / 6.5);
          const ay2 = ly2 - headLen * Math.sin(angle + Math.PI / 6.5);
          parts.push(
            `<polygon points="${lx2.toFixed(2)},${ly2.toFixed(2)} ${ax1.toFixed(2)},${ay1.toFixed(2)} ${ax2.toFixed(2)},${ay2.toFixed(2)}" fill="${escapeXml(ann.color)}" />`
          );
        }
      }
    } else if (ann.type === 'text') {
      const content = ann.text.trim();
      if (!content) continue;
      const tx = mapX(ann.x);
      const ty = mapY(ann.y);
      if (ann.background) {
        const estW = Math.max(24, content.length * ann.fontSize * 0.62) + 8;
        const estH = ann.fontSize + 6;
        parts.push(
          `<rect x="${(tx - 4).toFixed(2)}" y="${(ty - estH / 2).toFixed(2)}" width="${estW.toFixed(2)}" height="${estH.toFixed(2)}" fill="#FFFFFF" fill-opacity="0.9" />`
        );
      }
      parts.push(
        `<text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" dominant-baseline="central" font-family="${fontFamily}" font-size="${ann.fontSize}" font-weight="${ann.bold ? 600 : 400}" fill="${escapeXml(ann.color)}">${escapeXml(content)}</text>`
      );
    }
  }
}

/**
 * Generate a clean publication-grade vector SVG of the current IR view.
 */
export function generatePublicationSVG(params: {
  spectra: Spectrum[];
  bounds: ViewBounds;
  invertedX: boolean;
  plotMode: PlotMode;
  stackAutoSpacing?: boolean;
  stackOffset: number;
  stackScaleBar?: number | 'auto';
  normalizeView: boolean;
  showGrid: boolean;
  showPeaks: boolean;
  showPeakAssignments?: boolean;
  showLegend: boolean;
  annotations?: PlotAnnotation[];
  title?: string;
  width?: number;
  height?: number;
  language?: 'ru' | 'en';
  publicationStyle?: boolean;
  lineWidth?: number;
  overrideLineWidth?: boolean;
  colorOverrides?: Record<string, string>;
}): string {
  const W = params.width ?? 1200;
  const H = params.height ?? 680;
  const isStack = params.plotMode === 'stack';
  const lang = params.language ?? (params.publicationStyle ? 'en' : 'ru');
  const isPub = params.publicationStyle ?? false;
  const curveWidth = Math.max(0.5, Math.min(5, params.lineWidth ?? (isPub ? 1.8 : 1.65)));
  const getCurveWidth = (sp: Spectrum) =>
    params.overrideLineWidth
      ? curveWidth
      : Math.max(0.5, Math.min(5, sp.lineWidth ?? curveWidth));
  const annotations = params.annotations ?? [];
  const frameColor = isPub ? '#000000' : '#334155';
  const textColor = isPub ? '#000000' : '#0F172A';
  const tickColor = isPub ? '#000000' : '#334155';
  const frameStrokeW = isPub ? 1.6 : 1.25;
  const fontFamily = isPub
    ? "Arial, Helvetica, 'Liberation Sans', sans-serif"
    : "'IBM Plex Sans', Arial, sans-serif";
  const monoFont = isPub
    ? "Arial, Helvetica, 'Liberation Sans', sans-serif"
    : "'IBM Plex Mono', monospace";

  const pad = {
    top: params.title ? (isPub ? 56 : 52) : isPub ? 26 : 28,
    right: isPub ? 32 : 36,
    bottom: isPub ? 66 : 58,
    left: isStack ? (isPub ? 54 : 48) : isPub ? 86 : 76,
  };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const { bounds, invertedX, plotMode, stackOffset, normalizeView } = params;
  const stackAutoSpacing = params.stackAutoSpacing ?? true;
  const stackScaleBar = params.stackScaleBar ?? 'auto';
  const visible = params.spectra.filter((s) => s.visible);
  const getColor = (sp: Spectrum) => params.colorOverrides?.[sp.id] ?? sp.color;

  const mapX = (wn: number) => {
    const t = (wn - bounds.xMin) / (bounds.xMax - bounds.xMin || 1);
    return pad.left + (invertedX ? 1 - t : t) * plotW;
  };
  const mapY = (val: number) => {
    const t = (val - bounds.yMin) / (bounds.yMax - bounds.yMin || 1);
    return pad.top + (1 - t) * plotH;
  };

  const xTicks = niceTicks(bounds.xMin, bounds.xMax, 8);
  const primaryUnit = visible[0]?.yUnit ?? 'Abs';

  const xAxisTitle = lang === 'en' ? 'Wavenumber (cm⁻¹)' : 'Волновое число (см⁻¹)';
  const yAxisTitle =
    lang === 'en'
      ? normalizeView
        ? 'Normalized Intensity (a.u.)'
        : primaryUnit === '%T'
          ? 'Transmittance (%T)'
          : primaryUnit === 'T'
            ? 'Transmittance (T)'
            : primaryUnit === 'd1'
              ? '1st Derivative (dY/dν)'
              : primaryUnit === 'd2'
                ? '2nd Derivative (d²Y/dν²)'
                : isPub
                  ? 'Absorbance (a.u.)'
                  : 'Absorbance (Abs)'
      : normalizeView
        ? isStack
          ? 'Норм. интенсивность'
          : 'Норм. интенсивность (0–1)'
        : primaryUnit === '%T'
          ? 'Пропускание (%T)'
          : primaryUnit === 'T'
            ? 'Пропускание (T)'
            : primaryUnit === 'd1'
              ? '1-я производная (dY/dν)'
              : primaryUnit === 'd2'
                ? '2-я производная (d²Y/dν²)'
                : 'Поглощение (Abs)';

  const axisFontSize = isPub ? 15 : 12;
  const tickFontSize = isPub ? 12.5 : 11;
  const labelFontSize = isPub ? 13 : 12;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="background:#FFFFFF;font-family:${fontFamily};">`,
    `<rect x="0" y="0" width="${W}" height="${H}" fill="#FFFFFF" />`,
  ];

  if (params.title) {
    parts.push(
      `<text x="${(pad.left + plotW / 2).toFixed(1)}" y="${isPub ? 34 : 30}" text-anchor="middle" font-size="${isPub ? 17 : 16}" font-weight="600" fill="${textColor}">${escapeXml(params.title)}</text>`
    );
  }

  if (plotMode === 'stack' && visible.length > 0) {
    const layout = computeStackLayout(
      visible,
      normalizeView,
      stackAutoSpacing,
      stackOffset,
      invertedX,
      bounds.xMin,
      bounds.xMax
    );

    parts.push(
      `<defs><clipPath id="stack-plot-clip"><rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" /></clipPath></defs>`
    );

    // Только вертикальные линии сетки по волновым числам (без горизонтальной сетки)
    if (params.showGrid) {
      for (const xt of xTicks) {
        const px = mapX(xt);
        parts.push(
          `<line x1="${px.toFixed(1)}" y1="${pad.top}" x2="${px.toFixed(1)}" y2="${pad.top + plotH}" stroke="#E2E8F0" stroke-width="1" />`
        );
      }
    }

    parts.push(`<g clip-path="url(#stack-plot-clip)">`);

    // Выделенные прямоугольные зоны под кривыми
    appendRectAnnotationsSvg(parts, annotations, mapX, mapY);

    // Кривые и пики в одном общем масштабе Y
    for (const item of layout.ordered) {
      const { spectrum: sp, transform: tr } = item;
      const strokeColor = getColor(sp);
      const sw = getCurveWidth(sp);
      const getVal = (yVal: number) =>
        (normalizeView ? (yVal - tr.rawMin) / tr.rawSpan : yVal) + tr.yOffset;

      const step = Math.max(1, Math.floor(sp.x.length / 2200));
      const dParts: string[] = [];
      for (let i = 0; i < sp.x.length; i += step) {
        const px = mapX(sp.x[i]);
        const py = mapY(getVal(sp.y[i]));
        dParts.push(`${i === 0 ? 'M' : 'L'}${px.toFixed(2)},${py.toFixed(2)}`);
      }
      parts.push(
        `<path d="${dParts.join(' ')}" fill="none" stroke="${strokeColor}" stroke-width="${sw.toFixed(2)}" stroke-linejoin="round" stroke-linecap="round"${svgDashAttr(sp.lineStyle, sw)} />`
      );

      if (params.showPeaks && sp.peaks.length > 0) {
        for (const pk of sp.peaks) {
          if (pk.wavenumber < bounds.xMin || pk.wavenumber > bounds.xMax) continue;
          const px = mapX(pk.wavenumber);
          const py = mapY(getVal(pk.intensity));
          const isT = sp.yUnit === '%T' || sp.yUnit === 'T';
          const shortTag = params.showPeakAssignments ? (pk.shortAssignment || '').trim() : '';
          const labelY = isT
            ? Math.min(pad.top + plotH - (shortTag ? 18 : 8), py + 17)
            : Math.max(pad.top + (shortTag ? 25 : 16), py - 10);
          parts.push(
            `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${px.toFixed(1)}" y2="${(isT ? py + 6 : py - 5).toFixed(1)}" stroke="${strokeColor}" stroke-width="1" />`,
            `<text x="${px.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-family="${monoFont}" font-size="${isPub ? 10.5 : 10}" fill="${textColor}">${Math.round(pk.wavenumber)}</text>`
          );
          if (shortTag) {
            const tagY = isT ? labelY + 12 : labelY - 11;
            parts.push(
              `<text x="${px.toFixed(1)}" y="${tagY.toFixed(1)}" text-anchor="middle" font-family="${fontFamily}" font-size="${isPub ? 10 : 9.5}" font-weight="600" fill="${strokeColor}">${escapeXml(shortTag)}</text>`
            );
          }
        }
      }
    }

    // Калиброванный вертикальный масштабный отрезок слева внутри поля графика
    const scaleBar = computeScaleBar({
      ySpan: bounds.yMax - bounds.yMin,
      plotH,
      unit: layout.primaryUnit,
      normalizeView,
      preference: stackScaleBar,
      lang,
    });
    const barX = pad.left + 24;
    const barTop = pad.top + 20;
    const barBottom = barTop + scaleBar.barPx;
    const barMidY = (barTop + barBottom) / 2;
    const approxLabelW = scaleBar.label.length * (isPub ? 8.2 : 7.5) + 18;
    const boxRight = barX + 12 + approxLabelW;

    parts.push(
      `<rect x="${(barX - 9).toFixed(1)}" y="${(barTop - 7).toFixed(1)}" width="${(boxRight - (barX - 9)).toFixed(1)}" height="${(scaleBar.barPx + 14).toFixed(1)}" fill="#FFFFFF" fill-opacity="0.92" />`,
      `<line x1="${barX.toFixed(1)}" y1="${barTop.toFixed(1)}" x2="${barX.toFixed(1)}" y2="${barBottom.toFixed(1)}" stroke="${frameColor}" stroke-width="${isPub ? 2 : 1.8}" />`,
      `<line x1="${(barX - 5.5).toFixed(1)}" y1="${barTop.toFixed(1)}" x2="${(barX + 5.5).toFixed(1)}" y2="${barTop.toFixed(1)}" stroke="${frameColor}" stroke-width="${isPub ? 1.8 : 1.6}" />`,
      `<line x1="${(barX - 5.5).toFixed(1)}" y1="${barBottom.toFixed(1)}" x2="${(barX + 5.5).toFixed(1)}" y2="${barBottom.toFixed(1)}" stroke="${frameColor}" stroke-width="${isPub ? 1.8 : 1.6}" />`,
      `<text x="${(barX + 12).toFixed(1)}" y="${(barMidY + 4.5).toFixed(1)}" font-family="${monoFont}" font-size="${isPub ? 13 : 12}" font-weight="600" fill="${textColor}">${escapeXml(scaleBar.label)}</text>`
    );

    // Подписи у каждой кривой
    if (params.showLegend) {
      let prevLabelBottom = pad.top + 8;
      for (const item of layout.ordered) {
        const { spectrum: sp, transform: tr } = item;
        const strokeColor = getColor(sp);
        let labelCenterY = mapY(tr.leftAnchorY) - 13;
        labelCenterY = Math.max(pad.top + 15, Math.min(pad.top + plotH - 13, labelCenterY));
        if (labelCenterY - 10 < prevLabelBottom) {
          labelCenterY = Math.min(pad.top + plotH - 13, prevLabelBottom + 12);
        }
        prevLabelBottom = labelCenterY + 10;

        const overlapsScaleBar = labelCenterY + 11 >= barTop - 8 && labelCenterY - 11 <= barBottom + 10;
        const lx = overlapsScaleBar ? boxRight + 12 : pad.left + 16;
        const approxNameW = Math.min(360, sp.name.length * (isPub ? 7.6 : 7) + 32);

        const swatchW = Math.max(2, getCurveWidth(sp));
        parts.push(
          `<rect x="${(lx - 4).toFixed(1)}" y="${(labelCenterY - 10).toFixed(1)}" width="${approxNameW.toFixed(1)}" height="20" fill="#FFFFFF" fill-opacity="0.9" />`,
          `<line x1="${lx.toFixed(1)}" y1="${labelCenterY.toFixed(1)}" x2="${(lx + 18).toFixed(1)}" y2="${labelCenterY.toFixed(1)}" stroke="${strokeColor}" stroke-width="${swatchW.toFixed(2)}"${svgDashAttr(sp.lineStyle, swatchW)} />`,
          `<text x="${(lx + 24).toFixed(1)}" y="${(labelCenterY + 4.5).toFixed(1)}" font-size="${labelFontSize}" font-weight="600" fill="${textColor}">${escapeXml(sp.name)}</text>`
        );
      }
    }

    // Пользовательские линии, стрелки и текстовые подписи поверх кривых
    appendForegroundAnnotationsSvg(parts, annotations, mapX, mapY, fontFamily);

    parts.push(`</g>`);

    // Замкнутая внешняя прямоугольная рамка поверх кривых (чистые углы для публикации)
    parts.push(
      `<rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="none" stroke="${frameColor}" stroke-width="${frameStrokeW}" />`
    );

    // Единая нижняя ось X (+ верхние риски внутрь в стиле публикаций)
    const bottomY = pad.top + plotH;
    for (const xt of xTicks) {
      const px = mapX(xt);
      if (px < pad.left - 0.5 || px > pad.left + plotW + 0.5) continue;
      if (isPub) {
        parts.push(
          `<line x1="${px.toFixed(1)}" y1="${bottomY.toFixed(1)}" x2="${px.toFixed(1)}" y2="${(bottomY - 6).toFixed(1)}" stroke="${frameColor}" stroke-width="1.3" />`,
          `<line x1="${px.toFixed(1)}" y1="${pad.top.toFixed(1)}" x2="${px.toFixed(1)}" y2="${(pad.top + 6).toFixed(1)}" stroke="${frameColor}" stroke-width="1.2" />`,
          `<text x="${px.toFixed(1)}" y="${(bottomY + 21).toFixed(1)}" text-anchor="middle" font-family="${monoFont}" font-size="${tickFontSize}" fill="${tickColor}">${Math.round(xt)}</text>`
        );
      } else {
        parts.push(
          `<line x1="${px.toFixed(1)}" y1="${bottomY.toFixed(1)}" x2="${px.toFixed(1)}" y2="${(bottomY + 5).toFixed(1)}" stroke="${frameColor}" stroke-width="1.2" />`,
          `<text x="${px.toFixed(1)}" y="${(bottomY + 20).toFixed(1)}" text-anchor="middle" font-family="${monoFont}" font-size="${tickFontSize}" fill="${tickColor}">${Math.round(xt)}</text>`
        );
      }
    }
    parts.push(
      `<text x="${(pad.left + plotW / 2).toFixed(1)}" y="${H - 16}" text-anchor="middle" font-size="${axisFontSize}" font-weight="600" fill="${textColor}">${escapeXml(xAxisTitle)}</text>`,
      `<text x="${isPub ? 24 : 20}" y="${(pad.top + plotH / 2).toFixed(1)}" transform="rotate(-90 ${isPub ? 24 : 20} ${(pad.top + plotH / 2).toFixed(1)})" text-anchor="middle" font-size="${axisFontSize}" font-weight="600" fill="${textColor}">${escapeXml(yAxisTitle)}</text>`,
      `</svg>`
    );
    return parts.join('\n');
  }

  const yTicks = niceTicks(bounds.yMin, bounds.yMax, 6);
  parts.push(
    `<defs><clipPath id="plot-clip"><rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" /></clipPath></defs>`
  );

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

  // Curves inside clip path
  parts.push(`<g clip-path="url(#plot-clip)">`);
  appendRectAnnotationsSvg(parts, annotations, mapX, mapY);

  visible.forEach((sp) => {
    const strokeColor = getColor(sp);
    const sw = getCurveWidth(sp);
    let minY = Infinity;
    let maxY = -Infinity;
    if (normalizeView) {
      for (let i = 0; i < sp.y.length; i++) {
        if (sp.y[i] < minY) minY = sp.y[i];
        if (sp.y[i] > maxY) maxY = sp.y[i];
      }
    }
    const spanY = maxY - minY || 1;
    const getVal = (yVal: number) => (normalizeView ? (yVal - minY) / spanY : yVal);

    const step = Math.max(1, Math.floor(sp.x.length / 2200));
    const dParts: string[] = [];
    for (let i = 0; i < sp.x.length; i += step) {
      const px = mapX(sp.x[i]);
      const py = mapY(getVal(sp.y[i]));
      dParts.push(`${i === 0 ? 'M' : 'L'}${px.toFixed(2)},${py.toFixed(2)}`);
    }
    parts.push(
      `<path d="${dParts.join(' ')}" fill="none" stroke="${strokeColor}" stroke-width="${sw.toFixed(2)}" stroke-linejoin="round" stroke-linecap="round"${svgDashAttr(sp.lineStyle, sw)} />`
    );

    // Peak annotations
    if (params.showPeaks && sp.peaks.length > 0) {
      for (const pk of sp.peaks) {
        if (pk.wavenumber < bounds.xMin || pk.wavenumber > bounds.xMax) continue;
        const px = mapX(pk.wavenumber);
        const py = mapY(getVal(pk.intensity));
        const isT = sp.yUnit === '%T' || sp.yUnit === 'T';
        const shortTag = params.showPeakAssignments ? (pk.shortAssignment || '').trim() : '';
        const labelY = isT ? py + 18 : py - 10;
        parts.push(
          `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${px.toFixed(1)}" y2="${(isT ? py + 7 : py - 5).toFixed(1)}" stroke="${strokeColor}" stroke-width="1" />`,
          `<text x="${px.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-family="${monoFont}" font-size="${isPub ? 10.5 : 10}" fill="${textColor}">${Math.round(pk.wavenumber)}</text>`
        );
        if (shortTag) {
          const tagY = isT ? labelY + 12 : labelY - 11;
          parts.push(
            `<text x="${px.toFixed(1)}" y="${tagY.toFixed(1)}" text-anchor="middle" font-family="${fontFamily}" font-size="${isPub ? 10 : 9.5}" font-weight="600" fill="${strokeColor}">${escapeXml(shortTag)}</text>`
          );
        }
      }
    }
  });

  appendForegroundAnnotationsSvg(parts, annotations, mapX, mapY, fontFamily);
  parts.push(`</g>`);

  // Замкнутая внешняя прямоугольная рамка
  parts.push(
    `<rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="none" stroke="${frameColor}" stroke-width="${frameStrokeW}" />`
  );

  // X ticks and label
  for (const xt of xTicks) {
    const px = mapX(xt);
    if (px < pad.left - 0.5 || px > pad.left + plotW + 0.5) continue;
    if (isPub) {
      parts.push(
        `<line x1="${px.toFixed(1)}" y1="${pad.top + plotH}" x2="${px.toFixed(1)}" y2="${pad.top + plotH - 6}" stroke="${frameColor}" stroke-width="1.3" />`,
        `<line x1="${px.toFixed(1)}" y1="${pad.top}" x2="${px.toFixed(1)}" y2="${pad.top + 6}" stroke="${frameColor}" stroke-width="1.2" />`,
        `<text x="${px.toFixed(1)}" y="${pad.top + plotH + 21}" text-anchor="middle" font-family="${monoFont}" font-size="${tickFontSize}" fill="${tickColor}">${Math.round(xt)}</text>`
      );
    } else {
      parts.push(
        `<line x1="${px.toFixed(1)}" y1="${pad.top + plotH}" x2="${px.toFixed(1)}" y2="${pad.top + plotH + 5}" stroke="${frameColor}" stroke-width="1.2" />`,
        `<text x="${px.toFixed(1)}" y="${pad.top + plotH + 20}" text-anchor="middle" font-family="${monoFont}" font-size="${tickFontSize}" fill="${tickColor}">${Math.round(xt)}</text>`
      );
    }
  }
  parts.push(
    `<text x="${(pad.left + plotW / 2).toFixed(1)}" y="${H - 16}" text-anchor="middle" font-size="${axisFontSize}" font-weight="600" fill="${textColor}">${escapeXml(xAxisTitle)}</text>`
  );

  // Y ticks and label
  for (const yt of yTicks) {
    const py = mapY(yt);
    if (py < pad.top - 0.5 || py > pad.top + plotH + 0.5) continue;
    const labelStr = Math.abs(yt) < 1e-6 ? '0' : Number(yt.toPrecision(3)).toString();
    if (isPub) {
      parts.push(
        `<line x1="${pad.left}" y1="${py.toFixed(1)}" x2="${pad.left + 6}" y2="${py.toFixed(1)}" stroke="${frameColor}" stroke-width="1.3" />`,
        `<line x1="${pad.left + plotW}" y1="${py.toFixed(1)}" x2="${pad.left + plotW - 6}" y2="${py.toFixed(1)}" stroke="${frameColor}" stroke-width="1.2" />`,
        `<text x="${pad.left - 10}" y="${(py + 4.5).toFixed(1)}" text-anchor="end" font-family="${monoFont}" font-size="${tickFontSize}" fill="${tickColor}">${labelStr}</text>`
      );
    } else {
      parts.push(
        `<line x1="${pad.left - 5}" y1="${py.toFixed(1)}" x2="${pad.left}" y2="${py.toFixed(1)}" stroke="${frameColor}" stroke-width="1.2" />`,
        `<text x="${pad.left - 10}" y="${(py + 4).toFixed(1)}" text-anchor="end" font-family="${monoFont}" font-size="${tickFontSize}" fill="${tickColor}">${labelStr}</text>`
      );
    }
  }
  parts.push(
    `<text x="${isPub ? 24 : 20}" y="${(pad.top + plotH / 2).toFixed(1)}" transform="rotate(-90 ${isPub ? 24 : 20} ${(pad.top + plotH / 2).toFixed(1)})" text-anchor="middle" font-size="${axisFontSize}" font-weight="600" fill="${textColor}">${escapeXml(yAxisTitle)}</text>`
  );

  // Legend
  if (params.showLegend && visible.length > 0) {
    const lx = pad.left + 16;
    let ly = pad.top + 20;
    const rowStep = isPub ? 22 : 20;
    const boxW = Math.min(360, Math.max(180, ...visible.map((s) => s.name.length * (isPub ? 7.6 : 7) + 42)));
    const boxH = visible.length * rowStep + 14;
    parts.push(
      `<rect x="${lx - 8}" y="${ly - 13}" width="${boxW}" height="${boxH}" fill="#FFFFFF" fill-opacity="0.92" stroke="${isPub ? '#000000' : '#CBD5E1'}" stroke-width="${isPub ? 1 : 1}" />`
    );
    for (const sp of visible) {
      const strokeColor = getColor(sp);
      const swatchW = Math.max(1.8, getCurveWidth(sp));
      parts.push(
        `<line x1="${lx}" y1="${ly}" x2="${lx + 24}" y2="${ly}" stroke="${strokeColor}" stroke-width="${swatchW.toFixed(2)}"${svgDashAttr(sp.lineStyle, swatchW)} />`,
        `<text x="${lx + 32}" y="${ly + 4}" font-size="${labelFontSize}" fill="${textColor}">${escapeXml(sp.name)}</text>`
      );
      ly += rowStep;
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

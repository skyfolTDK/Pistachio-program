import type { Spectrum, YUnit } from './types';

export interface StackCurveTransform {
  spectrumId: string;
  /** Сдвиг по оси Y, добавляемый к отображаемым значениям (в единицах данных или [0..1] при норм. виде) */
  yOffset: number;
  rawMin: number;
  rawMax: number;
  rawSpan: number;
  /** Отображаемый минимум/максимум после применения yOffset */
  shiftedMin: number;
  shiftedMax: number;
  /** Опорный уровень кривой у левого края области (для аккуратной подписи кривой) */
  leftAnchorY: number;
}

export interface StackLayoutResult {
  transforms: Map<string, StackCurveTransform>;
  ordered: { spectrum: Spectrum; transform: StackCurveTransform }[];
  yMin: number;
  yMax: number;
  /** Рекомендованный шаг сдвига в единицах данных (для отображения и старта ручного режима) */
  autoAverageStep: number;
  primaryUnit: YUnit;
  hasMixedUnits: boolean;
}

export interface ScaleBarSpec {
  value: number;
  label: string;
  unitShort: string;
  barPx: number;
  clamped: boolean;
}

/** Округлить шаг до аккуратного спектроскопического значения вида 1 / 2 / 5 × 10ⁿ */
export function roundToNiceStep(target: number): number {
  if (!Number.isFinite(target) || target <= 0) return 1;
  const exp = Math.floor(Math.log10(target));
  const mag = Math.pow(10, exp);
  const norm = target / mag;
  let nice = 1;
  if (norm < 1.4) nice = 1;
  else if (norm < 3.2) nice = 2;
  else if (norm < 7.2) nice = 5;
  else nice = 10;
  return Number((nice * mag).toPrecision(6));
}

export function formatUnitShort(unit: YUnit, normalizeView: boolean, lang: 'ru' | 'en' = 'ru'): string {
  if (normalizeView) return lang === 'en' ? 'a.u.' : 'отн. ед.';
  if (unit === '%T') return '%T';
  if (unit === 'T') return 'T';
  if (unit === 'Abs') return 'A';
  if (unit === 'd1') return 'd1';
  if (unit === 'd2') return 'd2';
  return unit;
}

export function formatScaleValue(val: number): string {
  if (!Number.isFinite(val)) return '0';
  if (Math.abs(val) >= 100) return Math.round(val).toString();
  if (Math.abs(val) >= 1) return Number(val.toPrecision(3)).toString();
  if (Math.abs(val) >= 0.001) return Number(val.toPrecision(2)).toString();
  return val.toExponential(1);
}

export function getScaleBarPresets(unit: YUnit, normalizeView: boolean): number[] {
  if (normalizeView) return [0.1, 0.2, 0.5];
  if (unit === '%T') return [2, 5, 10, 20, 50];
  if (unit === 'Abs') return [0.02, 0.05, 0.1, 0.2, 0.5, 1];
  if (unit === 'T') return [0.05, 0.1, 0.2, 0.5];
  return [];
}

/**
 * Рассчитать единую раскладку Stack в общем масштабе Y.
 * Спектры идут сверху вниз в порядке массива visibleSpectra (индекс 0 — верхний).
 */
export function computeStackLayout(
  visibleSpectra: Spectrum[],
  normalizeView: boolean,
  autoSpacing: boolean,
  manualStep: number,
  invertedX: boolean,
  xViewMin?: number,
  xViewMax?: number
): StackLayoutResult {
  const transforms = new Map<string, StackCurveTransform>();
  const ordered: { spectrum: Spectrum; transform: StackCurveTransform }[] = [];

  if (visibleSpectra.length === 0) {
    return {
      transforms,
      ordered,
      yMin: 0,
      yMax: 1,
      autoAverageStep: 0.2,
      primaryUnit: 'Abs',
      hasMixedUnits: false,
    };
  }

  const primaryUnit = visibleSpectra[0].yUnit;
  const hasMixedUnits = !normalizeView && visibleSpectra.some((s) => s.yUnit !== primaryUnit);

  // 1. Базовые диапазоны для каждого видимого спектра
  const baseStats = visibleSpectra.map((sp) => {
    let rawMin = Infinity;
    let rawMax = -Infinity;
    for (let i = 0; i < sp.y.length; i++) {
      const v = sp.y[i];
      if (v < rawMin) rawMin = v;
      if (v > rawMax) rawMax = v;
    }
    if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) {
      rawMin = 0;
      rawMax = 1;
    }
    const rawSpan = rawMax - rawMin || 1;
    const dispMin = normalizeView ? 0 : rawMin;
    const dispMax = normalizeView ? 1 : rawMax;

    // Находим уровень кривой на левом участке видимого диапазона (обычно плоская базовая линия 4000–3600 см⁻¹)
    const xLo = xViewMin ?? sp.x[0] ?? 400;
    const xHi = xViewMax ?? sp.x[sp.x.length - 1] ?? 4000;
    const xSpan = Math.max(1, xHi - xLo);
    const leftEdgeLo = invertedX ? xHi - xSpan * 0.12 : xLo;
    const leftEdgeHi = invertedX ? xHi : xLo + xSpan * 0.12;

    let leftMax = -Infinity;
    let leftCount = 0;
    for (let i = 0; i < sp.x.length; i++) {
      const xi = sp.x[i];
      if (xi >= leftEdgeLo && xi <= leftEdgeHi) {
        const yv = normalizeView ? (sp.y[i] - rawMin) / rawSpan : sp.y[i];
        if (yv > leftMax) leftMax = yv;
        leftCount++;
      }
    }
    const leftRawAnchor =
      leftCount > 0
        ? leftMax
        : normalizeView
          ? (sp.y[invertedX ? sp.y.length - 1 : 0] - rawMin) / rawSpan
          : (sp.y[invertedX ? sp.y.length - 1 : 0] ?? dispMax);

    return { sp, rawMin, rawMax, rawSpan, dispMin, dispMax, leftRawAnchor };
  });

  const meanSpan =
    baseStats.reduce((acc, item) => acc + Math.max(1e-6, item.dispMax - item.dispMin), 0) /
    baseStats.length;
  const autoGap = Math.max(meanSpan * 0.14, 1e-6);

  // 2. Вычисляем вертикальные сдвиги снизу вверх (индекс N-1 — нижний, 0 — верхний)
  const n = baseStats.length;
  const autoOffsets = new Array<number>(n).fill(0);
  let prevTop = baseStats[n - 1].dispMax;

  for (let i = n - 2; i >= 0; i--) {
    const st = baseStats[i];
    const desiredMin = prevTop + autoGap;
    const offset = desiredMin - st.dispMin;
    autoOffsets[i] = offset;
    prevTop = st.dispMax + offset;
  }

  const autoAverageStep =
    n > 1
      ? Math.max(1e-4, Number(((autoOffsets[0] - autoOffsets[n - 1]) / (n - 1)).toPrecision(3)))
      : Number((meanSpan * 0.8).toPrecision(2));

  const safeManualStep = Number.isFinite(manualStep) && manualStep >= 0 ? manualStep : autoAverageStep;

  let globalYMin = Infinity;
  let globalYMax = -Infinity;

  for (let i = 0; i < n; i++) {
    const st = baseStats[i];
    const yOffset = autoSpacing ? autoOffsets[i] : (n - 1 - i) * safeManualStep;
    const shiftedMin = st.dispMin + yOffset;
    const shiftedMax = st.dispMax + yOffset;
    if (shiftedMin < globalYMin) globalYMin = shiftedMin;
    if (shiftedMax > globalYMax) globalYMax = shiftedMax;

    const tr: StackCurveTransform = {
      spectrumId: st.sp.id,
      yOffset,
      rawMin: st.rawMin,
      rawMax: st.rawMax,
      rawSpan: st.rawSpan,
      shiftedMin,
      shiftedMax,
      leftAnchorY: st.leftRawAnchor + yOffset,
    };
    transforms.set(st.sp.id, tr);
    ordered.push({ spectrum: st.sp, transform: tr });
  }

  const totalSpan = globalYMax - globalYMin || 1;
  return {
    transforms,
    ordered,
    yMin: globalYMin - totalSpan * 0.06,
    yMax: globalYMax + totalSpan * 0.11,
    autoAverageStep,
    primaryUnit,
    hasMixedUnits,
  };
}

/**
 * Рассчитать калиброванный вертикальный масштабный отрезок (например, 10 %T или 0.1 A).
 */
export function computeScaleBar(params: {
  ySpan: number;
  plotH: number;
  unit: YUnit;
  normalizeView: boolean;
  preference: number | 'auto';
  lang?: 'ru' | 'en';
}): ScaleBarSpec {
  const { ySpan, plotH, unit, normalizeView, preference, lang = 'ru' } = params;
  const safeSpan = ySpan > 0 && Number.isFinite(ySpan) ? ySpan : 1;
  const pxPerUnit = plotH / safeSpan;

  let value: number;
  if (preference !== 'auto' && Number.isFinite(preference) && preference > 0) {
    value = preference;
  } else {
    const targetPx = Math.max(36, Math.min(108, plotH * 0.18));
    value = roundToNiceStep(targetPx / Math.max(1e-9, pxPerUnit));
  }

  const rawBarPx = value * pxPerUnit;
  const maxBarPx = Math.max(24, plotH * 0.78);
  const clamped = rawBarPx > maxBarPx;
  const barPx = Math.max(12, Math.min(maxBarPx, rawBarPx));
  const unitShort = formatUnitShort(unit, normalizeView, lang);

  return {
    value,
    label: `${formatScaleValue(value)} ${unitShort}`,
    unitShort,
    barPx,
    clamped,
  };
}

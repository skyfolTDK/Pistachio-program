import type { Peak, Spectrum } from './types';
import {
  FUNCTIONAL_GROUP_RULES,
  synthesizeCompoundXY,
  type DiagnosticBandRule,
  type FunctionalGroupRule,
  type ReferenceBand,
  type ReferenceCompound,
} from './irDatabase';
import { assignFunctionalGroup, convertYUnit, findPeaks, resampleToGrid } from './math/spectralMath';

export interface MatchedRulePeak {
  wavenumber: number;
  expectedCenter: number;
  deltaCm: number;
  vibration: string;
  shortLabel: string;
  strength: DiagnosticBandRule['strength'];
}

export interface PredictedGroup {
  rule: FunctionalGroupRule;
  confidence: number; // 0..100
  level: 'Высокая' | 'Средняя' | 'Возможная';
  matchedPeaks: MatchedRulePeak[];
}

export interface CompoundBandMatch {
  refBand: ReferenceBand;
  expWavenumber: number | null;
  deltaCm: number | null;
}

export interface CompoundMatch {
  compound: ReferenceCompound;
  score: number; // Combined 0..100
  peakScore: number; // 0..100
  spectralHqi: number; // 0..100
  matchedCount: number;
  totalBands: number;
  bandMatches: CompoundBandMatch[];
}

export interface AssignedPeak extends Peak {
  expectedRange?: string;
  source: 'compound' | 'group' | 'general';
  sourceName?: string;
  alternatives: string[];
}

export interface SpectrumAnalysisResult {
  peaksUsed: Peak[];
  isAutoDetectedPeaks: boolean;
  predictedGroups: PredictedGroup[];
  compoundMatches: CompoundMatch[];
  assignedPeaks: AssignedPeak[];
  activeReferenceCompound: ReferenceCompound | null;
}

const MATCH_GRID_LEN = 356; // 450..4000 cm-1 every 10 cm-1
let cachedMatchGrid: Float64Array | null = null;
const compoundGridCache = new Map<string, Float64Array>();

function getMatchGrid(): Float64Array {
  if (!cachedMatchGrid) {
    cachedMatchGrid = new Float64Array(MATCH_GRID_LEN);
    for (let i = 0; i < MATCH_GRID_LEN; i++) {
      cachedMatchGrid[i] = 450 + i * 10;
    }
  }
  return cachedMatchGrid;
}

function getCompoundGridY(compound: ReferenceCompound): Float64Array {
  const key = `${compound.id}:${compound.bands.length}:${compound.bands[0]?.center ?? 0}`;
  const hit = compoundGridCache.get(key);
  if (hit) return hit;
  const { x, y } = synthesizeCompoundXY(compound, 450, 4000, MATCH_GRID_LEN);
  void x;
  // Normalize min-subtracted L2 vector for fast cosine similarity
  let min = Infinity;
  for (let i = 0; i < y.length; i++) if (y[i] < min) min = y[i];
  const norm = new Float64Array(y.length);
  let sq = 0;
  for (let i = 0; i < y.length; i++) {
    const v = Math.max(0, y[i] - min);
    norm[i] = v;
    sq += v * v;
  }
  const len = Math.sqrt(sq) || 1;
  for (let i = 0; i < norm.length; i++) norm[i] /= len;
  compoundGridCache.set(key, norm);
  return norm;
}

function getSpectrumAbsNormalizedVector(spectrum: Spectrum): {
  vec: Float64Array;
  maskMinIdx: number;
  maskMaxIdx: number;
} {
  const grid = getMatchGrid();
  const absY =
    spectrum.yUnit === '%T' || spectrum.yUnit === 'T'
      ? convertYUnit(spectrum.y, spectrum.yUnit, 'Abs')
      : spectrum.y;
  const resampled = resampleToGrid(spectrum.x, absY, grid);

  const xMin = spectrum.x[0];
  const xMax = spectrum.x[spectrum.x.length - 1];
  const maskMinIdx = Math.max(0, Math.ceil((xMin - 450) / 10));
  const maskMaxIdx = Math.min(MATCH_GRID_LEN - 1, Math.floor((xMax - 450) / 10));

  let min = Infinity;
  for (let i = maskMinIdx; i <= maskMaxIdx; i++) {
    if (resampled[i] < min) min = resampled[i];
  }
  if (!Number.isFinite(min)) min = 0;

  const vec = new Float64Array(MATCH_GRID_LEN);
  let sq = 0;
  for (let i = maskMinIdx; i <= maskMaxIdx; i++) {
    const v = Math.max(0, resampled[i] - min);
    vec[i] = v;
    sq += v * v;
  }
  const len = Math.sqrt(sq) || 1;
  for (let i = maskMinIdx; i <= maskMaxIdx; i++) vec[i] /= len;
  return { vec, maskMinIdx, maskMaxIdx };
}

/**
 * Получает пики спектра: использует уже найденные пользователем, либо автоматически находит
 * характерные пики (не изменяя сам объект Spectrum).
 */
export function getPeaksForAnalysis(spectrum: Spectrum): { peaks: Peak[]; isAuto: boolean } {
  if (spectrum.peaks.length >= 3) {
    return { peaks: spectrum.peaks, isAuto: false };
  }
  const autoPeaks = findPeaks(spectrum.x, spectrum.y, spectrum.yUnit, {
    minProminence: 0.045,
    minDistanceCm: 14,
    maxPeaks: 28,
  });
  return { peaks: autoPeaks, isAuto: true };
}

/**
 * Предсказывает вероятные функциональные группы на основе набора пиков спектра.
 */
export function predictFunctionalGroups(
  peaks: Peak[],
  spectrumXMin = 450,
  spectrumXMax = 4000,
  toleranceBonus = 4
): PredictedGroup[] {
  if (peaks.length === 0) return [];

  const maxProm = Math.max(...peaks.map((p) => p.prominence), 1e-6);
  const results: PredictedGroup[] = [];

  for (const rule of FUNCTIONAL_GROUP_RULES) {
    let availableWeight = 0;
    let earnedWeight = 0;
    let requiredMissing = false;
    const matchedPeaks: MatchedRulePeak[] = [];

    for (const band of rule.bands) {
      // Если полоса выходит за измеренный диапазон прибора (например, <650 см-1 на Cary 630),
      // не штрафуем за её отсутствие
      if (band.max < spectrumXMin - 5 || band.min > spectrumXMax + 5) {
        continue;
      }
      availableWeight += band.weight;

      const lo = band.min - toleranceBonus;
      const hi = band.max + toleranceBonus;
      let bestPeak: Peak | null = null;
      let bestScore = -1;

      for (const pk of peaks) {
        if (pk.wavenumber >= lo && pk.wavenumber <= hi) {
          const halfW = Math.max(8, (band.max - band.min) / 2 + toleranceBonus);
          const distFactor = Math.max(0.25, 1 - Math.abs(pk.wavenumber - band.center) / (halfW * 1.4));
          const promFactor = 0.45 + 0.55 * Math.min(1, pk.prominence / (maxProm * 0.45));
          const candScore = distFactor * promFactor;
          if (candScore > bestScore) {
            bestScore = candScore;
            bestPeak = pk;
          }
        }
      }

      if (bestPeak) {
        const relProm = Math.min(1, bestPeak.prominence / (maxProm * 0.25));
        const quality = 0.68 + 0.32 * Math.min(1, relProm);
        earnedWeight += band.weight * quality;
        matchedPeaks.push({
          wavenumber: bestPeak.wavenumber,
          expectedCenter: band.center,
          deltaCm: Number((bestPeak.wavenumber - band.center).toFixed(1)),
          vibration: band.vibration,
          shortLabel: band.shortLabel,
          strength: band.strength,
        });
      } else if (band.required) {
        requiredMissing = true;
      }
    }

    if (requiredMissing || matchedPeaks.length === 0 || availableWeight <= 0) {
      continue;
    }

    let rawConf = earnedWeight / availableWeight;

    // Учитываем противоречащие полосы (например, разделение монозамещённого Ph и орто-Ar)
    if (rule.contradictoryBands) {
      for (const cb of rule.contradictoryBands) {
        const hasStrongContra = peaks.some(
          (p) => p.wavenumber >= cb.min && p.wavenumber <= cb.max && p.prominence >= maxProm * 0.35
        );
        if (hasStrongContra) {
          rawConf = Math.max(0, rawConf - cb.penalty);
        }
      }
    }

    const confidence = Math.round(Math.max(0, Math.min(99, rawConf * 100)));
    if (confidence < 38) continue;

    const level: PredictedGroup['level'] =
      confidence >= 74 ? 'Высокая' : confidence >= 55 ? 'Средняя' : 'Возможная';

    results.push({
      rule,
      confidence,
      level,
      matchedPeaks: matchedPeaks.sort((a, b) => b.wavenumber - a.wavenumber),
    });
  }

  return results.sort((a, b) => b.confidence - a.confidence || b.matchedPeaks.length - a.matchedPeaks.length);
}

/**
 * Сравнивает активный спектр со всей базой эталонных соединений (пиковое совпадение + HQI).
 */
export function matchCompoundsAgainstSpectrum(
  spectrum: Spectrum,
  peaks: Peak[],
  compounds: ReferenceCompound[],
  toleranceCm = 18
): CompoundMatch[] {
  if (compounds.length === 0 || spectrum.x.length < 5) return [];

  const xMin = spectrum.x[0];
  const xMax = spectrum.x[spectrum.x.length - 1];
  const { vec: spVec, maskMinIdx, maskMaxIdx } = getSpectrumAbsNormalizedVector(spectrum);
  const maxProm = Math.max(...peaks.map((p) => p.prominence), 1e-6);

  const matches: CompoundMatch[] = [];

  for (const compound of compounds) {
    // 1. Векторная косинусная близость (HQI) на общем перекрытии волновых чисел
    const refVec = getCompoundGridY(compound);
    let dot = 0;
    let refSq = 0;
    for (let i = maskMinIdx; i <= maskMaxIdx; i++) {
      dot += spVec[i] * refVec[i];
      refSq += refVec[i] * refVec[i];
    }
    const cosSim = refSq > 1e-9 ? dot / Math.sqrt(refSq) : 0;
    const spectralHqi = Math.max(0, Math.min(100, cosSim * cosSim * 100));

    // 2. Взвешенное совпадение характеристических полос (recall эталона + precision эксперимента)
    const inRangeBands = compound.bands.filter((b) => b.center >= xMin - 10 && b.center <= xMax + 10);
    let totalBandWeight = 0;
    let matchedBandWeight = 0;
    let matchedCount = 0;
    const bandMatches: CompoundBandMatch[] = [];
    const matchedExpPeakIndices = new Set<number>();

    for (const band of inRangeBands) {
      const tol = band.tolerance ?? toleranceCm;
      // Особый вес для уникальных диагностических полос в области 1650–2600 см-1 (C≡N, C=O, NO2 и др.)
      const diagnosticBoost = band.center >= 1640 && band.center <= 2550 ? 1.55 : 1.0;
      const w = Math.max(0.2, band.height) * diagnosticBoost;
      totalBandWeight += w;

      let bestIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < peaks.length; i++) {
        const dist = Math.abs(peaks[i].wavenumber - band.center);
        if (dist <= tol && dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }

      if (bestIdx !== -1) {
        const proximity = 1 - (bestDist / (tol * 1.45));
        matchedBandWeight += w * Math.max(0.4, proximity);
        matchedCount++;
        matchedExpPeakIndices.add(bestIdx);
        bandMatches.push({
          refBand: band,
          expWavenumber: peaks[bestIdx].wavenumber,
          deltaCm: Number((peaks[bestIdx].wavenumber - band.center).toFixed(1)),
        });
      } else {
        bandMatches.push({
          refBand: band,
          expWavenumber: null,
          deltaCm: null,
        });
      }
    }

    const recall = totalBandWeight > 0 ? matchedBandWeight / totalBandWeight : 0;

    // Штраф за сильные экспериментальные пики, которых нет у эталона (precision)
    let expTotalW = 0;
    let expCoveredW = 0;
    for (let i = 0; i < peaks.length; i++) {
      const pw = 0.25 + 0.75 * (peaks[i].prominence / maxProm);
      expTotalW += pw;
      if (matchedExpPeakIndices.has(i)) {
        expCoveredW += pw;
      } else {
        // Проверяем, близко ли к любой полосе эталона чуть шире допуска
        const nearAny = inRangeBands.some((b) => Math.abs(b.center - peaks[i].wavenumber) <= toleranceCm * 1.35);
        if (nearAny) expCoveredW += pw * 0.5;
      }
    }
    const precision = expTotalW > 0 ? expCoveredW / expTotalW : 0;
    const f1Peaks = recall + precision > 0 ? (2 * recall * precision) / (recall + precision) : 0;
    const peakScore = Math.round(Math.max(0, Math.min(100, f1Peaks * 100)));

    // Итоговый комбинированный балл сходства
    const score = Math.round(Math.max(0, Math.min(100, 0.58 * peakScore + 0.42 * spectralHqi)));

    matches.push({
      compound,
      score,
      peakScore,
      spectralHqi: Number(spectralHqi.toFixed(1)),
      matchedCount,
      totalBands: inRangeBands.length,
      bandMatches,
    });
  }

  return matches.sort((a, b) => b.score - a.score || b.peakScore - a.peakScore);
}

/**
 * Выполняет детальное отнесение каждого пика спектра (с указанием Δν ± см⁻¹ и альтернативных отнесений).
 */
export function assignSpectrumPeaks(
  peaks: Peak[],
  predictedGroups: PredictedGroup[],
  referenceCompound: ReferenceCompound | null,
  toleranceCm = 18
): AssignedPeak[] {
  // Индекс уверенности по id правила группы (чтобы приоритизировать реально присутствующие группы)
  const groupConfidenceMap = new Map<string, number>();
  for (const pg of predictedGroups) {
    groupConfidenceMap.set(pg.rule.id, pg.confidence);
  }

  return peaks.map((pk) => {
    const wn = pk.wavenumber;
    const alternatives: string[] = [];

    // 1. Сначала пробуем отнести по выбранному или лучшему эталонному соединению из базы
    if (referenceCompound) {
      let bestBand: ReferenceBand | null = null;
      let bestDist = Infinity;
      for (const band of referenceCompound.bands) {
        const tol = Math.max(toleranceCm, band.tolerance ?? 0);
        const dist = Math.abs(wn - band.center);
        if (dist <= tol && dist < bestDist) {
          bestDist = dist;
          bestBand = band;
        }
      }
      if (bestBand) {
        // Также соберём альтернативы из корреляционной таблицы
        for (const rule of FUNCTIONAL_GROUP_RULES) {
          for (const b of rule.bands) {
            if (wn >= b.min - 4 && wn <= b.max + 4) {
              const altText = `${b.vibration} (${b.min}–${b.max})`;
              if (altText !== bestBand.assignment && !alternatives.includes(altText) && alternatives.length < 3) {
                alternatives.push(altText);
              }
            }
          }
        }
        return {
          ...pk,
          assignment: bestBand.assignment,
          shortAssignment: bestBand.shortLabel,
          groupLabel: bestBand.group,
          expectedCenter: bestBand.center,
          expectedRange: `эталон ${bestBand.center}`,
          deltaCm: Number((wn - bestBand.center).toFixed(1)),
          source: 'compound',
          sourceName: referenceCompound.nameRu,
          alternatives,
        };
      }
    }

    // 2. Иначе подбираем лучшее правило из корреляционной таблицы с учётом предсказанных групп
    interface RuleCandidate {
      rule: FunctionalGroupRule;
      band: DiagnosticBandRule;
      rankScore: number;
    }
    const candidates: RuleCandidate[] = [];
    for (const rule of FUNCTIONAL_GROUP_RULES) {
      const gConf = groupConfidenceMap.get(rule.id) ?? 25;
      for (const band of rule.bands) {
        if (wn >= band.min - 6 && wn <= band.max + 6) {
          const halfSpan = Math.max(8, (band.max - band.min) / 2);
          const distPenalty = Math.abs(wn - band.center) / (halfSpan + 10);
          const rankScore = gConf * 0.75 + band.weight * 45 - distPenalty * 22;
          candidates.push({ rule, band, rankScore });
        }
      }
    }

    candidates.sort((a, b) => b.rankScore - a.rankScore);

    if (candidates.length > 0) {
      const top = candidates[0];
      for (let i = 1; i < candidates.length && alternatives.length < 3; i++) {
        const c = candidates[i];
        const label = `${c.band.vibration} (${c.band.min}–${c.band.max})`;
        if (!alternatives.includes(label) && c.band.vibration !== top.band.vibration) {
          alternatives.push(label);
        }
      }
      return {
        ...pk,
        assignment: top.band.vibration,
        shortAssignment: top.band.shortLabel,
        groupLabel: top.rule.formula,
        expectedCenter: top.band.center,
        expectedRange: `${top.band.min}–${top.band.max}`,
        deltaCm: Number((wn - top.band.center).toFixed(1)),
        source: 'group',
        sourceName: top.rule.nameRu,
        alternatives,
      };
    }

    // 3. Общая таблица отнесения для редких пиков
    const fallback = assignFunctionalGroup(wn);
    return {
      ...pk,
      assignment: fallback,
      shortAssignment: '',
      groupLabel: 'Отпечатки',
      source: 'general',
      alternatives: [],
    };
  });
}

/**
 * Комплексный анализ спектра: пики -> предсказание функциональных групп -> поиск в базе -> assignment (± см⁻¹).
 */
export function analyzeSpectrumFull(
  spectrum: Spectrum,
  compounds: ReferenceCompound[],
  options: {
    toleranceCm?: number;
    assignmentMode?: 'auto' | 'groups' | string;
  } = {}
): SpectrumAnalysisResult {
  const toleranceCm = options.toleranceCm ?? 18;
  const mode = options.assignmentMode ?? 'auto';
  const { peaks, isAuto } = getPeaksForAnalysis(spectrum);
  const xMin = spectrum.x[0] ?? 450;
  const xMax = spectrum.x[spectrum.x.length - 1] ?? 4000;

  const predictedGroups = predictFunctionalGroups(peaks, xMin, xMax, Math.min(8, Math.round(toleranceCm / 3)));
  const compoundMatches = matchCompoundsAgainstSpectrum(spectrum, peaks, compounds, toleranceCm);

  let activeReferenceCompound: ReferenceCompound | null = null;
  if (mode === 'auto') {
    const best = compoundMatches[0];
    if (best && best.score >= 52) {
      activeReferenceCompound = best.compound;
    }
  } else if (mode !== 'groups') {
    activeReferenceCompound = compounds.find((c) => c.id === mode) ?? null;
  }

  const assignedPeaks = assignSpectrumPeaks(peaks, predictedGroups, activeReferenceCompound, toleranceCm);

  return {
    peaksUsed: peaks,
    isAutoDetectedPeaks: isAuto,
    predictedGroups,
    compoundMatches,
    assignedPeaks,
    activeReferenceCompound,
  };
}

/**
 * Поиск функциональных групп и соединений по конкретному волновому числу (ν ± tolerance см⁻¹).
 */
export function searchByWavenumber(
  wavenumber: number,
  toleranceCm: number,
  compounds: ReferenceCompound[]
): {
  groups: { rule: FunctionalGroupRule; band: DiagnosticBandRule; deltaCm: number }[];
  compounds: { compound: ReferenceCompound; band: ReferenceBand; deltaCm: number }[];
} {
  const groups: { rule: FunctionalGroupRule; band: DiagnosticBandRule; deltaCm: number }[] = [];
  for (const rule of FUNCTIONAL_GROUP_RULES) {
    for (const band of rule.bands) {
      if (wavenumber >= band.min - toleranceCm * 0.5 && wavenumber <= band.max + toleranceCm * 0.5) {
        groups.push({ rule, band, deltaCm: Number((wavenumber - band.center).toFixed(1)) });
      }
    }
  }
  groups.sort((a, b) => Math.abs(a.deltaCm) - Math.abs(b.deltaCm));

  const matchedCompounds: { compound: ReferenceCompound; band: ReferenceBand; deltaCm: number }[] = [];
  for (const compound of compounds) {
    let bestBand: ReferenceBand | null = null;
    let bestDist = Infinity;
    for (const band of compound.bands) {
      const dist = Math.abs(wavenumber - band.center);
      if (dist <= toleranceCm && dist < bestDist) {
        bestDist = dist;
        bestBand = band;
      }
    }
    if (bestBand) {
      matchedCompounds.push({
        compound,
        band: bestBand,
        deltaCm: Number((wavenumber - bestBand.center).toFixed(1)),
      });
    }
  }
  matchedCompounds.sort((a, b) => Math.abs(a.deltaCm) - Math.abs(b.deltaCm));

  return { groups, compounds: matchedCompounds };
}

/**
 * Создаёт запись пользовательской базы соединений из текущего спектра в рабочей области.
 */
export function buildCustomCompoundFromSpectrum(
  spectrum: Spectrum,
  meta: {
    nameRu: string;
    nameEn?: string;
    formula: string;
    cas?: string;
    description?: string;
  },
  assignedPeaks: AssignedPeak[],
  predictedGroups: PredictedGroup[]
): ReferenceCompound {
  const maxProm = Math.max(...assignedPeaks.map((p) => p.prominence), 1e-6);
  const bands: ReferenceBand[] = assignedPeaks.slice(0, 18).map((pk) => ({
    center: Math.round(pk.wavenumber),
    height: Number(Math.max(0.18, Math.min(1.25, (pk.prominence / maxProm) * 1.1)).toFixed(2)),
    width: pk.wavenumber > 3150 ? 36 : 13,
    assignment: pk.assignment ?? 'Характеристическая полоса',
    shortLabel: pk.shortAssignment || pk.groupLabel || '',
    group: pk.groupLabel || 'Прочее',
  }));

  return {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    nameRu: meta.nameRu.trim() || spectrum.name,
    nameEn: (meta.nameEn ?? '').trim() || meta.nameRu.trim() || spectrum.name,
    formula: meta.formula.trim() || '—',
    cas: meta.cas?.trim() || undefined,
    category: 'Пользовательская база',
    functionalGroups:
      predictedGroups.slice(0, 4).map((g) => g.rule.formula).filter(Boolean).length > 0
        ? predictedGroups.slice(0, 4).map((g) => g.rule.formula)
        : ['Пользовательский спектр'],
    description: meta.description?.trim() || `Сохранено из спектра «${spectrum.name}».`,
    bands,
    isCustom: true,
  };
}

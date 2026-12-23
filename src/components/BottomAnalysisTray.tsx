import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Copy, Check, Trash2, Maximize2, Minimize2, Plus, Sparkles } from 'lucide-react';
import type { BottomTab, Peak, Spectrum, ViewBounds } from '../core/types';
import { compareSpectraMetrics } from '../core/math/spectralMath';
import type { ReferenceCompound } from '../core/irDatabase';
import { analyzeSpectrumFull, type AssignedPeak } from '../core/irAnalyzer';
import {
  translateConfidenceLevel,
  translateGroupRuleName,
  translateSpecText,
  useI18n,
} from '../core/i18n';

interface BottomAnalysisTrayProps {
  spectra: Spectrum[];
  activeSpectrum: Spectrum | null;
  activeTab: BottomTab;
  onTabChange: (tab: BottomTab) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  currentBounds: ViewBounds;
  compounds: ReferenceCompound[];
  showPeakAssignments: boolean;
  onTogglePeakAssignments: (show: boolean) => void;
  onApplyPeakAssignments: (spectrumId: string, peaks: Peak[], sourceLabel?: string) => void;
  onLoadReferenceCompound: (compound: ReferenceCompound, switchToSpectra?: boolean) => void;
  onOpenLibrary: () => void;
  onFocusWavenumber: (wn: number) => void;
  onDeleteIntegral: (spectrumId: string, integralId: string) => void;
  onUndoSpectrum: (id: string) => void;
  onResetSpectrum: (id: string) => void;
  onOpenA2RInspector: (id: string) => void;
}

export const BottomAnalysisTray: React.FC<BottomAnalysisTrayProps> = ({
  spectra,
  activeSpectrum,
  activeTab,
  onTabChange,
  collapsed,
  onToggleCollapsed,
  currentBounds,
  compounds,
  showPeakAssignments,
  onTogglePeakAssignments,
  onApplyPeakAssignments,
  onLoadReferenceCompound,
  onOpenLibrary,
  onFocusWavenumber,
  onDeleteIntegral,
  onUndoSpectrum,
  onResetSpectrum,
  onOpenA2RInspector,
}) => {
  const { lang, t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [expandedTall, setExpandedTall] = useState(false);
  const [compareUseZoomRange, setCompareUseZoomRange] = useState(false);
  const [compareUseDeriv, setCompareUseDeriv] = useState(false);

  // Параметры предсказания функциональных групп и отнесения пиков
  const [toleranceCm, setToleranceCm] = useState<number>(18);
  const [assignmentMode, setAssignmentMode] = useState<'auto' | 'groups' | string>('auto');

  const peaksCount = activeSpectrum?.peaks.length ?? 0;
  const integralsCount = activeSpectrum?.integrals.length ?? 0;

  const analysis = useMemo(() => {
    if (!activeSpectrum) return null;
    return analyzeSpectrumFull(activeSpectrum, compounds, {
      toleranceCm,
      assignmentMode,
    });
  }, [activeSpectrum, compounds, toleranceCm, assignmentMode]);

  const comparisonRows = useMemo(() => {
    if (!activeSpectrum || spectra.length < 2) return [];
    const range: [number, number] | undefined = compareUseZoomRange
      ? [currentBounds.xMin, currentBounds.xMax]
      : undefined;

    return spectra
      .filter((s) => s.id !== activeSpectrum.id)
      .map((target) => ({
        target,
        metrics: compareSpectraMetrics(activeSpectrum, target, range, compareUseDeriv),
      }))
      .sort((a, b) => b.metrics.hqi - a.metrics.hqi);
  }, [activeSpectrum, spectra, compareUseZoomRange, currentBounds.xMin, currentBounds.xMax, compareUseDeriv]);

  const copyPeaksTable = () => {
    if (!activeSpectrum || activeSpectrum.peaks.length === 0) return;
    const header = 'Wavenumber (cm-1)\tIntensity\tProminence\tDelta (cm-1)\tGroup\tAssignment';
    const rows = activeSpectrum.peaks.map(
      (p) =>
        `${p.wavenumber.toFixed(1)}\t${p.intensity.toFixed(4)}\t${p.prominence.toFixed(4)}\t${
          p.deltaCm !== undefined ? `${p.deltaCm >= 0 ? '+' : ''}${p.deltaCm.toFixed(1)}` : ''
        }\t${p.groupLabel ?? ''}\t${p.assignment ?? ''}`
    );
    navigator.clipboard?.writeText([header, ...rows].join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const copyAssignmentTable = (assigned: AssignedPeak[]) => {
    if (assigned.length === 0) return;
    const header = t(
      'ν эксп. (см-1)\tΔν (см-1)\tГруппа\tОтнесение колебания\tДиапазон / эталон',
      'Exp. ν (cm-1)\tΔν (cm-1)\tGroup\tVibration Assignment\tReference / Range'
    );
    const rows = assigned.map(
      (p) =>
        `${p.wavenumber.toFixed(1)}\t${
          p.deltaCm !== undefined ? `${p.deltaCm >= 0 ? '+' : ''}${p.deltaCm.toFixed(1)}` : ''
        }\t${p.groupLabel ?? ''}\t${translateSpecText(p.assignment ?? '', lang)}\t${p.expectedRange ?? ''}`
    );
    navigator.clipboard?.writeText([header, ...rows].join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const trayHeightClass = collapsed
    ? 'h-9'
    : expandedTall
      ? 'h-[360px]'
      : activeTab === 'predict'
        ? 'h-[276px]'
        : 'h-[224px]';

  const topGroupCount = analysis?.predictedGroups.length ?? 0;

  return (
    <section
      className={`border-t border-slate-200 bg-white flex flex-col shrink-0 transition-none ${trayHeightClass}`}
    >
      {/* Tray Header Bar */}
      <div className="h-9 px-3 bg-[#F1F5F9] border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1 h-full shrink-0">
          {(
            [
              { id: 'predict', label: t(`Группы и отнесение (${topGroupCount})`, `Groups & Assignment (${topGroupCount})`) },
              { id: 'peaks', label: t(`Пики (${peaksCount})`, `Peaks (${peaksCount})`) },
              { id: 'integrals', label: t(`Интегралы (${integralsCount})`, `Integrals (${integralsCount})`) },
              { id: 'compare', label: t(`Сравнение HQI (${Math.max(0, spectra.length - 1)})`, `Compare HQI (${Math.max(0, spectra.length - 1)})`) },
              { id: 'metadata', label: t('Метаданные и история', 'Metadata & History') },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id && !collapsed;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  onTabChange(tab.id);
                  if (collapsed) onToggleCollapsed();
                }}
                className={`h-full px-2.5 text-xs font-medium border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-[var(--accent)] border-[var(--accent)]'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {!collapsed && activeTab === 'predict' && activeSpectrum && analysis && (
            <>
              <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 whitespace-nowrap">
                <span>{t('Допуск', 'Tol.')}</span>
                <select
                  value={toleranceCm}
                  onChange={(e) => setToleranceCm(Number(e.target.value))}
                  className="px-1.5 py-0.5 text-[11px] font-mono border border-slate-300 bg-white text-slate-800 cursor-pointer"
                >
                  <option value={10}>±10 {t('см⁻¹', 'cm⁻¹')}</option>
                  <option value={18}>±18 {t('см⁻¹', 'cm⁻¹')}</option>
                  <option value={28}>±28 {t('см⁻¹', 'cm⁻¹')}</option>
                </select>
              </label>

              <select
                value={assignmentMode}
                onChange={(e) => setAssignmentMode(e.target.value)}
                title={t('Источник отнесения пиков', 'Peak assignment source')}
                className="max-w-[190px] px-1.5 py-0.5 text-[11px] border border-slate-300 bg-white text-slate-800 cursor-pointer"
              >
                <option value="auto">
                  {t('Авто', 'Auto')}
                  {analysis.activeReferenceCompound && assignmentMode === 'auto'
                    ? ` (${lang === 'en' ? analysis.activeReferenceCompound.nameEn : analysis.activeReferenceCompound.nameRu})`
                    : t(' (группы + база)', ' (groups + library)')}
                </option>
                <option value="groups">{t('Только корреляция групп', 'Functional groups only')}</option>
                {analysis.compoundMatches.slice(0, 8).map((m) => (
                  <option key={m.compound.id} value={m.compound.id}>
                    {lang === 'en' ? m.compound.nameEn : m.compound.nameRu} ({m.score}%)
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-1 text-[11px] text-slate-700 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showPeakAssignments}
                  onChange={(e) => onTogglePeakAssignments(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                {t('Подписи на графике', 'Labels on plot')}
              </label>

              <button
                type="button"
                onClick={() => {
                  const refName = analysis.activeReferenceCompound
                    ? lang === 'en'
                      ? analysis.activeReferenceCompound.nameEn
                      : analysis.activeReferenceCompound.nameRu
                    : undefined;
                  onApplyPeakAssignments(activeSpectrum.id, analysis.assignedPeaks, refName);
                }}
                className="px-2 py-0.5 text-[11px] font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] whitespace-nowrap cursor-pointer"
              >
                {t('Применить к пикам', 'Apply to Peaks')}
              </button>

              <button
                type="button"
                onClick={() => copyAssignmentTable(analysis.assignedPeaks)}
                className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-slate-900 whitespace-nowrap cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[var(--accent)]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? t('Скопировано', 'Copied') : t('Копировать', 'Copy')}
              </button>
            </>
          )}

          {!collapsed && activeTab === 'peaks' && peaksCount > 0 && (
            <button
              type="button"
              onClick={copyPeaksTable}
              className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[var(--accent)]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? t('Скопировано', 'Copied') : t('Копировать таблицу', 'Copy Table')}
            </button>
          )}
          {!collapsed && activeTab === 'compare' && (
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={compareUseZoomRange}
                  onChange={(e) => setCompareUseZoomRange(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                {t('Только видимый диапазон', 'Visible range only')}
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={compareUseDeriv}
                  onChange={(e) => setCompareUseDeriv(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                {t('По 1-й производной', '1st derivative')}
              </label>
            </div>
          )}

          {!collapsed && (
            <button
              type="button"
              onClick={() => setExpandedTall((v) => !v)}
              title={
                expandedTall
                  ? t('Стандартная высота панели', 'Default tray height')
                  : t('Увеличить высоту панели', 'Expand tray height')
              }
              className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              {expandedTall ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleCollapsed}
            title={
              collapsed
                ? t('Развернуть аналитический лоток', 'Expand analytical tray')
                : t('Свернуть', 'Collapse')
            }
            className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            {collapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Tray Body */}
      {!collapsed && (
        <div className="flex-1 overflow-auto min-h-0">
          {!activeSpectrum ? (
            <div className="p-4 text-xs text-slate-500 flex items-center justify-between gap-4">
              <span>
                {t(
                  'Выберите или загрузите спектр для предсказания функциональных групп, отнесения пиков и поиска по базе соединений.',
                  'Select or load a spectrum to predict functional groups, assign peaks, and search the compound library.'
                )}
              </span>
              <button
                type="button"
                onClick={onOpenLibrary}
                className="text-xs font-medium text-[var(--accent)] hover:underline whitespace-nowrap cursor-pointer"
              >
                {t('Открыть базу соединений →', 'Open Compound Library →')}
              </button>
            </div>
          ) : activeTab === 'predict' && analysis ? (
            <div className="grid grid-cols-1 lg:grid-cols-[390px_1fr] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 min-h-full">
              {/* Левая колонка: предсказанные группы + совпадения по базе соединений */}
              <div className="flex flex-col divide-y divide-slate-200 overflow-y-auto">
                {/* Предсказанные функциональные группы */}
                <div className="p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-[11px] font-semibold text-slate-900">
                      {t(
                        `Предсказанные функциональные группы (${analysis.predictedGroups.length})`,
                        `Predicted Functional Groups (${analysis.predictedGroups.length})`
                      )}
                    </h4>
                    <span className="text-[10px] text-slate-400">
                      {analysis.isAutoDetectedPeaks ? t('авто-пики', 'auto peaks') : t('пики спектра', 'spectrum peaks')} ·{' '}
                      {analysis.peaksUsed.length} {t('шт.', 'pts')}
                    </span>
                  </div>

                  {analysis.predictedGroups.length === 0 ? (
                    <p className="text-[11px] text-slate-500">
                      {t(
                        'Выраженных характеристических групп не найдено. Проверьте базовую линию или уменьшите порог поиска пиков.',
                        'No characteristic functional groups detected. Check baseline correction or lower peak prominence threshold.'
                      )}
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {analysis.predictedGroups.slice(0, 7).map((pg) => (
                        <div key={pg.rule.id} className="py-1.5 flex items-start justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="flex items-baseline gap-1.5 flex-wrap">
                              <span className="font-mono font-semibold text-slate-900">{pg.rule.formula}</span>
                              <span className="text-slate-700 text-[11px]">
                                {translateGroupRuleName(pg.rule.id, pg.rule.nameRu, lang)}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 flex-wrap text-[10px] font-mono text-slate-500">
                              {pg.matchedPeaks.map((mp, idx) => (
                                <button
                                  key={`${mp.wavenumber}-${idx}`}
                                  type="button"
                                  onClick={() => onFocusWavenumber(mp.wavenumber)}
                                  title={`${translateSpecText(mp.vibration, lang)} (${t('ожид.', 'exp.')} ~${mp.expectedCenter} ${t('см⁻¹', 'cm⁻¹')})`}
                                  className="hover:text-[var(--accent)] hover:underline tabular-nums cursor-pointer"
                                >
                                  {Math.round(mp.wavenumber)}
                                </button>
                              ))}
                              <span className="text-slate-400 font-sans">{t('см⁻¹', 'cm⁻¹')}</span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono tabular-nums font-semibold text-slate-900 text-[11px]">
                              {pg.confidence}%
                            </div>
                            <div
                              className={`text-[10px] ${
                                pg.level === 'Высокая'
                                  ? 'text-emerald-700'
                                  : pg.level === 'Средняя'
                                    ? 'text-amber-700'
                                    : 'text-slate-500'
                              }`}
                            >
                              {translateConfidenceLevel(pg.level, lang)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Ближайшие соединения из встроенной базы */}
                <div className="p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-[11px] font-semibold text-slate-900">
                      {t('Совпадения в базе соединений', 'Compound Library Matches')}
                    </h4>
                    <button
                      type="button"
                      onClick={onOpenLibrary}
                      className="text-[11px] text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      {t(`Вся база (${compounds.length}) →`, `Full Library (${compounds.length}) →`)}
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {analysis.compoundMatches.slice(0, 5).map((m) => {
                      const isSelectedSource = analysis.activeReferenceCompound?.id === m.compound.id;
                      const cname = lang === 'en' ? m.compound.nameEn : m.compound.nameRu;
                      return (
                        <div
                          key={m.compound.id}
                          className={`py-1.5 flex items-center justify-between gap-2 text-xs ${
                            isSelectedSource ? 'bg-[var(--accent-soft)] -mx-2.5 px-2.5' : ''
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline gap-1.5 min-w-0">
                              <span className="font-medium text-slate-900 truncate">{cname}</span>
                              <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                {m.compound.formula}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                              {t('Сходство', 'Match')} {m.score}% · {t('полос', 'bands')} {m.matchedCount}/{m.totalBands} · HQI {m.spectralHqi}%
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setAssignmentMode(m.compound.id)}
                              title={t('Использовать этот эталон для отнесения пиков', 'Use this reference for peak assignment')}
                              className="px-1.5 py-0.5 text-[10px] border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              {t('Отнести', 'Assign')}
                            </button>
                            <button
                              type="button"
                              onClick={() => onLoadReferenceCompound(m.compound, false)}
                              title={t('Наложить эталонный спектр из базы на график', 'Overlay reference spectrum on plot')}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] border border-slate-300 bg-white text-[var(--accent-text)] hover:bg-[var(--accent-soft)] cursor-pointer"
                            >
                              <Plus className="h-3 w-3" />
                              {t('На график', 'Overlay')}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Правая колонка: таблица отнесения пиков (± см⁻¹) */}
              <div className="overflow-auto">
                {analysis.assignedPeaks.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500">
                    {t(
                      `Не удалось обнаружить пики в спектре «${activeSpectrum.name}».`,
                      `No peaks detected in "${activeSpectrum.name}".`
                    )}
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-1.5 px-2.5 font-medium whitespace-nowrap">
                          {t('ν эксп. (см⁻¹)', 'Exp. ν (cm⁻¹)')}
                        </th>
                        <th className="py-1.5 px-2.5 font-medium whitespace-nowrap">Δν</th>
                        <th className="py-1.5 px-2.5 font-medium whitespace-nowrap">{t('Группа', 'Group')}</th>
                        <th className="py-1.5 px-2.5 font-medium">
                          {t('Отнесение колебания (Assignment)', 'Peak Assignment')}
                        </th>
                        <th className="py-1.5 px-2.5 font-medium whitespace-nowrap">
                          {t('Эталон / диапазон', 'Ref. / Range')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analysis.assignedPeaks.map((pk, idx) => (
                        <tr
                          key={`${pk.index}-${idx}`}
                          onClick={() => onFocusWavenumber(pk.wavenumber)}
                          className="hover:bg-[var(--accent-soft)] cursor-pointer align-top"
                        >
                          <td className="py-1.5 px-2.5 font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {pk.wavenumber.toFixed(1)}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums text-[11px] whitespace-nowrap">
                            {pk.deltaCm !== undefined ? (
                              <span
                                className={
                                  Math.abs(pk.deltaCm) <= 8
                                    ? 'text-emerald-700'
                                    : Math.abs(pk.deltaCm) <= 18
                                      ? 'text-slate-600'
                                      : 'text-amber-700'
                                }
                              >
                                {pk.deltaCm >= 0 ? `+${pk.deltaCm.toFixed(1)}` : pk.deltaCm.toFixed(1)}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono text-[11px] font-medium text-slate-800 whitespace-nowrap">
                            {pk.groupLabel ?? '—'}
                          </td>
                          <td className="py-1.5 px-2.5 text-slate-800">
                            <div>{translateSpecText(pk.assignment ?? '—', lang)}</div>
                            {pk.alternatives.length > 0 && (
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                {t('Также возможно:', 'Also possible:')}{' '}
                                {pk.alternatives.map((alt) => translateSpecText(alt, lang)).join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap">
                            {pk.expectedRange ? pk.expectedRange.replace(/см⁻¹/g, t('см⁻¹', 'cm⁻¹')) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          ) : activeTab === 'peaks' ? (
            activeSpectrum.peaks.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 flex items-center justify-between gap-4">
                <span>
                  {t(
                    `Пики для «${activeSpectrum.name}» еще не определены. Найдите их во вкладке «Пики» или выполните автоотнесение групп.`,
                    `No peaks detected for "${activeSpectrum.name}" yet. Run peak detection in Tools or auto-assign functional groups.`
                  )}
                </span>
                {analysis && analysis.assignedPeaks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const refName = analysis.activeReferenceCompound
                        ? lang === 'en'
                          ? analysis.activeReferenceCompound.nameEn
                          : analysis.activeReferenceCompound.nameRu
                        : undefined;
                      onApplyPeakAssignments(activeSpectrum.id, analysis.assignedPeaks, refName);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {t('Найти пики и подписать группы', 'Detect Peaks & Assign Groups')}
                  </button>
                )}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-1.5 px-3 font-medium">#</th>
                    <th className="py-1.5 px-3 font-medium">{t('ν (см⁻¹)', 'ν (cm⁻¹)')}</th>
                    <th className="py-1.5 px-3 font-medium">Δν</th>
                    <th className="py-1.5 px-3 font-medium">
                      {t(`Интенсивность (${activeSpectrum.yUnit})`, `Intensity (${activeSpectrum.yUnit})`)}
                    </th>
                    <th className="py-1.5 px-3 font-medium">{t('Группа', 'Group')}</th>
                    <th className="py-1.5 px-3 font-medium">
                      {t('Вероятная функциональная группа', 'Tentative Assignment')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeSpectrum.peaks.map((pk, idx) => (
                    <tr
                      key={`${pk.index}-${idx}`}
                      onClick={() => onFocusWavenumber(pk.wavenumber)}
                      className="hover:bg-[var(--accent-soft)] cursor-pointer"
                    >
                      <td className="py-1.5 px-3 font-mono tabular-nums text-slate-400">{idx + 1}</td>
                      <td className="py-1.5 px-3 font-mono tabular-nums font-semibold text-slate-900">
                        {pk.wavenumber.toFixed(1)}
                      </td>
                      <td className="py-1.5 px-3 font-mono tabular-nums text-slate-500">
                        {pk.deltaCm !== undefined
                          ? `${pk.deltaCm >= 0 ? '+' : ''}${pk.deltaCm.toFixed(1)}`
                          : '—'}
                      </td>
                      <td className="py-1.5 px-3 font-mono tabular-nums text-slate-700">
                        {pk.intensity.toFixed(4)}
                      </td>
                      <td className="py-1.5 px-3 font-mono text-[11px] text-slate-700">
                        {pk.groupLabel ?? '—'}
                      </td>
                      <td className="py-1.5 px-3 text-slate-700">
                        {translateSpecText(pk.assignment ?? '—', lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : activeTab === 'integrals' ? (
            activeSpectrum.integrals.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">
                {t(
                  `Нет вычисленных площадей для «${activeSpectrum.name}». Включите инструмент «Площадь» на панели графика и выделите полосу мышью.`,
                  `No integrated regions for "${activeSpectrum.name}". Select the "Area" tool in the plot toolbar and drag across a band.`
                )}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-1.5 px-3 font-medium">{t('Диапазон (см⁻¹)', 'Range (cm⁻¹)')}</th>
                    <th className="py-1.5 px-3 font-medium">{t('Максимум (см⁻¹)', 'Peak Max (cm⁻¹)')}</th>
                    <th className="py-1.5 px-3 font-medium">{t('Чистая площадь', 'Net Area')}</th>
                    <th className="py-1.5 px-3 font-medium">{t('Полная площадь', 'Total Area')}</th>
                    <th className="py-1.5 px-3 font-medium">{t('Базовая линия', 'Baseline')}</th>
                    <th className="py-1.5 px-3 font-medium w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeSpectrum.integrals.map((reg) => (
                    <tr key={reg.id} className="hover:bg-slate-50">
                      <td className="py-1.5 px-3 font-mono tabular-nums text-slate-900">
                        {reg.xEnd.toFixed(1)} – {reg.xStart.toFixed(1)}
                      </td>
                      <td className="py-1.5 px-3 font-mono tabular-nums text-slate-700">
                        {reg.peakMaxX.toFixed(1)}
                      </td>
                      <td className="py-1.5 px-3 font-mono tabular-nums font-semibold text-[var(--accent)]">
                        {reg.netArea.toFixed(4)}
                      </td>
                      <td className="py-1.5 px-3 font-mono tabular-nums text-slate-600">
                        {reg.area.toFixed(4)}
                      </td>
                      <td className="py-1.5 px-3 text-slate-600">
                        {reg.baselineMode === 'linear'
                          ? t('Линейная по краям', 'Linear endpoints')
                          : t('До Y = 0', 'To Y = 0')}
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteIntegral(activeSpectrum.id, reg.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          title={t('Удалить интеграл', 'Delete integral')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : activeTab === 'compare' ? (
            comparisonRows.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">
                {t(
                  `Загрузите минимум 2 спектра (или добавьте эталон из «Базы соединений»), чтобы рассчитать индекс сходства HQI и коэффициент корреляции Пирсона относительно «${activeSpectrum.name}».`,
                  `Load at least 2 spectra (or add a reference from the Compound Library) to compute HQI similarity and Pearson correlation against "${activeSpectrum.name}".`
                )}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-1.5 px-3 font-medium">
                      {t(
                        `Сравниваемый спектр (эталон: ${activeSpectrum.name})`,
                        `Compared Spectrum (reference: ${activeSpectrum.name})`
                      )}
                    </th>
                    <th className="py-1.5 px-3 font-medium">HQI (%)</th>
                    <th className="py-1.5 px-3 font-medium">{t('Пирсон r', 'Pearson r')}</th>
                    <th className="py-1.5 px-3 font-medium">RMSE</th>
                    <th className="py-1.5 px-3 font-medium">{t('Точек перекрытия', 'Overlap Points')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {comparisonRows.map(({ target, metrics }) => (
                    <tr key={target.id} className="hover:bg-slate-50">
                      <td className="py-1.5 px-3 font-medium text-slate-900 flex items-center gap-2">
                        <span className="inline-block h-2.5 w-2.5 shrink-0" style={{ backgroundColor: target.color }} />
                        <span className="truncate">{target.name}</span>
                      </td>
                      <td className="py-1.5 px-3 font-mono tabular-nums font-semibold text-slate-900">
                        {metrics.hqi.toFixed(2)}%
                      </td>
                      <td className="py-1.5 px-3 font-mono tabular-nums text-slate-700">
                        {metrics.pearsonR.toFixed(4)}
                      </td>
                      <td className="py-1.5 px-3 font-mono tabular-nums text-slate-600">
                        {metrics.rmse.toFixed(4)}
                      </td>
                      <td className="py-1.5 px-3 font-mono tabular-nums text-slate-500">
                        {metrics.overlapPoints}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : (
            /* METADATA & HISTORY */
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 h-full">
              <div className="p-3 overflow-auto">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-semibold text-slate-900">
                    {t('Параметры файла и прибора', 'File & Instrument Metadata')}
                  </h4>
                  {activeSpectrum.rawA2R && (
                    <button
                      type="button"
                      onClick={() => onOpenA2RInspector(activeSpectrum.id)}
                      className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      {t('Открыть Инспектор .a2r', 'Open .a2r Inspector')}
                    </button>
                  )}
                </div>
                <dl className="grid grid-cols-[150px_1fr] gap-y-1 text-xs">
                  {Object.entries(activeSpectrum.metadata).map(([k, v]) => (
                    <React.Fragment key={k}>
                      <dt className="text-slate-500 pr-2 truncate">{k}</dt>
                      <dd className="font-mono text-slate-800 break-all">{v}</dd>
                    </React.Fragment>
                  ))}
                </dl>
              </div>

              <div className="p-3 overflow-auto">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-semibold text-slate-900">
                    {t(
                      `История обработки (${activeSpectrum.history.length})`,
                      `Processing History (${activeSpectrum.history.length})`
                    )}
                  </h4>
                  {activeSpectrum.history.length > 0 && (
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onUndoSpectrum(activeSpectrum.id)}
                        className="text-xs text-slate-700 hover:text-slate-900 underline cursor-pointer"
                      >
                        {t('Отменить последний', 'Undo Last')}
                      </button>
                      <button
                        type="button"
                        onClick={() => onResetSpectrum(activeSpectrum.id)}
                        className="text-xs text-rose-600 hover:underline cursor-pointer"
                      >
                        {t('Сбросить к оригиналу', 'Reset to Raw')}
                      </button>
                    </div>
                  )}
                </div>
                {activeSpectrum.history.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {t('Исходный спектр без изменений.', 'Unmodified original spectrum.')}
                  </p>
                ) : (
                  <ol className="space-y-1 text-xs">
                    {activeSpectrum.history.map((step, i) => (
                      <li key={step.id} className="flex items-center justify-between text-slate-700">
                        <span>
                          <span className="font-mono text-slate-400 mr-2">{i + 1}.</span>
                          {step.label}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {new Date(step.timestamp).toLocaleTimeString(lang === 'en' ? 'en-US' : 'ru-RU', {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Copy, Check, Trash2 } from 'lucide-react';
import type { BottomTab, Spectrum, ViewBounds } from '../core/types';
import { compareSpectraMetrics } from '../core/math/spectralMath';

interface BottomAnalysisTrayProps {
  spectra: Spectrum[];
  activeSpectrum: Spectrum | null;
  activeTab: BottomTab;
  onTabChange: (tab: BottomTab) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  currentBounds: ViewBounds;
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
  onFocusWavenumber,
  onDeleteIntegral,
  onUndoSpectrum,
  onResetSpectrum,
  onOpenA2RInspector,
}) => {
  const [copied, setCopied] = useState(false);
  const [compareUseZoomRange, setCompareUseZoomRange] = useState(false);
  const [compareUseDeriv, setCompareUseDeriv] = useState(false);

  const peaksCount = activeSpectrum?.peaks.length ?? 0;
  const integralsCount = activeSpectrum?.integrals.length ?? 0;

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
    const header = 'Wavenumber (cm-1)\tIntensity\tProminence\tAssignment';
    const rows = activeSpectrum.peaks.map(
      (p) => `${p.wavenumber.toFixed(1)}\t${p.intensity.toFixed(4)}\t${p.prominence.toFixed(4)}\t${p.assignment ?? ''}`
    );
    navigator.clipboard?.writeText([header, ...rows].join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <section
      className={`border-t border-slate-200 bg-white flex flex-col shrink-0 transition-none ${
        collapsed ? 'h-9' : 'h-[224px]'
      }`}
    >
      {/* Tray Header Bar */}
      <div className="h-9 px-3 bg-[#F1F5F9] border-b border-slate-200 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1 h-full">
          {(
            [
              { id: 'peaks', label: `Пики (${peaksCount})` },
              { id: 'integrals', label: `Интегралы (${integralsCount})` },
              { id: 'compare', label: `Сравнение HQI (${Math.max(0, spectra.length - 1)})` },
              { id: 'metadata', label: 'Метаданные и история' },
            ] as const
          ).map((t) => {
            const active = activeTab === t.id && !collapsed;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  onTabChange(t.id);
                  if (collapsed) onToggleCollapsed();
                }}
                className={`h-full px-3 text-xs font-medium border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-[var(--accent)] border-[var(--accent)]'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3">
          {!collapsed && activeTab === 'peaks' && peaksCount > 0 && (
            <button
              type="button"
              onClick={copyPeaksTable}
              className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[var(--accent)]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Скопировано' : 'Копировать таблицу'}
            </button>
          )}
          {!collapsed && activeTab === 'compare' && (
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={compareUseZoomRange}
                  onChange={(e) => setCompareUseZoomRange(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Только видимый диапазон
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={compareUseDeriv}
                  onChange={(e) => setCompareUseDeriv(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                По 1-й производной
              </label>
            </div>
          )}
          <button
            type="button"
            onClick={onToggleCollapsed}
            title={collapsed ? 'Развернуть аналитический лоток' : 'Свернуть'}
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
            <div className="p-4 text-xs text-slate-500">
              Выберите или загрузите спектр для просмотра пиков, площадей и метаданных прибора.
            </div>
          ) : activeTab === 'peaks' ? (
            activeSpectrum.peaks.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">
                Пики для «{activeSpectrum.name}» еще не определены. Откройте вкладку «Пики» в левой панели и нажмите «Найти пики».
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-1.5 px-3 font-medium">#</th>
                    <th className="py-1.5 px-3 font-medium">ν (см⁻¹)</th>
                    <th className="py-1.5 px-3 font-medium">Интенсивность ({activeSpectrum.yUnit})</th>
                    <th className="py-1.5 px-3 font-medium">Выраженность</th>
                    <th className="py-1.5 px-3 font-medium">Вероятная функциональная группа</th>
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
                      <td className="py-1.5 px-3 font-mono tabular-nums text-slate-700">
                        {pk.intensity.toFixed(4)}
                      </td>
                      <td className="py-1.5 px-3 font-mono tabular-nums text-slate-600">
                        {pk.prominence.toFixed(4)}
                      </td>
                      <td className="py-1.5 px-3 text-slate-700">{pk.assignment ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : activeTab === 'integrals' ? (
            activeSpectrum.integrals.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">
                Нет вычисленных площадей для «{activeSpectrum.name}». Включите инструмент «Интегрировать» на панели графика и выделите полосу мышью.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-1.5 px-3 font-medium">Диапазон (см⁻¹)</th>
                    <th className="py-1.5 px-3 font-medium">Максимум (см⁻¹)</th>
                    <th className="py-1.5 px-3 font-medium">Чистая площадь</th>
                    <th className="py-1.5 px-3 font-medium">Полная площадь</th>
                    <th className="py-1.5 px-3 font-medium">Базовая линия</th>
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
                        {reg.baselineMode === 'linear' ? 'Линейная по краям' : 'До Y = 0'}
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteIntegral(activeSpectrum.id, reg.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Удалить интеграл"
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
                Загрузите минимум 2 спектра, чтобы рассчитать индекс сходства HQI и коэффициент корреляции Пирсона относительно активного спектра «{activeSpectrum.name}».
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-1.5 px-3 font-medium">Сравниваемый спектр (эталон: {activeSpectrum.name})</th>
                    <th className="py-1.5 px-3 font-medium">HQI (%)</th>
                    <th className="py-1.5 px-3 font-medium">Пирсон r</th>
                    <th className="py-1.5 px-3 font-medium">RMSE</th>
                    <th className="py-1.5 px-3 font-medium">Точек перекрытия</th>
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
                  <h4 className="text-xs font-semibold text-slate-900">Параметры файла и прибора</h4>
                  {activeSpectrum.rawA2R && (
                    <button
                      type="button"
                      onClick={() => onOpenA2RInspector(activeSpectrum.id)}
                      className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Открыть Инспектор .a2r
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
                    История обработки ({activeSpectrum.history.length})
                  </h4>
                  {activeSpectrum.history.length > 0 && (
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onUndoSpectrum(activeSpectrum.id)}
                        className="text-xs text-slate-700 hover:text-slate-900 underline cursor-pointer"
                      >
                        Отменить последний
                      </button>
                      <button
                        type="button"
                        onClick={() => onResetSpectrum(activeSpectrum.id)}
                        className="text-xs text-rose-600 hover:underline cursor-pointer"
                      >
                        Сбросить к оригиналу
                      </button>
                    </div>
                  )}
                </div>
                {activeSpectrum.history.length === 0 ? (
                  <p className="text-xs text-slate-500">Исходный спектр без изменений.</p>
                ) : (
                  <ol className="space-y-1 text-xs">
                    {activeSpectrum.history.map((step, i) => (
                      <li key={step.id} className="flex items-center justify-between text-slate-700">
                        <span>
                          <span className="font-mono text-slate-400 mr-2">{i + 1}.</span>
                          {step.label}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {new Date(step.timestamp).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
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

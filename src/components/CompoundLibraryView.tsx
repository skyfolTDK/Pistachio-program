import React, { useMemo, useState } from 'react';
import { Search, Plus, Trash2, Check, BookmarkPlus, Layers } from 'lucide-react';
import type { Peak, Spectrum } from '../core/types';
import {
  synthesizeCompoundXY,
  type CompoundCategory,
  type ReferenceCompound,
} from '../core/irDatabase';
import {
  analyzeSpectrumFull,
  buildCustomCompoundFromSpectrum,
  searchByWavenumber,
} from '../core/irAnalyzer';
import {
  translateCompoundCategory,
  translateSpecText,
  useI18n,
} from '../core/i18n';

interface CompoundLibraryViewProps {
  compounds: ReferenceCompound[];
  activeSpectrum: Spectrum | null;
  onLoadReferenceCompound: (compound: ReferenceCompound, switchToSpectra?: boolean) => void;
  onApplyCompoundAssignment: (spectrumId: string, peaks: Peak[], compound: ReferenceCompound) => void;
  onAddCustomCompound: (compound: ReferenceCompound) => void;
  onDeleteCustomCompound: (id: string) => void;
}

const CATEGORIES: ('Все' | CompoundCategory)[] = [
  'Все',
  'Фталонитрилы и нитрилы',
  'Ароматические соединения',
  'Полимеры',
  'Растворители и реагенты',
  'Фармацевтика и кислоты',
  'Пользовательская база',
];

export const CompoundLibraryView: React.FC<CompoundLibraryViewProps> = ({
  compounds,
  activeSpectrum,
  onLoadReferenceCompound,
  onApplyCompoundAssignment,
  onAddCustomCompound,
  onDeleteCustomCompound,
}) => {
  const { lang, t } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');
  const [wavenumberQuery, setWavenumberQuery] = useState('');
  const [category, setCategory] = useState<'Все' | CompoundCategory>('Все');
  const [sortByMatch, setSortByMatch] = useState(true);
  const [selectedId, setSelectedId] = useState<string>(compounds[0]?.id ?? '');

  // Форма добавления активного спектра в пользовательскую базу
  const [showAddForm, setShowAddForm] = useState(false);
  const [newNameRu, setNewNameRu] = useState('');
  const [newFormula, setNewFormula] = useState('');
  const [newCas, setNewCas] = useState('');
  const [newDesc, setNewDesc] = useState('');

  // Расчёт совпадения активного спектра со всеми соединениями базы
  const activeAnalysis = useMemo(() => {
    if (!activeSpectrum) return null;
    return analyzeSpectrumFull(activeSpectrum, compounds, { toleranceCm: 18, assignmentMode: 'auto' });
  }, [activeSpectrum, compounds]);

  const matchById = useMemo(() => {
    const map = new Map<string, NonNullable<typeof activeAnalysis>['compoundMatches'][number]>();
    if (!activeAnalysis) return map;
    for (const m of activeAnalysis.compoundMatches) {
      map.set(m.compound.id, m);
    }
    return map;
  }, [activeAnalysis]);

  const parsedWn = useMemo(() => {
    const cleaned = wavenumberQuery.trim().replace(',', '.');
    if (!cleaned) return null;
    const val = parseFloat(cleaned);
    return Number.isFinite(val) && val >= 400 && val <= 4000 ? val : null;
  }, [wavenumberQuery]);

  const wnSearchResults = useMemo(() => {
    if (parsedWn === null) return null;
    return searchByWavenumber(parsedWn, 18, compounds);
  }, [parsedWn, compounds]);

  const filteredCompounds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = compounds.filter((c) => {
      if (category !== 'Все' && c.category !== category) return false;
      if (q) {
        const hay = `${c.nameRu} ${c.nameEn} ${c.formula} ${c.cas ?? ''} ${c.functionalGroups.join(' ')} ${c.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (parsedWn !== null) {
        const hasNear = c.bands.some((b) => Math.abs(b.center - parsedWn) <= 22);
        if (!hasNear) return false;
      }
      return true;
    });

    if (activeSpectrum && sortByMatch) {
      return [...list].sort(
        (a, b) => (matchById.get(b.id)?.score ?? 0) - (matchById.get(a.id)?.score ?? 0)
      );
    }
    return [...list].sort((a, b) =>
      lang === 'en' ? a.nameEn.localeCompare(b.nameEn, 'en') : a.nameRu.localeCompare(b.nameRu, 'ru')
    );
  }, [compounds, category, searchQuery, parsedWn, activeSpectrum, sortByMatch, matchById, lang]);

  const selectedCompound = useMemo(
    () =>
      filteredCompounds.find((c) => c.id === selectedId) ??
      compounds.find((c) => c.id === selectedId) ??
      filteredCompounds[0] ??
      compounds[0] ??
      null,
    [filteredCompounds, compounds, selectedId]
  );

  const selectedMatch = selectedCompound ? matchById.get(selectedCompound.id) ?? null : null;

  // Синтезированная SVG-кривая для предпросмотра эталона (4000 -> 450 см⁻¹)
  const previewPath = useMemo(() => {
    if (!selectedCompound) return null;
    const { x, y } = synthesizeCompoundXY(selectedCompound, 450, 4000, 710);
    let maxY = 0.01;
    for (let i = 0; i < y.length; i++) if (y[i] > maxY) maxY = y[i];
    const W = 760;
    const H = 210;
    const pad = { top: 24, right: 20, bottom: 32, left: 36 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const mapX = (wn: number) => pad.left + ((4000 - wn) / (4000 - 450)) * plotW;
    const mapY = (val: number) => pad.top + (1 - val / (maxY * 1.12)) * plotH;

    const d: string[] = [];
    for (let i = 0; i < x.length; i++) {
      d.push(`${i === 0 ? 'M' : 'L'}${mapX(x[i]).toFixed(1)},${mapY(y[i]).toFixed(1)}`);
    }

    // Топ-9 самых заметных полос для подписей на мини-графике (без наложений)
    const sortedBands = [...selectedCompound.bands].sort((a, b) => b.height - a.height);
    const labeled: { center: number; px: number; py: number; shortLabel: string }[] = [];
    for (const b of sortedBands) {
      if (b.center < 450 || b.center > 4000) continue;
      const px = mapX(b.center);
      if (labeled.some((l) => Math.abs(l.px - px) < 38)) continue;
      const idx = Math.max(0, Math.min(x.length - 1, Math.round(((b.center - 450) / (4000 - 450)) * (x.length - 1))));
      labeled.push({
        center: b.center,
        px,
        py: mapY(y[idx]),
        shortLabel: b.shortLabel,
      });
      if (labeled.length >= 10) break;
    }

    return { W, H, pad, plotW, plotH, d: d.join(' '), mapX, mapY, labeled };
  }, [selectedCompound]);

  const handleOpenAddForm = () => {
    if (!activeSpectrum) return;
    setNewNameRu(activeSpectrum.name);
    setNewFormula(activeSpectrum.metadata['Формула'] ?? '');
    setNewCas(activeSpectrum.metadata['CAS'] ?? '');
    setNewDesc('');
    setShowAddForm(true);
  };

  const handleSaveCustomCompound = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSpectrum || !activeAnalysis) return;
    const created = buildCustomCompoundFromSpectrum(
      activeSpectrum,
      {
        nameRu: newNameRu,
        formula: newFormula,
        cas: newCas,
        description: newDesc,
      },
      activeAnalysis.assignedPeaks,
      activeAnalysis.predictedGroups
    );
    onAddCustomCompound(created);
    setSelectedId(created.id);
    setShowAddForm(false);
  };

  const handleAssignActiveBySelected = () => {
    if (!activeSpectrum || !selectedCompound) return;
    const res = analyzeSpectrumFull(activeSpectrum, compounds, {
      toleranceCm: 20,
      assignmentMode: selectedCompound.id,
    });
    onApplyCompoundAssignment(activeSpectrum.id, res.assignedPeaks, selectedCompound);
  };

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden bg-[#F8FAFC]">
      {/* Левая колонка: поиск, фильтр по пику см⁻¹, список соединений */}
      <aside className="w-[370px] shrink-0 bg-white border-r border-slate-200 flex flex-col overflow-hidden">
        <div className="p-3 bg-[#F1F5F9] border-b border-slate-200 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-slate-900">
              {t(`База ИК-соединений (${compounds.length})`, `IR Compound Library (${compounds.length})`)}
            </h2>
            {activeSpectrum && (
              <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sortByMatch}
                  onChange={(e) => setSortByMatch(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                {t('По сходству', 'By match')}
              </label>
            )}
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('Название, формула, группа, CAS…', 'Name, formula, group, CAS…')}
              className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-300"
            />
          </div>

          <div className="grid grid-cols-[1fr_118px] gap-1.5">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as 'Все' | CompoundCategory)}
              className="px-2 py-1 text-xs bg-white border border-slate-300 text-slate-800 cursor-pointer"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'Все' ? t('Все', 'All') : translateCompoundCategory(cat, lang)}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={400}
              max={4000}
              step={1}
              value={wavenumberQuery}
              onChange={(e) => setWavenumberQuery(e.target.value)}
              placeholder={t('Пик, см⁻¹', 'Peak, cm⁻¹')}
              title={t(
                'Поиск соединений и групп по волновому числу (например, 2232)',
                'Search compounds and functional groups by wavenumber (e.g. 2232)'
              )}
              className="px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-300"
            />
          </div>
        </div>

        {/* Результаты быстрого поиска функциональных групп по введённому волновому числу */}
        {wnSearchResults && parsedWn !== null && (
          <div className="px-3 py-2 bg-[#F8FAFC] border-b border-slate-200 text-[11px] space-y-1 max-h-36 overflow-y-auto shrink-0">
            <div className="font-semibold text-slate-800 flex items-center justify-between">
              <span>
                {t(
                  `Группы вблизи ${Math.round(parsedWn)} ± 18 см⁻¹`,
                  `Groups near ${Math.round(parsedWn)} ± 18 cm⁻¹`
                )}
              </span>
              <button
                type="button"
                onClick={() => setWavenumberQuery('')}
                className="text-slate-500 hover:text-slate-900 underline cursor-pointer"
              >
                {t('Сброс', 'Reset')}
              </button>
            </div>
            {wnSearchResults.groups.length === 0 ? (
              <div className="text-slate-500">
                {t(
                  'Характеристических групп в этом окне не найдено.',
                  'No characteristic groups found in this window.'
                )}
              </div>
            ) : (
              wnSearchResults.groups.slice(0, 6).map((g, i) => (
                <div key={`${g.rule.id}-${i}`} className="flex items-baseline justify-between gap-2 text-slate-700">
                  <span className="truncate">
                    <span className="font-mono font-semibold text-slate-900 mr-1.5">{g.rule.formula}</span>
                    {translateSpecText(g.band.vibration, lang)}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 shrink-0 tabular-nums">
                    {g.band.min}–{g.band.max}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {/* Список соединений */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filteredCompounds.length === 0 ? (
            <div className="p-4 text-xs text-slate-500">
              {t('По текущему фильтру соединения не найдены.', 'No compounds match the current filter.')}
            </div>
          ) : (
            filteredCompounds.map((c) => {
              const selected = selectedCompound?.id === c.id;
              const match = matchById.get(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full text-left px-3 py-2.5 transition-colors cursor-pointer ${
                    selected ? 'bg-[var(--accent-soft)]' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`text-xs font-medium truncate ${selected ? 'text-[var(--accent-text)]' : 'text-slate-900'}`}>
                      {lang === 'en' ? c.nameEn : c.nameRu}
                    </span>
                    {match ? (
                      <span
                        className={`font-mono tabular-nums text-[11px] font-semibold shrink-0 ${
                          match.score >= 70
                            ? 'text-emerald-700'
                            : match.score >= 45
                              ? 'text-slate-800'
                              : 'text-slate-400'
                        }`}
                      >
                        {match.score}%
                      </span>
                    ) : (
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">{c.formula}</span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                    {c.formula} · {c.functionalGroups.slice(0, 3).join(' · ')}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Кнопка сохранения текущего спектра в пользовательскую базу */}
        <div className="p-2.5 border-t border-slate-200 bg-[#F8FAFC] shrink-0">
          {!showAddForm ? (
            <button
              type="button"
              disabled={!activeSpectrum}
              onClick={handleOpenAddForm}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <BookmarkPlus className="h-3.5 w-3.5 text-[var(--accent)]" />
              {activeSpectrum
                ? t(
                    `Сохранить «${activeSpectrum.name.slice(0, 22)}» в базу`,
                    `Save “${activeSpectrum.name.slice(0, 22)}” to library`
                  )
                : t('Загрузите спектр, чтобы сохранить в базу', 'Load a spectrum to save to library')}
            </button>
          ) : (
            <form onSubmit={handleSaveCustomCompound} className="space-y-2 text-xs">
              <div className="font-semibold text-slate-900">
                {t('Добавить спектр в базу', 'Add spectrum to library')}
              </div>
              <input
                type="text"
                required
                value={newNameRu}
                onChange={(e) => setNewNameRu(e.target.value)}
                placeholder={t('Название соединения', 'Compound name')}
                className="w-full px-2 py-1 text-xs border border-slate-300 bg-white"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={newFormula}
                  onChange={(e) => setNewFormula(e.target.value)}
                  placeholder={t('Формула (напр. C20H12N2)', 'Formula (e.g. C20H12N2)')}
                  className="px-2 py-1 text-xs border border-slate-300 bg-white"
                />
                <input
                  type="text"
                  value={newCas}
                  onChange={(e) => setNewCas(e.target.value)}
                  placeholder={t('CAS (опц.)', 'CAS (opt.)')}
                  className="px-2 py-1 text-xs border border-slate-300 bg-white"
                />
              </div>
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder={t('Краткое примечание', 'Short note')}
                className="w-full px-2 py-1 text-xs border border-slate-300 bg-white"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  className="flex-1 py-1 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] cursor-pointer"
                >
                  {t('Сохранить', 'Save')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-2.5 py-1 text-xs border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {t('Отмена', 'Cancel')}
                </button>
              </div>
            </form>
          )}
        </div>
      </aside>

      {/* Правая область: карточка соединения, предпросмотр эталонного спектра и таблица полос */}
      <main className="flex-1 min-w-0 overflow-y-auto p-5">
        {!selectedCompound ? (
          <div className="text-sm text-slate-500">
            {t('Выберите соединение в списке слева.', 'Select a compound from the list on the left.')}
          </div>
        ) : (
          <div className="max-w-5xl space-y-5">
            {/* Шапка карточки соединения */}
            <div className="bg-white border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="text-xs text-slate-500">
                    {translateCompoundCategory(selectedCompound.category, lang)}
                    {selectedCompound.cas ? ` · CAS ${selectedCompound.cas}` : ''}
                    {selectedMatch
                      ? t(
                          ` · Сходство с активным: ${selectedMatch.score}% (HQI ${selectedMatch.spectralHqi}%)`,
                          ` · Match with active: ${selectedMatch.score}% (HQI ${selectedMatch.spectralHqi}%)`
                        )
                      : ''}
                  </div>
                  <h1 className="text-lg font-semibold text-slate-900 leading-snug">
                    {lang === 'en' ? selectedCompound.nameEn : selectedCompound.nameRu}{' '}
                    <span className="font-mono text-sm font-normal text-slate-500 ml-1">
                      {selectedCompound.formula}
                    </span>
                  </h1>
                  <div className="text-xs text-slate-500">
                    {lang === 'en' ? selectedCompound.nameRu : selectedCompound.nameEn} ·{' '}
                    {t('Группы:', 'Groups:')} {selectedCompound.functionalGroups.join(', ')}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onLoadReferenceCompound(selectedCompound, true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {t('Загрузить на график', 'Load on Plot')}
                  </button>
                  {activeSpectrum && (
                    <button
                      type="button"
                      onClick={handleAssignActiveBySelected}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                    >
                      <Layers className="h-3.5 w-3.5 text-[var(--accent)]" />
                      {t(
                        `Отнести пики «${activeSpectrum.name.slice(0, 18)}» по эталону`,
                        `Assign “${activeSpectrum.name.slice(0, 18)}” peaks using ref.`
                      )}
                    </button>
                  )}
                  {selectedCompound.isCustom && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomCompound(selectedCompound.id)}
                      title={t('Удалить из пользовательской базы', 'Delete from custom library')}
                      className="p-1.5 text-slate-500 hover:text-rose-600 border border-slate-300 bg-white cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <p className="text-xs text-slate-700 leading-relaxed">
                {translateSpecText(selectedCompound.description, lang)}
              </p>
            </div>

            {/* Векторный предпросмотр эталонного спектра */}
            {previewPath && (
              <div className="bg-white border border-slate-200 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900">
                    {t(
                      'Эталонный ИК-спектр (Поглощение, 4000 → 450 см⁻¹)',
                      'Reference IR Spectrum (Absorbance, 4000 → 450 cm⁻¹)'
                    )}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {t(
                      `Характеристических полос: ${selectedCompound.bands.length}`,
                      `Characteristic bands: ${selectedCompound.bands.length}`
                    )}
                  </span>
                </div>
                <svg
                  viewBox={`0 0 ${previewPath.W} ${previewPath.H}`}
                  className="w-full h-auto block border border-slate-200 bg-white"
                  role="img"
                  aria-label={t(
                    `Эталонный ИК-спектр ${selectedCompound.nameRu}`,
                    `Reference IR spectrum of ${selectedCompound.nameEn}`
                  )}
                >
                  {/* Вертикальная сетка */}
                  {[3500, 3000, 2500, 2000, 1500, 1000, 500].map((wn) => {
                    const px = previewPath.mapX(wn);
                    return (
                      <g key={wn}>
                        <line
                          x1={px}
                          y1={previewPath.pad.top}
                          x2={px}
                          y2={previewPath.pad.top + previewPath.plotH}
                          stroke="#E2E8F0"
                          strokeWidth="1"
                        />
                        <text
                          x={px}
                          y={previewPath.H - 10}
                          textAnchor="middle"
                          fontSize="10.5"
                          fill="#64748B"
                          fontFamily="'IBM Plex Mono', monospace"
                        >
                          {wn}
                        </text>
                      </g>
                    );
                  })}

                  {/* Рамка поля графика */}
                  <rect
                    x={previewPath.pad.left}
                    y={previewPath.pad.top}
                    width={previewPath.plotW}
                    height={previewPath.plotH}
                    fill="none"
                    stroke="#475569"
                    strokeWidth="1.1"
                  />

                  {/* Спектральная кривая */}
                  <path
                    d={previewPath.d}
                    fill="none"
                    stroke="#1E6B3B"
                    strokeWidth="1.65"
                    strokeLinejoin="round"
                  />

                  {/* Подписи главных полос */}
                  {previewPath.labeled.map((lb) => (
                    <g key={lb.center}>
                      <line
                        x1={lb.px}
                        y1={lb.py}
                        x2={lb.px}
                        y2={Math.max(previewPath.pad.top + 12, lb.py - 8)}
                        stroke="#64748B"
                        strokeWidth="0.9"
                      />
                      <text
                        x={lb.px}
                        y={Math.max(previewPath.pad.top + 10, lb.py - 11)}
                        textAnchor="middle"
                        fontSize="9.5"
                        fill="#0F172A"
                        fontFamily="'IBM Plex Mono', monospace"
                      >
                        {lb.center}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
            )}

            {/* Таблица полос и отнесения (Assignment) */}
            <div className="bg-white border border-slate-200 overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F1F5F9] border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900">
                  {t('Характеристические полосы и отнесение (Assignment)', 'Characteristic Bands & Assignments')}
                </span>
                {selectedMatch && activeSpectrum && (
                  <span className="font-mono text-[11px] text-slate-600">
                    {t(
                      `Совпало с «${activeSpectrum.name}»: ${selectedMatch.matchedCount} из ${selectedMatch.totalBands} полос`,
                      `Matched with “${activeSpectrum.name}”: ${selectedMatch.matchedCount} of ${selectedMatch.totalBands} bands`
                    )}
                  </span>
                )}
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2 px-3 font-medium whitespace-nowrap">{t('ν эталон (см⁻¹)', 'ν ref (cm⁻¹)')}</th>
                    <th className="py-2 px-3 font-medium whitespace-nowrap">{t('Инт.', 'Int.')}</th>
                    <th className="py-2 px-3 font-medium whitespace-nowrap">{t('Группа', 'Group')}</th>
                    <th className="py-2 px-3 font-medium">{t('Отнесение колебания', 'Vibrational Assignment')}</th>
                    {selectedMatch && (
                      <th className="py-2 px-3 font-medium whitespace-nowrap">
                        {t('В активном спектре (Δν)', 'In active spectrum (Δν)')}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...selectedCompound.bands]
                    .sort((a, b) => b.center - a.center)
                    .map((b, i) => {
                      const bandMatch = selectedMatch?.bandMatches.find((bm) => bm.refBand.center === b.center);
                      const intensityLabel =
                        b.height >= 1.0 ? 'vs' : b.height >= 0.65 ? 's' : b.height >= 0.35 ? 'm' : 'w';
                      return (
                        <tr key={`${b.center}-${i}`} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {b.center}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                            {intensityLabel}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-800 whitespace-nowrap">
                            {b.group}
                          </td>
                          <td className="py-2 px-3 text-slate-800">{translateSpecText(b.assignment, lang)}</td>
                          {selectedMatch && (
                            <td className="py-2 px-3 font-mono tabular-nums text-[11px] whitespace-nowrap">
                              {bandMatch && bandMatch.expWavenumber !== null && bandMatch.deltaCm !== null ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                  <Check className="h-3 w-3" />
                                  {bandMatch.expWavenumber.toFixed(1)} (
                                  {bandMatch.deltaCm >= 0 ? `+${bandMatch.deltaCm.toFixed(1)}` : bandMatch.deltaCm.toFixed(1)})
                                </span>
                              ) : (
                                <span className="text-slate-400">{t('не найден', 'not found')}</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { X, SlidersHorizontal, Check, Copy } from 'lucide-react';
import type { Spectrum, YUnit } from '../core/types';
import { buildA2RDiagnosticReport, extractCustomA2RCandidate } from '../core/parsers/a2rParser';
import { useI18n } from '../core/i18n';

interface A2RInspectorModalProps {
  spectrum: Spectrum;
  onClose: () => void;
  onApply: (updated: Spectrum) => void;
}

export const A2RInspectorModal: React.FC<A2RInspectorModalProps> = ({
  spectrum,
  onClose,
  onApply,
}) => {
  const { t } = useI18n();
  const inspection = spectrum.rawA2R;
  const [mode, setMode] = useState<'auto' | 'manual'>('auto');
  const [copiedDiag, setCopiedDiag] = useState(false);
  const [selectedCandId, setSelectedCandId] = useState(
    inspection?.selectedCandidateId ?? inspection?.candidates[0]?.id ?? ''
  );

  const initialCand = inspection?.candidates.find((c) => c.id === selectedCandId) ?? inspection?.candidates[0];

  // Manual calibration parameters
  const [streamName, setStreamName] = useState(initialCand?.streamName ?? inspection?.streams[0]?.name ?? '');
  const [byteOffset, setByteOffset] = useState(initialCand?.byteOffset ?? 0);
  const [pointCount, setPointCount] = useState(initialCand?.pointCount ?? 1798);
  const [dtype, setDtype] = useState<'float32' | 'float64' | 'int32'>(
    initialCand?.dtype === 'float64' ? 'float64' : initialCand?.dtype === 'int32' ? 'int32' : 'float32'
  );
  const [endian, setEndian] = useState<'LE' | 'BE'>(initialCand?.endian ?? 'LE');
  const [xStart, setXStart] = useState(Math.round(initialCand?.xStart ?? 650));
  const [xEnd, setXEnd] = useState(Math.round(initialCand?.xEnd ?? 4000));
  const [reverseOrder, setReverseOrder] = useState(false);
  const [yUnit, setYUnit] = useState<YUnit>(initialCand?.yUnit ?? spectrum.yUnit);

  const previewData = useMemo(() => {
    if (!inspection) return null;
    if (mode === 'auto') {
      const c = inspection.candidates.find((cand) => cand.id === selectedCandId);
      return c ? { x: c.x, y: c.y, yUnit: c.yUnit, label: c.label } : null;
    }
    const extracted = extractCustomA2RCandidate(inspection.rawBuffer, {
      containerType: inspection.containerType,
      streamName: streamName || undefined,
      byteOffset,
      pointCount,
      dtype,
      endian,
      xStart,
      xEnd,
      yUnit,
      reverseOrder,
    });
    if (!extracted) return null;
    return {
      x: extracted.x,
      y: extracted.y,
      yUnit,
      label: t(
        `Ручная калибровка (${dtype}, @0x${byteOffset.toString(16)}, ${extracted.x.length} тчк)`,
        `Manual calibration (${dtype}, @0x${byteOffset.toString(16)}, ${extracted.x.length} pts)`
      ),
    };
  }, [
    inspection,
    mode,
    selectedCandId,
    streamName,
    byteOffset,
    pointCount,
    dtype,
    endian,
    xStart,
    xEnd,
    yUnit,
    reverseOrder,
    t,
  ]);

  // Miniature SVG path for live preview
  const previewPath = useMemo(() => {
    if (!previewData || previewData.x.length < 2) return '';
    const { x, y } = previewData;
    const W = 540;
    const H = 170;
    const pad = 12;
    const xMin = x[0];
    const xMax = x[x.length - 1];
    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = 0; i < y.length; i++) {
      if (y[i] < yMin) yMin = y[i];
      if (y[i] > yMax) yMax = y[i];
    }
    const xSpan = xMax - xMin || 1;
    const ySpan = yMax - yMin || 1;
    const step = Math.max(1, Math.floor(x.length / 450));
    const pts: string[] = [];
    for (let i = 0; i < x.length; i += step) {
      // Inverted IR X-axis: high wavenumber left, low right
      const px = pad + (1 - (x[i] - xMin) / xSpan) * (W - pad * 2);
      const py = pad + (1 - (y[i] - yMin) / ySpan) * (H - pad * 2);
      pts.push(`${pts.length === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [previewData]);

  if (!inspection) return null;

  const handleConfirm = () => {
    if (!previewData) return;
    onApply({
      ...spectrum,
      x: previewData.x,
      y: previewData.y,
      yUnit: previewData.yUnit,
      original: {
        x: previewData.x.slice(),
        y: previewData.y.slice(),
        yUnit: previewData.yUnit,
      },
      history: [],
      peaks: [],
      integrals: [],
      metadata: {
        ...spectrum.metadata,
        'Поток .a2r': previewData.label,
      },
      rawA2R: {
        ...inspection,
        selectedCandidateId: mode === 'auto' ? selectedCandId : 'manual-calibrated',
      },
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <div className="bg-white border border-slate-300 w-full max-w-3xl max-h-[90vh] flex flex-col">
        {/* Modal Header */}
        <div className="px-5 py-3.5 bg-[#F1F5F9] border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-slate-900">
              {t('Инспектор потоков .a2r', '.a2r Stream Inspector')} — {inspection.fileName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* File summary line (unboxed metadata) */}
          <div className="text-xs font-mono text-slate-600">
            {t('Контейнер:', 'Container:')}{' '}
            <span className="text-slate-900 font-medium">{inspection.containerType}</span> ·{' '}
            {t('Размер:', 'Size:')}{' '}
            <span className="text-slate-900">
              {(inspection.fileSize / 1024).toFixed(1)} {t('КБ', 'KB')}
            </span>{' '}
            · {t('Найдено потоков:', 'Streams found:')}{' '}
            <span className="text-slate-900">{inspection.streams.length}</span> ·{' '}
            {t('Кандидатов спектра:', 'Spectrum candidates:')}{' '}
            <span className="text-slate-900">{inspection.candidates.length}</span>
          </div>

          {/* Mode tabs */}
          <div className="flex gap-1 p-0.5 bg-slate-100 border border-slate-200 w-fit">
            <button
              type="button"
              onClick={() => setMode('auto')}
              className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                mode === 'auto' ? 'bg-white text-slate-900' : 'text-slate-600'
              }`}
            >
              {t(
                `Авто-обнаруженные потоки (${inspection.candidates.length})`,
                `Auto-detected streams (${inspection.candidates.length})`
              )}
            </button>
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                mode === 'manual' ? 'bg-white text-slate-900' : 'text-slate-600'
              }`}
            >
              {t('Ручная бинарная калибровка', 'Manual binary calibration')}
            </button>
          </div>

          {mode === 'auto' ? (
            <div className="border border-slate-200 divide-y divide-slate-200 max-h-44 overflow-y-auto">
              {inspection.candidates.map((cand) => {
                const active = cand.id === selectedCandId;
                return (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => {
                      setSelectedCandId(cand.id);
                      if (cand.streamName) setStreamName(cand.streamName);
                      setByteOffset(cand.byteOffset);
                      setPointCount(cand.pointCount);
                      setXStart(Math.round(cand.xStart));
                      setXEnd(Math.round(cand.xEnd));
                      setYUnit(cand.yUnit);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      active ? 'bg-[var(--accent-soft)]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 truncate">{cand.label}</div>
                      <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                        {Math.round(cand.xEnd)}–{Math.round(cand.xStart)} {t('см⁻¹', 'cm⁻¹')} · {cand.yUnit} · {cand.notes}
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[var(--accent)] shrink-0">
                      {Math.round(cand.confidence * 100)}%
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border border-slate-200 bg-[#F8FAFC] p-3.5 text-xs">
              {inspection.streams.length > 0 && (
                <div className="col-span-2">
                  <label className="block text-[11px] text-slate-600 mb-1">
                    {t('Поток контейнера', 'Container stream')}
                  </label>
                  <select
                    value={streamName}
                    onChange={(e) => setStreamName(e.target.value)}
                    className="w-full px-2 py-1.5 border border-slate-300 bg-white font-mono text-xs"
                  >
                    {inspection.streams.map((st) => (
                      <option key={st.name} value={st.name}>
                        {st.name} ({st.size} {t('Б', 'B')})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  {t('Смещение (байт)', 'Offset (bytes)')}
                </label>
                <input
                  type="number"
                  min={0}
                  step={4}
                  value={byteOffset}
                  onChange={(e) => setByteOffset(Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="w-full px-2 py-1.5 border border-slate-300 bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  {t('Число точек', 'Point count')}
                </label>
                <input
                  type="number"
                  min={16}
                  max={65536}
                  value={pointCount}
                  onChange={(e) => setPointCount(Math.max(16, parseInt(e.target.value, 10) || 1798))}
                  className="w-full px-2 py-1.5 border border-slate-300 bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  {t('Тип чисел', 'Data type')}
                </label>
                <select
                  value={dtype}
                  onChange={(e) => setDtype(e.target.value as 'float32' | 'float64' | 'int32')}
                  className="w-full px-2 py-1.5 border border-slate-300 bg-white font-mono"
                >
                  <option value="float32">float32 (4 {t('Б', 'B')})</option>
                  <option value="float64">float64 (8 {t('Б', 'B')})</option>
                  <option value="int32">int32 (4 {t('Б', 'B')})</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  {t('Порядок байт', 'Byte order')}
                </label>
                <select
                  value={endian}
                  onChange={(e) => setEndian(e.target.value as 'LE' | 'BE')}
                  className="w-full px-2 py-1.5 border border-slate-300 bg-white font-mono"
                >
                  <option value="LE">Little-Endian</option>
                  <option value="BE">Big-Endian</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  {t('ν мин (см⁻¹)', 'ν min (cm⁻¹)')}
                </label>
                <input
                  type="number"
                  value={xStart}
                  onChange={(e) => setXStart(parseFloat(e.target.value) || 650)}
                  className="w-full px-2 py-1.5 border border-slate-300 bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  {t('ν макс (см⁻¹)', 'ν max (cm⁻¹)')}
                </label>
                <input
                  type="number"
                  value={xEnd}
                  onChange={(e) => setXEnd(parseFloat(e.target.value) || 4000)}
                  className="w-full px-2 py-1.5 border border-slate-300 bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">{t('Ось Y', 'Y Axis')}</label>
                <select
                  value={yUnit}
                  onChange={(e) => setYUnit(e.target.value as YUnit)}
                  className="w-full px-2 py-1.5 border border-slate-300 bg-white font-mono"
                >
                  <option value="Abs">Abs</option>
                  <option value="%T">%T</option>
                  <option value="T">T (0–1)</option>
                  <option value="arb">arb</option>
                </select>
              </div>
              <div className="col-span-2 flex items-end pb-1">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reverseOrder}
                    onChange={(e) => setReverseOrder(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  {t('Отразить направление оси X (инверсия массива)', 'Reverse X-axis direction (invert array)')}
                </label>
              </div>
            </div>
          )}

          {/* Live Curve Preview */}
          <div className="border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-500 mb-2">
              <span>
                {t(
                  'Предпросмотр декодированной кривой (4000 → 400 см⁻¹)',
                  'Decoded curve preview (4000 → 400 cm⁻¹)'
                )}
              </span>
              {previewData && (
                <span className="font-mono tabular-nums text-slate-700">
                  {previewData.x.length} {t('точек', 'pts')} · {Math.round(previewData.x[previewData.x.length - 1])}–
                  {Math.round(previewData.x[0])} {t('см⁻¹', 'cm⁻¹')}
                </span>
              )}
            </div>
            <svg viewBox="0 0 540 170" className="w-full h-40 bg-[#F8FAFC] border border-slate-200">
              {previewPath ? (
                <path d={previewPath} fill="none" stroke="var(--accent)" strokeWidth="1.5" />
              ) : (
                <text x="270" y="88" textAnchor="middle" fontSize="12" fill="#64748B">
                  {t('Нет данных для выбранного смещения', 'No data for selected offset')}
                </text>
              )}
            </svg>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#F8FAFC] border-t border-slate-200 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              const report = buildA2RDiagnosticReport(inspection);
              navigator.clipboard?.writeText(report);
              setCopiedDiag(true);
              setTimeout(() => setCopiedDiag(false), 2000);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
          >
            {copiedDiag ? <Check className="h-3.5 w-3.5 text-[var(--accent)]" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedDiag
              ? t('Дамп скопирован в буфер', 'Dump copied to clipboard')
              : t('Скопировать дамп .a2r', 'Copy .a2r dump')}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
            >
              {t('Отмена', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={!previewData}
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              {t('Применить поток к спектру', 'Apply stream to spectrum')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

import { useState } from 'react';
import writeExcelFile from 'write-excel-file/browser';
import { formatDateTime, unarchiveCard } from '../utils/cardActions';
import { cleanDepartmentName } from '../context/DataContext';
import type { CardAction } from '../utils/cardActions';

interface Props {
  actions: Record<string, CardAction>;
  isManager: boolean;
  onOpenCard: (cardKey: string) => void;
  onChanged: () => Promise<void> | void;
  onClose: () => void;
}

const DATASET_LABELS: Record<string, string> = {
  'tissue-digestion': 'Tissue Digestion',
  'cgt-regenerative-medicine': 'CGT - Regenerative Medicine',
  'cgt-translational': 'CGT - Translational',
  'test-environment': 'Test Environment',
  'microbeads': 'Microbeads',
  'neuroimmunology': 'Neuroimmunology',
  'all': 'Junk (all datasets)',
};

const th: React.CSSProperties = { textAlign: 'left', padding: '8px', borderBottom: '2px solid #e5e7eb', fontSize: '12px' };
const td: React.CSSProperties = { padding: '8px', borderBottom: '1px solid #f3f4f6', fontSize: '12px', verticalAlign: 'top' };

export function ArchiveOverview({ actions, isManager, onOpenCard, onChanged, onClose }: Props) {
  const [search, setSearch] = useState('');
  const [dataset, setDataset] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');

  const archived = Object.values(actions)
    .filter(a => a.status === 'archived')
    .sort((a, b) => (b.flagged_at || '').localeCompare(a.flagged_at || ''));
  const datasets = Array.from(new Set(archived.map(a => a.dataset_tag || ''))).filter(Boolean);
  const q = search.trim().toLowerCase();
  const rows = archived.filter(a =>
    (!dataset || a.dataset_tag === dataset) &&
    (!q || [a.title, a.institution, a.department, a.flagged_by_name].some(v => (v || '').toLowerCase().includes(q)))
  );

  const exportExcel = async () => {
    const head = (labels: string[]) => labels.map(value => ({ value, fontWeight: 'bold' as const }));
    const cell = (v?: string | null) => (v ? v : null);
    const sheetData: any[][] = [
      head(['Institution', 'Department', 'Dataset', 'Publication', 'Archived by', 'Archived at', 'Note']),
      ...archived.map(a => [
        cell(a.institution), cell(cleanDepartmentName(a.department || '')),
        cell(DATASET_LABELS[a.dataset_tag || ''] || a.dataset_tag), cell(a.title),
        cell(a.flagged_by_name), cell(a.flagged_at ? formatDateTime(a.flagged_at) : ''), cell(a.flag_note),
      ]),
    ];
    try {
      await writeExcelFile(sheetData, {
        worker: false,
        columns: sheetData[0].map((_, i) => ({ width: i === 3 ? 60 : i === 0 ? 40 : 22 })),
      } as any).toFile(`sciencemap-archive-${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (e: any) {
      setError(e.message || 'Export failed');
    }
  };

  const restore = async (e: React.MouseEvent, key: string) => {
    e.stopPropagation();
    setBusyKey(key);
    setError('');
    try {
      await unarchiveCard(key);
      await onChanged();
    } catch (err: any) {
      setError(err.message || 'Restore failed');
    } finally {
      setBusyKey('');
    }
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'white', zIndex: 2000, overflowY: 'auto',
      padding: '16px 24px', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <button
          onClick={onClose}
          title="Back"
          aria-label="Back"
          style={{
            width: '34px', height: '34px', display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'white', color: '#111827', border: 'none', borderRadius: '6px', cursor: 'pointer',
            fontSize: '20px', fontWeight: 700, lineHeight: 1,
          }}
        >
          ←
        </button>
        <h2 style={{ margin: 0 }}>📦 Archive overview ({archived.length})</h2>
      </div>

      <div style={{ margin: '16px 0 8px', display: 'flex', gap: '12px', alignItems: 'center', fontSize: '12px' }}>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search title, institution, department…"
          style={{ width: '320px', padding: '5px 8px', fontSize: '12px' }}
        />
        <span>
          Dataset:{' '}
          <select value={dataset} onChange={e => setDataset(e.target.value)}>
            <option value="">All</option>
            {datasets.map(d => <option key={d} value={d}>{DATASET_LABELS[d] || d}</option>)}
          </select>
        </span>
        <button
          onClick={exportExcel}
          title="Download all archived records as Excel"
          style={{
            marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '5px',
            padding: '4px 10px', background: 'white', color: '#4b5563', border: 'none',
            borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 500,
          }}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <rect x="1" y="1" width="14" height="14" rx="2" fill="#16a34a" />
            <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="white" strokeWidth="2" strokeLinecap="round" />
          </svg>
          Download Excel
        </button>
      </div>

      {error && <div style={{ color: '#b91c1c', marginBottom: '8px' }}>{error}</div>}

      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={th}>Institution</th><th style={th}>Department</th><th style={th}>Dataset</th>
            <th style={th}>Publication</th><th style={th}>Archived by</th><th style={th}></th>
          </tr>
        </thead>
        <tbody>
          {rows.map(a => (
            <tr key={a.card_key} onClick={() => onOpenCard(a.card_key)} title="Go to card" style={{ cursor: 'pointer', background: '#f9fafb' }}>
              <td style={td}>{a.institution}</td>
              <td style={td}>{cleanDepartmentName(a.department || '')}</td>
              <td style={td}>{DATASET_LABELS[a.dataset_tag || ''] || a.dataset_tag}</td>
              <td style={td}>
                {a.title}
                {a.flag_note && <div style={{ marginTop: 4, color: '#555' }}><strong>NOTE:</strong> <em>{a.flag_note}</em></div>}
              </td>
              <td style={td}>{a.flagged_by_name} · {formatDateTime(a.flagged_at)}</td>
              <td style={{ ...td, whiteSpace: 'nowrap' }}>
                {isManager && (
                  <button
                    disabled={busyKey === a.card_key}
                    onClick={(e) => restore(e, a.card_key)}
                    style={{ padding: '5px 10px', background: '#2563eb', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', fontWeight: 600 }}
                  >
                    ↺ Restore
                  </button>
                )}
              </td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td style={td} colSpan={6}>No archived records{archived.length ? ' match your search' : ' yet'}.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

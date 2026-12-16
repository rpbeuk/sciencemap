import { useEffect, useState } from 'react';
import writeExcelFile from 'write-excel-file/browser';
import { formatDateTime, loadCardHistory } from '../utils/cardActions';
import { ActionIcon } from './CardActions';
import { cleanDepartmentName } from '../context/DataContext';
import type { CardAction, CardHistoryEntry } from '../utils/cardActions';

interface Props {
  actions: Record<string, CardAction>;
  visibleKeys: Set<string>;
  onOpenCard: (cardKey: string) => void;
  onClose: () => void;
}

type Tab = 'visits' | 'history';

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

export function VisitsOverview({ actions, visibleKeys, onOpenCard, onClose }: Props) {
  const [tab, setTab] = useState<Tab>('visits');
  const [allHistory, setHistory] = useState<CardHistoryEntry[]>([]);
  const history = allHistory.filter(h => visibleKeys.has(h.card_key));
  const [employee, setEmployee] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    loadCardHistory().then(setHistory).catch(e => setError(e.message));
  }, [actions]);

  // All notes for a card, oldest first (history holds every note, including ones added later)
  const notesFor = (key: string) =>
    allHistory.filter(h => h.card_key === key && h.note).slice().reverse();

  const all = Object.values(actions).filter(a => visibleKeys.has(a.card_key));
  const completed = all
    .filter(a => a.status === 'completed' || a.status === 'no_potential')
    .sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || ''));
  const open = all
    .filter(a => a.status === 'flagged')
    .sort((a, b) => (b.flagged_at || '').localeCompare(a.flagged_at || ''));

  const employees = Array.from(new Set(completed.map(a => a.completed_by_name || ''))).filter(Boolean).sort();
  const visibleCompleted = employee ? completed.filter(a => a.completed_by_name === employee) : completed;
  const rows = [...open, ...visibleCompleted];

  const tabButton = (id: Tab, label: string) => (
    <button
      onClick={() => setTab(id)}
      style={{
        padding: '6px 12px',
        border: 'none',
        borderBottom: tab === id ? '3px solid #ea580c' : '3px solid transparent',
        background: 'none',
        cursor: 'pointer',
        fontWeight: tab === id ? 700 : 400,
      }}
    >
      {label}
    </button>
  );

  const exportExcel = async () => {
    const head = (labels: string[]) => labels.map(value => ({ value, fontWeight: 'bold' as const }));
    const cell = (v?: string | null) => (v ? v : null);
    let sheetData: any[][];
    let fileName: string;
    if (tab === 'visits') {
      fileName = 'sciencemap-visits';
      sheetData = [
        head(['Status', 'Institution', 'Department', 'Dataset', 'Publication', 'Flagged by', 'Flagged at', 'Completed by', 'Completed at', 'Note']),
        ...rows.map(a => [
          a.status === 'completed' ? 'Completed' : a.status === 'no_potential' ? 'No potential' : 'Open',
          cell(a.institution), cell(cleanDepartmentName(a.department || '')),
          cell(DATASET_LABELS[a.dataset_tag || ''] || a.dataset_tag), cell(a.title),
          cell(a.flagged_by_name), cell(a.flagged_at ? formatDateTime(a.flagged_at) : ''),
          cell(a.completed_by_name), cell(a.completed_at ? formatDateTime(a.completed_at) : ''),
          cell(notesFor(a.card_key).map(h => `${h.actor_name}: ${h.note}`).join('\n')),
        ]),
      ];
    } else {
      fileName = 'sciencemap-history';
      sheetData = [
        head(['When', 'Action', 'By', 'Institution', 'Publication', 'Note']),
        ...history.map(h => [
          cell(formatDateTime(h.created_at)), h.action, cell(h.actor_name),
          cell(h.institution), cell(h.title), cell(h.note),
        ]),
      ];
    }
    try {
      await writeExcelFile(sheetData, {
        worker: false,
        columns: sheetData[0].map((_, i) => ({ width: i === 4 || i === 3 ? 45 : 22 })),
      } as any).toFile(`${fileName}-${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (e: any) {
      setError(e.message || 'Export failed');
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
        <h2 style={{ margin: 0 }}>Visits overview</h2>
      </div>

      <div style={{ margin: '12px 0', display: 'flex', gap: '4px', borderBottom: '1px solid #e5e7eb' }}>
        {tabButton('visits', `Visits (${open.length} open · ${completed.length} completed)`)}
        {tabButton('history', 'Full history')}
        <button
          onClick={exportExcel}
          title="Download as Excel"
          style={{
            marginLeft: 'auto', alignSelf: 'center', display: 'flex', alignItems: 'center', gap: '5px',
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

      {error && <div style={{ color: '#b91c1c' }}>{error}</div>}

      {tab === 'visits' && (
        <>
          <div style={{ marginBottom: '8px', fontSize: '12px' }}>
            Employee (completed):{' '}
            <select value={employee} onChange={e => setEmployee(e.target.value)}>
              <option value="">All</option>
              {employees.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ ...th, whiteSpace: 'nowrap' }}>Status</th><th style={th}>Institution</th><th style={th}>Department</th>
                <th style={th}>Dataset</th><th style={th}>Publication</th><th style={th}>Flagged by</th>
                <th style={th}>Completed by</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(a => {
                const done = a.status !== 'flagged';
                const np = a.status === 'no_potential';
                return (
                  <tr key={a.card_key} onClick={() => onOpenCard(a.card_key)} title="Go to card" style={{ background: np ? '#fef2f2' : done ? '#f0fdf4' : '#fff7ed', cursor: 'pointer' }}>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{np ? '✗ No potential' : done ? '✓ Completed' : '🎯 Open'}</td>
                    <td style={td}>{a.institution}</td>
                    <td style={td}>{cleanDepartmentName(a.department || '')}</td>
                    <td style={td}>{DATASET_LABELS[a.dataset_tag || ''] || a.dataset_tag}</td>
                    <td style={td}>
                      {a.title}
                      {notesFor(a.card_key).map(h => (
                        <div key={h.id} style={{ marginTop: 4, color: '#555' }}><strong>NOTES:</strong> <em>{h.note}</em> from {h.actor_name} ({new Date(h.created_at).toLocaleDateString('nl-NL', { dateStyle: 'medium' })})</div>
                      ))}
                    </td>
                    <td style={td}>{a.flagged_by_name} · {formatDateTime(a.flagged_at)}</td>
                    <td style={td}>{done ? `${a.completed_by_name} · ${formatDateTime(a.completed_at)}` : ''}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td style={td} colSpan={7}>No flagged visits yet.</td></tr>}
            </tbody>
          </table>
        </>
      )}

      {tab === 'history' && (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={th}>When</th><th style={th}>Action</th><th style={th}>By</th>
              <th style={th}>Institution</th>              <th style={th}>Publication</th>
            </tr>
          </thead>
          <tbody>
            {history.map(h => (
              <tr key={h.id} onClick={() => onOpenCard(h.card_key)} title="Go to card" style={{ cursor: 'pointer' }}>
                <td style={td}>{formatDateTime(h.created_at)}</td>
                <td style={td}><ActionIcon action={h.action} /> {h.action}</td>
                <td style={td}>{h.actor_name}</td>
                <td style={td}>{h.institution}</td>
                <td style={td}>
                  {h.title}
                  {h.note && <div style={{ marginTop: 4, color: '#555' }}><strong>NOTES</strong> from {h.actor_name}: <em>{h.note}</em></div>}
                </td>
              </tr>
            ))}
            {history.length === 0 && <tr><td style={td} colSpan={5}>No history yet.</td></tr>}
          </tbody>
        </table>
      )}
    </div>
  );
}


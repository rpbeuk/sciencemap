import { useEffect, useState } from 'react';
import { formatDateTime, loadCardHistory } from '../utils/cardActions';
import type { CardAction, CardHistoryEntry } from '../utils/cardActions';

interface Props {
  actions: Record<string, CardAction>;
  onClose: () => void;
}

type Tab = 'completed' | 'open' | 'history';

const DATASET_LABELS: Record<string, string> = {
  'tissue-digestion': 'Tissue Digestion',
  'cgt-regenerative-medicine': 'CGT - Regenerative Medicine',
  'cgt-translational': 'CGT - Translational',
};

const th: React.CSSProperties = { textAlign: 'left', padding: '8px', borderBottom: '2px solid #e5e7eb', fontSize: '12px' };
const td: React.CSSProperties = { padding: '8px', borderBottom: '1px solid #f3f4f6', fontSize: '12px', verticalAlign: 'top' };

export function VisitsOverview({ actions, onClose }: Props) {
  const [tab, setTab] = useState<Tab>('completed');
  const [history, setHistory] = useState<CardHistoryEntry[]>([]);
  const [employee, setEmployee] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    loadCardHistory().then(setHistory).catch(e => setError(e.message));
  }, [actions]);

  const all = Object.values(actions);
  const completed = all
    .filter(a => a.status === 'completed')
    .sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || ''));
  const open = all
    .filter(a => a.status === 'flagged')
    .sort((a, b) => (b.flagged_at || '').localeCompare(a.flagged_at || ''));

  const employees = Array.from(new Set(completed.map(a => a.completed_by_name || ''))).filter(Boolean).sort();
  const visibleCompleted = employee ? completed.filter(a => a.completed_by_name === employee) : completed;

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

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'white', zIndex: 2000, overflowY: 'auto',
      padding: '16px 24px', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>Visits overview</h2>
        <button
          onClick={onClose}
          style={{ padding: '6px 12px', background: '#ea580c', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
        >
          ✕ Close
        </button>
      </div>

      <div style={{ margin: '12px 0', display: 'flex', gap: '4px', borderBottom: '1px solid #e5e7eb' }}>
        {tabButton('completed', `Completed visits (${completed.length})`)}
        {tabButton('open', `Open flags (${open.length})`)}
        {tabButton('history', 'Full history')}
      </div>

      {error && <div style={{ color: '#b91c1c' }}>{error}</div>}

      {tab === 'completed' && (
        <>
          <div style={{ marginBottom: '8px', fontSize: '12px' }}>
            Employee:{' '}
            <select value={employee} onChange={e => setEmployee(e.target.value)}>
              <option value="">All</option>
              {employees.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={th}>Completed</th><th style={th}>Employee</th><th style={th}>Institution</th>
                <th style={th}>Department</th><th style={th}>Dataset</th><th style={th}>Publication</th>
                <th style={th}>Flagged by</th><th style={th}>Note</th>
              </tr>
            </thead>
            <tbody>
              {visibleCompleted.map(a => (
                <tr key={a.card_key}>
                  <td style={td}>{formatDateTime(a.completed_at)}</td>
                  <td style={td}>{a.completed_by_name}</td>
                  <td style={td}>{a.institution}</td>
                  <td style={td}>{a.department}</td>
                  <td style={td}>{DATASET_LABELS[a.dataset_tag || ''] || a.dataset_tag}</td>
                  <td style={td}>{a.title}</td>
                  <td style={td}>{a.flagged_by_name} · {formatDateTime(a.flagged_at)}</td>
                  <td style={td}>{a.visit_note}</td>
                </tr>
              ))}
              {visibleCompleted.length === 0 && <tr><td style={td} colSpan={8}>No completed visits yet.</td></tr>}
            </tbody>
          </table>
        </>
      )}

      {tab === 'open' && (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={th}>Flagged</th><th style={th}>Flagged by</th><th style={th}>Institution</th>
              <th style={th}>Department</th><th style={th}>Dataset</th><th style={th}>Publication</th><th style={th}>Note</th>
            </tr>
          </thead>
          <tbody>
            {open.map(a => (
              <tr key={a.card_key}>
                <td style={td}>{formatDateTime(a.flagged_at)}</td>
                <td style={td}>{a.flagged_by_name}</td>
                <td style={td}>{a.institution}</td>
                <td style={td}>{a.department}</td>
                <td style={td}>{DATASET_LABELS[a.dataset_tag || ''] || a.dataset_tag}</td>
                <td style={td}>{a.title}</td>
                <td style={td}>{a.flag_note}</td>
              </tr>
            ))}
            {open.length === 0 && <tr><td style={td} colSpan={7}>No open flags.</td></tr>}
          </tbody>
        </table>
      )}

      {tab === 'history' && (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={th}>When</th><th style={th}>Action</th><th style={th}>By</th>
              <th style={th}>Institution</th><th style={th}>Publication</th><th style={th}>Note</th>
            </tr>
          </thead>
          <tbody>
            {history.map(h => (
              <tr key={h.id}>
                <td style={td}>{formatDateTime(h.created_at)}</td>
                <td style={td}>{h.action}</td>
                <td style={td}>{h.actor_name}</td>
                <td style={td}>{h.institution}</td>
                <td style={td}>{h.title}</td>
                <td style={td}>{h.note}</td>
              </tr>
            ))}
            {history.length === 0 && <tr><td style={td} colSpan={6}>No history yet.</td></tr>}
          </tbody>
        </table>
      )}
    </div>
  );
}

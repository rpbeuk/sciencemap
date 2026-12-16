import { useEffect, useState } from 'react';
import type { User } from '../utils/authClient';
import {
  addNote,
  archiveCard,
  completeCard,
  flagCard,
  formatDateTime,
  getCardKey,
  loadCardHistory,
  noPotentialCard,
  reopenCard,
  unarchiveCards,
  unflagCard,
} from '../utils/cardActions';
import type { CardAction, CardHistoryEntry } from '../utils/cardActions';

interface Props {
  pub: any;
  user: User;
  action?: CardAction;
  archiveKeys?: string[];
  restoreKeys?: string[];
  junkKey?: string;
  onChanged: () => Promise<void> | void;
}

const ACTION_LABELS: Record<string, string> = {
  flagged: 'Flagged',
  unflagged: 'Flag removed',
  completed: 'Visit completed',
  reopened: 'Reopened',
  note: 'Note',
  no_potential: 'No potential',
  archived: 'Flagged as irrelevant',
  unarchived: 'Restored from archive',
};

export const ACTION_ICONS: Record<string, string> = {
  flagged: '🎯',
  unflagged: '🚫',
  completed: '✓',
  reopened: '🎯',
  note: '📝',
  no_potential: '✗',
  archived: '📦',
  unarchived: '↺',
};

export function ActionIcon({ action }: { action: string }) {
  const style = action === 'completed' ? { color: '#16a34a', fontWeight: 900 }
    : action === 'no_potential' ? { color: '#dc2626', fontWeight: 900 }
    : undefined;
  return <span style={style}>{ACTION_ICONS[action]}</span>;
}

const buttonStyle = (bg: string): React.CSSProperties => ({
  padding: '4px 6px',
  whiteSpace: 'nowrap',
  background: bg,
  color: 'white',
  border: 'none',
  borderRadius: '4px',
  cursor: 'pointer',
  fontSize: '10px',
  fontWeight: 600,
});

export function CardStatusBadge({ action, cardKey, restoreKeys, onChanged }: { action?: CardAction; cardKey: string; restoreKeys?: string[]; onChanged: () => Promise<void> | void }) {
  const [hover, setHover] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!action) return null;
  const archived = action.status === 'archived';
  const noPotential = action.status === 'no_potential';
  const done = action.status === 'completed' || noPotential || archived;

  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      await (archived ? unarchiveCards(restoreKeys || [cardKey]) : done ? reopenCard(cardKey) : completeCard(cardKey));
      await onChanged();
    } catch (err: any) {
      alert(err.message || 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{ position: 'absolute', top: '8px', left: '8px', zIndex: 5 }}
    >
      <div
        onClick={toggle}
        style={{
          width: '33px',
          height: '33px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '24px',
          fontWeight: 900,
          lineHeight: 1,
          color: noPotential ? '#dc2626' : archived ? '#6b7280' : '#16a34a',
          cursor: busy ? 'wait' : 'pointer',
          opacity: busy ? 0.6 : 1,
        }}
      >
        {archived ? '📦' : noPotential ? '✗' : done ? '✓' : '🎯'}
      </div>
      {hover && (
        <div
          style={{
            position: 'absolute',
            top: '36px',
            left: 0,
            width: '200px',
            background: '#1f2937',
            color: '#fff',
            borderRadius: '6px',
            padding: '8px',
            fontSize: '10px',
            lineHeight: 1.5,
            boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
          }}
        >
          <div>
            <strong>{archived ? 'Flagged as irrelevant' : 'Flagged'}</strong> by {action.flagged_by_name}
            <br />
            {formatDateTime(action.flagged_at)}
          </div>
          {done && !archived && (
            <div style={{ marginTop: '6px', paddingTop: '6px', borderTop: '1px solid #4b5563' }}>
              <strong>{noPotential ? 'No potential' : 'Visited'}</strong> by {action.completed_by_name}
              <br />
              {formatDateTime(action.completed_at)}
            </div>
          )}
          <div style={{ marginTop: '6px', opacity: 0.7, fontStyle: 'italic' }}>
            {archived ? 'Click symbol to restore' : done ? 'Click symbol to set back to open' : 'Click symbol to mark as visited'}
          </div>
        </div>
      )}
    </div>
  );
}

export function CardActions({ pub, user, action, archiveKeys, restoreKeys, junkKey, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [history, setHistory] = useState<CardHistoryEntry[] | null>(null);
  const [hasHistory, setHasHistory] = useState(false);
  const isManager = user.role === 'manager';
  // A merged card keeps writing to the key its existing status was saved under
  const cardKey = action?.card_key || getCardKey(pub);

  useEffect(() => {
    let cancelled = false;
    loadCardHistory(cardKey)
      .then(h => { if (!cancelled) setHasHistory(h.length > 0); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [cardKey, action?.status]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      setNote('');
      if (history) setHistory(await loadCardHistory(cardKey));
      await onChanged();
    } catch (e: any) {
      setError(e.message || 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const toggleHistory = async () => {
    if (history) return setHistory(null);
    try {
      setHistory(await loadCardHistory(cardKey));
    } catch (e: any) {
      setError(e.message || 'Could not load history');
    }
  };

  const info = {
    cardKey,
    title: pub.title || '',
    institution: pub.crm_level_1 || '',
    department: pub.crm_level_3 || pub.department || '',
    datasetTag: pub.dataset_tag || '',
  };

  const showNoteInput = isManager || !!action;

  if (!isManager && !action && !hasHistory) return null;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px solid #e5e7eb', fontSize: '10px' }}
    >
      {showNoteInput && (
        <div style={{ display: 'flex', gap: '4px', marginBottom: '6px' }}>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={action?.status === 'flagged' ? 'Visit note (optional)' : 'Note (optional)'}
            style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', fontSize: '11px', padding: '4px' }}
          />
          {action && (
            <button
              disabled={busy || !note.trim()}
              title="Save note"
              style={{ ...buttonStyle('#7c3aed'), fontSize: '13px', padding: '2px 8px', opacity: busy || !note.trim() ? 0.5 : 1 }}
              onClick={() => run(() => addNote(cardKey, note))}
            >
              💾
            </button>
          )}
        </div>
      )}

      <div style={{ display: 'flex', gap: '4px', flexWrap: 'nowrap', alignItems: 'center' }}>
        {isManager && !action && (
          <button disabled={busy} style={buttonStyle('#d97706')} onClick={() => run(() => flagCard(info, note))}>
            🚩 Flag
          </button>
        )}
        {isManager && !action && (
          <button
            disabled={busy}
            title='Archive for the datasets that are currently active'
            style={buttonStyle('#6b7280')}
            onClick={() => run(async () => {
              for (const k of archiveKeys?.length ? archiveKeys : [cardKey]) {
                await archiveCard({ ...info, cardKey: k, datasetTag: k.split(':')[0] }, note);
              }
            })}
          >
            📦 Flag as irrelevant
          </button>
        )}
        {isManager && junkKey && (!action || (action.status === 'archived' && action.card_key !== junkKey)) && (
          <button
            disabled={busy}
            title='Archive for all datasets, including future ones'
            style={buttonStyle('#374151')}
            onClick={() => run(() => archiveCard({ ...info, cardKey: junkKey, datasetTag: 'all' }, note))}
          >
            🗑 Flag as junk
          </button>
        )}
        {isManager && action?.status === 'archived' && (
          <button disabled={busy} style={buttonStyle('#2563eb')} onClick={() => run(() => unarchiveCards(restoreKeys || [cardKey], note))}>
            ↺ Restore
          </button>
        )}
        {isManager && action?.status === 'flagged' && (
          <button disabled={busy} style={buttonStyle('#16a34a')} onClick={() => run(() => completeCard(cardKey, note))}>
            ✓ Mark visited
          </button>
        )}
        {isManager && action?.status === 'flagged' && (
          <button disabled={busy} style={buttonStyle('#dc2626')} onClick={() => run(() => noPotentialCard(cardKey, note))}>
            ✗ No potential
          </button>
        )}
        {isManager && action?.status === 'flagged' && (
          <button disabled={busy} title="Remove flag" style={{ ...buttonStyle('#6b7280'), padding: '4px 8px', fontSize: '13px' }} onClick={() => run(() => unflagCard(cardKey, note))}>
            🚫
          </button>
        )}
        {isManager && (action?.status === 'completed' || action?.status === 'no_potential') && (
          <button disabled={busy} style={buttonStyle('#2563eb')} onClick={() => run(() => reopenCard(cardKey, note))}>
            ↺ Reopen
          </button>
        )}
        {(hasHistory || history) && (
          <button style={buttonStyle('#9ca3af')} onClick={toggleHistory}>
            {history ? 'Hide history' : 'History'}
          </button>
        )}
      </div>

      {error && <div style={{ color: '#b91c1c', marginTop: '4px' }}>{error}</div>}

      {history && (
        <div style={{ marginTop: '6px' }}>
          {history.length === 0 && <div style={{ color: '#6b7280' }}>No history yet.</div>}
          {history.map(h => (
            <div key={h.id} style={{ display: 'flex', gap: '6px', alignItems: 'flex-start', padding: '3px 0', borderBottom: '1px dotted #e5e7eb' }}>
              <span style={{ width: '18px', flexShrink: 0, textAlign: 'center', fontSize: '12px' }}>
                <ActionIcon action={h.action} />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>{ACTION_LABELS[h.action]}</strong> · {h.actor_name} · {formatDateTime(h.created_at)}
                {h.note && <div style={{ color: '#6b7280', wordBreak: 'break-word' }}>{h.note}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

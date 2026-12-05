import { useEffect, useState } from 'react';
import type { User } from '../utils/authClient';
import {
  addNote,
  completeCard,
  flagCard,
  formatDateTime,
  getCardKey,
  loadCardHistory,
  reopenCard,
  unflagCard,
} from '../utils/cardActions';
import type { CardAction, CardHistoryEntry } from '../utils/cardActions';

interface Props {
  pub: any;
  user: User;
  action?: CardAction;
  onChanged: () => Promise<void> | void;
}

const ACTION_LABELS: Record<string, string> = {
  flagged: 'Flagged',
  unflagged: 'Flag removed',
  completed: 'Visit completed',
  reopened: 'Reopened',
  note: 'Note',
};

const buttonStyle = (bg: string): React.CSSProperties => ({
  padding: '5px 10px',
  background: bg,
  color: 'white',
  border: 'none',
  borderRadius: '4px',
  cursor: 'pointer',
  fontSize: '11px',
  fontWeight: 600,
});

export function CardStatusBadge({ action, cardKey, onChanged }: { action?: CardAction; cardKey: string; onChanged: () => Promise<void> | void }) {
  const [hover, setHover] = useState(false);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  if (!action) return null;
  const done = action.status === 'completed';

  const saveNote = async () => {
    if (busy || !text.trim()) return;
    setBusy(true);
    try {
      await addNote(cardKey, text);
      setText('');
      await onChanged();
    } catch (err: any) {
      alert(err.message || 'Could not save note');
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      await (done ? reopenCard(cardKey) : completeCard(cardKey));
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
          color: '#16a34a',
          cursor: busy ? 'wait' : 'pointer',
          opacity: busy ? 0.6 : 1,
        }}
      >
        {done ? '✓' : '🎯'}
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
            <strong>Flagged</strong> by {action.flagged_by_name}
            <br />
            {formatDateTime(action.flagged_at)}
            {action.flag_note && <div style={{ opacity: 0.8 }}>{action.flag_note}</div>}
          </div>
          {done && (
            <div style={{ marginTop: '6px', paddingTop: '6px', borderTop: '1px solid #4b5563' }}>
              <strong>Visited</strong> by {action.completed_by_name}
              <br />
              {formatDateTime(action.completed_at)}
              {action.visit_note && <div style={{ opacity: 0.8 }}>{action.visit_note}</div>}
            </div>
          )}
          <div style={{ marginTop: '6px', opacity: 0.7, fontStyle: 'italic' }}>
            {done ? 'Click symbol to set back to open' : 'Click symbol to mark as visited'}
          </div>
          <div style={{ marginTop: '6px', display: 'flex', gap: '4px' }}>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && saveNote()}
              placeholder="Add note…"
              style={{ flex: 1, minWidth: 0, fontSize: '10px', padding: '2px 4px' }}
            />
            <button disabled={busy || !text.trim()} style={buttonStyle('#2563eb')} onClick={saveNote}>
              Save
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function CardActions({ pub, user, action, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [history, setHistory] = useState<CardHistoryEntry[] | null>(null);
  const [hasHistory, setHasHistory] = useState(false);
  const isManager = user.role === 'manager';
  const cardKey = getCardKey(pub);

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

  const showNoteInput = true;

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

      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {isManager && !action && (
          <button disabled={busy} style={buttonStyle('#d97706')} onClick={() => run(() => flagCard(info, note))}>
            🚩 Flag
          </button>
        )}
        {action?.status === 'flagged' && (
          <button disabled={busy} style={buttonStyle('#16a34a')} onClick={() => run(() => completeCard(cardKey, note))}>
            ✓ Mark visited
          </button>
        )}
        {isManager && action?.status === 'flagged' && (
          <button disabled={busy} style={buttonStyle('#6b7280')} onClick={() => run(() => unflagCard(cardKey, note))}>
            Remove flag
          </button>
        )}
        {isManager && action?.status === 'completed' && (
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
            <div key={h.id} style={{ padding: '3px 0', borderBottom: '1px dotted #e5e7eb' }}>
              <strong>{ACTION_LABELS[h.action]}</strong> · {h.actor_name} · {formatDateTime(h.created_at)}
              {h.note && <div style={{ color: '#6b7280' }}>{h.note}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

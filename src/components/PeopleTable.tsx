import { useState } from 'react';
import { Check, Copy, Mail } from 'lucide-react';
import type { Person } from '../context/DataContext';

const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
};

const CopyButton = ({ text, title, label }: { text: string; title: string; label?: string }) => {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      title={title}
      onClick={async (e) => {
        e.stopPropagation();
        await copyText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: '3px', border: 'none', background: 'transparent',
        cursor: 'pointer', padding: '1px 2px', color: done ? '#16a34a' : '#6b7280', fontSize: '9px', flexShrink: 0,
      }}
    >
      {done ? <Check size={11} /> : <Copy size={11} />}
      {label && <span>{done ? 'Copied' : label}</span>}
    </button>
  );
};

export function PeopleTable({ people }: { people: Person[] }) {
  const [open, setOpen] = useState(false);
  if (!people.length) return null;
  const emails = people.map(p => p.email).filter(Boolean) as string[];
  const cell: React.CSSProperties = { padding: '2px 4px 2px 0', verticalAlign: 'top', wordBreak: 'break-word', textAlign: 'left' };
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{ margin: '4px 0 6px', fontSize: '9px', color: '#555', cursor: 'default' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '2px' }}>
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          title={open ? 'Show last author only' : 'Show all authors'}
          style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, fontSize: '10px', color: '#555', textAlign: 'left' }}
        >
          <strong>Last author:</strong> {(people.find(p => p.isLast) || people[people.length - 1]).name || '–'}{' '}
          <span style={{ fontSize: '9px', color: '#888' }}>{open ? '▴' : '▾'} {people.length}</span>
        </button>
      </div>
      {open && (
      <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
        <thead>
          <tr style={{ color: '#888' }}>
            <th style={{ ...cell, width: '34%', fontWeight: 600 }}>Name</th>
            <th style={{ ...cell, fontWeight: 600 }}>Role</th>
            <th style={{ ...cell, width: '44px', fontWeight: 600 }}>
              {emails.length > 0 && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                  <CopyButton text={emails.join('; ')} title={`Copy all ${emails.length} email addresses`} />
                  <a
                    href={`mailto:${emails.join(',')}`}
                    title={`Email all ${emails.length} authors`}
                    onClick={(e) => e.stopPropagation()}
                    style={{ display: 'inline-flex', color: '#6b7280', padding: '1px 2px' }}
                  >
                    <Mail size={11} />
                  </a>
                </span>
              )}
            </th>
          </tr>
        </thead>
        <tbody>
          {people.map((p, i) => (
            <tr key={i} style={{ borderTop: '1px solid #f3f4f6' }}>
              <td style={cell}>{p.name || '–'}{p.isLast ? ' (last)' : ''}</td>
              <td style={cell}>{p.role || '–'}</td>
              <td style={cell}>
                {p.email ? (
                  <span title={p.email} style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                    <CopyButton text={p.email} title={`Copy ${p.email}`} />
                    <a
                      href={`mailto:${p.email}`}
                      title={`Email ${p.email}`}
                      onClick={(e) => e.stopPropagation()}
                      style={{ display: 'inline-flex', color: '#6b7280', padding: '1px 2px' }}
                    >
                      <Mail size={11} />
                    </a>
                  </span>
                ) : '–'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      )}
    </div>
  );
}

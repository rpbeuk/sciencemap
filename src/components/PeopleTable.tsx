import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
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
  if (!people.length) return null;
  const emails = people.map(p => p.email).filter(Boolean) as string[];
  const cell: React.CSSProperties = { padding: '2px 4px 2px 0', verticalAlign: 'top', wordBreak: 'break-word', textAlign: 'left' };
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid #e5e7eb', fontSize: '9px', color: '#555', cursor: 'default' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '2px' }}>
        <strong>People</strong>
        {emails.length > 0 && <CopyButton text={emails.join('; ')} title="Copy all email addresses" label={`Copy all (${emails.length})`} />}
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
        <thead>
          <tr style={{ color: '#888' }}>
            <th style={{ ...cell, width: '28%', fontWeight: 600 }}>Name</th>
            <th style={{ ...cell, width: '32%', fontWeight: 600 }}>Role</th>
            <th style={{ ...cell, fontWeight: 600 }}>Email</th>
          </tr>
        </thead>
        <tbody>
          {people.map((p, i) => (
            <tr key={i} style={{ borderTop: '1px solid #f3f4f6' }}>
              <td style={cell}>{p.name || '–'}</td>
              <td style={cell}>{p.role || '–'}</td>
              <td style={cell}>
                {p.email ? (
                  <span style={{ display: 'inline-flex', alignItems: 'flex-start', gap: '2px' }}>
                    <span style={{ wordBreak: 'break-all' }}>{p.email}</span>
                    <CopyButton text={p.email} title="Copy email address" />
                  </span>
                ) : '–'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

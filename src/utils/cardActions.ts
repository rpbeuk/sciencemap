import { supabase } from './supabaseClient';

export interface CardAction {
  card_key: string;
  status: 'flagged' | 'completed' | 'no_potential' | 'archived';
  title: string | null;
  institution: string | null;
  department: string | null;
  dataset_tag: string | null;
  flagged_by_name: string | null;
  flagged_at: string | null;
  flag_note: string | null;
  completed_by_name: string | null;
  completed_at: string | null;
  visit_note: string | null;
}

export interface CardHistoryEntry {
  id: number;
  card_key: string;
  action: 'flagged' | 'unflagged' | 'completed' | 'reopened' | 'note' | 'no_potential' | 'archived' | 'unarchived';
  actor_name: string | null;
  note: string | null;
  title: string | null;
  institution: string | null;
  department: string | null;
  dataset_tag: string | null;
  created_at: string;
}

export interface CardInfo {
  cardKey: string;
  title: string;
  institution: string;
  department: string;
  datasetTag: string;
}

// Stable id for a card: dataset + PMID, or DOI for papers without a PMID
export const getCardKey = (pub: { dataset_tag?: string; pmid?: number | null; doi?: string | null }) =>
  `${pub.dataset_tag || 'unknown'}:${pub.pmid || pub.doi || ''}`;

// One key for the paper across all datasets (current and future): used by 'flag as junk'
export const getJunkKey = (pub: { pmid?: number | null; doi?: string | null; title?: string }) =>
  `junk:${pub.pmid || pub.doi || pub.title || ''}`;

export async function loadCardActions(): Promise<Record<string, CardAction>> {
  const { data, error } = await supabase.from('sciencemap_card_actions').select('*');
  if (error) throw error;
  return Object.fromEntries((data as CardAction[]).map(a => [a.card_key, a]));
}

export async function loadCardHistory(cardKey?: string): Promise<CardHistoryEntry[]> {
  let query = supabase
    .from('sciencemap_card_history')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(500);
  if (cardKey) query = query.eq('card_key', cardKey);
  const { data, error } = await query;
  if (error) throw error;
  return data as CardHistoryEntry[];
}

const rpc = async (fn: string, args: Record<string, unknown>) => {
  const { error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
};

export const flagCard = (c: CardInfo, note?: string) =>
  rpc('sciencemap_flag_card', {
    p_card_key: c.cardKey,
    p_title: c.title,
    p_institution: c.institution,
    p_department: c.department,
    p_dataset_tag: c.datasetTag,
    p_note: note || null,
  });

export const unflagCard = (cardKey: string, note?: string) =>
  rpc('sciencemap_unflag_card', { p_card_key: cardKey, p_note: note || null });

export const completeCard = (cardKey: string, note?: string) =>
  rpc('sciencemap_complete_card', { p_card_key: cardKey, p_note: note || null });

export const noPotentialCard = (cardKey: string, note?: string) =>
  rpc('sciencemap_no_potential_card', { p_card_key: cardKey, p_note: note || null });

export const archiveCard = (c: CardInfo, note?: string) =>
  rpc('sciencemap_archive_card', {
    p_card_key: c.cardKey,
    p_title: c.title,
    p_institution: c.institution,
    p_department: c.department,
    p_dataset_tag: c.datasetTag,
    p_note: note || null,
  });

export const unarchiveCard = (cardKey: string, note?: string) =>
  rpc('sciencemap_unarchive_card', { p_card_key: cardKey, p_note: note || null });

export const unarchiveCards = async (cardKeys: string[], note?: string) => {
  for (const k of cardKeys) await unarchiveCard(k, note);
};

export const addNote = (cardKey: string, note: string) =>
  rpc('sciencemap_add_note', { p_card_key: cardKey, p_note: note });

export const reopenCard = (cardKey: string, note?: string) =>
  rpc('sciencemap_reopen_card', { p_card_key: cardKey, p_note: note || null });

export const formatDateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short' }) : '';

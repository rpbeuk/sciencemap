-- 8. "No potential": a second way to finalize a flagged card (alongside "completed").
-- Uses the completed_* columns for who/when; reopen sends either final state back to flagged.
alter table public.sciencemap_card_actions drop constraint if exists sciencemap_card_actions_status_check;
alter table public.sciencemap_card_actions add constraint sciencemap_card_actions_status_check
  check (status in ('flagged', 'completed', 'no_potential'));
alter table public.sciencemap_card_history drop constraint if exists sciencemap_card_history_action_check;
alter table public.sciencemap_card_history add constraint sciencemap_card_history_action_check
  check (action in ('flagged', 'unflagged', 'completed', 'reopened', 'note', 'no_potential'));

create or replace function public.sciencemap_no_potential_card(p_card_key text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r public.sciencemap_card_actions; v_name text := public.sciencemap_actor_name();
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  select * into r from public.sciencemap_card_actions where card_key = p_card_key for update;
  if not found or r.status <> 'flagged' then
    raise exception 'Only flagged cards can be marked as no potential';
  end if;
  update public.sciencemap_card_actions
    set status = 'no_potential', completed_by = auth.uid(), completed_by_name = v_name,
        completed_at = now(), visit_note = p_note
    where card_key = p_card_key;
  insert into public.sciencemap_card_history
    (card_key, action, actor_id, actor_name, note, title, institution, department, dataset_tag)
  values (p_card_key, 'no_potential', auth.uid(), v_name, p_note,
          r.title, r.institution, r.department, r.dataset_tag);
end $$;

create or replace function public.sciencemap_reopen_card(p_card_key text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r public.sciencemap_card_actions;
begin
  if auth.uid() is null then
    raise exception 'Not logged in';
  end if;
  select * into r from public.sciencemap_card_actions where card_key = p_card_key for update;
  if not found or r.status not in ('completed', 'no_potential') then
    raise exception 'Only finalized cards can be reopened';
  end if;
  update public.sciencemap_card_actions
    set status = 'flagged', completed_by = null, completed_by_name = null,
        completed_at = null, visit_note = null
    where card_key = p_card_key;
  insert into public.sciencemap_card_history
    (card_key, action, actor_id, actor_name, note, title, institution, department, dataset_tag)
  values (p_card_key, 'reopened', auth.uid(), public.sciencemap_actor_name(), p_note,
          r.title, r.institution, r.department, r.dataset_tag);
end $$;

revoke all on function public.sciencemap_no_potential_card(text, text) from public, anon;
grant execute on function public.sciencemap_no_potential_card(text, text) to authenticated;
notify pgrst, 'reload schema';


-- 9. "Flag as irrelevant": moves an unflagged card to an 'archived' state (hidden by default in the app).
alter table public.sciencemap_card_actions drop constraint if exists sciencemap_card_actions_status_check;
alter table public.sciencemap_card_actions add constraint sciencemap_card_actions_status_check
  check (status in ('flagged', 'completed', 'no_potential', 'archived'));
alter table public.sciencemap_card_history drop constraint if exists sciencemap_card_history_action_check;
alter table public.sciencemap_card_history add constraint sciencemap_card_history_action_check
  check (action in ('flagged', 'unflagged', 'completed', 'reopened', 'note', 'no_potential', 'archived', 'unarchived'));

create or replace function public.sciencemap_archive_card(
  p_card_key text, p_title text, p_institution text, p_department text, p_dataset_tag text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text := public.sciencemap_actor_name();
begin
  if auth.uid() is null or not public.sciencemap_is_manager() then
    raise exception 'Only managers can archive cards';
  end if;
  if exists (select 1 from public.sciencemap_card_actions where card_key = p_card_key) then
    raise exception 'This card already has a status';
  end if;
  insert into public.sciencemap_card_actions
    (card_key, status, title, institution, department, dataset_tag,
     flagged_by, flagged_by_name, flagged_at, flag_note)
  values (p_card_key, 'archived', p_title, p_institution, p_department, p_dataset_tag,
          auth.uid(), v_name, now(), p_note);
  insert into public.sciencemap_card_history
    (card_key, action, actor_id, actor_name, note, title, institution, department, dataset_tag)
  values (p_card_key, 'archived', auth.uid(), v_name, p_note, p_title, p_institution, p_department, p_dataset_tag);
end $$;

create or replace function public.sciencemap_unarchive_card(p_card_key text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r public.sciencemap_card_actions;
begin
  if auth.uid() is null or not public.sciencemap_is_manager() then
    raise exception 'Only managers can restore cards';
  end if;
  select * into r from public.sciencemap_card_actions where card_key = p_card_key for update;
  if not found or r.status <> 'archived' then
    raise exception 'Card is not archived';
  end if;
  delete from public.sciencemap_card_actions where card_key = p_card_key;
  insert into public.sciencemap_card_history
    (card_key, action, actor_id, actor_name, note, title, institution, department, dataset_tag)
  values (p_card_key, 'unarchived', auth.uid(), public.sciencemap_actor_name(), p_note,
          r.title, r.institution, r.department, r.dataset_tag);
end $$;

revoke all on function public.sciencemap_archive_card(text, text, text, text, text, text) from public, anon;
revoke all on function public.sciencemap_unarchive_card(text, text) from public, anon;
grant execute on function public.sciencemap_archive_card(text, text, text, text, text, text) to authenticated;
grant execute on function public.sciencemap_unarchive_card(text, text) to authenticated;
notify pgrst, 'reload schema';

-- ScienceMap: manager flags + employee visit completion + history log
-- Run once in the Supabase SQL editor. Table names are prefixed so they don't
-- clash with other apps (e.g. LeadScanner) that share this Supabase project.

-- 1. Roles. A user without a row is treated as an employee.
create table if not exists public.sciencemap_user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('manager', 'employee')),
  display_name text
);

-- 2. Current status per card (one row per flagged card)
create table if not exists public.sciencemap_card_actions (
  card_key text primary key,            -- "<dataset_tag>:<pmid or doi>"
  status text not null check (status in ('flagged', 'completed')),
  title text,
  institution text,
  department text,
  dataset_tag text,
  flagged_by uuid references auth.users(id),
  flagged_by_name text,
  flagged_at timestamptz,
  flag_note text,
  completed_by uuid references auth.users(id),
  completed_by_name text,
  completed_at timestamptz,
  visit_note text
);

-- 3. Append-only history log
create table if not exists public.sciencemap_card_history (
  id bigint generated always as identity primary key,
  card_key text not null,
  action text not null check (action in ('flagged', 'unflagged', 'completed', 'reopened')),
  actor_id uuid not null references auth.users(id),
  actor_name text,
  note text,
  title text,
  institution text,
  department text,
  dataset_tag text,
  created_at timestamptz not null default now()
);
create index if not exists sciencemap_card_history_card_idx
  on public.sciencemap_card_history (card_key, created_at desc);

-- 4. Row level security: everyone logged in can read, nobody can write directly.
-- All writes go through the functions below, which enforce the rules.
alter table public.sciencemap_user_roles enable row level security;
alter table public.sciencemap_card_actions enable row level security;
alter table public.sciencemap_card_history enable row level security;

drop policy if exists "read own role" on public.sciencemap_user_roles;
create policy "read own role" on public.sciencemap_user_roles
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "read actions" on public.sciencemap_card_actions;
create policy "read actions" on public.sciencemap_card_actions
  for select to authenticated using (true);

drop policy if exists "read history" on public.sciencemap_card_history;
create policy "read history" on public.sciencemap_card_history
  for select to authenticated using (true);

revoke insert, update, delete on public.sciencemap_user_roles from anon, authenticated;
revoke insert, update, delete on public.sciencemap_card_actions from anon, authenticated;
revoke insert, update, delete on public.sciencemap_card_history from anon, authenticated;

-- 5. Helpers
create or replace function public.sciencemap_is_manager()
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from public.sciencemap_user_roles
    where user_id = auth.uid() and role = 'manager'
  );
$$;

create or replace function public.sciencemap_actor_name()
returns text language sql security definer set search_path = public, auth as $$
  select coalesce(
    (select display_name from public.sciencemap_user_roles where user_id = auth.uid()),
    (select raw_user_meta_data->>'name' from auth.users where id = auth.uid()),
    (select email from auth.users where id = auth.uid())
  );
$$;

-- 6. Actions
-- Manager only: flag a card
create or replace function public.sciencemap_flag_card(
  p_card_key text, p_title text, p_institution text, p_department text,
  p_dataset_tag text, p_note text default null
) returns void language plpgsql security definer set search_path = public as $$
declare v_name text := public.sciencemap_actor_name();
begin
  if auth.uid() is null or not public.sciencemap_is_manager() then
    raise exception 'Only managers can flag cards';
  end if;
  if exists (select 1 from public.sciencemap_card_actions where card_key = p_card_key) then
    raise exception 'Card is already flagged';
  end if;
  insert into public.sciencemap_card_actions
    (card_key, status, title, institution, department, dataset_tag,
     flagged_by, flagged_by_name, flagged_at, flag_note)
  values (p_card_key, 'flagged', p_title, p_institution, p_department, p_dataset_tag,
          auth.uid(), v_name, now(), p_note);
  insert into public.sciencemap_card_history
    (card_key, action, actor_id, actor_name, note, title, institution, department, dataset_tag)
  values (p_card_key, 'flagged', auth.uid(), v_name, p_note, p_title, p_institution, p_department, p_dataset_tag);
end $$;

-- Manager only: remove a flag
create or replace function public.sciencemap_unflag_card(p_card_key text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r public.sciencemap_card_actions;
begin
  if auth.uid() is null or not public.sciencemap_is_manager() then
    raise exception 'Only managers can remove flags';
  end if;
  select * into r from public.sciencemap_card_actions where card_key = p_card_key;
  if not found then raise exception 'Card is not flagged'; end if;
  delete from public.sciencemap_card_actions where card_key = p_card_key;
  insert into public.sciencemap_card_history
    (card_key, action, actor_id, actor_name, note, title, institution, department, dataset_tag)
  values (p_card_key, 'unflagged', auth.uid(), public.sciencemap_actor_name(), p_note,
          r.title, r.institution, r.department, r.dataset_tag);
end $$;

-- Any logged-in employee (or manager): mark a flagged card as visited
create or replace function public.sciencemap_complete_card(p_card_key text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r public.sciencemap_card_actions; v_name text := public.sciencemap_actor_name();
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  select * into r from public.sciencemap_card_actions where card_key = p_card_key for update;
  if not found or r.status <> 'flagged' then
    raise exception 'Only flagged cards can be completed';
  end if;
  update public.sciencemap_card_actions
    set status = 'completed', completed_by = auth.uid(), completed_by_name = v_name,
        completed_at = now(), visit_note = p_note
    where card_key = p_card_key;
  insert into public.sciencemap_card_history
    (card_key, action, actor_id, actor_name, note, title, institution, department, dataset_tag)
  values (p_card_key, 'completed', auth.uid(), v_name, p_note,
          r.title, r.institution, r.department, r.dataset_tag);
end $$;

-- Any logged-in user: reopen a completed card (back to flagged). History is kept.
create or replace function public.sciencemap_reopen_card(p_card_key text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r public.sciencemap_card_actions;
begin
  if auth.uid() is null then
    raise exception 'Not logged in';
  end if;
  select * into r from public.sciencemap_card_actions where card_key = p_card_key for update;
  if not found or r.status <> 'completed' then
    raise exception 'Only completed cards can be reopened';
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

revoke all on function public.sciencemap_flag_card(text, text, text, text, text, text) from public, anon;
revoke all on function public.sciencemap_unflag_card(text, text) from public, anon;
revoke all on function public.sciencemap_complete_card(text, text) from public, anon;
revoke all on function public.sciencemap_reopen_card(text, text) from public, anon;
revoke all on function public.sciencemap_is_manager() from public, anon;
revoke all on function public.sciencemap_actor_name() from public, anon;
grant execute on function public.sciencemap_flag_card(text, text, text, text, text, text) to authenticated;
grant execute on function public.sciencemap_unflag_card(text, text) to authenticated;
grant execute on function public.sciencemap_complete_card(text, text) to authenticated;
grant execute on function public.sciencemap_reopen_card(text, text) to authenticated;

-- Any logged-in user: add a note to a flagged/completed card without changing its status
alter table public.sciencemap_card_history drop constraint if exists sciencemap_card_history_action_check;
alter table public.sciencemap_card_history add constraint sciencemap_card_history_action_check
  check (action in ('flagged', 'unflagged', 'completed', 'reopened', 'note'));

create or replace function public.sciencemap_add_note(p_card_key text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.sciencemap_card_actions;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'Note is empty'; end if;
  select * into r from public.sciencemap_card_actions where card_key = p_card_key;
  if not found then raise exception 'Card is not flagged'; end if;
  insert into public.sciencemap_card_history
    (card_key, action, actor_id, actor_name, note, title, institution, department, dataset_tag)
  values (p_card_key, 'note', auth.uid(), public.sciencemap_actor_name(), trim(p_note),
          r.title, r.institution, r.department, r.dataset_tag);
end $$;
revoke all on function public.sciencemap_add_note(text, text) from public, anon;
grant execute on function public.sciencemap_add_note(text, text) to authenticated;
notify pgrst, 'reload schema';

-- Lets a user store their own display name (never touches the role)
create or replace function public.sciencemap_set_my_name(p_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(trim(p_name), '') = '' then return; end if;
  insert into public.sciencemap_user_roles (user_id, role, display_name)
  values (auth.uid(), 'employee', trim(p_name))
  on conflict (user_id) do update set display_name = trim(p_name);
end $$;
revoke all on function public.sciencemap_set_my_name(text) from public, anon;
grant execute on function public.sciencemap_set_my_name(text) to authenticated;

-- 7. Make yourself a manager (replace the e-mail address, run separately):
-- insert into public.sciencemap_user_roles (user_id, role)
--   select id, 'manager' from auth.users where email = 'you@example.com'
--   on conflict (user_id) do update set role = 'manager';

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

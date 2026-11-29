-- DOS AI cloud history (Supabase SQL Editor)
-- Supabase Auth manages password hashing and credentials; passwords are never stored in this table.
create table if not exists public.conversations (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.conversations enable row level security;
drop policy if exists "Users can manage their own DOS AI chats" on public.conversations;
create policy "Users can manage their own DOS AI chats" on public.conversations
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create index if not exists conversations_user_updated_idx on public.conversations (user_id, updated_at desc);

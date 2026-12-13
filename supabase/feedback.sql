-- =========================================================
-- フィードバック(不具合報告・改善要望)
-- 既存の schema.sql を実行済みの場合は、このファイルだけを
-- Supabase の SQL Editor で一度実行してください
-- 集まった内容は Table Editor > feedback で確認できます
-- =========================================================
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users on delete set null,
  category text not null check (category in ('不具合','改善','その他')),
  message text not null check (char_length(message) between 1 and 2000),
  page text check (char_length(page) <= 500),
  user_agent text check (char_length(user_agent) <= 500),
  status text not null default '未対応' check (status in ('未対応','対応中','対応済み','見送り')),
  created_at timestamptz not null default now()
);
create index if not exists feedback_created_idx on public.feedback (created_at desc);
alter table public.feedback enable row level security;
-- 誰でも送信できる(ログイン前の不具合も報告できるように)。
-- ログイン中は本人のIDだけ、未ログインはIDなしで記録する。
-- 閲覧・編集のポリシーは作らないので、内容はSupabaseの管理画面からのみ見られる。
drop policy if exists "anyone can send feedback" on public.feedback;
create policy "anyone can send feedback" on public.feedback for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());

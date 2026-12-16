-- =========================================================
-- 記事の公開範囲(全体公開 / ログインした人のみ / フォロワーのみ)と
-- 承認制のフォロー機能
-- 既存の schema.sql を実行済みの場合は、このファイルだけを
-- Supabase の SQL Editor で一度実行してください(何度実行しても安全です)
-- =========================================================

-- ---------- フォロー(承認制) ----------
create table if not exists public.follows (
  follower_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  followee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved')),
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index if not exists follows_followee_idx on public.follows (followee_id, status);
alter table public.follows enable row level security;

-- 自分が関係するフォローだけ見られる
drop policy if exists "users see own follows" on public.follows;
create policy "users see own follows" on public.follows for select
  using (auth.uid() = follower_id or auth.uid() = followee_id);
-- フォロー申請は自分から、承認待ちの状態でしか作れない
drop policy if exists "users request follow" on public.follows;
create policy "users request follow" on public.follows for insert
  with check (auth.uid() = follower_id and status = 'pending');
-- 承認できるのはフォローされる側だけ
drop policy if exists "followee approves" on public.follows;
create policy "followee approves" on public.follows for update
  using (auth.uid() = followee_id) with check (auth.uid() = followee_id);
-- フォロー解除・申請取り消し(フォローする側)、拒否・フォロワー削除(される側)
drop policy if exists "either side removes" on public.follows;
create policy "either side removes" on public.follows for delete
  using (auth.uid() = follower_id or auth.uid() = followee_id);
-- 承認で書き換えられるのは status だけ
revoke update on public.follows from anon, authenticated;
grant update (status) on public.follows to authenticated;

-- 今ログインしている人が、author の承認済みフォロワーか
create or replace function public.is_follower(author uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.follows
    where follower_id = auth.uid() and followee_id = author and status = 'approved'
  );
$$;
revoke all on function public.is_follower(uuid) from public;
grant execute on function public.is_follower(uuid) to anon, authenticated;

-- ---------- 記事の公開範囲 ----------
alter table public.posts add column if not exists visibility text not null default 'public';
alter table public.posts drop constraint if exists posts_visibility_check;
alter table public.posts add constraint posts_visibility_check
  check (visibility in ('public','members','followers'));

drop policy if exists "published posts are public" on public.posts;
drop policy if exists "posts are readable by their audience" on public.posts;
create policy "posts are readable by their audience" on public.posts for select using (
  auth.uid() = author_id
  or (status = 'published' and (
    visibility = 'public'
    or (visibility = 'members' and auth.uid() is not null)
    or (visibility = 'followers' and public.is_follower(author_id))
  ))
);

-- 読めない限定記事を開いたときの案内用に、公開範囲と書いた人だけを返す
-- (タイトルや本文は返さない)
create or replace function public.post_gate(pid uuid)
returns table (visibility text, author_id uuid, author_name text)
language sql stable security definer set search_path = public as $$
  select p.visibility, p.author_id, pr.display_name
  from public.posts p left join public.profiles pr on pr.id = p.author_id
  where p.id = pid and p.status = 'published';
$$;
revoke all on function public.post_gate(uuid) from public;
grant execute on function public.post_gate(uuid) to anon, authenticated;

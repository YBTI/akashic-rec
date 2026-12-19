-- =========================================================
-- Akashic REC データベース定義
-- Supabase の SQL Editor に貼り付けて一度だけ実行してください
-- =========================================================

-- ---------- プロフィール ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text check (display_name is null or char_length(display_name) <= 20),
  avatar_url text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "profiles are readable by everyone" on public.profiles for select using (true);
create policy "users update own profile" on public.profiles for update using (auth.uid() = id);

-- Googleログイン時に自動でプロフィールを作成
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Googleの名前・写真は公開ページに出さないためコピーしない(表示名はマイページで本人が決める)
  insert into public.profiles (id) values (new.id)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- 記事(下書きと公開記事を同じ表で管理) ----------
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null default '',
  target text not null check (target in ('神様','聖霊様','御心','先生')),
  lead text not null default '',
  blocks jsonb not null default '[]'::jsonb,
  cover_path text,
  toc boolean not null default false,
  mode text not null default 'text' check (mode in ('text','interview')),
  status text not null default 'draft' check (status in ('draft','published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);
create index if not exists posts_published_idx on public.posts (status, published_at desc);
create index if not exists posts_author_idx on public.posts (author_id, updated_at desc);
alter table public.posts enable row level security;
-- 閲覧ポリシーは公開範囲とあわせて、ファイル末尾の「公開範囲とフォロー」で作成
create policy "users insert own posts" on public.posts for insert with check (auth.uid() = author_id);
create policy "users update own posts" on public.posts for update using (auth.uid() = author_id) with check (auth.uid() = author_id);
create policy "users delete own posts" on public.posts for delete using (auth.uid() = author_id);

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists posts_touch on public.posts;
create trigger posts_touch before update on public.posts for each row execute function public.touch_updated_at();

-- ---------- インタビュー記録(本人だけが読める) ----------
create table if not exists public.interviews (
  post_id uuid primary key references public.posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  turns jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.interviews enable row level security;
create policy "users manage own interviews" on public.interviews for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------- AI利用回数の制限 ----------
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users on delete cascade,
  day date not null default current_date,
  count int not null default 0,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;
-- ポリシーは作らない(下の関数からのみ更新)

create or replace function public.consume_ai_quota(daily_limit int)
returns boolean language plpgsql security definer set search_path = public as $$
declare c int;
begin
  if auth.uid() is null then return false; end if;
  insert into public.ai_usage (user_id, day, count) values (auth.uid(), current_date, 1)
  on conflict (user_id, day) do update set count = public.ai_usage.count + 1
  returning count into c;
  return c <= daily_limit;
end $$;
revoke all on function public.consume_ai_quota(int) from public;
grant execute on function public.consume_ai_quota(int) to authenticated;

-- ---------- 画像(Storage) ----------
insert into storage.buckets (id, name, public)
values ('images', 'images', true)
on conflict (id) do nothing;

create policy "users upload images to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "users delete own images" on storage.objects for delete to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- フィードバック(不具合報告・改善要望) ----------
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

-- ---------- 公開範囲とフォロー ----------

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

-- ---------- 記録マップ用:関連ジャンルとキーワード ----------
-- メインジャンルは target 列。関連ジャンルはメインジャンル以外から最大3つ
alter table public.posts add column if not exists related_targets text[] not null default '{}';
alter table public.posts drop constraint if exists posts_related_targets_check;
alter table public.posts add constraint posts_related_targets_check check (
  related_targets <@ array['神様','聖霊様','御心','先生']::text[]
  and not (target = any(related_targets))
  and cardinality(related_targets) <= 3
);
-- キーワード(AIが付ける・本人が編集できる。最大8つ)
alter table public.posts add column if not exists keywords text[] not null default '{}';
alter table public.posts drop constraint if exists posts_keywords_check;
alter table public.posts add constraint posts_keywords_check check (cardinality(keywords) <= 8);

-- =========================================================
-- 記録マップ用:関連ジャンルとキーワード
-- Supabase の SQL Editor に貼り付けて一度だけ実行してください
-- (このあとアプリのコードをプッシュしてください。順番が逆だとトップページが表示できません)
-- =========================================================

-- メインジャンルはこれまでの target 列をそのまま使う
-- 関連ジャンル(メインジャンル以外から最大3つ)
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

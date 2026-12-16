-- =========================================================
-- 表示名(仮名)とプロフィール写真の扱いを変更
-- 既存の schema.sql を実行済みの場合は、このファイルだけを
-- Supabase の SQL Editor で一度実行してください
-- =========================================================

-- 新しく登録した人には、Googleの名前と写真をコピーしない
-- (マイページで自分で表示名を決めるまで「名前非公開のユーザー」と表示される)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id)
  on conflict (id) do nothing;
  return new;
end $$;

-- 表示名は20文字まで(既存のデータはチェックしない)
alter table public.profiles drop constraint if exists profiles_display_name_len;
alter table public.profiles add constraint profiles_display_name_len
  check (display_name is null or char_length(display_name) <= 20) not valid;

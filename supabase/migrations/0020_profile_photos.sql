-- 0020: username, profile photo and cover photo for every user. Safe to run twice; nothing is deleted or changed in existing rows.
--   * profiles.avatar_url / cover_url : a PATH inside the bucket profile-photos, always in the user's own folder ('<user id>/file.jpg').
--   * bucket profile-photos : public read (anyone with the exact link), at most 512 KB, jpeg/webp.
--     A signed-in user can add, see and delete only inside their own folder.
--   * profiles.username : 3-20 of a-z 0-9 _ . , not repeated inside one company. Shown on the profile; login stays by email.
-- Undo: drop the three policies, the index, the three constraints and the three columns; delete the bucket in the dashboard.
alter table profiles add column if not exists avatar_url text;
alter table profiles add column if not exists cover_url text;
alter table profiles add column if not exists username text;

alter table profiles drop constraint if exists profiles_username_shape;
alter table profiles add constraint profiles_username_shape check (username is null or username ~ '^[a-z0-9_.]{3,20}$');
create unique index if not exists profiles_username_company on profiles (company_id, username);

alter table profiles drop constraint if exists profiles_avatar_own;
alter table profiles add constraint profiles_avatar_own check (avatar_url is null or (length(avatar_url) <= 200 and avatar_url like user_id::text || '/%'));
alter table profiles drop constraint if exists profiles_cover_own;
alter table profiles add constraint profiles_cover_own check (cover_url is null or (length(cover_url) <= 200 and cover_url like user_id::text || '/%'));

-- own row only (policy profiles_update_self from 0002); role and active stay closed
grant update (full_name, avatar_url, cover_url, username) on profiles to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', true, 524288, array['image/jpeg', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "profile photos: add own" on storage.objects;
create policy "profile photos: add own" on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "profile photos: see own" on storage.objects;
create policy "profile photos: see own" on storage.objects for select to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "profile photos: delete own" on storage.objects;
create policy "profile photos: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- after 00 stub, 0002 and 0020: a user edits only their own photo and name, never their role.
-- expects: ok rows only; any ERROR before "done" that is not announced is a failure.
\set ON_ERROR_STOP on
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1','p1@t.test'), ('00000000-0000-0000-0000-0000000000a2','p2@t.test') on conflict do nothing;
insert into companies(company_name) values ('Photo Co') on conflict do nothing;
insert into profiles(user_id, company_id, full_name, email, role, is_active)
  select u, (select company_id from companies where company_name='Photo Co' limit 1), n, e, r, true
  from (values ('00000000-0000-0000-0000-0000000000a1'::uuid,'P One','p1@t.test','staff'), ('00000000-0000-0000-0000-0000000000a2'::uuid,'P Two','p2@t.test','staff')) v(u,n,e,r);
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare me uuid := '00000000-0000-0000-0000-0000000000a1'; other uuid := '00000000-0000-0000-0000-0000000000a2'; n int;
begin
  update profiles set avatar_url = me || '/a.jpg', full_name = 'New Name' where user_id = me;
  get diagnostics n = row_count; assert n = 1, 'own photo saves';
  update profiles set avatar_url = other || '/a.jpg' where user_id = other;
  get diagnostics n = row_count; assert n = 0, 'cannot touch another user';
  begin update profiles set cover_url = other || '/c.jpg' where user_id = me; assert false, 'foreign path accepted'; exception when check_violation then null; end;
  begin update profiles set role = 'owner' where user_id = me; assert false, 'role changed'; exception when insufficient_privilege then null; end;
  update profiles set username = 'p.one' where user_id = me;
  begin update profiles set username = 'Bad Name' where user_id = me; assert false, 'bad username accepted'; exception when check_violation then null; end;
  perform set_config('request.jwt.claim.sub', other::text, true); perform set_config('request.jwt.claims', json_build_object('sub', other)::text, true);
  begin update profiles set username = 'p.one' where user_id = other; assert false, 'taken username accepted'; exception when unique_violation then null; end;
  perform set_config('request.jwt.claim.sub', me::text, true); perform set_config('request.jwt.claims', json_build_object('sub', me)::text, true);
  insert into storage.objects(bucket_id, name) values ('profile-photos', me || '/a.jpg');
  begin insert into storage.objects(bucket_id, name) values ('profile-photos', other || '/a.jpg'); assert false, 'foreign folder accepted'; exception when insufficient_privilege then null; end;
  raise notice 'ok profile photos';
end $$;
reset role;

-- Read-only checks for migration 20261204120000_studio_use_render. Everything runs in one transaction that is
-- rolled back; nothing is changed.
--   psql ... < supabase/tests/studio_use_render.test.sql
begin;

do $$
declare
  fn regprocedure := 'public.super_admin_studio_use_render(uuid)'::regprocedure;
  rv regprocedure := 'public.super_admin_studio_review(uuid,text,boolean)'::regprocedure;
  def text := pg_get_functiondef(fn);
begin
  assert (select prosecdef from pg_proc where oid = fn), 'use_render is security definer';
  assert not has_function_privilege('anon', fn, 'execute'), 'anon cannot call use_render';
  assert has_function_privilege('authenticated', fn, 'execute'), 'signed-in users can call it; it checks super admin itself';
  assert position('is_super_admin(auth.uid())' in def) > 0, 'use_render checks super admin';
  assert position('support_approved' in def) > 0, 'use_render records support approval';
  assert position('studio_hero_audit' in def) > 0, 'use_render is audited';
  assert position('coalesce(b.studio_score,0)<6' in pg_get_functiondef(rv)) > 0, 'benchmark approval bar is studio 6';

  -- Without a signed-in super admin it refuses before reading anything.
  begin
    perform public.super_admin_studio_use_render(gen_random_uuid());
    assert false, 'use_render must refuse a caller who is not a super admin';
  exception when others then
    assert sqlerrm like '%Super admin access required%', 'refused for the right reason: ' || sqlerrm;
  end;
end $$;

rollback;

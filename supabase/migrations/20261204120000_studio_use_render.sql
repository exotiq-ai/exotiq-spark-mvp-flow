-- Studio hero v2.11: Exotiq support can use a live studio render that the automatic review rejected.
-- On 2026-12-04 the review rejected good renders (faint floor reflection, visible block wall) and the images
-- were saved but could not be used. studio_promote_job only accepts renders that passed review, so this is a
-- separate, super-admin-only path: same promotion steps, recorded as support-approved and audited.
-- Also: benchmark candidates can be approved from studio score 6 (was 7), the same bar as the live review.
-- Idempotent (create or replace). Apply on the owner's go.

create or replace function public.super_admin_studio_use_render(_job_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare j public.hero_render_jobs; p public.vehicle_photos; tid uuid;
begin
  if not public.is_super_admin(auth.uid()) then raise exception 'Super admin access required'; end if;
  select team_id into tid from public.vehicles where id = (select vehicle_id from public.hero_render_jobs where id = _job_id) for update;
  select * into j from public.hero_render_jobs where id = _job_id for update;
  if j.id is null or tid is distinct from j.team_id then raise exception 'Render not found'; end if;
  if j.archived_at is not null then raise exception 'This render was reset; render again instead'; end if;
  if j.status not in ('failed', 'escalated') then raise exception 'Only a rejected render can be used this way'; end if;
  select * into p from public.vehicle_photos
   where id = j.render_photo_id and vehicle_id = j.vehicle_id and team_id = tid and source = 'studio_render' for update;
  if p.id is null then raise exception 'Render image not found'; end if;
  -- Same promotion as studio_promote_job: one hero, the render visible, the listing image updated.
  update public.vehicle_photos
     set photo_type = 'exterior',
         is_visible = case when source = 'studio_render' then false else is_visible end,
         display_order = case when display_order = 0 then 1 else display_order end
   where vehicle_id = j.vehicle_id and id <> p.id and (photo_type = 'hero' or display_order = 0);
  update public.vehicle_photos set photo_type = 'hero', display_order = 0, is_visible = true where id = p.id;
  update public.vehicles set image_url = coalesce(p.enhanced_url, p.url) where id = j.vehicle_id;
  -- qc_passed stays as the review left it; review_state records who approved it.
  update public.hero_render_jobs set status = 'passed', review_state = 'support_approved', updated_at = now() where id = j.id;
  insert into public.studio_hero_audit (team_id, vehicle_id, actor_id, action, details)
  values (tid, j.vehicle_id, auth.uid(), 'job_support_approved',
          jsonb_build_object('job_id', j.id, 'photo_id', p.id,
                             'review_failures', coalesce(to_jsonb(j.qc_failure_reasons), '[]'::jsonb),
                             'review_notes', j.review_details ->> 'notes'));
end
$function$;

revoke all on function public.super_admin_studio_use_render(uuid) from public, anon;
grant execute on function public.super_admin_studio_use_render(uuid) to authenticated, service_role;

-- Same body as before except the studio score bar (6, was 7).
create or replace function public.super_admin_studio_review(_result_id uuid, _decision text, _same_vehicle boolean default false)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare b public.studio_hero_benchmark_results;
begin
 if not public.is_super_admin(auth.uid()) then raise exception 'Super admin access required'; end if;
 if _decision not in ('approved','rejected') then raise exception 'Invalid review decision'; end if;
 select * into b from public.studio_hero_benchmark_results where id=_result_id for update;
 if b.id is null then raise exception 'Result not found'; end if;
 if _decision='approved' and (b.qc_pass is distinct from true or b.error is not null or b.render_url is null or b.review_details is null or coalesce(b.fidelity_score,0)<8 or coalesce(b.studio_score,0)<6 or cardinality(b.qc_failures)>0) then raise exception 'Required quality checks have not passed'; end if;
 if _decision='approved' and b.reference_kind='example' and not _same_vehicle then raise exception 'Confirm that example references show this exact vehicle'; end if;
 update public.studio_hero_benchmark_results set review_status=_decision,reviewed_by=auth.uid(),reviewed_at=now() where id=_result_id;
 insert into public.studio_hero_audit(team_id,vehicle_id,actor_id,action,details) values(b.team_id,b.vehicle_id,auth.uid(),'candidate_'||_decision,jsonb_build_object('result_id',_result_id,'same_vehicle_confirmed',_same_vehicle));
end $function$;

-- A member can hold each numbered slot once. Existing decisions have no slot.
alter table public.reviews add column superlike_slot smallint
  check (superlike_slot between 1 and 3 and state='liked' or superlike_slot is null);
create unique index reviews_member_superlike_slot on public.reviews (membership_id,superlike_slot)
  where superlike_slot is not null;
alter table public.review_events drop constraint review_events_action_check,
  add constraint review_events_action_check check (action in ('like','superlike','unsuperlike','dislike','skip','clear','undo'));

create or replace function public.apply_review(p_household uuid,p_applicant uuid,p_operation uuid,
  p_action text,p_surface text,p_expected_event bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.memberships; old public.reviews; last_swipe public.review_events;
  new_slot smallint; new_state text; new_order bigint; new_date timestamptz; event_id bigint; reversed bigint;
begin
  select * into m from public.memberships
  where household_id=p_household and user_id=auth.uid() and active for update;
  if not found then raise exception 'Membership required' using errcode='42501'; end if;
  if exists(select 1 from public.review_events where membership_id=m.id and operation_id=p_operation) then
    return jsonb_build_object('status','saved');
  end if;
  if p_surface not in ('swipe','my_decisions') or p_action not in ('like','superlike','dislike','skip','clear','unsuperlike','undo')
    or (p_action in ('skip','undo') and p_surface<>'swipe') or (p_action in ('clear','unsuperlike') and p_surface<>'my_decisions')
    then raise exception 'Invalid review action'; end if;
  if p_action='undo' then
    select * into last_swipe from public.review_events where membership_id=m.id and surface='swipe' order by id desc limit 1;
    if last_swipe.id is null or last_swipe.id is distinct from p_expected_event or last_swipe.action not in ('like','superlike','dislike','skip') then
      return jsonb_build_object('status','conflict'); end if;
    p_applicant := last_swipe.applicant_id;
  end if;
  if not exists(select 1 from public.applicants where id=p_applicant and household_id=p_household)
    then raise exception 'Applicant outside household' using errcode='42501'; end if;
  select * into old from public.reviews where membership_id=m.id and applicant_id=p_applicant;
  if old.last_event_id is distinct from p_expected_event or
    (p_action<>'undo' and p_surface='swipe' and coalesce(old.state,'undecided')<>'undecided') or
    (p_action='unsuperlike' and old.superlike_slot is null) or
    (p_surface='my_decisions' and coalesce(old.state,'undecided')='undecided')
    then return jsonb_build_object('status','conflict'); end if;
  new_state := case p_action when 'like' then 'liked' when 'superlike' then 'liked' when 'unsuperlike' then 'liked' when 'dislike' then 'disliked' else 'undecided' end;
  if p_action='superlike' then
    new_slot := old.superlike_slot;
    if new_slot is null then
      select slot into new_slot from generate_series(1,3) slot
        where not exists (select 1 from public.reviews where membership_id=m.id and superlike_slot=slot)
        order by slot limit 1;
      if new_slot is null then return jsonb_build_object('status','conflict'); end if;
    end if;
  end if;
  if p_action='undo' then
    -- Only an undecided card can be swiped; undo never needs to reacquire a star.
    new_state := coalesce(last_swipe.previous_state,'undecided');
    new_order := last_swipe.previous_queue_order_override;
    new_date := last_swipe.previous_decided_at;
    reversed := last_swipe.id;
  elsif p_action in ('skip','clear') then
    new_order := nextval('public.queue_position');
  elsif old.state='liked' and p_action in ('superlike','unsuperlike') then
    new_date := old.decided_at;
  else
    new_date := clock_timestamp();
  end if;
  insert into public.review_events (household_id,membership_id,applicant_id,operation_id,action,surface,
    previous_state,previous_queue_order_override,previous_decided_at,resulting_state,reverses_event_id)
    values (p_household,m.id,p_applicant,p_operation,p_action,p_surface,old.state,old.queue_order_override,
      old.decided_at,new_state,reversed) returning id into event_id;
  insert into public.reviews (household_id,membership_id,applicant_id,state,superlike_slot,queue_order_override,decided_at,last_event_id)
    values(p_household,m.id,p_applicant,new_state,new_slot,new_order,new_date,event_id)
    on conflict(membership_id,applicant_id) do update set state=excluded.state,superlike_slot=excluded.superlike_slot,
      queue_order_override=excluded.queue_order_override,decided_at=excluded.decided_at,last_event_id=excluded.last_event_id;
  return jsonb_build_object('status','saved');
end $$;

create or replace function public.review_state(p_household uuid, p_view text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member public.memberships; result jsonb; undo_target bigint;
begin
  select * into member from public.memberships
    where household_id=p_household and user_id=auth.uid() and active;
  if not found then raise exception 'Membership required' using errcode='42501'; end if;
  if p_view not in ('swipe','liked','disliked','dashboard') then raise exception 'Unknown view'; end if;
  select id into undo_target from public.review_events
    where membership_id=member.id and surface='swipe' order by id desc limit 1;
  with active_votes as (
    select r.*, m.display_name from public.reviews r join public.memberships m on m.id=r.membership_id
    where r.household_id=p_household and m.active and r.state in ('liked','disliked')
  ), totals as (
    select applicant_id, count(*) filter (where state='liked') likes,
      count(*) filter (where state='disliked') dislikes,
      count(superlike_slot) superlikes,
      count(*) filter (where membership_id<>member.id) others_votes,
      jsonb_agg(jsonb_build_object('name',display_name,'state',state,'superliked',superlike_slot is not null) order by display_name,membership_id) votes
    from active_votes group by applicant_id
  ), cards as (
    select a.id,a.display_name,a.age,a.work_or_studies,a.summary,a.show_female_tag,l.source,
      a.first_accepted_received_at received_at,
      coalesce(r.state,'undecided') state,r.last_event_id,r.decided_at,
      r.superlike_slot is not null superliked,coalesce(t.superlikes,0) superlikes,
      case when latest.action='undo' and latest.id=undo_target then 0 else
        coalesce(r.queue_order_override,a.queue_order) end position,
      coalesce(t.likes,0) likes,coalesce(t.dislikes,0) dislikes,coalesce(t.others_votes,0) others_votes,
      case when r.state in ('liked','disliked') then coalesce(t.votes,'[]') end named_votes,
      coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'body_text',b.body_text,'received_at',b.received_at,'has_attachment',b.has_attachment) order by b.received_at,b.id)
        from public.application_messages b where b.applicant_id=a.id), '[]') messages
    from public.applicants a join public.listings l on l.id=a.listing_id
    left join totals t on t.applicant_id=a.id
    left join public.reviews r on r.applicant_id=a.id and r.membership_id=member.id
    left join public.review_events latest on latest.id=r.last_event_id
    where a.household_id=p_household
  ), filtered as (
    select * from cards c where
      p_view='dashboard' or (p_view='swipe' and c.state='undecided') or p_view=c.state
    order by case when p_view='dashboard' then c.superlikes>0 end desc,
      case when p_view='dashboard' then c.likes end desc,
      case when p_view='dashboard' then c.dislikes end asc,
      case when p_view in ('liked','disliked') then c.decided_at end desc,
      case when p_view='swipe' then c.position end,c.received_at,c.id
    limit case when p_view='swipe' then 2 else null end
  ), volume as (
    select (a.first_accepted_received_at at time zone 'Europe/Zurich')::date as "day",l.source,count(*) as count
    from public.applicants a join public.listings l on l.id=a.listing_id
    where a.household_id=p_household group by 1,2
  )
  select jsonb_build_object('cards',coalesce((select jsonb_agg(case when p_view='dashboard' then to_jsonb(f)-'others_votes'
      else to_jsonb(f)-'superlikes'-'likes'-'dislikes'-'named_votes'-'others_votes' end order by
      case when p_view='dashboard' then f.superlikes>0 end desc,
      case when p_view='dashboard' then f.likes end desc,
      case when p_view='dashboard' then f.dislikes end asc,
      case when p_view in ('liked','disliked') then f.decided_at end desc,
      case when p_view='swipe' then f.position end,f.received_at,f.id) from filtered f),'[]'),
    'superlikes_remaining',(select 3-count(*) from public.reviews where membership_id=member.id and superlike_slot is not null),
    'undo_event_id',(select r.last_event_id from public.review_events e join public.reviews r
      on r.last_event_id=e.id where e.id=undo_target and e.action in ('like','superlike','dislike','skip')),
    'volume',case when p_view='dashboard' then coalesce((select jsonb_agg(to_jsonb(v) order by v.day,v.source) from volume v),'[]') end,
    'coverage',case when p_view='dashboard' then (select jsonb_build_object(
      'others_reviewed',count(*) filter(where others_votes>0 and others_votes=
        (select count(*) from public.memberships
          where household_id=p_household and active and id<>member.id)),
      'you_reviewed',count(*) filter(where state in ('liked','disliked')),
      'total',count(*)) from cards) end) into result;
  return result;
end $$;

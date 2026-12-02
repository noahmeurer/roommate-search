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
      count(*) filter (where membership_id<>member.id) others_votes,
      jsonb_agg(jsonb_build_object('name',display_name,'state',state) order by display_name,membership_id) votes
    from active_votes group by applicant_id
  ), cards as (
    select a.id,a.display_name,a.age,a.work_or_studies,a.summary,a.show_female_tag,l.source,
      a.first_accepted_received_at received_at,
      coalesce(r.state,'undecided') state,r.last_event_id,r.decided_at,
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
    order by case when p_view='dashboard' then c.likes end desc,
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
      else to_jsonb(f)-'likes'-'dislikes'-'named_votes'-'others_votes' end order by
      case when p_view='dashboard' then f.likes end desc,
      case when p_view='dashboard' then f.dislikes end asc,
      case when p_view in ('liked','disliked') then f.decided_at end desc,
      case when p_view='swipe' then f.position end,f.received_at,f.id) from filtered f),'[]'),
    'undo_event_id',(select r.last_event_id from public.review_events e join public.reviews r
      on r.last_event_id=e.id where e.id=undo_target and e.action in ('like','dislike','skip')),
    'volume',case when p_view='dashboard' then coalesce((select jsonb_agg(to_jsonb(v) order by v.day,v.source) from volume v),'[]') end,
    'coverage',case when p_view='dashboard' then (select jsonb_build_object(
      'others_reviewed',count(*) filter(where others_votes>0 and others_votes=
        (select count(*) from public.memberships
          where household_id=p_household and active and id<>member.id)),
      'you_reviewed',count(*) filter(where state in ('liked','disliked')),
      'total',count(*)) from cards) end) into result;
  return result;
end $$;

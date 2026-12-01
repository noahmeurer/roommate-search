create schema intake;
create sequence public.queue_position;
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households,
  user_id uuid not null references auth.users on delete cascade,
  display_name text not null,
  role text not null check (role in ('organizer','roommate')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (household_id,user_id), unique (household_id,id)
);
create table public.listings (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households,
  source text not null check (source in ('wgzimmer','flatfox')),
  source_listing_id text not null,
  posted_at timestamptz,
  unique (household_id,source,source_listing_id), unique (household_id,id)
);
create table public.applicants (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  listing_id uuid not null,
  source_conversation_key text not null,
  display_name text,
  age integer check (age > 0),
  work_or_studies text,
  summary text not null,
  show_female_tag boolean not null default false,
  first_accepted_received_at timestamptz not null,
  queue_order bigint not null default nextval('public.queue_position'),
  foreign key (household_id,listing_id) references public.listings(household_id,id),
  unique (listing_id,source_conversation_key), unique (household_id,id)
);
create table public.application_messages (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references public.applicants on delete cascade,
  body_text text not null,
  received_at timestamptz not null,
  has_attachment boolean not null default false
);
create table public.review_events (
  id bigint generated always as identity primary key,
  household_id uuid not null,
  membership_id uuid not null,
  applicant_id uuid not null,
  operation_id uuid not null,
  action text not null check (action in ('like','dislike','skip','clear','undo')),
  surface text not null check (surface in ('swipe','my_decisions')),
  previous_state text check (previous_state in ('undecided','liked','disliked')),
  previous_queue_order_override bigint,
  previous_decided_at timestamptz,
  resulting_state text not null check (resulting_state in ('undecided','liked','disliked')),
  reverses_event_id bigint unique references public.review_events,
  created_at timestamptz not null default now(),
  foreign key (household_id,membership_id) references public.memberships(household_id,id),
  foreign key (household_id,applicant_id) references public.applicants(household_id,id),
  unique (membership_id,operation_id)
);
create table public.reviews (
  household_id uuid not null,
  membership_id uuid not null,
  applicant_id uuid not null,
  state text not null check (state in ('undecided','liked','disliked')),
  queue_order_override bigint,
  decided_at timestamptz,
  last_event_id bigint not null references public.review_events,
  foreign key (household_id,membership_id) references public.memberships(household_id,id),
  foreign key (household_id,applicant_id) references public.applicants(household_id,id),
  primary key (membership_id,applicant_id),
  check ((state = 'undecided') = (decided_at is null))
);
create table intake.mailboxes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households,
  provider_account text not null unique,
  history_cursor text,
  last_successful_sync_at timestamptz
);
create table intake.ingest_runs (
  id uuid primary key default gen_random_uuid(),
  mailbox_id uuid not null references intake.mailboxes,
  hosted_agent_session_id text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','completed','failed')),
  error text
);
create table intake.inbound_messages (
  id uuid primary key default gen_random_uuid(),
  mailbox_id uuid not null references intake.mailboxes,
  gmail_message_id text not null,
  gmail_thread_id text,
  received_at timestamptz not null,
  listing_id uuid references public.listings,
  source_conversation_key text,
  has_attachment boolean not null default false,
  was_unread boolean not null default false,
  outcome text not null default 'pending' check (outcome in ('pending','accepted','ignored')),
  is_application_email boolean,
  ignore_reason text,
  application_message_id uuid unique references public.application_messages,
  finalized_by_run_id uuid references intake.ingest_runs,
  finalized_at timestamptz,
  gmail_read_sync text not null default 'not_needed' check (gmail_read_sync in ('not_needed','pending','done')),
  attempt_count integer not null default 0,
  next_retry_at timestamptz,
  technical_error text,
  unique (mailbox_id,gmail_message_id),
  check (outcome <> 'accepted' or (is_application_email is true and application_message_id is not null)),
  check (outcome <> 'ignored' or (is_application_email is not null and nullif(btrim(ignore_reason),'') is not null and application_message_id is null))
);
create index on public.applicants (household_id,first_accepted_received_at,id);
create index on public.application_messages (applicant_id,received_at,id);
create index on public.reviews (membership_id,decided_at desc);
create index on public.reviews (applicant_id);
create index on public.review_events (membership_id,id desc);
create index on intake.inbound_messages (mailbox_id,received_at,gmail_message_id) where outcome='pending';
create index on intake.inbound_messages (mailbox_id,next_retry_at) where gmail_read_sync='pending';

alter table public.households enable row level security;
alter table public.memberships enable row level security;
alter table public.listings enable row level security;
alter table public.applicants enable row level security;
alter table public.application_messages enable row level security;
alter table public.review_events enable row level security;
alter table public.reviews enable row level security;
alter table intake.mailboxes enable row level security;
alter table intake.ingest_runs enable row level security;
alter table intake.inbound_messages enable row level security;
revoke all on all tables in schema public from anon, authenticated;
revoke all on schema intake from public, anon, authenticated;
grant select,insert,update on public.memberships to service_role;

create function public.my_membership() returns jsonb
language sql stable security definer set search_path='' as $$
  select to_jsonb(m) - 'user_id' from public.memberships m
  where m.user_id=auth.uid() and m.active order by m.created_at,m.id limit 1
$$;

create function public.review_state(p_household uuid, p_view text)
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
      jsonb_agg(jsonb_build_object('name',display_name,'state',state) order by display_name,membership_id) votes
    from active_votes group by applicant_id
  ), cards as (
    select a.id,a.display_name,a.age,a.work_or_studies,a.summary,a.show_female_tag,l.source,
      a.first_accepted_received_at received_at,
      coalesce(r.state,'undecided') state,r.last_event_id,r.decided_at,
      case when latest.action='undo' and latest.id=undo_target then 0 else
        coalesce(r.queue_order_override,a.queue_order) end position,
      coalesce(t.likes,0) likes,coalesce(t.dislikes,0) dislikes,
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
      case when p_view in ('liked','disliked') then c.decided_at end desc,
      case when p_view='swipe' then c.position end,c.received_at,c.id
    limit case when p_view='swipe' then 2 else null end
  ), volume as (
    select (a.first_accepted_received_at at time zone 'Europe/Zurich')::date as "day",l.source,count(*) as count
    from public.applicants a join public.listings l on l.id=a.listing_id
    where a.household_id=p_household group by 1,2
  )
  select jsonb_build_object('cards',coalesce((select jsonb_agg(case when p_view='dashboard' then to_jsonb(f)
      else to_jsonb(f)-'likes'-'dislikes'-'named_votes' end order by
      case when p_view='dashboard' then f.likes end desc,
      case when p_view in ('liked','disliked') then f.decided_at end desc,
      case when p_view='swipe' then f.position end,f.received_at,f.id) from filtered f),'[]'),
    'undo_event_id',(select r.last_event_id from public.review_events e join public.reviews r
      on r.last_event_id=e.id where e.id=undo_target and e.action in ('like','dislike','skip')),
    'volume',case when p_view='dashboard' then coalesce((select jsonb_agg(to_jsonb(v) order by v.day,v.source) from volume v),'[]') end,
    'coverage',case when p_view='dashboard' then (select jsonb_build_object(
      'all_reviewed',count(*) filter(where likes+dislikes>0),
      'you_reviewed',count(*) filter(where state in ('liked','disliked')),
      'total',count(*)) from cards) end) into result;
  return result;
end $$;

create function public.apply_review(p_household uuid,p_applicant uuid,p_operation uuid,
  p_action text,p_surface text,p_expected_event bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.memberships; old public.reviews; last_swipe public.review_events;
  new_state text; new_order bigint; new_date timestamptz; event_id bigint; reversed bigint;
begin
  select * into m from public.memberships
  where household_id=p_household and user_id=auth.uid() and active for update;
  if not found then raise exception 'Membership required' using errcode='42501'; end if;
  if exists(select 1 from public.review_events where membership_id=m.id and operation_id=p_operation) then
    return jsonb_build_object('status','saved');
  end if;
  if p_surface not in ('swipe','my_decisions') or p_action not in ('like','dislike','skip','clear','undo')
    or (p_action in ('skip','undo') and p_surface<>'swipe') or (p_action='clear' and p_surface<>'my_decisions')
    then raise exception 'Invalid review action'; end if;
  if p_action='undo' then
    select * into last_swipe from public.review_events where membership_id=m.id and surface='swipe' order by id desc limit 1;
    if last_swipe.id is null or last_swipe.id is distinct from p_expected_event or last_swipe.action not in ('like','dislike','skip') then
      return jsonb_build_object('status','conflict'); end if;
    p_applicant := last_swipe.applicant_id;
  end if;
  if not exists(select 1 from public.applicants where id=p_applicant and household_id=p_household)
    then raise exception 'Applicant outside household' using errcode='42501'; end if;
  select * into old from public.reviews where membership_id=m.id and applicant_id=p_applicant;
  if old.last_event_id is distinct from p_expected_event or
    (p_action<>'undo' and p_surface='swipe' and coalesce(old.state,'undecided')<>'undecided') or
    (p_surface='my_decisions' and coalesce(old.state,'undecided')='undecided')
    then return jsonb_build_object('status','conflict'); end if;
  new_state := case p_action when 'like' then 'liked' when 'dislike' then 'disliked' else 'undecided' end;
  if p_action='undo' then
    new_state := coalesce(last_swipe.previous_state,'undecided');
    new_order := last_swipe.previous_queue_order_override;
    new_date := last_swipe.previous_decided_at;
    reversed := last_swipe.id;
  elsif p_action in ('skip','clear') then
    new_order := nextval('public.queue_position');
  else
    new_date := clock_timestamp();
  end if;
  insert into public.review_events (household_id,membership_id,applicant_id,operation_id,action,surface,
    previous_state,previous_queue_order_override,previous_decided_at,resulting_state,reverses_event_id)
    values (p_household,m.id,p_applicant,p_operation,p_action,p_surface,old.state,old.queue_order_override,
      old.decided_at,new_state,reversed) returning id into event_id;
  insert into public.reviews (household_id,membership_id,applicant_id,state,queue_order_override,decided_at,last_event_id)
    values(p_household,m.id,p_applicant,new_state,new_order,new_date,event_id)
    on conflict(membership_id,applicant_id) do update set state=excluded.state,
      queue_order_override=excluded.queue_order_override,decided_at=excluded.decided_at,last_event_id=excluded.last_event_id;
  return jsonb_build_object('status','saved');
end $$;

create function public.intake_settings(p_account text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('mailbox_id',m.id,'cursor',m.history_cursor,
    'listings',(select jsonb_agg(to_jsonb(l)) from public.listings l where l.household_id=m.household_id))
  from intake.mailboxes m where m.provider_account=p_account
$$;

create function public.intake_register(p_mailbox uuid,p_messages jsonb,p_cursor text)
returns void language plpgsql security definer set search_path='' as $$
declare home uuid;
begin
  select household_id into strict home from intake.mailboxes where id=p_mailbox for update;
  insert into intake.inbound_messages(mailbox_id,gmail_message_id,gmail_thread_id,received_at,listing_id,
     source_conversation_key,has_attachment,was_unread)
  select p_mailbox,x.id,x.thread_id,x.received_at,l.id,x.conversation_key,x.has_attachment,x.unread
  from jsonb_to_recordset(p_messages) as x(id text,thread_id text,received_at timestamptz,
     listing_id uuid,conversation_key text,has_attachment boolean,unread boolean)
  left join public.listings l on l.id=x.listing_id and l.household_id=home
  on conflict(mailbox_id,gmail_message_id) do nothing;
  if p_cursor is not null then
    update intake.mailboxes set history_cursor=p_cursor,last_successful_sync_at=clock_timestamp()
    where id=p_mailbox and (history_cursor is null or history_cursor::numeric<=p_cursor::numeric);
  end if;
end $$;

create function public.intake_work(p_mailbox uuid,p_limit integer)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('pending',coalesce((select jsonb_agg(w order by received_at,gmail_message_id) from (
      select i.gmail_message_id,i.received_at,i.listing_id,i.has_attachment,
        exists(select 1 from public.applicants a where a.listing_id=i.listing_id and a.source_conversation_key=i.source_conversation_key) has_card
      from intake.inbound_messages i where i.mailbox_id=p_mailbox and i.outcome='pending'
        and (i.next_retry_at is null or i.next_retry_at<=now())
      order by i.received_at,i.gmail_message_id limit greatest(1,least(p_limit,50))) w),'[]'),
    'read_updates',coalesce((select jsonb_agg(w.gmail_message_id) from (
      select i.gmail_message_id from intake.inbound_messages i where i.mailbox_id=p_mailbox
      and i.gmail_read_sync='pending' and (i.next_retry_at is null or i.next_retry_at<=now())
      order by i.received_at limit 50) w),'[]'),
    'pending_total',(select count(*) from intake.inbound_messages i where i.mailbox_id=p_mailbox and i.outcome='pending'),
    'read_pending',(select count(*) from intake.inbound_messages i where i.mailbox_id=p_mailbox and i.gmail_read_sync='pending'))
$$;

create function public.intake_run(p_mailbox uuid,p_run uuid,p_status text,p_error text default null)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  if p_run is null and p_status='running' then
    insert into intake.ingest_runs(mailbox_id) values(p_mailbox) returning id into p_run;
  elsif p_status in ('completed','failed') then
    update intake.ingest_runs set status=p_status,finished_at=clock_timestamp(),error=p_error
    where id=p_run and mailbox_id=p_mailbox and status='running';
  end if;
  return p_run;
end $$;

create function public.intake_save(p_mailbox uuid,p_run uuid,p_message text,p_result jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i intake.inbound_messages; a public.applicants; home uuid; new_message uuid;
  verdict text := p_result->>'outcome';
  claimed_application boolean := coalesce((p_result->>'is_application_email')::boolean,false);
  flag boolean := coalesce((p_result->>'show_female_tag')::boolean,false);
  profile_age integer := (p_result->>'age')::integer;
  oldest boolean;
  key text;
begin
  select household_id into strict home from intake.mailboxes where id=p_mailbox for update;
  select * into strict i from intake.inbound_messages where mailbox_id=p_mailbox and gmail_message_id=p_message for update;
  if i.outcome<>'pending' then
    return jsonb_build_object('outcome',i.outcome,'already_saved',true,'read_pending',i.gmail_read_sync='pending');
  end if;
  if not exists(select 1 from intake.ingest_runs where id=p_run and mailbox_id=p_mailbox and status='running')
    then raise exception 'Unknown intake run'; end if;
  if verdict not in ('accepted','ignored') or verdict is null then raise exception 'Invalid decision'; end if;
  if claimed_application and i.listing_id is null then raise exception 'Unverified listing'; end if;
  if verdict='accepted' then
    if not claimed_application or profile_age>=30 then raise exception 'Application does not meet intake rules'; end if;
    key := coalesce(i.source_conversation_key,'message:'||i.gmail_message_id);
    select * into a from public.applicants where listing_id=i.listing_id and source_conversation_key=key for update;
    oldest := a.id is null or i.received_at<a.first_accepted_received_at;
    if oldest and (nullif(btrim(p_result->>'summary'),'') is null or nullif(btrim(p_result->>'body_text'),'') is null)
      then raise exception 'A new card requires a profile and original response'; end if;
    if a.id is null then
      insert into public.applicants(household_id,listing_id,source_conversation_key,display_name,age,work_or_studies,
        summary,show_female_tag,first_accepted_received_at)
      values(home,i.listing_id,key,p_result->>'display_name',profile_age,p_result->>'work_or_studies',
        p_result->>'summary',flag,i.received_at) returning * into a;
    elsif oldest then
      update public.applicants set first_accepted_received_at=i.received_at,display_name=p_result->>'display_name',
        age=profile_age,work_or_studies=p_result->>'work_or_studies',summary=p_result->>'summary',
        show_female_tag=show_female_tag or flag where id=a.id;
    elsif flag then
      update public.applicants set show_female_tag=true where id=a.id;
    end if;
    if nullif(btrim(p_result->>'body_text'),'') is null and not i.has_attachment then
      raise exception 'A message requires original text or attachment presence';
    end if;
    insert into public.application_messages(applicant_id,body_text,received_at,has_attachment)
      values(a.id,coalesce(p_result->>'body_text',''),i.received_at,i.has_attachment) returning id into new_message;
  end if;
  update intake.inbound_messages set outcome=verdict,is_application_email=claimed_application,
    ignore_reason=case when verdict='ignored' then p_result->>'ignore_reason' end,
    application_message_id=new_message,finalized_by_run_id=p_run,finalized_at=clock_timestamp(),
    gmail_read_sync=case when claimed_application and i.was_unread then 'pending' else 'not_needed' end,
    next_retry_at=null,technical_error=null
  where id=i.id returning * into i;
  return jsonb_build_object('outcome',i.outcome,'already_saved',false,'read_pending',i.gmail_read_sync='pending',
    'applicant_id',a.id);
end $$;

create function public.intake_read_result(p_mailbox uuid,p_message text,p_success boolean)
returns void language sql security definer set search_path='' as $$
  update intake.inbound_messages set gmail_read_sync=case when p_success then 'done' else 'pending' end,
    attempt_count=attempt_count+1,
    next_retry_at=case when p_success then null else now()+interval '1 minute' end,
    technical_error=case when p_success then null else 'Gmail read update failed' end
  where mailbox_id=p_mailbox and gmail_message_id=p_message and gmail_read_sync='pending'
$$;

revoke execute on function public.my_membership(),public.review_state(uuid,text),
  public.apply_review(uuid,uuid,uuid,text,text,bigint) from public,anon,authenticated;
grant execute on function public.my_membership(),public.review_state(uuid,text),
  public.apply_review(uuid,uuid,uuid,text,text,bigint) to authenticated;
revoke execute on function public.intake_settings(text),public.intake_register(uuid,jsonb,text),
  public.intake_work(uuid,integer),public.intake_run(uuid,uuid,text,text),
  public.intake_save(uuid,uuid,text,jsonb),public.intake_read_result(uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.intake_settings(text),public.intake_register(uuid,jsonb,text),
  public.intake_work(uuid,integer),public.intake_run(uuid,uuid,text,text),
  public.intake_save(uuid,uuid,text,jsonb),public.intake_read_result(uuid,text,boolean) to service_role;

create function public.bootstrap_roommate_search(p_account text,p_owner uuid,p_owner_name text,p_household_name text,
  p_wg text,p_flat text,p_wg_date timestamptz,p_flat_date timestamptz)
returns uuid language plpgsql security definer set search_path='' as $$
declare home uuid;
begin
  perform pg_advisory_xact_lock(hashtext(p_account)::bigint);
  select household_id into home from intake.mailboxes where provider_account=p_account;
  if home is null then
    insert into public.households(name) values(p_household_name) returning id into home;
    insert into intake.mailboxes(household_id,provider_account) values(home,p_account);
  end if;
  if exists(select 1 from public.memberships where household_id=home and role='organizer' and user_id<>p_owner)
    then raise exception 'The household already has an organizer'; end if;
  insert into public.memberships(household_id,user_id,display_name,role)
    values(home,p_owner,p_owner_name,'organizer') on conflict(household_id,user_id) do nothing;
  insert into public.listings(household_id,source,source_listing_id,posted_at) values
    (home,'wgzimmer',p_wg,p_wg_date),(home,'flatfox',p_flat,p_flat_date)
    on conflict(household_id,source,source_listing_id) do update
      set posted_at=coalesce(excluded.posted_at,public.listings.posted_at);
  return home;
end $$;

create function public.intake_report(p_account text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'accepted',(select count(*) from intake.inbound_messages i where i.mailbox_id=m.id and i.outcome='accepted'),
    'ignored',(select count(*) from intake.inbound_messages i where i.mailbox_id=m.id and i.outcome='ignored'),
    'pending',(select count(*) from intake.inbound_messages i where i.mailbox_id=m.id and i.outcome='pending'),
    'read_pending',(select count(*) from intake.inbound_messages i where i.mailbox_id=m.id and i.gmail_read_sync='pending'),
    'cards',(select count(*) from public.applicants a where a.household_id=m.household_id))
  from intake.mailboxes m where m.provider_account=p_account
$$;
revoke execute on function public.bootstrap_roommate_search(text,uuid,text,text,text,text,timestamptz,timestamptz),
  public.intake_report(text) from public,anon,authenticated;
grant execute on function public.bootstrap_roommate_search(text,uuid,text,text,text,text,timestamptz,timestamptz),
  public.intake_report(text) to service_role;

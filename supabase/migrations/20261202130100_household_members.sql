create function public.household_members(p_household uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select 1 from public.memberships
    where household_id=p_household and user_id=auth.uid() and active) then
    raise exception 'Membership required' using errcode='42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'display_name',m.display_name,'role',m.role,
      'likes',coalesce(v.likes,0),'dislikes',coalesce(v.dislikes,0)) order by m.display_name,m.id)
    from public.memberships m
    left join lateral (select count(*) filter (where r.state='liked') likes,
        count(*) filter (where r.state='disliked') dislikes
      from public.reviews r where r.membership_id=m.id) v on true
    where m.household_id=p_household and m.active),'[]');
end $$;

revoke execute on function public.household_members(uuid) from public,anon,authenticated;
grant execute on function public.household_members(uuid) to authenticated;

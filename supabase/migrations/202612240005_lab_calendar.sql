-- Private equipment calendar. Existing invitations and locked-down actor() are authoritative.
begin;
create table member_portal.instruments(
 id bigint generated always as identity primary key,
 label text not null check(length(btrim(label)) between 1 and 80),
 restricted boolean not null default true,
 enabled boolean not null default true,
 created_by uuid not null, created_at timestamptz not null default now()
);
create unique index instruments_label_unique on member_portal.instruments(lower(btrim(label)));
create table member_portal.operators(
 equipment bigint not null references member_portal.instruments(id),
 email text not null references member_portal.accounts(email),
 granted_by uuid not null, granted_at timestamptz not null default now(),
 primary key(equipment,email)
);
create table member_portal.calendar(
 id uuid primary key default gen_random_uuid(),
 equipment bigint not null references member_portal.instruments(id),
 owner_id uuid not null, owner_email text not null,
 kind text not null check(kind in ('booking','service','fault')),
 starts_at timestamptz not null,
 ends_at timestamptz,
 detail text not null default '' check(length(detail)<=360),
 created_at timestamptz not null default now(),
 closed_at timestamptz, closed_by uuid, resolution text check(length(resolution)<=360),
 check(isfinite(starts_at) and ((kind='fault' and ends_at is null) or
 (kind<>'fault' and ends_at is not null and isfinite(ends_at) and ends_at>starts_at))),
 -- Two half-open ranges use built-in range operators. Adjacent reservations are allowed.
 constraint no_overlap exclude using gist (
  int8range(equipment,equipment,'[]') with &&,
  tstzrange(starts_at,ends_at,'[)') with &&
 ) where (closed_at is null and kind<>'fault')
);
create index calendar_active_by_equipment on member_portal.calendar(equipment,starts_at) where closed_at is null;
alter table member_portal.instruments enable row level security;
alter table member_portal.operators enable row level security;
alter table member_portal.calendar enable row level security;
revoke all on member_portal.instruments,member_portal.operators,member_portal.calendar from public, anon, authenticated;
revoke all on sequence member_portal.instruments_id_seq from public,anon,authenticated;

create function public.lab_calendar(p_command text default 'list',p_args jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 a member_portal.accounts; admin boolean; uid uuid; eq member_portal.instruments;
 eid bigint; event_id uuid; slot_start timestamptz; slot_end timestamptz; msg text;
 target_email text; answer jsonb;
begin
 a:=member_portal.actor(); admin:=a.role='admin'; uid:=auth.uid();
 if p_args is null or jsonb_typeof(p_args)<>'object' or octet_length(p_args::text)>4000 or p_command is null then
  raise exception using errcode='22023',message='invalid_request';
 end if;
 if p_command in ('register','operator','restrict','enabled','service','resolve') and not admin then
  raise exception using errcode='42501',message='admin_required';
 end if;
 msg:=btrim(coalesce(p_args->>'note',''));
 if length(msg)>360 then raise exception using errcode='22023',message='note_too_long'; end if;
 if p_command='register' then
  insert into member_portal.instruments(label,restricted,created_by)
  values (btrim(p_args->>'label'),coalesce((p_args->>'restricted')::boolean,true),uid) returning id into eid;
 elsif p_command<>'list' then
  eid:=(p_args->>'equipment')::bigint;
  select * into eq from member_portal.instruments i where i.id=eid for update;
  if not found then raise exception using errcode='22023',message='unknown_equipment'; end if;
  if p_command='operator' then
   target_email:=lower(btrim(p_args->>'email'));
   if (p_args->>'grant')::boolean is true then
    if not exists(select 1 from member_portal.accounts c where c.email=target_email and c.enabled) then
     raise exception using errcode='22023',message='unknown_member'; end if;
    insert into member_portal.operators(equipment,email,granted_by) values(eid,target_email,uid) on conflict do nothing;
   else
    delete from member_portal.operators where equipment=eid and email=target_email;
   end if;
  elsif p_command='restrict' then
   update member_portal.instruments set restricted=(p_args->>'value')::boolean where id=eid;
  elsif p_command='enabled' then
   update member_portal.instruments set enabled=(p_args->>'value')::boolean where id=eid;
  elsif p_command in ('cancel','resolve') then
   update member_portal.calendar e set closed_at=clock_timestamp(),closed_by=uid,resolution=msg
   where e.id=(p_args->>'event')::uuid and e.equipment=eid and e.closed_at is null and
   ((p_command='cancel' and e.kind<>'fault' and e.ends_at>now() and
     (admin or (e.owner_id=uid and e.owner_email=a.email and e.kind='booking'))) or
    (p_command='resolve' and admin and e.kind='fault' and length(msg)>0))
   returning e.id into event_id;
   if not found then raise exception using errcode='42501',message='cannot_close_item'; end if;
  elsif p_command in ('booking','service','fault') then
   if p_command='fault' then
    if length(msg)=0 then raise exception using errcode='22023',message='fault_details_required';end if;
    slot_start:=now();slot_end:=null;
   else
    slot_start:=(p_args->>'start')::timestamptz;slot_end:=(p_args->>'end')::timestamptz;
    if slot_start is null or slot_end is null or not isfinite(slot_start) or not isfinite(slot_end)
      or slot_start<now() or slot_end<=slot_start then
      raise exception using errcode='22023',message='invalid_period';end if;
    if p_command='booking' then
     if not eq.enabled or exists(select 1 from member_portal.calendar c where c.equipment=eid and c.kind='fault' and c.closed_at is null)
      then raise exception using errcode='55000',message='instrument_unavailable'; end if;
     if eq.restricted and not admin and not exists(select 1 from member_portal.operators where equipment=eid and email=a.email)
      then raise exception using errcode='42501',message='operator_required'; end if;
    end if;
   end if;
   insert into member_portal.calendar(equipment,owner_id,owner_email,kind,starts_at,ends_at,detail)
    values(eid,uid,a.email,p_command,slot_start,slot_end,msg) returning id into event_id;
  else raise exception using errcode='22023',message='invalid_command';
  end if;
 end if;
 select jsonb_build_object(
  'version',1,'changed',event_id,'equipment',eid,'as_of',clock_timestamp(),
  'instruments',coalesce((select jsonb_agg(jsonb_build_object(
    'id',i.id,'label',i.label,'enabled',i.enabled,'restricted',i.restricted,
    'fault',exists(select 1 from member_portal.calendar c where c.equipment=i.id and c.kind='fault' and c.closed_at is null),
    'permitted',admin or not i.restricted or exists(select 1 from member_portal.operators o where o.equipment=i.id and o.email=a.email),
    'operators',case when admin then (select jsonb_agg(o.email order by o.email) from member_portal.operators o where o.equipment=i.id) end
   ) order by i.label) from member_portal.instruments i),'[]'::jsonb),
  'events',coalesce((select jsonb_agg(jsonb_build_object(
   'id',c.id,'equipment',c.equipment,'type',c.kind,'start',c.starts_at,'end',c.ends_at,
   'mine',c.owner_id=uid and c.owner_email=a.email,
   'by',case when admin or (c.owner_id=uid and c.owner_email=a.email) then c.owner_email end,
   'detail',case when admin or (c.owner_id=uid and c.owner_email=a.email) then c.detail end,
   'closed',c.closed_at,'resolution',case when admin or (c.owner_id=uid and c.owner_email=a.email) then c.resolution end
   ) order by c.starts_at) from member_portal.calendar c where
    (c.closed_at is null and (c.kind='fault' or c.ends_at>=now()-interval '1 day'))
    or ((admin or (c.owner_id=uid and c.owner_email=a.email)) and coalesce(c.closed_at,c.ends_at)>=now()-interval '60 days')
   ),'[]'::jsonb)) into answer;
 return answer;
end $$;
revoke all on function public.lab_calendar(text,jsonb) from public,anon;
grant execute on function public.lab_calendar(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;

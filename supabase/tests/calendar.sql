-- Temporary fixture only. Never apply to live data.
\set ON_ERROR_STOP on
begin;
create function public.test_assert(ok boolean,label text) returns void language plpgsql as $$begin if not coalesce(ok,false) then raise exception 'ASSERTION FAILED: %',label; end if; raise notice 'PASS %',label; end$$;
create function public.test_denied(query text,expected_state text,label text) returns void language plpgsql as $$
declare got text;
begin
 begin execute query; exception when others then get stacked diagnostics got=returned_sqlstate; end;
 if got is distinct from expected_state then raise exception 'ASSERTION FAILED: %, expected %, got %',label,expected_state,coalesce(got,'success'); end if;
 raise notice 'PASS % [%]',label,got;
end$$;
insert into auth.users values
('00000000-0000-0000-0000-000000000001','member1@example.test',now()),
('00000000-0000-0000-0000-000000000002','member2@example.test',now()),
('00000000-0000-0000-0000-000000000003','admin@example.test',now()),
('00000000-0000-0000-0000-000000000004','outsider@example.test',now()),
('00000000-0000-0000-0000-000000000005','unverified@example.test',null),
('00000000-0000-0000-0000-000000000006','disabled@example.test',now()),
('00000000-0000-0000-0000-000000000007','admin2@example.test',now());
insert into member_portal.registry values('member-01','{"id":"member-01","name":"Member One"}',true),('member-02','{"id":"member-02","name":"Member Two"}',true);
insert into member_portal.accounts(email,member_id,role,enabled) values
('member1@example.test','member-01','member',true),('member2@example.test','member-02','member',true),
('admin@example.test',null,'admin',true),('unverified@example.test',null,'admin',true),('disabled@example.test',null,'admin',false);

set local role anon;
select public.test_denied('select public.lab_calendar()','42501','calendar anonymous denied');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
select public.test_denied('select public.lab_calendar()','42501','calendar outsider denied');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',true);
select public.test_denied('select public.lab_calendar()','42501','calendar disabled denied');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
select public.test_assert(jsonb_array_length(public.lab_calendar('register','{"label":"Instrument A","restricted":true}')->'instruments')=1,'calendar register');
select public.test_assert((public.lab_calendar('operator','{"equipment":1,"email":"member1@example.test","grant":true}')->'instruments'->0->'operators')?'member1@example.test','calendar permit');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
select public.test_denied('select * from member_portal.calendar','42501','calendar no table access');
select public.test_denied('select public.lab_calendar(''register'',''{"label":"B"}'')','42501','calendar restrict admin actions');
select public.test_denied('select public.lab_calendar(''booking'',jsonb_build_object(''equipment'',1,''start'',now()+interval ''1 day'',''end'',now()+interval ''2 days''))','42501','calendar operator check');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select set_config('test.booking',public.lab_calendar('booking',jsonb_build_object('equipment',1,'start',now()+interval '1 day','end',now()+interval '2 days','note','private note'))->>'changed',true);
select public.test_assert((public.lab_calendar()->'events'->0->>'mine')::boolean,'calendar owner sees own booking');
select public.test_denied('select public.lab_calendar(''booking'',jsonb_build_object(''equipment'',1,''start'',now()+interval ''36 hours'',''end'',now()+interval ''65 hours''))','23P01','calendar overlap denied');
select public.test_assert(jsonb_array_length(public.lab_calendar('booking',jsonb_build_object('equipment',1,'start',now()+interval '2 days','end',now()+interval '3 days'))->'events')=2,'calendar adjacent ok');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
select public.test_assert(not(public.lab_calendar()::text like '%member1%') and not(public.lab_calendar()::text like '%private note%'),'calendar only occupancy shared');
select public.test_denied('select public.lab_calendar(''cancel'',jsonb_build_object(''equipment'',1,''event'',current_setting(''test.booking'')))','42501','calendar cross-cancel denied');
select set_config('test.fault',public.lab_calendar('fault','{"equipment":1,"note":"test fault"}')->>'changed',true);
select public.test_denied('select public.lab_calendar(''resolve'',jsonb_build_object(''equipment'',1,''event'',current_setting(''test.fault''),''note'',''ok''))','42501','calendar member cannot resolve');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select public.test_assert(public.lab_calendar('cancel',jsonb_build_object('equipment',1,'event',current_setting('test.booking')))->>'changed'=current_setting('test.booking'),'calendar own cancel');
select public.test_denied('select public.lab_calendar(''booking'',jsonb_build_object(''equipment'',1,''start'',now()+interval ''1 day'',''end'',now()+interval ''2 days''))','55000','calendar fault stops bookings');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
select public.test_assert(public.lab_calendar('resolve',jsonb_build_object('equipment',1,'event',current_setting('test.fault'),'note','ok'))->'instruments'->0->>'fault'='false','calendar resolve and reopen');
select public.test_assert(public.lab_calendar('service',jsonb_build_object('equipment',1,'start',now()+interval '1 day','end',now()+interval '2 days'))->>'changed' is not null,'calendar reserved service');
select public.test_assert(public.lab_calendar('enabled','{"equipment":1,"value":false}')->'instruments'->0->>'enabled'='false','calendar disable');
select public.test_denied('select public.lab_calendar(''booking'',jsonb_build_object(''equipment'',1,''start'',now()+interval ''5 days'',''end'',now()+interval ''6 days''))','55000','calendar offline refused');
rollback;

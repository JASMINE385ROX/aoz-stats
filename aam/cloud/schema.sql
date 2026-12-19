-- Run in a dedicated Supabase project. No anonymous report access.
create table public.aam_members (
 user_id uuid references auth.users(id) on delete cascade,
 scope text not null,
 role text not null check (role in ('admin','viewer')),
 primary key(user_id,scope)
);
create table public.aam_reports (
 scope text primary key,
 report jsonb not null check(jsonb_typeof(report)='object' and report->>'scope'=scope),
 updated_at timestamptz not null default now()
);
alter table public.aam_members enable row level security;
alter table public.aam_reports enable row level security;
revoke all on public.aam_members,public.aam_reports from anon,authenticated;
grant select on public.aam_members to authenticated;
grant select,insert,update on public.aam_reports to authenticated;
create policy member_self on public.aam_members for select to authenticated using(user_id=auth.uid());
create policy report_read on public.aam_reports for select to authenticated using(exists(select 1 from public.aam_members m where m.user_id=auth.uid() and m.scope=aam_reports.scope));
create policy report_insert on public.aam_reports for insert to authenticated with check(exists(select 1 from public.aam_members m where m.user_id=auth.uid() and m.scope=aam_reports.scope and m.role='admin'));
create policy report_update on public.aam_reports for update to authenticated using(exists(select 1 from public.aam_members m where m.user_id=auth.uid() and m.scope=aam_reports.scope and m.role='admin')) with check(exists(select 1 from public.aam_members m where m.user_id=auth.uid() and m.scope=aam_reports.scope and m.role='admin'));

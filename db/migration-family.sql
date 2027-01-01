-- 孩子开销账本：多用户 + 家庭组改造
-- 用法：打开 Supabase 控制台 → SQL Editor → 新建查询 → 粘贴本文件全部内容 → Run
-- 脚本可重复执行（已存在的东西会跳过），只有第一次执行会做历史数据归组

-- 1. 家庭表：一个家庭就是一组人，凭邀请码加入
create table if not exists families (
  id bigserial primary key,
  name text not null,
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

-- 2. 用户属于哪个家庭（未加入时为空）
alter table users add column if not exists family_id bigint references families(id);

-- 3. 每笔账属于哪个家庭（数据隔离的关键）
alter table bills add column if not exists family_id bigint references families(id);

-- 4. 浏览记录：谁看过哪笔账，每人每笔只留一条
create table if not exists bill_views (
  id bigserial primary key,
  bill_id bigint not null references bills(id) on delete cascade,
  user_id bigint not null references users(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  unique (bill_id, user_id)
);

-- 5. 索引
create index if not exists bills_family_period_idx on bills (family_id, period);
create index if not exists users_family_idx on users (family_id);
create index if not exists bill_views_bill_idx on bill_views (bill_id);

-- 6. 历史数据迁移：第一次执行时，把现有成员与账单放进同一个「妞妞家」
--    （只跑一次；之后再执行脚本不会改动任何人的归属）
do $$
declare fid bigint;
begin
  select id into fid from families order by id limit 1;

  -- 家庭表为空就建一个（重复执行不会重复建）
  if fid is null then
    insert into families (name, invite_code)
    values ('妞妞家', 'KIDS2026')
    returning id into fid;
  end if;

  -- 没有归属、或指向已不存在的家庭，统一收回到这个家庭
  update users set family_id = fid
   where family_id is null or family_id not in (select id from families);
  update bills set family_id = fid
   where family_id is null or family_id not in (select id from families);
end $$;

-- 7. 放开服务端访问：关掉 RLS，并额外加一条放行策略（双重保险，任一生效即可读）
alter table public.families disable row level security;
alter table public.bill_views disable row level security;

drop policy if exists families_allow_all on public.families;
create policy families_allow_all on public.families
  for all to anon, authenticated using (true) with check (true);

drop policy if exists bill_views_allow_all on public.bill_views;
create policy bill_views_allow_all on public.bill_views
  for all to anon, authenticated using (true) with check (true);

-- 8. 授权：SQL Editor 建的表默认没有给 anon 表权限，不补会报 permission denied
grant select, insert, update, delete on public.families to anon, authenticated;
grant select, insert, update, delete on public.bill_views to anon, authenticated;
grant usage, select on sequence public.families_id_seq to anon, authenticated;
grant usage, select on sequence public.bill_views_id_seq to anon, authenticated;

-- 9. 自检：families 至少 1 行、family_id 为空的用户/账单都为 0、RLS 为 false
select (select count(*) from families) as families,
       (select count(*) from users where family_id is null) as users_without_family,
       (select count(*) from bills where family_id is null) as bills_without_family,
       (select relrowsecurity from pg_class where oid = 'public.families'::regclass) as families_rls,
       (select relrowsecurity from pg_class where oid = 'public.bill_views'::regclass) as bill_views_rls;

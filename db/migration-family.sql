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
  if not exists (select 1 from families) then
    insert into families (name, invite_code)
    values ('妞妞家', 'KIDS2026')
    returning id into fid;

    update users set family_id = fid where family_id is null;
    update bills set family_id = fid where family_id is null;
  end if;
end $$;

-- 7. 放开服务端访问（项目目前用 Supabase 发布键直连 REST，与现有两张表保持一致）
alter table families disable row level security;
alter table bill_views disable row level security;

-- 8. 自检：应看到 families 1 行、users 全部有 family_id、bills 全部有 family_id
select (select count(*) from families) as families,
       (select count(*) from users where family_id is null) as users_without_family,
       (select count(*) from bills where family_id is null) as bills_without_family;

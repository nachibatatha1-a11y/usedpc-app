-- ============================================================
--  Supabase → SQL Editor → วางทั้งไฟล์ → Run
--  ใช้ได้ทั้งโปรเจกต์ใหม่ และโปรเจกต์ที่เคยรันเวอร์ชัน PHP แล้ว (ไม่ลบข้อมูลเดิม)
-- ============================================================

-- ───── ตาราง ─────
create table if not exists pc_items (
    id          int generated always as identity primary key,
    name        varchar(100) not null,                  -- ชื่อเครื่อง เช่น AATRL-0012
    description text,
    price       numeric(10,2) not null default 0,
    status      varchar(10) not null default 'available' check (status in ('available','reserved','sold')),
    created_at  timestamptz not null default now()
);
create table if not exists pc_images (
    id         int generated always as identity primary key,
    pc_id      int not null references pc_items(id) on delete cascade,
    filename   varchar(255) not null,
    sort_order int not null default 0,
    created_at timestamptz not null default now()
);
create table if not exists reservations (
    id         int generated always as identity primary key,
    code       varchar(40) not null unique,
    first_name varchar(100) not null,
    last_name  varchar(100) not null,
    department varchar(100) not null,
    status     varchar(10) not null default 'active' check (status in ('active','completed','expired','cancelled')),
    created_at timestamptz not null default now(),
    expires_at timestamptz not null
);
create table if not exists reservation_items (
    reservation_id int not null references reservations(id),
    pc_id          int not null references pc_items(id),
    primary key (reservation_id, pc_id)
);
create table if not exists admin_users (user_id uuid primary key references auth.users(id) on delete cascade);
create index if not exists pc_images_pc_id_idx on pc_images(pc_id);

-- ───── ฟังก์ชันตรวจสิทธิ์แอดมิน ─────
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.admin_users where user_id = auth.uid()) $$;

-- ───── RLS: เปิดทุกตาราง ─────
alter table pc_items          enable row level security;
alter table pc_images         enable row level security;
alter table reservations      enable row level security;
alter table reservation_items enable row level security;
alter table admin_users       enable row level security;      -- ไม่มี policy = ไม่มีใครอ่านได้โดยตรง

drop policy if exists "public read items"  on pc_items;
drop policy if exists "admin items"        on pc_items;
drop policy if exists "public read images" on pc_images;
drop policy if exists "admin images"       on pc_images;
drop policy if exists "admin read reservations"      on reservations;
drop policy if exists "admin read reservation items" on reservation_items;

-- คนทั่วไปอ่านได้เฉพาะเครื่องที่ยังไม่ขาย / แอดมินทำได้ทุกอย่าง
create policy "public read items"  on pc_items  for select to anon, authenticated using (status <> 'sold');
create policy "admin items"        on pc_items  for all    to authenticated using (is_admin()) with check (is_admin());
create policy "public read images" on pc_images for select to anon, authenticated using (true);
create policy "admin images"       on pc_images for all    to authenticated using (is_admin()) with check (is_admin());
-- ใบจองมีข้อมูลส่วนบุคคล: เฉพาะแอดมินอ่านได้ (ลูกค้าดูใบจองผ่านฟังก์ชัน get_reservation ด้วยรหัสใบจอง)
create policy "admin read reservations"      on reservations      for select to authenticated using (is_admin());
create policy "admin read reservation items" on reservation_items for select to authenticated using (is_admin());

-- ───── คืนสถานะใบจองที่หมดอายุ ─────
create or replace function public.release_expired() returns void
language sql security definer set search_path = public as $$
    with expired as (
        update reservations set status = 'expired'
        where status = 'active' and expires_at < now() returning id
    )
    update pc_items set status = 'available'
    where status = 'reserved'
      and id in (select pc_id from reservation_items where reservation_id in (select id from expired));
$$;

-- ───── จองเครื่อง (atomic: ล็อกเครื่อง + ออกใบจองในครั้งเดียว) ─────
create or replace function public.create_reservation(p_first text, p_last text, p_dept text, p_pc_ids int[])
returns text language plpgsql security definer set search_path = public as $$
declare v_id int; v_code text; v_ids int[]; v_locked int;
begin
    p_first := trim(coalesce(p_first, '')); p_last := trim(coalesce(p_last, '')); p_dept := trim(coalesce(p_dept, ''));
    if p_first = '' or p_last = '' or p_dept = '' then raise exception 'กรุณากรอกข้อมูลให้ครบทุกช่อง'; end if;
    if length(p_first) > 100 or length(p_last) > 100 or length(p_dept) > 100 then raise exception 'ข้อมูลยาวเกินกำหนด'; end if;

    select array_agg(distinct x) into v_ids from unnest(coalesce(p_pc_ids, '{}')) x;
    if v_ids is null or cardinality(v_ids) > 5 then raise exception 'เลือกได้ครั้งละ 1-5 เครื่อง'; end if;

    perform release_expired();
    update pc_items set status = 'reserved' where id = any(v_ids) and status = 'available';
    get diagnostics v_locked = row_count;
    if v_locked <> cardinality(v_ids) then raise exception 'มีเครื่องที่ถูกจองไปก่อนแล้ว กรุณาเลือกใหม่'; end if;

    v_code := 'RS-' || to_char(now() at time zone 'Asia/Bangkok', 'YYMMDD') || '-'
              || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    insert into reservations (code, first_name, last_name, department, expires_at)
    values (v_code, p_first, p_last, p_dept, now() + interval '7 days')      -- ← จำนวนวันที่ถือสิทธิ์
    returning id into v_id;
    insert into reservation_items (reservation_id, pc_id) select v_id, unnest(v_ids);
    return v_code;
end $$;

-- ───── ดูใบจองด้วยรหัส (คืนเฉพาะใบเดียวที่รู้รหัส) ─────
create or replace function public.get_reservation(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r reservations;
begin
    perform release_expired();
    select * into r from reservations where code = upper(trim(p_code));
    if not found then return null; end if;
    return jsonb_build_object(
        'code', r.code, 'first_name', r.first_name, 'last_name', r.last_name, 'department', r.department,
        'status', r.status, 'created_at', r.created_at, 'expires_at', r.expires_at,
        'items', (select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'price', p.price) order by p.id), '[]'::jsonb)
                  from reservation_items ri join pc_items p on p.id = ri.pc_id where ri.reservation_id = r.id));
end $$;

-- ───── แอดมินปิดใบจอง: complete = รับของแล้ว (ขายแล้ว) / cancel = ยกเลิก ─────
create or replace function public.close_reservation(p_id int, p_action text) returns void
language plpgsql security definer set search_path = public as $$
begin
    if not is_admin() then raise exception 'ไม่มีสิทธิ์ดำเนินการ'; end if;
    if p_action not in ('complete', 'cancel') then raise exception 'คำสั่งไม่ถูกต้อง'; end if;
    update pc_items set status = case when p_action = 'complete' then 'sold' else 'available' end
    where id in (select pc_id from reservation_items where reservation_id = p_id)
      and exists (select 1 from reservations where id = p_id and status = 'active');
    update reservations set status = case when p_action = 'complete' then 'completed' else 'cancelled' end
    where id = p_id and status = 'active';
end $$;

-- ───── สิทธิ์เรียกฟังก์ชัน ─────
revoke execute on function public.is_admin(), public.close_reservation(int, text) from public, anon;
grant  execute on function public.is_admin(), public.close_reservation(int, text) to authenticated;
grant  execute on function public.release_expired(), public.create_reservation(text, text, text, int[]),
                           public.get_reservation(text) to anon, authenticated;

-- ───── สิทธิ์ระดับตาราง (GRANT) ─────
-- RLS คุมว่า "เห็นแถวไหน" แต่ต้องมี GRANT ก่อน role ถึงจะแตะตารางได้ (Supabase รุ่นใหม่ไม่ให้อัตโนมัติ)
grant usage on schema public to anon, authenticated;
grant select on pc_items, pc_images to anon, authenticated;
grant insert, update, delete on pc_items, pc_images to authenticated;
grant select on reservations, reservation_items to authenticated;

-- ───── Storage: bucket รูปภาพ (อ่านได้สาธารณะ / อัปโหลด-ลบได้เฉพาะแอดมิน) ─────
insert into storage.buckets (id, name, public) values ('pc-images', 'pc-images', true) on conflict (id) do nothing;
drop policy if exists "admin upload pc images" on storage.objects;
drop policy if exists "admin delete pc images" on storage.objects;
create policy "admin upload pc images" on storage.objects for insert to authenticated
    with check (bucket_id = 'pc-images' and public.is_admin());
create policy "admin delete pc images" on storage.objects for delete to authenticated
    using (bucket_id = 'pc-images' and public.is_admin());

-- ───── (ทางเลือก) ให้ฐานข้อมูลคืนสถานะเองทุก 10 นาที: เปิด extension pg_cron ก่อน ─────
-- select cron.schedule('release-expired', '*/10 * * * *', 'select public.release_expired()');

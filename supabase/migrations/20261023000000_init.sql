-- Allergy Menu schema.
-- Dish states are never stored: the app derives red/yellow/green from these facts.
-- "facts_changed_at" moves only when a fact a sign-off vouches for changes; a sign-off older than it is void.

create extension if not exists pgcrypto;

create table restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}$'),
  join_code text not null unique default encode(gen_random_bytes(5), 'hex'),
  recheck_days int not null default 90 check (recheck_days between 1 and 730),
  created_at timestamptz not null default now()
);

create table members (
  restaurant_id uuid not null references restaurants on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('owner', 'manager', 'staff')),
  display_name text not null check (length(trim(display_name)) > 0),
  primary key (restaurant_id, user_id)
);
create index on members (user_id);

create table allergens (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  name text not null,
  keywords text[] not null default '{}',
  sort int not null default 0,
  -- Sign-offs older than this never vouched for this allergen.
  created_at timestamptz not null default now(),
  unique (restaurant_id, name)
);

-- Anything bought or raw: a jar of mayo (barcode + label) or "romaine" (manual).
create table items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  name text not null check (length(trim(name)) > 0),
  brand text,
  gtin text,
  ingredients_text text,
  source text not null default 'manual' check (source in ('usda', 'off', 'label', 'manual')),
  source_date date,
  label_photo_path text,
  facts_changed_at timestamptz not null default now()
);
create index on items (restaurant_id);

create table item_allergens (
  item_id uuid not null references items on delete cascade,
  allergen_id uuid not null references allergens on delete cascade,
  kind text not null check (kind in ('contains', 'may_contain')),
  primary key (item_id, allergen_id)
);

create table components (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  name text not null check (length(trim(name)) > 0),
  facts_changed_at timestamptz not null default now()
);
create index on components (restaurant_id);

create table component_parts (
  id uuid primary key default gen_random_uuid(),
  component_id uuid not null references components on delete cascade,
  item_id uuid references items on delete cascade,
  child_component_id uuid references components on delete cascade,
  check ((item_id is null) <> (child_component_id is null)),
  check (child_component_id is distinct from component_id)
);
create index on component_parts (component_id);

create table dishes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  name text not null check (length(trim(name)) > 0),
  section text not null default 'Menu',
  description text,
  price text,
  active boolean not null default false,
  facts_changed_at timestamptz not null default now()
);
create index on dishes (restaurant_id);

create table dish_parts (
  id uuid primary key default gen_random_uuid(),
  dish_id uuid not null references dishes on delete cascade,
  item_id uuid references items on delete cascade,
  component_id uuid references components on delete cascade,
  removable boolean not null default false,
  removal_note text,
  check ((item_id is null) <> (component_id is null))
);
create index on dish_parts (dish_id);

-- Missing row = 'unknown' at every station.
create table dish_cross_contact (
  dish_id uuid not null references dishes on delete cascade,
  allergen_id uuid not null references allergens on delete cascade,
  fryer text not null default 'unknown' check (fryer in ('none', 'shared', 'unknown')),
  grill text not null default 'unknown' check (grill in ('none', 'shared', 'unknown')),
  prep text not null default 'unknown' check (prep in ('none', 'shared', 'unknown')),
  primary key (dish_id, allergen_id)
);

-- Append-only: no update/delete policy or grant exists.
create table signoffs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  target_type text not null check (target_type in ('item', 'component', 'dish')),
  target_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users,
  signer_name text not null default '',
  signed_at timestamptz not null default now(),
  -- Stamped at signing so raising recheck_days later can't revive a lapsed sign-off.
  expires_at timestamptz,
  -- The facts_changed_at the signer was looking at; the insert fails if the facts moved since.
  seen_facts_at timestamptz not null
);
create index on signoffs (target_id, signed_at desc);

-- ---------- membership helpers (definer: avoids RLS recursion on members) ----------

create function is_member(rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where restaurant_id = rid and user_id = auth.uid());
$$;

create function can_edit(rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where restaurant_id = rid and user_id = auth.uid()
                 and role in ('owner', 'manager'));
$$;

create function is_owner(rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where restaurant_id = rid and user_id = auth.uid() and role = 'owner');
$$;

-- ---------- facts_changed_at bookkeeping ----------

create function bump_item() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update items set facts_changed_at = clock_timestamp()
  where id in (new.item_id, old.item_id); -- both, in case a row is moved to another parent
  return null;
end $$;
create trigger item_allergens_bump after insert or update or delete on item_allergens
  for each row execute function bump_item();

create function item_facts() returns trigger language plpgsql as $$
begin
  if new.ingredients_text is distinct from old.ingredients_text then
    new.facts_changed_at := clock_timestamp();
  end if;
  return new;
end $$;
create trigger items_facts before update on items for each row execute function item_facts();

create function bump_component() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update components set facts_changed_at = clock_timestamp()
  where id in (new.component_id, old.component_id);
  return null;
end $$;
create trigger component_parts_bump after insert or update or delete on component_parts
  for each row execute function bump_component();

create function bump_dish() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update dishes set facts_changed_at = clock_timestamp()
  where id in (new.dish_id, old.dish_id);
  return null;
end $$;
create trigger dish_parts_bump after insert or update or delete on dish_parts
  for each row execute function bump_dish();
create trigger dish_cross_contact_bump after insert or update or delete on dish_cross_contact
  for each row execute function bump_dish();

-- Sign-off: server fills who/when/name; the target must belong to the same restaurant.
create function signoff_fill() returns trigger language plpgsql security definer set search_path = public as $$
declare owner_rid uuid; current_facts timestamptz;
begin
  new.user_id := auth.uid();
  new.signed_at := clock_timestamp();
  new.expires_at := new.signed_at + make_interval(days => (select recheck_days from restaurants where id = new.restaurant_id));
  select display_name into new.signer_name from members
    where restaurant_id = new.restaurant_id and user_id = auth.uid();
  case new.target_type
    when 'item' then select restaurant_id, facts_changed_at into owner_rid, current_facts from items where id = new.target_id;
    when 'component' then select restaurant_id, facts_changed_at into owner_rid, current_facts from components where id = new.target_id;
    when 'dish' then select restaurant_id, facts_changed_at into owner_rid, current_facts from dishes where id = new.target_id;
  end case;
  if owner_rid is distinct from new.restaurant_id then
    raise exception 'sign-off target not in this restaurant';
  end if;
  if current_facts > new.seen_facts_at then
    raise exception 'changed since you opened it: reload and check again before signing off';
  end if;
  return new;
end $$;
create trigger signoffs_fill before insert on signoffs for each row execute function signoff_fill();

-- Parts must stay inside one restaurant, and components may not contain themselves.
create function parts_same_restaurant() returns trigger language plpgsql security definer set search_path = public as $$
declare
  j jsonb := to_jsonb(new); -- the two part tables have different columns
  rid uuid;
  child uuid := (j->>'child_component_id')::uuid;
  comp uuid := (j->>'component_id')::uuid;
begin
  if tg_table_name = 'component_parts' then
    select restaurant_id into rid from components where id = comp;
    if child is not null and exists (
      with recursive tree(id) as (
        select child
        union select cp.child_component_id from component_parts cp join tree on cp.component_id = tree.id
        where cp.child_component_id is not null)
      select 1 from tree where id = comp) then
      raise exception 'component cannot contain itself';
    end if;
    comp := child;
  else
    select restaurant_id into rid from dishes where id = (j->>'dish_id')::uuid;
  end if;
  if (new.item_id is not null and (select restaurant_id from items where id = new.item_id) <> rid)
     or (comp is not null and (select restaurant_id from components where id = comp) <> rid) then
    raise exception 'part belongs to another restaurant';
  end if;
  return new;
end $$;
create trigger component_parts_check before insert or update on component_parts
  for each row execute function parts_same_restaurant();
create trigger dish_parts_check before insert or update on dish_parts
  for each row execute function parts_same_restaurant();

-- ---------- RLS ----------

alter table restaurants enable row level security;
alter table members enable row level security;
alter table allergens enable row level security;
alter table items enable row level security;
alter table item_allergens enable row level security;
alter table components enable row level security;
alter table component_parts enable row level security;
alter table dishes enable row level security;
alter table dish_parts enable row level security;
alter table dish_cross_contact enable row level security;
alter table signoffs enable row level security;

create policy read on restaurants for select using (is_member(id));
create policy edit on restaurants for update using (can_edit(id)) with check (can_edit(id));

create policy read on members for select using (is_member(restaurant_id));
create policy edit on members for update using (is_owner(restaurant_id) and user_id <> auth.uid())
  with check (is_owner(restaurant_id) and role <> 'owner');
create policy remove on members for delete using (is_owner(restaurant_id) and user_id <> auth.uid());

-- Tables keyed directly by restaurant_id.
do $$
declare t text;
begin
  foreach t in array array['allergens', 'items', 'components', 'dishes'] loop
    execute format('create policy read on %I for select using (is_member(restaurant_id))', t);
    execute format('create policy ins on %I for insert with check (can_edit(restaurant_id))', t);
    execute format('create policy upd on %I for update using (can_edit(restaurant_id)) with check (can_edit(restaurant_id))', t);
    execute format('create policy del on %I for delete using (can_edit(restaurant_id))', t);
  end loop;
end $$;

create policy read on item_allergens for select using (is_member((select restaurant_id from items where id = item_id)));
create policy write on item_allergens for all using (can_edit((select restaurant_id from items where id = item_id)))
  with check (can_edit((select restaurant_id from items where id = item_id)));

create policy read on component_parts for select using (is_member((select restaurant_id from components where id = component_id)));
create policy write on component_parts for all using (can_edit((select restaurant_id from components where id = component_id)))
  with check (can_edit((select restaurant_id from components where id = component_id)));

create policy read on dish_parts for select using (is_member((select restaurant_id from dishes where id = dish_id)));
create policy write on dish_parts for all using (can_edit((select restaurant_id from dishes where id = dish_id)))
  with check (can_edit((select restaurant_id from dishes where id = dish_id)));

create policy read on dish_cross_contact for select using (is_member((select restaurant_id from dishes where id = dish_id)));
create policy write on dish_cross_contact for all using (can_edit((select restaurant_id from dishes where id = dish_id)))
  with check (can_edit((select restaurant_id from dishes where id = dish_id)));

create policy read on signoffs for select using (is_member(restaurant_id));
create policy ins on signoffs for insert with check (can_edit(restaurant_id));
revoke update, delete, truncate on signoffs from anon, authenticated;

-- ---------- onboarding ----------

create function create_restaurant(p_name text, p_slug text, p_display_name text, p_allergens jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into restaurants (name, slug) values (p_name, p_slug) returning id into rid;
  insert into members values (rid, auth.uid(), 'owner', p_display_name);
  insert into allergens (restaurant_id, name, keywords, sort)
    select rid, a->>'name', array(select jsonb_array_elements_text(a->'keywords')), (ord - 1)::int
    from jsonb_array_elements(p_allergens) with ordinality as x(a, ord);
  return rid;
end $$;

create function join_restaurant(p_code text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into rid from restaurants where join_code = lower(trim(p_code));
  if rid is null then raise exception 'invalid join code'; end if;
  insert into members values (rid, auth.uid(), 'staff', p_display_name) on conflict do nothing;
  return rid;
end $$;

-- ---------- the one public read path ----------
-- Guests (anon) get active dishes only; members also get drafts. Nothing else is exposed.

create function menu_snapshot(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r restaurants; member boolean;
begin
  select * into r from restaurants where slug = p_slug;
  if r.id is null then return null; end if;
  member := is_member(r.id);
  return jsonb_build_object(
    'generatedAt', now(),
    'restaurant', jsonb_build_object('id', r.id, 'name', r.name, 'slug', r.slug, 'recheckDays', r.recheck_days),
    'allergens', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'createdAt', a.created_at) order by a.sort, a.name)
                           from allergens a where a.restaurant_id = r.id), '[]'),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.name, 'factsChangedAt', i.facts_changed_at,
        'allergens', coalesce((select jsonb_agg(jsonb_build_object('allergenId', ia.allergen_id, 'kind', ia.kind))
                               from item_allergens ia where ia.item_id = i.id), '[]')))
      from items i where i.restaurant_id = r.id), '[]'),
    'components', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'factsChangedAt', c.facts_changed_at,
        'parts', coalesce((select jsonb_agg(jsonb_build_object('itemId', cp.item_id, 'componentId', cp.child_component_id))
                           from component_parts cp where cp.component_id = c.id), '[]')))
      from components c where c.restaurant_id = r.id), '[]'),
    'dishes', coalesce((select jsonb_agg(jsonb_build_object(
        'id', d.id, 'name', d.name, 'section', d.section, 'description', d.description, 'price', d.price,
        'active', d.active, 'factsChangedAt', d.facts_changed_at,
        'parts', coalesce((select jsonb_agg(jsonb_build_object('itemId', dp.item_id, 'componentId', dp.component_id,
                                  'removable', dp.removable, 'removalNote', dp.removal_note))
                           from dish_parts dp where dp.dish_id = d.id), '[]'),
        'crossContact', coalesce((select jsonb_agg(jsonb_build_object('allergenId', x.allergen_id,
                                  'fryer', x.fryer, 'grill', x.grill, 'prep', x.prep))
                           from dish_cross_contact x where x.dish_id = d.id), '[]'))
        order by d.section, d.name)
      from dishes d where d.restaurant_id = r.id and (d.active or member)), '[]'),
    'signoffs', coalesce((select jsonb_agg(jsonb_build_object('targetId', s.target_id, 'signerName', s.signer_name,
                                  'signedAt', s.signed_at, 'expiresAt', s.expires_at))
      from (select distinct on (target_id) target_id, signer_name, signed_at, expires_at from signoffs
            where restaurant_id = r.id order by target_id, signed_at desc) s), '[]')
  );
end $$;

revoke execute on function menu_snapshot(text) from public;
grant execute on function menu_snapshot(text) to anon, authenticated;
revoke execute on function create_restaurant(text, text, text, jsonb) from public, anon;
revoke execute on function join_restaurant(text, text) from public, anon;
grant execute on function create_restaurant(text, text, text, jsonb), join_restaurant(text, text) to authenticated;

-- ---------- label photos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('labels', 'labels', false, 15728640, array['image/*']) on conflict do nothing;
create policy "labels read" on storage.objects for select
  using (bucket_id = 'labels' and is_member(((storage.foldername(name))[1])::uuid));
create policy "labels write" on storage.objects for insert
  with check (bucket_id = 'labels' and can_edit(((storage.foldername(name))[1])::uuid));

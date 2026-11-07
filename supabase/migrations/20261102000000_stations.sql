-- Cross-contact by station: set up each station (fryer, grill...) once, then a dish just lists the stations it uses.
-- What a station is exposed to is worked out from the menu dishes cooked there, plus anything listed by hand
-- (specials, staff meals: food that goes through it but isn't on the menu).
create table stations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  name text not null check (length(trim(name)) > 0),
  -- ponytail: an id array, not a join table; a stale id (allergen gone) just matches nothing.
  allergen_ids uuid[] not null default '{}',
  -- Dedicated station (say, a fryer kept for allergy orders). Exposure still comes from what is cooked there;
  -- the flag only makes the app warn when a dish brings an allergen in.
  allergen_free boolean not null default false,
  created_at timestamptz not null default now()
);
create index on stations (restaurant_id);

-- Until a dish's stations are answered, guests see it as "prepared in a shared kitchen". Answered with no rows
-- means it goes through no shared station.
alter table dishes add column stations_answered boolean not null default false;
create function dish_facts() returns trigger language plpgsql as $$
begin
  if new.stations_answered is distinct from old.stations_answered then
    new.facts_changed_at := clock_timestamp();
  end if;
  return new;
end $$;
create trigger dishes_facts before update on dishes for each row execute function dish_facts();

create table dish_stations (
  dish_id uuid not null references dishes on delete cascade,
  station_id uuid not null references stations on delete cascade,
  -- The kitchen can cook this dish apart on request (fresh oil, clean pan): guests are told to ask for it.
  separate boolean not null default false,
  primary key (dish_id, station_id)
);
create index on dish_stations (station_id);

-- Replaced by stations. Only seeded demo data lived here; `pnpm seed` rebuilds it.
drop table dish_cross_contact;

create trigger dish_stations_bump after insert or update or delete on dish_stations
  for each row execute function bump_dish();

-- A station's hand-listed allergens are facts its dishes' sign-offs vouch for.
create function bump_station_dishes() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update dishes set facts_changed_at = clock_timestamp()
  where id in (select dish_id from dish_stations where station_id = new.id);
  return null;
end $$;
create trigger stations_bump after update of allergen_ids on stations
  for each row when (old.allergen_ids is distinct from new.allergen_ids) execute function bump_station_dishes();

create function dish_station_same_restaurant() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select restaurant_id from dishes where id = new.dish_id) <> (select restaurant_id from stations where id = new.station_id) then
    raise exception 'station belongs to another restaurant';
  end if;
  return new;
end $$;
create trigger dish_stations_check before insert or update on dish_stations
  for each row execute function dish_station_same_restaurant();

alter table stations enable row level security;
alter table dish_stations enable row level security;
create policy read on stations for select using (is_member(restaurant_id));
create policy ins on stations for insert with check (can_edit(restaurant_id));
create policy upd on stations for update using (can_edit(restaurant_id)) with check (can_edit(restaurant_id));
create policy del on stations for delete using (can_edit(restaurant_id));
create policy read on dish_stations for select using (is_member((select restaurant_id from dishes where id = dish_id)));
create policy write on dish_stations for all using (can_edit((select restaurant_id from dishes where id = dish_id)))
  with check (can_edit((select restaurant_id from dishes where id = dish_id)));

-- Every restaurant starts with the two stations that carry allergens between dishes: shared oil and a shared griddle.
insert into stations (restaurant_id, name)
  select r.id, s.name from restaurants r, unnest(array['Fryer', 'Grill / flat-top']) s(name);

create or replace function create_restaurant(p_name text, p_slug text, p_display_name text, p_allergens jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into restaurants (name, slug) values (p_name, p_slug) returning id into rid;
  insert into members values (rid, auth.uid(), 'owner', p_display_name);
  insert into allergens (restaurant_id, name, keywords, sort)
    select rid, a->>'name', array(select jsonb_array_elements_text(a->'keywords')), (ord - 1)::int
    from jsonb_array_elements(p_allergens) with ordinality as x(a, ord);
  insert into stations (restaurant_id, name)
    select rid, unnest(array['Fryer', 'Grill / flat-top']);
  return rid;
end $$;

create or replace function menu_snapshot(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r restaurants; member boolean;
begin
  select * into r from restaurants where slug = p_slug;
  if r.id is null then return null; end if;
  member := is_member(r.id);
  return jsonb_build_object(
    'generatedAt', now(),
    'restaurant', jsonb_build_object('id', r.id, 'name', r.name, 'slug', r.slug, 'recheckDays', r.recheck_days,
      'logoLight', r.logo_light, 'logoDark', r.logo_dark, 'accent', r.accent, 'accent2', r.accent2),
    'allergens', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'createdAt', a.created_at) order by a.sort, a.name)
                           from allergens a where a.restaurant_id = r.id), '[]'),
    'stations', coalesce((select jsonb_agg(jsonb_build_object('id', st.id, 'name', st.name, 'allergenIds', st.allergen_ids) order by st.created_at, st.name)
                          from stations st where st.restaurant_id = r.id), '[]'),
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
        'active', d.active, 'factsChangedAt', d.facts_changed_at, 'stationsAnswered', d.stations_answered,
        'parts', coalesce((select jsonb_agg(jsonb_build_object('itemId', dp.item_id, 'componentId', dp.component_id,
                                  'removable', dp.removable, 'removalNote', dp.removal_note))
                           from dish_parts dp where dp.dish_id = d.id), '[]'),
        'stations', coalesce((select jsonb_agg(jsonb_build_object('stationId', ds.station_id, 'separate', ds.separate))
                           from dish_stations ds where ds.dish_id = d.id), '[]'))
        order by d.section, d.name)
      from dishes d where d.restaurant_id = r.id and (d.active or member)), '[]'),
    'signoffs', coalesce((select jsonb_agg(jsonb_build_object('targetId', s.target_id, 'signerName', s.signer_name,
                                  'signedAt', s.signed_at, 'expiresAt', s.expires_at))
      from (select distinct on (target_id) target_id, signer_name, signed_at, expires_at from signoffs
            where restaurant_id = r.id order by target_id, signed_at desc) s), '[]')
  );
end $$;

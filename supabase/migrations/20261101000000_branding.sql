-- White-label: each restaurant's logo (one, or a light and a dark one) and two accent colours.
alter table restaurants
  add column logo_light text,
  add column logo_dark text,
  add column accent text check (accent ~ '^#[0-9a-f]{6}$'),
  add column accent2 text check (accent2 ~ '^#[0-9a-f]{6}$');

-- Logos are public: guests load them on the menu without signing in. Writes are editors-only, under <restaurant id>/.
-- No SVG: a public SVG can carry script that runs when the file is opened directly.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('logos', 'logos', true, 2097152, array['image/png', 'image/jpeg', 'image/webp']) on conflict do nothing;
create policy "logos write" on storage.objects for insert
  with check (bucket_id = 'logos' and can_edit(((storage.foldername(name))[1])::uuid));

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

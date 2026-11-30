-- Older seed records omit geography entirely; schema defaults previously made
-- these appear to be in Almaty city. Preserve owner edits and other locations.
UPDATE hub_catalog SET data=jsonb_set(jsonb_set(data,'{region}','"Almaty Region"'::jsonb),'{city}','""'::jsonb),updated_at=now()
WHERE id='charyn' AND owner_edited=false
  AND COALESCE(NULLIF(data->>'region',''),'Almaty')='Almaty'
  AND COALESCE(NULLIF(data->>'city',''),'Almaty')='Almaty';

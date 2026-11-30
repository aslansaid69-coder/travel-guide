-- Repair only untouched seed geography; preserve every owner-edited record.
UPDATE hub_catalog SET data=jsonb_set(jsonb_set(data,'{region}','"Almaty Region"'::jsonb),'{city}','""'::jsonb),updated_at=now()
WHERE id='charyn' AND owner_edited=false AND data->>'region'='Almaty' AND data->>'city'='Almaty';

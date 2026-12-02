-- Property capacity limits; existing over-limit properties are preserved.
CREATE TABLE IF NOT EXISTS private.property_unit_limits (
 property_kind text PRIMARY KEY CHECK (property_kind IN ('building','compound','village')),
 max_units integer NOT NULL CHECK (max_units > 0)
);
-- @statement
INSERT INTO private.property_unit_limits VALUES ('building',60),('compound',500),('village',1000) ON CONFLICT (property_kind) DO NOTHING;
-- @statement
CREATE OR REPLACE FUNCTION private.enforce_property_capacity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cap integer; actual_count integer;
BEGIN
 SELECT max_units INTO STRICT cap FROM private.property_unit_limits WHERE property_kind=NEW.property_kind;
 IF TG_OP='UPDATE' THEN
  IF NEW.property_kind=OLD.property_kind AND NEW.total_units<=OLD.total_units THEN RETURN NEW; END IF;
  SELECT count(*) INTO actual_count FROM public.apartments WHERE building_id=OLD.id;
 ELSE actual_count:=0;
 END IF;
 IF greatest(NEW.total_units,actual_count)>cap THEN
  RAISE EXCEPTION 'الحد الأقصى لعدد الوحدات لهذا النوع هو %',cap USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
-- @statement
CREATE OR REPLACE TRIGGER enforce_property_capacity BEFORE INSERT OR UPDATE OF total_units,property_kind ON public.buildings FOR EACH ROW EXECUTE FUNCTION private.enforce_property_capacity();
-- @statement
CREATE OR REPLACE FUNCTION private.enforce_unit_capacity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE kind text; cap integer; actual_count integer;
BEGIN
 IF TG_OP='UPDATE' THEN IF NEW.building_id=OLD.building_id THEN RETURN NEW; END IF; END IF;
 SELECT property_kind INTO STRICT kind FROM public.buildings WHERE id=NEW.building_id FOR UPDATE;
 SELECT max_units INTO STRICT cap FROM private.property_unit_limits WHERE property_kind=kind;
 SELECT count(*) INTO actual_count FROM public.apartments WHERE building_id=NEW.building_id;
 IF actual_count>=cap THEN RAISE EXCEPTION 'الحد الأقصى لعدد الوحدات لهذا النوع هو %',cap USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
-- @statement
CREATE OR REPLACE TRIGGER enforce_unit_capacity BEFORE INSERT OR UPDATE OF building_id ON public.apartments FOR EACH ROW EXECUTE FUNCTION private.enforce_unit_capacity();

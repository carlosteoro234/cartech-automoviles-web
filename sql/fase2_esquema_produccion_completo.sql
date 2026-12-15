-- ============================================================================
-- FASE 2 — ESQUEMA SQL COMPLETO DE PRODUCCIÓN (CARTECH AUTOMÓVILES)
-- Ejecutar UNA SOLA VEZ en el proyecto NUEVO de Supabase PRODUCCIÓN
-- (SQL Editor -> New query -> Pegar todo -> Run)
-- ============================================================================
-- Incluye:
--   1. Las 12 tablas exactas con llaves foráneas e índices.
--   2. Secuencia atómica CT-00001 + normalización de placas + bloqueo de placa activa.
--   3. Funciones RPC seguras (cartech_check_plate_status, cartech_list_linkable_users).
--   4. Políticas RLS definitivas (aislamiento simétrico, vista espejo inversionistas,
--      permisos de estado para master/validador y peritajes para socios vinculados).
--   5. Trigger automático para crear perfil en public.profiles al crear usuario en Auth.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1) TABLAS PRINCIPALES (12 TABLAS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text,
  role text NOT NULL DEFAULT 'merchant',
  is_active boolean NOT NULL DEFAULT true,
  allowed_modules text[] DEFAULT ARRAY['inventario', 'peritaje', 'prospectos', 'directorio'],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone text DEFAULT '',
  email text DEFAULT '',
  document_id text DEFAULT '',
  tags text[] NOT NULL DEFAULT ARRAY['Cliente Final'],
  notes text DEFAULT '',
  capital_base numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.money_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  balance numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plate text NOT NULL,
  vehicle_model text DEFAULT '',
  mileage numeric NOT NULL DEFAULT 0,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  tipo_peritaje text NOT NULL DEFAULT 'previo_compra' CHECK (tipo_peritaje IN ('previo_compra', 'cliente_final')),
  is_locked boolean NOT NULL DEFAULT false,
  inspection_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_score numeric NOT NULL DEFAULT 0,
  estimated_repairs numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'REALIZADO',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.prospects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'COMPRA' CHECK (type IN ('COMPRA', 'VENTA')),
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  plate text,
  vehicle_info text DEFAULT '',
  inspection_id uuid REFERENCES public.inspections(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'SEGUIMIENTO',
  notes text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  vehicle_code text UNIQUE,
  is_repurchase boolean NOT NULL DEFAULT false,
  previous_vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  plate text NOT NULL,
  brand text DEFAULT '',
  model text DEFAULT '',
  year integer DEFAULT EXTRACT(YEAR FROM now())::integer,
  color text DEFAULT '',
  mileage numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'EN_COMPRA',
  soat_date date,
  tecno_date date,
  is_insured boolean NOT NULL DEFAULT false,
  insurance_date date,
  has_lien boolean NOT NULL DEFAULT false,
  lien_entity text,
  seller_contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  buyer_contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  inspection_id uuid REFERENCES public.inspections(id) ON DELETE SET NULL,
  purchase_price numeric NOT NULL DEFAULT 0,
  published_price numeric NOT NULL DEFAULT 0,
  sale_price numeric NOT NULL DEFAULT 0,
  own_capital numeric NOT NULL DEFAULT 0,
  purchase_location_id uuid REFERENCES public.money_locations(id) ON DELETE SET NULL,
  sale_location_id uuid REFERENCES public.money_locations(id) ON DELETE SET NULL,
  approver_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  purchased_at date,
  sold_at date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vehicle_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  linked_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  role text NOT NULL DEFAULT 'INVERSIONISTA',
  capital_amount numeric NOT NULL DEFAULT 0,
  profit_percentage numeric NOT NULL DEFAULT 0,
  invitation_status text NOT NULL DEFAULT 'ACEPTADA',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vehicle_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  concept text NOT NULL,
  amount numeric NOT NULL DEFAULT 0,
  paid_by_type text NOT NULL DEFAULT 'PROPIO',
  money_location_id uuid REFERENCES public.money_locations(id) ON DELETE SET NULL,
  participant_contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  approval_status text NOT NULL DEFAULT 'APROBADO',
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  rejection_reason text,
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.partner_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  movement_type text NOT NULL,
  amount numeric NOT NULL DEFAULT 0,
  notes text DEFAULT '',
  money_location_id uuid REFERENCES public.money_locations(id) ON DELETE SET NULL,
  movement_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.own_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  concept text NOT NULL,
  category text NOT NULL DEFAULT 'Otros',
  amount numeric NOT NULL DEFAULT 0,
  money_location_id uuid REFERENCES public.money_locations(id) ON DELETE SET NULL,
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.transfer_sheets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL UNIQUE REFERENCES public.vehicles(id) ON DELETE CASCADE,
  client_name text DEFAULT '',
  sheet_date date DEFAULT CURRENT_DATE,
  sale_price numeric NOT NULL DEFAULT 0,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_seller numeric NOT NULL DEFAULT 0,
  total_buyer numeric NOT NULL DEFAULT 0,
  liquidated_by text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  reason text DEFAULT '',
  changes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 2) SECUENCIA ATÓMICA CT-00001, ÍNDICES Y TRIGGERS
-- ============================================================================
CREATE SEQUENCE IF NOT EXISTS public.vehicles_ct_seq START 1 INCREMENT 1;

CREATE INDEX IF NOT EXISTS idx_inspections_plate_tipo ON public.inspections (plate, tipo_peritaje);
CREATE INDEX IF NOT EXISTS idx_vehicles_owner ON public.vehicles (owner_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_participants_veh ON public.vehicle_participants (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_participants_linked ON public.vehicle_participants (linked_user_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_expenses_veh ON public.vehicle_expenses (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_partner_movements_contact ON public.partner_movements (contact_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs (created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_vehicles_active_plate_unique
  ON public.vehicles ((regexp_replace(upper(plate), '[^A-Z0-9]', '', 'g')))
  WHERE status NOT IN ('VENDIDO', 'ANULADO', 'CERRADO');

CREATE OR REPLACE FUNCTION public.cartech_vehicles_before_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.plate IS NOT NULL THEN
    NEW.plate := regexp_replace(upper(NEW.plate), '[^A-Z0-9]', '', 'g');
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.vehicle_code IS NULL OR btrim(NEW.vehicle_code) = '' THEN
      NEW.vehicle_code := 'CT-' || lpad(nextval('public.vehicles_ct_seq')::text, 5, '0');
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.vehicle_code IS NOT NULL AND btrim(OLD.vehicle_code) <> '' THEN
      NEW.vehicle_code := OLD.vehicle_code;
    END IF;
    NEW.updated_at := now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cartech_vehicles_before_write ON public.vehicles;
CREATE TRIGGER trg_cartech_vehicles_before_write
  BEFORE INSERT OR UPDATE ON public.vehicles
  FOR EACH ROW
  EXECUTE FUNCTION public.cartech_vehicles_before_write();

-- Crear automáticamente fila en public.profiles al registrar usuario en Auth
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, is_active)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    'merchant',
    true
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- ============================================================================
-- 3) FUNCIONES RPC SEGURAS Y HELPERS RLS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cartech_is_active_user()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND COALESCE(p.is_active, true) = true);
$$;

CREATE OR REPLACE FUNCTION public.cartech_is_master()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND lower(btrim(COALESCE(p.role, ''))) IN ('master', 'admin', 'administrador')
      AND COALESCE(p.is_active, true) = true
  );
$$;

CREATE OR REPLACE FUNCTION public.cartech_is_vehicle_owner(v_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.vehicles v WHERE v.id = v_id AND v.owner_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.cartech_is_vehicle_participant(v_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.vehicle_participants vp WHERE vp.vehicle_id = v_id AND vp.linked_user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.vehicles v WHERE v.id = v_id AND v.approver_user_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.cartech_is_vehicle_co_partner(v_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vehicle_participants vp
    WHERE vp.vehicle_id = v_id AND vp.linked_user_id = auth.uid() AND upper(COALESCE(vp.role, '')) = 'SOCIO_NEGOCIO'
  );
$$;

CREATE OR REPLACE FUNCTION public.cartech_is_co_partner_for_plate(p_plate text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vehicles v
    JOIN public.vehicle_participants vp ON vp.vehicle_id = v.id
    WHERE regexp_replace(upper(COALESCE(v.plate, '')), '[^A-Z0-9]', '', 'g')
        = regexp_replace(upper(COALESCE(p_plate, '')), '[^A-Z0-9]', '', 'g')
      AND vp.linked_user_id = auth.uid()
      AND upper(COALESCE(vp.role, '')) = 'SOCIO_NEGOCIO'
  );
$$;

CREATE OR REPLACE FUNCTION public.cartech_has_linked_vehicle_plate(p_plate text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vehicles v
    WHERE regexp_replace(upper(COALESCE(v.plate, '')), '[^A-Z0-9]', '', 'g')
        = regexp_replace(upper(COALESCE(p_plate, '')), '[^A-Z0-9]', '', 'g')
      AND (
        v.owner_id = auth.uid()
        OR EXISTS (SELECT 1 FROM public.vehicle_participants vp WHERE vp.vehicle_id = v.id AND vp.linked_user_id = auth.uid())
        OR v.approver_user_id = auth.uid()
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.cartech_check_plate_status(p_plate text, p_exclude_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_norm text;
  v_active_exists boolean := false;
  v_sold_count integer := 0;
  v_last_code text := null;
  v_last_id uuid := null;
BEGIN
  IF auth.uid() IS NULL THEN RETURN jsonb_build_object('status', 'UNAUTHORIZED'); END IF;
  v_norm := regexp_replace(upper(COALESCE(p_plate, '')), '[^A-Z0-9]', '', 'g');
  IF length(v_norm) < 3 THEN RETURN jsonb_build_object('status', 'INVALID', 'plate', v_norm); END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.vehicles v
    WHERE regexp_replace(upper(COALESCE(v.plate, '')), '[^A-Z0-9]', '', 'g') = v_norm
      AND (p_exclude_id IS NULL OR v.id <> p_exclude_id)
      AND upper(COALESCE(v.status, '')) NOT IN ('VENDIDO', 'ANULADO', 'CERRADO')
  ) INTO v_active_exists;

  IF v_active_exists THEN
    RETURN jsonb_build_object('status', 'ACTIVE', 'plate', v_norm);
  END IF;

  SELECT COUNT(*) INTO v_sold_count
  FROM public.vehicles v
  WHERE regexp_replace(upper(COALESCE(v.plate, '')), '[^A-Z0-9]', '', 'g') = v_norm
    AND (p_exclude_id IS NULL OR v.id <> p_exclude_id)
    AND upper(COALESCE(v.status, '')) IN ('VENDIDO', 'CERRADO');

  IF v_sold_count > 0 THEN
    SELECT v.vehicle_code, v.id INTO v_last_code, v_last_id
    FROM public.vehicles v
    WHERE regexp_replace(upper(COALESCE(v.plate, '')), '[^A-Z0-9]', '', 'g') = v_norm
      AND (p_exclude_id IS NULL OR v.id <> p_exclude_id)
      AND upper(COALESCE(v.status, '')) IN ('VENDIDO', 'CERRADO')
    ORDER BY COALESCE(v.sold_at::timestamptz, v.created_at) DESC
    LIMIT 1;

    RETURN jsonb_build_object(
      'status', 'SOLD_HISTORY', 'plate', v_norm,
      'previous_count', v_sold_count, 'last_code', v_last_code, 'last_vehicle_id', v_last_id
    );
  END IF;

  RETURN jsonb_build_object('status', 'AVAILABLE', 'plate', v_norm);
END;
$$;

CREATE OR REPLACE FUNCTION public.cartech_list_linkable_users()
RETURNS TABLE (id uuid, full_name text, email text, role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.full_name, p.email, p.role
  FROM public.profiles p
  WHERE COALESCE(p.is_active, true) = true
    AND EXISTS (SELECT 1 FROM public.profiles me WHERE me.id = auth.uid() AND COALESCE(me.is_active, true) = true)
  ORDER BY p.full_name ASC NULLS LAST, p.email ASC;
$$;

-- ============================================================================
-- 4) POLÍTICAS RLS DEFINITIVAS EN LAS 12 TABLAS
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.money_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prospects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.own_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfer_sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- PROFILES
CREATE POLICY "profiles_select_self_or_master" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid() OR public.cartech_is_master());
CREATE POLICY "profiles_insert_self_merchant_or_master" ON public.profiles FOR INSERT TO authenticated WITH CHECK (public.cartech_is_master() OR (id = auth.uid() AND COALESCE(role, 'merchant') = 'merchant'));
CREATE POLICY "profiles_update_master_only" ON public.profiles FOR UPDATE TO authenticated USING (public.cartech_is_master()) WITH CHECK (public.cartech_is_master());
CREATE POLICY "profiles_delete_master_only" ON public.profiles FOR DELETE TO authenticated USING (public.cartech_is_master() AND id <> auth.uid());

-- VEHICLES
CREATE POLICY "vehicles_select_owner_or_linked" ON public.vehicles FOR SELECT TO authenticated USING (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_participant(id)));
CREATE POLICY "vehicles_insert_owner_only" ON public.vehicles FOR INSERT TO authenticated WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid());
CREATE POLICY "vehicles_update_owner_validator_or_master" ON public.vehicles FOR UPDATE TO authenticated
  USING (public.cartech_is_active_user() AND (owner_id = auth.uid() OR approver_user_id = auth.uid() OR (public.cartech_is_master() AND public.cartech_is_vehicle_participant(id))))
  WITH CHECK (public.cartech_is_active_user() AND (owner_id = auth.uid() OR approver_user_id = auth.uid() OR (public.cartech_is_master() AND public.cartech_is_vehicle_participant(id))));
CREATE POLICY "vehicles_delete_owner_only" ON public.vehicles FOR DELETE TO authenticated USING (public.cartech_is_active_user() AND owner_id = auth.uid());

-- VEHICLE_PARTICIPANTS (Vista Espejo en BD)
CREATE POLICY "vehicle_participants_select_mirror" ON public.vehicle_participants FOR SELECT TO authenticated USING (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id) OR linked_user_id = auth.uid()));
CREATE POLICY "vehicle_participants_insert_owner" ON public.vehicle_participants FOR INSERT TO authenticated WITH CHECK (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id)));
CREATE POLICY "vehicle_participants_update_owner" ON public.vehicle_participants FOR UPDATE TO authenticated USING (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id))) WITH CHECK (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id)));
CREATE POLICY "vehicle_participants_delete_owner" ON public.vehicle_participants FOR DELETE TO authenticated USING (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id)));

-- VEHICLE_EXPENSES
CREATE POLICY "vehicle_expenses_select_owner_or_linked" ON public.vehicle_expenses FOR SELECT TO authenticated USING (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id) OR public.cartech_is_vehicle_participant(vehicle_id)));
CREATE POLICY "vehicle_expenses_insert_owner_or_copartner" ON public.vehicle_expenses FOR INSERT TO authenticated WITH CHECK (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id) OR public.cartech_is_vehicle_co_partner(vehicle_id)));
CREATE POLICY "vehicle_expenses_update_owner_or_approver" ON public.vehicle_expenses FOR UPDATE TO authenticated USING (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id) OR EXISTS (SELECT 1 FROM public.vehicles v WHERE v.id = vehicle_id AND v.approver_user_id = auth.uid()))) WITH CHECK (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id) OR EXISTS (SELECT 1 FROM public.vehicles v WHERE v.id = vehicle_id AND v.approver_user_id = auth.uid())));
CREATE POLICY "vehicle_expenses_delete_owner_only" ON public.vehicle_expenses FOR DELETE TO authenticated USING (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id)));

-- TRANSFER_SHEETS
CREATE POLICY "transfer_sheets_select_owner_or_linked" ON public.transfer_sheets FOR SELECT TO authenticated USING (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id) OR public.cartech_is_vehicle_participant(vehicle_id)));
CREATE POLICY "transfer_sheets_write_owner_only" ON public.transfer_sheets FOR ALL TO authenticated USING (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id))) WITH CHECK (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id)));

-- INSPECTIONS
CREATE POLICY "inspections_select_isolated_or_linked" ON public.inspections FOR SELECT TO authenticated USING (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_co_partner_for_plate(plate) OR (tipo_peritaje = 'cliente_final' AND public.cartech_has_linked_vehicle_plate(plate))));
CREATE POLICY "inspections_insert_owner_or_copartner" ON public.inspections FOR INSERT TO authenticated WITH CHECK (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_co_partner_for_plate(plate)));
CREATE POLICY "inspections_update_owner_or_copartner_unlocked" ON public.inspections FOR UPDATE TO authenticated USING (public.cartech_is_active_user() AND COALESCE(is_locked, false) = false AND (owner_id = auth.uid() OR public.cartech_is_co_partner_for_plate(plate))) WITH CHECK (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_co_partner_for_plate(plate)));
CREATE POLICY "inspections_delete_owner_unlocked" ON public.inspections FOR DELETE TO authenticated USING (public.cartech_is_active_user() AND owner_id = auth.uid() AND COALESCE(is_locked, false) = false);

-- TABLAS 100% PRIVADAS POR USUARIO
CREATE POLICY "contacts_owner_only" ON public.contacts FOR ALL TO authenticated USING (public.cartech_is_active_user() AND owner_id = auth.uid()) WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid());
CREATE POLICY "prospects_owner_only" ON public.prospects FOR ALL TO authenticated USING (public.cartech_is_active_user() AND owner_id = auth.uid()) WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid());
CREATE POLICY "partner_movements_owner_only" ON public.partner_movements FOR ALL TO authenticated USING (public.cartech_is_active_user() AND owner_id = auth.uid()) WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid());
CREATE POLICY "own_expenses_owner_only" ON public.own_expenses FOR ALL TO authenticated USING (public.cartech_is_active_user() AND owner_id = auth.uid()) WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid());
CREATE POLICY "money_locations_owner_only" ON public.money_locations FOR ALL TO authenticated USING (public.cartech_is_active_user() AND owner_id = auth.uid()) WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid());

-- AUDIT_LOGS (Inmutable)
CREATE POLICY "audit_logs_select_owner_only" ON public.audit_logs FOR SELECT TO authenticated USING (public.cartech_is_active_user() AND owner_id = auth.uid());
CREATE POLICY "audit_logs_insert_active_user" ON public.audit_logs FOR INSERT TO authenticated WITH CHECK (public.cartech_is_active_user() AND user_id = auth.uid());

-- VERIFICACIÓN FINAL
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'profiles','contacts','money_locations','inspections','prospects','vehicles',
    'vehicle_participants','vehicle_expenses','partner_movements','own_expenses',
    'transfer_sheets','audit_logs'
  )
ORDER BY tablename;

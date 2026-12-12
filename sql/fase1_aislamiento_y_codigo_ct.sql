-- ============================================================================
-- AISLAMIENTO TOTAL MULTIUSUARIO (RLS SIMÉTRICO) + CÓDIGO ÚNICO CT-00001
-- + BLOQUEO GLOBAL DE PLACAS ACTIVAS + FLUJO DE RECOMPRA
-- Proyecto: Cartech Automóviles (Entorno PRUEBAS — Supabase)
-- ============================================================================
-- INSTRUCCIONES:
-- 1. Abre tu proyecto de PRUEBAS en Supabase -> SQL Editor -> New query.
-- 2. Pega TODO este archivo y haz clic en "Run".
-- 3. Es seguro y no destructivo: conserva todos tus vehículos y registros,
--    asignando códigos consecutivos CT-00001, CT-00002... a los ya existentes.
-- ============================================================================

-- ============================================================================
-- PARTE 1: CÓDIGO CONSECUTIVO ÚNICO CT-00001 Y SOPORTE DE RECOMPRA
-- ============================================================================
CREATE SEQUENCE IF NOT EXISTS public.vehicles_ct_seq START 1 INCREMENT 1;

ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS vehicle_code text;

ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS is_repurchase boolean NOT NULL DEFAULT false;

ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS previous_vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL;

-- Asignar código consecutivo CT-00001... a vehículos existentes que aún no tengan código
WITH ordered AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY created_at ASC, id ASC) AS rn
  FROM public.vehicles
  WHERE vehicle_code IS NULL OR btrim(vehicle_code) = ''
),
max_existing AS (
  SELECT COALESCE(
    MAX(
      CASE
        WHEN vehicle_code ~ '^CT-[0-9]+$' THEN substring(vehicle_code FROM 4)::bigint
        ELSE 0
      END
    ),
    0
  ) AS base_num
  FROM public.vehicles
)
UPDATE public.vehicles v
SET vehicle_code = 'CT-' || lpad((m.base_num + o.rn)::text, 5, '0')
FROM ordered o, max_existing m
WHERE v.id = o.id;

-- Sincronizar la secuencia atómica con el mayor código CT-XXXXX actual
SELECT setval(
  'public.vehicles_ct_seq',
  GREATEST(
    1,
    COALESCE(
      (SELECT MAX(substring(vehicle_code FROM 4)::bigint) FROM public.vehicles WHERE vehicle_code ~ '^CT-[0-9]+$'),
      0
    )
  ),
  EXISTS (SELECT 1 FROM public.vehicles WHERE vehicle_code ~ '^CT-[0-9]+$')
);

-- Índice único sobre vehicle_code
CREATE UNIQUE INDEX IF NOT EXISTS idx_vehicles_vehicle_code_unique
  ON public.vehicles (vehicle_code)
  WHERE vehicle_code IS NOT NULL;

-- Normalizar placas existentes a MAYÚSCULAS sin espacios ni guiones
UPDATE public.vehicles
SET plate = regexp_replace(upper(COALESCE(plate, '')), '[^A-Z0-9]', '', 'g')
WHERE plate IS NOT NULL
  AND plate <> regexp_replace(upper(COALESCE(plate, '')), '[^A-Z0-9]', '', 'g');

-- Trigger atómico: normaliza placa y asigna CT-XXXXX automáticamente al insertar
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
    -- Nunca permitir cambiar el código CT-XXXXX ya asignado
    IF OLD.vehicle_code IS NOT NULL AND btrim(OLD.vehicle_code) <> '' THEN
      NEW.vehicle_code := OLD.vehicle_code;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cartech_vehicles_before_write ON public.vehicles;
CREATE TRIGGER trg_cartech_vehicles_before_write
  BEFORE INSERT OR UPDATE ON public.vehicles
  FOR EACH ROW
  EXECUTE FUNCTION public.cartech_vehicles_before_write();

-- Índice único parcial: impide dos vehículos ACTIVOS con la misma placa normalizada
-- mientras permite múltiples registros históricos vendidos y recompras.
DROP INDEX IF EXISTS public.idx_vehicles_active_plate_unique;
CREATE UNIQUE INDEX idx_vehicles_active_plate_unique
  ON public.vehicles ((regexp_replace(upper(plate), '[^A-Z0-9]', '', 'g')))
  WHERE status NOT IN ('VENDIDO', 'ANULADO', 'CERRADO');

-- ============================================================================
-- PARTE 2: FUNCIONES RPC SEGURAS (SECURITY DEFINER SIN EXPONER DATOS PRIVADOS)
-- ============================================================================

-- A) Verificación global de placa activa o historial vendido (Recompra)
--    NO devuelve nombres, montos, socios ni datos privados de otros usuarios.
CREATE OR REPLACE FUNCTION public.cartech_check_plate_status(
  p_plate text,
  p_exclude_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_norm text;
  v_active_exists boolean := false;
  v_sold_count integer := 0;
  v_last_code text := null;
  v_last_id uuid := null;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('status', 'UNAUTHORIZED');
  END IF;

  v_norm := regexp_replace(upper(COALESCE(p_plate, '')), '[^A-Z0-9]', '', 'g');
  IF length(v_norm) < 3 THEN
    RETURN jsonb_build_object('status', 'INVALID', 'plate', v_norm);
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.vehicles v
    WHERE regexp_replace(upper(COALESCE(v.plate, '')), '[^A-Z0-9]', '', 'g') = v_norm
      AND (p_exclude_id IS NULL OR v.id <> p_exclude_id)
      AND upper(COALESCE(v.status, '')) NOT IN ('VENDIDO', 'ANULADO', 'CERRADO')
  ) INTO v_active_exists;

  IF v_active_exists THEN
    RETURN jsonb_build_object(
      'status', 'ACTIVE',
      'plate', v_norm
    );
  END IF;

  SELECT COUNT(*)
  INTO v_sold_count
  FROM public.vehicles v
  WHERE regexp_replace(upper(COALESCE(v.plate, '')), '[^A-Z0-9]', '', 'g') = v_norm
    AND (p_exclude_id IS NULL OR v.id <> p_exclude_id)
    AND upper(COALESCE(v.status, '')) IN ('VENDIDO', 'CERRADO');

  IF v_sold_count > 0 THEN
    SELECT v.vehicle_code, v.id
    INTO v_last_code, v_last_id
    FROM public.vehicles v
    WHERE regexp_replace(upper(COALESCE(v.plate, '')), '[^A-Z0-9]', '', 'g') = v_norm
      AND (p_exclude_id IS NULL OR v.id <> p_exclude_id)
      AND upper(COALESCE(v.status, '')) IN ('VENDIDO', 'CERRADO')
    ORDER BY COALESCE(v.sold_at::timestamptz, v.created_at) DESC
    LIMIT 1;

    RETURN jsonb_build_object(
      'status', 'SOLD_HISTORY',
      'plate', v_norm,
      'previous_count', v_sold_count,
      'last_code', v_last_code,
      'last_vehicle_id', v_last_id
    );
  END IF;

  RETURN jsonb_build_object('status', 'AVAILABLE', 'plate', v_norm);
END;
$$;

-- B) Lista mínima de usuarios activos vinculables (para vinculación bidireccional)
--    Devuelve únicamente id, nombre, correo y rol — sin permisos ni datos privados.
CREATE OR REPLACE FUNCTION public.cartech_list_linkable_users()
RETURNS TABLE (
  id uuid,
  full_name text,
  email text,
  role text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.full_name, p.email, p.role
  FROM public.profiles p
  WHERE COALESCE(p.is_active, true) = true
    AND EXISTS (
      SELECT 1
      FROM public.profiles me
      WHERE me.id = auth.uid()
        AND COALESCE(me.is_active, true) = true
    )
  ORDER BY p.full_name ASC NULLS LAST, p.email ASC;
$$;

-- ============================================================================
-- PARTE 3: AISLAMIENTO TOTAL MULTIUSUARIO (RLS SIMÉTRICO PARA TODOS LOS ROLES)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cartech_is_active_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND COALESCE(p.is_active, true) = true
  );
$$;

CREATE OR REPLACE FUNCTION public.cartech_is_master()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'master'
      AND COALESCE(p.is_active, true) = true
  );
$$;

CREATE OR REPLACE FUNCTION public.cartech_is_vehicle_owner(v_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.vehicles v
    WHERE v.id = v_id
      AND v.owner_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.cartech_is_vehicle_participant(v_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.vehicle_participants vp
    WHERE vp.vehicle_id = v_id
      AND vp.linked_user_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1
    FROM public.vehicles v
    WHERE v.id = v_id
      AND v.approver_user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.cartech_is_vehicle_co_partner(v_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.vehicle_participants vp
    WHERE vp.vehicle_id = v_id
      AND vp.linked_user_id = auth.uid()
      AND vp.role = 'SOCIO_NEGOCIO'
  );
$$;

CREATE OR REPLACE FUNCTION public.cartech_has_linked_vehicle_plate(p_plate text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.vehicles v
    WHERE regexp_replace(upper(COALESCE(v.plate, '')), '[^A-Z0-9]', '', 'g')
        = regexp_replace(upper(COALESCE(p_plate, '')), '[^A-Z0-9]', '', 'g')
      AND (
        v.owner_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.vehicle_participants vp
          WHERE vp.vehicle_id = v.id AND vp.linked_user_id = auth.uid()
        )
        OR v.approver_user_id = auth.uid()
      )
  );
$$;

-- Activar RLS en todas las tablas
ALTER TABLE IF EXISTS public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vehicle_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vehicle_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.transfer_sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.prospects ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.partner_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.own_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.money_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Limpiar políticas anteriores para aplicar el modelo simétrico limpio
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'profiles', 'vehicles', 'vehicle_participants', 'vehicle_expenses',
        'transfer_sheets', 'inspections', 'prospects', 'contacts',
        'partner_movements', 'own_expenses', 'money_locations', 'audit_logs'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I;', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

-- 1) PROFILES: Master conserva administración de cuentas únicamente aquí
CREATE POLICY "profiles_select_self_or_master"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.cartech_is_master());

CREATE POLICY "profiles_insert_self_merchant_or_master"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (
    public.cartech_is_master()
    OR (id = auth.uid() AND COALESCE(role, 'merchant') = 'merchant')
  );

CREATE POLICY "profiles_update_master_only"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (public.cartech_is_master())
  WITH CHECK (public.cartech_is_master());

CREATE POLICY "profiles_delete_master_only"
  ON public.profiles FOR DELETE
  TO authenticated
  USING (public.cartech_is_master() AND id <> auth.uid());

-- 2) VEHICLES: Aislamiento total; visible solo al creador o usuarios vinculados explícitamente
CREATE POLICY "vehicles_select_owner_or_linked"
  ON public.vehicles FOR SELECT
  TO authenticated
  USING (
    public.cartech_is_active_user()
    AND (owner_id = auth.uid() OR public.cartech_is_vehicle_participant(id))
  );

CREATE POLICY "vehicles_insert_owner_only"
  ON public.vehicles FOR INSERT
  TO authenticated
  WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid());

CREATE POLICY "vehicles_update_owner_only"
  ON public.vehicles FOR UPDATE
  TO authenticated
  USING (public.cartech_is_active_user() AND owner_id = auth.uid())
  WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid());

CREATE POLICY "vehicles_delete_owner_only"
  ON public.vehicles FOR DELETE
  TO authenticated
  USING (public.cartech_is_active_user() AND owner_id = auth.uid());

-- 3) VEHICLE_PARTICIPANTS: Vista Espejo en base de datos
--    - El creador del vehículo ve y gestiona TODOS los participantes.
--    - Un inversionista / participante vinculado SOLO ve SU PROPIA fila (nunca a otros co-inversionistas).
CREATE POLICY "vehicle_participants_select_mirror"
  ON public.vehicle_participants FOR SELECT
  TO authenticated
  USING (
    public.cartech_is_active_user()
    AND (
      owner_id = auth.uid()
      OR public.cartech_is_vehicle_owner(vehicle_id)
      OR linked_user_id = auth.uid()
    )
  );

CREATE POLICY "vehicle_participants_write_owner_only"
  ON public.vehicle_participants FOR INSERT
  TO authenticated
  WITH CHECK (
    public.cartech_is_active_user()
    AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id))
  );

CREATE POLICY "vehicle_participants_update_owner_only"
  ON public.vehicle_participants FOR UPDATE
  TO authenticated
  USING (
    public.cartech_is_active_user()
    AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id))
  )
  WITH CHECK (
    public.cartech_is_active_user()
    AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id))
  );

CREATE POLICY "vehicle_participants_delete_owner_only"
  ON public.vehicle_participants FOR DELETE
  TO authenticated
  USING (
    public.cartech_is_active_user()
    AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id))
  );

-- 4) VEHICLE_EXPENSES: Visibles para creador y vinculados; edición/aprobación solo creador o validador
CREATE POLICY "vehicle_expenses_select_owner_or_linked"
  ON public.vehicle_expenses FOR SELECT
  TO authenticated
  USING (
    public.cartech_is_active_user()
    AND (
      owner_id = auth.uid()
      OR public.cartech_is_vehicle_owner(vehicle_id)
      OR public.cartech_is_vehicle_participant(vehicle_id)
    )
  );

CREATE POLICY "vehicle_expenses_insert_owner_or_copartner"
  ON public.vehicle_expenses FOR INSERT
  TO authenticated
  WITH CHECK (
    public.cartech_is_active_user()
    AND (
      owner_id = auth.uid()
      OR public.cartech_is_vehicle_owner(vehicle_id)
      OR public.cartech_is_vehicle_co_partner(vehicle_id)
    )
  );

CREATE POLICY "vehicle_expenses_update_owner_or_approver"
  ON public.vehicle_expenses FOR UPDATE
  TO authenticated
  USING (
    public.cartech_is_active_user()
    AND (
      owner_id = auth.uid()
      OR public.cartech_is_vehicle_owner(vehicle_id)
      OR EXISTS (
        SELECT 1 FROM public.vehicles v
        WHERE v.id = vehicle_id AND v.approver_user_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    public.cartech_is_active_user()
    AND (
      owner_id = auth.uid()
      OR public.cartech_is_vehicle_owner(vehicle_id)
      OR EXISTS (
        SELECT 1 FROM public.vehicles v
        WHERE v.id = vehicle_id AND v.approver_user_id = auth.uid()
      )
    )
  );

CREATE POLICY "vehicle_expenses_delete_owner_only"
  ON public.vehicle_expenses FOR DELETE
  TO authenticated
  USING (
    public.cartech_is_active_user()
    AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id))
  );

-- 5) TRANSFER_SHEETS: Visibles al creador o vinculados; escritura solo creador
CREATE POLICY "transfer_sheets_select_owner_or_linked"
  ON public.transfer_sheets FOR SELECT
  TO authenticated
  USING (
    public.cartech_is_active_user()
    AND (
      owner_id = auth.uid()
      OR public.cartech_is_vehicle_owner(vehicle_id)
      OR public.cartech_is_vehicle_participant(vehicle_id)
    )
  );

CREATE POLICY "transfer_sheets_write_owner_only"
  ON public.transfer_sheets FOR ALL
  TO authenticated
  USING (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id)))
  WITH CHECK (public.cartech_is_active_user() AND (owner_id = auth.uid() OR public.cartech_is_vehicle_owner(vehicle_id)));

-- 6) INSPECTIONS:
--    - Cada usuario ve sus propios peritajes (`owner_id = auth.uid()`).
--    - Participantes vinculados a un vehículo solo ven el peritaje `cliente_final` de esa placa (NUNCA el `previo_compra`).
CREATE POLICY "inspections_select_isolated_or_linked_client"
  ON public.inspections FOR SELECT
  TO authenticated
  USING (
    public.cartech_is_active_user()
    AND (
      owner_id = auth.uid()
      OR (
        tipo_peritaje = 'cliente_final'
        AND public.cartech_has_linked_vehicle_plate(plate)
      )
    )
  );

CREATE POLICY "inspections_insert_owner_only"
  ON public.inspections FOR INSERT
  TO authenticated
  WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid());

CREATE POLICY "inspections_update_owner_unlocked"
  ON public.inspections FOR UPDATE
  TO authenticated
  USING (
    public.cartech_is_active_user()
    AND owner_id = auth.uid()
    AND COALESCE(is_locked, false) = false
  )
  WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid());

CREATE POLICY "inspections_delete_owner_unlocked"
  ON public.inspections FOR DELETE
  TO authenticated
  USING (
    public.cartech_is_active_user()
    AND owner_id = auth.uid()
    AND COALESCE(is_locked, false) = false
  );

-- 7) TABLAS 100% PRIVADAS POR USUARIO (NI SIQUIERA MASTER VE DATOS PRIVADOS DE OTROS)
CREATE POLICY "contacts_owner_only"
  ON public.contacts FOR ALL
  TO authenticated
  USING (public.cartech_is_active_user() AND owner_id = auth.uid())
  WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid());

CREATE POLICY "prospects_owner_only"
  ON public.prospects FOR ALL
  TO authenticated
  USING (public.cartech_is_active_user() AND owner_id = auth.uid())
  WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid());

CREATE POLICY "partner_movements_owner_only"
  ON public.partner_movements FOR ALL
  TO authenticated
  USING (public.cartech_is_active_user() AND owner_id = auth.uid())
  WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid());

CREATE POLICY "own_expenses_owner_only"
  ON public.own_expenses FOR ALL
  TO authenticated
  USING (public.cartech_is_active_user() AND owner_id = auth.uid())
  WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid());

CREATE POLICY "money_locations_owner_only"
  ON public.money_locations FOR ALL
  TO authenticated
  USING (public.cartech_is_active_user() AND owner_id = auth.uid())
  WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid());

CREATE POLICY "audit_logs_select_owner_only"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.cartech_is_active_user() AND owner_id = auth.uid());

CREATE POLICY "audit_logs_insert_owner_only"
  ON public.audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (public.cartech_is_active_user() AND owner_id = auth.uid() AND user_id = auth.uid());

-- VERIFICACIÓN FINAL
SELECT vehicle_code, plate, status, is_repurchase
FROM public.vehicles
ORDER BY vehicle_code ASC
LIMIT 20;

-- ============================================================================
-- FASE 1 — BLINDAJE DE SEGURIDAD (ROW LEVEL SECURITY / RLS)
-- Proyecto: Cartech Automóviles (Entorno PRUEBAS — Supabase)
-- ============================================================================
-- INSTRUCCIONES:
-- 1. Abre tu proyecto de PRUEBAS en Supabase (https://supabase.com/dashboard).
-- 2. Ve al menú izquierdo -> "SQL Editor" -> "New query".
-- 3. Pega TODO este archivo y haz clic en "Run".
-- 4. Al final verás una tabla de confirmación indicando que todas las tablas
--    quedaron con RLS activo (rowsecurity = true).
-- ============================================================================

-- 1) FUNCIONES AUXILIARES DE SEGURIDAD (evitan recursión y validan rol real)
-- ----------------------------------------------------------------------------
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

CREATE OR REPLACE FUNCTION public.cartech_has_module(mod_keys text[])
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
      AND (
        p.role = 'master'
        OR (
          p.allowed_modules IS NOT NULL
          AND to_jsonb(p.allowed_modules) ?| mod_keys
        )
      )
  );
$$;

-- 2) ACTIVAR RLS EN TODAS LAS TABLAS DEL SISTEMA
-- ----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.own_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.money_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.partner_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vehicle_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vehicle_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.transfer_sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.prospects ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 3) LIMPIAR POLÍTICAS ANTERIORES PARA RECREARLAS LIMPIAS (IDEMPOTENTE)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'profiles', 'own_expenses', 'money_locations', 'partner_movements',
        'vehicle_participants', 'vehicles', 'vehicle_expenses', 'transfer_sheets',
        'inspections', 'prospects', 'contacts', 'audit_logs'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I;', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

-- 4) POLÍTICAS POR TABLA
-- ----------------------------------------------------------------------------

-- A) PROFILES (Usuarios y permisos: nadie puede ver otros usuarios ni auto-hacerse master)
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

-- B) MÓDULO PERSONAL EXCLUSIVO DE CARLOS: GASTOS PROPIOS Y LIQUIDEZ
--    Solo el usuario master dueño del registro puede leer o modificar.
CREATE POLICY "own_expenses_master_owner_only"
  ON public.own_expenses FOR ALL
  TO authenticated
  USING (public.cartech_is_master() AND owner_id = auth.uid())
  WITH CHECK (public.cartech_is_master() AND owner_id = auth.uid());

CREATE POLICY "money_locations_master_owner_only"
  ON public.money_locations FOR ALL
  TO authenticated
  USING (public.cartech_is_master() AND owner_id = auth.uid())
  WITH CHECK (public.cartech_is_master() AND owner_id = auth.uid());

-- C) CAPITAL Y SOCIOS (Solo master o usuario con permiso explícito de 'socios')
CREATE POLICY "partner_movements_socios_access"
  ON public.partner_movements FOR ALL
  TO authenticated
  USING (public.cartech_has_module(ARRAY['socios', 'Socios']))
  WITH CHECK (public.cartech_has_module(ARRAY['socios', 'Socios']));

CREATE POLICY "vehicle_participants_socios_access"
  ON public.vehicle_participants FOR ALL
  TO authenticated
  USING (public.cartech_has_module(ARRAY['socios', 'Socios']))
  WITH CHECK (public.cartech_has_module(ARRAY['socios', 'Socios']));

-- D) INVENTARIO, GASTOS DE VEHÍCULOS Y HOJAS DE TRASPASO
CREATE POLICY "vehicles_inventario_access"
  ON public.vehicles FOR ALL
  TO authenticated
  USING (public.cartech_has_module(ARRAY['inventario', 'Inventario']))
  WITH CHECK (public.cartech_has_module(ARRAY['inventario', 'Inventario']));

CREATE POLICY "vehicle_expenses_inventario_access"
  ON public.vehicle_expenses FOR ALL
  TO authenticated
  USING (public.cartech_has_module(ARRAY['inventario', 'Inventario']))
  WITH CHECK (public.cartech_has_module(ARRAY['inventario', 'Inventario']));

CREATE POLICY "transfer_sheets_inventario_access"
  ON public.transfer_sheets FOR ALL
  TO authenticated
  USING (public.cartech_has_module(ARRAY['inventario', 'Inventario']))
  WITH CHECK (public.cartech_has_module(ARRAY['inventario', 'Inventario']));

-- E) PERITAJES
CREATE POLICY "inspections_peritaje_access"
  ON public.inspections FOR ALL
  TO authenticated
  USING (public.cartech_has_module(ARRAY['peritaje', 'peritajes', 'Peritajes']))
  WITH CHECK (public.cartech_has_module(ARRAY['peritaje', 'peritajes', 'Peritajes']));

-- F) PROSPECTOS (CRM)
CREATE POLICY "prospects_crm_access"
  ON public.prospects FOR ALL
  TO authenticated
  USING (public.cartech_has_module(ARRAY['prospectos', 'Prospectos']))
  WITH CHECK (public.cartech_has_module(ARRAY['prospectos', 'Prospectos']));

-- G) DIRECTORIO DE CONTACTOS
--    Lectura permitida para usuarios activos que operen módulos que usan contactos;
--    edición/borrado solo master o permiso explícito de 'directorio'.
CREATE POLICY "contacts_select_operational"
  ON public.contacts FOR SELECT
  TO authenticated
  USING (
    public.cartech_has_module(ARRAY['directorio', 'Directorio', 'inventario', 'Inventario', 'prospectos', 'Prospectos', 'peritaje', 'peritajes', 'Peritajes', 'socios', 'Socios'])
  );

CREATE POLICY "contacts_write_directorio"
  ON public.contacts FOR INSERT
  TO authenticated
  WITH CHECK (
    public.cartech_has_module(ARRAY['directorio', 'Directorio', 'inventario', 'Inventario', 'prospectos', 'Prospectos', 'peritaje', 'peritajes', 'Peritajes'])
  );

CREATE POLICY "contacts_update_directorio"
  ON public.contacts FOR UPDATE
  TO authenticated
  USING (public.cartech_has_module(ARRAY['directorio', 'Directorio']))
  WITH CHECK (public.cartech_has_module(ARRAY['directorio', 'Directorio']));

CREATE POLICY "contacts_delete_master_or_directorio"
  ON public.contacts FOR DELETE
  TO authenticated
  USING (public.cartech_has_module(ARRAY['directorio', 'Directorio']));

-- H) AUDITORÍA (audit_logs: inmutable — todos los activos pueden registrar, solo master lee, nadie edita ni borra)
CREATE POLICY "audit_logs_select_master_only"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.cartech_is_master());

CREATE POLICY "audit_logs_insert_authenticated_active"
  ON public.audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (public.cartech_is_active_user() AND user_id = auth.uid());

-- 5) VERIFICACIÓN FINAL (debe mostrar rowsecurity = true en las 12 tablas)
-- ----------------------------------------------------------------------------
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'profiles', 'own_expenses', 'money_locations', 'partner_movements',
    'vehicle_participants', 'vehicles', 'vehicle_expenses', 'transfer_sheets',
    'inspections', 'prospects', 'contacts', 'audit_logs'
  )
ORDER BY tablename;

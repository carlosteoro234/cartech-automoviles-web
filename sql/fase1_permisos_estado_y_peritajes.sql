-- ============================================================================
-- PERMISOS DE CAMBIO DE ESTADO EN INVENTARIO + EDICIÓN DE PERITAJES A SOCIOS
-- Proyecto: Cartech Automóviles (Entorno PRUEBAS — Supabase)
-- ============================================================================
-- 1. Normaliza la lectura de roles en Supabase (insensible a mayúsculas/espacios).
-- 2. Permite UPDATE en `vehicles` al dueño, al Validador asignado (`approver_user_id`)
--    y a la Cuenta Maestra (`master`) en sus negocios propios o vinculados.
-- 3. Permite a Socios de Negocio (`SOCIO_NEGOCIO`) vinculados a un vehículo ver,
--    crear y editar el peritaje de ese vehículo (manteniendo a Inversionistas en
--    solo lectura y ocultando vehículos sin vínculo).
-- 4. Permite registrar auditoría (`audit_logs`) de modificaciones de peritajes.
-- ============================================================================

-- 1) NORMALIZAR LECTURA DE ROL MASTER (INSENSIBLE A MAYÚSCULAS / ESPACIOS)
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
      AND lower(btrim(COALESCE(p.role, ''))) IN ('master', 'admin', 'administrador')
      AND COALESCE(p.is_active, true) = true
  );
$$;

-- Helper: ¿El usuario actual es SOCIO_NEGOCIO vinculado a algún vehículo con esta placa?
CREATE OR REPLACE FUNCTION public.cartech_is_co_partner_for_plate(p_plate text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.vehicles v
    JOIN public.vehicle_participants vp ON vp.vehicle_id = v.id
    WHERE regexp_replace(upper(COALESCE(v.plate, '')), '[^A-Z0-9]', '', 'g')
        = regexp_replace(upper(COALESCE(p_plate, '')), '[^A-Z0-9]', '', 'g')
      AND vp.linked_user_id = auth.uid()
      AND upper(COALESCE(vp.role, '')) = 'SOCIO_NEGOCIO'
  );
$$;

-- 2) ACTUALIZAR POLÍTICA DE UPDATE EN `public.vehicles`
--    Solo dueño, Validador asignado (`approver_user_id`), o Cuenta Maestra vinculada.
DROP POLICY IF EXISTS "vehicles_update_owner_only" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_update_owner_validator_or_master" ON public.vehicles;

CREATE POLICY "vehicles_update_owner_validator_or_master"
  ON public.vehicles FOR UPDATE
  TO authenticated
  USING (
    public.cartech_is_active_user()
    AND (
      owner_id = auth.uid()
      OR approver_user_id = auth.uid()
      OR (public.cartech_is_master() AND public.cartech_is_vehicle_participant(id))
    )
  )
  WITH CHECK (
    public.cartech_is_active_user()
    AND (
      owner_id = auth.uid()
      OR approver_user_id = auth.uid()
      OR (public.cartech_is_master() AND public.cartech_is_vehicle_participant(id))
    )
  );

-- 3) ACTUALIZAR POLÍTICAS DE `public.inspections`
--    - Dueño: ver, crear, editar (si no congelado), borrar (si no congelado).
--    - Socio de Negocio vinculado al vehículo: ver, crear y editar (si no congelado).
--    - Inversionista vinculado al vehículo: SOLO LECTURA de `cliente_final`.
--    - Usuarios sin vínculo: 100% invisible.
DROP POLICY IF EXISTS "inspections_select_isolated_or_linked_client" ON public.inspections;
DROP POLICY IF EXISTS "inspections_insert_owner_only" ON public.inspections;
DROP POLICY IF EXISTS "inspections_update_owner_unlocked" ON public.inspections;

CREATE POLICY "inspections_select_isolated_or_linked_client"
  ON public.inspections FOR SELECT
  TO authenticated
  USING (
    public.cartech_is_active_user()
    AND (
      owner_id = auth.uid()
      OR public.cartech_is_co_partner_for_plate(plate)
      OR (
        tipo_peritaje = 'cliente_final'
        AND public.cartech_has_linked_vehicle_plate(plate)
      )
    )
  );

CREATE POLICY "inspections_insert_owner_or_copartner"
  ON public.inspections FOR INSERT
  TO authenticated
  WITH CHECK (
    public.cartech_is_active_user()
    AND (
      owner_id = auth.uid()
      OR public.cartech_is_co_partner_for_plate(plate)
    )
  );

CREATE POLICY "inspections_update_owner_or_copartner_unlocked"
  ON public.inspections FOR UPDATE
  TO authenticated
  USING (
    public.cartech_is_active_user()
    AND COALESCE(is_locked, false) = false
    AND (
      owner_id = auth.uid()
      OR public.cartech_is_co_partner_for_plate(plate)
    )
  )
  WITH CHECK (
    public.cartech_is_active_user()
    AND (
      owner_id = auth.uid()
      OR public.cartech_is_co_partner_for_plate(plate)
    )
  );

-- 4) AUDITORÍA: Permitir que cualquier usuario activo registre eventos de auditoría propios
DROP POLICY IF EXISTS "audit_logs_insert_owner_only" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_active_user"
  ON public.audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (
    public.cartech_is_active_user()
    AND user_id = auth.uid()
  );

-- VERIFICACIÓN FINAL
SELECT tablename, policyname, cmd
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('vehicles', 'inspections', 'audit_logs')
ORDER BY tablename, cmd;

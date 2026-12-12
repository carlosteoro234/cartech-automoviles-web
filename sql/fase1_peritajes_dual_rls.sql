-- ============================================================================
-- PERITAJES DUALES (`previo_compra` y `cliente_final`) + RLS ACTUALIZADO
-- Proyecto: Cartech Automóviles (Entorno PRUEBAS — Supabase)
-- ============================================================================
-- SEGURO Y NO DESTRUCTIVO:
-- - Conserva 100% de los peritajes existentes en Pruebas (quedan como 'previo_compra').
-- - Agrega columnas `tipo_peritaje` e `is_locked` si no existen.
-- - Actualiza los candados RLS en `public.inspections` para que roles comerciales
--   sin permiso financiero ('socios' o 'master') NO puedan consultar peritajes
--   previos de compra (`previo_compra`).
-- ============================================================================

-- 1) AGREGAR COLUMNAS DE FORMA SEGURA (SIN BORRAR DATOS EXISTENTES)
ALTER TABLE public.inspections
  ADD COLUMN IF NOT EXISTS tipo_peritaje text NOT NULL DEFAULT 'previo_compra';

ALTER TABLE public.inspections
  ADD COLUMN IF NOT EXISTS is_locked boolean NOT NULL DEFAULT false;

-- Restricción de valores permitidos para tipo_peritaje
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'inspections_tipo_peritaje_check'
  ) THEN
    ALTER TABLE public.inspections
      ADD CONSTRAINT inspections_tipo_peritaje_check
      CHECK (tipo_peritaje IN ('previo_compra', 'cliente_final'));
  END IF;
END $$;

-- Índice para acelerar búsquedas por placa + tipo
CREATE INDEX IF NOT EXISTS idx_inspections_plate_tipo
  ON public.inspections (plate, tipo_peritaje);

-- 2) ACTUALIZAR POLÍTICAS RLS EN `public.inspections`
ALTER TABLE public.inspections ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'inspections'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I;', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

-- A) LECTURA (SELECT):
--    - `cliente_final`: visible para master o usuarios con permiso de 'peritaje' o 'inventario'.
--    - `previo_compra`: SOLO visible para master o usuarios con permiso financiero ('socios').
CREATE POLICY "inspections_select_by_type_and_role"
  ON public.inspections FOR SELECT
  TO authenticated
  USING (
    (
      tipo_peritaje = 'cliente_final'
      AND public.cartech_has_module(ARRAY['peritaje', 'peritajes', 'Peritajes', 'inventario', 'Inventario'])
    )
    OR (
      tipo_peritaje = 'previo_compra'
      AND public.cartech_has_module(ARRAY['socios', 'Socios'])
    )
  );

-- B) CREACIÓN (INSERT):
--    - `cliente_final`: master o permiso de 'peritaje' / 'inventario'.
--    - `previo_compra`: master o permiso financiero ('socios').
CREATE POLICY "inspections_insert_by_type_and_role"
  ON public.inspections FOR INSERT
  TO authenticated
  WITH CHECK (
    (
      tipo_peritaje = 'cliente_final'
      AND public.cartech_has_module(ARRAY['peritaje', 'peritajes', 'Peritajes', 'inventario', 'Inventario'])
    )
    OR (
      tipo_peritaje = 'previo_compra'
      AND public.cartech_has_module(ARRAY['socios', 'Socios'])
    )
  );

-- C) EDICIÓN (UPDATE):
--    - No permite modificar un peritaje ya congelado (`is_locked = true`).
--    - Permite congelar un `previo_compra` al pasar a Inventario.
CREATE POLICY "inspections_update_unlocked_by_role"
  ON public.inspections FOR UPDATE
  TO authenticated
  USING (
    COALESCE(is_locked, false) = false
    AND (
      (
        tipo_peritaje = 'cliente_final'
        AND public.cartech_has_module(ARRAY['peritaje', 'peritajes', 'Peritajes', 'inventario', 'Inventario'])
      )
      OR (
        tipo_peritaje = 'previo_compra'
        AND public.cartech_has_module(ARRAY['socios', 'Socios'])
      )
    )
  )
  WITH CHECK (
    (
      tipo_peritaje = 'cliente_final'
      AND public.cartech_has_module(ARRAY['peritaje', 'peritajes', 'Peritajes', 'inventario', 'Inventario'])
    )
    OR (
      tipo_peritaje = 'previo_compra'
      AND public.cartech_has_module(ARRAY['socios', 'Socios'])
    )
  );

-- D) ELIMINACIÓN (DELETE): Solo cuenta Maestra y únicamente si NO está congelado.
CREATE POLICY "inspections_delete_master_unlocked_only"
  ON public.inspections FOR DELETE
  TO authenticated
  USING (
    public.cartech_is_master()
    AND COALESCE(is_locked, false) = false
  );

-- 3) VERIFICACIÓN: Mostrar columnas nuevas y conteo de peritajes conservados
SELECT tipo_peritaje, is_locked, COUNT(*) AS total
FROM public.inspections
GROUP BY tipo_peritaje, is_locked;

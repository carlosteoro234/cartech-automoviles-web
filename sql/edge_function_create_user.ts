// ============================================================================
// SUPABASE EDGE FUNCTION: create-user
// Ubicación en Supabase Dashboard: Edge Functions -> create-user -> Code
// Variables de entorno automáticas en Supabase:
//   - SUPABASE_URL
//   - SUPABASE_SERVICE_ROLE_KEY
// Recomendación en Settings de la función:
//   Si usas llaves nuevas (sb_publishable_...), desactiva "Verify JWT with legacy secret"
//   porque esta función valida el token del usuario directamente con auth.getUser(token).
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

function jsonRes(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonRes({ error: 'Falta configurar SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en la Edge Function.' }, 500);
    }

    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return jsonRes({ error: 'Falta token de sesión (Authorization Bearer).' }, 401);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    // 1. Verificar que quien llama es un usuario autenticado y cuenta Maestra activa
    const { data: callerData, error: callerErr } = await adminClient.auth.getUser(token);
    if (callerErr || !callerData?.user) {
      return jsonRes({ error: 'Token de sesión inválido o expirado. Vuelve a iniciar sesión.' }, 401);
    }

    const { data: callerProfile, error: profErr } = await adminClient
      .from('profiles')
      .select('role, is_active')
      .eq('id', callerData.user.id)
      .maybeSingle();

    if (profErr || !callerProfile || callerProfile.role !== 'master' || callerProfile.is_active === false) {
      return jsonRes({ error: 'Solo una cuenta Maestra activa puede crear usuarios.' }, 403);
    }

    // 2. Validar datos del nuevo usuario
    const body = await req.json();
    const full_name = String(body.full_name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const role = ['master', 'merchant', 'investor'].includes(body.role) ? body.role : 'merchant';
    const rawMods = Array.isArray(body.allowed_modules) ? body.allowed_modules : [];
    const validModuleKeys = new Set([
      'inventario',
      'peritaje',
      'prospectos',
      'directorio',
      'socios',
      'gastos-propios',
      'dispositivos'
    ]);
    // Permitir asignar cualquier módulo válido (Gastos y Liquidez está aislado por RLS owner_id = auth.uid())
    const allowed_modules = rawMods.filter((m: unknown): m is string => typeof m === 'string' && validModuleKeys.has(m));

    if (!full_name) return jsonRes({ error: 'El nombre completo es obligatorio.' }, 400);
    if (!email || !email.includes('@')) return jsonRes({ error: 'El correo electrónico no es válido.' }, 400);
    if (password.length < 6) return jsonRes({ error: 'La contraseña debe tener mínimo 6 caracteres.' }, 400);
    if (!/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(password) || !/[0-9]/.test(password)) {
      return jsonRes({ error: 'La contraseña debe contener al menos una letra y al menos un número (símbolos opcionales).' }, 400);
    }

    // 3. Crear usuario en Supabase Auth
    const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name }
    });

    if (createErr || !created?.user) {
      return jsonRes({ error: createErr?.message || 'No se pudo crear el usuario en Auth.' }, 400);
    }

    // 4. Guardar o actualizar su fila en public.profiles
    const { error: upsertErr } = await adminClient.from('profiles').upsert({
      id: created.user.id,
      email,
      full_name,
      role,
      is_active: true,
      allowed_modules
    });

    if (upsertErr) {
      return jsonRes({ error: 'Usuario creado en Auth, pero falló al guardar en profiles: ' + upsertErr.message }, 500);
    }

    return jsonRes({ ok: true, user_id: created.user.id, email, full_name, role, allowed_modules }, 200);
  } catch (err) {
    return jsonRes({ error: (err as Error)?.message || 'Error interno en create-user.' }, 500);
  }
});

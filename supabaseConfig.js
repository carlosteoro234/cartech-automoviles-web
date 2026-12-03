// ============================================================================
// CONFIGURACIÓN SUPABASE — CARTECH AUTOMÓVILES (AUTO-DETECCIÓN DE ENTORNO)
// Usa únicamente llave pública (publishable/anon). NUNCA usar service_role aquí.
// ============================================================================
(function () {
  const host = (window.location.hostname || '').toLowerCase();
  const isProd = host.includes('netlify.app');

  const SUPABASE_CONFIG = isProd
    ? {
        // PRODUCCIÓN (Netlify) — Completar cuando se apruebe la fase de Pruebas
        url: 'PEGA_AQUI_URL_PRODUCCION',
        key: 'PEGA_AQUI_LLAVE_PUBLICA_PRODUCCION',
        envLabel: 'Producción Cartech',
        isProd: true
      }
    : {
        // PRUEBAS (Localhost / GitHub Pages)
        url: 'https://jxxoijzkwhlgypnpuexy.supabase.co',
        key: 'sb_publishable_k_bbn0C2yXr_ol_MwSS8-w_Z7k24sLm',
        envLabel: 'PRUEBAS • Supabase',
        isProd: false
      };

  window.IS_PROD_ENV = SUPABASE_CONFIG.isProd;
  window.ENV_LABEL = SUPABASE_CONFIG.envLabel;
  window.SUPABASE_URL = SUPABASE_CONFIG.url;

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    console.error('SDK @supabase/supabase-js no cargado.');
    window.sb = null;
    return;
  }

  window.sb = window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });
})();

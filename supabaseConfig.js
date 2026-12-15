// ============================================================================
// CONFIGURACIÓN SUPABASE — CARTECH AUTOMÓVILES (DETECCIÓN ESTRICTA DE ENTORNO)
// Usa únicamente llave pública (publishable/anon). NUNCA usar service_role aquí.
// ============================================================================
(function () {
  const PROD_ORIGIN = 'https://ornate-vacherin-b1aa01.netlify.app';
  const PROD_HOST = 'ornate-vacherin-b1aa01.netlify.app';

  const origin = (window.location.origin || '').toLowerCase().replace(/\/+$/, '');
  const host = (window.location.hostname || '').toLowerCase();

  // Bloqueo de vistas previas de despliegue en Netlify (*.netlify.app distinto al dominio oficial)
  const isUnauthorizedNetlifyPreview = host.endsWith('.netlify.app') && host !== PROD_HOST;
  if (isUnauthorizedNetlifyPreview) {
    window.IS_PROD_ENV = false;
    window.BLOCKED_PREVIEW_ENV = true;
    window.ENV_LABEL = 'Vista previa bloqueada';
    window.SUPABASE_URL = '';
    window.sb = null;
    console.error('Seguridad Cartech: Vista previa de Netlify bloqueada para proteger Producción.');
    return;
  }

  const isProd = origin === PROD_ORIGIN && host === PROD_HOST;

  const SUPABASE_CONFIG = isProd
    ? {
        // PRODUCCIÓN (Netlify oficial — https://ornate-vacherin-b1aa01.netlify.app)
        url: 'https://ktehveapmjadozddzgqx.supabase.co',
        key: 'sb_publishable_cEnH4lfM_3ZD-2oVewGibw_7rkojBae',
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
  window.BLOCKED_PREVIEW_ENV = false;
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

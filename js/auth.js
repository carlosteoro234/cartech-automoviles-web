// ============================================================================
// AUTENTICACIÓN REAL CON SUPABASE AUTH (SIN USUARIOS LOCALES NI NTFY)
// ============================================================================
function isUserAuthenticated() {
  return Boolean(State.user && State.user.id);
}

async function ensureUserProfileRow(user) {
  if (!sb || !user) return;
  try {
    const { data } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
    if (!data) {
      const fullName = user.user_metadata?.full_name || user.email?.split('@')[0] || 'Usuario';
      await sb.from('profiles').insert({
        id: user.id,
        email: user.email,
        full_name: fullName,
        role: 'merchant'
      });
    }
  } catch (err) {
    console.warn('Profile check warning:', err);
  }
}

async function applyAuthUIState() {
  const authScreen = document.getElementById('auth-screen');
  const appShell = document.getElementById('app-shell');
  const envBadge = document.getElementById('auth-env-badge');
  if (envBadge) {
    envBadge.textContent = IS_PROD_ENV
      ? 'Producción Cartech • Supabase Auth'
      : 'Entorno PRUEBAS • Supabase Auth';
  }

  if (isUserAuthenticated()) {
    if (authScreen) authScreen.style.display = 'none';
    if (appShell) appShell.style.display = 'flex';

    const displayName = State.profile?.full_name || State.user.email || 'Usuario';
    const userPill = document.getElementById('topbar-user-email');
    if (userPill) userPill.textContent = displayName;

    const secEmailEl = document.getElementById('sec-current-email');
    if (secEmailEl) secEmailEl.textContent = `${displayName} (${State.user.email})`;

    const initMod = typeof getModuleFromHash === 'function' ? getModuleFromHash() : 'home';
    window.history.replaceState({ module: initMod }, '', `#${initMod}`);
    if (typeof openModule === 'function') openModule(initMod, { pushHistory: false });
  } else {
    if (authScreen) authScreen.style.display = 'flex';
    if (appShell) appShell.style.display = 'none';
  }
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  const email = (document.getElementById('login-email')?.value || '').trim().toLowerCase();
  const password = (document.getElementById('login-password')?.value || '').trim();
  const errBox = document.getElementById('auth-error-msg');
  const submitBtn = event.target.querySelector('button[type="submit"]');

  if (errBox) errBox.style.display = 'none';
  if (!sb) {
    if (errBox) {
      errBox.textContent = 'No se pudo inicializar el cliente de Supabase.';
      errBox.style.display = 'block';
    }
    return;
  }

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Verificando en Supabase...';
  }

  try {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error || !data?.user) {
      if (errBox) {
        errBox.textContent = 'Correo o contraseña incorrectos en Supabase (' + (error?.message || 'Error de acceso') + ')';
        errBox.style.display = 'block';
      }
      return;
    }

    State.user = data.user;
    await ensureUserProfileRow(data.user);
    const passEl = document.getElementById('login-password');
    if (passEl) passEl.value = '';

    window.history.replaceState({ module: 'home' }, '', '#home');
    await loadAllFromSupabase(false);
    await applyAuthUIState();
    showToast('Sesión iniciada en Supabase');
  } catch (err) {
    if (errBox) {
      errBox.textContent = 'Error al iniciar sesión: ' + (err?.message || 'Intenta de nuevo');
      errBox.style.display = 'block';
    }
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Ingresar';
    }
  }
}

async function handleLogout() {
  if (sb) {
    await sb.auth.signOut();
  }
  State.user = null;
  State.profile = null;
  State.contacts = [];
  State.money_locations = [];
  State.inspections = [];
  State.prospects = [];
  State.vehicles = [];
  State.vehicle_participants = [];
  State.vehicle_expenses = [];
  State.partner_movements = [];
  State.own_expenses = [];
  State.audit_logs = [];
  await applyAuthUIState();
}

async function handleChangeOwnPassword(event) {
  event.preventDefault();
  if (!sb || !State.user) return;
  const newPass = (document.getElementById('cfg-new-password')?.value || '').trim();
  const confirmPass = (document.getElementById('cfg-confirm-password')?.value || '').trim();
  if (newPass.length < 6) {
    showToast('La nueva contraseña debe tener al menos 6 caracteres', 'warning');
    return;
  }
  if (newPass !== confirmPass) {
    showToast('Las contraseñas no coinciden', 'warning');
    return;
  }
  const { error } = await sb.auth.updateUser({ password: newPass });
  if (error) {
    showToast('Error cambiando contraseña: ' + error.message, 'error');
    return;
  }
  document.getElementById('cfg-new-password').value = '';
  document.getElementById('cfg-confirm-password').value = '';
  showToast('Contraseña actualizada en Supabase Auth');
}

async function initSupabaseAuth() {
  if (!sb) return;
  const { data } = await sb.auth.getSession();
  if (data?.session?.user) {
    State.user = data.session.user;
    await ensureUserProfileRow(State.user);
    await loadAllFromSupabase(false);
  }
  await applyAuthUIState();

  sb.auth.onAuthStateChange(async (event, session) => {
    if (event === 'SIGNED_OUT') {
      State.user = null;
      await applyAuthUIState();
    } else if (event === 'TOKEN_REFRESHED' && session?.user) {
      State.user = session.user;
    }
  });
}

// ============================================================================
// AUTENTICACIÓN REAL SUPABASE + PERMISOS POR MÓDULO + USUARIOS MASTER + 12H INACTIVIDAD
// ============================================================================
const ALL_MODULE_PERMISSION_KEYS = [
  { key: 'inventario', label: 'Inventario' },
  { key: 'peritaje', label: 'Peritajes' },
  { key: 'prospectos', label: 'Prospectos' },
  { key: 'directorio', label: 'Directorio' },
  { key: 'socios', label: 'Socios' },
  { key: 'dispositivos', label: 'Configuración' }
];

const INACTIVITY_LIMIT_MS = 12 * 60 * 60 * 1000; // 12 horas
const LAST_ACTIVITY_STORAGE_KEY = 'cartech_last_activity_ts';

function isUserAuthenticated() {
  return Boolean(State.user && State.user.id);
}

function getNormalizedUserRole(profile = State.profile) {
  const raw = String(profile?.role || '').trim().toLowerCase();
  if (raw === 'master' || raw === 'admin' || raw === 'administrador') return 'master';
  if (raw === 'investor' || raw === 'inversionista') return 'investor';
  return 'merchant';
}

function isMasterUser() {
  return getNormalizedUserRole() === 'master';
}

function isInvestorRole() {
  return getNormalizedUserRole() === 'investor';
}

function canChangeVehicleStatus(veh) {
  if (!isUserAuthenticated()) return false;
  if (isMasterUser()) return true;
  if (!veh) return !isInvestorRole();
  return Boolean(State.user?.id && veh.approver_user_id && veh.approver_user_id === State.user.id);
}

function isModuleAllowedForCurrentUser(moduleId) {
  if (!moduleId || moduleId === 'home') return true;
  if (isMasterUser()) return true;
  // Módulo personal Gastos y Liquidez: exclusivo del usuario master
  if (moduleId === 'gastos-propios') return false;
  const allowed = State.profile?.allowed_modules;
  if (!Array.isArray(allowed) || allowed.length === 0) return false;
  // Normalizar posibles nombres legibles ('Finanzas' -> 'gastos-propios', 'Peritajes' -> 'peritaje', etc.)
  const mapAlias = {
    inventario: ['inventario', 'Inventario'],
    peritaje: ['peritaje', 'peritajes', 'Peritajes'],
    prospectos: ['prospectos', 'Prospectos'],
    socios: ['socios', 'Socios'],
    'gastos-propios': ['gastos-propios', 'finanzas', 'Finanzas'],
    directorio: ['directorio', 'Directorio'],
    dispositivos: ['dispositivos', 'configuracion', 'Configuración']
  };
  const aliases = mapAlias[moduleId] || [moduleId];
  return allowed.some((a) => aliases.includes(a));
}

function applyModulePermissionsUI() {
  document.querySelectorAll('#sheet-home .module-card[data-module]').forEach((card) => {
    const mod = card.getAttribute('data-module');
    card.style.display = isModuleAllowedForCurrentUser(mod) ? 'flex' : 'none';
  });

  const masterSec = document.getElementById('master-users-section');
  if (masterSec) {
    masterSec.style.display = isMasterUser() ? 'block' : 'none';
  }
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
    envBadge.textContent = window.BLOCKED_PREVIEW_ENV
      ? 'Vista previa bloqueada por seguridad'
      : IS_PROD_ENV
        ? 'Producción Cartech • Supabase Auth'
        : 'Entorno PRUEBAS • Supabase Auth';
  }

  if (window.BLOCKED_PREVIEW_ENV) {
    if (authScreen) authScreen.style.display = 'flex';
    if (appShell) appShell.style.display = 'none';
    const errBox = document.getElementById('auth-error-msg');
    if (errBox) {
      errBox.textContent =
        'Acceso bloqueado: esta es una vista previa de Netlify. Usa únicamente el enlace oficial de Producción o Pruebas.';
      errBox.style.display = 'block';
    }
    return;
  }

  if (isUserAuthenticated()) {
    // Verificar si el usuario está activo (is_active === false bloquea acceso)
    if (State.profile && State.profile.is_active === false) {
      const errBox = document.getElementById('auth-error-msg');
      await handleLogout();
      if (errBox) {
        errBox.textContent = 'Tu acceso ha sido desactivado por el administrador.';
        errBox.style.display = 'block';
      }
      return;
    }

    if (authScreen) authScreen.style.display = 'none';
    if (appShell) appShell.style.display = 'flex';

    const displayName = State.profile?.full_name || State.user.email || 'Usuario';
    const userPill = document.getElementById('topbar-user-email');
    if (userPill) userPill.textContent = displayName;

    const secEmailEl = document.getElementById('sec-current-email');
    if (secEmailEl) secEmailEl.textContent = `${displayName} (${State.user.email}) — Rol: ${State.profile?.role || 'merchant'}`;

    applyModulePermissionsUI();
    renderMasterUsersSection();

    const initMod = typeof getModuleFromHash === 'function' ? getModuleFromHash() : 'home';
    const safeMod = isModuleAllowedForCurrentUser(initMod) ? initMod : 'home';
    window.history.replaceState({ module: safeMod }, '', `#${safeMod}`);
    if (typeof openModule === 'function') openModule(safeMod, { pushHistory: false });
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
        errBox.textContent = 'Correo o contraseña incorrectos (' + (error?.message || 'Error de acceso') + ')';
        errBox.style.display = 'block';
      }
      return;
    }

    State.user = data.user;
    localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(Date.now()));
    await ensureUserProfileRow(data.user);
    const passEl = document.getElementById('login-password');
    if (passEl) passEl.value = '';

    window.history.replaceState({ module: 'home' }, '', '#home');
    await loadAllFromSupabase(false);
    await applyAuthUIState();
    if (isUserAuthenticated()) showToast('Sesión iniciada en Supabase');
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

async function handleLogout(reasonMsg = null) {
  if (sb) {
    await sb.auth.signOut();
  }
  State.user = null;
  State.profile = null;
  State.all_profiles = [];
  State.contacts = [];
  State.money_locations = [];
  State.inspections = [];
  State.prospects = [];
  State.vehicles = [];
  State.vehicle_participants = [];
  State.vehicle_expenses = [];
  State.partner_movements = [];
  State.own_expenses = [];
  State.transfer_sheets = [];
  State.audit_logs = [];
  await applyAuthUIState();
  if (reasonMsg) showToast(reasonMsg, 'warning');
}

function validateCartechPassword(rawPassword) {
  const pwd = String(rawPassword ?? '');
  if (pwd.length < 6) {
    return { valid: false, message: 'La contraseña debe tener mínimo 6 caracteres (con al menos una letra y un número).' };
  }
  const hasLetter = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(pwd);
  const hasNumber = /[0-9]/.test(pwd);
  if (!hasLetter && !hasNumber) {
    return { valid: false, message: 'La contraseña debe contener al menos una letra y al menos un número (los símbolos como !@#$%._- son opcionales).' };
  }
  if (!hasLetter) {
    return { valid: false, message: 'A la contraseña le falta al menos una letra (mínimo 6 caracteres, con letra y número).' };
  }
  if (!hasNumber) {
    return { valid: false, message: 'A la contraseña le falta al menos un número (mínimo 6 caracteres, con letra y número).' };
  }
  return { valid: true, message: '' };
}

async function handleChangeOwnPassword(event) {
  event.preventDefault();
  if (!sb || !State.user) return;
  const newPass = String(document.getElementById('cfg-new-password')?.value || '');
  const confirmPass = String(document.getElementById('cfg-confirm-password')?.value || '');
  const check = validateCartechPassword(newPass);
  if (!check.valid) {
    showToast(check.message, 'warning');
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

// ============================================================================
// GESTIÓN DE USUARIOS Y PERMISOS (SOLO CUENTA MASTER: profile.role === 'master')
// ============================================================================
function renderMasterUsersSection() {
  const sec = document.getElementById('master-users-section');
  const tbody = document.getElementById('master-users-tbody');
  if (!sec || !tbody) return;

  if (!isMasterUser()) {
    sec.style.display = 'none';
    return;
  }
  sec.style.display = 'block';

  const users = State.all_profiles || [];
  if (users.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:16px; color:var(--text-muted);">Sin usuarios registrados en profiles.</td></tr>`;
    return;
  }

  tbody.innerHTML = users
    .map((u) => {
      const isSelf = State.user && u.id === State.user.id;
      const isActive = u.is_active !== false;
      const mods = Array.isArray(u.allowed_modules) ? u.allowed_modules : ALL_MODULE_PERMISSION_KEYS.map((m) => m.key);
      const checksHtml = ALL_MODULE_PERMISSION_KEYS.map((m) => {
        const checked = mods.includes(m.key) || mods.includes(m.label) ? 'checked' : '';
        return `
          <label style="display:inline-flex; align-items:center; gap:4px; font-size:11px; margin-right:8px; cursor:pointer;">
            <input type="checkbox" ${checked} ${u.role === 'master' ? 'disabled' : ''} onchange="toggleUserAllowedModule('${u.id}', '${m.key}', this.checked)" style="width:auto;" />
            <span>${m.label}</span>
          </label>
        `;
      }).join('');

      return `
        <tr>
          <td>
            <div style="font-weight:700; color:#f8fafc;">${escapeHtml(u.full_name || 'Sin nombre')}</div>
            <div style="font-size:11.5px; color:var(--text-muted);">${escapeHtml(u.email || '')}</div>
          </td>
          <td><span class="badge ${u.role === 'master' ? 'status-vendido' : 'status-publicado'}">${escapeHtml(u.role || 'merchant')}</span></td>
          <td>${checksHtml}</td>
          <td>
            <label style="display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:700; color:${isActive ? '#34d399' : '#f87171'}; cursor:pointer;">
              <input type="checkbox" ${isActive ? 'checked' : ''} ${isSelf ? 'disabled' : ''} onchange="toggleUserActiveStatus('${u.id}', this.checked)" style="width:auto;" />
              <span>${isActive ? 'Activo' : 'Desactivado'}</span>
            </label>
          </td>
        </tr>
      `;
    })
    .join('');
}

async function extractEdgeFunctionErrorMessage(error, data) {
  let status = null;
  let detail = '';

  if (data && typeof data === 'object' && (data.error || data.message || data.msg)) {
    detail = String(data.error || data.message || data.msg).trim();
  }

  const ctx = error?.context;
  if (ctx && typeof ctx === 'object') {
    if (typeof ctx.status === 'number') status = ctx.status;
    if (!detail) {
      try {
        const clone = typeof ctx.clone === 'function' ? ctx.clone() : ctx;
        const text = typeof clone.text === 'function' ? await clone.text() : '';
        if (text) {
          try {
            const parsed = JSON.parse(text);
            detail = String(parsed.error || parsed.message || parsed.msg || parsed.details || text).trim();
          } catch (_) {
            detail = text.trim();
          }
        }
      } catch (_) {}
    }
  }

  if (!detail && error?.message) {
    detail = String(error.message).trim();
  }

  const lower = detail.toLowerCase();
  if (status === 404 || lower.includes('not found') || lower.includes('no function')) {
    return 'La función "create-user" no está desplegada en Supabase (HTTP 404).';
  }
  if (lower.includes('already been registered') || lower.includes('already exists') || lower.includes('duplicate')) {
    return 'Ese correo electrónico ya está registrado en Supabase.';
  }
  if (lower.includes('at least 6') || lower.includes('password should be') || lower.includes('weak_password')) {
    return 'La contraseña debe tener mínimo 6 caracteres.';
  }
  if (lower.includes('invalid email') || lower.includes('unable to validate email')) {
    return 'El correo electrónico no tiene un formato válido.';
  }
  if (status === 401 || lower.includes('invalid jwt') || lower.includes('unauthorized')) {
    return `Sesión no autorizada por "create-user" (HTTP ${status || 401}): ${detail || 'Revisa tu sesión o la opción Verify JWT de la Edge Function.'}`;
  }
  if (status === 403 || lower.includes('forbidden') || lower.includes('solo master')) {
    return `Permiso denegado (HTTP 403): ${detail || 'Solo una cuenta Maestra puede crear usuarios.'}`;
  }
  if (lower.includes('service_role') || lower.includes('supabase_service_role_key')) {
    return 'Falta configurar la llave de servicio (SUPABASE_SERVICE_ROLE_KEY) en la Edge Function "create-user".';
  }
  if (lower.includes('failed to fetch') || lower.includes('failed to send a request')) {
    return 'No se pudo conectar con la Edge Function "create-user". Verifica tu conexión a internet y que la función esté activa.';
  }

  return status ? `Error HTTP ${status}: ${detail || 'Respuesta inválida de create-user'}` : (detail || 'Error desconocido en create-user');
}

async function handleCreateUserMaster(event) {
  event.preventDefault();
  if (!sb || !isMasterUser()) return;

  const full_name = document.getElementById('mu-full-name').value.trim();
  const email = document.getElementById('mu-email').value.trim().toLowerCase();
  const password = String(document.getElementById('mu-password').value || '');
  const role = document.getElementById('mu-role').value;
  const allowed_modules = Array.from(document.querySelectorAll('input[name="mu-mod"]:checked')).map((c) => c.value);
  const errBox = document.getElementById('mu-error-msg');

  const showFormErr = (msg) => {
    if (errBox) {
      errBox.textContent = msg;
      errBox.style.display = 'block';
    }
    showToast(msg, 'error');
  };

  if (errBox) {
    errBox.textContent = '';
    errBox.style.display = 'none';
  }

  if (!full_name) {
    showFormErr('Escribe el nombre completo del usuario.');
    return;
  }
  if (!email || !email.includes('@')) {
    showFormErr('Escribe un correo electrónico válido.');
    return;
  }
  const pwdCheck = validateCartechPassword(password);
  if (!pwdCheck.valid) {
    showFormErr(pwdCheck.message);
    return;
  }

  const btn = event.target.querySelector('button[type="submit"]');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Creando usuario...';
  }

  try {
    const { data: sessData } = await sb.auth.getSession();
    const accessToken = sessData?.session?.access_token;
    const invokeOpts = {
      body: { full_name, email, password, role, allowed_modules }
    };
    if (accessToken) {
      invokeOpts.headers = { Authorization: `Bearer ${accessToken}` };
    }

    const { data, error } = await sb.functions.invoke('create-user', invokeOpts);
    if (error || data?.error) {
      const exactMsg = await extractEdgeFunctionErrorMessage(error, data);
      showFormErr('No se pudo crear el usuario: ' + exactMsg);
      return;
    }

    event.target.reset();
    const defaultChecked = ['inventario', 'peritaje', 'prospectos', 'directorio'];
    document.querySelectorAll('input[name="mu-mod"]').forEach((cb) => {
      cb.checked = defaultChecked.includes(cb.value);
    });
    await loadAllFromSupabase(true);
    renderMasterUsersSection();
    showToast(`Usuario ${full_name} creado con éxito`);
  } catch (err) {
    const exactMsg = await extractEdgeFunctionErrorMessage(err, null);
    showFormErr('Error creando usuario: ' + exactMsg);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Crear Usuario';
    }
  }
}

async function toggleUserActiveStatus(profileId, isActive) {
  if (!sb || !isMasterUser()) return;
  const { error } = await sb.from('profiles').update({ is_active: isActive }).eq('id', profileId);
  if (error) {
    showToast('Error actualizando estado: ' + error.message, 'error');
    return;
  }
  await loadAllFromSupabase(true);
  renderMasterUsersSection();
  showToast(isActive ? 'Acceso activado' : 'Acceso desactivado');
}

async function toggleUserAllowedModule(profileId, modKey, checked) {
  if (!sb || !isMasterUser()) return;
  const userObj = (State.all_profiles || []).find((u) => u.id === profileId);
  if (!userObj) return;
  const current = Array.isArray(userObj.allowed_modules)
    ? [...userObj.allowed_modules]
    : ALL_MODULE_PERMISSION_KEYS.map((m) => m.key);

  const updated = checked
    ? Array.from(new Set([...current, modKey]))
    : current.filter((k) => k !== modKey);

  const { error } = await sb.from('profiles').update({ allowed_modules: updated }).eq('id', profileId);
  if (error) {
    showToast('Error actualizando permisos: ' + error.message, 'error');
    return;
  }
  userObj.allowed_modules = updated;
  showToast('Permisos de módulos actualizados');
}

// ============================================================================
// CIERRE AUTOMÁTICO DE SESIÓN TRAS 12 HORAS DE INACTIVIDAD
// ============================================================================
function initInactivityAutoLogout() {
  const touch = () => {
    if (isUserAuthenticated()) {
      localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(Date.now()));
    }
  };
  let lastTouch = 0;
  const throttledTouch = () => {
    const now = Date.now();
    if (now - lastTouch > 15000) {
      lastTouch = now;
      touch();
    }
  };

  ['click', 'keydown', 'touchstart', 'mousemove'].forEach((evt) => {
    window.addEventListener(evt, throttledTouch, { passive: true });
  });

  setInterval(() => {
    if (!isUserAuthenticated()) return;
    const lastTs = Number(localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY)) || Date.now();
    if (Date.now() - lastTs >= INACTIVITY_LIMIT_MS) {
      handleLogout('Sesión cerrada automáticamente por 12 horas de inactividad.');
    }
  }, 60000);
}

async function initSupabaseAuth() {
  if (window.BLOCKED_PREVIEW_ENV || !sb) {
    await applyAuthUIState();
    return;
  }
  initInactivityAutoLogout();

  const { data } = await sb.auth.getSession();
  if (data?.session?.user) {
    const lastTs = Number(localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY)) || 0;
    if (lastTs > 0 && Date.now() - lastTs >= INACTIVITY_LIMIT_MS) {
      await handleLogout('Sesión expirada por inactividad (12h).');
      return;
    }
    State.user = data.session.user;
    localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(Date.now()));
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

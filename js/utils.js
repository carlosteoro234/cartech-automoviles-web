// ============================================================================
// UTILIDADES COMPARTIDAS, ESTADO EN MEMORIA Y CARGA DESDE SUPABASE
// ============================================================================
window.State = {
  user: null,
  profile: null,
  all_profiles: [],
  linkable_users: [],
  contacts: [],
  money_locations: [],
  inspections: [],
  prospects: [],
  vehicles: [],
  vehicle_participants: [],
  vehicle_expenses: [],
  partner_movements: [],
  own_expenses: [],
  transfer_sheets: [],
  audit_logs: []
};

function getCartechLogoPrintHTML() {
  return `
    <div style="display:inline-flex; flex-direction:column; align-items:center;">
      <div style="display:inline-flex; border:2px solid #003893; border-radius:4px; overflow:hidden; font-family:Arial Black, Arial, sans-serif; font-weight:900; font-size:18px; line-height:1;">
        <span style="background:#ffffff; color:#003893; padding:4px 9px;">CAR</span>
        <span style="background:#003893; color:#ffffff; padding:4px 9px;">TECH</span>
      </div>
      <span style="font-size:7.5px; letter-spacing:1.2px; color:#475569; font-weight:800; margin-top:3px;">COMERCIALIZADORA DE VEHÍCULOS</span>
    </div>
  `;
}

function getLinkableUsersList() {
  if (Array.isArray(State.linkable_users) && State.linkable_users.length > 0) {
    return State.linkable_users;
  }
  return State.all_profiles || [];
}

function findProfileByEmail(email) {
  const norm = String(email || '').trim().toLowerCase();
  if (!norm) return null;
  return getLinkableUsersList().find((p) => String(p.email || '').trim().toLowerCase() === norm) || null;
}

function findLinkedUserIdForContact(contact) {
  if (!contact) return null;
  if (contact.email) {
    const prof = findProfileByEmail(contact.email);
    if (prof) return prof.id;
  }
  const cNorm = normalizeNameKey(contact.name);
  if (cNorm) {
    const profByName = getLinkableUsersList().find((p) => normalizeNameKey(p.full_name) === cNorm);
    if (profByName) return profByName.id;
  }
  return null;
}

const CONTACT_TAG_OPTIONS = [
  'Cliente Final',
  'Comerciante',
  'Taller',
  'Inversionista',
  'Socio de Negocio'
];

function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrentMonthYYYYMM() {
  return getTodayISO().slice(0, 7);
}

function formatMonthLabelES(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || 'Mes actual';
  const [y, m] = ym.split('-');
  const names = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  return `${names[Math.max(0, Math.min(11, Number(m) - 1))]} ${y}`;
}

function formatCOP(val) {
  const num = Math.round(Number(val) || 0);
  const sign = num < 0 ? '- ' : '';
  return `${sign}$ ${Math.abs(num).toLocaleString('es-CO')}`;
}

function formatNumberWithDots(val) {
  const num = Math.round(Number(val) || 0);
  return num.toLocaleString('es-CO');
}

function parseCurrencyInput(str) {
  if (typeof str === 'number') return Number.isFinite(str) ? str : 0;
  const cleaned = String(str || '').replace(/[^0-9-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function formatCurrencyInput(inputEl) {
  if (!inputEl) return;
  const raw = String(inputEl.value || '').replace(/[^0-9]/g, '');
  if (!raw) {
    inputEl.value = '';
    return;
  }
  inputEl.value = Number(raw).toLocaleString('es-CO');
}

function enforcePhoneDigits(inputEl) {
  if (!inputEl) return;
  inputEl.value = String(inputEl.value || '').replace(/[^0-9]/g, '');
}

function enforceAlphanumericPlate(inputEl) {
  if (!inputEl) return;
  inputEl.value = String(inputEl.value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
}

function normalizePlate(plate) {
  return String(plate || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

function normalizePhoneKey(phone) {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function normalizeNameKey(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const ALLOWED_OPERATIONAL_BUSINESS_PARTNERS = ['henry cuellar', 'adriana angel'];

function isAllowedOperationalBusinessPartner(contact) {
  if (!contact) return false;
  const norm = normalizeNameKey(contact.name);
  return ALLOWED_OPERATIONAL_BUSINESS_PARTNERS.includes(norm);
}

function findDuplicateContact(name, phone, excludeId = null) {
  const normName = normalizeNameKey(name);
  const normPhone = normalizePhoneKey(phone);
  return (State.contacts || []).find((c) => {
    if (excludeId && c.id === excludeId) return false;
    if (normName && normalizeNameKey(c.name) === normName) return true;
    if (normPhone && normPhone.length >= 7 && normalizePhoneKey(c.phone) === normPhone) return true;
    return false;
  }) || null;
}

function getVehicleValidatorInfo(veh) {
  if (!veh) return { label: 'Carlos (Cuenta Maestra)', type: 'CARLOS', contactId: null, userId: State.user?.id || null };
  const logs = (State.audit_logs || []).filter((l) => l.vehicle_id === veh.id && l.action === 'SET_VALIDADOR');
  if (logs.length > 0 && logs[0].changes?.validator_label) {
    return {
      label: logs[0].changes.validator_label,
      type: logs[0].changes.validator_type || 'CARLOS',
      contactId: logs[0].changes.validator_contact_id || null,
      userId: logs[0].changes.validator_user_id || veh.approver_user_id || null
    };
  }
  if (veh.approver_user_id) {
    const isMe = State.user && veh.approver_user_id === State.user.id;
    return {
      label: isMe ? 'Carlos (Cuenta Maestra)' : 'Validador asignado',
      type: isMe ? 'CARLOS' : 'USER',
      contactId: null,
      userId: veh.approver_user_id
    };
  }
  return { label: 'Carlos (Cuenta Maestra)', type: 'CARLOS', contactId: null, userId: State.user?.id || null };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function closeModal(modalId) {
  const el = document.getElementById(modalId);
  if (!el) return;
  el.dataset.dirty = 'false';
  el.classList.remove('open');
}

function showToast(message, type = 'success') {
  let box = document.getElementById('cartech-toast');
  if (!box) {
    box = document.createElement('div');
    box.id = 'cartech-toast';
    box.style.cssText =
      'position:fixed; top:76px; right:18px; z-index:9999; padding:11px 16px; border-radius:10px; font-size:13px; font-weight:700; box-shadow:0 10px 28px rgba(0,0,0,0.45); transition:opacity 0.25s ease; max-width:340px;';
    document.body.appendChild(box);
  }
  const palette = {
    success: { bg: '#064e3b', border: '#10b981', color: '#d1fae5' },
    warning: { bg: '#78350f', border: '#f59e0b', color: '#fef3c7' },
    error: { bg: '#7f1d1d', border: '#ef4444', color: '#fee2e2' },
    info: { bg: '#1e3a8a', border: '#3b82f6', color: '#dbeafe' }
  };
  const p = palette[type] || palette.info;
  box.style.background = p.bg;
  box.style.border = `1px solid ${p.border}`;
  box.style.color = p.color;
  box.textContent = message;
  box.style.opacity = '1';
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => {
    box.style.opacity = '0';
  }, 3200);
}

function evaluateDocDate(dateStr, label) {
  if (!dateStr) return { text: `${label}: Sin fecha`, cls: 'doc-none', hasAlert: false };
  const target = new Date(dateStr + 'T00:00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((target - today) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return { text: `${label}: Vencido (${Math.abs(diffDays)}d)`, cls: 'doc-expired', hasAlert: true };
  }
  if (diffDays <= 30) {
    return { text: `${label}: Vence en ${diffDays}d`, cls: 'doc-soon', hasAlert: true };
  }
  return { text: `${label}: ${dateStr}`, cls: 'doc-ok', hasAlert: false };
}

function calculateDaysInInventory(veh) {
  if (!veh) return 0;
  const startStr = veh.purchased_at || (veh.created_at ? String(veh.created_at).slice(0, 10) : getTodayISO());
  const endStr = veh.status === 'VENDIDO' && veh.sold_at ? veh.sold_at : getTodayISO();
  const s = new Date(startStr + 'T00:00:00');
  const e = new Date(endStr + 'T00:00:00');
  return Math.max(0, Math.round((e - s) / (1000 * 60 * 60 * 24)));
}

function getContactById(contactId) {
  if (!contactId) return null;
  return (State.contacts || []).find((c) => c.id === contactId) || null;
}

function getMoneyLocationById(locId) {
  if (!locId) return null;
  return (State.money_locations || []).find((m) => m.id === locId) || null;
}

function getInspectionById(inspId) {
  if (!inspId) return null;
  return (State.inspections || []).find((i) => i.id === inspId) || null;
}

function getInspectionType(insp) {
  if (!insp) return 'previo_compra';
  const raw = insp.tipo_peritaje || insp.inspection_data?.tipo_peritaje || 'previo_compra';
  return raw === 'cliente_final' ? 'cliente_final' : 'previo_compra';
}

function isInspectionFrozen(insp) {
  if (!insp) return false;
  if (insp.is_locked === true) return true;
  if (getInspectionType(insp) === 'previo_compra') {
    const norm = normalizePlate(insp.plate);
    if (norm) {
      const inActiveInventory = (State.vehicles || []).some(
        (v) => v.status !== 'ANULADO' && normalizePlate(v.plate) === norm
      );
      if (inActiveInventory) return true;
    }
  }
  return false;
}

function findInspectionsByPlate(plate, tipo = null) {
  const norm = normalizePlate(plate);
  if (!norm) return [];
  return (State.inspections || []).filter((i) => {
    if (normalizePlate(i.plate) !== norm) return false;
    if (tipo && getInspectionType(i) !== tipo) return false;
    return true;
  });
}

function setSyncStatusUI(text, isOk = true) {
  const el = document.getElementById('save-status-indicator');
  if (!el) return;
  el.textContent = text || (IS_PROD_ENV ? 'Producción • Supabase' : 'PRUEBAS • Supabase');
  el.style.color = isOk ? (IS_PROD_ENV ? '#34d399' : '#fbbf24') : '#f87171';
  el.style.background = isOk
    ? (IS_PROD_ENV ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.16)')
    : 'rgba(239, 68, 68, 0.16)';
  el.style.borderColor = isOk
    ? (IS_PROD_ENV ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.4)')
    : 'rgba(239, 68, 68, 0.4)';
}

function getCurrentTimeHHMM() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function showConnectionBanner(message, type = 'error') {
  let banner = document.getElementById('cartech-connection-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'cartech-connection-banner';
    banner.style.cssText =
      'position:fixed; bottom:14px; left:50%; transform:translateX(-50%); z-index:9998; padding:10px 16px; border-radius:10px; font-size:12.5px; font-weight:700; box-shadow:0 10px 28px rgba(0,0,0,0.45); max-width:92vw; text-align:center; display:flex; align-items:center; gap:10px;';
    document.body.appendChild(banner);
  }
  const styles =
    type === 'warning'
      ? { bg: '#78350f', border: '#f59e0b', color: '#fef3c7' }
      : { bg: '#7f1d1d', border: '#ef4444', color: '#fee2e2' };
  banner.style.background = styles.bg;
  banner.style.border = `1px solid ${styles.border}`;
  banner.style.color = styles.color;
  banner.innerHTML = `<span>${escapeHtml(message)}</span><button type="button" onclick="hideConnectionBanner()" style="background:rgba(255,255,255,0.16); color:inherit; border:none; border-radius:6px; padding:3px 8px; font-size:11px; font-weight:700; cursor:pointer;">Cerrar</button>`;
  banner.style.display = 'flex';
}

function hideConnectionBanner() {
  const banner = document.getElementById('cartech-connection-banner');
  if (banner) banner.style.display = 'none';
}

function reportSupabaseError(error, actionLabel = 'guardar los datos') {
  const rawMsg = String(error?.message || error?.details || error || '').trim();
  const code = String(error?.code || '');
  const lower = rawMsg.toLowerCase();

  console.error(`[Supabase Error] ${actionLabel}:`, error);

  const isOffline =
    navigator.onLine === false ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('network request failed');

  if (isOffline) {
    setSyncStatusUI('Sin conexión', false);
    showConnectionBanner(`Sin conexión a internet al ${actionLabel}. Tus cambios NO se guardaron.`, 'error');
    showToast(`Sin conexión al ${actionLabel}. Revisa tu internet.`, 'error');
    return;
  }

  const isRlsDenied =
    code === '42501' ||
    lower.includes('row-level security') ||
    lower.includes('permission denied') ||
    lower.includes('not allowed');

  if (isRlsDenied) {
    showConnectionBanner(`Permiso denegado por seguridad al ${actionLabel}.`, 'warning');
    showToast(`No tienes permiso en la base de datos para ${actionLabel}.`, 'error');
    return;
  }

  const isAuthExpired = code === 'PGRST301' || lower.includes('jwt') || lower.includes('expired');
  if (isAuthExpired) {
    setSyncStatusUI('Sesión expirada', false);
    showConnectionBanner('Tu sesión expiró. Cierra e inicia sesión de nuevo para continuar.', 'warning');
    showToast('Sesión expirada. Vuelve a iniciar sesión.', 'error');
    return;
  }

  setSyncStatusUI('Error al guardar', false);
  showConnectionBanner(`Error al ${actionLabel}: ${rawMsg || 'Intenta nuevamente.'}`, 'error');
  showToast(`Error al ${actionLabel}: ${rawMsg || 'Error inesperado'}`, 'error');
}

if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => {
    setSyncStatusUI('Sin conexión', false);
    showConnectionBanner('Se perdió la conexión a internet. Los cambios no se guardarán hasta reconectar.', 'error');
  });
  window.addEventListener('online', () => {
    hideConnectionBanner();
    setSyncStatusUI('Reconectando...', true);
    showToast('Conexión a internet restablecida. Sincronizando...', 'info');
    if (typeof loadAllFromSupabase === 'function' && State.user) {
      loadAllFromSupabase(true);
    }
  });
}

// ============================================================================
// CARGA COMPLETA DESDE SUPABASE (TODAS LAS TABLAS EN PARALELO)
// ============================================================================
async function loadAllFromSupabase(silent = false) {
  if (!sb || !State.user) return false;
  if (!silent) setSyncStatusUI('Sincronizando...', true);

  try {
    const [
      profRes,
      allProfRes,
      linkUsersRes,
      contRes,
      locRes,
      inspRes,
      prospRes,
      vehRes,
      partRes,
      vexpRes,
      pmovRes,
      oexpRes,
      trfRes,
      audRes
    ] = await Promise.all([
      sb.from('profiles').select('*').eq('id', State.user.id).maybeSingle(),
      sb.from('profiles').select('*').order('created_at', { ascending: true }),
      sb.rpc('cartech_list_linkable_users'),
      sb.from('contacts').select('*').order('created_at', { ascending: false }),
      sb.from('money_locations').select('*').order('name', { ascending: true }),
      sb.from('inspections').select('*').order('created_at', { ascending: false }),
      sb.from('prospects').select('*').order('created_at', { ascending: false }),
      sb.from('vehicles').select('*').order('created_at', { ascending: false }),
      sb.from('vehicle_participants').select('*').order('created_at', { ascending: true }),
      sb.from('vehicle_expenses').select('*').order('expense_date', { ascending: false }),
      sb.from('partner_movements').select('*').order('movement_date', { ascending: false }),
      sb.from('own_expenses').select('*').order('expense_date', { ascending: false }),
      sb.from('transfer_sheets').select('*').order('created_at', { ascending: false }),
      sb.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(80)
    ]);

    const errors = [profRes, contRes, locRes, inspRes, prospRes, vehRes, partRes, vexpRes, pmovRes, oexpRes, audRes]
      .map((r) => r.error)
      .filter(Boolean);
    if (errors.length > 0) {
      reportSupabaseError(errors[0], 'consultar los datos en Supabase');
      return false;
    }

    State.profile = profRes.data || null;
    State.all_profiles = allProfRes.error ? (State.profile ? [State.profile] : []) : (allProfRes.data || []);
    State.linkable_users = !linkUsersRes.error && Array.isArray(linkUsersRes.data) ? linkUsersRes.data : State.all_profiles;
    State.contacts = contRes.data || [];
    State.money_locations = locRes.data || [];
    State.inspections = inspRes.data || [];
    State.prospects = prospRes.data || [];
    State.vehicles = vehRes.data || [];
    State.vehicle_participants = partRes.data || [];
    State.vehicle_expenses = vexpRes.data || [];
    State.partner_movements = pmovRes.data || [];
    State.own_expenses = oexpRes.data || [];
    State.transfer_sheets = trfRes.error ? [] : (trfRes.data || []);
    State.audit_logs = audRes.data || [];

    hideConnectionBanner();
    const baseLabel = IS_PROD_ENV ? 'Producción • Supabase' : 'PRUEBAS • Supabase';
    setSyncStatusUI(`${baseLabel} · ${getCurrentTimeHHMM()}`, true);
    if (typeof updateAllViews === 'function') updateAllViews();
    return true;
  } catch (err) {
    reportSupabaseError(err, 'conectar con Supabase');
    return false;
  }
}

async function logAudit(action, vehicleId = null, reason = '', changes = {}) {
  if (!sb || !State.user) return;
  try {
    await sb.from('audit_logs').insert({
      owner_id: State.user.id,
      vehicle_id: vehicleId || null,
      user_id: State.user.id,
      action: String(action || 'EVENT'),
      reason: String(reason || ''),
      changes: changes || {}
    });
  } catch (e) {
    console.warn('audit_logs insert warning:', e);
  }
}

async function adjustMoneyLocationBalanceDB(locationId, delta) {
  if (!locationId || !delta) return true;
  const loc = getMoneyLocationById(locationId);
  if (!loc) return false;
  const newBalance = (Number(loc.balance) || 0) + Number(delta);
  const { error } = await sb
    .from('money_locations')
    .update({ balance: newBalance, updated_at: new Date().toISOString() })
    .eq('id', locationId);
  if (error) {
    reportSupabaseError(error, `actualizar saldo de ${loc.name}`);
    return false;
  }
  loc.balance = newBalance;
  return true;
}

function populateMoneyLocationsSelect(selectId, selectedId = '', includeEmpty = true, emptyLabel = '-- No mover mis cuentas --') {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  let html = includeEmpty ? `<option value="">${escapeHtml(emptyLabel)}</option>` : '';
  (State.money_locations || []).forEach((loc) => {
    const isSel = loc.id === selectedId ? 'selected' : '';
    html += `<option value="${loc.id}" ${isSel}>${escapeHtml(loc.name)} (${formatCOP(loc.balance)})</option>`;
  });
  sel.innerHTML = html;
}

// ============================================================================
// SELECTOR REUTILIZABLE DE CONTACTOS CON BÚSQUEDA + "+ CREAR RÁPIDO"
// ============================================================================
let quickContactTargetSelectId = null;
let quickContactDefaultTag = 'Cliente Final';

function populateContactSelect(selectId, selectedId = '', filterSearch = '', emptyLabel = '-- Seleccionar contacto --') {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  const q = String(filterSearch || '').toLowerCase().trim();
  const list = (State.contacts || []).filter((c) => {
    if (!q) return true;
    const blob = `${c.name || ''} ${c.phone || ''} ${(c.tags || []).join(' ')}`.toLowerCase();
    return blob.includes(q);
  });

  let html = `<option value="">${escapeHtml(emptyLabel)}</option>`;
  list.forEach((c) => {
    const tagsStr = Array.isArray(c.tags) && c.tags.length > 0 ? ` [${c.tags.join(', ')}]` : '';
    const phoneStr = c.phone ? ` • ${c.phone}` : '';
    const isSel = c.id === selectedId ? 'selected' : '';
    html += `<option value="${c.id}" ${isSel}>${escapeHtml(c.name)}${escapeHtml(phoneStr)}${escapeHtml(tagsStr)}</option>`;
  });
  sel.innerHTML = html;
  if (selectedId) sel.value = selectedId;
}

function filterContactSelect(searchInputEl, selectId, emptyLabel = '-- Seleccionar contacto --') {
  const sel = document.getElementById(selectId);
  const currentVal = sel ? sel.value : '';
  populateContactSelect(selectId, currentVal, searchInputEl.value, emptyLabel);
}

function openQuickContactModal(targetSelectId, defaultTag = 'Cliente Final') {
  quickContactTargetSelectId = targetSelectId;
  quickContactDefaultTag = defaultTag;
  const form = document.getElementById('form-quick-contact');
  if (form) form.reset();

  document.querySelectorAll('input[name="qc-tag"]').forEach((cb) => {
    cb.checked = cb.value === defaultTag;
  });

  document.getElementById('modal-quick-contact')?.classList.add('open');
}

async function saveQuickContact(event) {
  event.preventDefault();
  if (!sb || !State.user) return;
  const name = document.getElementById('qc-name').value.trim();
  const phone = document.getElementById('qc-phone').value.trim();
  const notes = document.getElementById('qc-notes').value.trim();
  const tags = Array.from(document.querySelectorAll('input[name="qc-tag"]:checked')).map((c) => c.value);
  if (!name) return;

  const dupAlert = document.getElementById('qc-duplicate-alert');
  const dup = findDuplicateContact(name, phone, null);
  if (dup) {
    const dupTags = (dup.tags || []).join(', ') || 'Sin etiquetas';
    if (dupAlert) {
      dupAlert.style.display = 'flex';
      dupAlert.innerHTML = `
        <span>⚠️ Ya existe <strong>${escapeHtml(dup.name)}</strong> (${escapeHtml(dup.phone || 'sin tel.')}) con etiquetas: <strong>[${escapeHtml(dupTags)}]</strong>.</span>
        <button type="button" class="btn btn-primary btn-sm" onclick="closeModal('modal-quick-contact'); openDirectoryModal('${dup.id}');">Abrir ficha y agregar etiqueta</button>
      `;
    } else {
      showToast(`Contacto duplicado: "${dup.name}" ya existe (${dupTags})`, 'warning');
    }
    return;
  }
  if (dupAlert) dupAlert.style.display = 'none';

  const { data, error } = await sb
    .from('contacts')
    .insert({
      owner_id: State.user.id,
      name,
      phone,
      tags: tags.length > 0 ? tags : [quickContactDefaultTag],
      notes,
      capital_base: 0
    })
    .select()
    .single();

  if (error) {
    showToast('Error creando contacto: ' + error.message, 'error');
    return;
  }

  State.contacts.unshift(data);
  if (quickContactTargetSelectId) {
    populateContactSelect(quickContactTargetSelectId, data.id);
    const targetSel = document.getElementById(quickContactTargetSelectId);
    if (targetSel) targetSel.dispatchEvent(new Event('change'));
  }

  closeModal('modal-quick-contact');
  showToast(`Contacto "${data.name}" creado y vinculado`);
  if (typeof renderDirectorySheet === 'function') renderDirectorySheet();
}

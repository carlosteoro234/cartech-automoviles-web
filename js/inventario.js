// ============================================================================
// MÓDULO DE INVENTARIO (`vehicles`, `vehicle_participants`, `vehicle_expenses`)
// - Vista limpia enfocada 100% en vehículos (sin Costo Total, Capital ni Utilidad)
// - Botón directo "Realizar peritaje" para vehículos sin peritaje (ej. FIY815)
// - Socios de Negocio operativos restringidos a Henry Cuellar y Adriana Ángel
// - Validador de gastos y negocio + flujo PENDIENTE / APROBADO / RECHAZADO
// ============================================================================
const ALLOWED_VEHICLE_STATUSES = ['EN_COMPRA', 'ALISTAMIENTO', 'PUBLICADO', 'VENDIDO', 'ANULADO'];
let currentInventoryStatusTab = 'TODOS';
let currentVehicleFundingRows = [];

function normalizeVehicleStatus(st) {
  const clean = String(st || '').trim().toUpperCase().replace(/\s+/g, '_');
  return ALLOWED_VEHICLE_STATUSES.includes(clean) ? clean : 'EN_COMPRA';
}

function sanitizeNullableDate(val) {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  if (!s || s === 'null' || s === 'undefined') return null;
  return s;
}

function sanitizeNullableUuid(val) {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  if (!s || s === 'null' || s === 'undefined') return null;
  return s;
}

function setInventoryStatusTab(tab) {
  const clean = String(tab || 'TODOS').trim().toUpperCase();
  currentInventoryStatusTab = clean === 'TODOS' || ALLOWED_VEHICLE_STATUSES.includes(clean) ? clean : 'TODOS';
  renderInventory();
}

function getCommercialInspectionForVehicle(veh) {
  if (!veh) return null;
  const direct = getInspectionById(veh.inspection_id);
  if (direct && getInspectionType(direct) === 'cliente_final') return direct;
  return veh.plate ? findInspectionsByPlate(veh.plate, 'cliente_final')[0] || null : null;
}

function openPeritajeForInventoryVehicle(vehId, editExisting = true) {
  const v = (State.vehicles || []).find((x) => x.id === vehId);
  if (!v) return;
  const existingCommercial = getCommercialInspectionForVehicle(v);
  if (existingCommercial && editExisting) {
    openPeritajeModal(existingCommercial.id, false, {
      vehicleId: v.id,
      tipo_peritaje: 'cliente_final',
      lockType: true
    });
    return;
  }
  const previoCompra = v.plate ? findInspectionsByPlate(v.plate, 'previo_compra')[0] || null : null;
  openPeritajeModal(null, false, {
    vehicleId: v.id,
    plate: v.plate || '',
    vehicle_model: [v.brand, v.model, v.year].filter(Boolean).join(' '),
    mileage: v.mileage || previoCompra?.mileage || 0,
    contact_id: v.buyer_contact_id || '',
    tipo_peritaje: 'cliente_final',
    lockType: true,
    cloneFromInspectionId: previoCompra?.id || ''
  });
}

function renderInventory() {
  const allVehs = State.vehicles || [];
  const search = (document.getElementById('filter-veh-search')?.value || '').toLowerCase().trim();
  const activeTab = String(currentInventoryStatusTab || 'TODOS').trim().toUpperCase();

  const countEnCompra = allVehs.filter((v) => normalizeVehicleStatus(v.status) === 'EN_COMPRA').length;
  const countAlist = allVehs.filter((v) => normalizeVehicleStatus(v.status) === 'ALISTAMIENTO').length;
  const countPub = allVehs.filter((v) => normalizeVehicleStatus(v.status) === 'PUBLICADO').length;
  const countVend = allVehs.filter((v) => normalizeVehicleStatus(v.status) === 'VENDIDO').length;
  const countAnul = allVehs.filter((v) => normalizeVehicleStatus(v.status) === 'ANULADO').length;

  const tabsEl = document.getElementById('inventory-status-tabs');
  if (tabsEl) {
    const tabs = [
      { id: 'TODOS', label: 'Todos', count: allVehs.length },
      { id: 'EN_COMPRA', label: 'En Compra', count: countEnCompra },
      { id: 'ALISTAMIENTO', label: 'Alistamiento', count: countAlist },
      { id: 'PUBLICADO', label: 'Publicado', count: countPub },
      { id: 'VENDIDO', label: 'Vendido', count: countVend },
      { id: 'ANULADO', label: 'Anulado', count: countAnul }
    ];
    tabsEl.innerHTML = tabs
      .map(
        (t) => `
        <button class="status-tab-pill ${activeTab === t.id ? 'active' : ''}" onclick="setInventoryStatusTab('${t.id}')">
          <span>${t.label}</span>
          <span class="status-tab-count">${t.count}</span>
        </button>
      `
      )
      .join('');
  }

  const filtered = allVehs.filter((v) => {
    const vehStatus = normalizeVehicleStatus(v.status);
    const matchTab = activeTab === 'TODOS' ? true : vehStatus === activeTab;
    const seller = getContactById(v.seller_contact_id);
    const buyer = getContactById(v.buyer_contact_id);
    const blob = [v.plate, v.brand, v.model, v.year, seller?.name, buyer?.name].join(' ').toLowerCase();
    return matchTab && (!search || blob.includes(search));
  });

  const tbody = document.getElementById('inventory-tbody');
  if (!tbody) return;

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:26px; color:var(--text-muted);">No hay vehículos en este estado.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((v) => {
      const fin = calculateVehicleFinancials(v);
      const seller = getContactById(v.seller_contact_id);
      const buyer = getContactById(v.buyer_contact_id);
      const soat = evaluateDocDate(v.soat_date, 'SOAT');
      const tecno = evaluateDocDate(v.tecno_date, 'Tecno');
      const days = calculateDaysInInventory(v);
      const pendingCount = (fin.pendingExpenses || []).length;

      const prendaBadge = v.has_lien
        ? `<div style="margin-top:5px; padding:4px 8px; border-radius:6px; background:rgba(239,68,68,0.18); border:1px solid rgba(239,68,68,0.55); color:#fca5a5; font-size:11px; font-weight:800;">⚠️ PRENDA: ${escapeHtml(v.lien_entity || 'Sin entidad')}</div>`
        : '';

      const seguroBadge = v.is_insured
        ? `<span class="badge status-vendido" style="font-size:10px;">Asegurado ${v.insurance_date ? '(' + v.insurance_date + ')' : ''}</span>`
        : `<span class="badge condicion-usado" style="font-size:10px;">Sin seguro</span>`;

      const isOwner = Boolean(State.user && v.owner_id === State.user.id);
      const myPart = !isOwner
        ? (State.vehicle_participants || []).find((p) => p.vehicle_id === v.id && p.linked_user_id === State.user?.id)
        : null;
      const isLinkedCoPartner = !isOwner && String(myPart?.role || '').toUpperCase() === 'SOCIO_NEGOCIO';
      const isInvestorMirror = !isOwner && !isLinkedCoPartner && (String(myPart?.role || '').toUpperCase() === 'INVERSIONISTA' || (typeof isInvestorRole === 'function' && isInvestorRole()));
      const canChangeStatus = typeof canChangeVehicleStatus === 'function' ? canChangeVehicleStatus(v) : isMasterUser();
      const canEditInspection = isOwner || isLinkedCoPartner;

      const codeBadge = v.vehicle_code
        ? `<span style="display:inline-block; font-family:monospace; font-size:11px; font-weight:800; padding:2px 7px; border-radius:5px; background:rgba(99,102,241,0.2); border:1px solid rgba(129,140,248,0.5); color:#c7d2fe; margin-right:5px;">${escapeHtml(v.vehicle_code)}</span>`
        : '';
      const repurchaseBadge = v.is_repurchase
        ? `<span class="badge status-alistamiento" style="font-size:10px; margin-right:4px;">Recompra</span>`
        : '';
      const linkedRoleBadge = !isOwner
        ? `<span class="badge status-publicado" style="font-size:10px;">${isInvestorMirror ? 'Vista Inversionista' : 'Socio Vinculado'}</span>`
        : '';

      const commercialInsp = getCommercialInspectionForVehicle(v);
      const peritajeBtn = commercialInsp
        ? canEditInspection
          ? `<button class="btn btn-outline btn-sm" onclick="openPeritajeQuickPreviewModal('${commercialInsp.id}')">Ver Peritaje</button>
             <button class="btn btn-primary btn-sm" onclick="openPeritajeForInventoryVehicle('${v.id}', true)">Editar Peritaje</button>
             <button class="btn btn-success btn-sm" onclick="printPeritajePDF('${commercialInsp.id}')">PDF Cliente</button>`
          : `<button class="btn btn-outline btn-sm" onclick="openPeritajeQuickPreviewModal('${commercialInsp.id}')">Ver Peritaje</button>
             <button class="btn btn-success btn-sm" onclick="printPeritajePDF('${commercialInsp.id}')">PDF Cliente</button>`
        : canEditInspection && v.status !== 'ANULADO'
        ? `<button class="btn btn-success btn-sm" onclick="openPeritajeForInventoryVehicle('${v.id}', false)">Crear Peritaje Cliente</button>`
        : '';

      const statusCellHtml =
        canChangeStatus && v.status !== 'ANULADO'
          ? `
              <select onchange="quickChangeVehicleStatus('${v.id}', this.value)" style="width:auto; min-width:128px; padding:4px 8px; font-size:11.5px; font-weight:700;">
                <option value="EN_COMPRA" ${v.status === 'EN_COMPRA' ? 'selected' : ''}>EN_COMPRA</option>
                <option value="ALISTAMIENTO" ${v.status === 'ALISTAMIENTO' ? 'selected' : ''}>ALISTAMIENTO</option>
                <option value="PUBLICADO" ${v.status === 'PUBLICADO' ? 'selected' : ''}>PUBLICADO</option>
                <option value="VENDIDO" ${v.status === 'VENDIDO' ? 'selected' : ''}>VENDIDO</option>
              </select>
            `
          : `
              <span class="badge ${v.status === 'VENDIDO' ? 'status-vendido' : v.status === 'ANULADO' ? 'veredicto-reparar' : v.status === 'PUBLICADO' ? 'status-publicado' : 'status-alistamiento'}">
                ${escapeHtml(v.status)}
              </span>
            `;

      // Cálculo de Vista Espejo para Inversionista (solo su propio aporte, % y utilidad)
      const myCapital = Number(myPart?.capital_amount) || 0;
      const myPct = Number(myPart?.profit_percentage) || 0;
      const myProfitEst = Math.round(((Number(fin.utilidadNeta) || 0) * myPct) / 100);

      const priceColHtml = isInvestorMirror
        ? `
            <div style="font-size:11px; color:var(--text-muted);">Mi Aporte (${myPct}%):</div>
            <strong style="color:#38bdf8; font-size:13.5px;">${formatCOP(myCapital)}</strong>
            <div style="font-size:11px; color:${myProfitEst >= 0 ? '#34d399' : '#f87171'}; font-weight:700; margin-top:2px;">
              ${v.status === 'VENDIDO' ? 'Utilidad real:' : 'Utilidad proy.:'} ${formatCOP(myProfitEst)}
            </div>
          `
        : `
            <div>${v.status === 'VENDIDO' ? 'Venta:' : 'Publicado:'}</div>
            <strong style="color:#f8fafc; font-size:14px;">${formatCOP(fin.precioReferenciaVenta)}</strong>
          `;

      const contactsColHtml = isInvestorMirror
        ? `<div style="font-size:11.5px; color:var(--text-muted);">Vista privada de inversionista</div>`
        : `
            <div>Vendedor: <strong>${escapeHtml(seller ? seller.name : '-')}</strong></div>
            ${buyer ? `<div style="color:#34d399; margin-top:2px;">Comprador: <strong>${escapeHtml(buyer.name)}</strong></div>` : ''}
          `;

      const actionsColHtml = isOwner
        ? `
            <button class="btn btn-primary btn-sm" onclick="openVehicleExpensesModal('${v.id}')">
              Gastos ${pendingCount > 0 ? `(${pendingCount} pend.)` : ''}
            </button>
            <button class="btn btn-outline btn-sm" onclick="openTransferSheetModal('${v.id}')">Gastos de Traspaso (Cliente)</button>
            ${peritajeBtn}
            <button class="btn btn-outline btn-sm" onclick="openVehicleModal('${v.id}')">Editar</button>
            ${v.status !== 'ANULADO' ? `<button class="btn btn-danger-ghost btn-sm" onclick="annulOrDeleteVehicle('${v.id}')" title="Anular / Eliminar">✕</button>` : ''}
          `
        : `
            <button class="btn btn-primary btn-sm" onclick="openInvestorMirrorModal('${v.id}')">
              ${isInvestorMirror ? 'Ver Mi Inversión' : 'Ver Mi Participación'}
            </button>
            ${isLinkedCoPartner ? `<button class="btn btn-outline btn-sm" onclick="openVehicleExpensesModal('${v.id}')">Gastos ${pendingCount > 0 ? `(${pendingCount} pend.)` : ''}</button>` : ''}
            ${peritajeBtn}
          `;

      return `
        <tr class="inv-mobile-row" style="${v.status === 'ANULADO' ? 'opacity:0.55;' : ''}">
          <td data-label="Vehículo">
            <div style="margin-bottom:3px;">${codeBadge}${repurchaseBadge}${linkedRoleBadge}</div>
            <div style="font-weight:800; color:#f8fafc;">${escapeHtml([v.brand, v.model].filter(Boolean).join(' '))} ${v.year ? `(${v.year})` : ''}</div>
            <div style="font-size:12px; color:#38bdf8; font-family:monospace;">${escapeHtml(v.plate)} • ${formatNumberWithDots(v.mileage || 0)} km ${v.color ? '• ' + escapeHtml(v.color) : ''}</div>
            ${prendaBadge}
          </td>
          <td data-label="Estado">
            ${statusCellHtml}
            <div style="font-size:11px; color:var(--text-muted); margin-top:4px;">${days} día(s)</div>
          </td>
          <td data-label="Documentos">
            <div class="doc-pill ${soat.cls}" style="font-size:11px;">${escapeHtml(soat.text)}</div>
            <div class="doc-pill ${tecno.cls}" style="font-size:11px; margin-top:3px;">${escapeHtml(tecno.text)}</div>
            <div style="margin-top:4px;">${seguroBadge}</div>
          </td>
          <td data-label="Contactos" style="font-size:12px;">
            ${contactsColHtml}
          </td>
          <td data-label="Precio" style="font-size:12.5px;">
            ${priceColHtml}
          </td>
          <td data-label="Acciones">
            <div class="inv-actions-wrap">
              ${actionsColHtml}
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

// ============================================================================
// VISTA ESPEJO PARA INVERSIONISTAS Y SOCIOS VINCULADOS (CERO FUGA DE CO-INVERSIONISTAS)
// ============================================================================
function openInvestorMirrorModal(vehId) {
  const v = (State.vehicles || []).find((x) => x.id === vehId);
  if (!v) return;
  const fin = calculateVehicleFinancials(v);
  const myPart = (State.vehicle_participants || []).find(
    (p) => p.vehicle_id === v.id && p.linked_user_id === State.user?.id
  );
  const myCapital = Number(myPart?.capital_amount) || 0;
  const myPct = Number(myPart?.profit_percentage) || 0;
  const myProfit = Math.round(((Number(fin.utilidadNeta) || 0) * myPct) / 100);
  const myTotalReturn = myCapital + myProfit;
  const isSold = v.status === 'VENDIDO';
  const days = calculateDaysInInventory(v);
  const soat = evaluateDocDate(v.soat_date, 'SOAT');
  const tecno = evaluateDocDate(v.tecno_date, 'Tecno');

  const titleEl = document.getElementById('investor-mirror-title');
  if (titleEl) {
    titleEl.textContent = `${v.vehicle_code ? v.vehicle_code + ' • ' : ''}${v.plate} — Mi Participación`;
  }

  const bodyEl = document.getElementById('investor-mirror-body');
  if (bodyEl) {
    bodyEl.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding:12px; border-radius:10px; background:rgba(15,23,42,0.75); border:1px solid var(--border-color);">
        <div>
          <div style="font-size:15px; font-weight:800; color:#f8fafc;">${escapeHtml([v.brand, v.model, v.year].filter(Boolean).join(' '))}</div>
          <div style="font-size:12px; color:#38bdf8; font-family:monospace;">${escapeHtml(v.vehicle_code || '')} ${v.vehicle_code ? '• ' : ''}${escapeHtml(v.plate)} • ${formatNumberWithDots(v.mileage || 0)} km</div>
        </div>
        <div style="text-align:right;">
          <span class="badge ${isSold ? 'status-vendido' : 'status-publicado'}">${escapeHtml(v.status)}</span>
          <div style="font-size:11px; color:var(--text-muted); margin-top:4px;">${days} día(s) en operación</div>
        </div>
      </div>

      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap:10px;">
        <div style="padding:12px; border-radius:10px; background:rgba(56,189,248,0.1); border:1px solid rgba(56,189,248,0.35);">
          <div style="font-size:11px; color:var(--text-muted); text-transform:uppercase; font-weight:700;">Mi Aporte</div>
          <div style="font-size:20px; font-weight:900; color:#38bdf8; margin-top:4px;">${formatCOP(myCapital)}</div>
        </div>
        <div style="padding:12px; border-radius:10px; background:rgba(99,102,241,0.12); border:1px solid rgba(129,140,248,0.35);">
          <div style="font-size:11px; color:var(--text-muted); text-transform:uppercase; font-weight:700;">Mi Participación</div>
          <div style="font-size:20px; font-weight:900; color:#c7d2fe; margin-top:4px;">${myPct}%</div>
        </div>
        <div style="padding:12px; border-radius:10px; background:rgba(16,185,129,0.12); border:1px solid rgba(16,185,129,0.35);">
          <div style="font-size:11px; color:var(--text-muted); text-transform:uppercase; font-weight:700;">${isSold ? 'Mi Utilidad Realizada' : 'Mi Utilidad Proyectada'}</div>
          <div style="font-size:20px; font-weight:900; color:${myProfit >= 0 ? '#34d399' : '#f87171'}; margin-top:4px;">${formatCOP(myProfit)}</div>
        </div>
      </div>

      <div style="padding:12px; border-radius:10px; background:rgba(15,23,42,0.55); border:1px solid var(--border-color); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div>
          <div style="font-size:11.5px; color:var(--text-muted);">Retorno Total Estimado (Mi Aporte + Mi Utilidad)</div>
          <div style="font-size:17px; font-weight:800; color:#f8fafc;">${formatCOP(myTotalReturn)}</div>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <span class="doc-pill ${soat.cls}" style="font-size:11px;">${escapeHtml(soat.text)}</span>
          <span class="doc-pill ${tecno.cls}" style="font-size:11px;">${escapeHtml(tecno.text)}</span>
        </div>
      </div>

      <div style="font-size:11.5px; color:var(--text-muted); border-top:1px solid var(--border-color); padding-top:8px;">
        🔒 Vista espejo privada: solo se muestra tu participación personal en este vehículo. Los datos y aportes de otros participantes están protegidos.
      </div>
    `;
  }

  document.getElementById('modal-investor-mirror')?.classList.add('open');
}

// ============================================================================
// BLOQUEO GLOBAL DE PLACAS ACTIVAS (RPC) Y FLUJO EXPLÍCITO DE RECOMPRA
// ============================================================================
window.__vehPlateCheckState = {
  plate: '',
  status: 'IDLE',
  lastCode: '',
  lastVehicleId: '',
  repurchaseConfirmed: false
};
let __plateCheckTimer = null;

function scheduleVehiclePlateCheck() {
  clearTimeout(__plateCheckTimer);
  // Si el usuario cambió la placa, reiniciar confirmación de recompra
  const norm = normalizePlate(document.getElementById('veh-placa')?.value || '');
  if (norm !== window.__vehPlateCheckState.plate) {
    window.__vehPlateCheckState.repurchaseConfirmed = false;
    const repEl = document.getElementById('veh-is-repurchase');
    const prevEl = document.getElementById('veh-previous-vehicle-id');
    if (repEl) repEl.value = '0';
    if (prevEl) prevEl.value = '';
  }
  __plateCheckTimer = setTimeout(() => {
    checkVehiclePlateGlobalStatus(false);
  }, 380);
}

function renderVehiclePlateStatusBanner() {
  const banner = document.getElementById('veh-plate-status-banner');
  const saveBtn = document.querySelector('#form-vehicle button[type="submit"]');
  if (!banner) return;

  const st = window.__vehPlateCheckState;
  if (!st.plate || st.status === 'IDLE' || st.status === 'AVAILABLE' || st.status === 'INVALID') {
    banner.style.display = 'none';
    banner.innerHTML = '';
    if (saveBtn) saveBtn.disabled = false;
    return;
  }

  if (st.status === 'ACTIVE') {
    banner.style.display = 'block';
    banner.style.background = 'rgba(127,29,29,0.55)';
    banner.style.border = '1px solid #ef4444';
    banner.style.color = '#fecaca';
    banner.innerHTML = `⛔ El vehículo con placa <strong>${escapeHtml(st.plate)}</strong> ya está activo en el sistema. Solicita al socio que lo registró que te vincule directamente a ese negocio para evitar duplicados.`;
    if (saveBtn) saveBtn.disabled = true;
    return;
  }

  if (st.status === 'SOLD_HISTORY') {
    if (st.repurchaseConfirmed) {
      banner.style.display = 'block';
      banner.style.background = 'rgba(6,78,59,0.55)';
      banner.style.border = '1px solid #10b981';
      banner.style.color = '#d1fae5';
      banner.innerHTML = `✅ Recompra confirmada para <strong>${escapeHtml(st.plate)}</strong> (historial previo ${escapeHtml(st.lastCode || '')}). Al guardar se creará una nueva operación independiente con un nuevo código <strong>CT-XXXXX</strong>.`;
      if (saveBtn) saveBtn.disabled = false;
    } else {
      banner.style.display = 'flex';
      banner.style.justifyContent = 'space-between';
      banner.style.alignItems = 'center';
      banner.style.flexWrap = 'wrap';
      banner.style.gap = '10px';
      banner.style.background = 'rgba(120,53,15,0.55)';
      banner.style.border = '1px solid #f59e0b';
      banner.style.color = '#fef3c7';
      banner.innerHTML = `
        <span>⚠️ La placa <strong>${escapeHtml(st.plate)}</strong> ya tiene historial previo vendido (${escapeHtml(st.lastCode || 'Vendido')}). Confirma si deseas registrarlo como Recompra.</span>
        <button type="button" class="btn btn-success btn-sm" onclick="openRepurchaseConfirmModal()">Registrar como Recompra</button>
      `;
      if (saveBtn) saveBtn.disabled = false;
    }
  }
}

async function checkVehiclePlateGlobalStatus(forceNow = false) {
  const plateInput = document.getElementById('veh-placa');
  if (!plateInput || !sb) return window.__vehPlateCheckState;

  const normPlate = normalizePlate(plateInput.value);
  const excludeId = sanitizeNullableUuid(document.getElementById('veh-id')?.value);

  if (normPlate.length < 3) {
    window.__vehPlateCheckState = { plate: normPlate, status: 'INVALID', lastCode: '', lastVehicleId: '', repurchaseConfirmed: false };
    renderVehiclePlateStatusBanner();
    return window.__vehPlateCheckState;
  }

  if (!forceNow && window.__vehPlateCheckState.plate === normPlate && window.__vehPlateCheckState.status !== 'IDLE') {
    renderVehiclePlateStatusBanner();
    return window.__vehPlateCheckState;
  }

  try {
    const { data, error } = await sb.rpc('cartech_check_plate_status', {
      p_plate: normPlate,
      p_exclude_id: excludeId
    });
    if (error || !data) {
      console.warn('cartech_check_plate_status warning:', error);
      return window.__vehPlateCheckState;
    }

    const prevConfirmed = window.__vehPlateCheckState.plate === normPlate && window.__vehPlateCheckState.repurchaseConfirmed;
    window.__vehPlateCheckState = {
      plate: normPlate,
      status: data.status || 'AVAILABLE',
      lastCode: data.last_code || '',
      lastVehicleId: data.last_vehicle_id || '',
      repurchaseConfirmed: data.status === 'SOLD_HISTORY' ? prevConfirmed : false
    };
    renderVehiclePlateStatusBanner();
    return window.__vehPlateCheckState;
  } catch (err) {
    console.warn('Plate check exception:', err);
    return window.__vehPlateCheckState;
  }
}

function openRepurchaseConfirmModal() {
  const st = window.__vehPlateCheckState;
  const txt = document.getElementById('repurchase-confirm-text');
  if (txt) {
    txt.textContent = `¿Confirmas que estás recomprando este vehículo vendido anteriormente (${st.plate}${st.lastCode ? ' — historial ' + st.lastCode : ''})? Se creará una nueva operación independiente con un nuevo código CT-XXXXX conservando su historial previo.`;
  }
  document.getElementById('modal-repurchase-confirm')?.classList.add('open');
}

function confirmRepurchaseAction() {
  window.__vehPlateCheckState.repurchaseConfirmed = true;
  const repEl = document.getElementById('veh-is-repurchase');
  const prevEl = document.getElementById('veh-previous-vehicle-id');
  if (repEl) repEl.value = '1';
  if (prevEl) prevEl.value = window.__vehPlateCheckState.lastVehicleId || '';
  closeModal('modal-repurchase-confirm');
  renderVehiclePlateStatusBanner();
  showToast('Recompra verificada. Ya puedes guardar el vehículo.');
}

// ============================================================================
// MODAL DE VEHÍCULO + VINCULACIÓN BIDIRECCIONAL DE SOCIOS E INVERSIONISTAS
// ============================================================================
function onVehicleStatusChangeInModal() {
  const st = document.getElementById('veh-estado')?.value || 'EN_COMPRA';
  const finSection = document.getElementById('veh-capital-section');
  const buyerSection = document.getElementById('veh-buyer-section');
  const saleLocGroup = document.getElementById('group-veh-sale-location');
  const purchasePriceEl = document.getElementById('veh-precio-compra');

  const requiresCapital = st !== 'EN_COMPRA' && st !== 'ANULADO';
  if (finSection) finSection.style.display = requiresCapital ? 'block' : 'none';
  if (purchasePriceEl) purchasePriceEl.required = requiresCapital;
  if (buyerSection) buyerSection.style.display = st === 'VENDIDO' ? 'block' : 'none';
  if (saleLocGroup) saleLocGroup.style.display = st === 'VENDIDO' ? 'flex' : 'none';
}

function onVehicleLienCheckboxChange() {
  const checked = document.getElementById('veh-has-lien')?.checked;
  const g = document.getElementById('group-veh-lien-entity');
  if (g) g.style.display = checked ? 'flex' : 'none';
}

function onVehicleInsuredCheckboxChange() {
  const checked = document.getElementById('veh-is-insured')?.checked;
  const g = document.getElementById('group-veh-insurance-date');
  if (g) g.style.display = checked ? 'flex' : 'none';
}

function updateVehicleValidatorSelectorVisibility(selectedVal = null) {
  const group = document.getElementById('group-veh-validator');
  const sel = document.getElementById('veh-validator-select');
  if (!group || !sel) return;

  const selectedPartners = currentVehicleFundingRows
    .map((r) => getContactById(r.contact_id))
    .filter(Boolean);
  const hasAnyPartner = selectedPartners.length > 0;
  group.style.display = hasAnyPartner ? 'flex' : 'none';
  sel.required = hasAnyPartner;

  const prev = selectedVal || sel.value || 'CARLOS';
  const seen = new Set();
  let opts = `<option value="CARLOS">Carlos (Cuenta Maestra)</option>`;

  selectedPartners.forEach((c) => {
    if (seen.has(c.id)) return;
    seen.add(c.id);
    opts += `<option value="CONTACT:${c.id}">${escapeHtml(c.name)}</option>`;
  });

  sel.innerHTML = opts;
  sel.value = prev;
  if (!sel.value) sel.value = 'CARLOS';
}

function recalcAutoParticipantCapitals() {
  const purchasePrice = parseCurrencyInput(document.getElementById('veh-precio-compra')?.value);
  const ownCapEl = document.getElementById('veh-capital-carlos');

  const invRows = currentVehicleFundingRows.filter((r) => r.role === 'INVERSIONISTA');
  const bizRows = currentVehicleFundingRows.filter((r) => r.role === 'SOCIO_NEGOCIO');
  const hasInv = invRows.length > 0;
  const hasBiz = bizRows.length > 0;

  let carlosCap = purchasePrice;
  let carlosPct = 100;
  let summaryTitle = '100% Capital Propio Carlos';

  if (hasInv && !hasBiz) {
    // Modalidad INVERSIONISTA (v21): 50/50 utilidad; Inversionista(s) aportan el capital (menos lo que Carlos ponga si aplica)
    const manualCarlos = ownCapEl && ownCapEl.dataset.manualEdited === '1'
      ? Math.min(purchasePrice, Math.max(0, parseCurrencyInput(ownCapEl.value)))
      : 0;
    carlosCap = manualCarlos;
    carlosPct = 50;
    const capParaInv = Math.max(0, purchasePrice - carlosCap);
    const pctEachInv = Number((50 / invRows.length).toFixed(2));
    const capEachInv = invRows.length > 0 ? Math.round(capParaInv / invRows.length) : 0;
    invRows.forEach((r) => {
      r.profit_percentage = pctEachInv;
      r.capital_amount = capEachInv;
    });
    summaryTitle = invRows.length === 1 ? 'Inversionista 50/50' : `Inversionistas (${invRows.length}) 50/50 con Carlos`;
  } else if (!hasInv && hasBiz) {
    // Modalidad SOCIO DE NEGOCIO (v21): partes iguales entre Carlos + socios operativos (50/50 si son 2, 33.33% si son 3, etc.)
    const totalSocios = 1 + bizRows.length;
    const pctEach = Number((100 / totalSocios).toFixed(2));
    const capEach = purchasePrice > 0 ? Math.round(purchasePrice / totalSocios) : 0;
    carlosPct = Number((100 - pctEach * bizRows.length).toFixed(2));
    carlosCap = purchasePrice > 0 ? Math.max(0, purchasePrice - capEach * bizRows.length) : 0;
    bizRows.forEach((r) => {
      r.profit_percentage = pctEach;
      r.capital_amount = capEach;
    });
    summaryTitle = `Negocio entre ${totalSocios} (${pctEach}% c/u)`;
  } else if (hasInv && hasBiz) {
    // Modalidad COMBINADO (v21): Inversionista(s) 50% capital y 50% utilidad; la otra mitad se divide entre Carlos + socios operativos
    const capInvTotal = purchasePrice > 0 ? Math.round(purchasePrice * 0.5) : 0;
    const capEachInv = Math.round(capInvTotal / invRows.length);
    const pctEachInv = Number((50 / invRows.length).toFixed(2));
    invRows.forEach((r) => {
      r.profit_percentage = pctEachInv;
      r.capital_amount = capEachInv;
    });

    const totalNegocio = 1 + bizRows.length;
    const mitadNegocioCap = Math.max(0, purchasePrice - capEachInv * invRows.length);
    const capEachBiz = mitadNegocioCap > 0 ? Math.round(mitadNegocioCap / totalNegocio) : 0;
    const pctEachBiz = Number((50 / totalNegocio).toFixed(2));
    bizRows.forEach((r) => {
      r.profit_percentage = pctEachBiz;
      r.capital_amount = capEachBiz;
    });
    carlosPct = Number((50 - pctEachBiz * bizRows.length).toFixed(2));
    carlosCap = Math.max(0, mitadNegocioCap - capEachBiz * bizRows.length);
    summaryTitle = `Combinado: Inv. 50% + Negocio entre ${totalNegocio} (${pctEachBiz}% c/u)`;
  }

  if (ownCapEl && (!hasInv || hasBiz || ownCapEl.dataset.manualEdited !== '1')) {
    ownCapEl.value = formatNumberWithDots(carlosCap);
  }

  return { purchasePrice, carlosCap, carlosPct, summaryTitle };
}

function renderVehicleFundingRows() {
  const container = document.getElementById('veh-partner-funding-rows');
  if (!container) return;
  const calc = recalcAutoParticipantCapitals();
  const cap = calculateGlobalCapitalBreakdown();
  const allPartners = getPartnerContacts();
  const linkableUsers = (typeof getLinkableUsersList === 'function' ? getLinkableUsersList() : [])
    .filter((u) => !State.user || u.id !== State.user.id);

  if (currentVehicleFundingRows.length === 0) {
    container.innerHTML = `<div style="font-size:12px; color:var(--text-muted);">Sin socios asignados (100% Capital Propio).</div>`;
    updateVehicleValidatorSelectorVisibility();
    return;
  }

  const rowsHtml = currentVehicleFundingRows
    .map((row, idx) => {
      const isBiz = row.role === 'SOCIO_NEGOCIO';
      const eligibleContacts = isBiz
        ? (State.contacts || []).filter((c) => isAllowedOperationalBusinessPartner(c) || (Array.isArray(c.tags) && c.tags.includes('Socio de Negocio')))
        : allPartners.filter((p) => Array.isArray(p.tags) && p.tags.includes('Inversionista'));

      const eligibleUsers = linkableUsers.filter((u) =>
        isBiz ? u.role === 'master' || u.role === 'merchant' : true
      );

      let opts = `<option value="">-- ${isBiz ? 'Elegir socio operativo o usuario' : 'Elegir inversionista o usuario'} --</option>`;
      if (eligibleUsers.length > 0) {
        opts += `<optgroup label="Usuarios Activos (Vinculación Directa)">`;
        opts += eligibleUsers
          .map((u) => {
            const val = `USER:${u.id}`;
            const isSel = row.contact_id === val || (row.linked_user_id && row.linked_user_id === u.id && !row.contact_id);
            return `<option value="${val}" ${isSel ? 'selected' : ''}>${escapeHtml(u.full_name || u.email)} (${escapeHtml(u.role || 'usuario')})</option>`;
          })
          .join('');
        opts += `</optgroup>`;
      }
      if (eligibleContacts.length > 0) {
        opts += `<optgroup label="Contactos en tu Directorio">`;
        opts += eligibleContacts
          .map((p) => {
            const st = cap.socioStats[p.id];
            const disp = !isBiz && st?.isInvestor ? ` (Disp: ${formatCOP(st.capitalDisponible)})` : '';
            return `<option value="${p.id}" ${row.contact_id === p.id ? 'selected' : ''}>${escapeHtml(p.name)}${disp}</option>`;
          })
          .join('');
        opts += `</optgroup>`;
      }

      const autoBadge =
        calc.purchasePrice > 0
          ? `<strong style="color:#34d399;">${row.profit_percentage}%</strong> <span style="color:#cbd5e1;">• Aporte: <strong>${formatCOP(row.capital_amount)}</strong></span>`
          : `<strong style="color:#38bdf8;">${row.profit_percentage}%</strong> <span style="color:var(--text-muted); font-size:11px;">(Aporte automático al ingresar Valor de Compra)</span>`;

      return `
        <div style="display:grid; grid-template-columns: 1.1fr 1.6fr 1.6fr auto; gap:8px; align-items:end; background:rgba(2,6,23,0.45); padding:8px; border-radius:8px; border:1px solid var(--border-color);">
          <div class="form-group" style="margin:0;"><label style="font-size:11px;">Rol</label>
            <select onchange="updateVehicleFundingRow(${idx}, 'role', this.value)">
              <option value="INVERSIONISTA" ${!isBiz ? 'selected' : ''}>Inversionista</option>
              <option value="SOCIO_NEGOCIO" ${isBiz ? 'selected' : ''}>Socio Negocio (Operativo)</option>
            </select>
          </div>
          <div class="form-group" style="margin:0;"><label style="font-size:11px;">Socio</label><select onchange="updateVehicleFundingRow(${idx}, 'contact_id', this.value)">${opts}</select></div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:11px;">Participación Automática</label>
            <div style="padding:8px 10px; border-radius:6px; background:rgba(15,23,42,0.8); border:1px solid rgba(56,189,248,0.28); font-size:12px;">
              ${autoBadge}
            </div>
          </div>
          <button type="button" class="btn btn-danger-ghost btn-sm" onclick="removeVehicleFundingRow(${idx})" title="Quitar socio">✕</button>
        </div>
      `;
    })
    .join('');

  const summaryHtml = `
    <div style="padding:8px 10px; border-radius:8px; background:rgba(16,185,129,0.1); border:1px solid rgba(16,185,129,0.35); font-size:12px; color:#d1fae5; display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
      <span>📊 <strong>${escapeHtml(calc.summaryTitle)}</strong></span>
      <span>Carlos: <strong>${calc.carlosPct}%</strong>${calc.purchasePrice > 0 ? ` (${formatCOP(calc.carlosCap)})` : ''}</span>
    </div>
  `;

  container.innerHTML = rowsHtml + summaryHtml;
  updateVehicleValidatorSelectorVisibility();
}

function addVehicleFundingRow() {
  currentVehicleFundingRows.push({ contact_id: '', role: 'SOCIO_NEGOCIO', capital_amount: 0, profit_percentage: 50 });
  renderVehicleFundingRows();
}

function removeVehicleFundingRow(idx) {
  currentVehicleFundingRows.splice(idx, 1);
  renderVehicleFundingRows();
}

function updateVehicleFundingRow(idx, field, val) {
  if (!currentVehicleFundingRows[idx]) return;
  currentVehicleFundingRows[idx][field] = val;
  if (field === 'role') {
    currentVehicleFundingRows[idx].contact_id = '';
    renderVehicleFundingRows();
    return;
  }
  if (field === 'contact_id') {
    renderVehicleFundingRows();
  }
}

function recalcProportionalFundingPcts() {
  renderVehicleFundingRows();
}

async function quickChangeVehicleStatus(vehId, newStatus) {
  const v = (State.vehicles || []).find((x) => x.id === vehId);
  if (!v) return;
  const cleanStatus = normalizeVehicleStatus(newStatus);
  if (cleanStatus === v.status) return;

  if (typeof canChangeVehicleStatus === 'function' && !canChangeVehicleStatus(v)) {
    showToast('Solo la Cuenta Maestra o el Validador asignado pueden cambiar el estado de este vehículo.', 'warning');
    renderInventory();
    return;
  }

  // Si pasa a VENDIDO, abrir la ficha para registrar comprador, precio final y validar prenda
  if (cleanStatus === 'VENDIDO') {
    openVehicleModal(vehId);
    const sel = document.getElementById('veh-estado');
    if (sel) {
      sel.value = 'VENDIDO';
      onVehicleStatusChangeInModal();
    }
    showToast('Completa precio de venta y comprador para cerrar como VENDIDO.', 'info');
    return;
  }

  const updateFields = { status: cleanStatus };
  if (cleanStatus !== 'EN_COMPRA' && cleanStatus !== 'ANULADO' && !v.purchased_at) {
    updateFields.purchased_at = getTodayISO();
  }

  const { error } = await sb.from('vehicles').update(updateFields).eq('id', vehId);
  if (error) {
    reportSupabaseError(error, `cambiar el estado del vehículo ${v.plate}`);
    renderInventory();
    return;
  }

  await logAudit('CAMBIO_ESTADO_VEHICULO', vehId, `Estado cambiado de ${v.status} a ${cleanStatus}`, {
    plate: v.plate,
    vehicle_code: v.vehicle_code || null,
    from: v.status,
    to: cleanStatus,
    changed_by: State.profile?.full_name || State.user?.email || ''
  });
  await loadAllFromSupabase(true);
  showToast(`Estado de ${v.vehicle_code ? v.vehicle_code + ' • ' : ''}${v.plate} actualizado a ${cleanStatus}`);
}

function openVehicleModal(vehId = null, prefill = null) {
  const form = document.getElementById('form-vehicle');
  if (form) form.reset();
  currentVehicleFundingRows = [];

  populateMoneyLocationsSelect('veh-purchase-location-id', '', true, '-- No mover mis cuentas --');
  populateMoneyLocationsSelect('veh-sale-location-id', '', true, '-- No mover mis cuentas --');

  const codeBadgeEl = document.getElementById('veh-code-badge');
  window.__vehPlateCheckState = { plate: '', status: 'IDLE', lastCode: '', lastVehicleId: '', repurchaseConfirmed: false };
  const repEl = document.getElementById('veh-is-repurchase');
  const prevEl = document.getElementById('veh-previous-vehicle-id');
  if (repEl) repEl.value = '0';
  if (prevEl) prevEl.value = '';
  renderVehiclePlateStatusBanner();

  let initialValidator = 'CARLOS';
  if (vehId) {
    const v = (State.vehicles || []).find((x) => x.id === vehId);
    if (!v) return;
    document.getElementById('modal-vehicle-title').textContent = `Editar Vehículo: ${v.plate}`;
    if (codeBadgeEl) {
      codeBadgeEl.textContent = v.vehicle_code || 'CT-PENDIENTE';
      codeBadgeEl.style.display = 'inline-block';
    }
    if (repEl) repEl.value = v.is_repurchase ? '1' : '0';
    if (prevEl) prevEl.value = v.previous_vehicle_id || '';
    document.getElementById('veh-id').value = v.id;
    document.getElementById('veh-inspection-id').value = v.inspection_id || '';
    document.getElementById('veh-estado').value = v.status || 'EN_COMPRA';
    document.getElementById('veh-placa').value = v.plate || '';
    document.getElementById('veh-brand').value = v.brand || '';
    document.getElementById('veh-model').value = v.model || '';
    document.getElementById('veh-anio').value = v.year || new Date().getFullYear();
    document.getElementById('veh-color').value = v.color || '';
    document.getElementById('veh-kilometraje').value = v.mileage ? formatNumberWithDots(v.mileage) : '0';
    document.getElementById('veh-soat').value = v.soat_date || '';
    document.getElementById('veh-tecno').value = v.tecno_date || '';
    document.getElementById('veh-is-insured').checked = Boolean(v.is_insured);
    document.getElementById('veh-insurance-date').value = v.insurance_date || '';
    document.getElementById('veh-has-lien').checked = Boolean(v.has_lien);
    document.getElementById('veh-lien-entity').value = v.lien_entity || '';
    document.getElementById('veh-precio-compra').value = v.purchase_price ? formatNumberWithDots(v.purchase_price) : '';
    document.getElementById('veh-precio-publicado').value = v.published_price ? formatNumberWithDots(v.published_price) : '';
    document.getElementById('veh-precio-venta').value = v.sale_price ? formatNumberWithDots(v.sale_price) : '';
    document.getElementById('veh-capital-carlos').value = v.own_capital ? formatNumberWithDots(v.own_capital) : '0';
    document.getElementById('veh-fecha-compra').value = v.purchased_at || '';
    document.getElementById('veh-fecha-venta').value = v.sold_at || '';
    document.getElementById('veh-purchase-location-id').value = v.purchase_location_id || '';
    document.getElementById('veh-sale-location-id').value = v.sale_location_id || '';

    populateContactSelect('veh-seller-contact-id', v.seller_contact_id || '', '', '-- Seleccionar vendedor * --');
    populateContactSelect('veh-buyer-contact-id', v.buyer_contact_id || '', '', '-- Seleccionar comprador --');

    currentVehicleFundingRows = (State.vehicle_participants || [])
      .filter((p) => p.vehicle_id === v.id)
      .map((p) => ({
        contact_id: p.contact_id || (p.linked_user_id ? `USER:${p.linked_user_id}` : ''),
        linked_user_id: p.linked_user_id || null,
        role: p.role,
        capital_amount: Number(p.capital_amount) || 0,
        profit_percentage: Number(p.profit_percentage) || 0,
        manualPct: true
      }));

    const vInfo = getVehicleValidatorInfo(v);
    if (vInfo.contactId) initialValidator = `CONTACT:${vInfo.contactId}`;
    else if (vInfo.type === 'NAME') initialValidator = `NAME:${vInfo.label}`;
  } else {
    document.getElementById('modal-vehicle-title').textContent = 'Nuevo Vehículo (Creación Rápida)';
    if (codeBadgeEl) {
      codeBadgeEl.textContent = 'Nuevo CT-XXXXX';
      codeBadgeEl.style.display = 'inline-block';
    }
    document.getElementById('veh-id').value = '';
    document.getElementById('veh-inspection-id').value = prefill?.inspection_id || '';
    document.getElementById('veh-estado').value = 'EN_COMPRA';
    document.getElementById('veh-placa').value = prefill?.plate || '';
    document.getElementById('veh-model').value = prefill?.model || '';
    document.getElementById('veh-kilometraje').value = prefill?.mileage ? formatNumberWithDots(prefill.mileage) : '';
    document.getElementById('veh-anio').value = new Date().getFullYear();
    document.getElementById('veh-capital-carlos').value = '0';
    populateContactSelect('veh-seller-contact-id', prefill?.seller_contact_id || '', '', '-- Seleccionar vendedor * --');
    populateContactSelect('veh-buyer-contact-id', '', '', '-- Seleccionar comprador --');
  }

  const estadoEl = document.getElementById('veh-estado');
  if (estadoEl) {
    const existingVeh = vehId ? (State.vehicles || []).find((x) => x.id === vehId) : null;
    const canEditSt = !vehId || (typeof canChangeVehicleStatus === 'function' ? canChangeVehicleStatus(existingVeh) : isMasterUser());
    estadoEl.disabled = !canEditSt;
    estadoEl.title = canEditSt ? '' : 'Solo la Cuenta Maestra o el Validador asignado pueden cambiar el estado.';
  }

  onVehicleStatusChangeInModal();
  onVehicleLienCheckboxChange();
  onVehicleInsuredCheckboxChange();
  renderVehicleFundingRows();
  updateVehicleValidatorSelectorVisibility(initialValidator);
  document.getElementById('modal-vehicle')?.classList.add('open');
  if (!vehId && prefill?.plate) {
    checkVehiclePlateGlobalStatus(true);
  }
}

async function saveVehicle(event) {
  event.preventDefault();
  if (!sb) {
    alert('Error de conexión: no se pudo conectar con el servidor. Recarga la página e intenta de nuevo.');
    return;
  }

  let activeUser = State.user;
  if (!activeUser?.id) {
    const { data: authData } = await sb.auth.getUser();
    activeUser = authData?.user || null;
    if (activeUser) State.user = activeUser;
  }
  if (!activeUser?.id) {
    alert('Tu sesión ha expirado. Por favor vuelve a iniciar sesión antes de guardar el vehículo.');
    return;
  }

  const id = sanitizeNullableUuid(document.getElementById('veh-id').value);
  const existing = id ? (State.vehicles || []).find((x) => x.id === id) : null;
  const requestedStatus = normalizeVehicleStatus(document.getElementById('veh-estado').value);
  const status =
    existing && typeof canChangeVehicleStatus === 'function' && !canChangeVehicleStatus(existing)
      ? existing.status
      : requestedStatus;
  const plate = normalizePlate(document.getElementById('veh-placa').value || '');
  document.getElementById('veh-placa').value = plate;
  const seller_contact_id = sanitizeNullableUuid(document.getElementById('veh-seller-contact-id').value);
  const buyer_contact_id = sanitizeNullableUuid(document.getElementById('veh-buyer-contact-id').value);

  recalcAutoParticipantCapitals();
  const purchase_price = parseCurrencyInput(document.getElementById('veh-precio-compra').value);
  const own_capital = parseCurrencyInput(document.getElementById('veh-capital-carlos').value);
  const published_price = parseCurrencyInput(document.getElementById('veh-precio-publicado').value);
  const sale_price = parseCurrencyInput(document.getElementById('veh-precio-venta').value);
  const purchase_location_id = sanitizeNullableUuid(document.getElementById('veh-purchase-location-id').value);
  const sale_location_id = sanitizeNullableUuid(document.getElementById('veh-sale-location-id').value);

  if (!plate || plate.length < 3) {
    showToast('Debes ingresar una placa válida (sin espacios ni guiones).', 'warning');
    return;
  }

  // Verificación global en Supabase: bloqueo de placa activa + flujo explícito de Recompra
  if (status !== 'ANULADO') {
    const plateCheck = await checkVehiclePlateGlobalStatus(true);
    if (plateCheck.status === 'ACTIVE') {
      const msg = `El vehículo con placa ${plate} ya está activo en el sistema. Solicita al socio que lo registró que te vincule directamente a ese negocio para evitar duplicados.`;
      showToast(msg, 'error');
      return;
    }
    if (!id && plateCheck.status === 'SOLD_HISTORY' && !plateCheck.repurchaseConfirmed) {
      openRepurchaseConfirmModal();
      showToast('Esta placa tiene historial vendido. Confirma primero si deseas registrarlo como Recompra.', 'warning');
      return;
    }
  }

  if (status !== 'EN_COMPRA' && status !== 'ANULADO' && purchase_price <= 0) {
    showToast('Para pasar a ALISTAMIENTO/PUBLICADO/VENDIDO ingresa el Precio de Compra y origen del capital.', 'warning');
    return;
  }

  // Alerta obligatoria de Prenda / Anotaciones al pasar a VENDIDO
  let hasLienFlag = Boolean(document.getElementById('veh-has-lien').checked);
  let lienEntityVal = hasLienFlag ? (document.getElementById('veh-lien-entity').value.trim() || null) : null;
  let lienClearedOnSale = false;

  if (status === 'VENDIDO' && (hasLienFlag || existing?.has_lien)) {
    const entidadTxt = lienEntityVal || existing?.lien_entity || 'Entidad financiera';
    const confirmedClear = confirm(
      `⚠️ ALERTA DE PRENDA ACTIVA (${entidadTxt})\n\nEste vehículo tiene una prenda / anotación registrada.\n¿Ya se realizó el levantamiento / saneamiento de la prenda para completar la venta y el traspaso?\n\n• Pulsa ACEPTAR para desmarcar la prenda, limpiar la entidad y dejar registro en auditoría.\n• Pulsa CANCELAR si aún no se ha levantado la prenda.`
    );
    if (!confirmedClear) {
      showToast('Venta pausada: levanta o sanea la prenda antes de marcar como VENDIDO.', 'warning');
      return;
    }
    hasLienFlag = false;
    lienEntityVal = null;
    document.getElementById('veh-has-lien').checked = false;
    document.getElementById('veh-lien-entity').value = '';
    lienClearedOnSale = true;
  }

  // Resolver validador de gastos y negocio (guardando approver_user_id real o null)
  const valRaw = document.getElementById('veh-validator-select')?.value || 'CARLOS';
  let approver_user_id = sanitizeNullableUuid(activeUser.id);
  let valMeta = { validator_type: 'CARLOS', validator_contact_id: null, validator_user_id: activeUser.id, validator_label: 'Carlos (Cuenta Maestra)' };
  if (valRaw.startsWith('CONTACT:')) {
    const cid = sanitizeNullableUuid(valRaw.replace('CONTACT:', ''));
    const cObj = getContactById(cid);
    const linkedUid = sanitizeNullableUuid(findLinkedUserIdForContact(cObj));
    approver_user_id = linkedUid;
    valMeta = { validator_type: 'CONTACT', validator_contact_id: cid, validator_user_id: linkedUid, validator_label: cObj ? cObj.name : 'Socio Validador' };
  } else if (valRaw.startsWith('NAME:')) {
    const nm = valRaw.replace('NAME:', '');
    const linkedUid = sanitizeNullableUuid(findLinkedUserIdForContact({ name: nm }));
    approver_user_id = linkedUid;
    valMeta = { validator_type: 'NAME', validator_contact_id: null, validator_user_id: linkedUid, validator_label: nm };
  }

  const matchedCommercialInsp = findInspectionsByPlate(plate, 'cliente_final')[0];
  const existingLinkedInsp = getInspectionById(existing?.inspection_id);
  const existingCommercialId =
    existingLinkedInsp && getInspectionType(existingLinkedInsp) === 'cliente_final' ? existingLinkedInsp.id : null;
  const inspection_id = sanitizeNullableUuid(
    document.getElementById('veh-inspection-id').value || existingCommercialId || matchedCommercialInsp?.id
  );

  const isInsured = Boolean(document.getElementById('veh-is-insured').checked);
  const rawPurchasedAt = sanitizeNullableDate(document.getElementById('veh-fecha-compra').value);
  const rawSoldAt = sanitizeNullableDate(document.getElementById('veh-fecha-venta').value);

  const payload = {
    ...(id ? {} : { owner_id: activeUser.id }),
    plate,
    brand: document.getElementById('veh-brand').value.trim(),
    model: document.getElementById('veh-model').value.trim(),
    year: Number(document.getElementById('veh-anio').value) || new Date().getFullYear(),
    color: document.getElementById('veh-color').value.trim(),
    mileage: parseCurrencyInput(document.getElementById('veh-kilometraje').value),
    status,
    soat_date: sanitizeNullableDate(document.getElementById('veh-soat').value),
    tecno_date: sanitizeNullableDate(document.getElementById('veh-tecno').value),
    is_insured: isInsured,
    insurance_date: isInsured ? sanitizeNullableDate(document.getElementById('veh-insurance-date').value) : null,
    has_lien: hasLienFlag,
    lien_entity: lienEntityVal,
    seller_contact_id,
    buyer_contact_id: status === 'VENDIDO' ? buyer_contact_id : null,
    inspection_id,
    purchase_price,
    published_price,
    sale_price,
    own_capital,
    purchase_location_id,
    sale_location_id: status === 'VENDIDO' ? sale_location_id : null,
    approver_user_id,
    is_repurchase: document.getElementById('veh-is-repurchase')?.value === '1',
    previous_vehicle_id: sanitizeNullableUuid(document.getElementById('veh-previous-vehicle-id')?.value),
    purchased_at: rawPurchasedAt || (status !== 'EN_COMPRA' && status !== 'ANULADO' ? getTodayISO() : null),
    sold_at: status === 'VENDIDO' ? (rawSoldAt || getTodayISO()) : null
  };

  try {
    const res = id
      ? await sb.from('vehicles').update(payload).eq('id', id).select().single()
      : await sb.from('vehicles').insert(payload).select().single();

    if (res.error || !res.data) {
      const errDetail = res.error
        ? `${res.error.message}${res.error.details ? ' — ' + res.error.details : ''}${res.error.hint ? ' (' + res.error.hint + ')' : ''}`
        : 'No se recibió respuesta del servidor.';
      console.error('Error guardando vehículo en vehicles:', res.error, payload);
      showToast('Error guardando vehículo: ' + errDetail, 'error');
      alert(`No se pudo guardar el vehículo ${plate}.\n\nDetalle del error:\n${errDetail}`);
      return;
    }

    const savedVehId = res.data.id;

    // Congelar automáticamente el Peritaje Previo de Compra de esta placa como respaldo histórico
    const prevComprasToFreeze = findInspectionsByPlate(plate, 'previo_compra').filter((i) => !i.is_locked);
    if (prevComprasToFreeze.length > 0 && status !== 'ANULADO') {
      await Promise.all(
        prevComprasToFreeze.map((pi) =>
          sb.from('inspections').update({ is_locked: true }).eq('id', pi.id)
        )
      );
    }

    if (lienClearedOnSale) {
      await logAudit('LEVANTAMIENTO_PRENDA_VENTA', savedVehId, 'Prenda desmarcada al confirmar venta y traspaso', {
        plate,
        previous_lien: existing?.lien_entity || ''
      });
    }

    const delPartRes = await sb.from('vehicle_participants').delete().eq('vehicle_id', savedVehId);
    if (delPartRes.error) {
      console.error('Error limpiando participantes previos:', delPartRes.error);
      showToast('Aviso al actualizar socios: ' + delPartRes.error.message, 'warning');
    }

    const validRows = currentVehicleFundingRows.filter(
      (r) => String(r.contact_id || '').startsWith('USER:') || sanitizeNullableUuid(r.contact_id)
    );
    if (validRows.length > 0) {
      const linkableUsers = typeof getLinkableUsersList === 'function' ? getLinkableUsersList() : [];
      const partPayload = [];

      for (const r of validRows) {
        const rawSel = String(r.contact_id || '');
        let contactIdClean = null;
        let linkedUid = null;

        if (rawSel.startsWith('USER:')) {
          linkedUid = sanitizeNullableUuid(rawSel.replace('USER:', ''));
          const uObj = linkableUsers.find((u) => u.id === linkedUid);
          // Buscar o crear contacto local en el directorio propio para mantener integridad referencial
          const existingLocal = (State.contacts || []).find(
            (c) =>
              (uObj?.email && String(c.email || '').toLowerCase() === String(uObj.email).toLowerCase()) ||
              (uObj?.full_name && normalizeNameKey(c.name) === normalizeNameKey(uObj.full_name))
          );
          if (existingLocal) {
            contactIdClean = existingLocal.id;
          } else if (uObj) {
            const tag = r.role === 'SOCIO_NEGOCIO' ? 'Socio de Negocio' : 'Inversionista';
            const cIns = await sb
              .from('contacts')
              .insert({
                owner_id: activeUser.id,
                name: uObj.full_name || uObj.email || 'Socio Cartech',
                email: uObj.email || null,
                tags: [tag]
              })
              .select()
              .single();
            if (!cIns.error && cIns.data) {
              contactIdClean = cIns.data.id;
              State.contacts.push(cIns.data);
            }
          }
        } else {
          contactIdClean = sanitizeNullableUuid(rawSel);
          const contactObj = getContactById(contactIdClean);
          linkedUid = sanitizeNullableUuid(r.linked_user_id || findLinkedUserIdForContact(contactObj));
        }

        if (contactIdClean || linkedUid) {
          partPayload.push({
            owner_id: activeUser.id,
            vehicle_id: savedVehId,
            contact_id: contactIdClean,
            linked_user_id: linkedUid,
            role: r.role || 'INVERSIONISTA',
            capital_amount: Number(r.capital_amount) || 0,
            profit_percentage: Number(r.profit_percentage) || 0,
            invitation_status: 'ACEPTADA'
          });
        }
      }

      if (partPayload.length > 0) {
        const insPartRes = await sb.from('vehicle_participants').insert(partPayload);
        if (insPartRes.error) {
          const pErr = `${insPartRes.error.message}${insPartRes.error.details ? ' — ' + insPartRes.error.details : ''}`;
          console.error('Error guardando vehicle_participants:', insPartRes.error, partPayload);
          showToast('Vehículo guardado, pero falló guardar socios: ' + pErr, 'error');
          alert(`El vehículo ${plate} se guardó, pero ocurrió un error al guardar los socios participantes:\n\n${pErr}`);
          await loadAllFromSupabase(true);
          renderInventory();
          return;
        }
      }
    }

    if (validRows.some((r) => r.role === 'SOCIO_NEGOCIO')) {
      await logAudit('SET_VALIDADOR', savedVehId, `Validador asignado: ${valMeta.validator_label}`, valMeta);
    }

    if (purchase_location_id && own_capital > 0 && (!existing || existing.purchase_location_id !== purchase_location_id)) {
      await adjustMoneyLocationBalanceDB(purchase_location_id, -own_capital);
    }
    if (status === 'VENDIDO' && sale_location_id && sale_price > 0 && (!existing || existing.status !== 'VENDIDO')) {
      await adjustMoneyLocationBalanceDB(sale_location_id, sale_price);
    }

    // Asegurar que la pestaña activa y el buscador permitan ver el vehículo recién guardado
    const curTab = String(currentInventoryStatusTab || 'TODOS').trim().toUpperCase();
    if (curTab !== 'TODOS' && curTab !== status) {
      currentInventoryStatusTab = 'TODOS';
    }
    const searchInput = document.getElementById('filter-veh-search');
    if (searchInput && searchInput.value.trim() && !plate.toLowerCase().includes(searchInput.value.trim().toLowerCase())) {
      searchInput.value = '';
    }

    await loadAllFromSupabase(true);
    renderInventory();
    closeModal('modal-vehicle');
    const assignedCode = res.data?.vehicle_code ? ` (${res.data.vehicle_code})` : '';
    showToast(`Vehículo ${plate}${assignedCode} guardado correctamente`);
  } catch (err) {
    console.error('Excepción inesperada en saveVehicle:', err);
    showToast('Error inesperado guardando vehículo: ' + (err?.message || err), 'error');
    alert(`Ocurrió un error inesperado al guardar el vehículo ${plate}:\n\n${err?.message || err}`);
  }
}

async function annulOrDeleteVehicle(vehId) {
  const v = (State.vehicles || []).find((x) => x.id === vehId);
  if (!v) return;
  const fin = calculateVehicleFinancials(v);
  const hasFinancialMoves =
    fin.precioCompra > 0 ||
    Number(v.own_capital) > 0 ||
    Number(v.sale_price) > 0 ||
    Boolean(v.purchase_location_id) ||
    Boolean(v.sale_location_id);
  const hasExpenses = (State.vehicle_expenses || []).some((e) => e.vehicle_id === vehId);
  const hasParticipants = (State.vehicle_participants || []).some((p) => p.vehicle_id === vehId);
  const hasInspection = Boolean(v.inspection_id) || (v.plate ? findInspectionsByPlate(v.plate).length > 0 : false);
  const hasTransferSheet = (State.transfer_sheets || []).some((t) => t.vehicle_id === vehId);

  const reasons = [];
  if (hasFinancialMoves) reasons.push('movimientos financieros / capital');
  if (hasExpenses) reasons.push('gastos registrados');
  if (hasParticipants) reasons.push('aportes o capital de socios');
  if (hasInspection) reasons.push('peritaje asociado');
  if (hasTransferSheet) reasons.push('hoja de traspaso');

  const codeLabel = v.vehicle_code ? `${v.vehicle_code} • ` : '';

  if (reasons.length === 0) {
    if (
      !confirm(
        `¿Eliminar el vehículo ${codeLabel}${v.plate}?\n\nNo tiene movimientos financieros, gastos, peritaje ni aportes vinculados.\n(El consecutivo CT- seguirá avanzando sin reutilizar este número).`
      )
    ) {
      return;
    }
    const { error } = await sb.from('vehicles').delete().eq('id', vehId);
    if (error) {
      reportSupabaseError(error, `eliminar el vehículo ${v.plate}`);
      return;
    }
    await loadAllFromSupabase(true);
    showToast(`Vehículo ${codeLabel}${v.plate} eliminado`);
    return;
  }

  if (
    !confirm(
      `El vehículo ${codeLabel}${v.plate} NO puede eliminarse físicamente porque ya tiene: ${reasons.join(', ')}.\n\nSe marcará como "ANULADO / ARCHIVADO" para conservar la integridad contable y liberar la placa.\n\n¿Continuar?`
    )
  ) {
    return;
  }

  let refunded = false;
  if (v.purchase_location_id && Number(v.own_capital) > 0) {
    const loc = getMoneyLocationById(v.purchase_location_id);
    if (confirm(`¿Deseas reintegrar ${formatCOP(v.own_capital)} a la cuenta de origen "${loc ? loc.name : 'Cuenta'}"?`)) {
      const refundOk = await adjustMoneyLocationBalanceDB(v.purchase_location_id, Number(v.own_capital));
      if (!refundOk) return;
      refunded = true;
    }
  }

  const { error: annulErr } = await sb.from('vehicles').update({ status: 'ANULADO' }).eq('id', vehId);
  if (annulErr) {
    reportSupabaseError(annulErr, `anular el vehículo ${v.plate}`);
    return;
  }
  await logAudit(
    'VEHICULO_ANULADO',
    vehId,
    refunded ? 'Anulado / Archivado con reintegro' : 'Anulado / Archivado sin reintegro',
    { plate: v.plate, vehicle_code: v.vehicle_code || null, reasons }
  );
  await loadAllFromSupabase(true);
  showToast(`Vehículo ${codeLabel}${v.plate} marcado como ANULADO / ARCHIVADO (placa liberada)`);
}

// ============================================================================
// GASTOS POR VEHÍCULO CON VALIDACIÓN (PENDIENTE / APROBADO / RECHAZADO)
// ============================================================================
function onVehicleExpenseSourceChange() {
  const val = document.getElementById('vexp-pagado-por')?.value || 'PROPIO';
  const locGroup = document.getElementById('group-vexp-money-location');
  if (locGroup) locGroup.style.display = val === 'PROPIO' ? 'flex' : 'none';
}

function openVehicleExpensesModal(vehId) {
  const v = (State.vehicles || []).find((x) => x.id === vehId);
  if (!v) return;
  document.getElementById('exp-veh-id').value = v.id;
  document.getElementById('modal-veh-exp-title').textContent = `Gastos y Liquidación: ${v.plate} (${v.model})`;
  document.getElementById('vexp-fecha').value = getTodayISO();
  document.getElementById('vexp-concepto').value = '';
  document.getElementById('vexp-valor').value = '';

  populateMoneyLocationsSelect('vexp-money-location', '', true, '-- No descontar de cuenta --');

  const srcSel = document.getElementById('vexp-pagado-por');
  if (srcSel) {
    const partners = getPartnerContacts();
    srcSel.innerHTML =
      `<option value="PROPIO">Dinero propio (Carlos / Caja)</option>` +
      partners.map((p) => `<option value="${p.id}">Base del socio: ${escapeHtml(p.name)}</option>`).join('');
  }

  onVehicleExpenseSourceChange();
  renderVehicleExpensesModalContent(v);
  document.getElementById('modal-veh-expenses')?.classList.add('open');
}

function renderVehicleExpensesModalContent(v) {
  const fin = calculateVehicleFinancials(v);
  const valInfo = getVehicleValidatorInfo(v);

  const valBanner = document.getElementById('veh-exp-validator-banner');
  if (valBanner) {
    const hasBizPartner = fin.participants.some((p) => p.role === 'SOCIO_NEGOCIO');
    valBanner.style.display = hasBizPartner ? 'block' : 'none';
    valBanner.innerHTML = `🛡️ Validador de gastos de este vehículo: <strong>${escapeHtml(valInfo.label)}</strong>. Los gastos subidos por otro participante quedan en <strong>PENDIENTE</strong> hasta ser aprobados.`;
  }

  document.getElementById('veh-exp-summary-kpis').innerHTML = `
    <div class="kpi-card"><div class="kpi-label"><span>Compra</span></div><div class="kpi-value" style="font-size:17px;">${formatCOP(fin.precioCompra)}</div></div>
    <div class="kpi-card kpi-amber"><div class="kpi-label"><span>Gastos Aprobados</span></div><div class="kpi-value" style="font-size:17px;">${formatCOP(fin.totalGastos)}</div><div class="kpi-sub">${fin.pendingExpenses.length} pendiente(s)</div></div>
    <div class="kpi-card kpi-green"><div class="kpi-label"><span>Costo Total</span></div><div class="kpi-value" style="font-size:17px;">${formatCOP(fin.costoTotal)}</div></div>
  `;

  const tbody = document.getElementById('veh-expenses-list-tbody');
  tbody.innerHTML =
    fin.allExpenses.length === 0
      ? `<tr><td colspan="6" style="text-align:center; padding:16px; color:var(--text-muted);">Sin gastos registrados aún.</td></tr>`
      : fin.allExpenses
          .map((e) => {
            const origen =
              e.paid_by_type === 'SOCIO'
                ? `Base Socio: ${getContactById(e.participant_contact_id)?.name || 'Socio'}`
                : getMoneyLocationById(e.money_location_id)?.name || 'Dinero propio (Carlos)';
            const stBadge =
              e.approval_status === 'APROBADO'
                ? `<span class="badge status-vendido">APROBADO</span>`
                : e.approval_status === 'PENDIENTE'
                ? `<span class="badge status-alistamiento">PENDIENTE</span>`
                : `<span class="badge veredicto-reparar">RECHAZADO</span>${e.rejection_reason ? `<div style="font-size:10.5px; color:#fca5a5;">${escapeHtml(e.rejection_reason)}</div>` : ''}`;

            const approvalBtns =
              e.approval_status === 'PENDIENTE'
                ? `
                  <button class="btn btn-success btn-sm" onclick="approveVehicleExpense('${v.id}', '${e.id}')">Aprobar</button>
                  <button class="btn btn-danger-ghost btn-sm" onclick="rejectVehicleExpense('${v.id}', '${e.id}')">Rechazar</button>
                `
                : `<button class="btn btn-danger-ghost btn-sm" onclick="removeVehicleExpense('${v.id}', '${e.id}')">✕</button>`;

            return `
              <tr>
                <td>${escapeHtml(e.expense_date || '-')}</td>
                <td style="font-weight:600;">${escapeHtml(e.concept)}</td>
                <td style="font-size:12px;">${escapeHtml(origen)}</td>
                <td>${stBadge}</td>
                <td style="font-weight:700;">${formatCOP(e.amount)}</td>
                <td><div style="display:flex; gap:4px; flex-wrap:wrap;">${approvalBtns}</div></td>
              </tr>
            `;
          })
          .join('');

  const sociosRows = Object.entries(fin.capitalPorSocioMap)
    .map(([cid, capAmt]) => {
      const c = getContactById(cid);
      const gan = fin.gananciaPorSocioMap[cid] || 0;
      const pct = fin.pctPorSocioMap[cid] || 0;
      return `
        <div class="split-row"><span>Reintegro Capital ${escapeHtml(c?.name || 'Socio')}:</span><strong style="color:#fcd34d;">${formatCOP(capAmt)}</strong></div>
        <div class="split-row"><span>Ganancia por Pagar ${escapeHtml(c?.name || 'Socio')} (${pct}%):</span><strong style="color:#34d399;">${formatCOP(gan)}</strong></div>
      `;
    })
    .join('');

  document.getElementById('veh-exp-final-settlement').innerHTML = `
    <h4 style="color:#60a5fa; font-size:14px; margin-bottom:4px;">Liquidación (${v.status})</h4>
    <div class="split-row"><span>Precio Venta / Publicado:</span><strong>${formatCOP(fin.precioReferenciaVenta)}</strong></div>
    <div class="split-row"><span>(-) Costo Total (Solo gastos aprobados):</span><strong style="color:#f87171;">- ${formatCOP(fin.costoTotal)}</strong></div>
    <div class="split-row"><span><strong>(=) Utilidad Neta:</strong></span><strong style="color:${fin.gananciaNeta >= 0 ? '#10b981' : '#ef4444'};">${formatCOP(fin.gananciaNeta)}</strong></div>
    <div class="split-row"><span>Reembolso Carlos:</span><strong style="color:#93c5fd;">${formatCOP(fin.capitalTotalCarlosEnVehiculo)}</strong></div>
    ${sociosRows}
    <div class="split-row"><span><strong>Ganancia Neta Carlos (${fin.miPorcentaje.toFixed(1)}%):</strong></span><strong style="color:#38bdf8; font-size:15px;">${formatCOP(fin.miGananciaNeta)}</strong></div>
  `;
}

async function addVehicleExpense(event) {
  event.preventDefault();
  if (!sb || !State.user) return;
  const vehId = document.getElementById('exp-veh-id').value;
  const v = (State.vehicles || []).find((x) => x.id === vehId);
  if (!v) return;

  const amount = parseCurrencyInput(document.getElementById('vexp-valor').value);
  const srcVal = document.getElementById('vexp-pagado-por').value;
  const isPropio = srcVal === 'PROPIO';
  const money_location_id = isPropio ? (document.getElementById('vexp-money-location').value || null) : null;
  if (amount <= 0) return;

  const fin = calculateVehicleFinancials(v);
  const hasBizPartner = fin.participants.some((p) => p.role === 'SOCIO_NEGOCIO');
  const valInfo = getVehicleValidatorInfo(v);
  const isMasterOrValidator =
    !hasBizPartner ||
    isMasterUser() ||
    valInfo.type === 'CARLOS' ||
    (valInfo.userId && valInfo.userId === State.user.id);

  const approval_status = isMasterOrValidator ? 'APROBADO' : 'PENDIENTE';

  const { error } = await sb.from('vehicle_expenses').insert({
    owner_id: State.user.id,
    vehicle_id: vehId,
    created_by: State.user.id,
    concept: document.getElementById('vexp-concepto').value.trim(),
    amount,
    paid_by_type: isPropio ? 'PROPIO' : 'SOCIO',
    money_location_id,
    participant_contact_id: isPropio ? null : srcVal,
    approval_status,
    approved_by: approval_status === 'APROBADO' ? State.user.id : null,
    expense_date: document.getElementById('vexp-fecha').value || getTodayISO()
  });

  if (error) {
    showToast('Error agregando gasto: ' + error.message, 'error');
    return;
  }

  // Solo descuenta saldo si entra APROBADO
  if (approval_status === 'APROBADO' && isPropio && money_location_id) {
    await adjustMoneyLocationBalanceDB(money_location_id, -amount);
  }

  await loadAllFromSupabase(true);
  document.getElementById('vexp-concepto').value = '';
  document.getElementById('vexp-valor').value = '';
  const updatedVeh = (State.vehicles || []).find((x) => x.id === vehId);
  if (updatedVeh) renderVehicleExpensesModalContent(updatedVeh);
  showToast(approval_status === 'APROBADO' ? 'Gasto aprobado y registrado' : 'Gasto enviado en estado PENDIENTE de validación', approval_status === 'APROBADO' ? 'success' : 'warning');
}

async function approveVehicleExpense(vehId, expId) {
  const e = (State.vehicle_expenses || []).find((x) => x.id === expId);
  if (!e || e.approval_status !== 'PENDIENTE') return;

  const { error } = await sb
    .from('vehicle_expenses')
    .update({ approval_status: 'APROBADO', approved_by: State.user.id })
    .eq('id', expId);
  if (error) {
    showToast('Error aprobando gasto: ' + error.message, 'error');
    return;
  }

  if (e.paid_by_type === 'PROPIO' && e.money_location_id && Number(e.amount) > 0) {
    await adjustMoneyLocationBalanceDB(e.money_location_id, -Number(e.amount));
  }
  await logAudit('GASTO_APROBADO', vehId, e.concept, { amount: e.amount });
  await loadAllFromSupabase(true);
  const updatedVeh = (State.vehicles || []).find((x) => x.id === vehId);
  if (updatedVeh) renderVehicleExpensesModalContent(updatedVeh);
  showToast('Gasto aprobado y sumado al costo del vehículo');
}

async function rejectVehicleExpense(vehId, expId) {
  const e = (State.vehicle_expenses || []).find((x) => x.id === expId);
  if (!e || e.approval_status !== 'PENDIENTE') return;
  const reason = prompt(`Motivo del rechazo para el gasto "${e.concept}" (${formatCOP(e.amount)}):`);
  if (reason === null) return;

  const { error } = await sb
    .from('vehicle_expenses')
    .update({ approval_status: 'RECHAZADO', rejection_reason: reason.trim() || 'Rechazado por validador', approved_by: State.user.id })
    .eq('id', expId);
  if (error) {
    showToast('Error rechazando gasto: ' + error.message, 'error');
    return;
  }

  await logAudit('GASTO_RECHAZADO', vehId, reason.trim() || 'Rechazado', { concept: e.concept, amount: e.amount });
  await loadAllFromSupabase(true);
  const updatedVeh = (State.vehicles || []).find((x) => x.id === vehId);
  if (updatedVeh) renderVehicleExpensesModalContent(updatedVeh);
  showToast('Gasto rechazado');
}

async function removeVehicleExpense(vehId, expId) {
  const e = (State.vehicle_expenses || []).find((x) => x.id === expId);
  if (!e || !confirm(`¿Eliminar el gasto "${e.concept}"?`)) return;
  const { error } = await sb.from('vehicle_expenses').delete().eq('id', expId);
  if (error) {
    reportSupabaseError(error, `eliminar el gasto "${e.concept}"`);
    return;
  }
  if (e.approval_status === 'APROBADO' && e.paid_by_type === 'PROPIO' && e.money_location_id && Number(e.amount) > 0) {
    await adjustMoneyLocationBalanceDB(e.money_location_id, Number(e.amount));
  }
  await loadAllFromSupabase(true);
  const updatedVeh = (State.vehicles || []).find((x) => x.id === vehId);
  if (updatedVeh) renderVehicleExpensesModalContent(updatedVeh);
  showToast('Gasto eliminado');
}

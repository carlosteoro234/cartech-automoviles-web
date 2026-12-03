// ============================================================================
// MÓDULO DE INVENTARIO (`vehicles`, `vehicle_participants`, `vehicle_expenses`)
// - Vista limpia enfocada 100% en vehículos (sin Costo Total, Capital ni Utilidad)
// - Botón directo "Realizar peritaje" para vehículos sin peritaje (ej. FIY815)
// - Socios de Negocio operativos restringidos a Henry Cuellar y Adriana Ángel
// - Validador de gastos y negocio + flujo PENDIENTE / APROBADO / RECHAZADO
// ============================================================================
let currentInventoryStatusTab = 'TODOS';
let currentVehicleFundingRows = [];

function setInventoryStatusTab(tab) {
  currentInventoryStatusTab = tab || 'DISPONIBLES';
  renderInventory();
}

function openPeritajeForInventoryVehicle(vehId) {
  const v = (State.vehicles || []).find((x) => x.id === vehId);
  if (!v) return;
  openPeritajeModal(null, false, {
    vehicleId: v.id,
    plate: v.plate || '',
    vehicle_model: [v.brand, v.model, v.year].filter(Boolean).join(' '),
    mileage: v.mileage || 0,
    contact_id: v.seller_contact_id || ''
  });
}

function renderInventory() {
  const allVehs = State.vehicles || [];
  const search = (document.getElementById('filter-veh-search')?.value || '').toLowerCase().trim();

  const countEnCompra = allVehs.filter((v) => v.status === 'EN_COMPRA').length;
  const countAlist = allVehs.filter((v) => v.status === 'ALISTAMIENTO').length;
  const countPub = allVehs.filter((v) => v.status === 'PUBLICADO').length;
  const countVend = allVehs.filter((v) => v.status === 'VENDIDO').length;
  const countAnul = allVehs.filter((v) => v.status === 'ANULADO').length;
  const countDisp = countEnCompra + countAlist + countPub;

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
        <button class="status-tab-pill ${currentInventoryStatusTab === t.id ? 'active' : ''}" onclick="setInventoryStatusTab('${t.id}')">
          <span>${t.label}</span>
          <span class="status-tab-count">${t.count}</span>
        </button>
      `
      )
      .join('');
  }

  const filtered = allVehs.filter((v) => {
    const matchTab =
      currentInventoryStatusTab === 'TODOS' || currentInventoryStatusTab === 'DISPONIBLES'
        ? (currentInventoryStatusTab === 'TODOS' ? true : ['EN_COMPRA', 'ALISTAMIENTO', 'PUBLICADO'].includes(v.status))
        : v.status === currentInventoryStatusTab;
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

      const peritajeBtn = v.inspection_id
        ? `<button class="btn btn-outline btn-sm" onclick="openPeritajeQuickPreviewModal('${v.inspection_id}')">Ver Peritaje</button>`
        : v.status !== 'ANULADO'
        ? `<button class="btn btn-success btn-sm" onclick="openPeritajeForInventoryVehicle('${v.id}')">Realizar peritaje</button>`
        : '';

      return `
        <tr class="inv-mobile-row" style="${v.status === 'ANULADO' ? 'opacity:0.55;' : ''}">
          <td data-label="Vehículo">
            <div style="font-weight:800; color:#f8fafc;">${escapeHtml([v.brand, v.model].filter(Boolean).join(' '))} ${v.year ? `(${v.year})` : ''}</div>
            <div style="font-size:12px; color:#38bdf8; font-family:monospace;">${escapeHtml(v.plate)} • ${formatNumberWithDots(v.mileage || 0)} km ${v.color ? '• ' + escapeHtml(v.color) : ''}</div>
            ${prendaBadge}
          </td>
          <td data-label="Estado">
            <span class="badge ${v.status === 'VENDIDO' ? 'status-vendido' : v.status === 'ANULADO' ? 'veredicto-reparar' : v.status === 'PUBLICADO' ? 'status-publicado' : 'status-alistamiento'}">
              ${escapeHtml(v.status)}
            </span>
            <div style="font-size:11px; color:var(--text-muted); margin-top:4px;">${days} día(s)</div>
          </td>
          <td data-label="Documentos">
            <div class="doc-pill ${soat.cls}" style="font-size:11px;">${escapeHtml(soat.text)}</div>
            <div class="doc-pill ${tecno.cls}" style="font-size:11px; margin-top:3px;">${escapeHtml(tecno.text)}</div>
            <div style="margin-top:4px;">${seguroBadge}</div>
          </td>
          <td data-label="Contactos" style="font-size:12px;">
            <div>Vendedor: <strong>${escapeHtml(seller ? seller.name : '-')}</strong></div>
            ${buyer ? `<div style="color:#34d399; margin-top:2px;">Comprador: <strong>${escapeHtml(buyer.name)}</strong></div>` : ''}
          </td>
          <td data-label="Precio" style="font-size:12.5px;">
            <div>${v.status === 'VENDIDO' ? 'Venta:' : 'Publicado:'}</div>
            <strong style="color:#f8fafc; font-size:14px;">${formatCOP(fin.precioReferenciaVenta)}</strong>
          </td>
          <td data-label="Acciones">
            <div class="inv-actions-wrap">
              <button class="btn btn-primary btn-sm" onclick="openVehicleExpensesModal('${v.id}')">
                Gastos ${pendingCount > 0 ? `(${pendingCount} pend.)` : ''}
              </button>
              <button class="btn btn-outline btn-sm" onclick="openTransferSheetModal('${v.id}')">Gastos de Traspaso (Cliente)</button>
              ${peritajeBtn}
              <button class="btn btn-outline btn-sm" onclick="openVehicleModal('${v.id}')">Editar</button>
              ${v.status !== 'ANULADO' ? `<button class="btn btn-danger-ghost btn-sm" onclick="annulOrDeleteVehicle('${v.id}')" title="Anular / Eliminar">✕</button>` : ''}
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

// ============================================================================
// MODAL DE VEHÍCULO + SOCIOS OPERATIVOS (SOLO HENRY CUELLAR Y ADRIANA ÁNGEL) + VALIDADOR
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

  const hasOperationalPartner = currentVehicleFundingRows.some((r) => r.role === 'SOCIO_NEGOCIO' && r.contact_id);
  group.style.display = hasOperationalPartner ? 'flex' : 'none';
  sel.required = hasOperationalPartner;

  const prev = selectedVal || sel.value || 'CARLOS';
  const henry = (State.contacts || []).find((c) => normalizeNameKey(c.name) === 'henry cuellar');
  const adriana = (State.contacts || []).find((c) => normalizeNameKey(c.name) === 'adriana angel');

  let opts = `<option value="CARLOS">Carlos (Cuenta Maestra)</option>`;
  if (henry) opts += `<option value="CONTACT:${henry.id}">Henry Cuellar</option>`;
  else opts += `<option value="NAME:Henry Cuellar">Henry Cuellar</option>`;
  if (adriana) opts += `<option value="CONTACT:${adriana.id}">Adriana Ángel</option>`;
  else opts += `<option value="NAME:Adriana Ángel">Adriana Ángel</option>`;

  sel.innerHTML = opts;
  sel.value = prev;
  if (!sel.value) sel.value = 'CARLOS';
}

function renderVehicleFundingRows() {
  const container = document.getElementById('veh-partner-funding-rows');
  if (!container) return;
  const cap = calculateGlobalCapitalBreakdown();
  const allPartners = getPartnerContacts();
  const operationalPartners = (State.contacts || []).filter((c) => isAllowedOperationalBusinessPartner(c));

  if (currentVehicleFundingRows.length === 0) {
    container.innerHTML = `<div style="font-size:12px; color:var(--text-muted);">Sin socios asignados (100% Capital Propio Carlos).</div>`;
    updateVehicleValidatorSelectorVisibility();
    return;
  }

  container.innerHTML = currentVehicleFundingRows
    .map((row, idx) => {
      const isBiz = row.role === 'SOCIO_NEGOCIO';
      // Restricción estricta: Socios de Negocio operativos SOLO Henry Cuellar y Adriana Ángel
      const eligible = isBiz
        ? operationalPartners
        : allPartners.filter((p) => Array.isArray(p.tags) && p.tags.includes('Inversionista'));

      const opts =
        `<option value="">-- ${isBiz ? 'Solo Henry Cuellar / Adriana Ángel' : 'Seleccionar inversionista'} --</option>` +
        eligible
          .map((p) => {
            const st = cap.socioStats[p.id];
            const disp = !isBiz && st?.isInvestor ? ` (Disp: ${formatCOP(st.capitalDisponible)})` : '';
            return `<option value="${p.id}" ${row.contact_id === p.id ? 'selected' : ''}>${escapeHtml(p.name)}${disp}</option>`;
          })
          .join('');

      return `
        <div style="display:grid; grid-template-columns: 1fr 1.8fr 1fr 0.7fr auto; gap:8px; align-items:end; background:rgba(2,6,23,0.45); padding:8px; border-radius:8px; border:1px solid var(--border-color);">
          <div class="form-group" style="margin:0;"><label style="font-size:11px;">Rol</label>
            <select onchange="updateVehicleFundingRow(${idx}, 'role', this.value)">
              <option value="INVERSIONISTA" ${!isBiz ? 'selected' : ''}>Inversionista</option>
              <option value="SOCIO_NEGOCIO" ${isBiz ? 'selected' : ''}>Socio Negocio (Operativo)</option>
            </select>
          </div>
          <div class="form-group" style="margin:0;"><label style="font-size:11px;">Socio</label><select onchange="updateVehicleFundingRow(${idx}, 'contact_id', this.value)">${opts}</select></div>
          <div class="form-group" style="margin:0;"><label style="font-size:11px;">Capital ($)</label><input type="text" inputmode="numeric" value="${row.capital_amount ? formatNumberWithDots(row.capital_amount) : ''}" oninput="formatCurrencyInput(this); updateVehicleFundingRow(${idx}, 'capital_amount', parseCurrencyInput(this.value))" /></div>
          <div class="form-group" style="margin:0;"><label style="font-size:11px;">% Util.</label><input type="number" min="0" max="100" step="0.5" value="${row.profit_percentage ?? 50}" oninput="updateVehicleFundingRow(${idx}, 'profit_percentage', Number(this.value) || 0)" /></div>
          <button type="button" class="btn btn-danger-ghost btn-sm" onclick="removeVehicleFundingRow(${idx})">✕</button>
        </div>
      `;
    })
    .join('');

  updateVehicleValidatorSelectorVisibility();
}

function recalcAutoParticipantCapitals() {
  const purchasePrice = parseCurrencyInput(document.getElementById('veh-precio-compra')?.value);
  if (purchasePrice <= 0 || currentVehicleFundingRows.length === 0) return;

  let sumSociosCap = 0;
  currentVehicleFundingRows.forEach((r) => {
    if (!r.manualCap) {
      const pct = Math.max(0, Number(r.profit_percentage) || 0);
      r.capital_amount = Math.round(purchasePrice * (pct / 100));
    }
    sumSociosCap += Number(r.capital_amount) || 0;
  });

  const ownCapEl = document.getElementById('veh-capital-carlos');
  if (ownCapEl && !ownCapEl.dataset.manualEdited) {
    const remaining = Math.max(0, purchasePrice - sumSociosCap);
    ownCapEl.value = formatNumberWithDots(remaining);
  }
}

function addVehicleFundingRow() {
  const count = currentVehicleFundingRows.length + 1;
  const defaultPct = count === 1 ? 50 : Number((50 / count).toFixed(1));
  currentVehicleFundingRows.push({ contact_id: '', role: 'INVERSIONISTA', capital_amount: 0, profit_percentage: defaultPct, manualPct: false, manualCap: false });
  recalcAutoParticipantCapitals();
  renderVehicleFundingRows();
}

function removeVehicleFundingRow(idx) {
  currentVehicleFundingRows.splice(idx, 1);
  recalcAutoParticipantCapitals();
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
    updateVehicleValidatorSelectorVisibility();
  }
  if (field === 'profit_percentage') {
    currentVehicleFundingRows[idx].manualPct = true;
    currentVehicleFundingRows[idx].manualCap = false;
    recalcAutoParticipantCapitals();
    renderVehicleFundingRows();
    return;
  }
  if (field === 'capital_amount') {
    currentVehicleFundingRows[idx].manualCap = true;
    recalcProportionalFundingPcts();
    const pctInputs = document.querySelectorAll('#veh-partner-funding-rows input[type="number"]');
    currentVehicleFundingRows.forEach((r, i) => {
      if (pctInputs[i]) pctInputs[i].value = r.profit_percentage;
    });
  }
}

function recalcProportionalFundingPcts() {
  const ownCap = parseCurrencyInput(document.getElementById('veh-capital-carlos')?.value);
  if (ownCap !== 0 || currentVehicleFundingRows.length === 0) return;
  if (currentVehicleFundingRows.some((r) => r.manualPct)) return;
  const totalSocios = currentVehicleFundingRows.reduce((a, r) => a + (Number(r.capital_amount) || 0), 0);
  currentVehicleFundingRows.forEach((r) => {
    r.profit_percentage =
      totalSocios > 0
        ? Number((((Number(r.capital_amount) || 0) / totalSocios) * 50).toFixed(2))
        : Number((50 / currentVehicleFundingRows.length).toFixed(2));
  });
}

function openVehicleModal(vehId = null, prefill = null) {
  const form = document.getElementById('form-vehicle');
  if (form) form.reset();
  currentVehicleFundingRows = [];

  populateMoneyLocationsSelect('veh-purchase-location-id', '', true, '-- No mover mis cuentas --');
  populateMoneyLocationsSelect('veh-sale-location-id', '', true, '-- No mover mis cuentas --');

  let initialValidator = 'CARLOS';
  if (vehId) {
    const v = (State.vehicles || []).find((x) => x.id === vehId);
    if (!v) return;
    document.getElementById('modal-vehicle-title').textContent = `Editar Vehículo: ${v.plate}`;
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
        contact_id: p.contact_id,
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

  onVehicleStatusChangeInModal();
  onVehicleLienCheckboxChange();
  onVehicleInsuredCheckboxChange();
  renderVehicleFundingRows();
  updateVehicleValidatorSelectorVisibility(initialValidator);
  document.getElementById('modal-vehicle')?.classList.add('open');
}

async function saveVehicle(event) {
  event.preventDefault();
  if (!sb || !State.user) return;

  const id = document.getElementById('veh-id').value;
  const existing = id ? (State.vehicles || []).find((x) => x.id === id) : null;
  const status = document.getElementById('veh-estado').value;
  const plate = document.getElementById('veh-placa').value.toUpperCase().trim();
  const seller_contact_id = document.getElementById('veh-seller-contact-id').value || null;
  const buyer_contact_id = document.getElementById('veh-buyer-contact-id').value || null;

  const purchase_price = parseCurrencyInput(document.getElementById('veh-precio-compra').value);
  const own_capital = parseCurrencyInput(document.getElementById('veh-capital-carlos').value);
  const published_price = parseCurrencyInput(document.getElementById('veh-precio-publicado').value);
  const sale_price = parseCurrencyInput(document.getElementById('veh-precio-venta').value);
  const purchase_location_id = document.getElementById('veh-purchase-location-id').value || null;
  const sale_location_id = document.getElementById('veh-sale-location-id').value || null;

  if (status !== 'EN_COMPRA' && status !== 'ANULADO' && purchase_price <= 0) {
    showToast('Para pasar a ALISTAMIENTO/PUBLICADO/VENDIDO ingresa el Precio de Compra y origen del capital.', 'warning');
    return;
  }

  // Validar que socios de negocio operativos sean solo Henry Cuellar o Adriana Ángel
  const invalidBiz = currentVehicleFundingRows.find((r) => {
    if (r.role !== 'SOCIO_NEGOCIO' || !r.contact_id) return false;
    return !isAllowedOperationalBusinessPartner(getContactById(r.contact_id));
  });
  if (invalidBiz) {
    showToast('Solo Henry Cuellar y Adriana Ángel están habilitados como Socios de Negocio operativos.', 'warning');
    return;
  }

  // Alerta obligatoria de Prenda / Anotaciones al pasar a VENDIDO
  let hasLienFlag = Boolean(document.getElementById('veh-has-lien').checked);
  let lienEntityVal = hasLienFlag ? document.getElementById('veh-lien-entity').value.trim() : null;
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

  // Resolver validador de gastos y negocio (guardando approver_user_id real cuando exista perfil vinculado)
  const valRaw = document.getElementById('veh-validator-select')?.value || 'CARLOS';
  let approver_user_id = State.user.id;
  let valMeta = { validator_type: 'CARLOS', validator_contact_id: null, validator_user_id: State.user.id, validator_label: 'Carlos (Cuenta Maestra)' };
  if (valRaw.startsWith('CONTACT:')) {
    const cid = valRaw.replace('CONTACT:', '');
    const cObj = getContactById(cid);
    const linkedUid = findLinkedUserIdForContact(cObj);
    approver_user_id = linkedUid || null;
    valMeta = { validator_type: 'CONTACT', validator_contact_id: cid, validator_user_id: linkedUid, validator_label: cObj ? cObj.name : 'Socio Validador' };
  } else if (valRaw.startsWith('NAME:')) {
    const nm = valRaw.replace('NAME:', '');
    const linkedUid = findLinkedUserIdForContact({ name: nm });
    approver_user_id = linkedUid || null;
    valMeta = { validator_type: 'NAME', validator_contact_id: null, validator_user_id: linkedUid, validator_label: nm };
  }

  const matchedInsp = findInspectionsByPlate(plate)[0];
  const inspection_id = document.getElementById('veh-inspection-id').value || existing?.inspection_id || matchedInsp?.id || null;

  const payload = {
    owner_id: State.user.id,
    plate,
    brand: document.getElementById('veh-brand').value.trim(),
    model: document.getElementById('veh-model').value.trim(),
    year: Number(document.getElementById('veh-anio').value) || new Date().getFullYear(),
    color: document.getElementById('veh-color').value.trim(),
    mileage: parseCurrencyInput(document.getElementById('veh-kilometraje').value),
    status,
    soat_date: document.getElementById('veh-soat').value || null,
    tecno_date: document.getElementById('veh-tecno').value || null,
    is_insured: Boolean(document.getElementById('veh-is-insured').checked),
    insurance_date: document.getElementById('veh-is-insured').checked ? (document.getElementById('veh-insurance-date').value || null) : null,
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
    purchased_at: document.getElementById('veh-fecha-compra').value || (status !== 'EN_COMPRA' ? getTodayISO() : null),
    sold_at: status === 'VENDIDO' ? (document.getElementById('veh-fecha-venta').value || getTodayISO()) : null
  };

  const res = id
    ? await sb.from('vehicles').update(payload).eq('id', id).select().single()
    : await sb.from('vehicles').insert(payload).select().single();

  if (res.error || !res.data) {
    showToast('Error guardando vehículo: ' + (res.error?.message || ''), 'error');
    return;
  }

  const savedVehId = res.data.id;

  if (lienClearedOnSale) {
    await logAudit('LEVANTAMIENTO_PRENDA_VENTA', savedVehId, 'Prenda desmarcada al confirmar venta y traspaso', {
      plate,
      previous_lien: existing?.lien_entity || ''
    });
  }

  await sb.from('vehicle_participants').delete().eq('vehicle_id', savedVehId);
  const validRows = currentVehicleFundingRows.filter((r) => r.contact_id);
  if (validRows.length > 0) {
    await sb.from('vehicle_participants').insert(
      validRows.map((r) => {
        const contactObj = getContactById(r.contact_id);
        const linkedUid = findLinkedUserIdForContact(contactObj);
        return {
          owner_id: State.user.id,
          vehicle_id: savedVehId,
          contact_id: r.contact_id,
          linked_user_id: linkedUid || null,
          role: r.role || 'INVERSIONISTA',
          capital_amount: Number(r.capital_amount) || 0,
          profit_percentage: Number(r.profit_percentage) || 0,
          invitation_status: 'ACEPTADA'
        };
      })
    );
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

  await loadAllFromSupabase(true);
  closeModal('modal-vehicle');
  showToast(`Vehículo ${plate} guardado en Supabase`);
}

async function annulOrDeleteVehicle(vehId) {
  const v = (State.vehicles || []).find((x) => x.id === vehId);
  if (!v) return;
  const fin = calculateVehicleFinancials(v);
  const movedMoney = fin.precioCompra > 0 || fin.totalGastos > 0 || v.purchase_location_id;

  if (!movedMoney) {
    if (!confirm(`¿Eliminar el vehículo ${v.plate} (sin movimientos de dinero)?`)) return;
    await sb.from('vehicles').delete().eq('id', vehId);
    await loadAllFromSupabase(true);
    showToast('Vehículo eliminado');
    return;
  }

  if (!confirm(`El vehículo ${v.plate} ya tiene movimientos de dinero.\nSe marcará como ANULADO (sin borrar historial).\n\n¿Continuar?`)) return;

  let refunded = false;
  if (v.purchase_location_id && Number(v.own_capital) > 0) {
    const loc = getMoneyLocationById(v.purchase_location_id);
    if (confirm(`¿Deseas reintegrar ${formatCOP(v.own_capital)} a la cuenta de origen "${loc ? loc.name : 'Cuenta'}"?`)) {
      await adjustMoneyLocationBalanceDB(v.purchase_location_id, Number(v.own_capital));
      refunded = true;
    }
  }

  await sb.from('vehicles').update({ status: 'ANULADO' }).eq('id', vehId);
  await logAudit('VEHICULO_ANULADO', vehId, refunded ? 'Anulado con reintegro' : 'Anulado sin reintegro', { plate: v.plate });
  await loadAllFromSupabase(true);
  showToast(`Vehículo ${v.plate} marcado como ANULADO`);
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
    State.profile?.role === 'master' ||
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
  await sb.from('vehicle_expenses').delete().eq('id', expId);
  if (e.approval_status === 'APROBADO' && e.paid_by_type === 'PROPIO' && e.money_location_id && Number(e.amount) > 0) {
    await adjustMoneyLocationBalanceDB(e.money_location_id, Number(e.amount));
  }
  await loadAllFromSupabase(true);
  const updatedVeh = (State.vehicles || []).find((x) => x.id === vehId);
  if (updatedVeh) renderVehicleExpensesModalContent(updatedVeh);
}

// ============================================================================
// MÓDULO DE INVENTARIO (`vehicles`, `vehicle_participants`, `vehicle_expenses`)
// - Creación rápida en EN_COMPRA (solo Placa, Modelo, KM, SOAT, Tecno, Vendedor)
// - Origen de capital obligatorio solo al pasar a ALISTAMIENTO
// - Checklist SOAT/Tecno/Asegurado + Alerta visual destacada de PRENDA
// - Selector opcional de cuenta al VENDER
// - Anulación (ANULADO) con pregunta de reintegro en lugar de borrar carros con dinero
// ============================================================================
let currentInventoryStatusTab = 'DISPONIBLES';
let currentVehicleFundingRows = [];

function setInventoryStatusTab(tab) {
  currentInventoryStatusTab = tab || 'DISPONIBLES';
  renderInventory();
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

  const kpisEl = document.getElementById('inventario-kpis');
  if (kpisEl) {
    kpisEl.innerHTML = `
      <div class="kpi-card"><div class="kpi-label"><span>Disponibles</span></div><div class="kpi-value">${countDisp} carros</div><div class="kpi-sub">En Compra, Alistamiento y Publicados</div></div>
      <div class="kpi-card kpi-purple"><div class="kpi-label"><span>Publicados</span></div><div class="kpi-value" style="color:#38bdf8;">${countPub}</div><div class="kpi-sub">Listos para venta</div></div>
      <div class="kpi-card kpi-amber"><div class="kpi-label"><span>En Compra / Alistamiento</span></div><div class="kpi-value" style="color:#fcd34d;">${countEnCompra + countAlist}</div><div class="kpi-sub">Compra: ${countEnCompra} • Alist.: ${countAlist}</div></div>
      <div class="kpi-card kpi-green"><div class="kpi-label"><span>Vendidos</span></div><div class="kpi-value" style="color:#34d399;">${countVend}</div><div class="kpi-sub">Anulados: ${countAnul}</div></div>
    `;
  }

  const tabsEl = document.getElementById('inventory-status-tabs');
  if (tabsEl) {
    const tabs = [
      { id: 'DISPONIBLES', label: 'Disponibles', count: countDisp },
      { id: 'EN_COMPRA', label: 'En Compra', count: countEnCompra },
      { id: 'ALISTAMIENTO', label: 'Alistamiento', count: countAlist },
      { id: 'PUBLICADO', label: 'Publicados', count: countPub },
      { id: 'VENDIDO', label: 'Vendidos', count: countVend },
      { id: 'ANULADO', label: 'Anulados', count: countAnul }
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
      currentInventoryStatusTab === 'DISPONIBLES'
        ? ['EN_COMPRA', 'ALISTAMIENTO', 'PUBLICADO'].includes(v.status)
        : v.status === currentInventoryStatusTab;
    const seller = getContactById(v.seller_contact_id);
    const buyer = getContactById(v.buyer_contact_id);
    const blob = [v.plate, v.brand, v.model, v.year, seller?.name, buyer?.name].join(' ').toLowerCase();
    return matchTab && (!search || blob.includes(search));
  });

  const tbody = document.getElementById('inventory-tbody');
  if (!tbody) return;

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:26px; color:var(--text-muted);">No hay vehículos en este estado.</td></tr>`;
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

      const prendaBadge = v.has_lien
        ? `<div style="margin-top:5px; padding:4px 8px; border-radius:6px; background:rgba(239,68,68,0.18); border:1px solid rgba(239,68,68,0.55); color:#fca5a5; font-size:11px; font-weight:800;">⚠️ PRENDA: ${escapeHtml(v.lien_entity || 'Entidad sin especificar')}</div>`
        : '';

      const seguroBadge = v.is_insured
        ? `<span class="badge status-vendido" style="font-size:10px;">Asegurado ${v.insurance_date ? '(' + v.insurance_date + ')' : ''}</span>`
        : `<span class="badge condicion-usado" style="font-size:10px;">Sin seguro</span>`;

      return `
        <tr style="${v.status === 'ANULADO' ? 'opacity:0.55;' : ''}">
          <td>
            <div style="font-weight:800; color:#f8fafc;">${escapeHtml([v.brand, v.model].filter(Boolean).join(' '))} ${v.year ? `(${v.year})` : ''}</div>
            <div style="font-size:12px; color:#38bdf8; font-family:monospace;">${escapeHtml(v.plate)} • ${formatNumberWithDots(v.mileage || 0)} km ${v.color ? '• ' + escapeHtml(v.color) : ''}</div>
            ${prendaBadge}
          </td>
          <td>
            <span class="badge ${v.status === 'VENDIDO' ? 'status-vendido' : v.status === 'ANULADO' ? 'veredicto-reparar' : v.status === 'PUBLICADO' ? 'status-publicado' : 'status-alistamiento'}">
              ${escapeHtml(v.status)}
            </span>
            <div style="font-size:11px; color:var(--text-muted); margin-top:4px;">${days} día(s)</div>
          </td>
          <td>
            <div class="doc-pill ${soat.cls}" style="font-size:11px;">${escapeHtml(soat.text)}</div>
            <div class="doc-pill ${tecno.cls}" style="font-size:11px; margin-top:3px;">${escapeHtml(tecno.text)}</div>
            <div style="margin-top:4px;">${seguroBadge}</div>
          </td>
          <td style="font-size:12px;">
            <div>Vendió: <strong>${escapeHtml(seller ? seller.name : '-')}</strong></div>
            ${buyer ? `<div style="color:#34d399; margin-top:2px;">Compró: <strong>${escapeHtml(buyer.name)}</strong></div>` : ''}
          </td>
          <td style="font-size:12px;">
            <div>Compra: <strong>${formatCOP(fin.precioCompra)}</strong></div>
            <div>Gastos: <strong style="color:#fcd34d;">${formatCOP(fin.totalGastos)}</strong></div>
            <div style="border-top:1px solid var(--border-color); margin-top:3px; padding-top:3px;">Total: <strong>${formatCOP(fin.costoTotal)}</strong></div>
          </td>
          <td style="font-size:12px;">
            <div>${v.status === 'VENDIDO' ? 'Venta:' : 'Publicado:'} <strong>${formatCOP(fin.precioReferenciaVenta)}</strong></div>
            <div style="font-weight:800; color:${fin.gananciaNeta >= 0 ? '#34d399' : '#f87171'}; margin-top:2px;">
              Utilidad: ${formatCOP(fin.gananciaNeta)}
            </div>
          </td>
          <td>
            <div style="display:flex; flex-direction:column; gap:5px;">
              <button class="btn btn-primary btn-sm" onclick="openVehicleExpensesModal('${v.id}')">Gastos / Liquidación</button>
              <div style="display:flex; gap:5px;">
                <button class="btn btn-outline btn-sm" style="flex:1;" onclick="openVehicleModal('${v.id}')">Editar</button>
                ${v.inspection_id ? `<button class="btn btn-outline btn-sm" onclick="openPeritajeModal('${v.inspection_id}', true)" title="Ver Peritaje (Solo lectura)">Peritaje</button>` : ''}
                ${v.status !== 'ANULADO' ? `<button class="btn btn-danger-ghost btn-sm" onclick="annulOrDeleteVehicle('${v.id}')" title="Anular / Eliminar">✕</button>` : ''}
              </div>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

// ============================================================================
// MODAL DE VEHÍCULO (CREACIÓN RÁPIDA EN EN_COMPRA + FINANCIACIÓN EN ALISTAMIENTO)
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

function renderVehicleFundingRows() {
  const container = document.getElementById('veh-partner-funding-rows');
  if (!container) return;
  const cap = calculateGlobalCapitalBreakdown();
  const partners = getPartnerContacts();

  if (currentVehicleFundingRows.length === 0) {
    container.innerHTML = `<div style="font-size:12px; color:var(--text-muted);">Sin socios asignados (100% Capital Propio Carlos).</div>`;
    return;
  }

  container.innerHTML = currentVehicleFundingRows
    .map((row, idx) => {
      const opts = `<option value="">-- Seleccionar socio --</option>` +
        partners
          .map((p) => {
            const st = cap.socioStats[p.id];
            const disp = st?.isInvestor ? ` (Disp: ${formatCOP(st.capitalDisponible)})` : ' (Negocio)';
            return `<option value="${p.id}" ${row.contact_id === p.id ? 'selected' : ''}>${escapeHtml(p.name)}${disp}</option>`;
          })
          .join('');
      return `
        <div style="display:grid; grid-template-columns: 1.8fr 1fr 1fr 0.7fr auto; gap:8px; align-items:end; background:rgba(2,6,23,0.45); padding:8px; border-radius:8px; border:1px solid var(--border-color);">
          <div class="form-group" style="margin:0;"><label style="font-size:11px;">Socio</label><select onchange="updateVehicleFundingRow(${idx}, 'contact_id', this.value)">${opts}</select></div>
          <div class="form-group" style="margin:0;"><label style="font-size:11px;">Rol</label>
            <select onchange="updateVehicleFundingRow(${idx}, 'role', this.value)">
              <option value="INVERSIONISTA" ${row.role === 'INVERSIONISTA' ? 'selected' : ''}>Inversionista</option>
              <option value="SOCIO_NEGOCIO" ${row.role === 'SOCIO_NEGOCIO' ? 'selected' : ''}>Socio Negocio</option>
            </select>
          </div>
          <div class="form-group" style="margin:0;"><label style="font-size:11px;">Capital ($)</label><input type="text" inputmode="numeric" value="${row.capital_amount ? formatNumberWithDots(row.capital_amount) : ''}" oninput="formatCurrencyInput(this); updateVehicleFundingRow(${idx}, 'capital_amount', parseCurrencyInput(this.value))" /></div>
          <div class="form-group" style="margin:0;"><label style="font-size:11px;">% Util.</label><input type="number" min="0" max="100" step="0.5" value="${row.profit_percentage ?? 50}" oninput="updateVehicleFundingRow(${idx}, 'profit_percentage', Number(this.value) || 0)" /></div>
          <button type="button" class="btn btn-danger-ghost btn-sm" onclick="removeVehicleFundingRow(${idx})">✕</button>
        </div>
      `;
    })
    .join('');
}

function addVehicleFundingRow() {
  currentVehicleFundingRows.push({ contact_id: '', role: 'INVERSIONISTA', capital_amount: 0, profit_percentage: 50, manualPct: false });
  recalcProportionalFundingPcts();
  renderVehicleFundingRows();
}

function removeVehicleFundingRow(idx) {
  currentVehicleFundingRows.splice(idx, 1);
  recalcProportionalFundingPcts();
  renderVehicleFundingRows();
}

function updateVehicleFundingRow(idx, field, val) {
  if (!currentVehicleFundingRows[idx]) return;
  currentVehicleFundingRows[idx][field] = val;
  if (field === 'profit_percentage') currentVehicleFundingRows[idx].manualPct = true;
  if (field === 'capital_amount') {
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

  // Regla: al pasar a ALISTAMIENTO o superior, exigir origen de capital (precio compra > 0)
  if (status !== 'EN_COMPRA' && status !== 'ANULADO' && purchase_price <= 0) {
    showToast('Para pasar a ALISTAMIENTO/PUBLICADO/VENDIDO ingresa el Precio de Compra y origen del capital.', 'warning');
    return;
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
    has_lien: Boolean(document.getElementById('veh-has-lien').checked),
    lien_entity: document.getElementById('veh-has-lien').checked ? document.getElementById('veh-lien-entity').value.trim() : null,
    seller_contact_id,
    buyer_contact_id: status === 'VENDIDO' ? buyer_contact_id : null,
    inspection_id,
    purchase_price,
    published_price,
    sale_price,
    own_capital,
    purchase_location_id,
    sale_location_id: status === 'VENDIDO' ? sale_location_id : null,
    purchased_at: document.getElementById('veh-fecha-compra').value || (status !== 'EN_COMPRA' ? getTodayISO() : null),
    sold_at: status === 'VENDIDO' ? (document.getElementById('veh-fecha-venta').value || getTodayISO()) : null
  };

  let res;
  if (id) {
    res = await sb.from('vehicles').update(payload).eq('id', id).select().single();
  } else {
    res = await sb.from('vehicles').insert(payload).select().single();
  }

  if (res.error || !res.data) {
    showToast('Error guardando vehículo: ' + (res.error?.message || ''), 'error');
    return;
  }

  const savedVehId = res.data.id;

  // Sincronizar participantes (socios) en vehicle_participants
  await sb.from('vehicle_participants').delete().eq('vehicle_id', savedVehId);
  const validRows = currentVehicleFundingRows.filter((r) => r.contact_id);
  if (validRows.length > 0) {
    await sb.from('vehicle_participants').insert(
      validRows.map((r) => ({
        owner_id: State.user.id,
        vehicle_id: savedVehId,
        contact_id: r.contact_id,
        role: r.role || 'INVERSIONISTA',
        capital_amount: Number(r.capital_amount) || 0,
        profit_percentage: Number(r.profit_percentage) || 0,
        invitation_status: 'ACEPTADA'
      }))
    );
  }

  // Movimiento automático en cuenta al comprar (solo si antes no tenía purchase_location_id)
  if (purchase_location_id && own_capital > 0 && (!existing || existing.purchase_location_id !== purchase_location_id)) {
    await adjustMoneyLocationBalanceDB(purchase_location_id, -own_capital);
  }

  // Movimiento OPCIONAL en cuenta al marcar como VENDIDO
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
  await logAudit('VEHICULO_ANULADO', vehId, refunded ? 'Anulado con reintegro de capital' : 'Anulado sin reintegro', { plate: v.plate });
  await loadAllFromSupabase(true);
  showToast(`Vehículo ${v.plate} marcado como ANULADO`);
}

// ============================================================================
// GASTOS POR VEHÍCULO (`vehicle_expenses`) Y LIQUIDACIÓN / VENTA RÁPIDA
// ============================================================================
function onVehicleExpenseSourceChange() {
  const val = document.getElementById('vexp-pagado-por')?.value || 'PROPIO';
  const isPropio = val === 'PROPIO';
  const locGroup = document.getElementById('group-vexp-money-location');
  if (locGroup) locGroup.style.display = isPropio ? 'flex' : 'none';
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
  document.getElementById('veh-exp-summary-kpis').innerHTML = `
    <div class="kpi-card"><div class="kpi-label"><span>Compra</span></div><div class="kpi-value" style="font-size:17px;">${formatCOP(fin.precioCompra)}</div></div>
    <div class="kpi-card kpi-amber"><div class="kpi-label"><span>Total Gastos</span></div><div class="kpi-value" style="font-size:17px;">${formatCOP(fin.totalGastos)}</div></div>
    <div class="kpi-card kpi-green"><div class="kpi-label"><span>Costo Total</span></div><div class="kpi-value" style="font-size:17px;">${formatCOP(fin.costoTotal)}</div></div>
  `;

  const tbody = document.getElementById('veh-expenses-list-tbody');
  tbody.innerHTML =
    fin.expenses.length === 0
      ? `<tr><td colspan="5" style="text-align:center; padding:16px; color:var(--text-muted);">Sin gastos registrados aún.</td></tr>`
      : fin.expenses
          .map((e) => {
            const origen =
              e.paid_by_type === 'SOCIO'
                ? `Base Socio: ${getContactById(e.participant_contact_id)?.name || 'Socio'}`
                : getMoneyLocationById(e.money_location_id)?.name || 'Dinero propio (Carlos)';
            return `
              <tr>
                <td>${escapeHtml(e.expense_date || '-')}</td>
                <td style="font-weight:600;">${escapeHtml(e.concept)}</td>
                <td style="font-size:12px;">${escapeHtml(origen)}</td>
                <td style="font-weight:700;">${formatCOP(e.amount)}</td>
                <td><button class="btn btn-danger-ghost btn-sm" onclick="removeVehicleExpense('${v.id}', '${e.id}')">✕</button></td>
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
        <div class="split-row"><span>Reintegro Capital ${escapeHtml(c?.name || 'Socio')} (vuelve a Disponible):</span><strong style="color:#fcd34d;">${formatCOP(capAmt)}</strong></div>
        <div class="split-row"><span>Ganancia por Pagar ${escapeHtml(c?.name || 'Socio')} (${pct}%):</span><strong style="color:#34d399;">${formatCOP(gan)}</strong></div>
      `;
    })
    .join('');

  document.getElementById('veh-exp-final-settlement').innerHTML = `
    <h4 style="color:#60a5fa; font-size:14px; margin-bottom:4px;">Liquidación (${v.status})</h4>
    <div class="split-row"><span>Precio Venta / Publicado:</span><strong>${formatCOP(fin.precioReferenciaVenta)}</strong></div>
    <div class="split-row"><span>(-) Costo Total:</span><strong style="color:#f87171;">- ${formatCOP(fin.costoTotal)}</strong></div>
    <div class="split-row"><span><strong>(=) Utilidad Neta:</strong></span><strong style="color:${fin.gananciaNeta >= 0 ? '#10b981' : '#ef4444'};">${formatCOP(fin.gananciaNeta)}</strong></div>
    <div class="split-row"><span>Reembolso Carlos (Compra + Gastos propios):</span><strong style="color:#93c5fd;">${formatCOP(fin.capitalTotalCarlosEnVehiculo)}</strong></div>
    ${sociosRows}
    <div class="split-row"><span><strong>Ganancia Neta Carlos (${fin.miPorcentaje.toFixed(1)}%):</strong></span><strong style="color:#38bdf8; font-size:15px;">${formatCOP(fin.miGananciaNeta)}</strong></div>
  `;
}

async function addVehicleExpense(event) {
  event.preventDefault();
  if (!sb || !State.user) return;
  const vehId = document.getElementById('exp-veh-id').value;
  const amount = parseCurrencyInput(document.getElementById('vexp-valor').value);
  const srcVal = document.getElementById('vexp-pagado-por').value;
  const isPropio = srcVal === 'PROPIO';
  const money_location_id = isPropio ? (document.getElementById('vexp-money-location').value || null) : null;
  if (amount <= 0) return;

  const { error } = await sb.from('vehicle_expenses').insert({
    owner_id: State.user.id,
    vehicle_id: vehId,
    created_by: State.user.id,
    concept: document.getElementById('vexp-concepto').value.trim(),
    amount,
    paid_by_type: isPropio ? 'PROPIO' : 'SOCIO',
    money_location_id,
    participant_contact_id: isPropio ? null : srcVal,
    approval_status: 'APROBADO',
    expense_date: document.getElementById('vexp-fecha').value || getTodayISO()
  });

  if (error) {
    showToast('Error agregando gasto: ' + error.message, 'error');
    return;
  }

  if (isPropio && money_location_id) {
    await adjustMoneyLocationBalanceDB(money_location_id, -amount);
  }

  await loadAllFromSupabase(true);
  document.getElementById('vexp-concepto').value = '';
  document.getElementById('vexp-valor').value = '';
  const updatedVeh = (State.vehicles || []).find((x) => x.id === vehId);
  if (updatedVeh) renderVehicleExpensesModalContent(updatedVeh);
  showToast('Gasto registrado');
}

async function removeVehicleExpense(vehId, expId) {
  const e = (State.vehicle_expenses || []).find((x) => x.id === expId);
  if (!e || !confirm(`¿Eliminar el gasto "${e.concept}"?`)) return;
  await sb.from('vehicle_expenses').delete().eq('id', expId);
  if (e.paid_by_type === 'PROPIO' && e.money_location_id && Number(e.amount) > 0) {
    await adjustMoneyLocationBalanceDB(e.money_location_id, Number(e.amount));
  }
  await loadAllFromSupabase(true);
  const updatedVeh = (State.vehicles || []).find((x) => x.id === vehId);
  if (updatedVeh) renderVehicleExpensesModalContent(updatedVeh);
}

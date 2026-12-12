// ============================================================================
// MÓDULO CRM DE PROSPECTOS (`prospects` — COMPRA Y VENTA CONECTADO A CONTACTS E INSPECTIONS)
// ============================================================================
let currentProspectCategory = 'COMPRA';
let currentProspectStatusTab = 'TODOS';

function setProspectCategory(cat) {
  currentProspectCategory = cat === 'VENTA' ? 'VENTA' : 'COMPRA';
  renderProspectsSheet();
}

function setProspectStatusTab(st) {
  currentProspectStatusTab = st || 'TODOS';
  renderProspectsSheet();
}

function renderProspectsSheet() {
  const list = State.prospects || [];
  const search = (document.getElementById('filter-prosp-search')?.value || '').toLowerCase().trim();

  const countCompra = list.filter((p) => p.type === 'COMPRA').length;
  const countVenta = list.filter((p) => p.type === 'VENTA').length;

  const switcher = document.getElementById('prospect-type-switcher');
  if (switcher) {
    switcher.innerHTML = `
      <button class="prospect-type-btn ${currentProspectCategory === 'COMPRA' ? 'active' : ''}" onclick="setProspectCategory('COMPRA')">
        Prospectos de Compra (${formatNumberWithDots(countCompra)})
      </button>
      <button class="prospect-type-btn ${currentProspectCategory === 'VENTA' ? 'active' : ''}" onclick="setProspectCategory('VENTA')">
        Prospectos de Venta (${formatNumberWithDots(countVenta)})
      </button>
    `;
  }

  const byCat = list.filter((p) => p.type === currentProspectCategory);
  const filtered = byCat.filter((p) => {
    const matchStatus = currentProspectStatusTab === 'TODOS' || p.status === currentProspectStatusTab;
    const c = getContactById(p.contact_id);
    const blob = [p.plate, p.vehicle_info, p.notes, c?.name, c?.phone].join(' ').toLowerCase();
    return matchStatus && (!search || blob.includes(search));
  });

  const tabsEl = document.getElementById('prospects-status-tabs');
  if (tabsEl) {
    const statuses = ['TODOS', 'SEGUIMIENTO', 'NEGOCIACION', 'CERRADO', 'DESCARTADO'];
    tabsEl.innerHTML = statuses
      .map((s) => {
        const cnt = s === 'TODOS' ? byCat.length : byCat.filter((x) => x.status === s).length;
        return `
          <button class="status-tab-pill ${currentProspectStatusTab === s ? 'active' : ''}" onclick="setProspectStatusTab('${s}')">
            <span>${s}</span>
            <span class="status-tab-count">${formatNumberWithDots(cnt)}</span>
          </button>
        `;
      })
      .join('');
  }

  const tbody = document.getElementById('prospectos-tbody');
  if (!tbody) return;

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align:center; padding: 26px; color: var(--text-muted);">
          No hay prospectos de ${currentProspectCategory} en este filtro.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map((p) => {
      const c = getContactById(p.contact_id);
      const rawLinkedInsp = getInspectionById(p.inspection_id);
      const insp =
        (rawLinkedInsp && getInspectionType(rawLinkedInsp) === 'previo_compra' ? rawLinkedInsp : null) ||
        (p.plate ? findInspectionsByPlate(p.plate, 'previo_compra')[0] : null);
      const isInspFrozen = insp ? isInspectionFrozen(insp) : false;
      const cleanPhone = String(c?.phone || '').replace(/[^0-9]/g, '');
      const waPhone = cleanPhone.length === 10 ? `57${cleanPhone}` : cleanPhone;
      const waUrl = waPhone
        ? `https://wa.me/${waPhone}?text=${encodeURIComponent(`Hola ${c?.name || ''}, te saluda Carlos de Cartech Automóviles sobre el vehículo ${p.vehicle_info || p.plate || ''}.`)}`
        : '';

      const inspBox =
        p.type === 'COMPRA'
          ? `
            <div style="margin-top:6px; padding:6px 8px; border-radius:8px; background:rgba(15,23,42,0.7); border:1px solid ${insp ? 'rgba(16,185,129,0.35)' : 'var(--border-color)'};">
              <div style="font-size:11.5px; font-weight:700; color:${insp ? '#34d399' : '#94a3b8'};">
                ${insp ? `Peritaje Previo (${insp.total_score || 0}%)${isInspFrozen ? ' 🔒 Congelado' : ''}` : 'Sin peritaje previo'}
              </div>
              <div style="font-size:11.5px; color:#fcd34d; font-weight:700;">
                Daños est.: ${formatCOP(insp?.estimated_repairs || 0)}
              </div>
            </div>
          `
          : '';

      return `
        <tr>
          <td>
            <div style="font-weight:700; color:#f8fafc;">${escapeHtml(c ? c.name : 'Sin contacto')}</div>
            <div style="font-size:12px; font-family:monospace; color:var(--text-muted);">${escapeHtml(c?.phone || '-')}</div>
            ${waUrl ? `<a href="${waUrl}" target="_blank" style="font-size:11.5px; color:#34d399; font-weight:700; text-decoration:none;">WhatsApp →</a>` : ''}
          </td>
          <td>
            <div style="font-weight:700; color:#f8fafc;">${escapeHtml(p.vehicle_info || 'Vehículo')}</div>
            ${p.plate ? `<div style="font-size:12px; color:#38bdf8; font-family:monospace;">Placa: ${escapeHtml(p.plate)}</div>` : ''}
            ${inspBox}
          </td>
          <td>
            <select onchange="quickUpdateProspectStatus('${p.id}', this.value)" style="width:auto; padding:5px 8px;">
              <option value="SEGUIMIENTO" ${p.status === 'SEGUIMIENTO' ? 'selected' : ''}>SEGUIMIENTO</option>
              <option value="NEGOCIACION" ${p.status === 'NEGOCIACION' ? 'selected' : ''}>NEGOCIACION</option>
              <option value="CERRADO" ${p.status === 'CERRADO' ? 'selected' : ''}>CERRADO</option>
              <option value="DESCARTADO" ${p.status === 'DESCARTADO' ? 'selected' : ''}>DESCARTADO</option>
            </select>
          </td>
          <td style="max-width:240px; font-size:12.5px; color:#cbd5e1;">${escapeHtml(p.notes || '-')}</td>
          <td style="font-size:12px; color:var(--text-muted);">${escapeHtml(String(p.created_at || '').slice(0, 10))}</td>
          <td>
            <div style="display:flex; flex-direction:column; gap:5px;">
              ${p.type === 'COMPRA'
                ? `
                  <div style="display:flex; gap:5px; flex-wrap:wrap;">
                    <button class="btn btn-primary btn-sm" onclick="openPeritajeFromProspect('${p.id}')">${insp ? (isInspFrozen ? 'Ver Peritaje Previo' : 'Editar Peritaje Previo') : 'Crear Peritaje Previo'}</button>
                    ${insp ? `<button class="btn btn-success btn-sm" onclick="printPeritajePDF('${insp.id}')">PDF</button>` : ''}
                  </div>
                  <button class="btn btn-outline btn-sm" onclick="convertProspectToVehicle('${p.id}')">Pasar a Inventario →</button>
                `
                : ''
              }
              <div style="display:flex; gap:5px;">
                <button class="btn btn-outline btn-sm" style="flex:1;" onclick="openProspectModal('${p.id}')">Editar</button>
                <button class="btn btn-danger-ghost btn-sm" onclick="deleteProspect('${p.id}')">✕</button>
              </div>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

function openPeritajeFromProspect(prospectId) {
  const p = (State.prospects || []).find((x) => x.id === prospectId);
  if (!p) return;
  const linked = getInspectionById(p.inspection_id);
  const existingInsp =
    (linked && getInspectionType(linked) === 'previo_compra' ? linked : null) ||
    (p.plate ? findInspectionsByPlate(p.plate, 'previo_compra')[0] : null);
  if (existingInsp) {
    openPeritajeModal(existingInsp.id, isInspectionFrozen(existingInsp), {
      prospectId: p.id,
      tipo_peritaje: 'previo_compra',
      lockType: true
    });
  } else {
    openPeritajeModal(null, false, {
      prospectId: p.id,
      plate: p.plate || '',
      vehicle_model: p.vehicle_info || '',
      contact_id: p.contact_id || '',
      tipo_peritaje: 'previo_compra',
      lockType: true
    });
  }
}

function checkProspectPlateHistory() {
  const plate = document.getElementById('prosp-plate')?.value || '';
  const alertEl = document.getElementById('prosp-plate-alert');
  if (!alertEl) return;
  const matches = findInspectionsByPlate(plate, 'previo_compra');
  if (matches.length === 0) {
    alertEl.style.display = 'none';
    return;
  }
  const latest = matches[0];
  alertEl.style.display = 'flex';
  alertEl.innerHTML = `
    <span>⚠️ Esta placa ya tiene peritaje previo de compra (${latest.total_score || 0}% • Daños ${formatCOP(latest.estimated_repairs || 0)}). Se vinculará automáticamente.</span>
    <button type="button" class="btn btn-outline btn-sm" onclick="openPeritajeModal('${latest.id}', ${isInspectionFrozen(latest)})">Ver peritaje</button>
  `;
}

function openProspectModal(prospectId = null, defaultType = null) {
  const form = document.getElementById('form-prospect');
  if (form) form.reset();

  if (prospectId) {
    const p = (State.prospects || []).find((x) => x.id === prospectId);
    if (!p) return;
    document.getElementById('modal-prospect-title').textContent = 'Editar Prospecto';
    document.getElementById('prosp-id').value = p.id;
    document.getElementById('prosp-tipo').value = p.type || 'COMPRA';
    document.getElementById('prosp-estado').value = p.status || 'SEGUIMIENTO';
    document.getElementById('prosp-plate').value = p.plate || '';
    document.getElementById('prosp-vehicle-info').value = p.vehicle_info || '';
    document.getElementById('prosp-notes').value = p.notes || '';
    populateContactSelect('prosp-contact-id', p.contact_id || '', '', '-- Seleccionar contacto --');
  } else {
    document.getElementById('modal-prospect-title').textContent = 'Nuevo Prospecto';
    document.getElementById('prosp-id').value = '';
    document.getElementById('prosp-tipo').value = defaultType || currentProspectCategory || 'COMPRA';
    document.getElementById('prosp-estado').value = 'SEGUIMIENTO';
    populateContactSelect('prosp-contact-id', '', '', '-- Seleccionar contacto --');
  }

  checkProspectPlateHistory();
  document.getElementById('modal-prospect')?.classList.add('open');
}

async function saveProspect(event) {
  event.preventDefault();
  if (!sb || !State.user) return;

  const id = document.getElementById('prosp-id').value;
  const type = document.getElementById('prosp-tipo').value;
  const plate = document.getElementById('prosp-plate').value.toUpperCase().trim();
  const matchedInsp = plate ? findInspectionsByPlate(plate, 'previo_compra')[0] : null;
  const existing = id ? (State.prospects || []).find((x) => x.id === id) : null;

  const payload = {
    owner_id: State.user.id,
    type,
    contact_id: document.getElementById('prosp-contact-id').value || null,
    plate: plate || null,
    vehicle_info: document.getElementById('prosp-vehicle-info').value.trim(),
    inspection_id: existing?.inspection_id || matchedInsp?.id || null,
    status: document.getElementById('prosp-estado').value,
    notes: document.getElementById('prosp-notes').value.trim()
  };

  let res;
  if (id) {
    res = await sb.from('prospects').update(payload).eq('id', id).select().single();
  } else {
    res = await sb.from('prospects').insert(payload).select().single();
  }

  if (res.error) {
    showToast('Error guardando prospecto: ' + res.error.message, 'error');
    return;
  }

  currentProspectCategory = type;
  await loadAllFromSupabase(true);
  closeModal('modal-prospect');
  showToast('Prospecto guardado en Supabase');
}

async function quickUpdateProspectStatus(prospectId, newStatus) {
  if (!sb) return;
  const { error } = await sb.from('prospects').update({ status: newStatus }).eq('id', prospectId);
  if (error) {
    showToast('Error actualizando estado: ' + error.message, 'error');
    return;
  }
  await loadAllFromSupabase(true);
}

async function deleteProspect(prospectId) {
  if (!confirm('¿Eliminar este prospecto? (Si tenía un peritaje asociado, el peritaje se conserva intacto en el historial por placa).')) return;
  const { error } = await sb.from('prospects').delete().eq('id', prospectId);
  if (error) {
    showToast('Error eliminando prospecto: ' + error.message, 'error');
    return;
  }
  await loadAllFromSupabase(true);
  showToast('Prospecto eliminado (peritaje intacto)');
}

function convertProspectToVehicle(prospectId) {
  const p = (State.prospects || []).find((x) => x.id === prospectId);
  if (!p) return;
  const linked = getInspectionById(p.inspection_id);
  const insp =
    (linked && getInspectionType(linked) === 'previo_compra' ? linked : null) ||
    (p.plate ? findInspectionsByPlate(p.plate, 'previo_compra')[0] : null);
  openModule('inventario');
  openVehicleModal(null, {
    plate: p.plate || '',
    model: p.vehicle_info || '',
    mileage: insp?.mileage || 0,
    seller_contact_id: p.contact_id || '',
    // En Inventario no vinculamos el previo_compra como peritaje comercial; al guardar se congela el previo_compra
    inspection_id: ''
  });
}

// ============================================================================
// MÓDULO DE PERITAJES INDEPENDIENTES (`inspections` — AMARRADOS A LA PLACA)
// - Estados mecánicos reales en Motor y Caja
// - Observación de texto directa por pieza (NO costos en cada pieza)
// - Bloque separado de Costos Estimados de Reparación / Observaciones Económicas
// - Disponible tanto para Prospectos de Compra como para Vehículos en Inventario sin peritaje
// ============================================================================
const PERITAJE_ZONES = [
  {
    id: 'zonaChasis',
    title: 'Estructura y Chasis',
    weight: 0.28,
    mechanical: false,
    items: [
      { key: 'puntasChasis', label: 'Puntas de chasis' },
      { key: 'parales', label: 'Parales y techo' },
      { key: 'pisoBaul', label: 'Piso de baúl / panal' },
      { key: 'frontal', label: 'Frente / soporte radiador' }
    ]
  },
  {
    id: 'zonaMecanica',
    title: 'Motor, Caja y Prueba de Ruta',
    weight: 0.27,
    conditionalRuta: true,
    mechanical: true,
    items: [
      { key: 'motor', label: 'Motor (encendido, compresión, ruidos)' },
      { key: 'caja', label: 'Caja / transmisión / embrague' },
      { key: 'fugas', label: 'Sellos y fluidos (aceite / refrigerante)' },
      { key: 'suspension', label: 'Suspensión, dirección y frenos' }
    ]
  },
  {
    id: 'zonaLatoneria',
    title: 'Latonería y Pintura',
    weight: 0.2,
    mechanical: false,
    items: [
      { key: 'bomperDel', label: 'Bómper y capó delantero' },
      { key: 'costadoIzq', label: 'Costado izquierdo / puertas' },
      { key: 'costadoDer', label: 'Costado derecho / puertas' },
      { key: 'trasera', label: 'Compuerta / bómper trasero' }
    ]
  },
  {
    id: 'zonaInterior',
    title: 'Interior, Eléctrico y Documentos',
    weight: 0.15,
    mechanical: false,
    items: [
      { key: 'tapiceria', label: 'Cojinería / tapicería / techo' },
      { key: 'aire', label: 'Aire acondicionado y tablero' },
      { key: 'vidrios', label: 'Vidrios, luces y espejos' },
      { key: 'documentos', label: 'Improntas, SOAT y papeles' }
    ]
  }
];

const PERITAJE_LEGAL_DISCLAIMER =
  'Nota: La presente inspección refleja únicamente el estado del vehículo a la fecha de su realización; no se contemplan ni garantizan fallas futuras.';

function getLlantasClassification(pct) {
  const n = Number(pct) || 0;
  if (n < 20) return { label: 'Deficiente', color: '#ef4444' };
  if (n <= 40) return { label: 'Regular', color: '#f59e0b' };
  if (n <= 70) return { label: 'Bueno', color: '#38bdf8' };
  return { label: 'Excelente', color: '#10b981' };
}

function getScoreBarColor(pct) {
  const n = Number(pct) || 0;
  if (n >= 90) return '#10b981';
  if (n >= 60) return '#f59e0b';
  return '#ef4444';
}

function calculateInspectionScores(inspData = {}) {
  const detalles = inspData.detalles || {};
  const costosEconomicos = inspData.costosEconomicos || {};
  const pruebaRuta = inspData.pruebaRuta === 'NO' ? 'NO' : 'SI';

  const statusValMap = {
    OPTIMO: 100,
    BUENO: 85,
    REGULAR: 60,
    FUGA_LEVE: 55,
    REPARAR: 20,
    NO_APLICA: null
  };

  let weightedSum = 0;
  let totalWeight = 0;
  const zonePcts = {};

  PERITAJE_ZONES.forEach((z) => {
    if (z.conditionalRuta && pruebaRuta === 'NO') {
      zonePcts[z.id] = null;
      return;
    }
    const vals = z.items
      .map((it) => statusValMap[detalles[it.key] || 'OPTIMO'])
      .filter((v) => v !== null && v !== undefined);
    if (vals.length === 0) {
      zonePcts[z.id] = null;
      return;
    }
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    zonePcts[z.id] = Math.round(avg);
    weightedSum += avg * z.weight;
    totalWeight += z.weight;
  });

  const llantasKeys = ['llantaDI', 'llantaDD', 'llantaTI', 'llantaTD'];
  const llantasAvg = Math.round(
    llantasKeys.reduce((acc, k) => acc + (Number(detalles[k] ?? 70) || 0), 0) / 4
  );
  weightedSum += llantasAvg * 0.1;
  totalWeight += 0.1;

  const generalPct = totalWeight > 0 ? Math.round(weightedSum / totalWeight) : 0;
  const escalaLabel = generalPct >= 90 ? 'Óptimo' : generalPct >= 60 ? 'Aceptable' : 'Deficiente';

  // Costos estimados desde el bloque económico separado
  const totalManualCost =
    (Number(costosEconomicos.mecanica) || 0) +
    (Number(costosEconomicos.latoneria) || 0) +
    (Number(costosEconomicos.llantas) || 0) +
    (Number(costosEconomicos.otros) || 0);

  return {
    generalPct,
    escalaLabel,
    zonePcts,
    llantasPct: llantasAvg,
    llantasInfo: getLlantasClassification(llantasAvg),
    totalManualCost,
    pruebaRuta
  };
}

let currentPeritajeViewTab = 'TODOS';

function setPeritajeViewTab(tab) {
  currentPeritajeViewTab = tab || 'TODOS';
  document.getElementById('tab-per-activos')?.classList.toggle('active', currentPeritajeViewTab === 'TODOS');
  document.getElementById('tab-per-historial')?.classList.toggle('active', currentPeritajeViewTab === 'INVENTARIO');
  renderPeritajeSheet();
}

function renderPeritajeSheet() {
  const search = (document.getElementById('filter-peritaje-search')?.value || '').toLowerCase().trim();
  const list = State.inspections || [];

  const invInspIds = new Set((State.vehicles || []).map((v) => v.inspection_id).filter(Boolean));
  const countAllEl = document.getElementById('count-per-activos');
  const countInvEl = document.getElementById('count-per-historial');
  if (countAllEl) countAllEl.textContent = formatNumberWithDots(list.length);
  if (countInvEl) countInvEl.textContent = formatNumberWithDots(list.filter((i) => invInspIds.has(i.id)).length);

  const filtered = list.filter((insp) => {
    if (currentPeritajeViewTab === 'INVENTARIO' && !invInspIds.has(insp.id)) return false;
    if (!search) return true;
    return (
      (insp.plate || '').toLowerCase().includes(search) ||
      (insp.vehicle_model || '').toLowerCase().includes(search)
    );
  });

  const tbody = document.getElementById('peritaje-prospects-tbody');
  if (!tbody) return;

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center; padding: 26px; color: var(--text-muted);">
          No hay peritajes registrados en este filtro. Haz clic en <strong>"+ Nuevo Peritaje"</strong> para peritar un Prospecto o un carro en Inventario.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map((insp) => {
      const isInInventory = invInspIds.has(insp.id);
      const fecha = insp.inspection_data?.fecha || (insp.created_at ? String(insp.created_at).slice(0, 10) : '-');
      const score = Number(insp.total_score) || 0;
      return `
        <tr>
          <td>
            <span style="font-weight:800; font-family:monospace; font-size:14px; color:#38bdf8; background:rgba(56,189,248,0.12); padding:4px 8px; border-radius:6px; border:1px solid rgba(56,189,248,0.3);">
              ${escapeHtml(insp.plate || 'S/P')}
            </span>
          </td>
          <td>
            <div style="font-weight:700; color:#f8fafc;">${escapeHtml(insp.vehicle_model || 'Vehículo')}</div>
            <div style="font-size:11.5px; color:var(--text-muted);">${formatNumberWithDots(insp.mileage || 0)} km • Daños est.: <strong style="color:#fcd34d;">${formatCOP(insp.estimated_repairs || 0)}</strong></div>
          </td>
          <td style="font-size:13px; color:var(--text-muted);">${escapeHtml(fecha)}</td>
          <td>
            <div style="font-weight:800; color:${getScoreBarColor(score)};">${score}%</div>
            ${isInInventory
              ? `<span class="badge status-alistamiento">Solo lectura (Inventario)</span>`
              : `<span class="badge status-vendido">${escapeHtml(insp.status || 'REALIZADO')}</span>`
            }
          </td>
          <td>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              ${isInInventory
                ? `<button class="btn btn-outline btn-sm" onclick="openPeritajeModal('${insp.id}', true)">Ver</button>`
                : `<button class="btn btn-primary btn-sm" onclick="openPeritajeModal('${insp.id}', false)">Editar</button>`
              }
              <button class="btn btn-success btn-sm" onclick="printPeritajePDF('${insp.id}')">PDF</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

function buildPeritajeZonesDOM(detalles = {}, observacionesPiezas = {}, readOnly = false) {
  const dis = readOnly ? 'disabled' : '';
  let html = PERITAJE_ZONES.map((z) => {
    const rows = z.items
      .map((it) => {
        const val = detalles[it.key] || 'OPTIMO';
        const obs = observacionesPiezas[it.key] || '';

        const optionsHtml = z.mechanical
          ? `
              <option value="OPTIMO" ${val === 'OPTIMO' ? 'selected' : ''}>Óptimo / Bueno</option>
              <option value="REGULAR" ${val === 'REGULAR' ? 'selected' : ''}>Regular / Con detalle</option>
              <option value="FUGA_LEVE" ${val === 'FUGA_LEVE' ? 'selected' : ''}>Fuga leve</option>
              <option value="REPARAR" ${val === 'REPARAR' ? 'selected' : ''}>Requiere reparación</option>
              <option value="NO_APLICA" ${val === 'NO_APLICA' ? 'selected' : ''}>No aplica</option>
            `
          : `
              <option value="OPTIMO" ${val === 'OPTIMO' ? 'selected' : ''}>Óptimo</option>
              <option value="BUENO" ${val === 'BUENO' ? 'selected' : ''}>Bueno</option>
              <option value="REGULAR" ${val === 'REGULAR' ? 'selected' : ''}>Regular</option>
              <option value="REPARAR" ${val === 'REPARAR' ? 'selected' : ''}>Requiere reparación</option>
              <option value="NO_APLICA" ${val === 'NO_APLICA' ? 'selected' : ''}>No aplica</option>
            `;

        return `
          <div style="display:grid; grid-template-columns: 1.3fr 1fr 1.4fr; gap:8px; align-items:center; padding:6px 0; border-bottom:1px solid rgba(148,163,184,0.1);">
            <span style="font-size:12.5px; color:#e2e8f0;">${escapeHtml(it.label)}</span>
            <select class="per-item-status" data-key="${it.key}" onchange="onPeritajeItemChange()" ${dis}>
              ${optionsHtml}
            </select>
            <input type="text" class="per-item-obs" data-key="${it.key}" value="${escapeHtml(obs)}" placeholder="Observación de esta pieza..." ${dis} />
          </div>
        `;
      })
      .join('');
    return `
      <div class="peritaje-box" id="zone-card-${z.id}" style="display:flex; flex-direction:column; gap:6px; background:rgba(15,23,42,0.55); padding:12px; border-radius:10px; border:1px solid var(--border-color);">
        <h5>${escapeHtml(z.title)}</h5>
        ${rows}
      </div>
    `;
  }).join('');

  const llantas = [
    { key: 'llantaDI', label: 'Delantera Izq.' },
    { key: 'llantaDD', label: 'Delantera Der.' },
    { key: 'llantaTI', label: 'Trasera Izq.' },
    { key: 'llantaTD', label: 'Trasera Der.' }
  ];
  const llRows = llantas
    .map((l) => {
      const val = Number(detalles[l.key] ?? 70);
      const opts = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
        .map((n) => `<option value="${n}" ${val === n ? 'selected' : ''}>${n}%</option>`)
        .join('');
      return `
        <div class="form-group" style="margin:0;">
          <label style="font-size:11.5px;">${l.label}</label>
          <select class="per-item-status" data-key="${l.key}" onchange="onPeritajeItemChange()" ${dis}>${opts}</select>
        </div>
      `;
    })
    .join('');

  html += `
    <div class="peritaje-box" style="background:rgba(15,23,42,0.55); padding:12px; border-radius:10px; border:1px solid var(--border-color);">
      <h5>Vida Útil de Llantas (Incrementos de 10%)</h5>
      <div class="form-grid" style="margin-top:6px;">${llRows}</div>
      <div style="font-size:11px; color:var(--text-muted); margin-top:6px;">
        Escala: &lt;20% Deficiente (Rojo) • 20-40% Regular (Naranja) • 50-70% Bueno (Azul) • 80-100% Excelente (Verde)
      </div>
    </div>
  `;
  return html;
}

function setPruebaRutaToggle(val) {
  const normalized = val === 'NO' ? 'NO' : 'SI';
  const hiddenEl = document.getElementById('per-prueba-ruta');
  if (hiddenEl) hiddenEl.value = normalized;
  document.getElementById('btn-ruta-si')?.classList.toggle('active-si', normalized === 'SI');
  document.getElementById('btn-ruta-no')?.classList.toggle('active-no', normalized === 'NO');

  const mecCard = document.getElementById('zone-card-zonaMecanica');
  if (mecCard) mecCard.style.display = normalized === 'SI' ? 'flex' : 'none';
  onPeritajeItemChange();
}

function getInspectionFormDataFromDOM() {
  const detalles = {};
  document.querySelectorAll('#peritaje-detailed-sections-container .per-item-status').forEach((el) => {
    detalles[el.dataset.key] = el.value;
  });
  const observacionesPiezas = {};
  document.querySelectorAll('#peritaje-detailed-sections-container .per-item-obs').forEach((el) => {
    const txt = (el.value || '').trim();
    if (txt) observacionesPiezas[el.dataset.key] = txt;
  });

  const costosEconomicos = {
    mecanica: parseCurrencyInput(document.getElementById('per-cost-mecanica')?.value),
    latoneria: parseCurrencyInput(document.getElementById('per-cost-latoneria')?.value),
    llantas: parseCurrencyInput(document.getElementById('per-cost-llantas')?.value),
    otros: parseCurrencyInput(document.getElementById('per-cost-otros')?.value),
    notas: (document.getElementById('per-cost-notes')?.value || '').trim()
  };

  return {
    pruebaRuta: document.getElementById('per-prueba-ruta')?.value || 'SI',
    tipoTapiceria: document.getElementById('per-tipo-tapiceria')?.value || 'Tela',
    fecha: document.getElementById('per-fecha')?.value || getTodayISO(),
    veredicto: document.getElementById('per-veredicto')?.value || 'Bueno',
    observaciones: document.getElementById('per-observaciones')?.value.trim() || '',
    detalles,
    observacionesPiezas,
    costosEconomicos
  };
}

function onPeritajeItemChange() {
  const inspData = getInspectionFormDataFromDOM();
  const sc = calculateInspectionScores(inspData);
  const banner = document.getElementById('peritaje-live-score-banner');
  if (!banner) return;
  const rutaNote =
    sc.pruebaRuta === 'NO'
      ? `<div style="font-size:11.5px; color:#fcd34d; font-weight:700;">Prueba de ruta: No realizada (sin evaluación dinámica de motor y caja)</div>`
      : `<div style="font-size:11.5px; color:#cbd5e1;">Llantas promedio: <strong style="color:${sc.llantasInfo.color};">${sc.llantasPct}% (${sc.llantasInfo.label})</strong></div>`;

  banner.innerHTML = `
    <div>
      <div style="font-size:11.5px; color:var(--text-muted); text-transform:uppercase; font-weight:700;">Puntaje General</div>
      <div style="font-size:24px; font-weight:900; color:${getScoreBarColor(sc.generalPct)};">${sc.generalPct}% — ${sc.escalaLabel}</div>
      ${rutaNote}
    </div>
    <div style="text-align:right;">
      <div style="font-size:11.5px; color:var(--text-muted);">Total Costos Estimados</div>
      <div style="font-size:22px; font-weight:800; color:#fcd34d;">${formatCOP(sc.totalManualCost)}</div>
    </div>
  `;
}

function checkDuplicatePlateInPeritajeModal() {
  const plateVal = document.getElementById('per-plate')?.value || '';
  const currentId = document.getElementById('per-id')?.value || '';
  const alertBox = document.getElementById('per-duplicate-plate-alert');
  if (!alertBox) return;

  const matches = findInspectionsByPlate(plateVal).filter((i) => i.id !== currentId);
  if (matches.length === 0) {
    alertBox.style.display = 'none';
    return;
  }
  const latest = matches[0];
  const f = latest.inspection_data?.fecha || String(latest.created_at || '').slice(0, 10);
  alertBox.style.display = 'flex';
  alertBox.innerHTML = `
    <span>⚠️ Esta placa ya tiene <strong>${matches.length} peritaje(s) previo(s)</strong> (último: ${escapeHtml(f)} • Puntaje ${latest.total_score || 0}%).</span>
    <button type="button" class="btn btn-outline btn-sm" onclick="openPeritajeModal('${latest.id}', false)">Ver historial</button>
  `;
}

// Selector rápido de Prospectos de Compra + Vehículos en Inventario SIN peritaje (ej. FIY815)
function populatePeritajeSourceVehiclesSelect() {
  const sel = document.getElementById('per-source-vehicle-select');
  if (!sel) return;

  const invSinPer = (State.vehicles || []).filter((v) => !v.inspection_id && v.status !== 'ANULADO');
  const prospCompra = (State.prospects || []).filter((p) => p.type === 'COMPRA' && !p.inspection_id);

  let html = `<option value="">-- Ingresar placa manual o elegir vehículo --</option>`;
  if (invSinPer.length > 0) {
    html += `<optgroup label="Vehículos en Inventario sin peritaje">`;
    invSinPer.forEach((v) => {
      html += `<option value="VEHICLE:${v.id}">[Inventario] ${escapeHtml(v.plate)} — ${escapeHtml([v.brand, v.model].filter(Boolean).join(' '))} (${v.status})</option>`;
    });
    html += `</optgroup>`;
  }
  if (prospCompra.length > 0) {
    html += `<optgroup label="Prospectos de Compra sin peritaje">`;
    prospCompra.forEach((p) => {
      html += `<option value="PROSPECT:${p.id}">[Prospecto] ${escapeHtml(p.plate || 'S/P')} — ${escapeHtml(p.vehicle_info || '')}</option>`;
    });
    html += `</optgroup>`;
  }
  sel.innerHTML = html;
}

function onPeritajeSourceVehicleSelected(val) {
  if (!val) return;
  const [kind, id] = val.split(':');
  if (kind === 'VEHICLE') {
    const v = (State.vehicles || []).find((x) => x.id === id);
    if (!v) return;
    document.getElementById('per-vehicle-link-id').value = v.id;
    document.getElementById('per-prospect-link-id').value = '';
    document.getElementById('per-plate').value = v.plate || '';
    document.getElementById('per-model').value = [v.brand, v.model, v.year].filter(Boolean).join(' ');
    document.getElementById('per-mileage').value = v.mileage ? formatNumberWithDots(v.mileage) : '';
    if (v.seller_contact_id) populateContactSelect('per-contact-id', v.seller_contact_id, '', '-- Contacto opcional --');
  } else if (kind === 'PROSPECT') {
    const p = (State.prospects || []).find((x) => x.id === id);
    if (!p) return;
    document.getElementById('per-prospect-link-id').value = p.id;
    document.getElementById('per-vehicle-link-id').value = '';
    document.getElementById('per-plate').value = p.plate || '';
    document.getElementById('per-model').value = p.vehicle_info || '';
    if (p.contact_id) populateContactSelect('per-contact-id', p.contact_id, '', '-- Contacto opcional --');
  }
  checkDuplicatePlateInPeritajeModal();
}

function openPeritajeModal(inspectionId = null, forceReadOnly = false, prefill = null) {
  const form = document.getElementById('form-peritaje');
  if (form) form.reset();

  const existing = inspectionId ? getInspectionById(inspectionId) : null;
  const invLinked = existing && (State.vehicles || []).some((v) => v.inspection_id === existing.id);
  const isReadOnly = Boolean(forceReadOnly || invLinked);

  const sourceWrap = document.getElementById('group-per-source-vehicle');
  if (sourceWrap) sourceWrap.style.display = existing || prefill?.vehicleId || prefill?.prospectId ? 'none' : 'flex';
  populatePeritajeSourceVehiclesSelect();

  document.getElementById('per-id').value = existing ? existing.id : '';
  document.getElementById('per-prospect-link-id').value = prefill?.prospectId || '';
  document.getElementById('per-vehicle-link-id').value = prefill?.vehicleId || '';
  document.getElementById('per-plate').value = existing?.plate || prefill?.plate || '';
  document.getElementById('per-model').value = existing?.vehicle_model || prefill?.vehicle_model || '';
  document.getElementById('per-mileage').value = existing?.mileage
    ? formatNumberWithDots(existing.mileage)
    : prefill?.mileage
    ? formatNumberWithDots(prefill.mileage)
    : '';

  populateContactSelect('per-contact-id', existing?.contact_id || prefill?.contact_id || '', '', '-- Contacto opcional --');

  const d = existing?.inspection_data || {};
  const ce = d.costosEconomicos || {};
  document.getElementById('per-tipo-tapiceria').value = d.tipoTapiceria || 'Tela';
  document.getElementById('per-fecha').value = d.fecha || getTodayISO();
  document.getElementById('per-veredicto').value = d.veredicto || 'Bueno';
  document.getElementById('per-observaciones').value = d.observaciones || '';

  document.getElementById('per-cost-mecanica').value = ce.mecanica ? formatNumberWithDots(ce.mecanica) : '';
  document.getElementById('per-cost-latoneria').value = ce.latoneria ? formatNumberWithDots(ce.latoneria) : '';
  document.getElementById('per-cost-llantas').value = ce.llantas ? formatNumberWithDots(ce.llantas) : '';
  document.getElementById('per-cost-otros').value = ce.otros ? formatNumberWithDots(ce.otros) : '';
  document.getElementById('per-cost-notes').value = ce.notas || '';

  const container = document.getElementById('peritaje-detailed-sections-container');
  if (container) {
    container.innerHTML = buildPeritajeZonesDOM(d.detalles || {}, d.observacionesPiezas || {}, isReadOnly);
  }

  document.getElementById('peritaje-readonly-banner').style.display = isReadOnly ? 'block' : 'none';
  document.getElementById('btn-peritaje-save').style.display = isReadOnly ? 'none' : 'inline-flex';
  [
    'per-plate', 'per-model', 'per-mileage', 'per-contact-id', 'per-tipo-tapiceria', 'per-fecha',
    'per-veredicto', 'per-observaciones', 'btn-ruta-si', 'btn-ruta-no',
    'per-cost-mecanica', 'per-cost-latoneria', 'per-cost-llantas', 'per-cost-otros', 'per-cost-notes'
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.disabled = isReadOnly;
  });

  setPruebaRutaToggle(d.pruebaRuta === 'NO' ? 'NO' : 'SI');
  checkDuplicatePlateInPeritajeModal();
  document.getElementById('modal-peritaje')?.classList.add('open');
}

async function saveVehiclePeritaje(event) {
  event.preventDefault();
  if (!sb || !State.user) return;

  const id = document.getElementById('per-id').value;
  const linkedProspectId = document.getElementById('per-prospect-link-id').value;
  const linkedVehicleId = document.getElementById('per-vehicle-link-id').value;
  const plate = document.getElementById('per-plate').value.toUpperCase().trim();
  const vehicle_model = document.getElementById('per-model').value.trim();
  const mileage = parseCurrencyInput(document.getElementById('per-mileage').value);
  const contact_id = document.getElementById('per-contact-id').value || null;
  const inspection_data = getInspectionFormDataFromDOM();
  const sc = calculateInspectionScores(inspection_data);

  const payload = {
    owner_id: State.user.id,
    plate,
    vehicle_model,
    mileage,
    contact_id,
    inspection_data,
    total_score: sc.generalPct,
    estimated_repairs: sc.totalManualCost,
    status: 'REALIZADO'
  };

  const res = id
    ? await sb.from('inspections').update(payload).eq('id', id).select().single()
    : await sb.from('inspections').insert(payload).select().single();

  if (res.error || !res.data) {
    showToast('Error guardando peritaje: ' + (res.error?.message || ''), 'error');
    return;
  }

  // Enlazar automáticamente al Prospecto de Compra si vino desde allí
  if (linkedProspectId) {
    await sb.from('prospects').update({ inspection_id: res.data.id }).eq('id', linkedProspectId);
  }

  // Enlazar automáticamente al Vehículo en Inventario (explícito o por coincidencia de placa sin peritaje)
  if (linkedVehicleId) {
    await sb.from('vehicles').update({ inspection_id: res.data.id }).eq('id', linkedVehicleId);
  } else {
    const unlinkedVeh = (State.vehicles || []).find(
      (v) => !v.inspection_id && normalizePlate(v.plate) === normalizePlate(plate)
    );
    if (unlinkedVeh) {
      await sb.from('vehicles').update({ inspection_id: res.data.id }).eq('id', unlinkedVeh.id);
    }
  }

  await loadAllFromSupabase(true);
  closeModal('modal-peritaje');
  showToast(`Peritaje de ${plate} guardado y vinculado`);
}

// ============================================================================
// VISTA PREVIA RÁPIDA DE PERITAJE PARA INVENTARIO (SIN BOTÓN DE PDF)
// ============================================================================
function openPeritajeQuickPreviewModal(inspectionId) {
  const insp = getInspectionById(inspectionId);
  if (!insp) return;
  const d = insp.inspection_data || {};
  const sc = calculateInspectionScores(d);
  const obsPiezas = d.observacionesPiezas || {};

  const bodyEl = document.getElementById('peritaje-quick-preview-body');
  if (!bodyEl) return;

  const detallesHtml = PERITAJE_ZONES.filter((z) => !(d.pruebaRuta === 'NO' && z.conditionalRuta))
    .map((z) => {
      const pct = sc.zonePcts[z.id];
      const itemsHtml = z.items
        .map((it) => {
          const st = d.detalles?.[it.key] || 'OPTIMO';
          const obs = obsPiezas[it.key] ? ` — <em>${escapeHtml(obsPiezas[it.key])}</em>` : '';
          return `<div style="font-size:12px; padding:3px 0; border-bottom:1px solid rgba(148,163,184,0.1);">${escapeHtml(it.label)}: <strong>${escapeHtml(st)}</strong>${obs}</div>`;
        })
        .join('');
      return `
        <div style="background:rgba(15,23,42,0.6); padding:10px; border-radius:8px; border:1px solid var(--border-color);">
          <div style="display:flex; justify-content:space-between; font-weight:700; color:#60a5fa; margin-bottom:4px;">
            <span>${escapeHtml(z.title)}</span>
            <span>${pct !== null ? pct + '%' : 'N/A'}</span>
          </div>
          ${itemsHtml}
        </div>
      `;
    })
    .join('');

  bodyEl.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:rgba(15,23,42,0.75); padding:12px; border-radius:10px; border:1px solid var(--border-color);">
      <div>
        <div style="font-size:16px; font-weight:800; color:#f8fafc;">${escapeHtml(insp.plate)} — ${escapeHtml(insp.vehicle_model || '')}</div>
        <div style="font-size:12px; color:var(--text-muted);">Fecha: ${escapeHtml(d.fecha || '-')} • ${formatNumberWithDots(insp.mileage || 0)} km • Tapicería: ${escapeHtml(d.tipoTapiceria || 'Tela')}</div>
        <div style="font-size:12px; color:#fcd34d; margin-top:2px;">Prueba de ruta: ${d.pruebaRuta === 'NO' ? 'No realizada' : 'Sí realizada'} • Llantas: ${sc.llantasPct}% (${sc.llantasInfo.label})</div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:24px; font-weight:900; color:${getScoreBarColor(sc.generalPct)};">${sc.generalPct}%</div>
        <div style="font-size:12px; font-weight:700; color:#fcd34d;">Daños est.: ${formatCOP(insp.estimated_repairs || sc.totalManualCost)}</div>
      </div>
    </div>
    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap:10px;">
      ${detallesHtml}
    </div>
    ${d.observaciones ? `<div style="font-size:12.5px; color:#cbd5e1; background:rgba(15,23,42,0.5); padding:10px; border-radius:8px;"><strong>Observaciones:</strong> ${escapeHtml(d.observaciones)}</div>` : ''}
    <div style="font-size:11px; color:var(--text-muted); font-style:italic;">${PERITAJE_LEGAL_DISCLAIMER}</div>
  `;

  document.getElementById('modal-peritaje-quick-preview')?.classList.add('open');
}

// ============================================================================
// PDF COMPLETO RESTAURADO (PLANTILLA OFICIAL CARTECH v21 ADAPTADA A SUPABASE)
// ============================================================================
function printPeritajePDF(inspectionId) {
  const insp = getInspectionById(inspectionId);
  if (!insp) return;

  const d = insp.inspection_data || {};
  const detalles = d.detalles || {};
  const obsPiezas = d.observacionesPiezas || {};
  const ce = d.costosEconomicos || {};
  const pruebaRuta = d.pruebaRuta === 'NO' ? 'NO' : 'SI';
  const tipoTapiceria = d.tipoTapiceria || 'Tela';
  const sc = calculateInspectionScores(d);
  const llInfo = sc.llantasInfo || getLlantasClassification(sc.llantasPct);
  const contact = getContactById(insp.contact_id);
  const linkedVeh = (State.vehicles || []).find((v) => v.inspection_id === insp.id || normalizePlate(v.plate) === normalizePlate(insp.plate));

  const statusMeta = {
    OPTIMO: { label: 'Óptimo / Bueno', color: '#10b981', tag: 'OK' },
    BUENO: { label: 'Bueno', color: '#0ea5e9', tag: 'OK' },
    REGULAR: { label: 'Regular / Con detalle', color: '#eab308', tag: 'DET' },
    FUGA_LEVE: { label: 'Fuga leve', color: '#f97316', tag: 'FUG' },
    REPARAR: { label: 'Requiere reparación', color: '#ef4444', tag: 'REP' },
    NO_APLICA: { label: 'No aplica', color: '#64748b', tag: 'N/A' }
  };

  function getZoneDiag(zoneId) {
    const pct = sc.zonePcts[zoneId];
    if (pct === null || pct === undefined) return { color: '#64748b', tag: 'N/A', bg: '#f1f5f9' };
    if (pct >= 90) return { color: '#10b981', tag: pct + '%', bg: '#ecfdf5' };
    if (pct >= 60) return { color: '#eab308', tag: pct + '%', bg: '#fef9c3' };
    return { color: '#ef4444', tag: pct + '%', bg: '#fee2e2' };
  }

  function svgZone(x, y, w, h, zoneId, titleShort, rx = 7) {
    const z = getZoneDiag(zoneId);
    return `
      <g>
        <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${z.bg}" stroke="${z.color}" stroke-width="2.2" />
        <text x="${x + w / 2}" y="${y + h / 2 - 4}" text-anchor="middle" font-size="10" font-weight="800" fill="#0f172a" font-family="Arial">${titleShort}</text>
        <text x="${x + w / 2}" y="${y + h / 2 + 10}" text-anchor="middle" font-size="9.5" font-weight="900" fill="${z.color}" font-family="Arial">[${z.tag}]</text>
      </g>
    `;
  }

  const mecPct = sc.zonePcts.zonaMecanica ?? 0;
  const mecanicaBoxSvg =
    pruebaRuta === 'SI'
      ? `
        <rect x="268" y="28" width="76" height="32" rx="6" fill="#eff6ff" stroke="${getScoreBarColor(mecPct)}" stroke-width="2" />
        <text x="306" y="42" text-anchor="middle" font-size="8.2" font-weight="800" fill="#1e293b" font-family="Arial">MOTOR/CAJA</text>
        <text x="306" y="54" text-anchor="middle" font-size="10" font-weight="900" fill="${getScoreBarColor(mecPct)}" font-family="Arial">${mecPct}%</text>
      `
      : `
        <rect x="268" y="28" width="76" height="32" rx="6" fill="#fef3c7" stroke="#f59e0b" stroke-width="1.8" />
        <text x="306" y="42" text-anchor="middle" font-size="7.5" font-weight="800" fill="#92400e" font-family="Arial">SIN PRUEBA</text>
        <text x="306" y="54" text-anchor="middle" font-size="7.5" font-weight="900" fill="#b45309" font-family="Arial">DE RUTA</text>
      `;

  const carDiagramSVG = `
    <svg viewBox="0 0 360 250" width="100%" height="230" style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px;">
      <text x="180" y="16" text-anchor="middle" font-size="10.5" font-weight="800" fill="#003893" font-family="Arial">DIAGRAMA DE ZONAS DEL VEHÍCULO Y ESTADO DE LLANTAS</text>
      ${svgZone(100, 24, 160, 40, 'zonaLatoneria', 'FRENTE / LATONERÍA', 10)}
      ${svgZone(18, 70, 88, 120, 'zonaLatoneria', 'LATERAL IZQ.')}
      ${svgZone(112, 70, 136, 62, 'zonaInterior', 'INTERIOR / CABINA')}
      ${svgZone(112, 138, 136, 52, 'zonaChasis', 'CHASIS Y ESTRUCTURA')}
      ${svgZone(254, 70, 88, 120, 'zonaLatoneria', 'LATERAL DER.')}
      ${svgZone(100, 196, 160, 40, 'zonaChasis', 'PARTE TRASERA / BAÚL', 10)}
      <rect x="16" y="28" width="78" height="32" rx="6" fill="#eff6ff" stroke="${llInfo.color}" stroke-width="2" />
      <text x="55" y="42" text-anchor="middle" font-size="8" font-weight="800" fill="#1e293b" font-family="Arial">LLANTAS</text>
      <text x="55" y="54" text-anchor="middle" font-size="9" font-weight="900" fill="${llInfo.color}" font-family="Arial">${sc.llantasPct}% ${llInfo.label.toUpperCase()}</text>
      ${mecanicaBoxSvg}
    </svg>
  `;

  const catBarsData = [
    { name: 'ESTRUCTURA Y CHASIS (Ponderación Alta)', pct: sc.zonePcts.zonaChasis ?? 100 }
  ];
  if (pruebaRuta === 'SI') {
    catBarsData.push({ name: 'MECÁNICA, MOTOR Y CAJA (Ponderación Alta)', pct: sc.zonePcts.zonaMecanica ?? 100 });
  }
  catBarsData.push(
    { name: 'LATONERÍA Y PINTURA', pct: sc.zonePcts.zonaLatoneria ?? 100 },
    { name: `INTERIOR (${tipoTapiceria.toUpperCase()}) Y ELÉCTRICO`, pct: sc.zonePcts.zonaInterior ?? 100 },
    { name: 'LLANTAS (ESCALA DE DESGASTE)', pct: sc.llantasPct, customColor: llInfo.color, customTag: llInfo.label.toUpperCase() }
  );

  const catBarsHtml = catBarsData
    .map((c) => {
      const col = c.customColor || getScoreBarColor(c.pct);
      const tag = c.customTag || (c.pct >= 90 ? 'ÓPTIMO' : c.pct >= 60 ? 'ACEPTABLE' : 'DEFICIENTE');
      return `
        <div style="margin-bottom:7px;">
          <div style="display:flex; justify-content:space-between; font-size:11px; font-weight:700; margin-bottom:2px; color:#1e293b;">
            <span>${c.name}</span>
            <span style="color:${col};">${c.pct}% (${tag})</span>
          </div>
          <div style="width:100%; height:10px; background:#e2e8f0; border-radius:99px; overflow:hidden; border:1px solid #cbd5e1;">
            <div style="width:${c.pct}%; height:100%; background:${col};"></div>
          </div>
        </div>
      `;
    })
    .join('');

  // Tabla detallada: Zona | Pieza | Estado | Observación (4ta columna = Observación de pieza)
  const visibleZones = PERITAJE_ZONES.filter((z) => !(pruebaRuta === 'NO' && z.conditionalRuta));
  const detailRowsHtml =
    visibleZones
      .map((z) =>
        z.items
          .map((it) => {
            const stKey = detalles[it.key] || 'OPTIMO';
            const meta = statusMeta[stKey] || statusMeta.OPTIMO;
            const obs = obsPiezas[it.key] || '-';
            return `
              <tr>
                <td style="padding:5px 8px; border-bottom:1px solid #e2e8f0; font-weight:700; color:#003893;">${escapeHtml(z.title)}</td>
                <td style="padding:5px 8px; border-bottom:1px solid #e2e8f0; color:#334155;">${escapeHtml(it.label)}</td>
                <td style="padding:5px 8px; border-bottom:1px solid #e2e8f0; font-weight:700; color:${meta.color};">${escapeHtml(meta.label)}</td>
                <td style="padding:5px 8px; border-bottom:1px solid #e2e8f0; color:#475569;">${escapeHtml(obs)}</td>
              </tr>
            `;
          })
          .join('')
      )
      .join('') +
    `
      <tr>
        <td style="padding:5px 8px; border-bottom:1px solid #e2e8f0; font-weight:700; color:#003893;">Llantas (4 ruedas)</td>
        <td style="padding:5px 8px; border-bottom:1px solid #e2e8f0; color:#334155;">DI: ${detalles.llantaDI ?? 70}% | DD: ${detalles.llantaDD ?? 70}% | TI: ${detalles.llantaTI ?? 70}% | TD: ${detalles.llantaTD ?? 70}%</td>
        <td style="padding:5px 8px; border-bottom:1px solid #e2e8f0; font-weight:700; color:${llInfo.color};">${sc.llantasPct}% — ${llInfo.label}</td>
        <td style="padding:5px 8px; border-bottom:1px solid #e2e8f0; color:#475569;">Promedio de vida útil</td>
      </tr>
    `;

  const genColor = getScoreBarColor(sc.generalPct);
  const totalCostoFinal = Number(insp.estimated_repairs) || sc.totalManualCost || 0;
  const pruebaRutaBannerHtml =
    pruebaRuta === 'NO'
      ? `<div style="background:#fef3c7; border:1.5px solid #f59e0b; color:#92400e; padding:7px 12px; border-radius:6px; font-size:11.5px; font-weight:800; margin-bottom:10px;">⚠️ Prueba de ruta: No realizada (sin evaluación dinámica de motor y caja)</div>`
      : '';

  const printHtml = `
    <!DOCTYPE html><html lang="es-CO"><head><meta charset="UTF-8" />
    <title>Hoja de Peritaje Cartech - ${escapeHtml(insp.plate)}</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; background: #f1f5f9; padding: 18px; }
      .page { max-width: 980px; margin: 0 auto; background: #fff; border: 2px solid #003893; border-radius: 8px; padding: 18px 22px; }
      .no-print-bar { max-width: 980px; margin: 0 auto 12px; display:flex; justify-content:space-between; align-items:center; background:#003893; color:#fff; padding:10px 16px; border-radius:8px; }
      .btn-print { background:#10b981; color:#fff; border:none; padding:8px 16px; border-radius:6px; font-weight:700; cursor:pointer; }
      .header-row { display:flex; justify-content:space-between; align-items:center; border-bottom:3px solid #003893; padding-bottom:12px; margin-bottom:12px; }
      .info-two-cols { display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:12px; }
      .info-card { border:1.5px solid #003893; border-radius:6px; overflow:hidden; }
      .info-card-title { background:#003893; color:#fff; font-size:11.5px; font-weight:800; padding:5px 10px; text-transform:uppercase; }
      .info-grid { display:grid; grid-template-columns:1fr 1fr; gap:6px 12px; padding:9px 12px; font-size:11.5px; }
      .info-item span { color:#64748b; font-size:10px; display:block; text-transform:uppercase; font-weight:700; }
      .info-item strong { color:#0f172a; font-size:12.5px; }
      .middle-grid { display:grid; grid-template-columns:1.05fr 0.95fr; gap:14px; margin-bottom:12px; }
      .scale-legend { display:flex; justify-content:space-between; background:#f8fafc; border:1px solid #cbd5e1; border-radius:5px; padding:5px 10px; font-size:10px; font-weight:800; margin-top:8px; }
      .obs-box { border:1.5px solid #003893; border-radius:6px; padding:8px 12px; margin-bottom:10px; background:#f8fafc; font-size:11.5px; }
      .legal-clause { border:1px solid #94a3b8; background:#f1f5f9; border-radius:5px; padding:7px 10px; font-size:10.5px; color:#334155; font-style:italic; margin-bottom:14px; text-align:center; }
      .signatures { display:grid; grid-template-columns:1fr 1fr; gap:40px; margin-top:22px; padding-top:10px; }
      .sig-line { border-top:1.5px solid #0f172a; text-align:center; padding-top:5px; font-size:11.5px; font-weight:700; }
      @media print { body { background:#fff; padding:0; } .no-print-bar { display:none !important; } }
    </style></head><body>
      <div class="no-print-bar">
        <span><strong>CARTECH AUTOMÓVILES</strong> — Hoja Técnica de Peritaje</span>
        <div style="display:flex; gap:8px;">
          <button class="btn-print" onclick="window.print()">Imprimir / Guardar PDF</button>
          <button class="btn-print" style="background:#475569;" onclick="window.close()">Cerrar</button>
        </div>
      </div>

      <div class="page">
        <div class="header-row">
          ${getCartechLogoPrintHTML()}
          <div style="text-align:center;">
            <div style="font-size:17px; font-weight:900; color:#003893;">HOJA TÉCNICA DE PERITAJE E INSPECCIÓN VEHICULAR</div>
            <div style="font-size:11.5px; color:#475569; font-weight:600; margin-top:2px;">Fecha: ${escapeHtml(d.fecha || getTodayISO())} • Código: PRT-${escapeHtml(insp.plate)}</div>
          </div>
          <div style="text-align:right; background:${genColor}; color:#fff; padding:8px 14px; border-radius:8px; min-width:140px;">
            <div style="font-size:10px; font-weight:800; text-transform:uppercase;">Calificación Global</div>
            <div style="font-size:24px; font-weight:900; line-height:1.1;">${sc.generalPct}%</div>
            <div style="font-size:11px; font-weight:800;">${sc.escalaLabel} (${escapeHtml(d.veredicto || 'Evaluado')})</div>
          </div>
        </div>

        ${pruebaRutaBannerHtml}

        <div class="info-two-cols">
          <div class="info-card">
            <div class="info-card-title">1. Datos Técnicos del Vehículo</div>
            <div class="info-grid">
              <div class="info-item"><span>Placa</span><strong style="font-size:15px; color:#003893; font-family:monospace;">${escapeHtml(insp.plate)}</strong></div>
              <div class="info-item"><span>Vehículo / Modelo</span><strong>${escapeHtml(insp.vehicle_model || '-')}</strong></div>
              <div class="info-item"><span>Kilometraje</span><strong>${formatNumberWithDots(insp.mileage || 0)} km</strong></div>
              <div class="info-item"><span>Tapicería</span><strong style="color:#003893;">${escapeHtml(tipoTapiceria)}</strong></div>
              <div class="info-item"><span>Prueba de Ruta</span><strong>${pruebaRuta === 'SI' ? 'Sí realizada' : 'No realizada'}</strong></div>
              <div class="info-item"><span>SOAT / Tecno</span><strong>${escapeHtml(linkedVeh?.soat_date || 'N/A')} | ${escapeHtml(linkedVeh?.tecno_date || 'N/A')}</strong></div>
            </div>
          </div>

          <div class="info-card">
            <div class="info-card-title">2. Contacto y Resumen Económico</div>
            <div class="info-grid">
              <div class="info-item"><span>Propietario / Contacto</span><strong>${escapeHtml(contact?.name || '-')}</strong></div>
              <div class="info-item"><span>Teléfono</span><strong>${escapeHtml(contact?.phone || '-')}</strong></div>
              <div class="info-item"><span>Mecánica / Latonería</span><strong>${formatCOP(ce.mecanica || 0)} / ${formatCOP(ce.latoneria || 0)}</strong></div>
              <div class="info-item"><span>Llantas / Otros</span><strong>${formatCOP(ce.llantas || 0)} / ${formatCOP(ce.otros || 0)}</strong></div>
              <div class="info-item"><span>Total Costo Daños</span><strong style="color:#d97706;">${formatCOP(totalCostoFinal)}</strong></div>
              <div class="info-item"><span>Veredicto Cartech</span><strong style="color:${genColor};">${escapeHtml(d.veredicto || 'Bueno')}</strong></div>
            </div>
          </div>
        </div>

        <div class="middle-grid">
          <div class="info-card" style="padding:10px 12px;">
            <div style="font-size:12px; font-weight:900; color:#003893; margin-bottom:8px; text-transform:uppercase; border-bottom:1.5px solid #003893; padding-bottom:4px;">Estado General por Sistemas</div>
            ${catBarsHtml}
            <div class="scale-legend">
              <span style="color:#ef4444;">DEFICIENTE: 0-59%</span>
              <span style="color:#d97706;">ACEPTABLE: 60-89%</span>
              <span style="color:#10b981;">ÓPTIMO: 90-100%</span>
            </div>
          </div>
          <div class="info-card" style="padding:8px 10px; display:flex; flex-direction:column; justify-content:space-between;">
            ${carDiagramSVG}
            <div style="font-size:9px; color:#475569; text-align:center; margin-top:4px; font-weight:700;">
              LLANTAS: &lt;20% Deficiente • 20-40% Regular • 50-70% Bueno • 80-100% Excelente
            </div>
          </div>
        </div>

        <div class="info-card" style="margin-bottom:10px;">
          <div class="info-card-title">3. Evaluación Detallada por Zonas y Observaciones por Pieza</div>
          <table style="width:100%; border-collapse:collapse; font-size:11px;">
            <thead>
              <tr style="background:#e2e8f0; color:#1e293b; text-transform:uppercase; font-size:10px;">
                <th style="padding:6px 8px; text-align:left;">Zona</th>
                <th style="padding:6px 8px; text-align:left;">Pieza / Sistema</th>
                <th style="padding:6px 8px; text-align:left;">Estado</th>
                <th style="padding:6px 8px; text-align:left;">Observación</th>
              </tr>
            </thead>
            <tbody>
              ${detailRowsHtml}
              <tr style="background:#003893; color:#fff; font-weight:900;">
                <td colspan="3" style="padding:7px 8px; text-align:right;">TOTAL COSTO ESTIMADO DE DAÑOS / ALISTAMIENTO:</td>
                <td style="padding:7px 8px; text-align:right; font-size:13px;">${formatCOP(totalCostoFinal)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="obs-box">
          <strong style="color:#003893; text-transform:uppercase;">Observaciones Técnicas y Económicas:</strong>
          <div style="margin-top:3px; color:#1e293b;">
            ${escapeHtml(d.observaciones || 'Vehículo inspeccionado bajo estándares técnicos de Cartech Automóviles.')}
            ${ce.notas ? ` • Nota económica: ${escapeHtml(ce.notas)}` : ''}
          </div>
        </div>

        <div class="legal-clause"><strong>${PERITAJE_LEGAL_DISCLAIMER}</strong></div>

        <div class="signatures">
          <div class="sig-line">FIRMA INSPECTOR / PERITO — CARTECH AUTOMÓVILES</div>
          <div class="sig-line">FIRMA PROPIETARIO / CLIENTE (${escapeHtml(contact?.name || '')})</div>
        </div>
      </div>
    </body></html>
  `;

  const win = window.open('', '_blank');
  if (win) {
    win.document.open();
    win.document.write(printHtml);
    win.document.close();
  }
}

// ============================================================================
// MÓDULO DE PERITAJES INDEPENDIENTES (`inspections` — AMARRADOS A LA PLACA)
// Nunca se eliminan al descartar un prospecto. Aviso automático de placa previa.
// ============================================================================
const PERITAJE_ZONES = [
  {
    id: 'zonaChasis',
    title: 'Estructura y Chasis',
    weight: 0.28,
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
    items: [
      { key: 'motor', label: 'Estado general motor / ruidos' },
      { key: 'caja', label: 'Caja / embrague / cambios' },
      { key: 'fugas', label: 'Fugas de aceite / refrigerante' },
      { key: 'suspension', label: 'Suspensión, dirección y frenos' }
    ]
  },
  {
    id: 'zonaLatoneria',
    title: 'Latonería y Pintura',
    weight: 0.2,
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
  const costosManuales = inspData.costosManuales || {};
  const pruebaRuta = inspData.pruebaRuta === 'NO' ? 'NO' : 'SI';

  const statusValMap = { OPTIMO: 100, BUENO: 80, REGULAR: 55, REPARAR: 20 };
  let weightedSum = 0;
  let totalWeight = 0;
  const zonePcts = {};

  PERITAJE_ZONES.forEach((z) => {
    if (z.conditionalRuta && pruebaRuta === 'NO') {
      zonePcts[z.id] = null;
      return;
    }
    const vals = z.items.map((it) => statusValMap[detalles[it.key] || 'OPTIMO'] ?? 100);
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
  const totalManualCost = Object.values(costosManuales).reduce((acc, v) => acc + (Number(v) || 0), 0);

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
          No hay peritajes registrados en este filtro. Haz clic en <strong>"Nuevo Peritaje"</strong> para crear uno por placa.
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
            <div style="font-size:11.5px; color:var(--text-muted);">${formatNumberWithDots(insp.mileage || 0)} km • Daños: <strong style="color:#fcd34d;">${formatCOP(insp.estimated_repairs || 0)}</strong></div>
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

function buildPeritajeZonesDOM(detalles = {}, costosManuales = {}, readOnly = false) {
  const dis = readOnly ? 'disabled' : '';
  let html = PERITAJE_ZONES.map((z) => {
    const rows = z.items
      .map((it) => {
        const val = detalles[it.key] || 'OPTIMO';
        const cost = costosManuales[it.key] || 0;
        return `
          <div style="display:grid; grid-template-columns: 1.5fr 1fr 1fr; gap:8px; align-items:center; padding:6px 0; border-bottom:1px solid rgba(148,163,184,0.1);">
            <span style="font-size:12.5px; color:#e2e8f0;">${escapeHtml(it.label)}</span>
            <select class="per-item-status" data-key="${it.key}" onchange="onPeritajeItemChange()" ${dis}>
              <option value="OPTIMO" ${val === 'OPTIMO' ? 'selected' : ''}>Óptimo</option>
              <option value="BUENO" ${val === 'BUENO' ? 'selected' : ''}>Bueno</option>
              <option value="REGULAR" ${val === 'REGULAR' ? 'selected' : ''}>Regular</option>
              <option value="REPARAR" ${val === 'REPARAR' ? 'selected' : ''}>Para reparar</option>
            </select>
            <input type="text" inputmode="numeric" class="per-item-cost" data-key="${it.key}" value="${cost ? formatNumberWithDots(cost) : ''}" placeholder="$ 0" oninput="formatCurrencyInput(this); onPeritajeItemChange()" ${dis} />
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
  const costosManuales = {};
  document.querySelectorAll('#peritaje-detailed-sections-container .per-item-cost').forEach((el) => {
    const v = parseCurrencyInput(el.value);
    if (v > 0) costosManuales[el.dataset.key] = v;
  });
  return {
    pruebaRuta: document.getElementById('per-prueba-ruta')?.value || 'SI',
    tipoTapiceria: document.getElementById('per-tipo-tapiceria')?.value || 'Tela',
    fecha: document.getElementById('per-fecha')?.value || getTodayISO(),
    veredicto: document.getElementById('per-veredicto')?.value || 'Bueno',
    observaciones: document.getElementById('per-observaciones')?.value.trim() || '',
    detalles,
    costosManuales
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
      <div style="font-size:11.5px; color:var(--text-muted);">Total Daños Estimados</div>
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

function openPeritajeModal(inspectionId = null, forceReadOnly = false, prefill = null) {
  const form = document.getElementById('form-peritaje');
  if (form) form.reset();

  const existing = inspectionId ? getInspectionById(inspectionId) : null;
  const invLinked = existing && (State.vehicles || []).some((v) => v.inspection_id === existing.id);
  const isReadOnly = Boolean(forceReadOnly || invLinked);

  document.getElementById('per-id').value = existing ? existing.id : '';
  document.getElementById('per-prospect-link-id').value = prefill?.prospectId || '';
  document.getElementById('per-plate').value = existing?.plate || prefill?.plate || '';
  document.getElementById('per-model').value = existing?.vehicle_model || prefill?.vehicle_model || '';
  document.getElementById('per-mileage').value = existing?.mileage
    ? formatNumberWithDots(existing.mileage)
    : (prefill?.mileage ? formatNumberWithDots(prefill.mileage) : '');

  populateContactSelect('per-contact-id', existing?.contact_id || prefill?.contact_id || '', '', '-- Contacto opcional --');

  const d = existing?.inspection_data || {};
  document.getElementById('per-tipo-tapiceria').value = d.tipoTapiceria || 'Tela';
  document.getElementById('per-fecha').value = d.fecha || getTodayISO();
  document.getElementById('per-veredicto').value = d.veredicto || 'Bueno';
  document.getElementById('per-observaciones').value = d.observaciones || '';

  const container = document.getElementById('peritaje-detailed-sections-container');
  if (container) {
    container.innerHTML = buildPeritajeZonesDOM(d.detalles || {}, d.costosManuales || {}, isReadOnly);
  }

  document.getElementById('peritaje-readonly-banner').style.display = isReadOnly ? 'block' : 'none';
  document.getElementById('btn-peritaje-save').style.display = isReadOnly ? 'none' : 'inline-flex';
  ['per-plate', 'per-model', 'per-mileage', 'per-contact-id', 'per-tipo-tapiceria', 'per-fecha', 'per-veredicto', 'per-observaciones', 'btn-ruta-si', 'btn-ruta-no']
    .forEach((id) => {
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

  let res;
  if (id) {
    res = await sb.from('inspections').update(payload).eq('id', id).select().single();
  } else {
    res = await sb.from('inspections').insert(payload).select().single();
  }

  if (res.error) {
    showToast('Error guardando peritaje: ' + res.error.message, 'error');
    return;
  }

  // Si se creó desde un Prospecto de Compra, enlazar su inspection_id automáticamente
  if (linkedProspectId && res.data?.id) {
    await sb.from('prospects').update({ inspection_id: res.data.id }).eq('id', linkedProspectId);
  }

  await loadAllFromSupabase(true);
  closeModal('modal-peritaje');
  showToast(`Peritaje de ${plate} guardado en Supabase`);
}

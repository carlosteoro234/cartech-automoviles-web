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
  document.getElementById('tab-per-todos')?.classList.toggle('active', currentPeritajeViewTab === 'TODOS');
  document.getElementById('tab-per-previo')?.classList.toggle('active', currentPeritajeViewTab === 'PREVIO_COMPRA');
  document.getElementById('tab-per-cliente')?.classList.toggle('active', currentPeritajeViewTab === 'CLIENTE_FINAL');
  renderPeritajeSheet();
}

function canEditInspection(insp) {
  if (!insp || !State.user?.id) return false;
  if (isInspectionFrozen(insp)) return false;
  if (insp.owner_id === State.user.id) return true;
  const norm = normalizePlate(insp.plate);
  if (!norm) return false;
  const linkedVehIds = (State.vehicles || [])
    .filter((v) => normalizePlate(v.plate) === norm)
    .map((v) => v.id);
  if (linkedVehIds.length === 0) return false;
  return (State.vehicle_participants || []).some(
    (p) =>
      linkedVehIds.includes(p.vehicle_id) &&
      p.linked_user_id === State.user.id &&
      String(p.role || '').toUpperCase() === 'SOCIO_NEGOCIO'
  );
}

function renderPeritajeSheet() {
  const search = (document.getElementById('filter-peritaje-search')?.value || '').toLowerCase().trim();
  const list = State.inspections || [];

  const countTodosEl = document.getElementById('count-per-todos');
  const countPrevioEl = document.getElementById('count-per-previo');
  const countClienteEl = document.getElementById('count-per-cliente');
  if (countTodosEl) countTodosEl.textContent = formatNumberWithDots(list.length);
  if (countPrevioEl) countPrevioEl.textContent = formatNumberWithDots(list.filter((i) => getInspectionType(i) === 'previo_compra').length);
  if (countClienteEl) countClienteEl.textContent = formatNumberWithDots(list.filter((i) => getInspectionType(i) === 'cliente_final').length);

  const filtered = list.filter((insp) => {
    const tipo = getInspectionType(insp);
    if (currentPeritajeViewTab === 'PREVIO_COMPRA' && tipo !== 'previo_compra') return false;
    if (currentPeritajeViewTab === 'CLIENTE_FINAL' && tipo !== 'cliente_final') return false;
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
      const tipo = getInspectionType(insp);
      const isClientFinal = tipo === 'cliente_final';
      const isFrozen = isInspectionFrozen(insp);
      const canEdit = canEditInspection(insp);
      const fecha = insp.inspection_data?.fecha || (insp.created_at ? String(insp.created_at).slice(0, 10) : '-');
      const score = Number(insp.total_score) || 0;
      const lastEditBy = insp.inspection_data?.last_edited_by_name || '';
      const lastEditAt = insp.inspection_data?.last_edited_at ? String(insp.inspection_data.last_edited_at).slice(0, 16).replace('T', ' ') : '';
      const lastEditLine = lastEditBy
        ? `<div style="font-size:10.5px; color:#94a3b8; margin-top:2px;">Últ. edición: ${escapeHtml(lastEditBy)}${lastEditAt ? ' (' + escapeHtml(lastEditAt) + ')' : ''}</div>`
        : '';

      const tipoBadge = isClientFinal
        ? `<span class="badge status-vendido" style="margin-top:4px; display:inline-block;">Cliente Final</span>`
        : `<span class="badge status-alistamiento" style="margin-top:4px; display:inline-block;">Previo Compra</span>`;

      const lockBadge = isFrozen
        ? `<span class="badge condicion-usado" style="margin-top:4px; display:inline-block;">🔒 Congelado</span>`
        : '';

      const detailLine = isClientFinal
        ? `${formatNumberWithDots(insp.mileage || 0)} km • <span style="color:#34d399;">Peritaje Comercial (sin costos internos)</span>`
        : `${formatNumberWithDots(insp.mileage || 0)} km • Daños est.: <strong style="color:#fcd34d;">${formatCOP(insp.estimated_repairs || 0)}</strong>`;

      return `
        <tr>
          <td>
            <div style="display:flex; flex-direction:column; align-items:flex-start; gap:3px;">
              <span style="font-weight:800; font-family:monospace; font-size:14px; color:#38bdf8; background:rgba(56,189,248,0.12); padding:4px 8px; border-radius:6px; border:1px solid rgba(56,189,248,0.3);">
                ${escapeHtml(insp.plate || 'S/P')}
              </span>
              <div style="display:flex; gap:4px; flex-wrap:wrap;">${tipoBadge}${lockBadge}</div>
            </div>
          </td>
          <td>
            <div style="font-weight:700; color:#f8fafc;">${escapeHtml(insp.vehicle_model || 'Vehículo')}</div>
            <div style="font-size:11.5px; color:var(--text-muted);">${detailLine}</div>
            ${lastEditLine}
          </td>
          <td style="font-size:13px; color:var(--text-muted);">${escapeHtml(fecha)}</td>
          <td>
            <div style="font-weight:800; color:${getScoreBarColor(score)};">${score}%</div>
            <span class="badge ${isClientFinal ? 'status-publicado' : 'status-alistamiento'}">${escapeHtml(insp.status || 'REALIZADO')}</span>
          </td>
          <td>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              ${!canEdit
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

function getSelectedPeritajeType() {
  const val = document.getElementById('per-tipo-peritaje')?.value || 'previo_compra';
  return val === 'cliente_final' ? 'cliente_final' : 'previo_compra';
}

function applyPeritajeTypeUI(tipo) {
  const isClientFinal = tipo === 'cliente_final';
  const costBlock = document.getElementById('peritaje-economic-costs-block');
  if (costBlock) costBlock.style.display = isClientFinal ? 'none' : 'block';

  const titleEl = document.getElementById('modal-peritaje-title');
  if (titleEl) {
    titleEl.textContent = isClientFinal
      ? 'Peritaje Comercial — Cliente Final'
      : 'Peritaje Previo de Compra (Uso Interno)';
  }
}

function applyClonedBaseFromPrevio(previoInsp, isReadOnly = false) {
  if (!previoInsp) return false;
  const d = previoInsp.inspection_data || {};
  if (!document.getElementById('per-mileage').value && previoInsp.mileage) {
    document.getElementById('per-mileage').value = formatNumberWithDots(previoInsp.mileage);
  }
  document.getElementById('per-tipo-tapiceria').value = d.tipoTapiceria || 'Tela';
  document.getElementById('per-veredicto').value = d.veredicto || 'Bueno';
  document.getElementById('per-observaciones').value = d.observaciones || '';
  // Limpiar siempre costos internos al clonar a Cliente Final
  ['per-cost-mecanica', 'per-cost-latoneria', 'per-cost-llantas', 'per-cost-otros', 'per-cost-notes'].forEach((cid) => {
    const el = document.getElementById(cid);
    if (el) el.value = '';
  });
  const container = document.getElementById('peritaje-detailed-sections-container');
  if (container) {
    container.innerHTML = buildPeritajeZonesDOM(d.detalles || {}, d.observacionesPiezas || {}, isReadOnly);
  }
  setPruebaRutaToggle(d.pruebaRuta === 'NO' ? 'NO' : 'SI');
  const clonedBanner = document.getElementById('peritaje-cloned-banner');
  if (clonedBanner) clonedBanner.style.display = 'block';
  return true;
}

function onPeritajeTypeChanged() {
  const tipo = getSelectedPeritajeType();
  applyPeritajeTypeUI(tipo);
  const currentId = document.getElementById('per-id')?.value || '';
  const plateVal = document.getElementById('per-plate')?.value || '';
  const clonedBanner = document.getElementById('peritaje-cloned-banner');
  if (tipo === 'cliente_final' && !currentId && plateVal) {
    const prev = findInspectionsByPlate(plateVal, 'previo_compra')[0];
    if (prev) {
      applyClonedBaseFromPrevio(prev, false);
    } else if (clonedBanner) {
      clonedBanner.style.display = 'none';
    }
  } else if (clonedBanner) {
    clonedBanner.style.display = 'none';
  }
  onPeritajeItemChange();
}

function getInspectionFormDataFromDOM() {
  const tipo_peritaje = getSelectedPeritajeType();
  const isClientFinal = tipo_peritaje === 'cliente_final';
  const detalles = {};
  document.querySelectorAll('#peritaje-detailed-sections-container .per-item-status').forEach((el) => {
    detalles[el.dataset.key] = el.value;
  });
  const observacionesPiezas = {};
  document.querySelectorAll('#peritaje-detailed-sections-container .per-item-obs').forEach((el) => {
    const txt = (el.value || '').trim();
    if (txt) observacionesPiezas[el.dataset.key] = txt;
  });

  const costosEconomicos = isClientFinal
    ? { mecanica: 0, latoneria: 0, llantas: 0, otros: 0, notas: '' }
    : {
        mecanica: parseCurrencyInput(document.getElementById('per-cost-mecanica')?.value),
        latoneria: parseCurrencyInput(document.getElementById('per-cost-latoneria')?.value),
        llantas: parseCurrencyInput(document.getElementById('per-cost-llantas')?.value),
        otros: parseCurrencyInput(document.getElementById('per-cost-otros')?.value),
        notas: (document.getElementById('per-cost-notes')?.value || '').trim()
      };

  return {
    tipo_peritaje,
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
  const isClientFinal = inspData.tipo_peritaje === 'cliente_final';
  const banner = document.getElementById('peritaje-live-score-banner');
  if (!banner) return;
  const rutaNote =
    sc.pruebaRuta === 'NO'
      ? `<div style="font-size:11.5px; color:#fcd34d; font-weight:700;">Prueba de ruta: No realizada (sin evaluación dinámica de motor y caja)</div>`
      : `<div style="font-size:11.5px; color:#cbd5e1;">Llantas promedio: <strong style="color:${sc.llantasInfo.color};">${sc.llantasPct}% (${sc.llantasInfo.label})</strong></div>`;

  const rightBlock = isClientFinal
    ? `<div style="text-align:right;">
         <div style="font-size:11px; color:var(--text-muted); text-transform:uppercase; font-weight:700;">Formato Comercial</div>
         <div style="font-size:14px; font-weight:800; color:#34d399;">Cliente Final (Sin costos internos)</div>
       </div>`
    : `<div style="text-align:right;">
         <div style="font-size:11.5px; color:var(--text-muted);">Total Costos Estimados</div>
         <div style="font-size:22px; font-weight:800; color:#fcd34d;">${formatCOP(sc.totalManualCost)}</div>
       </div>`;

  banner.innerHTML = `
    <div>
      <div style="font-size:11.5px; color:var(--text-muted); text-transform:uppercase; font-weight:700;">Puntaje General</div>
      <div style="font-size:24px; font-weight:900; color:${getScoreBarColor(sc.generalPct)};">${sc.generalPct}% — ${sc.escalaLabel}</div>
      ${rutaNote}
    </div>
    ${rightBlock}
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
  const tLabel = getInspectionType(latest) === 'cliente_final' ? 'Cliente Final' : 'Previo Compra';
  alertBox.style.display = 'flex';
  alertBox.innerHTML = `
    <span>ℹ️ Esta placa ya tiene <strong>${matches.length} peritaje(s)</strong> (último: ${tLabel}, ${escapeHtml(f)} • Puntaje ${latest.total_score || 0}%).</span>
    <button type="button" class="btn btn-outline btn-sm" onclick="openPeritajeModal('${latest.id}', ${isInspectionFrozen(latest)})">Ver registro</button>
  `;
}

// Selector rápido de Prospectos de Compra (sin previo) + Vehículos en Inventario (sin cliente_final)
function populatePeritajeSourceVehiclesSelect() {
  const sel = document.getElementById('per-source-vehicle-select');
  if (!sel) return;

  const invSinClienteFinal = (State.vehicles || []).filter((v) => {
    if (v.status === 'ANULADO') return false;
    return findInspectionsByPlate(v.plate, 'cliente_final').length === 0;
  });
  const prospSinPrevio = (State.prospects || []).filter((p) => {
    if (p.type !== 'COMPRA') return false;
    return !p.plate || findInspectionsByPlate(p.plate, 'previo_compra').length === 0;
  });

  let html = `<option value="">-- Ingresar placa manual o elegir vehículo --</option>`;
  if (invSinClienteFinal.length > 0) {
    html += `<optgroup label="Inventario (Crear Peritaje Cliente Final)">`;
    invSinClienteFinal.forEach((v) => {
      const hasPrev = findInspectionsByPlate(v.plate, 'previo_compra').length > 0;
      html += `<option value="VEHICLE:${v.id}">[Inventario] ${escapeHtml(v.plate)} — ${escapeHtml([v.brand, v.model].filter(Boolean).join(' '))}${hasPrev ? ' (Clonar desde Previo)' : ''}</option>`;
    });
    html += `</optgroup>`;
  }
  if (prospSinPrevio.length > 0) {
    html += `<optgroup label="Prospectos de Compra (Crear Peritaje Previo)">`;
    prospSinPrevio.forEach((p) => {
      html += `<option value="PROSPECT:${p.id}">[Prospecto] ${escapeHtml(p.plate || 'S/P')} — ${escapeHtml(p.vehicle_info || '')}</option>`;
    });
    html += `</optgroup>`;
  }
  sel.innerHTML = html;
}

function onPeritajeSourceVehicleSelected(val) {
  if (!val) return;
  const [kind, id] = val.split(':');
  const tipoEl = document.getElementById('per-tipo-peritaje');
  if (kind === 'VEHICLE') {
    const v = (State.vehicles || []).find((x) => x.id === id);
    if (!v) return;
    document.getElementById('per-vehicle-link-id').value = v.id;
    document.getElementById('per-prospect-link-id').value = '';
    document.getElementById('per-plate').value = v.plate || '';
    document.getElementById('per-model').value = [v.brand, v.model, v.year].filter(Boolean).join(' ');
    document.getElementById('per-mileage').value = v.mileage ? formatNumberWithDots(v.mileage) : '';
    if (v.buyer_contact_id) populateContactSelect('per-contact-id', v.buyer_contact_id, '', '-- Contacto opcional --');
    if (tipoEl) tipoEl.value = 'cliente_final';
    applyPeritajeTypeUI('cliente_final');
    const prev = findInspectionsByPlate(v.plate, 'previo_compra')[0];
    if (prev) {
      applyClonedBaseFromPrevio(prev, false);
    }
  } else if (kind === 'PROSPECT') {
    const p = (State.prospects || []).find((x) => x.id === id);
    if (!p) return;
    document.getElementById('per-prospect-link-id').value = p.id;
    document.getElementById('per-vehicle-link-id').value = '';
    document.getElementById('per-plate').value = p.plate || '';
    document.getElementById('per-model').value = p.vehicle_info || '';
    if (p.contact_id) populateContactSelect('per-contact-id', p.contact_id, '', '-- Contacto opcional --');
    if (tipoEl) tipoEl.value = 'previo_compra';
    applyPeritajeTypeUI('previo_compra');
    const clonedBanner = document.getElementById('peritaje-cloned-banner');
    if (clonedBanner) clonedBanner.style.display = 'none';
  }
  checkDuplicatePlateInPeritajeModal();
  onPeritajeItemChange();
}

function openPeritajeModal(inspectionId = null, forceReadOnly = false, prefill = null) {
  const form = document.getElementById('form-peritaje');
  if (form) form.reset();

  const existing = inspectionId ? getInspectionById(inspectionId) : null;
  const isFrozen = existing ? isInspectionFrozen(existing) : false;
  const canEdit = existing
    ? canEditInspection(existing)
    : !(typeof isInvestorRole === 'function' && isInvestorRole());
  const isReadOnly = Boolean(forceReadOnly || isFrozen || !canEdit);

  const tipo = existing
    ? getInspectionType(existing)
    : prefill?.tipo_peritaje === 'cliente_final'
    ? 'cliente_final'
    : 'previo_compra';

  const tipoEl = document.getElementById('per-tipo-peritaje');
  if (tipoEl) {
    tipoEl.value = tipo;
    tipoEl.disabled = Boolean(existing || prefill?.lockType || isReadOnly);
  }
  applyPeritajeTypeUI(tipo);

  const clonedBanner = document.getElementById('peritaje-cloned-banner');
  if (clonedBanner) clonedBanner.style.display = 'none';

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

  // Clonación inteligente: si estamos creando un Cliente Final y existe Previo de Compra, precargar datos técnicos sin costos
  const cloneSource =
    !existing && tipo === 'cliente_final'
      ? (prefill?.cloneFromInspectionId ? getInspectionById(prefill.cloneFromInspectionId) : null) ||
        (prefill?.plate ? findInspectionsByPlate(prefill.plate, 'previo_compra')[0] : null)
      : null;

  const d = existing?.inspection_data || cloneSource?.inspection_data || {};
  const ce = tipo === 'cliente_final' ? {} : (d.costosEconomicos || {});
  document.getElementById('per-tipo-tapiceria').value = d.tipoTapiceria || 'Tela';
  document.getElementById('per-fecha').value = existing ? (d.fecha || getTodayISO()) : getTodayISO();
  document.getElementById('per-veredicto').value = d.veredicto || 'Bueno';
  document.getElementById('per-observaciones').value = d.observaciones || '';

  document.getElementById('per-cost-mecanica').value = ce.mecanica ? formatNumberWithDots(ce.mecanica) : '';
  document.getElementById('per-cost-latoneria').value = ce.latoneria ? formatNumberWithDots(ce.latoneria) : '';
  document.getElementById('per-cost-llantas').value = ce.llantas ? formatNumberWithDots(ce.llantas) : '';
  document.getElementById('per-cost-otros').value = ce.otros ? formatNumberWithDots(ce.otros) : '';
  document.getElementById('per-cost-notes').value = ce.notas || '';

  if (cloneSource && clonedBanner) {
    clonedBanner.style.display = 'block';
  }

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
  const existing = id ? getInspectionById(id) : null;
  if (existing) {
    if (isInspectionFrozen(existing)) {
      showToast('Este Peritaje Previo está congelado como respaldo histórico y no puede modificarse.', 'warning');
      return;
    }
    if (!canEditInspection(existing)) {
      showToast('No tienes permiso para editar este peritaje (solo lectura).', 'warning');
      return;
    }
    // Alerta sin bloqueo cuando el peritaje ya fue guardado/editado anteriormente
    const confirmedEdit = confirm(
      'Atención: este peritaje ya fue editado anteriormente. ¿Estás seguro de que deseas guardar estas modificaciones?'
    );
    if (!confirmedEdit) return;
  }

  const tipo_peritaje = getSelectedPeritajeType();
  const isClientFinal = tipo_peritaje === 'cliente_final';
  const linkedProspectId = document.getElementById('per-prospect-link-id').value;
  const linkedVehicleId = document.getElementById('per-vehicle-link-id').value;
  const plate = document.getElementById('per-plate').value.toUpperCase().trim();
  const vehicle_model = document.getElementById('per-model').value.trim();
  const mileage = parseCurrencyInput(document.getElementById('per-mileage').value);
  const contact_id = document.getElementById('per-contact-id').value || null;
  const inspection_data = getInspectionFormDataFromDOM();
  const sc = calculateInspectionScores(inspection_data);

  const editorName = State.profile?.full_name || State.user.email || 'Usuario';
  const nowIso = new Date().toISOString();
  if (existing) {
    inspection_data.last_edited_by = State.user.id;
    inspection_data.last_edited_by_name = editorName;
    inspection_data.last_edited_at = nowIso;
    inspection_data.edit_count = (Number(existing.inspection_data?.edit_count) || 0) + 1;
  }

  const payload = {
    ...(id ? {} : { owner_id: State.user.id }),
    plate,
    vehicle_model,
    mileage,
    contact_id,
    tipo_peritaje,
    is_locked: false,
    inspection_data,
    total_score: sc.generalPct,
    estimated_repairs: isClientFinal ? 0 : sc.totalManualCost,
    status: 'REALIZADO'
  };

  const res = id
    ? await sb.from('inspections').update(payload).eq('id', id).select().single()
    : await sb.from('inspections').insert(payload).select().single();

  if (res.error || !res.data) {
    reportSupabaseError(res.error || 'Error guardando peritaje', 'guardar el peritaje');
    return;
  }

  if (existing) {
    const matchedVehForAudit =
      (linkedVehicleId ? (State.vehicles || []).find((v) => v.id === linkedVehicleId) : null) ||
      (State.vehicles || []).find((v) => normalizePlate(v.plate) === normalizePlate(plate));
    await logAudit(
      'PERITAJE_EDITADO',
      matchedVehForAudit?.id || null,
      `Peritaje (${tipo_peritaje}) de ${plate} modificado por ${editorName}`,
      {
        inspection_id: res.data.id,
        plate,
        tipo_peritaje,
        edited_by_user_id: State.user.id,
        edited_by_name: editorName,
        edited_by_email: State.user.email || '',
        edited_at: nowIso,
        edit_count: inspection_data.edit_count
      }
    );
  }

  // Enlazar al Prospecto de Compra solo si es Peritaje Previo
  if (!isClientFinal && linkedProspectId) {
    await sb.from('prospects').update({ inspection_id: res.data.id }).eq('id', linkedProspectId);
  }

  // Enlazar al Vehículo en Inventario SOLO si es Peritaje Cliente Final
  if (isClientFinal) {
    if (linkedVehicleId) {
      await sb.from('vehicles').update({ inspection_id: res.data.id }).eq('id', linkedVehicleId);
    } else {
      const matchingVeh = (State.vehicles || []).find(
        (v) => v.status !== 'ANULADO' && normalizePlate(v.plate) === normalizePlate(plate)
      );
      if (matchingVeh) {
        await sb.from('vehicles').update({ inspection_id: res.data.id }).eq('id', matchingVeh.id);
      }
    }
  }

  await loadAllFromSupabase(true);
  closeModal('modal-peritaje');
  showToast(`Peritaje (${isClientFinal ? 'Cliente Final' : 'Previo Compra'}) de ${plate} guardado`);
}

// ============================================================================
// VISTA PREVIA VISUAL DE LA HOJA FINAL DE PERITAJE PARA INVENTARIO (SOLO LECTURA, SIN PDF)
// ============================================================================
function openPeritajeQuickPreviewModal(inspectionId) {
  const insp = getInspectionById(inspectionId);
  if (!insp) return;

  const bodyEl = document.getElementById('peritaje-quick-preview-body');
  if (!bodyEl) return;

  const docHtml = buildPeritajeDocumentHTML(insp, false);
  bodyEl.innerHTML = '';

  const iframe = document.createElement('iframe');
  iframe.title = `Vista previa peritaje ${insp.plate || ''}`;
  iframe.style.width = '100%';
  iframe.style.height = '76vh';
  iframe.style.border = '1px solid var(--border-color)';
  iframe.style.borderRadius = '8px';
  iframe.style.background = '#f1f5f9';
  iframe.setAttribute('sandbox', 'allow-same-origin');
  iframe.srcdoc = docHtml;
  bodyEl.appendChild(iframe);

  document.getElementById('modal-peritaje-quick-preview')?.classList.add('open');
}

// ============================================================================
// PLANTILLA VISUAL COMPLETA DE LA HOJA TÉCNICA DE PERITAJE (v21 ADAPTADA A SUPABASE)
// - includePrintBar = true  → Módulo Peritajes (con botón Imprimir / Guardar PDF)
// - includePrintBar = false → Vista previa de Solo Lectura en Inventario (sin PDF)
// ============================================================================
function buildPeritajeDocumentHTML(insp, includePrintBar = true) {

  const isClientFinal = getInspectionType(insp) === 'cliente_final';
  const d = insp.inspection_data || {};
  const detalles = d.detalles || {};
  const obsPiezas = d.observacionesPiezas || {};
  const ce = isClientFinal ? {} : (d.costosEconomicos || {});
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
      ${includePrintBar ? `
      <div class="no-print-bar">
        <span><strong>CARTECH AUTOMÓVILES</strong> — Hoja Técnica de Peritaje</span>
        <div style="display:flex; gap:8px;">
          <button class="btn-print" onclick="window.print()">Imprimir / Guardar PDF</button>
          <button class="btn-print" style="background:#475569;" onclick="window.close()">Cerrar</button>
        </div>
      </div>` : ''}

      <div class="page">
        <div class="header-row">
          ${getCartechLogoPrintHTML()}
          <div style="text-align:center;">
            <div style="font-size:17px; font-weight:900; color:#003893;">HOJA TÉCNICA DE PERITAJE E INSPECCIÓN VEHICULAR</div>
            <div style="font-size:11px; font-weight:800; color:${isClientFinal ? '#047857' : '#b45309'}; margin-top:2px;">${isClientFinal ? 'PERITAJE COMERCIAL — CLIENTE FINAL' : 'PERITAJE PREVIO DE COMPRA (USO INTERNO)'}</div>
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
            <div class="info-card-title">${isClientFinal ? '2. Información Comercial y Veredicto' : '2. Contacto y Resumen Económico'}</div>
            <div class="info-grid">
              <div class="info-item"><span>${isClientFinal ? 'Comercializadora / Cliente' : 'Propietario / Contacto'}</span><strong>${escapeHtml(contact?.name || 'Cartech Automóviles')}</strong></div>
              <div class="info-item"><span>Teléfono</span><strong>${escapeHtml(contact?.phone || '-')}</strong></div>
              ${isClientFinal ? `
              <div class="info-item"><span>Calificación Global</span><strong style="color:${genColor};">${sc.generalPct}% (${sc.escalaLabel})</strong></div>
              <div class="info-item"><span>Estado Llantas</span><strong style="color:${llInfo.color};">${sc.llantasPct}% (${llInfo.label})</strong></div>
              <div class="info-item"><span>Evaluación Dinámica</span><strong>${pruebaRuta === 'SI' ? 'Prueba de ruta OK' : 'Inspección estática'}</strong></div>
              <div class="info-item"><span>Veredicto Cartech</span><strong style="color:${genColor};">${escapeHtml(d.veredicto || 'Bueno')}</strong></div>
              ` : `
              <div class="info-item"><span>Mecánica / Latonería</span><strong>${formatCOP(ce.mecanica || 0)} / ${formatCOP(ce.latoneria || 0)}</strong></div>
              <div class="info-item"><span>Llantas / Otros</span><strong>${formatCOP(ce.llantas || 0)} / ${formatCOP(ce.otros || 0)}</strong></div>
              <div class="info-item"><span>Total Costo Daños</span><strong style="color:#d97706;">${formatCOP(totalCostoFinal)}</strong></div>
              <div class="info-item"><span>Veredicto Cartech</span><strong style="color:${genColor};">${escapeHtml(d.veredicto || 'Bueno')}</strong></div>
              `}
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
              ${isClientFinal ? '' : `
              <tr style="background:#003893; color:#fff; font-weight:900;">
                <td colspan="3" style="padding:7px 8px; text-align:right;">TOTAL COSTO ESTIMADO DE DAÑOS / ALISTAMIENTO:</td>
                <td style="padding:7px 8px; text-align:right; font-size:13px;">${formatCOP(totalCostoFinal)}</td>
              </tr>`}
            </tbody>
          </table>
        </div>

        <div class="obs-box">
          <strong style="color:#003893; text-transform:uppercase;">${isClientFinal ? 'Observaciones Técnicas:' : 'Observaciones Técnicas y Económicas:'}</strong>
          <div style="margin-top:3px; color:#1e293b;">
            ${escapeHtml(d.observaciones || 'Vehículo inspeccionado bajo estándares técnicos de Cartech Automóviles.')}
            ${!isClientFinal && ce.notas ? ` • Nota económica: ${escapeHtml(ce.notas)}` : ''}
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

  return printHtml;
}

function printPeritajePDF(inspectionId) {
  const insp = getInspectionById(inspectionId);
  if (!insp) return;
  const printHtml = buildPeritajeDocumentHTML(insp, true);
  const win = window.open('', '_blank');
  if (win) {
    win.document.open();
    win.document.write(printHtml);
    win.document.close();
  }
}

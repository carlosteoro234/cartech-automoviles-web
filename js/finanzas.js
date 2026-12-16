// ============================================================================
// MOTOR FINANCIERO FLEXIBLE (`finanzas.js`): SOCIOS, CAPITAL, LIQUIDEZ Y GASTOS
// ============================================================================
function calculateVehicleFinancials(veh) {
  if (!veh) return null;
  const participants = (State.vehicle_participants || []).filter((p) => p.vehicle_id === veh.id);
  const allExpenses = (State.vehicle_expenses || []).filter((e) => e.vehicle_id === veh.id);
  // Solo los gastos APROBADOS suman al costo total y al capital invertido
  const expenses = allExpenses.filter((e) => e.approval_status === 'APROBADO');
  const pendingExpenses = allExpenses.filter((e) => e.approval_status === 'PENDIENTE');

  const precioCompra = Number(veh.purchase_price) || 0;
  const totalGastos = expenses.reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
  const costoTotal = precioCompra + totalGastos;

  const capitalCompraCarlos = Number(veh.own_capital) || 0;
  const capitalPorSocioMap = {};
  const pctPorSocioMap = {};

  participants.forEach((p) => {
    const cap = Number(p.capital_amount) || 0;
    const pct = Number(p.profit_percentage) || 0;
    capitalPorSocioMap[p.contact_id] = (capitalPorSocioMap[p.contact_id] || 0) + cap;
    pctPorSocioMap[p.contact_id] = (pctPorSocioMap[p.contact_id] || 0) + pct;
  });

  let gastosPagadosPorCarlos = 0;
  let gastosPagadosPorSocios = 0;

  expenses.forEach((e) => {
    const amt = Number(e.amount) || 0;
    if (e.paid_by_type === 'SOCIO' && e.participant_contact_id) {
      gastosPagadosPorSocios += amt;
      capitalPorSocioMap[e.participant_contact_id] =
        (capitalPorSocioMap[e.participant_contact_id] || 0) + amt;
    } else {
      gastosPagadosPorCarlos += amt;
    }
  });

  const capitalTotalCarlosEnVehiculo = capitalCompraCarlos + gastosPagadosPorCarlos;
  const capitalTotalSociosEnVehiculo = Object.values(capitalPorSocioMap).reduce((a, b) => a + b, 0);

  const esVendido = veh.status === 'VENDIDO';
  const esAnulado = veh.status === 'ANULADO';
  const precioReferenciaVenta = Number(veh.sale_price) || Number(veh.published_price) || 0;
  const gananciaNeta = esAnulado ? 0 : precioReferenciaVenta - costoTotal;

  const gananciaPorSocioMap = {};
  let totalPctSocios = 0;
  Object.entries(pctPorSocioMap).forEach(([cid, pct]) => {
    totalPctSocios += pct;
    gananciaPorSocioMap[cid] = gananciaNeta * (pct / 100);
  });

  const totalPagosSocios = Object.values(gananciaPorSocioMap).reduce((a, b) => a + b, 0);
  const miPorcentaje = Math.max(0, 100 - totalPctSocios);
  const miGananciaNeta = gananciaNeta - totalPagosSocios;

  return {
    precioCompra,
    totalGastos,
    costoTotal,
    capitalCompraCarlos,
    gastosPagadosPorCarlos,
    gastosPagadosPorSocios,
    capitalTotalCarlosEnVehiculo,
    capitalTotalSociosEnVehiculo,
    capitalPorSocioMap,
    pctPorSocioMap,
    gananciaPorSocioMap,
    precioReferenciaVenta,
    gananciaNeta,
    totalPagosSocios,
    miPorcentaje,
    miGananciaNeta,
    esVendido,
    esAnulado,
    participants,
    expenses,
    allExpenses,
    pendingExpenses
  };
}

function getPartnerContacts() {
  const linkedIds = new Set([
    ...(State.vehicle_participants || []).map((p) => p.contact_id),
    ...(State.partner_movements || []).map((m) => m.contact_id)
  ]);
  return (State.contacts || []).filter(
    (c) =>
      linkedIds.has(c.id) ||
      (Array.isArray(c.tags) &&
        (c.tags.includes('Inversionista') || c.tags.includes('Socio de Negocio')))
  );
}

function calculateGlobalCapitalBreakdown(targetMonth = null) {
  const activeMonth = targetMonth || getCurrentMonthYYYYMM();
  let capitalTotalInvertidoGlobal = 0;
  let capitalInvertidoPropioCarlos = 0;
  let capitalInvertidoTotalSocios = 0;
  let carrosActivosCarlos = 0;
  let gananciasNetasCarlosMes = 0;
  let reembolsosCarlosMes = 0;
  let carrosVendidosMes = 0;
  const monthlyHistoryMap = {};

  const partnerContacts = getPartnerContacts();
  const socioStats = {};

  partnerContacts.forEach((c) => {
    const isInv = Array.isArray(c.tags) && c.tags.includes('Inversionista');
    const movs = (State.partner_movements || []).filter((m) => m.contact_id === c.id);
    const gananciasPagadas = movs
      .filter((m) => m.movement_type === 'PAGO_UTILIDAD')
      .reduce((acc, m) => acc + (Number(m.amount) || 0), 0);

    socioStats[c.id] = {
      contact: c,
      isInvestor: isInv,
      capitalBase: isInv ? Number(c.capital_base) || 0 : 0,
      capitalActivo: 0,
      capitalDisponible: isInv ? Number(c.capital_base) || 0 : 0,
      carrosActivos: 0,
      carrosVendidos: 0,
      gananciaAcumuladaVendidos: 0,
      gananciasPagadas,
      gananciasPorPagar: 0
    };
  });

  (State.vehicles || []).forEach((v) => {
    if (v.status === 'ANULADO') return;
    const fin = calculateVehicleFinancials(v);
    const isSold = v.status === 'VENDIDO';

    if (!isSold) {
      capitalTotalInvertidoGlobal += fin.costoTotal;
      capitalInvertidoPropioCarlos += fin.capitalTotalCarlosEnVehiculo;
      capitalInvertidoTotalSocios += fin.capitalTotalSociosEnVehiculo;
      if (fin.capitalTotalCarlosEnVehiculo > 0) carrosActivosCarlos++;

      Object.entries(fin.capitalPorSocioMap).forEach(([cid, monto]) => {
        if (socioStats[cid]) socioStats[cid].capitalActivo += monto;
      });
    } else {
      const soldMonth = String(v.sold_at || v.purchased_at || v.created_at || getTodayISO()).slice(0, 7);
      if (!monthlyHistoryMap[soldMonth]) {
        monthlyHistoryMap[soldMonth] = {
          month: soldMonth,
          carrosVendidos: 0,
          gananciaCarlos: 0,
          gananciaSocios: 0,
          utilidadTotal: 0
        };
      }
      monthlyHistoryMap[soldMonth].carrosVendidos++;
      monthlyHistoryMap[soldMonth].gananciaCarlos += fin.miGananciaNeta;
      monthlyHistoryMap[soldMonth].gananciaSocios += fin.totalPagosSocios;
      monthlyHistoryMap[soldMonth].utilidadTotal += fin.gananciaNeta;

      if (soldMonth === activeMonth) {
        carrosVendidosMes++;
        gananciasNetasCarlosMes += fin.miGananciaNeta;
        reembolsosCarlosMes += fin.capitalTotalCarlosEnVehiculo;
      }
    }

    partnerContacts.forEach((c) => {
      const capEnCarro = fin.capitalPorSocioMap[c.id] || 0;
      const ganEnCarro = fin.gananciaPorSocioMap[c.id] || 0;
      const pctEnCarro = fin.pctPorSocioMap[c.id] || 0;
      if (capEnCarro > 0 || pctEnCarro > 0 || ganEnCarro !== 0) {
        if (isSold) {
          socioStats[c.id].carrosVendidos++;
          socioStats[c.id].gananciaAcumuladaVendidos += ganEnCarro;
        } else {
          socioStats[c.id].carrosActivos++;
        }
      }
    });
  });

  Object.values(socioStats).forEach((st) => {
    st.capitalDisponible = st.isInvestor ? st.capitalBase - st.capitalActivo : 0;
    st.gananciasPorPagar = Math.max(0, st.gananciaAcumuladaVendidos - st.gananciasPagadas);
  });

  const liquidezTotalDisponible = (State.money_locations || []).reduce(
    (acc, loc) => acc + (Number(loc.balance) || 0),
    0
  );

  return {
    activeMonth,
    capitalTotalInvertidoGlobal,
    capitalInvertidoPropioCarlos,
    capitalInvertidoTotalSocios,
    carrosActivosCarlos,
    gananciasNetasCarlosMes,
    reembolsosCarlosMes,
    carrosVendidosMes,
    monthlyHistoryMap,
    socioStats,
    liquidezTotalDisponible
  };
}

function resetSociosMonthToCurrent() {
  const el = document.getElementById('filter-socios-mes');
  if (el) el.value = getCurrentMonthYYYYMM();
  renderPartnersSheet();
}

function selectSociosHistoryMonth(ym) {
  const el = document.getElementById('filter-socios-mes');
  if (el && ym) el.value = ym;
  renderPartnersSheet();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderPartnersSheet() {
  const mesEl = document.getElementById('filter-socios-mes');
  const currentMonth = getCurrentMonthYYYYMM();
  if (mesEl && !mesEl.value) mesEl.value = currentMonth;
  const selectedMonth = mesEl?.value || currentMonth;
  const monthLabel = formatMonthLabelES(selectedMonth);

  const cap = calculateGlobalCapitalBreakdown(selectedMonth);
  let totalPorPagar = 0;
  let totalPagado = 0;
  Object.values(cap.socioStats).forEach((st) => {
    totalPorPagar += st.gananciasPorPagar;
    totalPagado += st.gananciasPagadas;
  });

  const kpisEl = document.getElementById('socios-kpis');
  if (kpisEl) {
    kpisEl.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label"><span>Capital Total Invertido (Activo)</span></div>
        <div class="kpi-value">${formatCOP(cap.capitalTotalInvertidoGlobal)}</div>
        <div class="kpi-sub">Carlos: ${formatCOP(cap.capitalInvertidoPropioCarlos)} • Socios: ${formatCOP(cap.capitalInvertidoTotalSocios)}</div>
      </div>
      <div class="kpi-card kpi-green">
        <div class="kpi-label"><span>Ganancias Netas Carlos (${escapeHtml(monthLabel)})</span></div>
        <div class="kpi-value" style="color:#34d399;">${formatCOP(cap.gananciasNetasCarlosMes)}</div>
        <div class="kpi-sub">${cap.carrosVendidosMes} vendido(s) • Reembolsos aparte: ${formatCOP(cap.reembolsosCarlosMes)}</div>
      </div>
      <div class="kpi-card kpi-amber">
        <div class="kpi-label"><span>Ganancias por Pagar a Socios</span></div>
        <div class="kpi-value" style="color:#fcd34d;">${formatCOP(totalPorPagar)}</div>
        <div class="kpi-sub">Ya liquidadas / pagadas: ${formatCOP(totalPagado)}</div>
      </div>
    `;
  }

  // Tarjetas de desglose
  const cardsEl = document.getElementById('socios-capital-breakdown');
  if (cardsEl) {
    let html = `
      <div class="partner-capital-card is-carlos" style="gap:6px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="font-size:12px; font-weight:700; color:#60a5fa; text-transform:uppercase;">Capital Propio (Carlos)</span>
          <span class="badge condicion-nuevo">${cap.carrosActivosCarlos} carros</span>
        </div>
        <div style="font-size:20px; font-weight:800; color:#f8fafc;">${formatCOP(cap.capitalInvertidoPropioCarlos)}</div>
        <div style="font-size:11.5px; color:var(--text-muted);">Dinero libre: <strong style="color:#34d399;">${formatCOP(cap.liquidezTotalDisponible)}</strong></div>
        <div style="display:flex; justify-content:space-between; font-size:11.5px; background:rgba(59,130,246,0.12); padding:5px 8px; border-radius:6px;">
          <span style="color:#bfdbfe;">Ganancias (${escapeHtml(monthLabel)}):</span>
          <strong style="color:#38bdf8;">${formatCOP(cap.gananciasNetasCarlosMes)}</strong>
        </div>
      </div>
    `;

    Object.values(cap.socioStats).forEach((st) => {
      const c = st.contact;
      const dispColor = st.capitalDisponible >= 0 ? '#34d399' : '#f87171';
      if (st.isInvestor) {
        html += `
          <div class="partner-capital-card" style="gap:6px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span style="font-size:13.5px; font-weight:700; color:#f8fafc;">${escapeHtml(c.name)}</span>
              <span class="badge status-publicado">Inversionista</span>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:12px; color:#cbd5e1;">
              <span>Capital Base Total:</span><strong>${formatCOP(st.capitalBase)}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:12px; color:#cbd5e1;">
              <span>Invertido (${st.carrosActivos} activos):</span><strong style="color:#fcd34d;">${formatCOP(st.capitalActivo)}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:13px; border-top:1px solid var(--border-color); padding-top:5px;">
              <span>Capital Disponible:</span><strong style="color:${dispColor};">${formatCOP(st.capitalDisponible)}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:11.5px; background:rgba(16,185,129,0.08); padding:5px 8px; border-radius:6px;">
              <span style="color:#a7f3d0;">Ganancias por Pagar:</span>
              <strong style="color:${st.gananciasPorPagar > 0 ? '#34d399' : '#94a3b8'};">${formatCOP(st.gananciasPorPagar)}</strong>
            </div>
          </div>
        `;
      } else {
        html += `
          <div class="partner-capital-card" style="gap:6px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span style="font-size:13.5px; font-weight:700; color:#f8fafc;">${escapeHtml(c.name)}</span>
              <span class="badge status-compra">Socio Negocio</span>
            </div>
            <div style="font-size:19px; font-weight:700; color:#fcd34d;">${formatCOP(st.capitalActivo)}</div>
            <div style="font-size:11.5px; color:var(--text-muted);">Activos: ${st.carrosActivos} • Por pagar: <strong style="color:#34d399;">${formatCOP(st.gananciasPorPagar)}</strong></div>
          </div>
        `;
      }
    });
    cardsEl.innerHTML = html;
  }

  // Tabla de Socios
  const tbody = document.getElementById('partners-db-tbody');
  if (tbody) {
    const rows = Object.values(cap.socioStats);
    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:24px; color:var(--text-muted);">No hay contactos etiquetados como <strong>Inversionista</strong> o <strong>Socio de Negocio</strong>. Agrégalos desde el botón "+ Agregar Socio".</td></tr>`;
    } else {
      tbody.innerHTML = rows
        .map((st) => {
          const c = st.contact;
          const hasPending = st.gananciasPorPagar > 0;
          const dispColor = st.capitalDisponible >= 0 ? '#34d399' : '#f87171';
          return `
            <tr>
              <td>
                <div style="font-weight:700; color:#f8fafc;">${escapeHtml(c.name)}</div>
                <div style="font-size:11.5px; color:var(--text-muted);">${escapeHtml(c.phone || '')}</div>
              </td>
              <td><span class="badge ${st.isInvestor ? 'status-publicado' : 'status-compra'}">${st.isInvestor ? 'Inversionista' : 'Socio Negocio'}</span></td>
              <td style="font-weight:700;">${st.isInvestor ? formatCOP(st.capitalBase) : '<span style="color:var(--text-muted);">N/A</span>'}</td>
              <td>
                <div style="font-weight:700; color:#fcd34d;">${formatCOP(st.capitalActivo)}</div>
                <div style="font-size:11px; color:var(--text-muted);">${st.carrosActivos} activos • ${st.carrosVendidos} vendidos</div>
              </td>
              <td style="font-weight:800; color:${st.isInvestor ? dispColor : 'var(--text-muted)'};">${st.isInvestor ? formatCOP(st.capitalDisponible) : 'N/A'}</td>
              <td>
                <div style="font-weight:800; color:${hasPending ? '#34d399' : '#94a3b8'};">${formatCOP(st.gananciasPorPagar)}</div>
                <div style="font-size:11px; color:var(--text-muted);">Pagado: ${formatCOP(st.gananciasPagadas)}</div>
              </td>
              <td>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                  ${st.isInvestor ? `<button class="btn btn-outline btn-sm" onclick="openPartnerCapitalMovModal('${c.id}')">± Base</button>` : ''}
                  <button class="btn ${hasPending ? 'btn-success' : 'btn-outline'} btn-sm" ${hasPending ? '' : 'disabled'} onclick="openPartnerProfitPayModal('${c.id}')">Liquidar</button>
                  <button class="btn btn-outline btn-sm" onclick="openDirectoryModal('${c.id}')">Editar</button>
                </div>
              </td>
            </tr>
          `;
        })
        .join('');
    }
  }

  // Historial Mensual
  const histTbody = document.getElementById('socios-monthly-history-tbody');
  if (histTbody) {
    const months = Object.values(cap.monthlyHistoryMap).sort((a, b) => b.month.localeCompare(a.month));
    histTbody.innerHTML =
      months.length === 0
        ? `<tr><td colspan="6" style="text-align:center; padding:18px; color:var(--text-muted);">Sin ventas cerradas todavía.</td></tr>`
        : months
            .map(
              (m) => `
              <tr style="${m.month === selectedMonth ? 'background:rgba(59,130,246,0.12);' : ''}">
                <td style="font-weight:700;">${escapeHtml(formatMonthLabelES(m.month))} ${m.month === currentMonth ? '<span class="badge status-vendido">Actual</span>' : ''}</td>
                <td>${m.carrosVendidos}</td>
                <td style="font-weight:700; color:#38bdf8;">${formatCOP(m.gananciaCarlos)}</td>
                <td style="font-weight:700; color:#fcd34d;">${formatCOP(m.gananciaSocios)}</td>
                <td style="font-weight:800; color:#34d399;">${formatCOP(m.utilidadTotal)}</td>
                <td><button class="btn ${m.month === selectedMonth ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="selectSociosHistoryMonth('${m.month}')">${m.month === selectedMonth ? 'Viendo' : 'Ver mes'}</button></td>
              </tr>
            `
            )
            .join('');
  }

  // Tabla Financiera por Vehículo (Costo Total, Capital Carlos/Socios y Ganancia Neta — exclusivo de Finanzas y Socios)
  const vehFinTbody = document.getElementById('socios-vehicles-financial-tbody');
  if (vehFinTbody) {
    const activeAndSold = (State.vehicles || []).filter((v) => v.status !== 'ANULADO');
    vehFinTbody.innerHTML =
      activeAndSold.length === 0
        ? `<tr><td colspan="7" style="text-align:center; padding:18px; color:var(--text-muted);">Sin vehículos registrados.</td></tr>`
        : activeAndSold
            .map((v) => {
              const fin = calculateVehicleFinancials(v);
              const valInfo = getVehicleValidatorInfo(v);
              return `
                <tr>
                  <td>
                    <div style="font-weight:700; color:#f8fafc;">${escapeHtml(v.plate)} — ${escapeHtml([v.brand, v.model].filter(Boolean).join(' '))}</div>
                    <div style="font-size:11px; color:var(--text-muted);">Validador: ${escapeHtml(valInfo.label)}</div>
                  </td>
                  <td><span class="badge ${v.status === 'VENDIDO' ? 'status-vendido' : 'status-publicado'}">${escapeHtml(v.status)}</span></td>
                  <td style="font-weight:700;">${formatCOP(fin.costoTotal)}</td>
                  <td style="font-size:12px;">
                    <div>Carlos: <strong style="color:#38bdf8;">${formatCOP(fin.capitalTotalCarlosEnVehiculo)}</strong></div>
                    <div>Socios: <strong style="color:#fcd34d;">${formatCOP(fin.capitalTotalSociosEnVehiculo)}</strong></div>
                  </td>
                  <td>${formatCOP(fin.precioReferenciaVenta)}</td>
                  <td style="font-weight:800; color:${fin.gananciaNeta >= 0 ? '#34d399' : '#f87171'};">
                    <div>${formatCOP(fin.gananciaNeta)}</div>
                    <div style="font-size:11px; font-weight:600; color:var(--text-muted);">Carlos: ${formatCOP(fin.miGananciaNeta)} • Socios: ${formatCOP(fin.totalPagosSocios)}</div>
                  </td>
                  <td>
                    <div style="display:flex; gap:5px; flex-wrap:wrap;">
                      <button class="btn btn-outline btn-sm" onclick="openVehicleExpensesModal('${v.id}')">Gastos</button>
                      <button class="btn btn-primary btn-sm" onclick="printSettlementPDF('${v.id}')">Liquidación PDF</button>
                    </div>
                  </td>
                </tr>
              `;
            })
            .join('');
  }
}

// ============================================================================
// MOVIMIENTOS DE CAPITAL BASE Y LIQUIDACIÓN DE UTILIDADES (`partner_movements`)
// ============================================================================
function openPartnerCapitalMovModal(contactId) {
  const c = getContactById(contactId);
  if (!c) return;
  document.getElementById('pcap-partner-id').value = c.id;
  document.getElementById('modal-pcap-title').textContent = `Capital Base: ${c.name}`;
  document.getElementById('pcap-fecha').value = getTodayISO();
  document.getElementById('pcap-monto').value = '';
  document.getElementById('pcap-nota').value = '';
  renderPartnerCapitalMovHistory(c.id);
  document.getElementById('modal-partner-capital-mov')?.classList.add('open');
}

function renderPartnerCapitalMovHistory(contactId) {
  const movs = (State.partner_movements || []).filter(
    (m) => m.contact_id === contactId && (m.movement_type === 'AUMENTO_CAPITAL' || m.movement_type === 'RETIRO_CAPITAL')
  );
  const tbody = document.getElementById('pcap-history-tbody');
  if (!tbody) return;
  tbody.innerHTML =
    movs.length === 0
      ? `<tr><td colspan="4" style="text-align:center; padding:14px; color:var(--text-muted);">Sin movimientos registrados.</td></tr>`
      : movs
          .map(
            (m) => `
            <tr>
              <td>${escapeHtml(m.movement_date || '-')}</td>
              <td><span class="badge ${m.movement_type === 'AUMENTO_CAPITAL' ? 'status-vendido' : 'status-alistamiento'}">${m.movement_type === 'AUMENTO_CAPITAL' ? 'Aumento' : 'Retiro'}</span></td>
              <td style="font-weight:700; color:${m.movement_type === 'AUMENTO_CAPITAL' ? '#34d399' : '#f87171'};">${formatCOP(m.amount)}</td>
              <td style="font-size:12px;">${escapeHtml(m.notes || '-')}</td>
            </tr>
          `
          )
          .join('');
}

async function savePartnerCapitalMovement(event) {
  event.preventDefault();
  if (!sb || !State.user) return;
  const contactId = document.getElementById('pcap-partner-id').value;
  const c = getContactById(contactId);
  if (!c) return;

  const tipo = document.getElementById('pcap-tipo').value; // AUMENTO_CAPITAL | RETIRO_CAPITAL
  const amount = parseCurrencyInput(document.getElementById('pcap-monto').value);
  const movement_date = document.getElementById('pcap-fecha').value || getTodayISO();
  const notes = document.getElementById('pcap-nota').value.trim();
  if (amount <= 0) return;

  const { error } = await sb.from('partner_movements').insert({
    owner_id: State.user.id,
    contact_id: contactId,
    movement_type: tipo,
    amount,
    notes,
    movement_date
  });
  if (error) {
    reportSupabaseError(error, 'registrar el movimiento de capital');
    return;
  }

  const currentBase = Number(c.capital_base) || 0;
  const newBase = tipo === 'AUMENTO_CAPITAL' ? currentBase + amount : Math.max(0, currentBase - amount);
  const { error: baseErr } = await sb.from('contacts').update({ capital_base: newBase }).eq('id', contactId);
  if (baseErr) {
    reportSupabaseError(baseErr, 'actualizar el capital base del socio');
    return;
  }

  await loadAllFromSupabase(true);
  document.getElementById('pcap-monto').value = '';
  document.getElementById('pcap-nota').value = '';
  renderPartnerCapitalMovHistory(contactId);
  showToast('Movimiento de Capital Base registrado');
}

function openPartnerProfitPayModal(contactId) {
  const c = getContactById(contactId);
  if (!c) return;
  document.getElementById('ppay-partner-id').value = c.id;
  document.getElementById('modal-ppay-title').textContent = `Liquidar Ganancias: ${c.name}`;
  document.getElementById('ppay-fecha').value = getTodayISO();
  document.getElementById('ppay-nota').value = '';
  populateMoneyLocationsSelect('ppay-money-location', '', true, '-- No mover mis cuentas --');
  renderPartnerProfitPayModalContent(c.id);
  document.getElementById('modal-partner-profit-pay')?.classList.add('open');
}

function renderPartnerProfitPayModalContent(contactId) {
  const cap = calculateGlobalCapitalBreakdown();
  const st = cap.socioStats[contactId] || { gananciaAcumuladaVendidos: 0, gananciasPagadas: 0, gananciasPorPagar: 0 };
  const hasPending = st.gananciasPorPagar > 0;

  const kpis = document.getElementById('ppay-summary-kpis');
  if (kpis) {
    kpis.innerHTML = `
      <div class="kpi-card"><div class="kpi-label"><span>Acumulado</span></div><div class="kpi-value" style="font-size:17px;">${formatCOP(st.gananciaAcumuladaVendidos)}</div></div>
      <div class="kpi-card kpi-purple"><div class="kpi-label"><span>Pagado</span></div><div class="kpi-value" style="font-size:17px;">${formatCOP(st.gananciasPagadas)}</div></div>
      <div class="kpi-card kpi-green"><div class="kpi-label"><span>Pendiente</span></div><div class="kpi-value" style="font-size:17px; color:${hasPending ? '#34d399' : '#94a3b8'};">${formatCOP(st.gananciasPorPagar)}</div></div>
    `;
  }

  const submitBtn = document.getElementById('btn-ppay-submit');
  const montoInput = document.getElementById('ppay-monto');
  if (submitBtn) {
    submitBtn.disabled = !hasPending;
    submitBtn.textContent = hasPending ? 'Marcar Ganancia como Pagada' : 'Sin Saldo Pendiente';
  }
  if (montoInput) {
    montoInput.disabled = !hasPending;
    montoInput.value = hasPending ? formatNumberWithDots(Math.round(st.gananciasPorPagar)) : '';
  }

  const pays = (State.partner_movements || []).filter(
    (m) => m.contact_id === contactId && m.movement_type === 'PAGO_UTILIDAD'
  );
  const tbody = document.getElementById('ppay-history-tbody');
  if (tbody) {
    tbody.innerHTML =
      pays.length === 0
        ? `<tr><td colspan="3" style="text-align:center; padding:14px; color:var(--text-muted);">Sin pagos de utilidades aún.</td></tr>`
        : pays
            .map(
              (pay) => `
              <tr>
                <td>${escapeHtml(pay.movement_date || '-')}</td>
                <td style="font-weight:700; color:#34d399;">${formatCOP(pay.amount)}</td>
                <td style="font-size:12px;">${escapeHtml(pay.notes || '-')}</td>
              </tr>
            `
            )
            .join('');
  }
}

async function savePartnerProfitPayment(event) {
  event.preventDefault();
  if (!sb || !State.user) return;
  const contactId = document.getElementById('ppay-partner-id').value;
  const cap = calculateGlobalCapitalBreakdown();
  const st = cap.socioStats[contactId] || { gananciasPorPagar: 0 };
  if (st.gananciasPorPagar <= 0) return;

  const amount = parseCurrencyInput(document.getElementById('ppay-monto').value);
  const movement_date = document.getElementById('ppay-fecha').value || getTodayISO();
  const money_location_id = document.getElementById('ppay-money-location')?.value || null;
  const notes = document.getElementById('ppay-nota').value.trim() || 'Liquidación de utilidades';
  if (amount <= 0) return;

  const { error } = await sb.from('partner_movements').insert({
    owner_id: State.user.id,
    contact_id: contactId,
    movement_type: 'PAGO_UTILIDAD',
    amount,
    money_location_id,
    notes,
    movement_date
  });
  if (error) {
    showToast('Error liquidando ganancia: ' + error.message, 'error');
    return;
  }

  // Selector OPCIONAL: solo descuenta de cuenta si el usuario eligió una
  if (money_location_id) {
    await adjustMoneyLocationBalanceDB(money_location_id, -amount);
  }

  await loadAllFromSupabase(true);
  document.getElementById('ppay-nota').value = '';
  renderPartnerProfitPayModalContent(contactId);
  showToast('Ganancia marcada como pagada');
}

// ============================================================================
// LIQUIDEZ (`money_locations`) CON AJUSTE MANUAL + GASTOS PROPIOS (`own_expenses`)
// ============================================================================
function clearOwnExpensesFilters() {
  const mEl = document.getElementById('filter-exp-month');
  const cEl = document.getElementById('filter-exp-cat');
  const sEl = document.getElementById('filter-exp-search');
  if (mEl) mEl.value = '';
  if (cEl) cEl.value = 'TODAS';
  if (sEl) sEl.value = '';
  renderOwnExpensesSheet();
}

function renderOwnExpensesSheet() {
  const locs = State.money_locations || [];
  const totalLiquidez = locs.reduce((acc, l) => acc + (Number(l.balance) || 0), 0);

  const liqKpis = document.getElementById('liquidez-kpis');
  if (liqKpis) {
    liqKpis.innerHTML = `
      <div class="kpi-card kpi-green">
        <div class="kpi-label"><span>Liquidez Total Disponible</span></div>
        <div class="kpi-value" style="color:#34d399;">${formatCOP(totalLiquidez)}</div>
        <div class="kpi-sub">${locs.length} cuenta(s) / caja(s) activas</div>
      </div>
    `;
  }

  const locGrid = document.getElementById('money-locations-container');
  if (locGrid) {
    locGrid.innerHTML =
      locs.length === 0
        ? `<div style="padding:18px; color:var(--text-muted);">No hay cuentas registradas. Agrega Bancolombia, Nu, Caja o Efectivo.</div>`
        : locs
            .map(
              (loc) => `
              <div class="partner-capital-card" style="gap:8px;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <strong style="color:#f8fafc;">${escapeHtml(loc.name)}</strong>
                  <div style="display:flex; gap:4px;">
                    <button class="btn btn-outline btn-sm" onclick="manualAdjustMoneyLocation('${loc.id}')">Ajustar saldo manual</button>
                    <button class="btn btn-danger-ghost btn-sm" onclick="deleteMoneyLocation('${loc.id}')">✕</button>
                  </div>
                </div>
                <div style="font-size:20px; font-weight:800; color:${Number(loc.balance) >= 0 ? '#34d399' : '#f87171'};">
                  ${formatCOP(loc.balance)}
                </div>
              </div>
            `
            )
            .join('');
  }

  const search = (document.getElementById('filter-exp-search')?.value || '').toLowerCase().trim();
  const cat = document.getElementById('filter-exp-cat')?.value || 'TODAS';
  const monthFilter = document.getElementById('filter-exp-month')?.value || '';

  // Combinar Gastos Propios + Gastos de Vehículos acreditados a ti (PROPIO y APROBADO; nunca los pagados por socios)
  const ownItems = (State.own_expenses || []).map((e) => ({
    kind: 'OWN',
    id: e.id,
    vehicle_id: null,
    expense_date: e.expense_date || '',
    concept: e.concept || 'Gasto propio',
    category: e.category || 'Otros',
    money_location_id: e.money_location_id || null,
    amount: Number(e.amount) || 0,
    plate: ''
  }));

  const currentUserId = State.user?.id || null;
  const vehById = new Map((State.vehicles || []).map((v) => [v.id, v]));
  const vehOwnItems = (State.vehicle_expenses || [])
    .filter((ve) => {
      if (ve.paid_by_type !== 'PROPIO' || ve.approval_status !== 'APROBADO') return false;
      const v = vehById.get(ve.vehicle_id);
      const expenseOwnerId = ve.owner_id || v?.owner_id || null;
      return Boolean(currentUserId && expenseOwnerId === currentUserId);
    })
    .map((ve) => {
      const v = vehById.get(ve.vehicle_id);
      const plate = v?.plate || 'VEH';
      return {
        kind: 'VEH_PROPIO',
        id: ve.id,
        vehicle_id: ve.vehicle_id,
        expense_date: ve.expense_date || '',
        concept: `[${plate}] ${ve.concept || 'Gasto vehículo'}`,
        category: 'Gasto de Vehículo (Propio)',
        money_location_id: ve.money_location_id || null,
        amount: Number(ve.amount) || 0,
        plate
      };
    });

  const combinedAll = [...ownItems, ...vehOwnItems].sort((a, b) =>
    String(b.expense_date || '').localeCompare(String(a.expense_date || ''))
  );

  const filtered = combinedAll.filter((e) => {
    const matchCat = cat === 'TODAS' || e.category === cat;
    const matchMonth = !monthFilter || String(e.expense_date || '').startsWith(monthFilter);
    const matchText =
      !search ||
      (e.concept || '').toLowerCase().includes(search) ||
      (e.category || '').toLowerCase().includes(search) ||
      (e.plate || '').toLowerCase().includes(search);
    return matchCat && matchMonth && matchText;
  });

  const totalPropiosPuros = filtered.filter((x) => x.kind === 'OWN').reduce((acc, e) => acc + e.amount, 0);
  const totalVehPropios = filtered.filter((x) => x.kind === 'VEH_PROPIO').reduce((acc, e) => acc + e.amount, 0);
  const totalGastos = totalPropiosPuros + totalVehPropios;

  const gKpis = document.getElementById('gastos-propios-kpis');
  if (gKpis) {
    gKpis.innerHTML = `
      <div class="kpi-card kpi-amber">
        <div class="kpi-label"><span>Total Egresos Propios (Filtro actual)</span></div>
        <div class="kpi-value" style="color:#fcd34d;">${formatCOP(totalGastos)}</div>
        <div class="kpi-sub">${filtered.length} registro(s) • Propios: ${formatCOP(totalPropiosPuros)} | Carros (Propio): ${formatCOP(totalVehPropios)}</div>
      </div>
    `;
  }

  const tbody = document.getElementById('own-expenses-tbody');
  if (tbody) {
    if (filtered.length === 0) {
      const hint =
        combinedAll.length > 0
          ? `Sin gastos en este filtro, pero tienes <strong>${combinedAll.length} registro(s)</strong> en otros meses. <button type="button" class="btn btn-outline btn-sm" style="margin-left:8px;" onclick="clearOwnExpensesFilters()">Ver Todos</button>`
          : 'Sin gastos propios registrados todavía.';
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:22px; color:var(--text-muted);">${hint}</td></tr>`;
    } else {
      tbody.innerHTML = filtered
        .map((e) => {
          const loc = getMoneyLocationById(e.money_location_id);
          const isVeh = e.kind === 'VEH_PROPIO';
          const badgeHtml = isVeh
            ? `<span class="badge status-publicado">🚗 Vehículo (${escapeHtml(e.plate)})</span>`
            : `<span class="badge condicion-usado">${escapeHtml(e.category || 'Otros')}</span>`;
          const actionBtn = isVeh
            ? `<button class="btn btn-outline btn-sm" onclick="openModule('inventario'); openVehicleExpensesModal('${e.vehicle_id}')" title="Ver en gastos del vehículo">Ver carro</button>`
            : `<button class="btn btn-danger-ghost btn-sm" onclick="deleteOwnExpense('${e.id}')">✕</button>`;
          return `
            <tr>
              <td>${escapeHtml(e.expense_date || '-')}</td>
              <td style="font-weight:600;">${escapeHtml(e.concept)}</td>
              <td>${badgeHtml}</td>
              <td>${escapeHtml(loc ? loc.name : 'Sin descontar de cuenta')}</td>
              <td style="font-weight:700; color:#f87171;">${formatCOP(e.amount)}</td>
              <td>${actionBtn}</td>
            </tr>
          `;
        })
        .join('');
    }
  }
}

function openMoneyLocationModal(locId = null) {
  const form = document.getElementById('form-money-location');
  if (form) form.reset();
  if (locId) {
    const loc = getMoneyLocationById(locId);
    if (!loc) return;
    document.getElementById('mloc-id').value = loc.id;
    document.getElementById('mloc-nombre').value = loc.name;
    document.getElementById('mloc-saldo').value = formatNumberWithDots(loc.balance);
  } else {
    document.getElementById('mloc-id').value = '';
    document.getElementById('mloc-saldo').value = '0';
  }
  document.getElementById('modal-money-location')?.classList.add('open');
}

async function saveMoneyLocation(event) {
  event.preventDefault();
  if (!sb || !State.user) return;
  const id = document.getElementById('mloc-id').value;
  const payload = {
    owner_id: State.user.id,
    name: document.getElementById('mloc-nombre').value.trim(),
    balance: parseCurrencyInput(document.getElementById('mloc-saldo').value),
    updated_at: new Date().toISOString()
  };

  const res = id
    ? await sb.from('money_locations').update(payload).eq('id', id)
    : await sb.from('money_locations').insert(payload);

  if (res.error) {
    showToast('Error guardando cuenta: ' + res.error.message, 'error');
    return;
  }
  await loadAllFromSupabase(true);
  closeModal('modal-money-location');
  showToast('Ubicación de dinero guardada');
}

async function manualAdjustMoneyLocation(locId) {
  const loc = getMoneyLocationById(locId);
  if (!loc) return;
  const input = prompt(
    `Arqueo manual para "${loc.name}".\nSaldo actual: ${formatCOP(loc.balance)}\n\nIngresa el NUEVO saldo real ($):`,
    formatNumberWithDots(loc.balance)
  );
  if (input === null) return;
  const newBalance = parseCurrencyInput(input);
  const { error } = await sb
    .from('money_locations')
    .update({ balance: newBalance, updated_at: new Date().toISOString() })
    .eq('id', locId);
  if (error) {
    showToast('Error ajustando saldo: ' + error.message, 'error');
    return;
  }
  await logAudit('AJUSTE_SALDO_MANUAL', null, `Arqueo en ${loc.name}`, { before: loc.balance, after: newBalance });
  await loadAllFromSupabase(true);
  showToast(`Saldo de ${loc.name} actualizado a ${formatCOP(newBalance)}`);
}

async function deleteMoneyLocation(locId) {
  const loc = getMoneyLocationById(locId);
  if (!loc || !confirm(`¿Eliminar la cuenta "${loc.name}"?`)) return;
  const { error } = await sb.from('money_locations').delete().eq('id', locId);
  if (error) {
    reportSupabaseError(error, `eliminar la cuenta "${loc.name}"`);
    return;
  }
  await loadAllFromSupabase(true);
  showToast(`Cuenta "${loc.name}" eliminada`);
}

function openOwnExpenseModal() {
  const form = document.getElementById('form-own-expense');
  if (form) form.reset();
  document.getElementById('oexp-fecha').value = getTodayISO();
  populateMoneyLocationsSelect('oexp-location-id', '', true, '-- Sin descontar de cuenta --');
  document.getElementById('modal-own-expense')?.classList.add('open');
}

async function saveOwnExpense(event) {
  event.preventDefault();
  if (!sb || !State.user) return;
  const amount = parseCurrencyInput(document.getElementById('oexp-valor').value);
  const money_location_id = document.getElementById('oexp-location-id').value || null;
  if (amount <= 0) return;

  const { error } = await sb.from('own_expenses').insert({
    owner_id: State.user.id,
    concept: document.getElementById('oexp-concepto').value.trim(),
    category: document.getElementById('oexp-categoria').value,
    amount,
    money_location_id,
    expense_date: document.getElementById('oexp-fecha').value || getTodayISO()
  });

  if (error) {
    reportSupabaseError(error, 'guardar el gasto propio');
    return;
  }

  if (money_location_id) {
    await adjustMoneyLocationBalanceDB(money_location_id, -amount);
  }

  await loadAllFromSupabase(true);
  closeModal('modal-own-expense');
  showToast('Gasto propio registrado');
}

async function deleteOwnExpense(expId) {
  const e = (State.own_expenses || []).find((x) => x.id === expId);
  if (!e || !confirm(`¿Eliminar el gasto "${e.concept}"?`)) return;
  const { error } = await sb.from('own_expenses').delete().eq('id', expId);
  if (error) {
    reportSupabaseError(error, `eliminar el gasto "${e.concept}"`);
    return;
  }
  if (e.money_location_id && Number(e.amount) > 0) {
    await adjustMoneyLocationBalanceDB(e.money_location_id, Number(e.amount));
  }
  await loadAllFromSupabase(true);
  showToast('Gasto eliminado y saldo reintegrado');
}

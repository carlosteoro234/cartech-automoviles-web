// ============================================================================
// REPORTES PDF, EXCEL (SheetJS), INFORME 360° POR CONTACTO E IMPORTADOR JSON
// ============================================================================
function buildContact360Data(contactId) {
  const c = getContactById(contactId);
  if (!c) return null;

  const boughtFrom = (State.vehicles || []).filter((v) => v.seller_contact_id === contactId && v.status !== 'ANULADO');
  const soldTo = (State.vehicles || []).filter((v) => v.buyer_contact_id === contactId && v.status !== 'ANULADO');

  const sharedPartIds = new Set(
    (State.vehicle_participants || []).filter((p) => p.contact_id === contactId).map((p) => p.vehicle_id)
  );
  const sharedDeals = (State.vehicles || []).filter((v) => sharedPartIds.has(v.id) && v.status !== 'ANULADO');

  let totalNetProfitTogether = 0;
  let totalPartnerProfit = 0;
  let totalCarlosProfitTogether = 0;

  const sharedDetails = sharedDeals.map((v) => {
    const fin = calculateVehicleFinancials(v);
    const partnerProfit = fin.gananciaPorSocioMap[contactId] || 0;
    const partnerCap = fin.capitalPorSocioMap[contactId] || 0;
    if (v.status === 'VENDIDO') {
      totalNetProfitTogether += fin.gananciaNeta;
      totalPartnerProfit += partnerProfit;
      totalCarlosProfitTogether += fin.miGananciaNeta;
    }
    return {
      plate: v.plate,
      vehicle: `${v.brand || ''} ${v.model || ''} (${v.year || ''})`.trim(),
      status: v.status,
      partnerCap,
      gananciaNeta: fin.gananciaNeta,
      partnerProfit,
      carlosProfit: fin.miGananciaNeta
    };
  });

  // También sumar utilidad de carros comprados o vendidos a este contacto si están vendidos
  const boughtSoldProfit = boughtFrom
    .filter((v) => v.status === 'VENDIDO')
    .reduce((acc, v) => acc + calculateVehicleFinancials(v).gananciaNeta, 0);
  const soldToProfit = soldTo
    .filter((v) => v.status === 'VENDIDO')
    .reduce((acc, v) => acc + calculateVehicleFinancials(v).gananciaNeta, 0);

  return {
    contact: c,
    boughtFrom,
    soldTo,
    sharedDetails,
    totalNetProfitTogether,
    totalPartnerProfit,
    totalCarlosProfitTogether,
    boughtSoldProfit,
    soldToProfit
  };
}

function exportContact360PDF(contactId) {
  const data = buildContact360Data(contactId);
  if (!data) return;
  const c = data.contact;

  const boughtRows =
    data.boughtFrom.length === 0
      ? `<tr><td colspan="4" style="padding:8px; color:#64748b;">Ningún vehículo comprado a este contacto.</td></tr>`
      : data.boughtFrom
          .map(
            (v) => `
            <tr>
              <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0; font-weight:700;">${escapeHtml(v.plate)}</td>
              <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0;">${escapeHtml(v.brand || '')} ${escapeHtml(v.model || '')} (${v.year || ''})</td>
              <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0;">${escapeHtml(v.status)}</td>
              <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0; text-align:right;">${formatCOP(v.purchase_price || 0)}</td>
            </tr>
          `
          )
          .join('');

  const soldRows =
    data.soldTo.length === 0
      ? `<tr><td colspan="4" style="padding:8px; color:#64748b;">Ningún vehículo vendido a este contacto.</td></tr>`
      : data.soldTo
          .map(
            (v) => `
            <tr>
              <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0; font-weight:700;">${escapeHtml(v.plate)}</td>
              <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0;">${escapeHtml(v.brand || '')} ${escapeHtml(v.model || '')} (${v.year || ''})</td>
              <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0;">${escapeHtml(v.sold_at || '-')}</td>
              <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0; text-align:right;">${formatCOP(v.sale_price || 0)}</td>
            </tr>
          `
          )
          .join('');

  const sharedRows =
    data.sharedDetails.length === 0
      ? `<tr><td colspan="5" style="padding:8px; color:#64748b;">Sin negocios compartidos (inversión/sociedad).</td></tr>`
      : data.sharedDetails
          .map(
            (s) => `
            <tr>
              <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0; font-weight:700;">${escapeHtml(s.plate)}</td>
              <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0;">${escapeHtml(s.vehicle)}</td>
              <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0;">${escapeHtml(s.status)}</td>
              <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0; text-align:right;">${formatCOP(s.partnerCap)}</td>
              <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0; text-align:right; font-weight:700;">${formatCOP(s.gananciaNeta)}</td>
            </tr>
          `
          )
          .join('');

  const html = `
    <!DOCTYPE html><html lang="es-CO"><head><meta charset="UTF-8"><title>Informe 360 - ${escapeHtml(c.name)}</title>
    <style>
      body { font-family: Arial, sans-serif; color: #0f172a; margin: 28px; }
      .header { display:flex; justify-content:space-between; border-bottom:3px solid #003893; padding-bottom:12px; margin-bottom:20px; }
      .kpis { display:grid; grid-template-columns: repeat(4, 1fr); gap:10px; margin-bottom:20px; }
      .kpi { border:1px solid #cbd5e1; border-radius:8px; padding:10px; background:#f8fafc; }
      table { width:100%; border-collapse:collapse; margin-bottom:20px; font-size:12.5px; }
      th { background:#0f172a; color:#fff; text-align:left; padding:7px 8px; }
      h3 { color:#003893; margin: 14px 0 8px; }
    </style></head><body>
      <div class="header">
        <div>
          <h1 style="margin:0; font-size:20px;">CARTECH AUTOMÓVILES — Informe 360° de Contacto</h1>
          <div style="font-size:13px; color:#475569; margin-top:4px;"><strong>${escapeHtml(c.name)}</strong> • Tel: ${escapeHtml(c.phone || '-')} • Etiquetas: ${(c.tags || []).join(', ')}</div>
        </div>
        <div style="text-align:right; font-size:12px; color:#475569;">Fecha: ${getTodayISO()}</div>
      </div>

      <div class="kpis">
        <div class="kpi"><div style="font-size:11px; color:#64748b;">Comprados a este contacto</div><div style="font-size:18px; font-weight:800;">${data.boughtFrom.length}</div></div>
        <div class="kpi"><div style="font-size:11px; color:#64748b;">Vendidos a este contacto</div><div style="font-size:18px; font-weight:800;">${data.soldTo.length}</div></div>
        <div class="kpi"><div style="font-size:11px; color:#64748b;">Negocios Compartidos</div><div style="font-size:18px; font-weight:800;">${data.sharedDetails.length}</div></div>
        <div class="kpi"><div style="font-size:11px; color:#64748b;">Utilidad Neta Juntos</div><div style="font-size:18px; font-weight:800; color:#059669;">${formatCOP(data.totalNetProfitTogether)}</div></div>
      </div>

      <h3>1. Vehículos Comprados a ${escapeHtml(c.name)} (${data.boughtFrom.length})</h3>
      <table><thead><tr><th>Placa</th><th>Vehículo</th><th>Estado</th><th style="text-align:right;">Precio Compra</th></tr></thead><tbody>${boughtRows}</tbody></table>

      <h3>2. Vehículos Vendidos a ${escapeHtml(c.name)} (${data.soldTo.length})</h3>
      <table><thead><tr><th>Placa</th><th>Vehículo</th><th>Fecha Venta</th><th style="text-align:right;">Precio Venta</th></tr></thead><tbody>${soldRows}</tbody></table>

      <h3>3. Negocios Compartidos (Inversión / Sociedad — ${data.sharedDetails.length})</h3>
      <table><thead><tr><th>Placa</th><th>Vehículo</th><th>Estado</th><th style="text-align:right;">Capital Aportado</th><th style="text-align:right;">Utilidad Neta Vehículo</th></tr></thead><tbody>${sharedRows}</tbody></table>

      <script>window.onload = () => window.print();</script>
    </body></html>
  `;
  const w = window.open('', '_blank');
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
  }
}

function exportContact360Excel(contactId) {
  if (typeof XLSX === 'undefined') {
    showToast('Librería Excel no disponible', 'error');
    return;
  }
  const data = buildContact360Data(contactId);
  if (!data) return;
  const c = data.contact;

  const wb = XLSX.utils.book_new();
  const resumen = [
    {
      Contacto: c.name,
      Telefono: c.phone || '',
      Etiquetas: (c.tags || []).join(', '),
      Vehiculos_Comprados: data.boughtFrom.length,
      Vehiculos_Vendidos: data.soldTo.length,
      Negocios_Compartidos: data.sharedDetails.length,
      Utilidad_Neta_Juntos_COP: Math.round(data.totalNetProfitTogether),
      Ganancia_Socio_COP: Math.round(data.totalPartnerProfit),
      Ganancia_Carlos_COP: Math.round(data.totalCarlosProfitTogether)
    }
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumen), 'Resumen_360');

  if (data.boughtFrom.length > 0) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        data.boughtFrom.map((v) => ({
          Placa: v.plate,
          Vehiculo: `${v.brand || ''} ${v.model || ''}`.trim(),
          Anio: v.year || '',
          Estado: v.status,
          Precio_Compra: Number(v.purchase_price) || 0
        }))
      ),
      'Comprados_A_El'
    );
  }
  if (data.soldTo.length > 0) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        data.soldTo.map((v) => ({
          Placa: v.plate,
          Vehiculo: `${v.brand || ''} ${v.model || ''}`.trim(),
          Fecha_Venta: v.sold_at || '',
          Precio_Venta: Number(v.sale_price) || 0
        }))
      ),
      'Vendidos_A_El'
    );
  }
  if (data.sharedDetails.length > 0) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        data.sharedDetails.map((s) => ({
          Placa: s.plate,
          Vehiculo: s.vehicle,
          Estado: s.status,
          Capital_Aportado: Math.round(s.partnerCap),
          Utilidad_Neta: Math.round(s.gananciaNeta),
          Ganancia_Socio: Math.round(s.partnerProfit),
          Ganancia_Carlos: Math.round(s.carlosProfit)
        }))
      ),
      'Negocios_Compartidos'
    );
  }

  XLSX.writeFile(wb, `Informe_360_${c.name.replace(/[^a-zA-Z0-9]/g, '_')}_${getTodayISO()}.xlsx`);
}

// ============================================================================
// HOJA DE LIQUIDACIÓN FINAL DE NEGOCIO Y CUENTAS A SOCIOS (RESTAURADA DE v21)
// ============================================================================
function printSettlementPDF(vehId) {
  const v = (State.vehicles || []).find((x) => x.id === vehId);
  if (!v) return;

  const fin = calculateVehicleFinancials(v);
  const diasInv = calculateDaysInInventory(v);
  const fechaVentaStr = v.sold_at || (v.status === 'VENDIDO' ? getTodayISO() : 'En proceso (Proyección)');
  const margenPct = fin.costoTotal > 0 ? (fin.gananciaNeta / fin.costoTotal) * 100 : 0;

  const gastosRowsHtml =
    fin.expenses.length === 0
      ? `<tr><td colspan="4" style="padding:8px; text-align:center; color:#64748b;">Sin gastos aprobados registrados en este vehículo.</td></tr>`
      : fin.expenses
          .map((g) => {
            const aportante =
              g.paid_by_type === 'SOCIO'
                ? getContactById(g.participant_contact_id)?.name || 'Socio'
                : 'Carlos (Cartech)';
            return `
              <tr>
                <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0;">${escapeHtml(g.expense_date || '-')}</td>
                <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0;">${escapeHtml(g.concept)}</td>
                <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0;">${escapeHtml(aportante)}</td>
                <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0; text-align:right; font-weight:700;">${formatCOP(g.amount)}</td>
              </tr>
            `;
          })
          .join('');

  const participantes = [
    {
      nombre: 'Carlos Téllez (Cartech Automóviles)',
      rol: 'Gestor / Capital Propio',
      capitalAportado: fin.capitalTotalCarlosEnVehiculo,
      pctUtilidad: fin.miPorcentaje,
      utilidad: fin.miGananciaNeta,
      total: fin.capitalTotalCarlosEnVehiculo + fin.miGananciaNeta
    }
  ];

  const partnerIds = new Set([
    ...Object.keys(fin.capitalPorSocioMap || {}),
    ...Object.keys(fin.pctPorSocioMap || {})
  ]);
  partnerIds.forEach((cid) => {
    const c = getContactById(cid);
    const capS = fin.capitalPorSocioMap[cid] || 0;
    const pctS = fin.pctPorSocioMap[cid] || 0;
    const ganS = fin.gananciaPorSocioMap[cid] || 0;
    const isInv = Array.isArray(c?.tags) && c.tags.includes('Inversionista');
    participantes.push({
      nombre: c ? c.name : 'Socio',
      rol: isInv ? 'Socio Inversionista (Reintegro a Disponible + Ganancia aparte)' : 'Socio de Negocio',
      capitalAportado: capS,
      pctUtilidad: pctS,
      utilidad: ganS,
      total: capS + ganS
    });
  });

  const partRowsHtml = participantes
    .map(
      (pt) => `
      <tr>
        <td style="padding:8px 10px; border-bottom:1px solid #cbd5e1; font-weight:800; color:#003893;">${escapeHtml(pt.nombre)}</td>
        <td style="padding:8px 10px; border-bottom:1px solid #cbd5e1;">${escapeHtml(pt.rol)}</td>
        <td style="padding:8px 10px; border-bottom:1px solid #cbd5e1; text-align:right; font-weight:700;">${formatCOP(pt.capitalAportado)}</td>
        <td style="padding:8px 10px; border-bottom:1px solid #cbd5e1; text-align:center; font-weight:700;">${pt.pctUtilidad.toFixed(1)}%</td>
        <td style="padding:8px 10px; border-bottom:1px solid #cbd5e1; text-align:right; font-weight:700; color:${pt.utilidad >= 0 ? '#059669' : '#dc2626'};">${formatCOP(pt.utilidad)}</td>
        <td style="padding:8px 10px; border-bottom:1px solid #cbd5e1; text-align:right; font-weight:900; font-size:13.5px; background:#eff6ff; color:#003893;">${formatCOP(pt.total)}</td>
      </tr>
    `
    )
    .join('');

  const sigsHtml = participantes
    .map(
      (pt) => `
      <div style="border-top:1.5px solid #0f172a; text-align:center; padding-top:6px; font-size:11.5px; font-weight:700; margin-top:28px;">
        FIRMA DE CONFORMIDAD: ${escapeHtml(pt.nombre.toUpperCase())}<br/>
        <span style="font-size:10px; font-weight:500; color:#64748b;">Total Liquidado (Capital + Utilidad): ${formatCOP(pt.total)}</span>
      </div>
    `
    )
    .join('');

  const html = `
    <!DOCTYPE html><html lang="es-CO"><head><meta charset="UTF-8" />
    <title>Liquidación de Negocio Cartech - ${escapeHtml(v.plate)}</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; background: #f1f5f9; padding: 18px; }
      .page { max-width: 940px; margin: 0 auto; background: #fff; border: 2px solid #003893; border-radius: 8px; padding: 22px 26px; }
      .no-print { max-width: 940px; margin: 0 auto 12px; display:flex; justify-content:space-between; align-items:center; background:#003893; color:#fff; padding:10px 16px; border-radius:8px; }
      .btn-p { background:#10b981; color:#fff; border:none; padding:8px 16px; border-radius:6px; font-weight:700; cursor:pointer; }
      .header { display:flex; justify-content:space-between; align-items:center; border-bottom:3px solid #003893; padding-bottom:14px; margin-bottom:16px; }
      .section-box { border:1.5px solid #003893; border-radius:6px; overflow:hidden; margin-bottom:16px; }
      .section-title { background:#003893; color:#fff; font-size:12px; font-weight:800; padding:6px 12px; text-transform:uppercase; }
      .summary-grid { display:grid; grid-template-columns: repeat(4, 1fr); gap:10px; padding:12px; background:#f8fafc; }
      .sum-card { background:#fff; border:1px solid #cbd5e1; border-radius:6px; padding:10px; }
      .sum-card span { font-size:10px; color:#64748b; text-transform:uppercase; font-weight:700; display:block; }
      .sum-card strong { font-size:15px; color:#0f172a; margin-top:2px; display:block; }
      table { width:100%; border-collapse:collapse; font-size:12px; }
      th { background:#e2e8f0; color:#1e293b; text-transform:uppercase; font-size:10.5px; font-weight:800; padding:7px 10px; text-align:left; }
      .sig-grid { display:grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap:32px; margin-top:16px; }
      @media print { body { background:#fff; padding:0; } .no-print { display:none !important; } }
    </style></head><body>
      <div class="no-print">
        <span><strong>CARTECH AUTOMÓVILES</strong> — Hoja de Liquidación Final a Socios</span>
        <div style="display:flex; gap:8px;">
          <button class="btn-p" onclick="window.print()">Imprimir / Guardar PDF</button>
          <button class="btn-p" style="background:#475569;" onclick="window.close()">Cerrar</button>
        </div>
      </div>
      <div class="page">
        <div class="header">
          ${getCartechLogoPrintHTML()}
          <div style="text-align:center;">
            <div style="font-size:17px; font-weight:900; color:#003893;">ACTA DE LIQUIDACIÓN FINAL DE NEGOCIO Y CUENTAS A SOCIOS</div>
            <div style="font-size:12px; color:#475569; margin-top:3px;">Fecha: ${getTodayISO()} • Estado: <strong>${escapeHtml(v.status)}</strong></div>
          </div>
          <div style="text-align:right; background:#003893; color:#fff; padding:8px 14px; border-radius:8px;">
            <div style="font-size:10px; text-transform:uppercase;">Placa</div>
            <div style="font-size:20px; font-weight:900; font-family:monospace;">${escapeHtml(v.plate)}</div>
          </div>
        </div>

        <div class="section-box">
          <div class="section-title">1. Información del Vehículo y Rotación</div>
          <div class="summary-grid">
            <div class="sum-card"><span>Vehículo</span><strong>${escapeHtml([v.brand, v.model].filter(Boolean).join(' '))} (${v.year || ''})</strong></div>
            <div class="sum-card"><span>Color / KM</span><strong>${escapeHtml(v.color || '-')} • ${formatNumberWithDots(v.mileage || 0)} km</strong></div>
            <div class="sum-card"><span>Compra → Venta</span><strong>${escapeHtml(v.purchased_at || '-')} → ${escapeHtml(fechaVentaStr)}</strong></div>
            <div class="sum-card"><span>Días Inventario</span><strong style="color:#003893;">${diasInv} día(s)</strong></div>
          </div>
        </div>

        <div class="section-box">
          <div class="section-title">2. Balance Financiero del Vehículo</div>
          <div class="summary-grid" style="grid-template-columns: repeat(5, 1fr);">
            <div class="sum-card"><span>1. Compra</span><strong>${formatCOP(fin.precioCompra)}</strong></div>
            <div class="sum-card"><span>2. Gastos (${fin.expenses.length})</span><strong style="color:#d97706;">+ ${formatCOP(fin.totalGastos)}</strong></div>
            <div class="sum-card" style="background:#eff6ff;"><span>3. Costo Total</span><strong style="color:#003893;">${formatCOP(fin.costoTotal)}</strong></div>
            <div class="sum-card"><span>4. Valor Venta</span><strong style="color:#0284c7;">${formatCOP(fin.precioReferenciaVenta)}</strong></div>
            <div class="sum-card" style="background:#ecfdf5;"><span>5. Utilidad (${margenPct.toFixed(1)}%)</span><strong style="color:${fin.gananciaNeta >= 0 ? '#059669' : '#dc2626'};">${formatCOP(fin.gananciaNeta)}</strong></div>
          </div>
          <div style="padding:0 12px 12px; background:#f8fafc;">
            <table style="background:#fff; border:1px solid #cbd5e1;">
              <thead><tr><th>Fecha</th><th>Concepto</th><th>Pagado Por</th><th style="text-align:right;">Valor ($)</th></tr></thead>
              <tbody>
                ${gastosRowsHtml}
                <tr style="background:#f1f5f9; font-weight:800;">
                  <td colspan="3" style="padding:7px 8px; text-align:right;">TOTAL GASTOS APROBADOS:</td>
                  <td style="padding:7px 8px; text-align:right; color:#d97706;">${formatCOP(fin.totalGastos)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="section-box">
          <div class="section-title">3. Desglose de Liquidación a Socios (Capital + Utilidad)</div>
          <table>
            <thead><tr><th>Participante</th><th>Rol</th><th style="text-align:right;">Capital ($)</th><th style="text-align:center;">%</th><th style="text-align:right;">Utilidad ($)</th><th style="text-align:right;">TOTAL ($)</th></tr></thead>
            <tbody>
              ${partRowsHtml}
              <tr style="background:#003893; color:#fff; font-weight:900;">
                <td colspan="2" style="padding:8px 10px;">TOTALES CONSOLIDADOS</td>
                <td style="padding:8px 10px; text-align:right;">${formatCOP(fin.costoTotal)}</td>
                <td style="padding:8px 10px; text-align:center;">100%</td>
                <td style="padding:8px 10px; text-align:right;">${formatCOP(fin.gananciaNeta)}</td>
                <td style="padding:8px 10px; text-align:right; font-size:14px;">${formatCOP(fin.precioReferenciaVenta)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="sig-grid">${sigsHtml}</div>
      </div>
    </body></html>
  `;

  const w = window.open('', '_blank');
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
  }
}

// ============================================================================
// GENERADOR DE INFORMES DE NEGOCIO CON PARÁMETROS CONFIGURABLES (PDF Y EXCEL)
// ============================================================================
function openCustomReportModal() {
  populateContactSelect('rep-contact-id', '', '', '-- Todos los contactos / socios --');
  document.getElementById('rep-date-from').value = '';
  document.getElementById('rep-date-to').value = getTodayISO();
  document.getElementById('rep-veh-status').value = 'TODOS';
  document.getElementById('rep-relation').value = 'TODOS';
  document.getElementById('modal-custom-report')?.classList.add('open');
}

function buildFilteredCustomReportData() {
  const dateFrom = document.getElementById('rep-date-from')?.value || '';
  const dateTo = document.getElementById('rep-date-to')?.value || '';
  const contactId = document.getElementById('rep-contact-id')?.value || '';
  const statusFilter = document.getElementById('rep-veh-status')?.value || 'TODOS';
  const relFilter = document.getElementById('rep-relation')?.value || 'TODOS';

  const sections = {
    resumen: Boolean(document.getElementById('rep-sec-resumen')?.checked),
    vehiculos: Boolean(document.getElementById('rep-sec-vehiculos')?.checked),
    gastos: Boolean(document.getElementById('rep-sec-gastos')?.checked),
    socios: Boolean(document.getElementById('rep-sec-socios')?.checked)
  };

  const vehicles = (State.vehicles || []).filter((v) => {
    if (v.status === 'ANULADO') return false;
    if (statusFilter === 'INVENTARIO' && v.status === 'VENDIDO') return false;
    if (statusFilter === 'VENDIDOS' && v.status !== 'VENDIDO') return false;

    const refDate = String(v.sold_at || v.purchased_at || v.created_at || '').slice(0, 10);
    if (dateFrom && refDate && refDate < dateFrom) return false;
    if (dateTo && refDate && refDate > dateTo) return false;

    if (contactId) {
      const isSeller = v.seller_contact_id === contactId;
      const isBuyer = v.buyer_contact_id === contactId;
      const isPartner = (State.vehicle_participants || []).some((p) => p.vehicle_id === v.id && p.contact_id === contactId);
      if (relFilter === 'COMPRA' && !isSeller) return false;
      if (relFilter === 'VENTA' && !isBuyer) return false;
      if (relFilter === 'SOCIEDAD' && !isPartner) return false;
      if (relFilter === 'TODOS' && !isSeller && !isBuyer && !isPartner) return false;
    } else if (relFilter === 'SOCIEDAD') {
      const hasPart = (State.vehicle_participants || []).some((p) => p.vehicle_id === v.id);
      if (!hasPart) return false;
    }
    return true;
  });

  let totalCosto = 0;
  let totalVenta = 0;
  let totalUtilidad = 0;
  let totalCarlos = 0;
  let totalSocios = 0;
  const rows = vehicles.map((v) => {
    const fin = calculateVehicleFinancials(v);
    totalCosto += fin.costoTotal;
    totalVenta += fin.precioReferenciaVenta;
    totalUtilidad += fin.gananciaNeta;
    totalCarlos += fin.miGananciaNeta;
    totalSocios += fin.totalPagosSocios;
    return { v, fin };
  });

  return {
    dateFrom,
    dateTo,
    contact: getContactById(contactId),
    statusFilter,
    relFilter,
    sections,
    rows,
    totals: { totalCosto, totalVenta, totalUtilidad, totalCarlos, totalSocios }
  };
}

function generateCustomReportPDF() {
  const r = buildFilteredCustomReportData();
  const vehRows = r.rows
    .map(
      ({ v, fin }) => `
      <tr>
        <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0; font-weight:700;">${escapeHtml(v.plate)}</td>
        <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0;">${escapeHtml([v.brand, v.model].filter(Boolean).join(' '))} (${v.year || ''})</td>
        <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0;">${escapeHtml(v.status)}</td>
        <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0; text-align:right;">${formatCOP(fin.costoTotal)}</td>
        <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0; text-align:right;">${formatCOP(fin.precioReferenciaVenta)}</td>
        <td style="padding:6px 8px; border-bottom:1px solid #e2e8f0; text-align:right; font-weight:700;">${formatCOP(fin.gananciaNeta)}</td>
      </tr>
    `
    )
    .join('');

  const html = `
    <!DOCTYPE html><html lang="es-CO"><head><meta charset="UTF-8"><title>Informe Configurable Cartech</title>
    <style>
      body { font-family: Arial, sans-serif; color:#0f172a; margin:26px; }
      .header { display:flex; justify-content:space-between; border-bottom:3px solid #003893; padding-bottom:10px; margin-bottom:16px; }
      .kpis { display:grid; grid-template-columns: repeat(4, 1fr); gap:10px; margin-bottom:16px; }
      .kpi { border:1px solid #cbd5e1; border-radius:8px; padding:10px; background:#f8fafc; }
      table { width:100%; border-collapse:collapse; font-size:12px; margin-bottom:16px; }
      th { background:#003893; color:#fff; padding:7px 8px; text-align:left; }
    </style></head><body>
      <div class="header">
        ${getCartechLogoPrintHTML()}
        <div>
          <h2 style="margin:0; color:#003893;">INFORME DE NEGOCIO CONFIGURABLE</h2>
          <div style="font-size:12px; color:#475569;">Rango: ${r.dateFrom || 'Inicio'} a ${r.dateTo || 'Hoy'} • Contacto: ${escapeHtml(r.contact?.name || 'Todos')} • Estado: ${r.statusFilter}</div>
        </div>
      </div>
      ${r.sections.resumen ? `
        <div class="kpis">
          <div class="kpi"><div style="font-size:11px; color:#64748b;">Vehículos</div><div style="font-size:18px; font-weight:800;">${r.rows.length}</div></div>
          <div class="kpi"><div style="font-size:11px; color:#64748b;">Costo Total</div><div style="font-size:18px; font-weight:800;">${formatCOP(r.totals.totalCosto)}</div></div>
          <div class="kpi"><div style="font-size:11px; color:#64748b;">Utilidad Neta</div><div style="font-size:18px; font-weight:800; color:#059669;">${formatCOP(r.totals.totalUtilidad)}</div></div>
          <div class="kpi"><div style="font-size:11px; color:#64748b;">Carlos / Socios</div><div style="font-size:13px; font-weight:800;">C: ${formatCOP(r.totals.totalCarlos)}<br/>S: ${formatCOP(r.totals.totalSocios)}</div></div>
        </div>
      ` : ''}
      ${r.sections.vehiculos ? `
        <table><thead><tr><th>Placa</th><th>Vehículo</th><th>Estado</th><th style="text-align:right;">Costo</th><th style="text-align:right;">Venta/Pub</th><th style="text-align:right;">Utilidad</th></tr></thead><tbody>${vehRows || '<tr><td colspan="6" style="padding:10px;">Sin resultados</td></tr>'}</tbody></table>
      ` : ''}
      <script>window.onload = () => window.print();</script>
    </body></html>
  `;
  const w = window.open('', '_blank');
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
  }
}

function generateCustomReportExcel() {
  if (typeof XLSX === 'undefined') return;
  const r = buildFilteredCustomReportData();
  const wb = XLSX.utils.book_new();
  if (r.sections.resumen) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        {
          Desde: r.dateFrom || 'Inicio',
          Hasta: r.dateTo || 'Hoy',
          Contacto: r.contact?.name || 'Todos',
          Estado: r.statusFilter,
          Relacion: r.relFilter,
          Cantidad_Vehiculos: r.rows.length,
          Costo_Total: Math.round(r.totals.totalCosto),
          Total_Ventas: Math.round(r.totals.totalVenta),
          Utilidad_Neta: Math.round(r.totals.totalUtilidad),
          Ganancia_Carlos: Math.round(r.totals.totalCarlos),
          Ganancia_Socios: Math.round(r.totals.totalSocios)
        }
      ]),
      'Resumen'
    );
  }
  if (r.sections.vehiculos) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        r.rows.map(({ v, fin }) => ({
          Placa: v.plate,
          Vehiculo: `${v.brand || ''} ${v.model || ''}`.trim(),
          Estado: v.status,
          Costo_Total: Math.round(fin.costoTotal),
          Precio_Venta: Math.round(fin.precioReferenciaVenta),
          Utilidad_Neta: Math.round(fin.gananciaNeta),
          Ganancia_Carlos: Math.round(fin.miGananciaNeta),
          Ganancia_Socios: Math.round(fin.totalPagosSocios)
        }))
      ),
      'Vehiculos'
    );
  }
  XLSX.writeFile(wb, `Informe_Configurable_Cartech_${getTodayISO()}.xlsx`);
}

function exportToExcel() {
  if (typeof XLSX === 'undefined') {
    showToast('SheetJS no disponible', 'error');
    return;
  }
  const wb = XLSX.utils.book_new();

  const hojaInv = (State.vehicles || []).map((v) => {
    const fin = calculateVehicleFinancials(v);
    return {
      Placa: v.plate,
      Marca: v.brand || '',
      Modelo: v.model || '',
      Anio: v.year || '',
      Estado: v.status,
      Kilometraje: v.mileage || 0,
      SOAT: v.soat_date || '',
      Tecno: v.tecno_date || '',
      Prenda: v.has_lien ? v.lien_entity || 'SÍ' : 'NO',
      Precio_Compra: fin.precioCompra,
      Gastos: fin.totalGastos,
      Costo_Total: fin.costoTotal,
      Precio_Venta_o_Pub: fin.precioReferenciaVenta,
      Utilidad_Neta: Math.round(fin.gananciaNeta),
      Ganancia_Carlos: Math.round(fin.miGananciaNeta),
      Ganancia_Socios: Math.round(fin.totalPagosSocios)
    };
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hojaInv), 'Inventario');

  const hojaCont = (State.contacts || []).map((c) => ({
    Nombre: c.name,
    Telefono: c.phone || '',
    Correo: c.email || '',
    Documento: c.document_id || '',
    Etiquetas: (c.tags || []).join(', '),
    Capital_Base: Number(c.capital_base) || 0,
    Notas: c.notes || ''
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hojaCont), 'Contactos');

  const hojaPer = (State.inspections || []).map((i) => ({
    Placa: i.plate,
    Vehiculo: i.vehicle_model || '',
    KM: i.mileage || 0,
    Puntaje: i.total_score || 0,
    Danos_Estimados: Number(i.estimated_repairs) || 0,
    Estado: i.status || ''
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hojaPer), 'Peritajes');

  XLSX.writeFile(wb, `Cartech_Automoviles_${getTodayISO()}.xlsx`);
}

// ============================================================================
// IMPORTADOR CONCILIADO PESO POR PESO (RESPALDO JSON ntfy.sh/v21 -> SUPABASE)
// ============================================================================
function openMigrationReconciliationModal(beforeStats, afterStats, errorsList = []) {
  const modal = document.getElementById('modal-migration-reconciliation');
  const body = document.getElementById('migration-reconciliation-body');
  if (!modal || !body) return;

  const rows = [
    { label: 'Vehículos en Inventario (cantidad)', b: beforeStats.vehiclesCount, a: afterStats.vehiclesCount, money: false },
    { label: 'Total Precio de Compra Vehículos', b: beforeStats.vehiclesPurchase, a: afterStats.vehiclesPurchase, money: true },
    { label: 'Total Precio de Venta Vehículos', b: beforeStats.vehiclesSale, a: afterStats.vehiclesSale, money: true },
    { label: 'Total Capital Propio en Vehículos', b: beforeStats.vehiclesOwnCapital, a: afterStats.vehiclesOwnCapital, money: true },
    { label: 'Aportes de Socios en Vehículos', b: beforeStats.participantsCapital, a: afterStats.participantsCapital, money: true },
    { label: 'Total Gastos de Vehículos', b: beforeStats.vehicleExpensesTotal, a: afterStats.vehicleExpensesTotal, money: true },
    { label: 'Capital Base de Socios / Inversionistas', b: beforeStats.partnersCapitalBase, a: afterStats.partnersCapitalBase, money: true },
    { label: 'Saldos Totales en Bancos y Caja', b: beforeStats.moneyBalance, a: afterStats.moneyBalance, money: true },
    { label: 'Total Gastos Propios', b: beforeStats.ownExpensesTotal, a: afterStats.ownExpensesTotal, money: true },
    { label: 'Prospectos (cantidad)', b: beforeStats.prospectsCount, a: afterStats.prospectsCount, money: false },
    { label: 'Peritajes (cantidad)', b: beforeStats.inspectionsCount, a: afterStats.inspectionsCount, money: false }
  ];

  let allMatch = true;
  const trs = rows
    .map((r) => {
      const diff = Math.round((Number(r.a) || 0) - (Number(r.b) || 0));
      const ok = diff === 0;
      if (!ok) allMatch = false;
      const fmt = (v) => (r.money ? formatCOP(v) : formatNumberWithDots(v));
      return `
        <tr>
          <td style="font-weight:700; color:#f8fafc;">${escapeHtml(r.label)}</td>
          <td style="text-align:right;">${fmt(r.b)}</td>
          <td style="text-align:right;">${fmt(r.a)}</td>
          <td style="text-align:right; font-weight:800; color:${ok ? '#34d399' : '#f87171'};">${fmt(diff)}</td>
          <td style="text-align:center;">
            <span class="badge ${ok ? 'status-vendido' : 'veredicto-reparar'}">${ok ? '✓ CUADRA' : '⚠️ REVISAR'}</span>
          </td>
        </tr>
      `;
    })
    .join('');

  const bannerHtml = allMatch
    ? `<div style="padding:12px; border-radius:10px; background:rgba(6,78,59,0.55); border:1px solid #10b981; color:#d1fae5; font-weight:700; font-size:13.5px;">
         ✅ CONCILIACIÓN EXITOSA PESO POR PESO: Todos los totales de Inventario, Socios, Gastos y Saldos coinciden 100% entre el JSON anterior y Supabase.
       </div>`
    : `<div style="padding:12px; border-radius:10px; background:rgba(120,53,15,0.55); border:1px solid #f59e0b; color:#fef3c7; font-weight:700; font-size:13px;">
         ⚠️ Se detectaron diferencias en uno o más rubros (puede ocurrir si ya había registros previos en la cuenta de Supabase antes de importar). Revisa la tabla abajo.
       </div>`;

  const errHtml =
    errorsList.length > 0
      ? `<div style="padding:10px 12px; border-radius:8px; background:rgba(127,29,29,0.45); border:1px solid #ef4444; color:#fecaca; font-size:12px;">
           <strong>Avisos durante la carga (${errorsList.length}):</strong>
           <ul style="margin:6px 0 0 18px;">${errorsList.slice(0, 10).map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul>
         </div>`
      : '';

  body.innerHTML = `
    ${bannerHtml}
    ${errHtml}
    <div class="table-responsive" style="margin-top:8px;">
      <table>
        <thead>
          <tr>
            <th>Rubro Conciliado</th>
            <th style="text-align:right;">Antes (JSON)</th>
            <th style="text-align:right;">Después (Supabase)</th>
            <th style="text-align:right;">Diferencia</th>
            <th style="text-align:center;">Estado</th>
          </tr>
        </thead>
        <tbody>${trs}</tbody>
      </table>
    </div>
    <div style="font-size:11.5px; color:var(--text-muted); margin-top:6px;">
      Fecha de conciliación: ${new Date().toLocaleString('es-CO')} • Entorno: ${escapeHtml(window.ENV_LABEL || 'Supabase')}
    </div>
  `;
  modal.classList.add('open');
}

async function importLegacyJSONToSupabase(event) {
  const file = event.target.files?.[0];
  if (!file || !sb || !State.user) return;
  if (
    !confirm(
      '¿Importar el respaldo JSON anterior a tu cuenta actual en Supabase y generar el Reporte de Conciliación peso por peso?\n\nRecomendación: ejecuta esto sobre un proyecto limpio para que la conciliación sea exacta.'
    )
  ) {
    event.target.value = '';
    return;
  }

  const errorsList = [];

  try {
    const text = await file.text();
    const old = JSON.parse(text);
    const uid = State.user.id;
    let importedCount = 0;

    const oldLocs = Array.isArray(old.moneyLocations) ? old.moneyLocations : [];
    const oldPartners = Array.isArray(old.partners) ? old.partners : [];
    const oldDir = Array.isArray(old.directoryProfiles) ? old.directoryProfiles : [];
    const oldVehs = Array.isArray(old.vehicles) ? old.vehicles : [];
    const oldOwnExp = Array.isArray(old.ownExpenses) ? old.ownExpenses : [];
    const oldProspects = Array.isArray(old.prospects) ? old.prospects : [];
    const oldInspections = Array.isArray(old.inspections) ? old.inspections : [];
    const oldPartnerMovs = Array.isArray(old.partnerCapitalMovements) ? old.partnerCapitalMovements : [];

    const cleanDate = (val) => {
      const s = String(val || '').trim();
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    };

    // Helper para extraer socios/aportes tanto del formato v21 (modalidadSocio/sociosNegocioIds/socioInversionistaId) como arrays directos
    const extractLegacyParticipants = (v) => {
      const purchasePrice = Number(v.precioCompra) || 0;
      const explicitArr = Array.isArray(v.participantes) ? v.participantes : Array.isArray(v.socios) ? v.socios : [];
      if (explicitArr.length > 0) {
        return explicitArr.map((p) => ({
          oldPartnerId: p.partnerId || p.socioId || p.id,
          role: p.rol === 'SOCIO_NEGOCIO' || p.tipo === 'Socio de Negocio' ? 'SOCIO_NEGOCIO' : 'INVERSIONISTA',
          capital: Number(p.capital || p.aporte || p.monto) || 0,
          pct: Number(p.porcentaje || p.pct) || 0
        }));
      }

      const mod = String(v.modalidadSocio || 'PROPIO').toUpperCase();
      const bizIds = Array.isArray(v.sociosNegocioIds) ? v.sociosNegocioIds.filter(Boolean) : [];
      const invId = v.socioInversionistaId || null;
      const result = [];

      if (mod === 'NEGOCIO' && bizIds.length > 0) {
        const totalSocios = 1 + bizIds.length;
        const pctEach = Number((100 / totalSocios).toFixed(2));
        const capEach = purchasePrice > 0 ? Math.round(purchasePrice / totalSocios) : 0;
        bizIds.forEach((pid) => result.push({ oldPartnerId: pid, role: 'SOCIO_NEGOCIO', capital: capEach, pct: pctEach }));
      } else if (mod === 'INVERSIONISTA' && invId) {
        const carlosCap = Number(v.capitalCompraCarlos) || 0;
        result.push({ oldPartnerId: invId, role: 'INVERSIONISTA', capital: Math.max(0, purchasePrice - carlosCap), pct: 50 });
      } else if (mod === 'COMBINADO') {
        if (invId) {
          result.push({ oldPartnerId: invId, role: 'INVERSIONISTA', capital: Math.round(purchasePrice * 0.5), pct: 50 });
        }
        if (bizIds.length > 0) {
          const totalNeg = 1 + bizIds.length;
          const pctEach = Number((50 / totalNeg).toFixed(2));
          const capEach = Math.round((purchasePrice * 0.5) / totalNeg);
          bizIds.forEach((pid) => result.push({ oldPartnerId: pid, role: 'SOCIO_NEGOCIO', capital: capEach, pct: pctEach }));
        }
      }
      return result;
    };

    const embeddedInspectionsCount = oldVehs.filter((v) => v.peritaje && typeof v.peritaje === 'object').length;

    // 0. Calcular totales ANTES (desde JSON)
    const beforeStats = {
      vehiclesCount: oldVehs.length,
      vehiclesPurchase: oldVehs.reduce((a, v) => a + (Number(v.precioCompra) || 0), 0),
      vehiclesSale: oldVehs.reduce((a, v) => a + (Number(v.precioVenta) || 0), 0),
      vehiclesOwnCapital: oldVehs.reduce((a, v) => {
        const rawOwn = Number(v.capitalCompraCarlos) || 0;
        if (rawOwn > 0) return a + rawOwn;
        const parts = extractLegacyParticipants(v);
        const partsCap = parts.reduce((s, p) => s + p.capital, 0);
        const pc = Number(v.precioCompra) || 0;
        return a + Math.max(0, pc - partsCap);
      }, 0),
      participantsCapital: oldVehs.reduce(
        (acc, v) => acc + extractLegacyParticipants(v).reduce((s, p) => s + p.capital, 0),
        0
      ),
      vehicleExpensesTotal: oldVehs.reduce(
        (acc, v) => acc + (Array.isArray(v.gastos) ? v.gastos.reduce((s, g) => s + (Number(g.valor) || 0), 0) : 0),
        0
      ),
      partnersCapitalBase: oldPartners.reduce(
        (a, p) => a + (p.tipo === 'Inversionista' ? Number(p.capitalBase) || 0 : 0),
        0
      ),
      moneyBalance: oldLocs.reduce((a, l) => a + (Number(l.saldo) || 0), 0),
      ownExpensesTotal: oldOwnExp.reduce((a, oe) => a + (Number(oe.valor) || 0), 0),
      prospectsCount: oldProspects.length,
      inspectionsCount: oldInspections.length + embeddedInspectionsCount
    };

    // 1. Ubicaciones de dinero (anti-duplicados por nombre)
    const locIdMap = {};
    for (const loc of oldLocs) {
      const existingLoc = (State.money_locations || []).find(
        (m) => normalizeNameKey(m.name) === normalizeNameKey(loc.nombre || 'Cuenta')
      );
      if (existingLoc) {
        locIdMap[loc.id] = existingLoc.id;
        continue;
      }
      const { data, error } = await sb
        .from('money_locations')
        .insert({
          owner_id: uid,
          name: loc.nombre || 'Cuenta',
          balance: Number(loc.saldo) || 0
        })
        .select()
        .single();
      if (error) errorsList.push(`Cuenta ${loc.nombre}: ${error.message}`);
      else if (data) {
        locIdMap[loc.id] = data.id;
        importedCount++;
      }
    }

    // 2. Contactos (Socios + Directorio — anti-duplicados por nombre)
    const partnerIdMap = {};
    for (const p of oldPartners) {
      const existingP = (State.contacts || []).find((c) => normalizeNameKey(c.name) === normalizeNameKey(p.nombre || 'Socio'));
      if (existingP) {
        partnerIdMap[p.id] = existingP.id;
        continue;
      }
      const tag = p.tipo === 'Inversionista' ? 'Inversionista' : 'Socio de Negocio';
      const { data, error } = await sb
        .from('contacts')
        .insert({
          owner_id: uid,
          name: p.nombre || 'Socio',
          phone: p.telefono || '',
          document_id: p.documento || '',
          tags: [tag],
          notes: p.notas || '',
          capital_base: tag === 'Inversionista' ? Number(p.capitalBase) || 0 : 0
        })
        .select()
        .single();
      if (error) errorsList.push(`Socio ${p.nombre}: ${error.message}`);
      else if (data) {
        partnerIdMap[p.id] = data.id;
        importedCount++;
      }
    }

    for (const d of oldDir) {
      const existingD = (State.contacts || []).find((c) => normalizeNameKey(c.name) === normalizeNameKey(d.nombre || 'Contacto'));
      if (existingD) continue;
      const tagMap = { CLIENTE_FINAL: 'Cliente Final', COMERCIANTE: 'Comerciante', PROVEEDOR: 'Taller' };
      const { data, error } = await sb
        .from('contacts')
        .insert({
          owner_id: uid,
          name: d.nombre || 'Contacto',
          phone: d.telefono || '',
          email: d.correo || '',
          document_id: d.documento || '',
          tags: [tagMap[d.tipo] || 'Cliente Final'],
          notes: d.notas || ''
        })
        .select()
        .single();
      if (error) errorsList.push(`Contacto ${d.nombre}: ${error.message}`);
      else if (data) importedCount++;
    }

    // 3. Vehículos, participantes y gastos
    const statusMap = {
      'En Compra': 'EN_COMPRA',
      Alistamiento: 'ALISTAMIENTO',
      Publicado: 'PUBLICADO',
      Vendido: 'VENDIDO',
      Anulado: 'ANULADO'
    };
    for (const v of oldVehs) {
      const normPlate = normalizePlate(v.placa || 'SINPLACA') || 'SINPLACA';
      const existingVeh = (State.vehicles || []).find((x) => normalizePlate(x.plate) === normPlate);
      if (existingVeh) continue;
      const legacyParts = extractLegacyParticipants(v);
      const partsCapSum = legacyParts.reduce((s, p) => s + p.capital, 0);
      const pc = Number(v.precioCompra) || 0;
      const calcOwnCap = Number(v.capitalCompraCarlos) > 0 ? Number(v.capitalCompraCarlos) : Math.max(0, pc - partsCapSum);

      const { data: vData, error: vErr } = await sb
        .from('vehicles')
        .insert({
          owner_id: uid,
          plate: normPlate,
          brand: v.marcaSolo || '',
          model: v.marca || v.modelo || 'Vehículo',
          year: Number(v.anio) || new Date().getFullYear(),
          color: v.color || '',
          mileage: Number(v.kilometraje) || 0,
          status: statusMap[v.estado] || 'ALISTAMIENTO',
          soat_date: cleanDate(v.soat),
          tecno_date: cleanDate(v.tecno),
          purchase_price: pc,
          published_price: Number(v.precioPublicado) || 0,
          sale_price: Number(v.precioVenta) || 0,
          own_capital: calcOwnCap,
          purchase_location_id: locIdMap[v.purchaseLocationId] || null,
          sale_location_id: locIdMap[v.saleLocationId] || null,
          purchased_at: cleanDate(v.fechaCompra),
          sold_at: cleanDate(v.fechaVenta)
        })
        .select()
        .single();

      if (vErr) {
        errorsList.push(`Vehículo ${v.placa}: ${vErr.message}`);
        continue;
      }

      if (vData) {
        importedCount++;
        for (const p of legacyParts) {
          const cid = partnerIdMap[p.oldPartnerId] || null;
          if (!cid) continue;
          const { error: pErr } = await sb.from('vehicle_participants').insert({
            owner_id: uid,
            vehicle_id: vData.id,
            contact_id: cid,
            role: p.role,
            capital_amount: p.capital,
            profit_percentage: p.pct,
            invitation_status: 'ACEPTADA'
          });
          if (pErr) errorsList.push(`Participante en ${v.placa}: ${pErr.message}`);
        }

        // Migrar peritaje incrustado dentro del vehículo v21 (como previo_compra congelado)
        if (v.peritaje && typeof v.peritaje === 'object') {
          const per = v.peritaje;
          const { error: perErr } = await sb.from('inspections').insert({
            owner_id: uid,
            plate: normPlate,
            vehicle_model: v.marca || v.modelo || 'Vehículo',
            mileage: Number(v.kilometraje) || 0,
            tipo_peritaje: 'previo_compra',
            is_locked: true,
            inspection_data: {
              tipo_peritaje: 'previo_compra',
              fecha: cleanDate(per.fecha) || cleanDate(v.fechaCompra) || getTodayISO(),
              pruebaRuta: per.pruebaRuta === 'NO' ? 'NO' : 'SI',
              tipoTapiceria: per.tipoTapiceria || 'Tela',
              veredicto: per.veredicto || 'Bueno',
              observaciones: per.observaciones || '',
              detalles: per.detalles || {},
              observacionesPiezas: per.observacionesPiezas || {},
              costosEconomicos: per.costosEconomicos || {}
            },
            total_score: Number(per.puntajeGeneral || per.total_score) || 0,
            estimated_repairs: Number(per.costoDanos || per.estimated_repairs) || 0,
            status: 'REALIZADO'
          });
          if (perErr) errorsList.push(`Peritaje de ${v.placa}: ${perErr.message}`);
          else importedCount++;
        }

        for (const g of v.gastos || []) {
          const isSocio = g.pagadoPor && String(g.pagadoPor).startsWith('soc-') && partnerIdMap[g.pagadoPor];
          const { error: gErr } = await sb.from('vehicle_expenses').insert({
            owner_id: uid,
            vehicle_id: vData.id,
            created_by: uid,
            concept: g.concepto || 'Gasto',
            amount: Number(g.valor) || 0,
            paid_by_type: isSocio ? 'SOCIO' : 'PROPIO',
            money_location_id: !isSocio && locIdMap[g.locationId] ? locIdMap[g.locationId] : null,
            participant_contact_id: isSocio ? partnerIdMap[g.pagadoPor] : null,
            approval_status: 'APROBADO',
            approved_by: uid,
            expense_date: cleanDate(g.fecha) || getTodayISO()
          });
          if (gErr) errorsList.push(`Gasto ${g.concepto} en ${v.placa}: ${gErr.message}`);
        }
      }
    }

    // 4. Movimientos de capital de socios
    for (const pm of oldPartnerMovs) {
      const cid = partnerIdMap[pm.partnerId || pm.socioId];
      if (!cid) continue;
      const { error } = await sb.from('partner_movements').insert({
        owner_id: uid,
        contact_id: cid,
        movement_type: pm.tipo || 'AUMENTO_CAPITAL',
        amount: Number(pm.monto) || 0,
        notes: pm.nota || '',
        movement_date: pm.fecha || getTodayISO()
      });
      if (error) errorsList.push(`Mov. socio: ${error.message}`);
      else importedCount++;
    }

    // 5. Gastos propios (anti-duplicados por fecha + concepto + monto)
    for (const oe of oldOwnExp) {
      const expDate = cleanDate(oe.fecha) || getTodayISO();
      const expConcept = oe.concepto || 'Gasto propio';
      const expAmount = Number(oe.valor) || 0;
      const dupOwn = (State.own_expenses || []).some(
        (x) => String(x.expense_date || '') === expDate && normalizeNameKey(x.concept) === normalizeNameKey(expConcept) && Number(x.amount) === expAmount
      );
      if (dupOwn) continue;
      const { error } = await sb.from('own_expenses').insert({
        owner_id: uid,
        concept: expConcept,
        category: oe.categoria || 'Otros',
        amount: expAmount,
        money_location_id: locIdMap[oe.locationId] || null,
        expense_date: expDate
      });
      if (error) errorsList.push(`Gasto propio ${oe.concepto}: ${error.message}`);
      else importedCount++;
    }

    // 6. Prospectos
    for (const pr of oldProspects) {
      const { error } = await sb.from('prospects').insert({
        owner_id: uid,
        type: pr.tipo === 'VENTA' || pr.categoria === 'Venta' ? 'VENTA' : 'COMPRA',
        plate: pr.placa ? normalizePlate(pr.placa) : null,
        vehicle_info: pr.vehiculo || pr.modelo || '',
        status: pr.estado || 'SEGUIMIENTO',
        notes: pr.notas || ''
      });
      if (error) errorsList.push(`Prospecto ${pr.placa || ''}: ${error.message}`);
      else importedCount++;
    }

    // 7. Peritajes
    for (const ins of oldInspections) {
      const { error } = await sb.from('inspections').insert({
        owner_id: uid,
        plate: normalizePlate(ins.placa || 'SINPLACA') || 'SINPLACA',
        vehicle_model: ins.vehiculo || ins.modelo || '',
        mileage: Number(ins.kilometraje) || 0,
        tipo_peritaje: 'previo_compra',
        is_locked: false,
        inspection_data: ins.datos || ins.inspection_data || {},
        total_score: Number(ins.puntaje || ins.total_score) || 0,
        estimated_repairs: Number(ins.costoDanos || ins.estimated_repairs) || 0,
        status: 'REALIZADO'
      });
      if (error) errorsList.push(`Peritaje ${ins.placa || ''}: ${error.message}`);
      else importedCount++;
    }

    // 8. Recargar desde Supabase y calcular totales DESPUÉS para conciliación
    await loadAllFromSupabase(false);
    const afterStats = {
      vehiclesCount: (State.vehicles || []).length,
      vehiclesPurchase: (State.vehicles || []).reduce((a, v) => a + (Number(v.purchase_price) || 0), 0),
      vehiclesSale: (State.vehicles || []).reduce((a, v) => a + (Number(v.sale_price) || 0), 0),
      vehiclesOwnCapital: (State.vehicles || []).reduce((a, v) => a + (Number(v.own_capital) || 0), 0),
      participantsCapital: (State.vehicle_participants || []).reduce((a, p) => a + (Number(p.capital_amount) || 0), 0),
      vehicleExpensesTotal: (State.vehicle_expenses || []).reduce((a, g) => a + (Number(g.amount) || 0), 0),
      partnersCapitalBase: (State.contacts || []).reduce((a, c) => a + (Number(c.capital_base) || 0), 0),
      moneyBalance: (State.money_locations || []).reduce((a, l) => a + (Number(l.balance) || 0), 0),
      ownExpensesTotal: (State.own_expenses || []).reduce((a, oe) => a + (Number(oe.amount) || 0), 0),
      prospectsCount: (State.prospects || []).length,
      inspectionsCount: (State.inspections || []).length
    };

    showToast(`Migración finalizada: ${importedCount} registros cargados. Revisa la conciliación.`);
    openMigrationReconciliationModal(beforeStats, afterStats, errorsList);
  } catch (err) {
    console.error(err);
    showToast('Error leyendo JSON de respaldo: ' + err.message, 'error');
  } finally {
    event.target.value = '';
  }
}

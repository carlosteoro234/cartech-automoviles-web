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

function printPeritajePDF(inspectionId) {
  const insp = getInspectionById(inspectionId);
  if (!insp) return;
  const d = insp.inspection_data || {};
  const sc = calculateInspectionScores(d);
  const contact = getContactById(insp.contact_id);

  const rutaHtml =
    d.pruebaRuta === 'NO'
      ? `<div style="padding:8px 12px; background:#fef3c7; border:1px solid #f59e0b; border-radius:6px; font-weight:700; color:#92400e; margin-bottom:12px;">Prueba de ruta: No realizada (sin evaluación dinámica de motor y caja)</div>`
      : `<div style="margin-bottom:10px; font-size:13px;"><strong>Prueba de ruta:</strong> Sí realizada</div>`;

  const html = `
    <!DOCTYPE html><html lang="es-CO"><head><meta charset="UTF-8"><title>Peritaje ${escapeHtml(insp.plate)}</title>
    <style>
      body { font-family: Arial, sans-serif; color: #0f172a; margin: 28px; }
      .header { display:flex; justify-content:space-between; border-bottom:3px solid #003893; padding-bottom:10px; margin-bottom:16px; }
      .box { border:1px solid #cbd5e1; border-radius:8px; padding:12px; margin-bottom:12px; }
      .legal { font-size:11px; color:#475569; border-top:1px solid #cbd5e1; padding-top:10px; margin-top:20px; }
    </style></head><body>
      <div class="header">
        <div>
          <h1 style="margin:0; font-size:20px;">CARTECH AUTOMÓVILES — Informe de Peritaje Técnico</h1>
          <div style="font-size:13px; color:#475569;">Placa: <strong>${escapeHtml(insp.plate)}</strong> • Vehículo: <strong>${escapeHtml(insp.vehicle_model || '')}</strong> • ${formatNumberWithDots(insp.mileage || 0)} km</div>
        </div>
        <div style="text-align:right; font-size:12px;">Fecha: ${escapeHtml(d.fecha || getTodayISO())}<br/>Contacto: ${escapeHtml(contact?.name || '-')}</div>
      </div>

      ${rutaHtml}

      <div class="box">
        <div><strong>Puntaje General:</strong> ${sc.generalPct}% (${sc.escalaLabel}) • <strong>Veredicto:</strong> ${escapeHtml(d.veredicto || 'Bueno')}</div>
        <div style="margin-top:6px;"><strong>Tipo de Tapicería:</strong> ${escapeHtml(d.tipoTapiceria || 'Tela')} • <strong>Llantas promedio:</strong> ${sc.llantasPct}% (${sc.llantasInfo.label})</div>
        <div style="margin-top:6px;"><strong>Total Daños Estimados:</strong> ${formatCOP(insp.estimated_repairs || sc.totalManualCost)}</div>
      </div>

      <div class="box">
        <strong>Observaciones Técnicas:</strong>
        <p style="margin:6px 0 0; font-size:13px;">${escapeHtml(d.observaciones || 'Sin observaciones adicionales.')}</p>
      </div>

      <div class="legal">${PERITAJE_LEGAL_DISCLAIMER}</div>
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
// IMPORTADOR TEMPORAL DE RESPALDO JSON ANTERIOR (v21 -> SUPABASE)
// ============================================================================
async function importLegacyJSONToSupabase(event) {
  const file = event.target.files?.[0];
  if (!file || !sb || !State.user) return;
  if (!confirm('¿Importar los datos del archivo JSON anterior a tu cuenta actual en Supabase?')) {
    event.target.value = '';
    return;
  }

  try {
    const text = await file.text();
    const old = JSON.parse(text);
    const uid = State.user.id;
    let importedCount = 0;

    // 1. Ubicaciones de dinero
    const locIdMap = {};
    for (const loc of old.moneyLocations || []) {
      const { data } = await sb
        .from('money_locations')
        .insert({
          owner_id: uid,
          name: loc.nombre || 'Cuenta',
          balance: Number(loc.saldo) || 0
        })
        .select()
        .single();
      if (data) {
        locIdMap[loc.id] = data.id;
        importedCount++;
      }
    }

    // 2. Contactos (Socios + Directorio)
    const partnerIdMap = {};
    for (const p of old.partners || []) {
      const tag = p.tipo === 'Inversionista' ? 'Inversionista' : 'Socio de Negocio';
      const { data } = await sb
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
      if (data) {
        partnerIdMap[p.id] = data.id;
        importedCount++;
      }
    }

    for (const d of old.directoryProfiles || []) {
      const tagMap = { CLIENTE_FINAL: 'Cliente Final', COMERCIANTE: 'Comerciante', PROVEEDOR: 'Taller' };
      const { data } = await sb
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
      if (data) importedCount++;
    }

    // 3. Vehículos y sus gastos
    const statusMap = {
      'En Compra': 'EN_COMPRA',
      Alistamiento: 'ALISTAMIENTO',
      Publicado: 'PUBLICADO',
      Vendido: 'VENDIDO'
    };
    for (const v of old.vehicles || []) {
      const { data: vData } = await sb
        .from('vehicles')
        .insert({
          owner_id: uid,
          plate: String(v.placa || 'SIN-PLACA').toUpperCase(),
          brand: '',
          model: v.marca || 'Vehículo',
          year: Number(v.anio) || new Date().getFullYear(),
          color: v.color || '',
          mileage: Number(v.kilometraje) || 0,
          status: statusMap[v.estado] || 'ALISTAMIENTO',
          soat_date: v.soat || null,
          tecno_date: v.tecno || null,
          purchase_price: Number(v.precioCompra) || 0,
          published_price: Number(v.precioPublicado) || 0,
          sale_price: Number(v.precioVenta) || 0,
          own_capital: Number(v.capitalCompraCarlos) || 0,
          purchased_at: v.fechaCompra || null,
          sold_at: v.fechaVenta || null
        })
        .select()
        .single();

      if (vData) {
        importedCount++;
        for (const g of v.gastos || []) {
          const isSocio = g.pagadoPor && g.pagadoPor.startsWith('soc-') && partnerIdMap[g.pagadoPor];
          await sb.from('vehicle_expenses').insert({
            owner_id: uid,
            vehicle_id: vData.id,
            created_by: uid,
            concept: g.concepto || 'Gasto',
            amount: Number(g.valor) || 0,
            paid_by_type: isSocio ? 'SOCIO' : 'PROPIO',
            money_location_id: !isSocio && locIdMap[g.locationId] ? locIdMap[g.locationId] : null,
            participant_contact_id: isSocio ? partnerIdMap[g.pagadoPor] : null,
            expense_date: g.fecha || getTodayISO()
          });
        }
      }
    }

    // 4. Gastos propios
    for (const oe of old.ownExpenses || []) {
      await sb.from('own_expenses').insert({
        owner_id: uid,
        concept: oe.concepto || 'Gasto propio',
        category: oe.categoria || 'Otros',
        amount: Number(oe.valor) || 0,
        money_location_id: locIdMap[oe.locationId] || null,
        expense_date: oe.fecha || getTodayISO()
      });
      importedCount++;
    }

    await loadAllFromSupabase(false);
    showToast(`Importación completada: ${importedCount} registros migrados a Supabase`);
  } catch (err) {
    console.error(err);
    showToast('Error leyendo JSON de respaldo: ' + err.message, 'error');
  } finally {
    event.target.value = '';
  }
}

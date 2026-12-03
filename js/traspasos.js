// ============================================================================
// HOJA DE "GASTOS DE TRASPASO" PARA EL CLIENTE (`transfer_sheets`)
// Separada de la liquidación interna de socios. 15 conceptos fijos + PDF oficial Cartech.
// ============================================================================
const TRANSFER_FIXED_CONCEPTS = [
  { key: 'retefuente', label: 'Retefuente' },
  { key: 'derechos_traspaso', label: 'Derechos de Traspaso' },
  { key: 'revision_dijin', label: 'Revisión DIJIN' },
  { key: 'certificado_tradicion', label: 'Certificado Tradición y Libertad' },
  { key: 'reconstruccion_carpeta', label: 'Reconstrucción Carpeta' },
  { key: 'levantamiento_prenda', label: 'Levantamiento de Prenda' },
  { key: 'sentamiento_prenda', label: 'Sentamiento de Prenda' },
  { key: 'sustitucion_prendaria', label: 'Sustitución Prendaria' },
  { key: 'multas_comparendos', label: 'Multas y Comparendos' },
  { key: 'soat', label: 'SOAT' },
  { key: 'impuestos_prorrateados', label: 'Impuestos Prorrateados' },
  { key: 'traslado_cuenta', label: 'Traslado de Cuenta' },
  { key: 'impuestos_anteriores', label: 'Impuestos Años Anteriores' },
  { key: 'honorarios', label: 'Honorarios' },
  { key: 'otros_gastos', label: 'Otros Gastos' }
];

function getLatestTransferSheetForVehicle(vehId) {
  return (State.transfer_sheets || []).find((t) => t.vehicle_id === vehId) || null;
}

function normalizeTransferItemsMap(rawItems) {
  const map = {};
  if (Array.isArray(rawItems)) {
    rawItems.forEach((it) => {
      if (it && it.key) {
        map[it.key] = {
          seller: Number(it.seller) || 0,
          buyer: Number(it.buyer) || 0
        };
      }
    });
  } else if (rawItems && typeof rawItems === 'object') {
    Object.entries(rawItems).forEach(([k, val]) => {
      map[k] = {
        seller: Number(val?.seller) || 0,
        buyer: Number(val?.buyer) || 0
      };
    });
  }
  return map;
}

function openTransferSheetModal(vehId) {
  const v = (State.vehicles || []).find((x) => x.id === vehId);
  if (!v) return;

  const existing = getLatestTransferSheetForVehicle(vehId);
  const buyer = getContactById(v.buyer_contact_id);
  const itemsMap = normalizeTransferItemsMap(existing?.items);

  document.getElementById('trf-id').value = existing ? existing.id : '';
  document.getElementById('trf-veh-id').value = v.id;
  document.getElementById('trf-veh-label').textContent = `${[v.brand, v.model, v.year].filter(Boolean).join(' ')} (${v.plate})`;
  document.getElementById('trf-fecha').value = existing?.sheet_date || getTodayISO();
  document.getElementById('trf-cliente').value = existing?.client_name || buyer?.name || '';
  document.getElementById('trf-precio-venta').value = formatNumberWithDots(
    existing?.sale_price || v.sale_price || v.published_price || 0
  );
  document.getElementById('trf-add-cartech-expense').checked = false;

  const tbody = document.getElementById('trf-concepts-tbody');
  if (tbody) {
    tbody.innerHTML = TRANSFER_FIXED_CONCEPTS.map((c) => {
      const row = itemsMap[c.key] || { seller: 0, buyer: 0 };
      return `
        <tr>
          <td style="font-weight:600; font-size:12.5px;">${escapeHtml(c.label)}</td>
          <td>
            <input type="text" inputmode="numeric" class="trf-seller-input" data-key="${c.key}" value="${row.seller ? formatNumberWithDots(row.seller) : ''}" placeholder="$ 0" oninput="formatCurrencyInput(this); recalcTransferSheetTotals()" />
          </td>
          <td>
            <input type="text" inputmode="numeric" class="trf-buyer-input" data-key="${c.key}" value="${row.buyer ? formatNumberWithDots(row.buyer) : ''}" placeholder="$ 0" oninput="formatCurrencyInput(this); recalcTransferSheetTotals()" />
          </td>
        </tr>
      `;
    }).join('');
  }

  recalcTransferSheetTotals();
  document.getElementById('modal-transfer-sheet')?.classList.add('open');
}

function getTransferSheetFormState() {
  const items = [];
  let totalSeller = 0;
  let totalBuyer = 0;

  TRANSFER_FIXED_CONCEPTS.forEach((c) => {
    const sEl = document.querySelector(`.trf-seller-input[data-key="${c.key}"]`);
    const bEl = document.querySelector(`.trf-buyer-input[data-key="${c.key}"]`);
    const seller = Number(parseCurrencyInput(sEl?.value)) || 0;
    const buyer = Number(parseCurrencyInput(bEl?.value)) || 0;
    items.push({ key: c.key, label: c.label, seller, buyer });
    totalSeller += seller;
    totalBuyer += buyer;
  });

  const salePrice = Number(parseCurrencyInput(document.getElementById('trf-precio-venta')?.value)) || 0;
  const rawDate = String(document.getElementById('trf-fecha')?.value || '').trim();
  const sheetDate = rawDate || null;
  const liquidatedBy = String(State.profile?.full_name || State.user?.email || 'Cartech Automóviles').trim();

  return {
    id: String(document.getElementById('trf-id')?.value || '').trim(),
    vehicle_id: String(document.getElementById('trf-veh-id')?.value || '').trim(),
    sheet_date: sheetDate,
    client_name: String(document.getElementById('trf-cliente')?.value || '').trim(),
    sale_price: salePrice,
    items,
    total_seller: totalSeller,
    total_buyer: totalBuyer,
    liquidated_by: liquidatedBy,
    // Calculado únicamente en vivo (NO existe como columna en transfer_sheets)
    total_client_pay_live: salePrice + totalBuyer
  };
}

function recalcTransferSheetTotals() {
  const st = getTransferSheetFormState();
  const sEl = document.getElementById('trf-total-seller');
  const bEl = document.getElementById('trf-total-buyer');
  const summaryEl = document.getElementById('trf-client-summary-box');

  if (sEl) sEl.textContent = formatCOP(st.total_seller);
  if (bEl) bEl.textContent = formatCOP(st.total_buyer);
  if (summaryEl) {
    summaryEl.innerHTML = `
      <div class="split-row"><span>Precio Final de Venta:</span><strong>${formatCOP(st.sale_price)}</strong></div>
      <div class="split-row"><span>(+) Total Gastos Comprador:</span><strong style="color:#fcd34d;">+ ${formatCOP(st.total_buyer)}</strong></div>
      <div class="split-row" style="border-top:1px solid var(--border-color); padding-top:6px; margin-top:4px;">
        <span><strong>(=) TOTAL A CANCELAR POR EL CLIENTE:</strong></span>
        <strong style="color:#34d399; font-size:17px;">${formatCOP(st.total_client_pay_live)}</strong>
      </div>
    `;
  }
}

async function saveTransferSheet(event) {
  event.preventDefault();
  if (!sb) {
    alert('Error de conexión con el servidor. Recarga la página e intenta nuevamente.');
    return;
  }

  let activeUser = State.user;
  if (!activeUser?.id) {
    const { data: authData } = await sb.auth.getUser();
    activeUser = authData?.user || null;
    if (activeUser) State.user = activeUser;
  }
  if (!activeUser?.id) {
    alert('Tu sesión ha expirado. Inicia sesión nuevamente para guardar.');
    return;
  }

  const st = getTransferSheetFormState();
  if (!st.vehicle_id) {
    alert('No se encontró el vehículo asociado a esta hoja de traspaso.');
    return;
  }

  const addCartechExp = Boolean(document.getElementById('trf-add-cartech-expense')?.checked);

  // ÚNICAMENTE las 9 columnas reales de public.transfer_sheets
  const payload = {
    owner_id: activeUser.id,
    vehicle_id: st.vehicle_id,
    client_name: st.client_name,
    sheet_date: st.sheet_date,
    sale_price: st.sale_price,
    items: st.items,
    total_seller: st.total_seller,
    total_buyer: st.total_buyer,
    liquidated_by: st.liquidated_by
  };

  try {
    const res = await sb
      .from('transfer_sheets')
      .upsert(payload, { onConflict: 'vehicle_id' })
      .select()
      .single();

    if (res.error) {
      const errMsg = `${res.error.message}${res.error.details ? ' — ' + res.error.details : ''}`;
      console.error('Error guardando transfer_sheets:', res.error, payload);
      showToast('Error guardando hoja de traspaso: ' + errMsg, 'error');
      alert(`No se pudo guardar la Hoja de Gastos de Traspaso.\n\nDetalle:\n${errMsg}`);
      return;
    }

    // Checkbox opcional: agregar/actualizar gastos asumidos por Cartech (Vendedor) en vehicle_expenses
    if (addCartechExp && st.total_seller > 0) {
      const veh = (State.vehicles || []).find((x) => x.id === st.vehicle_id);
      const isValidatorOrOwner =
        (typeof isMasterUser === 'function' && isMasterUser()) ||
        (veh && veh.owner_id === activeUser.id) ||
        (veh && veh.approver_user_id && veh.approver_user_id === activeUser.id) ||
        (typeof isCurrentUserVehicleValidator === 'function' && veh && isCurrentUserVehicleValidator(veh));

      const approvalStatus = isValidatorOrOwner ? 'APROBADO' : 'PENDIENTE';
      const conceptName = 'Gastos de Traspaso (Cartech)';
      const expDate = st.sheet_date || getTodayISO();

      const existingExpRes = await sb
        .from('vehicle_expenses')
        .select('id')
        .eq('vehicle_id', st.vehicle_id)
        .eq('concept', conceptName)
        .maybeSingle();

      let expWriteRes;
      if (existingExpRes.data?.id) {
        expWriteRes = await sb
          .from('vehicle_expenses')
          .update({
            amount: st.total_seller,
            expense_date: expDate,
            approval_status: approvalStatus
          })
          .eq('id', existingExpRes.data.id);
      } else {
        expWriteRes = await sb.from('vehicle_expenses').insert({
          owner_id: veh?.owner_id || activeUser.id,
          vehicle_id: st.vehicle_id,
          created_by: activeUser.id,
          concept: conceptName,
          amount: st.total_seller,
          paid_by_type: 'PROPIO',
          approval_status: approvalStatus,
          expense_date: expDate
        });
      }

      if (expWriteRes.error) {
        const expErr = `${expWriteRes.error.message}${expWriteRes.error.details ? ' — ' + expWriteRes.error.details : ''}`;
        console.error('Error guardando gasto de traspaso en vehicle_expenses:', expWriteRes.error);
        showToast('Hoja guardada, pero falló cargar gasto al vehículo: ' + expErr, 'warning');
        alert(`La hoja de traspaso se guardó, pero ocurrió un error al sumar el gasto al vehículo:\n\n${expErr}`);
      }
    }

    await loadAllFromSupabase(true);
    document.getElementById('trf-id').value = res.data?.id || '';
    showToast('Hoja de Gastos de Traspaso guardada correctamente');
  } catch (err) {
    console.error('Excepción en saveTransferSheet:', err);
    alert(`Error inesperado al guardar la hoja de traspaso:\n\n${err?.message || err}`);
  }
}

function printTransferSheetPDF() {
  const st = getTransferSheetFormState();
  const v = (State.vehicles || []).find((x) => x.id === st.vehicle_id);
  if (!v) return;

  const rowsHtml = st.items
    .map(
      (it) => `
      <tr>
        <td style="padding:6px 10px; border-bottom:1px solid #cbd5e1; font-weight:600;">${escapeHtml(it.label)}</td>
        <td style="padding:6px 10px; border-bottom:1px solid #cbd5e1; text-align:right;">${formatCOP(it.seller)}</td>
        <td style="padding:6px 10px; border-bottom:1px solid #cbd5e1; text-align:right;">${formatCOP(it.buyer)}</td>
      </tr>
    `
    )
    .join('');

  const html = `
    <!DOCTYPE html><html lang="es-CO"><head><meta charset="UTF-8" />
    <title>Gastos de Traspaso Cartech - ${escapeHtml(v.plate)}</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; background: #f1f5f9; padding: 18px; }
      .page { max-width: 860px; margin: 0 auto; background: #fff; border: 2px solid #003893; border-radius: 8px; padding: 22px 26px; }
      .no-print { max-width: 860px; margin: 0 auto 12px; display:flex; justify-content:space-between; align-items:center; background:#003893; color:#fff; padding:10px 16px; border-radius:8px; }
      .btn-p { background:#10b981; color:#fff; border:none; padding:8px 16px; border-radius:6px; font-weight:700; cursor:pointer; }
      .header { display:flex; justify-content:space-between; align-items:center; border-bottom:3px solid #003893; padding-bottom:12px; margin-bottom:14px; }
      .meta-grid { display:grid; grid-template-columns: repeat(4, 1fr); gap:10px; margin-bottom:14px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:10px; font-size:12px; }
      table { width:100%; border-collapse:collapse; font-size:12px; margin-bottom:14px; }
      th { background:#003893; color:#fff; padding:8px 10px; text-align:left; font-size:11px; text-transform:uppercase; }
      .liq-box { border:2px solid #003893; border-radius:8px; overflow:hidden; margin-bottom:20px; }
      .liq-title { background:#003893; color:#fff; padding:7px 12px; font-weight:800; font-size:12px; text-transform:uppercase; }
      .liq-row { display:flex; justify-content:space-between; padding:8px 14px; border-bottom:1px solid #e2e8f0; font-size:13px; }
      .liq-total { background:#eff6ff; font-size:15px; font-weight:900; color:#003893; border-bottom:none; }
      .sigs { display:grid; grid-template-columns: 1fr 1fr; gap:44px; margin-top:34px; }
      .sig { border-top:1.5px solid #0f172a; text-align:center; padding-top:6px; font-size:12px; font-weight:800; }
      @media print { body { background:#fff; padding:0; } .no-print { display:none !important; } }
    </style></head><body>
      <div class="no-print">
        <span><strong>CARTECH AUTOMÓVILES</strong> — Hoja de Gastos de Traspaso (Cliente)</span>
        <div style="display:flex; gap:8px;">
          <button class="btn-p" onclick="window.print()">Imprimir / Guardar PDF</button>
          <button class="btn-p" style="background:#475569;" onclick="window.close()">Cerrar</button>
        </div>
      </div>
      <div class="page">
        <div class="header">
          ${getCartechLogoPrintHTML()}
          <div style="text-align:center;">
            <div style="font-size:17px; font-weight:900; color:#003893;">LIQUIDACIÓN DE GASTOS DE TRASPASO</div>
            <div style="font-size:11.5px; color:#475569; margin-top:2px;">Documento Oficial para el Cliente — Cartech Automóviles</div>
          </div>
          <div style="text-align:right; background:#003893; color:#fff; padding:7px 14px; border-radius:6px;">
            <div style="font-size:9.5px; text-transform:uppercase;">Placa</div>
            <div style="font-size:19px; font-weight:900; font-family:monospace;">${escapeHtml(v.plate)}</div>
          </div>
        </div>

        <div class="meta-grid">
          <div><span style="color:#64748b; display:block; font-size:10px; font-weight:700;">VEHÍCULO</span><strong>${escapeHtml([v.brand, v.model, v.year].filter(Boolean).join(' '))}</strong></div>
          <div><span style="color:#64748b; display:block; font-size:10px; font-weight:700;">PLACA</span><strong style="font-family:monospace;">${escapeHtml(v.plate)}</strong></div>
          <div><span style="color:#64748b; display:block; font-size:10px; font-weight:700;">FECHA</span><strong>${escapeHtml(st.sheet_date || getTodayISO())}</strong></div>
          <div><span style="color:#64748b; display:block; font-size:10px; font-weight:700;">CLIENTE</span><strong>${escapeHtml(st.client_name || '-')}</strong></div>
        </div>

        <table>
          <thead>
            <tr>
              <th>CONCEPTO</th>
              <th style="text-align:right;">VENDEDOR ($)</th>
              <th style="text-align:right;">COMPRADOR ($)</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
            <tr style="background:#f1f5f9; font-weight:900; font-size:13px;">
              <td style="padding:8px 10px;">TOTALES GASTOS DE TRASPASO</td>
              <td style="padding:8px 10px; text-align:right; color:#003893;">${formatCOP(st.total_seller)}</td>
              <td style="padding:8px 10px; text-align:right; color:#003893;">${formatCOP(st.total_buyer)}</td>
            </tr>
          </tbody>
        </table>

        <div class="liq-box">
          <div class="liq-title">Liquidación al Cliente</div>
          <div class="liq-row"><span>Precio Final de Venta del Vehículo</span><strong>${formatCOP(st.sale_price)}</strong></div>
          <div class="liq-row"><span>(+) Total Gastos de Traspaso a Cargo del Comprador</span><strong>${formatCOP(st.total_buyer)}</strong></div>
          <div class="liq-row liq-total"><span>TOTAL A CANCELAR POR EL CLIENTE</span><span>${formatCOP(st.total_client_pay_live)}</span></div>
        </div>

        <div class="sigs">
          <div class="sig">LIQUIDADO POR<br/><span style="font-weight:500; font-size:10.5px; color:#64748b;">${escapeHtml(st.liquidated_by || 'Cartech Automóviles')}</span></div>
          <div class="sig">ACEPTADO POR<br/><span style="font-weight:500; font-size:10.5px; color:#64748b;">${escapeHtml(st.client_name || 'Cliente Comprador')}</span></div>
        </div>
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

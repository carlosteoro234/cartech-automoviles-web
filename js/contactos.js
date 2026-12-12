// ============================================================================
// MÓDULO DE CONTACTOS UNIFICADOS (`contacts`) CON ETIQUETAS MÚLTIPLES + 360°
// ============================================================================
let currentDirectoryTagFilter = 'TODOS';

function setDirectoryProfileTab(tagVal) {
  currentDirectoryTagFilter = tagVal || 'TODOS';
  const sel = document.getElementById('filter-dir-tipo');
  if (sel && sel.value !== currentDirectoryTagFilter) sel.value = currentDirectoryTagFilter;
  renderDirectorySheet();
}

function getContactTagBadgeClass(tag) {
  if (tag === 'Inversionista') return 'status-publicado';
  if (tag === 'Socio de Negocio') return 'status-compra';
  if (tag === 'Comerciante') return 'profile-badge-comerciante';
  if (tag === 'Taller') return 'profile-badge-proveedor';
  return 'profile-badge-cliente';
}

function findExistingDuplicateGroups() {
  const list = State.contacts || [];
  const groups = [];
  const visited = new Set();

  for (let i = 0; i < list.length; i++) {
    if (visited.has(list[i].id)) continue;
    const base = list[i];
    const baseName = normalizeNameKey(base.name);
    const basePhone = normalizePhoneKey(base.phone);
    const matches = [base];

    for (let j = i + 1; j < list.length; j++) {
      if (visited.has(list[j].id)) continue;
      const other = list[j];
      const sameName = baseName && normalizeNameKey(other.name) === baseName;
      const samePhone = basePhone && basePhone.length >= 7 && normalizePhoneKey(other.phone) === basePhone;
      if (sameName || samePhone) {
        matches.push(other);
        visited.add(other.id);
      }
    }

    if (matches.length > 1) {
      visited.add(base.id);
      groups.push(matches);
    }
  }
  return groups;
}

async function mergeDuplicateContactGroup(keepId, removeId) {
  const keep = getContactById(keepId);
  const rem = getContactById(removeId);
  if (!keep || !rem) return;
  if (!confirm(`¿Fusionar "${rem.name}" dentro de "${keep.name}"?\nSe unirán sus etiquetas y todos sus vínculos (carros, prospectos, peritajes, movimientos) pasarán a "${keep.name}".`)) return;

  const mergedTags = Array.from(new Set([...(keep.tags || []), ...(rem.tags || [])]));
  const mergedNotes = [keep.notes, rem.notes].filter((x, i, a) => x && a.indexOf(x) === i).join(' | ');
  const mergedBase = Math.max(Number(keep.capital_base) || 0, Number(rem.capital_base) || 0);

  // 1. Actualizar registro principal
  const { error: updErr } = await sb
    .from('contacts')
    .update({
      phone: keep.phone || rem.phone || '',
      email: keep.email || rem.email || '',
      document_id: keep.document_id || rem.document_id || '',
      tags: mergedTags,
      notes: mergedNotes,
      capital_base: mergedBase
    })
    .eq('id', keepId);

  if (updErr) {
    showToast('Error fusionando contacto: ' + updErr.message, 'error');
    return;
  }

  // 2. Reasignar todos los vínculos al contacto principal
  await Promise.all([
    sb.from('vehicles').update({ seller_contact_id: keepId }).eq('seller_contact_id', removeId),
    sb.from('vehicles').update({ buyer_contact_id: keepId }).eq('buyer_contact_id', removeId),
    sb.from('vehicle_participants').update({ contact_id: keepId }).eq('contact_id', removeId),
    sb.from('vehicle_expenses').update({ participant_contact_id: keepId }).eq('participant_contact_id', removeId),
    sb.from('partner_movements').update({ contact_id: keepId }).eq('contact_id', removeId),
    sb.from('prospects').update({ contact_id: keepId }).eq('contact_id', removeId),
    sb.from('inspections').update({ contact_id: keepId }).eq('contact_id', removeId)
  ]);

  // 3. Eliminar el duplicado
  const { error: delErr } = await sb.from('contacts').delete().eq('id', removeId);
  if (delErr) {
    reportSupabaseError(delErr, `eliminar el contacto duplicado "${rem.name}"`);
    return;
  }
  await logAudit('FUSION_CONTACTO', null, `Fusionado ${rem.name} en ${keep.name}`, { keepId, removeId });
  await loadAllFromSupabase(true);
  showToast(`Contactos fusionados en "${keep.name}"`);
}

function renderDirectorySheet() {
  const list = State.contacts || [];
  const search = (document.getElementById('filter-dir-search')?.value || '').toLowerCase().trim();

  // Banner automático si existen contactos duplicados (ej. Pedro Rojas)
  const dupBanner = document.getElementById('dir-duplicates-banner');
  if (dupBanner) {
    const dupGroups = findExistingDuplicateGroups();
    if (dupGroups.length === 0) {
      dupBanner.style.display = 'none';
      dupBanner.innerHTML = '';
    } else {
      dupBanner.style.display = 'flex';
      dupBanner.innerHTML = dupGroups
        .map((grp) => {
          const keep = grp[0];
          const rem = grp[1];
          return `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; width:100%;">
              <span>⚠️ Duplicado detectado: <strong>${escapeHtml(keep.name)}</strong> (${(keep.tags || []).join(', ') || 'Sin etiq.'}) y <strong>${escapeHtml(rem.name)}</strong> (${(rem.tags || []).join(', ') || 'Sin etiq.'}).</span>
              <button class="btn btn-primary btn-sm" onclick="mergeDuplicateContactGroup('${keep.id}', '${rem.id}')">Fusionar en uno solo</button>
            </div>
          `;
        })
        .join('');
    }
  }

  const countByTag = {};
  CONTACT_TAG_OPTIONS.forEach((t) => {
    countByTag[t] = list.filter((c) => Array.isArray(c.tags) && c.tags.includes(t)).length;
  });

  const kpisEl = document.getElementById('directorio-kpis');
  if (kpisEl) {
    kpisEl.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label"><span>Total Contactos</span></div>
        <div class="kpi-value">${formatNumberWithDots(list.length)}</div>
        <div class="kpi-sub">Directorio unificado en Supabase</div>
      </div>
      <div class="kpi-card kpi-purple">
        <div class="kpi-label"><span>Clientes y Comerciantes</span></div>
        <div class="kpi-value">${formatNumberWithDots(countByTag['Cliente Final'] + countByTag['Comerciante'])}</div>
        <div class="kpi-sub">Finales: ${countByTag['Cliente Final']} • Comerciantes: ${countByTag['Comerciante']}</div>
      </div>
      <div class="kpi-card kpi-green">
        <div class="kpi-label"><span>Socios e Inversionistas</span></div>
        <div class="kpi-value">${formatNumberWithDots(countByTag['Inversionista'] + countByTag['Socio de Negocio'])}</div>
        <div class="kpi-sub">Inv: ${countByTag['Inversionista']} • Negocio: ${countByTag['Socio de Negocio']}</div>
      </div>
      <div class="kpi-card kpi-amber">
        <div class="kpi-label"><span>Talleres / Proveedores</span></div>
        <div class="kpi-value">${formatNumberWithDots(countByTag['Taller'])}</div>
        <div class="kpi-sub">Servicios, latonería y repuestos</div>
      </div>
    `;
  }

  const tabsEl = document.getElementById('directorio-profile-tabs');
  if (tabsEl) {
    const tabs = [
      { id: 'TODOS', label: 'Todos', count: list.length },
      ...CONTACT_TAG_OPTIONS.map((t) => ({ id: t, label: t, count: countByTag[t] }))
    ];
    tabsEl.innerHTML = tabs
      .map(
        (t) => `
        <button class="status-tab-pill ${currentDirectoryTagFilter === t.id ? 'active' : ''}" onclick="setDirectoryProfileTab('${escapeHtml(t.id)}')">
          <span>${escapeHtml(t.label)}</span>
          <span class="status-tab-count">${formatNumberWithDots(t.count)}</span>
        </button>
      `
      )
      .join('');
  }

  const filtered = list.filter((c) => {
    const tags = Array.isArray(c.tags) ? c.tags : [];
    const matchTag = currentDirectoryTagFilter === 'TODOS' || tags.includes(currentDirectoryTagFilter);
    const blob = [c.name, c.phone, c.email, c.document_id, c.notes, tags.join(' ')].join(' ').toLowerCase();
    const matchSearch = !search || blob.includes(search);
    return matchTag && matchSearch;
  });

  const countLabel = document.getElementById('directorio-count-label');
  if (countLabel) {
    countLabel.textContent = `Mostrando ${formatNumberWithDots(filtered.length)} de ${formatNumberWithDots(list.length)} contactos`;
  }

  const tbody = document.getElementById('directorio-tbody');
  if (!tbody) return;

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align:center; padding: 26px; color: var(--text-muted);">
          No hay contactos en este filtro. Haz clic en <strong>"Nuevo Contacto"</strong> para crear uno.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map((c) => {
      const tags = Array.isArray(c.tags) ? c.tags : [];
      const tagsHtml = tags.length > 0
        ? tags.map((t) => `<span class="badge ${getContactTagBadgeClass(t)}">${escapeHtml(t)}</span>`).join(' ')
        : `<span class="badge condicion-usado">Sin etiqueta</span>`;

      const cleanPhone = String(c.phone || '').replace(/[^0-9]/g, '');
      const waPhone = cleanPhone.length === 10 ? `57${cleanPhone}` : cleanPhone;
      const waLink = waPhone
        ? `https://wa.me/${waPhone}?text=${encodeURIComponent(`Hola ${c.name}, te saluda Carlos de Cartech Automóviles.`)}`
        : '';

      const isInvestor = tags.includes('Inversionista');
      const capHtml = isInvestor
        ? `<div style="font-size:12px; color:#34d399; font-weight:700;">Base: ${formatCOP(c.capital_base || 0)}</div>`
        : `<span style="color:var(--text-muted); font-size:12px;">-</span>`;

      return `
        <tr>
          <td>
            <div style="display:flex; flex-wrap:wrap; gap:4px; margin-bottom:4px;">${tagsHtml}</div>
            <div style="font-weight:700; color:#f8fafc;">${escapeHtml(c.name)}</div>
            ${c.document_id ? `<div style="font-size:11.5px; color:var(--text-muted);">ID: ${escapeHtml(c.document_id)}</div>` : ''}
          </td>
          <td>
            <div style="font-weight:600; font-family:monospace;">${escapeHtml(c.phone || '-')}</div>
            ${c.email ? `<div style="font-size:11.5px; color:var(--text-muted);">${escapeHtml(c.email)}</div>` : ''}
            ${waLink ? `<a href="${waLink}" target="_blank" style="display:inline-block; margin-top:4px; font-size:12px; color:#34d399; font-weight:700; text-decoration:none;">WhatsApp →</a>` : ''}
          </td>
          <td>${capHtml}</td>
          <td style="max-width:240px; font-size:12.5px; color:#cbd5e1;">${escapeHtml(c.notes || '-')}</td>
          <td>
            <div style="display:flex; gap:5px; flex-wrap:wrap;">
              <button class="btn btn-outline btn-sm" onclick="exportContact360PDF('${c.id}')" title="Informe 360° en PDF">PDF 360°</button>
              <button class="btn btn-success btn-sm" onclick="exportContact360Excel('${c.id}')" title="Informe 360° en Excel">Excel 360°</button>
            </div>
          </td>
          <td>
            <div style="display:flex; gap:5px;">
              <button class="btn btn-outline btn-sm" onclick="openDirectoryModal('${c.id}')">Editar</button>
              <button class="btn btn-danger-ghost btn-sm" onclick="deleteDirectoryProfile('${c.id}')">✕</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

function onContactTagCheckboxChange() {
  const checked = Array.from(document.querySelectorAll('input[name="dir-tag"]:checked')).map((c) => c.value);
  const capGroup = document.getElementById('group-dir-capital-base');
  if (capGroup) {
    capGroup.style.display = checked.includes('Inversionista') ? 'flex' : 'none';
  }
}

function openDirectoryModal(contactId = null, defaultTag = null) {
  const form = document.getElementById('form-directory-profile');
  if (form) form.reset();

  if (contactId) {
    const c = getContactById(contactId);
    if (!c) return;
    document.getElementById('modal-dir-title').textContent = `Editar Contacto: ${c.name}`;
    document.getElementById('dir-id').value = c.id;
    document.getElementById('dir-nombre').value = c.name || '';
    document.getElementById('dir-telefono').value = c.phone || '';
    document.getElementById('dir-correo').value = c.email || '';
    document.getElementById('dir-documento').value = c.document_id || '';
    document.getElementById('dir-capital-base').value = c.capital_base ? formatNumberWithDots(c.capital_base) : '0';
    document.getElementById('dir-notas').value = c.notes || '';
    const tags = Array.isArray(c.tags) ? c.tags : [];
    document.querySelectorAll('input[name="dir-tag"]').forEach((cb) => {
      cb.checked = tags.includes(cb.value);
    });
  } else {
    document.getElementById('modal-dir-title').textContent = 'Nuevo Contacto en Directorio';
    document.getElementById('dir-id').value = '';
    document.getElementById('dir-capital-base').value = '0';
    const initialTag = defaultTag || (currentDirectoryTagFilter !== 'TODOS' ? currentDirectoryTagFilter : 'Cliente Final');
    document.querySelectorAll('input[name="dir-tag"]').forEach((cb) => {
      cb.checked = cb.value === initialTag;
    });
  }

  const dupAlert = document.getElementById('dir-duplicate-alert');
  if (dupAlert) dupAlert.style.display = 'none';
  onContactTagCheckboxChange();
  document.getElementById('modal-directory-profile')?.classList.add('open');
}

async function saveDirectoryProfile(event) {
  event.preventDefault();
  if (!sb || !State.user) return;

  const id = document.getElementById('dir-id').value;
  const nameVal = document.getElementById('dir-nombre').value.trim();
  const phoneVal = document.getElementById('dir-telefono').value.trim();

  // Validar duplicado por nombre normalizado o teléfono antes de guardar
  const dupAlert = document.getElementById('dir-duplicate-alert');
  const dup = findDuplicateContact(nameVal, phoneVal, id || null);
  if (dup) {
    const dupTags = (dup.tags || []).join(', ') || 'Sin etiquetas';
    if (dupAlert) {
      dupAlert.style.display = 'flex';
      dupAlert.innerHTML = `
        <span>⚠️ Ya existe <strong>${escapeHtml(dup.name)}</strong> (${escapeHtml(dup.phone || 'sin tel.')}) con etiquetas: <strong>[${escapeHtml(dupTags)}]</strong>. No se creará duplicado.</span>
        <button type="button" class="btn btn-primary btn-sm" onclick="openDirectoryModal('${dup.id}')">Abrir ficha y agregar etiqueta</button>
      `;
    } else {
      showToast(`Ya existe "${dup.name}" (${dupTags})`, 'warning');
    }
    return;
  }
  if (dupAlert) dupAlert.style.display = 'none';

  const tags = Array.from(document.querySelectorAll('input[name="dir-tag"]:checked')).map((c) => c.value);
  const isInvestor = tags.includes('Inversionista');

  const payload = {
    owner_id: State.user.id,
    name: nameVal,
    phone: phoneVal,
    email: document.getElementById('dir-correo').value.trim(),
    document_id: document.getElementById('dir-documento').value.trim(),
    tags: tags.length > 0 ? tags : ['Cliente Final'],
    capital_base: isInvestor ? parseCurrencyInput(document.getElementById('dir-capital-base').value) : 0,
    notes: document.getElementById('dir-notas').value.trim()
  };

  let res;
  if (id) {
    res = await sb.from('contacts').update(payload).eq('id', id).select().single();
  } else {
    res = await sb.from('contacts').insert(payload).select().single();
  }

  if (res.error) {
    showToast('Error guardando contacto: ' + res.error.message, 'error');
    return;
  }

  await loadAllFromSupabase(true);
  closeModal('modal-directory-profile');
  showToast('Contacto guardado en Supabase');
}

async function deleteDirectoryProfile(contactId) {
  const c = getContactById(contactId);
  if (!c) return;
  if (!confirm(`¿Seguro que deseas eliminar a "${c.name}" del Directorio?`)) return;

  const { error } = await sb.from('contacts').delete().eq('id', contactId);
  if (error) {
    showToast('Error eliminando contacto: ' + error.message, 'error');
    return;
  }
  await loadAllFromSupabase(true);
  showToast('Contacto eliminado');
}

// ============================================================================
// ORQUESTADOR PRINCIPAL (`main.js`): NAVEGACIÓN, BUSCADOR GLOBAL POR PLACA Y PWA
// ============================================================================
const VALID_MODULES = ['home', 'inventario', 'peritaje', 'prospectos', 'directorio', 'socios', 'gastos-propios', 'dispositivos'];
let currentActiveModule = 'home';

function getModuleFromHash() {
  const hashVal = String(window.location.hash || '').replace(/^#/, '').trim();
  return VALID_MODULES.includes(hashVal) ? hashVal : 'home';
}

function goHome() {
  openModule('home');
}

function openUserManual() {
  window.open('./Manual_Usuario_Cartech_Automoviles.html', '_blank', 'noopener');
}

function updateMobileFloatingHomeVisibility() {
  const btn = document.getElementById('mobile-floating-home-btn');
  if (!btn) return;
  const isHome = currentActiveModule === 'home';
  btn.classList.toggle('is-home-hidden', isHome);
  if (!isHome) btn.classList.remove('is-scroll-hidden');
}

function openModule(moduleId, options = {}) {
  if (!isUserAuthenticated()) {
    applyAuthUIState();
    return;
  }

  let targetModule = VALID_MODULES.includes(moduleId) ? moduleId : 'home';
  if (typeof isModuleAllowedForCurrentUser === 'function' && !isModuleAllowedForCurrentUser(targetModule)) {
    targetModule = 'home';
    showToast('No tienes permiso para acceder a este módulo.', 'warning');
  }
  const pushHistory = options.pushHistory !== false;

  currentActiveModule = targetModule;
  VALID_MODULES.forEach((id) => {
    document.getElementById(`sheet-${id}`)?.classList.toggle('active', id === targetModule);
  });

  const backBtn = document.getElementById('topbar-btn-home');
  if (backBtn) backBtn.style.display = targetModule === 'home' ? 'none' : 'inline-flex';

  updateMobileFloatingHomeVisibility();

  if (pushHistory) {
    const currentStateMod = window.history.state && window.history.state.module;
    if (currentStateMod !== targetModule || window.location.hash !== `#${targetModule}`) {
      window.history.pushState({ module: targetModule }, '', `#${targetModule}`);
    }
  }

  updateAllViews();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

window.addEventListener('popstate', (event) => {
  if (!isUserAuthenticated()) return;
  document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
  const targetMod = (event.state && event.state.module) || getModuleFromHash();
  openModule(targetMod, { pushHistory: false });
});

function updateAllViews() {
  if (typeof renderInventory === 'function') renderInventory();
  if (typeof renderPeritajeSheet === 'function') renderPeritajeSheet();
  if (typeof renderProspectsSheet === 'function') renderProspectsSheet();
  if (typeof renderDirectorySheet === 'function') renderDirectorySheet();
  if (typeof renderPartnersSheet === 'function') renderPartnersSheet();
  if (typeof renderOwnExpensesSheet === 'function') renderOwnExpensesSheet();
  if (typeof renderMasterUsersSection === 'function') renderMasterUsersSection();
}

// ============================================================================
// BUSCADOR GLOBAL POR PLACA (PROSPECTOS + PERITAJES + INVENTARIO)
// ============================================================================
function handleGlobalPlateSearch(query) {
  const resultsBox = document.getElementById('global-plate-results');
  if (!resultsBox) return;
  const q = normalizePlate(query);
  if (q.length < 2) {
    resultsBox.style.display = 'none';
    resultsBox.innerHTML = '';
    return;
  }

  const invMatches = (State.vehicles || []).filter((v) => normalizePlate(v.plate).includes(q));
  const inspMatches = (State.inspections || []).filter((i) => normalizePlate(i.plate).includes(q));
  const prospMatches = (State.prospects || []).filter((p) => normalizePlate(p.plate).includes(q));

  if (invMatches.length === 0 && inspMatches.length === 0 && prospMatches.length === 0) {
    resultsBox.innerHTML = `<div style="padding:12px; font-size:12.5px; color:var(--text-muted);">Sin resultados para placa "${escapeHtml(q)}"</div>`;
    resultsBox.style.display = 'block';
    return;
  }

  let html = '';
  invMatches.forEach((v) => {
    const isOwner = Boolean(State.user && v.owner_id === State.user.id);
    const openAction = isOwner ? `openVehicleModal('${v.id}')` : `openInvestorMirrorModal('${v.id}')`;
    html += `
      <button type="button" class="global-search-item" onclick="closeGlobalPlateSearch(); openModule('inventario'); ${openAction};">
        <span class="badge status-publicado">${escapeHtml(v.vehicle_code || 'Inventario')}</span>
        <strong>${escapeHtml(v.plate)}</strong>
        <span>${escapeHtml(v.brand || '')} ${escapeHtml(v.model || '')} (${escapeHtml(v.status)})</span>
      </button>
    `;
  });
  inspMatches.forEach((i) => {
    const isClient = typeof getInspectionType === 'function' && getInspectionType(i) === 'cliente_final';
    const isFrozen = typeof isInspectionFrozen === 'function' && isInspectionFrozen(i);
    html += `
      <button type="button" class="global-search-item" onclick="closeGlobalPlateSearch(); openModule('peritaje'); openPeritajeModal('${i.id}', ${isFrozen});">
        <span class="badge ${isClient ? 'status-vendido' : 'status-alistamiento'}">${isClient ? 'Peritaje Cliente' : 'Peritaje Previo'}</span>
        <strong>${escapeHtml(i.plate)}</strong>
        <span>${escapeHtml(i.vehicle_model || '')} • ${i.total_score || 0}%${isFrozen ? ' 🔒' : ''}</span>
      </button>
    `;
  });
  prospMatches.forEach((p) => {
    html += `
      <button type="button" class="global-search-item" onclick="closeGlobalPlateSearch(); openModule('prospectos'); setProspectCategory('${p.type}'); openProspectModal('${p.id}');">
        <span class="badge status-vendido">Prospecto ${escapeHtml(p.type)}</span>
        <strong>${escapeHtml(p.plate)}</strong>
        <span>${escapeHtml(p.vehicle_info || '')}</span>
      </button>
    `;
  });

  resultsBox.innerHTML = html;
  resultsBox.style.display = 'block';
}

function closeGlobalPlateSearch() {
  const resultsBox = document.getElementById('global-plate-results');
  const input = document.getElementById('global-plate-search');
  if (resultsBox) resultsBox.style.display = 'none';
  if (input) input.value = '';
}

document.addEventListener('click', (e) => {
  const wrap = document.getElementById('global-plate-search-wrap');
  if (wrap && !wrap.contains(e.target)) {
    const resultsBox = document.getElementById('global-plate-results');
    if (resultsBox) resultsBox.style.display = 'none';
  }
});

// ============================================================================
// SCROLL INTELIGENTE DEL BOTÓN FLOTANTE HOME (MÓVIL)
// ============================================================================
function initMobileFloatingHomeNav() {
  let lastScrollY = window.scrollY || 0;
  let ticking = false;
  window.addEventListener(
    'scroll',
    () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const btn = document.getElementById('mobile-floating-home-btn');
        const currentY = Math.max(0, window.scrollY || 0);
        if (btn && currentActiveModule !== 'home') {
          const nearBottom = window.innerHeight + currentY >= document.documentElement.scrollHeight - 52;
          if (currentY <= 36 || nearBottom || currentY < lastScrollY - 5) {
            btn.classList.remove('is-scroll-hidden');
          } else if (currentY > lastScrollY + 8 && currentY > 56) {
            btn.classList.add('is-scroll-hidden');
          }
        }
        lastScrollY = currentY;
        ticking = false;
      });
    },
    { passive: true }
  );
}

// ============================================================================
// PWA (BOTÓN DISCRETO SOLO CUANDO NO ESTÁ INSTALADA)
// ============================================================================
let deferredPrompt = null;

function setPWAInstallButtonsVisible(visible) {
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const show = Boolean(visible && !isStandalone);
  ['btn-install-pwa-topbar', 'btn-install-pwa-config'].forEach((id) => {
    const btn = document.getElementById(id);
    if (btn) btn.style.display = show ? 'inline-flex' : 'none';
  });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  setPWAInstallButtonsVisible(true);
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  setPWAInstallButtonsVisible(false);
});

async function triggerInstallPWA() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  const choice = await deferredPrompt.userChoice;
  deferredPrompt = null;
  if (choice && choice.outcome === 'accepted') setPWAInstallButtonsVisible(false);
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// ============================================================================
// ATAJOS DE TECLADO GLOBALES (PC) — MANEJADOR ÚNICO CENTRALIZADO
// ============================================================================
function isEditableTarget(el) {
  if (!el || el.nodeType !== 1) return false;
  const tag = (el.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(el.isContentEditable);
}

function isDestructiveButton(btn) {
  if (!btn) return false;
  if (btn.classList?.contains('btn-danger') || btn.dataset?.destructive === 'true') return true;
  const label = `${btn.textContent || ''} ${btn.getAttribute?.('aria-label') || ''} ${btn.getAttribute?.('onclick') || ''}`.toLowerCase();
  return /\b(eliminar|borrar|anular|liquidar|desactivar|limpiar)\b/i.test(label);
}

function getTopmostOpenModal() {
  const openModals = Array.from(document.querySelectorAll('.modal-backdrop.open'));
  if (openModals.length === 0) return null;
  return openModals
    .map((el, idx) => ({
      el,
      z: parseInt(window.getComputedStyle(el).zIndex, 10) || 0,
      openedAt: Number(el.dataset.openedAt || 0),
      idx
    }))
    .sort((a, b) => (b.z - a.z) || (b.openedAt - a.openedAt) || (b.idx - a.idx))[0].el;
}

function tryCloseModalSafely(modalEl) {
  if (!modalEl) return false;
  const isDirty = modalEl.dataset.dirty === 'true' && Boolean(modalEl.querySelector('form'));
  if (isDirty) {
    const ok = confirm('Tienes cambios sin guardar en este formulario. ¿Deseas cerrar y descartar lo escrito?');
    if (!ok) return false;
  }
  modalEl.dataset.dirty = 'false';
  modalEl.classList.remove('open');
  return true;
}

function focusGlobalPlateSearch() {
  const input = document.getElementById('global-plate-search');
  if (!input || input.offsetParent === null) return;
  input.focus({ preventScroll: true });
  input.select();
}

function initGlobalKeyboardShortcuts() {
  if (window.__cartechKeyboardShortcutsInitialized) return;
  window.__cartechKeyboardShortcutsInitialized = true;

  // 1. Rastrear orden de apertura y reiniciar estado "dirty" cada vez que abre/cierra un modal
  let openSeq = 0;
  const modalObserver = new MutationObserver((mutations) => {
    mutations.forEach((m) => {
      const el = m.target;
      if (!el || !el.classList || !el.classList.contains('modal-backdrop')) return;
      if (el.classList.contains('open')) {
        if (!el.dataset.wasOpen) {
          openSeq += 1;
          el.dataset.openedAt = String(Date.now() * 100 + openSeq);
          el.dataset.dirty = 'false';
          el.dataset.wasOpen = 'true';
        }
      } else {
        el.dataset.dirty = 'false';
        delete el.dataset.wasOpen;
      }
    });
  });

  document.querySelectorAll('.modal-backdrop').forEach((modal) => {
    modalObserver.observe(modal, { attributes: true, attributeFilter: ['class'] });
  });

  // 2. Detectar cambios reales del usuario dentro de formularios en modales ("dirty state")
  const markModalDirty = (e) => {
    if (!e.isTrusted) return;
    const modal = e.target?.closest?.('.modal-backdrop.open');
    if (modal && e.target.closest('form')) {
      modal.dataset.dirty = 'true';
    }
  };
  document.addEventListener('input', markModalDirty, true);
  document.addEventListener('change', markModalDirty, true);

  // Al enviar un formulario, limpiar estado dirty para no bloquear su cierre tras guardar
  document.addEventListener(
    'submit',
    (e) => {
      const modal = e.target?.closest?.('.modal-backdrop');
      if (modal) modal.dataset.dirty = 'false';
    },
    true
  );

  // 3. Único manejador global de teclado (no interfiere con IME / teclado virtual móvil)
  document.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    const target = e.target;
    const key = e.key;

    // A) Atajo rápido Buscador Global de Placas: Ctrl+K (o Cmd+K) y '/' fuera de campos editables
    const isCtrlK = (e.ctrlKey || e.metaKey) && !e.altKey && key.toLowerCase() === 'k';
    const isSlashShortcut = key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditableTarget(target);

    if ((isCtrlK || isSlashShortcut) && typeof isUserAuthenticated === 'function' && isUserAuthenticated()) {
      if (!getTopmostOpenModal()) {
        e.preventDefault();
        focusGlobalPlateSearch();
      }
      return;
    }

    // B) Tecla Escape: cierra primero desplegables activos, luego el modal superior con protección dirty
    if (key === 'Escape') {
      const resultsBox = document.getElementById('global-plate-results');
      if (resultsBox && resultsBox.style.display !== 'none') {
        e.preventDefault();
        resultsBox.style.display = 'none';
        if (document.activeElement?.id === 'global-plate-search') {
          document.activeElement.blur();
        }
        return;
      }

      const topModal = getTopmostOpenModal();
      if (topModal) {
        e.preventDefault();
        tryCloseModalSafely(topModal);
      }
      return;
    }

    // C) Tecla Enter: acción principal segura, bloqueada en <textarea> y acciones destructivas
    if (key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      // Regla crítica 1: Nunca enviar ni interferir dentro de <textarea> (saltos de línea normales)
      if (target && (target.tagName || '').toUpperCase() === 'TEXTAREA') {
        return;
      }

      // Buscador global de placas: Enter abre la primera coincidencia
      if (target && target.id === 'global-plate-search') {
        e.preventDefault();
        const resultsBox = document.getElementById('global-plate-results');
        if (!resultsBox || resultsBox.style.display === 'none') {
          if (typeof handleGlobalPlateSearch === 'function') handleGlobalPlateSearch(target.value);
        }
        const firstMatch = document.querySelector('#global-plate-results .global-search-item');
        if (firstMatch) firstMatch.click();
        return;
      }

      // Regla crítica 2: Bloquear Enter si el botón enfocado es destructivo (eliminar/liquidar/anular)
      const focusedBtn = target?.closest?.('button, input[type="submit"], input[type="button"]');
      if (focusedBtn && isDestructiveButton(focusedBtn)) {
        e.preventDefault();
        return;
      }

      // En formularios (login o modales): bloquear Enter si el botón principal es destructivo
      const form = target?.closest?.('form');
      if (form && isEditableTarget(target)) {
        const submitBtn = form.querySelector('button[type="submit"]:not(:disabled), input[type="submit"]:not(:disabled)');
        if (submitBtn && isDestructiveButton(submitBtn)) {
          e.preventDefault();
          return;
        }
        // Si es un <select>, permitir que Enter ejecute el envío seguro del formulario
        if ((target.tagName || '').toUpperCase() === 'SELECT' && submitBtn) {
          e.preventDefault();
          if (typeof form.requestSubmit === 'function') {
            form.requestSubmit(submitBtn);
          } else {
            submitBtn.click();
          }
        }
      }
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initMobileFloatingHomeNav();
  initGlobalKeyboardShortcuts();
  initSupabaseAuth();
});

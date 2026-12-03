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
    html += `
      <button type="button" class="global-search-item" onclick="closeGlobalPlateSearch(); openModule('inventario'); openVehicleModal('${v.id}');">
        <span class="badge status-publicado">Inventario</span>
        <strong>${escapeHtml(v.plate)}</strong>
        <span>${escapeHtml(v.brand || '')} ${escapeHtml(v.model || '')} (${escapeHtml(v.status)})</span>
      </button>
    `;
  });
  inspMatches.forEach((i) => {
    html += `
      <button type="button" class="global-search-item" onclick="closeGlobalPlateSearch(); openModule('peritaje'); openPeritajeModal('${i.id}', false);">
        <span class="badge status-alistamiento">Peritaje</span>
        <strong>${escapeHtml(i.plate)}</strong>
        <span>${escapeHtml(i.vehicle_model || '')} • ${i.total_score || 0}%</span>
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

document.addEventListener('DOMContentLoaded', () => {
  initMobileFloatingHomeNav();
  initSupabaseAuth();
});

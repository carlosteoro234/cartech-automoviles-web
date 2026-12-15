// ============================================================================
// RESPALDO NOCTURNO AUTOMÁTICO (SUPABASE PRODUCCIÓN -> GOOGLE DRIVE 5 TB)
// Plataforma: Google Apps Script (100% gratis en tu cuenta de Google)
// ============================================================================
// INSTRUCCIONES DE INSTALACIÓN (3 MINUTOS):
// 1. Entra a https://script.google.com -> "Nuevo proyecto" -> ponle de título:
//    "Cartech Backup Nocturno Supabase"
// 2. Borra el código de ejemplo y pega TODO este archivo.
// 3. En el menú izquierdo ve a "Configuración del proyecto" (icono engranaje)
//    -> "Propiedades de la secuencia de comandos" -> "Agregar propiedad":
//      - SUPABASE_PROD_URL      = https://TU-PROYECTO-PROD.supabase.co
//      - SUPABASE_SERVICE_ROLE  = tu_llave_service_role_de_produccion (secreta)
//    (NUNCA pegues estas llaves en el código; así quedan guardadas cifradas).
// 4. Haz clic en "Ejecutar" sobre la función `ejecutarRespaldoDiarioCartech`
//    para autorizar Google Drive y comprobar que crea la carpeta `Cartech_Backups`.
// 5. En el menú izquierdo ve a "Activadores" (reloj) -> "Agregar activador":
//      - Función: ejecutarRespaldoDiarioCartech
//      - Fuente del evento: Según el tiempo
//      - Tipo: Temporizador por día
//      - Hora: 23:00 a 00:00 (11:00 p.m. hora Colombia)
// ============================================================================

const CARTECH_BACKUP_FOLDER = 'Cartech_Backups';
const MAX_DAYS_TO_KEEP = 90;

const CARTECH_TABLES = [
  'profiles',
  'contacts',
  'money_locations',
  'vehicles',
  'vehicle_participants',
  'vehicle_expenses',
  'partner_movements',
  'own_expenses',
  'transfer_sheets',
  'prospects',
  'inspections',
  'audit_logs'
];

function ejecutarRespaldoDiarioCartech() {
  const props = PropertiesService.getScriptProperties();
  const baseUrl = (props.getProperty('SUPABASE_PROD_URL') || '').replace(/\/+$/, '');
  const serviceKey = props.getProperty('SUPABASE_SERVICE_ROLE') || '';

  if (!baseUrl || !serviceKey) {
    throw new Error('Faltan las propiedades SUPABASE_PROD_URL o SUPABASE_SERVICE_ROLE en Configuración del proyecto.');
  }

  const now = new Date();
  const fechaStr = Utilities.formatDate(now, 'America/Bogota', 'yyyy-MM-dd');
  const backupData = {
    meta: {
      app: 'Cartech Automóviles — Producción',
      generated_at: now.toISOString(),
      timezone: 'America/Bogota',
      tables_count: CARTECH_TABLES.length
    },
    tables: {}
  };

  CARTECH_TABLES.forEach(function (tableName) {
    const url = baseUrl + '/rest/v1/' + tableName + '?select=*';
    const resp = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: {
        apikey: serviceKey,
        Authorization: 'Bearer ' + serviceKey,
        Accept: 'application/json'
      },
      muteHttpExceptions: true
    });

    const code = resp.getResponseCode();
    if (code >= 200 && code < 300) {
      backupData.tables[tableName] = JSON.parse(resp.getContentText() || '[]');
    } else {
      backupData.tables[tableName] = { error: 'HTTP ' + code, body: resp.getContentText() };
    }
  });

  const folder = obtenerOCrearCarpetaDrive(CARTECH_BACKUP_FOLDER);
  const fileName = 'Cartech_Produccion_' + fechaStr + '.json';
  const jsonText = JSON.stringify(backupData, null, 2);

  // Si ya existía un respaldo hoy, reemplazarlo para mantener 1 archivo limpio por día
  const existing = folder.getFilesByName(fileName);
  while (existing.hasNext()) {
    existing.next().setTrashed(true);
  }
  folder.createFile(fileName, jsonText, MimeType.PLAIN_TEXT);

  limpiarRespaldosAntiguos(folder, MAX_DAYS_TO_KEEP);
  Logger.log('Respaldo exitoso: ' + fileName);
}

function obtenerOCrearCarpetaDrive(folderName) {
  const folders = DriveApp.getFoldersByName(folderName);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(folderName);
}

function limpiarRespaldosAntiguos(folder, maxDays) {
  const cutoff = new Date(Date.now() - maxDays * 24 * 60 * 60 * 1000);
  const files = folder.getFiles();
  while (files.hasNext()) {
    const f = files.next();
    if (f.getDateCreated() < cutoff) {
      f.setTrashed(true);
    }
  }
}

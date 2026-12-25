/**
 * TradeFourge Drive - Bidirectional Cloud Synchronization Endpoint
 * GET  /api/drive/sync?mode=meta|full
 * POST /api/drive/sync  (action: 'push' | 'save_export')
 */

const {
  getQueryParams,
  sendJson,
  parseJsonBody,
  verifySameOriginMutation,
  sanitizeErrorForClient
} = require('../http');
const { requireDriveContext } = require('../drive-session');
const {
  discoverDriveWorkspace,
  ensureFolderStructure,
  listUserDataFiles,
  readDatabase,
  readMetadataOnly,
  hasLegacyDataHint,
  readJsonFile,
  writeDomainFile,
  createBackupSnapshot,
  migrateLegacyBackupsToCanonical,
  inspectLegacyBackupsFolderIds,
  saveExportFile
} = require('../drive');
const {
  buildTradesPayload,
  buildJournalPayload,
  buildSettingsPayload,
  buildMetadataPayload,
  computeDomainChecksums,
  extractSnapshotFromRemoteDb,
  buildBackupBundle,
  normalizeRemoteRevisions
} = require('../sync-engine');

function buildSplitDomainPayloads({ snapshot, userEmail, nowIso }) {
  const accountsList = Array.isArray(snapshot.accounts) ? snapshot.accounts : [];
  const settingsByAccountId = {};
  for (const acc of accountsList) {
    if (!acc || !acc.id) continue;
    settingsByAccountId[acc.id] = {
      startingBalance: Number(acc.startingBalance) || 0,
      currency: acc.currency || 'INR',
      broker: acc.broker || 'Exness',
      name: acc.name || acc.id
    };
  }
  const s = snapshot.settings && typeof snapshot.settings === 'object' ? snapshot.settings : {};
  const deletedAccountIds = Array.isArray(snapshot.deletedAccountIds)
    ? snapshot.deletedAccountIds.map(String).filter(Boolean)
    : Array.isArray(s.deletedAccountIds)
      ? s.deletedAccountIds.map(String).filter(Boolean)
      : [];
  return {
    accountsPayload: {
      schemaVersion: 2,
      userEmail,
      updatedAt: nowIso,
      source: 'web',
      accounts: accountsList,
      deletedAccountIds
    },
    accountSettingsPayload: {
      schemaVersion: 2,
      userEmail,
      updatedAt: nowIso,
      source: 'web',
      settingsByAccountId
    },
    appSettingsPayload: {
      schemaVersion: 2,
      userEmail,
      updatedAt: nowIso,
      source: 'web',
      selectedAccountId: snapshot.selectedAccountId || s.selectedAccountId || 'all',
      deletedAccountIds,
      activeTheme: snapshot.theme || s.theme || 'classic',
      dateRangeFilter: snapshot.dateRangeFilter || s.dateRangeFilter || { mode: 'all' }
    }
  };
}

async function _handleGet(req, res) {
  const { driveCtx, getSession } = await requireDriveContext(req, res);
  const session = getSession();
  const query = getQueryParams(req);
  const mode = query.get('mode') === 'meta' ? 'meta' : 'full';

  if (mode === 'meta') {
    const cachedFolderIds = {
      root: query.get('rootId') || null,
      userData: query.get('userDataId') || null,
      backups: query.get('backupsId') || null,
      exports: query.get('exportsId') || null
    };
    const ws = await discoverDriveWorkspace(driveCtx, { inspectPayloads: false, cachedFolderIds });
    if (!ws.exists || !ws.folderIds) {
      return sendJson(res, 200, {
        ok: true,
        mode: 'meta',
        folderExists: false,
        folderIds: null,
        metadataFileId: null,
        metadata: null,
        legacyAvailable: false,
        user: session.user
      });
    }

    const metaRes = (ws.primaryEval && ws.primaryEval.payloadRead)
      ? {
          fileId: (ws.primaryEval.filesMap && ws.primaryEval.filesMap.metadata && ws.primaryEval.filesMap.metadata.id) || null,
          metadata: ws.primaryEval.payload.metadata || null
        }
      : await readMetadataOnly(driveCtx, { folderIds: ws.folderIds });

    let legacyAvailable = false;
    if (!metaRes.metadata || Number((metaRes.metadata.counts && metaRes.metadata.counts.trades) || 0) === 0) {
      legacyAvailable = await hasLegacyDataHint(driveCtx, ws);
    }
    return sendJson(res, 200, {
      ok: true,
      mode: 'meta',
      folderExists: true,
      folderIds: ws.folderIds,
      metadataFileId: metaRes.fileId,
      metadata: metaRes.metadata,
      legacyAvailable,
      user: session.user
    });
  }

  const cachedFolderIds = {
    root: query.get('rootId') || null,
    userData: query.get('userDataId') || null,
    backups: query.get('backupsId') || null,
    exports: query.get('exportsId') || null
  };

  let remoteDb = await readDatabase(driveCtx, {
    ownerSub: session.user.sub,
    cachedFolderIds
  });

  let migratedToTradeSyncLabs = false;
  let migratedBackupsCount = 0;

  // Automatically create My Drive / TradeSync Labs & migrate legacy TradeFourge data + backups
  if (!remoteDb.folderExists || remoteDb.rootName !== 'TradeSync Labs') {
    const ensured = await ensureFolderStructure(driveCtx, session.user.sub);
    const legacyBackupIds = await inspectLegacyBackupsFolderIds(driveCtx, ensured.folderIds.root);
    if (legacyBackupIds.length > 0 && ensured.folderIds.backups) {
      migratedBackupsCount = await migrateLegacyBackupsToCanonical(driveCtx, {
        canonicalBackupsFolderId: ensured.folderIds.backups,
        legacyBackupFolderIds: legacyBackupIds
      });
    }

    if (remoteDb.exists) {
      const nowIso = new Date().toISOString();
      const legacySnap = extractSnapshotFromRemoteDb(remoteDb);
      const tradesPayload = buildTradesPayload(legacySnap, nowIso);
      const journalPayload = buildJournalPayload(legacySnap, nowIso);
      const settingsPayload = buildSettingsPayload(legacySnap, session.user, nowIso);
      const { accountsPayload, accountSettingsPayload, appSettingsPayload } = buildSplitDomainPayloads({
        snapshot: legacySnap,
        userEmail: session.user.email || '',
        nowIso
      });
      const checksums = computeDomainChecksums({ tradesPayload, journalPayload, settingsPayload });
      const newFileIds = { metadata: null, trades: null, journal: null, settings: null };

      await Promise.all([
        writeDomainFile(driveCtx, { domainName: 'trades', userDataFolderId: ensured.folderIds.userData, data: tradesPayload }).then((f) => { newFileIds.trades = f.id; }),
        writeDomainFile(driveCtx, { domainName: 'journal', userDataFolderId: ensured.folderIds.userData, data: journalPayload }).then((f) => { newFileIds.journal = f.id; }),
        writeDomainFile(driveCtx, { domainName: 'settings', userDataFolderId: ensured.folderIds.userData, data: settingsPayload }).then((f) => { newFileIds.settings = f.id; }),
        writeDomainFile(driveCtx, { domainName: 'accounts', userDataFolderId: ensured.folderIds.userData, data: accountsPayload }),
        writeDomainFile(driveCtx, { domainName: 'account_settings', userDataFolderId: ensured.folderIds.userData, data: accountSettingsPayload }),
        writeDomainFile(driveCtx, { domainName: 'app_settings', userDataFolderId: ensured.folderIds.userData, data: appSettingsPayload })
      ]);

      const metaPayload = buildMetadataPayload({
        owner: session.user,
        folderIds: ensured.folderIds,
        revisions: { trades: 1, journal: 1, settings: 1 },
        checksums,
        counts: { trades: (legacySnap.trades || []).length },
        migratedLocalHash: '',
        nowIso
      });
      const metaRes = await writeDomainFile(driveCtx, {
        domainName: 'metadata',
        userDataFolderId: ensured.folderIds.userData,
        data: metaPayload
      });
      newFileIds.metadata = metaRes.id;
      migratedToTradeSyncLabs = true;
      remoteDb = await readDatabase(driveCtx, { ownerSub: session.user.sub, cachedFolderIds: ensured.folderIds });
    } else {
      remoteDb.folderExists = true;
      remoteDb.rootName = 'TradeSync Labs';
      remoteDb.folderIds = ensured.folderIds;
    }
  }

  let accountsJson = null;
  let accountSettingsJson = null;
  let appSettingsJson = null;
  let parrotChatsJson = null;
  if (remoteDb.folderIds && remoteDb.folderIds.userData) {
    try {
      const filesMap = await listUserDataFiles(driveCtx, remoteDb.folderIds.userData);
      const [accRes, accSetRes, appSetRes, parrotRes] = await Promise.all([
        filesMap.accounts ? readJsonFile(driveCtx, filesMap.accounts.id).catch(() => null) : Promise.resolve(null),
        filesMap.account_settings ? readJsonFile(driveCtx, filesMap.account_settings.id).catch(() => null) : Promise.resolve(null),
        filesMap.app_settings ? readJsonFile(driveCtx, filesMap.app_settings.id).catch(() => null) : Promise.resolve(null),
        filesMap.parrot_chats ? readJsonFile(driveCtx, filesMap.parrot_chats.id).catch(() => null) : Promise.resolve(null)
      ]);
      accountsJson = accRes;
      accountSettingsJson = accSetRes;
      appSettingsJson = appSetRes;
      parrotChatsJson = parrotRes;
    } catch {}
  }

  return sendJson(res, 200, {
    ok: true,
    mode: 'full',
    folderExists: Boolean(remoteDb.folderExists),
    rootName: remoteDb.rootName || null,
    migratedToTradeSyncLabs,
    migratedBackupsCount,
    folderIds: remoteDb.folderIds,
    fileIds: remoteDb.fileIds,
    exists: remoteDb.exists,
    legacySource: remoteDb.legacySource,
    legacyRootName: remoteDb.legacyRootName || null,
    metadata: remoteDb.metadata,
    trades: remoteDb.trades,
    journal: remoteDb.journal,
    settings: remoteDb.settings,
    accounts: remoteDb.accounts,
    accountsJson,
    accountSettingsJson,
    appSettingsJson,
    parrotChatsJson,
    user: session.user
  });
}

async function _handlePost(req, res) {
  if (!verifySameOriginMutation(req)) {
    return sendJson(res, 403, { ok: false, code: 'FORBIDDEN_ORIGIN', message: 'Cross-origin request rejected.' });
  }

  const body = await parseJsonBody(req);
  if (!body || typeof body !== 'object') {
    return sendJson(res, 400, { ok: false, code: 'INVALID_BODY', message: 'Request body must be a JSON object.' });
  }

  const { driveCtx, getSession } = await requireDriveContext(req, res);
  const session = getSession();
  const action = body.action || 'push';

  if (action === 'save_export') {
    if (body.content === undefined || body.content === null) {
      return sendJson(res, 400, { ok: false, code: 'MISSING_CONTENT', message: 'Export content is required.' });
    }
    const ensured = await ensureFolderStructure(driveCtx, session.user.sub, body.cachedFolderIds || {});
    const created = await saveExportFile(driveCtx, {
      exportsFolderId: ensured.folderIds.exports,
      fileName: body.fileName || `tradesync-export-${new Date().toISOString().slice(0, 10)}.json`,
      content: body.content,
      mimeType: body.mimeType || 'application/json'
    });
    return sendJson(res, 200, {
      ok: true,
      action: 'save_export',
      folderIds: ensured.folderIds,
      file: created
    });
  }

  if (action !== 'push') {
    return sendJson(res, 400, { ok: false, code: 'UNKNOWN_ACTION', message: `Unsupported sync action: ${action}` });
  }

  const snapshot = body.snapshot && typeof body.snapshot === 'object' ? body.snapshot : null;
  if (!snapshot || !Array.isArray(snapshot.trades)) {
    return sendJson(res, 400, { ok: false, code: 'INVALID_SNAPSHOT', message: 'Snapshot with a trades array is required.' });
  }

  const remoteDb = await readDatabase(driveCtx, {
    ownerSub: session.user.sub,
    cachedFolderIds: body.cachedFolderIds || {}
  });

  const remoteTradesCount = Array.isArray(remoteDb.trades && remoteDb.trades.trades)
    ? remoteDb.trades.trades.length
    : 0;

  // Empty-overwrite guard: prevent unintentional wipe of non-empty remote history
  if (remoteTradesCount > 0 && snapshot.trades.length === 0 && !body.allowEmptyOverwrite) {
    return sendJson(res, 409, {
      ok: false,
      code: 'EMPTY_OVERWRITE_BLOCKED',
      message: 'Blocked overwrite of non-empty Google Drive trade history with an empty dataset.',
      remoteDb
    });
  }

  // Concurrent revision / checksum conflict check
  if (!body.force && remoteDb.exists && body.expectedRevisions && typeof body.expectedRevisions === 'object') {
    const remoteRevs = normalizeRemoteRevisions(remoteDb.metadata);
    const remoteSums = (remoteDb.metadata && remoteDb.metadata.checksums) || {};
    const expRevs = body.expectedRevisions;
    const expSums = body.expectedChecksums || {};

    const expTradesRev = Number(expRevs.trades) || 0;
    const expJournalRev = Number(expRevs.journal !== undefined ? expRevs.journal : expRevs.settings) || 0;
    const expSettingsRev = Number(expRevs.settings !== undefined ? expRevs.settings : expRevs.accounts) || 0;

    const remoteJournalSum = remoteSums.journal || remoteSums.settings || '';
    const expJournalSum = expSums.journal || expSums.settings || '';
    const remoteSettingsSum = remoteSums.settings || remoteSums.accounts || '';
    const expSettingsSum = expSums.settings || expSums.accounts || '';

    const drifted =
      remoteRevs.trades > expTradesRev ||
      remoteRevs.journal > expJournalRev ||
      remoteRevs.settings > expSettingsRev ||
      Boolean(remoteSums.trades && expSums.trades && remoteSums.trades !== expSums.trades) ||
      Boolean(remoteJournalSum && expJournalSum && remoteJournalSum !== expJournalSum) ||
      Boolean(remoteSettingsSum && expSettingsSum && remoteSettingsSum !== expSettingsSum);

    if (drifted) {
      return sendJson(res, 409, {
        ok: false,
        code: 'CONFLICT',
        message: 'Google Drive data changed in another session or device.',
        remoteDb
      });
    }
  }

  let folderIds = remoteDb.folderIds;
  let writingToNewCanonical = false;
  if (
    !folderIds ||
    !folderIds.root ||
    !folderIds.userData ||
    remoteDb.rootName !== 'TradeSync Labs' ||
    (body.createSafetyBackup && remoteDb.exists && !folderIds.backups)
  ) {
    const ensured = await ensureFolderStructure(
      driveCtx,
      session.user.sub
    );
    if (remoteDb.rootName !== 'TradeSync Labs') {
      writingToNewCanonical = true;
    }
    folderIds = ensured.folderIds;
  }

  let backupFile = null;
  if (body.createSafetyBackup && remoteDb.exists && folderIds && folderIds.backups) {
    const existingRemoteSnap = extractSnapshotFromRemoteDb(remoteDb);
    const bundle = buildBackupBundle({
      snapshot: existingRemoteSnap,
      owner: session.user,
      reason: body.backupReason || 'pre-sync'
    });
    backupFile = await createBackupSnapshot(driveCtx, {
      backupsFolderId: folderIds.backups,
      reason: body.backupReason || 'pre-sync',
      bundle
    });
  }

  const nowIso = new Date().toISOString();
  const fileIds = writingToNewCanonical
    ? { metadata: null, trades: null, journal: null, settings: null }
    : Object.assign(
        { metadata: null, trades: null, journal: null, settings: null },
        remoteDb.fileIds || {}
      );

  const currentRevs = normalizeRemoteRevisions(remoteDb.metadata);
  const currentChecksums = (remoteDb.metadata && remoteDb.metadata.checksums) || {};
  const rawDirty = body.dirtyDomains && typeof body.dirtyDomains === 'object' ? body.dirtyDomains : null;
  const dirty = rawDirty
    ? {
        trades: Boolean(rawDirty.trades),
        journal: rawDirty.journal !== undefined ? Boolean(rawDirty.journal) : Boolean(rawDirty.settings),
        settings: Boolean(rawDirty.settings || rawDirty.accounts)
      }
    : { trades: true, journal: true, settings: true };
  const forceAll = Boolean(body.forceAllDomains || remoteDb.legacySource || !remoteDb.exists);

  const tradesPayload = buildTradesPayload(snapshot, nowIso);
  const journalPayload = buildJournalPayload(snapshot, nowIso);
  const settingsPayload = buildSettingsPayload(snapshot, session.user, nowIso);
  const nextChecksums = computeDomainChecksums({ tradesPayload, journalPayload, settingsPayload });

  const nextRevisions = {
    trades: Math.max(1, currentRevs.trades),
    journal: Math.max(1, currentRevs.journal),
    settings: Math.max(1, currentRevs.settings)
  };

  const uploads = [];
  if (dirty.trades || !fileIds.trades || forceAll) {
    nextRevisions.trades = Math.max(1, currentRevs.trades + 1);
    uploads.push(
      writeDomainFile(driveCtx, {
        domainName: 'trades',
        userDataFolderId: folderIds.userData,
        fileId: fileIds.trades,
        data: tradesPayload
      }).then((f) => {
        fileIds.trades = f.id;
      })
    );
  }
  if (dirty.journal || !fileIds.journal || forceAll) {
    nextRevisions.journal = Math.max(1, currentRevs.journal + 1);
    uploads.push(
      writeDomainFile(driveCtx, {
        domainName: 'journal',
        userDataFolderId: folderIds.userData,
        fileId: fileIds.journal,
        data: journalPayload
      }).then((f) => {
        fileIds.journal = f.id;
      })
    );
  }
  if (dirty.settings || !fileIds.settings || forceAll) {
    nextRevisions.settings = Math.max(1, currentRevs.settings + 1);
    uploads.push(
      writeDomainFile(driveCtx, {
        domainName: 'settings',
        userDataFolderId: folderIds.userData,
        fileId: fileIds.settings,
        data: settingsPayload
      }).then((f) => {
        fileIds.settings = f.id;
      })
    );
  }

  // Always keep separate TradeSync Labs files updated (accounts.json, account_settings.json, app_settings.json)
  if (folderIds && folderIds.userData) {
    const existingDomainFiles = await listUserDataFiles(driveCtx, folderIds.userData).catch(() => ({}));
    const { accountsPayload, accountSettingsPayload, appSettingsPayload } = buildSplitDomainPayloads({
      snapshot,
      userEmail: session.user.email || '',
      nowIso
    });
    if (Array.isArray(snapshot.accounts) && snapshot.accounts.length > 0) {
      uploads.push(
        writeDomainFile(driveCtx, {
          domainName: 'accounts',
          userDataFolderId: folderIds.userData,
          fileId: existingDomainFiles.accounts ? existingDomainFiles.accounts.id : null,
          data: accountsPayload
        })
      );
      uploads.push(
        writeDomainFile(driveCtx, {
          domainName: 'account_settings',
          userDataFolderId: folderIds.userData,
          fileId: existingDomainFiles.account_settings ? existingDomainFiles.account_settings.id : null,
          data: accountSettingsPayload
        })
      );
    }
    uploads.push(
      writeDomainFile(driveCtx, {
        domainName: 'app_settings',
        userDataFolderId: folderIds.userData,
        fileId: existingDomainFiles.app_settings ? existingDomainFiles.app_settings.id : null,
        data: appSettingsPayload
      })
    );
    if (snapshot.parrotChats && typeof snapshot.parrotChats === 'object') {
      uploads.push(
        writeDomainFile(driveCtx, {
          domainName: 'parrot_chats',
          userDataFolderId: folderIds.userData,
          fileId: existingDomainFiles.parrot_chats ? existingDomainFiles.parrot_chats.id : null,
          data: {
            schemaVersion: 2,
            userEmail: session.user.email || '',
            updatedAt: nowIso,
            sessions: Array.isArray(snapshot.parrotChats.sessions) ? snapshot.parrotChats.sessions : [],
            activeSessionId: snapshot.parrotChats.activeSessionId || null
          }
        })
      );
    }
  }

  if (uploads.length > 0) {
    await Promise.all(uploads);
  }

  const migratedLocalHash = body.migratedLocalHash !== undefined
    ? String(body.migratedLocalHash || '')
    : String((remoteDb.metadata && remoteDb.metadata.migratedLocalHash) || '');

  const metadataPayload = buildMetadataPayload({
    owner: session.user,
    folderIds,
    revisions: nextRevisions,
    checksums: {
      trades: nextChecksums.trades || currentChecksums.trades || '',
      journal: nextChecksums.journal || currentChecksums.journal || '',
      settings: nextChecksums.settings || currentChecksums.settings || ''
    },
    counts: { trades: tradesPayload.trades.length },
    migratedLocalHash,
    nowIso
  });

  const metaFileRes = await writeDomainFile(driveCtx, {
    domainName: 'metadata',
    userDataFolderId: folderIds.userData,
    fileId: fileIds.metadata,
    data: metadataPayload
  });
  fileIds.metadata = metaFileRes.id;

  let verified = true;
  if (body.verify !== false) {
    try {
      const [readTrades, readMeta] = await Promise.all([
        fileIds.trades ? readJsonFile(driveCtx, fileIds.trades) : null,
        fileIds.metadata ? readJsonFile(driveCtx, fileIds.metadata) : null
      ]);
      const remoteCount = Array.isArray(readTrades && readTrades.trades) ? readTrades.trades.length : -1;
      const metaCount = readMeta && readMeta.counts ? readMeta.counts.trades : undefined;
      verified = remoteCount === tradesPayload.trades.length && (metaCount === undefined || metaCount === tradesPayload.trades.length);
    } catch (e) {
      verified = false;
    }
  }

  return sendJson(res, 200, {
    ok: true,
    verified,
    folderIds,
    fileIds,
    metadata: metadataPayload,
    backupFile
  });
}

module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      return await _handleGet(req, res);
    }
    if (req.method === 'POST') {
      return await _handlePost(req, res);
    }
    return sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' });
  } catch (err) {
    const safe = sanitizeErrorForClient(err, 'Google Drive synchronization failed.');
    return sendJson(res, safe.status, {
      ok: false,
      code: safe.code,
      message: safe.message
    });
  }
};

import { pb } from './pbClient'
import { normalizeHexColor } from './sc2Formatters'
import { hashReplayBytesJs } from '../wasm/sc2WasmKernel'
import { buildZipBlob } from './zipBuilder'
import {
    sanitizeReplayFilename,
    validateParsedReplay,
    validateReplayBuffer,
    validateReplayFileMeta,
} from './replayUploadValidator'

export async function computeReplayHash(buffer) {
    const bytes =
        buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0)
    if (
        typeof globalThis !== 'undefined' &&
        globalThis.crypto?.subtle?.digest
    ) {
        const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
        return Array.from(new Uint8Array(digest))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('')
    }
    // Deterministic fallback hash when WebCrypto subtle is unavailable
    return `${hashReplayBytesJs(bytes)}${bytes.length.toString(16).padStart(8, '0')}`
}

export function mapRecordToReplay(record, fileToken = '') {
    let parsed = record?.parsedData
    if (typeof parsed === 'string') {
        try {
            parsed = JSON.parse(parsed)
        } catch (_) {
            parsed = null
        }
    }

    const base = parsed && typeof parsed === 'object' ? parsed : {}
    const dateIso =
        base.date ||
        record?.replayDate ||
        record?.created ||
        new Date().toISOString()
    const isShared = Boolean(record?.isShared)
    const canDelete =
        record?.canDelete !== undefined ? Boolean(record.canDelete) : !isShared
    const hasSharedFile =
        isShared &&
        Boolean(record?.hasReplayFile || record?.replayFile) &&
        Boolean(record?.id)
    let downloadUrl = null
    if (hasSharedFile) {
        downloadUrl = `/api/replays/${encodeURIComponent(record.id)}/download${
            fileToken ? `?token=${encodeURIComponent(fileToken)}` : ''
        }`
    } else if (
        !isShared &&
        record?.replayFile &&
        typeof pb.files?.getURL === 'function'
    ) {
        downloadUrl = pb.files.getURL(
            {
                collectionId: record.collectionId || 'replays',
                collectionName: record.collectionName || 'replays',
                ...record,
            },
            record.replayFile,
            fileToken ? { token: fileToken } : undefined
        )
    }

    return {
        ...base,
        id: record?.id || base.id || record?.replayKey,
        dbId: record?.id || null,
        replayKey: record?.replayKey || base.id || '',
        hash: record?.hash || base.hash || '',
        replayFile: record?.replayFile || null,
        downloadUrl,
        isShared,
        canDelete,
        filename: base.filename || record?.filename || 'replay.SC2Replay',
        mapName: base.mapName || record?.mapName || 'Unknown Map',
        expansion: base.expansion || record?.expansion || 'LotV',
        releaseString: base.releaseString || record?.releaseString || '',
        build: base.build ?? record?.build ?? null,
        gameType: base.gameType || record?.gameType || '1v1',
        category: base.category || record?.category || 'AutoMM',
        region: base.region || record?.region || 'GLOBAL',
        durationSeconds: base.durationSeconds ?? record?.durationSeconds ?? 0,
        lengthText: base.lengthText || '00:00',
        date: dateIso,
        dateDay: base.dateDay || String(dateIso).slice(0, 10),
        players: Array.isArray(base.players)
            ? base.players.map((p) =>
                  p && typeof p === 'object'
                      ? { ...p, color: normalizeHexColor(p.color) }
                      : p
              )
            : [],
        eventCounts: base.eventCounts || {
            total: 0,
            game: 0,
            tracker: 0,
            message: 0,
        },
        messages: Array.isArray(base.messages) ? base.messages : [],
    }
}

const FILE_TOKEN_TTL_MS = 30000
const fileTokenCache = new WeakMap()

export async function getProtectedFileToken({ pbClient = pb } = {}) {
    if (
        typeof pbClient.files?.getToken !== 'function' ||
        !pbClient.authStore?.isValid
    ) {
        return ''
    }
    const authToken = pbClient.authStore?.token || ''
    const now = Date.now()
    const cached = fileTokenCache.get(pbClient)
    if (
        cached &&
        cached.authToken === authToken &&
        now - cached.cachedAt < FILE_TOKEN_TTL_MS
    ) {
        return cached.token
    }
    try {
        const token = (await pbClient.files.getToken()) || ''
        if (token) {
            fileTokenCache.set(pbClient, { authToken, token, cachedAt: now })
        }
        return token
    } catch (_) {
        return ''
    }
}

async function fetchReplayApiWithFileToken(url, { pbClient, fetchFn }) {
    const token = pbClient.authStore?.token || ''
    if (typeof fetchFn !== 'function' || !token) return null
    const [res, fileToken] = await Promise.all([
        fetchFn(url, {
            headers: { Authorization: `Bearer ${token}` },
        }),
        getProtectedFileToken({ pbClient }),
    ])
    if (!res.ok) return null
    const body = await res.json().catch(() => null)
    return body ? { body, fileToken } : null
}

function buildLibraryUrl({ summary = true, limit = 0, before = '' } = {}) {
    const params = []
    if (summary) params.push('summary=1')
    if (Number(limit) > 0) params.push(`limit=${Math.floor(Number(limit))}`)
    if (before) params.push(`before=${encodeURIComponent(String(before))}`)
    return params.length > 0
        ? `/api/replays/library?${params.join('&')}`
        : '/api/replays/library'
}

export async function fetchUserReplays({
    summary = true,
    limit = 0,
    before = '',
    pbClient = pb,
    fetchFn = typeof fetch === 'function' ? fetch : null,
} = {}) {
    try {
        const url = buildLibraryUrl({ summary, limit, before })
        const result = await fetchReplayApiWithFileToken(url, {
            pbClient,
            fetchFn,
        })
        if (result && Array.isArray(result.body?.items)) {
            return result.body.items.map((record) =>
                mapRecordToReplay(record, result.fileToken)
            )
        }
    } catch (_) {
        // Fall back to direct collection query if custom route is unavailable
    }

    const [records, fileToken] = await Promise.all([
        pbClient.collection('replays').getFullList({
            sort: 'replayDate,created',
        }),
        getProtectedFileToken({ pbClient }),
    ])
    return records.map((record) => mapRecordToReplay(record, fileToken))
}

export async function fetchUserReplaysPage({
    summary = true,
    limit = 500,
    before = '',
    pbClient = pb,
    fetchFn = typeof fetch === 'function' ? fetch : null,
} = {}) {
    const url = buildLibraryUrl({ summary, limit, before })
    const result = await fetchReplayApiWithFileToken(url, {
        pbClient,
        fetchFn,
    })
    if (!result || !Array.isArray(result.body?.items)) {
        return { items: [], hasMore: false, nextBefore: '' }
    }
    return {
        items: result.body.items.map((record) =>
            mapRecordToReplay(record, result.fileToken)
        ),
        hasMore: Boolean(result.body.hasMore),
        nextBefore: String(result.body.nextBefore || ''),
    }
}

export async function fetchServerStatsReport(
    {
        metrics = [],
        group_bys = [],
        filters = {},
        order = [],
        limit = 100,
    } = {},
    { pbClient = pb, fetchFn = typeof fetch === 'function' ? fetch : null } = {}
) {
    const token = pbClient.authStore?.token || ''
    if (typeof fetchFn !== 'function' || !token) return null
    try {
        const res = await fetchFn('/api/stats/runReport', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ metrics, group_bys, filters, order, limit }),
        })
        if (!res.ok) return null
        return await res.json().catch(() => null)
    } catch (_) {
        return null
    }
}

export async function fetchWrappedProfile(
    userId,
    { year = 'all', fetchFn = typeof fetch === 'function' ? fetch : null } = {}
) {
    const cleanId = String(userId || '').trim()
    if (!cleanId || typeof fetchFn !== 'function') return null
    const cleanYear = year && year !== 'all' ? String(year).trim() : 'all'
    try {
        const res = await fetchFn(
            `/api/wrapped/${encodeURIComponent(cleanId)}?year=${encodeURIComponent(cleanYear)}`
        )
        if (!res.ok) return null
        return await res.json().catch(() => null)
    } catch (_) {
        return null
    }
}

export async function fetchUploadLeaderboard({
    limit = 50,
    pbClient = pb,
    fetchFn = typeof fetch === 'function' ? fetch : null,
} = {}) {
    if (typeof fetchFn !== 'function') return null
    const cleanLimit = Math.min(
        100,
        Math.max(1, Math.floor(Number(limit) || 50))
    )
    const headers = {}
    const token = pbClient?.authStore?.token || ''
    if (token) {
        headers.Authorization = `Bearer ${token}`
    }
    try {
        const res = await fetchFn(
            `/api/replays/leaderboard?limit=${cleanLimit}`,
            { headers }
        )
        if (!res.ok) return null
        return await res.json().catch(() => null)
    } catch (_) {
        return null
    }
}

export async function fetchReplayDetail(
    id,
    { pbClient = pb, fetchFn = typeof fetch === 'function' ? fetch : null } = {}
) {
    const cleanId = String(id || '').trim()
    if (!cleanId) return null
    try {
        const result = await fetchReplayApiWithFileToken(
            `/api/replays/${encodeURIComponent(cleanId)}`,
            { pbClient, fetchFn }
        )
        return result?.body?.item
            ? mapRecordToReplay(result.body.item, result.fileToken)
            : null
    } catch (_) {
        return null
    }
}

export async function findDuplicateReplay(
    { userId, hash, replayKey },
    { pbClient = pb } = {}
) {
    if (!userId || (!hash && !replayKey)) return null

    const escapeFilter = (val) =>
        String(val || '')
            .replace(/\\/g, '\\\\')
            .replace(/"/g, '\\"')
    const clauses = []
    if (hash) clauses.push(`hash = "${escapeFilter(hash)}"`)
    if (replayKey) clauses.push(`replayKey = "${escapeFilter(replayKey)}"`)
    const filter = `user = "${escapeFilter(userId)}" && (${clauses.join(' || ')})`

    const res = await pbClient.collection('replays').getList(1, 1, { filter })
    const existing = res?.items?.[0] || null
    return existing ? mapRecordToReplay(existing) : null
}

export async function parseReplayOnServer(file, { fetchImpl = fetch } = {}) {
    if (!file) {
        throw new Error('No .SC2Replay file provided.')
    }
    const meta = validateReplayFileMeta(file)
    if (!meta.ok) {
        throw new Error(meta.error)
    }

    const formData = new FormData()
    formData.append('replayFile', file)

    const res = await fetchImpl('/api/replays/parse', {
        method: 'POST',
        body: formData,
    })
    let data = null
    try {
        data = await res.json()
    } catch (_) {}
    if (!res.ok || !data?.replay) {
        throw new Error(
            data?.message || `Server failed to parse "${meta.filename}".`
        )
    }
    return data.replay
}

export async function saveReplayToDb(
    { userId, file, buffer = null, parsed = null, hash = '' },
    { pbClient = pb } = {}
) {
    if (!userId) {
        throw new Error('You must be signed in to save replays.')
    }

    const safeFilename = sanitizeReplayFilename(parsed?.filename || file?.name)
    if (file) {
        const meta = validateReplayFileMeta(file)
        if (!meta.ok) throw new Error(meta.error)
    }
    if (buffer) {
        const bufCheck = validateReplayBuffer(buffer, safeFilename)
        if (!bufCheck.ok) throw new Error(bufCheck.error)
    }

    // Server-side parsing path: upload raw .SC2Replay file and let PocketBase parse & store it
    if (!parsed) {
        if (!file) {
            throw new Error('No .SC2Replay file provided for server upload.')
        }
        const formData = new FormData()
        formData.append('user', userId)
        formData.append('filename', safeFilename)
        formData.append('replayFile', file)

        try {
            const record = await pbClient.collection('replays').create(formData)
            const fileToken = await getProtectedFileToken({ pbClient })
            return {
                duplicate: false,
                replay: mapRecordToReplay(record, fileToken),
            }
        } catch (err) {
            const msg = String(err?.response?.message || err?.message || '')
            if (/duplicate replay/i.test(msg)) {
                return { duplicate: true, replay: null }
            }
            throw err
        }
    }

    let replayHash = hash
    if (!replayHash) {
        if (buffer) {
            replayHash = await computeReplayHash(buffer)
        } else if (file && typeof file.arrayBuffer === 'function') {
            replayHash = await computeReplayHash(await file.arrayBuffer())
        }
    }

    const parsedWithHash = { ...parsed, hash: replayHash }
    const parsedCheck = validateParsedReplay(parsedWithHash)
    if (!parsedCheck.ok) {
        throw new Error(parsedCheck.error)
    }

    const existing = await findDuplicateReplay(
        {
            userId,
            hash: replayHash,
            replayKey: parsed.id,
        },
        { pbClient }
    )
    if (existing) {
        return { duplicate: true, replay: existing }
    }

    const formData = new FormData()
    formData.append('user', userId)
    formData.append('replayKey', parsed.id)
    formData.append('hash', replayHash)
    formData.append('filename', safeFilename)
    formData.append('mapName', parsed.mapName || 'Unknown Map')
    formData.append('expansion', parsed.expansion || 'LotV')
    formData.append('releaseString', parsed.releaseString || '')
    formData.append('build', String(parsed.build ?? 0))
    formData.append('gameType', parsed.gameType || '1v1')
    formData.append('category', parsed.category || 'AutoMM')
    formData.append('region', parsed.region || 'GLOBAL')
    formData.append('durationSeconds', String(parsed.durationSeconds ?? 0))
    formData.append('replayDate', parsed.date || new Date().toISOString())
    formData.append('parsedData', parsedCheck.serialized)
    if (file) {
        formData.append('replayFile', file)
    }

    const record = await pbClient.collection('replays').create(formData)
    const fileToken = await getProtectedFileToken({ pbClient })
    return { duplicate: false, replay: mapRecordToReplay(record, fileToken) }
}

export async function updateReplayParsedData(
    dbId,
    parsedData,
    { pbClient = pb } = {}
) {
    if (!dbId || !parsedData) return null
    const cleanPayload = { ...parsedData }
    if (cleanPayload.replayKey) {
        cleanPayload.id = cleanPayload.replayKey
    }
    delete cleanPayload.downloadUrl
    delete cleanPayload.dbId
    delete cleanPayload.replayFile
    delete cleanPayload.replayKey

    const record = await pbClient.collection('replays').update(dbId, {
        parsedData: JSON.stringify(cleanPayload),
    })
    const fileToken = await getProtectedFileToken({ pbClient })
    return mapRecordToReplay(record, fileToken)
}

export async function deleteReplayFromDb(dbId, { pbClient = pb } = {}) {
    if (!dbId) return
    await pbClient.collection('replays').delete(dbId)
}

function appendFileToken(url, fileToken) {
    if (!url || !fileToken) return url
    if (!/\/api\/(files|replays)\//i.test(url)) return url
    const cleaned = url.replace(/([?&])token=[^&]*(&?)/, (_, p1, p2) =>
        p2 ? p1 : ''
    )
    return `${cleaned}${cleaned.includes('?') ? '&' : '?'}token=${encodeURIComponent(fileToken)}`
}

/**
 * Fetch all downloadable .SC2Replay files for a replay list, bundle them into a .zip,
 * and trigger a browser download.
 */
export async function downloadAllReplays(
    replays = [],
    {
        pbClient = pb,
        fetchFn = typeof fetch === 'function' ? fetch : null,
        concurrency = 4,
        onProgress = null,
        triggerDownload = true,
    } = {}
) {
    const candidates = (Array.isArray(replays) ? replays : [])
        .map((r) => {
            if (!r) return null
            const url =
                r.downloadUrl ||
                (!r.dbId && r.filename
                    ? `/replays/${encodeURIComponent(r.filename)}`
                    : '')
            if (!url) return null
            const filename =
                r.filename ||
                `${r.mapName || 'replay'}-${r.id || 'match'}.SC2Replay`
            return { url, filename }
        })
        .filter(Boolean)

    if (candidates.length === 0) {
        return { total: 0, downloaded: 0, failed: 0, blob: null }
    }
    if (typeof fetchFn !== 'function') {
        throw new Error('Fetch is unavailable in this environment.')
    }

    const fileToken = pbClient?.authStore?.isValid
        ? await getProtectedFileToken({ pbClient })
        : ''

    const total = candidates.length
    let completed = 0
    let failed = 0
    let nextIndex = 0
    const zipEntries = []

    const workerCount = Math.max(1, Math.min(concurrency, total))
    await Promise.all(
        Array.from({ length: workerCount }, async () => {
            while (nextIndex < total) {
                const item = candidates[nextIndex++]
                const targetUrl = appendFileToken(item.url, fileToken)
                try {
                    const res = await fetchFn(targetUrl)
                    if (!res || !res.ok) {
                        failed += 1
                    } else {
                        const buf = await res.arrayBuffer()
                        zipEntries.push({
                            name: item.filename,
                            data: new Uint8Array(buf),
                        })
                    }
                } catch (_) {
                    failed += 1
                } finally {
                    completed += 1
                    if (typeof onProgress === 'function') {
                        onProgress({ completed, total, failed })
                    }
                }
            }
        })
    )

    if (zipEntries.length === 0) {
        throw new Error('Failed to download replay files.')
    }

    const blob = buildZipBlob(zipEntries)
    if (
        triggerDownload &&
        typeof document !== 'undefined' &&
        typeof URL !== 'undefined' &&
        typeof URL.createObjectURL === 'function'
    ) {
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `sc2-replay-vault-replays-${new Date().toISOString().slice(0, 10)}.zip`
        a.click()
        URL.revokeObjectURL(url)
    }

    return {
        total,
        downloaded: zipEntries.length,
        failed,
        blob,
    }
}

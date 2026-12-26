import { ref } from 'vue'
import { storeToRefs } from 'pinia'
import { SAMPLE_REPLAYS, loadSampleReplay } from '../services/sc2Formatters'
import { parseReplayInBackground } from '../services/replayWorkerClient'
import {
    computeReplayHash,
    deleteReplayFromDb,
    fetchUserReplays,
    saveReplayToDb,
    updateReplayParsedData,
} from '../services/replayStorageService'
import {
    MAX_UPLOAD_BATCH_SIZE,
    validateReplayBuffer,
    validateReplayFile,
} from '../services/replayUploadValidator'
import { trackReplayAnalyzed } from '../services/analyticsService'
import { useReplayStore } from '../stores/replays'

export function useReplayLibrary({ authStore, onReplaysChanged }) {
    const replayStore = useReplayStore()
    const { replays } = storeToRefs(replayStore)
    const loading = ref(false)
    const backgroundQueueCount = ref(0)
    const errorMessage = ref('')
    const statusMessage = ref('')
    const deletingId = ref('')

    let queueChain = Promise.resolve()

    let backfillRunning = false

    async function backfillMissingToonIds(list) {
        if (backfillRunning || typeof fetch !== 'function') return
        const stale = (list || []).filter(
            (r) =>
                r?.dbId &&
                r?.downloadUrl &&
                Array.isArray(r.players) &&
                r.players.some((p) => p && p.name && !p.toonHandle && !p.toonId)
        )
        if (stale.length === 0) return

        backfillRunning = true
        const expectedUserId = authStore.user?.id || ''
        let updatedAny = false
        try {
            for (const replay of stale) {
                if (
                    !authStore.isAuthenticated ||
                    authStore.user?.id !== expectedUserId
                ) {
                    break
                }
                try {
                    const res = await fetch(replay.downloadUrl)
                    if (!res.ok) continue
                    const buffer = await res.arrayBuffer()
                    const parsed = await parseReplayInBackground(
                        buffer,
                        replay.filename || 'replay.SC2Replay',
                        {
                            priority: -1,
                        }
                    )
                    if (
                        !authStore.isAuthenticated ||
                        authStore.user?.id !== expectedUserId
                    ) {
                        break
                    }
                    const parsedPlayers = Array.isArray(parsed?.players)
                        ? parsed.players
                        : []
                    if (parsedPlayers.length === 0) continue

                    let changed = false
                    const nextPlayers = replay.players.map((p, idx) => {
                        if (!p || typeof p !== 'object') return p
                        if (p.toonHandle || p.toonId) return p
                        const match =
                            parsedPlayers.find(
                                (pp) =>
                                    pp &&
                                    pp.pid !== undefined &&
                                    pp.pid === p.pid
                            ) ||
                            parsedPlayers.find(
                                (pp) => pp && pp.name && pp.name === p.name
                            ) ||
                            parsedPlayers[idx]
                        if (!match || (!match.toonHandle && !match.toonId))
                            return p
                        changed = true
                        return {
                            ...p,
                            toonHandle:
                                match.toonHandle || p.toonHandle || null,
                            toonId: match.toonId || p.toonId || null,
                        }
                    })

                    if (!changed) continue
                    const nextParsed = { ...replay, players: nextPlayers }
                    delete nextParsed.downloadUrl
                    const saved = await updateReplayParsedData(
                        replay.dbId,
                        nextParsed
                    )
                    if (saved) {
                        replayStore.updateReplay(saved)
                        updatedAny = true
                    }
                } catch (_) {
                    // Best-effort background backfill; continue with remaining replays
                }
            }
            if (updatedAny && typeof onReplaysChanged === 'function') {
                onReplaysChanged()
            }
        } finally {
            backfillRunning = false
        }
    }

    let loadReplaysSeq = 0
    async function loadInitialReplays() {
        const seq = ++loadReplaysSeq
        const wasAuth = authStore.isAuthenticated
        const expectedUserId = authStore.user?.id || ''
        loading.value = true
        errorMessage.value = ''
        statusMessage.value = ''
        try {
            if (wasAuth) {
                const loaded = await fetchUserReplays()
                if (
                    seq !== loadReplaysSeq ||
                    !authStore.isAuthenticated ||
                    authStore.user?.id !== expectedUserId
                ) {
                    return
                }
                replayStore.setReplays(loaded)
                backfillMissingToonIds(loaded)
            } else {
                const sampleReplays = await Promise.all(
                    SAMPLE_REPLAYS.map((s) => loadSampleReplay(s.filename))
                )
                if (seq !== loadReplaysSeq || authStore.isAuthenticated) {
                    return
                }
                replayStore.setReplays(sampleReplays)
            }
            if (typeof onReplaysChanged === 'function') onReplaysChanged()
        } catch (err) {
            if (seq === loadReplaysSeq && authStore.isAuthenticated) {
                errorMessage.value =
                    err?.message || 'Unable to load saved replays.'
            }
            // Sample replays may not be served in unit tests
        } finally {
            if (seq === loadReplaysSeq) {
                loading.value = false
            }
        }
    }

    async function handleFiles(fileList) {
        const files = Array.from(fileList || [])
        if (files.length === 0) return

        if (!authStore.isAuthenticated || !authStore.user?.id) {
            errorMessage.value =
                'Please log in or create an account to upload and save replays to your library.'
            return
        }

        if (files.length > MAX_UPLOAD_BATCH_SIZE) {
            errorMessage.value = `Too many files selected (${files.length}). Please upload up to ${MAX_UPLOAD_BATCH_SIZE} replays at a time.`
            return
        }

        errorMessage.value = ''
        backgroundQueueCount.value += files.length
        statusMessage.value = `Queued ${backgroundQueueCount.value} replay${backgroundQueueCount.value === 1 ? '' : 's'} for background processing…`

        const userId = authStore.user.id
        const job = queueChain.then(async () => {
            let savedCount = 0
            let skippedCount = 0
            let processedCount = 0
            const rejectedErrors = []
            const knownHashes = new Set()
            const knownKeys = new Set()
            for (const r of replays.value) {
                if (r.hash) knownHashes.add(r.hash)
                if (r.replayKey) knownKeys.add(r.replayKey)
                if (r.id) knownKeys.add(r.id)
            }
            try {
                let nextIndex = 0
                const workerCount = Math.min(4, files.length)
                await Promise.all(
                    Array.from({ length: workerCount }, async () => {
                        while (nextIndex < files.length) {
                            const file = files[nextIndex++]
                            if (
                                !authStore.isAuthenticated ||
                                authStore.user?.id !== userId
                            ) {
                                processedCount += 1
                                backgroundQueueCount.value = Math.max(
                                    0,
                                    backgroundQueueCount.value - 1
                                )
                                continue
                            }
                            try {
                                const preCheck = await validateReplayFile(file)
                                if (!preCheck.ok) {
                                    rejectedErrors.push(preCheck.error)
                                    continue
                                }

                                const buffer = await file.arrayBuffer()
                                const bufCheck = validateReplayBuffer(
                                    buffer,
                                    preCheck.filename
                                )
                                if (!bufCheck.ok) {
                                    rejectedErrors.push(bufCheck.error)
                                    continue
                                }

                                const hash = await computeReplayHash(buffer)
                                if (knownHashes.has(hash)) {
                                    skippedCount += 1
                                    continue
                                }
                                knownHashes.add(hash)

                                const parsed = await parseReplayInBackground(
                                    buffer,
                                    preCheck.filename
                                )
                                if (
                                    !authStore.isAuthenticated ||
                                    authStore.user?.id !== userId
                                ) {
                                    continue
                                }
                                if (knownKeys.has(parsed.id)) {
                                    skippedCount += 1
                                    continue
                                }
                                knownKeys.add(parsed.id)
                                const result = await saveReplayToDb({
                                    userId,
                                    file,
                                    buffer,
                                    parsed,
                                    hash,
                                })
                                if (result.duplicate) {
                                    skippedCount += 1
                                    replayStore.addReplay(result.replay)
                                    continue
                                }
                                replayStore.addReplay(result.replay)
                                savedCount += 1
                                trackReplayAnalyzed(
                                    parsed.mapName,
                                    parsed.gameType
                                )
                            } catch (fileErr) {
                                rejectedErrors.push(
                                    fileErr?.message ||
                                        `Failed to process "${file?.name || 'file'}".`
                                )
                            } finally {
                                processedCount += 1
                                backgroundQueueCount.value = Math.max(
                                    0,
                                    backgroundQueueCount.value - 1
                                )
                            }
                        }
                    })
                )
                if (typeof onReplaysChanged === 'function') onReplaysChanged()
                if (savedCount > 0) {
                    statusMessage.value = `Saved ${savedCount} replay${savedCount === 1 ? '' : 's'} to your account${skippedCount ? ` (${skippedCount} duplicate skipped)` : ''}.`
                } else if (skippedCount > 0) {
                    statusMessage.value = `${skippedCount} duplicate replay${skippedCount === 1 ? '' : 's'} already in your account.`
                }
                if (rejectedErrors.length > 0) {
                    errorMessage.value =
                        rejectedErrors.length === 1
                            ? rejectedErrors[0]
                            : `${rejectedErrors.length} files rejected: ${rejectedErrors[0]}`
                }
            } catch (err) {
                errorMessage.value =
                    err?.message ||
                    'Unable to upload and parse .SC2Replay file.'
            } finally {
                const remaining = Math.max(0, files.length - processedCount)
                if (remaining > 0) {
                    backgroundQueueCount.value = Math.max(
                        0,
                        backgroundQueueCount.value - remaining
                    )
                }
            }
        })

        queueChain = job.catch(() => {})
        return job
    }

    async function removeReplay(replay) {
        if (
            !replay?.dbId ||
            !authStore.isAuthenticated ||
            replay.canDelete === false
        )
            return false
        deletingId.value = replay.dbId
        errorMessage.value = ''
        try {
            await deleteReplayFromDb(replay.dbId)
            replayStore.removeReplayByDbId(replay.dbId)
            return true
        } catch (err) {
            errorMessage.value = err?.message || 'Unable to delete replay.'
            return false
        } finally {
            deletingId.value = ''
        }
    }

    return {
        replays,
        loading,
        backgroundQueueCount,
        errorMessage,
        statusMessage,
        deletingId,
        loadInitialReplays,
        handleFiles,
        removeReplay,
    }
}

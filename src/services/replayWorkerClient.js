async function defaultFallbackParse(buffer, filename) {
    const { parseReplayBuffer } = await import('./sc2Service')
    return parseReplayBuffer(buffer, filename)
}

function defaultConcurrency() {
    if (typeof Worker === 'undefined') return 1
    const cores =
        typeof navigator !== 'undefined'
            ? Number(navigator.hardwareConcurrency) || 2
            : 2
    return Math.min(4, Math.max(1, cores - 1))
}

function defaultCreateWorker() {
    if (typeof Worker === 'undefined') return null
    try {
        return new Worker(
            new URL('../workers/replayParserWorker.js', import.meta.url),
            {
                type: 'module',
            }
        )
    } catch (_) {
        return null
    }
}

/**
 * Bounded-concurrency priority-aware FIFO queue for background replay parsing.
 * Uses a pool of Web Workers when available, and falls back to sequential
 * asynchronous execution in non-worker environments (e.g. Node/jsdom tests).
 */
export function createReplayParseQueue(options = {}) {
    const maxConcurrency = Math.max(
        1,
        Number(options.concurrency) || defaultConcurrency()
    )
    const createWorker = options.createWorker || defaultCreateWorker
    const fallbackParse = options.fallbackParse || defaultFallbackParse

    let nextJobId = 1
    let nextSeq = 0
    let workersDisabled = false
    const pending = []
    const pool = [] // { worker, activeJob }
    let fallbackActive = 0

    function enqueueJob(job) {
        // Higher priority runs first; equal priority preserves FIFO order via seq
        let insertAt = pending.length
        for (let i = 0; i < pending.length; i++) {
            if (job.priority > pending[i].priority) {
                insertAt = i
                break
            }
        }
        pending.splice(insertAt, 0, job)
    }

    function spawnWorkerSlot() {
        if (workersDisabled) return null
        const worker = createWorker()
        if (!worker) {
            workersDisabled = true
            return null
        }

        const slot = { worker, activeJob: null }

        worker.onmessage = (event) => {
            const { id, ok, parsed, error } = event.data || {}
            const job = slot.activeJob
            if (!job || job.id !== id) return
            slot.activeJob = null

            if (ok) {
                job.resolve(parsed)
            } else {
                job.reject(new Error(error || 'Replay worker failed.'))
            }
            drain()
        }

        worker.onerror = (err) => {
            const job = slot.activeJob
            slot.activeJob = null
            const idx = pool.indexOf(slot)
            if (idx !== -1) pool.splice(idx, 1)
            try {
                worker.terminate?.()
            } catch (_) {}

            if (job) {
                job.reject(new Error(err?.message || 'Replay worker crashed.'))
            }
            drain()
        }

        worker.onmessageerror = () => {
            const job = slot.activeJob
            slot.activeJob = null
            if (job) {
                job.reject(
                    new Error('Replay worker failed to deserialize response.')
                )
            }
            drain()
        }

        pool.push(slot)
        return slot
    }

    function dispatchToWorker(slot, job) {
        slot.activeJob = job
        // Copy into an independent ArrayBuffer so transferring ownership never detaches the caller's buffer
        const copy =
            job.buffer instanceof ArrayBuffer
                ? job.buffer.slice(0)
                : new Uint8Array(job.buffer).buffer
        slot.worker.postMessage(
            { id: job.id, buffer: copy, filename: job.filename },
            [copy]
        )
    }

    function drain() {
        while (pending.length > 0) {
            if (!workersDisabled) {
                let slot = pool.find((s) => s.activeJob === null)
                if (!slot && pool.length < maxConcurrency) {
                    slot = spawnWorkerSlot()
                }
                if (slot) {
                    const job = pending.shift()
                    dispatchToWorker(slot, job)
                    continue
                }
                if (pool.length > 0) {
                    // All workers are busy; wait for an onmessage/onerror to call drain()
                    return
                }
            }

            // Non-worker fallback: run one queued job at a time asynchronously
            if (fallbackActive >= 1) {
                return
            }
            const job = pending.shift()
            fallbackActive += 1
            Promise.resolve()
                .then(() => fallbackParse(job.buffer, job.filename))
                .then(
                    (parsed) => {
                        fallbackActive -= 1
                        job.resolve(parsed)
                        drain()
                    },
                    (err) => {
                        fallbackActive -= 1
                        job.reject(err)
                        drain()
                    }
                )
            return
        }
    }

    function enqueue(buffer, filename = 'replay.SC2Replay', jobOptions = {}) {
        const id = nextJobId++
        const seq = nextSeq++
        const priority = Number(jobOptions.priority) || 0

        return new Promise((resolve, reject) => {
            enqueueJob({ id, seq, priority, buffer, filename, resolve, reject })
            drain()
        })
    }

    function getStats() {
        const activeWorkers = pool.filter((s) => s.activeJob !== null).length
        return {
            queued: pending.length,
            active: activeWorkers + fallbackActive,
            workers: pool.length,
            maxConcurrency,
        }
    }

    function terminate() {
        for (const slot of pool) {
            if (slot.activeJob) {
                slot.activeJob.reject(new Error('Replay queue terminated.'))
                slot.activeJob = null
            }
            try {
                slot.worker.terminate?.()
            } catch (_) {}
        }
        pool.length = 0
        while (pending.length > 0) {
            const job = pending.shift()
            job.reject(new Error('Replay queue terminated.'))
        }
    }

    return {
        enqueue,
        getStats,
        terminate,
    }
}

const defaultQueue = createReplayParseQueue()

/**
 * Enqueue a replay buffer for background parsing in the bounded worker queue.
 */
export function parseReplayInBackground(
    buffer,
    filename = 'replay.SC2Replay',
    options = {}
) {
    return defaultQueue.enqueue(buffer, filename, options)
}

export function getReplayQueueStats() {
    return defaultQueue.getStats()
}

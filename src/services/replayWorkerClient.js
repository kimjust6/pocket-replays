import { parseReplayBuffer } from './sc2Service';

let workerInstance = null;
let nextJobId = 1;
const pendingJobs = new Map();

function getReplayWorker() {
    if (typeof Worker === 'undefined') return null;
    if (workerInstance) return workerInstance;

    try {
        workerInstance = new Worker(new URL('../workers/replayParserWorker.js', import.meta.url), {
            type: 'module',
        });
        workerInstance.onmessage = (event) => {
            const { id, ok, parsed, error } = event.data || {};
            const job = pendingJobs.get(id);
            if (!job) return;
            pendingJobs.delete(id);
            if (ok) {
                job.resolve(parsed);
            } else {
                job.reject(new Error(error || 'Replay worker failed.'));
            }
        };
        workerInstance.onerror = (err) => {
            for (const [id, job] of pendingJobs.entries()) {
                pendingJobs.delete(id);
                job.reject(new Error(err?.message || 'Replay worker crashed.'));
            }
            workerInstance = null;
        };
        return workerInstance;
    } catch (_) {
        return null;
    }
}

/**
 * Parse a replay buffer on a background Web Worker thread when available,
 * falling back to synchronous parsing in non-worker environments (e.g. jsdom tests).
 */
export function parseReplayInBackground(buffer, filename = 'replay.SC2Replay') {
    const worker = getReplayWorker();
    if (!worker) {
        return Promise.resolve().then(() => parseReplayBuffer(buffer, filename));
    }

    const id = nextJobId++;
    // Copy into an independent ArrayBuffer so transferring ownership never detaches the caller's buffer
    const copy = new Uint8Array(buffer).slice().buffer;

    return new Promise((resolve, reject) => {
        pendingJobs.set(id, { resolve, reject });
        worker.postMessage({ id, buffer: copy, filename }, [copy]);
    });
}

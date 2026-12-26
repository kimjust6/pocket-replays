import { describe, it, expect } from 'vitest'
import { createReplayParseQueue } from '../../src/services/replayWorkerClient'

function createMockWorkerFactory(behavior = {}) {
    const workers = []
    const createWorker = () => {
        const w = {
            onmessage: null,
            onerror: null,
            terminated: false,
            postMessage(msg) {
                if (behavior.onPost) {
                    behavior.onPost(w, msg)
                    return
                }
                setTimeout(() => {
                    w.onmessage?.({
                        data: {
                            id: msg.id,
                            ok: true,
                            parsed: { filename: msg.filename },
                        },
                    })
                }, 5)
            },
            terminate() {
                w.terminated = true
            },
        }
        workers.push(w)
        return w
    }
    return { createWorker, workers }
}

describe('ReplayParseQueue', () => {
    it('bounds active workers to configured concurrency and drains FIFO', async () => {
        let active = 0
        let maxObserved = 0
        const order = []

        const { createWorker } = createMockWorkerFactory({
            onPost(w, msg) {
                active += 1
                maxObserved = Math.max(maxObserved, active)
                setTimeout(() => {
                    active -= 1
                    order.push(msg.filename)
                    w.onmessage?.({
                        data: {
                            id: msg.id,
                            ok: true,
                            parsed: { filename: msg.filename },
                        },
                    })
                }, 10)
            },
        })

        const queue = createReplayParseQueue({ concurrency: 2, createWorker })
        const jobs = [
            'a.SC2Replay',
            'b.SC2Replay',
            'c.SC2Replay',
            'd.SC2Replay',
            'e.SC2Replay',
        ].map((name) => queue.enqueue(new Uint8Array([1, 2, 3]), name))

        expect(queue.getStats().active).toBe(2)
        expect(queue.getStats().queued).toBe(3)

        const results = await Promise.all(jobs)
        expect(maxObserved).toBe(2)
        expect(results.map((r) => r.filename)).toEqual([
            'a.SC2Replay',
            'b.SC2Replay',
            'c.SC2Replay',
            'd.SC2Replay',
            'e.SC2Replay',
        ])
        expect(order).toHaveLength(5)
        expect(queue.getStats().queued).toBe(0)
        expect(queue.getStats().active).toBe(0)
        queue.terminate()
    })

    it('processes higher-priority jobs ahead of lower-priority queued jobs', async () => {
        const processed = []
        const { createWorker } = createMockWorkerFactory({
            onPost(w, msg) {
                setTimeout(() => {
                    processed.push(msg.filename)
                    w.onmessage?.({
                        data: {
                            id: msg.id,
                            ok: true,
                            parsed: { filename: msg.filename },
                        },
                    })
                }, 5)
            },
        })

        const queue = createReplayParseQueue({ concurrency: 1, createWorker })
        const p1 = queue.enqueue(
            new Uint8Array([1]),
            'first-running.SC2Replay',
            { priority: 0 }
        )
        const p2 = queue.enqueue(new Uint8Array([2]), 'low.SC2Replay', {
            priority: -1,
        })
        const p3 = queue.enqueue(new Uint8Array([3]), 'normal.SC2Replay', {
            priority: 0,
        })
        const p4 = queue.enqueue(new Uint8Array([4]), 'high.SC2Replay', {
            priority: 10,
        })

        await Promise.all([p1, p2, p3, p4])
        expect(processed).toEqual([
            'first-running.SC2Replay',
            'high.SC2Replay',
            'normal.SC2Replay',
            'low.SC2Replay',
        ])
        queue.terminate()
    })

    it('recovers from worker crashes without stalling remaining queued jobs', async () => {
        const { createWorker, workers } = createMockWorkerFactory({
            onPost(w, msg) {
                setTimeout(() => {
                    if (msg.filename === 'crash.SC2Replay') {
                        w.onerror?.({ message: 'Worker OOM' })
                    } else {
                        w.onmessage?.({
                            data: {
                                id: msg.id,
                                ok: true,
                                parsed: { filename: msg.filename },
                            },
                        })
                    }
                }, 5)
            },
        })

        const queue = createReplayParseQueue({ concurrency: 1, createWorker })
        const crashPromise = queue.enqueue(
            new Uint8Array([1]),
            'crash.SC2Replay'
        )
        const okPromise = queue.enqueue(new Uint8Array([2]), 'ok.SC2Replay')

        await expect(crashPromise).rejects.toThrow('Worker OOM')
        await expect(okPromise).resolves.toEqual({ filename: 'ok.SC2Replay' })
        expect(workers[0].terminated).toBe(true)
        expect(workers.length).toBe(2)
        queue.terminate()
    })

    it('queues sequentially in non-worker fallback mode', async () => {
        const seen = []
        const queue = createReplayParseQueue({
            createWorker: () => null,
            fallbackParse: (_buf, filename) => {
                seen.push(filename)
                return { filename }
            },
        })

        const results = await Promise.all([
            queue.enqueue(new Uint8Array([1]), 'one.SC2Replay'),
            queue.enqueue(new Uint8Array([2]), 'two.SC2Replay', {
                priority: 5,
            }),
            queue.enqueue(new Uint8Array([3]), 'three.SC2Replay'),
        ])

        expect(results).toEqual([
            { filename: 'one.SC2Replay' },
            { filename: 'two.SC2Replay' },
            { filename: 'three.SC2Replay' },
        ])
        expect(seen).toEqual([
            'one.SC2Replay',
            'two.SC2Replay',
            'three.SC2Replay',
        ])
    })
})

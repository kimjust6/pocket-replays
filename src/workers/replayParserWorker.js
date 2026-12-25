import { parseReplayBuffer } from '../services/sc2Service.js';

self.onmessage = (event) => {
    const { id, buffer, filename } = event.data || {};
    try {
        const parsed = parseReplayBuffer(buffer, filename);
        self.postMessage({ id, ok: true, parsed });
    } catch (err) {
        self.postMessage({
            id,
            ok: false,
            error: err?.message || 'Failed to parse replay in worker.',
        });
    }
};

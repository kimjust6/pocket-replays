import { ref } from 'vue';
import { storeToRefs } from 'pinia';
import { SAMPLE_REPLAYS, loadSampleReplay } from '../services/sc2Service';
import { parseReplayInBackground } from '../services/replayWorkerClient';
import { computeReplayHash, deleteReplayFromDb, fetchUserReplays, saveReplayToDb } from '../services/replayStorageService';
import { trackReplayAnalyzed } from '../services/analyticsService';
import { useReplayStore } from '../stores/replays';

export function useReplayLibrary({ authStore, onReplaysChanged }) {
    const replayStore = useReplayStore();
    const { replays } = storeToRefs(replayStore);
    const loading = ref(false);
    const backgroundQueueCount = ref(0);
    const errorMessage = ref('');
    const statusMessage = ref('');
    const deletingId = ref('');

    let queueChain = Promise.resolve();

    async function loadInitialReplays() {
        loading.value = true;
        errorMessage.value = '';
        statusMessage.value = '';
        try {
            if (authStore.isAuthenticated) {
                replayStore.setReplays(await fetchUserReplays());
            } else {
                replayStore.setReplays(await Promise.all(SAMPLE_REPLAYS.map((s) => loadSampleReplay(s.filename))));
            }
            if (typeof onReplaysChanged === 'function') onReplaysChanged();
        } catch (err) {
            if (authStore.isAuthenticated) {
                errorMessage.value = err?.message || 'Unable to load saved replays.';
            }
            // Sample replays may not be served in unit tests
        } finally {
            loading.value = false;
        }
    }

    async function handleFiles(fileList) {
        const files = Array.from(fileList || []);
        if (files.length === 0) return;

        if (!authStore.isAuthenticated || !authStore.user?.id) {
            errorMessage.value = 'Please log in or create an account to upload and save replays to your library.';
            return;
        }

        errorMessage.value = '';
        backgroundQueueCount.value += files.length;
        statusMessage.value = `Queued ${backgroundQueueCount.value} replay${backgroundQueueCount.value === 1 ? '' : 's'} for background processing…`;

        const userId = authStore.user.id;
        const job = queueChain.then(async () => {
            let savedCount = 0;
            let skippedCount = 0;
            try {
                for (const file of files) {
                    try {
                        const buffer = await file.arrayBuffer();
                        const hash = await computeReplayHash(buffer);
                        if (replays.value.some((r) => r.hash && r.hash === hash)) {
                            skippedCount += 1;
                            continue;
                        }
                        const parsed = await parseReplayInBackground(buffer, file.name);
                        if (replays.value.some((r) => (r.hash && r.hash === hash) || r.id === parsed.id)) {
                            skippedCount += 1;
                            continue;
                        }
                        const result = await saveReplayToDb({
                            userId,
                            file,
                            buffer,
                            parsed,
                            hash,
                        });
                        if (result.duplicate) {
                            skippedCount += 1;
                            replayStore.addReplay(result.replay);
                            continue;
                        }
                        replayStore.addReplay(result.replay);
                        savedCount += 1;
                        trackReplayAnalyzed(parsed.mapName, parsed.gameType);
                    } finally {
                        backgroundQueueCount.value = Math.max(0, backgroundQueueCount.value - 1);
                    }
                }
                if (typeof onReplaysChanged === 'function') onReplaysChanged();
                if (savedCount > 0) {
                    statusMessage.value = `Saved ${savedCount} replay${savedCount === 1 ? '' : 's'} to your account${skippedCount ? ` (${skippedCount} duplicate skipped)` : ''}.`;
                } else if (skippedCount > 0) {
                    statusMessage.value = `${skippedCount} duplicate replay${skippedCount === 1 ? '' : 's'} already in your account.`;
                }
            } catch (err) {
                errorMessage.value = err?.message || 'Unable to upload and parse .SC2Replay file.';
            }
        });

        queueChain = job.catch(() => {});
        return job;
    }

    async function removeReplay(replay) {
        if (!replay?.dbId || !authStore.isAuthenticated) return false;
        deletingId.value = replay.dbId;
        errorMessage.value = '';
        try {
            await deleteReplayFromDb(replay.dbId);
            replayStore.removeReplayByDbId(replay.dbId);
            return true;
        } catch (err) {
            errorMessage.value = err?.message || 'Unable to delete replay.';
            return false;
        } finally {
            deletingId.value = '';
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
    };
}

import { defineStore } from 'pinia';
import { ref } from 'vue';

export const useReplayStore = defineStore('replays', () => {
    const replays = ref([]);

    function setReplays(list) {
        replays.value = Array.isArray(list) ? list : [];
    }

    function addReplay(replay) {
        if (!replay) return;
        const exists = replays.value.some(
            (r) =>
                (replay.dbId && r.dbId === replay.dbId) ||
                (replay.hash && r.hash === replay.hash) ||
                (replay.id && r.id === replay.id)
        );
        if (!exists) {
            replays.value.push(replay);
        }
    }

    function updateReplay(updated) {
        if (!updated) return;
        replays.value = replays.value.map((r) =>
            (updated.dbId && r.dbId === updated.dbId) || (updated.id && r.id === updated.id)
                ? { ...r, ...updated }
                : r
        );
    }

    function removeReplayByDbId(dbId) {
        if (!dbId) return;
        replays.value = replays.value.filter((r) => r.dbId !== dbId);
    }

    function getReplayById(id) {
        if (!id) return null;
        const target = String(id);
        return (
            replays.value.find(
                (r) =>
                    String(r.id) === target ||
                    String(r.dbId || '') === target ||
                    String(r.replayKey || '') === target ||
                    String(r.hash || '') === target
            ) || null
        );
    }

    return {
        replays,
        setReplays,
        addReplay,
        updateReplay,
        removeReplayByDbId,
        getReplayById,
    };
});

import { defineStore } from 'pinia'
import { shallowRef } from 'vue'

export const useReplayStore = defineStore('replays', () => {
    const replays = shallowRef([])

    function setReplays(list) {
        replays.value = Array.isArray(list) ? list : []
    }

    function addReplay(replay) {
        if (!replay) return
        const exists = replays.value.some(
            (r) =>
                (replay.dbId && r.dbId === replay.dbId) ||
                (replay.hash && r.hash === replay.hash) ||
                (replay.id && r.id === replay.id)
        )
        if (!exists) {
            replays.value = [...replays.value, replay]
        }
    }

    function addReplays(list) {
        if (!Array.isArray(list) || list.length === 0) return
        const existingDbIds = new Set()
        const existingHashes = new Set()
        const existingIds = new Set()
        for (const r of replays.value) {
            if (r.dbId) existingDbIds.add(r.dbId)
            if (r.hash) existingHashes.add(r.hash)
            if (r.id) existingIds.add(r.id)
        }
        const toAdd = []
        for (const replay of list) {
            if (!replay) continue
            if (
                (replay.dbId && existingDbIds.has(replay.dbId)) ||
                (replay.hash && existingHashes.has(replay.hash)) ||
                (replay.id && existingIds.has(replay.id))
            ) {
                continue
            }
            if (replay.dbId) existingDbIds.add(replay.dbId)
            if (replay.hash) existingHashes.add(replay.hash)
            if (replay.id) existingIds.add(replay.id)
            toAdd.push(replay)
        }
        if (toAdd.length > 0) {
            replays.value = [...replays.value, ...toAdd]
        }
    }

    function updateReplay(updated) {
        if (!updated) return
        replays.value = replays.value.map((r) =>
            (updated.dbId && r.dbId === updated.dbId) ||
            (updated.id && r.id === updated.id)
                ? { ...r, ...updated }
                : r
        )
    }

    function removeReplayByDbId(dbId) {
        if (!dbId) return
        replays.value = replays.value.filter((r) => r.dbId !== dbId)
    }

    function getReplayById(id) {
        if (!id) return null
        const target = String(id)
        return (
            replays.value.find(
                (r) =>
                    String(r.id) === target ||
                    String(r.dbId || '') === target ||
                    String(r.replayKey || '') === target ||
                    String(r.hash || '') === target
            ) || null
        )
    }

    return {
        replays,
        setReplays,
        addReplay,
        addReplays,
        updateReplay,
        removeReplayByDbId,
        getReplayById,
    }
})

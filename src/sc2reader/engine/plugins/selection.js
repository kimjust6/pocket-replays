/**
 * Tracks a player's active selection and control groups (0-9 + 10 for active).
 */
export class SelectionTracker {
    constructor() {
        this.name = 'SelectionTracker'
    }

    handleInitGame(event, replay) {
        for (const person of replay.entities) {
            person.selection = {}
            for (let i = 0; i < 11; i++) {
                person.selection[i] = []
            }
            person.selection_errors = 0
        }
    }

    handleSelectionEvent(event) {
        if (!event.player || !event.player.selection) return
        const selection = event.player.selection[event.control_group] || []
        const [deselected, error] = this._deselect(
            selection,
            event.mask_type,
            event.mask_data
        )
        event.player.selection[event.control_group] = this._select(
            deselected,
            event.objects || []
        )
        if (error) event.player.selection_errors += 1
    }

    handleGetControlGroupEvent(event) {
        if (!event.player || !event.player.selection) return
        const selection = event.player.selection[event.control_group] || []
        const [deselected, error] = this._deselect(
            selection,
            event.mask_type,
            event.mask_data
        )
        event.player.selection[10] = deselected
        if (error) event.player.selection_errors += 1
    }

    handleSetControlGroupEvent(event) {
        if (!event.player || !event.player.selection) return
        event.player.selection[event.control_group] = [
            ...event.player.selection[10],
        ]
    }

    handleDeleteControlGroupEvent(event) {
        if (!event.player || !event.player.selection) return
        event.player.selection[event.control_group] = []
    }

    handleAddToControlGroupEvent(event) {
        if (!event.player || !event.player.selection) return
        const selection = event.player.selection[event.control_group] || []
        const [deselected, error] = this._deselect(
            selection,
            event.mask_type,
            event.mask_data
        )
        event.player.selection[event.control_group] = this._select(
            deselected,
            event.player.selection[10]
        )
        if (error) event.player.selection_errors += 1
    }

    _select(selection, units) {
        if (!units || units.length === 0) return selection
        if (!selection || selection.length === 0) {
            return [...units].sort((a, b) => a.id - b.id)
        }
        const merged = new Set(selection)
        for (let i = 0; i < units.length; i++) {
            merged.add(units[i])
        }
        return Array.from(merged).sort((a, b) => a.id - b.id)
    }

    _deselect(selection, mode, data) {
        if (mode === 'None') {
            return [selection, false]
        }
        const selectionSize = selection.length
        const dataSize = (data || []).length

        if (mode === 'Mask') {
            const mask = [...data]
            while (mask.length < selectionSize) mask.push(false)
            const newSelection = selection.filter((_, idx) => !mask[idx])
            return [newSelection, dataSize > selectionSize]
        }

        if (mode === 'OneIndices') {
            const removeSet = new Set(data.filter((i) => i < selectionSize))
            const newSelection = selection.filter(
                (_, idx) => !removeSet.has(idx)
            )
            const error = data.some((i) => i >= selectionSize)
            return [newSelection, error]
        }

        if (mode === 'ZeroIndices') {
            const cleanData = data.filter((i) => i < selectionSize)
            const newSelection = cleanData.map((i) => selection[i])
            return [newSelection, cleanData.length !== dataSize]
        }

        return [selection, true]
    }
}

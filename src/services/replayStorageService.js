import { pb } from './pbClient';

export function mapRecordToReplay(record) {
    let parsed = record?.parsedData;
    if (typeof parsed === 'string') {
        try {
            parsed = JSON.parse(parsed);
        } catch (_) {
            parsed = null;
        }
    }

    const base = parsed && typeof parsed === 'object' ? parsed : {};
    const dateIso = base.date || record?.replayDate || record?.created || new Date().toISOString();
    const downloadUrl =
        record?.replayFile && typeof pb.files?.getURL === 'function'
            ? pb.files.getURL(record, record.replayFile)
            : null;

    return {
        ...base,
        id: base.id || record?.replayKey || record?.id,
        dbId: record?.id || null,
        replayFile: record?.replayFile || null,
        downloadUrl,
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
        players: Array.isArray(base.players) ? base.players : [],
        eventCounts: base.eventCounts || { total: 0, game: 0, tracker: 0, message: 0 },
        messages: Array.isArray(base.messages) ? base.messages : [],
    };
}

export async function fetchUserReplays() {
    const records = await pb.collection('replays').getFullList({
        sort: 'replayDate,created',
    });
    return records.map(mapRecordToReplay);
}

export async function saveReplayToDb({ userId, file, parsed }) {
    if (!userId) {
        throw new Error('You must be signed in to save replays.');
    }

    const formData = new FormData();
    formData.append('user', userId);
    formData.append('replayKey', parsed.id);
    formData.append('filename', parsed.filename || file?.name || 'replay.SC2Replay');
    formData.append('mapName', parsed.mapName || 'Unknown Map');
    formData.append('expansion', parsed.expansion || 'LotV');
    formData.append('releaseString', parsed.releaseString || '');
    formData.append('build', String(parsed.build ?? 0));
    formData.append('gameType', parsed.gameType || '1v1');
    formData.append('category', parsed.category || 'AutoMM');
    formData.append('region', parsed.region || 'GLOBAL');
    formData.append('durationSeconds', String(parsed.durationSeconds ?? 0));
    formData.append('replayDate', parsed.date || new Date().toISOString());
    formData.append('parsedData', JSON.stringify(parsed));
    if (file) {
        formData.append('replayFile', file);
    }

    const record = await pb.collection('replays').create(formData);
    return mapRecordToReplay(record);
}

export async function deleteReplayFromDb(dbId) {
    if (!dbId) return;
    await pb.collection('replays').delete(dbId);
}

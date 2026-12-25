import attributesData from './data/attributes.json' with { type: 'json' };

export const LOCALIZED_RACES = {
    Terran: 'Terran',
    Protoss: 'Protoss',
    Zerg: 'Zerg',
    'Терран': 'Terran',
    'Протосс': 'Protoss',
    'Зерг': 'Zerg',
    '테란': 'Terran',
    '프로토스': 'Protoss',
    '저그': 'Zerg',
    Terranie: 'Terran',
    Protosi: 'Protoss',
    Zergi: 'Zerg',
    '人类': 'Terran',
    '星灵': 'Protoss',
    '异虫': 'Zerg',
    '人類': 'Terran',
    '神族': 'Protoss',
    '蟲族': 'Zerg',
    Terrano: 'Terran',
    Terraner: 'Terran',
};

export const MESSAGE_CODES = {
    0: 'All',
    2: 'Allies',
    128: 'Header',
    125: 'Ping',
};

export const GAME_SPEED_FACTOR = {
    WoL: { Slower: 0.6, Slow: 0.8, Normal: 1.0, Fast: 1.2, Faster: 1.4 },
    HotS: { Slower: 0.6, Slow: 0.8, Normal: 1.0, Fast: 1.2, Faster: 1.4 },
    LotV: { Slower: 0.2, Slow: 0.4, Normal: 0.6, Fast: 0.8, Faster: 1.0 },
};

export const GATEWAY_CODES = {
    US: 'Americas',
    KR: 'Asia',
    EU: 'Europe',
    SG: 'South East Asia',
    XX: 'Public Test',
};

export const GATEWAY_LOOKUP = {
    0: '',
    1: 'us',
    2: 'eu',
    3: 'kr',
    5: 'cn',
    6: 'sea',
    98: 'xx',
};

export const COLOR_CODES = {
    B4141E: 'Red',
    '0042FF': 'Blue',
    '1CA7EA': 'Teal',
    EBE129: 'Yellow',
    '540081': 'Purple',
    FE8A0E: 'Orange',
    '168000': 'Green',
    CCA6FC: 'Light Pink',
    '1F01C9': 'Violet',
    '525494': 'Light Grey',
    '106246': 'Dark Green',
    '4E2A04': 'Brown',
    '96FF91': 'Light Green',
    232323: 'Dark Grey',
    E55BB0: 'Pink',
    FFFFFF: 'White',
    '000000': 'Black',
};

export const COLOR_CODES_INV = Object.fromEntries(
    Object.entries(COLOR_CODES).map(([hex, name]) => [name, hex])
);

export const SUBREGIONS = {
    us: { 1: 'us', 2: 'la' },
    eu: { 1: 'eu', 2: 'ru' },
    kr: { 1: 'kr', 2: 'tw' },
    tw: { 1: 'kr', 2: 'tw' },
    cn: { 1: 'cn' },
    sea: { 1: 'sea' },
    sg: { 1: 'sg' },
    xx: { 1: 'xx' },
};

export const LOBBY_PROPERTIES = {};
for (const [key, value] of Object.entries(attributesData.attributes || {})) {
    LOBBY_PROPERTIES[Number(key)] = value;
}

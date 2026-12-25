export class InitGameEvent {
    constructor() {
        this.name = 'InitGame';
    }
}

export class EndGameEvent {
    constructor() {
        this.name = 'EndGame';
    }
}

export class PluginExit {
    constructor(plugin, { code = 0, details = {} } = {}) {
        this.name = 'PluginExit';
        this.plugin = plugin;
        this.code = code;
        this.details = details;
    }
}

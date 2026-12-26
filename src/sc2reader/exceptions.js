/**
 * Custom error classes for sc2reader.
 */

export class SC2ReaderError extends Error {
    constructor(message, cause = null) {
        super(message)
        this.name = this.constructor.name
        if (cause) {
            this.cause = cause
        }
    }
}

export class MPQError extends SC2ReaderError {}

export class ParseError extends SC2ReaderError {}

export class ReadError extends SC2ReaderError {
    constructor(
        message,
        eventType = null,
        position = null,
        replay = null,
        gameEvents = null
    ) {
        super(message)
        this.eventType = eventType
        this.position = position
        this.replay = replay
        this.gameEvents = gameEvents
    }
}

export class CorruptTrackerFileError extends SC2ReaderError {}

export class SC2ReaderLocalizationError extends SC2ReaderError {}

export class NoMatchingFilesError extends SC2ReaderError {}

export class MultipleMatchingFilesError extends SC2ReaderError {}

export class ProcessError extends SC2ReaderError {}

export class FileError extends SC2ReaderError {}

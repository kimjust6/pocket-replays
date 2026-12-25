import PocketBase from 'pocketbase';

function resolveBaseUrl() {
    if (typeof window !== 'undefined' && window.location?.origin) {
        return window.location.origin;
    }
    return 'http://127.0.0.1:8090';
}

export const pb = new PocketBase(resolveBaseUrl());
pb.autoCancellation(false);

export default pb;

/**
 * Parse a `runReport` request from either JSON body or multipart/form-data `request` field.
 * @param {string|Object} rawBody
 * @param {Object} [formParams]
 * @returns {Object}
 */
function parseRunReportRequest(rawBody, formParams = null) {
    if (formParams && formParams.request) {
        if (typeof formParams.request === "string") {
            return JSON.parse(formParams.request);
        }
        if (typeof formParams.request === "object") {
            return formParams.request;
        }
    }
    if (typeof rawBody === "string" && rawBody.trim()) {
        return JSON.parse(rawBody);
    }
    if (rawBody && typeof rawBody === "object") {
        return rawBody;
    }
    return {};
}

module.exports = {
    parseRunReportRequest,
};

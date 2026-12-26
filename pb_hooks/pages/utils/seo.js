const { SITE_NAME, AUTHOR_NAME, AUTHOR_URL } = require('./constants.js')
const { getBaseUrl } = require('./format.js')

function buildStaticMeta(baseUrl, pageTitle, description, path) {
    return {
        title: pageTitle,
        ogTitle: pageTitle,
        description,
        url: `${baseUrl}${path}`,
        siteName: SITE_NAME,
    }
}

const STATIC_PAGE_METADATA = {
    faq: (baseUrl) => ({
        title: `Frequently Asked Questions (FAQ) | ${SITE_NAME}`,
        ogTitle: `Frequently Asked Questions | ${SITE_NAME}`,
        description: `Frequently asked questions about ${SITE_NAME}, StarCraft II replay parsing, and match analytics.`,
        url: `${baseUrl}/faq`,
        siteName: SITE_NAME,
    }),
    privacy: (baseUrl) =>
        buildStaticMeta(
            baseUrl,
            `Privacy Policy | ${SITE_NAME}`,
            `Privacy Policy and data protection details for ${SITE_NAME}.`,
            '/privacy'
        ),
    terms: (baseUrl) =>
        buildStaticMeta(
            baseUrl,
            `Terms of Service | ${SITE_NAME}`,
            `Terms of Service and conditions of use for ${SITE_NAME}.`,
            '/terms'
        ),
    login: (baseUrl) =>
        buildStaticMeta(
            baseUrl,
            `Log In | ${SITE_NAME}`,
            `Sign in to ${SITE_NAME} to access and upload your saved StarCraft II replays.`,
            '/login'
        ),
    register: (baseUrl) =>
        buildStaticMeta(
            baseUrl,
            `Create Account | ${SITE_NAME}`,
            `Create a ${SITE_NAME} account to upload, store, and analyze your StarCraft II replays.`,
            '/register'
        ),
}

/**
 * Update an existing metadata entry or append a new one.
 * @param {Array<Object>} metadata
 * @param {string} name
 * @param {*} content
 */
function setOrUpdateMeta(metadata, name, content) {
    if (
        !metadata ||
        !Array.isArray(metadata) ||
        content === undefined ||
        content === null
    )
        return
    const existing = metadata.find((m) => m.name === name)
    if (existing) {
        existing.content = String(content)
    } else {
        metadata.push({ name, content: String(content) })
    }
}

/**
 * Set or update multiple metadata entries with the same content value.
 * @param {Array<Object>} metadata
 * @param {string[]} names
 * @param {*} content
 */
function setMetaFields(metadata, names, content) {
    ;(names || []).forEach((name) => setOrUpdateMeta(metadata, name, content))
}

/**
 * Apply shared list-section Open Graph / Twitter / document metadata.
 * @param {Array<Object>} metadata
 * @param {{ title: string, ogTitle: string, description: string, url: string, siteName: string }} opts
 */
function applySectionMeta(
    metadata,
    { title, ogTitle, description, url, siteName }
) {
    const ogImg = `${getBaseUrl()}/og-image.png`
    setOrUpdateMeta(metadata, 'title', title)
    setMetaFields(metadata, ['og:title', 'twitter:title'], ogTitle)
    setMetaFields(
        metadata,
        ['description', 'og:description', 'twitter:description'],
        description
    )
    setMetaFields(metadata, ['url', 'og:url', 'twitter:url'], url)
    setMetaFields(metadata, ['og:image', 'twitter:image'], ogImg)
    setOrUpdateMeta(metadata, 'og:site_name', siteName)
    setOrUpdateMeta(metadata, 'og:type', 'website')
}

/**
 * Apply metadata for static and error pages (FAQ, Privacy, Terms, Not Found).
 * @param {Array<Object>} metadata
 * @param {string} pageType - 'faq' | 'privacy' | 'terms' | 'notfound'
 */
function applyStaticPageMetadata(metadata, pageType) {
    if (!metadata || !Array.isArray(metadata)) return
    if (pageType === 'notfound') {
        setMetaFields(
            metadata,
            ['title', 'og:title', 'twitter:title'],
            `404 - Page Not Found | ${SITE_NAME}`
        )
        setOrUpdateMeta(metadata, 'robots', 'noindex, nofollow')
        return
    }

    const factory = STATIC_PAGE_METADATA[pageType]
    if (factory) {
        applySectionMeta(metadata, factory(getBaseUrl()))
    }
}

/**
 * Build Schema.org JSON-LD `@graph` payload for the layout template.
 * @param {Object} data
 * @returns {Object}
 */
function buildJsonLdGraph(data) {
    const metadata = data?.metadata || []
    const metaGet = (key) => metadata.find((m) => m.name === key)?.content
    if (metaGet('robots') === 'noindex, nofollow') {
        return null
    }
    const isArticle = metaGet('og:type') === 'article'
    const baseUrl = data?.baseUrl || getBaseUrl()
    const pageCanonical = metaGet('og:url') || metaGet('url') || `${baseUrl}/`
    const pageTitle =
        metaGet('title') || metaGet('og:title') || data?.siteName || SITE_NAME
    const pageDesc =
        metaGet('description') ||
        metaGet('og:description') ||
        data?.siteDescription ||
        ''
    const pageImg = metaGet('og:image') || `${baseUrl}/og-image.png`
    const currentPath = data?.currentPath || '/'

    const breadcrumbItems = [
        {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${baseUrl}/`,
        },
    ]

    const staticRouteNames = {
        '/leaderboard': 'Upload Leaderboard',
        '/faq': 'FAQ',
        '/privacy': 'Privacy Policy',
        '/terms': 'Terms of Service',
    }

    const matchedPrefix = Object.keys(staticRouteNames).find((p) =>
        currentPath.startsWith(p)
    )
    if (matchedPrefix) {
        breadcrumbItems.push({
            '@type': 'ListItem',
            position: 2,
            name: staticRouteNames[matchedPrefix],
            item: `${baseUrl}${matchedPrefix}`,
        })
    }

    const graph = [
        {
            '@type': 'WebSite',
            '@id': `${baseUrl}/#website`,
            url: `${baseUrl}/`,
            name: data?.siteName || SITE_NAME,
            description: data?.siteDescription || '',
            inLanguage: 'en-CA',
            publisher: {
                '@type': 'Person',
                '@id': `${baseUrl}/#author`,
            },
        },
        {
            '@type': 'Person',
            '@id': `${baseUrl}/#author`,
            name: data?.authorName || AUTHOR_NAME,
            url: data?.authorUrl || AUTHOR_URL,
            image: {
                '@type': 'ImageObject',
                '@id': `${baseUrl}/#authorImage`,
                url: `${baseUrl}/icons/icon-192.png`,
                caption: data?.authorName || AUTHOR_NAME,
            },
            sameAs: (data?.socials || []).map((s) => s.url).filter(Boolean),
        },
        {
            '@type': 'BreadcrumbList',
            '@id': `${pageCanonical}#breadcrumb`,
            itemListElement: breadcrumbItems,
        },
    ]

    if (isArticle) {
        const articleSchema = {
            '@type': 'BlogPosting',
            '@id': `${pageCanonical}#article`,
            isPartOf: {
                '@type': 'WebPage',
                '@id': pageCanonical,
            },
            mainEntityOfPage: pageCanonical,
            headline: metaGet('og:title') || pageTitle,
            description: pageDesc,
            image: {
                '@type': 'ImageObject',
                url: pageImg,
                width: 1200,
                height: 630,
            },
            inLanguage: 'en-CA',
            breadcrumb: {
                '@id': `${pageCanonical}#breadcrumb`,
            },
            author: { '@id': `${baseUrl}/#author` },
            publisher: { '@id': `${baseUrl}/#author` },
        }

        const pubTime = metaGet('article:published_time')
        if (pubTime) articleSchema.datePublished = pubTime
        const modTime = metaGet('article:modified_time') || pubTime
        if (modTime) articleSchema.dateModified = modTime
        const keywords = metaGet('keywords')
        if (keywords) articleSchema.keywords = keywords
        const section = metaGet('article:section')
        if (section) articleSchema.articleSection = section

        const wordCount = metaGet('article:word_count')
        if (wordCount) articleSchema.wordCount = parseInt(wordCount, 10)
        const readingTime = metaGet('article:reading_time')
        if (readingTime) articleSchema.timeRequired = readingTime

        graph.push(articleSchema)
    } else if (currentPath === '/') {
        graph.push({
            '@type': 'WebApplication',
            '@id': `${baseUrl}/#app`,
            url: pageCanonical,
            name: pageTitle,
            description: pageDesc,
            applicationCategory: 'UtilitiesApplication',
            operatingSystem: 'Any',
            browserRequirements: 'Requires JavaScript',
            isPartOf: { '@id': `${baseUrl}/#website` },
            breadcrumb: { '@id': `${pageCanonical}#breadcrumb` },
            inLanguage: 'en-CA',
        })
    } else {
        graph.push({
            '@type': 'WebPage',
            '@id': pageCanonical,
            url: pageCanonical,
            name: pageTitle,
            description: pageDesc,
            isPartOf: { '@id': `${baseUrl}/#website` },
            breadcrumb: { '@id': `${pageCanonical}#breadcrumb` },
            inLanguage: 'en-CA',
        })
    }

    return {
        '@context': 'https://schema.org',
        '@graph': graph,
    }
}

module.exports = {
    setOrUpdateMeta,
    setMetaFields,
    applySectionMeta,
    applyStaticPageMetadata,
    buildJsonLdGraph,
}

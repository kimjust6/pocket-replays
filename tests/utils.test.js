const { describe, it } = require('node:test')
const assert = require('node:assert/strict')

const {
    formatDateTime,
    safeToIsoString,
    sanitizeHtml,
    slugifyTitle,
    getPostUrl,
    escapeXml,
    escapeCdata,
    extractPreviewText,
    toNoCookie,
} = require('../pb_hooks/pages/utils/format.js')
const {
    sanitizeSearchTerm,
    trackGAEvent,
} = require('../pb_hooks/pages/utils/analytics.js')
const { ICON_DEFS, renderIconSvg } = require('../pb_hooks/pages/utils/icons.js')
const {
    applyStaticPageMetadata,
    buildJsonLdGraph,
} = require('../pb_hooks/pages/utils/seo.js')
const {
    constantTimeEqual,
    decodeHttpBody,
    getHttpJson,
} = require('../pb_hooks/pages/utils/http.js')
const {
    parseCsv,
    buildCollectionScheduleResponse,
} = require('../pb_hooks/pages/utils/collection.js')
const {
    privateGetBody,
    getTicketId,
    isTicketClosed,
    isSlaBreaching,
} = require('../pb_hooks/pages/utils/zendesk.js')
const {
    getConfigValue,
    buildSearchFilter,
} = require('../pb_hooks/pages/utils/pocket.js')

describe('format helpers', () => {
    it('formats valid dates and returns empty string for invalid dates', () => {
        assert.equal(formatDateTime(new Date(2026, 0, 5)), 'Jan 05, 2026')
        assert.equal(formatDateTime(new Date('not-a-date')), '')
    })

    it('slugifies titles and builds canonical post URLs', () => {
        assert.equal(slugifyTitle('Hello, World! 2026'), 'hello-world-2026')
        assert.equal(
            getPostUrl('abc123', 'Hello, World!', false),
            '/blog/posts/hello-world/abc123'
        )
        assert.equal(
            getPostUrl('xyz789', 'V5 Project', true),
            '/climbing/v5-project/xyz789'
        )
    })

    it('escapes XML and CDATA safely', () => {
        assert.equal(
            escapeXml(`<a href="x&y">'test'</a>`),
            '&lt;a href=&quot;x&amp;y&quot;&gt;&apos;test&apos;&lt;/a&gt;'
        )
        assert.equal(escapeCdata('foo]]>bar'), 'foo]]]]><![CDATA[>bar')
    })

    it('extracts preview text without leading headings or HTML tags', () => {
        const html =
            '<h2>Intro</h2><p><strong>Note:</strong> Hello &amp; welcome&nbsp;world.</p>'
        assert.equal(extractPreviewText(html), 'Hello & welcome world.')
    })

    it('skips any leading text styling tags and starts at regular text', () => {
        assert.equal(
            extractPreviewText(
                '<p><em>Italic lead:</em> Regular text here.</p>'
            ),
            'Regular text here.'
        )
        assert.equal(
            extractPreviewText('<p><i>Note</i>: Regular text.</p>'),
            'Regular text.'
        )
        assert.equal(
            extractPreviewText('<p><u>Underlined</u> Regular text.</p>'),
            'Regular text.'
        )
        assert.equal(
            extractPreviewText(
                '<p><s>Struck</s> <del>Deleted</del> Regular text.</p>'
            ),
            'Regular text.'
        )
        assert.equal(
            extractPreviewText(
                '<p><mark>Highlighted</mark> <code>code()</code> Regular text.</p>'
            ),
            'Regular text.'
        )
        assert.equal(
            extractPreviewText(
                '<p><span style="text-decoration: underline;">Styled span:</span> Regular text.</p>'
            ),
            'Regular text.'
        )
        assert.equal(
            extractPreviewText(
                '<p><strong>Bold</strong></p><p><em>Italic</em></p><p>Regular paragraph.</p>'
            ),
            'Regular paragraph.'
        )
        assert.equal(
            extractPreviewText(
                '<p>Regular <strong>inline bold</strong> stays.</p>'
            ),
            'Regular inline bold stays.'
        )
    })

    it('rewrites YouTube iframes to youtube-nocookie with responsive styles', () => {
        const out = toNoCookie(
            '<iframe width="560" height="315" src="https://www.youtube.com/embed/abc"></iframe>'
        )
        assert.match(out, /https:\/\/www\.youtube-nocookie\.com\/embed\/abc/)
        assert.match(out, /aspect-ratio: 560 \/ 315/)
        assert.match(out, /loading="lazy"/)
        assert.match(
            out,
            /sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"/
        )
    })

    it('safely converts valid dates to ISO and returns null for invalid dates', () => {
        assert.equal(
            safeToIsoString('2026-11-24T12:00:00Z'),
            '2026-11-24T12:00:00.000Z'
        )
        assert.equal(safeToIsoString('not-a-date'), null)
        assert.equal(safeToIsoString(''), null)
    })

    it('sanitizes dangerous HTML tags, event handlers, and javascript URIs while keeping safe content', () => {
        const dirty = [
            '<p onclick="alert(1)">Hello</p>',
            '<scr<script>ipt>evil()</script>',
            '<img src="x"/onerror=alert(2)>',
            '<svg/onload=alert(3)><script>x()</script></svg>',
            '<a href="javascript:alert(2)">bad</a>',
            '<a href=javascript:alert(4)>unquoted</a>',
            '<a href="&#106;avascript:alert(5)">entity</a>',
            '<a href="data:text/html,<script>alert(6)</script>">data</a>',
            '<iframe src="https://evil.example/frame"></iframe>',
            '<iframe src="https://www.youtube.com/embed/abc123"></iframe>',
            '<pre><code>const x = 1;</code></pre>',
        ].join('')
        const clean = sanitizeHtml(dirty)
        assert.ok(!clean.includes('<script'))
        assert.ok(!clean.includes('onclick='))
        assert.ok(!clean.includes('onerror='))
        assert.ok(!clean.includes('onload='))
        assert.ok(!clean.includes('<svg'))
        assert.ok(!clean.includes('javascript:'))
        assert.ok(!clean.includes('&#106;avascript:'))
        assert.ok(!clean.includes('data:text/html'))
        assert.ok(!clean.includes('evil.example'))
        assert.ok(clean.includes('youtube.com/embed/abc123'))
        assert.ok(clean.includes('<p>Hello</p>'))
        assert.ok(clean.includes('<pre><code>const x = 1;</code></pre>'))
    })
})

describe('analytics & privacy helpers', () => {
    it('sanitizes search terms and drops sensitive inputs', () => {
        assert.equal(
            sanitizeSearchTerm('<b>bouldering</b> v4'),
            'bouldering v4'
        )
        assert.equal(sanitizeSearchTerm('user@example.com'), '')
        assert.equal(sanitizeSearchTerm('https://evil.test/token'), '')
        assert.equal(sanitizeSearchTerm('my password here'), '')
    })

    it('enforces privacy flags in trackGAEvent via injected httpSend', () => {
        let sent = null
        trackGAEvent('search', { search_term: 'vue' }, null, {
            getSecret: () => 'ga-secret',
            httpSend: (opts) => {
                sent = JSON.parse(opts.body)
            },
        })
        assert.equal(sent.events[0].name, 'search')
        assert.equal(sent.events[0].params.anonymize_ip, true)
        assert.equal(sent.events[0].params.allow_google_signals, false)
    })

    it('renders shared SVG icons cleanly from ICON_DEFS', () => {
        assert.ok(ICON_DEFS.sun && ICON_DEFS.moon)
        const svg = renderIconSvg('sun', {
            svgId: 'theme-icon-sun',
            iconClass: 'h-5 w-5',
        })
        assert.match(svg, /^<svg id="theme-icon-sun"/)
        assert.match(svg, /class="h-5 w-5"/)
        assert.equal(renderIconSvg('nonexistent'), '')
    })
})

describe('seo helpers', () => {
    it('applies static page metadata and robots noindex on notfound', () => {
        const meta = []
        applyStaticPageMetadata(meta, 'faq')
        assert.ok(
            meta.some(
                (m) =>
                    m.name === 'title' &&
                    m.content.includes('Frequently Asked Questions')
            )
        )

        const nfMeta = []
        applyStaticPageMetadata(nfMeta, 'notfound')
        assert.equal(
            nfMeta.find((m) => m.name === 'robots')?.content,
            'noindex, nofollow'
        )
    })

    it('builds JSON-LD graph with WebSite, Person, BreadcrumbList, and WebApplication on root', () => {
        const graph = buildJsonLdGraph({
            baseUrl: 'https://sc2.jkim.win',
            currentPath: '/',
            siteName: 'SC2 Replay Vault',
            siteDescription: 'StarCraft II replay parsing and match analytics.',
            authorName: 'Justin Kim',
            authorUrl: 'https://www.jkim.win',
            socials: [{ url: 'https://github.com/kimjust6' }],
            metadata: [
                { name: 'og:type', content: 'website' },
                { name: 'og:title', content: 'SC2 Replay Vault' },
                { name: 'og:url', content: 'https://sc2.jkim.win/' },
            ],
        })
        assert.equal(graph['@context'], 'https://schema.org')
        const types = graph['@graph'].map((n) => n['@type'])
        assert.deepEqual(types, [
            'WebSite',
            'Person',
            'BreadcrumbList',
            'WebApplication',
        ])

        const faqGraph = buildJsonLdGraph({
            baseUrl: 'https://sc2.jkim.win',
            currentPath: '/faq',
            siteName: 'SC2 Replay Vault',
            metadata: [{ name: 'og:title', content: 'FAQ' }],
        })
        assert.deepEqual(
            faqGraph['@graph'].map((n) => n['@type']),
            ['WebSite', 'Person', 'BreadcrumbList', 'WebPage']
        )

        assert.equal(
            buildJsonLdGraph({
                metadata: [{ name: 'robots', content: 'noindex, nofollow' }],
            }),
            null
        )
    })
})

describe('http & config helpers', () => {
    it('compares strings in constant time', () => {
        assert.equal(constantTimeEqual('secret123', 'secret123'), true)
        assert.equal(constantTimeEqual('secret123', 'secret124'), false)
        assert.equal(constantTimeEqual('short', 'longer'), false)
    })

    it('decodes byte arrays and parses HTTP JSON', () => {
        const bytes = Array.from(Buffer.from('{"ok":true}', 'utf8'))
        assert.equal(decodeHttpBody(bytes), '{"ok":true}')
        assert.deepEqual(getHttpJson({ body: bytes }), { ok: true })
    })

    it('reads config values from process.env', () => {
        process.env.TEST_POCKET_BLOG_CFG = '  hello-cfg  '
        assert.equal(getConfigValue('TEST_POCKET_BLOG_CFG', ''), 'hello-cfg')
        delete process.env.TEST_POCKET_BLOG_CFG
    })

    it('builds matching PocketBase and SQL search filters and escapes LIKE wildcards', () => {
        const filter = buildSearchFilter(['title', 'tags'], 'pocketbase vue')
        assert.equal(
            filter.filterClause,
            '((title ~ {:qw_0} || tags ~ {:qw_0}) && (title ~ {:qw_1} || tags ~ {:qw_1}))'
        )
        assert.deepEqual(filter.filterParams, {
            qw_0: 'pocketbase',
            qw_1: 'vue',
        })

        const wildcardFilter = buildSearchFilter(['title'], '100%_test')
        assert.equal(
            wildcardFilter.sqlCondition.params.query,
            '%100\\%\\_test%'
        )
        assert.match(wildcardFilter.sqlCondition.expr, /ESCAPE '\\'/)
    })
})

describe('collection & zendesk helpers', () => {
    it('parses CSV and builds collection schedule response', () => {
        const rows = parseCsv(
            'Calendar,WeekStarting,GreenBin,Garbage,Recycling\nTuesday1,2026-11-22,T,T,0\n'
        )
        assert.equal(rows.length, 1)
        assert.equal(rows[0].Calendar, 'Tuesday1')

        const schedule = buildCollectionScheduleResponse(
            {
                json: {
                    result: {
                        rows: [
                            {
                                ADDRESS_FULL: '100 QUEEN ST W',
                                WARD: '10',
                                POSTAL_CODE: 'M5H 2N2',
                                LATITUDE: 43.65,
                                LONGITUDE: -79.38,
                                AREACURSOR1: {
                                    array: [
                                        {
                                            AREA_NAME: 'Tuesday 1',
                                            AREA_DESC: 'Tuesday',
                                            AREA_SHORT_CODE: 'T1',
                                            AREA_TYPE: 'RESW',
                                        },
                                    ],
                                },
                            },
                        ],
                    },
                },
            },
            { json: { Tuesday1: 'https://example.com/t1.pdf' } },
            {
                body: 'Calendar,WeekStarting,GreenBin,Garbage,Recycling\nTuesday1,2026-11-22,T,T,0\n',
            }
        )
        assert.equal(schedule.collectionArea.name, 'Tuesday1')
        assert.equal(schedule.pdfUrl, 'https://example.com/t1.pdf')
        assert.equal(schedule.nextPickup.length, 2)
    })

    it('unwraps Zendesk payloads and detects status/SLA', () => {
        const payload = {
            body: {
                type: 'zen:event-type:ticket.status_changed',
                detail: { id: '42', status: 'CLOSED' },
                event: { tags_added: ['nearing_sla_breach_notified'] },
            },
        }
        assert.equal(
            privateGetBody(payload).type,
            'zen:event-type:ticket.status_changed'
        )
        assert.equal(getTicketId(payload), 42)
        assert.equal(isTicketClosed(payload), true)
        assert.equal(isSlaBreaching(payload), true)
    })

    it('verifies Cloudflare Turnstile tokens fail-closed when configured and skips when unconfigured', () => {
        const {
            verifyTurnstileToken,
        } = require('../pb_hooks/pages/utils/turnstile.js')

        assert.deepEqual(
            verifyTurnstileToken('', '', { getSecret: () => '' }),
            {
                enabled: false,
                ok: true,
            }
        )

        const missing = verifyTurnstileToken('', '1.2.3.4', {
            getSecret: () => 'sec_123',
        })
        assert.equal(missing.enabled, true)
        assert.equal(missing.ok, false)

        let sentOpts = null
        const okRes = verifyTurnstileToken('tok_abc', '1.2.3.4', {
            getSecret: () => 'sec_123',
            httpSend: (opts) => {
                sentOpts = opts
                return { statusCode: 200, json: { success: true } }
            },
        })
        assert.deepEqual(okRes, { enabled: true, ok: true })
        assert.match(sentOpts.body, /secret=sec_123/)
        assert.match(sentOpts.body, /response=tok_abc/)
        assert.match(sentOpts.body, /remoteip=1\.2\.3\.4/)

        const failRes = verifyTurnstileToken('tok_bad', '', {
            getSecret: () => 'sec_123',
            httpSend: () => ({
                statusCode: 200,
                json: {
                    success: false,
                    'error-codes': ['invalid-input-response'],
                },
            }),
        })
        assert.equal(failRes.enabled, true)
        assert.equal(failRes.ok, false)
        assert.deepEqual(failRes.errorCodes, ['invalid-input-response'])
    })

    it('prunes expired IP entries from rate-limit buckets when exceeding threshold', () => {
        const {
            isAuthRateLimited,
        } = require('../pb_hooks/pages/utils/turnstile.js')
        const bucketName = `prune_test_${Date.now()}`
        const origNow = Date.now
        try {
            Date.now = () => 1000
            for (let i = 0; i < 1005; i++) {
                assert.equal(
                    isAuthRateLimited(
                        bucketName,
                        `10.0.${Math.floor(i / 256)}.${i % 256}`,
                        5,
                        100
                    ),
                    false
                )
            }
            // Advance past windowMs=100 and trigger pruning on a fresh IP
            Date.now = () => 5000
            assert.equal(
                isAuthRateLimited(bucketName, '10.9.9.9', 1, 100),
                false
            )
            assert.equal(
                isAuthRateLimited(bucketName, '10.9.9.9', 1, 100),
                true
            )
        } finally {
            Date.now = origNow
        }
    })

    it('executes main.pb.js auth and replay hooks in isolated JSVM-like scopes without ReferenceError', () => {
        const fs = require('node:fs')
        const path = require('node:path')
        const vm = require('node:vm')

        const hooksDir = path.resolve(process.cwd(), 'pb_hooks')
        const source = fs.readFileSync(
            path.join(hooksDir, 'main.pb.js'),
            'utf8'
        )
        const captured = []

        const registerHook = (name) => (handler) => {
            captured.push({ name, src: handler.toString() })
        }

        const loadSandbox = {
            __hooks: hooksDir,
            require,
            routerUse: registerHook('routerUse'),
            routerAdd: (_m, p, handler) => {
                const key = `${_m} ${p}`
                assert.ok(
                    !captured.some((c) => c.name === `routerAdd:${key}`),
                    `Duplicate route registration: ${key}`
                )
                captured.push({
                    name: `routerAdd:${key}`,
                    src: handler.toString(),
                })
            },
            onRecordAfterCreateSuccess: registerHook(
                'onRecordAfterCreateSuccess'
            ),
            onRecordAfterUpdateSuccess: registerHook(
                'onRecordAfterUpdateSuccess'
            ),
            onRecordDelete: registerHook('onRecordDelete'),
            onRecordAfterDeleteSuccess: registerHook(
                'onRecordAfterDeleteSuccess'
            ),
            cronAdd: (_n, _c, handler) =>
                captured.push({
                    name: `cronAdd:${_n}`,
                    src: handler.toString(),
                }),
            onBootstrap: registerHook('onBootstrap'),
            onRecordCreateRequest: registerHook('onRecordCreateRequest'),
            onRecordUpdateRequest: registerHook('onRecordUpdateRequest'),
            onRecordAuthWithPasswordRequest: registerHook(
                'onRecordAuthWithPasswordRequest'
            ),
            onRecordRequestPasswordResetRequest: registerHook(
                'onRecordRequestPasswordResetRequest'
            ),
            onRecordConfirmPasswordResetRequest: registerHook(
                'onRecordConfirmPasswordResetRequest'
            ),
        }

        vm.runInNewContext(source, loadSandbox)

        const makeEvent = () => ({
            realIP: () => '127.0.0.1',
            request: { header: { get: () => '' } },
            requestInfo: () => ({ headers: {}, body: {} }),
            findUploadedFiles: () => [],
            record: {
                get: (k) => {
                    if (k === 'filename') return 'test.SC2Replay'
                    if (k === 'replayKey') return 'key_1'
                    if (k === 'parsedData')
                        return JSON.stringify({
                            mapName: 'Test',
                            players: [{ name: 'P1' }],
                        })
                    return ''
                },
                set: () => {},
            },
            next: () => 'ok',
        })

        const targetHooks = [
            'onRecordAuthWithPasswordRequest',
            'onRecordRequestPasswordResetRequest',
            'onRecordConfirmPasswordResetRequest',
            'onRecordCreateRequest',
            'onRecordUpdateRequest',
        ]

        for (const hookName of targetHooks) {
            const entry = captured.find((c) => c.name === hookName)
            assert.ok(entry, `Expected ${hookName} to be registered`)

            const isolatedContext = {
                __hooks: hooksDir,
                require,
                BadRequestError: class BadRequestError extends Error {},
                TooManyRequestsError: class TooManyRequestsError extends Error {},
                $app: {
                    store: () => {
                        const m = new Map()
                        return {
                            get: (k) => m.get(k),
                            set: (k, v) => m.set(k, v),
                        }
                    },
                    findFirstRecordByFilter: () => null,
                },
            }

            const fn = vm.runInNewContext(`(${entry.src})`, isolatedContext)
            assert.equal(fn(makeEvent()), 'ok')
        }

        const lifecycleHooks = [
            'onRecordAfterCreateSuccess',
            'onRecordAfterUpdateSuccess',
            'onRecordDelete',
            'onRecordAfterDeleteSuccess',
        ]
        for (const hookName of lifecycleHooks) {
            const entries = captured.filter((c) => c.name === hookName)
            assert.ok(entries.length > 0, `Expected ${hookName} to be registered`)
            for (const entry of entries) {
                const isolatedContext = {
                    __hooks: hooksDir,
                    require,
                    $app: {
                        findCollectionByNameOrId: () => null,
                        findFirstRecordByFilter: () => null,
                        findRecordsByFilter: () => [],
                        delete: () => {},
                    },
                }
                const fn = vm.runInNewContext(`(${entry.src})`, isolatedContext)
                assert.doesNotThrow(() => fn(makeEvent()))
            }
        }

        // Verify routerUse sets private, no-store on protected replay / tokenized file requests
        const routerUseEntry = captured.find((c) => c.name === 'routerUse')
        assert.ok(routerUseEntry, 'Expected routerUse to be registered')
        const routerUseFn = vm.runInNewContext(`(${routerUseEntry.src})`, {})

        const runRouterUse = (pathStr, rawQuery = '') => {
            const headers = {}
            routerUseFn({
                request: { url: { path: pathStr, rawQuery } },
                response: {
                    header: () => ({
                        set: (k, v) => {
                            headers[k] = v
                        },
                    }),
                },
                next: () => 'ok',
            })
            return headers
        }

        assert.equal(
            runRouterUse(
                '/api/files/pbc_3644265509/j463qfjxcdc7c6r/test.SC2Replay',
                'token=jwt_123'
            )['Cache-Control'],
            'private, no-store'
        )
        assert.equal(
            runRouterUse('/api/files/blog_posts/123/cover.webp')[
                'Cache-Control'
            ],
            'public, max-age=31536000, immutable'
        )
    })

    it('validates PocketBase types.JSONRaw byte-array parsedData payloads in replayValidation', () => {
        const {
            validateParsedDataPayload,
            validateUploadedReplayFiles,
        } = require('../pb_hooks/pages/utils/replayValidation.js')
        const jsonBytes = Array.from(
            Buffer.from(
                JSON.stringify({
                    mapName: 'Old Sun Temple LE',
                    players: [{ name: 'MLT' }],
                }),
                'utf8'
            )
        )
        assert.doesNotThrow(() => validateParsedDataPayload(jsonBytes))
        assert.doesNotThrow(() =>
            validateParsedDataPayload(Uint8Array.from(jsonBytes))
        )

        // JSON PATCH requests do not have multipart/form-data Content-Type
        assert.doesNotThrow(() =>
            validateUploadedReplayFiles({
                request: { header: { get: () => 'application/json' } },
                findUploadedFiles: () => {
                    throw new Error(
                        "request Content-Type isn't multipart/form-data"
                    )
                },
            })
        )
    })

    it('validates uploaded .SC2Replay MPQ user-data headers when mpqOffset exceeds 64 bytes', () => {
        const fs = require('node:fs')
        const path = require('node:path')
        const crypto = require('node:crypto')
        const prevBadRequestError = global.BadRequestError
        const prevSha256 = global.Sha256
        class MockBadRequestError extends Error {}
        global.BadRequestError = MockBadRequestError
        global.Sha256 = class {
            constructor() {
                this.h = crypto.createHash('sha256')
            }
            update(b) {
                this.h.update(b)
            }
            digestHex() {
                return this.h.digest('hex')
            }
        }

        try {
            const {
                validateUploadedReplayFiles,
            } = require('../pb_hooks/pages/utils/replayValidation.js')
            const replayPath = path.resolve(
                process.cwd(),
                'pb_public/replays/Old Sun Temple LE.SC2Replay'
            )
            const bytes = fs.readFileSync(replayPath)
            const expectedHash = crypto
                .createHash('sha256')
                .update(bytes)
                .digest('hex')

            // Simulate chunked reader returning 512 bytes per read (< mpqOffset of 1024)
            let offset = 0
            const result = validateUploadedReplayFiles({
                request: {
                    header: { get: () => 'multipart/form-data; boundary=abc' },
                },
                findUploadedFiles: () => [
                    {
                        originalName: 'Old Sun Temple LE.SC2Replay',
                        size: bytes.length,
                        reader: {
                            open: () => ({
                                read: (buf) => {
                                    if (offset >= bytes.length) return 0
                                    const n = Math.min(
                                        512,
                                        buf.length,
                                        bytes.length - offset
                                    )
                                    buf.set(bytes.subarray(offset, offset + n))
                                    offset += n
                                    return n
                                },
                                close: () => {},
                            }),
                        },
                    },
                ],
            })
            assert.equal(result.uploadedCount, 1)
            assert.equal(result.hash, expectedHash)

            // Corrupt mpqOffset beyond file size must still fail
            const corrupt = Uint8Array.from(bytes)
            corrupt[8] = 0xff
            corrupt[9] = 0xff
            corrupt[10] = 0x0f
            corrupt[11] = 0x00
            let cOffset = 0
            assert.throws(
                () =>
                    validateUploadedReplayFiles({
                        request: {
                            header: { get: () => 'multipart/form-data' },
                        },
                        findUploadedFiles: () => [
                            {
                                originalName: 'corrupt.SC2Replay',
                                size: corrupt.length,
                                reader: {
                                    open: () => ({
                                        read: (buf) => {
                                            if (cOffset >= corrupt.length)
                                                return 0
                                            const n = Math.min(
                                                buf.length,
                                                corrupt.length - cOffset
                                            )
                                            buf.set(
                                                corrupt.subarray(
                                                    cOffset,
                                                    cOffset + n
                                                )
                                            )
                                            cOffset += n
                                            return n
                                        },
                                        close: () => {},
                                    }),
                                },
                            },
                        ],
                    }),
                /corrupt or truncated MPQ user-data header/
            )
        } finally {
            global.BadRequestError = prevBadRequestError
            global.Sha256 = prevSha256
        }
    })

    it('identifies and prunes duplicate replays per user while keeping canonical records', () => {
        const {
            findDuplicateReplayRecords,
        } = require('../pb_hooks/pages/utils/replayValidation.js')
        const makeRec = (
            id,
            user,
            {
                hash = '',
                replayKey = '',
                replayFile = '',
                created = '2026-01-01',
            } = {}
        ) => ({
            id,
            get: (k) =>
                ({ id, user, hash, replayKey, replayFile, created })[k] || '',
        })

        const records = [
            // User A: older record without hash, newer record with hash + same replayKey -> keep newer with hash
            makeRec('r1', 'uA', {
                hash: '',
                replayKey: 'map-1-key',
                created: '2026-01-01',
            }),
            makeRec('r2', 'uA', {
                hash: 'abcd1234abcd1234',
                replayKey: 'map-1-key',
                replayFile: 'a.SC2Replay',
                created: '2026-01-02',
            }),
            // User A: duplicate by hash with different replayKey
            makeRec('r3', 'uA', {
                hash: 'abcd1234abcd1234',
                replayKey: 'other-key',
                created: '2026-01-03',
            }),
            // User B: same hash as User A, must NOT be treated as duplicate across users
            makeRec('r4', 'uB', {
                hash: 'abcd1234abcd1234',
                replayKey: 'map-1-key',
                created: '2026-01-01',
            }),
        ]

        const dups = findDuplicateReplayRecords(records)
        assert.deepEqual(
            dups.map((d) => d.id),
            ['r3', 'r1']
        )

        // Verify POST /api/replays/prune-duplicates handler in isolated JSVM scope
        const fs = require('node:fs')
        const path = require('node:path')
        const vm = require('node:vm')
        const hooksDir = path.resolve(process.cwd(), 'pb_hooks')
        const source = fs.readFileSync(
            path.join(hooksDir, 'main.pb.js'),
            'utf8'
        )
        const routes = {}
        const noop = () => {}
        vm.runInNewContext(source, {
            __hooks: hooksDir,
            require,
            routerUse: noop,
            routerAdd: (method, p, handler) => {
                routes[`${method} ${p}`] = handler.toString()
            },
            onRecordAfterCreateSuccess: noop,
            onRecordAfterUpdateSuccess: noop,
            cronAdd: noop,
            onBootstrap: noop,
            onRecordCreateRequest: noop,
            onRecordUpdateRequest: noop,
            onRecordAuthWithPasswordRequest: noop,
            onRecordRequestPasswordResetRequest: noop,
            onRecordConfirmPasswordResetRequest: noop,
        })

        const deleted = []
        const saved = []
        const pruneFn = vm.runInNewContext(
            `(${routes['POST /api/replays/prune-duplicates']})`,
            {
                __hooks: hooksDir,
                require,
                $app: {
                    findRecordsByFilter: (
                        _col,
                        _filter,
                        _sort,
                        _limit,
                        _offset,
                        params
                    ) => records.filter((r) => r.get('user') === params.user),
                    findAllRecords: () => records,
                    delete: (rec) => deleted.push(rec.id),
                    save: (rec) => saved.push(rec.id),
                    logger: () => ({ error: noop, warn: noop }),
                },
            }
        )

        const makeReq = (auth, query = {}) => {
            let status = 0
            let body = null
            pruneFn({
                auth,
                requestInfo: () => ({ query, body: {} }),
                response: { header: () => ({ set: noop }) },
                json: (s, b) => {
                    status = s
                    body = b
                },
            })
            return { status, body }
        }

        assert.equal(makeReq(null).status, 401)

        const dryRes = makeReq(
            { id: 'uA', isSuperuser: () => false },
            { dryRun: 'true' }
        )
        assert.equal(dryRes.status, 200)
        assert.deepEqual(JSON.parse(JSON.stringify(dryRes.body)), {
            ok: true,
            dryRun: true,
            scanned: 3,
            hashedCount: 0,
            duplicateCount: 2,
            deletedCount: 0,
            deletedIds: ['r3', 'r1'],
        })
        assert.equal(deleted.length, 0)

        const liveRes = makeReq({ id: 'uA', isSuperuser: () => false })
        assert.equal(liveRes.status, 200)
        assert.deepEqual(JSON.parse(JSON.stringify(liveRes.body)), {
            ok: true,
            dryRun: false,
            scanned: 3,
            hashedCount: 0,
            duplicateCount: 2,
            deletedCount: 2,
            deletedIds: ['r3', 'r1'],
        })
        assert.deepEqual(deleted, ['r3', 'r1'])
    })

    it('computes SHA-256 hashes for unhashed replay records before deduplicating', () => {
        const crypto = require('node:crypto')
        const {
            sha256Hex,
            computeMissingReplayHashes,
            findDuplicateReplayRecords,
        } = require('../pb_hooks/pages/utils/replayValidation.js')

        const sampleBytes = Uint8Array.from([
            0x4d, 0x50, 0x51, 0x1b, 1, 2, 3, 4, 255,
        ])
        const expectedSha = crypto
            .createHash('sha256')
            .update(sampleBytes)
            .digest('hex')
        assert.equal(sha256Hex(sampleBytes), expectedSha)

        const makeRec = (id, hash, created) => {
            const state = {
                id,
                user: 'u1',
                hash,
                replayKey: `key_${id}`,
                replayFile: `${id}.SC2Replay`,
                created,
                parsedData: JSON.stringify({
                    mapName: 'Old Sun Temple LE',
                    players: [{ name: 'MLT' }],
                }),
            }
            return {
                id,
                get: (k) => state[k] ?? '',
                set: (k, v) => {
                    state[k] = v
                },
            }
        }

        const r1 = makeRec('a', '', '2026-01-01')
        const r2 = makeRec('b', '', '2026-01-02')
        const hashed = computeMissingReplayHashes([r1, r2], {
            readFileBytes: () => sampleBytes,
        })

        assert.equal(hashed.length, 2)
        assert.equal(r1.get('hash'), expectedSha)
        assert.equal(JSON.parse(r1.get('parsedData')).hash, expectedSha)

        const dups = findDuplicateReplayRecords([r1, r2])
        assert.deepEqual(
            dups.map((d) => d.id),
            ['b']
        )
    })

    it('collects own replays plus cross-account replays matching user Battle.net IDs without duplicates', () => {
        const {
            collectUserLibraryReplays,
        } = require('../pb_hooks/pages/utils/replayValidation.js')
        const makeRec = ({
            id,
            user,
            hash = '',
            replayKey = '',
            replayFile = '',
            replayDate = '2026-01-01',
            players = [],
        }) => ({
            id,
            getString: (k) =>
                k === 'parsedData'
                    ? JSON.stringify({ mapName: 'Old Sun Temple LE', players })
                    : '',
            get: (k) =>
                ({
                    id,
                    user,
                    hash,
                    replayKey,
                    replayFile,
                    replayDate,
                    created: replayDate,
                    mapName: 'Old Sun Temple LE',
                    parsedData: JSON.stringify({
                        mapName: 'Old Sun Temple LE',
                        players,
                    }),
                })[k] ?? '',
        })

        const authUser = {
            id: 'u1',
            get: (k) =>
                k === 'id'
                    ? 'u1'
                    : k === 'accountPreferences'
                      ? JSON.stringify({
                            confirmed: ['1-S2-1-20439053'],
                            rejected: [],
                        })
                      : '',
        }

        const allRecords = [
            makeRec({
                id: 'own_1',
                user: 'u1',
                hash: 'h_own',
                replayKey: 'k_own',
                replayFile: 'own.SC2Replay',
                replayDate: '2026-01-01',
                players: [
                    { name: 'MLT', toonHandle: '1-S2-1-20439053' },
                    { name: 'Opp1', toonHandle: '1-S2-1-999' },
                ],
            }),
            // Duplicate of own_1 uploaded by another user -> must be skipped
            makeRec({
                id: 'other_dup',
                user: 'u2',
                hash: 'h_own',
                replayKey: 'k_own',
                replayFile: 'other.SC2Replay',
                replayDate: '2026-01-01',
                players: [
                    { name: 'MLT', toonHandle: '1-S2-1-20439053' },
                    { name: 'Opp1', toonHandle: '1-S2-1-999' },
                ],
            }),
            // Shared replay uploaded by u2 that includes u1's Battle.net ID -> must be included with isShared=true, canDelete=false
            makeRec({
                id: 'other_shared',
                user: 'u2',
                hash: 'h_shared',
                replayKey: 'k_shared',
                replayFile: 'shared.SC2Replay',
                replayDate: '2026-01-02',
                players: [
                    { name: 'MLT', toonHandle: '1-S2-1-20439053' },
                    { name: 'Seram', toonHandle: '1-S2-1-4630621' },
                ],
            }),
            // Unrelated replay by u3 -> must NOT be included
            makeRec({
                id: 'other_unrelated',
                user: 'u3',
                hash: 'h_other',
                replayKey: 'k_other',
                replayFile: 'unrelated.SC2Replay',
                replayDate: '2026-01-03',
                players: [
                    { name: 'Serral', toonHandle: '2-S2-1-111' },
                    { name: 'Maru', toonHandle: '3-S2-1-222' },
                ],
            }),
        ]

        const items = collectUserLibraryReplays(authUser, allRecords)
        assert.equal(items.length, 2)
        assert.equal(items[0].id, 'own_1')
        assert.equal(items[0].isShared, false)
        assert.equal(items[0].canDelete, true)
        assert.equal(items[0].replayFile, 'own.SC2Replay')

        assert.equal(items[1].id, 'other_shared')
        assert.equal(items[1].isShared, true)
        assert.equal(items[1].canDelete, false)
        assert.equal(items[1].replayFile, '')
        assert.equal(items[1].hasReplayFile, true)

        // Attacker without own replays matching target toonHandle/name cannot claim other users' replays
        const attacker = {
            id: 'attacker',
            get: (k) =>
                k === 'id'
                    ? 'attacker'
                    : k === 'accountPreferences'
                      ? JSON.stringify({
                            confirmed: ['1-S2-1-20439053', 'Serral', 'MLT'],
                            rejected: [],
                        })
                      : '',
        }
        assert.equal(collectUserLibraryReplays(attacker, allRecords).length, 0)
    })

    it('includes Vite dev origin in Content-Security-Policy worker-src when VITE_DEV is true', () => {
        const prevViteDev = process.env.VITE_DEV
        process.env.VITE_DEV = 'true'
        try {
            const middleware = require('../pb_hooks/pages/+middleware.js')
            const headers = {}
            middleware({
                request: { url: '/replay/test123' },
                response: {
                    header: (k, v) => {
                        headers[k] = v
                    },
                },
            })
            const csp = headers['Content-Security-Policy'] || ''
            assert.match(csp, /worker-src 'self' blob: http:\/\/localhost:5173/)
        } finally {
            if (prevViteDev === undefined) delete process.env.VITE_DEV
            else process.env.VITE_DEV = prevViteDev
        }
    })

    it('validates and persists Turnstile-verified feedback submissions', () => {
        const {
            validateFeedbackPayload,
            handleFeedbackSubmission,
        } = require('../pb_hooks/pages/utils/feedback.js')

        assert.equal(
            validateFeedbackPayload({
                type: 'invalid',
                subject: 'a',
                message: 'b',
            }).ok,
            false
        )
        assert.equal(
            validateFeedbackPayload({ type: 'bug', subject: '', message: 'b' })
                .ok,
            false
        )
        assert.equal(
            validateFeedbackPayload({
                type: 'bug',
                subject: 'Crash',
                stepsToReproduce: '1. Open',
                actualBehavior: '',
            }).ok,
            false
        )
        assert.equal(
            validateFeedbackPayload({
                type: 'suggestion',
                subject: 'UI',
                message: 'Add dark mode',
                contactEmail: 'bad',
            }).ok,
            false
        )
        assert.equal(
            validateFeedbackPayload({
                type: 'bug',
                subject: 'Crash',
                stepsToReproduce: '1. Upload replay',
                actualBehavior: 'Throws TypeError',
                expectedBehavior: 'Parses cleanly',
                environment: 'Chrome / Windows',
            }).ok,
            true
        )

        const savedRecords = []
        class MockRecord {
            constructor(col) {
                this.col = col
                this.id = 'fb_123'
                this.fields = {}
            }
            set(k, v) {
                this.fields[k] = v
            }
            get(k) {
                return this.fields[k]
            }
        }
        const mockApp = {
            findCollectionByNameOrId: (name) =>
                name === 'feedback_submissions' ? { name } : null,
            save: (rec) => savedRecords.push(rec),
            logger: () => ({ error: () => {} }),
        }
        const makeEvent = (body, token = '') => ({
            auth: { id: 'u_42' },
            request: { header: { get: () => token } },
            requestInfo: () => ({ body }),
            json: (status, data) => ({ status, data }),
        })

        // Turnstile failure blocks submission
        const blocked = handleFeedbackSubmission(
            makeEvent({
                type: 'bug',
                subject: 'Broken chart',
                message: 'Details',
            }),
            {
                isAuthRateLimited: () => false,
                verifyTurnstileToken: () => ({
                    enabled: true,
                    ok: false,
                    error: 'Turnstile failed',
                }),
                app: mockApp,
                RecordCtor: MockRecord,
            }
        )
        assert.equal(blocked.status, 400)
        assert.equal(savedRecords.length, 0)

        // Turnstile success saves record with sanitized client + server metadata
        const created = handleFeedbackSubmission(
            makeEvent(
                {
                    type: 'suggestion',
                    subject: 'Export CSV',
                    message: 'Please add CSV export',
                    contactEmail: 'u@example.com',
                    metadata: {
                        theme: 'nord',
                        viewport: { width: 1440, height: 900 },
                        secretToken: 'should-be-stripped',
                    },
                },
                'tok_ok'
            ),
            {
                isAuthRateLimited: () => false,
                verifyTurnstileToken: (tok) => ({
                    enabled: true,
                    ok: tok === 'tok_ok',
                }),
                app: mockApp,
                RecordCtor: MockRecord,
            }
        )
        assert.equal(created.status, 201)
        assert.equal(created.data.ok, true)
        assert.equal(savedRecords.length, 1)
        assert.equal(savedRecords[0].get('type'), 'suggestion')
        assert.equal(savedRecords[0].get('subject'), 'Export CSV')
        assert.equal(savedRecords[0].get('user'), 'u_42')
        assert.equal(savedRecords[0].get('status'), 'new')
        const savedMeta = savedRecords[0].get('metadata')
        assert.equal(savedMeta.theme, 'nord')
        assert.equal(savedMeta.viewport.width, 1440)
        assert.equal(savedMeta.secretToken, undefined)
        assert.equal(savedMeta.authenticated, true)
        assert.ok(savedMeta.submittedAtServer)
    })

    it('rejects unsafe pageUrl schemes in feedback and enforces verified/public replay sharing', () => {
        const {
            validateFeedbackPayload,
        } = require('../pb_hooks/pages/utils/feedback.js')
        const {
            collectUserLibraryReplays,
        } = require('../pb_hooks/pages/utils/replayValidation.js')

        assert.equal(
            validateFeedbackPayload({
                type: 'bug',
                subject: 'XSS',
                message: 'test',
                pageUrl: 'javascript:alert(1)',
            }).ok,
            false
        )
        assert.equal(
            validateFeedbackPayload({
                type: 'bug',
                subject: 'Open',
                message: 'test',
                pageUrl: '//evil.example',
            }).ok,
            false
        )
        assert.equal(
            validateFeedbackPayload({
                type: 'bug',
                subject: 'Ok',
                message: 'test',
                pageUrl: '/replay/abc',
            }).ok,
            true
        )

        const makeRec = ({
            id,
            user,
            hash = '',
            replayFile = '',
            players = [],
        }) => ({
            id,
            getString: (k) =>
                k === 'parsedData'
                    ? JSON.stringify({ mapName: 'Old Sun Temple LE', players })
                    : '',
            get: (k) =>
                ({
                    id,
                    user,
                    hash,
                    replayKey: `k_${id}`,
                    replayFile,
                    replayDate: '2026-01-01',
                    created: '2026-01-01',
                    parsedData: JSON.stringify({
                        mapName: 'Old Sun Temple LE',
                        players,
                    }),
                })[k] ?? '',
        })

        const spoofedUser = {
            id: 'u_spoof',
            get: (k) => (k === 'id' ? 'u_spoof' : ''),
        }
        const victimRec = makeRec({
            id: 'v1',
            user: 'u_victim',
            hash: 'h_v1',
            replayFile: 'v1.SC2Replay',
            players: [{ name: 'Victim', toonHandle: '1-S2-1-999999' }],
        })
        const unverifiedOwn = makeRec({
            id: 's1',
            user: 'u_spoof',
            hash: '',
            replayFile: '',
            players: [{ name: 'Victim', toonHandle: '1-S2-1-999999' }],
        })
        // Unverified own record (no replayFile/hash) must not grant access to victimRec
        const spoofItems = collectUserLibraryReplays(spoofedUser, [
            unverifiedOwn,
            victimRec,
        ])
        assert.equal(spoofItems.length, 1)
        assert.equal(spoofItems[0].id, 's1')

        // Verified own record still cannot read victimRec if owner opted out via isOwnerPublic
        const verifiedOwn = makeRec({
            id: 's2',
            user: 'u_spoof',
            hash: 'h_s2',
            replayFile: 's2.SC2Replay',
            players: [{ name: 'Victim', toonHandle: '1-S2-1-999999' }],
        })
        const optedOutItems = collectUserLibraryReplays(
            spoofedUser,
            [verifiedOwn, victimRec],
            {
                isOwnerPublic: (ownerId) => ownerId !== 'u_victim',
            }
        )
        assert.equal(optedOutItems.length, 1)
        assert.equal(optedOutItems[0].id, 's2')
    })

    it('strips heavy detail arrays in summaryOnly mode and syncs replay_players index', () => {
        const {
            stripHeavyReplayDetails,
            syncReplayPlayersIndex,
        } = require('../pb_hooks/pages/utils/replayValidation.js')

        const stripped = stripHeavyReplayDetails({
            mapName: 'Old Sun Temple LE',
            messages: [{ text: 'glhf' }],
            players: [
                {
                    name: 'MLT',
                    toonHandle: '1-S2-1-20439053',
                    avgApm: 174,
                    buildOrder: [{ time: '00:12', name: 'SupplyDepot' }],
                    statsTimeline: [{ t: 60, workers: 20 }],
                    commandStats: { total: 500 },
                    units: { Marine: 10 },
                },
            ],
        })
        assert.equal(stripped.messages, undefined)
        assert.equal(stripped.players[0].avgApm, 174)
        assert.equal(stripped.players[0].toonHandle, '1-S2-1-20439053')
        assert.equal(stripped.players[0].buildOrder, undefined)
        assert.equal(stripped.players[0].statsTimeline, undefined)
        assert.equal(stripped.players[0].commandStats, undefined)
        assert.equal(stripped.players[0].units, undefined)

        const savedRows = []
        class MockRow {
            constructor(col) {
                this.col = col
                this.fields = {}
            }
            set(k, v) {
                this.fields[k] = v
            }
            get(k) {
                return this.fields[k]
            }
        }
        const mockApp = {
            findCollectionByNameOrId: (name) =>
                name === 'replay_players' ? { name } : null,
            findRecordsByFilter: () => [],
            save: (row) => savedRows.push(row),
            delete: () => {},
        }
        const mockRec = {
            get: (k) =>
                ({
                    id: 'rep_1',
                    user: 'u_1',
                    parsedData: JSON.stringify({
                        players: [
                            { name: 'MLT', toonHandle: '1-S2-1-20439053' },
                            { name: 'Hero', toonHandle: '1-S2-1-999' },
                        ],
                    }),
                })[k] ?? '',
        }
        syncReplayPlayersIndex(mockApp, mockRec, MockRow)
        assert.equal(savedRows.length, 2)
        assert.equal(savedRows[0].get('replay'), 'rep_1')
        assert.equal(savedRows[0].get('toonHandle'), '1-s2-1-20439053')
        assert.equal(savedRows[0].get('toonId'), '20439053')
    })

    it('extracts and merges heavy replay details for replay_details storage', () => {
        const {
            stripHeavyReplayDetails,
            extractHeavyReplayDetails,
            mergeHeavyReplayDetails,
        } = require('../pb_hooks/pages/utils/replayValidation.js')

        const full = {
            mapName: 'Fear and Faith LE',
            messages: [{ text: 'gg' }],
            players: [
                {
                    name: 'MLT',
                    avgApm: 172,
                    buildOrder: [{ time: '00:14', name: 'Barracks' }],
                    statsTimeline: [{ t: 60, workers: 22 }],
                },
            ],
        }
        const extracted = extractHeavyReplayDetails(full)
        const summary = stripHeavyReplayDetails(full)
        const restored = mergeHeavyReplayDetails(summary, extracted)

        assert.deepEqual(restored.messages, [{ text: 'gg' }])
        assert.deepEqual(restored.players[0].buildOrder, [
            { time: '00:14', name: 'Barracks' },
        ])
        assert.deepEqual(restored.players[0].statsTimeline, [
            { t: 60, workers: 22 },
        ])
        assert.equal(restored.players[0].avgApm, 172)
    })

    it('cleans up replay_players and replay_details child records before replay deletion', () => {
        const {
            cleanupReplayChildRecords,
        } = require('../pb_hooks/pages/utils/replayValidation.js')

        const deletedIds = []
        const mockApp = {
            findCollectionByNameOrId: (name) => ({ name }),
            findRecordsByFilter: (colName, filter, sort, limit, offset, params) => {
                assert.equal(filter, 'replay = {:replay}')
                assert.equal(params.replay, 'rep_del_1')
                if (colName === 'replay_players') {
                    return [{ id: 'rp_1' }, { id: 'rp_2' }]
                }
                if (colName === 'replay_details') {
                    return [{ id: 'rd_1' }]
                }
                return []
            },
            delete: (row) => {
                deletedIds.push(row.id)
            },
        }

        cleanupReplayChildRecords(mockApp, { id: 'rep_del_1' })
        assert.deepEqual(deletedIds, ['rp_1', 'rp_2', 'rd_1'])
    })
})

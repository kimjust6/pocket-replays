const POCKET_ZENDESKUSER_DISCORDUSER = 'zendeskuser_discorduser'
const POCKET_SLA_BREACHING_SOON = 'nearing_sla_breach_notified'
const DISCORD_API_ENDPOINT = 'https://zen.jkim.win/api/discord/send-dm/'
const ZENDESK_API_ENDPOINT = 'https://yaksa.zendesk.com/agent/tickets/'
const POCKET_COLLECTION_ZENDESK_TICKETS = 'zendesk_tickets'

const POCKET_COLLECTION_ADMIN_SETTINGS = 'admin_settings'
const POCKET_COLLECTION_ZENDESK_ORGANIZATIONS = 'zendesk_organizations'

const ZENDESK_CLOSED_STATUS = 'CLOSED'
const ZENDESK_STATUS_CHANGED_TYPE = 'zen:event-type:ticket.status_changed'
const ZENDESK_TICKET_CREATED = 'zen:event-type:ticket.created'

const ZENDESK_ASSIGNEE_ID_JUSTIN = '35387898477463'
const DISCORD_ID_JUSTIN = '90909125164163072'

const POCKET_ADMIN_IGNORE_DUPLICATE_ZENDESK_CALLBACK_IN_SECONDS =
    'IGNORE_DUPLICATE_ZENDESK_CALLBACK_IN_SECONDS'
const POCKET_ADMIN_DISCORD_BOT_TOKEN = 'SECRET_DISCORD_BOT_TOKEN'
const POCKET_ADMIN_ZENDESK_WEBHOOK_SECRET = 'SECRET_ZENDESK_WEBHOOK_SECRET'
const POCKET_ADMIN_COLLECTION_CRON_SECRET = 'SECRET_COLLECTION_CRON_SECRET'
const POCKET_ADMIN_COLLECTION_ADDRESS = 'COLLECTION_SCHEDULE_ADDRESS'
const POCKET_ADMIN_GA_API_SECRET = 'SECRET_GA_API_SECRET'
const POCKET_ADMIN_TURNSTILE_SITE_KEY = 'TURNSTILE_SITE_KEY'
const POCKET_ADMIN_TURNSTILE_SECRET_KEY = 'SECRET_TURNSTILE_SECRET_KEY'

const GA_MEASUREMENT_ID = 'G-6P8M4DJNQL'
const SITE_NAME = 'SC2 Replay Vault'
const SITE_DESCRIPTION = 'StarCraft II replay parsing and match analytics.'
const DEFAULT_BASE_URL = 'https://sc2.jkim.win'
const AUTHOR_NAME = 'Justin Kim'
const AUTHOR_URL = 'https://www.jkim.win'
const TWITTER_HANDLE = '@MatchaLatteTea'

const SITE_NAVIGATION = [
    { title: 'Leaderboard', url: '/leaderboard' },
    { title: 'FAQ', url: '/faq' },
    { title: 'Privacy', url: '/privacy' },
]

const SITE_SOCIALS = [
    { name: 'GitHub', url: 'https://www.github.com/kimjust6' },
]

const COLLECTION_CONFIG_URL =
    'https://www.toronto.ca/app_content/swm_collection_calendar_config/'
const COLLECTION_CALENDAR_URL =
    'https://www.toronto.ca/ext/swms/collection_calendar.csv'
const COLLECTION_ENDPOINT_HEADERS = {
    Accept: '*/*',
    'Accept-Language': 'en-US,en;q=0.7',
    Origin: 'https://www.toronto.ca',
    Referer: 'https://www.toronto.ca/',
    'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36',
}

const COLLECTION_TYPE_METADATA = {
    GreenBin: {
        title: 'Green Bin',
        url: 'https://www.toronto.ca/services-payments/recycling-organics-garbage/houses/what-goes-in-my-green-bin/',
    },
    Garbage: {
        title: 'Garbage',
        url: 'https://www.toronto.ca/services-payments/recycling-organics-garbage/houses/what-goes-in-my-garbage-bin/',
    },
    Recycling: {
        title: 'Recycling',
        url: 'https://www.toronto.ca/services-payments/recycling-organics-garbage/houses/what-goes-in-my-blue-bin/',
    },
    YardWaste: {
        title: 'Yard Waste',
        url: 'https://www.toronto.ca/services-payments/recycling-organics-garbage/houses/yard-waste/',
    },
    ChristmasTree: {
        title: 'Christmas Tree',
        url: 'https://www.toronto.ca/services-payments/recycling-organics-garbage/houses/yard-waste/',
    },
}

const COLLECTION_DAY_NAMES = {
    M: 'Monday',
    T: 'Tuesday',
    W: 'Wednesday',
    R: 'Thursday',
    F: 'Friday',
    S: 'Saturday',
    0: 'No pick-up',
}

const WEEKDAY_INDEX = {
    Sunday: 0,
    Monday: 1,
    Tuesday: 2,
    Wednesday: 3,
    Thursday: 4,
    Friday: 5,
    Saturday: 6,
}

const COLLECTION_ENDPOINT_BASE_URL =
    'https://map.toronto.ca/cotgeocoder/rest/geocoder/findAddressCandidates'
const COLLECTION_SUGGEST_URL =
    'https://map.toronto.ca/cotgeocoder/rest/geocoder/suggest'

const STATIC_PAGES = {
    faq: {
        path: '/faq',
        name: 'faq',
        heading: 'Frequently Asked Questions',
        sections: [
            {
                title: 'What is this site?',
                body: 'SC2 Replay Vault is a browser-based StarCraft II replay analyzer for inspecting player APM, matchups, game events, and chat logs.',
            },
            {
                title: 'Are my replay files uploaded to a server?',
                body: 'Guest replay parsing runs locally in your browser without uploading files. If you create an account and sign in, your uploaded .SC2Replay files and parsed match summaries are saved privately to your account library.',
            },
            {
                title: 'What replay formats are supported?',
                body: 'Standard StarCraft II .SC2Replay files (Wings of Liberty, Heart of the Swarm, and Legacy of the Void).',
            },
        ],
    },
    privacy: {
        path: '/privacy',
        name: 'privacy',
        heading: 'Privacy Policy',
        sections: [
            {
                title: 'Replay Processing & Cloud Storage',
                body: 'Selected .SC2Replay files are uploaded to our server for validation and parsing. For guest sessions, parsed match data is returned directly to your browser without saving the replay to the database. When you sign in to an account, uploaded .SC2Replay files, parsed match summaries, detailed timeline/event records, and player index data (including Battle.net toonHandle identifiers and in-game names) are saved to your PocketBase account library until you delete them.',
            },
            {
                title: 'Accounts, Public Profiles & Leaderboard',
                body: 'Account registration collects your email address, password (hashed by PocketBase), optional display name, and Battle.net account alias preferences. The public Upload Leaderboard and Player Wrapped Profile pages display aggregated match statistics and safe display names (resolved from your display name or confirmed Battle.net alias) without exposing your email address. Individual replays remain private unless shared publicly.',
            },
            {
                title: 'Cookies, Local Storage & Session Storage',
                body: 'A functional theme cookie and localStorage entry ("dark" or "nord") preserve your selected color theme. When signed in, PocketBase stores your authentication session in browser storage. Additional localStorage entries save your analytics dashboard layout and Battle.net alias preferences, while sessionStorage holds temporary filter/navigation state and asset-reload guards.',
            },
            {
                title: 'Analytics & Telemetry',
                body: 'This site uses Google Analytics 4 (client-side gtag.js and server-side Measurement Protocol) with IP anonymization enabled (anonymize_ip: true) and Google Signals and ad personalization disabled. Search terms are sanitized to remove HTML tags, email addresses, credentials, and URL tokens before being logged or sent to analytics.',
            },
            {
                title: 'Security, Bot Protection & Feedback',
                body: 'Sign-in, registration, password reset, and feedback endpoints use Cloudflare Turnstile verification (when configured) and in-memory IP rate limiting to prevent automated abuse. Suggestions and bug reports submitted via the feedback form are stored on our server with your submitted text and sanitized page metadata.',
            },
        ],
    },
    terms: {
        path: '/terms',
        name: 'terms',
        heading: 'Terms of Service',
        sections: [
            {
                title: 'Content & Accuracy',
                body: 'Replay parsing and analytics metrics are provided as-is without warranty.',
            },
            {
                title: 'Acceptable Use',
                body: 'You may use the analyzer for personal and team replay review. Automated scraping that degrades site availability is not permitted.',
            },
        ],
    },
}

module.exports = {
    POCKET_ZENDESKUSER_DISCORDUSER,
    POCKET_SLA_BREACHING_SOON,
    DISCORD_API_ENDPOINT,
    ZENDESK_API_ENDPOINT,
    POCKET_COLLECTION_ZENDESK_TICKETS,
    POCKET_COLLECTION_ADMIN_SETTINGS,
    POCKET_COLLECTION_ZENDESK_ORGANIZATIONS,
    ZENDESK_CLOSED_STATUS,
    ZENDESK_STATUS_CHANGED_TYPE,
    ZENDESK_TICKET_CREATED,
    ZENDESK_ASSIGNEE_ID_JUSTIN,
    DISCORD_ID_JUSTIN,
    POCKET_ADMIN_IGNORE_DUPLICATE_ZENDESK_CALLBACK_IN_SECONDS,
    POCKET_ADMIN_DISCORD_BOT_TOKEN,
    POCKET_ADMIN_ZENDESK_WEBHOOK_SECRET,
    POCKET_ADMIN_COLLECTION_CRON_SECRET,
    POCKET_ADMIN_COLLECTION_ADDRESS,
    POCKET_ADMIN_GA_API_SECRET,
    POCKET_ADMIN_TURNSTILE_SITE_KEY,
    POCKET_ADMIN_TURNSTILE_SECRET_KEY,
    COLLECTION_CONFIG_URL,
    COLLECTION_CALENDAR_URL,
    COLLECTION_ENDPOINT_HEADERS,
    COLLECTION_TYPE_METADATA,
    COLLECTION_DAY_NAMES,
    WEEKDAY_INDEX,
    COLLECTION_ENDPOINT_BASE_URL,
    COLLECTION_SUGGEST_URL,
    GA_MEASUREMENT_ID,
    SITE_NAME,
    SITE_DESCRIPTION,
    DEFAULT_BASE_URL,
    AUTHOR_NAME,
    AUTHOR_URL,
    TWITTER_HANDLE,
    SITE_NAVIGATION,
    SITE_SOCIALS,
    STATIC_PAGES,
}

/** @type {import('tailwindcss').Config} */
export default {
    content: [
        './pb_hooks/pages/**/*.{ejs,md}',
        './pb_public/svg/icons.json',
        './src/**/*.{vue,js}',
    ],
    darkMode: 'class',
    theme: {
        extend: {},
    },
    daisyui: {
        themes: [
            {
                // "Pastel Mist" — soft airy pastel light theme
                nord: {
                    primary: '#527AA8', // soft denim-periwinkle blue
                    'primary-content': '#ffffff',
                    secondary: '#8CB6E0', // pastel baby blue — hover/interactive highlight
                    'secondary-content': '#14263C',
                    accent: '#E58CA3', // pastel blush rose — warm focal point
                    'accent-content': '#2B1219',
                    neutral: '#4A5D75',
                    'neutral-content': '#F8FAFC',
                    'base-100': '#F3F6FB', // airy cloud pastel — page bg
                    'base-200': '#E8EEF8', // soft periwinkle mist
                    'base-300': '#D9E4F5', // pastel powder blue — cards, navbar, footer
                    'base-content': '#243447', // soft slate navy
                    info: '#7EB5DF',
                    'info-content': '#10253A',
                    success: '#6EC29B',
                    'success-content': '#0E291C',
                    warning: '#E6BE70', // pastel butter amber
                    'warning-content': '#2B1E05',
                    error: '#E28585',
                    'error-content': '#2E0F0F',
                },
            },
            {
                // "Pastel Twilight" — soft pastel-on-slate dark theme
                dark: {
                    'color-scheme': 'dark',
                    primary: '#93B8E8', // pastel periwinkle blue — buttons, links
                    'primary-content': '#0F1829',
                    secondary: '#B4D2F5', // soft powder blue — lighter than primary, clear hover target
                    'secondary-content': '#0F1829',
                    accent: '#F2B8C6', // pastel blush pink — warm focal point against cool bg
                    'accent-content': '#291219',
                    neutral: '#272D40',
                    'neutral-content': '#CBD5E8',
                    'base-100': '#191D2B', // soft twilight slate — main bg
                    'base-200': '#141824', // deeper twilight slate
                    'base-300': '#10131D', // dark slate — cards, navbar
                    'base-content': '#D3DCF0', // soft pastel periwinkle-white text
                    info: '#8EC5EC',
                    'info-content': '#0D1E2E',
                    success: '#8CD4B0',
                    'success-content': '#0D261A',
                    warning: '#F2CE85',
                    'warning-content': '#291E08',
                    error: '#EE99A0',
                    'error-content': '#2B1014',
                },
            },
        ],
        darkTheme: 'dark',
        base: true,
        styled: true,
        utils: true,
    },
    plugins: [require('@tailwindcss/typography'), require('daisyui')],
}

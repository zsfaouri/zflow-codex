/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        'bg-0': '#0A0A0C',
        'bg-1': '#111114',
        'bg-2': '#18181B',
        'bg-3': '#1F1F23',
        'bg-4': '#27272A',
        'border-default': '#27272A',
        'border-subtle': '#1F1F23',
        'border-focus': '#3B82F6',
        'text-primary': '#FAFAFA',
        'text-secondary': '#A1A1AA',
        'text-tertiary': '#71717A',
        'text-muted': '#52525B',
        accent: { DEFAULT: '#3B82F6', secondary: '#8B5CF6' },
        success: '#22C55E',
        warning: '#F59E0B',
        error: '#EF4444',
        info: '#06B6D4',
        agent: {
          chatgpt: '#10A37F',
          'claude-code': '#D97706',
          'claude-design': '#8B5CF6',
          codex: '#06B6D4',
          gemini: '#4285F4',
          opencode: '#EC4899',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      fontSize: {
        xs: ['11px', { lineHeight: '1.45' }],
        sm: ['12px', { lineHeight: '1.5' }],
        base: ['13px', { lineHeight: '1.5' }],
        md: ['14px', { lineHeight: '1.45' }],
        lg: ['16px', { lineHeight: '1.4' }],
        xl: ['20px', { lineHeight: '1.3' }],
        '2xl': ['24px', { lineHeight: '1.2' }],
      },
      borderRadius: {
        sm: '4px',
        md: '6px',
        lg: '8px',
        xl: '12px',
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(59,130,246,0.5)',
      },
      animation: {
        'pulse-slow': 'pulse 2s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}

import { computed, ref, watchEffect } from 'vue'

export type ThemePreference = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

const THEME_KEY = 't-architecture.theme'

function readPreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved
  } catch {}
  return 'system'
}

const media =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null

const systemDark = ref(Boolean(media?.matches))

if (media) {
  const onChange = (e: MediaQueryListEvent) => {
    systemDark.value = e.matches
  }
  if (typeof media.addEventListener === 'function') media.addEventListener('change', onChange)
  else if (typeof media.addListener === 'function') media.addListener(onChange)
}

export const themePref = ref<ThemePreference>(readPreference())

export const resolvedTheme = computed<ResolvedTheme>(() =>
  themePref.value === 'system' ? (systemDark.value ? 'dark' : 'light') : themePref.value,
)

export function setTheme(mode: ThemePreference) {
  themePref.value = mode
  try {
    localStorage.setItem(THEME_KEY, mode)
  } catch {}
}

function applyTheme(theme: ResolvedTheme) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.theme = theme
  root.style.colorScheme = theme
}

applyTheme(resolvedTheme.value)
watchEffect(() => applyTheme(resolvedTheme.value))

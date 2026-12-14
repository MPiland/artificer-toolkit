const marketingNavigation = [
  { label: 'Features', href: '#features' },
  { label: 'Sign in', href: '/sign-in' }
] as const

export function getMarketingNavigation() {
  return marketingNavigation
}

// Read once at module load, outside any component, so every render of the footer agrees.
export const copyrightYear = new Date().getFullYear()

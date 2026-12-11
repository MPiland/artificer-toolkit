const marketingNavigation = [
  { label: 'Features', href: '#features' },
  { label: 'Sign in', href: '/sign-in' }
] as const

export function getMarketingNavigation() {
  return marketingNavigation
}

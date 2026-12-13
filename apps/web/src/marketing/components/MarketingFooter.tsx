import { footerLink, marketingFooter } from '../marketing.css'
import { MarketingRouteLink } from './MarketingLinks'

const currentYear = new Date().getFullYear()

export function MarketingFooter() {
  return (
    <footer className={marketingFooter} data-testid='marketing-footer'>
      <MarketingRouteLink className={footerLink} to='/sign-in'>
        Sign in
      </MarketingRouteLink>
      <p>Copyright {currentYear} Artificer Toolkit. All rights reserved.</p>
    </footer>
  )
}

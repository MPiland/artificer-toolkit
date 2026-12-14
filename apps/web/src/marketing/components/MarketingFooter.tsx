import { copyrightYear } from '../data/marketingContent'
import { footerLink, marketingFooter } from '../marketing.css'
import { MarketingRouteLink } from './MarketingLinks'

export function MarketingFooter() {
  return (
    <footer className={marketingFooter} data-testid='marketing-footer'>
      <MarketingRouteLink className={footerLink} to='/sign-in'>
        Sign in
      </MarketingRouteLink>
      <p>Copyright {copyrightYear} Artificer Toolkit. All rights reserved.</p>
    </footer>
  )
}

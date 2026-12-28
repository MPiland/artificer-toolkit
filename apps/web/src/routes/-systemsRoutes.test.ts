import { describe, it } from 'vitest'
import { expectRouteTreeToDeclare } from './-routeTreeSource.testUtils'

describe('systems routes', () => {
  it('declares the systems list route', () => {
    expectRouteTreeToDeclare(['/_authed/systems/'])
  })
})

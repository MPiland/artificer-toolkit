# Critique: shared LoadingState primitive (PLATFORM-29.T1)

Method: dual-assessment. A: isolated design-review subagent against DESIGN.md (source review; no browser, since the app needs Convex). B: `impeccable detect --json` on the primitive and five migrated surfaces: `[]` (clean, exit 0).

Targets: `apps/web/src/ui/primitives/LoadingState/*`, CharacterSheetFeaturePanel, CampaignChatDrawer, SocialDiscoveryView, NotificationsPage, CampaignSettings.

Verdict: competent utility primitive, no product voice, which matches DESIGN.md Motion (brief, stateful, no decorative choreography). Heuristics: status 3, real-world 3, consistency 3, recognition 3, flexibility 2, minimalism 3, accessibility 2 (before fixes); control, error prevention, error recovery, help n/a.

Findings and disposition

- P1 live region with aria-label only may not announce when mounted populated: FIXED, hidden label text added (VisuallyHidden), aria-label kept.
- P1 reduced-motion CSS override unproven and layered: FIXED, replaced by `useReducedMotion()` driving Skeleton `animate`; tested. Spinner keeps spinning (progress feedback).
- P2 NotificationsPage centered 16rem box floated the rows: FIXED, rows render top-aligned in the page container.
- P2 drawer/settings/sheet panel use the 160px indicator for list/form-shaped content: kept (unknown or form shape; min-height prevents a sliver). Candidate for per-surface `rows` if UAT dislikes the shift.
- P2 SocialDiscoveryView double announcement (existing sr-only aria-live span plus status): left, existing behavior with its own tests.
- P3 fixed 3 x 56px rows: accepted; no second consumer needs props (no speculative props).

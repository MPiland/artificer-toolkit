# Forms platform

`apps/web/src/forms` is the canonical frontend presentation adapter for backend-resolved Authoring Schemas. `NodeMap` is the shared DSL implementation; the web consumes its resolved transport contract and connects it to TanStack Form and the Authoring Workspace.

## Owns and does not own

- `app-form` defines the shared `useAppForm`/`withForm` hooks and field components.
- `authoring-schema` selects absolute nested scopes from the backend-resolved contract and identifies simple leaf field groups.
- `node-map` contains story/test resolution and form-friendly path/clearing utilities; production navigation and progress must not evaluate maps from this folder.
- `rendering/FormRenderer.tsx` orchestrates the active scope, renderer contexts, navigation target, and validation state.
- A domain may supply alternate canvas content, but `FormRenderer` must remain mounted as the sole owner of resolution, navigation, progress, and finalization state. `layout/AuthoringLayout.tsx` is the one place that chooses the canvas over the form: the canvas draws an existing or new record at tablet and desktop widths, and the form stays on phones, in Guided mode and until a System is chosen.
- `rendering/ResolvedInputControl.tsx` and the focused object/array/overview/leaf modules bind resolved nodes to real TanStack fields. Simple inline leaf objects use `withFieldGroup`; all modules share the one root form.
- `rendering/collectionPresentation.ts` translates resolved collection semantics into web-local labels, summaries, and icons; `collectionStyleMap.ts` maps semantic row-layout intent to vanilla-extract classes. Neither may branch on child-map IDs.
- `rendering/authoringNodeDefaultRegistry.ts` owns the map-ID to explicit default-factory routing. It is separate from rendering because default values are domain data, not presentation.
- `layout` owns Authoring Workspace navigation, steps, sections, responsive rails, the staged leaf drawer, action bar, progress, and reset behavior.
- `canvas` draws the same resolved schema and form state as a left-to-right tree. A group's `authoring.part` metadata alone decides whether it is a node or a field; controls, defaults, add/remove rules and progress come from `rendering` and `validation`. The canvas has no validators for fields that are not on screen, so its Save asks `findMissingRequiredFields` before submitting.
- Domain containers own API loading/saving and adapters/default values. This platform does not own API procedures, DB data, or character Builder business rules.

## Key flow

Domain form creates the top-level TanStack form → API Authoring Schema DTO supplies a root model plus absolute nested scopes → `FormRenderer` selects the active scope and delegates focused rendering modules → visibility/required/clear paths update form state → `AuthoringLayout` presents navigation, validation, previews, and actions from the same resolved scopes.

Character Builder is intentionally distinct from this Authoring Schema platform, even when it reuses `useAppForm`, field primitives, or layout patterns.

## Invariants

- Only top-level domain forms and isolated harnesses call `useAppForm`.
- Keep array/object groups connected to TanStack Form; do not introduce local Zustand drafts or nested local forms.
- Guided presentations write to the same root form values and must bridge unsupported data to the resolved Advanced renderer without reshaping it.
- Render resolved nodes directly; do not add duplicate resolved-field wrappers, generic group shells, domain-local modal/resolver stacks, or production static-map evaluation.
- Treat Authoring Schema `authoring` metadata as content intent only. It may declare system-owned fields, labels, joins, add/remove capability, row expansion/layout, action presentation, and row-summary semantics. CSS classes, icons, responsive geometry, and concrete overlay behavior remain web-owned.
- `ui/primitives` and `ui/overlays` remain the homes for primitive controls and overlay infrastructure.

## Canvas rows

Every row on every canvas box is drawn by `canvas/AuthoringCanvasRow.tsx`: label, help icon, summary, trash, then one control at the right. Only fields the author types or chooses in look like inputs.

- Up/down caret: the row opens fields in place, on the same box. Opening an empty optional group and closing it untouched leaves no object behind.
- Round branch button on the right border (`canvas/AuthoringCanvasBranchToggle.tsx`, the one home of its icon): the row leads to boxes to its right and shows or hides them. A row that leads to an always-open list box has no button.
- Orange + on the right border: the row adds a box to the right. A filled row that takes more entries carries both, the + just inside the branch button.
- Plain + row: a list that shows its entries as rows on a box ends with one more row that adds an entry to it. `rendering/AddRowButton.tsx` is the one home of that row, on the canvas, in the phone sheet and in the form's lists: full width, no border, fill or radius, the + centered, named "Add <item>". Where other rows follow it on the box, it shows the item's name beside the + ("+ Effect"), since a bare + mid-box would not say which list it adds to; as the last thing on the box it stays bare. An empty list keeps its labelled row with the orange + instead, since nothing else names it.
- A list that declares `collection.join` shows that word between its rows as a rule ("or" between restrictions, "and" between a restriction's subjects and a subject's conditions). Each level of a restriction is a box of its own; no box holds another.
- A list on a subject's root whose entries have more than one field is marked `authoring.ownNode` in its node map: the root shows one row with its count, which leads to a list box holding a row for each entry. A row reads by its map's `summaryPattern`; a list that sets `collection.nameFrom` names each row by the option chosen in that field, and the summary says the rest. Every name, summary and title is drawn by `AuthoringCanvasText`: one line, an ellipsis where it is cut, and the whole text on hover, touch and keyboard focus. `tests/AuthoringCanvasRootLists.test.ts` sweeps every subject's root, so a new list cannot miss the mark.
- The resolver marks a list or group `authoring.apart` when it declares no part and its entries have fields of their own, or it holds such a list (`isDrawnApart` in `packages/shared`): the canvas draws it as a box of its own instead of fields on the holding box. Picked values and narrow tables are not apart.
- An object group marked `authoring.inPlace` in its node map (Targeting) keeps its fields on the holding box behind one row; only the lists inside it get rows and boxes of their own.
- Help text comes from node-map `description` on fields, groups and sections; the canvas writes none.
- Summaries read back chosen values through one function (`canvas/summarizeAuthoringValue.ts`): switches are never read back, and an input marked `authoring.quiet` in its node map (a feature's Attributes) stays out of its entry's row summary.

## Canvas follow-ups

- Collapse a branch at any node: a toggle on the node hides everything to its right and leaves that node visible.
- Limit the selects on `reusable_definitions` to the records their owner can use (its own slice from the phase branch, after the canvas lands).
  - Today: all four selects list every published definition, internal graphs included, because the table exposes only `id` and `label` ([nodeRuntimeSources.ts](../../../../packages/schema/src/api/nodeRuntimeSources.ts)) and neither reader checks the family ([systemSourceRows.ts](../../../../packages/authoring/src/nodeRuntime/systemSourceRows.ts), `readCurrentSourceDefinitionChoices` in [definitionStore.ts](../../../apis/convex/content/definitionStore.ts)). A Feature silently ignores any `ruleDefinitionIds` entry ([feature.ts](../../../../packages/shared/src/domains/features/maps/feature.ts)) that is not an encounter lifecycle record: see [encounterLegendaryActionDiscovery.ts](../../../../packages/rules-runtime/src/encounterLegendaryActionDiscovery.ts), [encounterLegendaryResistanceDiscovery.ts](../../../../packages/rules-runtime/src/encounterLegendaryResistanceDiscovery.ts) and [encounterRechargeLifecycle.ts](../../../../packages/rules-runtime/src/encounterRechargeLifecycle.ts).
  - Direction: each System's registry says what a definition family is for, the option row carries that purpose, and the select filters on the purpose, so no System's family key appears in a shared map.
  - A chosen value that is no longer offered must keep its name, as INLINE_GROUPS already does with `keepsUnlistedValue` (`resolveUnlistedOptions` in [nodeRuntimeService.ts](../../../../packages/authoring/src/nodeRuntime/nodeRuntimeService.ts)); a DATA source cannot do this yet.
  - Not traced yet: the families the other three selects can use, `eligibilityDefinitionId` ([invocation.ts](../../../../packages/shared/src/domains/effects/maps/invocation.ts)), `actionDefinitionIds` ([pathLifecycle.ts](../../../../packages/shared/src/domains/effects/maps/pathLifecycle.ts)) and `ruleDefinitionId` ([modifierDomain.ts](../../../../packages/shared/src/domains/grants/maps/modifierDomain.ts)).

## Focused validation

Use `yarn workspace @artificer-toolkit/web test:forms` and `test:authoring`, then `yarn turbo:typecheck:web` for shared type changes. Layout changes are proved by the authoring route `*.backend.stories.tsx`, which run against the seeded deployment in CI's `storybook-backend-browser` proof (`gh workflow run browser-journeys.yml --ref ci/<slice> -f proof=storybook-backend-browser`); use `yarn dev` and the authenticated app for final route-backed inspection when persistence or permissions are involved.

## Canonical references

- [Authoring Schema](../../../../docs/architecture/authoring-schema.md)
- [Character Builder and Sheet](../../../../docs/architecture/character.md)
- [Transport](../../../../docs/architecture/transport.md)
- [Product intent](../../../../PRODUCT.md) and [design system](../../../../DESIGN.md)

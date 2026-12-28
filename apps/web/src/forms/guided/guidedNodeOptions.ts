import { expandNodeRuntimeResponse } from '@artificer-toolkit/schema/api/nodeRuntimeTransport'

/** The options the node runtime resolved for one top-level field, as a query `select`. */
export function selectNodeOptions(field: string) {
  return (response: Parameters<typeof expandNodeRuntimeResponse>[0]) =>
    expandNodeRuntimeResponse(response)
      .steps.flatMap((step) => step.sections)
      .flatMap((section) => section.nodes)
      .flatMap((node) =>
        node.kind === 'INPUT' &&
        'options' in node &&
        node.path.length === 1 &&
        node.path[0] === field
          ? node.options
          : []
      )
}

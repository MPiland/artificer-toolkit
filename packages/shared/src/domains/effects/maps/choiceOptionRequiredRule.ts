import { type PathChoiceOptionAuthored } from '#authored'
import { buildNodeMap, SYSTEM_FIELD_AUTHORING } from '#utils'

const choiceOptionRequiredRule =
  buildNodeMap<NonNullable<PathChoiceOptionAuthored['requiresOptionalRule']>>()

/** The optional combat rule a pick option is offered under (MOVE-2.T2a). Only the System sets it. */
export const CHOICE_OPTION_REQUIRED_RULE_NODE_MAP = choiceOptionRequiredRule.define(
  'choiceOptionRequiredRule',
  ({ map, nodes }) => {
    map.set(
      'definitionId',
      nodes.text(['definitionId'], 'Optional Rule', { ...SYSTEM_FIELD_AUTHORING, requiredIf: true })
    )
  }
)

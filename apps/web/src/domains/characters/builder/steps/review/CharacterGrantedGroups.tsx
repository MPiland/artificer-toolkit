import type { CharacterBuilderGrantedGroupDto } from '@artificer-toolkit/schema/api/characterBuilder'
import { CharacterStepLink, type CharacterBuilderTarget } from '../../choices/CharacterStepLink'
import * as sharedStyles from '../../shared/builderShared.css'
import * as styles from './characterReview.css'

/** What the Character has, each thing beside everything that gives it. */
export function CharacterGrantedGroups({
  groups,
  onOpen
}: {
  groups: CharacterBuilderGrantedGroupDto[]
  onOpen: (target: CharacterBuilderTarget) => void
}) {
  if (!groups.length) return null

  return (
    <section className={styles.grantedGroups} aria-labelledby='character-review-granted'>
      <h3 id='character-review-granted' className={styles.reviewReadinessTitle}>
        What you have
      </h3>
      {groups.map((group) => (
        <details key={group.id} className={sharedStyles.disclosure}>
          <summary className={sharedStyles.disclosureSummary}>
            <span>{group.label}</span>{' '}
            <span className={styles.grantedCount}>
              {group.sections.reduce((count, section) => count + section.items.length, 0)}
            </span>
          </summary>
          <div className={styles.grantedSections}>
            {group.sections.map((section) => (
              <section key={section.label ?? group.id} className={styles.grantedSection}>
                {section.label ? (
                  <h4 className={styles.grantedSectionTitle}>{section.label}</h4>
                ) : null}
                <dl className={styles.grantedItems}>
                  {section.items.map((item) => (
                    <div key={item.label} className={styles.grantedItem}>
                      <dt>{item.label}</dt>
                      <dd>
                        {item.sources.map((source) => (
                          <CharacterStepLink
                            key={source.label}
                            target={{ id: source.id, sectionId: source.sectionId }}
                            onOpen={onOpen}
                          >
                            {source.label}
                          </CharacterStepLink>
                        ))}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </details>
      ))}
    </section>
  )
}

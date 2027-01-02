import { useAuthoringPanels } from '#app/forms/layout/AuthoringLayoutContext'
import { useCallback, useMemo } from 'react'
import { useAuthoringNavigation, useAuthoringSession } from '../AuthoringFormContext'
import { Rail } from '#ui'
import { Header } from './Header/Header'
import { Item } from './Item/Item'
import { Content } from './Content/Content'
import { Footer } from './Footer/Footer'
import { Drawer } from '@mantine/core'
import * as styles from './Steps.css'
import { toAuthoringRailItems } from './Steps.utils'
import { useLocation } from '@tanstack/react-router'

export function Steps() {
  const { isWideDesktop, stepsNavigationOpen, toggleStepsNavigation } = useAuthoringPanels()
  const currentHref = useLocation({ select: (location) => location.href })

  const { mode } = useAuthoringSession()
  const {
    activeStep,
    activeStepId: stepId,
    goToStep,
    stepStatuses,
    visibleSteps,
    visitedStepIds
  } = useAuthoringNavigation()
  const activeSections = useMemo(
    () =>
      activeStep?.sections.filter((section) => section.nodes.some((node) => node.visible)) ?? [],
    [activeStep]
  )

  const handleStepSelect = useCallback(
    (stepId: string) => {
      goToStep(stepId)
      if (!isWideDesktop) {
        toggleStepsNavigation()
      }
    },
    [goToStep, isWideDesktop, toggleStepsNavigation]
  )

  const railItems = useMemo(
    () =>
      toAuthoringRailItems({
        activeSections,
        activeStepId: stepId,
        mode,
        currentHref,
        onStepSelect: handleStepSelect,
        steps: visibleSteps,
        stepStatuses,
        visitedStepIds
      }),
    [
      activeSections,
      handleStepSelect,
      currentHref,
      mode,
      stepId,
      stepStatuses,
      visibleSteps,
      visitedStepIds
    ]
  )

  const stepItems = railItems.map((item) => <Item key={item.id} item={item} />)

  return !isWideDesktop ? (
    <Drawer
      classNames={{
        body: styles.drawerBody,
        content: styles.drawerContent,
        header: styles.drawerAccessibleHeader
      }}
      onClose={toggleStepsNavigation}
      opened={stepsNavigationOpen}
      position='left'
      size='min(18rem, 86vw)'
      title='Authoring steps'
      withCloseButton={false}
    >
      <Rail
        aria-hidden={!stepsNavigationOpen}
        aria-label={'Authoring steps navigation'}
        className={styles.shell}
        id='authoring-steps-navigation'
      >
        <Header />
        <Content>{stepItems}</Content>
        <Footer />
      </Rail>
    </Drawer>
  ) : (
    <Rail
      aria-label='Authoring steps navigation'
      className={styles.shell}
      id='authoring-steps-navigation'
    >
      <Header />
      <Content>{stepItems}</Content>
      <Footer />
    </Rail>
  )
}

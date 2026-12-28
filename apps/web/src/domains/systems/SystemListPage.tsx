import {
  Badge,
  Button,
  Card,
  Container,
  Group,
  SimpleGrid,
  Stack,
  Text,
  Title
} from '@mantine/core'
import { useSuspenseQuery } from '@tanstack/react-query'
import { useState, useTransition } from 'react'
import { getSystemListPage } from '#app/data/systems/queries'
import { PageHeader } from '#app/shell'

export function SystemListPage() {
  const [cursorHistory, setCursorHistory] = useState<(string | null)[]>([null])
  const [isPending, startTransition] = useTransition()
  const cursor = cursorHistory[cursorHistory.length - 1]
  const { data } = useSuspenseQuery(getSystemListPage(cursor))

  const goToPreviousPage = () => {
    startTransition(() => {
      setCursorHistory((history) => history.slice(0, -1))
    })
  }

  const goToNextPage = () => {
    startTransition(() => {
      setCursorHistory((history) => [...history, data.continueCursor])
    })
  }

  return (
    <Container size='xl' py='xl'>
      <Stack gap='xl'>
        <PageHeader
          title='Game Systems'
          description='The game rules you can build characters, content and Campaigns with.'
        />
        {data.page.length === 0 ? (
          <Card withBorder>
            <Text c='dimmed'>No Game Systems are available.</Text>
          </Card>
        ) : (
          <SimpleGrid cols={{ base: 1, md: 2, xl: 3 }}>
            {data.page.map((system) => (
              <Card key={system.id} padding='lg' radius='md' withBorder>
                <Stack gap='md'>
                  <div>
                    <Group justify='space-between' wrap='nowrap'>
                      <Title order={2} size='h3'>
                        {system.label}
                      </Title>
                      <Badge variant='light'>{system.rulesetVersion}</Badge>
                    </Group>
                    <Text c='dimmed' mt='xs' size='sm'>
                      {system.description ?? system.rulesetCode}
                    </Text>
                  </div>
                </Stack>
              </Card>
            ))}
          </SimpleGrid>
        )}
        <Group justify='space-between'>
          <Button
            aria-label='Previous page'
            disabled={cursorHistory.length === 1 || isPending}
            variant='default'
            onClick={goToPreviousPage}
          >
            Previous page
          </Button>
          <Button
            aria-label='Next page'
            disabled={data.isDone || isPending}
            loading={isPending}
            onClick={goToNextPage}
          >
            Next page
          </Button>
        </Group>
      </Stack>
    </Container>
  )
}

export const PAGE_COPY = {
  title: 'System status',
  description:
    'The admin console is not ready yet. This page confirms it can reach the content API from the admin domain.',
} as const;

export const STATUS_COPY = {
  cardTitle: 'Content API',
  cardDescription: 'Liveness check on the API the admin console manages content through.',
  endpointLabel: 'Endpoint',
  lastCheckedLabel: 'Last checked',
  notCheckedYet: 'Not checked yet',
  state: {
    checking: 'Checking',
    ok: 'Operational',
    error: 'Unreachable',
  },
  errorHint:
    'The API did not respond. Check that cms-api is running and reachable through the proxy, then check again.',
  checkAgain: 'Check again',
  activity: {
    title: 'Activity',
    description: 'Counted once a day has ended, in UTC. Today is not included.',
    openAuditLog: 'Open audit log',
    rangeLabel: 'Time range',
    range: (days: number) => `${days} days`,
    loading: 'Loading activity',
    empty: 'No complete day has been recorded yet. Charts appear after the first full day.',
    error: 'The activity numbers could not be loaded. The rest of this page still works.',
    retry: 'Try again',
    dataFrom: (day: string) => `Numbers start on ${day}.`,
    charts: {
      visits: {
        title: 'Reviewer visits',
        value: (count: number) => (count === 1 ? '1 visit' : `${count} visits`),
        total: (count: number) => `${count} in total`,
      },
      reads: {
        title: 'Documents read by reviewers',
        value: (count: number) => (count === 1 ? '1 read' : `${count} reads`),
        total: (count: number) => `${count} in total`,
      },
      groups: {
        title: 'Activity by area',
        labels: {
          reviewer: 'Reviewers',
          media: 'File Library changes',
        },
      },
    },
  },
} as const;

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
  documents: {
    title: 'Document status',
    description: (time: string) => `Counted every 30 minutes, last at ${time}.`,
    loading: 'Loading document status',
    empty: 'There are no documents yet.',
    error: 'The document numbers could not be loaded. The rest of this page still works.',
    retry: 'Try again',
    unit: (count: number) => (count === 1 ? 'document' : 'documents'),
    states: { published: 'Published', modified: 'Modified', draft: 'Draft' },
    hints: {
      published: 'Live, with no later changes',
      modified: 'Live, with changes not published yet',
      draft: 'Not published',
    },
  },
  signIns: {
    title: 'Sign-in security',
    description: 'Includes today. Updated every minute.',
    openSignIns: 'Open sign-ins',
    rangeLabel: 'Time range',
    ranges: { '24h': '24 hours', '7d': '7 days', '30d': '30 days' },
    loading: 'Loading sign-ins',
    error: 'The sign-in numbers could not be loaded. The rest of this page still works.',
    retry: 'Try again',
    storedFrom: (time: string) =>
      `The audit log starts on ${time}, so earlier times show no sign-ins.`,
    quiet: 'No unusual sign-in activity in the last 24 hours.',
    alertTitle: 'Unusual sign-in activity in the last 24 hours',
    alerts: {
      many_unsuccessful:
        'Many failed or blocked sign-ins within one hour. Someone may be guessing passwords.',
      wrong_codes:
        'Several wrong two-factor codes within one hour. The password was right each time, so check whose account it is and change that password.',
    },
    chart: {
      title: 'Sign-in attempts',
      summary: (failed: number, checked: number, percent: number) =>
        `${percent}% failed (${failed} of ${checked} checked)`,
      none: 'No sign-ins in this time',
      value: (succeeded: number, failed: number, blocked: number) =>
        `${succeeded} successful, ${failed} failed, ${blocked} blocked`,
      hourNote: 'Hours are in your time zone.',
      dayNote: 'Days are in UTC.',
      series: { succeeded: 'Successful', failed: 'Failed', blocked: 'Blocked' },
      blockedHint:
        'Blocked: stopped by the rate limit or the human check before the password was checked.',
    },
    signals: {
      title: 'Warning signs',
      failedSources: 'Different sources of failed sign-ins',
      unknownEmails: 'Tries with an unknown email',
      wrongCodes: 'Right password, wrong two-factor code',
    },
  },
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

import { REVIEWER_NOTE_LIMITS, type ReviewerVisitorRole } from '@config/Reviewer.constants';

import { HUMAN_CHECK_COPY, RICHTEXT_COPY } from './Common';

const VISITOR_ROLE_LABELS: Readonly<Record<ReviewerVisitorRole, string>> = {
  recruiter: 'Recruiter',
  'talent-sourcer': 'Talent sourcer',
  'hiring-manager': 'Hiring manager',
  developer: 'Developer',
  client: 'Client or partner',
  visitor: 'Guest',
};

export const REVIEWER_COPY = {
  visitorRoles: VISITOR_ROLE_LABELS,
  entry: {
    open: 'Explore as a reviewer',
    title: 'Explore as a reviewer',
    description: 'Look around the console read-only. Tell us who you are first.',
    visitorRoleLabel: 'Your role',
    visitorRolePlaceholder: 'Choose your role',
    noteLabel: 'About your visit (optional)',
    noteHint: 'What you want to look at.',
    noteLoading: 'Loading the text editor...',
    richtext: RICHTEXT_COPY,
    humanCheck: HUMAN_CHECK_COPY,
    validation: {
      visitorRoleRequired: 'Choose your role.',
      noteTooLong: `Keep the note to ${REVIEWER_NOTE_LIMITS.TEXT_MAX_LENGTH} characters or fewer.`,
      noteMarkupTooLong: 'The note has too much formatting. Remove some of it.',
    },
    cancel: 'Cancel',
    submit: 'Start reviewing',
  },
  banner: {
    title: 'Reviewer mode',
    message:
      'You are looking around as a guest. Everything here is read-only and shows published content only.',
  },
  access: {
    errors: {
      humanCheckFailed: 'The human check did not pass. Try it again.',
      humanCheckUnavailable: 'The human check is not available right now. Try again in a moment.',
      capacityReached: 'All reviewer places are taken right now. Try again later.',
      capacityReachedIn: (minutes: number) =>
        `All reviewer places are taken right now. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
      ipLimited: 'This address already has a reviewer session. Try again later.',
      ipLimitedIn: (minutes: number) =>
        `This address already has a reviewer session. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
      disabled: 'Reviewer access is switched off.',
      featureOff: 'Reviewer access is not offered on this server.',
      invalidNote: 'Your role or note could not be accepted. Check them and try again.',
      network: 'Could not reach the server. Check your connection, then try again.',
      unexpected: 'Something went wrong. Try again.',
    },
  },
  title: 'Reviewer access',
  description: 'Let visitors look around read-only for 24 hours. See who asked for access and why.',
  loading: 'Loading reviewer sessions',
  loadFailed: 'Could not load the reviewer sessions.',
  forbidden: 'Your role cannot view reviewer sessions.',
  featureOff: {
    title: 'Reviewer access is turned off on this server',
    hint: 'The server setting REVIEWER_FEATURE_ENABLED controls it. Visitors cannot request reviewer sessions until it is set to true.',
  },
  switch: {
    label: 'Allow reviewer sessions',
    onHint: 'Visitors can request a read-only session on the public site.',
    offHint: 'The public site does not offer reviewer access.',
    loading: 'Checking the current setting',
    loadFailed: 'Could not read the current setting.',
    saveFailed: 'Could not change the setting. Try again.',
    enabled: 'Reviewer access is on.',
    disabled: 'Reviewer access is off. Active reviewer sessions have ended.',
  },
  confirmOff: {
    title: 'Switch off reviewer access?',
    description:
      'Every active reviewer session ends immediately and stays ended if you switch access on again.',
    cancel: 'Keep it on',
    submit: 'Switch off and end sessions',
  },
  tableLabel: 'Reviewer sessions',
  columns: {
    visitorRole: 'Visitor role',
    note: 'Visitor note',
    browser: 'Browser',
    started: 'Started',
    ended: 'Ended',
    seat: 'Seat',
  },
  seats: (inUse: number, max: number) => `${inUse} of ${max} seats in use`,
  seat: { held: 'Holds a seat', released: 'Seat free' },
  noVisitorRole: 'Not given',
  noNote: 'No note',
  noBrowser: 'Unknown',
  stillOpen: 'Still open',
  until: (date: string) => `until ${date}`,
  legacy: {
    purposes: 'Purposes',
    notes: 'Notes',
  },
  noteLabel: 'Note from the visitor',
  empty: 'No reviewer sessions yet',
  emptyHint: 'Sessions appear here when a visitor starts one from the public site.',
  pagination: {
    label: 'Reviewer session pages',
  },
} as const;

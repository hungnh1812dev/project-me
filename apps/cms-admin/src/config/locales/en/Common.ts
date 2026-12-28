import { OTP_CODE_LENGTH, OTP_TTL_MINUTES, PASSWORD_LENGTH } from '../../Auth.constants';

/** Text shared by several features: app shell, session, password rules, navigation labels. */
export const COMMON_COPY = {
  retry: 'Try again',
  loadingPage: 'Loading the page',
  textLoadFailed: 'This page could not be loaded. Check your connection, then try again.',
  toast: {
    region: 'Notifications',
    close: 'Dismiss notification',
  },
  leaveDialog: {
    title: 'Leave this page?',
    description: 'Your changes are not saved. If you leave now, they are lost.',
    stay: 'Stay on this page',
    leave: 'Leave without saving',
  },
  pagination: {
    range: (from: number, to: number, total: number) => `${from}\u2013${to} of ${total}`,
    rowsPerPage: 'Rows per page',
    page: 'Page',
    pageOf: (totalPages: number) => `of ${totalPages} ${totalPages === 1 ? 'page' : 'pages'}`,
    previous: 'Previous page',
    next: 'Next page',
  },
} as const;

export const APP_COPY = {
  name: 'Abyss CMS',
} as const;

export const SESSION_COPY = {
  restoring: 'Restoring your session',
  signedInAs: 'Signed in as',
  signOut: 'Sign out',
  endReview: 'End review',
  reviewerLabel: 'Reviewer',
  reviewerMenu: 'Reviewer menu',
  profileLink: 'Profile',
  changePasswordLink: 'Change password',
  securityLink: 'Security settings',
  accountMenu: (name: string) => `Account menu for ${name}`,
} as const;

/** Shared by the four human-checked pages (sign in, 2FA, setup, password reset). */
export const HUMAN_CHECK_COPY = {
  loading: 'Checking that you are not a robot...',
  failed: 'The check could not load. Reload the page and try again.',
  expired: 'The check expired. Wait for it to renew, then try again.',
  required: 'Wait for the check to finish, then try again.',
  errors: {
    failed: 'The check did not pass. Try again.',
    unavailable: 'The check is unavailable right now. Try again in a moment.',
  },
} as const;

/** Texts of the gallery slider shown inside the rich text editor (the `ImageGallery` labels of ab-slider). */
export const RICHTEXT_GALLERY_VIEW_COPY = {
  gallery: 'Image gallery',
  showImage: 'Show image {n} of {count}',
  previousImage: 'Previous image',
  nextImage: 'Next image',
} as const;

/** Labels of the form-commons rich text editor; shared by content fields and the reviewer entry note. */
export const RICHTEXT_COPY = {
  toolbar: 'Text formatting',
  undo: 'Undo',
  redo: 'Redo',
  blockType: 'Text style',
  paragraph: 'Paragraph',
  heading1: 'Heading 1',
  heading2: 'Heading 2',
  heading3: 'Heading 3',
  heading4: 'Heading 4',
  heading5: 'Heading 5',
  heading6: 'Heading 6',
  bold: 'Bold',
  italic: 'Italic',
  underline: 'Underline',
  strike: 'Strikethrough',
  code: 'Code',
  alignLeft: 'Align left',
  alignCenter: 'Align center',
  alignRight: 'Align right',
  alignJustify: 'Justify',
  bulletList: 'Bullet list',
  orderedList: 'Numbered list',
  blockquote: 'Quote',
  codeBlock: 'Code block',
  horizontalRule: 'Divider',
  link: 'Link',
  unlink: 'Remove link',
  linkDialog: {
    title: 'Link',
    address: 'Address',
    text: 'Text',
    newTab: 'Open in a new tab',
    apply: 'Apply',
    remove: 'Remove link',
    cancel: 'Cancel',
    savedAs: 'Will be saved as {address}',
    errorNotAccepted:
      'Use https://, http://, mailto: or tel:, or a web address such as example.com/page.',
    errorTooLong: 'This address is too long.',
  },
  externalImageDialog: {
    title: 'External image',
    address: 'Image address',
    alt: 'Alt text',
    insert: 'Insert image',
    cancel: 'Cancel',
    errorNotAccepted:
      'Use a full address that starts with https:// and has no user name or password.',
    errorTooLong: 'This address is too long.',
    previewFailed: 'The image did not load here. You can still insert it; check the address.',
  },
  textColor: 'Text colour',
  clearTextColor: 'Clear colour',
  insertMedia: {
    label: 'Insert media',
    upload: 'Upload new image',
    library: 'Choose from library',
    external: 'External image link',
  },
  gallery: {
    button: 'Image gallery',
    block: 'Image gallery',
    edit: 'Edit gallery',
    remove: 'Remove gallery',
  },
  colors: {
    gray: 'Gray',
    red: 'Red',
    orange: 'Orange',
    amber: 'Amber',
    green: 'Green',
    teal: 'Teal',
    blue: 'Blue',
    violet: 'Violet',
    pink: 'Pink',
  },
} as const;

export const PASSWORD_COPY = {
  humanCheck: HUMAN_CHECK_COPY,
  emailLabel: 'Email',
  codeLabel: 'Verification code',
  codeHint: `The ${OTP_CODE_LENGTH}-digit code from the email. It works for ${OTP_TTL_MINUTES} minutes.`,
  newPasswordLabel: 'New password',
  newPasswordHint: `${PASSWORD_LENGTH.MIN} to ${PASSWORD_LENGTH.MAX} characters. A few unrelated words work well.`,
  confirmPasswordLabel: 'Confirm new password',
  totpLabel: 'Authenticator code',
  totpHint: 'The current code from your authenticator app.',
  resendCode: 'Send a new code',
  codeResent: (email: string) => `If ${email} belongs to an account, a new code is on its way.`,
  backToSignIn: 'Back to sign in',
  validation: {
    emailRequired: 'Enter your email address.',
    emailInvalid: 'Enter an email like name@example.com.',
    codeInvalid: `Enter the ${OTP_CODE_LENGTH}-digit code from the email.`,
    passwordTooShort: `Use at least ${PASSWORD_LENGTH.MIN} characters.`,
    passwordTooLong: `Use at most ${PASSWORD_LENGTH.MAX} characters.`,
    passwordsDiffer: 'The two passwords do not match.',
    totpInvalid: `Enter the ${OTP_CODE_LENGTH}-digit code from your authenticator app.`,
  },
  errors: {
    invalidCode: 'That code is wrong or has expired. Check the latest email, or send a new code.',
    weakPassword: `Choose a password of ${PASSWORD_LENGTH.MIN} to ${PASSWORD_LENGTH.MAX} characters.`,
    totpRequired: 'This account also uses an authenticator app. Enter its current code to finish.',
    rateLimitedSeconds: (seconds: number) =>
      `Too many attempts. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`,
    rateLimitedMinutes: (minutes: number) =>
      `Too many attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
    rateLimited: 'Too many attempts. Wait a few minutes, then try again.',
    network: 'Could not reach the server. Check your connection and try again.',
    unexpected: 'Something went wrong on our side. Try again in a moment.',
  },
  reset: {
    requestTitle: 'Reset your password',
    requestDescription:
      'Enter the email of your account and we will send you a code to choose a new password.',
    sendCode: 'Send code',
    title: 'Choose a new password',
    codeSent: (email: string) =>
      `If ${email} belongs to an account, we sent a code to it. Resetting signs you out on every device.`,
    submit: 'Reset password',
    otherEmail: 'Use a different email',
  },
  set: {
    title: 'Set your password',
    description:
      'Enter the code from your invitation email and choose a password for your account.',
    submit: 'Set password',
  },
} as const;

export const NAV_COPY = {
  label: 'Main',
  accounts: 'Users',
  roles: 'Roles and permissions',
  apiTokens: 'API tokens',
  media: 'File Library',
  reviewer: 'Reviewers',
  backups: 'Backups',
  schemaBuilder: 'Schema builder',
  auditLogs: 'Audit log',
  content: 'Content',
  singleTypes: 'Single types',
  collectionTypes: 'Collection types',
  utilities: 'Utilities',
  systemSettings: 'System settings',
  menu: 'Menu',
  closeMenu: 'Close menu',
  loading: 'Loading the menu',
  catalogError: 'Could not load the content types.',
  retryCatalog: 'Reload content types',
  welcomeTitle: 'Welcome to the system',
  welcomeText: 'Contact the administrator to be granted access.',
} as const;

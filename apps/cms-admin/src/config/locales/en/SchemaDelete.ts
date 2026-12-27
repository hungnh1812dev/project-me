/** Words of deleting a content type on the schema builder (SB-23); loaded with the `schemaBuilder` screen. */
export const SCHEMA_DELETE_COPY = {
  heading: 'Delete content type',
  hint: 'Takes this content type out of the schema folder. You see what is deleted first.',
  action: 'Delete content type',
  dialog: {
    title: 'Delete this content type',
    intro: (name: string, slug: string) => `Deleting ${name} (${slug}) makes these changes:`,
    warning:
      'The documents in these tables cannot be restored from this page, and no backup is taken. Sites and apps that read this type stop getting it.',
    hintApply: 'Delete now: the migration drops the tables when it is applied.',
    hintSchemaOnly:
      'Delete from schema only: the type leaves the schema, the API and this app, and its tables stay in the database with their data.',
    hintPermissions:
      'Role permissions for this type stay stored. A new type with the same slug gets them again.',
    schemaOnlyBlocked:
      'This type has data kept from an earlier change, so its tables cannot be kept again.',
    cancel: 'Cancel',
    schemaOnly: 'Delete from schema only',
    apply: 'Delete now',
  },
  result: 'Deleted from the schema folder',
  files: 'Files changed',
  refusalHeading: 'Not deleted',
  busy: 'Another save or delete is running. Try again in a moment.',
  pending:
    'The schema folder has changes that no migration holds yet, or this type\u2019s folder holds other files. Nothing was deleted.',
  notFound: 'This content type is no longer in the schema folder.',
  failed: 'The content type was not deleted and no file was changed. Try again.',
} as const;

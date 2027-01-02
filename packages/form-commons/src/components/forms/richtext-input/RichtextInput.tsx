import * as React from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { cn } from 'cn';
import { Toolbar } from 'radix-ui';
import {
  useController,
  type FieldPath,
  type FieldValues,
  type RegisterOptions,
} from 'react-hook-form';

import { Field } from '@/components/forms/field';
import { useFieldIds, useRequiredFormContext } from '@/components/forms/FieldWiring.setup';
import {
  CONTROL_FOCUS_WITHIN_CLASSES,
  CONTROL_INVALID_CLASSES,
} from '@/components/ui/Control.constants';
import { readCspNonce } from '@/constants/Security.constants';

import { RichtextExternalImageDialog } from './dialogs/RichtextExternalImageDialog';
import { RichtextLinkDialog } from './dialogs/RichtextLinkDialog';
import { buildRichtextExtensions, type RichtextTool } from './Richtext.setup';
import { RICHTEXT_CONTENT_CLASS } from './Richtext.styles';
import {
  insertGallery,
  useGalleryHost,
  type GallerySource,
  type RenderGallery,
} from './RichtextGallery';
import {
  buildRichtextToolbar,
  type RequestImage,
  type RichtextImage,
  type RichtextImageSources,
  type RichtextLabels,
} from './RichtextToolbar';
import { ToolbarControl } from './RichtextToolbarControlView';
import { useStoredHtml } from './useStoredHtml';

export type { RequestImage, RichtextImage, RichtextImageSources, RichtextLabels, RichtextTool };

export interface RichtextInputProps<TFieldValues extends FieldValues = FieldValues> {
  name: FieldPath<TFieldValues>;
  label: string;
  labels: RichtextLabels;
  description?: React.ReactNode | undefined;
  rules?: RegisterOptions<TFieldValues, FieldPath<TFieldValues>>;
  required?: boolean;
  disabled?: boolean;
  id?: string | undefined;
  /** The stand-in `src` a reviewer's API gives every image; an image with this exact `src` is kept without a media id (RT-4). */
  placeholderImageSrc?: string | undefined;
  /** Merged onto the field (label, description, error, frame). */
  fieldClassName?: string | undefined;
  /** Merged onto the editor frame (toolbar and content). */
  className?: string | undefined;
  /** Items of the "Insert media" menu; each source calls `insert` with an image to add it at the cursor. */
  imageSources?: RichtextImageSources | undefined;
  /** Opens the host's gallery dialog (RT-5): gets the images now in the gallery (none for a new one) and `save` for the chosen ones. The "Image gallery" button and "Edit gallery" show only with it. */
  gallerySource?: GallerySource | undefined;
  /** Shows a gallery block, for example with the site's gallery component (RT-8); without it the block is a row of thumbnails. */
  renderGallery?: RenderGallery | undefined;
  /** Narrows the toolbar to these tools and the editor to their content (pasted links, images, headings of other tools are dropped); unset keeps all. Read once, when the editor is created. */
  tools?: readonly RichtextTool[] | undefined;
}

/**
 * Rich text editor (Tiptap) bound to the surrounding react-hook-form
 * `FormProvider`. The form value is the HTML string; blank means "no value".
 * The server sanitizes again on write.
 */
function RichtextInput<TFieldValues extends FieldValues = FieldValues>({
  name,
  label,
  labels,
  description,
  rules,
  required,
  disabled = false,
  id,
  fieldClassName,
  className,
  imageSources,
  gallerySource,
  renderGallery,
  tools,
  placeholderImageSrc,
}: RichtextInputProps<TFieldValues>) {
  const form = useRequiredFormContext<TFieldValues>();
  const { field, fieldState } = useController({
    name,
    control: form.control,
    ...(rules ? { rules } : {}),
  });
  const isRequired = required ?? Boolean(rules?.required);
  const errorMessage = fieldState.error?.message;
  const hasError = errorMessage !== undefined && errorMessage !== '';
  const { controlId, describedBy } = useFieldIds(id, {
    hasDescription: description !== undefined && description !== null,
    hasError,
  });
  const [isLinkDialogOpen, setIsLinkDialogOpen] = React.useState(false);
  const [isExternalImageDialogOpen, setIsExternalImageDialogOpen] = React.useState(false);
  const value = typeof field.value === 'string' ? field.value : '';

  const getGalleryHost = useGalleryHost({ labels: labels.gallery, gallerySource, renderGallery });
  const { onChange, onBlur } = field;
  const { rememberLoaded, valueOf, showOutsideValue } = useStoredHtml(value);
  const editor = useEditor({
    extensions: React.useMemo(
      () => buildRichtextExtensions(tools, getGalleryHost, placeholderImageSrc),
      [tools, getGalleryHost, placeholderImageSrc],
    ),
    content: value,
    editable: !disabled,
    immediatelyRender: false,
    injectNonce: readCspNonce(),
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        // On the editable element itself: its wrapper takes no focus.
        ...(hasError && { 'aria-invalid': 'true' }),
        ...(describedBy !== undefined && { 'aria-describedby': describedBy }),
      },
    },
    shouldRerenderOnTransaction: true,
    onCreate: ({ editor: current }) => rememberLoaded(current),
    onUpdate: ({ editor: current }) => onChange(valueOf(current)),
    onBlur: () => onBlur(),
  });

  // Reflect outside changes (form reset, loaded document) into the editor.
  React.useEffect(() => {
    if (editor) showOutsideValue(editor, value);
  }, [editor, value, showOutsideValue]);

  React.useEffect(() => {
    // No update event: the content did not change, so the form value must not either.
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);

  return (
    <Field
      label={label}
      description={description}
      error={errorMessage}
      required={isRequired}
      className={fieldClassName}
      id={controlId}
    >
      {(control) => (
        <div
          data-slot="richtext"
          aria-invalid={control['aria-invalid']}
          className={cn(
            'border-input bg-card rounded-control isolate max-h-(--richtext-input-max-height) min-h-(--richtext-input-min-height) overflow-y-auto border',
            CONTROL_FOCUS_WITHIN_CLASSES,
            CONTROL_INVALID_CLASSES,
            disabled && 'opacity-50',
            className,
          )}
        >
          {editor && (
            <Toolbar.Root
              aria-label={labels.toolbar}
              className="border-input bg-card sticky top-0 z-10 flex flex-wrap items-center gap-1 border-b p-1"
            >
              {buildRichtextToolbar(editor, labels, {
                imageSources,
                onRequestLink: () => setIsLinkDialogOpen(true),
                onRequestExternalImage: () => setIsExternalImageDialogOpen(true),
                onRequestGallery: gallerySource
                  ? () => gallerySource([], (images) => insertGallery(editor, images))
                  : undefined,
                tools,
              }).map((group, index) => (
                <React.Fragment key={group.key}>
                  {index > 0 && <Toolbar.Separator className="bg-border mx-1 h-5 w-px" />}
                  {group.controls.map((item) => (
                    <ToolbarControl key={item.key} control={item} disabled={disabled} />
                  ))}
                </React.Fragment>
              ))}
            </Toolbar.Root>
          )}
          <EditorContent editor={editor} id={control.id} className={RICHTEXT_CONTENT_CLASS} />
          {editor && (
            <RichtextExternalImageDialog
              editor={editor}
              labels={labels.externalImageDialog}
              open={isExternalImageDialogOpen}
              onOpenChange={setIsExternalImageDialogOpen}
            />
          )}
          {editor && (
            <RichtextLinkDialog
              editor={editor}
              labels={labels.linkDialog}
              open={isLinkDialogOpen}
              onOpenChange={setIsLinkDialogOpen}
            />
          )}
        </div>
      )}
    </Field>
  );
}

export { RichtextInput };

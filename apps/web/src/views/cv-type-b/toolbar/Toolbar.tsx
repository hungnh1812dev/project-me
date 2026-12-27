import { Button } from '@abyss/form-commons';

import {
  CvPrintButton,
  hasProfilePhoto,
  hasText,
  type CvCommonText,
  type CvProfile,
} from '@/features/cv';

import { CvBIcon, CvBIconName } from '../CvBIcon';

export type HeaderStyle = 'light' | 'dark';

/** What the owner has switched on for this page view; never stored. */
export interface ViewOptions {
  isPhotoShown: boolean;
  headerStyle: HeaderStyle;
  isBlackAndWhite: boolean;
  /** The featured project comes before the work experience, on screen and in print. */
  isFeaturedProjectFirst: boolean;
}

interface ToolbarSwitch {
  option: keyof ViewOptions;
  label: 'showAvatar' | 'headerStyle' | 'printColor' | 'featuredProjectFirst';
  icon: CvBIconName;
  isPressed: (options: ViewOptions) => boolean;
  toggle: (options: ViewOptions) => ViewOptions;
}

/** The switches in toolbar order; a new view option is one more entry here. */
export const TOOLBAR_SWITCHES: readonly ToolbarSwitch[] = [
  {
    option: 'isPhotoShown',
    label: 'showAvatar',
    icon: 'photo',
    isPressed: (options) => options.isPhotoShown,
    toggle: (options) => ({ ...options, isPhotoShown: !options.isPhotoShown }),
  },
  {
    option: 'headerStyle',
    label: 'headerStyle',
    icon: 'darkHeader',
    isPressed: (options) => options.headerStyle === 'dark',
    toggle: (options) => ({
      ...options,
      headerStyle: options.headerStyle === 'dark' ? 'light' : 'dark',
    }),
  },
  {
    option: 'isBlackAndWhite',
    label: 'printColor',
    icon: 'blackAndWhite',
    isPressed: (options) => options.isBlackAndWhite,
    toggle: (options) => ({ ...options, isBlackAndWhite: !options.isBlackAndWhite }),
  },
  {
    option: 'isFeaturedProjectFirst',
    label: 'featuredProjectFirst',
    icon: 'sectionOrder',
    isPressed: (options) => options.isFeaturedProjectFirst,
    toggle: (options) => ({
      ...options,
      isFeaturedProjectFirst: !options.isFeaturedProjectFirst,
    }),
  },
];

const SWITCH_CLASS =
  'border-cv-b-line bg-cv-b-sheet text-cv-b-text hover:bg-cv-b-chip aria-pressed:border-cv-b-primary aria-pressed:bg-cv-b-secondary-tint aria-pressed:text-cv-b-primary aria-pressed:hover:bg-cv-b-secondary-tint transition-colors duration-150 motion-reduce:transition-none';
const PRINT_CLASS =
  'h-8 gap-1.5 px-3 bg-cv-b-primary text-cv-b-on-dark hover:bg-cv-b-primary-hover active:bg-cv-b-primary-hover';

/** The owner's bar above the sheet: the view switches and Print last. A label that is blank leaves its control out; no control, no bar. */
export function Toolbar({
  text,
  profile,
  hasFeaturedProject,
  options,
  onChange,
}: {
  text: CvCommonText | null;
  profile: CvProfile | null;
  /** Without one there is nothing to move, so its switch is left out. */
  hasFeaturedProject: boolean;
  options: ViewOptions;
  onChange: (options: ViewOptions) => void;
}) {
  const switches = TOOLBAR_SWITCHES.filter(
    ({ label, option }) =>
      hasText(text?.[label]) &&
      (option !== 'isPhotoShown' || hasProfilePhoto(profile?.avatar)) &&
      (option !== 'isFeaturedProjectFirst' || hasFeaturedProject),
  );
  if (switches.length === 0 && !hasText(text?.print)) return null;
  return (
    <div className="max-w-cv-b-sheet mx-auto mb-3 flex w-full flex-wrap justify-end gap-2 print:hidden">
      {switches.map((item) => (
        <Button
          key={item.option}
          type="button"
          size="sm"
          aria-pressed={item.isPressed(options)}
          className={SWITCH_CLASS}
          onClick={() => onChange(item.toggle(options))}
        >
          <CvBIcon name={item.icon} />
          {text?.[item.label]}
        </Button>
      ))}
      <CvPrintButton
        text={text}
        variant="primary"
        className={PRINT_CLASS}
        icon={<CvBIcon name="print" />}
      />
    </div>
  );
}

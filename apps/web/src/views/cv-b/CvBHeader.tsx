import {
  contactLinkTargetOf,
  ExternalLink,
  hasText,
  ProfilePhoto,
  type ContactField,
  type Profile,
} from '@/features/cv';

import { CvBIcon } from './CvBIcon';
import { isWebAddress } from './CvBSection';
import type { CvBHeaderStyle } from './CvBToolbar';
import type { PageCvB } from './PageCvB.graphql';

/** Reading order of the contact items. */
const CONTACT_FIELDS: readonly ContactField[] = ['email', 'phone', 'address', 'linkedin', 'github'];

const HEADER_STYLES: Record<
  CvBHeaderStyle,
  {
    band: string;
    name: string;
    headline: string;
    contact: string;
    icon: string;
    photoFrame: string;
  }
> = {
  light: {
    band: 'bg-cv-b-fill border-t-4 border-t-cv-b-primary border-b-2 border-b-cv-b-line',
    name: 'text-cv-b-ink',
    headline: 'text-cv-b-muted',
    contact: 'text-cv-b-text',
    icon: 'text-cv-b-primary',
    photoFrame: 'border-cv-b-line',
  },
  dark: {
    band: 'bg-cv-b-header-dark border-b-4 border-b-cv-b-primary',
    name: 'text-cv-b-on-dark',
    headline: 'text-cv-b-headline-dark',
    contact: 'text-cv-b-on-dark-muted',
    icon: 'text-cv-b-headline-dark',
    photoFrame: 'border-cv-b-on-dark-muted',
  },
};

const LINK_CLASS = 'underline-offset-4 hover:underline print:no-underline';
const isMailOrTel = (field: ContactField) => field === 'email' || field === 'phone';

function ContactValue({ field, value }: { field: ContactField; value: string }) {
  const target = contactLinkTargetOf(field, value);
  if (target === null || (!isMailOrTel(field) && !isWebAddress(target))) return <>{value}</>;
  return isMailOrTel(field) ? (
    <a href={target} className={LINK_CLASS}>
      {value}
    </a>
  ) : (
    <ExternalLink href={target} className={LINK_CLASS}>
      {value}
    </ExternalLink>
  );
}

/** The present contact values, each after its icon; every link shows its full address. */
function ContactList({
  profile,
  style,
}: {
  profile: Profile | null;
  style: (typeof HEADER_STYLES)[CvBHeaderStyle];
}) {
  const items = CONTACT_FIELDS.flatMap((field) => {
    const value = profile?.[field];
    return hasText(value) ? [{ field, value: value.trim() }] : [];
  });
  if (items.length === 0) return null;
  return (
    <ul
      className={`${style.contact} flex flex-wrap gap-x-4 gap-y-1.5 text-sm md:flex-col md:items-end print:flex-col print:items-end`}
    >
      {items.map(({ field, value }) => (
        <li
          key={field}
          className="flex min-w-0 items-center gap-2 wrap-break-word print:shrink-0 print:break-normal print:whitespace-nowrap"
        >
          <CvBIcon name={field} className={`${style.icon} size-4 shrink-0`} />
          <span className="min-w-0">
            <ContactValue field={field} value={value} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The CV-B header band: the photo (only when switched on and the profile has one), the name, the headline and the contacts. */
export function CvBHeader({
  cv,
  profile,
  isPhotoShown,
  headerStyle,
}: {
  cv: PageCvB;
  profile: Profile | null;
  isPhotoShown: boolean;
  headerStyle: CvBHeaderStyle;
}) {
  const style = HEADER_STYLES[headerStyle];
  const avatar = profile?.avatar;
  return (
    <header
      className={`${style.band} flex flex-col gap-4 px-5 py-5 sm:rounded-t-xl sm:px-8 md:flex-row md:items-center md:justify-between print:flex-row print:items-center print:justify-between print:rounded-none`}
    >
      <div className="flex min-w-0 items-center gap-4 print:flex-1">
        {isPhotoShown && avatar ? (
          <ProfilePhoto
            avatar={{ url: avatar.url, alt: cv.name }}
            className={`${style.photoFrame} size-20 shrink-0 rounded-xl border-2 object-cover sm:size-[88px]`}
          />
        ) : null}
        <div className="min-w-0">
          {hasText(profile?.name) ? (
            <h1 className={`${style.name} font-cv-b-display text-2xl font-bold sm:text-3xl`}>
              {profile?.name}
            </h1>
          ) : null}
          {hasText(cv.headline) ? (
            <p className={`${style.headline} mt-1 text-sm font-semibold uppercase`}>
              {cv.headline}
            </p>
          ) : null}
        </div>
      </div>
      <ContactList profile={profile} style={style} />
    </header>
  );
}

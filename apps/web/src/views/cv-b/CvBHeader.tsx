import {
  contactLinkTargetOf,
  ExternalLink,
  hasText,
  ProfilePhoto,
  type ContactField,
  type Profile,
} from '@/features/cv';

import { CONTACT_SEPARATOR, isWebAddress } from './CvBSection';
import type { PageCvB } from './PageCvB.graphql';

/** Reading order of the contact line. */
const CONTACT_FIELDS: readonly ContactField[] = ['email', 'phone', 'address', 'linkedin', 'github'];

const isMailOrTel = (field: ContactField) => field === 'email' || field === 'phone';

function ContactValue({ field, value }: { field: ContactField; value: string }) {
  const target = contactLinkTargetOf(field, value);
  if (target === null || (!isMailOrTel(field) && !isWebAddress(target))) return <>{value}</>;
  return isMailOrTel(field) ? (
    <a href={target} className="text-cv-ink underline-offset-4 hover:underline print:no-underline">
      {value}
    </a>
  ) : (
    <ExternalLink href={target}>{value}</ExternalLink>
  );
}

/** One line of the present contact values, plain text with separators; every link shows its full address. */
function ContactLine({ profile }: { profile: Profile | null }) {
  const parts = CONTACT_FIELDS.flatMap((field) => {
    const value = profile?.[field];
    return hasText(value) ? [{ field, value: value.trim() }] : [];
  });
  if (parts.length === 0) return null;
  return (
    <p className="text-cv-muted mt-2 text-sm wrap-break-word">
      {parts.map(({ field, value }, index) => (
        <span key={field}>
          {index === 0 ? null : CONTACT_SEPARATOR}
          <ContactValue field={field} value={value} />
        </span>
      ))}
    </p>
  );
}

/** The CV-B header: the photo (only when switched on and the profile has one), the name, the headline and the contact line. */
export function CvBHeader({ cv, profile }: { cv: PageCvB; profile: Profile | null }) {
  const avatar = profile?.avatar;
  return (
    <header className="border-cv-rule flex flex-col gap-5 border-b pb-5 sm:flex-row sm:items-start print:flex-row">
      {cv.showAvatar === true && avatar ? (
        <ProfilePhoto
          avatar={{ url: avatar.url, alt: cv.name }}
          className="border-cv-panel-edge size-28 shrink-0 rounded-lg border-2 object-cover"
        />
      ) : null}
      <div className="min-w-0">
        {hasText(cv.name) ? <h1 className="text-cv-ink text-3xl font-bold">{cv.name}</h1> : null}
        {hasText(cv.headline) ? (
          <p className="text-cv-ink mt-1 text-lg font-medium">{cv.headline}</p>
        ) : null}
        <ContactLine profile={profile} />
      </div>
    </header>
  );
}

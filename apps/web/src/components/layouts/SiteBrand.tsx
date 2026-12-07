import Link from 'next/link';

/** The id of the header's brand link; back to top moves the focus to it. */
export const SITE_HOME_LINK_ID = 'site-home-link';

const BRAND_ICON_SIZE_PX = 36;

interface SiteBrandProps {
  appName: string;
  iconSrc: string;
  /** Set on the header's brand only. */
  id?: string;
}

/** The home link: site icon and app name; the name truncates so a 320 px bar never overflows. */
export function SiteBrand({ appName, iconSrc, id }: SiteBrandProps) {
  return (
    <Link
      id={id}
      href="/"
      className="focus-visible:ring-ring rounded-item flex min-w-0 items-center gap-2.5 focus-visible:ring-2 focus-visible:outline-none"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary origin is allowed by the CSP; next/image would need a loader */}
      <img
        src={iconSrc}
        alt=""
        width={BRAND_ICON_SIZE_PX}
        height={BRAND_ICON_SIZE_PX}
        className="rounded-control size-9 shrink-0"
      />
      <span className="font-display text-foreground min-w-0 truncate text-base font-bold">
        {appName}
      </span>
    </Link>
  );
}

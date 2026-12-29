'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@abyss/form-commons';

import { SiteIcon } from '@/components/SiteIcon';
import { SITE_CONTROL_TEXT } from '@/config/fallback/LastResort.constants';
import { CONSENT_BANNER_ATTRIBUTE } from '@/features/consent/ConsentGate';
import type { ShownFooterLink } from '@/features/site-footer/Footer.graphql';
import { scrollPageToTop } from '@/lib/page/PageScroll';

import { SITE_HOME_LINK_ID } from '../header/SiteBrand';

const BANNER_GAP_PX = 24;

/** The 2 px card-colour ring keeps the button visible over the navy band of /about-me (AM-5). */
const ROUND_BUTTON_CLASS = 'size-11 rounded-full shadow-raised ring-2 ring-card';
const BACK_TO_TOP_CLASS = `${ROUND_BUTTON_CLASS} transition-opacity duration-(--duration-base) motion-reduce:transition-none`;
const MENU_ITEM_CLASS = 'min-h-11';

/** True once the page has scrolled past one viewport; the listener is passive and frame-throttled. */
function useIsScrolledPastViewport(): boolean {
  const [isPast, setIsPast] = useState(false);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setIsPast(window.scrollY > window.innerHeight);
    };
    const onScroll = () => {
      if (frame === 0) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, []);
  return isPast;
}

/** Pixels the stack must sit above the viewport bottom so the consent banner stays uncovered; null when it overlaps nothing. */
function useBannerLiftPx(stackRef: RefObject<HTMLDivElement | null>): number | null {
  const [liftPx, setLiftPx] = useState<number | null>(null);
  useEffect(() => {
    let resizeObserver: ResizeObserver | null = null;
    let observedBanner: Element | null = null;
    const measure = () => {
      const banner = document.querySelector(`[${CONSENT_BANNER_ATTRIBUTE}]`);
      const stack = stackRef.current;
      if (banner !== observedBanner) {
        if (observedBanner !== null) resizeObserver?.unobserve(observedBanner);
        if (banner !== null) resizeObserver?.observe(banner);
        observedBanner = banner;
      }
      if (banner === null || stack === null) {
        setLiftPx(null);
        return;
      }
      const bannerBox = banner.getBoundingClientRect();
      const stackBox = stack.getBoundingClientRect();
      const overlapsHorizontally =
        bannerBox.left < stackBox.right && bannerBox.right > stackBox.left;
      setLiftPx(overlapsHorizontally ? window.innerHeight - bannerBox.top + BANNER_GAP_PX : null);
    };
    resizeObserver = new ResizeObserver(measure);
    const mutationObserver = new MutationObserver(measure);
    mutationObserver.observe(document.body, { childList: true });
    window.addEventListener('resize', measure);
    measure();
    return () => {
      mutationObserver.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [stackRef]);
  return liftPx;
}

interface FloatingButtonsProps {
  /** The shown footer links (PS-17); none means no quick-links button. */
  links: ShownFooterLink[];
}

/** The quick-links menu and the back-to-top button, fixed at the bottom right of every page (PS-18). */
export function FloatingButtons({ links }: FloatingButtonsProps) {
  const stackRef = useRef<HTMLDivElement>(null);
  const isScrolledPast = useIsScrolledPastViewport();
  const liftPx = useBannerLiftPx(stackRef);

  const backToTop = async () => {
    await scrollPageToTop();
    document.getElementById(SITE_HOME_LINK_ID)?.focus();
  };

  return (
    <div
      ref={stackRef}
      style={liftPx === null ? undefined : { bottom: liftPx }}
      className="fixed right-6 bottom-6 z-30 flex flex-col items-end gap-3 print:hidden"
    >
      {links.length > 0 ? (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="primary"
              aria-label={SITE_CONTROL_TEXT.quickLinks}
              className={`${ROUND_BUTTON_CLASS} [&_svg]:transition-transform [&_svg]:duration-(--duration-base) data-[state=open]:[&_svg]:rotate-45 motion-reduce:[&_svg]:transition-none motion-reduce:data-[state=open]:[&_svg]:rotate-0`}
            >
              <SiteIcon name="plus" className="size-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end">
            {links.map((link) => (
              <DropdownMenuItem
                key={`${link.label}|${link.url}`}
                asChild
                className={MENU_ITEM_CLASS}
              >
                <a href={link.url} {...(link.isExternal ? { rel: 'noopener noreferrer' } : {})}>
                  <SiteIcon name={link.isMail ? 'envelope' : 'link'} className="size-4" />
                  {link.label}
                </a>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <Button
        variant="secondary"
        aria-label={SITE_CONTROL_TEXT.backToTop}
        inert={!isScrolledPast}
        onClick={() => void backToTop()}
        className={`${BACK_TO_TOP_CLASS} ${isScrolledPast ? 'opacity-100' : 'pointer-events-none absolute right-0 bottom-0 opacity-0'}`}
      >
        <SiteIcon name="arrowUp" className="size-5" />
      </Button>
    </div>
  );
}

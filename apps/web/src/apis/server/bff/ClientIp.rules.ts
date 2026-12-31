import { isIP } from 'node:net';

import {
  FORWARDED_FOR_HEADER,
  USER_AGENT_HEADER,
  VISITOR_USER_AGENT_MAX_LENGTH,
} from '@/config/http/Http.constants';

export interface VisitorIpConfig {
  /** Proxies in front of the server: how many addresses to skip from the right of `X-Forwarded-For`. */
  trustProxyHops: number;
  /** Header a trusted CDN sets to the visitor IP; wins over `X-Forwarded-For`. */
  clientIpHeader?: string | undefined;
}

function validIpOrUndefined(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed !== undefined && isIP(trimmed) !== 0 ? trimmed : undefined;
}

/**
 * The visitor IP (D7): `clientIpHeader` when it carries an address, else the `trustProxyHops`-th
 * address from the right of `X-Forwarded-For` (the left side is client-chosen).
 * Undefined when no trusted, valid address exists.
 */
export function visitorIpOf(headers: Headers, config: VisitorIpConfig): string | undefined {
  if (config.clientIpHeader !== undefined) {
    const fromClientIpHeader = validIpOrUndefined(headers.get(config.clientIpHeader));
    if (fromClientIpHeader !== undefined) return fromClientIpHeader;
  }
  if (config.trustProxyHops < 1) return undefined;
  const hops = (headers.get(FORWARDED_FOR_HEADER) ?? '').split(',');
  return validIpOrUndefined(hops[hops.length - config.trustProxyHops]);
}

/** The visitor as cms-api records it (SA-15): the trusted address and the browser's user agent, each undefined when absent. */
export interface Visitor {
  ip: string | undefined;
  userAgent: string | undefined;
}

/** The visitor's user agent, cut to what cms-api accepts; undefined when blank. */
export function visitorUserAgentOf(headers: Headers): string | undefined {
  const value = headers.get(USER_AGENT_HEADER)?.trim();
  return value === undefined || value === ''
    ? undefined
    : value.slice(0, VISITOR_USER_AGENT_MAX_LENGTH);
}

export function visitorOf(headers: Headers, config: VisitorIpConfig): Visitor {
  return { ip: visitorIpOf(headers, config), userAgent: visitorUserAgentOf(headers) };
}

import { APP_ROUTES } from '@config/App.routes';
import { COMMON_TEXT } from '@config/locales';
import type { NavItem, NavItemsState } from '@config/NavSections.constants';
import { useCallerAccess } from '@features/access';
import { Blocks } from 'lucide-react';

/** The owner-only rule has no permission subject; this names the link for the shell's check. */
const SCHEMA_BUILDER_NAV_ITEM: NavItem = {
  label: COMMON_TEXT.nav.schemaBuilder,
  icon: Blocks,
  path: APP_ROUTES.SCHEMA_BUILDER,
  section: 'utilities',
  subject: 'schema_builder',
  action: 'read',
};

/** The System settings item shows for the owner only and needs no request (SB-1). */
export function useSchemaBuilderNavItems(): NavItemsState {
  const caller = useCallerAccess();
  return {
    items: caller.isOwner ? [SCHEMA_BUILDER_NAV_ITEM] : [],
    isLoading: false,
    hasFailed: false,
    retry: () => undefined,
  };
}

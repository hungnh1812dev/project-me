import { CONTROL_FOCUS_RING_ONLY_CLASSES } from '@abyss/form-commons';
import { Chip } from '@components/Chip';
import { PageHeader } from '@components/PageStates';
import { APP_ROUTES } from '@config/App.routes';
import { COMMON_TEXT, useScreenText } from '@config/locales';
import { useCallerAccess } from '@features/access';
import { useCurrentUser } from '@features/auth';
import { ArrowUpRight, FileText, Image as ImageIcon, Shield } from 'lucide-react';
import { Link } from 'react-router';

import { ActivitySection } from './ActivitySection';
import { DocumentStatusSection } from './DocumentStatusSection';
import { SignInSecuritySection } from './SignInSecuritySection';
import { StatusCard } from './StatusCard';

export function StatusPage() {
  const { page } = useScreenText('status');
  const user = useCurrentUser();
  const caller = useCallerAccess();

  const QUICK_ACTIONS = [
    {
      title: COMMON_TEXT.nav.schemaBuilder,
      description: 'Design and manage data schemas, fields, and custom content models.',
      path: APP_ROUTES.SCHEMA_BUILDER,
      subject: 'schema_builder',
      icon: FileText,
      badge: 'Schema',
    },
    {
      title: COMMON_TEXT.nav.media,
      description: 'Upload, inspect, preview, and organize all media and static assets.',
      path: APP_ROUTES.MEDIA,
      subject: 'media',
      icon: ImageIcon,
      badge: 'Assets',
    },
    {
      title: COMMON_TEXT.nav.accounts,
      description: 'Manage administrator accounts, invitations, roles, and API tokens.',
      path: APP_ROUTES.ACCOUNTS,
      subject: 'accounts',
      icon: Shield,
      badge: 'Access',
    },
  ].filter((action) => caller.can(action.subject, 'read'));

  return (
    <div className="flex flex-col gap-8">
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="info">{COMMON_TEXT.app.name} Console</Chip>
          {user ? (
            <Chip>
              Signed in as {user.displayName} ({user.role})
            </Chip>
          ) : null}
        </div>
        <PageHeader title={page.title} description={page.description} />
      </div>

      {/* Quick Navigation Cards */}
      <section aria-labelledby="quick-access-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2
            id="quick-access-heading"
            className="m-0 text-base leading-6 font-medium text-foreground"
          >
            Quick Actions
          </h2>
          <span className="text-xs text-muted-foreground">
            Shortcuts to common administration tasks
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {QUICK_ACTIONS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`duration-fast flex flex-col gap-4 rounded-surface bg-muted p-5 transition-colors hover:bg-accent-pressed ${CONTROL_FOCUS_RING_ONLY_CLASSES}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="flex size-10 items-center justify-center rounded-control bg-card text-primary shadow-card">
                    <Icon aria-hidden="true" className="size-5" />
                  </span>
                  <span className="text-xs text-muted-foreground">{item.badge}</span>
                </div>
                <div className="grid flex-1 content-start gap-1">
                  <h3 className="m-0 text-sm font-medium text-foreground">{item.title}</h3>
                  <p className="m-0 text-xs text-muted-foreground">{item.description}</p>
                </div>
                <span className="flex items-center gap-1 text-xs font-medium text-primary">
                  Open
                  <ArrowUpRight aria-hidden="true" className="size-3.5" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <SignInSecuritySection />
      <DocumentStatusSection />
      <ActivitySection />

      {/* Health & Status Monitoring */}
      <section aria-labelledby="system-status-heading" className="flex flex-col gap-4">
        <h2
          id="system-status-heading"
          className="m-0 text-base leading-6 font-medium text-foreground"
        >
          System Overview
        </h2>
        <StatusCard />
      </section>
    </div>
  );
}

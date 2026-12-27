import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@abyss/form-commons';
import { COMMON_TEXT } from '@config/locales';
import type { NavSource } from '@config/NavSections.constants';

import { SideMenu } from './SideMenu';

const SHEET_CLASS =
  'inset-y-3 left-3 flex h-auto max-h-none w-72 max-w-[calc(100%-3rem)] translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden bg-sidebar p-0';

/** The Menu button that opens the side menu as a sheet; the top bar shows it below `md`. */
export function MobileMenu({ nav }: { nav: NavSource }) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button size="sm">{COMMON_TEXT.nav.menu}</Button>
      </DialogTrigger>
      <DialogContent className={SHEET_CLASS} aria-describedby={undefined}>
        <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
          <DialogTitle className="text-sm font-medium">{COMMON_TEXT.app.name}</DialogTitle>
          <DialogClose asChild>
            <Button size="sm">{COMMON_TEXT.nav.closeMenu}</Button>
          </DialogClose>
        </div>
        <SideMenu nav={nav} onNavigate={close} />
      </DialogContent>
    </Dialog>
  );
}

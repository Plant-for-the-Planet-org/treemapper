'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Menu } from 'lucide-react';
import tmLogo from '@/assets/tmlogo.png';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { AppSwitcher } from './AppSwitcher';
import { DashboardButton } from './DashboardButton';
import { productFont } from './font';
import { ctaPrimarySm } from './primitives';
import { VISIBLE_STORIES } from './stories/stories';

const NAV_LINKS = [
  { label: 'App', href: '#what-is' },
  { label: 'Features', href: '#capabilities' },
  ...(VISIBLE_STORIES.length > 0 ? [{ label: 'Stories', href: '#stories' }] : []),
  { label: 'Dashboard', href: '#dashboard' },
  { label: 'Data', href: '#data' },
  { label: 'Pricing', href: '#pricing' },
  { label: 'Support', href: '#faq' },
  { label: 'Docs', href: 'https://docs.treemapper.app/en' },
];

/**
 * Scrolls to a section of this page instead of jumping there. When the section
 * is on another page, or the click opens a new tab, the link does its normal job.
 */
function scrollToSection(event: React.MouseEvent<HTMLAnchorElement>, href: string) {
  if (!href.startsWith('#') || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const section = document.getElementById(href.slice(1));
  if (!section) return;
  event.preventDefault();
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  section.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth' });
  window.history.pushState(null, '', href);
}

export function SiteNav({
  isAuthenticated,
  onOpenDashboard,
  homePath = '',
}: {
  isAuthenticated: boolean;
  onOpenDashboard: () => void;
  /** Path of the product page when the nav is shown on another page. */
  homePath?: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  /** The menu closed because of a choice in it: a section link or the sign-in dialog. */
  const leavingMenu = useRef(false);
  const toHref = (href: string) => (href.startsWith('#') ? `${homePath}${href}` : href);

  return (
    <nav className="relative z-20 flex h-[76px] items-center justify-between border-b border-tm-line bg-white px-5 sm:px-8 md:px-10">
      <div className="flex items-center gap-6">
        <Link href={toHref('#top')} className="flex items-center gap-[11px]">
          <Image src={tmLogo} alt="TreeMapper logo" width={32} height={32} className="rounded-[7px]" priority />
          <span className="text-xl font-extrabold tracking-[-.3px] text-tm-ink">TreeMapper</span>
        </Link>
        <div className="hidden items-center gap-4 text-[13px] font-bold text-tm-body lg:flex xl:gap-6">
          {NAV_LINKS.map(link => (
            <Link
              key={link.label}
              href={toHref(link.href)}
              onClick={event => scrollToSection(event, link.href)}
              className="transition-colors hover:text-tm-green"
            >
              {link.label}
            </Link>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3.5">
        <AppSwitcher isAuthenticated={isAuthenticated} />

        {/* Below sm the nav only has room for the logo and the menu. */}
        <DashboardButton
          onClick={onOpenDashboard}
          className={ctaPrimarySm('hidden rounded-[10px] px-[18px] py-[11px] text-[13px] sm:inline-flex')}
        />

        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger className="flex size-[38px] items-center justify-center rounded-[10px] border border-tm-rule bg-tm-cream text-tm-ink lg:hidden">
            <Menu className="size-5" />
            <span className="sr-only">Open menu</span>
          </SheetTrigger>
          <SheetContent
            side="right"
            className={cn(productFont.className, 'bg-white')}
            // Focus normally goes back to the menu button, which would pull the page up again
            // or take the focus from the sign-in dialog.
            onCloseAutoFocus={event => {
              if (leavingMenu.current) event.preventDefault();
              leavingMenu.current = false;
            }}
          >
            <SheetHeader>
              {/* SheetTitle ships `font-heading`, which resolves to Inter. An inline
                  style is the only override a utility class cannot lose to. */}
              <SheetTitle className="text-tm-ink" style={productFont.style}>
                TreeMapper
              </SheetTitle>
            </SheetHeader>
            <div className="flex flex-col gap-1 px-4">
              {NAV_LINKS.map(link => (
                <Link
                  key={link.label}
                  href={toHref(link.href)}
                  onClick={event => {
                    leavingMenu.current = true;
                    setMenuOpen(false);
                    scrollToSection(event, link.href);
                  }}
                  className="rounded-[8px] px-3 py-3 text-[15px] font-bold text-tm-body hover:bg-tm-mist hover:text-tm-green"
                >
                  {link.label}
                </Link>
              ))}
              <DashboardButton
                onClick={() => {
                  // Out of the way, or the sign-in dialog opens on top of the menu.
                  leavingMenu.current = true;
                  setMenuOpen(false);
                  onOpenDashboard();
                }}
                className={ctaPrimarySm('mt-2 rounded-[10px] sm:hidden')}
              />
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </nav>
  );
}

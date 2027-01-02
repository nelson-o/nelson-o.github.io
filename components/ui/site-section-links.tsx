import React from "react";
import { getHrefWithLocale, type Locale } from "@/lib/i18n";
import { getSiteFooterCopy } from "@/lib/i18n-site-footer";
import { getLandingTabsCopy } from "@/lib/i18n-landing-tabs";
import { SiteSectionNavigation } from "./site-section-navigation";

// Keep the other locales' navigation dictionaries out of the client bundle.
export function SiteSectionLinks({ locale, navigationLabel }: { locale: Locale; navigationLabel: string }) {
  const copy = getSiteFooterCopy(locale);
  const tabs = getLandingTabsCopy(locale);
  const items = [["/profile", copy.about], ["/systems", tabs.systems], ["/work", copy.projects], ["/posts", copy.posts], ["/ideas", copy.ideas]] as const;
  return <SiteSectionNavigation
    home={getHrefWithLocale(locale, "/")}
    navigationLabel={navigationLabel}
    items={items.map(([path, label]) => [getHrefWithLocale(locale, path), label])}
    contact={copy.contact}
  />;
}

import type { MetadataRoute } from "next";
import { notFound } from "next/navigation";
import { getDictionary, getLocaleHrefLang, isLocale, locales } from "@/lib/i18n";

export const dynamic = "force-static";
export const generateStaticParams = () => locales.map((locale) => ({ locale }));

export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  const { site, archives } = getDictionary(locale);
  const manifest: MetadataRoute.Manifest = {
    // Keep identity independent of the install language and current article.
    id: "/",
    scope: "/",
    start_url: `/${locale}/`,
    display: "standalone",
    lang: getLocaleHrefLang(locale),
    name: site.title,
    short_name: site.displayTitle,
    description: site.description,
    icons: [192, 512].map(size => ({
      src: `/app-icons/nelson-${size}.png`,
      sizes: `${size}x${size}`,
      type: "image/png",
    })),
    shortcuts: (["posts", "topics", "series"] as const).map(section => ({
      name: archives[section],
      url: `/${locale}/${section}/`,
    })),
  };
  return Response.json(manifest);
}

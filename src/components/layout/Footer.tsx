import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Mail } from "lucide-react";
import {
  SiFacebook,
  SiTiktok,
  SiWhatsapp,
} from "@icons-pack/react-simple-icons";
import { getStorefrontContent } from "@/lib/storefront-content-server";

export async function Footer() {
  const content = await getStorefrontContent();
  if (!content) return null;

  const { brand, footer } = content;

  return (
    <footer className="relative isolate overflow-hidden border-t border-orange-500/20 bg-[#070909]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(249,115,22,0.09),transparent_35%)]" />
      <div className="container-primezora relative">
        <div className="grid grid-cols-2 items-start gap-x-6 gap-y-8 py-8 sm:gap-x-10 sm:gap-y-9 sm:py-10 md:grid-cols-[1.25fr_0.75fr_0.85fr_1.35fr] md:gap-8 lg:gap-12 lg:py-12">
          <div className="col-span-2 min-w-0 border-b border-white/10 pb-6 md:col-span-1 md:border-0 md:pb-0">
            <Link href="/" aria-label={brand.name} className="inline-flex items-center">
              <span className="relative block h-12 w-44 overflow-hidden sm:h-14 sm:w-52">
                <Image
                  src={brand.logo}
                  alt={brand.logoAlt}
                  width={240}
                  height={240}
                  unoptimized
                  className="absolute left-0 top-[-66px] h-[190px] w-[190px] max-w-none object-contain sm:top-[-72px] sm:h-[210px] sm:w-[210px]"
                />
              </span>
            </Link>
            <p className="mt-2 max-w-xs text-xs leading-5 text-white/55">
              {brand.description}
            </p>
            <div className="mt-4 flex items-center gap-2">
              {footer.socials.map((social) => (
                <SocialLink
                  key={social.label}
                  label={social.label}
                  href={social.href}
                  icon={social.icon}
                />
              ))}
            </div>
          </div>

          <FooterColumn
            title={footer.quickLinksTitle}
            links={footer.quickLinks.filter(({ label }) => !isRemovedNavigationLink(label))}
          />
          <FooterColumn
            title="Support"
            links={footer.helpLinks.filter(({ label }) => !isRemovedNavigationLink(label))}
          />

          <div className="col-span-2 min-w-0 rounded-xl border border-white/10 bg-white/[0.025] p-4 sm:p-5 md:col-span-1 md:rounded-none md:border-0 md:bg-transparent md:p-0">
            <FooterHeading>{footer.updatesTitle}</FooterHeading>
            <p className="mt-2 max-w-64 text-xs leading-5 text-white/55">
              {footer.updatesDescription}
            </p>
            <div className="mt-4 flex h-11 max-w-md items-center rounded-lg border border-white/15 bg-black/30 pl-3 pr-1.5 transition focus-within:border-orange-500/60">
              <input
                type="email"
                aria-label={footer.updatesEmailPlaceholder}
                placeholder={footer.updatesEmailPlaceholder}
                className="min-w-0 flex-1 bg-transparent text-sm text-white/90 outline-none placeholder:text-white/40"
              />
              <button
                type="button"
                aria-label={footer.subscribeLabel}
                className="flex h-8 w-9 shrink-0 items-center justify-center rounded-md bg-orange-500 text-[#090909] transition hover:bg-orange-400"
              >
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-white/10 py-4 text-[11px] leading-5 text-white/45 sm:flex-row sm:items-center sm:justify-between">
          <p>{footer.copyright}</p>
          <p className="text-orange-400/80">{footer.tagline}</p>
        </div>
      </div>
    </footer>
  );
}

function isRemovedNavigationLink(label: string): boolean {
  const normalizedLabel = label.trim().toLowerCase();
  return normalizedLabel === "gaming" || normalizedLabel === "build your pc";
}

function FooterHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-display text-[11px] font-semibold uppercase tracking-[0.12em] text-white/85">
      {children}
    </h2>
  );
}

function FooterColumn({
  title,
  links,
}: {
  title: string;
  links: { label: string; href: string }[];
}) {
  return (
    <div className="min-w-0">
      <FooterHeading>{title}</FooterHeading>
      <ul className="mt-4 space-y-2.5">
        {links.map(({ label, href }) => (
          <li key={`${label}-${href}`}>
            <Link
              href={href}
              className="block text-xs leading-5 text-white/55 transition-colors hover:text-orange-400"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SocialLink({
  label,
  href,
  icon,
}: {
  label: string;
  href: string;
  icon: string;
}) {
  const isExternal = href.startsWith("https://");
  const iconElement = {
    Facebook: <SiFacebook size={11} />,
    TikTok: <SiTiktok size={11} />,
    WhatsApp: <SiWhatsapp size={11} />,
    Email: <Mail size={11} />,
  }[icon];

  if (!iconElement) {
    throw new Error(`Unknown storefront social icon: ${icon}`);
  }

  return (
    <a
      href={href}
      aria-label={label}
      title={label}
      target={isExternal ? "_blank" : undefined}
      rel={isExternal ? "noreferrer" : undefined}
      className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.025] text-white/65 transition hover:border-orange-500/30 hover:bg-orange-500/10 hover:text-orange-400"
    >
      {iconElement}
    </a>
  );
}

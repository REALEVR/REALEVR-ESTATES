import { Link } from "wouter";
import FxSwitch from "@/components/fx/FxSwitch";
import { useQuery } from "@tanstack/react-query";
import { WHATSAPP_NUMBERS, whatsAppLink, SOCIAL_LINKS } from "@/lib/siteLinks";
import logoPath from '../../assets/logo.webp';
import { Icon } from '@/components/ui/icon'
import { useHasBankSales } from "@/hooks/usePropertyData";

/** A quiet row of building silhouettes along the footer's top edge: the buildings the site is about, in the footer's own tone. */
function Skyline() {
  const blocks: Array<[number, number, number]> = [[0,34,26],[26,56,22],[48,40,30],[78,72,24],[102,48,28],[130,62,20],[150,36,34],[184,80,22],[206,52,30],[236,44,26],[262,68,24],[286,38,32],[318,76,20],[338,50,28],[366,42,30],[396,64,24],[420,34,34],[454,70,22],[476,46,28],[504,58,26]];
  return (
    <svg className="pointer-events-none absolute inset-x-0 top-0 h-16 w-full -translate-y-full text-[hsl(235_30%_12%)]" viewBox="0 0 530 80" preserveAspectRatio="none" aria-hidden="true">
      {blocks.map(([x, h, w], i) => (
        <rect key={i} x={x} y={80 - h} width={w} height={h} fill="currentColor" />
      ))}
      <rect x="0" y="79" width="530" height="1" fill="currentColor" />
    </svg>
  );
}

/** Links to the countries and cities that really have homes listed (and only those). */
function PlaceLinks() {
  const { data } = useQuery<Array<{ slug: string; name: string; count: number; cities: Array<{ slug: string; name: string }> }>>({
    queryKey: ["/api/places"],
    staleTime: 5 * 60 * 1000,
  });
  const places = (data ?? []).slice(0, 6);
  if (places.length === 0) return null;
  return (
    <>
      <h3 className="font-display text-base mb-4 mt-6 text-foreground">Homes in</h3>
      <ul className="space-y-1 text-sm text-muted-foreground [&_a]:inline-block [&_a]:py-1.5">
        {places.map((p) => (
          <li key={p.slug}>
            <Link href={`/homes/${p.slug}`} className="hover:text-accent transition-colors">{p.name}</Link>
            {p.cities[0] && (
              <>
                {" · "}
                <Link href={`/homes/${p.slug}/${p.cities[0].slug}`} className="hover:text-accent transition-colors">{p.cities[0].name}</Link>
              </>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export default function Footer() {
  const hasBankSales = useHasBankSales();
  const currentYear = new Date().getFullYear();

  return (
    // pb-[var(--mobile-tabbar-h)] on mobile: MobileTabBar.tsx is `fixed
    // bottom-0`, so without this the footer's own last row (the social
    // icons/copyright line right below) has nowhere left to scroll to —
    // it sits permanently behind the tab bar instead of above it. See
    // index.css's --mobile-tabbar-h doc comment for why this exact value,
    // not a guessed one, is what actually clears it on notched phones too.
    <footer className="surface-invert relative border-t border-border pb-[var(--mobile-tabbar-h)] md:pb-0">
    <Skyline />
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-10 pb-10">
          <div className="md:col-span-2">
            <img src={logoPath} alt="RealEVR Estates Logo" height={48} loading="lazy" decoding="async" className="h-12 w-auto mb-4 brightness-0 invert" />
            <p className="text-sm text-muted-foreground max-w-xs leading-relaxed">
              {hasBankSales
                ? "Immersive virtual tours for rentals, BnBs, homes for sale, and bank auction properties across Africa."
                : "Immersive virtual tours for rentals, BnBs and homes for sale across Africa."}
            </p>
          </div>

          <div>
            <h3 className="font-display text-base mb-4 text-foreground">RealEVR Estates</h3>
            <ul className="space-y-1 text-sm text-muted-foreground [&_a]:inline-block [&_a]:py-1.5">
              <li><Link href="/about" className="hover:text-accent transition-colors">About Us</Link></li>
              <li><Link href="/partners" className="hover:text-accent transition-colors">Partners</Link></li>
              <li><Link href="/how-it-works" className="hover:text-accent transition-colors">How It Works</Link></li>
              <li><Link href="/careers" className="hover:text-accent transition-colors">Careers</Link></li>
              <li><Link href="/investors" className="hover:text-accent transition-colors">Investors</Link></li>
              <li><Link href="/news" className="hover:text-accent transition-colors">News</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-base mb-4 text-foreground">Discover</h3>
            <ul className="space-y-1 text-sm text-muted-foreground [&_a]:inline-block [&_a]:py-1.5">
              <li><Link href="/#featured" className="hover:text-accent transition-colors">Virtual Tours</Link></li>
              <li><Link href="/featured-properties" className="hover:text-accent transition-colors">Featured Properties</Link></li>
              <li><Link href="/properties" className="hover:text-accent transition-colors">Building Types</Link></li>
              <li><Link href="/off-plan" className="hover:text-accent transition-colors">Off-plan Projects</Link></li>
              <li><Link href="/map" className="hover:text-accent transition-colors">Map Search</Link></li>
              <li><Link href="/areas" className="hover:text-accent transition-colors">Neighbourhood Guides</Link></li>
              <li><Link href="/rentrail" className="hover:text-accent transition-colors">Pay Rent (RentRail)</Link></li>
              <li><Link href="/recommend-a-place" className="hover:text-accent transition-colors">Recommend Your Building</Link></li>
            </ul>
            <PlaceLinks />
            <h3 className="font-display text-base mb-4 mt-6 text-foreground">Hosting</h3>
            <ul className="space-y-1 text-sm text-muted-foreground [&_a]:inline-block [&_a]:py-1.5">
              <li><Link href="/admin/properties" className="hover:text-accent transition-colors">Add Your Property</Link></li>
              <li><Link href="/list-your-property" className="hover:text-accent transition-colors">List a Property Free</Link></li>
              <li><Link href="/developers" className="hover:text-accent transition-colors">API &amp; Embeds for Partners</Link></li>
              <li><Link href="/ai-assistants" className="hover:text-accent transition-colors">Use in Claude &amp; ChatGPT</Link></li>
              <li><Link href="/promotions" className="hover:text-accent transition-colors">Promote in Your Country</Link></li>
                            <li><Link href="/host-responsibly" className="hover:text-accent transition-colors">Host Responsibly</Link></li>
              <li><Link href="/how-it-works" className="hover:text-accent transition-colors">How Listing Works</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-base mb-4 text-foreground">Support</h3>
            <ul className="space-y-1 text-sm text-muted-foreground [&_a]:inline-block [&_a]:py-1.5">
              <li><Link href="/help" className="hover:text-accent transition-colors">Help Center</Link></li>
              <li><Link href="/contact" className="hover:text-accent transition-colors">Contact Us</Link></li>
              <li><Link href="/trust-safety" className="hover:text-accent transition-colors">Trust &amp; Safety</Link></li>
              <li><Link href="/guides" className="hover:text-accent transition-colors">Guides</Link></li>
              <li><Link href="/compare" className="hover:text-accent transition-colors">Compare Sites</Link></li>
            </ul>
          </div>
        </div>

        <div className="border-t border-border pt-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center space-x-4">
            {/* Facebook and X are real, live accounts (SOCIAL_LINKS in
                lib/siteLinks.ts) and render as real clickable links.
                Instagram/Pinterest have no account yet — those two still
                render as inert, slightly faded "Coming soon" buttons rather
                than a plain `<a href="#">`, which looks clickable and
                silently jumps to the top of the page when tapped, reading
                as broken rather than "not live yet." Swap SOCIAL_LINKS'
                value the moment either account exists — no change needed
                here, this already renders a real link for any key whose
                URL isn't "#". */}
            {([
              ['facebook', 'facebook-f'],
              ['twitter', 'twitter'],
              ['instagram', 'instagram'],
              ['pinterest', 'pinterest-p'],
            ] as const).map(([key, icon]) => {
              const href = SOCIAL_LINKS[key];
              if (href === "#") {
                return (
                  <button
                    key={key}
                    type="button"
                    disabled
                    title="Coming soon"
                    aria-label={`${key.charAt(0).toUpperCase()}${key.slice(1)} — coming soon`}
                    className="w-9 h-9 flex items-center justify-center rounded-full bg-muted text-muted-foreground/50 cursor-not-allowed"
                  >
                    <Icon name={icon} className="text-sm" />
                  </button>
                );
              }
              return (
                <a
                  key={key}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`${key.charAt(0).toUpperCase()}${key.slice(1)}`}
                  aria-label={`${key.charAt(0).toUpperCase()}${key.slice(1)}`}
                  className="w-9 h-9 flex items-center justify-center rounded-full bg-muted text-muted-foreground hover:bg-primary hover:text-primary-foreground transition-colors"
                >
                  <Icon name={icon} className="text-sm" />
                </a>
              );
            })}
            {WHATSAPP_NUMBERS.map((agent) => (
              <a
                key={agent.number}
                href={whatsAppLink(agent.number)}
                target="_blank"
                rel="noopener noreferrer"
                title={`WhatsApp ${agent.label}`}
                className="w-9 h-9 flex items-center justify-center rounded-full bg-muted text-muted-foreground hover:bg-[#25D366] hover:text-white transition-colors"
              >
                <Icon name="whatsapp" className="text-sm" />
              </a>
            ))}
          </div>

          <div className="text-muted-foreground text-sm text-center [&_a]:inline-block [&_a]:px-1 [&_a]:py-1.5">
            &copy; {currentYear} RealEVR Estates, Inc. All rights reserved.
            <span className="mx-2">·</span>
            <Link href="/privacy" className="hover:text-accent hover:underline">Privacy</Link>
            <span className="mx-2">·</span>
            <Link href="/terms" className="hover:text-accent hover:underline">Terms</Link>
            <span className="mx-2">·</span>
            <Link href="/cookies" className="hover:text-accent hover:underline">Cookies</Link>
            <span className="mx-2">·</span>
            <Link href="/refund-policy" className="hover:text-accent hover:underline">Refund Policy</Link>
            <span className="mx-2">·</span>
            <Link href="/auction-terms" className="hover:text-accent hover:underline">Auction Terms</Link>
            <span className="mx-2">·</span>
            <Link href="/bidder-vetting" className="hover:text-accent hover:underline">Bidder Vetting</Link>
            <span className="mx-2">·</span>
            <FxSwitch />
            <span className="mx-2">·</span>
            <Link href="/fees" className="hover:text-accent hover:underline">Fees</Link>
            <span className="mx-2">·</span>
            <Link href="/data-rights" className="hover:text-accent hover:underline">Your data rights</Link>
            <span className="mx-2">·</span>
            <Link href="/legal" className="hover:text-accent hover:underline">Legal</Link>
            <span className="mx-2">·</span>
            <Link href="/sitemap.xml" className="hover:text-accent hover:underline">Sitemap</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

import { lazy, Suspense, useState } from 'react'
import { Link, useLocation } from 'wouter'
import { useAuth } from '@/hooks/use-auth'
const AuthModal = lazy(() => import('@/components/auth/AuthModal'))
import LiquidGlass from '@/components/fx/LiquidGlass'
import { Compass, Heart, PlusCircle, Receipt, UserCircle2 } from 'lucide-react'
import { useSavedHomes } from '@/lib/saved-homes'

/**
 * Phone bottom bar: five equal, plainly labelled places, like the apps people already
 * know. Every one is a page that exists today. The active tab is ink with a small gold
 * mark above it; the rest are quiet. md:hidden: desktop has all of this in the header.
 *
 * Simple-mode pass: "Homes" became "Saved" (the heart now keeps homes, see
 * lib/saved-homes.ts). Every kind of home is still one tap away from Explore's chips,
 * the search box and the menu, so nothing was lost by the swap.
 */
const TABS = [
    { href: '/', label: 'Explore', icon: Compass, match: (p: string) => p === '/' || p.startsWith('/homes') || p.startsWith('/properties') || p.startsWith('/property') },
    { href: '/saved', label: 'Saved', icon: Heart, match: (p: string) => p.startsWith('/saved') },
    { href: '/list-your-property', label: 'List free', icon: PlusCircle, match: (p: string) => p.startsWith('/list-your-property') },
    { href: '/rentrail', label: 'Pay rent', icon: Receipt, match: (p: string) => p.startsWith('/rentrail') },
] as const

export default function MobileTabBar() {
    const [location] = useLocation()
    const { user } = useAuth()
    const [authModalOpen, setAuthModalOpen] = useState(false)
    const isProfileActive = location.startsWith('/profile')
    const { count: savedCount } = useSavedHomes()

    return (
        <>
            <LiquidGlass
                as="nav"
                radius={28}
                className="fx-dock md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border bg-background/95 backdrop-blur-xl"
                style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
                aria-label="Primary"
            >
                <div className="grid h-16 grid-cols-5 items-stretch">
                    {TABS.map((tab) => (
                        <TabLink
                            key={tab.href}
                            {...tab}
                            active={tab.match(location)}
                            badge={tab.href === '/saved' && savedCount > 0 ? savedCount : undefined}
                        />
                    ))}
                    {user ? (
                        <TabLink href="/profile" label="Profile" icon={UserCircle2} active={isProfileActive} />
                    ) : (
                        <button type="button" onClick={() => setAuthModalOpen(true)} className={tabClass(false)}>
                            <UserCircle2 className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                            <span className="text-xs font-medium">Sign in</span>
                        </button>
                    )}
                </div>
            </LiquidGlass>

            {authModalOpen && (
                <Suspense fallback={null}>
                    <AuthModal open={authModalOpen} onOpenChange={setAuthModalOpen} />
                </Suspense>
            )}
        </>
    )
}

const tabClass = (active: boolean) =>
    `relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors active:scale-95 ${
        active ? 'text-foreground' : 'text-muted-foreground'
    }`

function TabLink({
    href,
    label,
    icon: Icon,
    active,
    badge,
}: {
    href: string
    label: string
    icon: typeof Compass
    active: boolean
    badge?: number
}) {
    return (
        <Link href={href} className={tabClass(active)} aria-current={active ? 'page' : undefined}>
            {active && <span className="absolute top-0 h-[3px] w-8 rounded-b-full bg-[hsl(var(--gold))]" aria-hidden="true" />}
            <span className="relative">
                <Icon className="h-6 w-6" strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
                {badge !== undefined && (
                    <span className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-[hsl(var(--gold))] px-1 text-[10px] font-bold leading-none text-[hsl(var(--gold-foreground))]">
                        {badge > 99 ? '99+' : badge}
                        <span className="sr-only"> saved</span>
                    </span>
                )}
            </span>
            <span className={`text-xs ${active ? 'font-semibold' : 'font-medium'}`}>{label}</span>
        </Link>
    )
}

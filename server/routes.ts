import type { Express, Request, Response, NextFunction } from 'express'
import { createServer, request, type Server } from 'http'
import { storage } from './storage'
import { setupAuth } from './auth'
import { z } from 'zod'
import fetch from 'node-fetch'
import path from 'path'
import { getTourConfig } from './tour-config'
import { inferListingCountry, isAfricanCountry } from '../shared/africa'
import { presentListings, withTidyListings } from './place-listings'
import { listingProblems, tidyListing, tidyListingLocation, tidyListingTitle } from '../shared/listing-text'
import { placePagePaths, populatedPlaces } from './place-pages'
import { areaPagePaths, buildAreas } from '../shared/areas'
import { NOINDEX_HEADER_VALUE, hasLiveBankSales, partnerCountryHasContent, partnerCountryParam } from './thin-pages'
import * as dropboxStorage from './dropbox-storage'
import { request as request7 } from 'undici'

import fs from 'fs'
import { registerImageResizeRoute } from './image-resize'
import { canManageProperty, isSafeTourUrl, stripAdminOnlyFields } from './lib/security'
import { createTablesIfNotExist, DynamoDBUtils, TABLES, toNumericId, toStringId } from './dynamodb'
import { parsePropertyIdList } from './lib/property-ids'

import {
    uploadPropertyImage,
    handleUploadErrors,
    setupStaticFileRoutes,
    presignTourZipUpload,
    completeTourZipMultipartUpload,
    abortTourZipMultipartUpload,
    processTourFromS3,
    sseTourProgress,
} from './upload'
import { registerRoomCaptureRoutes } from './room-capture'
import { registerAfconHostRoutes } from './afcon-hosts'
import { hasCoverPhoto, checkCoverPhoto, geminiVisionCheck } from './photo-rules'
import { registerPaymentGateWayForApp } from './payment/payment-new'
import {
    buildRobotsTxt,
    buildSitemapXml,
    getCanonicalBaseUrl,
    getStaticSitemapEntries,
    propertyToSitemapEntry,
    isValidSitemapPropertyId,
} from './sitemap'
import { registerIndexNowKeyRoute, startIndexNowSubmitter } from './indexnow'
import { registerCrawlerRoutes } from './crawler-pages'
import { registerAiDiscoveryRoutes } from './ai-discovery'
import { registerAndroidAppRoutes } from './android-app'
import notificationRoutes from './routes/notifications'
import reviewRoutes from './routes/reviews'
import aiRoutes from './routes/ai'
import { getAllReviews } from './models/Review'
import { runDepositReminders, runViewingReminders, postDailyUpdate } from './cron/index'

// GENE Platform — additive scaffolding (see docs/GENE_PLATFORM.md)
import { registerGeneChatRoutes } from './gene/chat'
import { registerKevinVoiceRoutes } from './gene/kevin-voice'
import { registerVoiceLabRoutes } from './gene/voice-lab'
import { registerKevinSttRoutes } from './gene/kevin-stt'
import { registerKevinKnowledgeRoutes } from './gene/kevin-knowledge'
import { registerTourHealthRoutes, scheduleTourHealthAtStartup } from './gene/tour-health'
import { registerAuctionRoutes, startAuctionService } from './gene/auctions'
import { registerPaymentSettingsRoutes } from './gene/payment-settings'
import { countriesWithPublicPartners, registerPartnerProgramRoutes, startPartnerProgramService } from './gene/partner-program'
import { registerCryptoBuyRoutes } from './gene/crypto-buy'
import { registerUsdRateRoutes } from './fx/usd-rates'
import { startOwnerAssistantService } from './gene/owner-assistant'
import { registerDataRequestRoutes } from './gene/data-requests'
import { programForAllCountries } from '../shared/partner-program'
import { worldCountryByParam } from '../shared/world'
import { registerGeneIngestionRoutes } from './gene/ingestion'
import { registerGeneAnalyticsRoutes } from './gene/analytics'
import { registerGeneLearningLoopRoutes } from './gene/learning-loop'
import { registerDataPartnershipsRoutes } from './gene/data-partnerships'
import { registerListingsApiRoutes } from './gene/listings-api'
import { registerWhatsappRoutes } from './gene/whatsapp'
import { registerDataQualityRoutes } from './gene/data-quality'
import { registerPaymentsCoreRoutes } from './gene/payments-core'
import { notifyAdminsEverywhere } from './gene/admin-notify'
import { registerAnalyticsExportRoutes } from './gene/analytics-export'
import { registerAgentPortfolioRoutes } from './gene/agent-portfolio'
import { registerBtcPaymentsRoutes } from './gene/btc-payments'
import { registerInvestorAnalyticsRoutes } from './gene/investor-analytics'
import { registerListingsLifecycleRoutes } from './gene/listings-lifecycle'
import { registerContentPromotionRoutes } from './gene/content-promotion'
import { registerSupportRoutes } from './gene/support'
import { registerInfraHealthRoutes } from './gene/infra-health'
import { registerQaSecurityRoutes } from './gene/qa-security'
import { registerBtcQrRoutes } from './gene/btc-qr'
import { registerSlackBridgeRoutes } from './gene/slack-bridge'
import { registerAgentWhatsappOnboardingRoutes } from './gene/agent-whatsapp-onboarding'
import { registerTourAccessPassRoutes, issuePass } from './gene/tour-access-pass'
import { registerSimilarPropertiesPassRoutes } from './gene/similar-properties-pass'
import { registerPersonalAgentRoutes } from './gene/personal-agent'
import { registerKevinAlertRoutes } from './gene/kevin-alerts'
import { registerAfricaMediaFeedRoutes } from './gene/africa-media-feed'
import { registerAiWorkforceRoutes } from './gene/ai-workforce'
import { registerReferralRewardsRoutes } from './gene/referral-rewards'
import { registerListingEarningsRoutes, recordListingEarning } from './gene/listing-earnings'
import { registerBuildingRecommendationRoutes } from './gene/building-recommendations'
import { registerBnbBookingRoutes, recordBnbBooking } from './gene/bnb-bookings'
import { registerWhatsappConciergeRoutes } from './gene/whatsapp-concierge'
import { registerMessagingRoutes } from './gene/messaging'
import { registerLandlordHubRoutes } from './gene/landlord-hub'
import { registerMagicLoginRoutes } from './gene/magic-login'
import { registerSelfServeListingRoutes } from './gene/self-serve-listing'
import { registerWhatsappGrowthRoutes } from './gene/whatsapp-growth'
import { registerBoostPlacementRoutes, getActiveBoostsSortedByAmount } from './gene/boost-placement'
import { registerListingTrustRoutes } from './gene/listing-trust'
import { registerListingPhotoRoutes } from './gene/listing-photos'
import { registerRumRoutes } from './gene/rum'
import { registerCountrySpotRoutes, startCountrySpotService } from './gene/country-spots'
import { registerSuccessFeeRoutes } from './gene/success-fee'
import { registerTourProductionBookingRoutes } from './gene/tour-production-booking'
import { registerLeadMeteringRoutes } from './gene/lead-metering'
import { registerTenantConsentRoutes } from './gene/tenant-consent'
import { registerGoogleAuthRoutes } from './gene/google-auth'
import { registerUserAnalyticsRoutes } from './gene/user-analytics'
import { registerBroadcastRoutes } from './gene/broadcast'
import { registerWebPushRoutes } from './gene/web-push'
import { registerRentRailRoutes, getIotecCollection, getIotecAccessToken } from './gene/rentrail'
import { readCollection, writeCollection } from './gene/store'
import { registerPayoutPhoneRoutes } from './gene/payout-phone'
import { registerPropertyVideoRoutes } from './property-video'
import { registerPromoVideoRoutes } from './promo-video'
import { registerReelRoutes } from './reels'
import { registerAgentContentRoutes } from './agent-content'
import { registerPromoDeliveryRoutes, deliverPromoSoon } from './promo-delivery'
import { registerPublicApiRoutes } from './public-api'
import { requireStrictAdmin } from './gene/admin-guard'

// Middleware to check if user is an admin or property manager
const adminMiddleware = (req: Request, res: Response, next: NextFunction) => {
    if (!req.isAuthenticated()) {
        return res.status(401).json({ message: 'Not authenticated' })
    }

    const user = req.user
    // Same free-agent allowlist subscriptionMiddleware checks below (see
    // getFreeAgentEmails' own doc comment) - this gate guards the tour ZIP
    // upload, the agent's own property list, and other /api/agent/* and
    // /api/admin/* routes, so an account on that list needs to clear THIS
    // check too, not just the subscription one, or it still gets stuck
    // (a role still at 'normal' fails the role check below regardless of
    // any subscription state).
    if (user.email && getFreeAgentEmails().includes(user.email.toLowerCase())) {
        return next()
    }
    if (!user.role || (user.role !== 'admin' && user.role !== 'agent')) {
        return res.status(403).json({ message: 'Unauthorized. Admin or agent role required.' })
    }

    next()
}

/**
 * The payment gateway's access token lives on the server only. The browser used to be handed the real token
 * (POST /api/payment/iotec/token) and send it back on every call, which let anyone who asked for one use RealEVR's
 * gateway account directly. Now the browser gets a placeholder and the server adds the real token itself.
 */
let iotecTokenCache: { token: string; expiresAt: number } | null = null
async function serverIotecToken(): Promise<string> {
    if (iotecTokenCache && iotecTokenCache.expiresAt > Date.now() + 30_000) return iotecTokenCache.token
    if (!process.env.IOTEC_CLIENT_ID || !process.env.IOTEC_CLIENT_SECRET) throw new Error('Payment gateway not configured')
    const response = await fetch('https://id.iotec.io/connect/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: process.env.IOTEC_CLIENT_ID, client_secret: process.env.IOTEC_CLIENT_SECRET, grant_type: 'client_credentials' }),
    })
    const data = (await response.json()) as { access_token?: string; expires_in?: number }
    if (!data.access_token) throw new Error('The payment gateway did not return a token')
    iotecTokenCache = { token: data.access_token, expiresAt: Date.now() + Math.max(60, data.expires_in ?? 600) * 1000 }
    return data.access_token
}

/**
 * Admin or agent AND the listing's owner (or an administrator). adminMiddleware alone only checks the role, so any agent could
 * upload to, or replace the tour of, any other agent's listing. The id must be numeric and the listing must exist.
 */
const ownerOrAdminOfProperty = async (req: Request, res: Response, next: NextFunction) => {
    adminMiddleware(req, res, async (err?: any) => {
        if (err) return next(err)
        try {
            const raw = req.params.propertyId ?? req.params.id
            // The id ends up in file paths (uploads/tours/property_<id>_...), so only plain numbers are accepted,
            // and the listing must exist: an unknown id used to be let through, which opened path tricks.
            if (!raw || !/^\d{1,15}$/.test(String(raw))) {
                return res.status(400).json({ message: 'Invalid listing id.' })
            }
            const property = await storage.getProperty(toNumericId(raw))
            if (!property) {
                return res.status(404).json({ message: 'Listing not found.' })
            }
            if (!canManageProperty(req.user as any, property)) {
                return res.status(403).json({ message: 'You can only change your own listings.' })
            }
            next()
        } catch (e) {
            next(e)
        }
    })
}


// Accounts that upload properties fully free, on the platform owner's own
// behalf, regardless of whatever role/subscription state happens to be
// stored for them — the admin-clickable "Grant free access" toggle
// (PATCH /api/users/:id/complimentary-access) sets that state correctly
// too, but this is the guarantee that holds even if that click never
// happened, or the account started out role: 'normal' (which the checks
// below block outright, before subscriptionStatus is even considered).
// Comma-separated, overridable via FREE_AGENT_EMAILS without a code change.
const DEFAULT_FREE_AGENT_EMAILS = ['tukeibog@gmail.com']
function getFreeAgentEmails(): string[] {
    const raw = process.env.FREE_AGENT_EMAILS
    if (!raw) return DEFAULT_FREE_AGENT_EMAILS
    const parsed = raw.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
    return parsed.length ? parsed : DEFAULT_FREE_AGENT_EMAILS
}

// Listing is free for everyone (owners, brokers, agents, BnB hosts): this gate only requires a signed-in account.
// A plain 'normal' account that lists something becomes a lister ('agent', plan 'free') so the upload and
// dashboard routes, which need that role, work for it too.
const subscriptionMiddleware = async (req: Request, res: Response, next: NextFunction) => {
    if (!req.isAuthenticated()) {
        return res.status(401).json({ message: 'Sign in to list a property. It is free.' })
    }
    const user = req.user as any
    if (user.role === 'normal' || !user.role) {
        try {
            await storage.updateUser(user.id, { role: 'agent', membershipPlan: 'free' } as any)
            user.role = 'agent'
            user.membershipPlan = 'free'
        } catch (e) {
            return next(e)
        }
    }
    next()
}

// Middleware to disable caching for API responses
const noCacheMiddleware = (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
    res.setHeader('Pragma', 'no-cache')
    res.setHeader('Expires', '0')
    res.setHeader('Surrogate-Control', 'no-store')
    next()
}

// A landlord/agent marking a property "unavailable" (PropertyManager.tsx's
// toggle, PATCH /api/properties/:id below) should make it disappear from
// every public-facing display - listings, search, featured/popular/recent,
// the sitemap - WITHOUT touching the database record itself, so flipping it
// back to available later needs nothing more than that same toggle. Only an
// authenticated admin/agent viewing their own management dashboard
// (PropertyManager.tsx / VirtualTourManager.tsx - both of which hit this
// very same GET /api/properties endpoint) still sees unavailable
// properties, since they're the ones who'd need to find one to reactivate.
function isPubliclyVisibleProperty(property: { isAvailable?: boolean | null }): boolean {
    return property.isAvailable !== false
}
function canViewUnavailableProperties(req: Request): boolean {
    const role = (req.isAuthenticated() && (req.user as any)?.role) || null
    return role === 'admin' || role === 'agent'
}

export async function registerRoutes(app: Express): Promise<Server> {
    /**
     * IoTec Payments
     */

    // Setup authentication routes
    setupAuth(app)

    // GET /api/places: the countries and cities with homes listed, with counts (footer links, "homes in ..." pages).
    app.get('/api/places', async (_req, res) => {
        try {
            const properties = (await storage.getAllProperties()).filter(isPubliclyVisibleProperty)
            res.set('Cache-Control', 'public, max-age=300').json(populatedPlaces(properties))
        } catch {
            res.status(500).json({ message: 'Failed to load places' })
        }
    })

    // GET /api/areas: the neighbourhoods named in listings' own locations, with facts counted from those listings (area guides, map search).
    app.get('/api/areas', async (_req, res) => {
        try {
            const properties = (await storage.getAllProperties()).filter(isPubliclyVisibleProperty)
            res.set('Cache-Control', 'public, max-age=300').json(buildAreas(properties))
        } catch (error) {
            console.error('[areas] Failed to build areas:', error)
            res.status(500).json({ message: 'Failed to load areas' })
        }
    })

    // Every public page we want found: the sitemap and the IndexNow submitter both use this list.
    async function publicSitemapEntries() {
        const base = getCanonicalBaseUrl()
        const properties = (await storage.getAllProperties()).filter(isPubliclyVisibleProperty)
        // The bank-sales list is only worth indexing once it has an auction on it.
        const showBankSales = hasLiveBankSales(properties)
        const staticEntries = getStaticSitemapEntries(base).filter((e) => showBankSales || !e.loc.endsWith('/bank-sales'))
        const propertyEntries = properties.filter((p) => isValidSitemapPropertyId(p.id)).map((p) =>
            propertyToSitemapEntry(base, {
                id: p.id,
                title: p.title || 'Property',
                imageUrl: p.imageUrl || '',
            })
        )
        // One page per country and city that really has homes (populatedPlaces leaves empty ones out).
        const placeEntries = placePagePaths(populatedPlaces(properties)).map((path) => ({
            loc: `${base}${path}`,
            changefreq: 'daily',
            priority: '0.8',
        }))
        // One guide per neighbourhood that really has homes (/areas/uganda/kyanja).
        const areaEntries = areaPagePaths(buildAreas(properties)).map((path) => ({ loc: `${base}${path}`, changefreq: 'daily', priority: '0.7' }))
        // The partner programme has a page for every country, but only the ones with partners or homes have anything of
        // their own to say; the other couple of hundred are near-copies and stay out of the sitemap (see server/thin-pages.ts).
        const partnerCountries = countriesWithPublicPartners()
        const homeCountries = new Set(populatedPlaces(properties).map((c) => c.code))
        const partnerEntries = programForAllCountries()
            .filter((c) => partnerCountryHasContent(c.code, partnerCountries, homeCountries))
            .map((c) => ({ loc: `${base}/become-a-partner/${c.slug}`, changefreq: 'monthly', priority: '0.4' }))
        return [...staticEntries, ...placeEntries, ...areaEntries, ...partnerEntries, ...propertyEntries]
    }

    app.get('/sitemap.xml', async (_req, res) => {
        try {
            const xml = buildSitemapXml(await publicSitemapEntries())
            res.setHeader('Content-Type', 'application/xml; charset=utf-8')
            res.setHeader('Cache-Control', 'public, max-age=600')
            res.send(xml)
        } catch (error) {
            console.error('[sitemap] Failed to generate sitemap.xml:', error)
            res.status(500).type('text/plain').send('Sitemap temporarily unavailable')
        }
    })

    // Instant-crawl for Bing/Yandex & co. (see server/indexnow.ts); proof of ownership is this key file.
    registerIndexNowKeyRoute(app, getCanonicalBaseUrl)
    startIndexNowSubmitter(getCanonicalBaseUrl, async () => (await publicSitemapEntries()).map((e) => e.loc))

    // Google AdSense requires /ads.txt to name the publisher (ADSENSE_PUBLISHER_ID=pub-1234567890123456). Without it set, no file.
    app.get('/ads.txt', (_req, res, next) => {
        const pub = (process.env.ADSENSE_PUBLISHER_ID || '').trim().replace(/^ca-/, '')
        if (!/^pub-\d{10,20}$/.test(pub)) return next()
        res.type('text/plain; charset=utf-8').set('Cache-Control', 'public, max-age=86400').send(`google.com, ${pub}, DIRECT, f08c47fec0942fa0\n`)
    })

    app.get('/robots.txt', (_req, res) => {
        const base = getCanonicalBaseUrl()
        res.type('text/plain; charset=utf-8')
        res.setHeader('Cache-Control', 'public, max-age=86400')
        res.send(buildRobotsTxt(base))
    })

    // Google Search Console, "HTML file" ownership check: set GOOGLE_SITE_VERIFICATION_FILE to the file name Google gives
    // you (e.g. google1234abcd.html) and it is served here. The meta-tag method uses GOOGLE_SITE_VERIFICATION instead
    // (see server/crawler-pages.ts). Both are described in docs/SEO_PLAYBOOK.md.
    app.get(/^\/(google[a-z0-9]+)\.html$/, (req, res, next) => {
        const want = (process.env.GOOGLE_SITE_VERIFICATION_FILE || '').trim().replace(/\.html$/, '')
        if (!want || req.params[0] !== want) return next()
        res.type('text/html').send(`google-site-verification: ${want}.html`)
    })

    // Finished HTML for crawlers (search engines, AI crawlers, link-preview bots) that
    // don't run the SPA's JavaScript. No-ops for everyone else. See
    // server/crawler-pages.ts for why this exists.
    // Thin pages stay open to people but ask search engines not to index them (server/thin-pages.ts). Runs before the
    // crawler pages and the app, so the header goes out with whichever of them answers.
    app.use(async (req: Request, res: Response, next: NextFunction) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next()
        try {
            const param = partnerCountryParam(req.path)
            if (param !== null) {
                const country = worldCountryByParam(param)
                const properties = (await storage.getAllProperties()).filter(isPubliclyVisibleProperty)
                const homeCountries = new Set(populatedPlaces(properties).map((c) => c.code))
                if (!country || !partnerCountryHasContent(country.code, countriesWithPublicPartners(), homeCountries)) res.set('X-Robots-Tag', NOINDEX_HEADER_VALUE)
            } else if (req.path.replace(/\/+$/, '') === '/bank-sales') {
                const properties = (await storage.getAllProperties()).filter(isPubliclyVisibleProperty)
                if (!hasLiveBankSales(properties)) res.set('X-Robots-Tag', NOINDEX_HEADER_VALUE)
            }
        } catch (err) {
            // Never block a page over this; it just goes out without the header.
            console.error('[thin-pages] could not check page content:', err)
        }
        next()
    })
    registerCrawlerRoutes(app, withTidyListings(storage))

    // Open listings API and MCP server, so AI assistants can search the platform and send people to it (docs/AI_DISCOVERY.md).
    registerAiDiscoveryRoutes(app, withTidyListings(storage))
    registerAndroidAppRoutes(app)

    // Apply no-cache middleware to all API routes
    app.use('/api', noCacheMiddleware)

    /**
     *Used to Payment token;
     */

    app.post('/api/payment/iotec/token', async (_req: any, res: any) => {
        try {
            // This gates every rental/BnB virtual-tour view (see
            // TourPaymentModal.tsx) - without these two set, every attempt
            // to pay to view a tour fails here, which from a visitor's side
            // just looks like "the tour won't open." Checked explicitly
            // (rather than letting `undefined` silently get URL-encoded as
            // the literal string "undefined" and sent to iotec's real
            // token endpoint) so that failure shows up clearly in logs
            // instead of as a cryptic downstream auth error.
            if (!process.env.IOTEC_CLIENT_ID || !process.env.IOTEC_CLIENT_SECRET) {
                console.error('[payment/iotec] IOTEC_CLIENT_ID / IOTEC_CLIENT_SECRET not configured - tour-viewing payments cannot succeed')
                return res.status(503).json({ error: 'Payment gateway not configured' })
            }
            // The browser does not get the gateway's real token (see serverIotecToken). It gets a placeholder so the existing
            // payment screens keep working unchanged; the server swaps in the real token on /collect and /status.
            return res.status(200).json({ access_token: 'server-managed', token_type: 'Bearer', expires_in: 600 })
        } catch (err) {
            console.error(err)
            res.status(500).json({ error: 'Failed to fetch token' })
        }
    })
    app.get('/api/payment/iotec/wallet-b', requireStrictAdmin, async (req: any, res: any) => {
        interface IWalletResponse {
            currency: string
            id: string
            partnerId: string
            name: string
            actualBalance: number
        }

        try {
            console.log('Will-Fetch-Wallet-balance-Server')

            const access_token = await serverIotecToken()

            const walletId = process.env.IOTEC_WALLET_ID

            if (!walletId) {
                return res.status(500).json({ error: 'Wallet ID not configured' })
            }

            console.log('Current-wallet-id-used', walletId)

            const response = await fetch(`https://pay.iotec.io/api/wallet-balance/${walletId}`, {
                method: 'GET',
                headers: {
                    Authorization: `Bearer ${access_token}`,
                    'Content-Type': 'application/json',
                },
            })

            if (!response.ok) {
                return res.status(response.status).json({
                    error: 'Failed to fetch wallet balance',
                    details: await response.text(),
                })
            }

            const data = (await response.json()) as IWalletResponse
            console.log('Will-Fetch-Wallet-balance-data', data)

            if (data.actualBalance === undefined) {
                return res.status(502).json({ error: 'Unexpected response from payment provider' })
            }

            return res.json({ walletBalance: data.actualBalance })
        } catch (error: any) {
            console.error('Wallet balance error:', error)
            return res.status(500).json({
                error: 'Internal server error',
                message: error?.message ?? 'Unknown error',
            })
        }
    })

    /**
     * Get the transaction Status
     */
    app.get('/api/payment/iotec/status', async (req: any, res: any) => {
        // FIX 1: Read from req.query, not req.body — GET requests have no body
        const { transactionId } = req.query

        // FIX 2: Validate the required param before hitting the upstream API (the gateway token is added here, server side)
        if (!transactionId || !/^[A-Za-z0-9_-]{8,80}$/.test(String(transactionId))) {
            return res.status(400).json({ error: 'a valid transactionId is required' })
        }

        try {
            const { statusCode, body } = await request7(
                `https://pay.iotec.io/api/collections/status/${encodeURIComponent(String(transactionId))}`,
                {
                    method: 'GET',
                    headers: {
                        Authorization: `Bearer ${await serverIotecToken()}`,
                        'Content-Type': 'application/json',
                    },
                }
            )

            // FIX 3: Parse JSON safely — ioTec may return non-JSON on errors
            let data: any
            try {
                data = await body.json()
            } catch {
                return res.status(502).json({ error: 'Invalid response from payment provider' })
            }

            // FIX 4: Don't blindly forward upstream status codes — map them to your own shape
            if (statusCode >= 200 && statusCode < 300) {
                return res.status(200).json(data)
            }

            // Upstream returned an error — normalise it
            console.error('ioTec status error:', statusCode, data)
            return res.status(502).json({
                error: 'Payment provider returned an error',
                message: data?.message || data?.error || 'Unknown upstream error',
            })
        } catch (err) {
            console.error('IOTEC status request failed:', err)
            return res.status(500).json({ error: 'Could not reach payment provider' })
        }
    })

    /**
     * Make Mobile Money Intergation
     */

    app.post('/api/payment/iotec/collect', async (req: any, res: any) => {
        // Signed-in users only: an open endpoint let anyone push payment prompts to any phone number.
        if (!req.isAuthenticated?.() || !req.user) {
            return res.status(401).json({ message: 'Sign in to pay.' })
        }
        const {
            payer,
            payerNote,
            amount,
            payeeNote,
            externalId = '001', // optional override
        } = req.body

        // Hard validation
        if (!payer || !amount || !Number.isFinite(Number(amount)) || Number(amount) <= 0 || Number(amount) > 50_000_000) {
            return res.status(400).json({
                error: 'payer and amount are required',
            })
        }

        try {
            const { statusCode, body } = await request7('https://pay.iotec.io/api/collections/collect', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${await serverIotecToken()}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    // fixed / system-controlled
                    category: 'MobileMoney',
                    currency: 'UGX',
                    walletId: process.env.IOTEC_WALLET_ID,
                    transactionChargesCategory: 'ChargeWallet',
                    channel: null,

                    // identifiers
                    externalId,

                    // client-provided
                    payer,
                    payerNote,
                    amount,
                    payeeNote,
                }),
            })

            const data: any = await body.json()
            if (statusCode >= 400) {
                console.error('IOTEC collection refused:', statusCode, data?.message || data?.title)
                return res.status(statusCode).json({ message: 'The payment could not be started. Check the number and try again.' })
            }
            // Only what the payment screen needs; never the gateway's full answer.
            res.status(statusCode).json({ id: data?.id, status: data?.status, statusMessage: data?.statusMessage })
        } catch (err) {
            console.error('IOTEC collection error:', err)
            res.status(500).json({ error: 'Collection request failed' })
        }
    })

    app.post('/api/payment/iotect/record', async (req: any, res: any) => {
        // The payer must be signed in, the payment is credited to that account only, and the transaction is checked with
        // the gateway (and used once) before anything is granted. Before, anyone could post any transaction id and user id.
        if (!req.isAuthenticated?.() || !req.user) {
            return res.status(401).json({ message: 'Sign in first.' })
        }
        const { transactionId, propertyId, currency } = req.body ?? {}
        const resolvedUserId = Number((req.user as any).id)
        if (typeof transactionId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(transactionId)) {
            return res.status(400).json({ message: 'That transaction id does not look right.' })
        }
        let amount: number
        try {
            const consumed = readCollection<{ id: string }>('consumed-iotec-transactions')
            if (consumed.some((r) => r.id === transactionId)) {
                return res.status(409).json({ message: 'That payment has already been used.' })
            }
            const collection = await getIotecCollection(await getIotecAccessToken(), transactionId)
            if (collection.status !== 'Success' || collection.amount === null || collection.amount <= 0) {
                return res.status(402).json({ message: 'The payment has not gone through yet.' })
            }
            amount = collection.amount as number
            consumed.push({ id: transactionId })
            writeCollection('consumed-iotec-transactions', consumed)
        } catch (error) {
            console.error('[iotec record] verification failed', error)
            return res.status(502).json({ message: 'Could not check the payment with the gateway. Try again shortly.' })
        }

        try {
            await storage.recordTourPayment({
                transactionId: transactionId,
                propertyId: parseFloat(propertyId),
                userId: resolvedUserId || undefined,
                amount: amount,
                currency: currency,
                timestamp: new Date().toISOString(),
            })
        } catch (error) {
            console.error('Error recording tour payment:', error)
        }

        // GENE Platform: mint a real "view up to 5 properties for 24h" tour
        // pass for this confirmed IoTec payment (see docs/GENE_PLATFORM.md).
        // Best-effort only — never affects the existing IoTec recording above.
        try {
            const numericAmount = Number(amount)
            if (Number.isFinite(resolvedUserId) && (resolvedUserId as number) > 0 && Number.isFinite(numericAmount) && numericAmount > 0) {
                issuePass(resolvedUserId as number, 'iotec', numericAmount, currency || 'UGX')
            }
        } catch (error) {
            console.error('[GENE] Failed to issue tour pass for IoTec payment:', error)
        }

        // GENE Platform: if this payment was a BnB booking deposit,
        // record the occupied date range so it shows up on the property's
        // booking calendar (see server/gene/bnb-bookings.ts) — both for
        // the next prospective booker and for the landlord/manager's
        // maintenance-scheduling visibility. Only fires when the client
        // sent booking dates (BookingCalendarModal.tsx, isBnB path) —
        // never for the plain viewing-fee/tour-payment flow. Requires a
        // resolved userId — every booking here is attached to a real
        // account (BookingCalendarModal.tsx now refuses to let a signed-out
        // guest reach payment at all, so this should always resolve; if it
        // somehow doesn't, we skip recording rather than create an orphan
        // booking with no owner).
        try {
            const { checkIn, checkOut, guests } = req.body
            const propId = parseFloat(propertyId)
            if (
                typeof checkIn === 'string' &&
                checkIn &&
                typeof checkOut === 'string' &&
                checkOut &&
                Number.isFinite(propId) &&
                Number.isFinite(resolvedUserId) &&
                (resolvedUserId as number) > 0
            ) {
                recordBnbBooking({
                    propertyId: propId,
                    userId: resolvedUserId as number,
                    checkIn,
                    checkOut,
                    guests: Number.isFinite(Number(guests)) && Number(guests) > 0 ? Number(guests) : 1,
                    transactionId: transactionId || '',
                })
            } else if (typeof checkIn === 'string' && checkIn) {
                console.error('[GENE] Dropped a BnB booking record — no signed-in user resolved for this payment.')
            }
        } catch (error) {
            console.error('[GENE] Failed to record BnB booking dates:', error)
        }

        // GENE Platform: platform owner visibility for every confirmed IoTec
        // payment recorded above (tour/viewing-fee payments and BnB booking
        // deposits alike) — best-effort, never affects the recording itself.
        try {
            const { checkIn, checkOut } = req.body
            const isBnbBooking = typeof checkIn === 'string' && checkIn && typeof checkOut === 'string' && checkOut
            const property = await storage.getProperty(parseFloat(propertyId)).catch(() => null)
            const propertyLabel = property?.title ?? `property #${propertyId}`
            const amountLabel = `${Number(amount).toLocaleString()} ${currency || 'UGX'}`

            await notifyAdminsEverywhere({
                title: isBnbBooking ? 'BnB booking deposit received' : 'Tour payment received',
                message: isBnbBooking
                    ? `${amountLabel} booking deposit received for "${propertyLabel}" (${checkIn} → ${checkOut}). Txn: ${transactionId}.`
                    : `${amountLabel} tour/viewing payment received for "${propertyLabel}". Txn: ${transactionId}.`,
                whatsappMessage: isBnbBooking
                    ? `🏡 BnB booking deposit received\n\n"${propertyLabel}"\n${amountLabel}\n${checkIn} → ${checkOut}\nTxn: ${transactionId}`
                    : `💵 Tour payment received\n\n"${propertyLabel}"\n${amountLabel}\nTxn: ${transactionId}`,
                link: '/admin',
                data: { propertyId: parseFloat(propertyId), transactionId },
            })
        } catch (error) {
            console.error('[GENE] Failed to notify admins of IoTec payment:', error)
        }
        res.json({ ok: true, amount })
    })

    // Get all properties
    app.get('/api/properties', async (req, res) => {
        try {
            // Batch lookup: ?ids=1,2,3 returns just those listings, in the
            // order asked for, via one GetItem each instead of a full scan.
            // Unknown and (for the public) unavailable ids are left out
            // rather than failing the whole batch. See server/lib/property-ids.ts.
            if (req.query.ids !== undefined) {
                const parsed = parsePropertyIdList(req.query.ids)
                if (!parsed.ok) {
                    return res.status(400).json({ message: parsed.error })
                }
                const found = await Promise.all(parsed.ids.map((id) => storage.getProperty(id)))
                const showUnavailable = canViewUnavailableProperties(req)
                const batch = found.filter(
                    (property): property is NonNullable<typeof property> =>
                        property !== undefined && (showUnavailable || isPubliclyVisibleProperty(property)),
                )
                return res
                    .set({ 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache', Expires: '0' })
                    .json(presentListings(req, batch))
            }

            const allProperties = await storage.getAllProperties()
            const properties = canViewUnavailableProperties(req)
                ? allProperties
                : allProperties.filter(isPubliclyVisibleProperty)

            // Debug logging for property IDs and types
            console.log('[DEBUG] Properties from storage:')
            properties.slice(0, 5).forEach((prop) => {
                console.log(`  - ID: ${prop.id} (type: ${typeof prop.id}), Title: ${prop.title}`)
            })

            // Set cache control headers to prevent caching
            res.set({
                'Cache-Control': 'no-cache, no-store, must-revalidate',
                Pragma: 'no-cache',
                Expires: '0',
            }).json(presentListings(req, properties))
        } catch (error) {
            res.status(500).json({ message: 'Failed to fetch properties' })
        }
    })

    // Get featured properties
    app.get('/api/properties/featured', async (req, res) => {
        try {
            // "Featured" here means "boosted" — see server/gene/boost-placement.ts.
            // Sourced from currently-active boost purchases only, ordered by
            // the amount actually paid (most-paid-first), never from a plain
            // isFeatured toggle: a listing only shows here because someone
            // paid to put it here, and how much they paid decides the order.
            const activeBoosts = await getActiveBoostsSortedByAmount()
            const properties = await Promise.all(activeBoosts.map((b) => storage.getProperty(b.propertyId)))
            const featuredProperties = properties
                .filter((p): p is NonNullable<typeof p> => !!p)
                .filter(isPubliclyVisibleProperty)
                // No cover photo, no featured slot.
                .filter(hasCoverPhoto)

            // Set cache control headers to prevent caching
            res.set({
                'Cache-Control': 'no-cache, no-store, must-revalidate',
                Pragma: 'no-cache',
                Expires: '0',
            }).json(presentListings(req, featuredProperties))
        } catch (error) {
            res.status(500).json({ message: 'Failed to fetch featured properties' })
        }
    })

    // Get popular properties (based on view count)
    app.get('/api/properties/popular', async (req, res) => {
        try {
            const limit = req.query.limit ? parseInt(req.query.limit as string) : 4
            const popularProperties = (await storage.getPopularProperties(limit)).filter(isPubliclyVisibleProperty)

            res.set({
                'Cache-Control': 'no-cache, no-store, must-revalidate',
                Pragma: 'no-cache',
                Expires: '0',
            }).json(presentListings(req, popularProperties))
        } catch (error) {
            res.status(500).json({ message: 'Failed to fetch popular properties' })
        }
    })

    // Get recently added properties
    app.get('/api/properties/recent', async (req, res) => {
        try {
            const limit = req.query.limit ? parseInt(req.query.limit as string) : 4
            const recentProperties = (await storage.getRecentlyAddedProperties(limit)).filter(isPubliclyVisibleProperty)

            res.set({
                'Cache-Control': 'no-cache, no-store, must-revalidate',
                Pragma: 'no-cache',
                Expires: '0',
            }).json(recentProperties.map(tidyListing))
        } catch (error) {
            res.status(500).json({ message: 'Failed to fetch recently added properties' })
        }
    })

    // Test route to add a new property (for testing newest property logic)
    app.get('/api/test/add-new-property', requireStrictAdmin, async (req, res) => {
        try {
            // Create a property that matches the expected schema
            const testProperty = {
                title: 'Brand New Test Property',
                description: 'This is a test property added to verify it appears at the top of popular properties.',
                location: 'Kampala, Uganda',
                price: 450000,
                bedrooms: 3,
                bathrooms: 2,
                squareMeters: 167, // Convert from sqft to sqm (approx)
                imageUrl: '/uploads/images/default-property.jpg',
                rating: '4.5',
                reviewCount: 0,
                propertyType: 'Apartment',
                isAvailable: true,
                isFeatured: false,
                amenities: ['Pool Access', '24/7 Security', 'Parking'],
                images: ['/uploads/images/default-property.jpg'],
                category: 'for_sale',
                viewCount: 0,
                hasTour: false,
                tourUrl: '',
                currency: 'UGX',
                mapLocation: {
                    latitude: 0.347596,
                    longitude: 32.58252,
                },
            }

            const newProperty = await storage.createProperty(testProperty)
            console.log(`[DEBUG] Created test property: "${newProperty.title}" with ID ${newProperty.id}`)

            // Return the newly created property
            res.json(newProperty)
        } catch (error) {
            console.error('[ERROR] Failed to create test property:', error)
            res.status(500).json({ message: 'Failed to create test property' })
        }
    })

    // Test route to add sample properties for featured tour testing
    app.get('/api/test/add-sample-properties', requireStrictAdmin, async (req, res) => {
        try {
            const sampleProperties = [
                {
                    title: 'La Rose Royal Apartments',
                    location: 'Nakasero, Kampala, Uganda',
                    price: 1500000, // 1.5M UGX
                    currency: 'UGX',
                    description:
                        'Experience luxury living at La Rose Royal Apartments in the heart of Nakasero. This elegant property offers spacious interiors, high-end finishes, and breathtaking views of Kampala.',
                    bedrooms: 3,
                    bathrooms: 2,
                    squareMeters: 172,
                    imageUrl:
                        'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=600&h=400&q=80',
                    rating: '4.97',
                    reviewCount: 243,
                    propertyType: 'Luxury',
                    category: 'rental_units',
                    isFeatured: true,
                    hasTour: true,
                    tourUrl: 'https://realevr.com/LA%20ROSE%20ROYAL%20APARTMENTS/',
                    amenities: ['Pool Access', 'Fitness Center', '24/7 Security', 'Underground parking'],
                    viewCount: 150,
                    isAvailable: true,
                },
                {
                    title: 'Kololo Heights Loft',
                    location: 'Kololo, Kampala, Uganda',
                    price: 120000, // 120K UGX per day
                    currency: 'UGX',
                    description:
                        'Modern loft with open floor plan and stunning views of the Kololo district, close to diplomatic missions and upscale amenities.',
                    bedrooms: 2,
                    bathrooms: 2,
                    squareMeters: 112,
                    imageUrl:
                        'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=600&h=400&q=80',
                    rating: '4.9',
                    reviewCount: 156,
                    propertyType: 'Apartments',
                    category: 'furnished_houses',
                    isFeatured: true,
                    hasTour: true,
                    tourUrl: 'https://app.lapentor.com/sphere/kololo-heights',
                    amenities: ['Fitness Center', 'High-Speed Internet', 'Backup Power', 'Rooftop Terrace'],
                    viewCount: 89,
                    isAvailable: true,
                },
                {
                    title: 'Lake Victoria Skies',
                    location: 'Munyonyo, Kampala, Uganda',
                    price: 380000000, // 380M UGX
                    currency: 'UGX',
                    description:
                        'Luxurious penthouse with panoramic views of Lake Victoria and the stunning Kampala skyline. Located in the exclusive Munyonyo district.',
                    bedrooms: 3,
                    bathrooms: 3,
                    squareMeters: 172,
                    imageUrl:
                        'https://images.unsplash.com/photo-1493809842364-78817add7ffb?auto=format&fit=crop&w=600&h=400&q=80',
                    rating: '4.7',
                    reviewCount: 92,
                    propertyType: 'Luxury',
                    category: 'for_sale',
                    isFeatured: true,
                    hasTour: true,
                    tourUrl: 'https://app.lapentor.com/sphere/lake-victoria-skies',
                    amenities: ['Pool Access', 'Fitness Center', 'Concierge', 'Lake View', '24/7 Security'],
                    viewCount: 234,
                    isAvailable: true,
                },
            ]

            const createdProperties = []
            for (const propertyData of sampleProperties) {
                try {
                    const property = await storage.createProperty(propertyData)
                    createdProperties.push(property)
                    console.log(`[DEBUG] Created sample property: "${property.title}" with ID ${property.id}`)
                } catch (error) {
                    console.error(`[ERROR] Failed to create property "${propertyData.title}":`, error)
                }
            }

            res.json({
                message: `Created ${createdProperties.length} sample properties`,
                properties: createdProperties,
            })
        } catch (error) {
            console.error('[ERROR] Failed to create sample properties:', error)
            res.status(500).json({ message: 'Failed to create sample properties' })
        }
    })

    // Get properties by category
    app.get('/api/properties/category/:category', async (req, res) => {
        try {
            const category = req.params.category
            const properties = (await storage.getPropertiesByCategory(category)).filter(isPubliclyVisibleProperty)

            // Set cache control headers to prevent caching
            res.set({
                'Cache-Control': 'no-cache, no-store, must-revalidate',
                Pragma: 'no-cache',
                Expires: '0',
            }).json(presentListings(req, properties))
        } catch (error) {
            res.status(500).json({ message: 'Failed to fetch properties by category' })
        }
    })

    // Search properties
    app.get('/api/properties/search', async (req, res) => {
        try {
            const query = (req.query.q as string) || ''
            const properties = (await storage.searchProperties(query)).filter(isPubliclyVisibleProperty)

            // Set cache control headers to prevent caching
            res.set({
                'Cache-Control': 'no-cache, no-store, must-revalidate',
                Pragma: 'no-cache',
                Expires: '0',
            }).json(presentListings(req, properties))
        } catch (error) {
            res.status(500).json({ message: 'Failed to search properties' })
        }
    })

    // Get a specific property by ID - must be placed after other /api/properties/... routes
    app.get('/api/properties/:id', async (req, res) => {
        try {
            const id = toNumericId(req.params.id) // Convert to number
            if (isNaN(id)) {
                return res.status(400).json({ message: 'Invalid property ID' })
            }

            console.log(`[DEBUG] Getting property with ID ${id}`)
            const property = await storage.getProperty(id)
            if (!property) {
                console.log(`[DEBUG] Property with ID ${id} not found`)
                return res.status(404).json({ message: 'Property not found' })
            }

            console.log(`[DEBUG] Found property ${id}: ${property.title}`)

            // Set cache control headers to prevent caching
            res.set({
                'Cache-Control': 'no-cache, no-store, must-revalidate',
                Pragma: 'no-cache',
                Expires: '0',
            }).json(tidyListing(property))
        } catch (error) {
            console.error(`[ERROR] Failed to fetch property:`, error)
            res.status(500).json({ message: 'Failed to fetch property' })
        }
    })

    // Increment property view count
    app.post('/api/properties/:id/view', async (req, res) => {
        try {
            const id = toNumericId(req.params.id) // Convert to number
            if (isNaN(id)) {
                return res.status(400).json({ message: 'Invalid property ID' })
            }

            console.log(`[DEBUG] Incrementing view count for property ${id}`)
            const updatedProperty = await storage.incrementPropertyViewCount(id)

            if (!updatedProperty) {
                console.log(`[DEBUG] Property with ID ${id} not found for view count increment`)
                return res.status(404).json({ message: 'Property not found' })
            }

            console.log(`[DEBUG] Property ${id} view count updated to: ${updatedProperty.viewCount}`)

            res.status(200).json({
                success: true,
                viewCount: updatedProperty.viewCount,
            })
        } catch (error) {
            console.error(`[ERROR] Failed to increment view count:`, error)
            res.status(500).json({ message: 'Failed to increment view count' })
        }
    })

    // A viewer on a rental unit's page said "yes, I want to pay rent for
    // this property via RentRail" - this is NOT the same gate as paying to
    // view the listing (requiresTourPayment/hasValidPayment client-side):
    // it's a distinct, later intent signal, and is what actually reveals
    // the landlord/manager's contact (client only shows it after this call
    // succeeds). Fans the notification out to everyone with a stake in
    // this specific rent payment actually happening: the agent who
    // uploaded the listing (in-app bell), every admin (in-app + email +
    // WhatsApp, via the same notifyAdminsEverywhere every other
    // admin-facing event in this app already uses), and the landlord/
    // manager themselves (WhatsApp to the number captured at upload,
    // landlordPhone) - they otherwise have no account to notify in-app.
    app.post('/api/properties/:id/rent-payment-intent', async (req, res) => {
        try {
            const id = toNumericId(req.params.id)
            if (isNaN(id)) {
                return res.status(400).json({ message: 'Invalid property ID' })
            }

            const property = await storage.getProperty(id)
            if (!property) {
                return res.status(404).json({ message: 'Property not found' })
            }

            const viewerName = req.isAuthenticated?.() && req.user ? (req.user as any).fullName || (req.user as any).username : 'A site visitor'
            const title = `Rent payment intent: ${property.title}`
            const message = `${viewerName} intends to pay rent for "${property.title}" (${property.location}) via RentRail. Landlord/manager contact has been shown to them.`

            // 1. The uploading agent, in-app.
            if (property.ownerId) {
                try {
                    const { createNotification } = await import('./models/Notification')
                    await createNotification({
                        userId: String(property.ownerId),
                        title,
                        message,
                        type: 'payment',
                        link: `/property/${property.id}`,
                    })
                } catch (err) {
                    console.error('[rent-payment-intent] agent notification failed:', err)
                }
            }

            // 2. Every admin, everywhere (in-app + email + WhatsApp).
            try {
                const { notifyAdminsEverywhere } = await import('./gene/admin-notify')
                await notifyAdminsEverywhere({
                    title,
                    message,
                    link: `/property/${property.id}`,
                })
            } catch (err) {
                console.error('[rent-payment-intent] admin notification failed:', err)
            }

            // 3. The landlord/manager themselves, by WhatsApp to the number
            // captured at upload - best-effort, since RealEVR has no
            // account for them to notify in-app.
            if (property.landlordPhone) {
                try {
                    const { sendWhatsAppMessage } = await import('./gene/whatsapp')
                    const { normalizePhone } = await import('./gene/whatsapp-concierge')
                    const to = normalizePhone(property.landlordPhone) || property.landlordPhone
                    await sendWhatsAppMessage(
                        to,
                        `🏠 ${viewerName} intends to pay rent for "${property.title}" via RentRail on RealEVR. They now have your contact details to arrange payment.`
                    )
                } catch (err) {
                    console.error('[rent-payment-intent] landlord WhatsApp notification failed:', err)
                }
            }

            res.status(200).json({
                success: true,
                uploaderName: property.uploaderName || null,
                landlordName: property.landlordName || null,
                landlordPhone: property.landlordPhone || null,
            })
        } catch (error) {
            console.error('[rent-payment-intent] failed:', error)
            res.status(500).json({ message: 'Failed to record rent payment intent' })
        }
    })

    // Get all property types
    app.get('/api/property-types', async (_req, res) => {
        try {
            const propertyTypes = await storage.getAllPropertyTypes()
            res.json(propertyTypes)
        } catch (error) {
            res.status(500).json({ message: 'Failed to fetch property types' })
        }
    })

    // Get all amenities (limited to 12 for homepage)
    app.get('/api/amenities', async (req, res) => {
        try {
            const amenities = await storage.getAllAmenities()
            // Limit to 12 amenities for the homepage by default
            const limit = req.query.limit ? parseInt(req.query.limit as string) : 12
            const limitedAmenities = amenities.slice(0, limit)
            res.json(limitedAmenities)
        } catch (error) {
            res.status(500).json({ message: 'Failed to fetch amenities' })
        }
    })

    // Filter properties
    app.post('/api/properties/filter', async (req, res) => {
        try {
            const filterSchema = z.object({
                propertyType: z.string().optional(),
                minPrice: z.number().optional(),
                maxPrice: z.number().optional(),
                bedrooms: z.number().optional(),
                bathrooms: z.number().optional(),
                amenities: z.array(z.string()).optional(),
                hasTour: z.boolean().optional(),
            })

            const parseResult = filterSchema.safeParse(req.body)

            if (!parseResult.success) {
                return res.status(400).json({ message: 'Invalid filter parameters' })
            }

            const filters = parseResult.data

            // Apply filters to properties
            let properties = (await storage.getAllProperties()).filter(isPubliclyVisibleProperty)

            if (filters.propertyType) {
                properties = properties.filter((p) => p.propertyType === filters.propertyType)
            }

            if (filters.minPrice !== undefined) {
                properties = properties.filter((p) => p.price >= filters.minPrice!)
            }

            if (filters.maxPrice !== undefined) {
                properties = properties.filter((p) => p.price <= filters.maxPrice!)
            }

            if (filters.bedrooms !== undefined) {
                properties = properties.filter((p) => p.bedrooms >= filters.bedrooms!)
            }

            if (filters.bathrooms !== undefined) {
                properties = properties.filter((p) => p.bathrooms >= filters.bathrooms!)
            }

            if (filters.hasTour !== undefined) {
                properties = properties.filter((p) => p.hasTour === filters.hasTour)
            }

            if (filters.amenities && filters.amenities.length > 0) {
                properties = properties.filter((p) => {
                    if (!p.amenities) return false
                    return filters.amenities!.every((amenity) => p.amenities!.includes(amenity))
                })
            }

            // Set cache control headers to prevent caching
            res.set({
                'Cache-Control': 'no-cache, no-store, must-revalidate',
                Pragma: 'no-cache',
                Expires: '0',
            }).json(properties.map(tidyListing))
        } catch (error) {
            res.status(500).json({ message: 'Failed to filter properties' })
        }
    })

    // Flutterwave Payment Verification
    app.post('/api/verify-payment', async (req, res) => {
        try {
            const { transaction_id } = req.body

            if (!transaction_id) {
                return res.status(400).json({
                    status: 'error',
                    message: 'Transaction ID is required',
                })
            }

            const flutterwaveSecretKey = process.env.FLUTTERWAVE_SECRET_KEY

            if (!flutterwaveSecretKey) {
                return res.status(500).json({
                    status: 'error',
                    message: 'Flutterwave secret key is not configured',
                })
            }

            // Verify the transaction with Flutterwave
            const response = await fetch(`https://api.flutterwave.com/v3/transactions/${encodeURIComponent(String(transaction_id))}/verify`, {
                method: 'GET',
                headers: {
                    Authorization: `Bearer ${flutterwaveSecretKey}`,
                    'Content-Type': 'application/json',
                },
            })

            const data = (await response.json()) as {
                status: string
                data: {
                    status: string
                    amount: number
                    currency: string
                }
            }

            // Check if the payment was successful
            if (data.status === 'success' && data.data.status === 'successful') {
                // For security: Verify the amount matches what you expect
                const amount = data.data.amount
                const currency = data.data.currency

                // Standard package is 10,000 UGX
                if (amount === 10000 && currency === 'UGX') {
                    return res.json({
                        status: 'success',
                        message: 'Payment verified successfully',
                        data: {
                            accessType: 'standard',
                            expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days from now
                        },
                    })
                }
                // Premium package is 30,000 UGX
                else if (amount === 30000 && currency === 'UGX') {
                    return res.json({
                        status: 'success',
                        message: 'Payment verified successfully',
                        data: {
                            accessType: 'premium',
                            expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days from now
                        },
                    })
                }
                // Agent Basic subscription - 50,000 UGX
                else if (amount === 50000 && currency === 'UGX') {
                    return res.json({
                        status: 'success',
                        message: 'Agent subscription payment verified successfully',
                        data: {
                            accessType: 'agent_basic',
                            expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days from now
                        },
                    })
                }
                // Agent Professional subscription - 100,000 UGX
                else if (amount === 100000 && currency === 'UGX') {
                    return res.json({
                        status: 'success',
                        message: 'Agent subscription payment verified successfully',
                        data: {
                            accessType: 'agent_professional',
                            expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days from now
                        },
                    })
                }
                // Agent Enterprise subscription - 200,000 UGX
                else if (amount === 200000 && currency === 'UGX') {
                    return res.json({
                        status: 'success',
                        message: 'Agent subscription payment verified successfully',
                        data: {
                            accessType: 'agent_enterprise',
                            expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days from now
                        },
                    })
                } else {
                    return res.status(400).json({
                        status: 'error',
                        message: 'Invalid payment amount',
                    })
                }
            } else {
                return res.status(400).json({
                    status: 'error',
                    message: 'Payment verification failed',
                    data: data,
                })
            }
        } catch (error: any) {
            console.error('Payment verification error:', error)
            return res.status(500).json({
                status: 'error',
                message: 'Error verifying payment',
                error: error.message,
            })
        }
    })

    // Agent subscription payment verification
    app.post('/api/verify-agent-subscription', async (req, res) => {
        try {
            const { transaction_id } = req.body

            if (!transaction_id) {
                return res.status(400).json({
                    status: 'error',
                    message: 'Transaction ID is required',
                })
            }

            const flutterwaveSecretKey = process.env.FLUTTERWAVE_SECRET_KEY
            if (!flutterwaveSecretKey) {
                return res.status(500).json({
                    status: 'error',
                    message: 'Payment gateway not configured',
                })
            }

            const response = await fetch(`https://api.flutterwave.com/v3/transactions/${encodeURIComponent(String(transaction_id))}/verify`, {
                method: 'GET',
                headers: {
                    Authorization: `Bearer ${flutterwaveSecretKey}`,
                    'Content-Type': 'application/json',
                },
            })

            const data = (await response.json()) as {
                status: string
                data: {
                    status: string
                    amount: number
                    currency: string
                }
            }

            // Check if the payment was successful
            if (data.status === 'success' && data.data.status === 'successful') {
                const amount = data.data.amount
                const currency = data.data.currency

                // Agent Basic subscription - 50,000 UGX
                if (amount === 50000 && currency === 'UGX') {
                    return res.json({
                        status: 'success',
                        message: 'Agent subscription payment verified successfully',
                        data: {
                            subscriptionPlan: 'basic',
                            expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days from now
                        },
                    })
                }
                // Agent Professional subscription - 100,000 UGX
                else if (amount === 100000 && currency === 'UGX') {
                    return res.json({
                        status: 'success',
                        message: 'Agent subscription payment verified successfully',
                        data: {
                            subscriptionPlan: 'professional',
                            expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days from now
                        },
                    })
                }
                // Agent Enterprise subscription - 200,000 UGX
                else if (amount === 200000 && currency === 'UGX') {
                    return res.json({
                        status: 'success',
                        message: 'Agent subscription payment verified successfully',
                        data: {
                            subscriptionPlan: 'enterprise',
                            expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days from now
                        },
                    })
                } else {
                    return res.status(400).json({
                        status: 'error',
                        message: 'Invalid payment amount for agent subscription',
                    })
                }
            } else {
                return res.status(400).json({
                    status: 'error',
                    message: 'Payment verification failed',
                    data: data,
                })
            }
        } catch (error: any) {
            console.error('Agent subscription payment verification error:', error)
            return res.status(500).json({
                status: 'error',
                message: 'Error verifying agent subscription payment',
                error: error.message,
            })
        }
    })

    // Get user by ID (for property owner details)
    app.get('/api/users/:id', async (req, res) => {
        try {
            const userId = parseInt(req.params.id)
            if (isNaN(userId)) {
                return res.status(400).json({ message: 'Invalid user ID' })
            }

            const user = await storage.getUser(userId)
            if (!user) {
                return res.status(404).json({ message: 'User not found' })
            }

            // This route is open (listing pages use it to show who the owner is), so it returns only what a listing page shows.
            // It used to return the whole account minus the password: email, phone number, role, subscription and more.
            const actor = req.isAuthenticated?.() ? (req.user as any) : null
            if (actor && (actor.role === 'admin' || actor.id === user.id)) {
                const { password, emailVerificationToken, ...safeUser } = user as any
                return res.json(safeUser)
            }
            const u = user as any
            res.json({ id: u.id, fullName: u.fullName, username: u.username, companyName: u.companyName ?? null, role: u.role, isVerified: !!u.isVerified })
        } catch (error: any) {
            console.error('Error fetching user:', error)
            res.status(500).json({ message: error.message })
        }
    })

    // Test endpoint to verify connectivity

    // Test endpoint that creates a property directly
    app.get('/api/test-create-property', requireStrictAdmin, async (req, res) => {
        try {
            // Create a test property
            const testProperty = {
                title: 'Test Property via Direct Endpoint',
                description: 'This is a test property created via a direct endpoint to test property creation.',
                location: 'Test Location',
                price: 10000,
                bedrooms: 3,
                bathrooms: 2,
                squareMeters: 150,
                imageUrl: '/uploads/images/default-property.jpg',
                rating: '4.5',
                reviewCount: 0,
                propertyType: 'Apartment',
                isAvailable: true,
                isFeatured: false,
                amenities: ['Test Amenity'],
                category: 'for_sale',
                viewCount: 0,
                hasTour: false,
                tourUrl: '',
                currency: 'UGX',
            }

            console.log('[DEBUG] Creating test property via direct endpoint')
            const property = await storage.createProperty(testProperty)
            console.log('[DEBUG] Test property created successfully:', property)
            res.status(201).json({
                message: 'Test property created successfully',
                property,
            })
        } catch (error: any) {
            console.error('[ERROR] Failed to create test property:', error)
            res.status(500).json({
                message: 'Failed to create test property',
                error: error.message,
            })
        }
    })

    // HTML form endpoint for property creation
    app.get('/api/property-form', requireStrictAdmin, (req, res) => {
        // Send a simple HTML form that posts directly to the server
        res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Create Property Form</title>
        <style>
          body { font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; }
          .form-group { margin-bottom: 15px; }
          label { display: block; margin-bottom: 5px; }
          input, textarea, select { width: 100%; padding: 8px; box-sizing: border-box; }
          button { padding: 10px 15px; background: #4CAF50; color: white; border: none; cursor: pointer; }
        </style>
      </head>
      <body>
        <h1>Create Property Form</h1>
        <form action="/api/properties/create" method="POST">
          <div class="form-group">
            <label for="title">Title:</label>
            <input type="text" id="title" name="title" value="Test Property" required>
          </div>
          <div class="form-group">
            <label for="description">Description:</label>
            <textarea id="description" name="description" rows="4" required>This is a test property description that is at least 20 characters long.</textarea>
          </div>
          <div class="form-group">
            <label for="location">Location:</label>
            <input type="text" id="location" name="location" value="Test Location" required>
          </div>
          <div class="form-group">
            <label for="price">Price:</label>
            <input type="number" id="price" name="price" value="10000" required>
          </div>
          <div class="form-group">
            <label for="currency">Currency:</label>
            <select id="currency" name="currency">
              <option value="UGX" selected>UGX</option>
              <option value="USD">USD</option>
            </select>
          </div>
          <div class="form-group">
            <label for="bedrooms">Bedrooms:</label>
            <input type="number" id="bedrooms" name="bedrooms" value="3" required>
          </div>
          <div class="form-group">
            <label for="bathrooms">Bathrooms:</label>
            <input type="number" id="bathrooms" name="bathrooms" value="2" required>
          </div>
          <div class="form-group">
            <label for="squareMeters">Square Meters:</label>
            <input type="number" id="squareMeters" name="squareMeters" value="150" required>
          </div>
          <div class="form-group">
            <label for="propertyType">Property Type:</label>
            <input type="text" id="propertyType" name="propertyType" value="Apartment" required>
          </div>
          <div class="form-group">
            <label for="category">Category:</label>
            <select id="category" name="category">
              <option value="for_sale" selected>For Sale</option>
              <option value="rental_units">Rental Unit</option>
              <option value="furnished_houses">BnB</option>
              <option value="bank_sales">Bank Sale</option>
            </select>
          </div>
          <div class="form-group">
            <label for="rating">Rating:</label>
            <input type="text" id="rating" name="rating" value="4.5" required>
          </div>
          <div class="form-group">
            <label for="reviewCount">Review Count:</label>
            <input type="number" id="reviewCount" name="reviewCount" value="0" required>
          </div>
          <div class="form-group">
            <label for="imageUrl">Image URL:</label>
            <input type="text" id="imageUrl" name="imageUrl" value="/uploads/images/default-property.jpg" required>
          </div>
          <input type="hidden" name="hasTour" value="false">
          <input type="hidden" name="isFeatured" value="false">
          <input type="hidden" name="isAvailable" value="true">
          <input type="hidden" name="amenities" value="[]">
          <button type="submit">Create Property</button>
        </form>
      </body>
      </html>
    `)
    })

    // Resolves a shortened Google Maps share link (maps.app.goo.gl, goo.gl/maps)
    // to its final URL, so LocationPinPicker.tsx can pull coordinates out of
    // it - a browser's own fetch/XHR can't read a cross-origin redirect's
    // final URL due to CORS, but a server-side request has no such
    // restriction. Restricted to Google's own link-shortener domains (an
    // allowlist, not a denylist) so this can't be used as a general-purpose
    // "fetch any URL from our server" proxy (SSRF) even though it's gated
    // behind adminMiddleware already.
    const ALLOWED_MAPS_LINK_HOSTS = new Set(['goo.gl', 'maps.app.goo.gl'])
    app.post('/api/geo/resolve-maps-link', adminMiddleware, async (req, res) => {
        try {
            const { url } = req.body
            if (!url || typeof url !== 'string') {
                return res.status(400).json({ message: 'url is required' })
            }
            let parsed: URL
            try {
                parsed = new URL(url)
            } catch {
                return res.status(400).json({ message: 'Not a valid URL' })
            }
            if (parsed.protocol !== 'https:' || !ALLOWED_MAPS_LINK_HOSTS.has(parsed.hostname)) {
                return res.status(400).json({ message: 'Only Google Maps share links can be resolved here' })
            }

            const response = await fetch(parsed.toString(), { method: 'GET', redirect: 'follow' })
            res.json({ finalUrl: response.url })
        } catch (error: any) {
            console.error('[geo] Failed to resolve maps link:', error)
            res.status(400).json({ message: 'Failed to resolve that link' })
        }
    })

    // Create a new property (admin only)
    app.post('/api/properties/create', subscriptionMiddleware, async (req, res) => {
        console.log('[DEBUG] Authentication status:', req.isAuthenticated())
        if (req.user) {
            console.log('[DEBUG] User role:', req.user.role)
        } else {
            console.log('[DEBUG] No user found in request')
        }

        try {

            // Parse and validate the incoming data
            const propertyData = { ...req.body }
            // Any African country may list; anything else is dropped, and the country is worked out from the place when missing.
            propertyData.country = isAfricanCountry(propertyData.country)
                ? String(propertyData.country).toUpperCase()
                : inferListingCountry({ location: propertyData.location, currency: propertyData.currency })

            // Convert string fields to appropriate types
            if (typeof propertyData.price === 'string') {
                propertyData.price = parseInt(propertyData.price)
            }
            if (typeof propertyData.bedrooms === 'string') {
                propertyData.bedrooms = parseInt(propertyData.bedrooms)
            }
            if (typeof propertyData.bathrooms === 'string') {
                propertyData.bathrooms = parseInt(propertyData.bathrooms)
            }
            if (typeof propertyData.squareMeters === 'string') {
                propertyData.squareMeters = parseInt(propertyData.squareMeters)
            }
            if (typeof propertyData.reviewCount === 'string') {
                propertyData.reviewCount = parseInt(propertyData.reviewCount)
            }
            // Handle construction and age fields
            if (typeof propertyData.yearOfConstruction === 'string' && propertyData.yearOfConstruction) {
                propertyData.yearOfConstruction = parseInt(propertyData.yearOfConstruction)
            }
            if (typeof propertyData.buildingAge === 'string' && propertyData.buildingAge) {
                propertyData.buildingAge = parseInt(propertyData.buildingAge)
            }

            // Convert boolean strings to actual booleans
            if (typeof propertyData.isAvailable === 'string') {
                propertyData.isAvailable = propertyData.isAvailable === 'true'
            }
            if (typeof propertyData.isFeatured === 'string') {
                propertyData.isFeatured = propertyData.isFeatured === 'true'
            }
            if (typeof propertyData.hasTour === 'string') {
                propertyData.hasTour = propertyData.hasTour === 'true'
            }

            // Parse amenities if it's a JSON string
            if (typeof propertyData.amenities === 'string') {
                try {
                    propertyData.amenities = JSON.parse(propertyData.amenities)
                } catch (e) {
                    console.error('[ERROR] Failed to parse amenities:', e)
                    propertyData.amenities = []
                }
            }

            // Ensure amenities is an array
            if (!Array.isArray(propertyData.amenities)) {
                propertyData.amenities = []
            }

            // Handle ownerId - if provided as string, convert to number
            if (typeof propertyData.ownerId === 'string') {
                propertyData.ownerId = parseInt(propertyData.ownerId)
            }

            // Owners cannot choose who owns a listing, give it paid placement, or set the numbers visitors trust; only an
            // administrator can. Everyone else's listing is theirs, unfeatured, with no views or reviews to start.
            if (req.user && req.user.role !== 'admin') {
                for (const f of ['ownerId', 'isFeatured', 'viewCount', 'reviewCount', 'rating']) delete propertyData[f]
                propertyData.ownerId = req.user.id
            } else if (!propertyData.ownerId && req.user) {
                propertyData.ownerId = req.user.id
            }
            if (propertyData.tourUrl && !isSafeTourUrl(propertyData.tourUrl)) {
                return res.status(400).json({ message: 'The tour link must be an https address or one of our own tour files.' })
            }

            // Validate required fields
            if (propertyData.price == null || isNaN(propertyData.price)) {
                return res.status(400).json({ message: 'Price is required and must be a number' })
            }
            if (!propertyData.title || !propertyData.location) {
                return res.status(400).json({ message: 'Title and location are required' })
            }
            // New listings are saved with a tidy title and place, and checked before they go live.
            propertyData.title = tidyListingTitle(propertyData.title)
            propertyData.location = tidyListingLocation(propertyData.location)
            const problems = listingProblems(propertyData)
            if (problems.length) {
                return res.status(400).json({ message: problems[0].message, problems })
            }

            for (const f of ['payoutPhone', 'payoutName', 'payoutPhoneVerifiedAt', 'videos', 'promoVideo']) delete propertyData[f]
            const property = await storage.createProperty(propertyData)
            res.status(201).json(property)
            // Every new listing gets a promo video to share, made in the background.
            if (property.imageUrl) deliverPromoSoon(property.id, 'new')

            // Credit the uploading account for this listing (see
            // server/gene/listing-earnings.ts). This is the normal,
            // authenticated dashboard upload path only — self-serve-listing.ts
            // submissions never reach this handler, so they can't be
            // double-credited alongside their own separate 1,000 UGX referral
            // payout. Fire-and-forget after the response so a rewards-write
            // hiccup can never fail property creation itself.
            if (req.user?.id) {
                recordListingEarning(req.user.id, property.id, property.title).catch((err) =>
                    console.error('[ERROR] recordListingEarning failed:', err)
                )
            }
        } catch (error: any) {
            console.error('[ERROR] Failed to create property:', error)
            res.status(400).json({ message: error.message })
        }
    })

    // Update a property (admin only)
    app.patch('/api/properties/:id', adminMiddleware, async (req, res) => {
        try {
            const id = toNumericId(req.params.id) // Convert to number
            if (isNaN(id)) {
                return res.status(400).json({ message: 'Invalid property ID' })
            }

            const existing = await storage.getProperty(id)
            if (!existing) return res.status(404).json({ message: 'Property not found' })
            if (!canManageProperty(req.user as any, existing)) {
                return res.status(403).json({ message: 'You can only change your own listings.' })
            }
            if (req.body?.tourUrl && !isSafeTourUrl(req.body.tourUrl)) {
                return res.status(400).json({ message: 'The tour link must be an https address or one of our own tour files.' })
            }
            // An edit is checked like a new listing, but only for the fields it changes.
            const changes = { ...(req.body ?? {}) }
            if (typeof changes.title === 'string') changes.title = tidyListingTitle(changes.title)
            if (typeof changes.location === 'string') changes.location = tidyListingLocation(changes.location)
            const problems = listingProblems(changes, { partial: true })
            if (problems.length) {
                return res.status(400).json({ message: problems[0].message, problems })
            }
            // Ownership, paid placement and the visitor-trust numbers are not for owners to set.
            const updatedProperty = await storage.updateProperty(id, stripAdminOnlyFields(changes, req.user as any))

            if (!updatedProperty) {
                console.log(`[DEBUG] Property with ID ${id} not found for update`)
                return res.status(404).json({ message: 'Property not found' })
            }

            console.log(`[DEBUG] Property ${id} successfully updated, sending response`)

            // Set cache control headers to prevent caching
            res.set({
                'Cache-Control': 'no-cache, no-store, must-revalidate',
                Pragma: 'no-cache',
                Expires: '0',
            }).json(updatedProperty)
        } catch (error: any) {
            console.error('Error updating property:', error)
            res.status(400).json({ message: error.message })
        }
    })

    // Toggle property availability (admin/property manager only)
    app.post('/api/properties/:id/toggle-availability', adminMiddleware, async (req, res) => {
        try {
            const id = toNumericId(req.params.id) // Convert to number
            if (isNaN(id)) {
                return res.status(400).json({ message: 'Invalid property ID' })
            }

            const existingForToggle = await storage.getProperty(id)
            if (existingForToggle && !canManageProperty(req.user as any, existingForToggle)) {
                return res.status(403).json({ message: 'You can only change your own listings.' })
            }

            const updatedProperty = await storage.togglePropertyAvailability(id)
            if (!updatedProperty) {
                console.log(`[DEBUG] Property with ID ${id} not found for availability toggle`)
                return res.status(404).json({ message: 'Property not found' })
            }

            console.log(`[DEBUG] Property ${id} availability toggled to: ${updatedProperty.isAvailable}`)

            // Set cache control headers to prevent caching
            res.set({
                'Cache-Control': 'no-cache, no-store, must-revalidate',
                Pragma: 'no-cache',
                Expires: '0',
            }).json(updatedProperty)
        } catch (error: any) {
            console.error(`[ERROR] Failed to toggle property availability:`, error)
            res.status(500).json({ message: error.message })
        }
    })

    // Delete all test properties - GET endpoint for easy browser access (admin only)
    app.get('/api/admin/delete-test-properties', requireStrictAdmin, async (req, res) => {
        try {
            const testPropertyNames = [
                'Test Property',
                'Kira Condos',
                'Nalya Condos',
                'Kyanja Dixon Condos',
                'Brand New Test Property',
            ]

            console.log(`[DEBUG] Deleting test properties: ${testPropertyNames.join(', ')}`)

            // Get all properties to find the test ones
            const allProperties = await storage.getAllProperties()
            const testProperties = allProperties.filter((p) =>
                testPropertyNames.some((name) => p.title && p.title.toLowerCase().includes(name.toLowerCase()))
            )

            console.log(`[DEBUG] Found ${testProperties.length} test properties to delete:`)
            testProperties.forEach((p) => console.log(`  - ${p.title} (ID: ${p.id})`))

            const results = []
            for (const property of testProperties) {
                try {
                    const deleted = await storage.deleteProperty(property.id)
                    if (deleted) {
                        console.log(`[DEBUG] Deleted property: ${property.title} (ID: ${property.id})`)
                        results.push({
                            id: property.id,
                            title: property.title,
                            status: 'deleted',
                        })
                    } else {
                        console.log(`[DEBUG] Failed to delete property: ${property.title} (ID: ${property.id})`)
                        results.push({
                            id: property.id,
                            title: property.title,
                            status: 'not_found',
                        })
                    }
                } catch (error) {
                    console.error(`[ERROR] Failed to delete property ${property.title}:`, error)
                    results.push({
                        id: property.id,
                        title: property.title,
                        status: 'error',
                        error: error instanceof Error ? error.message : error,
                    })
                }
            }

            res.json({
                message: `${results.filter((r) => r.status === 'deleted').length} test properties deleted successfully`,
                deleted: results.filter((r) => r.status === 'deleted').length,
                total_found: testProperties.length,
                results,
            })
        } catch (error: any) {
            console.error(`[ERROR] Failed to delete test properties:`, error)
            res.status(500).json({ message: error.message })
        }
    })

    // Delete all test properties (admin only)
    app.delete('/api/admin/delete-test-properties', requireStrictAdmin, async (req, res) => {
        try {
            const testPropertyNames = [
                'Test Property',
                'Kira Condos',
                'Nalya Condos',
                'Kyanja Dixon Condos',
                'Brand New Test Property',
            ]

            console.log(`[DEBUG] Deleting test properties: ${testPropertyNames.join(', ')}`)

            // Get all properties to find the test ones
            const allProperties = await storage.getAllProperties()
            const testProperties = allProperties.filter((p) =>
                testPropertyNames.some((name) => p.title && p.title.toLowerCase().includes(name.toLowerCase()))
            )

            console.log(`[DEBUG] Found ${testProperties.length} test properties to delete:`)
            testProperties.forEach((p) => console.log(`  - ${p.title} (ID: ${p.id})`))

            const results = []
            for (const property of testProperties) {
                try {
                    const deleted = await storage.deleteProperty(property.id)
                    if (deleted) {
                        console.log(`[DEBUG] Deleted property: ${property.title} (ID: ${property.id})`)
                        results.push({
                            id: property.id,
                            title: property.title,
                            status: 'deleted',
                        })
                    } else {
                        console.log(`[DEBUG] Failed to delete property: ${property.title} (ID: ${property.id})`)
                        results.push({
                            id: property.id,
                            title: property.title,
                            status: 'not_found',
                        })
                    }
                } catch (error) {
                    console.error(`[ERROR] Failed to delete property ${property.title}:`, error)
                    results.push({
                        id: property.id,
                        title: property.title,
                        status: 'error',
                        error: error instanceof Error ? error.message : error,
                    })
                }
            }

            res.json({
                message: `${results.filter((r) => r.status === 'deleted').length} test properties deleted successfully`,
                deleted: results.filter((r) => r.status === 'deleted').length,
                total_found: testProperties.length,
                results,
            })
        } catch (error: any) {
            console.error(`[ERROR] Failed to delete test properties:`, error)
            res.status(500).json({ message: error.message })
        }
    })

    // Delete a property (no auth required)
    app.delete('/api/properties/:id', adminMiddleware, async (req, res) => {
        try {
            console.log(`[DEBUG] DELETE request for property with ID: ${req.params.id}`)

            const idParam = req.params.id
            if (!idParam) {
                console.log(`[DEBUG] No property ID provided`)
                return res.status(400).json({ message: 'Property ID is required' })
            }

            // Debug: Log the exact key being used for direct lookup
            console.log(`[DEBUG] Direct lookup key:`, { id: idParam })
            console.log(`[DEBUG] Direct lookup key type:`, typeof idParam)

            // First try direct DynamoDB lookup with string ID to avoid precision issues
            console.log(`[DEBUG] Trying direct DynamoDB lookup with string ID: ${idParam}`)
            let property: any = null

            try {
                const directItem = await DynamoDBUtils.getItem(TABLES.PROPERTIES, { id: idParam })
                console.log(`[DEBUG] Direct lookup result:`, directItem)

                if (directItem) {
                    property = {
                        id: parseInt(idParam),
                        ownerId: (directItem as any).ownerId,
                        hasTour: directItem.hasTour || false,
                        tourUrl: directItem.tourUrl || '',
                        title: directItem.title || 'Unknown',
                    }
                    console.log(`[DEBUG] Found property via direct lookup:`, property.title)
                }
            } catch (directError) {
                console.log(`[DEBUG] Direct lookup failed:`, directError)
            }

            // If direct lookup failed, try the normal storage method as fallback
            if (!property) {
                const id = toNumericId(idParam)
                console.log(`[DEBUG] Direct lookup failed, trying normal method with numeric ID: ${id}`)
                console.log(`[DEBUG] Normal lookup key:`, { id: toStringId(id) })

                if (isNaN(id)) {
                    console.log(`[DEBUG] Invalid property ID: ${idParam}`)
                    return res.status(400).json({ message: 'Invalid property ID' })
                }

                property = await storage.getProperty(id)
                console.log(`[DEBUG] Normal storage lookup result:`, property)
            }

            if (!property) {
                console.log(`[DEBUG] Property not found through any method`)
                return res.status(404).json({ message: 'Property not found' })
            }

            // Only an administrator or the listing's own owner may delete it. (This route used to have no check at all.)
            if (!canManageProperty(req.user as any, property)) {
                return res.status(403).json({ message: 'You can only delete your own listings.' })
            }

            // Remove any associated virtual tour files if they exist
            if (property.hasTour && property.tourUrl) {
                // Extract the property ID from the tourUrl
                const match = property.tourUrl.match(/property_(.+?)_tour/) // Accept any string ID
                if (match) {
                    const propertyId = match[1]
                    const tourPath = path.join(process.cwd(), 'uploads', 'tours', `property_${propertyId}_tour`)

                    if (fs.existsSync(tourPath)) {
                        try {
                            fs.rmSync(tourPath, { recursive: true, force: true })
                            console.log(`Deleted tour directory for property ID ${propertyId}`)
                        } catch (err) {
                            console.error(`Failed to delete tour directory: ${err}`)
                        }
                    }
                }
            }

            // Delete the property from storage
            let success = false

            // Try normal deletion first if we have a valid numeric ID from the normal lookup
            if (property && typeof property.id === 'number') {
                try {
                    success = await storage.deleteProperty(property.id)
                    console.log(`[DEBUG] Normal deletion result: ${success}`)
                } catch (normalDeleteError) {
                    console.log(`[DEBUG] Normal deletion failed:`, normalDeleteError)
                }
            }

            // If normal deletion failed, try direct DynamoDB deletion
            if (!success) {
                console.log(`[DEBUG] Trying direct DynamoDB deletion with string ID: ${idParam}`)
                try {
                    const directDeleteResult = await DynamoDBUtils.deleteItem(TABLES.PROPERTIES, { id: idParam })
                    success = !!directDeleteResult
                    console.log(`[DEBUG] Direct deletion result: ${success}`)
                } catch (directDeleteError) {
                    console.log(`[DEBUG] Direct deletion also failed:`, directDeleteError)
                }
            }

            if (!success) {
                return res.status(500).json({ message: 'Failed to delete property' })
            }

            res.status(200).json({ message: 'Property deleted successfully' })
        } catch (error: any) {
            res.status(500).json({ message: error.message })
        }
    })

    app.get('/api/agent/properties', subscriptionMiddleware, async (req, res) => {
        try {
            console.log('=== AGENT PROPERTIES ENDPOINT ===')

            const user = req.user
            if (!user) {
                console.log('No user found in request')
                return res.status(401).json({ message: 'Not authenticated' })
            }

            console.log('User found:', user.username, 'Role:', user.role)

            console.log('Fetching properties for user ID:', user.id)
            console.log('User ID type:', typeof user.id)
            console.log('User ID value:', user.id)

            const properties = await storage.getPropertiesByOwner(user.id)
            console.log('Properties found:', properties.length)
            console.log('Properties returned:', properties)
            res.json(properties)
        } catch (error: any) {
            console.error('Error in agent properties endpoint:', error)
            res.status(500).json({ message: error.message })
        }
    })

    // Delete agent's own property
    app.delete('/api/agent/properties/:id', async (req, res) => {
        try {
            console.log('=== AGENT DELETE PROPERTY ENDPOINT ===')

            const user = req.user
            if (!user) {
                return res.status(401).json({ message: 'Not authenticated' })
            }

            // Only allow agents and admins to access this endpoint
            if (user.role !== 'agent' && user.role !== 'admin') {
                return res.status(403).json({ message: 'Unauthorized. Agent or admin role required.' })
            }

            const propertyId = parseInt(req.params.id)
            if (isNaN(propertyId)) {
                return res.status(400).json({ message: 'Invalid property ID' })
            }

            // Get the property to check ownership
            const property = await storage.getProperty(propertyId)
            if (!property) {
                return res.status(404).json({ message: 'Property not found' })
            }

            // Only allow agents to delete their own properties, or admins to delete any property
            if (user.role === 'agent' && property.ownerId !== user.id) {
                return res.status(403).json({ message: 'You can only delete your own properties' })
            }

            const success = await storage.deleteProperty(propertyId)
            if (success) {
                res.json({ message: 'Property deleted successfully' })
            } else {
                res.status(500).json({ message: 'Failed to delete property' })
            }
        } catch (error: any) {
            console.error('Error deleting property:', error)
            res.status(500).json({ message: error.message })
        }
    })

    // Analytics endpoints for agents and admins
    app.get('/api/analytics/property-views/:propertyId', async (req, res) => {
        try {
            const user = req.user
            if (!user) {
                return res.status(401).json({ message: 'Not authenticated' })
            }

            // Only allow agents and admins to access analytics
            if (user.role !== 'agent' && user.role !== 'admin') {
                return res.status(403).json({ message: 'Unauthorized. Agent or admin role required.' })
            }

            const propertyId = parseInt(req.params.propertyId)
            if (isNaN(propertyId)) {
                return res.status(400).json({ message: 'Invalid property ID' })
            }

            // Get the property to check ownership (agents can only see their own properties)
            const property = await storage.getProperty(propertyId)
            if (!property) {
                return res.status(404).json({ message: 'Property not found' })
            }

            if (user.role === 'agent' && property.ownerId !== user.id) {
                return res.status(403).json({ message: 'You can only view analytics for your own properties' })
            }

            // Get detailed view analytics for this property
            const analytics = await storage.getPropertyViewAnalytics(propertyId)
            res.json(analytics)
        } catch (error: any) {
            console.error('Error fetching property analytics:', error)
            res.status(500).json({ message: error.message })
        }
    })

    // Get agent's overall analytics
    app.get('/api/analytics/agent-overview', async (req, res) => {
        try {
            const user = req.user
            if (!user) {
                return res.status(401).json({ message: 'Not authenticated' })
            }

            // Only allow agents and admins to access analytics
            if (user.role !== 'agent' && user.role !== 'admin') {
                return res.status(403).json({ message: 'Unauthorized. Agent or admin role required.' })
            }

            const agentId = user.role === 'agent' ? user.id : parseInt(req.query.agentId as string)
            if (user.role === 'admin' && !agentId) {
                return res.status(400).json({ message: 'Agent ID required for admin requests' })
            }

            // Get agent's properties and their analytics
            const properties = await storage.getPropertiesByOwner(agentId)
            const analytics = await storage.getAgentAnalytics(agentId)

            res.json({
                properties,
                analytics,
            })
        } catch (error: any) {
            console.error('Error fetching agent analytics:', error)
            res.status(500).json({ message: error.message })
        }
    })

    // Single consolidated admin dashboard payload: everything an admin (or an AI agent
    // acting on their behalf) needs in one call instead of stitching together several
    // endpoints - analytics, users, properties, payments, subscriptions, and reviews.
    app.get('/api/admin/overview', async (req, res) => {
        try {
            if (!req.isAuthenticated() || !req.user || req.user.role !== 'admin') {
                return res.status(403).json({ message: 'Unauthorized. Admin role required.' })
            }

            const [analytics, users, properties, tourPayments, agentSubscriptions, reviews] = await Promise.all([
                storage.getAdminAnalytics(),
                storage.getAllUsers(),
                storage.getAllProperties(),
                storage.getAllTourPayments(),
                storage.getAgentSubscriptions(),
                getAllReviews(),
            ])

            const safeUsers = users.map(({ password, emailVerificationToken, ...safe }) => safe)

            res.json({
                generatedAt: new Date().toISOString(),
                analytics,
                users: safeUsers,
                properties,
                tourPayments,
                agentSubscriptions,
                reviews,
            })
        } catch (error: any) {
            console.error('Error building admin overview:', error)
            res.status(500).json({ message: error.message })
        }
    })

    // Get admin overview analytics
    app.get('/api/analytics/admin-overview', async (req, res) => {
        try {
            const user = req.user
            if (!user) {
                return res.status(401).json({ message: 'Not authenticated' })
            }

            // Only allow admins to access admin analytics
            if (user.role !== 'admin') {
                return res.status(403).json({ message: 'Unauthorized. Admin role required.' })
            }

            const analytics = await storage.getAdminAnalytics()
            res.json(analytics)
        } catch (error: any) {
            console.error('Error fetching admin analytics:', error)
            res.status(500).json({ message: error.message })
        }
    })

    // Get agent subscriptions for admin dashboard
    app.get('/api/admin/agent-subscriptions', requireStrictAdmin, async (req, res) => {
        try {
            const agentSubscriptions = await storage.getAgentSubscriptions()
            res.json(agentSubscriptions)
        } catch (error: any) {
            console.error('Error fetching agent subscriptions:', error)
            res.status(500).json({ message: error.message })
        }
    })

    // Get tour payments for admin dashboard
    app.get('/api/admin/tour-payments', requireStrictAdmin, async (req, res) => {
        try {
            const tourPayments = await storage.getAllTourPayments()
            res.json(tourPayments)
        } catch (error: any) {
            console.error('Error fetching tour payments:', error)
            res.status(500).json({ message: error.message })
        }
    })

    // Get agent properties for admin dashboard
    app.get('/api/admin/agent-properties/:agentId', requireStrictAdmin, async (req, res) => {
        try {
            const agentId = parseInt(req.params.agentId)
            if (isNaN(agentId)) {
                return res.status(400).json({ message: 'Invalid agent ID' })
            }

            const agentProperties = await storage.getAgentPropertiesForAdmin(agentId)
            res.json(agentProperties)
        } catch (error: any) {
            console.error('Error fetching agent properties:', error)
            res.status(500).json({ message: error.message })
        }
    })

    // Track detailed property view with user info
    app.post('/api/analytics/track-view', async (req, res) => {
        try {
            const { propertyId, userId, userAgent, referrer, ipAddress } = req.body

            if (!propertyId) {
                return res.status(400).json({ message: 'Property ID is required' })
            }

            const viewData = {
                propertyId: parseInt(propertyId),
                userId: userId ? parseInt(userId) : null,
                userAgent: userAgent || req.headers['user-agent'],
                referrer: referrer || req.headers.referer,
                ipAddress: ipAddress || req.ip,
                timestamp: new Date().toISOString(),
            }

            await storage.trackDetailedPropertyView(viewData)

            res.json({ success: true, message: 'View tracked successfully' })
        } catch (error: any) {
            console.error('Error tracking detailed view:', error)
            res.status(500).json({ message: error.message })
        }
    })

    app.get('/api/user/tours', async (req, res) => {
        try {
            const user = req.user
            if (!user) {
                return res.status(401).json({ message: 'Not authenticated' })
            }

            const tours = await storage.getUserViewedTours(user.id)
            res.json(tours)
        } catch (error: any) {
            res.status(500).json({ message: error.message })
        }
    })

    // Video settings management
    app.get('/api/admin/video-settings', async (req, res) => {
        try {
            const user = req.user
            if (!user || user.role !== 'admin') {
                return res.status(403).json({ message: 'Admin access required' })
            }

            const settings = await storage.getVideoSettings()
            res.json(settings)
        } catch (error: any) {
            res.status(500).json({ message: error.message })
        }
    })

    // Public endpoint for getting video settings (for homepage)
    app.get('/api/video-settings', async (req, res) => {
        try {
            const settings = await storage.getVideoSettings()
            res.json(settings)
        } catch (error: any) {
            res.status(500).json({ message: error.message })
        }
    })

    app.post('/api/admin/video-settings', async (req, res) => {
        try {
            const user = req.user
            if (!user || user.role !== 'admin') {
                return res.status(403).json({ message: 'Admin access required' })
            }

            const { heroVideoUrl } = req.body
            if (!heroVideoUrl) {
                return res.status(400).json({ message: 'Video URL is required' })
            }

            const settings = await storage.saveVideoSettings({
                heroVideoUrl,
                lastUpdated: new Date().toISOString(),
            })

            res.json(settings)
        } catch (error: any) {
            res.status(500).json({ message: error.message })
        }
    })

    app.post('/api/user/tours', async (req, res) => {
        try {
            const user = req.user
            if (!user) {
                return res.status(401).json({ message: 'Not authenticated' })
            }

            const { tourId, propertyId, price } = req.body
            const viewedTour = await storage.addUserViewedTour(user.id, tourId, propertyId, price)
            res.json(viewedTour)
        } catch (error: any) {
            res.status(500).json({ message: error.message })
        }
    })

    // Get all users (admin only)
    app.get('/api/users', requireStrictAdmin, async (_req, res) => {
        try {
            const users = await storage.getAllUsers()

            // Remove passwords before sending to client
            const sanitizedUsers = users.map((user) => {
                const { password, ...userWithoutPassword } = user
                return userWithoutPassword
            })

            res.json(sanitizedUsers)
        } catch (error: any) {
            res.status(500).json({ message: error.message })
        }
    })

    // Update user profile (authenticated users can update their own profile)
    app.patch('/api/users/profile', async (req, res) => {
        try {
            if (!req.isAuthenticated() || !req.user) {
                return res.status(401).json({ message: 'Not authenticated' })
            }

            const userId = req.user.id
            const { phoneNumber, countryCode, companyName, fullName } = req.body

            // Explicit whitelist (NO role, NO membership, NO isVerified)
            const updateData: Partial<{
                phoneNumber: string
                countryCode: string
                companyName: string
                fullName: string
            }> = {}

            if (typeof phoneNumber === 'string') updateData.phoneNumber = phoneNumber
            if (typeof countryCode === 'string') updateData.countryCode = countryCode
            if (typeof companyName === 'string') updateData.companyName = companyName
            if (typeof fullName === 'string') updateData.fullName = fullName

            if (Object.keys(updateData).length === 0) {
                return res.status(400).json({ message: 'No valid fields to update' })
            }

            const updatedUser = await storage.updateUser(userId, updateData)

            // Remove sensitive fields
            const { password, emailVerificationToken, role, ...safeUser } = updatedUser

            // Send role from session, not DB mutation
            res.json({ ...safeUser, role })
        } catch (error: any) {
            console.error('Error updating user profile:', error)
            res.status(500).json({ message: error.message })
        }
    })

    // Update user role (admin only)
    app.patch('/api/users/:id/role', requireStrictAdmin, async (req, res) => {
        try {
            const id = parseInt(req.params.id)
            if (isNaN(id)) {
                return res.status(400).json({ message: 'Invalid user ID' })
            }

            const { role } = req.body
            if (!role || !['admin', 'agent', 'normal'].includes(role)) {
                return res.status(400).json({ message: "Invalid role. Must be 'admin', 'agent', or 'normal'" })
            }

            const updatedUser = await storage.updateUserRole(id, role)

            // Remove password before sending back to client
            const { password, ...userWithoutPassword } = updatedUser

            res.json(userWithoutPassword)
        } catch (error: any) {
            res.status(404).json({ message: error.message })
        }
    })

    /**
     * Grant/revoke "complimentary" agent access (admin only) — the "act
     * fully free, on the admin's behalf" account type: no subscription
     * payment ever required, no free-trial listing cap, permanently active.
     * Rather than inventing a new bypass branch in subscriptionMiddleware
     * above, this reuses that middleware's EXISTING active-subscription
     * check as-is — it just sets subscriptionStatus: 'active' with a
     * membershipEndDate 100 years out, so the account is indistinguishable
     * from a real, current subscriber to every check already in this
     * codebase (subscriptionMiddleware here, the free_trial property cap in
     * POST /api/properties/create, and AdminUserManager's own subscriptions
     * tab). membershipPlan: 'complimentary' is the one honest marker that
     * this isn't a real paid plan, purely for the admin's own visibility —
     * same spirit as self-serve-listing.ts's membershipPlan: 'self-serve'
     * for its own special-cased accounts.
     *
     * Promotes role to 'agent' only if the account is currently 'normal' —
     * an existing agent keeps their role, and an existing admin (who
     * already bypasses subscriptionMiddleware entirely) is left untouched
     * rather than demoted.
     */
    app.patch('/api/users/:id/complimentary-access', requireStrictAdmin, async (req, res) => {
        try {
            const id = parseInt(req.params.id)
            if (isNaN(id)) {
                return res.status(400).json({ message: 'Invalid user ID' })
            }

            const { enabled } = req.body
            if (typeof enabled !== 'boolean') {
                return res.status(400).json({ message: "Field 'enabled' must be a boolean" })
            }

            const target = await storage.getUser(id)
            if (!target) {
                return res.status(404).json({ message: 'User not found' })
            }

            const update: Partial<typeof target> = enabled
                ? {
                      role: target.role === 'normal' ? 'agent' : target.role,
                      membershipPlan: 'complimentary',
                      subscriptionStatus: 'active',
                      membershipStartDate: new Date().toISOString(),
                      membershipEndDate: new Date(
                          new Date().setFullYear(new Date().getFullYear() + 100)
                      ).toISOString(),
                  }
                : {
                      // Revoke: only unwind what granting it set, and only if
                      // this account actually is the complimentary type -
                      // never touch a real paid plan by accident.
                      ...(target.membershipPlan === 'complimentary'
                          ? { membershipPlan: null, subscriptionStatus: 'inactive', membershipEndDate: null }
                          : {}),
                  }

            const updatedUser = await storage.updateUser(id, update as any)
            const { password, ...userWithoutPassword } = updatedUser
            res.json(userWithoutPassword)
        } catch (error: any) {
            console.error('[complimentary-access] update failed:', error)
            res.status(500).json({ message: error.message || 'Failed to update complimentary access' })
        }
    })

    // Flutterwave Property Deposit Payment
    app.post('/api/pay-property-deposit', async (req, res) => {
        try {
            const { transaction_id, propertyId } = req.body

            if (!transaction_id || !propertyId) {
                return res.status(400).json({
                    status: 'error',
                    message: 'Transaction ID and Property ID are required',
                })
            }

            const flutterwaveSecretKey = process.env.FLUTTERWAVE_SECRET_KEY

            if (!flutterwaveSecretKey) {
                return res.status(500).json({
                    status: 'error',
                    message: 'Flutterwave secret key is not configured',
                })
            }

            // Get the property details
            const property = await storage.getProperty(propertyId)

            if (!property) {
                return res.status(404).json({
                    status: 'error',
                    message: 'Property not found',
                })
            }

            // Verify the transaction with Flutterwave
            const response = await fetch(`https://api.flutterwave.com/v3/transactions/${encodeURIComponent(String(transaction_id))}/verify`, {
                method: 'GET',
                headers: {
                    Authorization: `Bearer ${flutterwaveSecretKey}`,
                    'Content-Type': 'application/json',
                },
            })

            const data = (await response.json()) as {
                status: string
                data: {
                    status: string
                    amount: number
                    currency: string
                    // Add other fields as needed
                }
            }

            // Check if the payment was successful
            if (data.status === 'success' && data.data.status === 'successful') {
                // Calculate 5% of the property price as the deposit (or use fixed deposit amount)
                const expectedDepositAmount = property.price * 0.05

                // Verify the amount matches the expected deposit
                const amount = data.data.amount
                const currency = data.data.currency

                // Allow some flexibility in the deposit amount (±5%)
                const lowerBound = expectedDepositAmount * 0.95
                const upperBound = expectedDepositAmount * 1.05

                if (amount >= lowerBound && amount <= upperBound && currency === 'UGX') {
                    // Here you would typically store this in a database
                    // For this example we'll just return success
                    return res.json({
                        status: 'success',
                        message: 'Deposit payment verified successfully',
                        data: {
                            propertyId,
                            depositAmount: amount,
                            timestamp: new Date().toISOString(),
                            refundPolicy: '5% processing fee on refunds',
                            receiptNumber: `DEP-${Date.now()}`,
                        },
                    })
                } else {
                    return res.status(400).json({
                        status: 'error',
                        message: 'Invalid deposit amount',
                        expected: expectedDepositAmount,
                        received: amount,
                    })
                }
            } else {
                return res.status(400).json({
                    status: 'error',
                    message: 'Payment verification failed',
                    data: data,
                })
            }
        } catch (error: any) {
            console.error('Deposit payment verification error:', error)
            return res.status(500).json({
                status: 'error',
                message: 'Error verifying deposit payment',
                error: error.message,
            })
        }
    })

    // Test endpoint: upload a single file to FTP tour folder
    // app.post("/api/upload/test-ftp", uploadTestFileToFTP);

    // Test endpoint to add more amenities
    app.get('/api/test/add-amenities', requireStrictAdmin, async (req, res) => {
        try {
            const amenities = [
                { name: 'WiFi', icon: 'wifi', description: 'High-speed internet access' },
                { name: 'Parking', icon: 'car', description: 'Secure parking space' },
                // { name: "Pool Access", icon: "swimming-pool", description: "Swimming pool access" },
                { name: 'Fitness Center', icon: 'dumbbell', description: 'On-site fitness facilities' },
                { name: 'Air Conditioning', icon: 'snowflake', description: 'Central air conditioning' },
                { name: 'Security', icon: 'shield', description: '24/7 security system' },
                { name: 'Garden', icon: 'tree', description: 'Private garden or balcony' },
                { name: 'Pet Friendly', icon: 'paw', description: 'Pet-friendly accommodation' },
                { name: 'Balcony', icon: 'home', description: 'Private balcony or terrace' },
                { name: 'Elevator', icon: 'arrow-up', description: 'Building elevator access' },
                { name: 'Storage', icon: 'box', description: 'Storage space available' },
                { name: 'Laundry', icon: 'washing-machine', description: 'In-unit or shared laundry' },
                { name: 'Wine Cellar', icon: 'wine', description: 'Wine storage facility' },
                { name: 'Home Theater', icon: 'tv', description: 'Home theater system' },
                { name: 'Library', icon: 'book', description: 'Private library or study' },
                { name: 'Art Studio', icon: 'palette', description: 'Art studio or creative space' },
                { name: 'Music Room', icon: 'music', description: 'Music room or studio' },
                { name: 'Wine Cellar', icon: 'wine', description: 'Wine storage facility' },
                { name: 'Home Theater', icon: 'tv', description: 'Home theater system' },
                { name: 'Library', icon: 'book', description: 'Private library or study' },
                { name: 'Art Studio', icon: 'palette', description: 'Art studio or creative space' },
                { name: 'Music Room', icon: 'music', description: 'Music room or studio' },
            ]

            for (const amenity of amenities) {
                await storage.createAmenity(amenity)
            }

            res.json({ message: 'Amenities added successfully', count: amenities.length })
        } catch (error) {
            console.error('Error adding amenities:', error)
            res.status(500).json({ message: 'Failed to add amenities' })
        }
    })

    // Property update endpoint
    // (A second, unauthenticated PATCH /api/properties/:id used to be here; the guarded one above always answered first.)

    // Setup routes to serve static files
    setupStaticFileRoutes(app)
    registerImageResizeRoute(app)

    // Upload property image (admin, agent, or property manager only)
    app.post('/api/upload/property-image', (req, res) => {
        console.log('=== PROPERTY IMAGE UPLOAD ENDPOINT ===')
        console.log('User role:', req.user?.role)
        console.log('Is authenticated:', req.isAuthenticated())

        // Check if user is authenticated
        if (!req.isAuthenticated()) {
            console.log('User not authenticated')
            return res.status(401).json({ message: 'Not authenticated' })
        }

        // Get user from request
        const user = req.user
        console.log('User object:', user)

        // Only check role if user is not an admin, agent, or property manager
        if (!user.role || (user.role !== 'admin' && user.role !== 'agent' && user.role !== 'property_manager')) {
            console.log('Unauthorized role:', user.role)
            return res.status(403).json({ message: 'Unauthorized. Admin, agent, or property manager role required.' })
        }

        console.log('User authorized for upload')

        uploadPropertyImage(req, res, (err: any) => {
            if (err) {
                return res.status(400).json({
                    status: 'error',
                    message: err.message,
                })
            }
            if (!req.file) {
                return res.status(400).json({
                    status: 'error',
                    message: 'No file uploaded',
                })
            }
            // If S3, return the S3 URL
            if ((req.file as any).s3Url) {
                return res.json({
                    status: 'success',
                    message: 'Image uploaded successfully',
                    imagePath: (req.file as any).s3Url,
                })
            }
            // Local fallback
            const imagePath = `/uploads/images/${req.file.filename}`
            res.json({
                status: 'success',
                message: 'Image uploaded successfully',
                imagePath,
            })
        })
    })


    // Admin: which existing listings have a cover photo that would not pass today's rules (too small, a flat graphic,
    // and with ?ai=1 also text laid over it or not a photograph). Reports only; it never changes a listing.
    app.get('/api/admin/photo-audit', requireStrictAdmin, async (req, res) => {
        try {
            const useAi = req.query.ai === '1'
            const limit = Math.min(Math.max(Number(req.query.limit) || 60, 1), 150)
            const properties = (await storage.getAllProperties()).filter(isPubliclyVisibleProperty).slice(0, limit)
            const flagged: { id: number; title: string; imageUrl: string; reason: string }[] = []
            let checked = 0
            let unreadable = 0
            let next = 0
            const worker = async () => {
                while (next < properties.length) {
                    const p = properties[next++]
                    if (!hasCoverPhoto(p)) {
                        flagged.push({ id: p.id, title: p.title, imageUrl: '', reason: 'No cover photo.' })
                        continue
                    }
                    try {
                        const url = /^https?:\/\//.test(p.imageUrl) ? p.imageUrl : new URL(p.imageUrl, `${req.protocol}://${req.get('host')}`).toString()
                        const r = await fetch(url, { signal: AbortSignal.timeout(8000) })
                        if (!r.ok) throw new Error(`HTTP ${r.status}`)
                        const verdict = await checkCoverPhoto(Buffer.from(await r.arrayBuffer()), { vision: useAi ? geminiVisionCheck : false })
                        checked++
                        if (!verdict.ok) flagged.push({ id: p.id, title: p.title, imageUrl: p.imageUrl, reason: verdict.reason ?? 'Failed the photo rules.' })
                    } catch {
                        unreadable++
                    }
                }
            }
            await Promise.all([worker(), worker(), worker()])
            res.json({ total: properties.length, checked, unreadable, aiCheck: useAi, flagged })
        } catch (error) {
            console.error('[photo-audit] failed:', error)
            res.status(500).json({ message: 'Photo audit failed' })
        }
    })

    // Virtual tour ZIP upload, direct to S3 (admin/agent only). The browser
    // PUTs the ZIP straight to S3 in parallel parts using presigned URLs
    // (see upload.ts's presignTourZipUpload for why multipart beats a
    // single request-through-our-server relay on both speed and
    // resilience) - our server is only involved before (presigning) and
    // after (pulling the finished upload back from S3 to extract and
    // republish it, in processTourFromS3).
    app.post('/api/upload/virtual-tour/:propertyId/presign-zip', ownerOrAdminOfProperty, presignTourZipUpload)
    app.post('/api/upload/virtual-tour/:propertyId/complete-multipart', ownerOrAdminOfProperty, completeTourZipMultipartUpload)
    app.post('/api/upload/virtual-tour/:propertyId/abort-multipart', ownerOrAdminOfProperty, abortTourZipMultipartUpload)
    app.post('/api/upload/virtual-tour/:propertyId/process-from-s3', ownerOrAdminOfProperty, processTourFromS3)

    // SSE endpoint for tour progress
    app.get('/api/upload/virtual-tour/progress/:jobId', sseTourProgress)

    // Guided room-capture upload: agents upload photos/video per room instead of
    // a pre-built tour ZIP. Reuses the same SSE progress endpoint above (jobId is generic).
    // The admin-only cross-property drafts overview gets the strict guard -
    // see listRoomCaptureDrafts' own doc comment for why.
    registerRoomCaptureRoutes(app, ownerOrAdminOfProperty, requireStrictAdmin)
    // Free AFCON 2027 BnB sign-up: no account needed, uploads go to the private staging prefix.
    registerAfconHostRoutes(app, requireStrictAdmin)
    registerPropertyVideoRoutes(app, ownerOrAdminOfProperty)
    registerPromoVideoRoutes(app, ownerOrAdminOfProperty)
    registerReelRoutes(app, ownerOrAdminOfProperty)
    registerAgentContentRoutes(app)
    registerPromoDeliveryRoutes(app, ownerOrAdminOfProperty)
    registerPublicApiRoutes(app)

    // Get tour preview endpoint
    app.get('/api/tours/preview/:propertyId', async (req, res) => {
        try {
            const propertyId = req.params.propertyId
            if (!propertyId) {
                return res.status(400).json({ message: 'Property ID is required' })
            }

            // Get property to check if it has a tour
            const property = await storage.getProperty(parseInt(propertyId))
            if (!property) {
                return res.status(404).json({ message: 'Property not found' })
            }

            if (!property.hasTour || !property.tourUrl) {
                return res.status(404).json({ message: 'No tour available for this property' })
            }

            // Return tour information for preview
            res.json({
                propertyId: property.id,
                propertyTitle: property.title,
                tourUrl: property.tourUrl,
                previewHtml: `
          <!DOCTYPE html>
          <html>
          <head>
            <title>Virtual Tour - ${property.title}</title>
            <style>
              body { margin: 0; padding: 0; font-family: Arial, sans-serif; }
              .tour-container { width: 100%; height: 100vh; position: relative; }
              .tour-iframe { width: 100%; height: 100%; border: none; }
              .loading { 
                position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
                background: rgba(0,0,0,0.8); color: white; padding: 20px; border-radius: 8px;
              }
            </style>
          </head>
          <body>
            <div class="tour-container">
              <div class="loading" id="loading">Loading Virtual Tour...</div>
              <iframe class="tour-iframe" src="${property.tourUrl}" 
                      onload="document.getElementById('loading').style.display='none'"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowfullscreen>
              </iframe>
            </div>
          </body>
          </html>
        `,
            })
        } catch (error: any) {
            console.error('Error getting tour preview:', error)
            res.status(500).json({ message: error.message })
        }
    })

    // POST /api/setup-dynamodb was removed: it was open to everyone and overwrote user #1 with a default admin account.

    // Debug endpoint to check DynamoDB property keys
    app.get('/api/debug/property-keys', requireStrictAdmin, async (req, res) => {
        try {
            console.log('[DEBUG] Scanning DynamoDB properties table for all keys...')
            const items = await DynamoDBUtils.scanTable(TABLES.PROPERTIES)

            const keyInfo = items.map((item) => ({
                id: item.id,
                idType: typeof item.id,
                title: item.title || 'Unknown',
                // Show first few properties of the item
                sample: Object.keys(item).slice(0, 5),
            }))

            console.log('[DEBUG] Found property keys:', keyInfo)

            res.json({
                message: `Found ${items.length} properties`,
                keys: keyInfo,
                searchingFor: req.query.search || null,
            })
        } catch (error: any) {
            console.error('[ERROR] Failed to scan property keys:', error)
            res.status(500).json({ error: error.message })
        }
    })

    // Notification Hub routes
    app.use('/api/notifications', notificationRoutes)

    // Property reviews & ratings
    app.use('/api/reviews', reviewRoutes)

    // AI assistant / description generation (Gemini)
    app.use('/api/ai', aiRoutes)

    // GENE Platform — additive scaffolding, 4 teams / 16 modules (see docs/GENE_PLATFORM.md)
    registerGeneChatRoutes(app, adminMiddleware)
    registerKevinVoiceRoutes(app)
    registerVoiceLabRoutes(app)
    registerKevinSttRoutes(app)
    registerKevinKnowledgeRoutes(app)
    registerTourHealthRoutes(app)
    registerAuctionRoutes(app)
    registerPaymentSettingsRoutes(app)
    registerPartnerProgramRoutes(app)
    registerCryptoBuyRoutes(app)
    registerUsdRateRoutes(app)
    startPartnerProgramService()
    startOwnerAssistantService()
    registerDataRequestRoutes(app)
    startAuctionService()
    scheduleTourHealthAtStartup()
    registerGeneIngestionRoutes(app, requireStrictAdmin)
    registerGeneAnalyticsRoutes(app, requireStrictAdmin)
    registerAnalyticsExportRoutes(app, adminMiddleware)
    registerAgentPortfolioRoutes(app)
    registerGeneLearningLoopRoutes(app, requireStrictAdmin)
    registerDataPartnershipsRoutes(app, requireStrictAdmin)
    registerListingsApiRoutes(app, requireStrictAdmin)
    registerWhatsappRoutes(app, requireStrictAdmin)
    registerDataQualityRoutes(app, requireStrictAdmin)
    registerPaymentsCoreRoutes(app, requireStrictAdmin)
    registerBtcPaymentsRoutes(app, requireStrictAdmin)
    registerInvestorAnalyticsRoutes(app, requireStrictAdmin)
    registerListingsLifecycleRoutes(app, requireStrictAdmin)
    registerContentPromotionRoutes(app, requireStrictAdmin)
    registerSupportRoutes(app, requireStrictAdmin)
    registerInfraHealthRoutes(app, requireStrictAdmin)
    registerQaSecurityRoutes(app, requireStrictAdmin)
    registerBtcQrRoutes(app, requireStrictAdmin)
    registerSlackBridgeRoutes(app, requireStrictAdmin)
    registerAgentWhatsappOnboardingRoutes(app, requireStrictAdmin)
    registerTourAccessPassRoutes(app, requireStrictAdmin)
    registerSimilarPropertiesPassRoutes(app)
    registerPersonalAgentRoutes(app)
    registerKevinAlertRoutes(app)
    registerReferralRewardsRoutes(app, requireStrictAdmin)
    registerListingEarningsRoutes(app, requireStrictAdmin)
    registerBuildingRecommendationRoutes(app)
    registerBnbBookingRoutes(app)
    registerWhatsappConciergeRoutes(app)
    registerMessagingRoutes(app, requireStrictAdmin)
    registerLandlordHubRoutes(app)
    registerMagicLoginRoutes(app)
    registerSelfServeListingRoutes(app)
    registerWhatsappGrowthRoutes(app)

    // Monetization playbook (2026-08-29) implementation pass — see
    // docs/GENE_PLATFORM.md v1.6. Each is additive/independent; none touches
    // an existing route or table.
    registerBoostPlacementRoutes(app, requireStrictAdmin)
    registerListingTrustRoutes(app, requireStrictAdmin)
    registerListingPhotoRoutes(app)
    registerRumRoutes(app)
    registerCountrySpotRoutes(app)
    startCountrySpotService()
    registerSuccessFeeRoutes(app, requireStrictAdmin)
    registerTourProductionBookingRoutes(app, requireStrictAdmin)
    registerLeadMeteringRoutes(app, requireStrictAdmin)
    registerTenantConsentRoutes(app)

    // Popup Google sign-in, admin user-analytics dashboard, web push
    // subscriptions, and the unified admin broadcast tool — see
    // docs/GENE_PLATFORM.md v1.8. Each is additive/independent.
    registerGoogleAuthRoutes(app)
    // Strict admin only (not agents) — platform-wide user PII and
    // mass-messaging blast radius, same reasoning as payout-approvals.
    registerUserAnalyticsRoutes(app, requireStrictAdmin)
    registerWebPushRoutes(app, requireStrictAdmin)
    registerBroadcastRoutes(app, requireStrictAdmin)
    registerRentRailRoutes(app, requireStrictAdmin)
    registerPayoutPhoneRoutes(app)

    // Africa real estate media pulse — see docs/GENE_PLATFORM.md v1.15.
    // Public (no auth): backs the homepage hero's live news panel.
    registerAfricaMediaFeedRoutes(app)

    // AI Workforce — 10 scoped "employee agent" roles (content, newsroom
    // analytics, inbound-only lead replies, human-confirmed sales assist,
    // credential-gated social publishing, listing quality audits). See
    // docs/GENE_PLATFORM.md v1.16 and server/gene/ai-workforce.ts's header
    // for the outreach/sales-authority limits this module deliberately
    // will not cross.
    registerAiWorkforceRoutes(app, requireStrictAdmin)

    // Admin endpoint to manually trigger reminders for testing
    app.post('/api/admin/test-reminders', requireStrictAdmin, async (_req: any, res: any) => {
        try {
            console.log('[Admin] Manually triggering reminders...')
            await Promise.all([runDepositReminders(), runViewingReminders()])
            res.json({ message: 'Reminders triggered successfully' })
        } catch (error: any) {
            console.error('[Admin] Error triggering reminders:', error)
            res.status(500).json({ message: error.message })
        }
    })

    // Admin-only: trigger today's social media post immediately instead of waiting
    // for the daily cron. Returns per-platform status (posted/skipped/failed).
    app.post('/api/admin/social/post-now', async (req: any, res: any) => {
        try {
            if (!req.isAuthenticated() || !req.user || req.user.role !== 'admin') {
                return res.status(403).json({ message: 'Unauthorized. Admin role required.' })
            }
            console.log('[Admin] Manually triggering daily social post...')
            const results = await postDailyUpdate()
            res.json({ results })
        } catch (error: any) {
            console.error('[Admin] Error triggering social post:', error)
            res.status(500).json({ message: error.message })
        }
    })

    // Initialize S3 tour hosting on server startup
    try {
        const { initializeS3 } = await import('./s3-tour-hosting')
        await initializeS3()
        console.log('✅ S3 tour hosting initialized successfully')
    } catch (error) {
        console.warn('⚠️ Failed to initialize S3 tour hosting:', error)
        console.warn('Virtual tour uploads may not work properly')
    }

    const httpServer = createServer(app)
    return httpServer
}

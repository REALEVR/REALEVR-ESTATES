import cron from 'node-cron'
import { runDepositReminders } from './dailyReminders'
import { runMonthlyPromos, runReadyTodayPromos } from '../promo-delivery'
import { runNightlyReels } from '../reels'
import { runViewingReminders } from './viewingReminders'
import { postDailyUpdate } from '../social'
import { sendWeeklyAnalyticsExport } from '../gene/analytics-export'
import { runTourHealth } from '../gene/tour-health'
import { finalizeDueAuctions } from '../gene/auctions'
import { sendPendingInvites } from '../gene/partner-program'
import { runKnowledgeIngest } from '../gene/kevin-knowledge'
import { runKevinAlerts } from '../gene/kevin-alerts'

let initialized = false

export function initCronJobs(): void {
    if (initialized) {
        console.log('[Cron] Jobs already initialized, skipping.')
        return
    }
    initialized = true

    // Promo videos for owners: the 1st of each month at 07:00 UTC (10:00 in Kampala), only for homes that are empty
    // and ready; and every day at 06:00 UTC for homes whose "empty from" date is today.
    cron.schedule('0 7 1 * *', () => { void runMonthlyPromos() }, { timezone: 'UTC' })
    cron.schedule('0 6 * * *', () => { void runReadyTodayPromos() }, { timezone: 'UTC' })

    // Reels for RealEVR's own channels: a few homes a night at 23:30 UTC (02:30 in Kampala), when few people are on the site.
    cron.schedule('30 23 * * *', () => { void runNightlyReels().catch((e) => console.error('[reels] nightly run failed', e?.message)) }, { timezone: 'UTC' })

    // Daily deposit reminders at 00:00 UTC
    cron.schedule('0 0 * * *', async () => {
        console.log('[Cron] Triggering daily deposit reminders...')
        await runDepositReminders()
    }, { timezone: 'UTC' })

    // Viewing confirmation reminders at 09:00 UTC
    cron.schedule('0 9 * * *', async () => {
        console.log('[Cron] Triggering viewing confirmation reminders...')
        await runViewingReminders()
    }, { timezone: 'UTC' })

    // Daily social media post (Facebook/Instagram/X/LinkedIn), schedule configurable
    // via SOCIAL_POST_CRON. Each platform silently skips if not yet configured.
    const socialCron = process.env.SOCIAL_POST_CRON || '0 12 * * *'
    cron.schedule(socialCron, async () => {
        console.log('[Cron] Triggering daily social media post...')
        await postDailyUpdate()
    }, { timezone: 'UTC' })

    // Weekly property analytics export (WhatsApp + email to the platform
    // owner) — every Saturday at exactly 10:00 AM, East Africa Time (the
    // business's own timezone, not UTC like the jobs above — "10am" means
    // the owner's local wall-clock time). See ../gene/analytics-export.ts.
    cron.schedule('0 10 * * 6', async () => {
        console.log('[Cron] Triggering weekly property analytics export...')
        await sendWeeklyAnalyticsExport()
    }, { timezone: 'Africa/Kampala' })

    // Live auctions close on the minute: the winner is fixed and everyone concerned is told.
    cron.schedule('* * * * *', () => {
        finalizeDueAuctions().catch((err) => console.error('[Cron] closing auctions failed:', err))
    }, { timezone: 'UTC' })

    // Partner-programme invitations go out a few at a time (PARTNER_INVITES_PER_RUN, default 20) so a mailbox is never flooded.
    cron.schedule('11 * * * *', () => {
        sendPendingInvites().catch((err) => console.error('[Cron] sending partner invitations failed:', err))
    }, { timezone: 'UTC' })

    // Kevin keeps learning: every three hours the next few countries (and a couple of world property feeds) are read,
    // so every country is covered about every two and a half days. KEVIN_KB_CRON changes the schedule, KEVIN_KB=off stops it.
    if (process.env.KEVIN_KB !== 'off') {
        cron.schedule(process.env.KEVIN_KB_CRON || '23 */3 * * *', () => {
            runKnowledgeIngest().catch((err) => console.error('[Cron] Kevin knowledge run failed:', err))
        }, { timezone: 'UTC' })
        // And once soon after every start, so a fresh deploy is not a week behind.
        setTimeout(() => {
            runKnowledgeIngest().catch((err) => console.error('[Cron] first Kevin knowledge run failed:', err))
        }, 90_000)
    }

    // New-listing alerts visitors asked Kevin for: once an hour, each new listing is checked against every visitor who
    // switched alerts on (see gene/kevin-alerts.ts). KEVIN_ALERTS_CRON changes the schedule, KEVIN_ALERTS=off stops it.
    if (process.env.KEVIN_ALERTS !== 'off') {
        cron.schedule(process.env.KEVIN_ALERTS_CRON || '37 * * * *', () => {
            void runKevinAlerts()
        }, { timezone: 'UTC' })
    }

    // Every virtual tour is opened the way a visitor's browser would, every six hours; broken ones are reported
    // to the administrators (dashboard bell, email, WhatsApp). TOUR_HEALTH_CRON changes the schedule.
    cron.schedule(process.env.TOUR_HEALTH_CRON || '17 */6 * * *', async () => {
        console.log('[Cron] Checking that every virtual tour loads...')
        await runTourHealth().catch((err) => console.error('[Cron] tour health check failed:', err))
    }, { timezone: 'UTC' })

    console.log(`[Cron] Scheduled jobs initialized: tour health (every 6h), deposit reminders (00:00 UTC), viewing reminders (09:00 UTC), social post (${socialCron} UTC), weekly analytics export (Sat 10:00 EAT)`)
}

export { runDepositReminders, runViewingReminders, postDailyUpdate, sendWeeklyAnalyticsExport }

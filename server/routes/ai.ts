import { GEMINI_CHAT_MODELS } from '../gene/ai-provider'
import { Router } from 'express'
import { Type } from '@google/genai'
import { storage } from '../storage'
import { hashPassword } from '../auth'
import { getGeminiClient as getClient } from '../lib/gemini'
import { notifyAdminsOfNewSignup } from '../gene/admin-notify'

const router = Router()

// POST /api/ai/chat used to live here (Gemini-only, single-turn, no memory
// or property context) - the floating AI Assistant widget now calls
// /api/gene/chat instead (server/gene/chat.ts), the same backend the
// signed-in "My Agent" chat and the WhatsApp concierge use, via the shared
// multi-provider server/gene/ai-provider.ts (Claude, then ChatGPT, then
// Gemini). One assistant brain instead of two.

// POST /api/ai/generate-description - Draft a listing description from title + location.
// Restricted to authenticated agents/admins, mirroring how property creation is gated elsewhere.
router.post('/generate-description', async (req: any, res: any) => {
    try {
        if (!req.isAuthenticated || !req.isAuthenticated() || !req.user) {
            return res.status(401).json({ message: 'Not authenticated' })
        }
        if (!['admin', 'agent'].includes(req.user.role)) {
            return res.status(403).json({ message: 'Only agents and admins can generate descriptions' })
        }

        const { title, location, propertyType } = req.body || {}
        if (!title || !location) {
            return res.status(400).json({ message: 'Title and location are required' })
        }

        const ai = getClient()
        if (!ai) {
            return res.status(503).json({
                message: 'AI description generation is not configured. Set GEMINI_API_KEY on the server.',
            })
        }

        const prompt = `Generate a professional and enticing real estate listing description for a ${
            propertyType || 'property'
        } in Uganda with the following details:
Title: ${title}
Location: ${location}

Highlight modern features, security, and convenience. Keep it under 150 words and do not use markdown formatting.`

        const response = await ai.models.generateContent({
            model: GEMINI_CHAT_MODELS[0],
            contents: prompt,
        })

        res.json({ description: response.text || '' })
    } catch (error: any) {
        console.error('[AI] Description generation error:', error)
        // Surface the actual reason where it's safe to (Gemini's own error
        // text describes API-usage problems - quota, an invalid/expired
        // key, a bad model name - never a secret) instead of an opaque
        // "try again" that gives neither the agent nor whoever's debugging
        // this anything to act on. A rate limit/quota hit is retryable, so
        // it gets its own status the client can treat differently.
        const detail: string = error?.message || String(error)
        const isRateLimited = error?.status === 429 || /RESOURCE_EXHAUSTED|rate.?limit|quota/i.test(detail)
        if (isRateLimited) {
            return res.status(429).json({
                message: "The AI description generator is temporarily rate-limited — wait a moment and try again, or write the description yourself.",
            })
        }
        res.status(500).json({
            message: `Failed to generate description: ${detail.slice(0, 200)}`,
        })
    }
})

// --- Conversational sign-in ---
// Instead of a standard signup form, a visitor chats with the AI, which extracts a
// structured profile (name/email/phone/role) as the conversation goes. The password
// itself is never sent to Gemini - it's collected by a dedicated UI step and only
// touches /onboarding-register below.

const ONBOARDING_SYSTEM_INSTRUCTION =
    "You are the friendly signup concierge for RealEVR Estates, a Ugandan real-estate platform with " +
    "immersive VR property tours. A new visitor needs an account before they can use the site. Have a " +
    "warm, natural conversation to collect exactly four things: their full name, email address, phone " +
    "number, and whether they're primarily here as a 'tenant' (looking to rent/buy) or a 'landlord' " +
    "(listing properties - map this to role \"agent\"). Ask for whatever is still missing, one or two " +
    "things at a time, don't interrogate. Confirm details back to them naturally. Merge anything you " +
    "learn into the profile you return - never drop previously-known fields. Once you have a plausible " +
    "full name, a valid-looking email, a phone number, and a role, say something warm like their profile " +
    "is ready and the last step is choosing a password, and set readyForPassword to true. Keep replies to " +
    "2-3 sentences."

const onboardingResponseSchema = {
    type: Type.OBJECT,
    properties: {
        reply: { type: Type.STRING },
        profile: {
            type: Type.OBJECT,
            properties: {
                fullName: { type: Type.STRING },
                email: { type: Type.STRING },
                phone: { type: Type.STRING },
                role: { type: Type.STRING, enum: ['tenant', 'agent'] },
            },
        },
        readyForPassword: { type: Type.BOOLEAN },
    },
    required: ['reply', 'profile', 'readyForPassword'],
}

// POST /api/ai/onboarding-chat - one turn of the conversational sign-in.
router.post('/onboarding-chat', async (req: any, res: any) => {
    try {
        const { message, history, profile } = req.body || {}
        if (!message || typeof message !== 'string' || !message.trim()) {
            return res.status(400).json({ message: 'A message is required' })
        }

        const ai = getClient()
        if (!ai) {
            return res.status(503).json({
                message: 'Conversational sign-in is not configured. Set GEMINI_API_KEY on the server.',
            })
        }

        const priorTurns: string[] = Array.isArray(history)
            ? history.slice(-10).map((h: any) => `${h.role === 'user' ? 'Visitor' : 'You'}: ${h.text}`)
            : []

        const prompt = [
            ...priorTurns,
            `Known profile so far: ${JSON.stringify(profile || {})}`,
            `Visitor: ${message}`,
        ].join('\n')

        const response = await ai.models.generateContent({
            model: GEMINI_CHAT_MODELS[0],
            contents: prompt,
            config: {
                systemInstruction: ONBOARDING_SYSTEM_INSTRUCTION,
                responseMimeType: 'application/json',
                responseSchema: onboardingResponseSchema,
            },
        })

        let parsed
        try {
            parsed = JSON.parse(response.text || '{}')
        } catch {
            parsed = { reply: response.text || "Sorry, could you say that again?", profile: profile || {}, readyForPassword: false }
        }

        // Merge rather than trust the model to always echo back known fields.
        const mergedProfile = { ...(profile || {}), ...(parsed.profile || {}) }
        Object.keys(mergedProfile).forEach((k) => {
            if (!mergedProfile[k]) delete mergedProfile[k]
        })

        res.json({
            reply: parsed.reply || "Could you tell me a bit more?",
            profile: mergedProfile,
            readyForPassword: Boolean(parsed.readyForPassword) && Boolean(mergedProfile.fullName && mergedProfile.email && mergedProfile.phone && mergedProfile.role),
        })
    } catch (error: any) {
        console.error('[AI] Onboarding chat error:', error)
        res.status(500).json({ message: 'Sign-in assistant is temporarily unavailable. Please try again.' })
    }
})

// POST /api/ai/onboarding-register - final step: create the account from the profile
// the conversation collected, plus a password entered directly (never via chat/Gemini).
router.post('/onboarding-register', async (req: any, res: any) => {
    try {
        const { fullName, email, phone, role, password, confirmPassword } = req.body || {}

        if (!fullName || !email || !phone || !role) {
            return res.status(400).json({ message: 'Missing profile information' })
        }
        if (!['tenant', 'agent'].includes(role)) {
            return res.status(400).json({ message: 'Invalid role' })
        }
        if (!password || password.length < 6) {
            return res.status(400).json({ message: 'Password must be at least 6 characters' })
        }
        if (password !== confirmPassword) {
            return res.status(400).json({ message: 'Passwords do not match' })
        }

        const existingEmailUser = await storage.getUserByEmail(email)
        if (existingEmailUser) {
            return res.status(400).json({ message: 'An account with that email already exists. Please sign in instead.' })
        }

        // Derive a unique username from the email's local part.
        const base = String(email).split('@')[0].replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'user'
        let username = base
        let suffix = 0
        while (await storage.getUserByUsername(username)) {
            suffix += 1
            username = `${base}${suffix}`
        }

        const hashed = await hashPassword(password)
        const user = await storage.createUser({
            username,
            password: hashed,
            email,
            fullName,
            phoneNumber: phone,
            role: role === 'agent' ? 'agent' : 'normal',
            isVerified: false, // the address is not proven yet; marking it verified let anyone pre-claim someone else's email
            subscriptionStatus: 'inactive',
        } as any)

        // Fire-and-forget: this is the primary sign-up flow today
        // (AuthGate.tsx's sign-up tab), so admins need to hear about it the
        // same way they do for POST /api/register — in-app, email, and both
        // WhatsApp numbers (see gene/admin-notify.ts).
        void notifyAdminsOfNewSignup(user)

        req.login(user, (err: any) => {
            if (err) {
                console.error('[AI] Onboarding auto-login error:', err)
                return res.status(500).json({ message: 'Account created, but automatic sign-in failed. Please log in.' })
            }
            const { password: _pw, ...safeUser } = user as any
            res.status(201).json({ user: safeUser })
        })
    } catch (error: any) {
        console.error('[AI] Onboarding register error:', error)
        res.status(500).json({ message: error.message || 'Failed to create account' })
    }
})

export default router

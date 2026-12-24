import { REALEVR_WHATSAPP, displayNumber, waLink, welcomeChatText } from '../shared/whatsapp-contacts'
import nodemailer from 'nodemailer'
import type SMTPTransport from 'nodemailer/lib/smtp-transport'

// Email configuration
const createTransporter = () => {
    // Gmail over SMTP. OAuth2 only works with a refresh token (GOOGLE_EMAIL_REFRESH_TOKEN); without one nodemailer can
    // never get an access token ("Can't create new access token for user"), so fall back to a plain login, which
    // needs EMAIL_PASSWORD to be a Gmail app password (Google Account > Security > App passwords).
    const timeouts = { connectionTimeout: 8_000, greetingTimeout: 8_000, socketTimeout: 15_000 }
    const refreshToken = process.env.GOOGLE_EMAIL_REFRESH_TOKEN
    if (refreshToken) {
        return nodemailer.createTransport({
            service: 'gmail',
            ...timeouts,
            auth: {
                type: 'OAuth2',
                user: process.env.EMAIL_USER,
                clientId: process.env.GOOGLE_EMAIL_CLIENT_ID,
                clientSecret: process.env.GOOGLE_EMAIL_CLIENT_SECRET,
                refreshToken,
            },
        } as SMTPTransport.Options)
    }
    return nodemailer.createTransport({
        service: 'gmail',
        ...timeouts,
        auth: { user: process.env.EMAIL_USER, pass: (process.env.EMAIL_PASSWORD || '').replace(/\s+/g, '') },
    } as SMTPTransport.Options)
}

export interface EmailAttachment {
    filename: string
    content: string | Buffer
    contentType?: string
}

export interface EmailOptions {
    to: string
    subject: string
    html: string
    text?: string
    attachments?: EmailAttachment[]
}

/**
 * Email over HTTPS (Resend), which works on hosts that block SMTP ports (Railway does on some plans). Used first when
 * RESEND_API_KEY is set; EMAIL_FROM must be an address on a domain verified at Resend (or onboarding@resend.dev to test).
 */
async function sendViaResend(options: EmailOptions): Promise<boolean | null> {
    const key = (process.env.RESEND_API_KEY || '').trim()
    if (!key) return null
    try {
        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                from: process.env.EMAIL_FROM || 'RealEVR Estates <onboarding@resend.dev>',
                to: [options.to],
                subject: options.subject,
                html: options.html,
                ...(options.text ? { text: options.text } : {}),
                ...(options.attachments?.length
                    ? { attachments: options.attachments.map((a) => ({ filename: a.filename, content: Buffer.from(a.content).toString('base64') })) }
                    : {}),
            }),
            signal: AbortSignal.timeout(15_000),
        })
        if (!res.ok) {
            console.error('Resend could not send the email:', res.status, (await res.text().catch(() => '')).slice(0, 200))
            return false
        }
        return true
    } catch (error) {
        console.error('Resend email failed:', error)
        return false
    }
}

export const sendEmail = async (options: EmailOptions): Promise<boolean> => {
    const viaHttps = await sendViaResend(options)
    if (viaHttps === true) return true
    try {
        const transporter = createTransporter()

        const mailOptions = {
            from: process.env.EMAIL_FROM || 'noreply@realevr.com',
            to: options.to,
            subject: options.subject,
            html: options.html,
            text: options.text,
            attachments: options.attachments,
        }

        const result = await transporter.sendMail(mailOptions)
        console.log('Email sent successfully:', result.messageId)

        // For development, log the preview URL
        if (process.env.NODE_ENV !== 'production') {
            console.log('Preview URL:', nodemailer.getTestMessageUrl(result as SMTPTransport.SentMessageInfo))
        }

        return true
    } catch (error) {
        console.error('Error sending email:', error)
        return false
    }
}

/**
 * The platform owner's own email(s) — always emailed for every admin
 * notification below, regardless of what's on file for admin-role user
 * accounts in the DB. This is the guard against the DB roster being empty,
 * stale, or missing an email on the right account: without it, every admin
 * notification silently depends on realevrug@gmail.com actually being the
 * verified email on a real admin-role user, which nothing here can confirm
 * from code. Overridable via ADMIN_NOTIFICATION_EMAILS (comma-separated)
 * without a code change if the owner's address(es) ever change.
 */
const DEFAULT_ADMIN_NOTIFICATION_EMAILS = ['realevrug@gmail.com']
function getGuaranteedAdminEmails(): string[] {
    const raw = process.env.ADMIN_NOTIFICATION_EMAILS
    if (!raw) return DEFAULT_ADMIN_NOTIFICATION_EMAILS
    const parsed = raw.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
    return parsed.length ? parsed : DEFAULT_ADMIN_NOTIFICATION_EMAILS
}

/**
 * Sends a plain notification email to every admin-role user on file, so the
 * admin doesn't have to be watching the in-app notification bell/inbox to
 * hear about a new signup, a new agent upload, or a new support message —
 * PLUS the guaranteed owner address(es) above, always, deduplicated against
 * whatever admin-role users already resolve to the same address. Admin
 * emails are looked up dynamically via storage.getAllUsers() rather than
 * hardcoded, so this keeps working if the admin roster changes.
 * Best-effort: a missing EMAIL_USER/EMAIL_PASSWORD config just means
 * nothing gets sent (sendEmail already no-throws on a misconfigured
 * transporter) — never blocks the caller's own flow.
 */
export const sendEmailToAdmins = async (
    subject: string,
    html: string,
    text?: string,
    attachments?: EmailAttachment[]
): Promise<{ sent: number; attempted: number }> => {
    try {
        const { storage } = await import('./storage')
        const users = await storage.getAllUsers()
        const dbAdminEmails = users.filter((u) => u.role === 'admin' && u.email).map((u) => u.email.toLowerCase())
        const recipients = Array.from(new Set([...dbAdminEmails, ...getGuaranteedAdminEmails()]))

        let sent = 0
        for (const email of recipients) {
            const ok = await sendEmail({ to: email, subject, html, text, attachments })
            if (ok) sent += 1
        }
        return { sent, attempted: recipients.length }
    } catch (error) {
        console.error('Error notifying admins by email:', error)
        // Even a failure looking up the DB admin roster shouldn't cost the
        // owner their email — fall back to just the guaranteed address(es).
        try {
            let sent = 0
            const recipients = getGuaranteedAdminEmails()
            for (const email of recipients) {
                const ok = await sendEmail({ to: email, subject, html, text, attachments })
                if (ok) sent += 1
            }
            return { sent, attempted: recipients.length }
        } catch {
            return { sent: 0, attempted: 0 }
        }
    }
}

export const generateVerificationEmailHTML = (verificationUrl: string, userName: string, token: string): string => {
    return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Verify Your Email - RealEVR Estates</title>
        <style>
            body {
                font-family: Arial, sans-serif;
                line-height: 1.6;
                color: #333;
                max-width: 600px;
                margin: 0 auto;
                padding: 20px;
            }
            .header {
                background-color: #FF5A5F;
                color: white;
                padding: 20px;
                text-align: center;
                border-radius: 8px 8px 0 0;
            }
            .content {
                background-color: #f9f9f9;
                padding: 30px;
                border-radius: 0 0 8px 8px;
            }
            .button {
                display: inline-block;
                background-color: #FF5A5F;
                color: white;
                padding: 12px 30px;
                text-decoration: none;
                border-radius: 5px;
                margin: 20px 0;
                font-weight: bold;
            }
            .token-box {
                background-color: #e8f4fd;
                border: 2px solid #2196F3;
                border-radius: 8px;
                padding: 20px;
                text-align: center;
                margin: 20px 0;
            }
            .token {
                font-family: 'Courier New', monospace;
                font-size: 24px;
                font-weight: bold;
                color: #1976D2;
                letter-spacing: 2px;
                margin: 10px 0;
            }
            .footer {
                text-align: center;
                margin-top: 30px;
                color: #666;
                font-size: 14px;
            }
        </style>
    </head>
    <body>
        <div class="header">
            <h1>Welcome to RealEVR Estates!</h1>
        </div>
        <div class="content">
            <h2>Hello ${userName},</h2>
            <p>Thank you for registering with RealEVR Estates! To complete your registration and start exploring virtual property tours, please verify your email address.</p>

            <div class="token-box">
                <h3 style="margin-top: 0; color: #1976D2;">Your Verification Code</h3>
                <div class="token">${token}</div>
                <p style="margin-bottom: 0; font-size: 14px; color: #666;">Enter this code on the verification page</p>
            </div>

            <p><strong>Option 1:</strong> Enter the verification code above on our verification page.</p>

            <p><strong>Option 2:</strong> Click the button below to verify automatically:</p>

            <a href="${verificationUrl}" class="button">Verify Email Address</a>

            <p>If the button doesn't work, you can also copy and paste this link into your browser:</p>
            <p style="word-break: break-all; color: #FF5A5F; font-size: 12px;">${verificationUrl}</p>

            <p><strong>This verification code will expire in 24 hours.</strong></p>

            <p><strong>Say hi on WhatsApp</strong> and save our numbers. We help with listings, promo videos and tenants:</p>
            <p>${REALEVR_WHATSAPP.map((n) => `<a href="${waLink(n, welcomeChatText(userName))}" style="display:inline-block;background:#25D366;color:#fff;padding:10px 16px;border-radius:999px;text-decoration:none;font-weight:bold;margin:0 6px 6px 0">WhatsApp ${displayNumber(n)}</a>`).join('')}</p>

            <p>If you didn't create an account with RealEVR Estates, please ignore this email.</p>

            <p>Best regards,<br>The RealEVR Estates Team</p>
        </div>
        <div class="footer">
            <p>&copy; ${new Date().getFullYear()} RealEVR Estates. All rights reserved.</p>
            <p>This is an automated email. Please do not reply to this message.</p>
        </div>
    </body>
    </html>
  `
}

export const generateVerificationEmailText = (verificationUrl: string, userName: string, token: string): string => {
    return `
Hello ${userName},

Thank you for registering with RealEVR Estates! To complete your registration and start exploring virtual property tours, please verify your email address.

YOUR VERIFICATION CODE: ${token}

Option 1: Enter the verification code above on our verification page.

Option 2: Visit the following link to verify automatically:
${verificationUrl}

This verification code will expire in 24 hours.

Say hi on WhatsApp and save our numbers: ${REALEVR_WHATSAPP.map((n) => `${displayNumber(n)} (${waLink(n, welcomeChatText(userName))})`).join(' or ')}

If you didn't create an account with RealEVR Estates, please ignore this email.

Best regards,
The RealEVR Estates Team

© ${new Date().getFullYear()} RealEVR Estates. All rights reserved.
This is an automated email. Please do not reply to this message.
  `
}

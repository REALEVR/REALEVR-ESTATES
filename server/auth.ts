import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import { Express } from "express";
import session from "express-session";
import { scrypt, randomBytes, timingSafeEqual, createHash } from "crypto";
import { promisify } from "util";
import { storage } from "./storage";
import { User as SelectUser } from "@shared/schema";
import { sendEmail, generateVerificationEmailHTML, generateVerificationEmailText } from "./email-service";
import { notifyAdminsOfNewSignup } from "./gene/admin-notify";


declare global {
  namespace Express {
    interface User extends SelectUser {}
  }
}

const scryptAsync = promisify(scrypt);

// Exported so other additive modules (e.g. server/gene/self-serve-listing.ts,
// which auto-creates an account for a phone-verified landlord who never set
// a password) can hash a securely-random password the same way real user
// registration does, instead of duplicating this logic.
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const buf = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${buf.toString("hex")}.${salt}`;
}

async function comparePasswords(supplied: string, stored: string) {
  try {
    // Every account must have a properly salted+hashed password. Reject anything else
    // outright rather than falling back to a plaintext comparison.
    if (!stored.includes('.')) {
      console.error("Password comparison error: stored password is not in the expected hash.salt format");
      return false;
    }

    const [hashed, salt] = stored.split(".");
    const hashedBuf = Buffer.from(hashed, "hex");
    const suppliedBuf = (await scryptAsync(supplied, salt, 64)) as Buffer;
    if (hashedBuf.length !== suppliedBuf.length) return false;
    return timingSafeEqual(hashedBuf, suppliedBuf);
  } catch (error) {
    console.error("Password comparison error:", error);
    return false;
  }
}

// Email verification helper functions
function generateVerificationToken(): string {
  return randomBytes(32).toString('hex');
}

function generateVerificationExpiry(): string {
  const expiry = new Date();
  expiry.setHours(expiry.getHours() + 24); // 24 hours from now
  return expiry.toISOString();
}

async function sendVerificationEmail(email: string, fullName: string, token: string): Promise<boolean> {
  const baseUrl = process.env.BASE_URL || 'http://localhost:5000';
  const verificationUrl = `${baseUrl}/api/verify-email?token=${token}`;

  const emailOptions = {
    to: email,
    subject: 'Verify Your Email - RealEVR Estates',
    html: generateVerificationEmailHTML(verificationUrl, fullName, token),
    text: generateVerificationEmailText(verificationUrl, fullName, token),
  };

  return await sendEmail(emailOptions);
}

export function setupAuth(app: Express) {
  // A known default secret lets anyone forge a login cookie. Outside local development, if no secret is configured, make a random one
  // for this run (people have to sign in again after a restart) instead of falling back to a value that is in the source code.
  const isProduction = process.env.NODE_ENV === "production";
  let sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret) {
    if (isProduction) {
      sessionSecret = randomBytes(48).toString("hex");
      console.error("SECURITY: SESSION_SECRET is not set. Using a random secret for this run; set SESSION_SECRET so logins survive restarts.");
    } else {
      sessionSecret = "realevr-dev-secret-key-for-offline-use-only";
      console.warn("WARNING: Using the development SESSION_SECRET. Do not use this in production.");
    }
  }

  const sessionSettings: session.SessionOptions = {
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      // "auto": marked Secure whenever the request came over HTTPS (the trust proxy setting below reads the forwarded protocol),
      // and still works on plain http://localhost for development.
      secure: "auto",
      maxAge: 1000 * 60 * 60 * 24 * 7, // 1 week
      sameSite: "lax",
      httpOnly: true,
      path: "/"
    },
    name: "session"
  };

  app.set("trust proxy", 1);
  app.use(session(sessionSettings));
  app.use(passport.initialize());
  app.use(passport.session());

  passport.use(
    new LocalStrategy(async (username, password, done) => {
      try {
        // console.log("=== PASSPORT AUTHENTICATION ===");
        // console.log("Attempting login for username:", username);
        // console.log("Password provided:", password ? "***" : "NO PASSWORD");

        // Accept either a username or an email address in the same field - the
        // conversational login step asks for "username or email" since most
        // visitors won't know/remember the username their account was given.
        const user =
            (await storage.getUserByUsername(username)) ||
            (username.includes("@") ? await storage.getUserByEmail(username) : undefined);
        // console.log("User found:", user ? `${user.username} (ID: ${user.id})` : "NO USER FOUND");
        if (user) {
          // console.log("User details:", { id: user.id, username: user.username, email: user.email, role: user.role });
        }

        if (!user) {
          console.log("Authentication failed: User not found");
          return done(null, false);
        }

        // console.log("Stored password:", user.password ? "***" : "NO PASSWORD");
        const passwordMatch = await comparePasswords(password, user.password);
        // console.log("Password match:", passwordMatch);

        if (!passwordMatch) {
          console.log("Authentication failed: Password mismatch");
          return done(null, false);
        } else {
          // console.log("Authentication successful for user:", user.username);
          return done(null, user);
        }
      } catch (error) {
        console.error("Authentication error:", error);
        return done(error);
      }
    }),
  );

  passport.serializeUser((user: any, done) => {
    // console.log("SERIALIZE USER: User ID being serialized:", user.id, "(Type:", typeof user.id + ")");
    done(null, user.id);
  });

  passport.deserializeUser(async (id: string, done) => {
    // console.log("DESERIALIZE USER: ID received for deserialization:", id, "(Type:", typeof id + ")");
    try {
      const userId = parseInt(id, 10);
      if (isNaN(userId)) {
        console.error("Deserialization error: Invalid user ID provided:", id);
        return done(new Error("Invalid user ID"));
      }
      const user = await storage.getUser(userId);
      if (!user) {
        console.warn("Deserialization warning: User not found for ID:", userId);
        return done(null, false); // User not found
      }
      // console.log("DESERIALIZE USER: User found:", user.username, "(ID:", user.id + ")");
      done(null, user);
    } catch (error) {
      console.error("Deserialization error for user ID:", id, error);
      done(error);
    }
  });

  app.post("/api/register", async (req, res, next) => {
    try {
      const existingUser = await storage.getUserByUsername(req.body.username);
      if (existingUser) {
        return res.status(400).json({ error: "Username already exists" });
      }

      // Check if email already exists
      const existingEmailUser = await storage.getUserByEmail(req.body.email);
      if (existingEmailUser) {
        return res.status(400).json({ error: "Email already exists" });
      }

      // Phone number is compulsory as of the RentRail feature: a rent
      // payment is attributed to a landlord's dashboard, and a receipt to
      // a tenant's, purely by matching each side's own account phone
      // number (see server/gene/rentrail.ts's findLandlordUserIdByPhone
      // doc comment) — an account with no phone number can never receive
      // either. Loose validation on purpose (this form isn't Uganda-only —
      // see COUNTRY_CODES): just require *a* real-looking number, not a
      // specific country's format. Deliberately only enforced here, not at
      // the shared insertUserSchema level — Google sign-in
      // (server/gene/google-auth.ts) and system-created accounts (e.g.
      // server/gene/self-serve-listing.ts's OTP-verified landlord accounts)
      // don't go through this route and have their own honest handling for
      // a phone number that isn't collected yet.
      const digitsOnly = String(req.body.phoneNumber ?? "").replace(/\D/g, "");
      if (digitsOnly.length < 7) {
        return res.status(400).json({ error: "A valid phone number is required." });
      }

      // Generate verification token
      const verificationToken = generateVerificationToken();
      const verificationExpiry = generateVerificationExpiry();

      const hashedPassword = await hashPassword(req.body.password);
      // Copy only the fields a visitor may choose. The old code spread the whole request body into the account, so a request
      // that said {"role":"admin"} created an administrator. Administrators are made only by an existing administrator.
      const b = req.body ?? {};
      const text = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
      const requestedRole = b.role === "agent" ? "agent" : "normal";
      const user = await storage.createUser({
        username: text(b.username, 60),
        email: text(b.email, 200),
        fullName: text(b.fullName, 120),
        phoneNumber: text(b.phoneNumber, 30),
        countryCode: text(b.countryCode, 8),
        companyName: text(b.companyName, 160),
        licenseNumber: text(b.licenseNumber, 60),
        // Plan and subscription are set by the server, never by the sign-up form. Listing is free, so every agent gets 'free'.
        membershipPlan: requestedRole === "agent" ? "free" : null,
        password: hashedPassword,
        role: requestedRole,
        isVerified: false,
        emailVerificationToken: verificationToken,
        emailVerificationExpires: verificationExpiry,
      } as any);

      // Send verification email
      const emailSent = await sendVerificationEmail(user.email, user.fullName, verificationToken);

      if (!emailSent) {
        console.warn("Failed to send verification email to:", user.email);
        // If email fails, we could optionally still allow the user to register
        // but they'll need to use the resend verification feature
      }

      console.log("REGISTER ENDPOINT: User created with verification token:", user.id);

      // Fire-and-forget: let admins know a new account was created (in-app,
      // email, and both WhatsApp numbers — see gene/admin-notify.ts) without
      // making the registration response wait on (or fail because of) an
      // unconfigured/slow email or WhatsApp transport.
      void notifyAdminsOfNewSignup(user);

      // Return success message without user data (don't auto-login)
      res.status(201).json({
        success: true,
        message: "Registration successful! Please check your email to verify your account before logging in.",
        emailSent,
        requiresVerification: true
      });
    } catch (error) {
      next(error);
    }
  });

  // Email verification endpoint (for email links)
  app.get("/api/verify-email", async (req, res) => {
    try {
      const { token } = req.query;

      if (!token || typeof token !== 'string') {
        return res.status(400).json({ error: "Invalid verification token" });
      }

      const user = await storage.getUserByVerificationToken(token);

      if (!user) {
        return res.status(400).json({ error: "Invalid or expired verification token" });
      }

      // Check if token has expired
      const now = new Date();
      const expiry = new Date(user.emailVerificationExpires!);

      if (now > expiry) {
        return res.status(400).json({ error: "Verification token has expired" });
      }

      // Update user as verified
      await storage.verifyUser(user.id);

      // Redirect to login page after successful verification
      res.redirect('/auth?verified=true');
    } catch (error) {
      console.error("Email verification error:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // Token verification endpoint (for manual token input)
  app.post("/api/verify-token", async (req, res) => {
    try {
      const { token } = req.body;

      if (!token) {
        return res.status(400).json({ error: "Verification token is required" });
      }

      const user = await storage.getUserByVerificationToken(token);

      if (!user) {
        return res.status(400).json({ error: "Invalid or expired verification token" });
      }

      // Check if token has expired
      const now = new Date();
      const expiry = new Date(user.emailVerificationExpires!);

      if (now > expiry) {
        return res.status(400).json({ error: "Verification token has expired" });
      }

      // Update user as verified and log them in
      await storage.verifyUser(user.id);

      // Auto-login the verified user
      req.login(user, (err) => {
        if (err) {
          console.error("Auto-login error after verification:", err);
          return res.status(500).json({ error: "Failed to log in after verification" });
        }

        // Return user data (they're now logged in)
        const { password, emailVerificationToken, ...userWithoutPassword } = user;
        res.json({
          success: true,
          message: "Email verified successfully! Welcome to RealEVR Estates.",
          user: userWithoutPassword
        });
      });
    } catch (error) {
      console.error("Token verification error:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // Resend verification email endpoint
  app.post("/api/resend-verification", async (req, res) => {
    try {
      const { email } = req.body;

      if (!email) {
        return res.status(400).json({ error: "Email is required" });
      }

      const user = await storage.getUserByEmail(email);

      if (!user) {
        return res.status(400).json({ error: "User not found" });
      }

      if (user.isVerified) {
        return res.status(400).json({ error: "Email is already verified" });
      }

      // Generate new verification token
      const verificationToken = generateVerificationToken();
      const verificationExpiry = generateVerificationExpiry();

      // Update user with new token
      await storage.updateVerificationToken(user.id, verificationToken, verificationExpiry);

      // Send verification email
      const emailSent = await sendVerificationEmail(user.email, user.fullName, verificationToken);

      if (emailSent) {
        res.json({ message: "Verification email sent successfully" });
      } else {
        res.status(500).json({ error: "Failed to send verification email" });
      }
    } catch (error) {
      console.error("Resend verification error:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  app.post("/api/login", (req, res, next) => {
    // console.log("=== LOGIN ENDPOINT HIT ===");
    // console.log("Request body:", req.body);
    // console.log("Content-Type:", req.headers['content-type']);

    passport.authenticate("local", (err: any, user: any, info: any) => {
      if (err) {
        console.error("Passport authentication error:", err);
        return next(err);
      }
      if (!user) {
        console.log("Authentication failed:", info);
        return res.status(401).json({ error: "Invalid username or password" });
      }

      req.logIn(user, (err) => {
        if (err) {
          console.error("Login error:", err);
          return next(err);
        }

        // Manually save the session to ensure it's persisted
        req.session.save((err: any) => {
          if (err) {
            console.error("Session save error:", err);
          } else {
            // console.log("Session saved successfully");
            // console.log("Session after save:", req.session);
            // console.log("Passport session after save:", (req.session as any)?.passport);
          }
        });

        // Return user without password or the email-verification secret
        const { password, emailVerificationToken, emailVerificationExpires, pwResetHash, pwResetExpires, ...userWithoutPassword } = req.user as SelectUser & { pwResetHash?: string; pwResetExpires?: string };
        res.status(200).json(userWithoutPassword);
      });
    })(req, res, next);
  });

  app.post("/api/logout", (req, res, next) => {
    req.logout((err) => {
      if (err) return next(err);
      res.sendStatus(200);
    });
  });

  // Change (or, after a recent Google sign-in, set) the signed-in person's password.
  const pwAttempts = new Map<number, { n: number; until: number }>()
  app.post("/api/user/password", async (req, res) => {
    if (!req.isAuthenticated() || !req.user) return res.status(401).json({ error: "Please sign in first." })
    const user = req.user as SelectUser
    const current = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : ""
    const next = typeof req.body?.newPassword === "string" ? req.body.newPassword : ""
    if (next.length < 10 || next.length > 200) {
      return res.status(400).json({ error: "Use at least 10 characters for your new password." })
    }
    const lower = next.toLowerCase()
    if (["realevr", "password", "12345678", "qwerty"].some((w) => lower.includes(w)) || lower === String(user.username || "").toLowerCase()) {
      return res.status(400).json({ error: "That password is too easy to guess. Avoid the site name, your username or common words." })
    }
    const now = Date.now()
    const a = pwAttempts.get(user.id)
    if (a && a.n >= 5 && a.until > now) {
      return res.status(429).json({ error: "Too many wrong tries. Wait 15 minutes and try again." })
    }
    const googleAt = Number((req.session as any)?.googleAuthAt || 0)
    const recentGoogle = googleAt > 0 && now - googleAt < 15 * 60 * 1000
    if (!recentGoogle) {
      const fresh = await storage.getUser(user.id)
      const ok = !!fresh?.password && current.length > 0 && (await comparePasswords(current, fresh.password))
      if (!ok) {
        const e = a && a.until > now ? a : { n: 0, until: now + 15 * 60 * 1000 }
        e.n += 1
        pwAttempts.set(user.id, e)
        return res.status(400).json({ error: "Your current password is not right. If you sign in with Google, sign in again and then set a password within 15 minutes." })
      }
    }
    pwAttempts.delete(user.id)
    await storage.updateUser(user.id, { password: await hashPassword(next) } as any)
    // Keep this session, but make the Google grace window single-use.
    delete (req.session as any).googleAuthAt
    res.json({ ok: true })
  })


  // ---- Forgot password ----
  // A person asks with their email; if an account has it, a one-hour, single-use link is emailed to that address only.
  // The reply is the same whether or not the address has an account, so the form cannot be used to find out who is signed up.
  // Only a hash of the link's secret is stored. Google-only accounts can use it too, to set a first password.
  const resetAsks = new Map<string, { n: number; until: number }>()
  const tooMany = (key: string, max: number) => {
    const now = Date.now()
    const e = resetAsks.get(key)
    if (e && e.until > now) {
      e.n += 1
      return e.n > max
    }
    resetAsks.set(key, { n: 1, until: now + 60 * 60 * 1000 })
    return false
  }
  const sha = (t: string) => createHash("sha256").update(t).digest("hex")

  app.post("/api/password-reset/request", async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase().slice(0, 200) : ""
    const done = () => res.json({ ok: true, message: "If that email has an account, we've sent a link to reset the password. It works for one hour." })
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Please enter the email you signed up with." })
    if (tooMany(`ip:${req.ip}`, 10) || tooMany(`email:${email}`, 3)) return done()
    try {
      const user = (await storage.getUserByEmail(email)) || (await storage.getUserByEmail(req.body.email.trim()))
      if (!user?.email) return done()
      const token = randomBytes(32).toString("hex")
      const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString()
      await storage.updateUser(user.id, { pwResetHash: sha(token), pwResetExpires: expires } as any)
      const base = (process.env.BASE_URL || "https://estates.realevr.com").replace(/\/+$/, "")
      const link = `${base}/reset-password?u=${user.id}&t=${token}`
      const name = user.fullName || user.username || "there"
      await sendEmail({
        to: user.email,
        subject: "Reset your RealEVR Estates password",
        text: `Hi ${name},\n\nSomeone asked to reset the password for your RealEVR Estates account. To choose a new password, open this link within one hour:\n\n${link}\n\nIf you didn't ask for this, you can ignore this email and your password stays the same.\n\nRealEVR Estates`,
        html: `<p>Hi ${String(name).replace(/[<>&"]/g, "")},</p><p>Someone asked to reset the password for your RealEVR Estates account. To choose a new password, open this link within one hour:</p><p><a href="${link}" style="background:#111;color:#f5c542;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:600">Choose a new password</a></p><p>If you didn't ask for this, you can ignore this email and your password stays the same.</p><p>RealEVR Estates</p>`,
      })
    } catch (err) {
      console.error("[password-reset] request failed:", err)
    }
    done()
  })

  app.post("/api/password-reset/confirm", async (req, res) => {
    const id = Number(req.body?.u)
    const token = typeof req.body?.t === "string" ? req.body.t : ""
    const next = typeof req.body?.newPassword === "string" ? req.body.newPassword : ""
    const bad = () => res.status(400).json({ error: "This link has expired or was already used. Ask for a new one from the sign-in box." })
    if (!Number.isFinite(id) || !/^[a-f0-9]{64}$/.test(token)) return bad()
    if (tooMany(`confirm:${req.ip}`, 20)) return res.status(429).json({ error: "Too many tries. Wait an hour and try again." })
    if (next.length < 10 || next.length > 200) return res.status(400).json({ error: "Use at least 10 characters for your new password." })
    const user = (await storage.getUser(id)) as (SelectUser & { pwResetHash?: string; pwResetExpires?: string }) | undefined
    if (!user?.pwResetHash || !user.pwResetExpires || Date.parse(user.pwResetExpires) < Date.now()) return bad()
    const a = Buffer.from(sha(token), "hex")
    const b = Buffer.from(user.pwResetHash, "hex")
    if (a.length !== b.length || !timingSafeEqual(a, b)) return bad()
    const lower = next.toLowerCase()
    if (["realevr", "password", "12345678", "qwerty"].some((w) => lower.includes(w)) || lower === String(user.username || "").toLowerCase()) {
      return res.status(400).json({ error: "That password is too easy to guess. Avoid the site name, your username or common words." })
    }
    await storage.updateUser(user.id, { password: await hashPassword(next), pwResetHash: "", pwResetExpires: "" } as any)
    res.json({ ok: true })
  })

  app.get("/api/user", (req, res) => {
    // console.log("=== GET /api/user REQUEST ===");
    // console.log("Request origin:", req.headers.origin);
    // console.log("Request host:", req.headers.host);
    // console.log("Cookies:", req.headers.cookie);
    // console.log("Session ID:", req.sessionID);
    // console.log("Session data:", req.session);
    // console.log("Is authenticated:", req.isAuthenticated());
    // console.log("User:", req.user?.username);
    // console.log("Passport session:", (req.session as any)?.passport);

    if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
    // Return the account without its password hash or the email-verification secret. (That token used to come back here, which let
    // someone who registered with an address they do not own read it and "verify" the address themselves.)
    const { password, emailVerificationToken, emailVerificationExpires, pwResetHash, pwResetExpires, ...userWithoutPassword } = req.user as SelectUser & { pwResetHash?: string; pwResetExpires?: string };
    res.json(userWithoutPassword);
  });
}
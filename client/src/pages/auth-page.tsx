import KevinSignupHelper from '@/components/kevin/KevinSignupHelper'
import { useState, useEffect } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { useToast } from '@/hooks/use-toast'
import { Redirect } from 'wouter'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Checkbox } from '@/components/ui/checkbox'
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Link } from 'wouter'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2, LogIn, UserPlus } from 'lucide-react'
import { insertUserSchema, type User } from '@shared/schema'
import GoogleSignInButton from '@/components/auth/GoogleSignInButton'
import { attemptWelcomeAmbient } from '@/lib/ambientSound'

const LoginSchema = z.object({
    username: z.string().min(1, 'Username is required'),
    password: z.string().min(1, 'Password is required'),
})

const RegisterSchema = z
    .object({
        username: z.string().min(3, 'Username must be at least 3 characters'),
        password: z.string().min(6, 'Password must be at least 6 characters'),
        confirmPassword: z.string(),
        email: z.string().email('Invalid email address'),
        fullName: z.string().min(1, 'Full name is required'),
        // Compulsory — see server/gene/rentrail.ts's findLandlordUserIdByPhone
        // doc comment: a rent payment/receipt can only reach this account's
        // dashboard or notifications by matching this phone number. Loose
        // validation on purpose (this form isn't Uganda-only): just require
        // enough digits for a real number, not a specific country's format.
        phoneNumber: z
            .string()
            .min(1, 'Phone number is required')
            .refine((val) => val.replace(/\D/g, '').length >= 7, 'Enter a valid phone number'),
        membershipPlan: z.string().default('basic'),
        // "Form consent" — creating an account was previously possible with
        // no acknowledgement of the Terms of Service or Privacy Policy at
        // all, despite both existing and being linked from the footer.
        agreeToTerms: z.boolean().refine((val) => val === true, {
            message: 'You must agree to the Terms of Service and Privacy Policy to create an account',
        }),
    })
    .refine((data) => data.password === data.confirmPassword, {
        message: "Passwords don't match",
        path: ['confirmPassword'],
    })

type LoginFormValues = z.infer<typeof LoginSchema>
type RegisterFormValues = z.infer<typeof RegisterSchema>

export default function AuthPage() {
    const { user, loginMutation, registerMutation, resendVerificationMutation } = useAuth()
    const { toast } = useToast()
    const [activeTab, setActiveTab] = useState<string>('login')
    const [showVerificationMessage, setShowVerificationMessage] = useState(false)
    const [userEmail, setUserEmail] = useState('')

    // Check URL parameters for verification status
    useEffect(() => {
        const urlParams = new URLSearchParams(window.location.search)
        const registered = urlParams.get('registered')
        const verified = urlParams.get('verified')

        if (registered === 'true') {
            setActiveTab('login')
            toast({
                title: 'Registration successful!',
                description: 'You can now log in to your account.',
            })
        }

        if (verified === 'true') {
            toast({
                title: 'Email verified successfully!',
                description: 'You can now log in to your account.',
            })
        }
    }, [])

    const loginForm = useForm<LoginFormValues>({
        resolver: zodResolver(LoginSchema),
        defaultValues: {
            username: '',
            password: '',
        },
    })

    const registerForm = useForm<RegisterFormValues>({
        resolver: zodResolver(RegisterSchema),
        defaultValues: {
            username: '',
            email: '',
            password: '',
            confirmPassword: '',
            fullName: '',
            phoneNumber: '',
            membershipPlan: 'basic',
            agreeToTerms: false,
        },
    })

    //we mutate the data as the user login...
    const onLoginSubmit = async (data: LoginFormValues) => {
        loginMutation.mutate(data)
    }

    const onRegisterSubmit = async (data: RegisterFormValues) => {
        const { confirmPassword, agreeToTerms, ...userData } = data
        // Add default values for role and isVerified
        const insertUserData = {
            ...userData,
            // BUG FIX: this was `'admin' | 'agent' | 'normal'` — not a type
            // union (this is expression position, not a type position) but
            // the bitwise-OR *operator* applied to three string literals.
            // JS coerces each side to a number first (ToNumber('admin') is
            // NaN, and NaN | anything is 0 via ToInt32), so this evaluated
            // to the number 0 on every single self-registration — silently
            // breaking every role check for that account forever (every
            // `role === 'admin'`/`role !== 'agent'` check site-wide is a
            // strict string comparison, so a numeric 0 never matches any of
            // them). TypeScript already flagged this (error TS2345 in the
            // build) but nothing ever acted on it. Self-registration should
            // always start as a plain 'normal' account — becoming an agent
            // or admin happens through a separate, deliberate flow
            // (agent registration/approval, or an admin promoting someone
            // from the Users tab), never at signup.
            role: 'normal' as const,
            authProvider: 'local' as const,
            subscriptionStatus: 'inactive' as const,
            isVerified: false,
            membershipStartDate: null,
            membershipEndDate: null,
        }
        registerMutation.mutate(insertUserData)
    }

    // Redirect if user is already logged in
    if (user) {
        return <Redirect to="/" />
    }

    // Same GoogleSignInButton used by AuthModal.tsx/AuthGate.tsx — Google
    // never gives us a phone number, so WhatsAppNumberPrompt.tsx (mounted
    // globally in App.tsx) picks up right after sign-in and compulsorily
    // asks for one before letting the account go any further. No page
    // reload needed here: setting the query cache below is enough for the
    // `if (user)` redirect above to fire on next render.
    const handleGoogleSignedIn = (signedInUser: Omit<User, 'password'>) => {
        toast({
            title: 'Signed in with Google',
            description: `Welcome, ${signedInUser.fullName || signedInUser.username}!`,
        })
        // The click that opened Google's sign-in is still a fresh-enough
        // user gesture for audio to start (see ambientSound.ts).
        attemptWelcomeAmbient()
    }

    const handleGoogleError = (message: string) => {
        toast({ title: 'Google sign-in failed', description: message, variant: 'destructive' })
    }

    return (
        <div className="container mx-auto flex items-center justify-center py-16 px-6">
            <div className="w-full max-w-5xl grid md:grid-cols-2 gap-6">
                {/* Hero Section */}
                <div className="flex flex-col justify-center space-y-6 bg-gray-50 p-8 rounded-lg">
                    <h1 className="text-4xl font-bold">Welcome to RealEVR Estates</h1>
                    <p className="text-xl text-gray-600">
                        Explore the future of real estate with immersive virtual tours and seamless property management.
                    </p>
                    <div className="space-y-4">
                        <div className="flex items-start space-x-3">
                            <div className="bg-black text-white p-2 rounded-full">
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    width="24"
                                    height="24"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    className="h-5 w-5"
                                >
                                    <circle cx="12" cy="12" r="10" />
                                    <path d="m9 12 2 2 4-4" />
                                </svg>
                            </div>
                            <div>
                                <h3 className="font-medium">Virtual Property Tours</h3>
                                <p className="text-gray-600">Explore properties remotely with immersive 3D tours</p>
                            </div>
                        </div>
                        <div className="flex items-start space-x-3">
                            <div className="bg-black text-white p-2 rounded-full">
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    width="24"
                                    height="24"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    className="h-5 w-5"
                                >
                                    <circle cx="12" cy="12" r="10" />
                                    <path d="m9 12 2 2 4-4" />
                                </svg>
                            </div>
                            <div>
                                <h3 className="font-medium">Bank Sales & Auctions</h3>
                                <p className="text-gray-600">Access exclusive bank-owned properties and auctions</p>
                            </div>
                        </div>
                        <div className="flex items-start space-x-3">
                            <div className="bg-black text-white p-2 rounded-full">
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    width="24"
                                    height="24"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    className="h-5 w-5"
                                >
                                    <circle cx="12" cy="12" r="10" />
                                    <path d="m9 12 2 2 4-4" />
                                </svg>
                            </div>
                            <div>
                                <h3 className="font-medium">Membership Benefits</h3>
                                <p className="text-gray-600">Premium members get priority access to new listings</p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Auth Forms */}
                <div>
                    <GoogleSignInButton onSignedIn={handleGoogleSignedIn} onError={handleGoogleError} className="w-full" />

                    <div className="relative my-4 text-center text-xs text-gray-400">
                        <span className="relative z-10 bg-white px-3">or</span>
                        <div className="absolute left-0 right-0 top-1/2 h-px bg-gray-200" />
                    </div>

                    <KevinSignupHelper />
                    <Tabs defaultValue="login" value={activeTab} onValueChange={setActiveTab} className="w-full">
                        <TabsList className="grid w-full grid-cols-2 mb-6">
                            <TabsTrigger value="login">Login</TabsTrigger>
                            <TabsTrigger value="register">Register</TabsTrigger>
                        </TabsList>

                        {/* Email Verification Message - Hidden for now */}
                        {false && showVerificationMessage && (
                            <Card className="mb-6 border-blue-200 bg-blue-50">
                                <CardContent className="pt-6">
                                    <div className="flex items-start space-x-3">
                                        <div className="bg-blue-500 text-white p-2 rounded-full">
                                            <svg
                                                xmlns="http://www.w3.org/2000/svg"
                                                width="16"
                                                height="16"
                                                viewBox="0 0 24 24"
                                                fill="none"
                                                stroke="currentColor"
                                                strokeWidth="2"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            >
                                                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                                                <polyline points="22,6 12,13 2,6" />
                                            </svg>
                                        </div>
                                        <div className="flex-1">
                                            <h3 className="font-medium text-blue-900">Check your email</h3>
                                            <p className="text-blue-700 text-sm mt-1">
                                                We've sent a verification link to your email address. Please click the
                                                link to verify your account before logging in.
                                            </p>
                                            <div className="mt-3 flex items-center space-x-2">
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => {
                                                        const email = prompt(
                                                            'Enter your email address to resend verification:'
                                                        )
                                                        if (email) {
                                                            resendVerificationMutation.mutate(email)
                                                        }
                                                    }}
                                                    disabled={resendVerificationMutation.isPending}
                                                >
                                                    {resendVerificationMutation.isPending ? (
                                                        <>
                                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                            Sending...
                                                        </>
                                                    ) : (
                                                        'Resend verification email'
                                                    )}
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => setShowVerificationMessage(false)}
                                                >
                                                    Dismiss
                                                </Button>
                                            </div>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        )}

                        <TabsContent value="login" className="space-y-4">
                            <Card>
                                <CardHeader>
                                    <CardTitle>Login to your account</CardTitle>
                                    <CardDescription>
                                        Enter your credentials to access your RealEVR Estates account
                                    </CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <Form {...loginForm}>
                                        <form onSubmit={loginForm.handleSubmit(onLoginSubmit)} className="space-y-4">
                                            <FormField
                                                control={loginForm.control}
                                                name="username"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Username</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="Enter your username" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />

                                            <FormField
                                                control={loginForm.control}
                                                name="password"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Password</FormLabel>
                                                        <FormControl>
                                                            <Input
                                                                type="password"
                                                                placeholder="Enter your password"
                                                                {...field}
                                                            />
                                                        </FormControl>
                                                        <a href="/reset-password" className="inline-block text-xs font-medium text-accent underline-offset-2 hover:underline">
                                                            Forgot password?
                                                        </a>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />

                                            <Button type="submit" className="w-full" disabled={loginMutation.isPending}>
                                                {loginMutation.isPending ? (
                                                    <>
                                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                        Logging In...
                                                    </>
                                                ) : (
                                                    <>
                                                        <LogIn className="mr-2 h-4 w-4" />
                                                        Login
                                                    </>
                                                )}
                                            </Button>
                                        </form>
                                    </Form>
                                </CardContent>
                                <CardFooter className="flex flex-col space-y-4">
                                    <div className="text-sm text-gray-500 text-center w-full">
                                        Don't have an account?{' '}
                                        <button
                                            onClick={() => setActiveTab('register')}
                                            className="text-black underline focus:outline-none"
                                        >
                                            Register
                                        </button>
                                    </div>
                                </CardFooter>
                            </Card>
                        </TabsContent>

                        <TabsContent value="register" className="space-y-4">
                            <Card>
                                <CardHeader>
                                    <CardTitle>Create an account</CardTitle>
                                    <CardDescription>
                                        Sign up to start exploring virtual property tours and listings
                                    </CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <Form {...registerForm}>
                                        <form
                                            onSubmit={registerForm.handleSubmit(onRegisterSubmit)}
                                            className="space-y-4"
                                        >
                                            <FormField
                                                control={registerForm.control}
                                                name="fullName"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Full Name</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="Enter your full name" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />

                                            <FormField
                                                control={registerForm.control}
                                                name="username"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Username</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="Choose a username" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />

                                            <FormField
                                                control={registerForm.control}
                                                name="email"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Email</FormLabel>
                                                        <FormControl>
                                                            <Input
                                                                type="email"
                                                                placeholder="Enter your email"
                                                                {...field}
                                                            />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />

                                            <FormField
                                                control={registerForm.control}
                                                name="phoneNumber"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Phone Number</FormLabel>
                                                        <FormControl>
                                                            <Input
                                                                type="tel"
                                                                placeholder="Enter your phone number"
                                                                {...field}
                                                            />
                                                        </FormControl>
                                                        <FormDescription>
                                                            We use this to send you payment receipts and booking updates.
                                                        </FormDescription>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />

                                            <div className="grid grid-cols-2 gap-4">
                                                <FormField
                                                    control={registerForm.control}
                                                    name="password"
                                                    render={({ field }) => (
                                                        <FormItem>
                                                            <FormLabel>Password</FormLabel>
                                                            <FormControl>
                                                                <Input
                                                                    type="password"
                                                                    placeholder="Create a password"
                                                                    {...field}
                                                                />
                                                            </FormControl>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />

                                                <FormField
                                                    control={registerForm.control}
                                                    name="confirmPassword"
                                                    render={({ field }) => (
                                                        <FormItem>
                                                            <FormLabel>Confirm Password</FormLabel>
                                                            <FormControl>
                                                                <Input
                                                                    type="password"
                                                                    placeholder="Confirm password"
                                                                    {...field}
                                                                />
                                                            </FormControl>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />
                                            </div>

                                            <FormField
                                                control={registerForm.control}
                                                name="membershipPlan"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Membership Plan</FormLabel>
                                                        <div className="grid grid-cols-3 gap-2">
                                                            <div
                                                                className={`border rounded-lg p-3 cursor-pointer hover:border-black text-center ${
                                                                    field.value === 'basic'
                                                                        ? 'border-black bg-gray-50'
                                                                        : ''
                                                                }`}
                                                                onClick={() =>
                                                                    registerForm.setValue('membershipPlan', 'basic')
                                                                }
                                                            >
                                                                <h3 className="font-bold">Basic</h3>
                                                                <p className="text-sm text-gray-600">Free</p>
                                                            </div>
                                                            <div
                                                                className={`border rounded-lg p-3 cursor-pointer hover:border-black text-center ${
                                                                    field.value === 'standard'
                                                                        ? 'border-black bg-gray-50'
                                                                        : ''
                                                                }`}
                                                                onClick={() =>
                                                                    registerForm.setValue('membershipPlan', 'standard')
                                                                }
                                                            >
                                                                <h3 className="font-bold">Standard</h3>
                                                                <p className="text-sm text-gray-600">30k UGX/mo</p>
                                                            </div>
                                                            <div
                                                                className={`border rounded-lg p-3 cursor-pointer hover:border-black text-center ${
                                                                    field.value === 'premium'
                                                                        ? 'border-black bg-gray-50'
                                                                        : ''
                                                                }`}
                                                                onClick={() =>
                                                                    registerForm.setValue('membershipPlan', 'premium')
                                                                }
                                                            >
                                                                <h3 className="font-bold">Premium</h3>
                                                                <p className="text-sm text-gray-600">50k UGX/mo</p>
                                                            </div>
                                                        </div>
                                                        <FormDescription>
                                                            Select a membership plan. You can change this later.
                                                        </FormDescription>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />

                                            <FormField
                                                control={registerForm.control}
                                                name="agreeToTerms"
                                                render={({ field }) => (
                                                    <FormItem className="flex flex-row items-start space-x-2 space-y-0">
                                                        <FormControl>
                                                            <Checkbox
                                                                checked={field.value}
                                                                onCheckedChange={field.onChange}
                                                            />
                                                        </FormControl>
                                                        <div className="leading-tight">
                                                            <FormLabel className="font-normal text-sm">
                                                                I agree to RealEVR Estates'{' '}
                                                                <Link href="/terms" className="text-accent hover:underline" target="_blank">
                                                                    Terms of Service
                                                                </Link>{' '}
                                                                and{' '}
                                                                <Link href="/privacy" className="text-accent hover:underline" target="_blank">
                                                                    Privacy Policy
                                                                </Link>
                                                            </FormLabel>
                                                            <FormMessage />
                                                        </div>
                                                    </FormItem>
                                                )}
                                            />

                                            <Button
                                                type="submit"
                                                className="w-full"
                                                disabled={registerMutation.isPending}
                                            >
                                                {registerMutation.isPending ? (
                                                    <>
                                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                        Creating Account...
                                                    </>
                                                ) : (
                                                    <>
                                                        <UserPlus className="mr-2 h-4 w-4" />
                                                        Create Account
                                                    </>
                                                )}
                                            </Button>
                                        </form>
                                    </Form>
                                </CardContent>
                                <CardFooter>
                                    <div className="text-sm text-gray-500 text-center w-full">
                                        Already have an account?{' '}
                                        <button
                                            onClick={() => setActiveTab('login')}
                                            className="text-black underline focus:outline-none"
                                        >
                                            Login
                                        </button>
                                    </div>
                                </CardFooter>
                            </Card>
                        </TabsContent>
                    </Tabs>
                </div>
            </div>
        </div>
    )
}

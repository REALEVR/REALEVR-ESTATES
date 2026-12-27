import { useCallback, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/hooks/use-auth'
import { Redirect, Link } from 'wouter'
import { Property } from '@shared/schema'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
    Building,
    Eye,
    Upload,
    Plus,
    BarChart3,
    Users,
    Calendar,
    TrendingUp,
    MapPin,
    DollarSign,
    Trash2,
    ToggleLeft,
    MessageCircle,
    Star,
    Loader2,
    Download,
    Receipt,
    Gift,
    Rocket,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import PropertyFormNew from '@/components/admin/PropertyFormNew'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useLandlordInbox, useLandlordReviews } from '@/hooks/useLandlordHub'
import { useStartAgentAdminConversation } from '@/hooks/useMessaging'
import MessagesInbox from '@/components/messaging/MessagesInbox'
import { useInstallPrompt } from '@/hooks/useInstallPrompt'
import BoostPurchaseCard from '@/components/boost/BoostPurchaseCard'
import AddPhoneNumberPrompt from '@/components/rentrail/AddPhoneNumberPrompt'
import RentRailReceiptList, { type RentRailReceiptRow } from '@/components/rentrail/RentRailReceiptList'
import PayoutNumbers from '@/components/rentrail/PayoutNumbers'
import { LandlordTaxCard } from '@/components/rentrail/EfrisReceiptHelper'
import PropertyVideoUpload from '@/components/property/PropertyVideoUpload'
import PromoVideoButton from '@/components/property/PromoVideoButton'
import ListingPromoKit from '@/components/property/ListingPromoKit'
import WhatsAppWelcome from '@/components/account/WhatsAppWelcome'
// Reused as-is inside its own tab here instead of a separate dropdown-menu
// page (see the "Boost" TabsContent below) - it's already a self-contained
// component with its own fetch/state, no routing assumptions to work around.
import AdminBoostConfirmations from '@/pages/AdminBoostConfirmations'
import RewardsPanel from '@/components/rewards/RewardsPanel'
import AgentPortfolioEditor from '@/components/agent/AgentPortfolioEditor'

interface PropertyWithViews extends Property {
    viewCount: number
    recentViews?: number
    // Property already declares ownerId (number | null) - this redundant
    // re-declaration as `number | undefined` was never read anywhere in
    // this file and only made PropertyWithViews structurally incompatible
    // with Property itself (TS2430), which in turn blocked passing a
    // PropertyWithViews wherever a plain Property was expected - as
    // openTourUpload below now needs to, to hand the selected property to
    // PropertyFormNew.
}

import ConnectRoomsButton from '@/components/admin/ConnectRoomsButton'

export function AgentDashboard() {
    const { user } = useAuth()
    const { toast } = useToast()
    const [properties, setProperties] = useState<PropertyWithViews[]>([])
    const [loading, setLoading] = useState(true)
    const [isAddPropertyOpen, setIsAddPropertyOpen] = useState(false)
    // The tour ZIP upload, reached from a property's "Upload Tour"/"Add
    // Tour"/"Manage Tour" button, used to navigate away to the standalone
    // Virtual Tour Manager page (/admin/virtual-tour-manager) - a second,
    // less-exercised upload surface that could throw a full-page crash
    // (a null property id reaching .toString() in that page's own property
    // picker) and, unlike this dashboard's own upload path, hadn't gotten
    // this session's reliability fixes applied to it first. Reusing
    // PropertyFormNew's own "Virtual Tour" tab here - the exact same
    // component and code path the admin property editor already uploads
    // tours through successfully - means every tour upload in the agent
    // dashboard goes through one proven pathway instead of two.
    const [editingProperty, setEditingProperty] = useState<Property | null>(null)
    const [stats, setStats] = useState({
        totalProperties: 0,
        totalViews: 0,
        thisMonthViews: 0,
        activeListings: 0,
    })

    // Redirect if not an agent
    if (!user || user.role !== 'agent') {
        return <Redirect to="/auth" />
    }

    // Hoisted out of useEffect (was previously nested there, unreachable from
    // the JSX below that calls it — a pre-existing bug fixed incidentally
    // while wiring in the availability toggle, which also needs to refresh
    // this list after a successful toggle).
    const fetchAgentData = useCallback(async () => {
        try {
            setLoading(true)

            const propertiesResponse = await fetch('/api/agent/properties', {
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                },
            })
            if (propertiesResponse.ok) {
                const agentProperties = await propertiesResponse.json()
                setProperties(agentProperties)

                // Calculate stats
                const totalViews = agentProperties.reduce(
                    (sum: number, p: PropertyWithViews) => sum + (p.viewCount || 0),
                    0
                )
                const activeListings = agentProperties.filter((p: Property) => p.isAvailable).length

                setStats({
                    totalProperties: agentProperties.length,
                    totalViews,
                    thisMonthViews: Math.floor(totalViews * 0.3), // Mock data
                    activeListings,
                })
            } else {
                console.error(
                    'Failed to fetch properties:',
                    propertiesResponse.status,
                    propertiesResponse.statusText
                )
                toast({
                    title: 'Error',
                    description: `Failed to load properties: ${propertiesResponse.status}`,
                    variant: 'destructive',
                })
            }
        } catch (error) {
            console.error('Error fetching agent data:', error)
            toast({
                title: 'Error',
                description: 'Failed to load dashboard data',
                variant: 'destructive',
            })
        } finally {
            setLoading(false)
        }
    }, [toast])

    const handleDeleteProperty = useCallback(
        async (propertyId: number) => {
            if (!confirm('Are you sure you want to delete this property? This action cannot be undone.')) {
                return
            }

            try {
                const response = await fetch(`/api/agent/properties/${propertyId}`, {
                    method: 'DELETE',
                    credentials: 'include',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                })

                if (response.ok) {
                    toast({
                        title: 'Property Deleted',
                        description: 'The property has been successfully deleted',
                    })
                    fetchAgentData()
                } else {
                    const errorData = await response.json()
                    throw new Error(errorData.message || 'Failed to delete property')
                }
            } catch (error: any) {
                toast({
                    title: 'Error',
                    description: error.message || 'Failed to delete property',
                    variant: 'destructive',
                })
            }
        },
        [toast, fetchAgentData]
    )

    // Opens the property in the same edit dialog/form the admin property
    // editor uses, landing straight on its "Virtual Tour" tab - see
    // editingProperty's own comment for why this replaced navigating to
    // the standalone Virtual Tour Manager page.
    const openTourUpload = useCallback((property: PropertyWithViews) => {
        try {
            window.localStorage.setItem('propertyFormTab', 'tour')
        } catch {
            // Best-effort only - PropertyFormNew defaults to its "details"
            // tab if this didn't stick, which is still a working form.
        }
        setEditingProperty(property)
    }, [])

    // Availability toggle — reuses the existing admin/agent-gated
    // /api/properties/:id/toggle-availability route (server/routes.ts), the
    // same one the WhatsApp concierge's owner-checked toggle mirrors for
    // landlords texting "available <id>" / "unavailable <id>".
    const handleToggleAvailability = useCallback(
        async (propertyId: number) => {
            try {
                const response = await fetch(`/api/properties/${propertyId}/toggle-availability`, {
                    method: 'POST',
                    credentials: 'include',
                })
                if (!response.ok) {
                    throw new Error('Failed to update availability')
                }
                const updated = await response.json()
                setProperties((prev) =>
                    prev.map((p) => (p.id === propertyId ? { ...p, isAvailable: updated.isAvailable } : p))
                )
                toast({
                    title: 'Availability updated',
                    description: `"${updated.title}" is now ${updated.isAvailable ? 'available' : 'unavailable'}.`,
                })
            } catch (error: any) {
                toast({
                    title: 'Error',
                    description: error.message || 'Failed to update availability',
                    variant: 'destructive',
                })
            }
        },
        [toast]
    )

    // "Export Analytics" / "View Trends" — previously pure decoration (no
    // onClick at all). Both now call server/gene/analytics-export.ts, the
    // same module that emails+WhatsApps the platform owner a weekly
    // property-analytics digest every Saturday — this is the on-demand,
    // real-CSV-download half of that same feature, scoped to this agent's
    // own properties.
    const [exportingAnalytics, setExportingAnalytics] = useState(false)
    const handleExportAnalytics = useCallback(async () => {
        setExportingAnalytics(true)
        try {
            const response = await fetch('/api/gene/analytics/export.csv', { credentials: 'include' })
            if (!response.ok) throw new Error('Failed to export analytics')
            const blob = await response.blob()
            const url = URL.createObjectURL(blob)
            const link = document.createElement('a')
            link.href = url
            link.download = `property-analytics-${new Date().toISOString().slice(0, 10)}.csv`
            document.body.appendChild(link)
            link.click()
            link.remove()
            URL.revokeObjectURL(url)
            toast({ title: 'Analytics exported', description: 'Your CSV download should start automatically.' })
        } catch (error: any) {
            toast({ title: 'Export failed', description: error.message || 'Please try again.', variant: 'destructive' })
        } finally {
            setExportingAnalytics(false)
        }
    }, [toast])

    const [loadingTrends, setLoadingTrends] = useState(false)
    const handleViewTrends = useCallback(async () => {
        setLoadingTrends(true)
        try {
            const response = await fetch('/api/gene/analytics/summary', { credentials: 'include' })
            if (!response.ok) throw new Error('Failed to load trends')
            const data = await response.json()
            if (data.isFirstReport) {
                toast({
                    title: 'Trend baseline saved',
                    description: `${(data.totalViewsAllTime ?? 0).toLocaleString()} views all-time across ${data.totalProperties} propert${data.totalProperties === 1 ? 'y' : 'ies'}. Real week-over-week trends start appearing after this Saturday's weekly export.`,
                })
            } else {
                toast({
                    title: 'This week vs. all-time',
                    description: `${(data.totalViewsThisWeek ?? 0).toLocaleString()} views this week (${(data.totalViewsAllTime ?? 0).toLocaleString()} all-time)${data.topProperty ? ` — top: "${data.topProperty.title}"` : ''}.`,
                })
            }
        } catch (error: any) {
            toast({ title: "Couldn't load trends", description: error.message || 'Please try again.', variant: 'destructive' })
        } finally {
            setLoadingTrends(false)
        }
    }, [toast])

    useEffect(() => {
        fetchAgentData()
    }, [fetchAgentData])

    if (loading) {
        return (
            <div className="container mx-auto py-8 px-6">
                <div className="flex justify-center items-center min-h-[400px]">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900"></div>
                </div>
            </div>
        )
    }

    return (
        <div className="container mx-auto py-8 px-6">
            <div className="max-w-7xl mx-auto">
                {/* Header */}
                <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h1 className="text-3xl font-bold text-gray-900">Agent Dashboard</h1>
                        <p className="text-gray-600 mt-2">Manage your properties and track performance</p>
                    </div>
                    <InstallAppButton />
                </div>

                {/* Listing is free with no cap, so the old free-trial banner is gone. */}
                <div className="mb-8">
                    <WhatsAppWelcome name={(user as any)?.fullName || (user as any)?.firstName || null} role={(user as any)?.role} dismissKey={String((user as any)?.id ?? 'me')} />
                </div>

                {/* Stats Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                            <CardTitle className="text-sm font-medium">Total Properties</CardTitle>
                            <Building className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-bold">{stats.totalProperties}</div>
                            <p className="text-xs text-muted-foreground">Active listings</p>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                            <CardTitle className="text-sm font-medium">Total Views</CardTitle>
                            <Eye className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-bold">{stats.totalViews}</div>
                            <p className="text-xs text-muted-foreground">All time views</p>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                            <CardTitle className="text-sm font-medium">This Month</CardTitle>
                            <TrendingUp className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-bold">{stats.thisMonthViews}</div>
                            <p className="text-xs text-muted-foreground">Views this month</p>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                            <CardTitle className="text-sm font-medium">Active Listings</CardTitle>
                            <Calendar className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-bold">{stats.activeListings}</div>
                            <p className="text-xs text-muted-foreground">Available properties</p>
                        </CardContent>
                    </Card>
                </div>

                {/* Main Content */}
                {/* defaultValue reads ?tab=rentpay so the in-app notification
                    fired the instant a RentRail payout is confirmed (see
                    server/gene/rentrail.ts's deliverReceipt) lands straight
                    on the Rent Pay tab, not buried behind My Properties. */}
                <Tabs
                    defaultValue={
                        ['rentpay', 'rewards'].includes(new URLSearchParams(window.location.search).get('tab') || '')
                            ? (new URLSearchParams(window.location.search).get('tab') as string)
                            : 'properties'
                    }
                    className="space-y-6"
                >
                    <TabsList className="flex-wrap h-auto">
                        <TabsTrigger value="properties">My Properties</TabsTrigger>
                        <TabsTrigger value="analytics">Analytics</TabsTrigger>
                        <TabsTrigger value="tours">Virtual Tours</TabsTrigger>
                        <TabsTrigger value="inbox">Inbox</TabsTrigger>
                        <TabsTrigger value="messages">Messages</TabsTrigger>
                        <TabsTrigger value="reviews">Reviews</TabsTrigger>
                        <TabsTrigger value="portfolio">Portfolio</TabsTrigger>
                        <TabsTrigger value="rentpay">
                            <Receipt className="mr-1.5 h-3.5 w-3.5" /> Rent Pay
                        </TabsTrigger>
                        <TabsTrigger value="boost">
                            <Rocket className="mr-1.5 h-3.5 w-3.5" /> Boost
                        </TabsTrigger>
                        <TabsTrigger value="rewards">
                            <Gift className="mr-1.5 h-3.5 w-3.5" /> Rewards
                        </TabsTrigger>
                    </TabsList>

                    <TabsContent value="properties" className="space-y-6">
                        <div className="flex justify-between items-center">
                            <h2 className="text-xl font-semibold">My Properties</h2>
                            <Button onClick={() => setIsAddPropertyOpen(true)}>
                                <Plus className="mr-2 h-4 w-4" />
                                Add Property
                            </Button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {properties && properties.length > 0
                                ? properties.map((property) => (
                                      <Card key={property.id} className="hover:shadow-lg transition-shadow">
                                          <CardHeader>
                                              <div className="flex justify-between items-start">
                                                  <div>
                                                      <CardTitle className="text-lg">{property.title}</CardTitle>
                                                      <CardDescription className="flex items-center mt-1">
                                                          <MapPin className="h-3 w-3 mr-1" />
                                                          {property.location}
                                                      </CardDescription>
                                                  </div>
                                                  <Badge variant={property.isAvailable ? 'default' : 'secondary'}>
                                                      {property.isAvailable ? 'Available' : 'Unavailable'}
                                                  </Badge>
                                              </div>
                                          </CardHeader>
                                          <CardContent>
                                              <div className="space-y-3">
                                                  <div className="flex justify-between text-sm">
                                                      <span className="text-muted-foreground">Price:</span>
                                                      <span className="font-medium">
                                                          {property.currency}{' '}
                                                          {property.price ? property.price.toLocaleString() : 'N/A'}
                                                      </span>
                                                  </div>
                                                  {(property.category === 'furnished_houses' || property.category === 'BnB') &&
                                                      property.monthlyPrice != null && (
                                                          <div className="flex justify-between text-sm">
                                                              <span className="text-muted-foreground">Monthly rate:</span>
                                                              <span className="font-medium">
                                                                  {property.currency} {property.monthlyPrice.toLocaleString()}
                                                              </span>
                                                          </div>
                                                      )}
                                                  <div className="flex justify-between text-sm">
                                                      <span className="text-muted-foreground">Views:</span>
                                                      <span className="font-medium">{property.viewCount || 0}</span>
                                                  </div>
                                                  <div className="flex justify-between text-sm">
                                                      <span className="text-muted-foreground">Type:</span>
                                                      <span className="font-medium">{property.propertyType}</span>
                                                  </div>
                                              </div>

                                              <div className="flex gap-2 mt-4">
                                                  <Button
                                                      variant="outline"
                                                      size="sm"
                                                      className="flex-1"
                                                      onClick={() =>
                                                          (window.location.href = `/property/${property.id}`)
                                                      }
                                                  >
                                                      <Eye className="mr-1 h-3 w-3" />
                                                      View
                                                  </Button>
                                                  <Button
                                                      variant="outline"
                                                      size="sm"
                                                      className="flex-1"
                                                      onClick={() => openTourUpload(property)}
                                                  >
                                                      <Upload className="mr-1 h-3 w-3" />
                                                      Upload Tour
                                                  </Button>
                                                  <Button
                                                      variant="destructive"
                                                      size="sm"
                                                      className="flex-1"
                                                      onClick={() => handleDeleteProperty(property.id)}
                                                  >
                                                      <Trash2 className="mr-1 h-3 w-3" />
                                                      Delete
                                                  </Button>
                                                  <BoostPurchaseCard propertyId={property.id} />
                                              </div>
                                              <Link href="/promotions" className="mt-2 block text-center text-xs font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground">
                                                  Promote in your country
                                              </Link>
                                              <Button
                                                  variant={property.isAvailable ? 'outline' : 'default'}
                                                  size="sm"
                                                  className="mt-2 w-full"
                                                  onClick={() => handleToggleAvailability(property.id)}
                                              >
                                                  <ToggleLeft className="mr-1 h-3 w-3" />
                                                  Mark as {property.isAvailable ? 'Unavailable' : 'Available'}
                                              </Button>
                                          </CardContent>
                                      </Card>
                                  ))
                                : null}
                        </div>

                        {properties.length === 0 && (
                            <Card>
                                <CardContent className="text-center py-12">
                                    <Building className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                                    <h3 className="text-lg font-semibold mb-2">No Properties Yet</h3>
                                    <p className="text-muted-foreground mb-4">
                                        Start by adding your first property listing
                                    </p>
                                    <Button onClick={() => setIsAddPropertyOpen(true)}>
                                        <Plus className="mr-2 h-4 w-4" />
                                        Add Your First Property
                                    </Button>
                                </CardContent>
                            </Card>
                        )}
                    </TabsContent>

                    <TabsContent value="analytics" className="space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle>Property Performance Analytics</CardTitle>
                                <CardDescription>
                                    Detailed analytics for your properties including view trends and performance metrics
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <div className="space-y-6">
                                    {/* Overview Stats */}
                                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                                        <div className="p-4 border rounded-lg text-center">
                                            <p className="text-2xl font-bold text-blue-600">{stats.totalProperties}</p>
                                            <p className="text-sm text-muted-foreground">Total Properties</p>
                                        </div>
                                        <div className="p-4 border rounded-lg text-center">
                                            <p className="text-2xl font-bold text-green-600">{stats.totalViews}</p>
                                            <p className="text-sm text-muted-foreground">Total Views</p>
                                        </div>
                                        <div className="p-4 border rounded-lg text-center">
                                            <p className="text-2xl font-bold text-purple-600">
                                                {stats.totalProperties > 0
                                                    ? Math.round(stats.totalViews / stats.totalProperties)
                                                    : 0}
                                            </p>
                                            <p className="text-sm text-muted-foreground">Avg Views/Property</p>
                                        </div>
                                        <div className="p-4 border rounded-lg text-center">
                                            <p className="text-2xl font-bold text-orange-600">{stats.thisMonthViews}</p>
                                            <p className="text-sm text-muted-foreground">This Month</p>
                                        </div>
                                    </div>

                                    {/* Property Performance */}
                                    <div className="space-y-4">
                                        <h3 className="text-lg font-semibold">Property Performance</h3>
                                        <div className="space-y-3">
                                            {properties && properties.length > 0 ? (
                                                properties.map((property) => (
                                                    <div
                                                        key={property.id}
                                                        className="flex items-center justify-between p-4 border rounded-lg"
                                                    >
                                                        <div className="flex items-center space-x-3">
                                                            <div className="w-3 h-3 bg-blue-500 rounded-full"></div>
                                                            <div>
                                                                <p className="font-medium">{property.title}</p>
                                                                <p className="text-sm text-muted-foreground">
                                                                    {property.location}
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <div className="text-right">
                                                            <p className="font-bold">{property.viewCount || 0}</p>
                                                            <p className="text-xs text-muted-foreground">views</p>
                                                        </div>
                                                    </div>
                                                ))
                                            ) : (
                                                <div className="text-center py-8 text-muted-foreground">
                                                    No properties to analyze yet
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Quick Actions */}
                                    <div className="flex gap-2">
                                        <Button variant="outline" size="sm" onClick={handleExportAnalytics} disabled={exportingAnalytics}>
                                            <BarChart3 className="mr-2 h-4 w-4" />
                                            {exportingAnalytics ? 'Exporting…' : 'Export Analytics'}
                                        </Button>
                                        <Button variant="outline" size="sm" onClick={handleViewTrends} disabled={loadingTrends}>
                                            <TrendingUp className="mr-2 h-4 w-4" />
                                            {loadingTrends ? 'Loading…' : 'View Trends'}
                                        </Button>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="tours" className="space-y-6">
                        {/* This used to be a static "drag and drop your tour
                            files here" box with no file input and no onClick
                            on either button — pure decoration, not wired to
                            anything. A tour upload needs to know which
                            property it's for, so this is a real picker into
                            the actual Virtual Tour Manager (3D Vista ZIP +
                            guided phone capture) per property instead. */}
                        <Card>
                            <CardHeader>
                                <CardTitle>Virtual Tour Management</CardTitle>
                                <CardDescription>Upload a phone video of each home: we steady it, brighten it and split it room by room into a walk-through. Or upload a 360° tour.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                {properties.length === 0 ? (
                                    <div className="text-center py-8 text-muted-foreground">
                                        Add a property first, then come back here to give it a tour.
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {properties.map((property) => (
                                            <div
                                                key={property.id}
                                                className="flex items-center justify-between gap-4 rounded-lg border border-border p-3"
                                            >
                                                <div className="min-w-0">
                                                    <p className="text-sm font-medium truncate">{property.title}</p>
                                                    <p className="text-xs text-muted-foreground truncate">
                                                        {property.location} —{' '}
                                                        {property.hasTour && property.tourUrl ? (
                                                            <span className="text-emerald-600">
                                                                Tour uploaded{property.tourQuality ? ` (${property.tourQuality})` : ''}
                                                            </span>
                                                        ) : (
                                                            'No tour yet'
                                                        )}
                                                    </p>
                                                    <PropertyCapturedPhotos propertyId={property.id} />
                                                    <ListingPromoKit property={property as any} />
                                                </div>
                                                <div className="flex shrink-0 flex-col gap-1.5 sm:flex-row">
                                                    {property.hasTour && property.tourUrl && property.tourQuality && (
                                                        <ConnectRoomsButton propertyId={property.id} tourUrl={property.tourUrl} />
                                                    )}
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        className="shrink-0"
                                                        onClick={() => openTourUpload(property)}
                                                    >
                                                        <Upload className="mr-1 h-3 w-3" />
                                                        {property.hasTour ? 'Manage Tour' : 'Add Tour'}
                                                    </Button>
                                                    <PropertyVideoUpload propertyId={property.id} />
                                                    <PromoVideoButton propertyId={property.id} title={property.title} hasPromo={!!(property as any).promoVideo} />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="inbox" className="space-y-6">
                        <InboxTab />
                    </TabsContent>

                    <TabsContent value="messages" className="space-y-6">
                        <MessagesTab />
                    </TabsContent>

                    <TabsContent value="reviews" className="space-y-6">
                        <ReviewsTab />
                    </TabsContent>

                    <TabsContent value="portfolio" className="space-y-6">
                        <AgentPortfolioEditor />
                    </TabsContent>

                    <TabsContent value="rentpay" className="space-y-6">
                        <RentPayTab />
                    </TabsContent>

                    <TabsContent value="boost" className="space-y-6">
                        <AdminBoostConfirmations />
                    </TabsContent>

                    <TabsContent value="rewards" className="space-y-6">
                        <RewardsPanel />
                    </TabsContent>
                </Tabs>
            </div>

            {/* Add Property Dialog */}
            <Dialog open={isAddPropertyOpen} onOpenChange={setIsAddPropertyOpen}>
                <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Add New Property</DialogTitle>
                    </DialogHeader>
                    <PropertyFormNew
                        onSuccess={() => {
                            setIsAddPropertyOpen(false)
                            // Refresh the properties list
                            fetchAgentData()
                            toast({
                                title: 'Property Added',
                                description: 'Your property is saved. Tap Boost on its card to appear first in search (Bronze from UGX 10,000).',
                            })
                        }}
                    />
                </DialogContent>
            </Dialog>

            {/* Tour upload dialog — see openTourUpload's own comment for why
                this reuses the same PropertyFormNew component (keyed on the
                property so switching properties gets a fresh form) instead of
                navigating to the standalone Virtual Tour Manager page. */}
            <Dialog
                open={!!editingProperty}
                onOpenChange={(open) => {
                    if (!open) {
                        setEditingProperty(null)
                        try {
                            window.localStorage.removeItem('propertyFormTab')
                        } catch {
                            // Best-effort cleanup only.
                        }
                    }
                }}
            >
                <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>{editingProperty?.title || 'Property'}</DialogTitle>
                    </DialogHeader>
                    {editingProperty && (
                        <PropertyFormNew
                            key={editingProperty.id}
                            property={editingProperty}
                            onSuccess={() => {
                                setEditingProperty(null)
                                try {
                                    window.localStorage.removeItem('propertyFormTab')
                                } catch {
                                    // Best-effort cleanup only.
                                }
                                fetchAgentData()
                            }}
                        />
                    )}
                </DialogContent>
            </Dialog>
        </div>
    )
}

interface RoomCaptureAsset {
    relPath: string
    url: string
}
interface RoomCaptureManifestRoom {
    name: string
    status: 'qualified' | 'needs_retake'
    assets: RoomCaptureAsset[]
}
interface RoomCaptureManifest {
    rooms: RoomCaptureManifestRoom[]
}

/** "Let the uploaded images be reflected in the agent's profile" — a
 * thumbnail strip of whatever's actually been captured for this property so
 * far via the phone-capture flow (server/room-capture.ts), reflected here
 * the moment a room is submitted, not only once a tour is fully published.
 * Renders nothing (not even a placeholder) until there's something real to
 * show, and nothing at all for a property that only ever got a 3D Vista ZIP
 * upload — that flow doesn't go through the room-capture manifest. */
function PropertyCapturedPhotos({ propertyId }: { propertyId: number }) {
    const { data: manifest } = useQuery<RoomCaptureManifest>({
        queryKey: [`/api/upload/room-capture/${propertyId}/manifest`],
    })

    const thumbnails = (manifest?.rooms ?? []).flatMap((room) =>
        room.assets.map((asset) => ({ url: asset.url, room: room.name, qualified: room.status === 'qualified' }))
    )
    if (thumbnails.length === 0) return null

    const shown = thumbnails.slice(0, 8)
    const remaining = thumbnails.length - shown.length

    return (
        <div className="flex gap-1.5 mt-2 overflow-x-auto">
            {shown.map((t, i) => (
                <img
                    key={i}
                    src={t.url}
                    alt={`${t.room} — captured photo`}
                    title={`${t.room}${t.qualified ? '' : ' (needs retake)'}`}
                    className={`h-12 w-12 shrink-0 rounded object-cover border ${
                        t.qualified ? 'border-border' : 'border-destructive/50 opacity-70'
                    }`}
                />
            ))}
            {remaining > 0 && (
                <span className="h-12 w-12 shrink-0 rounded border flex items-center justify-center text-xs text-muted-foreground">
                    +{remaining}
                </span>
            )}
        </div>
    )
}

/** "Install app" button — the practical form of the "mini downloadable app"
 * for landlords: an installable PWA rather than a native app (see
 * useInstallPrompt.ts's docstring for why, and the iOS fallback below). */
function InstallAppButton() {
    const { promptable, installed, promptInstall } = useInstallPrompt()
    const isIos = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent)

    if (installed) return null

    if (promptable) {
        return (
            <Button variant="outline" onClick={() => promptInstall()}>
                <Download className="mr-2 h-4 w-4" />
                Install app
            </Button>
        )
    }

    if (isIos) {
        return (
            <p className="max-w-xs text-xs text-muted-foreground">
                Install this dashboard as an app: tap the Share button in Safari, then "Add to Home Screen".
            </p>
        )
    }

    return null
}

/** Real two-way conversations (server/gene/messaging.ts) — tenants who
 * messaged about a property, plus this agent's own support thread with
 * platform admins. Distinct from InboxTab below, which is read-only
 * interest signals, not a conversation you can reply into. */
function MessagesTab() {
    const startAgentAdmin = useStartAgentAdminConversation()
    const { toast } = useToast()
    const [supportDraft, setSupportDraft] = useState('')

    const handleContactSupport = async () => {
        const text = supportDraft.trim()
        if (!text) return
        try {
            await startAgentAdmin.mutateAsync({ message: text })
            setSupportDraft('')
            toast({ title: 'Message sent to RealEVR support' })
        } catch (err: any) {
            toast({ title: "Couldn't send", description: err?.message, variant: 'destructive' })
        }
    }

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle className="text-base">Contact RealEVR Support</CardTitle>
                    <CardDescription>Questions about a listing, payout, or your account — an admin will reply here.</CardDescription>
                </CardHeader>
                <CardContent className="flex gap-2">
                    <Textarea
                        value={supportDraft}
                        onChange={(e) => setSupportDraft(e.target.value)}
                        placeholder="What do you need help with?"
                        className="min-h-[44px] max-h-32 resize-none"
                    />
                    <Button onClick={handleContactSupport} disabled={!supportDraft.trim() || startAgentAdmin.isPending}>
                        {startAgentAdmin.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Send
                    </Button>
                </CardContent>
            </Card>

            <MessagesInbox emptyLabel="No conversations yet — tenants who message you about a listing will show up here." />
        </div>
    )
}

/** Interested tenants + WhatsApp messages for the properties this landlord
 * owns (server/gene/landlord-hub.ts). */
function InboxTab() {
    const inboxQuery = useLandlordInbox(true)

    if (inboxQuery.isLoading) {
        return (
            <div className="flex justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
        )
    }

    const interestedTenants = inboxQuery.data?.interestedTenants ?? []
    const messages = inboxQuery.data?.messages ?? []

    return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-lg">
                        <Users className="h-4 w-4" /> Interested Tenants
                    </CardTitle>
                    <CardDescription>People who viewed, saved, or inquired about your listings.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    {interestedTenants.length === 0 && (
                        <p className="text-sm text-muted-foreground py-6 text-center">
                            No tenant activity yet on your properties.
                        </p>
                    )}
                    {interestedTenants.map((t, i) => (
                        <div key={i} className="flex items-center justify-between rounded-lg border p-3">
                            <div>
                                <p className="font-medium text-sm">{t.tenantName}</p>
                                <p className="text-xs text-muted-foreground">
                                    {t.propertyTitle} · {t.action}
                                </p>
                            </div>
                            <Badge variant="secondary">{new Date(t.createdAt).toLocaleDateString()}</Badge>
                        </div>
                    ))}
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-lg">
                        <MessageCircle className="h-4 w-4" /> WhatsApp Messages
                    </CardTitle>
                    <CardDescription>
                        Conversations about your properties, including availability toggles you sent by text.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    {messages.length === 0 && (
                        <p className="text-sm text-muted-foreground py-6 text-center">
                            No WhatsApp activity yet. Link your number from your agent profile to toggle
                            availability by texting "available &lt;id&gt;" / "unavailable &lt;id&gt;".
                        </p>
                    )}
                    {messages.map((m) => (
                        <div key={m.id} className="rounded-lg border p-3">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                    {m.direction === 'inbound' ? 'Received' : 'Sent'} · {m.propertyTitle ?? 'General'}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                    {new Date(m.createdAt).toLocaleString()}
                                </span>
                            </div>
                            <p className="mt-1 text-sm">{m.text}</p>
                        </div>
                    ))}
                </CardContent>
            </Card>
        </div>
    )
}

// Mirrors FREE_TRIAL_MAX_PROPERTIES in server/routes.ts — that's the value
// actually enforced (POST /api/properties/create); this is just what's shown.
const FREE_TRIAL_MAX_PROPERTIES = 2

/** Shown at the top of a free-trial agent's dashboard (see
 * AgentRegistrationPage.tsx's Free Trial plan) — makes the 2-property cap
 * visible in context instead of only surfacing as an error when they try
 * to add a 3rd, and gives them a direct way to upgrade. */
function FreeTrialBanner({ propertyCount }: { propertyCount: number }) {
    const remaining = Math.max(0, FREE_TRIAL_MAX_PROPERTIES - propertyCount)
    return (
        <div className="mb-8 flex items-center justify-between gap-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 flex-wrap">
            <div className="flex items-center gap-2 text-sm text-green-900">
                <Gift className="h-4 w-4 shrink-0" />
                <span>
                    <strong>Free trial</strong> — {propertyCount} of {FREE_TRIAL_MAX_PROPERTIES} properties used
                    {remaining > 0 ? ` (${remaining} left)` : ' (limit reached)'}.
                </span>
            </div>
            <Button asChild size="sm" variant="outline" className="border-green-300 bg-white">
                <Link href="/membership">Upgrade plan</Link>
            </Button>
        </div>
    )
}

/**
 * RentRail rent payments sent to this landlord — matched live by their own
 * account phone number against each payment's landlordPhone (see
 * server/gene/rentrail.ts's GET /landlord-payments and
 * findLandlordUserIdByPhone doc comment). If they haven't added a phone
 * number yet, nothing can match — this shows the actual reason (and a way
 * to fix it right here) instead of just an empty list.
 */
function RentPayTab() {
    const rentPayQuery = useQuery<{ phoneNumberRequired: boolean; payments: RentRailReceiptRow[] }>({
        queryKey: ['/api/gene/rentrail/landlord-payments'],
    })

    if (rentPayQuery.isLoading) {
        return (
            <div className="flex justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
        )
    }

    // Payments are matched to this account by listing ownership, so no phone number is needed to see them.
    return (
        <div className="space-y-6">
            <PayoutNumbers />
            <LandlordTaxCard />
            <RentRailReceiptList perspective="landlord" rows={rentPayQuery.data?.payments ?? []} isLoading={false} />
        </div>
    )
}

/** Reviews left on this landlord's properties (server/gene/landlord-hub.ts). */
function ReviewsTab() {
    const reviewsQuery = useLandlordReviews(true)

    if (reviewsQuery.isLoading) {
        return (
            <div className="flex justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
        )
    }

    const reviews = reviewsQuery.data ?? []

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                    <Star className="h-4 w-4" /> Reviews
                </CardTitle>
                <CardDescription>What tenants and buyers are saying about your properties.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
                {reviews.length === 0 && (
                    <p className="text-sm text-muted-foreground py-6 text-center">No reviews yet.</p>
                )}
                {reviews.map((r) => (
                    <div key={r.id} className="rounded-lg border p-3">
                        <div className="flex items-center justify-between">
                            <p className="font-medium text-sm">{r.propertyTitle}</p>
                            <div className="flex items-center gap-0.5">
                                {Array.from({ length: 5 }).map((_, i) => (
                                    <Star
                                        key={i}
                                        className={`h-3.5 w-3.5 ${i < r.rating ? 'fill-current text-yellow-500' : 'text-muted-foreground/30'}`}
                                    />
                                ))}
                            </div>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">{r.text}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                            — {r.reviewerName}, {new Date(r.createdAt).toLocaleDateString()}
                        </p>
                    </div>
                ))}
            </CardContent>
        </Card>
    )
}

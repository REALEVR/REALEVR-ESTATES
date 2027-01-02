import React, { lazy, Suspense, useState, useEffect, useMemo } from 'react';
import { useLocation, Link } from 'wouter';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import "../Hero.css"

import houseImg from '../../assets/images/hero-house.webp';
import mansionBg from '../../assets/images/hero-mansion.webp';
import mansionBgSmall from '../../assets/images/hero-mansion-720.webp';
import houseImgSmall from '../../assets/images/hero-house-720.webp';
import FilterBar from './FilterBar';
import QuickFind from './QuickFind';
import WalkingFigure from './WalkingFigure';
import Emblem2027 from './Emblem2027';
import HeroBackdrop from './HeroBackdrop';
import LiquidGlass from '@/components/fx/LiquidGlass';
import { useHeroSlides } from '@/hooks/useHeroSlides';
import { displayTitle } from '@shared/listing-display';
import CountUp from '@/components/motion/CountUp';
import VRBadge from '@/components/property/VRBadge';
const ExploreFiltersDialog = lazy(() => import('./ExploreFiltersDialog'));
import HeroNewsSlide from './HeroNewsSlide';
import HeroTourOrbit from './HeroTourOrbit';
import { useProperties } from '@/hooks/usePropertyData';
import { Icon } from '@/components/ui/icon'
import { filtersToSearch } from '@shared/property-filters';
import { useHasBankSales } from '@/hooks/usePropertyData';

// Custom hook for mobile detection
const useIsMobile = () => {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkIsMobile = () => {
      setIsMobile(window.innerWidth < 768); // 768px is the md breakpoint
    };

    checkIsMobile();
    window.addEventListener('resize', checkIsMobile);

    return () => window.removeEventListener('resize', checkIsMobile);
  }, []);

  return isMobile;
};

interface HeroProps {
  videoUrl?: string;
}

// Emil Kowalski's strong ease-out: instant-feeling start, soft landing. Built-in CSS easings are too weak for this.
const EASE_OUT = [0.23, 1, 0.32, 1] as const;

const Hero: React.FC<HeroProps> = ({ videoUrl }) => {
  const [, setLocation] = useLocation();
  const isMobile = useIsMobile();
  // Design-review fix (round 2): the hero stats used to read "1,000+
  // Target House Listings" / "98% Target Customer Satisfaction" — both
  // visibly labeled as unmet goals, which self-discredits the one place
  // on the page meant to build trust at a glance. Real, live listing
  // count instead (react-query dedupes this against Home.tsx's own
  // useProperties() call — same query key, no extra network request).
  // The satisfaction percentage is dropped entirely below rather than
  // replaced with another number — there's no real survey/rating data
  // behind it anywhere in this codebase to report honestly.
  const { data: heroProperties } = useProperties();
  // Bank auctions are named in the headline only once there is one to see.
  const hasBankSales = useHasBankSales();
  const liveHeroListings = (heroProperties ?? []).filter((p) => p.title && p.title.trim() !== '');
  const liveListingCount = liveHeroListings.length;
  // The tour card on the hero photo: a real listing that has a tour, never a placeholder.
  const featuredHeroListing = liveHeroListings.find((p) => p.hasTour) ?? liveHeroListings[0];
  // The background turns through our own listings' photos; the card on it names the home in view.
  // Sharp enough for the screen in use: the background is drawn ~10% larger than the screen (parallax), so ask for a
  // copy that covers that on this screen's pixel density. Phones stay light: 720, or 960 on sharp screens.
  const heroWidth = useMemo(() => {
    if (typeof window === 'undefined') return isMobile ? 720 : 1280;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (isMobile) return dpr >= 2 ? 960 : 720;
    const need = window.innerWidth * dpr * 1.1;
    return need > 1600 ? 1920 : need > 1280 ? 1600 : 1280;
  }, [isMobile]);
  const heroSlides = useHeroSlides(heroWidth, isMobile ? 700 : 1500, !isMobile);
  const cardListing = heroSlides.current?.property ?? featuredHeroListing;
  // Second stat is a real computed share of live listings that actually
  // have a tour (property.hasTour), not an assumed 100% — falls back to
  // null (stat hidden) rather than a divide-by-zero NaN% when there's no
  // data yet.
  const tourCoveragePercent =
    liveListingCount > 0
      ? Math.round((liveHeroListings.filter((p) => p.hasTour).length / liveListingCount) * 100)
      : null;
  const [isVideoLoading, setIsVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [showImage, setShowImage] = useState(!videoUrl);
  const [isVideoPlaying, setIsVideoPlaying] = useState(true);
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const iframeRef = React.useRef<HTMLIFrameElement>(null);
  // Tour video and the Africa Real Estate Pulse news/listings feed now
  // share this one slide container instead of the news feed being a
  // separate section further down the page — "let the news be put where
  // the video is... let the 2 slide as part of the same container." Pauses
  // on hover, same pattern as every other rotation in this codebase
  // (FeaturedTour.tsx, AfricaRealEstatePulse's own internal rotation).
  const [heroSlide, setHeroSlide] = useState<'tour' | 'news'>('tour');
  const [isSlidePaused, setIsSlidePaused] = useState(false);
  useEffect(() => {
    if (isSlidePaused) return;
    const timer = setInterval(() => {
      setHeroSlide((s) => (s === 'tour' ? 'news' : 'tour'));
    }, 10000);
    return () => clearInterval(timer);
  }, [isSlidePaused]);
  const [searchFilters, setSearchFilters] = useState({
    location: '',
    propertyType: '',
    priceRange: '',
    bedrooms: '',
    bathrooms: ''
  });
  // Mobile redesign (GENE v1.11.2): the desktop 5-field search bar was
  // simply hidden on mobile with nothing in its place — a real gap, not a
  // sizing issue. Airbnb's mobile pattern is a single tappable "Where to?"
  // pill that opens a full search sheet; reusing the already-shipped
  // ExploreFiltersDialog (property type/area/price/features tabs) gets
  // that behavior for free instead of building a second filter UI.
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);

  // Design-review fix (round 3): the YouTube embed was set to autoplay
  // unconditionally, including on mobile — the mobile/performance reviewer
  // flagged this as a real data-cost concern for a platform whose audience
  // is disproportionately on constrained mobile data plans across Africa.
  // On mobile, a single (non-playlist) YouTube video now shows a static
  // thumbnail with a tap-to-play control instead of autoplaying; tapping
  // it loads and plays the real embed. Desktop behavior is unchanged.
  // Playlists are left autoplaying as before — YouTube doesn't expose one
  // predictable thumbnail per playlist the way it does per video.
  const getYouTubeVideoId = (url: string): string | null => {
    if (!url.includes('youtube.com') && !url.includes('youtu.be')) return null;
    if (url.includes('playlist?list=') || url.includes('&list=')) return null;
    const videoId = url.includes('youtube.com')
      ? url.split('v=')[1]?.split('&')[0]
      : url.split('youtu.be/')[1]?.split('?')[0];
    return videoId || null;
  };
  const [mobileFacadeDismissed, setMobileFacadeDismissed] = useState(false);
  const youtubeVideoId = videoUrl ? getYouTubeVideoId(videoUrl) : null;
  const showYoutubeFacade = Boolean(isMobile && youtubeVideoId && !mobileFacadeDismissed);

  // Convert YouTube URL to embed URL
  const getVideoUrl = (url: string) => {
    if (url.includes('youtube.com') || url.includes('youtu.be')) {
      // Check if it's a playlist URL
      if (url.includes('playlist?list=') || url.includes('&list=')) {
        const playlistId = url.includes('playlist?list=')
          ? url.split('playlist?list=')[1]?.split('&')[0]
          : url.split('&list=')[1]?.split('&')[0];
        return `https://www.youtube.com/embed/videoseries?list=${playlistId}&autoplay=1&mute=1&loop=1&controls=0&showinfo=0&rel=0&enablejsapi=1&origin=${window.location.origin}`;
      }

      // Regular single video
      const videoId = url.includes('youtube.com')
        ? url.split('v=')[1]?.split('&')[0]
        : url.split('youtu.be/')[1]?.split('?')[0];
      return `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&loop=1&playlist=${videoId}&controls=0&showinfo=0&rel=0&enablejsapi=1&origin=${window.location.origin}`;
    }
    return url;
  };

  // A video that never reports "loaded" (blocked embed, slow data, ad-blocker) used to leave "Loading video..." spinning forever,
  // because an iframe gives no error event. After a few seconds, give up and show the photo instead.
  useEffect(() => {
    if (!isVideoLoading || showYoutubeFacade) return;
    const timer = setTimeout(() => {
      setIsVideoLoading(false);
      setVideoError(true);
      setShowImage(true);
    }, 8000);
    return () => clearTimeout(timer);
  }, [isVideoLoading, showYoutubeFacade]);

  useEffect(() => {
    console.log('Hero component - videoUrl:', videoUrl);
    if (videoUrl) {
      setIsVideoLoading(true);
      setVideoError(false);
      setShowImage(false);
    }
  }, [videoUrl]);

  // Property types
  const propertyTypes = [
    { value: '', label: 'Property Type' },
    { value: 'Apartment', label: 'Apartment' },
    { value: 'House', label: 'House' },
    { value: 'Villa', label: 'Villa' },
    { value: 'Land', label: 'Land' },
    { value: 'Commercial', label: 'Commercial' }
  ];

  // Popular locations
  const locations = [
    { value: '', label: 'Location' },
    { value: 'Kololo', label: 'Kololo' },
    { value: 'Nakasero', label: 'Nakasero' },
    { value: 'Bugolobi', label: 'Bugolobi' },
    { value: 'Muyenga', label: 'Muyenga' },
    { value: 'Ntinda', label: 'Ntinda' },
    { value: 'Munyonyo', label: 'Munyonyo' },
    { value: 'Naguru', label: 'Naguru' },
    { value: 'Kira', label: 'Kira' },
    { value: 'Lubowa', label: 'Lubowa' },
    { value: 'Entebbe', label: 'Entebbe' }
  ];

  // Price ranges
  const priceRanges = [
    { value: '', label: 'Price Range' },
    { value: 'low', label: 'Under 500K UGX' },
    { value: 'medium', label: '500K - 1.5M UGX' },
    { value: 'high', label: 'Above 1.5M UGX' }
  ];

  // Bedroom options
  const bedroomOptions = [
    { value: '', label: 'Bedrooms' },
    { value: '1', label: '1 Bedroom' },
    { value: '2', label: '2 Bedrooms' },
    { value: '3', label: '3 Bedrooms' },
    { value: '4', label: '4 Bedrooms' },
    { value: '5+', label: '5+ Bedrooms' }
  ];

  // Bathroom options
  const bathroomOptions = [
    { value: '', label: 'Bathrooms' },
    { value: '1', label: '1 Bathroom' },
    { value: '2', label: '2 Bathrooms' },
    { value: '3', label: '3 Bathrooms' },
    { value: '4', label: '4 Bathrooms' },
    { value: '5+', label: '5+ Bathrooms' }
  ];

  const handleFilterChange = (filterType: string, value: string) => {
    setSearchFilters(prev => ({
      ...prev,
      [filterType]: value
    }));
  };

  // The hero's price bands are in Ugandan shillings; each becomes a real min/max on the list page.
  const PRICE_BANDS: Record<string, { minPrice?: number; maxPrice?: number }> = {
    low: { maxPrice: 500_000 },
    medium: { minPrice: 500_000, maxPrice: 1_500_000 },
    high: { minPrice: 1_500_000 },
  };

  // Sends the choices to /properties, which filters by exactly these (see shared/property-filters.ts).
  const handleSearch = () => {
    const band = PRICE_BANDS[searchFilters.priceRange];
    const type = searchFilters.propertyType.toLowerCase();
    const search = filtersToSearch({
      location: searchFilters.location || undefined,
      // "Villa" is a kind of house to the filter.
      propertyType: type === 'villa' ? 'house' : type || undefined,
      ...(band ? { ...band, currency: 'UGX' } : {}),
      bedrooms: parseInt(searchFilters.bedrooms, 10) || undefined,
      bathrooms: parseInt(searchFilters.bathrooms, 10) || undefined,
    });
    setLocation(search ? `/properties?${search}` : '/properties');
  };

  const handleVideoLoad = () => {
    console.log('Video loaded successfully');
    setIsVideoLoading(false);
  };

  const handleVideoError = () => {
    console.log('Video failed to load, falling back to image');
    setIsVideoLoading(false);
    setVideoError(true);
    setShowImage(true);
  };

  const retryVideo = () => {
    setVideoError(false);
    setIsVideoPlaying(true);
    setIsVideoLoading(true);
    setShowImage(false);
  };

  // A pause control only makes sense over a video that is actually on screen and running.
  const hasPlayingVideo = Boolean(videoUrl) && !showImage && !isVideoLoading && !showYoutubeFacade;

  const handlePlayPause = () => {
    if (!videoUrl) return;
    
    if (videoUrl.includes('youtube.com') || videoUrl.includes('youtu.be')) {
      // For YouTube iframe, we need to send a message to control playback
      if (iframeRef.current) {
        const iframe = iframeRef.current;
        if (isVideoPlaying) {
          iframe.contentWindow?.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
        } else {
          iframe.contentWindow?.postMessage('{"event":"command","func":"playVideo","args":""}', '*');
        }
      }
    } else {
      // For regular video element
      if (videoRef.current) {
        if (isVideoPlaying) {
          videoRef.current.pause();
        } else {
          videoRef.current.play();
        }
      }
    }
    setIsVideoPlaying(!isVideoPlaying);
  };

  // Depth: the photo drifts slower than the page as you scroll, and a mouse
  // pointer nudges each layer (photo, headline, copy) by a different amount.
  // Touch and reduced-motion visitors get the still scene.
  const reduceMotion = useReducedMotion();
  const riseIn = {
    hidden: { opacity: 0, y: reduceMotion ? 0 : 12 },
    show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE_OUT } },
  };
  const { scrollY } = useScroll();
  const bgY = useTransform(scrollY, [0, 700], [0, reduceMotion ? 0 : 56]);
  const heroRef = React.useRef<HTMLElement | null>(null);
  const handleSceneMove = (e: React.PointerEvent<HTMLElement>) => {
    if (reduceMotion || e.pointerType !== 'mouse') return;
    const el = heroRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--px', (((e.clientX - r.left) / r.width - 0.5) * 2).toFixed(3));
    el.style.setProperty('--py', (((e.clientY - r.top) / r.height - 0.5) * 2).toFixed(3));
  };
  const handleSceneLeave = () => {
    heroRef.current?.style.setProperty('--px', '0');
    heroRef.current?.style.setProperty('--py', '0');
  };

  return (
    <>
      {/* ------------------------------------------------------------------
          Desktop and tablet: a full-bleed photograph of a real building behind
          the page (sky at the top, the house below), a paper-coloured veil on the
          left so the copy stays readable, and a fade into the page at the bottom
          so the photo feels like the page's own atmosphere rather than a banner.
          Search is a floating pill over the fade. Entrance is a short staggered
          fade and rise (transform and opacity only; fade only under reduced motion). */}
      <section
        ref={heroRef}
        onPointerMove={handleSceneMove}
        onPointerLeave={handleSceneLeave}
        className="relative -mx-4 hidden overflow-hidden sm:-mx-6 md:block lg:-mx-8"
        aria-label="Search homes"
      >
        {/* Same 720 px copy as the phone layout below at small widths, so a phone that loads both images fetches one file. */}
        <motion.div className="absolute inset-0 parallax-layer" style={{ y: bgY, scale: 1.1, ['--depth' as string]: '-8px' }}>
          <HeroBackdrop
            slides={isMobile ? [] : heroSlides.slides}
            index={isMobile ? -1 : heroSlides.index}
            fades={heroSlides.fades}
            fallback={mansionBg}
            fallbackSrcSet={`${mansionBgSmall} 720w, ${mansionBg} 1260w`}
            className="object-[72%_78%]"
          />
        </motion.div>
        {/* Paper veil from the left, and a fade into the page at the bottom. Both use the page colour, so it is one scene. */}
        <div className="absolute inset-0 bg-[linear-gradient(90deg,hsl(var(--background)/0.9)_0%,hsl(var(--background)/0.62)_22%,hsl(var(--background)/0.1)_42%,hsl(var(--background)/0)_56%)]" />
        <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-background via-background/60 to-transparent" />
        {/* The motion graphic: a view-cone sweeping a ring of African cities, like a 360 tour turning. Sits behind the copy and cards. */}
        <div className="parallax-layer pointer-events-none absolute right-[3%] top-[3%] z-[1] hidden w-[min(40vw,470px)] lg:block" style={{ ['--depth' as string]: '12px' }}>
          <HeroTourOrbit className="aspect-square w-full" />
        </div>

        <div className="relative z-10 mx-auto flex min-h-[640px] max-w-[1500px] flex-col justify-between gap-10 px-8 pb-10 pt-14 lg:min-h-[700px]">
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,1fr)]">
            <motion.div
              className="parallax-layer"
              style={{ ['--depth' as string]: '5px' }}
              initial="hidden"
              animate="show"
              variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.05 } } }}
            >
              <motion.div variants={riseIn} className="mb-3">
                <Emblem2027 />
              </motion.div>
              <motion.div variants={riseIn} className="mb-6 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-accent">
                <span className="h-2.5 w-2.5 rounded-full bg-accent" aria-hidden="true" />
                360° tours · across Africa · 2027
              </motion.div>
              <motion.h1 variants={riseIn} role={isMobile ? 'presentation' : undefined} className="font-display text-6xl font-bold leading-[1.02] tracking-[-0.035em] text-foreground lg:text-[4.25rem]">
                Walk in{' '}
                <br />
                <span className="text-accent">before you arrive.</span>
              </motion.h1>
              <motion.p variants={riseIn} className="mt-6 max-w-xl text-lg leading-relaxed text-foreground/80">
                Tour real homes on your phone, tablet or headset, then message the owner on WhatsApp.{' '}
                {hasBankSales ? 'Rentals, BnBs, homes for sale and bank auctions.' : 'Rentals, BnBs and homes for sale.'}
              </motion.p>
              <motion.div variants={riseIn} className="mt-8 flex flex-wrap items-center gap-3">
                <a
                  href="#hero-search"
                  className="shine inline-flex items-center rounded-full px-7 py-3 text-base font-semibold transition-transform duration-150 ease-out active:scale-[0.97]"
                >
                  <Icon name="search" className="mr-2 text-sm" />
                  Search homes
                </a>
                {/* Search is the one loud action; this is a quiet text link. */}
                <Link
                  href="/new-listings"
                  className="inline-flex items-center rounded-full px-3 py-3 text-base font-semibold text-foreground underline decoration-foreground/30 underline-offset-4 transition-colors duration-150 ease-out hover:decoration-foreground active:scale-[0.97]"
                >
                  See new listings
                </Link>
              </motion.div>
              <motion.div variants={riseIn} className="mt-10 flex gap-10">
                <div>
                  <div className="font-display text-3xl font-bold tracking-tight text-foreground">
                    <CountUp value={liveListingCount} suffix="+" />
                  </div>
                  <div className="text-sm text-foreground/70">live listings</div>
                </div>
                {tourCoveragePercent !== null && (
                  <div>
                    <div className="font-display text-3xl font-bold tracking-tight text-foreground">
                      <CountUp value={tourCoveragePercent} suffix="%" />
                    </div>
                    <div className="text-sm text-foreground/70">with a virtual tour</div>
                  </div>
                )}
              </motion.div>
            </motion.div>

            <div className="flex flex-col items-end gap-4 lg:pt-4">
              <LiquidGlass radius={999} distortion={-60} className="flex items-center gap-2 rounded-full bg-card/95 py-2 pl-3.5 pr-4 text-sm font-semibold text-foreground shadow-sm backdrop-blur">
                <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-[hsl(var(--accent-light))] opacity-70 motion-safe:animate-ping" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[hsl(var(--accent-light))]" />
                </span>
                Tour live now
              </LiquidGlass>
            </div>
          </div>

          <div className="flex flex-col gap-8">
            {cardListing && (
              <LiquidGlass radius={28} className="ml-auto w-full max-w-md rounded-[1.75rem] bg-card/95 shadow-[var(--elev-3)] backdrop-blur transition-transform duration-200 ease-out hover:-translate-y-0.5">
              <Link
                href={`/property/${cardListing.id}`}
                className="flex w-full items-center justify-between gap-4 px-6 py-4 active:scale-[0.99]"
                aria-label={`Open the 360 tour: ${displayTitle(cardListing.title)}`}
              >
                <span className="min-w-0">
                  {heroSlides.current && (
                    <span className="block text-[11px] font-bold uppercase tracking-[0.14em] text-foreground/60">In this photo</span>
                  )}
                  <span key={cardListing.id} className="hero-card-title block truncate font-display text-lg font-medium text-foreground">{displayTitle(cardListing.title)}</span>
                  <span className="block truncate text-sm font-semibold text-accent">
                    {cardListing.price != null
                      ? `${cardListing.currency || 'UGX'} ${cardListing.price.toLocaleString()}`
                      : 'Price on request'}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold text-foreground underline decoration-foreground/30 underline-offset-4">Open tour</span>
              </Link>
              </LiquidGlass>
            )}

            {/* Search bar - desktop only (5 inline fields need the width). One seamless pill with thin dividers between
                segments (Airbnb's search-bar signature) instead of five separately bordered selects. Same fields, same
                handleSearch. */}
            {!isMobile && (
              <LiquidGlass
                radius={999}
                distortion={-70}
                id="hero-search"
                className="mx-auto flex w-full max-w-[1120px] scroll-mt-28 flex-wrap items-center rounded-full border border-border bg-card py-2 pl-3 pr-2 shadow-[var(--elev-3)] md:flex-nowrap"
              >
          <select
            aria-label="Location"
            className="flex-1 min-w-[110px] bg-transparent px-4 py-2 text-foreground focus:outline-none border-r border-border last:border-r-0"
            value={searchFilters.location}
            onChange={(e) => handleFilterChange('location', e.target.value)}
          >
            {locations.map((location, index) => (
              <option key={index} value={location.value}>
                {location.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Property Type"
            className="flex-1 min-w-[110px] bg-transparent px-4 py-2 text-foreground focus:outline-none border-r border-border last:border-r-0"
            value={searchFilters.propertyType}
            onChange={(e) => handleFilterChange('propertyType', e.target.value)}
          >
            {propertyTypes.map((type, index) => (
              <option key={index} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Price Range"
            className="flex-1 min-w-[110px] bg-transparent px-4 py-2 text-foreground focus:outline-none border-r border-border last:border-r-0"
            value={searchFilters.priceRange}
            onChange={(e) => handleFilterChange('priceRange', e.target.value)}
          >
            {priceRanges.map((range, index) => (
              <option key={index} value={range.value}>
                {range.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Bedrooms"
            className="flex-1 min-w-[110px] bg-transparent px-4 py-2 text-foreground focus:outline-none border-r border-border last:border-r-0"
            value={searchFilters.bedrooms}
            onChange={(e) => handleFilterChange('bedrooms', e.target.value)}
          >
            {bedroomOptions.map((option, index) => (
              <option key={index} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Bathrooms"
            className="flex-1 min-w-[110px] bg-transparent px-4 py-2 text-foreground focus:outline-none"
            value={searchFilters.bathrooms}
            onChange={(e) => handleFilterChange('bathrooms', e.target.value)}
          >
            {bathroomOptions.map((option, index) => (
              <option key={index} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            data-magnet
            className="shine rounded-full px-8 py-2.5 font-semibold text-lg hover:opacity-90 transition ml-2"
            onClick={handleSearch}
          >
            <Icon name="search" className="mr-2 text-base" />
            Search
          </button>
              </LiquidGlass>
            )}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------
          Phone: no wall of text. One line of headline, then straight to
          browsing, the way people expect from a home-search app. */}
      <section className="relative -mx-4 overflow-hidden px-4 pb-4 pt-2 sm:-mx-6 sm:px-6 md:hidden">
        {/* Phones get a 720 px copy (about 37 KB instead of 160 KB); this photo is what a phone paints first. */}
        <HeroBackdrop
          slides={isMobile ? heroSlides.slides : []}
          index={isMobile ? heroSlides.index : -1}
          fades={heroSlides.fades}
          fallback={mansionBgSmall}
          className="object-[60%_30%]"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-background/5 via-background/10 to-background/90" />
        <WalkingFigure />
        <HeroTourOrbit labels={false} className="absolute -right-8 -top-3 h-[104px] w-[104px] opacity-80" />
        <Emblem2027 size="sm" className="relative mb-1" />
        {/* Only one h1 per page: the desktop headline above is the h1 until the phone layout is in use, then this one is. */}
        {isMobile ? (
          <h1 className="relative font-display text-[1.65rem] font-semibold leading-tight tracking-tight text-foreground [text-shadow:0_0_14px_rgba(255,255,255,0.95),0_0_4px_rgba(255,255,255,0.9)]">
            Walk in before you arrive
          </h1>
        ) : (
          <p aria-hidden="true" className="relative font-display text-[1.65rem] font-semibold leading-tight tracking-tight text-foreground">
            Walk in before you arrive
          </p>
        )}
        <p className="relative mt-1 text-[15px] font-medium text-foreground/80 [text-shadow:0_0_12px_rgba(255,255,255,0.95),0_0_4px_rgba(255,255,255,0.9)]">Tour real homes in 360° first.</p>
        {isMobile && heroSlides.current && (
          <LiquidGlass radius={999} distortion={-50} className="relative mt-2 inline-flex max-w-full rounded-full bg-card/90">
            <Link href={`/property/${heroSlides.current.property.id}`} className="flex min-h-[36px] max-w-full items-center gap-1.5 px-3 text-[13px] font-semibold text-foreground">
              <span className="shrink-0 text-foreground/60">In this photo:</span>
              <span key={heroSlides.current.property.id} className="hero-card-title truncate">{displayTitle(heroSlides.current.property.title)}</span>
            </Link>
          </LiquidGlass>
        )}
        {/* Simple mode: one switch and one box, so a first-time visitor can start without reading anything else. */}
        <QuickFind className="relative mt-4" />
      </section>

      <FilterBar />

      {/* The tour (or the news slide that alternates with it). */}
      <section className="mt-5 md:mt-10" aria-label="Featured tour">
      <div
        className="relative"
        onMouseEnter={() => setIsSlidePaused(true)}
        onMouseLeave={() => setIsSlidePaused(false)}
      >
        {heroSlide === 'news' ? (
          <div className="relative w-full aspect-[4/3] md:aspect-auto md:h-[520px] lg:h-[600px] rounded-3xl shadow-[0_8px_30px_-8px_rgba(24, 24, 27,0.35)] overflow-hidden bg-muted">
            <HeroNewsSlide active={heroSlide === 'news'} />
          </div>
        ) : videoUrl && !showImage ? (
          // Video content - full width and height
          <div className="relative w-full aspect-[4/3] md:aspect-auto md:h-[520px] lg:h-[600px] rounded-3xl shadow-[0_8px_30px_-8px_rgba(24, 24, 27,0.35)] overflow-hidden">
            {/* While the video loads, show the still (not a bare grey panel) with a small status chip; it is
                suppressed while the tap-to-play facade is showing, since nothing is loading yet then. */}
            {isVideoLoading && !showYoutubeFacade && (
              <div className="absolute inset-0 z-10">
                <img src={houseImg} srcSet={`${houseImgSmall} 720w, ${houseImg} 1280w`} sizes="(min-width: 768px) 90vw, 100vw" alt="" aria-hidden="true" decoding="async" className="h-full w-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent" />
                <div role="status" className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 text-sm text-white backdrop-blur-sm">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  Loading the tour video…
                </div>
              </div>
            )}

            {/* YouTube iframe */}
            {videoUrl.includes('youtube.com') || videoUrl.includes('youtu.be') ? (
              <div className="absolute inset-0 w-full h-full overflow-hidden">
                {showYoutubeFacade && youtubeVideoId ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileFacadeDismissed(true);
                      setIsVideoLoading(true);
                      setIsVideoPlaying(true);
                    }}
                    aria-label="Play video"
                    className="relative w-full h-full block"
                  >
                    <img
                      src={`https://img.youtube.com/vi/${youtubeVideoId}/hqdefault.jpg`}
                      alt=""
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                      <span className="flex items-center justify-center w-16 h-16 rounded-full bg-white/90 shadow-lg">
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" className="translate-x-0.5">
                          <polygon points="8,5 19,12 8,19" fill="currentColor" className="text-foreground" />
                        </svg>
                      </span>
                    </span>
                  </button>
                ) : (
                  <iframe
                    ref={iframeRef}
                    src={getVideoUrl(videoUrl)}
                    className="w-full h-full"
                    style={{
                      width: '100%',
                      height: '100%',
                      minWidth: '100%',
                      minHeight: '100%',
                      border: 'none'
                    }}
                    frameBorder="0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    onLoad={handleVideoLoad}
                    onError={handleVideoError}
                  />
                )}
              </div>
            ) : (
              // Regular video element
              <video
                ref={videoRef}
                src={videoUrl}
                className="w-full h-full object-cover"
                style={{ objectFit: 'cover', width: '100%', height: '100%', display: 'block' }}
                autoPlay
                muted
                loop
                playsInline
                onLoadedData={handleVideoLoad}
                onError={handleVideoError}
              />
            )}
            
            {/* Gradient overlay for better text readability */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent"></div>
          </div>
        ) : (
          // Image content (fallback or default) - also larger. Wrapped the
          // same way the video branch above is (a relative container
          // holding the media plus its own gradient overlay) so the static
          // fallback gets the same subtle bottom-lit vignette instead of a
          // flat, uncomposited photo — a small thing, but it's what most of
          // this page's visitors actually see before any admin-configured
          // video is set.
          <div className="relative w-full aspect-[4/3] md:aspect-auto md:h-[520px] lg:h-[600px] rounded-3xl shadow-[0_8px_30px_-8px_rgba(24, 24, 27,0.35)] overflow-hidden">
            <motion.img
              src={houseImg}
              srcSet={`${houseImgSmall} 720w, ${houseImg} 1280w`}
              sizes="(min-width: 768px) 90vw, 100vw"
              alt="Modern house"
              width={1280}
              height={1043}
              fetchPriority="high"
              decoding="async"
              className="w-full h-full object-cover"
              initial={{ scale: 1.06, opacity: 1 }}
              animate={{ scale: 1, opacity: 1 }}
              whileHover={{ scale: 1.02 }}
              transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent"></div>
            {/* The video could not start (slow data, blocked embed): the still carries a Play button that tries again. */}
            {videoUrl && (
              <button
                type="button"
                onClick={retryVideo}
                aria-label="Play tour video"
                className="absolute inset-0 flex items-center justify-center bg-black/10"
              >
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/90 shadow-lg">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" className="translate-x-0.5">
                    <polygon points="8,5 19,12 8,19" fill="currentColor" className="text-foreground" />
                  </svg>
                </span>
              </button>
            )}
          </div>
        )}
        
        {/* Play/Pause button overlay - top right. Hidden while the mobile
            tap-to-play facade is showing — tapping the facade itself is the
            play action, so a second play control would be redundant —
            while the video is still loading or has fallen back to the photo
            (nothing to pause), and while the news slide is showing, since it
            controls video playback specifically. */}
        {heroSlide === 'tour' && hasPlayingVideo && (
          <button
            onClick={handlePlayPause}
            aria-label={isVideoPlaying ? 'Pause video' : 'Play video'}
            className="absolute top-4 right-4 bg-card rounded-full p-3 shadow-lg border border-border hover:bg-secondary transition-colors"
          >
            {isVideoPlaying ? (
              // Pause icon
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <rect x="6" y="4" width="4" height="16" fill="currentColor" />
                <rect x="14" y="4" width="4" height="16" fill="currentColor" />
              </svg>
            ) : (
              // Play icon
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <polygon points="8,5 19,12 8,19" fill="currentColor" />
              </svg>
            )}
          </button>
        )}

        {/* Tour / News slide indicators — the "2 slide" dots. Sits just
            below the top-right play/pause button (shown on the tour slide
            only) and clear of the news slide's own top-left "Pulse" badge
            and the search bar overlapping the bottom edge. */}
        <div className="absolute top-20 right-4 z-10 flex gap-1.5">
          {(['tour', 'news'] as const).map((slide) => (
            // The visible pill stays thin (h-1.5) for the small indicator
            // look, but the button itself carries p-2.5 so the actual
            // tappable area is ~28x28 — a bare h-1.5 hit target was ~6px
            // tall, well under the accessibility floor for a control.
            <button
              key={slide}
              type="button"
              onClick={() => setHeroSlide(slide)}
              aria-label={slide === 'tour' ? 'Show tour video' : 'Show real estate news'}
              className="flex min-h-11 min-w-6 items-center justify-center px-1.5"
            >
              <span
                className={`h-1.5 rounded-full transition-[width,background-color] duration-200 ease-out ${
                  heroSlide === slide ? 'w-6 bg-white' : 'w-1.5 bg-white/50'
                }`}
              />
            </button>
          ))}
        </div>
      </div>
      </section>

      {isMobileSearchOpen && (
        <Suspense fallback={null}>
          <ExploreFiltersDialog isOpen={isMobileSearchOpen} onClose={() => setIsMobileSearchOpen(false)} />
        </Suspense>
      )}
    </>
  );
};

export default Hero;

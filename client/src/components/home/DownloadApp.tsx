import { lazy, Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
const WaitlistModal = lazy(() => import("./WaitlistModal"));
import { Icon } from '@/components/ui/icon'

export default function DownloadApp() {
  const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);
  const [selectedPlatform, setSelectedPlatform] = useState<"ios" | "android" | null>(null);
  
  const openWaitlist = (platform: "ios" | "android") => {
    setSelectedPlatform(platform);
    setIsWaitlistOpen(true);
  };
  
  const closeWaitlist = () => {
    setIsWaitlistOpen(false);
  };
  
  return (
    <section className="py-12 surface-invert -mx-4 sm:-mx-6 lg:-mx-8 border-y border-border">
      <div className="container mx-auto px-4">
        <div className="md:flex items-center">
          <div className="md:w-1/2 mb-8 md:mb-0">
            <h2 className="section-title mb-4 text-foreground">Get the app</h2>
            <p className="mb-6 text-muted-foreground">
              Download our mobile app to explore virtual tours on the go. Access our full catalog of properties,
              save favorites, and get notifications about new listings.
            </p>
            <div className="flex flex-wrap gap-4">
              <Button
                variant="outline"
                onClick={() => openWaitlist("ios")}
                className="bg-transparent border border-border rounded-xl py-7 px-5 flex items-center hover:bg-muted hover:border-accent text-foreground h-auto"
              >
                <Icon name="apple" className="text-2xl mr-3" />
                {/* There is no iPhone app yet: this button joins the waitlist, so it must not say "Download". */}
                <div>
                  <div className="text-xs text-left">Coming soon to the</div>
                  <div className="font-medium">App Store</div>
                </div>
              </Button>
              <a
                href="/downloads/RealEVR-Estates.apk"
                download
                className="bg-transparent border border-accent rounded-xl py-3.5 px-5 flex items-center hover:bg-muted text-foreground"
                data-testid="download-android-apk"
              >
                <Icon name="android" className="text-2xl mr-3" />
                <div>
                  <div className="text-xs text-left">Download for</div>
                  <div className="font-medium">Android (APK)</div>
                </div>
              </a>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">
              The Android app is ready to install: download it, open the file, and allow installs from your browser if your phone asks. iPhone and Google Play versions are coming; tap to join the waitlist.
            </p>
          </div>
          <div className="md:w-1/2 md:pl-12">
            <img 
              src="https://images.unsplash.com/photo-1512941937669-90a1b58e7e9c?auto=format&fit=crop&w=600&q=80" 
              alt="Mobile app on smartphone" 
              width={600}
              height={400}
              loading="lazy"
              decoding="async"
              className="rounded-xl shadow-2xl mx-auto md:ml-auto md:mr-0 max-w-sm"
            />
          </div>
        </div>
      </div>
      
      {isWaitlistOpen && (
        <Suspense fallback={null}>
          <WaitlistModal
            isOpen={isWaitlistOpen}
            onClose={closeWaitlist}
            platform={selectedPlatform}
          />
        </Suspense>
      )}
    </section>
  );
}

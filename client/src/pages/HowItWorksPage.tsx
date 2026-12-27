import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageSeo } from "@/components/seo/PageSeo";

export default function HowItWorksPage() {
  return (
    <div className="container mx-auto px-6 py-8">
      <div className="max-w-4xl mx-auto">
        <PageSeo title="How RealEVR Estates Works | Tour, Rent, Book or Buy" description="See how to find a home, take a 360° virtual tour, contact the agent, and rent, book or buy on RealEVR Estates, and how owners and agents list property." canonicalPath="/how-it-works" />
        <h1 className="text-3xl font-bold text-center mb-8">How RealEVR Estates Works</h1>
        
        <div className="space-y-8">
          <Card>
            <CardHeader>
              <CardTitle as="h2" className="text-2xl text-accent">How do I find and tour a home?</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                <div className="flex items-start space-x-4">
                  <div className="w-8 h-8 bg-accent text-accent-foreground rounded-full flex items-center justify-center font-bold flex-shrink-0">
                    1
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg mb-2">Browse Properties</h3>
                    <p className="text-gray-600">
                      Explore our extensive collection of properties across Uganda. Use filters to 
                      find exactly what you're looking for - from apartments to luxury homes.
                    </p>
                  </div>
                </div>
                
                <div className="flex items-start space-x-4">
                  <div className="w-8 h-8 bg-accent text-accent-foreground rounded-full flex items-center justify-center font-bold flex-shrink-0">
                    2
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg mb-2">Take Virtual Tours</h3>
                    <p className="text-gray-600">
                      Experience properties in immersive 360° virtual tours. Tours of rental 
                      properties are free. Booking an in-person visit to a rental costs UGX 15,000.
                    </p>
                  </div>
                </div>
                
                <div className="flex items-start space-x-4">
                  <div className="w-8 h-8 bg-accent text-accent-foreground rounded-full flex items-center justify-center font-bold flex-shrink-0">
                    3
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg mb-2">Connect with Agents</h3>
                    <p className="text-gray-600">
                      Once you find a property you like, connect directly with verified agents or 
                      property owners for more information and scheduling viewings.
                    </p>
                  </div>
                </div>
                
                <div className="flex items-start space-x-4">
                  <div className="w-8 h-8 bg-accent text-accent-foreground rounded-full flex items-center justify-center font-bold flex-shrink-0">
                    4
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg mb-2">Make Your Decision</h3>
                    <p className="text-gray-600">
                      With all the information at your fingertips, make informed decisions about 
                      your property investment or rental choice.
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle as="h2" className="text-2xl text-accent">How do I list my property?</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                <div className="flex items-start space-x-4">
                  <div className="w-8 h-8 bg-accent text-accent-foreground rounded-full flex items-center justify-center font-bold flex-shrink-0">
                    1
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg mb-2">Register as an Agent</h3>
                    <p className="text-gray-600">
                      Sign up for a free agent account, or list a single home straight away. 
                      There is no subscription to pay.
                    </p>
                  </div>
                </div>
                
                <div className="flex items-start space-x-4">
                  <div className="w-8 h-8 bg-accent text-accent-foreground rounded-full flex items-center justify-center font-bold flex-shrink-0">
                    2
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg mb-2">Add Your Properties</h3>
                    <p className="text-gray-600">
                      Upload detailed property information, high-quality photos, and create 
                      immersive virtual tours to showcase your properties effectively.
                    </p>
                  </div>
                </div>
                
                <div className="flex items-start space-x-4">
                  <div className="w-8 h-8 bg-accent text-accent-foreground rounded-full flex items-center justify-center font-bold flex-shrink-0">
                    3
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg mb-2">Manage Inquiries</h3>
                    <p className="text-gray-600">
                      Receive and manage property inquiries from potential buyers and renters 
                      through our integrated messaging system.
                    </p>
                  </div>
                </div>
                
                <div className="flex items-start space-x-4">
                  <div className="w-8 h-8 bg-accent text-accent-foreground rounded-full flex items-center justify-center font-bold flex-shrink-0">
                    4
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg mb-2">Track Performance</h3>
                    <p className="text-gray-600">
                      Monitor your property views, inquiries, and performance metrics through 
                      our comprehensive dashboard.
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle as="h2" className="text-2xl text-accent">How much does it cost to list?</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="border border-accent rounded-lg p-6 text-center bg-accent/5">
                <p className="text-3xl font-bold text-accent mb-2">Free</p>
                <p className="text-gray-600">
                  Listing is free for owners, brokers, agents and BnB hosts, for homes to rent, 
                  homes for sale and short stays. There is no monthly plan.
                </p>
                <p className="text-gray-600 mt-3">
                  You can pay to have a listing shown first, but you never have to.{" "}
                  <Link href="/fees" className="text-accent underline">See every fee</Link>
                </p>
                <Link href="/list-your-property" className="inline-block mt-5 rounded-full bg-accent text-accent-foreground px-6 py-2 font-semibold">
                  List your property free
                </Link>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle as="h2" className="text-2xl text-accent">Is paying on RealEVR Estates safe?</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h3 className="font-semibold text-lg mb-2">Secure Payments</h3>
                  <p className="text-gray-600">
                    All payments are processed securely through Flutterwave, supporting multiple 
                    payment methods including cards, mobile money, and bank transfers.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-lg mb-2">Data Protection</h3>
                  <p className="text-gray-600">
                    Your personal information and payment details are protected with industry-standard 
                    encryption and security measures.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
} 
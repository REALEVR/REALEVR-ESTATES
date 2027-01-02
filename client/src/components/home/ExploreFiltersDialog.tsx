import { Link, useSearchParams } from "wouter";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import PropertySearchForm from "@/components/property/PropertySearchForm";
import { useHasBankSales } from "@/hooks/usePropertyData";
import { filtersFromSearch } from "@shared/property-filters";

interface ExploreFiltersDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

const KINDS = [
  { label: "Rental units", href: "/rental-units" },
  { label: "BnBs", href: "/bnbs" },
  { label: "For sale", href: "/for-sale" },
  { label: "Off-plan", href: "/off-plan" },
  { label: "Bank sales", href: "/bank-sales" },
];

/**
 * The Filters sheet (the browse row's Filters button and the phone's search pill). Every field
 * really filters: it opens /properties with the choices in the address, the same as the list page's own form.
 */
export default function ExploreFiltersDialog({ isOpen, onClose }: ExploreFiltersDialogProps) {
  const [searchParams] = useSearchParams();
  const hasBankSales = useHasBankSales();
  const kinds = KINDS.filter((k) => k.href !== "/bank-sales" || hasBankSales);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[820px]">
        <DialogHeader>
          <DialogTitle className="text-2xl">Find a home</DialogTitle>
          <DialogDescription>Pick a place, a price and what the home must have.</DialogDescription>
        </DialogHeader>

        {/* Remount on open so the form starts from whatever is being searched for now. */}
        {isOpen && <PropertySearchForm initial={filtersFromSearch(searchParams)} onSearch={onClose} />}

        <div className="mt-2 border-t border-border pt-4">
          <p className="mb-2 text-sm text-muted-foreground">Or browse by kind</p>
          <div className="flex flex-wrap gap-2">
            {kinds.map((k) => (
              <Link
                key={k.href}
                href={k.href}
                onClick={onClose}
                className="rounded-full border border-border px-3 py-1.5 text-sm hover:border-foreground/50"
              >
                {k.label}
              </Link>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

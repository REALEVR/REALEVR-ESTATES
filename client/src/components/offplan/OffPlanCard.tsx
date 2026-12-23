import { Link } from 'wouter'
import { MapPin } from 'lucide-react'
import { OFF_PLAN_CITIES, offPlanBeds, offPlanPath, offPlanPrice, type OffPlanProject } from '@shared/off-plan'
import BuildingSketch from './BuildingSketch'

export default function OffPlanCard({ project: p }: { project: OffPlanProject }) {
    return (
        <Link href={offPlanPath(p)} className="group flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card transition-shadow hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            <div className="aspect-[8/5] overflow-hidden"><BuildingSketch project={p} /></div>
            <div className="flex flex-1 flex-col gap-1 p-4">
                <h3 className="font-display text-lg font-semibold leading-snug">{p.name}</h3>
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />{p.area}, {OFF_PLAN_CITIES[p.city].name}</p>
                <p className="mt-1 font-semibold">{offPlanPrice(p)}</p>
                <p className="text-sm text-muted-foreground">{offPlanBeds(p)}</p>
                <p className="text-sm text-muted-foreground">{p.completion ? `Due ${p.completion.label}` : 'Handover date not published'}</p>
            </div>
        </Link>
    )
}

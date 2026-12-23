/**
 * Developers' own images, shown as a walkthrough. An entry may be added only after the owner of the images agrees in
 * writing; record who agreed and when. Prepare the files with `npm run off-plan:media`.
 */
export interface WalkDoor { to: string; /** Position on the image, in percent from the top left. */ x: number; y: number }
export interface WalkStop { id: string; name: string; src: string; doors: WalkDoor[] }
export interface OffPlanMedia {
    permission: { grantedBy: string; date: string }
    /** The first stop is where the walkthrough begins. */
    stops: WalkStop[]
}

export const OFF_PLAN_MEDIA: Record<string, OffPlanMedia> = {}

/** Everything wrong with an entry, in words. An empty list means it can be published. */
export function mediaProblems(slug: string, media: OffPlanMedia): string[] {
    const ids = new Set(media.stops.map((s) => s.id))
    const problems: string[] = []
    if (!media.permission.grantedBy.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(media.permission.date)) problems.push('permission needs a name and a date')
    if (!media.stops.length) problems.push('there are no stops')
    if (ids.size !== media.stops.length) problems.push('two stops share an id')
    for (const s of media.stops) {
        if (!s.src.startsWith(`/off-plan-media/${slug}/`)) problems.push(`${s.id}: the image must be in this project's own folder`)
        for (const d of s.doors) {
            if (!ids.has(d.to) || d.to === s.id) problems.push(`${s.id}: a door leads to "${d.to}", which is not another stop`)
            if (d.x < 0 || d.x > 100 || d.y < 0 || d.y > 100) problems.push(`${s.id}: a door is off the image`)
        }
    }
    return problems
}

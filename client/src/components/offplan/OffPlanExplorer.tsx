import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, DoorOpen, Loader2, Minus, Plus } from 'lucide-react'
import { bedsName, offPlanMoney } from '@shared/off-plan/format'
import type { OffPlanProject } from '@shared/off-plan/types'
import { buildingModel, homesOn, type BuildingModel, type HomeSlot } from '@shared/off-plan/layout'
import { REALEVR_WHATSAPP, waLink } from '@shared/whatsapp-contacts'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import HomePlanDrawing from './HomePlanDrawing'
import type { OffPlanScene, SceneEvents, Stage } from './OffPlanScene'

type Load = 'loading' | 'ready' | 'failed'

const homeType = (p: OffPlanProject, h: HomeSlot) => h.type.name ?? (p.kind === 'office' ? 'Office' : p.beds.length ? bedsName(h.beds) : `Example ${bedsName(h.beds).toLowerCase()}`)
const levelName = (m: BuildingModel, tower: number, level: number) => (m.villas ? `Villa ${tower + 1}, ${level ? 'upstairs' : 'ground floor'}` : m.towers > 1 ? `Tower ${tower + 1}, level ${level + 1}` : `Level ${level + 1}`)

/** Owns the 3D scene for as long as the page is open, and keeps it showing the current stage. */
function useScene(project: OffPlanProject, model: BuildingModel, stage: Stage, events: SceneEvents) {
    const host = useRef<HTMLDivElement>(null)
    const scene = useRef<OffPlanScene | null>(null)
    const latest = useRef(events)
    latest.current = events
    const stageNow = useRef(stage)
    stageNow.current = stage
    const [load, setLoad] = useState<Load>('loading')

    useEffect(() => {
        let gone = false
        setLoad('loading')
        import('./OffPlanScene')
            .then(({ OffPlanScene }) => {
                if (gone || !host.current) return
                scene.current = new OffPlanScene(host.current, model, {
                    onFloor: (t, l) => latest.current.onFloor(t, l),
                    onHome: (id) => latest.current.onHome(id),
                    onRoom: (id) => latest.current.onRoom(id),
                    onHover: (label) => latest.current.onHover(label),
                }, { skybridge: project.skybridge, flatRoof: project.flatRoof })
                if (stageNow.current.at !== 'building') scene.current.show(stageNow.current)
                setLoad('ready')
            })
            .catch((err) => {
                console.error('Off-plan 3D view could not start', err)
                if (!gone) setLoad('failed')
            })
        return () => {
            gone = true
            scene.current?.dispose()
            scene.current = null
        }
    }, [project, model])

    useEffect(() => scene.current?.show(stage), [stage])
    return { host, load }
}

function LevelPicker({ model, tower, level, onPick }: { model: BuildingModel; tower: number; level: number; onPick: (tower: number, level: number) => void }) {
    return (
        <div className="space-y-3">
            {model.towers > 1 && (
                <div className="flex flex-wrap gap-2" role="group" aria-label={model.villas ? 'Villa' : 'Tower'}>
                    {Array.from({ length: model.towers }, (_, t) => (
                        <Button key={t} size="sm" variant={level >= 0 && t === tower ? 'default' : 'outline'} aria-pressed={level >= 0 && t === tower} onClick={() => onPick(t, model.villas ? 0 : Math.max(level, 0))}>
                            {model.villas ? 'Villa' : 'Tower'} {t + 1}
                        </Button>
                    ))}
                </div>
            )}
            {model.villas && level >= 0 && (
                <div className="flex gap-2" role="group" aria-label="Floor">
                    {['Ground floor', 'Upstairs'].map((name, l) => <Button key={name} size="sm" variant={l === level ? 'default' : 'outline'} aria-pressed={l === level} onClick={() => onPick(tower, l)}>{name}</Button>)}
                </div>
            )}
            {!model.villas && model.floors > 1 && (
                <div className="flex items-center gap-3">
                    <Button size="icon" variant="outline" aria-label="One level down" disabled={level <= 0} onClick={() => onPick(tower, level - 1)}><Minus className="h-4 w-4" /></Button>
                    <input type="range" min={1} max={model.floors} value={level < 0 ? 1 : level + 1} aria-label="Level" onChange={(e) => onPick(tower, Number(e.target.value) - 1)} className="h-11 min-w-0 flex-1 accent-[hsl(var(--accent))]" />
                    <Button size="icon" variant="outline" aria-label="One level up" disabled={level >= model.floors - 1} onClick={() => onPick(tower, level + 1)}><Plus className="h-4 w-4" /></Button>
                </div>
            )}
        </div>
    )
}

interface ExplorerProps {
    project: OffPlanProject
    /** Shown to a developer before they join: enquiries are previewed instead of sent. */
    preview?: boolean
}

export default function OffPlanExplorer({ project, preview = false }: ExplorerProps) {
    const model = useMemo(() => buildingModel(project), [project])
    const [stage, setStage] = useState<Stage>({ at: 'building' })
    const [hover, setHover] = useState<string | null>(null)

    const openFloor = (tower: number, level: number) => setStage({ at: 'floor', tower, level, homeId: model.villas ? model.homes[0].id : undefined })
    const pickHome = (homeId: string) => setStage((s) => (s.at === 'building' ? s : { at: 'floor', tower: s.tower, level: s.level, homeId }))
    const goToRoom = (roomId: string) => setStage((s) => (s.at === 'building' || !s.homeId ? s : { at: 'inside', tower: s.tower, level: s.level, homeId: s.homeId, roomId }))
    const { host, load } = useScene(project, model, stage, { onFloor: (t, l) => openFloor(t, model.villas ? 0 : l), onHome: pickHome, onRoom: goToRoom, onHover: setHover })

    const home = stage.at === 'building' ? undefined : homesOn(model, stage.level).find((h) => h.id === stage.homeId)
    const where = stage.at === 'building' ? '' : levelName(model, stage.tower, stage.level)
    const back = () => setStage((s) => (s.at === 'inside' ? { at: 'floor', tower: s.tower, level: s.level, homeId: s.homeId } : { at: 'building' }))
    const noun = project.kind === 'office' ? 'office' : 'home'
    const typePrice = home?.type.price && project.priceFrom ? `From ${offPlanMoney(home.type.price, project.priceFrom.currency)}` : undefined
    const size = home && (project.beds.length || project.kind === 'office') ? home.type.size : undefined
    const place = `${project.name}, ${project.area}`
    const message = home
        ? `Hi RealEVR, I'm interested in ${place}: ${homeType(project, home).toLowerCase()}, around ${where.toLowerCase()}. Is one available, and at what price?`
        : `Hi RealEVR, I'm interested in ${place}. What is available, and at what price?`
    const hint = stage.at === 'building' ? `Drag to turn. Tap a ${model.villas ? 'villa' : 'level'} to open it.` : stage.at === 'floor' ? (model.villas ? 'Drag to turn.' : `Tap ${noun === 'office' ? 'an office' : 'a home'} to choose it.`) : 'Drag to look around. Tap the floor to walk.'

    return (
        <section aria-label={`Explore ${project.name}`} className="overflow-hidden rounded-xl border border-border bg-card lg:grid lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="relative h-[58vh] min-h-[340px] bg-[#e9eef2] lg:h-[640px]">
                <div ref={host} className="absolute inset-0" />
                {load === 'loading' && <div className="absolute inset-0 flex items-center justify-center text-[#0f172a]"><Loader2 className="h-8 w-8 animate-spin motion-reduce:animate-none" aria-label="Loading the 3D view" /></div>}
                {load === 'failed' && <p className="absolute inset-0 flex items-center justify-center p-8 text-center text-[#0f172a]">This device can’t show the 3D view. You can still choose a level and see the plans.</p>}
                {stage.at !== 'building' && (
                    <Button variant="outline" onClick={back} className="absolute left-3 top-3 border-transparent bg-white text-[#0f172a] shadow-md hover:bg-white/90 hover:text-[#0f172a]">
                        <ArrowLeft className="mr-1.5 h-4 w-4" />{stage.at === 'inside' ? `Leave this ${noun}` : model.villas ? 'All villas' : 'Whole building'}
                    </Button>
                )}
                {load === 'ready' && <p className="pointer-events-none absolute bottom-3 left-1/2 w-max max-w-[92%] -translate-x-1/2 rounded-full bg-[#0f172a]/85 px-4 py-2 text-center text-sm text-white">{hover ?? hint}</p>}
            </div>

            <div className="flex flex-col gap-5 p-5 lg:max-h-[640px] lg:overflow-y-auto">
                <div>
                    <h2 className="font-display text-xl font-semibold" aria-live="polite">{home ? `${homeType(project, home)}, ${where.toLowerCase()}` : where || (model.villas ? 'Choose a villa' : 'Choose a level')}</h2>
                    {!model.floorsPublished && stage.at === 'building' && <p className="mt-1 text-sm text-muted-foreground">The number of storeys isn’t published, so the model shows {model.floors}.</p>}
                </div>
                {stage.at !== 'inside' && <LevelPicker model={model} tower={stage.at === 'building' ? 0 : stage.tower} level={stage.at === 'building' ? -1 : stage.level} onPick={openFloor} />}
                {stage.at === 'floor' && !model.villas && (
                    <div className="grid grid-cols-2 gap-2" role="group" aria-label="Homes on this level">
                        {model.homes.map((h) => (
                            <button key={h.id} type="button" aria-pressed={h.id === stage.homeId} onClick={() => pickHome(h.id)} className={`min-h-11 rounded-lg border p-2.5 text-left text-sm transition-colors ${h.id === stage.homeId ? 'border-accent bg-secondary font-semibold' : 'border-border hover:border-foreground/40'}`}>
                                {noun === 'office' ? 'Office' : 'Home'} {h.id}<span className="block text-muted-foreground">{homeType(project, h)}</span>
                            </button>
                        ))}
                    </div>
                )}
                {home && (
                    <>
                        <HomePlanDrawing home={home} roomId={stage.at === 'inside' ? stage.roomId : undefined} />
                        {typePrice && <p className="font-display text-xl font-semibold">{typePrice}</p>}
                        {size && <p className="text-sm">Published size: {size} m²{model.villas ? ' over two floors' : ''}</p>}
                    </>
                )}
                {stage.at === 'inside' && home && (
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Rooms">
                        {model.villas && stage.at === 'inside' && <Button size="sm" variant="secondary" onClick={() => setStage({ ...stage, level: stage.level ? 0 : 1, roomId: 'kitchen' })}>{stage.level ? 'Go downstairs' : 'Go upstairs'}</Button>}
                        {home.plan.rooms.map((r) => <Button key={r.id} size="sm" variant={r.id === stage.roomId ? 'default' : 'outline'} aria-pressed={r.id === stage.roomId} onClick={() => goToRoom(r.id)}>{r.name}</Button>)}
                    </div>
                )}
                <div className="mt-auto space-y-2">
                    {stage.at === 'floor' && home && <Button className="h-12 w-full" onClick={() => goToRoom(home.plan.rooms[0].id)}><DoorOpen className="mr-2 h-5 w-5" />Step inside</Button>}
                    {preview ? (
                        <div className="rounded-lg bg-secondary p-3 text-sm"><p className="font-semibold">The buyer’s message</p><p className="mt-1">{message}</p></div>
                    ) : (
                        <Button asChild variant={stage.at === 'floor' && home ? 'outline' : 'default'} className="h-12 w-full">
                            <a href={waLink(REALEVR_WHATSAPP[0], message)} target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" className="mr-2" />{home ? `Ask about this ${noun}` : 'Ask about this project'}</a>
                        </Button>
                    )}
                    <p className="text-sm text-muted-foreground">The model, layouts, furniture and surroundings are examples, not the developer’s plans. Ask for the approved drawings before you pay.</p>
                </div>
            </div>
        </section>
    )
}

import test from 'node:test'
import assert from 'node:assert/strict'
import { OFF_PLAN_PROJECTS, filterOffPlan, findOffPlanProject, isOffPlanCity, offPlanAreas, offPlanBeds, offPlanPath, offPlanPrice } from '../off-plan'
import { buildingModel, homePlan, homesOn, toPlate, viewpoint, walkRoute } from '../off-plan/layout'

import type { OffPlanProject } from '../off-plan'
import { OFF_PLAN_MEDIA, mediaProblems, type OffPlanMedia } from '../off-plan/media'

const EPS = 1e-6
const villa = (beds: number, size?: number) => buildingModel({ slug: 'v', name: 'V', city: 'kampala', area: 'Kigo', kind: 'villa', beds: [beds], sizes: size ? { [beds]: size } : undefined, sources: [] } satisfies OffPlanProject)
const villas = [villa(3, 220), villa(4, 180), villa(4, 230), villa(5, 306), villa(5)]

test('every project has a unique address and at least one https source', () => {
    const paths = OFF_PLAN_PROJECTS.map(offPlanPath)
    assert.equal(new Set(paths).size, paths.length)
    for (const p of OFF_PLAN_PROJECTS) {
        assert.match(p.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/)
        assert.ok(p.sources.length > 0 && p.sources.every((s) => s.url.startsWith('https://')), p.slug)
    }
})

test('city, area, bedroom, kind and handover filters narrow the list', () => {
    assert.ok(filterOffPlan({ city: 'kampala' }).every((p) => p.city === 'kampala'))
    assert.ok(filterOffPlan({ city: 'nairobi', area: 'Kilimani' }).every((p) => p.area === 'Kilimani'))
    assert.ok(filterOffPlan({ beds: 0 }).every((p) => p.beds.includes(0)))
    assert.ok(filterOffPlan({ kind: 'villa' }).every((p) => p.kind === 'villa'))
    assert.ok(filterOffPlan({ year: 2027 }).every((p) => p.completion?.year === 2027))
    assert.ok(filterOffPlan({ year: 2029 }).every((p) => (p.completion?.year ?? 0) >= 2029))
})

test('price order compares currencies and puts unpriced projects last', () => {
    const list = filterOffPlan({ city: 'kampala', sort: 'price' })
    assert.equal(list[0].slug, 'diamond-court')
    assert.equal(list[list.length - 1].priceFrom, undefined)
})

test('area counts add up to the number of projects', () => {
    assert.equal(offPlanAreas().reduce((n, a) => n + a.count, 0), OFF_PLAN_PROJECTS.length)
})

test('prices and home sizes read naturally', () => {
    assert.equal(offPlanPrice({ priceFrom: { amount: 8_150_000, currency: 'KES' } }), 'From KSh 8.15M')
    assert.equal(offPlanPrice({ priceFrom: { amount: 1_200_000_000, currency: 'UGX' } }), 'From USh 1.2B')
    assert.equal(offPlanPrice({ priceFrom: { amount: 53_800, currency: 'USD' } }), 'From US$53,800')
    assert.equal(offPlanPrice({}), 'Price on request')
    assert.equal(offPlanBeds({ beds: [0, 1, 2], kind: 'apartment' }), 'Studio to 2 bedrooms')
    assert.equal(offPlanBeds({ beds: [3], kind: 'apartment' }), '3 bedrooms')
    assert.equal(offPlanBeds({ beds: [], kind: 'office' }), 'Offices')
    assert.equal(offPlanBeds({ beds: [], kind: 'apartment' }), 'Home sizes not published')
})

test('unknown cities and projects are rejected', () => {
    assert.equal(isOffPlanCity('toString'), false)
    assert.equal(findOffPlanProject('nairobi', 'cadenza-residence'), undefined)
})

test('rooms stay inside their home and never overlap', () => {
    for (const beds of [0, 1, 2, 3, 4, 5]) {
        const plan = homePlan(beds)
        assert.equal(plan.rooms.filter((r) => r.kind === 'bedroom').length, beds)
        plan.rooms.forEach((a, i) => {
            assert.ok(a.x >= -EPS && a.z >= -EPS && a.x + a.w <= plan.w + EPS && a.z + a.d <= plan.d + EPS, `${beds} ${a.id}`)
            for (const b of plan.rooms.slice(i + 1)) {
                const apart = a.x + a.w <= b.x + EPS || b.x + b.w <= a.x + EPS || a.z + a.d <= b.z + EPS || b.z + b.d <= a.z + EPS
                assert.ok(apart, `${beds}: ${a.id} overlaps ${b.id}`)
            }
        })
    }
})

test('walking between any two rooms never crosses a wall', () => {
    const crosses = (p: { x: number; z: number }, q: { x: number; z: number }, w: { x1: number; z1: number; x2: number; z2: number }) => {
        const side = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax)
        return side(p.x, p.z, q.x, q.z, w.x1, w.z1) * side(p.x, p.z, q.x, q.z, w.x2, w.z2) < -EPS && side(w.x1, w.z1, w.x2, w.z2, p.x, p.z) * side(w.x1, w.z1, w.x2, w.z2, q.x, q.z) < -EPS
    }
    const plans = [0, 1, 2, 3, 4, 5].flatMap((b) => [homePlan(b), homePlan(b, 'apartment', 1), homePlan(b, 'apartment', 999)]).concat(homePlan(0, 'office'), villas.flatMap((v) => [homesOn(v, 0)[0].plan, homesOn(v, 1)[0].plan]))
    for (const plan of plans) for (const a of plan.rooms) for (const b of plan.rooms) {
        const route = [viewpoint(a), ...walkRoute(plan, a.id, b.id)]
        for (let i = 1; i < route.length; i++) for (const w of plan.walls) assert.ok(!crosses(route[i - 1], route[i], w), `${plan.beds}: ${a.id} to ${b.id}`)
    }
})

test('every project gets a building whose homes fit the floor and match what is on sale', () => {
    for (const p of OFF_PLAN_PROJECTS) {
        const m = buildingModel(p)
        assert.equal(m.floorsPublished, p.kind === 'villa' || p.floors !== undefined)
        if (p.floors) assert.equal(m.floors, p.floors)
        assert.ok(m.homes.length > 0)
        for (const h of m.homes) {
            if (p.beds.length) assert.ok(p.beds.includes(h.beds), p.slug)
            for (const [x, z] of [[0, 0], [h.plan.w, h.plan.d]]) {
                const at = toPlate(h, x, z)
                assert.ok(at.x >= -EPS && at.x <= m.width + EPS && at.z >= -EPS && at.z <= m.depth + EPS, `${p.slug} ${h.id}`)
            }
        }
    }
})

test('developer images are published only with recorded permission and working doors', () => {
    for (const [slug, media] of Object.entries(OFF_PLAN_MEDIA)) {
        assert.ok(OFF_PLAN_PROJECTS.some((p) => p.slug === slug), slug)
        assert.deepEqual(mediaProblems(slug, media), [], slug)
    }
    const good: OffPlanMedia = { permission: { grantedBy: 'Example Ltd', date: '2026-12-23' }, stops: [
        { id: 'a', name: 'A', src: '/off-plan-media/x/a.jpg', doors: [{ to: 'b', x: 50, y: 50 }] }, { id: 'b', name: 'B', src: '/off-plan-media/x/b.jpg', doors: [] },
    ] }
    assert.deepEqual(mediaProblems('x', good), [])
    assert.equal(mediaProblems('x', { ...good, permission: { grantedBy: '', date: '' } }).length, 1)
    assert.equal(mediaProblems('x', { ...good, stops: [{ ...good.stops[0], src: 'https://elsewhere.example/a.jpg' }] }).length, 2)
})

test('a home is as large as its published size, within sensible limits', () => {
    const area = (beds: number, size: number) => { const h = homePlan(beds, 'apartment', size); return h.w * h.d }
    assert.ok(Math.abs(area(1, 63) - 63) < 0.01)
    assert.ok(Math.abs(area(2, 107) - 107) < 0.01)
    assert.ok(area(0, 10) > 40, 'never squeezed until furniture overlaps')
})

test('a villa has two floors whose bedrooms and area add up to what is published', () => {
    for (const [beds, size] of [[3, 220], [4, 180], [4, 230], [5, 306]]) {
        const m = villa(beds, size)
        const floors = [homesOn(m, 0)[0].plan, homesOn(m, 1)[0].plan]
        assert.equal(floors.flatMap((p) => p.rooms).filter((r) => r.kind === 'bedroom').length, beds)
        assert.ok(Math.abs(floors.reduce((n, p) => n + p.w * p.d, 0) - size) < 0.1)
    }
})

test('Diamond Court is drawn with the eight home types its developer sells, four of each', () => {
    const p = findOffPlanProject('kampala', 'diamond-court')
    assert.ok(p?.homeTypes)
    const m = buildingModel(p)
    assert.equal(m.homes.length * m.floors, p.units)
    assert.deepEqual(m.homes.map((h) => h.type.name).sort(), p.homeTypes.map((t) => t.name).sort())
})

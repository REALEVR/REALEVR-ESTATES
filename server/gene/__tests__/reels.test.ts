import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canReel, planCuts } from '../../reels'
import { panFilters, parseVistaRooms, pickScenes, roomLabel, listTourScenes } from '../../tour-shots'
import { keepOriginal, originalsFor } from '../../agent-content'

const home = { id: 1, title: 'Two bed', price: 2000000, currency: 'UGX', category: 'rental_units', location: 'Plot 4, Kyanja', isAvailable: true }

test('only homes someone can take now get reels', () => {
    assert.equal(canReel(home), true)
    assert.equal(canReel(undefined), false)
    assert.equal(canReel({ ...home, isAvailable: false }), false)
    assert.equal(canReel({ ...home, category: 'auctions' }), false)
    assert.equal(canReel({ ...home, category: 'bank_sales' }), false)
    assert.equal(canReel({ ...home, availableFrom: '2999-01-01' }), false)
    assert.equal(canReel({ ...home, availableFrom: '2020-01-01' }), true)
})

test('each home gets three different cuts, or none when too few rooms were filmed', () => {
    assert.deepEqual(planCuts(home, 2), [])
    const cuts = planCuts(home, 9)
    assert.deepEqual(cuts.map((c) => c.cut), ['tour', 'price', 'teaser'])
    assert.equal(cuts[0].rooms, 6)
    assert.equal(cuts[1].hook, 'What UGX 2,000,000 a month gets you in Kyanja')
    assert.match(planCuts({ ...home, category: 'furnished_houses' }, 4)[1].hook, /a night gets you/)
    assert.doesNotMatch(planCuts({ ...home, category: 'for_sale' }, 4)[1].hook, /month|night/)
    // No price: nothing is claimed about it.
    assert.deepEqual(planCuts({ ...home, price: 0 }, 4).map((c) => c.cut), ['tour', 'teaser'])
    for (const c of planCuts(home, 3)) assert.ok(c.rooms <= 3)
})

test('room names are cleaned and camera file names are not shown', () => {
    assert.equal(roomLabel('LOUNGE AREA'), 'Lounge area')
    assert.equal(roomLabel('KITCHENB'), 'Kitchen')
    assert.equal(roomLabel('Bedroom 2'), 'Bedroom 2')
    assert.equal(roomLabel('20260211_140052'), '')
    assert.equal(roomLabel('IMG 12'), '')
})

test('the best rooms come first, corridors are left out and no kind takes over', () => {
    const locale = ['LAUNDRY', 'CORRIDOR', 'BEDROOM 1', 'BEDROOM 2', 'BEDROOM 3', 'KITCHEN', 'LOUNGE', '20260211_140052'].map((n, i) => `panorama_AB${i}_0C.label = ${n}`).join('\r\n')
    const picked = pickScenes(parseVistaRooms(locale + '\nButton_1.label = Lounge', 'https://x/'), 9)
    assert.deepEqual(picked.map((s) => s.name), ['Lounge', 'Kitchen', 'Bedroom 1', 'Bedroom 2'])
    assert.equal(picked[0].url, 'https://x/media/panorama_AB6_0C_0/')
})

test('tours are only read from our own bucket and the listing’s own folder', async () => {
    for (const tourUrl of ['http://169.254.169.254/tours/property_1/index.htm', 'https://evil.example/tours/property_1/index.htm', '', null]) {
        assert.deepEqual(await listTourScenes({ id: 1, tourUrl }), [])
    }
})

test('the camera move never looks past the edge of the picture', () => {
    const { width, height, perspective } = panFilters()
    const value = (axis: string, i: number, on: number) => {
        const expr = perspective.match(new RegExp(`${axis}${i}='([^']+)'`))![1]
        return Function('on', 'PI', 'sin', 'cos', `return ${expr}`)(on, Math.PI, Math.sin, Math.cos) as number
    }
    for (const on of [0, 20, 37, 55, 74]) {
        for (let i = 0; i < 4; i++) {
            const [x, y] = [value('x', i, on), value('y', i, on)]
            assert.ok(x >= 0 && x <= width && y >= 0 && y <= height, `frame ${on} corner ${i}: ${x},${y}`)
        }
    }
})

test('files that are not photos or videos are not kept', async () => {
    const before = originalsFor().length
    await keepOriginal(1, { buffer: Buffer.from('<script>'), contentType: 'text/html' })
    await keepOriginal(0, { buffer: Buffer.from('x'), contentType: 'image/jpeg' })
    assert.equal(originalsFor().length, before)
})

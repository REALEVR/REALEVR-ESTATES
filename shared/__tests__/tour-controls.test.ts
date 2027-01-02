import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../../server/templates/tour-viewer/tour-controls.js', import.meta.url), 'utf8')
const page: any = { window: {} }
vm.runInNewContext(source, page)
const { doorAhead, shapeAxis } = page.window.RealEVRTourControls

test('picks the door nearest the line of sight', () => {
  const links = [{ to: 'kitchen', yaw: 30 }, { to: 'hall', yaw: 5 }]
  assert.equal(doorAhead(links, 0).link.to, 'hall')
})

test('sees a door across the 180 degree seam', () => {
  assert.equal(doorAhead([{ to: 'bath', yaw: -178 }], (178 * Math.PI) / 180).link.to, 'bath')
})

test('ignores doors behind the visitor', () => {
  assert.equal(doorAhead([{ to: 'hall', yaw: 170 }], 0), null)
})

test('a resting thumb does not move the view, and full tilt is full speed both ways', () => {
  assert.equal(shapeAxis(0.1), 0)
  assert.equal(shapeAxis(1), 1)
  assert.equal(shapeAxis(-1), -1)
})

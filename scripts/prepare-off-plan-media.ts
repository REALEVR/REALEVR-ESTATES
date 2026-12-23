/**
 * Improves a developer's images for the off-plan walkthrough: light, colour, sharpness and size only, never what they show.
 * Run: npm run off-plan:media -- <project-slug> <folder of images>
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { OFF_PLAN_PROJECTS } from '../shared/off-plan'
import { enhancePhoto } from '../server/media-enhance'

const IMAGE = /\.(jpe?g|png|webp|tiff?)$/i

async function main() {
    const [slug, folder] = process.argv.slice(2)
    if (!folder || !OFF_PLAN_PROJECTS.some((p) => p.slug === slug)) throw new Error('Usage: npm run off-plan:media -- <project-slug> <folder of images>')
    const out = path.resolve('client/public/off-plan-media', slug)
    const files = (await fs.readdir(folder)).filter((f) => IMAGE.test(f))
    if (!files.length) throw new Error(`No images found in ${folder}`)
    await fs.mkdir(out, { recursive: true })
    for (const file of files) {
        const name = `${path.parse(file).name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.jpg`
        const { buffer, width, height } = await enhancePhoto(await fs.readFile(path.join(folder, file)))
        await fs.writeFile(path.join(out, name), buffer)
        console.log(`/off-plan-media/${slug}/${name}  ${width}x${height}`)
    }
}

main().catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
})

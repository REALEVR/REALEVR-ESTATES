/**
 * Automatic photo enhancement for listing photos.
 *
 * Every uploaded photo (except animated GIFs) is straightened from its camera orientation, gently levelled so dark
 * phone shots are not murky, given a little more colour and crispness, capped at 2560 px on the long edge and saved as
 * a high-quality JPEG. The changes are deliberately mild: the photo must still show the home as it really is.
 * The untouched original is kept next to it (see upload.ts) so nothing is lost.
 */
import sharp from 'sharp'

const MAX_EDGE = 2560

export interface EnhancedPhoto {
    buffer: Buffer
    contentType: 'image/jpeg'
    width: number
    height: number
}

export async function enhancePhoto(input: Buffer): Promise<EnhancedPhoto> {
    const image = sharp(input, { failOn: 'error', limitInputPixels: 120_000_000 })
        .rotate() // follow the camera's orientation tag, then drop it
        .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
        // Stretch the tones between the 1st and 99th percentile: lifts flat, grey phone shots without blowing out windows.
        .normalise({ lower: 1, upper: 99 })
        .modulate({ brightness: 1.02, saturation: 1.08 })
        .sharpen({ sigma: 0.8, m1: 0.5, m2: 2 })
        .jpeg({ quality: 86, mozjpeg: true, chromaSubsampling: '4:4:4' })

    const { data, info } = await image.toBuffer({ resolveWithObject: true })
    return { buffer: data, contentType: 'image/jpeg', width: info.width, height: info.height }
}

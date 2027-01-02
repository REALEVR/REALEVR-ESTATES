/**
 * The 2027 mark: the year in solid gold, built from stacked layers so it has
 * real depth, leaning toward the mouse with the rest of the hero (it reads the
 * hero's --px/--py) and swaying slowly on its own. Under "Animations: off" or
 * a reduced-motion setting it stands still, still in 3D. Styles in index.css
 * under `.emblem-2027`.
 */
const DEPTH = 10

export default function Emblem2027({ className = '', size = 'lg' }: { className?: string; size?: 'sm' | 'lg' }) {
    return (
        <div className={`emblem-2027 emblem-2027--${size} ${className}`} role="img" aria-label="2027">
            <div className="emblem-2027__body" aria-hidden="true">
                {Array.from({ length: DEPTH }, (_, i) => (
                    <span key={i} className="emblem-2027__layer" style={{ ['--i' as string]: String(DEPTH - i) }}>
                        2027
                    </span>
                ))}
                <span className="emblem-2027__face">2027</span>
            </div>
        </div>
    )
}

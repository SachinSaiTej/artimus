/** Modal list of the walkthroughs. Picking one creates its starting design. */
import { GraduationCap } from 'lucide-react'
import { WALKTHROUGHS, type Walkthrough } from '../walkthroughs/walkthroughs'
import { GalleryDialog, galleryCardStyle } from './GalleryDialog'

export function WalkthroughGallery({ onPick, onClose }: { onPick: (walkthrough: Walkthrough) => void; onClose: () => void }) {
  return (
    <GalleryDialog title="Walkthroughs" icon={<GraduationCap size={18} color="var(--color-accent)" />} intro="Learn by doing, a few minutes each. Steps tick themselves off as you go." onClose={onClose}>
      {WALKTHROUGHS.map((w, i) => (
        <button key={w.id} type="button" data-testid={`walkthrough-${w.id}`} onClick={() => onPick(w)} style={galleryCardStyle}>
          <span style={{ fontSize: 14, fontWeight: 700 }}>{i + 1}. {w.title}</span>
          <span style={{ fontSize: 12, color: 'var(--color-muted)', lineHeight: 1.45 }}>{w.summary}</span>
          <span style={{ fontSize: 11, color: 'var(--color-subtle)' }}>{w.steps.length} steps</span>
        </button>
      ))}
    </GalleryDialog>
  )
}

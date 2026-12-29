/** Modal gallery of challenges. Picking one creates a project with only a Client in it. */
import { Target } from 'lucide-react'
import type { ChallengeInfo } from '../challenges/challenges'
import { GalleryDialog, galleryCardStyle } from './GalleryDialog'

export function ChallengeGallery({
  challenges,
  onPick,
  onClose,
}: {
  challenges: readonly ChallengeInfo[]
  onPick: (challenge: ChallengeInfo) => void
  onClose: () => void
}) {
  return (
    <GalleryDialog
      title="Challenges"
      icon={<Target size={18} color="var(--color-accent)" />}
      intro="Design a system that meets the targets. You start with only a Client; check your design as often as you like."
      onClose={onClose}
    >
      {challenges.map((c) => (
        <button key={c.id} type="button" data-testid={`challenge-${c.id}`} onClick={() => onPick(c)} style={galleryCardStyle}>
          <span style={{ fontSize: 14, fontWeight: 700 }}>{c.title}</span>
          <span style={{ fontSize: 12, color: 'var(--color-muted)', lineHeight: 1.45 }}>{c.brief}</span>
          <span style={{ fontSize: 11, color: 'var(--color-subtle)', lineHeight: 1.5 }}>
            {c.requestsPerSecond.toLocaleString('en-US')} requests/s · p99 under {c.targets.p99Ms} ms · {Number((c.targets.availability * 100).toFixed(4))}% available · under $
            {c.targets.monthlyUsd.toLocaleString('en-US')} a month
          </span>
        </button>
      ))}
    </GalleryDialog>
  )
}

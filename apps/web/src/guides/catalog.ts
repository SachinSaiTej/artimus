/** Every feature on the Features page, in the order they are shown. */
import { CODE_GUIDES, PROJECT_GUIDES, SHARE_GUIDES } from './code-guides'
import { DESIGN_GUIDES } from './design-guides'
import { FIRST_STEPS } from './first-steps'
import { SIMULATE_GUIDES } from './simulate-guides'
import type { Explained, FeatureGroup, Guide } from './types'

export const FEATURES: FeatureGroup[] = [
  { title: 'Start here', features: FIRST_STEPS },
  { title: 'Design', features: DESIGN_GUIDES },
  { title: 'Simulate', features: SIMULATE_GUIDES },
  { title: 'Understand code', features: CODE_GUIDES },
  { title: 'Whole project', features: PROJECT_GUIDES },
  { title: 'Share', features: SHARE_GUIDES },
  {
    title: 'Try these on your own projects',
    features: [
      { id: 'own-code', title: 'Read your own repository', summary: 'Python and Java code, docker-compose, Kubernetes, and Terraform become a diagram.', how: 'In a terminal, inside the Artimus folder, run: npm run ingest -- ../my-repo -o my-repo.aal.json. Then click “Import JSON” in a project and choose the file it made. Your code is only read, never run or uploaded.' },
      { id: 'templates', title: 'Templates', summary: 'Start from a known design, such as a video streaming service or a URL shortener.', how: 'Select a project, then click “Templates”.' },
      { id: 'challenges', title: 'Challenges', summary: 'Practise for interviews: meet goals for speed, availability, and cost.', how: 'Select a project, then click “Challenges”. You see at once which goals you meet.' },
      { id: 'backup', title: 'Back up and restore', summary: 'Your designs live in this browser only. Keep a copy.', how: 'On the projects page, click “Back up” to download everything as one file. “Restore” adds it again, here or in another browser.' },
      { id: 'commands', title: 'Do anything from the keyboard', summary: 'Find a design, a component, or an action by typing.', how: 'Press ⌘K, or Ctrl+K, anywhere.' },
    ],
  },
]

export const isGuide = (feature: Guide | Explained): feature is Guide => 'steps' in feature
export const GUIDES: Guide[] = FEATURES.flatMap((g) => g.features.filter(isGuide))
export const guideById = (id: string): Guide | undefined => GUIDES.find((g) => g.id === id)

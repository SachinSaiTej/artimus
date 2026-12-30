/** Every feature on the Features page, in the order they are shown. */
import { FIRST_STEPS } from './first-steps'
import { API_PATHS, LOAD, PROJECT_VIEW } from './shop-guides'
import type { Explained, FeatureGroup, Guide } from './types'

export const FEATURES: FeatureGroup[] = [
  { title: 'Start here', features: FIRST_STEPS },
  { title: 'Simulate', features: [LOAD] },
  { title: 'Understand code', features: [API_PATHS] },
  { title: 'Whole project', features: [PROJECT_VIEW] },
]

export const isGuide = (feature: Guide | Explained): feature is Guide => 'steps' in feature
export const GUIDES: Guide[] = FEATURES.flatMap((g) => g.features.filter(isGuide))
export const guideById = (id: string): Guide | undefined => GUIDES.find((g) => g.id === id)

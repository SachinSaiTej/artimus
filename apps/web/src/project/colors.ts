/** One colour per service. What a service sends — its topics, messages, and calls — has the same colour. */
import { outsideNode, serviceNode, topicNode, type ProjectGraph } from './project-graph'

/** Neighbours in the list are far apart in hue. Red is left out: it means trouble elsewhere in the app. */
export const PALETTE = ['#5b9dff', '#f2b134', '#3ecf8e', '#f472b6', '#2cc5d6', '#fb8b4b', '#a78bfa', '#b4d455']
export const NEUTRAL = '#8b93a1'

/** Colour by box id. Hiding a service does not change the colours of the others. */
export function boxColors(graph: ProjectGraph): ReadonlyMap<string, string> {
  const colors = new Map(graph.services.map((s, i) => [serviceNode(s.id), PALETTE[i % PALETTE.length]!]))
  for (const topic of graph.topics) {
    const publishers = new Set(topic.publishers.map((p) => p.service))
    // Shared by several publishers, or published by nobody here: it belongs to no single service.
    colors.set(topicNode(topic.name), publishers.size === 1 ? colors.get(serviceNode([...publishers][0]!))! : NEUTRAL)
  }
  for (const system of graph.outside) colors.set(outsideNode(system.key), NEUTRAL)
  return colors
}

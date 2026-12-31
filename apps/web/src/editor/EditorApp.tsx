/**
 * Editor shell + state owner for one architecture. Holds the canonical AAL
 * document in a ref (source of truth), mirrors it into the React Flow view, runs
 * live validation, and persists through the ArtimusRepository seam.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  addEdge,
  applyNodeChanges,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
} from '@xyflow/react'
import {
  applyCommand,
  checkAalDocument,
  componentChangeSets,
  createComponent,
  productsFor,
  technologies,
  type ComponentTechnology,
  getComponentTypeDef,
  diffDocuments,
  placesOf,
  readFlows,
  type AalCommand,
  type AalConnection,
  type AalDocument,
  type AalFlow,
  type AalRequestType,
  type AalScenario,
  type AalWorkload,
  type TrafficPattern,
  type ValidationIssue,
} from '@artimus/aal-spec'
import { newId } from '../persistence/ids'
import { exportArchitectureJson, exportFileName } from '../persistence/io'
import { downloadDataUrl, downloadTextFile } from './download'
import { renderDiagramImage } from './image-export'
import type { ExportFormat } from './ExportMenu'
import { RejectionBanner } from './RejectionBanner'
import {
  ChangedElsewhereError,
  type Architecture,
  type ArchitectureVersion,
  type ArtimusRepository,
  type SimulationRun,
} from '../persistence/repository'
import { Canvas, type CanvasHandle } from './Canvas'
import { Palette } from './Palette'
import { PALETTE_GROUPS } from './presentation'
import { CalculatorDialog } from './CalculatorDialog'
import { DEFAULT_ESTIMATE } from './estimate'
import { decisionSummary } from './decision'
import { CommandPalette } from '../commands/CommandPalette'
import { openCommands, type Command } from '../commands/commands'
import { EditorTopBar, type SaveState } from './TopBar'
import {
  Inspector,
  type ComponentPatch,
  type ConnectionPatch,
  type InspectorSelection,
  type PlaceActions,
} from './Inspector'
import {
  applyNodePositions,
  componentToNode,
  documentToGraph,
  edgeVisualForType,
  placeToNode,
  type ComponentNode,
} from './aal-mapping'
import { otherClouds, withRecovery, withTechnology } from './technology'
import { RecoveryCard } from './RecoveryCard'
import { contentsOf, layoutBoxes, newPlace, PLACE_ITEMS, PLACE_SIZE, placeCommands, placeKindOf, standsIn, withPlaceBadges } from './places'
import {
  canRedo as histCanRedo,
  canUndo as histCanUndo,
  emptyHistory,
  record as histRecord,
  redo as histRedo,
  undo as histUndo,
  type History,
} from './history'
import {
  applyFaults,
  recoveryOf,
  computeAvailability,
  estimateCost,
  explainComponent,
  isPlaceFault,
  lostPlaces,
  simulateWorkload,
  type Fault,
  type Fix,
  type SimulationResult,
  type StochasticResult,
} from '@artimus/simulation-engine'
import { SimulatePanel, type SimEngine, type StochasticPanelState } from './SimulatePanel'
import { runStochastic, type StochasticRun } from './stochastic-runner'
import { VersionsPanel } from './VersionsPanel'
import { ApisPanel, inView, type FlowView } from './ApisPanel'
import { ChallengePanel } from '../challenges/ChallengePanel'
import { challengeOf } from '../challenges/challenges'
import { sampleSolution } from '../challenges/solution'
import { flowPath, highlightEdges, highlightNodes } from './flow-path'
import { buildProjectGraph, type ProjectLinks } from '../project/project-graph'
import { impactOf, type ImpactTarget } from '../project/impact'
import { ImpactList } from '../project/ImpactList'
import { panelNote } from '../project/panel-styles'
import { DriftPanel } from './DriftPanel'
import { SidePanel } from './SidePanel'
import { TextPanel } from './TextPanel'
import { ConflictDialog, SaveProblem } from './SaveTrouble'
import type { EditorState } from '../guides/types'
import { withNeighbours } from './neighbours'
import { codeOf } from '../code/code-graph'
import { CodeView } from '../code/CodeView'
import type { CodeLocation } from '../code/location'
import { SourceLinksProvider } from '../code/SourceLinks'
import { DEFAULT_ARRIVAL_RATE_RPS, judgedUtilization, pickDefaultEntry } from './sim-view'
import { computeImpactedComponents } from './fault-view'
import { RequestTypes } from './RequestTypes'
import { connectionsOf, reachableConnections, typePath } from './request-types'
import { findFixes, type FixSearchRun } from './try-fixes'
import { computeLoadSweep, type LoadSweep } from './sweep'

type SelIds = { nodes: string[]; edges: string[] }
type EditorMode = 'edit' | 'simulate'
const STEADY: TrafficPattern = { shape: 'steady' }
/** Shorter, and a new copy starts after the peak is over. */
const CHANGING_TRAFFIC_SECONDS = 180

export function EditorApp({
  repo,
  architectureId,
  onBack,
  onOpenArchitecture,
  onOpenProject,
  code,
  onCode,
  shared,
  guide,
}: {
  repo: ArtimusRepository
  architectureId: string
  onBack: () => void
  onOpenArchitecture: (id: string) => void
  onOpenProject?: (projectId: string) => void
  /** The place inside the code that is shown on top of the diagram. */
  code?: CodeLocation
  onCode?: (to: CodeLocation | null) => void
  /** Set when showing someone's share link: nothing can be changed. */
  shared?: { onSaveCopy: () => void }
  /** Set in a live example: the traffic to start with, and who wants to know what the user does. */
  guide?: { rate?: number; onState: (state: EditorState) => void }
}) {
  const readOnly = shared !== undefined
  const guideRate = guide?.rate
  const onGuideState = guide?.onState
  const docRef = useRef<AalDocument | null>(null)
  const projectIdRef = useRef('')
  /** In an account: what the next save starts from. */
  const revisionRef = useRef<number | undefined>(undefined)
  /** Goes up with every edit, to notice the ones made while a save is on its way. */
  const editsRef = useRef(0)
  const savingRef = useRef<Promise<boolean> | null>(null)
  const [saveProblem, setSaveProblem] = useState<string | null>(null)
  const [conflict, setConflict] = useState<Architecture | null>(null)

  const [nodes, setNodes, onNodesChange] = useNodesState<ComponentNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  // Live mirror of nodes so synchronous callbacks can read current positions.
  const nodesRef = useRef<ComponentNode[]>([])
  useEffect(() => {
    nodesRef.current = nodes
  }, [nodes])

  // Undo/redo over position-folded document snapshots.
  const historyRef = useRef<History<AalDocument>>(emptyHistory())
  const recordedTickRef = useRef(false)
  const [historyVersion, setHistoryVersion] = useState(0)
  const [archName, setArchName] = useState('Loading…')
  const [systemName, setSystemName] = useState('')
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [selIds, setSelIds] = useState<SelIds>({ nodes: [], edges: [] })
  // Bumped on every mutation of docRef so validation + derived views recompute.
  const [docVersion, setDocVersion] = useState(0)
  const bumpDoc = useCallback(() => setDocVersion((v) => v + 1), [])
  // Issues from the last rejected command (shown as a dismissable banner).
  const [rejection, setRejection] = useState<ValidationIssue[] | null>(null)

  // Simulation (Simulate mode).
  const [mode, setMode] = useState<EditorMode>('edit')
  const [simEntry, setSimEntry] = useState<string | null>(null)
  const [simRate, setSimRate] = useState<number>(DEFAULT_ARRIVAL_RATE_RPS)
  const [simResult, setSimResult] = useState<SimulationResult | null>(null)
  const [simBaseline, setSimBaseline] = useState<SimulationResult | null>(null)
  const [simSweep, setSimSweep] = useState<LoadSweep | null>(null)
  const [simFaults, setSimFaults] = useState<Fault[]>([])
  const [simHealthy, setSimHealthy] = useState<SimulationResult | null>(null)
  const [simEngine, setSimEngine] = useState<SimEngine>('analytical')
  const [stochResult, setStochResult] = useState<StochasticResult | null>(null)
  const [stochRunning, setStochRunning] = useState(false)
  const [stochError, setStochError] = useState<string | null>(null)
  const [stochSeed, setStochSeed] = useState(42)
  const [stochDuration, setStochDuration] = useState(60)
  const [simTraffic, setSimTraffic] = useState<TrafficPattern>(STEADY)
  /** Request type whose path is shown. */
  const [typeId, setTypeId] = useState<string | null>(null)
  const [stochRunKey, setStochRunKey] = useState<string | null>(null)
  const stochRunRef = useRef<StochasticRun | null>(null)

  const [calculating, setCalculating] = useState(false)
  const [estimateInput, setEstimateInput] = useState(DEFAULT_ESTIMATE)
  const canvasRef = useRef<CanvasHandle>(null)

  // Snapshots (version history).
  const [showVersions, setShowVersions] = useState(false)
  const [versions, setVersions] = useState<ArchitectureVersion[]>([])
  const [versionsBusy, setVersionsBusy] = useState(false)
  const [compareVersionId, setCompareVersionId] = useState<string | null>(null)

  // APIs found in the code, and the one whose path is shown.
  const [flowView, setFlowView] = useState<FlowView | null>(null)
  const [flowId, setFlowId] = useState<string | null>(null)

  /** What depends on this is shown. */
  const [impactTarget, setImpactTarget] = useState<ImpactTarget | null>(null)
  const [comparingCode, setComparingCode] = useState(false)
  const [textOpen, setTextOpen] = useState(false)

  // The other services of this project, named around this one.
  const [siblings, setSiblings] = useState<{ architectures: Architecture[]; links: ProjectLinks } | null>(null)
  const [showNeighbours, setShowNeighbours] = useState(true)

  // Simulation run history.
  const [simRuns, setSimRuns] = useState<SimulationRun[]>([])

  // Load the requested architecture whenever the id changes.
  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    repo
      .getArchitecture(architectureId)
      .then((arch: Architecture | null) => {
        if (cancelled) return
        if (!arch) {
          setStatus('missing')
          return
        }
        docRef.current = arch.aal
        projectIdRef.current = arch.projectId
        revisionRef.current = arch.revision
        setSaveProblem(null)
        setConflict(null)
        setSimRate(challengeOf(arch.aal)?.requestsPerSecond ?? guideRate ?? DEFAULT_ARRIVAL_RATE_RPS)
        const graph = documentToGraph(arch.aal)
        setNodes(graph.nodes)
        setEdges(graph.edges)
        setArchName(arch.name)
        setSystemName(arch.aal.system.name)
        setSelIds({ nodes: [], edges: [] })
        setSaveState('idle')
        setStatus('ready')
        setSimEntry(null)
        setSimResult(null)
        setSimBaseline(null)
        setSimSweep(null)
        setSimFaults([])
        setSimTraffic(STEADY)
        setTypeId(null)
        setSimHealthy(null)
        setShowVersions(false)
        setCompareVersionId(null)
        setFlowView(null)
        setFlowId(null)
        setImpactTarget(null)
        setComparingCode(false)
        setTextOpen(false)
        setVersions([])
        setSiblings(null)
        Promise.all([repo.getProject(arch.projectId), repo.listArchitectures(arch.projectId)])
          .then(([project, architectures]) => {
            if (!cancelled && architectures.length >= 2) setSiblings({ architectures, links: project?.view?.links ?? {} })
          })
          .catch((e) => console.error('[editor] loading the other services failed', e))
        repo
          .listSimulationRuns(architectureId)
          .then((list) => {
            if (!cancelled) setSimRuns(list)
          })
          .catch((e) => console.error('[editor] list runs failed', e))
        historyRef.current = emptyHistory()
        setHistoryVersion((v) => v + 1)
        bumpDoc()
      })
      .catch((error: unknown) => {
        if (cancelled) return
        console.error('[editor] load failed', error)
        setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [repo, architectureId, setNodes, setEdges, bumpDoc])

  const markDirty = useCallback(() => {
    editsRef.current++
    setSaveState((s) => (s === 'saving' ? s : 'dirty'))
  }, [])

  /** Push the current (position-folded) document as the pre-edit snapshot. Coalesced
   * per synchronous event batch so one user action is one undo step. */
  const recordBefore = useCallback(() => {
    const doc = docRef.current
    if (!doc || recordedTickRef.current) return
    recordedTickRef.current = true
    queueMicrotask(() => {
      recordedTickRef.current = false
    })
    historyRef.current = histRecord(historyRef.current, applyNodePositions(doc, nodesRef.current))
    setHistoryVersion((v) => v + 1)
  }, [])

  /** Replace the whole live state with a document (used by undo/redo + load). */
  const applyDocument = useCallback(
    (doc: AalDocument) => {
      docRef.current = doc
      const graph = documentToGraph(doc)
      setNodes(graph.nodes)
      setEdges(graph.edges)
      setSystemName(doc.system.name)
      bumpDoc()
      markDirty()
    },
    [setNodes, setEdges, bumpDoc, markDirty],
  )

  /**
   * The single mutation path for edits (the command interface): validate via
   * `applyCommand`; on success record an undo step and commit; on rejection keep
   * the document unchanged and surface why. Returns the new document or null.
   * Callers sync the React Flow view only after a successful dispatch.
   */
  const dispatch = useCallback(
    (command: AalCommand): AalDocument | null => {
      const doc = docRef.current
      if (!doc || readOnly) return null
      const result = applyCommand(doc, command)
      if (!result.ok) {
        setRejection(result.issues)
        return null
      }
      setRejection(null)
      // No-op edits (e.g. an inspector field re-committed unchanged on blur)
      // must not create undo steps or mark the document dirty.
      if (JSON.stringify(result.doc) === JSON.stringify(doc)) return doc
      recordBefore()
      docRef.current = result.doc
      bumpDoc()
      markDirty()
      return result.doc
    },
    [readOnly, recordBefore, bumpDoc, markDirty],
  )

  /** ELK layered layout as ONE undo step (a batch of moveComponent). ELK loads on first use. */
  const handleAutoLayout = useCallback(async (): Promise<boolean> => {
    const doc = docRef.current
    if (!doc) return false
    const current = applyNodePositions(doc, nodesRef.current)
    const sizes = Object.fromEntries(
      nodesRef.current.map((n) => [n.id, { width: n.measured?.width ?? 200, height: n.measured?.height ?? 56 }]),
    )
    const { computeLayoutWithBoxes } = await import('@artimus/layout')
    const { positions, boxes } = await computeLayoutWithBoxes(current, layoutBoxes(current, nodesRef.current), { sizes })
    const commands: AalCommand[] = current.components
      .filter((c) => positions[c.id] && (positions[c.id]!.x !== c.position.x || positions[c.id]!.y !== c.position.y))
      .map((c) => ({ op: 'moveComponent', id: c.id, position: positions[c.id]! }))
    for (const { id, position, size } of current.groups) {
      const box = boxes[id]
      if (box && JSON.stringify([position, size]) !== JSON.stringify([box.position, box.size])) commands.push({ op: 'updateGroup', id, patch: box })
    }
    if (commands.length === 0) return false
    // Positions live on the nodes between saves; sync them so the batch (and its
    // undo snapshot) starts from what is on screen.
    docRef.current = current
    if (!dispatch({ op: 'batch', commands })) return false
    setNodes((ns: ComponentNode[]) => ns.map((n) => (positions[n.id] ? { ...n, position: positions[n.id]! } : boxes[n.id] ? { ...n, position: boxes[n.id]!.position, ...boxes[n.id]!.size } : n)))
    return true
  }, [dispatch, setNodes])

  const doUndo = useCallback(() => {
    const doc = docRef.current
    if (!doc) return
    const current = applyNodePositions(doc, nodesRef.current)
    const result = histUndo(historyRef.current, current)
    if (!result) return
    historyRef.current = result.history
    setHistoryVersion((v) => v + 1)
    applyDocument(result.restored)
  }, [applyDocument])

  const doRedo = useCallback(() => {
    const doc = docRef.current
    if (!doc) return
    const current = applyNodePositions(doc, nodesRef.current)
    const result = histRedo(historyRef.current, current)
    if (!result) return
    historyRef.current = result.history
    setHistoryVersion((v) => v + 1)
    applyDocument(result.restored)
  }, [applyDocument])

  const handleDuplicateNodes = useCallback(
    (selected: string[]) => {
      const ids = selected.filter((id) => docRef.current?.components.some((c) => c.id === id))
      if (ids.length === 0) return
      const items = ids.map((sourceId) => ({ sourceId, newId: newId('comp') }))
      const next = dispatch({ op: 'duplicateComponents', items })
      if (!next) return
      const newIds = new Set(items.map((i) => i.newId))
      const copies = next.components.filter((c) => newIds.has(c.id))
      setNodes((ns: ComponentNode[]) =>
        ns.concat(documentToGraph({ ...next, components: copies, connections: [], groups: [] }).nodes),
      )
    },
    [dispatch, setNodes],
  )

  // Keyboard: Cmd/Ctrl+Z undo, Shift+Cmd/Ctrl+Z (or Ctrl+Y) redo — but not while
  // typing in an input, where the browser's own text undo should win.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return
      }
      const mod = e.metaKey || e.ctrlKey
      if (!mod) return
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault()
        doUndo()
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault()
        doRedo()
      } else if (key === 'd') {
        if (selIds.nodes.length === 0) return
        e.preventDefault()
        handleDuplicateNodes(selIds.nodes)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [doUndo, doRedo, handleDuplicateNodes, selIds.nodes])

  // --- Live validation ---
  const issues = useMemo<ValidationIssue[]>(() => {
    const doc = docRef.current
    return doc ? checkAalDocument(doc) : []
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docVersion])

  // Reflect error state onto nodes (red ring) without touching positions.
  useEffect(() => {
    const invalid = new Set<string>()
    for (const issue of issues) {
      if (issue.severity === 'error') for (const id of issue.entityIds) invalid.add(id)
    }
    setNodes((ns: ComponentNode[]) =>
      ns.map((n) => {
        const inv = invalid.has(n.id)
        return n.data.invalid === inv ? n : { ...n, data: { ...n.data, invalid: inv } }
      }),
    )
  }, [issues, setNodes])

  // --- Explanation for the selected component (same document + faults as the run) ---
  const selectedNodeId = selIds.nodes[0] ?? null
  const evidence = useMemo(() => {
    const doc = docRef.current
    if (!doc || !simResult || !selectedNodeId || simEngine !== 'analytical') return null
    return explainComponent(doc, simResult, selectedNodeId, { faults: simFaults })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simResult, selectedNodeId, simFaults, docVersion, simEngine])

  // --- Availability / SPOF (static, from the current entry) ---
  const availability = useMemo(() => {
    const doc = docRef.current
    if (!doc || mode !== 'simulate') return null
    const entry = simEntry ?? pickDefaultEntry(doc)
    return entry ? computeAvailability(doc, entry) : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, simEntry, docVersion])

  const cost = useMemo(() => {
    const doc = docRef.current
    if (!doc || mode !== 'simulate') return null
    const entry = simEntry ?? pickDefaultEntry(doc)
    return entry ? estimateCost(doc, { entryComponentId: entry, arrivalRatePerSec: simRate }) : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, simEntry, simRate, docVersion])

  useEffect(() => {
    const spof = new Set(availability?.spofIds ?? [])
    setNodes((ns: ComponentNode[]) =>
      ns.map((n) => {
        const flag = spof.has(n.id) || undefined
        return n.data.spof === flag ? n : { ...n, data: { ...n.data, spof: flag } }
      }),
    )
  }, [availability, setNodes])

  // --- Snapshot comparison (snapshot → current, layout ignored) ---
  const compare = useMemo(() => {
    const version = versions.find((v) => v.id === compareVersionId)
    const doc = docRef.current
    if (!version || !doc) return null
    return { versionId: version.id, label: version.label, diff: diffDocuments(version.aal, doc) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compareVersionId, versions, docVersion])

  useEffect(() => {
    const sets = compare ? componentChangeSets(compare.diff) : null
    setNodes((ns: ComponentNode[]) =>
      ns.map((n) => {
        const diff = sets?.added.has(n.id) ? 'added' : sets?.changed.has(n.id) ? 'changed' : undefined
        return n.data.diff === diff ? n : { ...n, data: { ...n.data, diff } }
      }),
    )
  }, [compare, setNodes])

  // --- API paths (view only: derived from the document, never written back) ---
  const flows = useMemo(() => {
    const doc = docRef.current
    return doc ? readFlows(doc) : []
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docVersion])
  const path = useMemo(() => {
    const doc = docRef.current
    const type = mode === 'simulate' ? doc?.requestTypes?.find((t) => t.id === typeId) : undefined
    if (doc && type) return typePath(doc, type)
    const flow = flows.find((f) => f.id === flowId)
    return doc && flow ? flowPath(doc, flow) : null
    // `flows` changes with the document.
  }, [flows, flowId, typeId, mode])
  const projectGraph = useMemo(() => {
    const doc = docRef.current
    if (!siblings || !doc) return null
    return buildProjectGraph(siblings.architectures.map((a) => (a.id === architectureId ? { ...a, aal: doc } : a)), siblings.links)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siblings, architectureId, docVersion])
  const openNeighbourRef = useRef<(id: string) => void>(() => {})
  const onCodeRef = useRef(onCode)
  useEffect(() => {
    onCodeRef.current = onCode
  }, [onCode])
  /** Components with code behind them; the functions stay the same while the design does. */
  const zooms = useMemo(() => {
    const doc = docRef.current
    if (!doc) return new Map<string, () => void>()
    return new Map(doc.components.filter((c) => codeOf(doc, c.id)).map((c) => [c.id, () => onCodeRef.current?.({ view: 'code', architecture: architectureId, component: c.id })]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docVersion, architectureId])
  const codeSources = useMemo(() => {
    const doc = docRef.current
    if ((!code && !impactTarget) || !doc) return null
    const sources = siblings
      ? siblings.architectures.map((a) => (a.id === architectureId ? { ...a, aal: doc } : a)).sort((a, b) => a.name.localeCompare(b.name))
      : [{ id: architectureId, name: archName, aal: doc }]
    return { sources, graph: projectGraph ?? buildProjectGraph(sources) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code !== undefined || impactTarget !== null, siblings, projectGraph, architectureId, archName, docVersion])
  const impact = useMemo(() => (impactTarget && codeSources ? impactOf(codeSources.sources, codeSources.graph, impactTarget, architectureId) : null), [impactTarget, codeSources, architectureId])
  const lit = path ?? (mode === 'edit' ? impact : null)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const technology = useMemo(() => (docRef.current ? technologies(docRef.current) : new Map<string, ComponentTechnology>()), [docVersion, architectureId])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const recoveries = useMemo(() => (mode === 'simulate' && docRef.current ? recoveryOf(docRef.current, simFaults) : []), [mode, simFaults, docVersion])
  const { nodes: shownNodes, edges: shownEdges } = useMemo(() => {
    const own = { nodes: highlightNodes(docRef.current ? withTechnology(withRecovery(withPlaceBadges(nodes, docRef.current), recoveries), technology) : nodes, lit).map((n) => (zooms.has(n.id) ? { ...n, data: { ...n.data, zoom: zooms.get(n.id) } } : n)), edges: highlightEdges(edges, lit) }
    const doc = docRef.current
    if (!projectGraph || !doc || !showNeighbours || mode !== 'edit') return own
    return withNeighbours(own, { graph: projectGraph, service: architectureId, doc, flow: flows.find((f) => f.id === flowId) ?? null, ...(!path && impact ? { affected: impact.services } : {}), open: (id) => openNeighbourRef.current(id) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, edges, path, lit, impact, projectGraph, showNeighbours, mode, architectureId, flows, flowId, zooms, docVersion, technology, recoveries])
  const neighbourKey = shownNodes.filter((n) => n.data.neighbour?.lines).map((n) => n.id).join('|')
  const hasNeighbours = projectGraph !== null && mode === 'edit' && (!showNeighbours || shownNodes.some((n) => n.data.neighbour))
  const clearFlow = useCallback(() => {
    setFlowId(null)
    setTypeId(null)
    setImpactTarget(null)
  }, [])
  const showImpact = useCallback((target: ImpactTarget) => {
    setFlowView(null)
    setFlowId(null)
    setTypeId(null)
    setComparingCode(false)
    setTextOpen(false)
    setMode('edit')
    setImpactTarget(target)
  }, [])
  const flowCounts = useMemo(() => ({ apis: flows.filter(inView('apis')).length, jobs: flows.filter(inView('jobs')).length }), [flows])
  const toggleFlows = useCallback((view: FlowView) => {
    setFlowView((open) => (open === view ? null : view))
    setImpactTarget(null)
    setComparingCode(false)
    setTextOpen(false)
    setFlowId(null)
  }, [])
  const toggleText = useCallback(() => {
    setFlowView(null)
    setFlowId(null)
    setImpactTarget(null)
    setComparingCode(false)
    setTextOpen((open) => !open)
  }, [])
  useEffect(() => {
    if (!flowId && !typeId && !impactTarget) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearFlow()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [flowId, typeId, impactTarget, clearFlow])

  // --- Simulation ---
  const runSimulation = useCallback(() => {
    const doc = docRef.current
    if (!doc) return
    const entry = simEntry ?? pickDefaultEntry(doc)
    if (!entry) {
      setSimResult(null)
      setSimSweep(null)
      return
    }
    if (entry !== simEntry) setSimEntry(entry)
    const workload = { entryComponentId: entry, arrivalRatePerSec: simRate }
    setSimResult(simulateWorkload(doc, workload, { faults: simFaults }))
    setSimHealthy(simFaults.length ? simulateWorkload(doc, workload) : null)
    setSimSweep(computeLoadSweep(doc, entry, { referenceRate: simRate }))
  }, [simEntry, simRate, simFaults])

  const stochWorkload = (entry: string): AalWorkload => ({ entryComponentId: entry, arrivalRatePerSec: simRate, ...(simTraffic.shape === 'steady' ? {} : { traffic: simTraffic }) })
  const changeTraffic = (traffic: TrafficPattern) => {
    if (simTraffic.shape === 'steady' && traffic.shape !== 'steady') setStochDuration((seconds) => Math.max(seconds, CHANGING_TRAFFIC_SECONDS))
    setSimTraffic(traffic)
  }

  // --- Stochastic simulation (explicit runs, in a Web Worker) ---
  const stochKey = (entry: string | null) => `${docVersion}|${entry}|${simRate}|${stochSeed}|${stochDuration}|${JSON.stringify([simFaults, simTraffic])}`
  const stochInputsKey = stochKey(simEntry)
  const runStochasticNow = () => {
    const doc = docRef.current
    if (!doc) return
    const entry = simEntry ?? pickDefaultEntry(doc)
    if (!entry) return
    if (entry !== simEntry) setSimEntry(entry)
    stochRunRef.current?.cancel()
    const key = stochKey(entry)
    const run = runStochastic({
      doc,
      workload: stochWorkload(entry),
      options: { seed: stochSeed, durationSeconds: stochDuration, faults: simFaults },
    })
    stochRunRef.current = run
    setStochRunning(true)
    setStochError(null)
    run.promise.then(
      (result) => {
        if (stochRunRef.current !== run) return
        setStochResult(result)
        setStochRunKey(key)
        setStochRunning(false)
      },
      (err: Error) => {
        if (stochRunRef.current !== run || err.message === 'cancelled') return
        setStochError(err.message)
        setStochRunning(false)
      },
    )
  }

  // Never leave a worker running after the editor unmounts.
  useEffect(() => () => stochRunRef.current?.cancel(), [])

  const stochasticState: StochasticPanelState = {
    result: stochResult,
    running: stochRunning,
    stale: stochResult !== null && stochRunKey !== stochInputsKey,
    error: stochError,
    seed: stochSeed,
    durationSeconds: stochDuration,
    onSeedChange: setStochSeed,
    onDurationChange: setStochDuration,
    traffic: simTraffic,
    onTrafficChange: changeTraffic,
  }

  // --- Request types and suggested fixes ---
  const simEntryId = simEntry ?? (docRef.current ? pickDefaultEntry(docRef.current) : null)
  const changeRequestTypes = (requestTypes: AalRequestType[]) => dispatch({ op: 'setRequestTypes', requestTypes })
  const searchFixes = (): FixSearchRun | null => {
    const doc = docRef.current
    const result = simEngine === 'stochastic' ? stochResult : simResult
    if (!doc || !result) return null
    const entry = result.summary.entryComponentId
    const workload = simEngine === 'stochastic' ? stochWorkload(entry) : { entryComponentId: entry, arrivalRatePerSec: simRate }
    return findFixes(applyNodePositions(doc, nodesRef.current), workload, result, { seed: stochSeed, faults: simFaults })
  }
  /** Commands that may add, remove, or change boxes: the picture is drawn again afterwards. */
  const applyAndRedraw = (commands: AalCommand[]) => {
    const doc = docRef.current
    if (!doc || commands.length === 0) return
    // They may add a component: start from the positions on screen, as auto-layout does.
    docRef.current = applyNodePositions(doc, nodesRef.current)
    const next = dispatch({ op: 'batch', commands })
    if (!next) return
    const graph = documentToGraph(next)
    setNodes(graph.nodes)
    setEdges(graph.edges)
    setSystemName(next.system.name)
  }
  const applyFix = (fix: Fix) => applyAndRedraw(fix.commands)
  const shownResult: SimulationResult | null = simEngine === 'stochastic' ? stochResult : simResult

  // Auto-run in Simulate mode whenever the workload or document changes.
  useEffect(() => {
    if (mode !== 'simulate') return
    runSimulation()
  }, [mode, docVersion, runSimulation])

  // Overlay per-component simulation status + fault state onto the nodes (Simulate mode).
  useEffect(() => {
    const active = mode === 'simulate' && shownResult
    const metricsById = new Map(shownResult?.components.map((c) => [c.componentId, c]) ?? [])
    const outageIds = new Set(
      simFaults.filter((f) => f.kind === 'component_outage').map((f) => f.targetId),
    )
    const doc = docRef.current
    const placeFaults = simFaults.filter(isPlaceFault)
    const lost = active && doc ? lostPlaces(doc, placeFaults) : new Set<string>()
    if (doc && lost.size > 0) {
      const left = new Set(applyFaults(doc, placeFaults).components.map((c) => c.id))
      for (const c of doc.components) if (!left.has(c.id)) outageIds.add(c.id)
    }
    const impacted =
      active && simEngine === 'analytical' && simFaults.length && simHealthy && simResult
        ? computeImpactedComponents(simHealthy, simResult)
        : new Set<string>()

    setNodes((ns: ComponentNode[]) =>
      ns.map((n) => {
        if (n.data.place) return Boolean(n.data.place.lost) === lost.has(n.id) ? n : { ...n, data: { ...n.data, place: { kind: n.data.place.kind, lost: lost.has(n.id) } } }
        const m = active ? metricsById.get(n.id) : undefined
        const sim = m ? { utilization: judgedUtilization(m), status: m.status } : undefined
        const fault: ComponentNode['data']['fault'] = !active
          ? undefined
          : outageIds.has(n.id)
            ? 'outage'
            : impacted.has(n.id)
              ? 'impacted'
              : undefined
        const simSame =
          (sim?.utilization ?? null) === (n.data.sim?.utilization ?? null) &&
          (sim?.status ?? null) === (n.data.sim?.status ?? null)
        if (simSame && fault === n.data.fault) return n
        return { ...n, data: { ...n.data, sim, fault } }
      }),
    )
  }, [shownResult, simResult, simHealthy, simFaults, simEngine, mode, setNodes])

  // --- Canvas event handlers ---
  /** A drag or resize in progress. What stands in a dragged box follows it. */
  const moveRef = useRef<{ before: ComponentNode[]; followers: Map<string, ComponentNode[]> } | null>(null)
  const startMove = useCallback(
    (dragged: string[]) => {
      recordBefore()
      const before = nodesRef.current
      const taken = new Set(dragged)
      const followers = new Map<string, ComponentNode[]>()
      for (const id of dragged) {
        if (!before.find((n) => n.id === id)?.data.place) continue
        const contents = contentsOf(id, before)
        followers.set(id, before.filter((n) => contents.has(n.id) && !taken.has(n.id)))
        for (const inside of contents) taken.add(inside)
      }
      moveRef.current = { before, followers }
    },
    [recordBefore],
  )
  /** Whatever ended up in another box now runs there. Part of the same undo step as the move. */
  const finishMove = useCallback(() => {
    const doc = docRef.current
    const move = moveRef.current
    moveRef.current = null
    if (!doc || !move) return
    const commands = placeCommands(doc, move.before, nodesRef.current)
    if (commands.length === 0) return
    recordedTickRef.current = true
    dispatch({ op: 'batch', commands })
    recordedTickRef.current = false
  }, [dispatch])

  const handleNodesChange = useCallback<typeof onNodesChange>(
    (incoming) => {
      const changes = [...incoming]
      const move = moveRef.current
      for (const c of incoming) {
        if (c.type !== 'position' || !c.position || !move?.followers.has(c.id)) continue
        const start = move.before.find((n) => n.id === c.id)!.position
        const [dx, dy] = [c.position.x - start.x, c.position.y - start.y]
        for (const n of move.followers.get(c.id)!) changes.push({ id: n.id, type: 'position', position: { x: n.position.x + dx, y: n.position.y + dy }, dragging: c.dragging })
      }
      const resizing = incoming.find((c) => c.type === 'dimensions' && c.resizing !== undefined)
      if (resizing?.type === 'dimensions' && resizing.resizing && !moveRef.current) startMove([])
      nodesRef.current = applyNodeChanges(changes, nodesRef.current)
      onNodesChange(changes)
      if (resizing?.type === 'dimensions' && !resizing.resizing) finishMove()
      if (resizing || changes.some((c) => c.type === 'position' || c.type === 'remove')) markDirty()
    },
    [onNodesChange, markDirty, startMove, finishMove],
  )

  const handleEdgesChange = useCallback<typeof onEdgesChange>(
    (changes) => {
      onEdgesChange(changes)
      if (changes.some((c) => c.type === 'remove')) markDirty()
    },
    [onEdgesChange, markDirty],
  )

  const handleAddComponent = useCallback(
    (type: string, position: { x: number; y: number }, product?: string) => {
      const doc = docRef.current
      if (!doc) return
      const kind = placeKindOf(type)
      if (kind) {
        const group = newPlace(doc, kind, newId('place'), position)
        const node = placeToNode({ ...group, kind })
        const inside = placeCommands({ ...doc, groups: [...doc.groups, group] }, nodesRef.current, [...nodesRef.current, node])
        if (dispatch({ op: 'batch', commands: [{ op: 'addGroup', group }, ...inside] })) setNodes((ns: ComponentNode[]) => [...ns, node])
        return
      }
      const component = { ...createComponent(type, position, newId('comp'), doc.components.map((c) => c.name)), ...(product ? { product } : {}) }
      const box = standsIn(componentToNode(component), nodesRef.current)
      const commands: AalCommand[] = [{ op: 'addComponent', component }]
      if (box) commands.push({ op: 'placeComponent', id: component.id, groupIds: [box] })
      const next = dispatch({ op: 'batch', commands })
      if (!next) return
      setNodes((ns: ComponentNode[]) =>
        ns.concat(documentToGraph({ ...next, components: [component], connections: [], groups: [] }).nodes),
      )
    },
    [dispatch, setNodes],
  )

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return
      const edgeId = newId('conn')
      const aalConnection: AalConnection = {
        id: edgeId,
        from: connection.source,
        to: connection.target,
        type: 'synchronous',
        config: {},
        metadata: {},
      }
      if (!dispatch({ op: 'connect', connection: aalConnection })) return
      setEdges((es: Edge[]) =>
        addEdge({ ...connection, id: edgeId, ...edgeVisualForType('synchronous') }, es),
      )
    },
    [dispatch, setEdges],
  )

  /** Keyboard / toolbar deletion: one validated batch; resolving false vetoes the canvas removal. */
  const handleBeforeDelete = useCallback(
    async ({ nodes: delNodes, edges: delEdges }: { nodes: ComponentNode[]; edges: Edge[] }) => {
      const commands: AalCommand[] = [
        ...delEdges.map((e): AalCommand => ({ op: 'disconnect', id: e.id })),
        ...delNodes.map((n): AalCommand => ({ op: n.data.place ? 'removeGroup' : 'removeComponent', id: n.id })),
      ]
      if (commands.length === 0) return true
      const doc = docRef.current
      const gone = new Set(delNodes.map((n) => n.id))
      // What stood in a deleted zone now stands in its region.
      if (doc && delNodes.some((n) => n.data.place)) commands.push(...placeCommands(doc, nodesRef.current, nodesRef.current.filter((n) => !gone.has(n.id))))
      return dispatch({ op: 'batch', commands }) !== null
    },
    [dispatch],
  )

  // --- Simulation run history ---
  const saveRun = useCallback(async () => {
    const result = simResult
    const doc = docRef.current
    if (!result || !doc) return
    const entry = simEntry ?? pickDefaultEntry(doc)
    if (!entry) return
    const label = `${simRate} rps${simFaults.length ? ` · ${simFaults.length} fault(s)` : ''}`
    try {
      await repo.saveSimulationRun(architectureId, {
        label,
        config: { entryComponentId: entry, arrivalRatePerSec: simRate, faults: simFaults },
        summary: result.summary,
      })
      setSimRuns(await repo.listSimulationRuns(architectureId))
    } catch (error) {
      console.error('[editor] save run failed', error)
    }
  }, [simResult, simEntry, simRate, simFaults, repo, architectureId])

  const applyRun = useCallback((run: SimulationRun) => {
    setSimEntry(run.config.entryComponentId)
    setSimRate(run.config.arrivalRatePerSec)
    setSimFaults(run.config.faults)
  }, [])

  const deleteRun = useCallback(
    async (id: string) => {
      await repo.deleteSimulationRun(id)
      setSimRuns(await repo.listSimulationRuns(architectureId))
    },
    [repo, architectureId],
  )

  const clearRuns = useCallback(async () => {
    await repo.clearSimulationRuns(architectureId)
    setSimRuns([])
  }, [repo, architectureId])

  // --- Scenarios (stored on the AAL document) ---
  const saveScenario = useCallback(
    (name: string) => {
      const doc = docRef.current
      if (!doc) return
      const entry = simEntry ?? pickDefaultEntry(doc)
      const scenario: AalScenario = {
        id: newId('scn'),
        name,
        workload: entry
          ? { entryComponentId: entry, arrivalRatePerSec: simRate, ...(simEngine === 'stochastic' && simTraffic.shape !== 'steady' ? { traffic: simTraffic } : {}) }
          : undefined,
        faults: simFaults.map((f) => ({ ...f })),
        ...(simEngine === 'stochastic' ? { seed: stochSeed, durationSeconds: stochDuration } : {}),
        overrides: {},
        metadata: {},
      }
      dispatch({ op: 'addScenario', scenario })
    },
    [simEntry, simRate, simFaults, simEngine, simTraffic, stochSeed, stochDuration, dispatch],
  )

  const applyScenario = useCallback((id: string) => {
    const scenario = docRef.current?.scenarios.find((s) => s.id === id)
    if (!scenario) return
    if (scenario.workload) {
      setSimEntry(scenario.workload.entryComponentId)
      setSimRate(scenario.workload.arrivalRatePerSec)
      setSimTraffic(scenario.workload.traffic ?? STEADY)
      // The shape is only visible, and only used, there.
      if (scenario.workload.traffic) setSimEngine('stochastic')
    }
    setSimFaults(scenario.faults as unknown as Fault[])
    if (typeof scenario.seed === 'number') setStochSeed(scenario.seed)
    if (typeof scenario.durationSeconds === 'number') setStochDuration(Math.min(600, Math.max(5, scenario.durationSeconds)))
  }, [])

  const deleteScenario = useCallback(
    (id: string) => {
      dispatch({ op: 'removeScenario', id })
    },
    [dispatch],
  )

  // --- Inspector edits ---
  const handleComponentChange = useCallback(
    (id: string, patch: ComponentPatch) => {
      const next = dispatch({ op: 'updateComponent', id, patch })
      if (!next) return
      if (patch.metadata) {
        const decision = decisionSummary(next.components.find((c) => c.id === id)?.metadata ?? {})
        setNodes((ns: ComponentNode[]) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, decision } } : n)))
      }
      if (patch.name !== undefined) {
        setNodes((ns: ComponentNode[]) =>
          ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, name: patch.name! } } : n)),
        )
      }
    },
    [dispatch, setNodes],
  )

  const placeActions: PlaceActions = {
    onRename: (id, name) => {
      if (dispatch({ op: 'updateGroup', id, patch: { name } })) setNodes((ns: ComponentNode[]) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, name } } : n)))
    },
    onMove: (id, regionId) => void dispatch({ op: 'updateGroup', id, patch: { parentId: regionId } }),
    onCloud: (cloud, regionId) => void dispatch(regionId ? { op: 'updateGroup', id: regionId, patch: { cloud } } : { op: 'setCloud', cloud }),
    onNetwork: (network) => void dispatch({ op: 'setNetwork', network }),
    onPlace: (id, groupIds) => void dispatch({ op: 'placeComponent', id, groupIds }),
  }

  const handleConnectionChange = useCallback(
    (id: string, patch: ConnectionPatch) => {
      const command: AalCommand = {
        op: 'updateConnection',
        id,
        patch: {
          ...(patch.type !== undefined && { type: patch.type }),
          ...('protocol' in patch && { protocol: patch.protocol ?? null }),
          ...(patch.config && { config: patch.config }),
        },
      }
      if (!dispatch(command)) return
      const newType = patch.type
      if (newType) {
        setEdges((es: Edge[]) =>
          es.map((e) => (e.id === id ? { ...e, ...edgeVisualForType(newType) } : e)),
        )
      }
    },
    [dispatch, setEdges],
  )

  const focusEntity = useCallback(
    (id: string) => {
      const doc = docRef.current
      if (!doc) return
      const isComponent = doc.components.some((c) => c.id === id) || placesOf(doc).some((p) => p.id === id)
      setNodes((ns: ComponentNode[]) => ns.map((n) => ({ ...n, selected: isComponent && n.id === id })))
      setEdges((es: Edge[]) => es.map((e) => ({ ...e, selected: !isComponent && e.id === id })))
    },
    [setNodes, setEdges],
  )

  const reportProblem = useCallback((what: string, error: unknown) => {
    if (error instanceof ChangedElsewhereError) return setConflict(error.latest)
    console.error(`[editor] ${what}`, error)
    setSaveProblem(`${what}. ${error instanceof Error ? error.message : String(error)}`)
  }, [])

  /** One at a time: a second save has to start from what the first one stored. */
  const handleSave = useCallback(async (): Promise<boolean> => {
    while (savingRef.current) await savingRef.current
    const doc = docRef.current
    if (!doc) return false
    const save = async (): Promise<boolean> => {
      setSaveState('saving')
      setSaveProblem(null)
      const edits = editsRef.current
      try {
        const saved = await repo.saveArchitecture(architectureId, applyNodePositions(doc, nodesRef.current), revisionRef.current)
        revisionRef.current = saved.revision
        // Edits made in the meantime are on screen, and still have to be saved.
        if (docRef.current === doc && editsRef.current === edits) docRef.current = saved.aal
        setSaveState(editsRef.current === edits ? 'saved' : 'dirty')
        return true
      } catch (error) {
        reportProblem('Not saved', error)
        setSaveState('error')
        return false
      }
    }
    const running = save().finally(() => (savingRef.current = null))
    savingRef.current = running
    return running
  }, [repo, architectureId, reportProblem])

  /** Unsaved edits are stored first: leaving would lose them. */
  const leaveFor = useCallback(
    async (go: () => void) => {
      if (saveState === 'idle' || saveState === 'saved' || (await handleSave())) go()
    },
    [saveState, handleSave],
  )
  useEffect(() => {
    openNeighbourRef.current = (id) => void leaveFor(() => onOpenArchitecture(id))
  }, [leaveFor, onOpenArchitecture])

  /** What is on screen, unsaved edits and positions included. */
  const currentDocument = useCallback(
    () => (docRef.current ? applyNodePositions(docRef.current, nodesRef.current) : null),
    [],
  )

  // --- Challenge ---
  const challenge = challengeOf(docRef.current)
  /** Saves first: opening the solution leaves this design. */
  const openSolution = useCallback(async () => {
    const current = challengeOf(docRef.current)
    if (!current || !(await handleSave())) return
    const aal = sampleSolution(current)
    const arch = await repo.createArchitecture({ projectId: projectIdRef.current, name: aal.system.name, aal })
    onOpenArchitecture(arch.id)
  }, [handleSave, repo, onOpenArchitecture])

  // --- Guide ---
  useEffect(() => {
    if (status === 'ready' && docRef.current) onGuideState?.({ doc: docRef.current, mode, rate: simRate, result: simResult, faults: simFaults })
  }, [onGuideState, status, docVersion, mode, simRate, simResult, simFaults])

  // --- Snapshots (version history) ---
  /** Export exactly what the user sees: current doc incl. unsaved edits + live node positions. */
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const handleExport = useCallback(
    async (format: ExportFormat) => {
      const doc = docRef.current
      if (!doc) return
      if (format === 'json') {
        const current = applyNodePositions(doc, nodes)
        downloadTextFile(exportFileName(current), exportArchitectureJson(current))
        return
      }
      if (format === 'mermaid' || format === 'c4') {
        const { toMermaid } = await import('../formats/mermaid')
        const { toStructurizr } = await import('../formats/structurizr')
        if (format === 'mermaid') downloadTextFile(exportFileName(doc, 'mmd'), toMermaid(doc), 'text/plain')
        else downloadTextFile(exportFileName(doc, 'dsl'), toStructurizr(doc), 'text/plain')
        return
      }
      setExporting(true)
      setExportError(null)
      try {
        const background = getComputedStyle(document.documentElement).getPropertyValue('--color-canvas').trim()
        const dataUrl = await renderDiagramImage(format, shownNodes, background || '#0b0c0e')
        downloadDataUrl(exportFileName(doc, format), dataUrl)
      } catch (err) {
        setExportError(err instanceof Error ? err.message : String(err))
      } finally {
        setExporting(false)
      }
    },
    [nodes, shownNodes],
  )

  const refreshVersions = useCallback(async () => {
    setVersions(await repo.listVersions(architectureId))
  }, [repo, architectureId])

  const toggleSnapshots = useCallback(() => {
    setShowVersions((open) => {
      const next = !open
      if (!next) setCompareVersionId(null)
      if (next) refreshVersions().catch((e) => console.error('[editor] list versions failed', e))
      return next
    })
  }, [refreshVersions])

  const captureVersion = useCallback(
    async (label: string) => {
      const doc = docRef.current
      if (!doc) return
      setVersionsBusy(true)
      try {
        // Snapshot what the user sees: persist current (position-folded) state first.
        if (!(await handleSave())) return
        await repo.createVersion(architectureId, label)
        await refreshVersions()
      } catch (error) {
        reportProblem('The snapshot was not made', error)
      } finally {
        setVersionsBusy(false)
      }
    },
    [repo, architectureId, refreshVersions, handleSave, reportProblem],
  )

  /** Replaces what is on screen with what is stored. */
  const showStored = useCallback(
    (stored: Architecture) => {
      docRef.current = stored.aal
      revisionRef.current = stored.revision
      const graph = documentToGraph(stored.aal)
      setNodes(graph.nodes)
      setEdges(graph.edges)
      setSystemName(stored.aal.system.name)
      setSelIds({ nodes: [], edges: [] })
      setCompareVersionId(null)
      historyRef.current = emptyHistory()
      setHistoryVersion((v) => v + 1)
      setSimFaults([])
      setSimHealthy(null)
      setSimResult(null)
      setSimBaseline(null)
      setSimSweep(null)
      setSaveState('saved')
      setSaveProblem(null)
      bumpDoc()
    },
    [setNodes, setEdges, bumpDoc],
  )

  const restoreVersion = useCallback(
    async (versionId: string) => {
      setVersionsBusy(true)
      try {
        showStored(await repo.restoreVersion(versionId, revisionRef.current))
      } catch (error) {
        reportProblem('The snapshot was not restored', error)
      } finally {
        setVersionsBusy(false)
      }
    },
    [repo, showStored, reportProblem],
  )

  /** Someone else's save came first: what is on screen becomes a design of its own. */
  const keepMineAsCopy = async () => {
    const doc = docRef.current
    if (!doc) return
    try {
      const copy = await repo.createArchitecture({ projectId: projectIdRef.current, name: `${archName} (my copy)`, aal: applyNodePositions(doc, nodesRef.current) })
      setConflict(null)
      onOpenArchitecture(copy.id)
    } catch (error) {
      setConflict(null)
      reportProblem('The copy was not saved', error)
    }
  }

  // --- Derived views for the inspector ---
  const selection = useMemo<InspectorSelection>(() => {
    const doc = docRef.current
    if (!doc) return null
    const nodeId = selIds.nodes[0]
    if (nodeId) {
      const component = doc.components.find((c) => selIds.nodes.includes(c.id))
      if (component) return { kind: 'component', component }
      const place = placesOf(doc).find((p) => p.id === nodeId)
      if (place) return { kind: 'place', place }
    }
    const edgeId = selIds.edges[0]
    if (edgeId) {
      const connection = doc.connections.find((c) => c.id === edgeId)
      if (connection) return { kind: 'connection', connection }
    }
    return null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selIds, docVersion])

  const summary = useMemo(() => {
    const doc = docRef.current
    return {
      systemName,
      componentCount: doc?.components.length ?? 0,
      connectionCount: doc?.connections.length ?? 0,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [systemName, docVersion])

  const componentName = useCallback(
    (id: string) => docRef.current?.components.find((c) => c.id === id)?.name ?? id,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [docVersion],
  )

  const componentList = useMemo(
    () => docRef.current?.components.map((c) => ({ id: c.id, name: c.name })) ?? [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [docVersion],
  )

  const connectionList = useMemo(() => {
    const doc = docRef.current
    if (!doc) return []
    return doc.connections.map((c) => ({
      id: c.id,
      label: `${componentName(c.from)} → ${componentName(c.to)}`,
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docVersion, componentName])

  const placeList = useMemo(
    () => (docRef.current ? placesOf(docRef.current).map(({ id, name, kind }) => ({ id, name, kind })) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [docVersion],
  )

  const scenarioList = useMemo(
    () => docRef.current?.scenarios.map((s) => ({ id: s.id, name: s.name })) ?? [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [docVersion],
  )

  const labelFor = useCallback(
    (id: string) => {
      const doc = docRef.current
      const comp = doc?.components.find((c) => c.id === id)
      if (comp) return comp.name
      const conn = doc?.connections.find((c) => c.id === id)
      if (conn) return `${componentName(conn.from)} → ${componentName(conn.to)}`
      return doc?.groups.find((g) => g.kind && g.id === id)?.name ?? id
    },
    [componentName],
  )

  const addFault = useCallback((fault: Fault) => setSimFaults((f) => [...f, fault]), [])
  const removeFault = useCallback(
    (index: number) => setSimFaults((f) => f.filter((_, i) => i !== index)),
    [],
  )
  const clearFaults = useCallback(() => setSimFaults([]), [])

  const errorCount = issues.filter((i) => i.severity === 'error').length
  const warningCount = issues.length - errorCount

  const canUndo = useMemo(() => histCanUndo(historyRef.current), [historyVersion])
  const canRedo = useMemo(() => histCanRedo(historyRef.current), [historyVersion])

  /** Built when the palette opens, so it always fits the design as it is now. */
  const commands = (): Command[] => {
    const doc = docRef.current
    if (!doc) return []
    const action = (label: string, run: () => void, hint?: string, keywords?: string): Command => ({ id: `do:${label}`, group: 'Do', label, hint, keywords, run })
    const away = shared
      ? []
      : [
          action('All projects', () => void leaveFor(onBack), undefined, 'dashboard home back'),
          ...(siblings && onOpenProject ? [action('Show the whole project', () => void leaveFor(() => onOpenProject(projectIdRef.current)))] : []),
        ]
    if (code) return [action('Back to the diagram', () => onCode?.(null)), ...away]

    const edits: Command[] = readOnly
      ? []
      : [
          ...(saveState === 'dirty' || saveState === 'error' ? [action('Save', () => void handleSave())] : []),
          ...(canUndo ? [action('Undo', doUndo, '⌘Z')] : []),
          ...(canRedo ? [action('Redo', doRedo, '⇧⌘Z')] : []),
          ...(challenge ? [] : [action('Compare with the code', compareWithCode, undefined, 'drift difference ingest')]),
          action('Auto-layout', () => canvasRef.current?.autoLayout(), undefined, 'arrange tidy'),
          action(showVersions ? 'Hide snapshots' : 'Show snapshots', toggleSnapshots, undefined, 'version history'),
        ]
    return [
      mode === 'simulate' ? action(readOnly ? 'View the design' : 'Edit the design', () => setMode('edit')) : action('Simulate', () => setMode('simulate'), undefined, 'run load test break'),
      action('Calculator', () => setCalculating(true), undefined, 'estimate back of the envelope qps storage bandwidth'),
      ...edits,
      action('Export AAL JSON', () => void handleExport('json'), undefined, 'download file'),
      action('Export PNG image', () => void handleExport('png'), undefined, 'download picture'),
      action('Export SVG image', () => void handleExport('svg'), undefined, 'download picture'),
      action('Export Mermaid flowchart', () => void handleExport('mermaid'), undefined, 'download markdown github'),
      action('Export C4 (Structurizr DSL)', () => void handleExport('c4'), undefined, 'download model'),
      action(textOpen ? 'Hide the AAL text' : 'Show the AAL text', toggleText, undefined, 'json code source edit'),
      ...away,
      ...doc.components.map((c): Command => ({
        id: `go:${c.id}`,
        group: 'Go to',
        label: c.name,
        hint: getComponentTypeDef(c.type)?.label ?? c.type,
        run: () => {
          focusEntity(c.id)
          canvasRef.current?.show(c.id)
        },
      })),
      ...flows.map((f): Command => ({
        id: `path:${f.id}`,
        group: 'Path',
        label: f.name,
        hint: inView('jobs')(f) ? 'Job' : 'API',
        run: () => {
          setTextOpen(false)
          setFlowView(inView('jobs')(f) ? 'jobs' : 'apis')
          setFlowId(f.id)
        },
      })),
      ...(readOnly
        ? []
        : [
            ...(challenge ? [] : PLACE_ITEMS.map((item): Command => ({ id: `add:${item.type}`, group: 'Add', label: item.label, hint: 'Regions and zones', keywords: `new ${item.keywords}`, run: () => addInTheMiddle(item.type) }))),
            ...PALETTE_GROUPS.flatMap((group) =>
            group.items.map((item): Command => ({ id: `add:${item.type}`, group: 'Add', label: item.label, hint: group.label, keywords: 'new component', run: () => addInTheMiddle(item.type) })),
            ),
            ...PALETTE_GROUPS.flatMap((group) => group.items.flatMap((item) => productsFor(item.type).map((p): Command => ({ id: `add:${item.type}:${p.id}`, group: 'Add', label: p.name, hint: item.label, keywords: 'new component product', run: () => addInTheMiddle(item.type, p.id) })))),
          ]),
    ]
  }
  const compareWithCode = () => {
    clearFlow()
    setFlowView(null)
    setMode('edit')
    setTextOpen(false)
    setComparingCode(true)
  }
  const addInTheMiddle = (type: string, product?: string) => {
    const middle = canvasRef.current?.center() ?? { x: 0, y: 0 }
    const kind = placeKindOf(type)
    const { width, height } = kind ? PLACE_SIZE[kind] : { width: 180, height: 56 }
    const position = { x: Math.round(middle.x - width / 2), y: Math.round(middle.y - height / 2) }
    // Several in a row must not hide each other.
    while (nodesRef.current.some((n) => Math.abs(n.position.x - position.x) < 20 && Math.abs(n.position.y - position.y) < 20)) {
      position.x += 28
      position.y += 28
    }
    handleAddComponent(type, position, product)
  }
  const destinations = {
    openArchitecture: (id: string) => void leaveFor(() => onOpenArchitecture(id)),
    openProject: (id: string) => void leaveFor(() => onOpenProject?.(id)),
  }

  if (status !== 'ready') {
    return (
      <Frame
        archName={archName}
        systemName={systemName}
        saveState={saveState}
        errorCount={0}
        warningCount={0}
        canUndo={false}
        canRedo={false}
        mode={mode}
        onModeChange={setMode}
        onUndo={doUndo}
        onRedo={doRedo}
        onSave={handleSave}
        onBack={onBack}
        snapshotsOpen={false}
        onToggleSnapshots={() => {}}
        flowCounts={{ apis: 0, jobs: 0 }}
        flowView={null}
        onToggleFlows={() => {}}
      >
        <CenterNote tone={status === 'error' ? 'error' : undefined}>
          {status === 'loading' && 'Loading architecture…'}
          {status === 'missing' && 'Architecture not found. It may have been deleted, or belong to an account that is not signed in here.'}
          {status === 'error' && 'Failed to load architecture.'}
        </CenterNote>
      </Frame>
    )
  }

  const page = (
    <Frame
      archName={archName}
      systemName={systemName}
      saveState={saveState}
      errorCount={errorCount}
      warningCount={warningCount}
      canUndo={canUndo}
      canRedo={canRedo}
      mode={mode}
      onModeChange={setMode}
      onUndo={doUndo}
      onRedo={doRedo}
      onSave={handleSave}
      onBack={() => void leaveFor(onBack)}
      onOpenProject={siblings && onOpenProject ? () => void leaveFor(() => onOpenProject(projectIdRef.current)) : undefined}
      snapshotsOpen={showVersions}
      onToggleSnapshots={toggleSnapshots}
      textOpen={textOpen}
      onToggleText={toggleText}
      flowCounts={flowCounts}
      flowView={flowView}
      onToggleFlows={toggleFlows}
      onExport={handleExport}
      exporting={exporting}
      getDocument={currentDocument}
      onSaveCopy={shared?.onSaveCopy}
    >
      {conflict && (
        <ConflictDialog
          name={archName}
          savedAt={conflict.updatedAt}
          onLoadNewer={() => {
            showStored(conflict)
            setConflict(null)
          }}
          onKeepMine={keepMineAsCopy}
          onClose={() => setConflict(null)}
        />
      )}
      {saveProblem && <SaveProblem message={saveProblem} onLeave={onBack} onDismiss={() => setSaveProblem(null)} />}
      {rejection && <RejectionBanner issues={rejection} onDismiss={() => setRejection(null)} />}
      {exportError && (
        <RejectionBanner
          title="Image export failed:"
          issues={[{ message: exportError }]}
          onDismiss={() => setExportError(null)}
        />
      )}
      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        {textOpen ? (
          <SidePanel title="AAL text" width={430} onClose={toggleText}>
            <TextPanel key={architectureId} doc={applyNodePositions(docRef.current!, nodes)} readOnly={readOnly} onApply={(document) => applyAndRedraw([{ op: 'replaceDocument', document }])} />
          </SidePanel>
        ) : flowView ? (
          <ApisPanel key={flowView} view={flowView} flows={flows.filter(inView(flowView))} selectedId={flowId} nameOf={componentName} onSelect={setFlowId} onSequence={onCode && ((flow) => onCode({ view: 'sequence', architecture: architectureId, flow: flow.id }))} onClose={() => toggleFlows(flowView)} />
        ) : impactTarget && mode === 'edit' ? (
          <SidePanel title="What a change affects" onClose={() => setImpactTarget(null)}>
            {impact ? (
              <ImpactList
                impact={impact}
                nameOf={(id) => (id === architectureId ? archName : (siblings?.architectures.find((a) => a.id === id)?.name ?? id))}
                onOpen={(service, flow) => {
                  if (service !== architectureId) return void leaveFor(() => onOpenArchitecture(service))
                  setFlowView(inView('jobs')(flow) ? 'jobs' : 'apis')
                  setFlowId(flow.id)
                }}
              />
            ) : (
              <p style={panelNote}>It is no longer in this design.</p>
            )}
          </SidePanel>
        ) : comparingCode && mode === 'edit' ? (
          <SidePanel title="Design and code" onClose={() => setComparingCode(false)}>
            <DriftPanel key={architectureId} doc={docRef.current!} onAccept={applyAndRedraw} onFocusEntity={focusEntity} />
          </SidePanel>
        ) : (
          !readOnly && <Palette places={!challenge} />
        )}
        {challenge && (
          <ChallengePanel
            challenge={challenge}
            docVersion={docVersion}
            getDocument={() => docRef.current}
            onFocusEntity={focusEntity}
            onOpenSolution={
              readOnly
                ? undefined
                : () => {
                    openSolution().catch((e) => console.error('[editor] sample solution failed', e))
                  }
            }
          />
        )}
        <ReactFlowProvider>
          <Canvas
            handle={canvasRef}
            nodes={shownNodes}
            edges={shownEdges}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={handleConnect}
            onBeforeDelete={handleBeforeDelete}
            onSelectionChange={setSelIds}
            onNodeDragStart={startMove}
            onNodeDragStop={finishMove}
            onAddComponent={handleAddComponent}
            onDuplicateNodes={handleDuplicateNodes}
            onAutoLayout={handleAutoLayout}
            onPaneClick={clearFlow}
            focusIds={lit?.components}
            neighbours={hasNeighbours ? { shown: showNeighbours, key: neighbourKey, onToggle: () => setShowNeighbours((v) => !v) } : undefined}
            readOnly={readOnly}
          />
        </ReactFlowProvider>
        {mode === 'simulate' ? (
          <SimulatePanel
            entryId={simEntry}
            rate={simRate}
            components={componentList}
            connections={connectionList}
            places={placeList}
            result={simResult}
            baseline={simFaults.length ? simHealthy : simBaseline}
            comparisonLabel={simFaults.length ? 'vs healthy' : 'vs baseline'}
            sweep={simSweep}
            selectedComponentId={selIds.nodes[0] ?? null}
            evidence={evidence}
            availability={availability}
            cost={cost}
            otherClouds={docRef.current ? otherClouds(docRef.current) : []}
            recovery={<RecoveryCard recoveries={recoveries} criticalIds={availability?.criticalIds ?? []} stochastic={simEngine === 'stochastic'} onFocusEntity={focusEntity} />}
            faults={simFaults}
            labelFor={labelFor}
            onEntryChange={setSimEntry}
            onRateChange={setSimRate}
            onOpenCalculator={() => setCalculating(true)}
            onRun={simEngine === 'stochastic' ? runStochasticNow : runSimulation}
            engine={simEngine}
            onEngineChange={setSimEngine}
            stochastic={stochasticState}
            readOnly={readOnly}
            fixes={challenge ? undefined : { onFind: searchFixes, onApply: readOnly ? undefined : applyFix }}
            requestTypes={
              !challenge && docRef.current ? (
                <RequestTypes
                  types={docRef.current.requestTypes ?? []}
                  apis={flows.filter((f) => f.kind === 'http' || f.kind === 'grpc')}
                  reachable={reachableConnections(docRef.current, simEntryId)}
                  labelFor={labelFor}
                  selectedId={typeId}
                  onSelect={setTypeId}
                  connectionsOfApi={(api: AalFlow) => connectionsOf(docRef.current!, api, flows)}
                  onChange={changeRequestTypes}
                  readOnly={readOnly}
                />
              ) : null
            }
            onFocusEntity={focusEntity}
            onSetBaseline={() => setSimBaseline(simResult)}
            onClearBaseline={() => setSimBaseline(null)}
            onAddFault={addFault}
            onRemoveFault={removeFault}
            onClearFaults={clearFaults}
            scenarios={scenarioList}
            runs={simRuns}
            onSaveScenario={saveScenario}
            onApplyScenario={applyScenario}
            onDeleteScenario={deleteScenario}
            onSaveRun={saveRun}
            onApplyRun={applyRun}
            onDeleteRun={deleteRun}
            onClearRuns={clearRuns}
          />
        ) : (
          <Inspector
            selection={selection}
            summary={summary}
            issues={issues}
            componentName={componentName}
            onComponentChange={handleComponentChange}
            onConnectionChange={handleConnectionChange}
            onFocusEntity={focusEntity}
            onOpenCalculator={() => setCalculating(true)}
            doc={docRef.current!}
            places={placeActions}
            onImpact={(component) => showImpact({ service: architectureId, component })}
            onCompareWithCode={readOnly || challenge ? undefined : compareWithCode}
            onDismissedChange={(dismissedChecks) => dispatch({ op: 'updateMetadata', patch: { dismissedChecks: dismissedChecks.length > 0 ? dismissedChecks : null } })}
            challenge={challenge !== undefined}
            readOnly={readOnly}
          />
        )}
        {showVersions && (
          <VersionsPanel
            versions={versions}
            busy={versionsBusy}
            onCapture={captureVersion}
            onRestore={restoreVersion}
            compare={compare}
            onCompare={setCompareVersionId}
            onClose={() => {
              setShowVersions(false)
              setCompareVersionId(null)
            }}
          />
        )}
      </div>
    </Frame>
  )
  const overlays = (
    <>
      <CommandPalette commands={commands} more={shared ? undefined : () => openCommands(repo, destinations, architectureId)} />
      {calculating && (
        <CalculatorDialog
          input={estimateInput}
          onChange={setEstimateInput}
          onSimulate={(rate) => {
            setSimRate(rate)
            setMode('simulate')
            setCalculating(false)
          }}
          onClose={() => setCalculating(false)}
        />
      )}
    </>
  )
  if (readOnly || !onCode) return <>{page}{overlays}</>
  return (
    <SourceLinksProvider architecture={architectureId} nameOf={(id) => siblings?.architectures.find((a) => a.id === id)?.name ?? archName}>
      <div inert={code !== undefined} style={{ display: 'contents' }}>{page}</div>
      {code && codeSources && <CodeView at={code} sources={codeSources.sources} graph={codeSources.graph} root="System" onGo={onCode} onImpact={(target) => { showImpact(target); onCode(null) }} />}
      {overlays}
    </SourceLinksProvider>
  )
}

function Frame({
  archName,
  systemName,
  saveState,
  errorCount,
  warningCount,
  canUndo,
  canRedo,
  mode,
  onModeChange,
  onUndo,
  onRedo,
  onSave,
  onBack,
  onOpenProject,
  snapshotsOpen,
  onToggleSnapshots,
  textOpen,
  onToggleText,
  flowCounts,
  flowView,
  onToggleFlows,
  onExport,
  exporting,
  getDocument,
  onSaveCopy,
  children,
}: {
  archName: string
  systemName: string
  saveState: SaveState
  errorCount: number
  warningCount: number
  canUndo: boolean
  canRedo: boolean
  mode: EditorMode
  onModeChange: (mode: EditorMode) => void
  onUndo: () => void
  onRedo: () => void
  onSave: () => void
  onBack: () => void
  onOpenProject?: () => void
  snapshotsOpen: boolean
  onToggleSnapshots: () => void
  textOpen?: boolean
  onToggleText?: () => void
  flowCounts: Record<FlowView, number>
  flowView: FlowView | null
  onToggleFlows: (view: FlowView) => void
  onExport?: (format: ExportFormat) => void
  exporting?: boolean
  getDocument?: () => AalDocument | null
  onSaveCopy?: () => void
  children: React.ReactNode
}) {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--color-background)',
      }}
    >
      <EditorTopBar
        archName={archName}
        systemName={systemName}
        saveState={saveState}
        errorCount={errorCount}
        warningCount={warningCount}
        canUndo={canUndo}
        canRedo={canRedo}
        mode={mode}
        onModeChange={onModeChange}
        onUndo={onUndo}
        onRedo={onRedo}
        onSave={onSave}
        onBack={onBack}
        onOpenProject={onOpenProject}
        snapshotsOpen={snapshotsOpen}
        onToggleSnapshots={onToggleSnapshots}
        textOpen={textOpen}
        onToggleText={onToggleText}
        flowCounts={flowCounts}
        flowView={flowView}
        onToggleFlows={onToggleFlows}
        onExport={onExport}
        exporting={exporting}
        getDocument={getDocument}
        onSaveCopy={onSaveCopy}
      />
      {children}
    </div>
  )
}

function CenterNote({ children, tone }: { children: React.ReactNode; tone?: 'error' }) {
  return (
    <div
      style={{
        flex: 1,
        display: 'grid',
        placeItems: 'center',
        color: tone === 'error' ? '#f87171' : 'var(--color-muted)',
        fontSize: 14,
      }}
    >
      {children}
    </div>
  )
}

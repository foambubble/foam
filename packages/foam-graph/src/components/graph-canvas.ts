import { LitElement, html, css } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import ForceGraph from 'force-graph';
import {
  forceX,
  forceY,
  forceCollide,
  forceManyBody,
  forceLink,
} from 'd3-force';
import { scaleLinear } from 'd3-scale';
import { rgb, type RGBColor } from 'd3-color';
import { Painter } from '../lib/painter';
import { getNodeRadius, getShapeExtent, traceShape } from '../lib/node-style';
import { DEFAULT_LABEL_MAX_LENGTH, truncateLabel } from '../lib/labels';
import {
  getNodeFillAndBorder,
  getLinkColor,
  getNodeLabelColor,
} from '../lib/colors';
import { GraphModelLink } from '../lib/types';
import type {
  GraphStates,
  ResolvedStyle,
  Forces,
  Labels,
  LinkAnimation,
} from '../lib/types';
import type { GroupRule } from '../protocol';
import type { VisibleGraph } from '../lib/graph-view-model';

export interface GraphViewportSize {
  width: number;
  height: number;
}

export interface ViewportPoint {
  x: number;
  y: number;
}

export interface GraphBounds {
  x: [number, number];
  y: [number, number];
}

export function measureGraphViewport(
  element: HTMLElement,
  fallback: GraphViewportSize
): GraphViewportSize {
  const rect = element.getBoundingClientRect();
  const parent = element.parentElement;
  const parentRect = parent?.getBoundingClientRect();
  return {
    width:
      rect.width ||
      element.clientWidth ||
      parentRect?.width ||
      parent?.clientWidth ||
      fallback.width,
    height:
      rect.height ||
      element.clientHeight ||
      parentRect?.height ||
      parent?.clientHeight ||
      fallback.height,
  };
}

export function graphPointToViewport(
  transform: DOMMatrixReadOnly,
  x: number,
  y: number,
  devicePixelRatio: number
): ViewportPoint {
  const ratio = devicePixelRatio || 1;
  return {
    x: (transform.a * x + transform.c * y + transform.e) / ratio,
    y: (transform.b * x + transform.d * y + transform.f) / ratio,
  };
}

export function computeLabelFontSize(
  baseFontSize: number,
  multiplier: number
): number {
  return baseFontSize * multiplier;
}

export function computeLabelOpacity(
  state: string,
  globalScale: number,
  fillOpacity: number,
  getOpacity: (scale: number) => number,
  labels: Labels
): number {
  if (labels === 'always' || state === 'highlighted') return 1;
  const opacity = getOpacity(globalScale);
  return state === 'regular' ? opacity : Math.min(opacity, fillOpacity);
}

export function computeFitZoom(
  bounds: GraphBounds,
  viewport: GraphViewportSize,
  padding: number,
  maxZoom?: number | null
): number {
  const availableWidth = Math.max(viewport.width - padding * 2, 1);
  const availableHeight = Math.max(viewport.height - padding * 2, 1);
  const graphWidth = Math.max(bounds.x[1] - bounds.x[0], 1e-12);
  const graphHeight = Math.max(bounds.y[1] - bounds.y[0], 1e-12);
  const fitZoom = Math.max(
    1e-12,
    Math.min(1e12, availableWidth / graphWidth, availableHeight / graphHeight)
  );
  return maxZoom == null ? fitZoom : Math.min(fitZoom, maxZoom);
}

@customElement('foam-graph-canvas')
export class GraphCanvas extends LitElement {
  static styles = css`
    :host {
      display: block;
      position: absolute;
      inset: 0;
    }

    #canvas-container {
      width: 100%;
      height: 100%;
    }
  `;

  /**
   * Pre-filtered graph data ready for rendering. `nodeInfo` should contain only
   * visible nodes.
   */
  @property({ type: Object }) visibleGraph: VisibleGraph | null = null;
  @property({ type: Object }) graphStates: GraphStates | null = null;
  @property({ type: Object }) style: ResolvedStyle = {} as ResolvedStyle;
  @property({ type: Object }) forces: Forces = {
    collide: 2,
    repel: 30,
    link: 30,
    velocityDecay: 0.4,
  };
  @property({ type: Object }) labels: Labels = { fade: 0 };
  @property({ type: Number }) nodeFontSizeMultiplier: number = 1;
  @property({ type: Number }) nodeSizeMultiplier: number = 1;
  @property({ type: Number }) linkWidthMultiplier: number = 2;
  @property({ type: Number }) labelMaxLength: number = DEFAULT_LABEL_MAX_LENGTH;
  @property({ type: String }) animateLinks: LinkAnimation = 'forward';
  @property({ type: Array }) groups: GroupRule[] = [];
  @property({ type: Number }) maxFitZoom: number | null = null;
  @property({ type: Number }) minTapSize: number | null = null;

  private renderState = {
    nodeInfo: {} as VisibleGraph['nodeInfo'],
    data: { nodes: [] as { id: string }[], links: [] as GraphModelLink[] },
    graphStates: null as GraphStates | null,
    style: {} as ResolvedStyle,
    forces: {} as Forces,
    nodeFontSizeMultiplier: 1,
    nodeSizeMultiplier: 1,
    linkWidthMultiplier: 2,
    labelMaxLength: DEFAULT_LABEL_MAX_LENGTH,
    labelByNodeId: {} as Record<string, string>,
    animateLinks: 'forward' as LinkAnimation,
    colorMode: 'type' as 'none' | 'directory' | 'type',
    groups: [] as GroupRule[],
  };

  private _rebuildLabelCache() {
    const labels: Record<string, string> = {};
    for (const info of Object.values(this.renderState.nodeInfo)) {
      labels[info.id] = truncateLabel(
        info.title,
        this.renderState.labelMaxLength
      );
    }
    this.renderState.labelByNodeId = labels;
  }

  private readonly getNodeLabelOpacity = scaleLinear()
    .domain([1.2, 2.0])
    .range([0, 1])
    .clamp(true);

  private graphInstance: ReturnType<ReturnType<typeof ForceGraph>> | null =
    null;
  private readonly painter = new Painter();
  private firstGraphLoad = true;
  private layoutSettled = false;
  private pendingFitDuration: number | null = null;
  private readonly onLayoutSettled = () => {
    this.layoutSettled = true;
    if (this.pendingFitDuration !== null) {
      this.zoomToFit(this.pendingFitDuration);
      this.pendingFitDuration = null;
    }
  };
  private resizeObserver: ResizeObserver | null = null;
  private readonly onResize = () => this.resizeGraphToViewport();

  // A link with no particles lets force-graph stop repainting once nothing
  // moves.
  private readonly particlesOnLink = (link: GraphModelLink) =>
    this.renderState.animateLinks !== 'off' &&
    this.renderState.graphStates?.linkStates.get(
      GraphModelLink.getKey(link)
    ) === 'highlighted'
      ? 1
      : 0;

  private readonly paintNode = (
    node: any,
    ctx: CanvasRenderingContext2D,
    globalScale: number
  ) => {
    const info = this.renderState.nodeInfo[node.id];
    if (!info) return;

    const radius = getNodeRadius(
      info,
      this.renderState.style,
      this.renderState.nodeSizeMultiplier
    );
    const { shape = 'circle', outline } =
      this.renderState.style.nodeStyle[info.type] ?? {};
    const state =
      this.renderState.graphStates?.nodeStates.get(node.id) ?? 'regular';
    const { fill, border } = getNodeFillAndBorder(
      info,
      state,
      this.renderState.style,
      this.renderState.colorMode,
      this.renderState.groups
    );
    const fontSize = computeLabelFontSize(
      this.renderState.style.fontSize,
      this.renderState.nodeFontSizeMultiplier
    );
    const opacity = computeLabelOpacity(
      state,
      globalScale,
      fill.opacity,
      scale => this.getNodeLabelOpacity(scale),
      this.labels
    );

    const textColor = getNodeLabelColor(
      fill,
      state,
      opacity,
      this.renderState.style
    );

    const labelPosition = graphPointToViewport(
      ctx.getTransform(),
      node.x,
      node.y + getShapeExtent(shape, radius) + 1,
      window.devicePixelRatio || 1
    );

    if (outline) {
      const background = rgb(this.renderState.style.background).copy({
        opacity: fill.opacity,
      }) as RGBColor;
      this.painter.outlinedNode(
        node.x,
        node.y,
        radius,
        shape,
        fill,
        background,
        outline === 'dashed'
      );
    } else {
      this.painter.node(node.x, node.y, radius, shape, fill, border);
    }
    this.painter.screenText(
      this.renderState.labelByNodeId[node.id] ?? info.title,
      labelPosition.x,
      labelPosition.y,
      fontSize,
      this.renderState.style.fontFamily,
      textColor as any
    );
  };

  private readonly paintHitArea = (
    node: any,
    color: string,
    ctx: CanvasRenderingContext2D,
    globalScale: number
  ) => {
    const info = this.renderState.nodeInfo[node.id];
    if (!info) return;
    const radius = getNodeRadius(
      info,
      this.renderState.style,
      this.renderState.nodeSizeMultiplier
    );
    const shape =
      this.renderState.style.nodeStyle[info.type]?.shape ?? 'circle';
    ctx.fillStyle = color;
    ctx.beginPath();
    traceShape(ctx, shape, node.x, node.y, radius);
    ctx.fill();
    if (this.minTapSize) {
      ctx.beginPath();
      traceShape(
        ctx,
        'circle',
        node.x,
        node.y,
        this.minTapSize / 2 / globalScale
      );
      ctx.fill();
    }
  };

  render() {
    return html`<div id="canvas-container"></div>`;
  }

  firstUpdated() {
    const container = this.shadowRoot!.getElementById(
      'canvas-container'
    ) as HTMLDivElement;
    container.addEventListener('mouseleave', () => {
      this._emit('canvas-node-hover', null);
    });

    this.graphInstance = ForceGraph()(container)
      .graphData(this.renderState.data as any)
      .backgroundColor(this.renderState.style.background || '#202020')
      .linkHoverPrecision(8)
      .d3Force('x', forceX())
      .d3Force('y', forceY())
      .d3Force(
        'collide',
        forceCollide(
          4 /* default nodeRelSize */ * this.renderState.forces.collide || 8
        )
      )
      .d3Force(
        'charge',
        forceManyBody().strength(-(this.renderState.forces.repel || 30))
      )
      .d3Force(
        'link',
        forceLink(this.renderState.data.links as any).distance(
          this.renderState.forces.link || 30
        )
      )
      .d3VelocityDecay(1 - (this.renderState.forces.velocityDecay ?? 0.4))
      .linkWidth(
        () =>
          this.renderState.style.lineWidth *
          this.renderState.linkWidthMultiplier
      )
      .linkDirectionalParticles(this.particlesOnLink as any)
      .linkDirectionalParticleSpeed(
        this.renderState.animateLinks === 'reverse' ? -0.004 : 0.004
      )
      .linkDirectionalParticleWidth(() => this.renderState.style.particleWidth)
      .onEngineStop(this.onLayoutSettled)
      .nodeCanvasObject(this.paintNode)
      .onRenderFramePost((ctx: CanvasRenderingContext2D) => {
        this.painter.paint(ctx);
      })
      .linkColor((link: any) => {
        const graphLink = link as GraphModelLink;
        const key = GraphModelLink.getKey(graphLink);
        const state =
          this.renderState.graphStates?.linkStates.get(key) ?? 'regular';
        const srcInfo =
          this.renderState.nodeInfo[GraphModelLink.getNodeId(graphLink.source)];
        const tgtInfo =
          this.renderState.nodeInfo[GraphModelLink.getNodeId(graphLink.target)];
        return getLinkColor(
          state,
          srcInfo?.type ?? 'note',
          tgtInfo?.type ?? 'note',
          this.renderState.style
        );
      })
      .nodePointerAreaPaint(this.paintHitArea)
      .onNodeHover((node: any) => {
        const nodeId = node?.id ?? null;
        this._emit('canvas-node-hover', nodeId);
        container.style.cursor = node ? 'pointer' : 'default';
      })
      .onNodeClick((node: any, event: MouseEvent) => {
        this._emit('canvas-node-click', {
          nodeId: node.id,
          append: event.getModifierState('Shift'),
        });
      })
      .onBackgroundClick((event: MouseEvent) => {
        this._emit('canvas-background-click', {
          append: event.getModifierState('Shift'),
        });
      });

    this.resizeGraphToViewport();
    if ('ResizeObserver' in window) {
      this.resizeObserver = new ResizeObserver(() =>
        this.resizeGraphToViewport()
      );
      this.resizeObserver.observe(this);
    }
    window.addEventListener('resize', this.onResize);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('resize', this.onResize);
    (this.graphInstance as any)?._destructor?.();
  }

  updated(changed: Map<string, unknown>) {
    if (changed.has('style')) {
      this.renderState.style = this.style;
      this.renderState.colorMode = this.style.colorMode;
      this.graphInstance?.backgroundColor(this.style.background);
    }

    if (changed.has('graphStates')) {
      this.renderState.graphStates = this.graphStates;
    }

    if (changed.has('forces')) {
      this.renderState.forces = this.forces;
      if (this.graphInstance) {
        (this.graphInstance.d3Force('collide') as any)?.radius(
          this.graphInstance.nodeRelSize() * this.forces.collide
        );
        (this.graphInstance.d3Force('charge') as any)?.strength(
          -this.forces.repel
        );
        (this.graphInstance.d3Force('link') as any)?.distance(this.forces.link);
        this.graphInstance.d3VelocityDecay(1 - this.forces.velocityDecay);
        this.graphInstance.d3ReheatSimulation();
        this.layoutSettled = false;
      }
    }

    if (changed.has('groups')) {
      this.renderState.groups = this.groups;
    }

    if (changed.has('labels')) {
      if (typeof this.labels === 'object') {
        const invertedValue = 3 - this.labels.fade;
        this.getNodeLabelOpacity.domain([invertedValue, invertedValue + 0.8]);
      }
    }

    if (changed.has('nodeFontSizeMultiplier')) {
      this.renderState.nodeFontSizeMultiplier = this.nodeFontSizeMultiplier;
    }

    if (changed.has('nodeSizeMultiplier')) {
      this.renderState.nodeSizeMultiplier = this.nodeSizeMultiplier;
    }

    if (changed.has('linkWidthMultiplier')) {
      this.renderState.linkWidthMultiplier = this.linkWidthMultiplier;
      this.graphInstance?.linkWidth(
        () =>
          this.renderState.style.lineWidth *
          this.renderState.linkWidthMultiplier
      );
    }

    if (changed.has('labelMaxLength')) {
      this.renderState.labelMaxLength = this.labelMaxLength;
    }

    if (changed.has('animateLinks')) {
      this.renderState.animateLinks = this.animateLinks;
      this.graphInstance?.linkDirectionalParticleSpeed(
        this.animateLinks === 'reverse' ? -0.004 : 0.004
      );
    }

    if (changed.has('visibleGraph')) {
      const nextGraph: VisibleGraph = this.visibleGraph ?? {
        nodeInfo: {},
        nodes: [],
        links: [],
      };
      this.renderState.nodeInfo = nextGraph.nodeInfo;
      this._updateGraphData(nextGraph);
    }

    if (changed.has('visibleGraph') || changed.has('labelMaxLength')) {
      this._rebuildLabelCache();
    }

    if (
      changed.has('visibleGraph') &&
      this.visibleGraph &&
      this.firstGraphLoad &&
      this.graphInstance
    ) {
      this.firstGraphLoad = false;
      this.graphInstance.zoom(this.graphInstance.zoom() * 1.5);
      this.graphInstance.cooldownTicks(100);
      this.fitWhenSettled();
    }

    if (changed.has('graphStates') || changed.has('animateLinks')) {
      this.graphInstance?.linkDirectionalParticles(this.particlesOnLink as any);
    }
    // force-graph repaints by itself only while something moves; re-setting
    // the node painter is how a change it can't see asks for a frame.
    this.graphInstance?.nodeCanvasObject(this.paintNode);
  }

  /** Fits the graph into view once its layout has settled, or now if it has. */
  fitWhenSettled(duration = 500) {
    if (this.layoutSettled) {
      this.zoomToFit(duration);
    } else {
      this.pendingFitDuration = duration;
    }
  }

  /** Centers the viewport on a currently visible node. */
  centerOnNode(nodeId: string, zoom?: number, duration = 300) {
    if (!this.graphInstance) return;
    const nodes = this.graphInstance.graphData().nodes as any[];
    const node = nodes.find(n => n.id === nodeId);
    if (!node) return;
    this.graphInstance.centerAt(node.x, node.y, duration);
    if (zoom !== undefined) {
      this.graphInstance.zoom(zoom, duration);
    }
  }

  zoomToFit(duration = 500) {
    if (!this.graphInstance) return;
    if (this.maxFitZoom == null) {
      this.graphInstance.zoomToFit(duration);
      return;
    }

    const graphInstance = this.graphInstance as any;
    const bounds = graphInstance.getGraphBbox?.() as GraphBounds | null;
    if (!bounds) return;

    const center = {
      x: (bounds.x[0] + bounds.x[1]) / 2,
      y: (bounds.y[0] + bounds.y[1]) / 2,
    };
    const viewport = measureGraphViewport(this, {
      width: window.innerWidth,
      height: window.innerHeight,
    });
    const zoom = computeFitZoom(bounds, viewport, 10, this.maxFitZoom);

    this.graphInstance.centerAt(center.x, center.y, duration);
    this.graphInstance.zoom(zoom, duration);
  }

  zoom(zoom: number, duration = 300) {
    this.graphInstance?.zoom(zoom, duration);
  }

  private resizeGraphToViewport() {
    if (!this.graphInstance) return;
    const { width, height } = measureGraphViewport(this, {
      width: window.innerWidth,
      height: window.innerHeight,
    });
    if (width <= 0 || height <= 0) return;
    this.graphInstance.width(width).height(height);
  }

  private _updateGraphData(visibleGraph: VisibleGraph) {
    if (!this.graphInstance) return;
    this.layoutSettled = false;

    const nodeIdsToAdd = new Set(visibleGraph.nodes.map(node => node.id));
    const nodeIdsToRemove = new Set<string>();

    for (const node of this.renderState.data.nodes) {
      if (nodeIdsToAdd.has(node.id)) {
        nodeIdsToAdd.delete(node.id);
      } else {
        nodeIdsToRemove.add(node.id);
      }
    }

    for (const id of nodeIdsToRemove) {
      const idx = this.renderState.data.nodes.findIndex(node => node.id === id);
      if (idx !== -1) this.renderState.data.nodes.splice(idx, 1);
    }
    for (const id of nodeIdsToAdd) {
      this.renderState.data.nodes.push({ id });
    }

    this.renderState.data.links = visibleGraph.links.map(link => ({ ...link }));
    this.graphInstance.graphData(this.renderState.data as any);
  }

  private _emit(eventName: string, detail: unknown) {
    this.dispatchEvent(
      new CustomEvent(eventName, { detail, bubbles: true, composed: true })
    );
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'foam-graph-canvas': GraphCanvas;
  }
}

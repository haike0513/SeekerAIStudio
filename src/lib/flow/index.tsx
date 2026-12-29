/**
 * 内置轻量 SolidJS 2.0 流程图组件库（替代未适配 Solid 2 的 @ensolid/solidflow）
 */

import { createSignal, For, Show, type Component } from "solid-js";
import type { JSX } from "@solidjs/web";

export interface XYPosition {
  x: number;
  y: number;
}

export interface Node<T extends Record<string, any> = Record<string, any>> {
  id: string;
  type?: string;
  position: XYPosition;
  data: T;
  selected?: boolean;
  dragging?: boolean;
  width?: number;
  height?: number;
  style?: JSX.CSSProperties;
  class?: string;
}

export interface Edge<T extends Record<string, any> = Record<string, any>> {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string;
  animated?: boolean;
  type?: string;
  data?: T;
  selected?: boolean;
  style?: JSX.CSSProperties;
}

export interface Connection {
  source: string | null;
  target: string | null;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

export type NodeChange =
  | { type: "position"; id: string; position?: XYPosition; dragging?: boolean }
  | { type: "select"; id: string; selected: boolean }
  | { type: "remove"; id: string }
  | { type: "add"; item: Node }
  | { type: "reset"; item: Node };

export type EdgeChange =
  | { type: "select"; id: string; selected: boolean }
  | { type: "remove"; id: string }
  | { type: "add"; item: Edge };

export interface NodeComponentProps<T extends Record<string, any> = Record<string, any>> {
  id: string;
  node: Node<T>;
  data: T;
  selected?: boolean;
  type?: string;
}

export interface FlowInstance {
  fitView: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  setViewport: (viewport: { x: number; y: number; zoom: number }) => void;
  getViewport: () => { x: number; y: number; zoom: number };
  screenToFlowPosition: (pos: XYPosition) => XYPosition;
}

export function addEdge(edgeParams: Edge | Connection, edges: Edge[]): Edge[] {
  if (!edgeParams.source || !edgeParams.target) return edges;
  const id =
    "id" in edgeParams && edgeParams.id
      ? edgeParams.id
      : `e-${edgeParams.source}-${edgeParams.target}-${Date.now()}`;
  if (edges.some((e) => e.source === edgeParams.source && e.target === edgeParams.target)) {
    return edges;
  }
  return [
    ...edges,
    {
      ...edgeParams,
      id,
      source: edgeParams.source,
      target: edgeParams.target,
    },
  ];
}

export function applyNodeChanges(changes: NodeChange[], nodes: Node[]): Node[] {
  let next = [...nodes];
  for (const change of changes) {
    if (change.type === "position" && change.position) {
      next = next.map((n) =>
        n.id === change.id
          ? { ...n, position: change.position!, dragging: change.dragging }
          : n
      );
    } else if (change.type === "select") {
      next = next.map((n) => (n.id === change.id ? { ...n, selected: change.selected } : n));
    } else if (change.type === "remove") {
      next = next.filter((n) => n.id !== change.id);
    } else if (change.type === "add") {
      next.push(change.item);
    }
  }
  return next;
}

export function applyEdgeChanges(changes: EdgeChange[], edges: Edge[]): Edge[] {
  let next = [...edges];
  for (const change of changes) {
    if (change.type === "select") {
      next = next.map((e) => (e.id === change.id ? { ...e, selected: change.selected } : e));
    } else if (change.type === "remove") {
      next = next.filter((e) => e.id !== change.id);
    } else if (change.type === "add") {
      next.push(change.item);
    }
  }
  return next;
}

export const Handle: Component<{
  type: "source" | "target";
  position?: "left" | "right" | "top" | "bottom";
  id?: string;
  class?: string;
  style?: JSX.CSSProperties;
}> = (props) => {
  const posClass = () => {
    switch (props.position) {
      case "left":
        return "-left-1.5 top-1/2 -translate-y-1/2";
      case "right":
        return "-right-1.5 top-1/2 -translate-y-1/2";
      case "top":
        return "left-1/2 -top-1.5 -translate-x-1/2";
      case "bottom":
        return "left-1/2 -bottom-1.5 -translate-x-1/2";
      default:
        return props.type === "target"
          ? "-left-1.5 top-1/2 -translate-y-1/2"
          : "-right-1.5 top-1/2 -translate-y-1/2";
    }
  };

  return (
    <div
      data-handle-type={props.type}
      data-handle-id={props.id}
      class={`absolute w-3 h-3 rounded-full border-2 border-background bg-primary transition-transform hover:scale-125 ${posClass()} ${props.class || ""}`}
      style={props.style}
    />
  );
};

export const Panel: Component<{
  position?:
    | "top-left"
    | "top-center"
    | "top-right"
    | "bottom-left"
    | "bottom-center"
    | "bottom-right";
  class?: string;
  children?: JSX.Element;
}> = (props) => {
  const posClass = () => {
    switch (props.position) {
      case "top-right":
        return "top-3 right-3";
      case "top-center":
        return "top-3 left-1/2 -translate-x-1/2";
      case "bottom-left":
        return "bottom-3 left-3";
      case "bottom-center":
        return "bottom-3 left-1/2 -translate-x-1/2";
      case "bottom-right":
        return "bottom-3 right-3";
      default:
        return "top-3 left-3";
    }
  };

  return <div class={`absolute z-20 ${posClass()} ${props.class || ""}`}>{props.children}</div>;
};

export const Controls: Component<{
  class?: string;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onFitView?: () => void;
}> = (props) => {
  return (
    <div
      class={`absolute bottom-3 left-3 z-20 flex flex-col gap-1 rounded-md border bg-background/95 p-1 shadow-sm backdrop-blur ${props.class || ""}`}
    >
      <button
        type="button"
        class="h-7 w-7 rounded text-sm hover:bg-muted"
        title="放大"
        onClick={() => props.onZoomIn?.()}
      >
        +
      </button>
      <button
        type="button"
        class="h-7 w-7 rounded text-sm hover:bg-muted"
        title="缩小"
        onClick={() => props.onZoomOut?.()}
      >
        −
      </button>
      <button
        type="button"
        class="h-7 w-7 rounded text-xs hover:bg-muted"
        title="重置视图"
        onClick={() => props.onFitView?.()}
      >
        ⌖
      </button>
    </div>
  );
};

export interface FlowProps {
  nodes: Node[];
  edges: Edge[];
  nodeTypes?: Record<string, Component<NodeComponentProps<any>>>;
  onNodesChange?: (changes: NodeChange[]) => void;
  onEdgesChange?: (changes: EdgeChange[]) => void;
  onConnect?: (connection: Connection) => void;
  onNodeClick?: (event: MouseEvent, node: Node) => void;
  onPaneClick?: (event: MouseEvent) => void;
  locked?: boolean;
  onDragOver?: (event: DragEvent) => void;
  onDrop?: (event: DragEvent) => void;
  onInit?: (instance: FlowInstance) => void;
  fitView?: boolean;
  class?: string;
  children?: JSX.Element;
}

export const Flow: Component<FlowProps> = (props) => {
  const [viewport, setViewport] = createSignal({ x: 0, y: 0, zoom: 1 });
  const [draggingNode, setDraggingNode] = createSignal<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const [panning, setPanning] = createSignal<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  let containerRef: HTMLDivElement | undefined;

  const instance: FlowInstance = {
    fitView: () => setViewport({ x: 40, y: 40, zoom: 1 }),
    zoomIn: () => setViewport((v) => ({ ...v, zoom: Math.min(2, v.zoom + 0.15) })),
    zoomOut: () => setViewport((v) => ({ ...v, zoom: Math.max(0.4, v.zoom - 0.15) })),
    setViewport: (vp) => setViewport(vp),
    getViewport: () => viewport(),
    screenToFlowPosition: (pos) => {
      const rect = containerRef?.getBoundingClientRect();
      const vp = viewport();
      return {
        x: (pos.x - (rect?.left || 0) - vp.x) / vp.zoom,
        y: (pos.y - (rect?.top || 0) - vp.y) / vp.zoom,
      };
    },
  };

  if (props.onInit) {
    queueMicrotask(() => props.onInit?.(instance));
  }

  const handleMouseMove = (e: MouseEvent) => {
    const dn = draggingNode();
    if (dn) {
      const zoom = viewport().zoom;
      const dx = (e.clientX - dn.startX) / zoom;
      const dy = (e.clientY - dn.startY) / zoom;
      props.onNodesChange?.([
        {
          type: "position",
          id: dn.id,
          position: { x: dn.origX + dx, y: dn.origY + dy },
          dragging: true,
        },
      ]);
      return;
    }

    const p = panning();
    if (p) {
      setViewport((v) => ({
        ...v,
        x: p.origX + (e.clientX - p.startX),
        y: p.origY + (e.clientY - p.startY),
      }));
    }
  };

  const handleMouseUp = () => {
    setDraggingNode(null);
    setPanning(null);
  };

  const handleWheel = (e: WheelEvent) => {
    if (props.locked) return;
    if (!e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      setViewport(v => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      return;
    }
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    setViewport((v) => ({
      ...v,
      zoom: Math.min(2, Math.max(0.4, v.zoom + delta)),
    }));
  };

  const getNodeCenter = (id: string) => {
    const n = props.nodes.find((item) => item.id === id);
    if (!n) return { x: 0, y: 0 };
    return {
      x: n.position.x + (n.width ?? 180) / 2,
      y: n.position.y + (n.height ?? 64) / 2,
    };
  };

  return (
    <div
      ref={containerRef}
      onDragOver={e => { if (!props.locked) props.onDragOver?.(e); }}
      onDrop={e => { if (!props.locked) props.onDrop?.(e); }}
      class={`relative h-full w-full overflow-hidden bg-muted/20 select-none ${props.class || ""}`}
      style={{
        "background-image":
          "radial-gradient(circle, color-mix(in srgb, currentColor 18%, transparent) 1px, transparent 1px)",
        "background-size": `${20 * viewport().zoom}px ${20 * viewport().zoom}px`,
        "background-position": `${viewport().x}px ${viewport().y}px`,
      }}
      onMouseDown={(e) => {
        if (!props.locked && e.target === e.currentTarget) {
          props.onPaneClick?.(e);
          setPanning({
            startX: e.clientX,
            startY: e.clientY,
            origX: viewport().x,
            origY: viewport().y,
          });
        }
      }}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onWheel={handleWheel}
    >
      <div
        class="absolute inset-0 origin-top-left"
        style={{
          transform: `translate(${viewport().x}px, ${viewport().y}px) scale(${viewport().zoom})`,
        }}
      >
        {/* 连线层 */}
        <svg class="pointer-events-none absolute inset-0 overflow-visible h-full w-full">
          <For each={props.edges}>
            {(edge) => {
              const s = () => getNodeCenter(edge.source);
              const t = () => getNodeCenter(edge.target);
              const path = () => {
                const start = s();
                const end = t();
                const cx = (start.x + end.x) / 2;
                return `M ${start.x} ${start.y} C ${cx} ${start.y}, ${cx} ${end.y}, ${end.x} ${end.y}`;
              };
              return (
                <path
                  d={path()}
                  fill="none"
                  stroke="currentColor"
                  stroke-opacity="0.45"
                  stroke-width="2"
                />
              );
            }}
          </For>
        </svg>

        {/* 节点层 */}
        <For each={props.nodes}>
          {(node) => {
            const CustomNode = () => (node.type ? props.nodeTypes?.[node.type] : undefined);
            return (
              <div
                class="absolute cursor-grab active:cursor-grabbing"
                style={{
                  left: `${node.position.x}px`,
                  top: `${node.position.y}px`,
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  if (props.locked) return;
                  setDraggingNode({
                    id: node.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: node.position.x,
                    origY: node.position.y,
                  });
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!props.locked) props.onNodeClick?.(e, node);
                }}
              >
                <Show
                  when={CustomNode()}
                  fallback={
                    <div class="min-w-[160px] rounded-lg border bg-card px-3 py-2 text-sm shadow-sm">
                      {String(node.data?.label || node.id)}
                    </div>
                  }
                >
                  {(Comp) => {
                    const RenderComp = Comp();
                    return (
                      <RenderComp
                        id={node.id}
                        node={node}
                        data={node.data}
                        selected={node.selected}
                        type={node.type}
                      />
                    );
                  }}
                </Show>
              </div>
            );
          }}
        </For>
      </div>

      {props.children}
    </div>
  );
};

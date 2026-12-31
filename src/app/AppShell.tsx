import { createProject } from "../model/document";
import { chooseAppearance, useAppearance } from "./appearance";
import { ProjectDashboard } from "./ProjectDashboard";
import { isInk, type Ink } from "../model/drawing";
import type { StrokeStyle } from "../editor/canvas/DrawingSurface";
import { Check, ChevronLeft, ChevronRight, ClipboardCheck, FileStack, Focus, FolderOpen, History, Maximize2, MessageCircle, Minimize2, Minus, Moon, PanelLeftClose, PanelRightClose, PanelRightOpen, Play, Plus, Redo2, SlidersHorizontal, Sparkles, Sun, Undo2, X } from "lucide-react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { pageName } from "../model/names";
import { SlidePreview } from "../editor/panels/SlidePreview";
import { BackupPreview } from "../editor/panels/BackupPreview";
import { Fragment, lazy, Suspense, useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { ShareMenu } from "../editor/panels/ShareMenu";
import { Inspector, PrototypeInspector } from "../editor/panels/Inspector";
import type { LibraryTab } from "../editor/panels/Library";
import { FigmaLeftSidebar } from "../editor/panels/WorkspacePanel";
import { FigmaToolbar } from "./FigmaToolbar";
import { ZoomControl } from "./ZoomControl";
import { ProjectTextDialog } from "../editor/panels/ProjectTextDialog";
import { ProjectFontLoader, ProjectFontsDialog } from "../editor/panels/ProjectFonts";
import type { ProductionTool } from "../editor/panels/ProductionTools";
import { PublishReview } from "../editor/panels/ReviewSharing";
import { ingestImage, ingestVideo } from "../lib/image-ingest";
import { downloadBlob, slugify } from "../lib/download";
import { captureProjectAssets, deleteStoredProject, readStoredProject, type SaveConflict, loadAsset, loadProjects, projectAssetIds, saveProject, saveSnapshot } from "../lib/idb";
import { assetSource } from "../lib/asset-source";

import type { Project, PrototypeTransition } from "../model/types";
import { activeSlide, useEditorStore } from "../model/store";
import { Button, Input, Modal } from "./ui";
import { Keyboard } from "./Keyboard";
import { ShortcutsModal } from "./ShortcutsModal";
import { HistoryPanel } from "../editor/panels/HistoryPanel";
import { BoardView } from "../editor/canvas/BoardView";
import { CommandPalette, type PaletteCommand } from "./CommandPalette";
import { CommentsPanel } from "../editor/panels/CommentsPanel";
import { MockupPreview, type MockupKind } from "../editor/canvas/MockupPreview";
import { getStudioStage } from "../editor/canvas/stage-ref";
import { readStoredValue, writeStoredValue } from "../lib/safe-storage";
import { isProjectDocument } from "../model/validation";

const AssistantPanel = lazy(() => import("../editor/panels/AssistantPanel").then(module => ({ default: module.AssistantPanel })));
const Library = lazy(() => import("../editor/panels/Library").then(module => ({ default: module.Library })));
const ReviewPanel = lazy(() => import("../editor/panels/ReviewPanel").then(module => ({ default: module.ReviewPanel })));
const ProductionTools = lazy(() => import("../editor/panels/ProductionTools").then(module => ({ default: module.ProductionTools })));
const CollaborationPanel = lazy(() => import("../collab/CollaborationPanel").then((module) => ({ default: module.CollaborationPanel })));
const StageCanvas = lazy(() => import("../editor/canvas/StageCanvas").then((module) => ({ default: module.StageCanvas })));
type WorkspacePanelId = "file" | "assets" | "assistant";
type PanelSide = "left" | "right";
type WorkspacePanelPreferences = {
  leftWidth: number;
  rightWidth: number;
  leftOpen: boolean;
  rightOpen: boolean;
};
const PANEL_PREFERENCES_KEY = "cardcraft:workspace-panel-preferences:v1";
const MAX_PROJECT_FILE_BYTES = 250 * 1024 * 1024;

const PANEL_LIMITS = {
  left: { min: 200, max: 440, default: 256 },
  right: { min: 240, max: 480, default: 280 },
} as const;

function readWorkspacePanelPreferences(): WorkspacePanelPreferences {
  const compactViewport = typeof window !== "undefined" && window.innerWidth <= 900;
  const defaults = {
    leftWidth: PANEL_LIMITS.left.default,
    rightWidth: typeof window !== "undefined" && window.innerWidth < 1280 ? 288 : PANEL_LIMITS.right.default,
    leftOpen: !compactViewport,
    rightOpen: !compactViewport,
  };
  try {
    const saved = readStoredValue(PANEL_PREFERENCES_KEY);
    if (!saved) return defaults;
    const value: unknown = JSON.parse(saved);
    if (!value || typeof value !== "object") return defaults;
    const preferences = value as Partial<WorkspacePanelPreferences>;
    return {
      leftWidth: typeof preferences.leftWidth === "number" ? Math.min(PANEL_LIMITS.left.max, Math.max(PANEL_LIMITS.left.min, preferences.leftWidth)) : defaults.leftWidth,
      rightWidth: typeof preferences.rightWidth === "number" ? Math.min(PANEL_LIMITS.right.max, Math.max(PANEL_LIMITS.right.min, preferences.rightWidth)) : defaults.rightWidth,
      leftOpen: compactViewport ? false : typeof preferences.leftOpen === "boolean" ? preferences.leftOpen : defaults.leftOpen,
      rightOpen: compactViewport ? false : typeof preferences.rightOpen === "boolean" ? preferences.rightOpen : defaults.rightOpen,
    };
  } catch {
    return defaults;
  }
}

function PanelResizeHandle({ side, width, onResize }: { side: PanelSide; width: number; onResize: (width: number) => void }) {
  const dragStart = useRef<{ x: number; width: number } | null>(null);
  const limits = PANEL_LIMITS[side];
  const changeWidth = (nextWidth: number) => onResize(Math.min(limits.max, Math.max(limits.min, nextWidth)));
  return <div
    role="separator"
    aria-label={`Resize ${side} panel`}
    aria-orientation="vertical"
    aria-valuemin={limits.min}
    aria-valuemax={limits.max}
    aria-valuenow={Math.round(width)}
    tabIndex={0}
    title="Drag to resize · Double-click to reset"
    onPointerDown={(event) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      dragStart.current = { x: event.clientX, width };
    }}
    onPointerMove={(event) => {
      if (!dragStart.current) return;
      const direction = side === "left" ? 1 : -1;
      changeWidth(dragStart.current.width + (event.clientX - dragStart.current.x) * direction);
    }}
    onPointerUp={() => { dragStart.current = null; }}
    onPointerCancel={() => { dragStart.current = null; }}
    onLostPointerCapture={() => { dragStart.current = null; }}
    onDoubleClick={() => changeWidth(limits.default)}
    onKeyDown={(event) => {
      const direction = side === "left" ? 1 : -1;
      if (event.key === "ArrowRight") { event.preventDefault(); changeWidth(width + 16 * direction); }
      if (event.key === "ArrowLeft") { event.preventDefault(); changeWidth(width - 16 * direction); }
      if (event.key === "Home") { event.preventDefault(); changeWidth(limits.min); }
      if (event.key === "End") { event.preventDefault(); changeWidth(limits.max); }
    }}
    className={`absolute inset-y-0 z-30 w-1.5 touch-none cursor-col-resize outline-none transition-colors duration-150 hover:bg-sky-500/60 focus-visible:bg-sky-500/70 ${side === "left" ? "-right-[3px]" : "-left-[3px]"}`}
  />;
}

const WORKSPACE_TOOLS: { id: WorkspacePanelId; label: string; icon: typeof FileStack }[] = [
  { id: "file", label: "File", icon: FileStack },
  { id: "assets", label: "Assets", icon: FolderOpen },
  { id: "assistant", label: "Assistant", icon: Sparkles },
];

export function AppShell({route}:{route:string}) {
  const hydrate = useEditorStore((s) => s.hydrate);
  const hydrated = useEditorStore((s) => s.hydrated);
  const saveStatus = useEditorStore((s) => s.saveStatus);
  const persist = useEditorStore((s) => s.persist);
  const [conflict, setConflict] = useState<SaveConflict | null>(null);
  useEffect(() => {
    const handle = (event: Event) => {
      const detail = (event as CustomEvent<SaveConflict>).detail;
      if (useEditorStore.getState().project !== detail.original) return;
      setConflict(detail);
      useEditorStore.setState({ project: detail.recovered });
    };
    window.addEventListener("cardcraft:save-conflict", handle);
    return () => window.removeEventListener("cardcraft:save-conflict", handle);
  }, []);
  const hydrationWarning = useEditorStore((s) => s.hydrationWarning);
  const theme = useEditorStore((s) => s.theme);
  const setTheme = useEditorStore((s) => s.setTheme);
  const appearance = useAppearance();
  useEffect(()=>setTheme(appearance),[appearance,setTheme]);
  const name = useEditorStore((s) => s.project.name);
  const setProjectName = useEditorStore((s) => s.setProjectName);
  const cleanView = useEditorStore((s) => s.cleanView);
  const hintDismissed = useEditorStore((s) => s.hintDismissed);
  const dismissHint = useEditorStore((s) => s.dismissHint);
  const placeImage = useEditorStore((s) => s.placeImage);
  const registerAsset = useEditorStore((s) => s.registerAsset);
  const replaceProject = useEditorStore((s) => s.replaceProject);
  const project = useEditorStore((s) => s.project);
  const zoom = useEditorStore((s) => s.zoom);
  const setZoom = useEditorStore((s) => s.setZoom);
  const showShortcuts = useEditorStore((s) => s.showShortcuts);
  const toggleShortcuts = useEditorStore((s) => s.toggleShortcuts);
  const slide = useEditorStore((s) => activeSlide(s));
  const addText = useEditorStore((s) => s.addText);
  const addShape = useEditorStore((s) => s.addShape);
  const [preview, setPreview] = useState(false);
  const [mockupKind, setMockupKind] = useState<MockupKind | "canvas">("canvas");
  const [previewZoom, setPreviewZoom] = useState(1);
  const [previewGuides, setPreviewGuides] = useState(false);
  const [previewCrop, setPreviewCrop] = useState("original");
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewCaptureBusy, setPreviewCaptureBusy] = useState(false);
  const [previewMessage, setPreviewMessage] = useState("");
  const previewTouch = useRef<{ x: number; y: number } | undefined>(undefined);
  const cropRatio = ({ square: 1, feed: 4 / 5, story: 9 / 16, landscape: 16 / 9 } as Record<string, number>)[previewCrop];
  const changePreviewZoom = (direction: -1 | 1) => setPreviewZoom(value => Math.min(3, Math.max(0.5, value + direction * 0.25)));
  const closePreview = () => {
    if (origin.current) {
      const state = useEditorStore.getState();
      if (state.project.slides.some(page => page.id === origin.current?.page)) {
        state.selectSlide(origin.current.page);
        state.selectLayers(origin.current.layers);
      }
      setBoardMode(origin.current.board);
      origin.current = undefined;
    }
    setPreview(false);
    setPreviewPlaying(false);
    setTransitionRequest(undefined);
    useEditorStore.getState().setCleanView(false);
  };
  const [historyOpen, setHistoryOpen] = useState(false);
  const [canvasColor, setCanvasColor] = useState(() => readStoredValue("cardcraft:canvas-color") ?? "");
  const projectsOpen = /^#\/(home|projects|templates|favorites|archive|trash|settings)(\/|$)/.test(route);
  const showEditor = (id = useEditorStore.getState().project.id) => {
    location.hash = "/editor/" + encodeURIComponent(id);
  };
  const [savedProjects, setSavedProjects] = useState<Project[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState("");
  const [pendingImport, setPendingImport] = useState<{ project: Project; assets: Record<string, Blob>; fileName: string; conflict: boolean } | null>(null);
  const [importing, setImporting] = useState(false);
  const [collaborationMounted, setCollaborationMounted] = useState(() => new URLSearchParams(location.search).has("room"));
  const [collaborationOpen, setCollaborationOpen] = useState(() => new URLSearchParams(location.search).has("room"));
  const [activeLeftPanel, setActiveLeftPanel] = useState<WorkspacePanelId>("file");
  const [assetTab, setAssetTab] = useState<LibraryTab>("templates");
  const [assetsMounted, setAssetsMounted] = useState(false);
  const [assistantMounted, setAssistantMounted] = useState(false);
  const [assistantFloating, setAssistantFloating] = useState(false);
  const [assistantMount, setAssistantMount] = useState<HTMLDivElement | null>(null);
  const lastFilePanel = useRef<"file" | "assets">("file");
  const [panelPreferences, setPanelPreferences] = useState(readWorkspacePanelPreferences);
  const { leftOpen: leftPanelOpen, rightOpen: rightPanelOpen, leftWidth: leftPanelWidth, rightWidth: rightPanelWidth } = panelPreferences;
  const [rightPanelTab, setPanelTab] = useState<"design" | "prototype" | "review" | "comments">("design");
  const [inspectorUserMenuOpen, setInspectorUserMenuOpen] = useState(false);
  const [presentMenuOpen, setPresentMenuOpen] = useState(false);
  const inspectorUserMenuRef = useRef<HTMLDivElement>(null);
  const presentMenuRef = useRef<HTMLDivElement>(null);
  const activeTool = useEditorStore((s) => s.activeTool);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const [inkStyles, setInkStyles] = useState<Record<Ink, StrokeStyle>>({
    pen: { weight: 1, color: "#64748b" }, brush: { weight: 16, color: "#64748b" }, pencil: { weight: 3, color: "#64748b" },
  });
  const ink = isInk(activeTool) ? activeTool : "pen";
  const [boardMode, changeMode] = useState(true);
  const [viewport, setViewport] = useState(() => ({ id: project.id, positions: new Map<string, { x: number; y: number }>() }));
  if (viewport.id !== project.id) setViewport({ id: project.id, positions: new Map() });
  const pagePositions = viewport.positions;
  const [boardPan, setBoardPan] = useState({ x: 0, y: 0 });
  const modes = useRef({ board: true, boardZoom: 1, pageZoom: 1 });
  const setBoardMode = useCallback((value: boolean | ((old: boolean) => boolean)) => {
    const m = modes.current;
    const next = typeof value === "function" ? value(m.board) : value;
    if (next === m.board) return;
    const store = useEditorStore.getState();
    m[m.board ? "boardZoom" : "pageZoom"] = store.zoom;
    m.board = next;
    changeMode(next);
    store.setZoom(m[next ? "boardZoom" : "pageZoom"]);
  }, []);
  const origin = useRef<{ board: boolean; page: string; layers: string[] } | undefined>(undefined);
  const [exportSection, setExportSection] = useState<string>();
  const [focusMode, setFocusMode] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [projectTextMode, setProjectTextMode] = useState<"replace" | "rename">();
  const [fontsOpen, setFontsOpen] = useState(false);
  const [productionTool, setProductionTool] = useState<ProductionTool>();
  const [publishReviewOpen, setPublishReviewOpen] = useState(false);
  const [transitionRequest, setTransitionRequest] = useState<{ id: string; transition: PrototypeTransition }>();
  const transitionSurface = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const snapToGrid = useEditorStore((s) => s.snapToGrid);
  const setSnapToGrid = useEditorStore((s) => s.setSnapToGrid);
  const toggleSafeGuides = useEditorStore((s) => s.toggleSafeGuides);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      writeStoredValue(PANEL_PREFERENCES_KEY, JSON.stringify(panelPreferences));
    }, 180);
    return () => window.clearTimeout(timeout);
  }, [panelPreferences]);

  useEffect(() => {
    const closeOverlappingPanels = () => {
      if (window.innerWidth > 900) return;
      setPanelPreferences((current) => current.leftOpen && current.rightOpen ? { ...current, leftOpen: false, rightOpen: false } : current);
    };
    window.addEventListener("resize", closeOverlappingPanels);
    return () => window.removeEventListener("resize", closeOverlappingPanels);
  }, []);

  const setLeftPanelOpen = (open: boolean) => setPanelPreferences((current) => ({ ...current, leftOpen: open, ...(open && window.innerWidth <= 900 ? { rightOpen: false } : {}) }));
  const setRightPanelOpen = (open: boolean) => setPanelPreferences((current) => ({ ...current, rightOpen: open, ...(open && window.innerWidth <= 900 ? { leftOpen: false } : {}) }));
  const setPanelWidth = (side: PanelSide, width: number) => setPanelPreferences((current) => side === "left" ? { ...current, leftWidth: width } : { ...current, rightWidth: width });

  const startPresentation = (kind: MockupKind | "canvas" = "canvas") => {
    const state = useEditorStore.getState();
    origin.current = { board: boardMode, page: state.selectedSlideId, layers: [...state.selectedLayerIds] };
    setMockupKind(kind);
    setPreviewZoom(1);
    setPreviewCrop("original");
    setPreviewGuides(false);
    setPreviewPlaying(false);
    setPreviewMessage("");
    setTransitionRequest(undefined);
    setBoardMode(false);
    setPreview(true);
    useEditorStore.getState().setCleanView(true);
  };

  const prepareCanvasForExport = usePrepareCanvasForExport(boardMode, setBoardMode);

  const focusRail = (panel: WorkspacePanelId) => {
    document.querySelector<HTMLButtonElement>(`[data-workspace-rail="${panel}"]`)?.focus({ preventScroll: true });
  };
  const closeLeftPanel = () => {
    setLeftPanelOpen(false);
    focusRail(activeLeftPanel);
  };
  const openWorkspacePanel = (panel: WorkspacePanelId) => {
    if (panel === "assistant") setAssistantMounted(true);
    else lastFilePanel.current = panel;
    if (panel === "assets") setAssetsMounted(true);
    if (panel === "assistant" && assistantFloating) {
      setFocusMode(false);
      document.querySelector<HTMLElement>('[aria-label="Gemini Assistant"]')?.focus();
      return;
    }
    setFocusMode(false);
    setActiveLeftPanel(panel);
    setLeftPanelOpen(true);
  };
  const selectWorkspacePanel = (panel: WorkspacePanelId) => {
    if (leftPanelOpen && activeLeftPanel === panel) closeLeftPanel();
    else openWorkspacePanel(panel);
  };
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (!leftPanelOpen || focusMode || preview || activeLeftPanel === "assistant" || event.defaultPrevented ||
          event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey ||
          document.querySelector('[role="dialog"][data-state="open"]') ||
          (event.target as HTMLElement | null)?.closest('input,textarea,select,[contenteditable="true"]')) return;
      const input = document.querySelector<HTMLInputElement>(`[data-workspace-panel="${activeLeftPanel}"] [data-workspace-search]`);
      if (input) { event.preventDefault(); input.focus(); }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [activeLeftPanel, focusMode, leftPanelOpen, preview]);

  const commands: PaletteCommand[] = [
    ...WORKSPACE_TOOLS.map(({ id, label }) => ({ id: `panel-${id}`, label: `Open ${label}`, group: "Workspace", run: () => openWorkspacePanel(id) })),
    { id: "add-text", label: "Add text", group: "Insert", run: addText },
    { id: "add-shape", label: "Add shape", group: "Insert", run: addShape },
    { id: "find-replace", label: "Find and replace text", group: "Edit", run: () => setProjectTextMode("replace") },
    { id: "rename-layers", label: "Rename selected layers", group: "Edit", run: () => setProjectTextMode("rename") },
    { id: "project-fonts", label: "Upload and manage project fonts", group: "Project", run: () => setFontsOpen(true) },
    { id: "variables", label: "Design variables", group: "Project", run: () => setProductionTool("variables") },
    { id: "carousel", label: "Carousel editor", group: "Project", run: () => setProductionTool("carousel") },
    { id: "resize-formats", label: "Resize into formats", group: "Project", run: () => setProductionTool("resize") },
    { id: "export-profiles", label: "Batch export profiles", group: "Project", run: () => setProductionTool("export") },
    { id: "generate-csv", label: "Generate pages from CSV or Excel", group: "Project", run: () => setProductionTool("csv") },
    { id: "publish-review", label: "Publish a review", group: "Project", run: () => setPublishReviewOpen(true) },
    { id: "board", label: boardMode ? "Return to page editor" : "Open infinite canvas", group: "View", run: () => setBoardMode((value) => !value) },
    { id: "focus-mode", label: focusMode ? "Exit distraction-free canvas" : "Collapse panels for focus", group: "View", run: () => setFocusMode((value) => !value) },
    { id: "fit", label: "Fit page to workspace", group: "View", run: () => window.dispatchEvent(new Event("cardcraft:fit")) },
    { id: "safe-guides", label: "Toggle safe area guides", group: "View", run: toggleSafeGuides },
    { id: "toggle-left", label: leftPanelOpen ? "Collapse workspace panel" : "Expand workspace panel", group: "View", run: () => setLeftPanelOpen(!leftPanelOpen) },
    { id: "toggle-right", label: rightPanelOpen ? "Collapse Inspector panel" : "Expand Inspector panel", group: "View", run: () => setRightPanelOpen(!rightPanelOpen) },
    { id: "history", label: "Open version history", group: "Project", run: () => setHistoryOpen(true) },
    { id: "save", label: "Save project now", group: "Project", run: persist },
    { id: "preview", label: "Preview design", group: "Project", run: () => startPresentation() },
    { id: "shortcuts", label: "Keyboard shortcuts", group: "Help", run: toggleShortcuts },
  ];

  const setRightPanelTab = (tab: typeof rightPanelTab) => {
    setPanelTab(tab);
    if (tab === "comments") {
      setBoardMode(false);
      setActiveTool("comments");
    } else if (activeTool === "comments") {
      setActiveTool("move");
    }
  };

  const navigatePreview = (direction: -1 | 1) => {
    const state = useEditorStore.getState();
    const currentIndex = state.project.slides.findIndex((item) => item.id === state.selectedSlideId);
    const next = state.project.slides[currentIndex + direction];
    if (next) state.selectSlide(next.id);
  };
  useEffect(() => {
    if (!preview || !previewPlaying || project.slides.length < 2) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const state = useEditorStore.getState();
      const pages = state.project.slides;
      const index = pages.findIndex(page => page.id === state.selectedSlideId);
      const next = pages[(index + 1) % pages.length];
      if (next) state.selectSlide(next.id);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [preview, previewPlaying, project.slides.length]);

  const exportPreviewImage = async () => {
    if (previewCaptureBusy) return;
    const stage = getStudioStage();
    if (!stage) return;
    setPreviewPlaying(false);
    setPreviewCaptureBusy(true);
    setPreviewMessage("");
    try {
      let blob: Blob | null;
      if (mockupKind === "canvas") blob = await stage.toBlob({ pixelRatio: Math.min(2, 4096 / Math.max(1, stage.width(), stage.height())) });
      else {
        const root = transitionSurface.current?.closest<HTMLElement>("[data-preview-capture]");
        if (!root) throw new Error("The mockup is still loading.");
        const { toBlob } = await import("html-to-image");
        blob = await toBlob(root, {
          width: root.offsetWidth, height: root.offsetHeight,
          pixelRatio: 2, skipFonts: true, style: { zoom: "1" },
          filter: node => !(node instanceof Element && node.hasAttribute("data-preview-guide")),
        });
      }
      if (!blob || !blob.size) throw new Error("The preview could not be captured.");
      downloadBlob(blob, `${slugify(project.name)}-${mockupKind}-preview.png`);
      setPreviewMessage("Preview image downloaded.");
    } catch (error) {
      setPreviewMessage(error instanceof Error ? error.message : "The preview could not be captured.");
    } finally {
      setPreviewCaptureBusy(false);
    }
  };
  useEffect(() => {
    if (!preview || !transitionRequest || transitionRequest.id !== slide?.id || !transitionSurface.current ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { type, duration, easing } = transitionRequest.transition;
    const animation = transitionSurface.current.animate(type === "slide"
      ? [{ opacity: 0, transform: "translateX(5%)" }, { opacity: 1, transform: "translateX(0)" }]
      : [{ opacity: 0 }, { opacity: 1 }], { duration, easing });
    return () => animation.cancel();
  }, [preview, slide?.id, transitionRequest]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || document.querySelector('[role="dialog"][data-state="open"]')) return;
      const target = event.target as HTMLElement | null;
      if (!useEditorStore.getState().cleanView && !target?.closest('input,textarea,select,[contenteditable="true"],[role="menu"]')) {
        const key = event.key.toLowerCase();
        if ((event.ctrlKey || event.metaKey) && event.shiftKey && key === "k") {
          event.preventDefault(); imageInputRef.current?.click(); return;
        }
        if (!event.ctrlKey && !event.metaKey && !event.altKey) {
          const tool = event.shiftKey ? ({ l: "arrow", p: "pencil" } as const)[key as "l" | "p"]
            : ({ l: "line", r: "rect", o: "ellipse", p: "pen", b: "brush" } as const)[key as "l" | "r" | "o" | "p" | "b"];
          if (tool) { event.preventDefault(); setActiveTool(tool); setBoardMode(false); return; }
        }
      }
      if (!useEditorStore.getState().cleanView && !target?.closest('input,textarea,select,[contenteditable="true"],[role="menu"]') && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
        const key = event.key.toLowerCase();
        if (key === "h") {
          event.preventDefault();
          setActiveTool("hand");
          return;
        }
        if (key === "c" || key === "f" || key === "a" || key === "v") {
          event.preventDefault();
          setBoardMode(false);
          if (key === "c") {
            setPanelTab("comments");
            setRightPanelOpen(true);
          }
          setActiveTool(key === "c" ? "comments" : key === "v" ? "move" : "frame");
          return;
        }
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setActiveTool, setBoardMode]);

  useEffect(() => {
    const onFocusShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || !(event.code === "Backslash" || event.key === "|" || event.key === "\\")) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "")) return;
      event.preventDefault();
      setFocusMode((value) => !value);
    };
    window.addEventListener("keydown", onFocusShortcut);
    return () => window.removeEventListener("keydown", onFocusShortcut);
  }, []);

  useEffect(() => {
    if (!inspectorUserMenuOpen && !presentMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!inspectorUserMenuRef.current?.contains(target)) setInspectorUserMenuOpen(false);
      if (!presentMenuRef.current?.contains(target)) setPresentMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setInspectorUserMenuOpen(false);
      setPresentMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [inspectorUserMenuOpen, presentMenuOpen]);

  const exitPreview = useEffectEvent(closePreview);
  useEffect(() => {
    if (!preview) return;
    const onPreviewKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "")) return;
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
          document.querySelector('[role="dialog"][data-state="open"]')) return;
      if (event.key === "Escape") exitPreview();
      else if (event.key === "+" || event.key === "=") changePreviewZoom(1);
      else if (event.key === "-") changePreviewZoom(-1);
      else if (event.key === "0") setPreviewZoom(1);
      else if ((event.key === "ArrowLeft" || event.key === "ArrowRight") &&
        (target?.getAttribute("tabindex") !== "0" || target.tagName !== "DIV")) {
        navigatePreview(event.key === "ArrowLeft" ? -1 : 1);
      } else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onPreviewKeyDown);
    return () => window.removeEventListener("keydown", onPreviewKeyDown);
  }, [preview]);

  const addImageFile = async (file?: File) => {
    if (!file) return;
    try {
      const media = file.type.startsWith("video/") ? await ingestVideo(file) : await ingestImage(file);
      const videoId = "videoAssetId" in media ? String(media.videoAssetId) : undefined;
      if (videoId) registerAsset(videoId, { url: URL.createObjectURL(file), name: file.name });
      registerAsset(media.id, { url: media.previewUrl, name: file.name, width: media.width, height: media.height });
      placeImage(media.id, undefined, videoId);
      setBoardMode(false);
      setActiveTool("move");
    } catch (error) {
      alert(error instanceof Error ? error.message : "Could not add this image.");
    }
  };

  const activePanelTitle = WORKSPACE_TOOLS.find((tool) => tool.id === activeLeftPanel)?.label ?? "File";

  const exportProjectJson = async (project: Project) => {
    const assetBlobs: Record<string, string> = {};
    let encodedBytes = 0;
    try {
      for (const id of projectAssetIds(project)) {
        const name = useEditorStore.getState().assets[id]?.name ?? id;
        const blob = await loadAsset(id);
        if (!blob) throw new Error(`Missing image: ${name}. Restore or replace it before saving the project file.`);
        encodedBytes += 4 * Math.ceil(blob.size / 3);
        if (encodedBytes > MAX_PROJECT_FILE_BYTES) throw new Error("The project exceeds the 250 MB portable file limit.");
        assetBlobs[id] = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reader.onabort = () => reject(new Error(`Could not read image: ${name}.`));
          reader.readAsDataURL(blob);
        });
      }
      const file = new Blob([JSON.stringify({ version: 2, project, assetBlobs })], { type: "application/json" });
      if (file.size > MAX_PROJECT_FILE_BYTES) throw new Error("The project exceeds the 250 MB portable file limit.");
      downloadBlob(file, `${slugify(project.name)}.cardcraft`);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Could not create the project file.");
    }
  };

  const importProjectJson = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".cardcraft,.json";
    input.onchange = () => {
      const file=input.files?.[0];
      if (file) void readProjectFile(file);
    };
    input.click();
  };

  const readProjectFile = async (file: File) => {
      try {
        if (file.size > MAX_PROJECT_FILE_BYTES) throw new Error("Project files must be smaller than 250 MB.");
        const text = await file.text();
        const parsed = JSON.parse(text);
        const targetProject = parsed.project ?? (parsed.slides ? parsed : null);
        if (!isProjectDocument(targetProject)) throw new Error("This file does not contain a valid CardCraft project. Check that it was exported from a supported version.");
        const assets: Record<string, Blob> = {};
        if (parsed.assetBlobs && typeof parsed.assetBlobs === "object") {
          for (const [id, dataUrl] of Object.entries(parsed.assetBlobs as Record<string, unknown>)) {
            if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) continue;
            const response = await fetch(dataUrl);
            if (response.ok) assets[id] = await response.blob();
          }
        }
        const referencedAssetIds = projectAssetIds(targetProject);
        await Promise.all([...referencedAssetIds].filter((id) => !assets[id]).map(async (id) => {
          const existingBlob = await loadAsset(id);
          if (existingBlob) assets[id] = existingBlob;
        }));
        if (projectsOpen) showEditor();
        setPendingImport({
          project: structuredClone(targetProject),
          assets,
          fileName: file.name,
          conflict: targetProject.id === project.id && JSON.stringify(targetProject) !== JSON.stringify(project),
        });
      } catch (error) {
        alert(error instanceof Error ? error.message : "Failed to read project file.");
      }
  };

  const completeImport = async (asCopy: boolean) => {
    if (!pendingImport || importing || projectAssetIds(pendingImport.project).some(id => !pendingImport.assets[id])) return;
    setImporting(true);
    try {
      let nextProject = structuredClone(pendingImport.project);
      let nextAssets = pendingImport.assets;
      if (asCopy) {
        await saveProject(project);
        const assetIds = new Map<string, string>();
        const slideIds = new Map<string, string>();
        const layerIds = new Map<string, string>();
        const groupIds = new Map<string, string>();
        const remapAsset = (id: string) => {
          if (!assetIds.has(id)) assetIds.set(id, nanoid());
          return assetIds.get(id)!;
        };
        const remapPaintAssets = (paints: Project["slides"][number]["fills"]) => paints?.map(paint => ({
          ...paint,
          ...(paint.assetId ? { assetId: remapAsset(paint.assetId) } : {}),
          ...(paint.posterId ? { posterId: remapAsset(paint.posterId) } : {}),
        }));
        const remapLayerAssets = (layer: Project["slides"][number]["layers"][number]) => ({
          ...layer, fills: remapPaintAssets(layer.fills), strokes: remapPaintAssets(layer.strokes),
          ...(layer.type === "image" ? { assetId: remapAsset(layer.assetId), videoAssetId: layer.videoAssetId ? remapAsset(layer.videoAssetId) : undefined } : {}),
        });
        for (const slide of [...nextProject.slides, ...(nextProject.deletedPages ?? []).map(item => item.page)]) {
          slideIds.set(slide.id, nanoid());
          for (const layer of slide.layers) layerIds.set(layer.id, nanoid());
        }
        const remapPage = (slide: Project["slides"][number]) => ({
          ...slide,
          id: slideIds.get(slide.id)!,
          fills: remapPaintAssets(slide.fills), strokes: remapPaintAssets(slide.strokes),
          background: slide.background.kind === "image" ? { ...slide.background, assetId: remapAsset(slide.background.assetId) } : slide.background,
          layers: slide.layers.map(layer => {
            const groupId = layer.groupId;
            if (groupId && !groupIds.has(groupId)) groupIds.set(groupId, nanoid());
            return {
              ...remapLayerAssets(layer),
              id: layerIds.get(layer.id)!,
              parentId: layer.parentId ? layerIds.get(layer.parentId) : undefined,
              ...(layer.prototypeTargetSlideId ? { prototypeTargetSlideId: slideIds.get(layer.prototypeTargetSlideId) } : {}),
              ...(groupId ? { groupId: groupIds.get(groupId) } : {}),
            };
          }),
        });
        nextProject = {
          ...nextProject,
          id: nanoid(),
          name: `${nextProject.name} copy`,
          fonts: nextProject.fonts?.map(font => ({ ...font, assetId: remapAsset(font.assetId) })),
          components: nextProject.components?.map(component => ({ ...component, variants: component.variants.map(variant =>
            ({ ...variant, layers: variant.layers.map(remapLayerAssets) })) })),
          updatedAt: Date.now(),
          slides: nextProject.slides.map(remapPage),
          deletedPages: nextProject.deletedPages?.map(entry => ({ ...entry, page: remapPage(entry.page) })),
        };
        nextProject.comments = nextProject.comments?.flatMap(comment => {
          const slideId = slideIds.get(comment.slideId);
          return slideId ? [{ ...comment, id: nanoid(), slideId, layerId: comment.layerId ? layerIds.get(comment.layerId) : undefined }] : [];
        });
        nextAssets = Object.fromEntries(Object.entries(nextAssets).flatMap(([id, blob]) => {
          const mapped = assetIds.get(id);
          return mapped ? [[mapped, blob]] : [];
        }));
      } else {
        await saveSnapshot({
          id: nanoid(),
          name: `Before import: ${pendingImport.fileName}`,
          createdAt: Date.now(),
          project: structuredClone(project),
          assets: await captureProjectAssets(project),
        });
      }
      const importedAssets = await Promise.all(Object.entries(nextAssets).map(async ([id, blob]) => [id, await assetSource(blob)] as const));
      await saveProject(nextProject, project, nextAssets);
      for (const [id, source] of importedAssets) registerAsset(id, { name: id, ...source });
      replaceProject(nextProject);
      showEditor(nextProject.id);
      setPendingImport(null);
    } catch (error) {
      console.error("Could not import project", error);
      alert("The project could not be imported. Your current project is still available; check browser storage space and try again.");
    } finally {
      setImporting(false);
    }
  };

  const refreshProjects = async () => {
    setProjectsLoading(true);
    setProjectsError("");
    try {
      setSavedProjects(await loadProjects());
    } catch (error) {
      console.error("Could not load saved projects", error);
      setProjectsError("Saved projects could not be loaded from this browser.");
    } finally {
      setProjectsLoading(false);
    }
  };

  const openSavedProject = async (savedProject: Pick<Project,"id">, fromRoute = false) => {
    try {
      await saveProject(project);
      const latest = await readStoredProject(savedProject.id);
      if (!latest) {
        setProjectsError("This project was deleted after you opened the project list.");
        setSavedProjects(await loadProjects());
        return;
      }
      for (const id of projectAssetIds(latest)) {
        if (useEditorStore.getState().assets[id]) continue;
        const blob = await loadAsset(id);
        if (blob) registerAsset(id, await assetSource(blob));
      }
      if (fromRoute && location.hash !== route) return;
      replaceProject(structuredClone(latest));
      if (!fromRoute) showEditor(latest.id);
    } catch (error) {
      console.error("Could not open saved project", error);
      setProjectsError("This project could not be opened. Your current project is still available.");
    }
  };

  const startNewProject = async (newProject: Project) => {
    try {
      await saveProject(project);

      await saveProject(newProject);
      replaceProject(newProject);
      showEditor(newProject.id);
    } catch (error) {
      console.error("Could not create a project", error);
      setProjectsError("A new project could not be created because the current project could not be saved.");
    }
  };

  const creating = useRef(false);
  const enterRoute = useEffectEvent(() => {
    if (projectsOpen) {
      // A reload from the dashboard can otherwise beat the debounced save.
      if (saveStatus === "saving") persist();
      void refreshProjects();
      return;
    }
    if (route === "#/new" && !creating.current) {
      creating.current=true;
      history.replaceState(null,"","#/home");
      const blank = createProject();
      blank.slides[0].layers=[];
      void startNewProject(blank).finally(()=>{
        creating.current=false;
        if (location.hash === "#/home") window.dispatchEvent(new Event("hashchange"));
      });
    } else if (route.startsWith("#/editor/")) {
      const id = route.slice(9);
      if (id && id !== encodeURIComponent(project.id)) {
        let decoded = "";
        try { decoded = decodeURIComponent(id); } catch { location.hash="/home"; return; }
        void openSavedProject({id:decoded},true).then(()=>{
          if (location.hash === route && useEditorStore.getState().project.id !== decoded) {
            location.hash="/home";
            alert("This project is unavailable in this browser. Choose a saved project or import a backup.");
          }
        });
      }
    }
  });
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) enterRoute(); });
    return () => { cancelled = true; };
  }, [route, hydrated]);

  const removeSavedProject = async (savedProject: Project) => {
    if (savedProject.id === project.id) return;
    if (!window.confirm(`Delete “${savedProject.name}” from this browser?`)) return;
    try {
      await deleteStoredProject(savedProject.id);
      await refreshProjects();
    } catch (error) {
      console.error("Could not delete saved project", error);
      setProjectsError("This project could not be deleted.");
    }
  };

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (hydrated) return;
    const watchdog = window.setTimeout(() => {
      if (useEditorStore.getState().hydrated) return;
      console.error("Studio startup watchdog opened the editor after hydration failed to finish.");
      useEditorStore.setState({
        hydrated: true,
        hydrationWarning: "Local storage is slow. Your saved project will open when it is ready unless you start editing.",
      });
    }, 7000);
    return () => window.clearTimeout(watchdog);
  }, [hydrated]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.classList.toggle("light", theme === "light");
  }, [theme]);

  useEffect(() => {
    const onDrop = (event: DragEvent) => {
      // Canvas and Library handle their own drop targets; don't ingest their
      // files a second time from this window-level fallback.
      if (event.defaultPrevented) return;
      event.preventDefault();
      const files = event.dataTransfer?.files;
      if (!files?.length) return;
      void (async () => {
        for (const file of Array.from(files)) {
          if (!file.type.startsWith("image/")) continue;
          const ingested = await ingestImage(file);
          registerAsset(ingested.id, {
            url: ingested.previewUrl,
            name: file.name,
            width: ingested.width,
            height: ingested.height,
          });
          placeImage(ingested.id);
        }
      })();
    };
    const prevent = (event: DragEvent) => event.preventDefault();
    window.addEventListener("drop", onDrop);
    window.addEventListener("dragover", prevent);
    return () => {
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("dragover", prevent);
    };
  }, [placeImage, registerAsset]);

  if (projectsOpen && !hydrated) return <div className="grid min-h-svh place-items-center" role="status">Opening workspace…</div>;
  if (projectsOpen) return <>
      <ProjectFontLoader />
      <Modal fullscreen open={projectsOpen && hydrated} onOpenChange={open=>{if(!open) showEditor();}} title="Your projects">
        <ProjectDashboard key={route} route={route} library={tab=>{
            showEditor(); setAssetTab(tab); openWorkspacePanel("assets");
          }} current={project} projects={savedProjects} loading={projectsLoading}
          error={projectsError} open={openSavedProject} create={startNewProject} remove={removeSavedProject}
          close={() => showEditor()} backup={exportProjectJson}
          upload={importProjectJson} drop={readProjectFile} />
      </Modal>
    </>;

  const artwork = <div ref={transitionSurface} className="h-full w-full">
    <StageCanvas pagePositions={pagePositions} stroke={inkStyles[ink]} presentationZoom={preview ? mockupKind === "canvas" ? previewZoom : 1 : undefined}
      presentationCrop={preview ? cropRatio : undefined}
      presentationGuides={preview && previewGuides ? previewCrop === "story" || mockupKind === "story" ? "story" : mockupKind === "feed" ? "feed" : "standard" : undefined}
      onFollowPrototype={(id, transition) => {
        setTransitionRequest(transition && transition.type !== "instant" ? { id, transition } : undefined);
        useEditorStore.getState().selectSlide(id);
      }} />
  </div>;
  const previewPage = project.slides.findIndex(item => item.id === slide?.id);
  return (
    <div className="relative flex h-svh flex-col bg-[var(--bg-app)] text-[var(--text-main)] transition-colors">
      <Keyboard beforeExport={prepareCanvasForExport} />
      <ShortcutsModal open={showShortcuts} onOpenChange={toggleShortcuts} />
      {assistantMounted && <Suspense fallback={null}><AssistantPanel key={project.id} mount={assistantMount} floating={assistantFloating}
        visible={!preview && !focusMode && (assistantFloating || (leftPanelOpen && activeLeftPanel === "assistant"))}
        onFloat={() => { setAssistantFloating(true); setActiveLeftPanel(lastFilePanel.current); }}
        onDock={() => { setAssistantFloating(false); setActiveLeftPanel("assistant"); setLeftPanelOpen(true); }}
        onClose={() => {
          if (assistantFloating) { setAssistantFloating(false); focusRail("assistant"); }
          else closeLeftPanel();
        }} /></Suspense>}
      <CommandPalette open={commandPaletteOpen} onClose={() => setCommandPaletteOpen(false)} commands={commands} />
      {projectTextMode && <ProjectTextDialog mode={projectTextMode} close={() => setProjectTextMode(undefined)} />}
      <ProjectFontLoader />
      {fontsOpen && <ProjectFontsDialog close={() => setFontsOpen(false)} />}
      {productionTool && <Suspense fallback={null}><ProductionTools key={project.id + productionTool} mode={productionTool} section={exportSection}
        close={() => {setProductionTool(undefined); setExportSection(undefined);}} prepareExport={prepareCanvasForExport} previewCarousel={()=>{setProductionTool(undefined); startPresentation("device");}}
        review={() => { setProductionTool(undefined); setBoardMode(false); setRightPanelOpen(true); setRightPanelTab("review"); }} /></Suspense>}
      {publishReviewOpen && <PublishReview close={() => setPublishReviewOpen(false)} />}
      <HistoryPanel open={historyOpen} onOpenChange={setHistoryOpen} />
      <Modal open={!!pendingImport} onOpenChange={(open) => { if (!open && !importing) setPendingImport(null); }} title="Import project">
        {pendingImport && <div className="grid max-w-xl gap-4 text-sm">
          <div>
            <p className="font-medium text-[var(--text-main)]">{pendingImport.fileName}</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">{pendingImport.project.slides.length} slides · {Object.keys(pendingImport.assets).length} image assets</p>
          </div>
          <BackupPreview project={pendingImport.project} blobs={pendingImport.assets} />
          {pendingImport.conflict ? (
            <p className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">This file has the same project ID as the open project, but its contents differ. Choose whether to replace the open version or keep both.</p>
          ) : (
            <p className="rounded-lg border border-[var(--border-base)] bg-[var(--bg-surface-elevated)] p-3 text-xs text-[var(--text-secondary)]">Replacing saves a recoverable checkpoint of the current project, including its images. Import as copy keeps both projects separate.</p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" disabled={importing} onClick={() => setPendingImport(null)}>Cancel</Button>
            <Button variant="accent" disabled={importing || projectAssetIds(pendingImport.project).some(id => !pendingImport.assets[id])} onClick={() => void completeImport(true)}>Import as copy</Button>
            <Button disabled={importing || projectAssetIds(pendingImport.project).some(id => !pendingImport.assets[id])} onClick={() => void completeImport(false)}>{importing ? "Importing…" : "Replace current project"}</Button>
          </div>
        </div>}
      </Modal>
      {collaborationMounted && <Suspense fallback={null}><CollaborationPanel open={collaborationOpen} onOpenChange={setCollaborationOpen} onRevealSelection={() => { setBoardMode(false); setActiveTool("move"); }} /></Suspense>}
      <header className="z-20 flex h-12 shrink-0 items-center gap-2 border-b border-[var(--border-base)] bg-[var(--bg-surface)] px-3 shadow-sm">
        <button title="Go to workspace" onClick={()=>{location.hash="/home";}}><span role="img" aria-label="CardCraft" className="flex shrink-0 items-center gap-2 text-[var(--text-main)]">
          <img src="/favicon.svg" alt="" width={26} height={26} />
          {leftPanelOpen && <span className="hidden text-[17px] font-bold leading-none tracking-[-0.035em] xl:block">CardCraft</span>}
        </span></button>
        <Button variant="ghost" className="h-8 px-2" onClick={() => { location.hash="/projects"; }} title="Open saved projects"><FolderOpen className="size-3.5" /></Button>
        <Button variant="ghost" className="hidden xl:inline-flex" onClick={()=>setProductionTool("carousel")} title="Carousel editor">Carousel</Button>
        <div className="h-5 w-px bg-[var(--border-base)]" />
        <Input value={name} onChange={(event) => setProjectName(event.target.value)} aria-label="Project name" className="h-8 w-24 min-w-0 border-transparent bg-transparent text-xs font-semibold focus:border-sky-500 sm:w-40 lg:w-56" />
        <div className="hidden items-center gap-1 border-l border-[var(--border-base)] pl-2 sm:flex">
          <Button variant="ghost" className="h-8 w-8 p-0" onClick={() => useEditorStore.temporal.getState().undo()} title="Undo (Ctrl+Z)" aria-label="Undo"><Undo2 className="size-3.5" /></Button>
          <Button variant="ghost" className="h-8 w-8 p-0" onClick={() => useEditorStore.temporal.getState().redo()} title="Redo (Ctrl+Y / Shift+Ctrl+Z)" aria-label="Redo"><Redo2 className="size-3.5" /></Button>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <span className="hidden items-center gap-1.5 px-2 text-[10px] text-[var(--text-muted)] md:flex">
            <span className={`size-1.5 rounded-full ${!hydrated || saveStatus === "saving" ? "animate-pulse bg-amber-500" : saveStatus === "error" ? "bg-rose-500" : "bg-emerald-500"}`} />
            {saveStatus === "error" && hydrated ? <button type="button" onClick={persist} className="text-rose-500 hover:underline">Retry save</button> : !hydrated ? "Restoring…" : saveStatus === "saving" ? "Saving…" : "Saved"}
          </span>
          <Button
            variant="ghost"
            className="h-8 w-8 p-0"
            onClick={() => chooseAppearance(theme === "dark" ? "light" : "dark")}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? <Sun className="size-4 text-amber-400" /> : <Moon className="size-4 text-slate-700" />}
          </Button>
          <Button variant="ghost" className="h-8 w-8 p-0" onClick={() => setHistoryOpen(true)} title="Version history" aria-label="Version history"><History className="size-3.5" /></Button>
          <Button variant="ghost" className="h-8 w-8 p-0" onClick={() => setFocusMode((value) => !value)} title="Toggle distraction-free canvas (Ctrl/⌘+Shift+\\)" aria-label={focusMode ? "Exit distraction-free canvas" : "Enter distraction-free canvas"}>{focusMode ? <Maximize2 className="size-3.5" /> : <Minimize2 className="size-3.5" />}</Button>
          <ShareMenu onExport={() => { setExportSection(undefined); setProductionTool("export"); }}
            onBeforeExport={prepareCanvasForExport}
            onSaveFile={() => exportProjectJson(project)}
            onImportFile={importProjectJson}
            onPublishReview={() => setPublishReviewOpen(true)}
            onOpenCollaboration={() => {
              setCollaborationMounted(true);
              setCollaborationOpen(true);
            }}
          />
        </div>
      </header>
      {conflict && project.id === conflict.recovered.id && <div role="status" className="flex items-center gap-3 p-2 text-xs">
        Another tab saved a newer version. Your edits are in a recovered copy.
        <button className="underline" onClick={async () => {
          try {
            const latest = await readStoredProject(conflict.original.id);
            if (latest) await openSavedProject(latest);
          } catch { alert("Could not open the latest version. Your recovered copy is available in Projects."); }
        }}>Open latest version</button>
        <button className="underline" onClick={() => setConflict(null)}>Keep editing copy</button>
      </div>}
      {hydrationWarning && (
        <div role="status" className="flex items-center justify-between border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-800 dark:text-amber-200">
          <span>{hydrationWarning}</span>
          <button type="button" className="ml-4 underline" onClick={() => useEditorStore.setState({ hydrationWarning: null })}>Dismiss</button>
        </div>
      )}
      {!hintDismissed && (
        <div className="flex items-center justify-between border-b border-sky-500/20 bg-sky-500/10 px-4 py-1.5 text-xs text-sky-700 dark:text-sky-200">
          Double-click text to edit or an image to set it as the page background. Drop images onto the canvas; work stays on this device.
          <Button variant="ghost" onClick={dismissHint} className="h-6 text-[11px]">
            Got it
          </Button>
        </div>
      )}
      <div className="editor-workspace-layout flex min-h-0 flex-1 p-2 gap-2">
        {!preview && !focusMode && (
          <div className="relative flex shrink-0">
            {/* Far-left vertical icon dock */}
            <aside
              className="z-10 flex w-12 shrink-0 flex-col items-center rounded-2xl border border-[var(--border-base)] bg-[var(--bg-surface)] py-3 shadow-[var(--shadow-panel)]"
              aria-label="Workspace tools"
            >
              <nav className="grid w-full gap-1.5 px-1.5" aria-label="Open workspace panel">
                {WORKSPACE_TOOLS.map(({ id, label, icon: Icon }) => (
                  <div key={id}>
                    <button
                      type="button"
                      onClick={() => selectWorkspacePanel(id)}
                      title={label}
                      aria-label={label}
                      data-workspace-rail={id}
                      aria-pressed={activeLeftPanel === id || (id === "assistant" && assistantFloating)}
                      aria-expanded={(leftPanelOpen && activeLeftPanel === id) || (id === "assistant" && assistantFloating)}
                      className={`grid size-9 place-items-center rounded-xl transition-all ${
                        (activeLeftPanel === id && leftPanelOpen) || (id === "assistant" && assistantFloating)
                          ? "bg-[#0c8ce9] text-white shadow-sm"
                          : "text-[var(--text-muted)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
                      }`}
                    >
                      <Icon className="size-4" />
                    </button>
                  </div>
                ))}
              </nav>
            </aside>

            {/* Floating Left Island Sidebar */}
            <aside
              id="workspace-sidebar"
              onKeyDown={event => {
                if (event.key !== "Escape" || event.defaultPrevented || activeLeftPanel === "assistant") return;
                event.preventDefault();
                event.stopPropagation();
                closeLeftPanel();
              }}
              aria-hidden={!leftPanelOpen}
              inert={!leftPanelOpen}
              style={{
                width: leftPanelOpen ? leftPanelWidth : 0,
                flexBasis: leftPanelOpen ? leftPanelWidth : 0,
                marginLeft: leftPanelOpen ? 8 : 0,
              }}
              className={`relative flex min-w-0 shrink-0 flex-col overflow-hidden rounded-2xl bg-[var(--bg-surface)] shadow-[var(--shadow-panel)] transition-all duration-200 ease-[var(--ease-drawer)] motion-reduce:transition-none ${
                leftPanelOpen ? "border border-[var(--border-base)]" : "border-0"
              }`}
            >
              {activeLeftPanel !== "assistant" && <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-base)] px-3.5">
                <div className="min-w-0">
                  <h2 className="truncate text-xs font-semibold text-[var(--text-main)]">
                    {activePanelTitle}
                  </h2>
                  <p className="truncate text-[10px] text-[var(--text-muted)]">{name}</p>
                </div>
                <button
                  type="button"
                  onClick={closeLeftPanel}
                  title={`Collapse ${activePanelTitle} panel`}
                  aria-label={`Collapse ${activePanelTitle} panel`}
                  className="grid size-7 shrink-0 place-items-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
                >
                  <PanelLeftClose className="size-3.5" />
                </button>
              </div>}
              <div className="min-h-0 flex-1">
                <div data-workspace-panel="file" hidden={activeLeftPanel !== "file"} className="h-full">
                  <FigmaLeftSidebar onExportSection={name => { setExportSection(name); setProductionTool("export"); }} active={leftPanelOpen && activeLeftPanel === "file"} onOpenPage={() => { setBoardMode(false); setActiveTool("move"); }} />
                </div>
                <div data-workspace-panel="assets" hidden={activeLeftPanel !== "assets"} className="h-full">
                  {assetsMounted && <Suspense fallback={<p role="status" className="p-3 text-xs text-[var(--text-muted)]">Opening assets…</p>}>
                    <Library tab={assetTab} onTabChange={setAssetTab} />
                  </Suspense>}
                </div>
                <div ref={setAssistantMount} hidden={activeLeftPanel !== "assistant"} className="h-full" />
              </div>
              <PanelResizeHandle
                side="left"
                width={leftPanelWidth}
                onResize={(width) => setPanelWidth("left", width)}
              />
            </aside>
          </div>
        )}
        <main
          id="cardcraft-main"
          className="relative flex min-w-0 flex-1 flex-col rounded-2xl overflow-hidden border border-[var(--border-base)] bg-[image:var(--desk-pattern)] bg-size-[20px_20px] bg-[var(--bg-app)] shadow-inner"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            if (preview) return;
            const assetId = event.dataTransfer.getData("text/asset-id");
            if (assetId) {
              event.preventDefault();
              placeImage(assetId);
            }
          }}
        >
          {preview && <div className="z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-base)] bg-[var(--bg-surface)] px-2.5 py-2 sm:px-4">
            <div role="group" aria-label="Preview mode" className="flex items-center gap-1 rounded-lg bg-[var(--bg-input)] p-1">
              {(["canvas", "feed", "story", "device"] as const).map(mode => <button key={mode} type="button"
                onClick={() => { setTransitionRequest(undefined); setMockupKind(mode); }} aria-pressed={mockupKind === mode}
                className="rounded-md px-2 py-1.5 text-xs capitalize text-[var(--text-secondary)] hover:text-[var(--text-main)] aria-pressed:bg-[var(--bg-surface-elevated)] aria-pressed:font-semibold aria-pressed:text-[var(--text-main)] focus-visible:outline-2 focus-visible:outline-sky-500">{mode}</button>)}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <select aria-label="Platform crop" title="Simulate a centered platform crop" value={previewCrop}
                onChange={event => setPreviewCrop(event.target.value)}
                className="h-8 rounded-md border border-[var(--border-base)] bg-[var(--bg-input)] px-2 text-xs">
                <option value="original">Original crop</option>
                <option value="square">Profile grid · 1:1</option>
                <option value="feed">Portrait feed · 4:5</option>
                <option value="story">Story or Reel · 9:16</option>
                <option value="landscape">Landscape · 16:9</option>
              </select>
              <Button variant={previewGuides ? "accent" : "ghost"} aria-pressed={previewGuides} onClick={() => setPreviewGuides(value => !value)}>Safe area</Button>
              <Button variant="ghost" disabled={previewCaptureBusy} onClick={() => void exportPreviewImage()}>
                {previewCaptureBusy ? "Capturing…" : "Download PNG"}
              </Button>
            </div>
            <div className="flex items-center gap-1">
              <div role="group" aria-label="Preview zoom" className="flex items-center">
                <Button variant="ghost" className="w-8 px-0" aria-label="Zoom out" title="Zoom out (−)" disabled={previewZoom <= 0.5} onClick={() => changePreviewZoom(-1)}><Minus size={15} /></Button>
                <output aria-label="Preview zoom level" className="w-11 text-center text-xs tabular-nums">{Math.round(previewZoom * 100)}%</output>
                <Button variant="ghost" className="w-8 px-0" aria-label="Zoom in" title="Zoom in (+)" disabled={previewZoom >= 3} onClick={() => changePreviewZoom(1)}><Plus size={15} /></Button>
                <Button variant="ghost" className="px-2" aria-label="Fit preview" title="Fit preview (0)" onClick={() => setPreviewZoom(1)}>Fit</Button>
              </div>
              <Button variant="ghost" className="w-8 px-0" aria-label="Exit preview" title="Exit preview (Esc)" onClick={closePreview}><X size={16} /></Button>
            </div>
          </div>}
          <div className={`relative flex min-h-0 flex-1 items-center justify-center ${preview ? "p-2 sm:p-3" : "px-2 pb-20 pt-2 sm:p-5 sm:pb-20"}`}
            onTouchStart={event => {
              const point = event.touches.length === 1 ? event.touches[0] : undefined;
              previewTouch.current = preview && previewZoom <= 1 && point ? { x: point.clientX, y: point.clientY } : undefined;
            }}
            onTouchCancel={() => { previewTouch.current = undefined; }}
            onTouchEnd={event => {
              const start = previewTouch.current;
              previewTouch.current = undefined;
              if (!start || !event.changedTouches.length) return;
              const end = event.changedTouches[0];
              const dx = end.clientX - start.x, dy = end.clientY - start.y;
              if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                setPreviewPlaying(false);
                navigatePreview(dx < 0 ? 1 : -1);
              }
            }}>
            <div style={{backgroundColor: preview ? undefined : canvasColor}} className="h-full w-full overflow-hidden rounded-xl border border-[var(--border-base)] bg-[var(--bg-surface-elevated)]/35 shadow-2xl backdrop-blur-xs">
              {boardMode && !preview ? (
                <BoardView pan={boardPan} setPan={setBoardPan} zoom={zoom} onOpenPage={() => { setBoardMode(false); setActiveTool("move"); }} />
              ) : (
                <Suspense
                  fallback={
                    <div className="grid h-full place-items-center text-xs text-[var(--text-muted)]">
                      Loading canvas…
                    </div>
                  }
                >
                  {preview && mockupKind !== "canvas" ? <MockupPreview kind={mockupKind} zoom={previewZoom} crop={cropRatio}>{artwork}</MockupPreview> : artwork}
                </Suspense>
              )}
            </div>
            {slide && !boardMode && !preview && (
              <div className="pointer-events-none absolute left-7 top-7 rounded-lg border border-[var(--border-base)] bg-[var(--bg-surface)]/90 px-2.5 py-1.5 text-[10px] font-mono text-[var(--text-secondary)] shadow-sm backdrop-blur-sm">
                {slide.width} × {slide.height}
                {cleanView ? " · preview" : ""}
              </div>
            )}
            {!preview && (
              <>
                <Dropdown.Root modal={false}>
                  <Dropdown.Trigger asChild>
                    <button type="button" title="Switch page" aria-label="Switch page"
                      className="absolute bottom-20 right-4 z-30 grid size-10 place-items-center rounded-xl border border-[var(--border-base)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-[var(--shadow-panel)] hover:text-[var(--text-main)] focus-visible:outline-2 focus-visible:outline-sky-500 sm:right-6">
                      <FileStack className="size-4" />
                    </button>
                  </Dropdown.Trigger>
                  <Dropdown.Portal>
                    <Dropdown.Content side="top" align="end" sideOffset={8} collisionPadding={12}
                      className="max-h-[min(55vh,var(--radix-dropdown-menu-content-available-height))] w-64 max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border border-[var(--border-base)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-panel)]" aria-label="Project pages">
                      <Dropdown.Label className="px-2 py-1.5 text-xs font-semibold text-[var(--text-main)]">Project pages</Dropdown.Label>
                      {project.slides.map((page, index) => (
                        <Fragment key={page.id}>
                        {(page.section || index > 0) && page.section !== project.slides[index - 1]?.section &&
                          <Dropdown.Label className="mt-1 border-t border-[var(--border-base)] px-2 py-1 text-[10px] font-semibold text-[var(--text-muted)]">{page.section ?? "Unsectioned"}</Dropdown.Label>}
                        <Dropdown.Item textValue={pageName(page, index)} onSelect={() => {
                          useEditorStore.getState().selectSlide(page.id);
                          setBoardMode(false);
                          setActiveTool("move");
                        }} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 outline-none data-[highlighted]:bg-[var(--bg-surface-elevated)]">
                          <SlidePreview slide={page} className="pointer-events-none h-9 w-8 shrink-0" />
                          <span className="min-w-0 flex-1 truncate text-xs text-[var(--text-main)]">{index + 1}. {pageName(page, index)}</span>
                          {slide?.id === page.id && <Check aria-label="Current page" className="size-3.5 shrink-0 text-sky-500" />}
                        </Dropdown.Item>
                        </Fragment>
                      ))}
                    </Dropdown.Content>
                  </Dropdown.Portal>
                </Dropdown.Root>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*,video/*"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    void addImageFile(file);
                  }}
                />
                {/* Figma UI3 Floating Pill Toolbar matching Demo Video */}
                <div className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2">
                  {/* Infinite Canvas / Board View Button on the Left in its own separate view/pill */}
                  <div className="flex items-center rounded-2xl border border-[var(--border-base)] bg-[var(--bg-surface)]/95 p-1.5 shadow-[var(--shadow-panel)] backdrop-blur-xl">
                    <button
                      type="button"
                      onClick={() => { setBoardMode(!boardMode); setActiveTool(boardMode ? "move" : "hand"); }}
                      title={boardMode ? "Exit infinite canvas (Switch to Page view)" : "Infinite canvas (Overview of all frames)"}
                      aria-label="Toggle infinite canvas"
                      aria-pressed={boardMode}
                      className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                        boardMode
                          ? "bg-[#0c8ce9] text-white shadow-xs"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
                      }`}
                    >
                      <Focus className="size-4" />
                    </button>
                  </div>

                  <FigmaToolbar
                    activeTool={boardMode ? "hand" : activeTool}
                    onSelectTool={(tool) => {
                      if (tool !== "hand") setBoardMode(false);
                      setActiveTool(tool);
                    }}
                    onAddText={() => {
                      addText();
                      setActiveTool("move");
                    }}
                    stroke={inkStyles[ink]}
                    onStroke={stroke => setInkStyles(styles => ({ ...styles, [ink]: stroke }))}
                    onAddImage={() => {
                      setAssetTab("media");
                      openWorkspacePanel("assets");
                      imageInputRef.current?.click();
                    }}
                    onToggleComments={() => {
                      setRightPanelTab("comments");
                      setRightPanelOpen(true);
                    }}
                    onOpenCommands={() => {
                      setCommandPaletteOpen(true);
                    }}
                    commentsActive={activeTool === "comments"}
                  />
                  <div className="flex items-center gap-1 rounded-2xl border border-[var(--border-base)] bg-[var(--bg-surface)]/95 px-2 py-1.5 shadow-[var(--shadow-panel)] backdrop-blur-xl">
                    <button
                      type="button"
                      onClick={() => setSnapToGrid(!snapToGrid)}
                      title={`Snap to guides: ${snapToGrid ? "on" : "off"}`}
                      className={`h-8 rounded-lg px-2 text-xs font-semibold transition-colors ${
                        snapToGrid
                          ? "bg-[#0c8ce9] text-white shadow-xs"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]"
                      }`}
                    >
                      Snap
                    </button>
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new Event("cardcraft:fit"))}
                      title={boardMode ? "Fit board" : "Fit page"}
                      className="h-8 rounded-lg px-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
                    >
                      Fit
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
          {preview && <div role="group" aria-label="Presentation navigation" className="mx-auto mb-2 flex h-10 max-w-full shrink-0 items-center justify-center gap-1 rounded-xl border border-[var(--border-base)] bg-[var(--bg-surface)] px-2 shadow-sm">
            {previewMessage && <span role="status" className="absolute bottom-12 right-2 z-20 max-w-[80%] rounded-md bg-[var(--bg-surface)] p-2 text-xs shadow-lg">{previewMessage}</span>}
            <Button variant="ghost" className="w-8 px-0" onClick={() => navigatePreview(-1)} disabled={previewPage <= 0} aria-label="Previous page"><ChevronLeft size={16} /></Button>
            <select aria-label="Jump to preview page" className="w-44 max-w-[35vw] truncate rounded-md border border-[var(--border-base)] bg-[var(--bg-input)] px-2 py-1 text-xs"
              value={slide?.id ?? ""} onChange={event => {
                setTransitionRequest(undefined);
                useEditorStore.getState().selectSlide(event.target.value);
              }}>
              {project.slides.map((page, index) => <option key={page.id} value={page.id}>{pageName(page, index)}</option>)}
            </select>
            <output aria-label="Presentation page position" className="whitespace-nowrap px-1 text-xs tabular-nums text-[var(--text-muted)]">{previewPage + 1} of {project.slides.length}</output>
            <Button variant="ghost" className="w-8 px-0" onClick={() => navigatePreview(1)} disabled={previewPage >= project.slides.length - 1} aria-label="Next page"><ChevronRight size={16} /></Button>
            <Button variant="ghost" className="px-2" disabled={project.slides.length < 2} aria-pressed={previewPlaying}
              onClick={() => setPreviewPlaying(value => !value)}>{previewPlaying ? "Pause" : "Autoplay"}</Button>
          </div>}
          {!preview && (
            <div className="flex h-7 shrink-0 items-center justify-between border-t border-[var(--border-base)] bg-[var(--bg-surface)]/90 px-4 text-[10px] text-[var(--text-muted)]">
              <nav aria-label="Workspace location">
                {!boardMode && slide && <><button className="underline" onClick={() => setBoardMode(true)}>Board</button> › {slide.section && slide.section + " › "}{pageName(slide, project.slides.indexOf(slide))} · </>}
                <span>{boardMode
                  ? `Infinite canvas · ${project.slides.length} frames`
                  : slide
                  ? `Page ${project.slides.findIndex((item) => item.id === slide.id) + 1} of ${
                      project.slides.length
                    }`
                  : "No page selected"}</span>
              </nav>
              <span>
                {boardMode
                  ? "Select a frame · double-click to edit"
                  : slide
                  ? `${slide.width} × ${slide.height}`
                  : ""}
              </span>
            </div>
          )}
        </main>
        {!preview && !focusMode && (
          <aside
            id="inspector-sidebar"
            aria-label="Inspector panel"
            style={{
              width: rightPanelOpen ? rightPanelWidth : 44,
              flexBasis: rightPanelOpen ? rightPanelWidth : 44,
            }}
            className="relative flex shrink-0 overflow-hidden rounded-2xl border border-[var(--border-base)] bg-[var(--bg-surface)] shadow-[var(--shadow-panel)] transition-[width,flex-basis] duration-200 ease-[var(--ease-drawer)] motion-reduce:transition-none"
          >
            <div
              aria-hidden={!rightPanelOpen}
              inert={!rightPanelOpen}
              style={{
                width: rightPanelWidth,
                flexBasis: rightPanelWidth,
                opacity: rightPanelOpen ? 1 : 0,
                pointerEvents: rightPanelOpen ? "auto" : "none",
              }}
              className="absolute inset-y-0 right-0 flex min-w-0 shrink-0 flex-col transition-opacity duration-150"
            >
              <div className="relative flex h-11 shrink-0 items-center border-b border-[var(--border-base)] px-3">
                <div ref={inspectorUserMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setInspectorUserMenuOpen((value) => !value);
                      setPresentMenuOpen(false);
                    }}
                    aria-expanded={inspectorUserMenuOpen}
                    aria-haspopup="true"
                    aria-label="Open workspace menu"
                    className="flex items-center gap-1.5 rounded-lg px-1.5 py-1 hover:bg-[var(--bg-surface-elevated)]"
                  >
                    <span className="grid size-6 place-items-center rounded-full bg-amber-400 text-[11px] font-bold text-zinc-900 shadow-xs">
                      A
                    </span>
                    <ChevronRight
                      className={`size-3 rotate-90 text-[var(--text-muted)] transition-transform ${
                        inspectorUserMenuOpen ? "-rotate-90" : ""
                      }`}
                    />
                  </button>
                  {inspectorUserMenuOpen && (
                    <div
                      aria-label="Workspace options"
                      className="ui-popover absolute left-0 top-9 z-40 w-48 rounded-xl border border-[var(--border-base)] bg-[var(--bg-surface)] p-2 shadow-2xl"
                    >
                      <p className="px-2 py-1 text-xs font-semibold text-[var(--text-main)]">
                        CardCraft Workspace
                      </p>
                      <p className="px-2 text-[10px] text-[var(--text-muted)]">
                        {project.slides.length} {project.slides.length === 1 ? "page" : "pages"} · {slide?.aspect ?? "Custom"}
                      </p>
                      <div className="mx-2 my-1.5 border-b border-[var(--border-base)]" />
                      <button
                        type="button"
                        onClick={() => {
                          location.hash="/home";
                          void refreshProjects();
                          setInspectorUserMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
                      >
                        <FolderOpen className="size-3.5" />
                        Saved Projects
                      </button>
                    </div>
                  )}
                </div>
                <div className="ml-auto flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => startPresentation("canvas")}
                    title="Present design"
                    aria-label="Present design"
                    className="grid size-6 place-items-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
                  >
                    <Play className="size-3.5" />
                  </button>
                  <ZoomControl
                    zoom={zoom}
                    onZoomChange={setZoom}
                  />
                  <button
                    type="button"
                    onClick={() => setRightPanelOpen(false)}
                    title="Collapse right panel"
                    aria-label="Collapse right panel"
                    className="grid size-6 shrink-0 place-items-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
                  >
                    <PanelRightClose className="size-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex h-9 shrink-0 items-center gap-1 border-b border-[var(--border-base)] px-2">
                <div
                  className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  role="group"
                  aria-label="Inspector views"
                >
                  {(
                    [
                      ["design", "Design"],
                      ["prototype", "Prototype"],
                      ["review", "Review"],
                      ["comments", "Comments"],
                    ] as const
                  ).map(([tab, label]) => (
                    <button
                      key={tab}
                      type="button"
                      aria-pressed={rightPanelTab === tab}
                      onClick={() => setRightPanelTab(tab)}
                      title={label}
                      className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
                        rightPanelTab === tab
                          ? "bg-[var(--bg-surface-elevated)] text-[var(--text-main)] shadow-xs"
                          : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="min-h-0 flex-1">
                {rightPanelTab === "design" ? (
                  <Inspector canvasColor={canvasColor} setCanvasColor={color => {
                    setCanvasColor(color);
                    writeStoredValue("cardcraft:canvas-color", color);
                  }} onBeforeExport={prepareCanvasForExport} onOpenAssistant={() => openWorkspacePanel("assistant")} />
                ) : rightPanelTab === "prototype" ? (
                  <PrototypeInspector onPreview={() => startPresentation("device")} />
                ) : rightPanelTab === "review" ? (
                  <Suspense fallback={<p className="p-3 text-xs">Opening review…</p>}><ReviewPanel /></Suspense>
                ) : (
                  <CommentsPanel />
                )}
              </div>
              <PanelResizeHandle
                side="right"
                width={rightPanelWidth}
                onResize={(width) => setPanelWidth("right", width)}
              />
            </div>
            <div
              aria-hidden={rightPanelOpen}
              inert={rightPanelOpen}
              className={`relative z-10 flex w-11 shrink-0 flex-col items-center gap-1 pt-2 transition-opacity duration-150 ${
                rightPanelOpen ? "pointer-events-none opacity-0" : "opacity-100"
              }`}
            >
              <button
                type="button"
                onClick={() => setRightPanelOpen(true)}
                title="Expand inspector"
                aria-label="Expand inspector"
                aria-expanded={rightPanelOpen}
                className="grid size-8 place-items-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
              >
                <PanelRightOpen className="size-4" />
              </button>
              <div className="my-1 h-px w-6 bg-[var(--border-base)]" />
              <button
                type="button"
                onClick={() => {
                  setRightPanelTab("design");
                  setRightPanelOpen(true);
                }}
                title="Open Design inspector"
                aria-label="Open Design inspector"
                className={`grid size-8 place-items-center rounded-lg transition ${
                  rightPanelTab === "design"
                    ? "bg-[#0c8ce9]/15 text-[#0c8ce9]"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
                }`}
              >
                <SlidersHorizontal className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setRightPanelTab("prototype");
                  setRightPanelOpen(true);
                }}
                title="Open Prototype settings"
                aria-label="Open Prototype settings"
                className={`grid size-8 place-items-center rounded-lg transition ${
                  rightPanelTab === "prototype"
                    ? "bg-[#0c8ce9]/15 text-[#0c8ce9]"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
                }`}
              >
                <Play className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setRightPanelTab("review");
                  setRightPanelOpen(true);
                }}
                title="Open Design review"
                aria-label="Open Design review"
                className={`grid size-8 place-items-center rounded-lg transition ${
                  rightPanelTab === "review"
                    ? "bg-[#0c8ce9]/15 text-[#0c8ce9]"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
                }`}
              >
                <ClipboardCheck className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setRightPanelTab("comments");
                  setRightPanelOpen(true);
                }}
                title="Open Comments"
                aria-label="Open Comments"
                className={`grid size-8 place-items-center rounded-lg transition ${
                  rightPanelTab === "comments"
                    ? "bg-[#0c8ce9]/15 text-[#0c8ce9]"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
                }`}
              >
                <MessageCircle className="size-4" />
              </button>
            </div>
          </aside>
        )}
      </div>
      {focusMode && !preview && <button type="button" onClick={() => setFocusMode(false)} title="Restore surrounding panels (Ctrl/⌘+Shift+\\)" className="absolute right-4 top-[4.5rem] z-30 flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 px-2.5 py-1.5 text-[10px] text-[var(--text-secondary)] shadow-lg backdrop-blur hover:text-[var(--text-main)]"><Minimize2 className="size-3.5" /> Exit focus · Ctrl/⌘ Shift + \</button>}
    </div>
  );
}


function usePrepareCanvasForExport(boardMode: boolean, setBoardMode: (board: boolean) => void) {
  return useCallback(async () => {
    if (boardMode) setBoardMode(false);
    try {
      await new Promise<void>((resolve, reject) => {
        let frames = 0;
        const waitForStage = () => {
          if (getStudioStage()) { resolve(); return; }
          if (frames++ > 180) { reject(new Error("The page editor did not become ready for export.")); return; }
          requestAnimationFrame(waitForStage);
        };
        waitForStage();
      });
    } catch (error) {
      if (boardMode) setBoardMode(true);
      throw error;
    }
    return boardMode ? () => setBoardMode(true) : undefined;
  }, [boardMode, setBoardMode]);
}

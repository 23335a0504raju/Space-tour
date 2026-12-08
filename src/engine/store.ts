import { create } from 'zustand';
import type { QualityTier } from './quality/pixelBudget.ts';

/**
 * Discrete app state only (STACK_DECISIONS.md §3.7). Per-frame values (progress, camera,
 * local t) never live here; they are in the mutable JourneyFrame read by render loops.
 */
export type WebglStatus = 'ok' | 'unsupported' | 'lost';

interface JourneyStore {
  readonly activeIndex: number;
  readonly tier: QualityTier;
  readonly webgl: WebglStatus;
  /** Jump to a chapter; registered by the journey once it is ready (null before). */
  readonly navigate: ((chapterId: string) => void) | null;
  /** Project Bay: the open project's id, or null when closed. */
  readonly bayProject: string | null;
  /** Start gate passed (Begin, the first scroll, a jump, or skipped with ?gate=off). */
  readonly entered: boolean;
  /**
   * How the gate was passed. Only 'begin' plays the camera hand-off to the title card; a scroll
   * entry keeps the visitor's own scroll in charge, and a jump supplies its own target.
   */
  readonly enteredBy: 'begin' | 'scroll' | 'jump' | null;
  /** Every journey asset downloaded (or the preload gave up); chapters mount only after this. */
  readonly assetsReady: boolean;
  /** The last of the opening chapters (the cockpit) is compiled and drawn once, out of sight. */
  readonly openingWarm: boolean;
  /**
   * The 3D scene can be seen (the start gate's portal is open, or the gate is passed). Until then
   * nothing is drawn: drawing behind the opaque cover only blocked the loader on shader links.
   */
  readonly sceneShown: boolean;
  /** The autopilot flies the page from card to card (useAutopilot.ts); any input turns it off. */
  readonly autopilot: boolean;
  setAutopilot(on: boolean): void;
  setActiveIndex(index: number): void;
  setTier(tier: QualityTier): void;
  setWebgl(status: WebglStatus): void;
  setNavigate(fn: ((chapterId: string) => void) | null): void;
  openBay(projectId: string): void;
  closeBay(): void;
  enter(by?: 'begin' | 'scroll' | 'jump'): void;
  setAssetsReady(): void;
  setOpeningWarm(): void;
  showScene(): void;
}

export const useJourneyStore = create<JourneyStore>((set) => ({
  activeIndex: 0,
  tier: 'balanced',
  webgl: 'ok',
  navigate: null,
  bayProject: null,
  entered: typeof window !== 'undefined' && window.location.search.includes('gate=off'),
  setActiveIndex: (activeIndex) => set({ activeIndex }),
  setTier: (tier) => set({ tier }),
  setWebgl: (webgl) => set({ webgl }),
  setNavigate: (navigate) => set({ navigate }),
  openBay: (bayProject) => set({ bayProject }),
  closeBay: () => set({ bayProject: null }),
  enteredBy: null,
  enter: (by = 'begin') => set((s) => (s.entered ? s : { entered: true, enteredBy: by })),
  assetsReady: false,
  setAssetsReady: () => set({ assetsReady: true }),
  openingWarm: false,
  setOpeningWarm: () => set({ openingWarm: true }),
  sceneShown: typeof window !== 'undefined' && window.location.search.includes('gate=off'),
  showScene: () => set({ sceneShown: true }),
  autopilot: false,
  setAutopilot: (autopilot) => set({ autopilot }),
}));

import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { RefObject } from 'react';
import gsap from 'gsap';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Bloom, EffectComposer, SMAA, wrapEffect } from '@react-three/postprocessing';
import type { EffectComposer as EffectComposerImpl } from 'postprocessing';
import { OrderedToneMappingEffect, StyleBlendEffect } from '../../shaders/styleBlend.ts';
import { LensEffect } from '../../shaders/lens.ts';
import { ToneMappingMode } from 'postprocessing';
import { chapters } from '../../chapters/registry.ts';
import { implementations } from '../../chapters/implementations.ts';
import { overlayDefs } from '../../chapters/overlays.tsx';
import { buildReveal } from '../../ui/cardReveal.ts';
import overlayStyles from '../../chapters/overlays.module.css';
import { createJourneyFrame } from '../../chapters/contract.ts';
import type { JourneyFrame } from '../../chapters/contract.ts';
import { ContactPanel } from '../../ui/ContactPanel.tsx';
import { useGsapDrivenFrames } from '../clock.ts';
import { Director } from '../director/Director.tsx';
import type { DirectorLinks } from '../director/Director.tsx';
import { readDeviceSignals, readTierOverride, recommendTier } from '../quality/detect.ts';
import { dprForBudget, PIXEL_BUDGET_MP } from '../quality/pixelBudget.ts';
import { buildTrack, classifyAspect, progressFor } from '../scroll/resolver.ts';
import { sectionIndexFor, sections } from '../../chapters/sections.ts';
import { ScrollTrack } from '../scroll/ScrollTrack.tsx';
import { detentRests } from '../scroll/pacing.ts';
import { flyTo } from '../scroll/flight.ts';
import { useAutopilot } from '../scroll/useAutopilot.ts';
import { usePacedWheel } from '../scroll/usePacedWheel.ts';
import { useScrollMaster } from '../scroll/useScrollMaster.ts';
import { preloadAhead, preloadJourney } from '../assets/preload.ts';
import {
  compileChapter,
  compileChapterInFrames,
  chapterTextures,
  POST_OUTPUT,
  releaseTextures,
  SCREEN_OUTPUT,
  uploadTextures,
  uploadTexturesInFrames,
} from '../assets/warm.ts';
import { fitCards } from '../../ui/fitCards.ts';
import { prepaintCards } from '../../ui/prepaint.ts';
import { primeChapter, uploadGeometryInFrames } from '../assets/uploadGeometry.ts';
import type { Output } from '../assets/warm.ts';
import { getEnvironment } from '../environment.ts';
import { useJourneyStore } from '../store.ts';
import styles from './Journey.module.css';

/**
 * No second smoothing layer: the wheel follower (pacing.ts) is the one ease, and the story follows
 * the page directly, as on the reference site (Lenis + direct scrub). The old 0.35 s scrub on top of
 * the wheel ease made motion lag and float (scroll fix, 2026-11-22).
 */
const SCRUB = true;
/** Chapters kept mounted around the active one (lifecycle "warm" window). */
const WARM_WINDOW = 1;
/**
 * At the start the window reaches one further, to the cockpit (chapter index 2), so it is built
 * behind the start gate instead of while the visitor walks to the lift (a freeze at the doors).
 */
const OPENING_LAST = 2;
/** Slow networks: stop waiting for the full download after this and stream the rest. */
const PRELOAD_GIVE_UP_MS = 45_000;

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Readable band around a rest point, in local t (was 0.12 with a 0.05 ramp: text was fully readable
 * for only ±7 % of a chapter). Chapters with rest points closer than 2 × band set their own.
 */
const DEFAULT_BAND = 0.16;

/** Longest a jump keeps its fade up while the target chapter mounts. */
const JUMP_WAIT_MAX_MS = 2500;

/**
 * Resolves once chapter `id` is mounted and has drawn meshes for a few frames (or after
 * JUMP_WAIT_MAX_MS). Runs on the GSAP ticker, the one clock; touches no story state.
 */
function waitForChapter(links: DirectorLinks, id: string): Promise<void> {
  return new Promise((resolve) => {
    const start = performance.now();
    let drawn = 0;
    const tick = () => {
      const group = links.groups.get(id);
      let meshes = 0;
      group?.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) meshes += 1;
      });
      if (meshes > 0) drawn += 1;
      if (drawn >= 3 || performance.now() - start > JUMP_WAIT_MAX_MS) {
        gsap.ticker.remove(tick);
        resolve();
      }
    };
    gsap.ticker.add(tick);
  });
}

/**
 * Exactly one tone-mapping stage. With the post chain (Balanced) the ToneMapping effect owns it and
 * the renderer must not tone map again: doing both lifted night blacks to blue-grey (P3 review).
 * Without post (Low) the renderer applies AgX itself.
 */
const StyleBlend = wrapEffect(StyleBlendEffect);
const Lens = wrapEffect(LensEffect);
const ToneMapping = wrapEffect(OrderedToneMappingEffect);

/** Copies the black hole's lens state to the lens pass each frame (no React state). */
function LensSync({ effect }: { effect: RefObject<LensEffect | null> }) {
  useFrame(() => effect.current?.sync());
  return null;
}

/** Copies the Director's art-style value to the style pass each frame (no React state). */
function StyleSync({
  frame,
  effect,
  lensAhead,
}: {
  frame: JourneyFrame;
  effect: RefObject<StyleBlendEffect | null>;
  /** the full post chain bends the picture in its own pass, before the style pass */
  lensAhead: boolean;
}) {
  useFrame(() => {
    if (!effect.current) return;
    effect.current.style = frame.style;
    effect.current.backdrop = frame.backdrop;
    effect.current.colourInk = frame.colourInk;
    effect.current.lensAhead = lensAhead;
  });
  return null;
}

const BALANCED_OUTPUTS: readonly Output[] = [POST_OUTPUT];
const TOGGLING_OUTPUTS: readonly Output[] = [SCREEN_OUTPUT, POST_OUTPUT];

/**
 * Links a mounted but switched-off composer's pass shaders in the background (KHR_parallel_shader_
 * compile via compileAsync), each for the target it will draw to: the last pass to the canvas, the
 * others into a buffer. The materials stay with the composer, so the programs are the ones its
 * first frame uses. Low only; step 8, 2026-12-09.
 */
function WarmComposer({
  composer,
  when,
}: {
  composer: RefObject<EffectComposerImpl | null>;
  when: boolean;
}) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    if (!when) return;
    let raf = 0;
    const run = () => {
      const passes = composer.current?.passes;
      if (!passes?.length) {
        raf = requestAnimationFrame(run);
        return;
      }
      const previous = gl.getRenderTarget();
      try {
        for (const pass of passes) {
          const material = pass.fullscreenMaterial;
          if (!material) continue;
          warmQuad.material = material;
          gl.setRenderTarget(pass.renderToScreen ? null : warmBuffer);
          void gl.compileAsync(warmQuad, warmCamera, warmStage).catch(() => undefined);
        }
      } finally {
        warmQuad.material = warmBlank;
        gl.setRenderTarget(previous);
      }
    };
    raf = requestAnimationFrame(run);
    return () => cancelAnimationFrame(raf);
  }, [gl, composer, when]);
  return null;
}
const warmStage = new THREE.Scene();
const warmCamera = new THREE.OrthographicCamera();
const warmBuffer = new THREE.WebGLRenderTarget(1, 1);
const warmBlank = new THREE.MeshBasicMaterial();
/** postprocessing's fullscreen triangle: positions and uvs only (a normal attribute is part of the
 *  program key: HAS_NORMAL linked a variant the composer never draws) */
const warmTriangle = new THREE.BufferGeometry()
  .setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  .setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const warmQuad = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(warmTriangle, warmBlank);

/**
 * Owns renderer.toneMapping (once before the scene, for the first compile, and once after the
 * composers, re-applied when one mounts): R3F's
 * EffectComposer forces NoToneMapping on mount even while switched off, and Low mounts its composer
 * off a chapter early (WarmComposer), so the canvas drew without tone mapping (an unwarmed variant:
 * a 350–385 ms link at SC09 t 0.07, and a wrong picture).
 */
function ToneMappingOwner({ composer, mounted }: { composer: boolean; mounted: boolean }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    gl.toneMapping = composer ? THREE.NoToneMapping : THREE.AgXToneMapping;
  }, [gl, composer, mounted]);
  return null;
}

/**
 * Before the first frame is drawn, compile the whole scene as it will be drawn (off the main
 * thread), then report ready. Drawing it straight away linked every shader of the first scene
 * synchronously: a 1.2 s freeze of the start gate when its title appeared.
 */
function FirstFrame({
  when,
  links,
  outputs,
  onReady,
}: {
  when: boolean;
  links: DirectorLinks;
  /** Where the scene may be drawn (see ChapterSlot); the composer may not exist yet. */
  outputs: readonly Output[];
  onReady: () => void;
}) {
  const { gl, camera, scene } = useThree();
  useEffect(() => {
    if (!when) return;
    let live = true;
    const done = () => live && onReady();
    // a slow driver must not keep the scene hidden: draw anyway after a while
    const giveUp = window.setTimeout(done, 4000);
    // as the Director will show it: only the active chapter visible, with its environment (the
    // environment is part of every lit program's key; compiling without it warmed variants the
    // first frame never used, and that frame then linked the room's shaders again: 0.9 s)
    const active = chapters[useJourneyStore.getState().activeIndex]?.id;
    const saved = new Map<THREE.Group, boolean>();
    for (const [id, g] of links.groups) {
      saved.set(g, g.visible);
      g.visible = id === active;
    }
    const environment = scene.environment;
    scene.environment = getEnvironment(
      active ? implementations[active]?.environment?.key : undefined,
    );
    const previous = gl.getRenderTarget();
    const toneMapping = gl.toneMapping;
    const pending: Promise<unknown>[] = [];
    try {
      for (const output of outputs) {
        gl.setRenderTarget(output.target);
        gl.toneMapping = output.toneMapping;
        pending.push(gl.compileAsync(scene, camera).catch(() => undefined));
      }
    } finally {
      gl.toneMapping = toneMapping;
      gl.setRenderTarget(previous);
      scene.environment = environment;
      for (const [g, v] of saved) g.visible = v;
    }
    void Promise.all(pending).then(done);
    return () => {
      live = false;
      window.clearTimeout(giveUp);
    };
  }, [when, gl, camera, scene, links, outputs, onReady]);
  return null;
}

/**
 * A cheap fingerprint of everything a chapter draws: each drawable's material ids and versions
 * (three bumps `version` on `needsUpdate`). It changes when a model streams in or a material is
 * replaced or recompiled, which is exactly when the chapter needs compiling again.
 */
function materialSignature(root: THREE.Object3D): string {
  let n = 0;
  let h = 0;
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) {
      n += 1;
      h = (Math.imul(h, 31) + mat.id * 1009 + mat.version) | 0;
    }
  });
  return `${n}:${h}`;
}

/** Runs `onCommit` once its Suspense boundary has committed (the scene's content exists). */
function Committed({ onCommit }: { onCommit: () => void }) {
  useEffect(() => onCommit(), [onCommit]);
  return null;
}

/**
 * Mounts one chapter's scene and registers its group with the Director. Once the scene's content
 * is in (after its Suspense boundary resolves), its shaders compile off the main thread and its
 * textures upload, while it is still hidden in the warm window. (Compiling on mount, as before, compiled an empty
 * group: the shaders then linked synchronously on the chapter's first frame.)
 */
function ChapterSlot({
  id,
  frame,
  links,
  outputs,
}: {
  id: string;
  frame: JourneyFrame;
  links: DirectorLinks;
  /** Every output the scene may be drawn to while mounted, so shaders compile for each. */
  outputs: readonly Output[];
}) {
  const ref = useRef<THREE.Group>(null);
  const { gl, camera, scene } = useThree();
  const impl = implementations[id];

  // Cooling: free the GPU copies of this chapter's maps that no other chapter still draws
  // (releaseTextures; step 8). Read in a layout cleanup, while the group still holds its content;
  // released a task later, after React has detached it (a StrictMode re-run cancels).
  const release = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useLayoutEffect(() => {
    clearTimeout(release.current);
    const group = ref.current;
    return () => {
      const textures = group ? chapterTextures(group) : [];
      release.current = setTimeout(() => {
        const freed = releaseTextures(textures, scene);
        performance.mark(`cool:${id}:textures ${freed}/${textures.length}`);
      }, 0);
    };
  }, [id, scene]);

  // A layout effect, and the group starts hidden: a chapter mounting at a boundary used to stay
  // visible (unregistered) for one frame, so two chapters' lights were on together and every lit
  // material of the entering chapter linked a two-rig variant (the entry freezes of SC08, SC11).
  useLayoutEffect(() => {
    const group = ref.current;
    if (!group) return;
    links.groups.set(id, group);
    group.visible = frame.id === id;
    return () => {
      links.groups.delete(id);
    };
  }, [id, links, frame]);

  const compile = useCallback(() => {
    const group = ref.current;
    if (!group) return;
    let live = true;
    let busy = false;
    let compiled = '';
    const run = () => {
      if (!live || busy) return;
      // On screen too: after a jump the chapter is visible from its first frame, and what is out
      // of view (SC11c's cast down the farm road) used to link only when it came into view, a
      // dozen skinned programs in one frame (a 1 s freeze scrolling on from a jump to SC11c t 0.01,
      // step 8). The compile is asynchronous; the uploads below stay hidden-only (`wanted`).
      // this chapter's own environment (registered when it loads; part of the program key)
      const environment = getEnvironment(impl?.environment?.key);
      const signature = () => `${materialSignature(group)}|${environment?.uuid ?? ''}`;
      if (signature() === compiled) return;
      busy = true;
      // user-timing marks: scripts/measure-freezes.ts --why lines hitches up with warm-ups
      performance.mark(`warm:${id}:start`);
      const index = chapters.findIndex((c) => c.id === id);
      const opening = useJourneyStore.getState().activeIndex === 0 && index <= OPENING_LAST;
      // still hidden and still mounted: otherwise the chapter's own frames take over
      const wanted = () => live && frame.id !== id;
      let pending: Promise<unknown>;
      if (opening) {
        // behind the start gate: in one task, the sooner the better
        const s0 = performance.now();
        pending = compileChapter(gl, camera, group, environment, outputs);
        performance.measure(`warm:${id}:compile-sync`, { start: s0 });
        // Read after the compile's synchronous part: compiling a transparent double-sided material
        // sets needsUpdate (three compiles each side), which bumps its version. Read before, the
        // signature never matched again and SC11c and SC13 recompiled every 500 ms while warm.
        compiled = signature();
      } else {
        // mid-journey: a few objects per frame (one task was 66–98 ms on Low, step 8)
        const s0 = performance.now();
        const { issued, linked } = compileChapterInFrames(
          gl,
          camera,
          group,
          environment,
          outputs,
          () => live,
        );
        pending = issued.then((complete) => {
          performance.measure(`warm:${id}:compile-sliced`, { start: s0 });
          // as above, read once every object has been issued; dropped half-way: try again
          if (complete) compiled = signature();
          return linked;
        });
      }
      void pending
        .then(async () => {
          if (!wanted()) return;
          if (opening) {
            // behind the start gate: all at once, and a real draw (primeChapter)
            uploadTextures(gl, group);
            primeChapter(gl, camera, group, environment);
            if (index === OPENING_LAST) useJourneyStore.getState().setOpeningWarm();
            return;
          }
          // mid-journey: textures, then vertex buffers (src/engine/assets/uploadGeometry.ts), a few
          // per frame so the chapter on screen keeps its frame rate
          const u0 = performance.now();
          if (!(await uploadTexturesInFrames(gl, group, wanted))) return;
          performance.measure(`warm:${id}:textures`, { start: u0 });
          const g0 = performance.now();
          await uploadGeometryInFrames(gl, camera, group, wanted);
          performance.measure(`warm:${id}:geometry`, { start: g0 });
        })
        .finally(() => {
          performance.mark(`warm:${id}:end`);
          busy = false;
        });
    };
    // a frame later: the scene's own effects (materials made in effects) have run
    requestAnimationFrame(run);
    // Content that arrives later (models behind nested Suspense boundaries, materials patched after
    // mount) used to compile on the chapter's first visible frame: 1–2 s freezes on entry
    // (scripts/measure-freezes.ts --why). While the chapter stays hidden in the warm window, compile
    // again whenever its set of materials changes. Unchanged: no GL work at all.
    const timer = window.setInterval(run, 500);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [gl, camera, outputs, frame, id, impl]);

  if (!impl) return null;
  const { Scene } = impl;
  return (
    <group ref={ref} visible={false}>
      {/* Per-chapter boundary: a chapter streaming in assets never blanks the others. */}
      <Suspense fallback={null}>
        <Scene id={id} frame={frame} />
        <Committed onCommit={compile} />
      </Suspense>
    </group>
  );
}

function OverlayLayer({ links }: { links: DirectorLinks }) {
  const layer = useRef<HTMLDivElement>(null);
  // first paint of every card at load, not mid-scroll (src/ui/prepaint.ts)
  useEffect(() => {
    if (!layer.current) return;
    const stopFit = fitCards(layer.current);
    const stopPaint = prepaintCards(layer.current, overlayStyles.prepaint ?? 'prepaint', () =>
      links.overlays.values(),
    );
    return () => {
      stopFit();
      stopPaint();
    };
  }, [links]);
  return (
    <div ref={layer} className={overlayStyles.layer}>
      {overlayDefs.map((def) => (
        <section
          key={def.key}
          aria-label={def.label}
          className={`${overlayStyles.panel} ${overlayStyles[def.placement]} ${def.variant ? overlayStyles[def.variant] : ''}`}
          ref={(el) => {
            if (el) {
              // React re-runs this inline ref on every re-render (e.g. when the active chapter
              // changes). Re-creating the entry reset `last`/`visible` while the DOM still showed
              // the panel, so the Director never hid it again: SC04's Education panel stayed on
              // screen in SC05 after a jump (found in P4). Keep the entry for the same element.
              if (links.overlays.get(def.key)?.el === el) return;
              el.inert = true;
              el.setAttribute('aria-hidden', 'true');
              el.style.setProperty('--o', '0');
              el.style.visibility = 'hidden';
              links.overlays.set(def.key, {
                el,
                chapterId: def.chapterId,
                rest: def.rest,
                half: def.band ?? DEFAULT_BAND,
                holdToEnd: def.holdToEnd ?? false,
                reveal: buildReveal(el, {
                  editorial: def.variant === 'editorial' || def.variant === 'world',
                  plain: def.variant === 'world',
                  reduced: prefersReducedMotion(),
                }),
                last: 0,
                visible: false,
              });
            }
            // (no delete on null: React passes null before re-attaching the same element; the
            // whole layer only unmounts with the Journey, taking the links object with it)
          }}
        >
          {def.variant === 'card' || def.variant === 'world' ? (
            def.render()
          ) : (
            <div className={overlayStyles.fit} data-fit="">
              {def.render()}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

const num = (i: number) => String(i + 1).padStart(2, '0');

/**
 * The current section, for screen readers only: the story runs without on-screen UI (StoryMenu,
 * 2026-12-08). Changes once per section, never per frame.
 */
function StoryLine() {
  const current = useJourneyStore((s) => sectionIndexFor(s.activeIndex));
  return (
    <p className="visually-hidden" aria-live="polite">
      {num(current)} / {sections[current]?.label}
    </p>
  );
}

function NoWebGL() {
  return (
    <main className={styles.fallback}>
      <p className={styles.kicker}>Signal unavailable</p>
      <h1>The cinematic journey needs WebGL 2.</h1>
      <p>
        Everything is available in the <a href="/brief/">Mission Brief</a>, a fast, accessible
        version of this portfolio.
      </p>
      <ContactPanel id="fallback-contact" />
    </main>
  );
}

function JourneyCanvas() {
  const trackEl = useRef<HTMLDivElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const aspect = classifyAspect(viewport.w, viewport.h);
  const track = useMemo(() => buildTrack(chapters, aspect), [aspect]);
  const frame = useMemo(() => createJourneyFrame(), []);
  const styleRef = useRef<StyleBlendEffect>(null);
  const lensRef = useRef<LensEffect>(null);
  const links = useMemo<DirectorLinks>(
    () => ({
      groups: new Map(),
      overlays: new Map(),
      progressBar: null,
      progressText: null,
      track,
    }),
    // links is created once; track updates are written in the effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const master = useScrollMaster(trackEl, { scrub: SCRUB });
  // wheel/trackpad: capped per event and followed at a capped speed (one flick no longer flies the whole story)
  const entered = useJourneyStore((s) => s.entered);
  const enter = useJourneyStore((s) => s.enter);
  const assetsReady = useJourneyStore((s) => s.assetsReady);
  const setAssetsReady = useJourneyStore((s) => s.setAssetsReady);

  // Download the first scenes' files before any chapter mounts (the start gate shows the progress);
  // once the opening is warm, the rest of the journey follows (preloadAhead, below).
  useEffect(() => {
    const { critical, unsubscribe } = preloadJourney();
    let live = true;
    const giveUp = window.setTimeout(setAssetsReady, PRELOAD_GIVE_UP_MS);
    void critical.then(() => live && setAssetsReady());
    return () => {
      live = false;
      window.clearTimeout(giveUp);
      unsubscribe();
    };
  }, [setAssetsReady]);
  // every card's rest point, in page px: the wheel stops on each so no card is passed half drawn
  const restProgress = useMemo(
    () =>
      chapters
        .flatMap((c) => c.restPoints.map((r) => progressFor(track, c.id, r)))
        .sort((a, b) => a - b),
    [track],
  );
  // recomputed only when the page's height changes (no allocation per frame)
  const restCache = useRef({ height: -1, from: [] as readonly number[], px: [] as number[] });
  const restPixels = useCallback(() => {
    const height = document.documentElement.scrollHeight;
    const cache = restCache.current;
    if (cache.height !== height || cache.from !== restProgress) {
      cache.height = height;
      cache.from = restProgress;
      cache.px = detentRests(restProgress.map(master.scrollFor));
    }
    return cache.px;
  }, [restProgress, master]);
  const cardShown = useCallback(() => {
    for (const entry of links.overlays.values()) if (entry.entering) return false;
    return true;
  }, [links]);
  // where each card has gone on either side of its rest point (journey progress): the edge of its
  // readable band (restOpacity under 0.5), so one wheel gesture moves on from a card
  const cardExits = useMemo(
    () =>
      overlayDefs.map((d) => {
        const half = d.band ?? 0.12;
        const edge = half - Math.min(0.08, half * 0.4) / 2;
        return {
          at: progressFor(track, d.chapterId, d.rest),
          before: progressFor(track, d.chapterId, d.rest - edge),
          after: d.holdToEnd ? null : progressFor(track, d.chapterId, d.rest + edge),
        };
      }),
    [track],
  );
  const leaveCard = useCallback(
    (rest: number, dir: 1 | -1) => {
      for (const c of cardExits) {
        if (Math.abs(master.scrollFor(c.at) - rest) > 3) continue;
        const to = dir > 0 ? c.after : c.before;
        // a little beyond, so the easing glide crosses the edge while still moving (aimed exactly
        // at it, the ease's slow tail left the card on screen for another notch)
        return to === null ? rest : master.scrollFor(to) + dir * 0.06 * window.innerHeight;
      }
      return rest;
    },
    [cardExits, master],
  );
  usePacedWheel(!prefersReducedMotion() && entered, restPixels, leaveCard);
  useAutopilot(!prefersReducedMotion() && entered, restPixels, cardShown);

  const composerRef = useRef<EffectComposerImpl>(null);
  const tier = useJourneyStore((s) => s.tier);
  const webgl = useJourneyStore((s) => s.webgl);
  const activeIndex = useJourneyStore((s) => s.activeIndex);
  const openingWarm = useJourneyStore((s) => s.openingWarm);
  // the whole journey downloads once the opening is warm (or the visitor is in): before that, the
  // opening's warm-up has the bandwidth to itself (preload.ts)
  useEffect(() => {
    if (openingWarm || entered) preloadAhead(activeIndex, tier);
  }, [openingWarm, entered, activeIndex, tier]);
  const setWebgl = useJourneyStore((s) => s.setWebgl);
  const setNavigate = useJourneyStore((s) => s.setNavigate);
  const [reducedNotice, setReducedNotice] = useState(prefersReducedMotion);
  const sceneShown = useJourneyStore((s) => s.sceneShown);
  // no drawing behind the start gate's opaque cover (see store.sceneShown), and none before the
  // first scene's shaders have compiled (FirstFrame)
  const [firstFrameReady, setFirstFrameReady] = useState(false);
  const onFirstFrameReady = useCallback(() => setFirstFrameReady(true), []);
  useGsapDrivenFrames(webgl === 'ok' && firstFrameReady);

  useEffect(() => {
    links.track = track;
    frame.aspect = aspect;
  }, [links, track, frame, aspect]);

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // (The start gate locks scroll only while assets load; from its title on, scrolling enters.)

  // Hand-off: after Begin, the camera eases into SC02's first rest point (title card) in 1.5 s.
  // Entering by scrolling or by a jump skips it: the visitor's own input stays in charge. Any
  // input during the hand-off also cancels it, so it never fights the wheel.
  const enteredBy = useJourneyStore((s) => s.enteredBy);
  const handoffDone = useRef(false);
  useEffect(() => {
    if (enteredBy !== 'begin' || handoffDone.current) return;
    handoffDone.current = true;
    // the autopilot flies there itself
    if (prefersReducedMotion() || useJourneyStore.getState().autopilot) return;
    const meta = chapters.find((c) => c.id === 'sc02-room');
    if (!meta) return;
    const o = { p: master.state.progress };
    const tween = gsap.to(o, {
      p: progressFor(links.track, meta.id, meta.restPoints[0] ?? 0.5),
      duration: 1.5,
      ease: 'power2.inOut',
      onUpdate: () => master.scrollToProgress(o.p, false),
    });
    const cancel = () => void tween.kill();
    const opts = { once: true, passive: true } as const;
    window.addEventListener('wheel', cancel, opts);
    window.addEventListener('touchstart', cancel, opts);
    window.addEventListener('keydown', cancel, { once: true });
    return () => {
      tween.kill();
      window.removeEventListener('wheel', cancel);
      window.removeEventListener('touchstart', cancel);
      window.removeEventListener('keydown', cancel);
    };
  }, [enteredBy, master, links]);

  const jump = useCallback(
    (id: string) => {
      if (!useJourneyStore.getState().entered) enter('jump');
      const meta = chapters.find((c) => c.id === id);
      const target = progressFor(links.track, id, meta?.restPoints[0] ?? 0.05);
      const fade = fadeRef.current;
      if (prefersReducedMotion() || !fade) {
        master.jumpTo(target);
        return;
      }
      fade.style.opacity = '1';
      window.setTimeout(() => {
        master.jumpTo(target);
        // lift the fade only once the target chapter has drawn (a cold chapter used to show
        // black for over 1.5 s after the fade: UI_SCROLL_AUDIT.md J1)
        void waitForChapter(links, id).then(() => (fade.style.opacity = '0'));
      }, 180);
    },
    [links, master, enter],
  );

  // ←/→ keys step between rest points (native scroll keys still work)
  const step = useCallback(
    (dir: 1 | -1) => {
      const rests = chapters.flatMap((c) => c.restPoints.map((r) => progressFor(track, c.id, r)));
      const p = master.state.progress;
      const next =
        dir > 0
          ? rests.find((r) => r > p + 0.002)
          : [...rests].reverse().find((r) => r < p - 0.002);
      if (next === undefined) return false;
      // an eased flight (flight.ts); reduced motion goes straight there
      if (prefersReducedMotion()) master.scrollToProgress(next, false);
      else flyTo(master.scrollFor(next));
      return true;
    },
    [track, master],
  );

  // no scrollbar on the journey (base.css); the Mission Brief keeps its own
  useEffect(() => {
    document.documentElement.classList.add('no-scrollbar');
    return () => document.documentElement.classList.remove('no-scrollbar');
  }, []);

  // the quality tier as a document attribute, for tier-gated CSS (panel blur on High only)
  useEffect(() => {
    document.documentElement.dataset.tier = tier;
  }, [tier]);

  useEffect(() => {
    setNavigate(jump);
    return () => setNavigate(null);
  }, [jump, setNavigate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, dialog[open]')) return;
      if (step(e.key === 'ArrowRight' ? 1 : -1)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step]);

  const dpr = dprForBudget(viewport.w, viewport.h, window.devicePixelRatio, PIXEL_BUDGET_MP[tier]);
  const mounted = assetsReady
    ? chapters.filter(
        (_, i) =>
          Math.abs(i - activeIndex) <= WARM_WINDOW || (activeIndex === 0 && i === OPENING_LAST),
      )
    : [];
  // Low tier has no post chain; it gets a minimal one only while art-style chapters are near.
  const lowStyle = tier !== 'balanced' && mounted.some((c) => c.act === 'beyond');
  // ...and mounts it a chapter earlier, switched off, so its merged effect shader links in the
  // background (WarmComposer) instead of on its first frame (Low: 100–200 ms at SC09b t 0.04)
  const styleNear =
    tier !== 'balanced' &&
    assetsReady &&
    chapters.some((c, i) => c.act === 'beyond' && Math.abs(i - activeIndex) <= WARM_WINDOW + 1);
  const composer = tier === 'balanced' || lowStyle;
  // Off Balanced the post chain comes and goes with the warm window, and every mounted chapter
  // switches between the two program variants when it does (Low: 458 ms at SC09 as SC10 came near).
  // Warm both, so whichever is live when a chapter shows is already linked.
  const outputs = tier === 'balanced' ? BALANCED_OUTPUTS : TOGGLING_OUTPUTS;

  return (
    <>
      {/* data-journey-canvas: the start gate's push-in and parallax (cleared before the journey) */}
      <div className={styles.canvas} aria-hidden="true" data-journey-canvas>
        <Canvas
          frameloop="never"
          dpr={dpr}
          shadows="percentage"
          camera={{ fov: 45, near: 0.05, far: 2000 }}
          // Balanced anti-aliases in post (SMAA); MSAA on the canvas would be wasted there.
          gl={{ antialias: false, powerPreference: 'high-performance' }}
          onCreated={({ gl }) => {
            // each program's first use asked the driver for its logs, a blocking round trip of up
            // to 60 ms mid-scroll; the checks only help while developing
            gl.debug.checkShaderErrors = import.meta.env.DEV;
            const el = gl.domElement;
            el.addEventListener('webglcontextlost', (e) => {
              e.preventDefault();
              setWebgl('lost');
            });
            el.addEventListener('webglcontextrestored', () => setWebgl('ok'));
          }}
        >
          <ToneMappingOwner composer={composer} mounted={false} />
          <StyleSync frame={frame} effect={styleRef} lensAhead={tier === 'balanced'} />
          <LensSync effect={lensRef} />
          <Director master={master.state} frame={frame} links={links} />
          <FirstFrame
            when={(sceneShown || entered) && assetsReady}
            links={links}
            outputs={outputs}
            onReady={onFirstFrameReady}
          />
          {mounted.map((c) => (
            <ChapterSlot key={c.id} id={c.id} frame={frame} links={links} outputs={outputs} />
          ))}
          {tier === 'balanced' && (
            <EffectComposer ref={composerRef} multisampling={0}>
              <Lens ref={lensRef} />
              <Bloom
                mipmapBlur
                // HDR threshold: only genuinely bright pixels (screens, strips, light) bloom; a low
                // threshold spread a haze over the whole night frame (found in P3 review).
                intensity={0.45}
                luminanceThreshold={1}
                luminanceSmoothing={0.15}
                radius={0.6}
              />
              <SMAA />
              <ToneMapping mode={ToneMappingMode.AGX} />
              <StyleBlend ref={styleRef} />
            </EffectComposer>
          )}
          {styleNear && <WarmComposer composer={composerRef} when={!lowStyle} />}
          {styleNear && (
            <EffectComposer ref={composerRef} enabled={lowStyle} multisampling={0}>
              <Lens ref={lensRef} />
              <ToneMapping mode={ToneMappingMode.AGX} />
              <StyleBlend ref={styleRef} />
            </EffectComposer>
          )}
          {/* again after the composers: their mount forces NoToneMapping (see ToneMappingOwner) */}
          <ToneMappingOwner composer={composer} mounted={tier === 'balanced' || styleNear} />
        </Canvas>
      </div>
      <OverlayLayer links={links} />
      <div ref={fadeRef} className={styles.jumpFade} aria-hidden="true" />
      <StoryLine />

      {reducedNotice && (
        <div className={styles.notice} role="status">
          <p>
            Reduced motion is on. The <a href="/brief/">Mission Brief</a> has everything without
            animation.
          </p>
          <button type="button" onClick={() => setReducedNotice(false)}>
            Continue with the journey
          </button>
        </div>
      )}
      {webgl === 'lost' && (
        <div className={styles.notice} role="alert">
          <p>
            Signal lost: the graphics context was reset.{' '}
            <a href="/brief/">Open the Mission Brief</a> or reload the page.
          </p>
          <button type="button" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      )}

      <ScrollTrack ref={trackEl} screens={track.totalScreens} />
    </>
  );
}

/** The cinematic journey, or the no-WebGL fallback. */
export function Journey() {
  const setTier = useJourneyStore((s) => s.setTier);
  const [recommendation] = useState(() => recommendTier(readDeviceSignals()));

  useEffect(() => {
    if (recommendation === 'brief') return;
    setTier(readTierOverride() ?? recommendation);
  }, [recommendation, setTier]);

  if (recommendation === 'brief') return <NoWebGL />;
  return <JourneyCanvas />;
}

import { useRef } from 'react';
import { headerTarget, sectionIndexFor, sections } from '../chapters/sections.ts';
import type { HeaderItem } from '../chapters/sections.ts';
import { content } from '../content/index.ts';
import { writeTierOverride } from '../engine/quality/detect.ts';
import type { QualityTier } from '../engine/quality/pixelBudget.ts';
import { useJourneyStore } from '../engine/store.ts';
import { FactText, shouldShow } from './FactText.tsx';
import styles from './StoryMenu.module.css';

/**
 * The story's only control (Raju, 2026-12-08: "when the actual story begins the whole screen should
 * not show any icons, just the story, and a menu icon at the top"; reference: sebastien-lempens.com).
 * Once the mission has started, one menu icon sits at the top right; it opens a side drawer with
 * the section links, the flight plan, the autopilot, graphics quality, Resume and Mission Brief.
 * A native modal dialog: focus stays inside, Esc closes it, focus returns to the icon, and the
 * page behind does not scroll (usePacedWheel ignores the wheel while a dialog is open).
 * Marked data-autopilot so opening it does not stop a running autopilot.
 */

const { identity, contact } = content;

/** Contact goes to the end of the journey: the final card. */
const CONTACT_CHAPTER = 'sc13-transmission';

const LINKS: ReadonlyArray<{ item: HeaderItem; label: string }> = [
  { item: 'about', label: 'About' },
  { item: 'experience', label: 'Experience' },
  { item: 'projects', label: 'Projects' },
  { item: 'contact', label: 'Contact' },
];

const num = (i: number) => String(i + 1).padStart(2, '0');
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function StoryMenu() {
  const dialog = useRef<HTMLDialogElement>(null);
  const navigate = useJourneyStore((s) => s.navigate);
  const current = useJourneyStore((s) => sectionIndexFor(s.activeIndex));
  const active = sections[current]?.header ?? null;
  const autopilot = useJourneyStore((s) => s.autopilot);
  const setAutopilot = useJourneyStore((s) => s.setAutopilot);
  const tier = useJourneyStore((s) => s.tier);
  const setTier = useJourneyStore((s) => s.setTier);

  const close = () => dialog.current?.close();
  const go = (chapterId: string | null) => {
    if (!chapterId || !navigate) return;
    setAutopilot(false);
    close();
    navigate(chapterId);
  };
  const chooseTier = (t: QualityTier) => {
    setTier(t);
    writeTierOverride(t);
  };

  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        aria-haspopup="dialog"
        data-autopilot
        onClick={() => dialog.current?.showModal()}
      >
        <span className={styles.lines} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className={styles.caption}>Menu</span>
      </button>

      <dialog
        ref={dialog}
        className={styles.drawer}
        aria-label="Menu"
        data-autopilot
        onClick={(e) => {
          // a click on the dimmed backdrop (the dialog element itself) closes it
          if (e.target === e.currentTarget) close();
        }}
      >
        <div className={styles.body}>
          <div className={styles.head}>
            <p className={styles.brand}>
              <FactText fact={identity.name} />
              <span className={styles.role}>
                <FactText fact={identity.shortRole} />
              </span>
            </p>
            <button type="button" className={styles.close} onClick={close}>
              <span className="visually-hidden">Close menu</span>
              <span className={styles.cross} aria-hidden="true" />
            </button>
          </div>

          <p className={styles.now}>
            <span className={styles.nowNum}>{num(current)}</span> / {sections[current]?.label}
          </p>

          <nav aria-label="Primary" className={styles.links}>
            {LINKS.map(({ item, label }) => (
              <button
                key={item}
                type="button"
                aria-current={active === item ? 'location' : undefined}
                onClick={() => go(item === 'contact' ? CONTACT_CHAPTER : headerTarget(item))}
              >
                {label}
              </button>
            ))}
          </nav>

          <h2 className={styles.heading}>Flight plan</h2>
          <ol className={styles.plan}>
            {sections.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  aria-current={i === current ? 'location' : undefined}
                  onClick={() => go(s.target)}
                >
                  <span className={styles.planNum}>{num(i)}</span> {s.label}
                </button>
              </li>
            ))}
          </ol>

          <div className={styles.controls}>
            {!reducedMotion() && (
              <button
                type="button"
                className={styles.autopilot}
                aria-pressed={autopilot}
                onClick={() => {
                  setAutopilot(!autopilot);
                  close();
                }}
              >
                <span
                  className={autopilot ? styles.pauseIcon : styles.playIcon}
                  aria-hidden="true"
                />
                {autopilot ? 'Stop autopilot' : 'Autopilot'}
              </button>
            )}
            <p className={styles.quality}>
              Graphics{' '}
              {(['balanced', 'low'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tier === t}
                  onClick={() => chooseTier(t)}
                >
                  {t === 'balanced' ? 'High' : 'Low'}
                </button>
              ))}
            </p>
          </div>

          <div className={styles.foot}>
            {shouldShow(contact.resumeUrl) && (
              <a className={styles.pill} href={contact.resumeUrl.value} download>
                <FactText fact={contact.resumeUrl}>Resume</FactText>
              </a>
            )}
            <a
              className={shouldShow(contact.resumeUrl) ? styles.quiet : styles.pill}
              href="/brief/"
            >
              Mission Brief
            </a>
          </div>
        </div>
      </dialog>
    </>
  );
}

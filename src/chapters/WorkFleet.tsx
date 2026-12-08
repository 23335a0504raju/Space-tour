import type { Experience, WorkProject } from '../content/index.ts';
import { FactText, shouldShow } from '../ui/FactText.tsx';
import { PROJECT_MEDIA } from '../ui/projectMedia.ts';
import { ROCK_ANCHOR } from './outbound/outbound.ts';
import styles from './overlays.module.css';

/** The job's projects with a public site that may be shown. */
export const fleetProjects = (job: Experience): readonly WorkProject[] =>
  job.projects.filter(
    (p) =>
      shouldShow(p.name) &&
      shouldShow(p.publicPermission) &&
      p.publicPermission.value &&
      shouldShow(p.links) &&
      p.links.value.live !== undefined,
  );

/**
 * The sites built in one job (SC07, in the asteroid belt): a card each with the site's own home
 * page, what it is, and the way to it. The empty box under each card is where the scene puts that
 * card's asteroid (outbound/FleetRocks.tsx). Every word comes from src/content/experience.ts.
 */
export function WorkFleet({ job }: { job: Experience }) {
  return (
    <>
      <p className={styles.kicker}>Charted in the belt</p>
      <h2 className={styles.heading}>
        Developed at <FactText fact={job.organisation} />
      </h2>
      <ul className={styles.sites}>
        {fleetProjects(job).map((p) => (
          <li key={p.id}>
            <div className={styles.site}>
              {PROJECT_MEDIA[p.id] && (
                <img
                  src={PROJECT_MEDIA[p.id]}
                  alt={`Home page of ${p.name.value}`}
                  width={720}
                  height={405}
                  decoding="async"
                />
              )}
              <div className={styles.siteText}>
                <h3>
                  <FactText fact={p.name} />
                  <a
                    className={styles.visit}
                    href={p.links.value.live}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Visit ${p.name.value}`}
                  >
                    Visit ↗
                  </a>
                </h3>
                <p>
                  <FactText fact={p.summary} />
                </p>
              </div>
            </div>
            <div className={styles.rock} {...{ [ROCK_ANCHOR]: '' }} aria-hidden="true" />
          </li>
        ))}
      </ul>
    </>
  );
}

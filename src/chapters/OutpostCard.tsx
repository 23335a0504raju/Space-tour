import type { Experience, WorkProject } from '../content/index.ts';
import { FactText, shouldShow } from '../ui/FactText.tsx';
import { OUTPOST_SITES } from './outbound/outposts.ts';
import styles from './overlays.module.css';

/** A job's projects that have an outpost in the belt and may be shown, in outpost order. */
export function outpostProjects(job: Experience): readonly WorkProject[] {
  return OUTPOST_SITES.flatMap((site) => {
    const p = job.projects.find((x) => x.id === site);
    const ok =
      p &&
      shouldShow(p.name) &&
      shouldShow(p.publicPermission) &&
      p.publicPermission.value &&
      shouldShow(p.links) &&
      p.links.value.live !== undefined;
    return ok ? [p] : [];
  });
}

const host = (url: string) => new URL(url).host.replace(/^www\./, '');

/**
 * The log card beside one survey outpost (SC07): which site the hologram shows, what it is, what
 * was done on it, and the way there. Every word comes from src/content/experience.ts.
 */
export function OutpostCard({
  job,
  project,
  index,
  total,
}: {
  job: Experience;
  project: WorkProject;
  index: number;
  total: number;
}) {
  const live = project.links.value.live ?? '';
  const did = shouldShow(project.contribution) ? project.contribution.value : [];
  return (
    <>
      <p className={styles.kicker}>
        Outpost {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
      </p>
      <h3 className={styles.showTitle}>
        <FactText fact={project.name} />
      </h3>
      <p className={styles.role}>
        Developed at <FactText fact={job.organisation} />
      </p>
      <p className={styles.showLead}>
        <FactText fact={project.summary} />
      </p>
      {did.length > 1 ? (
        <ul className={styles.showList}>
          {did.map((d) => (
            <li key={d}>
              <FactText fact={project.contribution}>{d}</FactText>
            </li>
          ))}
        </ul>
      ) : (
        did[0] && (
          <p className={styles.outpostDid}>
            <FactText fact={project.contribution}>{did[0]}</FactText>
          </p>
        )
      )}
      <p className={styles.showActions}>
        <a className={styles.bay} href={live} target="_blank" rel="noopener noreferrer">
          Visit the site
        </a>
        <span className={styles.outpostHost}>
          <FactText fact={project.links}>{host(live)}</FactText>
        </span>
      </p>
    </>
  );
}

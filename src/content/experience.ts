import { confirmed, conflict, fromSource, missing } from './fact.ts';
import { SRC } from './sources.ts';
import type { Experience, WorkProject } from './types.ts';

/**
 * Internship project TEMPLATE. Raju will supply the real details later
 * (instruction, 2026-11-16). Every field is `missing`, so nothing here is
 * rendered in production until it is filled in and confirmed.
 */
const projectTemplate = (id: string, hint: string): WorkProject => ({
  id,
  name: missing('Project name', `Template. ${hint}`),
  summary: missing('One-sentence description of what the project does.', 'Template.'),
  contribution: missing(
    ['What you built or owned', 'A technical decision you made', 'How it was shipped / deployed'],
    'Template: 2–4 verified bullet points on your personal contribution.',
  ),
  stack: missing(['Technology 1', 'Technology 2'], 'Template: technologies you actually used.'),
  links: missing({}, 'Template: live / repository / demo links, only if public.'),
  publicPermission: missing(
    false,
    'Confirm the employer allows this project to be shown publicly (confidentiality).',
  ),
});

const U = [SRC.userSpotmies];
const LATER = 'Raju will send the full brief and links later (2026-11-24).';
const A = [SRC.userAnswers];
/** Raju, 2026-11-24: "yes no issue, under Spotmies mention them". */
const permission = () => confirmed(true, A, 'Raju confirmed these may be named under Spotmies.');

const SITES = [SRC.userSites];
const DEVELOPED = () =>
  fromSource(
    ['Worked on and developed it'],
    SITES,
    'Raju: "spotmies projects i worked on and developed". Send what you built on it in particular.',
  );
/** A one-line description taken from the site's own words, and its public address. */
const site = (url: string, summary: string) => ({
  summary: fromSource(summary, [url, SRC.userSites], "The site's own description, shortened."),
  links: confirmed({ live: url }, SITES, 'Address supplied by Raju.'),
});
const stackLater = () => missing(['Technology 1'], `Not stated yet. ${LATER}`);

/**
 * Spotmies projects as Raju described them (sessions, 2026-11-24 and 2026-12-08). What he built is
 * only what he said; what each product is comes from its own site. The rest stays `missing`.
 */
const spotmiesProjects: readonly WorkProject[] = [
  {
    id: 'sports-paramount',
    name: fromSource('Sports Paramount', [...U, SRC.siteSportsParamount]),
    ...site(
      SRC.siteSportsParamount,
      'Competitive sports tournaments: register once, take part in many events.',
    ),
    contribution: fromSource(
      [
        'Designed the complete architecture',
        'Built it end to end on my own, from the start to a fully functional product',
      ],
      U,
      'Raju: "fully handled by me, complete architecture to full functional, start to end".',
    ),
    stack: stackLater(),
    publicPermission: permission(),
  },
  {
    id: 'spotmies-cloud',
    name: fromSource('Cloud and AWS management', U),
    summary: fromSource('AWS messaging and access management, and internal tools.', U),
    contribution: fromSource(
      [
        'Worked with AWS end to end: SMS, SNS and IAM',
        'Connected the services and kept them working',
        'Built internal tools',
      ],
      [...U, ...A],
      'Raju: "in cloud I completely worked with AWS, SMS, SNS, IAM connectivity and working".',
    ),
    stack: fromSource(['AWS SNS', 'AWS SMS', 'AWS IAM'], U),
    links: missing({}, 'Internal work: probably no public links.'),
    publicPermission: permission(),
  },
  {
    id: 'mutiny',
    name: fromSource('MutinyX', [SRC.siteMutiny, SRC.userSites]),
    ...site(SRC.siteMutiny, 'One network where creators, brands and agencies connect.'),
    contribution: DEVELOPED(),
    stack: stackLater(),
    publicPermission: permission(),
  },
  {
    id: 'chamillion',
    name: fromSource('Chamillion', [SRC.siteChamillion, SRC.userSites]),
    ...site(SRC.siteChamillion, 'WhatsApp, email and calls in one workspace, with one inbox.'),
    contribution: DEVELOPED(),
    stack: stackLater(),
    publicPermission: permission(),
  },
  {
    id: 'openplan-ai',
    name: fromSource('OpenPlan AI', [...U, SRC.siteOpenPlan]),
    ...site(SRC.siteOpenPlan, 'The AI planning layer for hardware teams.'),
    contribution: fromSource(['Built the landing page'], U, 'Confirm this was your build.'),
    stack: stackLater(),
    publicPermission: permission(),
  },
  {
    id: 'referral-bazaar',
    name: fromSource('Referral Bazaar', [SRC.siteReferralBazaar, SRC.userSites]),
    ...site(SRC.siteReferralBazaar, 'A referral rewards platform for shop owners across India.'),
    contribution: DEVELOPED(),
    stack: stackLater(),
    publicPermission: permission(),
  },
  {
    id: 'scaleup-stories',
    name: fromSource('ScaleUp Stories', [SRC.siteScaleUp, SRC.userSites]),
    ...site(SRC.siteScaleUp, 'A podcast of founder stories, for builders and founders.'),
    contribution: DEVELOPED(),
    stack: stackLater(),
    publicPermission: permission(),
  },
];

export const experience: readonly Experience[] = [
  {
    id: 'spotmies',
    organisation: fromSource('Spotmies LLP', [SRC.linkedinExperience, SRC.resume]),
    role: confirmed(
      'Full-Stack Developer',
      [...A, SRC.resume2026, SRC.linkedin],
      'Raju chose "Full stack developer" (2026-11-24). LinkedIn experience says "Mern Stack Developer".',
    ),
    period: conflict(
      { start: 'Dec 2025', end: 'Present' },
      [SRC.linkedinExperience, SRC.resume2026],
      'Still open: LinkedIn says Dec 2025 – Present (full-time); the current resume says Dec 2025 – Jun 2026 (intern). Are you still at Spotmies?',
    ),
    summary: fromSource(
      'Builds and ships full-stack features with React.js and Node.js, from API design to frontend integration: RESTful APIs used by both web and mobile apps, and production deployments on Vercel and Render.',
      [SRC.linkedinExperience, SRC.resume],
      'Rephrased from the LinkedIn description. Its "zero-downtime release strategies" claim is left out until there is evidence (decision B3-5). Approve wording.',
    ),
    responsibilities: fromSource(
      [
        'Integrated Redis for API response caching, session storage and rate limiting, cutting average API response time by about 20–40%',
        'Raised test coverage from about 30% to 60% with JUnit/TestNG unit and integration tests and Postman API checks',
        'Containerised services with Docker and automated builds and deployments with Jenkins and GitHub Actions',
        'Payment handling, bug fixes, and cloud and database management',
        'Git and repository management across projects',
        'Agile/Scrum: sprint planning, daily stand-ups and code reviews',
      ],
      [...U, SRC.resume2026, ...A],
      `Raju's message and the current resume's Spotmies bullets; the metrics are the resume's own, published on Raju's word ("no proof required", 2026-11-24). ${LATER}`,
    ),
    lessons: fromSource(
      [
        'Real-time is harder than it looks: the hard part is not sending the data but handling reconnections, dropped connections and stale state.',
        'A model is only as good as its data: the algorithm is the easy 20 percent; making the data trustworthy is the other 80.',
        'Performance is a feature: caching the right things, indexing the right columns, and not asking the database the same question a hundred times.',
      ],
      [SRC.postSpotmiesLessons],
      'Condensed from Raju\'s own LinkedIn post ("Three lessons that genuinely changed how I build"). Approve wording.',
    ),
    projects: spotmiesProjects,
  },
  {
    id: 'pit-solutions',
    organisation: fromSource('PIT Solutions', [SRC.resume, SRC.linkedinExperience]),
    role: confirmed(
      'Frontend Developer Intern',
      [...A, SRC.resume2026, SRC.linkedinExperience],
      'Raju chose "frontend developer" (2026-11-24); the resume and LinkedIn both say it was an internship.',
    ),
    period: fromSource(
      { start: 'Dec 2022', end: 'May 2023' },
      [SRC.resume2026, SRC.resume],
      'The current resume. LinkedIn says Jun 2023.',
    ),
    summary: fromSource(
      'Built 5+ responsive frontend modules for client dashboards with React.js and JavaScript, integrating REST APIs and using Git for version control.',
      [SRC.resume2026],
      'From the current resume.',
    ),
    projects: [
      projectTemplate(
        'pit-solutions-project-1',
        'No project named on the resume or LinkedIn (checked 2026-11-24).',
      ),
    ],
  },
];

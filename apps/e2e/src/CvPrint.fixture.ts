/** Data of a long CV and the CV labels, so the printed CV spans several A4 pages. No imports: usable from a plain Node script. */

export const CV_PRINT_LABEL = 'Print / Save as PDF';

export const CV_PRINT_SECRET_COMPANY_PREFIX = 'Print Secret Co';

export const CV_PRINT_SECRET_PHONE = '+1 555 0177';

export const CV_PRINT_SECRET_EMAIL = 'print-secret@example.com';

const COMPANY_COUNT = 3;
const ROLES_PER_COMPANY = 2;
const PROJECT_COUNT = 5;
const BULLETS_PER_ROLE = 4;
const SKILL_LEVELS = ['Proficient', 'Intermediate', 'Working Knowledge', 'Others'];
const SKILLS_PER_LEVEL = 6;

const bullets = (seed: string): string =>
  `<ul>${Array.from(
    { length: BULLETS_PER_ROLE },
    (_, index) =>
      `<li>${seed} point ${index + 1}: <strong>owned</strong> the delivery of a feature end to end, reviewed the work of the team and tuned the rendering strategy until the pages stayed fast under real traffic.</li>`,
  ).join('')}</ul>`;

/** The cv-common-text document values: every label in the one `text` record, the empty-state text beside it. */
export const commonTextValues = (): { text: Record<string, string>; noCvText: string } => ({
  text: commonTextLabels(),
  noCvText: '<p>No CV is live yet.</p>',
});

const commonTextLabels = (): Record<string, string> => ({
  summary: 'About me',
  skills: 'Skills',
  experiences: 'Work experiences',
  projects: 'Projects',
  achievements: 'Achievements',
  educations: 'Educations',
  languages: 'Languages',
  reference: 'References',
  phone: 'Phone',
  technologies: 'Technologies',
  teamSize: 'Team of',
  webLink: 'Live',
  projectLink: 'Repository',
  print: CV_PRINT_LABEL,
  featuredProject: CV_B_FEATURED_LABEL,
  showAvatar: 'Photo',
  headerStyle: 'Dark header',
  printColor: 'Black and white',
  featuredProjectFirst: 'Featured project first',
  years: 'years',
  spotlight: 'Spotlight',
  project: 'Project',
});

export const cvPayload = (
  name: string,
  position: string,
  secretCompany: string,
): { values: Record<string, unknown>; components: Record<string, unknown[]> } => ({
  values: {
    name,
    position,
    isMain: true,
    summary:
      '<p><strong>6 years</strong> building production frontend with <strong>React</strong> and <strong>TypeScript</strong>, apps used by millions, with a focus on rendering strategy, caching and mentoring.</p>',
  },
  components: {
    skills: SKILL_LEVELS.flatMap((level) =>
      Array.from({ length: SKILLS_PER_LEVEL }, (_, index) => ({
        values: { skill: `${level} skill ${index + 1}`, level },
      })),
    ),
    experiences: Array.from({ length: COMPANY_COUNT }, (_company, companyIndex) => ({
      values: {
        company: companyIndex === 0 ? secretCompany : `Company ${companyIndex + 1}`,
        location: 'Da Nang',
        period: `${2010 + companyIndex * 4} - ${2014 + companyIndex * 4}`,
      },
      components: {
        roles: Array.from({ length: ROLES_PER_COMPANY }, (_role, roleIndex) => ({
          values: {
            position: `Role ${companyIndex + 1}.${roleIndex + 1}`,
            period: `${2010 + companyIndex * 4 + roleIndex} - ${2012 + companyIndex * 4 + roleIndex}`,
            techStacks: ['React', 'Next.js', 'TypeScript', 'Tailwind CSS', 'GraphQL'],
            responsibilities: bullets(`Role ${companyIndex + 1}.${roleIndex + 1}`),
          },
        })),
      },
    })),
    projects: Array.from({ length: PROJECT_COUNT }, (_, index) => ({
      values: {
        name: `Project ${index + 1}`,
        teamSize: 3 + index,
        role: 'Frontend Developer',
        liveLink: `https://example.com/project-${index + 1}`,
        techStack: ['React', 'Next.js', 'TypeScript'],
        responsibilities: bullets(`Project ${index + 1}`),
      },
    })),
    educations: [
      {
        values: {
          degree: 'Bachelor of Software Engineering',
          institution: 'Example University',
          period: '2006 - 2010',
          location: 'Da Nang',
        },
      },
    ],
    languages: [
      { values: { language: 'English', level: 'Professional' } },
      { values: { language: 'Vietnamese', level: 'Native' } },
    ],
    references: [
      { values: { name: 'Reference One', role: 'Engineering Manager', phone: '+84 900 000 001' } },
      { values: { name: 'Reference Two', role: 'Tech Lead', phone: '+84 900 000 002' } },
    ],
  },
});

export const CV_B_FEATURED_LABEL = 'Featured project';

export const CV_B_LIVE_LINK = 'https://example.com/cv-b-live-project';

export const CV_B_ROLE_LIVE_LINK = 'https://example.com/cv-b-role-live-project';

/** The skill groups of the CV-B payload: the `h3` text of each group (the page adds a colon with CSS, so the accessible name is `<group>:`) and the text of each skill item, a comma after all but the last (`name (<experience> <years>),` or `name,`). */
export const CV_B_SKILL_GROUPS = [
  { group: 'Core Skills', pills: ['React (4years),', 'TypeScript (3years)'] },
  { group: 'Ways of working', pills: ['Ownership,', 'Code review'] },
];

export const CV_B_TOOLBAR_LABELS = ['Dark header', 'Black and white', 'Featured project first'];

/** A CV-B with one featured project, two skill groups with nested skills, one role with two projects, one education and one language. */
export const cvBPayload = (
  name: string,
  position: string,
  secretCompany: string,
): { values: Record<string, unknown>; components: Record<string, unknown> } => ({
  values: {
    name,
    position,
    summary: '<p>Frontend developer with <strong>7 years</strong> of experience.</p>',
  },
  components: {
    featuredProject: [
      {
        values: {
          name: 'Featured Harbor Site',
          context: 'Featured Studio',
          role: 'Lead Developer',
          period: '03/2025 - 12/2025',
          teamSize: 3,
          summary: 'A yearly wrap-up site for every player.',
          impact: '<ul><li>Served <strong>2M users</strong> with server rendering.</li></ul>',
          techStack: ['React', 'Next.js'],
          liveLink: CV_B_LIVE_LINK,
        },
      },
    ],
    skills: [
      {
        values: { name: 'Core Skills' },
        components: {
          items: [
            { values: { name: 'React', experience: 4 } },
            { values: { name: 'TypeScript', experience: 3 } },
          ],
        },
      },
      {
        values: { name: 'Ways of working' },
        components: {
          items: [{ values: { name: 'Ownership' } }, { values: { name: 'Code review' } }],
        },
      },
    ],
    experiences: [
      {
        values: { company: secretCompany, location: 'Da Nang' },
        components: {
          roles: [
            {
              values: {
                jobTitle: 'Senior Developer',
                period: '05/2023 - Present',
                achievements: '<ul><li>Mentored five developers.</li></ul>',
              },
              components: {
                projects: [
                  {
                    values: {
                      name: 'Role Project One',
                      summary: 'The first project of the role.',
                      teamSize: 4,
                      techStack: ['Next.js', 'Strapi'],
                      liveLink: CV_B_ROLE_LIVE_LINK,
                      contributions: '<ul><li>Moved the site to the App Router.</li></ul>',
                    },
                  },
                  {
                    values: {
                      name: 'Role Project Two',
                      summary: 'The second project of the role.',
                      teamSize: 2,
                      techStack: ['GraphQL'],
                      contributions: '<ul><li>Built the schema.</li></ul>',
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    ],
    educations: [
      {
        values: {
          institution: 'Example Tech University',
          degree: 'Bachelor',
          period: '2012 - 2016',
        },
      },
    ],
    languages: [{ values: { language: 'English', level: 'Intermediate' } }],
  },
});

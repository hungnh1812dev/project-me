/** Mock answer for the `page-about-me` type: sample text only, no real person or employer. */
export const PAGE_ABOUT_ME_MOCK = {
  pageAboutMe: {
    hero: {
      componentUid: 'hero-1',
      name: 'Linh Tran',
      headline: 'Full-stack developer who likes calm, readable systems',
      introduction:
        '<p>I build web products from the database to the screen. This page shows a few projects and what was hard in each.</p>',
      portrait: null,
      projectsButton: 'See my projects',
    },
    projectsTitle: 'Projects',
    moreProjectsTitle: 'More projects',
    readMore: 'Read more',
    allProjectsButton: 'All projects',
    skillsTitle: 'Skills',
    skillGroups: [
      {
        componentUid: 'skills-1',
        name: 'Proficient',
        description: 'Used every day in client work.',
        skills: ['TypeScript', 'React', 'Next.js', 'Node.js'],
      },
      {
        componentUid: 'skills-2',
        name: 'Intermediate',
        description: 'Used on several projects.',
        skills: ['PostgreSQL', 'Docker', 'GraphQL'],
      },
      {
        componentUid: 'skills-3',
        name: 'Infrastructure',
        description: 'Setting up and running what ships.',
        skills: ['Kubernetes', 'Traefik', 'GitHub Actions'],
      },
      {
        componentUid: 'skills-4',
        name: 'Others',
        description: 'Known, but used little in company projects.',
        skills: ['Redux', 'MySQL', 'Playwright'],
      },
    ],
    labels: {
      componentUid: 'labels-1',
      role: 'Role',
      technologies: 'Technologies',
      challenge: 'Challenge',
      approach: 'Approach',
      outcome: 'Outcome',
      work: 'Work',
      openLiveSite: 'Open the live site',
      allProjects: 'All projects',
      nextProject: 'Next project',
      previousCard: 'Previous projects',
      nextCard: 'Next projects',
    },
  },
} as const;

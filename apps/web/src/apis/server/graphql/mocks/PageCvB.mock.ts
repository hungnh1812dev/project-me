/**
 * Mock answer of the `PageCvBVisitor` operation: one CV in the HR and ATS layout and the profile.
 * Not in `MOCK_VIEW`: the CV-B is read only by the signed-in owner, so no anonymous mock fallback shows it.
 */
export const PAGE_CV_B_MOCK = {
  pageCvB: {
    documentId: '00000000-0000-4000-8000-0000000000b1',
    name: 'Tran Minh Anh',
    headline: 'Senior Frontend Developer',
    showAvatar: true,
    summary:
      '<p>Frontend developer with <strong>7 years</strong> of experience, <strong>5 years</strong> of them in <strong>React</strong>, <strong>Next.js</strong> and <strong>TypeScript</strong>. Cut the largest contentful paint of a 2M-user site by 37% and ships on <strong>GitLab CI/CD</strong> and <strong>Kubernetes</strong>. Mentors junior developers through code review.</p>',
    featuredProject: {
      name: 'Starfall Harbor: Yearly Wrap-up Website',
      context: 'Northwind Studio',
      role: 'Senior Frontend Developer and Reviewer',
      period: '03/2025 - 12/2025',
      teamSize: 3,
      summary: 'A multi-page yearly achievement summary that every player of the game can open.',
      impact:
        '<ul><li>Served the profile pages of <strong>2M+ users</strong> with server rendering and CDN caching.</li><li>Cut animation render time by <strong>38%</strong> after profiling the GSAP timelines.</li><li>Added pods automatically at launch peaks with a Kubernetes autoscaler.</li></ul>',
      techStack: ['React', 'Next.js', 'TypeScript', 'Tailwind CSS', 'GSAP', 'Kubernetes'],
      liveLink: 'https://starfall.example.com/wrap-up',
      repositoryLink: null,
    },
    skills: [
      { name: 'CSS', skillGroup: 'Core skills', experience: '4 years' },
      { name: 'Git', skillGroup: 'Core skills', experience: '4 years' },
      { name: 'JavaScript', skillGroup: 'Core skills', experience: '4 years' },
      { name: 'Jira', skillGroup: 'Core skills', experience: '4 years' },
      { name: 'Next.js', skillGroup: 'Core skills', experience: '4 years' },
      { name: 'React', skillGroup: 'Core skills', experience: '4 years' },
      { name: 'TypeScript', skillGroup: 'Core skills', experience: '4 years' },
      { name: 'Docker', skillGroup: 'Core skills', experience: '3 years' },
      { name: 'Kubernetes', skillGroup: 'Core skills', experience: '3 years' },
      { name: 'Tailwind CSS', skillGroup: 'Core skills', experience: '3 years' },
      { name: 'Redux', skillGroup: 'Core skills', experience: '2 years' },
      { name: 'Nest.js', skillGroup: 'Core skills', experience: '1 year' },
      { name: 'Node.js', skillGroup: 'Core skills', experience: '1 year' },
      { name: 'Ownership', skillGroup: 'Soft skills', experience: null },
      { name: 'Continuous learning', skillGroup: 'Soft skills', experience: null },
      { name: 'Code review', skillGroup: 'Soft skills', experience: null },
      { name: 'Collaboration', skillGroup: 'Soft skills', experience: null },
      { name: 'Communication', skillGroup: 'Soft skills', experience: null },
    ],
    experiences: [
      {
        company: 'Northwind Studio',
        location: 'Da Nang',
        roles: [
          {
            jobTitle: 'Senior Frontend Developer',
            period: '05/2023 - Present',
            achievements:
              '<ul><li>Owned the frontend of several campaign sites from setup to deployment and mentored <strong>5 developers</strong> through code review.</li><li>Chose server rendering for user data and static regeneration for game content; <strong>LCP dropped 37%</strong> on the main site.</li><li>Built a checklist of in-app browser bugs that the team reused across projects.</li><li>Set up GitLab CI/CD and Kubernetes deployments with autoscaling for the frontend and the CMS.</li></ul>',
            projects: [
              {
                name: 'Starfall Harbor: Yearly Wrap-up Website',
                summary: 'A yearly achievement summary for every player of the game.',
                teamSize: 3,
                techStack: ['React', 'Next.js', 'TypeScript', 'Tailwind CSS', 'GSAP', 'K6'],
                liveLink: 'https://example.com/starfall-harbor-wrap-up',
                contributions:
                  '<ul><li>Shaped the component structure in the early design talks.</li><li>Built the profile system for <strong>2M+ users</strong> with server rendering and caching.</li><li>Cut animation render time by <strong>38%</strong>.</li></ul>',
              },
              {
                name: 'Velocity Rush rebrand',
                summary: 'The marketing site of a racing game, rebuilt for a new brand.',
                teamSize: 4,
                techStack: ['Next.js', 'TypeScript', 'Tailwind CSS', 'Strapi'],
                liveLink: null,
                contributions:
                  '<ul><li>Moved the site to the Next.js App Router: Lighthouse went from <strong>40 to 60</strong>.</li><li>Added a CMS for the download store, so a new platform link needs no deploy.</li></ul>',
              },
            ],
          },
          {
            jobTitle: 'Frontend Developer',
            period: '05/2020 - 04/2023',
            achievements:
              '<ul><li>Built web applications from Figma designs in React, Next.js and TypeScript.</li><li>Led a major React upgrade and fixed rendering issues seen only under real traffic.</li><li>Introduced Strapi CMS to two projects, which ended code deploys for copy changes.</li></ul>',
            projects: [
              {
                name: 'Starfall Harbor',
                summary: 'The official website of a multiplayer game and its expansion launches.',
                teamSize: 6,
                techStack: ['React', 'Next.js', 'TypeScript', 'GraphQL', 'Strapi', 'Sentry'],
                liveLink: null,
                contributions:
                  '<ul><li>Built the CMS and the static rendering from scratch; the content team publishes localized updates without code.</li><li>Day-1 sessions reached <strong>64,320</strong> at the third expansion launch, up from 15,240.</li><li>Set up Sentry for script errors and Web Vitals.</li></ul>',
              },
            ],
          },
        ],
      },
    ],
    educations: [
      {
        institution: 'Example University of Science',
        degree: 'Bachelor - Information Technology',
        period: '09/2012 - 06/2016',
      },
    ],
    languages: [{ language: 'English', level: 'Intermediate' }],
    _maskedFields: [],
  },
  profile: {
    name: 'Tran Minh Anh',
    address: 'Da Nang',
    phone: '+84 555 0100',
    email: 'minh.anh@example.com',
    linkedin: 'https://www.linkedin.com/in/minh-anh-example',
    github: 'https://github.com/minh-anh-example',
    avatar: { url: null, alt: null },
    _maskedFields: [],
  },
};

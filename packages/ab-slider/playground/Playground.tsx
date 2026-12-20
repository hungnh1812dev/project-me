import type { ComponentType } from 'react';

import { ENGINE_SECTION_LINKS, EngineSections } from './EngineSections';

interface PlaygroundGroup {
  id: string;
  title: string;
  Sections: ComponentType;
  links: ReadonlyArray<{ id: string; title: string }>;
}

/** One entry per module; a later module adds its sections here (AS-38). */
const GROUPS: readonly PlaygroundGroup[] = [
  { id: 'engine', title: 'Engine', Sections: EngineSections, links: ENGINE_SECTION_LINKS },
];

export function Playground() {
  return (
    <div className="pg-page">
      <nav className="pg-nav" aria-label="Playground sections">
        <strong>AbSlider playground</strong>
        {GROUPS.map((group) => (
          <div key={group.id}>
            <p className="pg-group-title">{group.title}</p>
            <ul>
              {group.links.map((link) => (
                <li key={link.id}>
                  <a href={`#${link.id}`}>{link.title}</a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <main>
        {GROUPS.map((group) => (
          <group.Sections key={group.id} />
        ))}
      </main>
    </div>
  );
}

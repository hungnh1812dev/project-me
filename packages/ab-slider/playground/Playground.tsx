import type { ComponentType } from 'react';

import { CONTROL_SECTION_LINKS, ControlSections } from './ControlSections';
import { ENGINE_SECTION_LINKS, EngineSections } from './EngineSections';
import { GALLERY_SECTION_LINKS, GallerySections } from './GallerySections';
import { PLUGIN_SECTION_LINKS, PluginSections } from './PluginSections';
import { REACT_SECTION_LINKS, ReactSections } from './ReactSections';

interface PlaygroundGroup {
  id: string;
  title: string;
  Sections: ComponentType;
  links: ReadonlyArray<{ id: string; title: string }>;
}

/** One entry per module; a later module adds its sections here (AS-38). */
const GROUPS: readonly PlaygroundGroup[] = [
  { id: 'engine', title: 'Engine', Sections: EngineSections, links: ENGINE_SECTION_LINKS },
  { id: 'plugins', title: 'Plugins', Sections: PluginSections, links: PLUGIN_SECTION_LINKS },
  { id: 'react', title: 'React', Sections: ReactSections, links: REACT_SECTION_LINKS },
  { id: 'controls', title: 'Controls', Sections: ControlSections, links: CONTROL_SECTION_LINKS },
  { id: 'gallery', title: 'Gallery', Sections: GallerySections, links: GALLERY_SECTION_LINKS },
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

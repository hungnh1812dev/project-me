import '@abyss/form-commons/tokens.css';
import '../src/engine/Slider.css';
import '../src/controls/Controls.css';
import '../src/gallery/ImageGallery.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { Playground } from './Playground';

const container = document.getElementById('root');
if (!container) throw new Error('playground: #root is missing');

createRoot(container).render(
  <StrictMode>
    <Playground />
  </StrictMode>,
);

import React from 'react';
import { createRoot } from 'react-dom/client';
import { LibraryApp } from './library/LibraryApp';
import { initializeApplication } from './app/bootstrap';
import './app/theme.css';
import './app/base.css';
import './library/library.css';
import './library/rom-detail.css';
import './dats/dats.css';
import './export/export.css';
import './settings/settings.css';

const root = createRoot(document.getElementById('root')!);
void initializeApplication().then((initial) => {
  root.render(
    <React.StrictMode>
      <LibraryApp initial={initial} />
    </React.StrictMode>
  );
});

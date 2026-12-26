import React from 'react';
import { createRoot } from 'react-dom/client';
import { LibraryApp } from './library/LibraryApp';
import { initializeApplication } from './app/bootstrap';
import './library/library.css';
import './app/theme.css';

const root = createRoot(document.getElementById('root')!);
void initializeApplication().then((initial) => {
  root.render(
    <React.StrictMode>
      <LibraryApp initial={initial} />
    </React.StrictMode>
  );
});

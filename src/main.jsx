import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';

// This is the "front door" of the app. Vite loads /src/main.jsx,
// which creates a React root attached to <div id="root"> in index.html
// and renders the App component into it.
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

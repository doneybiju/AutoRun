import './index.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import App from './App';

(window as any).autorun = {
  pickPs1File: async (): Promise<string> => {
    return await invoke<string>('pick_ps1_file');
  },
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

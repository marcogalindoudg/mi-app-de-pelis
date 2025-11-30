// src/main.jsx
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App' // SIN EXTENSIÓN
import './index.css' // O './tailwind-input.css' si lo creaste

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
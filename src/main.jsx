import React from 'react'
import ReactDOM from 'react-dom/client'
import { AuthProvider } from './AuthContext.jsx'
import AppShell from './AppShell.jsx'
import { PriceBookProvider } from './PriceBookContext.jsx'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthProvider>
      <PriceBookProvider>
        <AppShell />
      </PriceBookProvider>
    </AuthProvider>
  </React.StrictMode>,
)

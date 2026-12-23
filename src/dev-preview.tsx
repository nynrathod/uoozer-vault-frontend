import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { NotesWorkspace } from './modules/notes'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MemoryRouter initialEntries={['/notes']}>
      <div className="bg-background text-ink flex h-screen w-screen overflow-hidden">
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <NotesWorkspace />
        </main>
      </div>
    </MemoryRouter>
  </StrictMode>
)

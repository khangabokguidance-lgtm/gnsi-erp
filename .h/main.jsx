import { createRoot } from 'react-dom/client'
import W from '../src/WorkspaceWriter.jsx'
createRoot(document.getElementById('r')).render(<W doc={{ id: 'd1', title: 'T' }} me="x" onBack={()=>{}} />)

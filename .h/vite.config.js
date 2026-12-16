import react from '@vitejs/plugin-react'
import path from 'node:path'
export default { root: path.resolve('.h'), plugins: [react()], resolve: { alias: [{ find: /^\.\/supabase$/, replacement: path.resolve('.h/stub.js') }] }, server: { port: 5199, fs: { strict: false } } }

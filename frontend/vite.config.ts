import path from 'path';
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss()
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'mui-core': ['@mui/material', '@mui/icons-material'],
          'vendor': ['react', 'react-dom', 'react-router-dom'],
          'markdown': ['react-markdown', 'remark-gfm', 'rehype-raw'],
          'aws': ['aws-amplify'],
          'utils': ['clsx', 'class-variance-authority', 'tailwind-merge']
        }
      }
    },
    chunkSizeWarningLimit: 1000,
    sourcemap: false, // Disable sourcemaps in production for smaller build
  },
  optimizeDeps: {
    include: [
      'react-markdown', 
      '@mui/material', 
      '@mui/icons-material', 
      'aws-amplify',
      'react-router-dom'
    ]
  },
  server: {
    hmr: {
      overlay: false // Reduce dev server overhead
    }
  }
})

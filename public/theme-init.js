// Applies the theme before first paint (stored choice, else the system
// preference). A file rather than an inline script, so the CSP can allow
// scripts from 'self' only; loaded without defer/module so it blocks paint.
try {
  const theme = localStorage.getItem('theme')
  if (theme === 'dark' || (!theme && matchMedia('(prefers-color-scheme: dark)').matches))
    document.documentElement.classList.add('dark')
} catch {}

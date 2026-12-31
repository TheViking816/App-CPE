import { build } from 'esbuild';
// Bundle only the pure payroll modules, never the browser Supabase client.
await build({
  entryPoints: ['supabase/functions/cpe-peak-2026/index.js'],
  format: 'esm',
  platform: 'neutral',
  bundle: true,
  minify: true,
  outfile: 'dist/peak-edge.js',
  plugins: [
    {
      name: 'browser-stub',
      setup(b) {
        b.onLoad({ filter: /supabaseClient\.js$/ }, () => ({ contents: 'export const supabase=null;' }));
      },
    },
  ],
});

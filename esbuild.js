const esbuild = require('esbuild');

const watch = process.argv.includes('--watch');

const extension = {
  entryPoints: ['src/extension.ts'],
  bundle: true,
  outfile: 'dist/extension.js',
  external: ['vscode'],
  format: 'cjs',
  platform: 'node',
  target: 'node18',
  sourcemap: true,
  minify: true,
  legalComments: 'none',
};

const webviews = {
  entryPoints: {
    'quick-note': 'src/views/quick-note/client.ts',
    sidebar: 'src/views/sidebar/client.ts',
  },
  bundle: true,
  outdir: 'dist/webview',
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  sourcemap: true,
  minify: true,
  legalComments: 'none',
};

async function main() {
  if (watch) {
    const ext = await esbuild.context(extension);
    const web = await esbuild.context(webviews);
    await Promise.all([ext.watch(), web.watch()]);
    return;
  }
  await Promise.all([esbuild.build(extension), esbuild.build(webviews)]);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

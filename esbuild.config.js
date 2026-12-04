const esbuild = require('esbuild');
const { sassPlugin } = require('esbuild-sass-plugin');
const path = require('path');
const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

const sharedConfig = {
  minify: production,
  sourcemap: !production,
  sourcesContent: false,
  logLevel: 'warning',
  target: ['es2020'],
};

async function build() {
  try {
    const dataViewerDir = process.env.DATA_VIEWER_PATH || path.resolve(__dirname, 'node_modules', '@winse', 'data-viewer');
    const reactAlias = {
      '@winse/data-viewer/core': path.join(dataViewerDir, 'dist', 'core.js'),
      '@winse/data-viewer/styles': path.join(dataViewerDir, 'src', 'styles', 'index.scss'),
      '@winse/data-viewer/shell': path.join(dataViewerDir, 'dist', 'shell.js'),
      '@winse/data-viewer/tabular': path.join(dataViewerDir, 'dist', 'tabular.js'),
      '@winse/data-viewer': path.join(dataViewerDir, 'dist', 'index.js'),
      react: path.resolve(__dirname, 'node_modules', 'react'),
      'react-dom': path.resolve(__dirname, 'node_modules', 'react-dom'),
    };

    const extensionConfig = {
      ...sharedConfig,
      entryPoints: ['src/extension.ts'],
      bundle: true,
      format: 'cjs',
      platform: 'node',
      packages: 'external',
      outfile: 'dist/extension.js',
      external: ['vscode'],
      alias: { '@winse/data-viewer/core': path.join(dataViewerDir, 'dist', 'core.js') },
    };

    const webviewConfig = {
      ...sharedConfig,
      entryPoints: ['webview/src/main.tsx'],
      bundle: true,
      format: 'esm',
      platform: 'browser',
      outfile: 'dist/webview.js',
      alias: reactAlias,
      plugins: [sassPlugin()],
      loader: {
        '.tsx': 'tsx',
        '.css': 'css',
        '.svg': 'dataurl',
        '.eot': 'file',
        '.woff': 'file',
        '.woff2': 'file',
        '.ttf': 'file',
      },
      define: {
        'process.env.NODE_ENV': '"production"',
      },
    };

    if (watch) {
      const ctxExtension = await esbuild.context(extensionConfig);
      const ctxWebview = await esbuild.context(webviewConfig);
      console.log('Watching for changes...');
      await Promise.all([ctxExtension.watch(), ctxWebview.watch()]);
    } else {
      await Promise.all([
        esbuild.build(extensionConfig),
        esbuild.build(webviewConfig),
      ]);
      console.log('Build completed successfully');
    }
  } catch (error) {
    console.error('Build failed:', error);
    process.exit(1);
  }
}

build();

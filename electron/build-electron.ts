// Electron 主进程与 Preload 捆绑编译脚本（复用 Vite 内置 esbuild，输出 CommonJS .cjs 兼容原生 N-API 扩展）。
// 作用：将 electron/main.ts 与 electron/preload.ts 快速打包至 dist-electron/，将 electron 与 steamworks.js 保持为运行时外部依赖。
// 第三方参数说明：
// - outExtension: { '.js': '.cjs' }：由于根 package.json 声明了 "type": "module"，主进程产物必须使用 .cjs 后缀，
//   才能让 Node/Electron 以 CommonJS 模式加载并顺利 require('steamworks.js') 原生二进制模块；
// - external: ['electron', 'steamworks.js']：防止 esbuild 尝试静态内联 Electron 内置模块与 C++ .node 扩展。

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(currentDir, '../dist-electron');

async function compileElectronHost(): Promise<void> {
  await build({
    entryPoints: [
      path.join(currentDir, 'main.ts'),
      path.join(currentDir, 'preload.ts'),
    ],
    outdir: outDir,
    outExtension: { '.js': '.cjs' },
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    external: ['electron', 'steamworks.js'],
    sourcemap: false,
    logLevel: 'info',
  });
}

void compileElectronHost();

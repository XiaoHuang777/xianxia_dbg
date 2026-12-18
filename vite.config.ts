// Vite 前端构建、美术资源自动扫描注入与 Vitest 测试共享配置（vite.config.ts）。
// 关键工程与体积性能契约：
// 1. base 锁定相对路径 './'，保证 Electron 独立桌面端通过 file:// 协议加载 dist/index.html 时静态资源零 404；
// 2. 启动与打包时自动扫描 public/assets/ 下已放入的真实美术/音频文件清单注入全局常量 __ASSET_FILES__，
//    使前端 asset-resolver 能 O(1) 判断某张卡是否已有正式立绘/音效，未放文件时零 HTTP 404 报错直接回退矢量国风纹章；
// 3. 配置 Rollup manualChunks 将 PixiJS 引擎、React 框架与动画音频库拆为独立缓存分包，消除单包 >500KB 警告并加速首屏解析。

import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * 仅在生产打包阶段（`vite build` / `npm run build:steam`）向 `dist/index.html` 注入严格 `script-src 'self'` CSP 标头：
 * - 开发期 `npm run dev` 不注入该标签，确保 `@vitejs/plugin-react` 的 React Fast Refresh 内联引导脚本零报错运行；
 * - 生产打包产物 `dist/index.html` 100% 带有严密 CSP，彻底阻断 Electron 桌面端潜在外部脚本注入。
 */
function productionCspPlugin(): Plugin {
  return {
    name: 'xianxia-production-csp',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content:
              "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' ws: wss:; worker-src 'self' blob:; font-src 'self' data:;",
          },
          injectTo: 'head',
        },
      ];
    },
  };
}

/**
 * 递归扫描 public/assets/ 目录，收集所有已就绪的外部美术（.webp/.png/.jpg/.svg）与音频（.ogg/.mp3/.wav）相对路径。
 * 示例：放入 public/assets/cards/out_wanjian.webp -> 输出数组包含 "cards/out_wanjian.webp"。
 */
function scanAvailableCustomAssets(): string[] {
  const root = path.resolve(process.cwd(), 'public/assets');
  if (!fs.existsSync(root)) return [];
  const found: string[] = [];

  const walk = (dir: string, relPrefix: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, rel);
      } else if (/\.(webp|png|jpg|jpeg|svg|ogg|mp3|wav)$/i.test(entry.name)) {
        found.push(rel.replace(/\\/g, '/'));
      }
    }
  };

  walk(root, '');
  return found;
}

// 导出同构 Vite/Vitest 配置：define 在编译期将已存在的外部美术相对路径固化为只读静态数组，运行期零磁盘扫描开销
export default defineConfig({
  base: './',
  plugins: [react(), productionCspPlugin()],
  define: {
    __ASSET_FILES__: JSON.stringify(scanAvailableCustomAssets()),
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      output: {
        // 按第三方职责域固定拆包，提升主包解析速度并避免单 JS 包超体积告警：
        // vendor-pixi 承载 WebGL 舞台渲染器，vendor-react 承载 HUD 虚拟 DOM，vendor-media 承载 GSAP 补间与 Howler 混音器
        manualChunks(id) {
          if (id.includes('node_modules/pixi.js')) return 'vendor-pixi';
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/gsap') || id.includes('node_modules/howler')) {
            return 'vendor-media';
          }
          return undefined;
        },
      },
    },
  },
});

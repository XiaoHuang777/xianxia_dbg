// React 19 渲染进程启动入口（挂载顶层 App 并加载国风水墨暗金设计系统样式表）。
// 严格模式说明：开启 <React.StrictMode> 以在开发期主动暴露副作用清理（如 Pixi WebGL 上下文销毁与 WS 解绑）缺陷。

import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/xianxia-theme.css';

// 校验 index.html 中的静态挂载根容器后，启动 React 19 createRoot 并发渲染树
const container = document.getElementById('root');
if (!container) {
  throw new Error('未找到 #root 挂载节点');
}

createRoot(container).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

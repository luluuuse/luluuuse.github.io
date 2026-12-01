---
title: "01. 本地初始化与目录结构说明"
date: 2026-12-01T12:10:00+08:00
weight: 10
tags: ["Hugo"]
---

## 目录结构说明

- `hugo.toml`：站点全局配置、导航菜单与首页 ASCII Art。
- `themes/crt-terminal/`：自定义 CRT 终端主题模板、样式与 Vim 快捷键脚本。
- `content/posts/`：日常博客文章。
- `content/guides/`：专题指南，支持 `$ tree .` 自动渲染目录树。
- `.github/workflows/hugo.yaml`：GitHub Actions 自动构建与发布流水线。

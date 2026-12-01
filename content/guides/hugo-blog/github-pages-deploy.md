---
title: "02. GitHub Pages 自动部署流程"
date: 2026-12-01T12:20:00+08:00
weight: 20
tags: ["GitHub Pages", "CI/CD"]
---

## 开启 GitHub Actions 部署

1. 进入 `luluuuse.github.io` 仓库的 **Settings → Pages**。
2. 将 **Build and deployment → Source** 设为 **GitHub Actions**。
3. 将本地代码推送到 `main` 分支后，工作流会自动下载 Hugo Extended、执行构建并发布到线上。

## 常见问题排查

- **样式丢失**：检查 `hugo.toml` 中的 `baseURL` 是否与最终域名一致（`https://luluuuse.github.io/`）。
- **页面未更新**：查看仓库 **Actions** 标签页中最近一次构建日志是否成功。

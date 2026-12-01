# luluuuse.github.io

luluuuse 的个人博客，基于 **Hugo + Blowfish 主题**（v3.11.0，通过 Hugo Modules 引入），托管于 GitHub Pages。

- **主题**：[Blowfish](https://blowfish.page/) — Tailwind CSS、深色模式、站内搜索、代码复制
- **配置**：站点配置在 `config/_default/`（hugo / params / menus.zh-cn / languages.zh-cn / markup / module）
- **内容**：`content/posts/` 日常文章，`content/guides/` 专题指南，`content/links/` 链接页
- **部署**：推送到 `main` 分支后，GitHub Actions 自动构建并发布

## 本地预览

需要 **Hugo Extended >= 0.162** 和 **Go**（用于 Hugo Modules 下载主题）：

```bash
hugo server -D
```

打开 `http://localhost:1313` 即可预览。

## 常用写作命令

- 新建文章：`hugo new posts/my-post.md`
- 更新主题：`hugo mod get -u github.com/nunocoracao/blowfish/v3 && hugo mod tidy`

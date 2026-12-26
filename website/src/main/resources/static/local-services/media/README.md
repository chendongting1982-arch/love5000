# 暮色静帧

页面背景图由 ImageGen 生成，原始 PNG 为 1774×887，保留在生成目录中；仓库内只保存压缩后的 WebP。

- `studio-dusk.webp`：首页「模型与视频」内页横幅，1600×800（2:1），WebP quality 82，约 45 KB。画面为右侧电影摄像机、琥珀色窗光与山湖，左侧深色负空间用于承载标题。
- `studio-dusk-card.webp`：首页 01 Golden Hour 第 08 张服务卡片的缩略底图，从原始像素 `crop((825, 270, 1745, 750))` 后 `ImageOps.fit` 到 360×164，WebP quality 82，约 4 KB。

两张图使用同页相对路径，不新增构建步骤。图片加载失败时由 CSS 炭黑/琥珀渐变兜底，页面文案与操作保持可读、可用。

历史素材 `pulse-ring.mp4`、`pulse-ring.jpg` 与 `motion.js` 已随冰蓝动效方案退役并删除，不再被页面引用。

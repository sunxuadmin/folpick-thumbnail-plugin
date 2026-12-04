# Design Thumbnails for Serpent · Serpent 设计文件缩略图

Folpick（拾格）维护的第三方 Serpent 插件，用于在 macOS 上显示设计文件的缩略图和静态预览。原版 Serpent 的适配情况请以对应版本的实测记录为准。

Local thumbnail and preview plugin for Folpick on Apple Silicon macOS. 一个 ZIP 提供六种设计文件的缩略图和静态预览，全部在本机处理。

| 文件 | 封面来源 |
| --- | --- |
| CorelDRAW CDR | ZIP 型文档中的缩略图或首页预览。旧式 RIFF CDR 暂不支持。 |
| SketchUp SKP | 优先读取内嵌封面，缺失时用 OpenSKP 尝试从几何体生成静态图。 |
| AutoCAD DWG / DXF | DWG 的整图 PNG 或非压缩 DIB；文本 DXF 的 THUMBNAILIMAGE 段。无封面的 CAD 图纸仅索引。 |
| Krita KRA / OpenRaster ORA | 文档内的 preview.png 或 Thumbnails/thumbnail.png。 |

## 安装与迁移

在 macOS ARM64 拾格 alpha.15 打开「通用设置 → 插件 → 高级安装 → 安装 ZIP」。选择当前库，安装并启用 Folpick-Thumbnails-0.1.0.zip。若已启用旧的「设计文件封面」「CAD 图纸封面」「SketchUp 封面」，在同一库停用旧插件，避免多个提供者同时声明相同格式。AI 识别和后台过滤独立管理。

输出为 JPEG 静态封面。SKP 输入上限 64 MiB，其他格式 16 MiB。封面提取使用 macOS 的 sips 和 unzip；SKP 几何回退随插件提供。本插件提供浏览预览；格式词用于查找插件。

## 本地构建

macOS、Node.js 24，运行 npm ci 和 npm run build。安装包写入 dist/。MIT 许可证，安装包附第三方许可证。

## 搜索关键词 · Search terms

拾格插件、设计资产管理、设计素材缩略图、CDR 缩略图、CorelDRAW 预览、SketchUp 模型封面、CAD 图纸预览、DWG 缩略图、DXF 预览、Krita 封面、OpenRaster 预览、Serpent plugin、macOS thumbnail generator、offline design asset preview。

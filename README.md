<p align="center"><img src="assets/icon.png" alt="" width="74"></p>
<h1 align="center">会话岛 · Session Island</h1>
<p align="center">一个悬在桌面上的 CodexHost 进度窗。看一眼任务进展，点一下回到需要你的会话。</p>
<p align="center"><b>简体中文</b> · <a href="README.en.md">English</a> · <a href="https://github.com/laylee533/ch-progress-island/releases/latest/download/ch-progress-island.zip">下载插件 ZIP</a> · <a href="https://github.com/laylee533/ch-progress-island/releases">版本记录</a></p>

<p align="center"><img src="assets/overview-zh.png" width="432" alt="会话岛展开后，周报等待确认，搜索优化与移动端适配正在执行"></p>

写代码时，订单搜索的回归测试跑到了哪一步？切出去看文档后，另一个会话是不是正等你确认？会话岛把这些信息放到屏幕顶部。正在执行的会话显示最新进度，待处理的会话优先显示，点击卡片就能回到原会话继续处理。

## 使用体验

| 平时收起 | 任务结束 |
| --- | --- |
| ![收起时展示一条进度](assets/compact-zh.png) | ![完成时显示耗时](assets/done-zh.png) |
| 查看标题、最新一行进度和任务数 | 结果短暂停留，随后自动收起 |

- **悬停展开**　把指针放在标题上，查看多个会话的进度、工具状态和本轮用时。长列表可以滚动。移开指针或按 Esc 收起。
- **一键返回**　点击任务卡片，桌面壳会按会话 ID 打开目标。审批和回答都在原会话内完成。
- **关键提醒**　待处理用琥珀色，执行中用薄荷色，完成用蓝色，失败用红色。刚完成或失败的任务保留约 12 秒，捕获到的中断保留约 5 秒。
- **调整位置**　首次显示时尝试靠近主屏顶部居中。拖动左侧三条短线，CodexHost 会记住位置。

上图使用示例会话，在实际插件界面中截取。渐变背景用于展示，桌面上的浮窗四周透明。

## 安装

1. 下载 [ch-progress-island.zip](https://github.com/laylee533/ch-progress-island/releases/latest/download/ch-progress-island.zip)，保留 ZIP 格式。
2. 在 **CodexHost 桌面客户端 → 插件 → 导入插件** 中选择 ZIP，确认「会话岛」已启用。
3. 开始一个本机任务。空闲时浮窗隐藏，新任务通常在下一次活动检查时出现。

需要带托管浮窗和活动摘要接口的 CodexHost 桌面壳。已在 macOS 27.3、CodexHost 0.69.0 上验证。Windows 和 Linux 尚待实机验证。独立安装即可使用，运行时由 CodexHost 提供，免装 Kitty Tools、Python、外部 Node.js，也免配 Hooks 和 API Key。

### 插件设置

| 选项 | 初始值 | 效果 |
| --- | --- | --- |
| 播放提示音 | 开 | 收到新的宿主提醒时，通过 Web Audio 播放短音。受系统和桌面壳播放策略影响 |
| 读取本机 Codex 进度预览 | 开 | 展示进度、工具状态与可用的轮次用时。关闭后只读宿主活动摘要 |
| 浮窗语言 | 跟随系统 | 可切换简体中文或 English，会话原文按原语言显示 |

## 性能实测 · v1.1.0

测试机为 Apple M4、24 GiB 内存、macOS 27.3。CPU 以单个逻辑核心为 100%。RSS 包括进程映射的共享页，相加可能重复计算。以下是三种独立测量，排除了 CH 主窗口、模型推理和共享 GPU 进程。

| 场景 | CPU | 内存 | 测量方法 |
| --- | ---: | ---: | --- |
| 空闲，模拟空活动摘要 | 0.16% | 后台平均 57.7 MiB | CH 内置 Node 单独运行插件后台 30 秒，浮窗数为 0 |
| 一个真实会话，浮窗收起 | 后台 0.033% + 浮窗 0.033% | 平均 RSS 59.1 + 96.8 MiB | CH 0.69.0，按秒读取两个进程的 CPU 时间和 RSS，共 30.55 秒 |
| 8 个模拟会话，展开列表 | 测试进程 1.31%，最忙的渲染进程约 1.01% | 测试进程末次 RSS 85.2 MiB | 测试进程含 Node 后台、数据写入和浏览器驱动，渲染使用无头 Chrome，持续 30 秒 |

压力测试向 8 份临时会话记录各写入每秒 2 条进度，共 480 条。用页面 MutationObserver 观察首张卡片，从写入到 DOM 文本变化共记录 **60/60 次**，中位数 **156 ms**，P95 **158 ms**。该页长任务观察器记录到 0 次超过 50 ms 的主线程长任务。这里测的是已监听文件的增量更新，首次发现会话、模型生成文字和系统写盘另计。模拟数据与设备环境会影响结果。

- 空闲每 3 秒读取一次活动摘要，活跃时每 1.2 秒读取一次。最后一条结果过期后关闭浮窗并释放文件监听。
- 文件变更合并读取，多个会话集中更新时合并推送。收起时暂停用时计时器，展开时复用会话卡片，保留滚动位置。
- 界面只在展开和提醒时使用短动画，并尊重系统「减少动态效果」设置。

## 本地数据与兼容性

宿主活动摘要提供标题、状态和通知记录，最多包含 32 条会话。进度预览开启时，插件只读访问本机 Codex 目录中的会话索引，按活跃会话 ID 定位 sessions 下的 JSONL 文件。首次读取最近 2 MiB，再跟随文件追加。浮窗显示最多 320 个字符的助理进度摘录、工具类别和可用的时间信息。预览中可能含项目名称等工作信息，屏幕共享时可关闭预览，标题仍会显示。

后台通过随机端口和每次启动独立的路径，在 127.0.0.1 上向浮窗推送状态。插件不上传会话、不集成统计服务、不启动外部命令。CH 会保存插件设置和窗口位置。

- **只看到标题和状态**　其他 Harness、缺少本机记录、Codex 记录格式变化、当前轮次还没有进度消息，都可能出现这种情况。长任务的开始时间若超出首次读取范围，用时也可能缺失。
- **浮窗没有出现**　确认使用独立 CH 桌面壳、插件已启用，并有正在运行的本机会话。纯网页客户端无法承载这个桌面浮窗。
- **提示音没有响**　检查插件开关、系统静音与自动播放策略。只对宿主新增的提醒尝试播放，插件启动时跳过历史消息。

## 反馈与致谢

反馈问题时请附上系统、CodexHost 和插件版本、复现步骤，截图请遮住私人会话内容。[提交反馈](https://github.com/laylee533/ch-progress-island/issues)

交互设计参考 Open Island，浮窗与会话跳转的实现思路参考 Pet Companion。感谢两个项目和 CodexHost 扩展接口的维护者。[Open Island](https://github.com/Octane0411/open-vibe-island) · [Pet Companion](https://github.com/dooublemai-boop/codexhost-pet-companion) · [CodexHost 扩展文档](https://github.com/BytePioneer-AI/codex-host/blob/main/docs/architecture/desktop-ui-extensions.md)

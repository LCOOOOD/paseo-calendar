Paseo ekctl 为 Paseo Agent 提供一组基于本地 ekctl 命令行工具的能力，用于读取、创建、修改、完成和删除 macOS 日历日程、提醒事项、日历和别名。

## 工作方式

这是一个纯后端插件，不包含图形界面。当 macOS daemon 上的 Agent 会话打开时，插件会通过 agent.open.before 钩子挂载 15 个 ekctl_* 工具和简短的使用说明。每个工具都会直接调用本机已安装的 ekctl 可执行文件（不经过 shell），并将 JSON 结果返回给 Agent。

## 使用前准备

需要运行在 macOS 13.0 (Ventura) 或更高版本上的 Paseo 0.21.2 及以上 daemon。

1. 在运行 Paseo daemon 的 Mac 上安装 ekctl：可通过 Homebrew (`brew tap schappim/ekctl && brew install ekctl`) 安装，或从 schappim/ekctl 的 GitHub Releases 页面下载预编译二进制文件。
2. 首次读取或写入数据时，在系统弹窗中授予「日历」与「提醒事项」权限，也可在 系统设置 -> 隐私与安全性 -> 日历 / 提醒事项 中调整。
3. 如果 ekctl 不在 PATH、/opt/homebrew/bin/ekctl 或 /usr/local/bin/ekctl 中，可在 daemon 环境中设置 EKCTL_BIN 指向二进制路径。

完整配置与示例见仓库 README。

## 能力范围、数据访问与限制

提供的 Agent 工具覆盖 ekctl 的全部核心操作：

- 日历与提醒清单：列出所有日历和提醒清单，创建、更新、删除日历，以及管理 ~/.ekctl/config.json 中的别名。
- 日历日程：按时间范围、今天、明天或即将到来的日程进行查询；查看日程详情；创建、更新、删除日程（支持提醒闹钟、行程时间、忙闲状态及重复日程范围）；跨多个日历查找空闲时段。
- 提醒事项：按完成状态和关键词列出提醒事项，查看详情，创建、更新、标记完成及删除提醒事项。

数据访问与限制：

- 插件不内置、也不会自动下载 ekctl 二进制文件。
- 插件通过 ekctl 读写本机 macOS EventKit 数据（包含已同步的 iCloud、Exchange、CalDAV 账户）。
- 工具返回的数据会进入当前 Agent 会话上下文，并随对话发送给该 Agent 所配置的模型服务商。
- 仅支持运行在 macOS 上的 Paseo daemon；非 macOS daemon 上不会挂载工具。

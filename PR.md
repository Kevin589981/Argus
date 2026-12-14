## 改动概述

Windows 主窗口切换进程页和性能页时，滚动画布可以接手已失效的背景纹理。画面稳定后，保存完整背景时可收回这张纹理。实机两次往返切页，专为滚动新建纹理的次数从每轮 4 次降到 0 次。内存收益随场景变化，快速切页时 GPU 本地内存降低，进程私有工作集上升。

## 改动原因

[上游对滚动复制的优化](https://github.com/Ray-lea/Argus/commit/d00903fb008c91df31640b953d9b8258873c9065)减少了每帧需要搬动的像素，但静态背景和滚动画布仍分别申请整窗纹理。在 3120 × 1984 的客户区，一张四字节纹理的像素数据就有 23.61 MiB。切页时，前一张纹理的内容可能已经失效，此时可以复用它的存储空间。

## 改动思路

只在同一窗口内转移所有权，且接手方必须覆盖全部像素。滚动画布从背景接手时，新建 `Canvas` 并清空环形偏移，首帧完整复制。WARP 仍然只在有有效前帧时做局部更新。如果上一帧刚用过滚动复制，保留画布，防止同级视图的一次重绘打断连续滚动。反向交接时回收滚动快照，重新创建背景的着色器资源视图。仍在使用的背景、局部修补和只移动前景的场景继续使用独立存储。

## 改动明细

- `retained_frame.rs` 和 `scroll_copy.rs` 共用纹理描述，处理双向交接。没有接手方就释放失效的纹理。沿用滚动缓存过期计时器和分配失败后的重试逻辑。
- `scene_cache.rs` 新增逐像素回归测试，同时检查两种缓存何时可以共用同一个纹理对象。更新 Windows 渲染器的补丁清单。

## 优化概述

Windows 11 25H2，Intel Iris Xe，60 Hz，缩放 200%，客户区 3120 × 1984 物理像素。用 `scripts/perf-ab.mjs` 交替运行两版 Release，每组 3 对。下表为算术均值，上游 → 改动版。内存以 MiB 计，CPU 为测试进程占整机的百分比，GPU 为最忙引擎的百分比。

| 场景 | 私有工作集 | 私有提交量 | GPU 本地内存 | CPU % | GPU % | 实际呈现 FPS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 真实采集，首次返回进程页 | 150.7 → 149.5 | 172.9 → 171.5 | 91.5 → 91.4 | 0.43 → 0.47 | 17.05 → 17.70 | 未捕获 |
| 真实采集，第二次返回 | 152.4 → 153.1 | 175.0 → 175.2 | 92.5 → 92.2 | 0.71 → 0.60 | 17.43 → 17.67 | 未捕获 |
| 同上，再静置 10 秒 | 128.6 → 114.4 | 155.1 → 140.2 | 95.7 → 94.4 | 0.63 → 0.56 | 17.44 → 17.75 | 未捕获 |
| 模拟，每 500 ms 切页 | 107.7 → 119.5 | 128.8 → 140.2 | 114.5 → 114.4 | 1.04 → 0.87 | 15.60 → 16.74 | 33.8 → 34.9 |
| 模拟，连续滚动 | 122.2 → 137.0 | 143.8 → 158.8 | 116.8 → 117.0 | 2.08 → 2.31 | 24.88 → 26.87 | 53.2 → 58.7 |
| 模拟，每 250 ms 切页 | 111.2 → 135.0 | 130.5 → 154.3 | 115.1 → 90.4 | 1.52 → 1.69 | 26.90 → 27.82 | 57.9 → 58.4 |

真实采集时开启历史记录，系统有 395～405 个进程。第二次返回进程页时，进程启动以来的私有提交峰值从平均 206.35 降至 184.87 MiB，三对分别降低 10.18、27.52 和 26.73 MiB。同一时刻的私有工作集基本持平。静置 10 秒后有两对降低、一对升高。各内存指标口径不同，不能相加。

模拟切页和滚动的三个阶段中，私有工作集和 GPU 引擎占用均有上升。每 250 ms 切页时 GPU 本地内存平均降低 24.69 MiB，私有工作集增加 23.75 MiB，两版帧间隔 P95 均为 16.67 ms。连续滚动的实际帧率不同，不能据此断言每帧开销降低。本次能稳定复现的是减少单独分配滚动纹理的次数，尚无法推断长期常驻内存的变化。

[逐轮数据、场景与复现命令](https://github.com/Kevin589981/Argus/tree/1267dc09afbbcbe7af313b27161812043e62ad73)。真实采集关闭窗口捕获。流式模拟场景含 120 个进程，开启捕获，每阶段约 6 秒。首次动画组在预热前未及时收到尺寸确认，整组作废后重新配对。

## 影响与依赖

仅修改 Windows 渲染缓存。无需修改设置、权限、数据格式、依赖或用户操作。可独立合并，不依赖 #538 的深度缓冲区改动。

## 改动后界面截图

使用仓库的 `desktop.json` 模拟数据，简体中文，200% 缩放。静态图为 1560 × 992 逻辑像素。切页连续帧为 1100 × 780 逻辑像素，深色主题，开启界面动画。

<details>
<summary>进程页、CPU 总览及切页连续帧</summary>

![深色进程页](https://raw.githubusercontent.com/Kevin589981/Argus/1267dc09afbbcbe7af313b27161812043e62ad73/screens/apps.png)
![浅色实色窗口 CPU 总览](https://raw.githubusercontent.com/Kevin589981/Argus/1267dc09afbbcbe7af313b27161812043e62ad73/screens/performance.png)

[滚动后的进程列表](https://raw.githubusercontent.com/Kevin589981/Argus/1267dc09afbbcbe7af313b27161812043e62ad73/screens/scrolled.png) · [完整切页连续帧与相对时间](https://github.com/Kevin589981/Argus/tree/1267dc09afbbcbe7af313b27161812043e62ad73/frames)

<img alt="切页连续帧 4" src="https://raw.githubusercontent.com/Kevin589981/Argus/1267dc09afbbcbe7af313b27161812043e62ad73/frames/0004.png" width="30%">
<img alt="切页连续帧 5" src="https://raw.githubusercontent.com/Kevin589981/Argus/1267dc09afbbcbe7af313b27161812043e62ad73/frames/0005.png" width="30%">
<img alt="切页连续帧 6" src="https://raw.githubusercontent.com/Kevin589981/Argus/1267dc09afbbcbe7af313b27161812043e62ad73/frames/0006.png" width="30%">

</details>

## 验证

两版都在本机从源码运行 `node scripts/build.mjs`。基线为 [231956d](https://github.com/Ray-lea/Argus/commit/231956d54358c30d99b2d4126d68c95a93f13066)，改动版为 [4eef26a](https://github.com/Kevin589981/Argus/commit/4eef26ae48b443eb9995d7674a9c6338f6e3a573)。Release 可执行文件 SHA-256 前 12 位分别为 `af6b5809ae4e` 和 `88ad0280a049`。Rust 1.100.0，Node.js 26.13.1。

| 命令或操作 | 预期 | 实测 |
| --- | --- | --- |
| `cargo test --locked -p gpui-pre-windows --lib` | 双向复用时输出与整帧重绘一致，滚动中途重绘同级视图仍可继续复制 | 新测试覆盖透明和实色背景、移动帧有无图表，共 28 帧通过。原有旋转缓冲区滚动测试也通过。基线 168 项通过，改动版 169 项通过。各忽略 2 项，均仅 `animated_partial_prefix_matches_a_complete_gpu_paint` 返回接口不受支持（`0x80004002`） |
| `cargo test --locked -p argus --test view_replay`，`cargo clippy --locked -p gpui-pre-windows --all-targets -- -D warnings` | 重放行为不变，检查无警告 | 8 项重放通过，Clippy 通过 |
| `node scripts/ui-shots.mjs` 和 `node scripts/compare-shots.mjs`，场景见[复现脚本](https://github.com/Kevin589981/Argus/tree/1267dc09afbbcbe7af313b27161812043e62ad73/bench/windows.ps1) | 切页、滚动、弹窗、调整大小及恢复后的截图一致 | 默认、浅色实色、正常与快速切页共 24 张逐像素一致。WARP 的 10 张中有 9 张一致，滚动图有 469 个像素不同，最大通道差为 2。基线自身复测同一张图有 582 个像素不同，最大通道差也为 2。 |
| `node scripts/ui-smoke.mjs` 分别运行 `--snapshots`、`--interactions`、`--retained --require-chart-layers`（再加 `--opaque-window` 重跑）、`--scroll-copy` | 交互、图表保留及滚动复制结果与完整重绘一致 | 两版快照和交互均通过。两版在两种背景的进程页都报告 `missing filled chart visuals`。两版严格滚动检查都在 `scale-125-up-far-copied` 失败，与各自重绘相比，基线有 1 个像素不同，改动版有 12 个，最大通道差均为 1。两版 112 张同名图中 111 张逐像素一致，余下该图相差 13 个像素，最大通道差为 1。 |
| `cargo fmt --all --check`，对三个改动的 Rust 文件运行 `rustfmt --edition 2024 --check` | 格式无新增差异 | 改动文件通过。全仓检查在两版均报告 `argus-service/src/platform` 下相同六个文件，去除仓库路径后输出一致 |

`node scripts/docs-lint.mjs`、`node scripts/vendor-patches.mjs stat`、`node scripts/release.mjs lint origin/main..HEAD` 和 `git diff --check` 均通过。仅在一台 Windows 11 设备测试，未覆盖独立显卡、Windows 10、显存耗尽或设备重建。此次为局部渲染改动，未跑完整发布检查。

## 提交前检查

- [x] 标题和提交信息通过 Conventional Commits 检查。
- [x] 已记录本次验证、基线对照和未覆盖范围。
- [x] 已附实际窗口截图、切页连续帧和性能测量。
- [x] 已更新 `ARGUS-PATCHES.md`。没有文案、用户可见操作、官网演示或依赖变更，多语言和许可清单检查不适用。

## AI 辅助说明

需求来自提交者的实际使用。代码、测试、测量分析和 PR 正文由 OpenAI Codex 辅助编写。提交者提供的模型标注为 **GPT-6.3 Astra**。

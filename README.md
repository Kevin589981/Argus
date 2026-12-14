# Argus #538 主分支复测

对照 [上游 57ce290](https://github.com/Ray-lea/Argus/commit/57ce2904a3c4d25c0b9e7fb46c1a93e920d83639) 与 [改动版 023923d](https://github.com/Kevin589981/Argus/commit/023923d5c85c8988de3261ca333cc3c305419f50)。两个源码目录分别执行 `node scripts/build.mjs` 生成 Release 程序。软硬件环境为 Windows 11 25H2、Intel Iris Xe、60 Hz、200% 缩放，Rust 1.100.0 MSVC 和 Node.js 26.13.1。

## 在其他 Windows 设备上复测

优先在 Windows 10 或使用独显的机器上运行。准备仓库开发依赖，执行 `cargo build --locked -p argus-window-probe --features capture` 构建探针。将本分支的 [bench 目录](bench) 放在源码目录之外。在 Argus 改动版源码根目录用 PowerShell 7 执行，`$bench` 指向 bench 文件夹，`$base`、`$new` 分别指向两份 argus.exe。

```powershell
$common = @('--base',$base,'--candidate',$new,'--width','3120','--height','1984')
foreach ($mode in 'default','opaque') {
    node "$bench/compare.mjs" @common --scenario cpu --mode $mode --diagnostics --pairs 1
    node "$bench/compare.mjs" @common --scenario cpu --mode $mode --pairs 3
}
```

保持接通电源、桌面解锁，减少其他 GPU 负载。如果设备的桌面较小，可换成 1600 × 1000 并记录尺寸。物理宽高应至少达到 640 × 480 乘以缩放倍率。脚本使用仓库自带的流式模拟数据和独立测试标识。没有自动上传。只需检查每次输出的 `aggregate.csv` 并附系统版本、渲染 GPU、驱动版本、刷新率和缩放。原始日志可能包含私人信息，无需分享。

- `localMemoryAdapters` 是根据测试进程有本地显存占用的适配器记录得到的。混合显卡设备请确认目标独显实际参与绘制。多个适配器或 unknown 需要另行核对。
- `side` 的 b 为基线，n 为改动版。三对依次以 b、n、b 开始。两版的启动文件哈希写入每行。脚本使用 `scripts/perf-ab.mjs` 和默认调度。正式测量预热 5 秒、CPU 总览每阶段 10 秒、固定场景每阶段 5 秒。CPU 为整机占比，GPU 为最忙引擎占用。
- 诊断轮单独执行，预热 3 秒，每阶段 2 秒，不捕获帧率。改动版的 `depthCreatedSincePreviousEnd` 汇总从上一阶段结束到当前结束的新分配，第一阶段包括启动、窗口缩放和预热。D16 或 D32 后缀的 q 为矩形数。none 表示未记录到新建纹理，不能据此推断已有纹理是否仍在使用。基线没有这个事件。空白字段为没有测量。
- 复测进程列表、CPU、返回、滚动和隐藏用 `--scenario fixed`。额外的对话框和设置页检查用 `--scenario coverage --diagnostics --pairs 1`。实色窗口会传递 `--opaque-window`，不能代表 Windows 10 的实际性能。
- 截图及交互对照使用下面的命令。复跑时标签应保持唯一。

```powershell
& "$bench/windows.ps1" -Program $base -Tag d538-base
& "$bench/windows.ps1" -Program $new -Tag d538-new -Older d538-base
```

## 数据文件

CPU 总览两组的实际帧率接近 60 FPS。固定负载的三个回合波动较大，实色窗口可见阶段的平均呈现帧率只有约 8 至 13 FPS。请在相同窗口和场景内比较两版，避免将固定负载与单独测量的 CPU 总览合并统计。硬件与系统仅覆盖本机，仍需要独立显卡或 Windows 10 复测。

- [默认窗口 CPU 对照](data/cpu-d3d.csv)、[实色窗口 CPU 对照](data/cpu-opaque.csv)
- [默认窗口固定负载](data/fixed.csv)、[实色窗口固定负载](data/fixed-opaque.csv)
- 诊断轮包括 [CPU 默认](data/diag-cpu.csv)、[CPU 实色](data/diag-opaque.csv)、[常用页面](data/diagnosis.csv) 和 [扩展页面](data/cov.csv)。
- [模拟窗口截图](images) 使用 tools/window-probe/fixtures/desktop.json。

复测脚本和报告由 OpenAI Codex 辅助编写。提交者提供的模型标注为 **GPT-6.3 Astra**。

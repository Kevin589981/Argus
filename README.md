# Argus Windows 整窗纹理复用验证

基线为 [Ray-lea/Argus@231956d](https://github.com/Ray-lea/Argus/commit/231956d54358c30d99b2d4126d68c95a93f13066)，改动版为 [Kevin589981/Argus@4eef26a](https://github.com/Kevin589981/Argus/commit/4eef26ae48b443eb9995d7674a9c6338f6e3a573)。两份源码各运行 `node scripts/build.mjs` 生成 Release 程序。Windows 11 25H2，Intel Iris Xe，60 Hz，200% 缩放。Rust 1.100.0，Node.js 26.13.1。

## 复现

准备两份程序、仓库的开发依赖和调试版窗口探针 `target/debug/argus-window-probe.exe`。在 Argus 源码根目录用 PowerShell 7 运行以下命令。`$bench` 指向本分支的 `bench` 目录，`$base` 和 `$new` 分别指向两份 argus.exe。每次复测使用新的标签。

```powershell
& "$bench/measure.ps1" -Original $base -Candidate $new -Tag run -Mode both -Pairs 3
python "$bench/events.py" run
& "$bench/measure.ps1" -Original $base -Candidate $new -Tag run-tight -Mode stress -Pairs 3
python "$bench/events.py" run-tight
& "$bench/windows.ps1" -Program $base -Tag before -Cases transition,rapid,normal,opaque,warp,snapshots,interactions,retained,opaque-charts,scroll-copy
& "$bench/windows.ps1" -Program $new -Tag after -Older before -Cases transition,rapid,normal,opaque,warp,snapshots,interactions,retained,opaque-charts,scroll-copy
```

## 数据说明

- [窗口截图](screens)和[连续帧](frames)使用仓库的 `tools/window-probe/fixtures/desktop.json` 模拟数据。连续帧以首帧为时间零点。真实采集仅保留数值汇总，不捕获窗口。
- [切页、列表滚动](bench/ring-detail.csv)和[快速切页](bench/ring-tight-detail.csv)中的每一行对应一次运行的一个阶段。标签以 b1、b2、b3 结尾表示基线，以 n1、n2、n3 结尾表示改动版。各对交替运行，窗口客户区 3120 × 1984 物理像素。应用与脚本使用独立测试目录和测试标识。
- `live` 开启历史记录，用真实采集数据在进程页和 CPU 总览间往返两次，最后静置 10 秒。`animation` 用流式模拟数据分别测列表、每 500 ms 切页和连续滚动，`stress` 每 250 ms 切页。模拟场景开启帧捕获，每阶段约 6 秒。留空表示未测量。
- 私有工作集、私有提交量和 GPU 内存是阶段结束时的值，统计口径不同，不能相加。`peakCommitMiB` 取各进程启动至该时刻的私有提交峰值之和。`newScrollTextures` 只计 `gpu-scroll-texture` 的 `create` 事件，表示专门给滚动画布新分配的纹理。累计值从该次运行开始计算，带 `inPhase_` 的列仅统计本阶段。
- `presentedFPS` 与帧间隔来自窗口捕获。切页间的静止时间也计入间隔。CPU 使用率为测试进程占整机的百分比，GPU 使用率为最忙引擎的百分比。

测量、整理和说明由 OpenAI Codex 辅助完成，提交者提供的模型标注为 **GPT-6.3 Astra**。

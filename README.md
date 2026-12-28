# 触安 OSafe OS 网页客户端与仿真上位机

本目录包含手机风格的网页客户端、桌面串口控制台、简化 3D 台架仿真和模拟设备管理。仿真 Hook 只在仿真模式生效，不会进入 STM32 固件。

仿真读数的计算方式和适用范围见[电热模型说明](docs/physical_simulator.md)。

## 运行与验证

```powershell
npm install
npm run dev -- --host 127.0.0.1
```

在 `http://127.0.0.1:5173/` 打开开发页面。开发服务器运行时若端口已占用，Vite 会选择下一个可用端口。

```powershell
node --test tests/*.test.mjs tests/*.test.js
npm run build
```

生产构建输出为 `dist/index.html`，并同步生成本目录的离线 `index.html`。Web Serial 需要桌面 Chrome 或 Edge 的 HTTPS / localhost 安全上下文。连接需由用户点击按钮后通过系统端口选择器授权。iOS Safari 可查看客户端界面，但不能直接使用 Web Serial。

## 实机连接基线

- 控制串口为 USART2，`115200 8N1`。
- 协议为 `@OG1` ASCII 帧，采用 CRC-16/CCITT-FALSE 和同序号 ACK/NACK。
- 前端只展示主机回报的状态。K1/K2 目前是 GPIO 命令态，没有继电器触点反馈。
- 客户端与主机接口说明见 `docs/mobile_client_design.md`。固件实现及其构建说明位于配套的 `STM32-OutletGuard` 仓库。

在连接 V3.0 实机之前，需要先以低压/台架方式验证固件输出、K1 测量脉冲、HLW8032 有效性和保护门槛。界面仿真结果不代表市电安全验证。

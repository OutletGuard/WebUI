# 触安网页客户端第一轮设计

## 1. 文档范围

本稿定义 OSafe OS 网页客户端的移动端信息结构、设备连接体验、显示状态、设置交互及串口接入边界。它以当前仓库的 WebUI 为起点，供主机固件和仿真上位机设计对齐。

当前工程是 React 19、Vite 单页应用。桌面控制台与手机外观预览共享同一份前端模拟状态。这里提出的实际设备连接、设置写入和设备状态显示均属于后续开发范围。

## 2. 当前实现盘点

| 区域 | 现状 | 真实设备开发含义 |
|---|---|---|
| 桌面串口区域 | `main.jsx` 中的 COM3/COM4/COM5、波特率和数据格式是静态选项 | Web Serial 的端口选择由浏览器授权对话框提供，页面不能自行扫描并展示任意 COM 端口 |
| 连接状态 | `demo.js` 的 `connection` action 只翻转本地布尔值 | 需要替换为串口打开、协议握手、设备识别和断线状态机 |
| 电量和温度 | `demo.js` 用 watts 数组和三角函数生成每秒一条演示数据 | 实机必须使用 MCU 报告的测量值、采样时间和有效性状态 |
| 插座与探测开关 | 页面直接修改模拟的 `load`、`probe` 状态 | 实机控件必须在收到 MCU ACK 和新状态后反映结果。安全策略由 MCU 强制执行 |
| 手机预览 | `Mobile.jsx` 使用固定 iPhone 14 Pro 外壳、模拟时间及 Wi-Fi/电池图标 | 这些是设计稿预览装饰，不表示真实手机硬件信息或设备链路状态 |
| 手机导航 | 当前有概览、趋势、记录三页，更多按钮只打开演示说明 | 需要补充设置入口、无设备向导、启动状态、异常状态及真实设备信息 |
| 日志 | 当前只导出内存中的模拟读数文本 | 实机日志需标出数据来源和时间。设备 flash 日志仍以 MCU 回读或独立导出为准 |
| 发布方式 | Vite 单文件构建并生成可双击打开的离线 HTML | Web Serial 需要安全上下文。实际连接版本应通过 HTTPS 或 localhost 提供并做目标浏览器验证 |

## 3. 平台定位和连接边界

建议把三个用途明确分开，但保留同一套 UI 组件和领域数据类型。

1. **网页客户端**面向用户，显示健康、功率、温度、设备状态和可配置选项。
2. **设备通信层**是客户端中的 adapter，负责端口权限、串口读写、协议解析、命令 ACK 和断线清理。它不负责重算主机的安全判定。
3. **模拟/仿真 adapter**只服务开发和演示，产生虚拟测量、继电器和 LED 状态。界面一直显示“模拟设备”标识，且代码路径与实机串口 adapter 分开。

推荐第一阶段以桌面 Chrome 或 Edge 连接 STM32 的 USART2/CH340，并在同一桌面页面左侧显示手机 UI 预览。当前固件说明的主机控制口是 115200 bps、8N1。页面通过用户点击调用 `navigator.serial.requestPort()`，不能静默打开或自行列举所有 COM 口。浏览器 Web Serial 需要安全上下文，并且对浏览器支持范围有限。Apple Safari 与 iOS Safari 当前不支持 Web Serial，因此手机外观预览不可被描述成 iPhone 已能直连串口。若要在 iPhone 实机连接，需增加网络网关或原生应用/桥接程序，再另行定义其协议和部署方式。

桌面网页中的 Web Serial 接入路径建议为

1. 启动时检测 `navigator.serial` 和安全上下文。
2. 用户点击“连接设备”，触发浏览器系统端口选择。
3. 打开端口并校验硬件串口参数，首期按 115200、8 data bits、no parity、1 stop bit。
4. 发送应用层握手请求，取得协议版本、设备 ID、固件版本、能力位和当前启动/健康状态。
5. 收到有效 telemetry 和状态快照后进入在线态。
6. `disconnect`、读写错误、无心跳或用户断开时取消 reader，停止 pending command，关闭端口，展示最后一次数据及其时间。

浏览器 API 的可用性和 chooser 流程可参考 [MDN Web Serial API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Serial_API) 与 [MDN Serial.requestPort](https://developer.mozilla.org/en-US/docs/Web/API/Serial/requestPort)。桌面平台支持概览见 [Chrome for Developers Web Serial](https://developer.chrome.com/docs/capabilities/serial/)。具体 CH340 驱动、产品 ID、Windows 权限和不同浏览器版本应以真实开发板试连验证。

## 4. 移动端信息架构

### 4.1 顶层导航

保留三到四个固定顶层标签，建议为 **概览、趋势、记录、设置**。标签用于页面导航，设备操作放在对应页面的控件中。设备名称和连接状态位于页面标题区，点按进入设备和连接详情。

| 页面 | 核心内容 |
|---|---|
| 概览 | 当前插座状态、当前功率、健康等级、温度、负载开关、最近更新时间和告警摘要 |
| 趋势 | 功率、电压、电流、温度和测量阻抗曲线。对阻抗图标明测量时间、有效性及基线状态 |
| 记录 | 告警、状态变化、测量任务、连接和用户设置操作记录。按日期筛选，显示来源和时区 |
| 设置 | 健康检查计划、功率告警、断电阈值、温度阈值、设备时间、设备信息及调试入口 |

无设备时，这些标签仍保持可见。概览呈现连接卡片，趋势和记录展示空状态与连接入口，设置展示设备配置不可用原因。避免整个导航因为断线而消失。

### 4.2 主页内容排序

主页首屏按安全优先级排列

1. 设备名称和连接状态，附最近有效数据时间。
2. 健康状态卡片，展示 MCU 计算的分级、原因摘要和是否锁定断电。
3. 当前有功功率作为主读数，并显示 W、数据质量和更新时间。
4. 负载开关 K2，显示实际继电器状态、指令进行中或保护锁定。需要的用户确认应在命令发送前完成。
5. 温度、电压、电流和本次有效阻抗等摘要。
6. 趋势入口和最近一条告警。

“健康”与“运行工况”是两个独立字段。比如设备可显示“健康预警”同时显示“高负载运行”。不能仅凭高功率或高温把健康分级直接映射为严重老化。最终等级、置信/有效性和诊断原因以主机协议返回为准。

### 4.3 设置页

| 设置组 | 控件和反馈 |
|---|---|
| 健康检查计划 | 开关、频率、时间点、重复日和时区。展示下次计划时间及当前设备时钟有效性 |
| 功率报警 | 用户自定义告警阈值及启用状态，预览配置后需收到设备确认 |
| 保护阈值 | 断电功率和温度阈值。展示设备允许范围、默认值来源和影响。超过设备策略边界时拒绝保存 |
| 设备调试 | 仅在展开高级调试并确认后显示。LED、蜂鸣器可按能力执行。K1 探测和 K2 主继电器不得绕过 MCU 安全门控 |
| 时间 | 显示页面/电脑本地时间与时区、设备时间和最后同步状态。用户点按“同步设备时间”后发出校时命令 |

每个可写设置采用“设备当前值、编辑草稿、发送中、已确认、被拒绝、连接中断未确认”状态。页面不能在命令 ACK 之前把值呈现为已保存。危险阈值应先检查设备端能力和范围，再允许确认。

## 5. 连接向导和启动进度

连接页应根据实际状态选择简短、可操作的说明。

| 状态 | 页面反馈 |
|---|---|
| 未连接 | 说明需要 USB 数据线和受支持的桌面浏览器，主按钮“连接设备” |
| 浏览器不支持 | 说明当前页面不能访问串口，提供运行环境建议。不要显示虚假的串口列表 |
| 未授权/用户取消 | 保持未连接，并给出重新选择入口 |
| 正在连接 | 显示端口打开、协议握手等阶段，按钮避免重复触发 |
| 协议不兼容 | 显示设备协议版本和客户端支持范围，禁止发送控制命令 |
| 设备启动自检 | 展示 MCU 发来的启动任务阶段、模块名称、状态和故障说明 |
| 在线 | 展示固件/协议版本、模块健康快照、最后心跳和测量数据新鲜度 |
| 断线/数据陈旧 | 保留最后值并标注陈旧时间，禁用依赖实时确认的操作，可重新连接 |

进度条需由 MCU 状态事件或握手读取到的启动记录驱动。建议固件为启动自检提供稳定阶段编号、阶段完成比例、模块检查结果和故障码。若设备已完成启动，客户端应直接展示“自检已完成”及检查摘要，不能从 0% 播放一段虚构进度。页面自身的串口打开和协议握手可独立显示阶段，但不能假装成主机启动过程。

如 MCU 只在串口连接之后才可报告当前进度，用户在主机已启动后才连接时只能得到当前状态或最近一次自检摘要。真实的上电动画必须在设备启动前已建立可用链路，或由 MCU 持久化并回报本次启动结果。

## 6. 客户端与固件的数据契约

前端需要稳定应用协议，不能解析现有任意人类可读 printf 日志来驱动产品状态。无论最终采用行协议还是二进制帧，都至少需要如下消息语义

| 语义 | 客户端用途 |
|---|---|
| `HELLO / DEVICE_INFO` | 协议版本、设备 ID、固件版本、能力、启动 ID |
| `BOOT_STATUS` | 自检阶段、进度、当前模块、逐模块结果、故障码 |
| `STATUS_SNAPSHOT` | 继电器、LED、蜂鸣器状态、启停锁定、模块在线与传感器有效性 |
| `TELEMETRY` | 时间戳、V/I/P/PF、温度、阻抗结果、测量序号和有效性原因 |
| `HEALTH_STATUS` | 健康等级、工况、算法输入有效性、主要判定原因和锁存状态 |
| `CONFIG_GET / CONFIG_SET / CONFIG_ACK` | 健康检查计划、阈值、设备端可用范围和保存结果 |
| `TIME_SYNC` | UTC epoch、时区偏移或时区标识、时间来源、设备校时结果 |
| `ACTUATOR_COMMAND / ACK` | 有 request ID 的命令、结果、实际状态、拒绝原因 |
| `LOG_READ / LOG_ENTRY` | 从 MCU flash 读取的分页记录、序号、时间可信度和 CRC/错误信息 |
| `HEARTBEAT / ERROR` | 在线监测、端口断连、协议错误和模块异常 |

当前已经确定采用 ASCII framed line。帧形式为 `@OG1,<SEQ4HEX>,<TYPE>[,<KEY>=<VALUE>...]*<CRC16>\r\n`。CRC-16/CCITT-FALSE 覆盖 `@` 之后至 `*` 之前的 ASCII 字节，参数为 poly `0x1021`、init `0xffff`、不反射、xorout `0`。KEY 为大写 ASCII 标识。VALUE 采用 UTF-8 percent encoding，避免逗号、等号、星号或换行破坏帧结构。SEQ 为四位十六进制请求序号，ACK 回显请求序号。客户端将拒绝长度超过 512 字节的帧并在下一条 LF 后恢复解析。

每个遥测值都要携带采样或事件时间、有效位、单位和设备数据序号。最好附主机单调计时和墙上时间两种信息，便于区分实时时序与断电后的 RTC 时间。协议还需对超时、重复命令、未知类型和错误恢复行为保持一致约定。

前端显示模型建议是

```ts
type DeviceViewState = {
  connection: 'unsupported' | 'disconnected' | 'connecting' | 'online' | 'stale' | 'error'
  mode: 'hardware' | 'simulation'
  device?: { id: string; protocolVersion: string; firmwareVersion: string }
  latest?: {
    receivedAt: number
    deviceTime?: number
    sequence: number
    valid: Record<string, boolean>
    voltageV?: number
    currentA?: number
    powerW?: number
    powerFactor?: number
    temperatureC?: number
    impedanceOhm?: number
  }
  health?: { level: string; operatingMode: string; reasons: string[]; latched: boolean }
  boot?: { stage: string; progress?: number; checks: Array<{ name: string; state: string }> }
  actuators?: { k1: boolean; k2: boolean; buzzer: boolean; leds: string[] }
}
```

缺失、无效和超时必须保持为空或标记无效。不得用 0 代替未知值，也不得把“最后一个有效值”标成当前实时值。显示 last known data 时采用灰化和时间戳说明。

## 7. 前端代码分层建议

继续使用 React 19/Vite，但把当前 `updateDemo` 和 UI 事件从页面组件中分离。

1. `domain` 定义单位、数据模型、能力项、健康枚举和命令结果。
2. `adapters/serial` 封装 Web Serial 的 `requestPort`、open/read/write/close、流解码、心跳和异常处理。
3. `adapters/simulation` 负责仿真数据和仿真控制。此 adapter 不得调用真实串口服务。
4. `protocol` 负责 framing、编码、校验、请求 ID、超时和版本协商。
5. `store` 维护连接状态、设备快照、历史环形缓冲、设置草稿、命令 pending 和事件记录。
6. `features` 分别实现连接向导、概览、趋势、记录、设置和调试。
7. `layout` 在桌面宽屏提供左侧手机预览、右上仿真 2D、右下模拟设备管理。窄屏隐藏桌面工具区，只显示移动客户端主流程。

通过一个 `DeviceAdapter` 接口隔离真机与仿真，例如 `connect`、`disconnect`、`subscribe`、`getSnapshot`、`sendCommand` 和 `updateConfig`。UI 启动时明确选择一种 mode；真机连接不得静默回退到模拟值。开发和评审截图上均要显示“实机”或“模拟”标签。

## 8. iOS 风格视觉方向

目标是采用当前 Apple HIG 的导航层级、材料和可访问性原则，做成 iOS 用户熟悉的界面。实际网页不能声称是系统原生 UI，也不要伪造操作系统状态栏。

- 采用安全区感知布局、较大的可触达控件、系统字体栈、清晰的标题层级和卡片分组。
- 底部半透明材料只用于关键导航/工具层，内容卡片使用不透明或标准材质，避免所有组件都套玻璃效果。
- 对滚动内容保留底栏可见性，考虑 reduced motion、提高对比度和文字缩放。
- 健康不能只用红黄绿颜色区分，图标、文字、原因和严重性同时呈现。
- 报警、故障、保护锁定使用明确文案和独立图标。状态切换增加适度动画，动画关闭时保留状态变化可读性。
- 大屏演示可以保留左侧手机框，但手机尺寸应适配视口。不要展示虚构 Wi-Fi/电池/运营商状态；如保留手机壳视觉装饰，需明确标为预览而非真实连接指标。

Apple 的 [Materials HIG](https://developer.apple.com/design/human-interface-guidelines/materials) 将 Liquid Glass 定位于导航和控件等功能层，并建议内容层使用标准材质。其 [Tab bars HIG](https://developer.apple.com/design/human-interface-guidelines/tab-bars) 建议把标签栏用于顶层导航，而不是放操作按钮。当前 `Mobile.jsx` 的玻璃底栏可保留为视觉起点，但功能分层和可读性需要按这些原则收敛。

## 9. 时间、设置和存储的职责

网页可读取运行电脑提供的系统时钟和时区，并在用户触发或安全策略允许时把 epoch 发给设备。浏览器页面本身不能直接作为可靠的 NTP UDP 客户端。若用户要“与 NTP 校时”，建议由电脑操作系统完成 NTP 同步，然后前端展示“电脑系统时间”来源并将当前 UTC 时间传给主机。若需要设备脱离 PC 后保持准确日期时间，固件需要 RTC 与可保持时钟源，或另外的联网时间网关。

设置持久化以设备 ACK 为准。前端可以用本地存储保存最近设备 ID、界面偏好和未完成草稿，不得将 localStorage 中的阈值当成设备已采用值。Flash 日志应由 MCU 作为权威记录。客户端可维护有限曲线缓冲和导出最近会话，明确标出它不是设备完整日志。

## 10. 第一阶段交付和验收

第一阶段建议包含真实桌面 Web Serial 连接、设备信息与握手、启动/模块状态、遥测主页、趋势与会话日志、设置读取/写入、基础断连处理，以及独立仿真模式。

最低验收覆盖

1. 支持桌面 Chromium 的 HTTPS 或 localhost 页面能由用户选取 CH340 端口，成功握手后显示真实来源。
2. 不支持 API、拒绝授权、没有设备、选择错误端口、帧校验失败、协议不兼容和拔线均有不同反馈。
3. 串口连接失败时没有模拟值冒充实机数据，真实 UI 的 K1/K2 控件不会发送超过设备能力允许的命令。
4. MCU 报告启动自检和模块错误时显示实际阶段/结果。设备已启动时不播放虚假的启动进度条。
5. 遥测无效或超时后显示无效/陈旧状态，不把旧值标为实时值。
6. 设置写入等到 MCU ACK 才确认成功，断线期间保留为未确认草稿并让用户重试。
7. iOS Safari 上实际打开网页时显示适配后的客户端状态，但诚实提示当前浏览器不支持直接串口连接。
8. 仿真 2D 与模拟设备管理可以改变虚拟设备状态，但不会影响实机 adapter。

## 11. 已实现的客户端通信基础

协议和传输层骨架现已位于 `src/serialProtocol.js` 与 `src/serialTransport.js`。协议模块导出 CRC 函数、帧编码/解码和增量流解析器。传输模块导出 `SerialTransport`、`SerialNotSupportedError`、`SerialNotConnectedError`、`SerialCommandRejectedError` 及串口配置常量。

`SerialTransport` 的主要调用为

```js
const transport = new SerialTransport()
const unsubscribe = transport.on('frame', ({ frame }) => console.log(frame))
await transport.connect() // 必须从用户点击等手势处理器直接调用
const ack = await transport.sendCommand('GET_STATUS')
await transport.disconnect()
unsubscribe()
```

可订阅 `state`、`connect`、`disconnect`、`frame`、`serial-log`、`protocol-log`、`protocol-error`、`error` 和 `listener-error`。`sendCommand(type, fields, { timeoutMs })` 按相同 SEQ 等待 ACK。收到同序号 NACK 时会立即 reject `SerialCommandRejectedError`，并通过 `error.frame` 提供完整拒绝帧。超时和断连也会 reject。底层 `sendFrame(type, fields, { seq })` 只负责发送，不等待响应。轻量测试运行命令为 `node --test tests/serialProtocol.test.js`。

## 参考资料

- [MDN Web Serial API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Serial_API)
- [MDN Serial.requestPort](https://developer.mozilla.org/en-US/docs/Web/API/Serial/requestPort)
- [Chrome for Developers, Read from and write to a serial port](https://developer.chrome.com/docs/capabilities/serial/)
- [Apple Human Interface Guidelines, Materials](https://developer.apple.com/design/human-interface-guidelines/materials)
- [Apple Human Interface Guidelines, Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars)

## 12. 当前实现状态

本稿中的“代码基线”和早期建议记录了开发前的现状。第一轮代码现已实现桌面 Chromium Web Serial 连接、手机客户端预览、启动阶段显示、主机状态/遥测/测量结果/配置映射、设置写入、时间校准、K2 控制、Flash 日志读取、会话导出和断线处理。查询命令必须先以同一序号返回 `ACK`，数据响应再通过 `STATUS`、`CONFIG` 或 `LOG` 帧发送。

网页客户端使用 `fieldMapping.js` 按实际命中的字段名应用单位缩放。缺失字段保留未知，`VALID=0` 或无效计量值不会覆盖最后一次有效遥测。测量失败和串口会话状态单独记录。实机输出界面显示主机 GPIO 命令态，并提醒板上没有继电器触点反馈。

主机已进入故障锁存时，上位机允许人工确认解除。解除操作不会自动接通 K2。用户需再单独操作负载开关。高阻抗保护需要 K2 断开后重新运行测量，且新测量已回到门槛以内。故障锁存与其诊断码由主机 Flash 保存，重启不会静默恢复负载。

上位机诊断区提供手动测量入口。仿真设备管理仍只在仿真模式可写，实机模式显示主机数据。生产单文件可由 `npm run build` 生成到 `dist/index.html`，本地测试和运行步骤见同目录 `README.md`。

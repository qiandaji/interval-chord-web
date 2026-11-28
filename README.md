# 音程/和弦分析器（interval-chord-web）

纯静态、无后端、运行时零外部网络依赖的音程/和弦分析 Web 应用。
原生 HTML/CSS/JS，无构建步骤、无框架、无 npm 依赖、无 CDN。

## 文件结构

- index.html：页面结构
- style.css：样式
- app.js：键盘/麦克风交互、Web Audio 采集与自实现 YIN 音高检测
- analysis.js：音程/和弦纯函数逻辑，可在 Node 下直接运行自检
- Dockerfile：nginx:alpine 静态服务
- README.md：本说明

## 构建与运行

构建镜像：

    docker build -t interval-chord-web .

运行容器（宿主机 8080 端口映射到容器 80 端口）：

    docker run -p 8080:80 interval-chord-web

打开浏览器访问：

    http://localhost:8080

本地无 Docker 时也可用任意静态服务器预览，例如：

    python3 -m http.server 8080

然后访问 http://localhost:8080。

## 从 GHCR 拉取镜像部署（无需本地构建）

仓库与镜像均为私有，拉取前先登录 GitHub 容器镜像仓库：

    docker login ghcr.io -u qiandaji

密码输入一个具有 read:packages 权限的 GitHub Personal Access Token（GitHub → Settings → Developer settings → Personal access tokens 生成）。

    docker pull ghcr.io/qiandaji/interval-chord-web:latest
    docker run -p 8080:80 ghcr.io/qiandaji/interval-chord-web:latest

打开 http://localhost:8080 即可使用。镜像由 GitHub Actions 在每次推送到 main 时自动构建并推送（linux/amd64 与 linux/arm64 双架构）；本地手动构建见上文「构建与运行」。

### 使用 Docker Compose 部署

    docker login ghcr.io -u qiandaji
    docker compose up -d

docker-compose.yml 已配置好镜像 ghcr.io/qiandaji/interval-chord-web:latest、端口 8080:80、重启策略 unless-stopped。打开 http://localhost:8080 使用；停止并移除容器用 `docker compose down`。

## 分析结果

- 顶部卡片汇总当前音集合的相邻音程、和弦性质与转位。
- 同时显示和弦标记（如 C、G7、Cm7♭5）与所选调内的级数标记（如 I、V7、♭III；
  小调采用和声小调）。
- 属七、减七、半减七和弦显示传统解决：目标和弦与各音进行方向/音程。

## 和弦标记反查

- 输入和弦记号（C、Am7、Cmaj7、B♭7、Cdim7 等，也支持「C大三和弦」这类中文名）
  反查构成音与根音上方音程。
- 输入级数标记（V7、ii、♭VII、vii°7 等）按所选调反查实际和弦。

## 键盘模式

- 点击虚拟钢琴琴键（范围 C3–C5，共 25 键）把音符加入当前音集合；
  再次点击同一琴键取消该音。
- 退格键（Backspace）删除最后加入的音符；「清空」按钮重置集合。
- 集合含 2 个及以上音符：按加入顺序显示每对相邻两音的音程（中文名；
  半音数 mod 12 判性质，跨八度按实际度数显示，如「复大三度(10度)」）。
- 集合含 3 个及以上音符：显示整体和弦性质与转位（忽略八度、重复音与转位，
  按音级集合识别 13 类三和弦/七和弦；转位由集合最低音决定）。

## 麦克风模式

- 点击「启动麦克风」并授权后，页面用 Web Audio 实时采集音频，
  通过自实现 YIN 算法（自相关差分 + 累积均值归一化 + 抛物线插值）检测音高。
- 实时显示当前识别音高（音名、频率、音分偏差）。
- 点击「记录当前音」把当前识别音加入与键盘模式共用的音集合。
- 点击「停止」关闭麦克风。

### 麦克风可用性说明

浏览器仅允许在安全上下文（Secure Context）中使用麦克风：
页面必须通过 localhost（本机）或 HTTPS 访问。

- 非安全上下文（非 localhost / 非 HTTPS）访问时，浏览器禁止使用麦克风，
  页面会显示中文提示说明原因。
- 用户拒绝麦克风授权时，页面同样会显示中文提示说明原因。

## 技术说明

- 音高检测：Web Audio API 获取时域采样，自实现 YIN 算法，无任何外部库。
- 音程：按半音数 mod 12 判性质，跨八度按实际度数显示（如 复大三度(10度)）。
- 和弦：忽略八度/重复音/转位，按音级集合（pitch class set）识别
  大三、小三、增三、减三、挂二、挂四、大七、小七、属七、减七、半减七、
  小大七、增大七，并由集合最低音标注转位（原位/第一转位/第二转位/第三转位）。
- 无法识别的音级集合显示「无法识别」并列出各音名。

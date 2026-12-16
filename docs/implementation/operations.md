# 英合双站运行与发布

## 初始化

在 Linux 上从仓库根目录执行。数据与浏览器配置使用不同的私有目录。Web 与续登入口默认只对宿主机回环开放。

```sh
install -d -m 700 "$HOME/.local/share/model-radar/data" "$HOME/.local/share/model-radar/profiles"
export RADAR_UID=$(id -u) RADAR_GID=$(id -g)
docker compose build worker web login
docker compose run --rm worker migrate
docker compose up -d --no-build web
```

打开 `http://127.0.0.1:3000`。Web 的 SQLite 连接为只读。Worker 和 Web 以同一 UID/GID 访问 SQLite 的 WAL 文件。可用 `RADAR_DATA_HOST`、`RADAR_PROFILE_HOST` 和端口变量覆盖 Compose 默认值。

## 人工续登与日常采集

1. 执行 `docker compose run --rm --service-ports login huanchangai`。出现 `login_browser_ready` 后在本机打开 `http://127.0.0.1:6080/vnc.html?autoconnect=true`。远程 Linux 主机应通过 SSH 本地端口转发使用该入口。
2. 在容器浏览器内完成站点登录与验证码。关闭容器浏览器窗口，等待续登命令退出并落盘。
3. 执行 `docker compose run --rm worker collect huanchangai --source discount`。用 `worker status huanchangai` 查看状态，用 `worker inspect <批次ID>` 核对来源结果和成功入库引用。
4. 把站点参数改为 `yseeai`，完成国际站续登和定向补采。首次公开目录采集可单独执行 `worker collect <站点> --source catalog`。

`login` 和 Worker 操作通过同一数据目录内的 `flock` 互斥。退出码 `75` 表示另一个操作占有锁，适合在其退出后重试。数据缺口或上游失败使用退出码 `2`，系统服务日志只记录来源状态、原因和版本。使用 `journalctl --user -u <对应的服务名>` 查看日志。

在目标主机启用每日任务。默认北京时间 03:15，一次依次采集国内与国际。主机错过运行时，systemd 在定时器恢复后补一次。主机需要在无人登录时运行时，以可使用 Docker 的专用运维用户启用 systemd lingering。

```sh
install -d "$HOME/.config/systemd/user"
install -m 644 ops/model-radar-collect@.service ops/model-radar-collect@.timer "$HOME/.config/systemd/user/"
unit=$(systemd-escape --path --template=model-radar-collect@.timer "$PWD")
systemctl --user daemon-reload
systemctl --user enable --now "$unit"
systemctl --user list-timers "$unit"
```

生产部署使用发布产生的两个镜像摘要。把当前 `release.env` 安装到 `~/.config/model-radar/release.env`，定时任务会读取其中的 Worker 引用。手动 Compose 操作可以使用 `--env-file` 指定同一文件。

定时任务默认使用 systemd 服务用户自身的 UID/GID。自定义数据路径、UID/GID 或日常入库版本时，把对应变量写入 `~/.config/model-radar/runtime.env`。手动 Compose 操作依次传入 `--env-file ~/.config/model-radar/runtime.env --env-file ~/.config/model-radar/release.env`，使两种操作使用同一配置。创建 `runtime.env` 时使用 `KEY=value` 格式，默认版本如下。

```dotenv
RADAR_HUANCHANGAI_INPUT_SCHEMA=huanchangai-1
RADAR_HUANCHANGAI_TRANSFORM=huanchangai-2
RADAR_YSEEAI_INPUT_SCHEMA=yseeai-1
RADAR_YSEEAI_TRANSFORM=yseeai-2
RADAR_OUTPUT_SCHEMA=unified-1
```

## 配套备份、迁移与恢复

备份目标目录需在数据目录之外。把目标的已存在父目录挂载进 Worker。备份包括 SQLite 一致性副本、原始树和 SHA-256 清单。验证还会检查外键并逐一校验就绪来源。浏览器会话独立保留在原私有目录。

```sh
install -d -m 700 "$HOME/.local/share/model-radar/recovery"
recovery="$HOME/.local/share/model-radar/recovery"
docker compose run --rm -v "$recovery:/recovery" worker backup /recovery/before-release

docker compose run --rm -v "$recovery:/recovery" worker verify-backup /recovery/before-release
docker compose run --rm -v "$recovery:/recovery" worker restore /recovery/before-release --to /recovery/restored
```

迁移前先停定时器并等待现有采集结束，备份并通过校验。用目标 Worker 执行 `migrate`，检查迁移清单和 Web 查询。日常写入发现待执行迁移时会报 `migration_required`。若旧镜像无法读取新结构，将备份恢复到新目录，把 `RADAR_DATA_HOST` 切到恢复目录，再以旧摘要启动。切换前后保留原目录，以便核对历史和重放。

## CI 与摘要部署

本地与 GitHub CI 均运行 `ops/verify-local.sh`。它使用隔离的测试数据完成类型检查、SQLite 集成测试、备份后迁移、恢复和站点 Web 冒烟测试。

发布工作流 `Publish private Model Radar images` 手动触发。首次发布同时构建两个镜像。后续填入上次发布 commit 和两个摘要，工作流计算变更范围，发布受影响的镜像，沿用其余摘要，推送前和生成 `release.env` 前检查 GHCR 是否拒绝匿名读取。已有公开包不能恢复为私有，可设置仓库变量 `RADAR_GHCR_PACKAGE_PREFIX` 使用新的包名前缀。更换包名时按首次发布填写输入。镜像目标为 Linux amd64。GHCR 部署主机需要已有读取私有包的认证。

首次发布前，从私有发布仓库或具有包写权限的账号预建两个私有包，分别保留一个 `private-bootstrap` 镜像标签，并授予本仓库 Actions 写权限。发布会检查该标签可用且包拒绝匿名读取，避免由公开源码仓库创建镜像包。

```sh
ops/deploy-release.sh /path/to/new/release.env /path/to/previous/release.env
```

脚本只拉取变化的镜像，Web 摘要变化时重建长驻服务。Worker 在下一次操作读取当前摘要。验收完成后更新定时任务使用的 `release.env`。镜像回滚交换两个清单的顺序，涉及不兼容迁移时先执行配套恢复。

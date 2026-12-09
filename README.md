# NanoGPT 额度 · NanoGPT usage for Orca

An [Orca](https://github.com/stablyai/orca) plugin that shows your [NanoGPT](https://nano-gpt.com) subscription quota in the status bar. UI text is in Simplified Chinese.

Orca 自带的额度页不支持 NanoGPT。这个插件把 NanoGPT 订阅额度放进 Orca 电脑版：

- **状态栏 / Status bar**：`NanoGPT 13%`，按今日/本周输入额度里用得多的那个算；80% 变黄、95% 变红。悬停看明细，点击刷新。
- **面板「NanoGPT 额度」/ Panel**：进度条、重置时间、今日图片、预付余额、订阅到期日；填写、更换、删除 API key。
- 默认每 10 分钟查一次（插件设置里可改，2–120 分钟）。

## Install / 安装

Orca desktop → Settings → Plugins → turn plugins on → install from Git: `zashliu/orca-nanogpt-usage`. Approve the two capabilities (the plugin's own secrets and settings), open the **NanoGPT 额度** panel on the right, paste your NanoGPT API key and press Enter.

Orca 电脑版 → 设置 → Plugins → 打开插件 → 从 Git 安装 `zashliu/orca-nanogpt-usage` → 批准 → 在右侧「NanoGPT 额度」面板粘贴 API key，回车。

## Privacy and limits / 隐私与局限

- The worker runs on your desktop (Orca always runs plugin workers there) and talks only to `nano-gpt.com`: `GET /api/subscription/v1/usage` and `POST /api/check-balance`. Read-only; no analytics.
- The API key is kept in Orca's per-plugin secrets, encrypted by the OS keyring. Where no keyring is available the plugin says so instead of storing the key in plain text.
- Orca's mobile app has no status bar, so the quota shows on desktop only. It does not appear in Orca's built-in usage page.

## Development

```sh
node --test test/quota.test.mjs
orca plugin validate .
orca plugin check .
```

`orca plugin types .` writes `.orca/types`; then `npx tsc -p .` type-checks the panel.

## License

MIT

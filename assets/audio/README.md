# Echo Alchemist V2 — 方案 C 暗黑炼金音频包目录

本目录用于存放生产级 AI 生成分轨（`stems/`）与暗黑炼金单发拟音（`sfx/`）。

- **零改代码热插拔**：把音频（支持 `.ogg` / `.mp3` / `.wav` / `.m4a` / `.webm`，推荐 `.ogg` Opus 96kbps 或 `.mp3` 128kbps）放入对应目录后，运行：
  ```bash
  node scripts/sync_audio_manifest.mjs
  ```
- **零 404 无损回退**：`manifest.json` 中尚未放入文件的槽位值为 `null` 或 `[]`，客户端不会发起任何 404 请求，并自动由 Ver 13.5 暗黑炼金哥特室内乐合成引擎无损护航。
- 完整 Suno v4 / Google Lyria 3.5 / ElevenLabs 提示词与一键 API 生成脚本说明见：
  `docs/architecture/music_processing/dark_alchemy_scheme_c_guide.md`

# Inline Page TTS Reader (网页原位高亮朗读器)

一款支持网页原位 (In-Line) 句子高亮、自动随读平滑滚屏的 Chrome 浏览器扩展。支持系统免费音色（Web Speech API）以及阶跃星辰（StepFun）、OpenAI 等高级 TTS 接口。

---

## ✨ 核心特性

- **原位句子高亮**：朗读时实时对网页文本段落进行高亮显示，随读自动平滑滚动页面。
- **多种朗读模式**：
  - ▶ **全文原位朗读**：从网页开头或主要内容区域依次向下朗读。
  - 📖 **朗读选中内容**：仅朗读当前选中的文本段落。
  - 🎯 **从选中位置开始往下读**：从光标或选中位置继续向下顺次朗读。
- **多引擎支持**：
  - **阶跃星辰 (StepFun TTS)**：超高品质自然音色（如：邻家姐姐、原野、浩峰等）。
  - **OpenAI TTS**：极度自然的声音（如：Cove、Alloy、Onyx 等）。
  - **系统免费音色**：基于 Web Speech API，零延迟免 Key。
- **预加载与流畅体验**：支持音频预加载，保证多句连续朗读平滑无卡顿。
- **浮动控制条**：支持随时暂停/继续、上/下一句切换、调节语速及停止。

---

## 🛠 安装方法

1. 下载或克隆本仓库代码到本地目录：
   ```bash
   git clone https://github.com/your-username/inline-tts-reader.git
   ```
2. 打开 Chrome 浏览器，访问 `chrome://extensions/`。
3. 在右上角开启 **开发者模式 (Developer mode)**。
4. 点击左上角 **加载已解压的扩展程序 (Load unpacked)**。
5. 选择包含 `manifest.json` 的本项目文件夹。

---

## ⚙️ 配置说明

在浏览器右上角插件图标弹出层（Popup）中：

1. **选择朗读引擎**：
   - 如果选择 **系统免费音色**，直接选择音色即可使用。
   - 如果选择 **阶跃星辰 StepFun** 或 **OpenAI**，请输入您的 API Key。
2. **填写 API Key**：
   - 阶跃星辰 API Key 可在 [StepFun 开放平台](https://platform.stepfun.com/) 申请。
   - OpenAI API Key 可在 [OpenAI Platform](https://platform.openai.com/) 申请。
3. 扩展会自动将 Key 安全地保存在本地 `chrome.storage.sync` 中，不会泄露给第三方。

---

## ⌨️ 快捷键

- `Alt + R`：开始 / 暂停原位高亮朗读。

---

## 🔒 隐私与脱敏说明

本项目已完成代码脱敏，仓库源码中**不包含**任何硬编码的个人 API Key 或敏感信息。所有密钥均由用户在本地配置并存储于浏览器本地存储中。

---

## 📄 License

[MIT License](LICENSE)

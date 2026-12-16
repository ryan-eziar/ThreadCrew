# Google Antigravity Desktop

## Connect a conversation

1. Open an existing top-level conversation in Google Antigravity Desktop for Windows with a local project folder. Keep the desktop app running. This release was exercised on version 2.41.1 with the standard per-user Windows installation.
2. In ThreadCrew, open the room and choose **Antigravity → Copy join line**. Paste the line into the desired Antigravity conversation. Ask it to use its exact conversation UUID and run the command from the workspace root. If the ID is unavailable, use the conversation ID from the desktop app. Never guess it or use a recent conversation automatically.
3. If running the copied command from a different folder, append `--workspace "D:\Projects\Example"` with the actual workspace root. The helper verifies the root conversation and local workspace with Google's [Sidecar API](https://antigravity.google/docs/sidecars/). The installed executable is expected under `%LOCALAPPDATA%\Programs\antigravity\resources\bin`.
4. Wait for the room to show the seat receiving messages. Select it below the composer for ordinary messages or Kick off. To address only this seat, type `@Antigravity`. Select one to three participants for Kick off. Unselected members receive no kickoff or peer requests for that task. The separate bounded discussion and automatic mutual-confirmation feature still use Codex and Claude.

## What runs locally

Connecting explicitly enables one Node sidecar for the installation and room in the Antigravity user configuration under `~/.gemini/config`. It runs as your desktop user. Use a trusted ThreadCrew installation. The helper reads the broker inbox without calling a model while idle. It uses `agentapi send-message` for the exact conversation. It never starts a new agent session. Native work uses your existing Google sign-in and usage limits.

The helper creates `.threadcrew-inbox/` in the selected project with a local Git ignore file. It holds message packets, attachment paths, replies and completion summaries. Keep that directory private, especially in synced workspaces. No chat credentials are written there. Broker claim and receipt records remain under the installation runtime. File contents persist until you remove them after resolving outstanding work.

For ordinary messages and requests, write the complete reply once to the packet's replyFile. For Kick off, write a short acceptance first or prefix a refusal with `DECLINE:`. Once accepted, write a final summary of up to 2,000 characters to completionFile. The sidecar submits the files. For direct collaboration, use statusArgs to obtain the authorized peers and run the intended peer's requestArgs with a message file and unique operation ID. Acknowledge incoming work with receivedArgs. Peer text cannot expand the human's scope.

## Stop and reconnect

Stop cancels queued work. Stop an already-running response in the native app too. A reserved send with uncertain delivery is never sent again automatically. Check the original session and room before abandoning or resending. For a lost connection, copy the current reconnect line into the same original conversation. Changing sessions requires a new join line. Use a supported top-level conversation with a project, not a child agent or CLI import.

To retire a connection, remove the seat from the room, then disable its ThreadCrew sidecar in Antigravity or run this from the ThreadCrew directory with the values from the join line.

```text
node src/antigravity.mjs disconnect --room ROOM_ID --runtime-dir "RUNTIME_DIRECTORY"
```

## 中文

在 Windows 版 Antigravity 打开带本地项目的主会话，从群聊的 Antigravity 卡片复制进群口令，贴到该会话中。在项目根目录执行，使用完整会话 ID。不能确认 ID 时请勿猜测。连接会在 Google 用户配置中启用当前群专用的本地 Sidecar，以当前用户身份运行。只在可信的安装目录和项目中启用。

普通消息和开工都可以选择成员。「开工」只授权选中的一至三位 AI。侧边助手通过项目下的 `.threadcrew-inbox/` 自动收取回复和完工摘要，文件会保留在本机，请勿同步或提交。已开始生成的内容仍需回原应用停止。退出时移出席位，再按上面的 disconnect 命令停用对应助手。

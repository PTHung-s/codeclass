import dotenv from "dotenv";

dotenv.config({ path: new URL("../.env", import.meta.url), quiet: true });

const usage = `npm --prefix server run zalo:bot -- <lệnh>
  check                       Kiểm tra token của Bot Manager
  group                       Lấy ID từ tin nhắn @bot trong nhóm (chờ tối đa 30 giây)
  send "Nội dung"             Xem trước tin nhắn
  send "Nội dung" --live      Gửi một tin tới nhóm đã cấu hình

Cấu hình trong server/.env: ZALO_BOT_TOKEN và ZALO_GROUP_CHAT_ID.`;

async function callZalo(method, payload = {}) {
  const token = process.env.ZALO_BOT_TOKEN?.trim();
  if (!token) throw new Error("Chưa cấu hình ZALO_BOT_TOKEN trong server/.env.");

  let response;
  try {
    response = await fetch(`https://bot-api.zaloplatforms.com/bot${encodeURIComponent(token)}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(method === "getUpdates" ? 35_000 : 10_000),
    });
  } catch {
    throw new Error(`Không kết nối được Zalo (${method}). Nếu đang gửi, kiểm tra nhóm trước khi thử lại.`);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || data?.ok !== true) {
    const code = Number.isInteger(data?.error_code) ? `, mã Zalo ${data.error_code}` : "";
    throw new Error(`Zalo không xác nhận yêu cầu ${method} (HTTP ${response.status}${code}).`);
  }

  return data.result;
}

async function main([command, message, flag, ...extra]) {
  if (!command || command === "--help") {
    console.log(usage);
    return;
  }

  if (command === "check" && message === undefined) {
    await callZalo("getMe");
    console.log("Zalo đã xác nhận token của bot.");
    return;
  }

  if (command === "group" && message === undefined) {
    const { message: event } = await callZalo("getUpdates", { timeout: 30 }) ?? {};
    if (event?.chat?.chat_type?.toUpperCase() !== "GROUP" || !event.chat.id) {
      throw new Error("Chưa nhận được sự kiện từ nhóm. Hãy @bot trong nhóm test và thử lại.");
    }
    console.log(`ZALO_GROUP_CHAT_ID=${event.chat.id}`);
    return;
  }

  if (command !== "send" || !message?.trim() || extra.length || (flag && flag !== "--live")) {
    throw new Error(usage);
  }

  const text = message.trim();
  if ([...text].length > 2000) throw new Error("Tin nhắn tối đa 2.000 ký tự.");
  const chatId = process.env.ZALO_GROUP_CHAT_ID?.trim();
  if (!flag) {
    console.log(`Xem trước · nhóm ${chatId ?? "chưa cấu hình"}\n${text}`);
    return;
  }
  if (!chatId) throw new Error("Chưa cấu hình ZALO_GROUP_CHAT_ID trong server/.env.");

  const result = await callZalo("sendMessage", { chat_id: chatId, text });
  console.log(`Đã gửi tin vào nhóm${result?.message_id ? ` (${result.message_id})` : ""}.`);
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

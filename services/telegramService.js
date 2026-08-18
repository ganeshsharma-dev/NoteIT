const http = require("http");
const https = require("https");

/**
 * Send notification message to a Telegram chat via Telegram Bot API
 * @param {string} botToken 
 * @param {string|number} chatId 
 * @param {string} text 
 * @returns {Promise<{success: boolean, result?: any, error?: string}>}
 */
async function sendTelegramMessage(botToken, chatId, text) {
  return new Promise((resolve) => {
    if (!botToken || !chatId) {
      return resolve({ success: false, error: "Telegram Bot Token or Chat ID missing" });
    }

    const payload = JSON.stringify({
      chat_id: chatId,
      text: text,
      parse_mode: "HTML"
    });

    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
    const req = https.request(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload)
        },
        timeout: 10000
      },
      (res) => {
        let responseData = "";
        res.on("data", (chunk) => (responseData += chunk));
        res.on("end", () => {
          try {
            const parsed = JSON.parse(responseData);
            if (parsed.ok) {
              resolve({ success: true, result: parsed.result });
            } else {
              resolve({ success: false, error: parsed.description || "Telegram API error" });
            }
          } catch (err) {
            resolve({ success: false, error: err.message });
          }
        });
      }
    );

    req.on("error", (err) => {
      resolve({ success: false, error: err.message });
    });

    req.on("timeout", () => {
      req.destroy();
      resolve({ success: false, error: "Telegram request timed out" });
    });

    req.write(payload);
    req.end();
  });
}

module.exports = {
  sendTelegramMessage
};

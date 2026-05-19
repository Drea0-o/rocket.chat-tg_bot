const { StringCodec } = require("nats")
const sc = StringCodec()

// отправка в NATS
function sendReply(nc, platform, chatId, text, attachments = []) {
  nc.publish(
    "bot.outgoing",
    sc.encode(JSON.stringify({ platform, chatId, text, attachments })),
  )
}

// Кнопка отмены
const cancelAttachment = {
  color: "#e74c3c",
  actions: [{ text: "✖️ Отмена / В меню", payload: "меню: главное" }],
}

// Главное меню
function sendMainMenu(
  nc,
  platform,
  chatId,
  text = "🏠 **Главное меню**\n_Выберите нужное действие ниже:_",
) {
  sendReply(nc, platform, chatId, text, [
    {
      color: "#2ecc71",
      actions: [{ text: "📋 Мои активные задачи", payload: "меню: задачи" }],
    },
    {
      color: "#9b59b6",
      actions: [
        { text: "⚙️ Настройки напоминаний", payload: "меню: напоминания" },
      ],
    },
  ])
}

module.exports = { sendReply, cancelAttachment, sendMainMenu }

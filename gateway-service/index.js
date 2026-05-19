const config = require("./src/config")
const express = require("express")
const { connect, StringCodec } = require("nats")
const { Telegraf, Markup } = require("telegraf")
const axios = require("axios")

const app = express()
app.use(express.json())

const sc = StringCodec()
const bot = new Telegraf(config.TELEGRAM_TOKEN)

async function startGateway() {
  const nc = await connect({ servers: config.NATS_URL })
  console.log("✅ Шлюз подключен к NATS")

  // ВХОДЯЩИЕ (Telegram -> NATS)
  bot.on("text", (ctx) => {
    nc.publish(
      "bot.incoming",
      sc.encode(
        JSON.stringify({
          platform: "telegram",
          userId: ctx.from.id.toString(),
          chatId: ctx.chat.id.toString(),
          text: ctx.message.text,
        }),
      ),
    )
  })

  bot.on("callback_query", (ctx) => {
    nc.publish(
      "bot.incoming",
      sc.encode(
        JSON.stringify({
          platform: "telegram",
          userId: ctx.from.id.toString(),
          chatId: ctx.chat.id.toString(),
          text: ctx.callbackQuery.data,
        }),
      ),
    )
    ctx.answerCbQuery().catch(() => {})
  })

  // ВХОДЯЩИЕ (Rocket.Chat -> NATS)
  app.post("/webhook", (req, res) => {
    res.status(200).json({})
    const { user_id: userId, user_name: userName, text, bot } = req.body
    if (!userId || bot || userName === config.BOT_USERNAME) return

    nc.publish(
      "bot.incoming",
      sc.encode(
        JSON.stringify({
          platform: "rocketchat",
          userId: userId,
          chatId: userId,
          text: (text || "").trim(),
        }),
      ),
    )
  })

  // ИСХОДЯЩИЕ (NATS -> Мессенджеры)
  nc.subscribe("bot.outgoing", {
    callback: async (err, msg) => {
      if (err) return
      const data = JSON.parse(sc.decode(msg.data))
      const attachments = data.attachments || []

      // А) ОТПРАВКА В TELEGRAM
      if (data.platform === "telegram") {
        let tgText = data.text || ""
        let tgKeyboard = []

        // Telegram не понимает attachments, склеивается текст и собираем клавиатуру
        attachments.forEach((att) => {
          if (att.text && att.text.trim() !== "") {
            // Заменяем маркдаун заголовков Rocket.Chat на понятный Телеграму
            tgText += `\n\n` + att.text.replace(/## /g, "🔹 ")
          }
          if (att.actions && att.actions.length > 0) {
            let row = []
            att.actions.forEach((a) => {
              if (a.url) row.push(Markup.button.url(a.text, a.url))
              else if (a.payload)
                row.push(Markup.button.callback(a.text, a.payload))
            })
            tgKeyboard.push(row)
          }
        })

        try {
          await bot.telegram.sendMessage(data.chatId, tgText, {
            parse_mode: "Markdown",
            reply_markup:
              tgKeyboard.length > 0
                ? { inline_keyboard: tgKeyboard }
                : undefined,
          })
        } catch (e) {
          console.error("Ошибка TG:", e.message)
        }
      }

      // Б) ОТПРАВКА В ROCKET.CHAT
      if (data.platform === "rocketchat") {
        try {
          const login = await axios.post(
            `${config.ROCKETCHAT_URL}/api/v1/login`,
            {
              user: config.BOT_USERNAME,
              password: config.BOT_PASSWORD,
            },
          )
          const headers = {
            "X-Auth-Token": login.data.data.authToken,
            "X-User-Id": login.data.data.userId,
          }

          const user = await axios.get(
            `${config.ROCKETCHAT_URL}/api/v1/users.info`,
            { params: { userId: data.chatId }, headers },
          )
          const room = await axios.post(
            `${config.ROCKETCHAT_URL}/api/v1/im.create`,
            { username: user.data.user.username },
            { headers },
          )

          const rcAttachments = attachments.map((att) => {
            let rcAtt = { color: att.color, text: att.text }
            if (att.actions) {
              rcAtt.actions = att.actions.map((a) => {
                if (a.url)
                  return {
                    type: "button",
                    text: a.text,
                    url: a.url,
                    is_webview: false,
                  }
                return {
                  type: "button",
                  text: a.text,
                  msg: a.payload,
                  msg_in_chat_window: true,
                }
              })
            }
            return rcAtt
          })

          await axios.post(
            `${config.ROCKETCHAT_URL}/api/v1/chat.postMessage`,
            {
              roomId: room.data.room._id,
              text: data.text,
              attachments: rcAttachments,
            },
            { headers },
          )
        } catch (e) {
          console.error("Ошибка RC:", e.message)
        }
      }
    },
  })

  bot.launch()
  app.listen(config.PORT, "0.0.0.0", () =>
    console.log(`✅ Шлюз запущен (Port: ${config.PORT})`),
  )
}

startGateway().catch(console.error)
process.once("SIGINT", () => bot.stop("SIGINT"))
process.once("SIGTERM", () => bot.stop("SIGTERM"))

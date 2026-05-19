const axios = require("axios")
const db = require("../database/db")
const config = require("../config")
const { sendReply, sendMainMenu, cancelAttachment } = require("../utils/ui")

function updateUserState(dbUserId, state, tempData = null) {
  db.run(`UPDATE users SET state = ?, tempData = ? WHERE dbUserId = ?`, [
    state,
    tempData ? JSON.stringify(tempData) : null,
    dbUserId,
  ])
}

module.exports = async (nc, data) => {
  const message = data.text.trim()
  const dbUserId = `${data.platform}_${data.userId}`

  db.get(
    `SELECT * FROM users WHERE dbUserId = ?`,
    [dbUserId],
    async (err, user) => {
      if (!user) {
        db.run(
          `INSERT INTO users (dbUserId, platform, chatId) VALUES (?, ?, ?)`,
          [dbUserId, data.platform, data.chatId],
        )
        user = {
          dbUserId,
          platform: data.platform,
          chatId: data.chatId,
          apiKey: null,
          state: "IDLE",
          tempData: null,
        }
      }

      const state = user.state
      const isRedmineCommand =
        message.startsWith("pm-") ||
        message.startsWith("меню:") ||
        message.startsWith("быстро:") ||
        message.startsWith("вручную:") ||
        message.startsWith("нап:")

      if (
        user.apiKey &&
        state === "IDLE" &&
        !isRedmineCommand &&
        message !== "/start"
      )
        return

      if (!user.apiKey || message.startsWith("pm-key")) {
        if (!message.startsWith("pm-key")) {
          return sendReply(
            nc,
            data.platform,
            data.chatId,
            "👋 **Привет! Я твой ассистент Redmine.**\nДля безопасной работы мне нужен твой API-ключ.\n\n👉 Отправь мне команду: `pm-key ТВОЙ_КЛЮЧ`",
          )
        }
        let keyToTest = message.split(" ")[1]
        if (!keyToTest)
          return sendReply(nc, data.platform, data.chatId, "⚠️ Ключ не указан.")

        try {
          await axios.get(`${config.REDMINE_URL}/users/current.json`, {
            headers: { "X-Redmine-API-Key": keyToTest },
          })
          db.run(
            `UPDATE users SET apiKey = ?, state = 'IDLE' WHERE dbUserId = ?`,
            [keyToTest, dbUserId],
          )
          return sendMainMenu(
            nc,
            data.platform,
            data.chatId,
            "✅ **Ключ успешно сохранен!** Добро пожаловать.\n_Что будем делать?_",
          )
        } catch (e) {
          return sendReply(
            nc,
            data.platform,
            data.chatId,
            "❌ **Ключ недействителен.** Проверьте его и отправьте снова (`pm-key КЛЮЧ`).",
          )
        }
      }

      const apiKey = user.apiKey
      let tempData = user.tempData ? JSON.parse(user.tempData) : {}

      if (message === "меню: главное") {
        updateUserState(dbUserId, "IDLE")
        return sendMainMenu(nc, data.platform, data.chatId)
      }

      if (message === "меню: задачи") {
        updateUserState(dbUserId, "IDLE")
        try {
          const response = await axios.get(
            `${config.REDMINE_URL}/issues.json`,
            {
              params: {
                assigned_to_id: "me",
                limit: 10,
                sort: "updated_on:desc",
              },
              headers: { "X-Redmine-API-Key": apiKey },
            },
          )
          if (!response.data.issues.length)
            return sendReply(
              nc,
              data.platform,
              data.chatId,
              "🎉 **Ура, активных задач нет!**",
              [cancelAttachment],
            )

          const attachments = []
          response.data.issues.forEach((i) => {
            attachments.push({
              color: "#3498db",
              text: `### **#${i.id} — ${i.subject}**\nЗаполнить трудозатраты:`,
              actions: [
                { text: "⏱ 1ч", payload: `быстро: 1 #${i.id}` },
                { text: "⏱ 2ч", payload: `быстро: 2 #${i.id}` },
                { text: "✍️ Вручную", payload: `вручную: #${i.id}` },
              ],
            })
            attachments.push({
              color: "#3498db",
              actions: [
                {
                  text: "Открыть задачу на сайте",
                  url: `${config.REDMINE_URL}/issues/${i.id}`,
                },
              ],
            })
            attachments.push({ color: "transparent", text: " " })
          })
          attachments.push(cancelAttachment)
          return sendReply(
            nc,
            data.platform,
            data.chatId,
            "🎯 **Твои активные задачи:**\n_Отсортированы по последней активности_",
            attachments,
          )
        } catch (e) {
          return sendReply(
            nc,
            data.platform,
            data.chatId,
            "❌ Ошибка получения данных из Redmine.",
          )
        }
      }

      if (message === "меню: напоминания") {
        db.get(
          `SELECT * FROM reminders WHERE dbUserId = ?`,
          [dbUserId],
          (err, row) => {
            const isOn = row && row.isEnabled
            const text = isOn
              ? `🔔 Напоминания **ВКЛЮЧЕНЫ**\n🕰 Время: **${row.remindTime}** (по будням, интервал 15 минут)`
              : `🔕 Напоминания сейчас **ВЫКЛЮЧЕНЫ**`
            const attachments = []
            if (isOn) {
              attachments.push({
                color: "#9b59b6",
                actions: [{ text: "✏️ Изменить время", payload: "нап: вкл" }],
              })
              attachments.push({
                color: "#7f8c8d",
                actions: [{ text: "❌ Выключить", payload: "нап: выкл" }],
              })
            } else {
              attachments.push({
                color: "#2ecc71",
                actions: [{ text: "✅ Включить", payload: "нап: вкл" }],
              })
            }
            attachments.push(cancelAttachment)
            return sendReply(nc, data.platform, data.chatId, text, attachments)
          },
        )
        return
      }

      if (message.startsWith("быстро: ")) {
        const [, hours, issue] = message.split(" ")
        const issueId = issue.replace("#", "")
        const parsedHours = parseFloat(hours)

        updateUserState(dbUserId, "WAIT_COMMENT", {
          issueId: issueId,
          hours: parsedHours,
        })

        return sendReply(
          nc,
          data.platform,
          data.chatId,
          `💬 Выбрано **${parsedHours}ч.** для задачи **#${issueId}**.\nНапиши краткий **комментарий** к работе:`,
          [cancelAttachment],
        )
      }

      if (message.startsWith("вручную: ")) {
        const issueId = message.split(" ")[1].replace("#", "")
        updateUserState(dbUserId, "WAIT_TIME", { issueId })
        return sendReply(
          nc,
          data.platform,
          data.chatId,
          `🕒 Сколько часов списать в задачу **#${issueId}**?\n_Отправь число, например: 2 или 1.5_`,
          [cancelAttachment],
        )
      }

      if (message === "нап: выкл") {
        db.run(`UPDATE reminders SET isEnabled = 0 WHERE dbUserId = ?`, [
          dbUserId,
        ])
        return sendMainMenu(
          nc,
          data.platform,
          data.chatId,
          "🔕 **Напоминания полностью выключены.**",
        )
      }

      if (message === "нап: вкл") {
        updateUserState(dbUserId, "WAIT_REMINDER_TIME")
        return sendReply(
          nc,
          data.platform,
          data.chatId,
          "⏰ Напиши время уведомления в формате **ЧЧ:ММ**\n_Например: 17:30 или 09:00_",
          [cancelAttachment],
        )
      }

      switch (state) {
        case "WAIT_TIME":
          const h = parseFloat(message.replace(",", "."))
          if (isNaN(h))
            return sendReply(
              nc,
              data.platform,
              data.chatId,
              "⚠️ Нужно отправить число (например, 2 или 1.5):",
              [cancelAttachment],
            )
          tempData.hours = h
          updateUserState(dbUserId, "WAIT_COMMENT", tempData)
          return sendReply(
            nc,
            data.platform,
            data.chatId,
            "💬 Напиши краткий **комментарий** к работе:",
            [cancelAttachment],
          )

        case "WAIT_COMMENT":
          try {
            await axios.post(
              `${config.REDMINE_URL}/time_entries.json`,
              {
                time_entry: {
                  issue_id: tempData.issueId,
                  hours: tempData.hours,
                  comments: message,
                },
              },
              { headers: { "X-Redmine-API-Key": apiKey } },
            )
            updateUserState(dbUserId, "IDLE", null)
            return sendMainMenu(
              nc,
              data.platform,
              data.chatId,
              `✅ **Супер!** Записано **${tempData.hours}ч.** в задачу **#${tempData.issueId}**.\n> _${message}_`,
            )
          } catch (e) {
            updateUserState(dbUserId, "IDLE", null)
            return sendMainMenu(
              nc,
              data.platform,
              data.chatId,
              "❌ Ошибка при отправке. Проверьте правильность номера задачи.",
            )
          }

        case "WAIT_REMINDER_TIME":
          if (!/^\d{2}:\d{2}$/.test(message))
            return sendReply(
              nc,
              data.platform,
              data.chatId,
              "⚠️ Неверный формат времени. Нужно строго **ЧЧ:ММ**:",
              [cancelAttachment],
            )
          db.run(
            `INSERT OR REPLACE INTO reminders (dbUserId, isEnabled, remindTime) VALUES (?, 1, ?)`,
            [dbUserId, message],
          )
          updateUserState(dbUserId, "IDLE", null)
          const confirmText = `🔔 **Готово!** Буду проверять трудозатраты в **${message}** по будням.\n\nℹ️ _Обрати внимание: проверка запускается раз в 15 минут. Если ты поставил 18:05, уведомление придет в ближайшем окне — в 18:15._`
          return sendMainMenu(nc, data.platform, data.chatId, confirmText)
      }
    },
  )
}

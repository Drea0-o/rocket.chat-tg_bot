const cron = require("node-cron")
const axios = require("axios")
const db = require("../database/db")
const config = require("../config")
const { sendReply } = require("../utils/ui")

module.exports = (nc) => {
  cron.schedule("*/15 * * * 1-5", async () => {
    const now = new Date()
    const nowMins = now.getHours() * 60 + now.getMinutes()
    const prevMins = nowMins - 15

    db.all(
      `SELECT r.dbUserId, u.platform, u.chatId, u.apiKey, r.remindTime FROM reminders r JOIN users u ON r.dbUserId = u.dbUserId WHERE r.isEnabled = 1`,
      [],
      (err, allUsers) => {
        if (err || !allUsers) return

        const usersToRemind = allUsers.filter((user) => {
          const [h, m] = user.remindTime.split(":").map(Number)
          const userMins = h * 60 + m
          return userMins > prevMins && userMins <= nowMins
        })

        usersToRemind.forEach(async (user) => {
          try {
            const today = new Date().toISOString().split("T")[0]
            const timeResp = await axios.get(
              `${config.REDMINE_URL}/time_entries.json`,
              {
                params: { user_id: "me", from: today, to: today },
                headers: { "X-Redmine-API-Key": user.apiKey },
              },
            )
            const totalHoursToday = (timeResp.data.time_entries || []).reduce(
              (sum, entry) => sum + (entry.hours || 0),
              0,
            )

            if (totalHoursToday < 6) {
              const issuesResp = await axios.get(
                `${config.REDMINE_URL}/issues.json`,
                {
                  params: {
                    assigned_to_id: "me",
                    sort: "updated_on:desc",
                    limit: 3,
                  },
                  headers: { "X-Redmine-API-Key": user.apiKey },
                },
              )
              const attachments = []

              ;(issuesResp.data.issues || []).forEach((i) => {
                attachments.push({
                  color: "#e67e22",
                  text: `### **#${i.id} — ${i.subject}**\nЗаполнить трудозатраты:`,
                  actions: [
                    { text: "⏱ 1ч", payload: `быстро: 1 #${i.id}` },
                    { text: "⏱ 2ч", payload: `быстро: 2 #${i.id}` },
                    { text: "✍️ Вручную", payload: `вручную: #${i.id}` },
                  ],
                })
                attachments.push({
                  color: "#e67e22",
                  actions: [
                    {
                      text: "Открыть задачу на сайте",
                      url: `${config.REDMINE_URL}/issues/${i.id}`,
                    },
                  ],
                })
                attachments.push({ color: "transparent", text: " " })
              })

              const msgText = `🔔 **Пора заполнить время!**\n\nУ тебя за сегодня записано всего **${totalHoursToday}ч.** трудозатрат.\nНужно минимум **6ч**. Вот над чем ты работал недавно:`
              sendReply(nc, user.platform, user.chatId, msgText, attachments)
            }
          } catch (error) {
            console.error(`Ошибка для юзера ${user.dbUserId}:`, error.message)
          }
        })
      },
    )
  })
}

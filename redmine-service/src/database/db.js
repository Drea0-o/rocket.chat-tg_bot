const sqlite3 = require("sqlite3").verbose()

const db = new sqlite3.Database("./redmine.sqlite", (err) => {
  if (err) throw err
  console.log("✅ SQLite Воркера подключена")

  db.run(`CREATE TABLE IF NOT EXISTS users (
        dbUserId TEXT PRIMARY KEY,
        platform TEXT,
        chatId TEXT,
        apiKey TEXT,
        state TEXT DEFAULT 'IDLE',
        tempData TEXT
    )`)

  db.run(`CREATE TABLE IF NOT EXISTS reminders (
        dbUserId TEXT PRIMARY KEY,
        isEnabled BOOLEAN DEFAULT 0,
        remindTime TEXT
    )`)
})

module.exports = db

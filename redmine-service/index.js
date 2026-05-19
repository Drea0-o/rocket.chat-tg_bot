const { connect, StringCodec } = require("nats")
const config = require("./src/config")
const startCron = require("./src/controllers/cron")
const handleDialog = require("./src/controllers/dialog")

const sc = StringCodec()

async function startWorker() {
  const nc = await connect({ servers: config.NATS_URL })
  console.log("✅ Redmine Worker подключен к NATS")

  // Запускаем планировщик
  startCron(nc)

  // Слушаем сообщения из шины NATS
  nc.subscribe("bot.incoming", {
    callback: (err, msg) => {
      if (err) return console.error(err)
      const data = JSON.parse(sc.decode(msg.data))
      handleDialog(nc, data).catch(console.error)
    },
  })
}

startWorker().catch(console.error)

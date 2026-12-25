import { createApp } from './app'
import { config } from './config'

createApp().httpServer.listen(config.port, () => {
  console.log(`Server radi na http://localhost:${config.port}/api`)
})

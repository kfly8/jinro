import { defineHandler, defineMiddleware } from '../zero/server'
import { renderer } from '../renderer'
import { pageBody } from '../pages'

const localOnly = defineMiddleware(async (c, next) => {
  if (!['localhost', '127.0.0.1'].includes(new URL(c.req.url).hostname)) return c.notFound()
  await next()
})

export default defineHandler(localOnly, renderer, (c) => c.render(pageBody('preview')))

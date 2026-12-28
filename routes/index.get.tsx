import { defineHandler } from '../zero/server'
import { renderer } from '../renderer'
import { pageBody } from '../pages'

export default defineHandler(renderer, (c) => c.render(pageBody('home')))

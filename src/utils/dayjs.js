// Configured dayjs instance shared across the app.
//
// The project migrated from moment.js to dayjs; plugins are registered here so
// no call site needs to remember them. Use dayjs.utc(), dayjs.unix() and
// dayjs.duration() exactly as before.
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc.js'
import relativeTime from 'dayjs/plugin/relativeTime.js'
import duration from 'dayjs/plugin/duration.js'

dayjs.extend(utc)
dayjs.extend(relativeTime)
dayjs.extend(duration)

export default dayjs
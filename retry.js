const async = require('async')

const defaults = {
  attempts: 8,
  minDelay: 1000,
  maxDelay: 60000,
  onRetry: function () {}
}

/**
 * Run an asynchronous task, retrying it after an exponentially growing delay
 * when it fails.
 * @param task A function that receives a node-style callback.
 * @param options attempts (the total number of tries), minDelay and maxDelay
 * (in milliseconds) and onRetry(err, attempt, delay), called before each wait.
 * @param callback Called with the task's results, or with its last error once
 * every attempt has failed.
 */
module.exports = function retry (task, options, callback) {
  const settings = Object.assign({}, defaults, options)

  function attempt (number) {
    task(function (err) {
      if (!err) {
        return callback.apply(null, arguments)
      }
      if (number >= settings.attempts) {
        return callback(err)
      }
      const delay = Math.min(settings.minDelay * Math.pow(2, number - 1), settings.maxDelay)
      settings.onRetry(err, number, delay)
      setTimeout(attempt, delay, number + 1)
    })
  }

  attempt(1)
}

module.exports.defaults = defaults

/**
 * Create a queue that runs one task at a time, retrying each one like retry().
 * While a task waits for its next attempt, the tasks behind it wait too, so a
 * failure such as a 429 slows the whole crawl down instead of just one request.
 * @returns push(task, options, callback), with the same arguments as retry().
 */
module.exports.queue = function () {
  const queue = async.queue(function (job, done) {
    module.exports(job.task, job.options, function () {
      done()
      job.callback.apply(null, arguments)
    })
  }, 1)

  return function push (task, options, callback) {
    queue.push({ task, options, callback })
  }
}

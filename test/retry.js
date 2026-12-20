const chai = require('chai')
const assert = chai.assert // Using Assert style
const mocha = require('mocha')
const describe = mocha.describe
const it = mocha.it
const retry = require('../retry')

// A task that fails `failures` times before succeeding with `results`.
function flakyTask (failures, results) {
  const task = function (callback) {
    task.calls++
    if (task.calls <= failures) {
      return setImmediate(callback, new Error('HTTP status code was 429'))
    }
    setImmediate(function () {
      callback.apply(null, [null].concat(results))
    })
  }
  task.calls = 0
  return task
}

const fast = { minDelay: 1, maxDelay: 4 }

describe('retry should', function () {
  it('call the task once when it succeeds', function (done) {
    const task = flakyTask(0, ['info', 'next', 'data'])
    retry(task, fast, function (err, info, next, data) {
      assert.isNull(err)
      assert.deepEqual([info, next, data], ['info', 'next', 'data'])
      assert.strictEqual(task.calls, 1)
      done()
    })
  })

  it('retry until the task succeeds', function (done) {
    const task = flakyTask(3, ['data'])
    retry(task, fast, function (err, data) {
      assert.isNull(err)
      assert.strictEqual(data, 'data')
      assert.strictEqual(task.calls, 4)
      done()
    })
  })

  it('give up with the last error after the given attempts', function (done) {
    const task = flakyTask(Infinity)
    retry(task, Object.assign({ attempts: 3 }, fast), function (err) {
      assert.strictEqual(err.message, 'HTTP status code was 429')
      assert.strictEqual(task.calls, 3)
      done()
    })
  })

  it('double the delay between attempts up to maxDelay', function (done) {
    const delays = []
    const options = {
      attempts: 6,
      minDelay: 1,
      maxDelay: 8,
      onRetry: function (err, attempt, delay) {
        assert.instanceOf(err, Error)
        delays.push([attempt, delay])
      }
    }
    retry(flakyTask(Infinity), options, function () {
      assert.deepEqual(delays, [[1, 1], [2, 2], [3, 4], [4, 8], [5, 8]])
      done()
    })
  })

  it('wait between 1s and 60s for up to 8 attempts by default', function () {
    assert.include(retry.defaults, { attempts: 8, minDelay: 1000, maxDelay: 60000 })
  })
})

describe('retry.queue should', function () {
  // A task that records when it starts and ends, and fails `failures` times.
  function recordedTask (name, failures, events) {
    let calls = 0
    return function (callback) {
      calls++
      events.push('start ' + name + ' #' + calls)
      setTimeout(function () {
        events.push('end ' + name + ' #' + calls)
        callback(calls <= failures ? new Error('429') : null, name)
      }, 2)
    }
  }

  it('run one task at a time, in order', function (done) {
    const push = retry.queue()
    const events = []
    const results = []
    const finish = function (err, result) {
      assert.isNull(err)
      results.push(result)
      if (results.length === 3) {
        assert.deepEqual(results, ['a', 'b', 'c'])
        assert.deepEqual(events, [
          'start a #1', 'end a #1',
          'start b #1', 'end b #1',
          'start c #1', 'end c #1'
        ])
        done()
      }
    }
    ;['a', 'b', 'c'].forEach(function (name) {
      push(recordedTask(name, 0, events), fast, finish)
    })
  })

  it('hold back the next tasks while a failed one waits to be retried', function (done) {
    const push = retry.queue()
    const events = []
    push(recordedTask('a', 2, events), fast, function (err, result) {
      assert.isNull(err)
      assert.strictEqual(result, 'a')
    })
    push(recordedTask('b', 0, events), fast, function (err, result) {
      assert.isNull(err)
      assert.strictEqual(result, 'b')
      assert.deepEqual(events, [
        'start a #1', 'end a #1',
        'start a #2', 'end a #2',
        'start a #3', 'end a #3',
        'start b #1', 'end b #1'
      ])
      done()
    })
  })

  it('move on to the next task when one gives up', function (done) {
    const push = retry.queue()
    const events = []
    push(recordedTask('a', Infinity, events), Object.assign({ attempts: 2 }, fast), function (err) {
      assert.strictEqual(err.message, '429')
    })
    push(recordedTask('b', 0, events), fast, function (err) {
      assert.isNull(err)
      assert.deepEqual(events, ['start a #1', 'end a #1', 'start a #2', 'end a #2', 'start b #1', 'end b #1'])
      done()
    })
  })
})

const Bot = require('nodemw')
const async = require('async')
const MongoClient = require('mongodb').MongoClient

const config = require('./config')
const retry = require('./retry')
const pkg = require('./package.json')
const { loadComuniPages, loadComuneInfo } = require('./parser')

// Create a client with configuration
const mediaWikiClient = new Bot({
  protocol: 'https',
  server: 'it.wikipedia.org', // host name of MediaWiki-powered site
  path: '/w', // path to api.php script
  // Wikimedia throttles generic library user agents, see
  // https://meta.wikimedia.org/wiki/User-Agent_policy
  userAgent: pkg.name + '/' + pkg.version + ' (https://github.com/' + pkg.repository + ')',
  debug: false // is more verbose when set to true
})

// Wikimedia asks API clients to make requests in series rather than in
// parallel, so every call goes through one queue.
const requestQueue = retry.queue()

/**
 * Call the MediaWiki API, retrying with a growing delay when the call fails
 * (e.g. when Wikipedia answers 429 Too Many Requests). Calls run one at a
 * time, and no other call starts while a failed one waits to be retried.
 * @param description What is being loaded, for the logs.
 * @param task A function that makes the call with the given callback.
 * @param callback Called with the call's results, or with its last error.
 */
function callWithRetry (description, task, callback) {
  requestQueue(task, {
    onRetry: function (err, attempt, delay) {
      console.log('Loading ' + description + ' failed (' + err.message + '), retrying in ' +
        (delay / 1000) + 's (attempt ' + (attempt + 1) + ' of ' + retry.defaults.attempts + ')')
    }
  }, callback)
}

// Connection URL
const mongodb = config.mongodb

let url = 'mongodb://'

if (mongodb.auth) {
  url += mongodb.username + ':' + mongodb.password + '@'
}

url += mongodb.server + ':' + mongodb.port

MongoClient.connect(url, function (err, client) {
  if (err) {
    console.log('Error connecting to server')
    process.exit(1)
  } else {
    console.log('Connected correctly to server')
  }

  const db = client.db(mongodb.database)
  const collection = db.collection(mongodb.collection)
  collection.createIndex({ nome: 1 }, function (err) {
    if (err) {
      console.error('Error creating the index.')
    }
  })

  async.waterfall([
    function (callback) {
      callWithRetry('the comuni lists', function (done) {
        mediaWikiClient.getPagesByPrefix('Comuni_d\'Italia_(', done)
      }, callback)
    },
    function (data, callback) {
      // Iterate over lists
      async.each(data, function (comuniList, seriesCallback) {
        const title = comuniList.title
        const params = {
          action: 'parse',
          page: title,
          format: 'json',
          prop: 'text'
        }

        // Find all comuni
        callWithRetry("'" + title + "'", function (done) {
          mediaWikiClient.api.call(params, done)
        }, function (err, info, next, data) {
          // error handling
          if (err) {
            return seriesCallback(err)
          }

          const comuniPages = loadComuniPages(data.parse.text['*'])

          async.each(comuniPages, function (comunePage, seriesCallback2) {
            console.log("Loading '" + comunePage + "'")
            callApiForComune(comunePage, seriesCallback2, collection)
          }, seriesCallback)
        })
      }, callback)
    },
    function (callback) {
      console.log('Closing server connection')
      client.close()
      callback()
    }
  ],
  function (err, result) {
    if (err) {
      console.error('ERR')
      console.error(err)
      process.exit(1)
    } else {
      console.log('Operation completed')
      process.exit(0)
    }
  }
  )
})

/**
 * Call api for comune.
 * @param comunePage The comune page.
 * @param seriesCallback The series callback.
 * @param collection The collection that contains the data.
 */
function callApiForComune (comunePage, seriesCallback, collection) {
  const params = {
    action: 'parse',
    page: comunePage,
    format: 'json',
    prop: 'text',
    redirects: ''
  }
  callWithRetry("'" + comunePage + "'", function (done) {
    mediaWikiClient.api.call(params, done)
  }, function (err, info, next, data) {
    // error handling
    if (err) {
      return seriesCallback(err)
    }

    // Load all the info about the comuni
    const comune = loadComuneInfo(data)

    const criteria = {
      nome: comune.nome,
      provincia: comune.provincia
    }

    // Replace the element if exists, otherwise insert a new one
    collection.update(criteria, comune, { upsert: true }, function (err, result) {
      if (err) {
        console.log('Error: ', err)
      } else {
        // console.log("Element inserted");
      }
      seriesCallback(null)
    })
  })
}

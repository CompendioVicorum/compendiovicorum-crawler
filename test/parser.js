const fs = require('fs')
const path = require('path')
const chai = require('chai')
const assert = chai.assert // Using Assert style
const mocha = require('mocha')
const describe = mocha.describe
const it = mocha.it
const before = mocha.before
const after = mocha.after
const parser = require('../parser')

const fixturesDir = path.join(__dirname, 'fixtures')

function readJson (file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function parseResponse (title, html) {
  return { parse: { title, text: { '*': html } } }
}

function infobox (rows) {
  return '<table class="sinottico"><tbody>' + rows + '</tbody></table>'
}

// The expected outputs in test/fixtures were produced by the crawler running
// on cheerio 0.22 with `normalizeWhitespace: true`, so these tests check that
// the parsed data is unchanged.
describe('Parser', function () {
  let consoleLog

  before(function () {
    consoleLog = console.log
    console.log = function () {}
  })

  after(function () {
    console.log = consoleLog
  })

  describe('loadHtml should', function () {
    it('collapse newlines, tabs and repeated spaces to a single space', function () {
      const $ = parser.loadHtml('<p>Città\n \t metropolitana   di Roma</p>')
      assert.strictEqual($('p').text(), 'Città metropolitana di Roma')
    })

    it('turn non-breaking spaces into plain spaces', function () {
      const $ = parser.loadHtml('<p>2&#160;832&nbsp;GG</p>')
      assert.strictEqual($('p').text(), '2 832 GG')
    })

    it('not add a space where a <br> splits the text', function () {
      const $ = parser.loadHtml('<p>Coordinate<br>del capoluogo</p>')
      assert.strictEqual($('p').text(), 'Coordinatedel capoluogo')
    })

    it('leave attributes untouched', function () {
      const $ = parser.loadHtml('<a title="Bard  (Italia)">Bard</a>')
      assert.strictEqual($('a').attr('title'), 'Bard  (Italia)')
    })
  })

  describe('loadComuneInfo should', function () {
    it('match headers that contain line breaks and repeated spaces', function () {
      const comune = parser.loadComuneInfo(parseResponse('Test', infobox(
        '<tr><th>Città\n  metropolitana</th><td>\n  Roma\n</td></tr>' +
        '<tr><th>Altitudine</th><td>20&#160;m&#160;s.l.m.</td></tr>'
      )))
      assert.strictEqual(comune.cittaMetropolitana, 'Roma')
      assert.strictEqual(comune.altitudine, '20 m s.l.m.')
    })

    const comuniDir = path.join(fixturesDir, 'comuni')
    fs.readdirSync(comuniDir)
      .filter((file) => file.endsWith('.json') && !file.endsWith('.expected.json'))
      .forEach(function (file) {
        const name = path.basename(file, '.json')
        it('parse the ' + name + ' infobox as before', function () {
          const data = readJson(path.join(comuniDir, file))
          const expected = readJson(path.join(comuniDir, name + '.expected.json'))
          assert.deepStrictEqual(parser.loadComuneInfo(data), expected)
        })
      })
  })

  describe('loadComuniPages should', function () {
    it('find the comuni of a list page as before', function () {
      const data = readJson(path.join(fixturesDir, 'lists', 'Z.json'))
      const expected = readJson(path.join(fixturesDir, 'lists', 'Z.expected.json'))
      assert.deepStrictEqual(parser.loadComuniPages(data.parse.text['*']), expected)
    })

    it('skip rows without a linked comune', function () {
      const html = '<table class="wikitable"><tr><th>Comune</th></tr>' +
        '<tr><td><a title="Zagarolo">Zagarolo</a></td></tr></table>'
      assert.deepStrictEqual(parser.loadComuniPages(html), ['Zagarolo'])
    })
  })
})

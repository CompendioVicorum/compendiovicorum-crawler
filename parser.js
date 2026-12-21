const cheerio = require('cheerio')
const v = require('voca')

const utils = require('./utils')

/**
 * Load an HTML string, collapsing every run of whitespace in text nodes to a
 * single space. Cheerio 1.0 dropped the `normalizeWhitespace` option that the
 * crawler used to rely on, so this reproduces it explicitly.
 * @param html The HTML to load.
 * @returns The cheerio instance.
 */
function loadHtml (html) {
  const $ = cheerio.load(html)
  normalizeWhitespace($.root()[0])
  return $
}

/**
 * Collapse whitespace (including non-breaking spaces) in all the text nodes.
 * @param node The node to start from.
 */
function normalizeWhitespace (node) {
  if (node.type === 'text') {
    node.data = node.data.replace(/\s+/g, ' ')
  }
  (node.children || []).forEach(normalizeWhitespace)
}

/**
 * Find the comuni pages linked from a "Comuni d'Italia" list page.
 * @param html The HTML of the list page.
 * @returns The titles of the comuni pages, in table order.
 */
function loadComuniPages (html) {
  const $ = loadHtml(html)
  const comuniPages = []

  $('table.wikitable tr').each(function (index, element) {
    const comunePage = $(element).find('td a').attr('title')
    if (comunePage) {
      comuniPages.push(comunePage)
    }
  })

  return comuniPages
}

/**
 * Load the comuni info.
 * @param data The data returned from the MediaWiki API.
 * @returns A list of all the comuni.
 */
function loadComuneInfo (data) {
  let comune = {
    nome: data.parse.title
  }

  const html = data.parse.text['*']

  console.log("Parsing info of '" + comune.nome + "'")

  const $ = loadHtml(html)
  $('table.sinottico > tbody > tr').each(function (index, element) {
    const th = $(element).find('th')
    const td = $(element).find('td')
    const thText = th.text()
    const tdText = td.text().trim()

    if (th.hasClass('sinottico_testata')) {
      comune.tipo = th.find('a').text()
      comune.nome = th
        .clone()
        .children()
        .remove()
        .end()
        .text()
        .replace(/(\r\n|\n|\r)/gm, '')
    } else if (td.find('a[title] img').length > 0 && v.includes(td.find('a[title] img'), 'Stemma')) {
      const img = td.find('a[title] img')
      const stemma = img.first().attr('src')
      comune.stemma = utils.buildImgUrl(stemma)

      if (img.length > 1) {
        const bandiera = img.eq(1).attr('src')
        comune.bandiera = utils.buildImgUrl(bandiera)
      }
    } else if (thText === 'Stato') {
      comune.stato = tdText
    } else if (thText === 'Regione') {
      comune.regione = tdText
    } else if (thText === 'Provincia') {
      comune.provincia = tdText
    } else if (thText === 'Città metropolitana') {
      comune.cittaMetropolitana = tdText
    } else if (thText === 'Capoluogo') {
      comune.capoluogo = tdText
    } else if (thText === 'Sindaco') {
      comune.sindaco = utils.buildSindaco(tdText)
    } else if (thText === 'Data di istituzione') {
      comune.dataIstituzione = tdText
    } else if (thText === 'Coordinate' || thText === 'Coordinatedel capoluogo') {
      comune.latitudine = td.find('.latitude').first().text()
      comune.longitudine = td.find('.longitude').first().text()
      // comune.coordinate = td;
    } else if (thText === 'Altitudine') {
      comune.altitudine = tdText
    } else if (thText === 'Superficie') {
      comune.superficie = tdText
    } else if (thText === 'Abitanti') {
      comune.abitanti = utils.removeParenthesis(tdText)
      comune.censimento = utils.getParenthesisContent(tdText)
    } else if (thText === 'Densità') {
      comune.densita = tdText
    } else if (thText === 'Frazioni') {
      comune.frazioni = []
      const frazioni = tdText.split(',')
      comune.frazioni = frazioni
    } else if (thText === 'Comuni confinanti') {
      comune.comuniConfinanti = []
      const comuniConfinanti = tdText.split(',')
      comune.comuniConfinanti = comuniConfinanti
    } else if (thText === 'Cod. postale') {
      comune.codicePostale = utils.buildCodiciPostali(tdText)
    } else if (thText === 'Prefisso') {
      comune.prefisso = tdText
    } else if (thText === 'Fuso orario') {
      comune.fusoOrario = tdText
    } else if (thText === 'ISO 3166-2') {
      comune.ISO31662 = tdText
    } else if (thText === 'Codice ISTAT') {
      comune.codiceIstat = tdText
    } else if (thText === 'Cod. catastale') {
      comune.codCatastale = tdText
    } else if (thText === 'Targa') {
      comune.targa = tdText
    } else if (thText === 'Cl. sismica') {
      comune.classificazioneSismica = tdText
    } else if (thText === 'Cl. climatica') {
      comune.classificazioneClimatica = tdText
    } else if (thText === 'Nome abitanti') {
      comune.nomeAbitanti = tdText
    } else if (thText === 'Patrono') {
      comune.patrono = tdText
    } else if (thText === 'Giorno festivo') {
      comune.giornoFestivo = tdText
    } else if (thText === 'Sito istituzionale') {
      comune.sitoIstituzionale = th.find('a').attr('href')
    } else if (thText === 'Soprannome') {
      comune.soprannomi = tdText.split(',')
    }
  })

  comune = cleanCharacters(comune)

  return comune
}

/**
 * Clean all the characters.
 * @returns The comune instance without special characters.
 */
function cleanCharacters (comune) {
  Object.keys(comune).forEach(function (key) {
    const text = comune[key]

    if (Array.isArray(text) || typeof text === 'object') {
      Object.keys(text).forEach(function (secondKey) {
        if (!v.isNumeric(comune[key][secondKey])) {
          comune[key][secondKey] = comune[key][secondKey].trim()
          comune[key][secondKey] = utils.removeBrackets(comune[key][secondKey])
        }
      })
    } else {
      comune[key] = utils.removeBrackets(text)
    }
  })

  return comune
}

module.exports = {
  loadHtml,
  loadComuniPages,
  loadComuneInfo,
  cleanCharacters
}

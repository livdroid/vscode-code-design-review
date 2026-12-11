const { request } = require('./transport')
const { providerSummary } = require('./provider')
const { schema, promptFor, parseReport } = require('./analysis')

const { testSchema, testsPrompt, parseTestAdditions } = require('./test-additions')
const { correctionSchema, correctionPrompt, parseCorrection } = require('./correction')

async function analyze(provider, language, source, lineCount, signal, coverage) {
  const report = parseReport(await request(provider, schema, promptFor(language, source, provider.id), signal), lineCount, coverage)
  report.engine = providerSummary(provider)
  return report
}

async function correct(provider, language, source, principle, passage, signal) {
  const prompt = correctionPrompt(language, source, principle, passage)
  return parseCorrection(await request(provider, correctionSchema, prompt, signal))
}

async function generateTests(provider, input, signal) {
  const result = await request(provider, testSchema, testsPrompt(input), signal)
  return parseTestAdditions(result, input.testContent)
}

module.exports = { request, analyze, correct, generateTests }

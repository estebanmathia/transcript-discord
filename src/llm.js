// Modèle de langage local (LM Studio, API compatible OpenAI) : une question, une réponse JSON conforme au schéma.
// Utilisé pour les illustrations (illustration/scene.js) et les résumés de séance (session/recap.js).
const { llmUrl, llmModel } = require('./config');
const { post } = require('./illustration/http');

async function chatJson({
  system, user, schema, name = 'reponse', maxTokens = 400, temperature = 0.3, timeout = 120000,
}) {
  const body = await post(`${llmUrl}/chat/completions`, {
    model: llmModel,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature,
    max_tokens: maxTokens,
    // Sans cela, Gemma 4 « réfléchit » des centaines de jetons avant de répondre.
    reasoning_effort: 'none',
    response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } },
  }, timeout);
  return JSON.parse(body.choices[0].message.content);
}

module.exports = { chatJson };

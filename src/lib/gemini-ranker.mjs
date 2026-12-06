import { GoogleGenAI } from '@google/genai'

export function createGeminiRanker(apiKey, model) {
  const ai = new GoogleGenAI({ apiKey, httpOptions: { retryOptions: { attempts: 1 } } })
  return async ({ contents, responseJsonSchema }, abortSignal) => {
    const result = await ai.models.generateContent({
      model, contents,
      config: { abortSignal, responseJsonSchema, responseMimeType: 'application/json', maxOutputTokens: 1024 },
    })
    return result.text
  }
}

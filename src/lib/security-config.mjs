/** Reject documented/default session secrets and obvious placeholder values. */
export function isInsecureSessionSecret(value) {
  const secret = typeof value === 'string' ? value.trim() : ''
  return !secret || secret === 'atlas-development-secret-change-me' || secret === 'replace-with-a-long-random-secret' || /^replace[-_ ]/i.test(secret) || secret.length < 32
}

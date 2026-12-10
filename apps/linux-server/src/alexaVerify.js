'use strict';

// Checks that a request to /api/alexa really comes from Amazon (5.5.0), as
// Amazon asks of a skill that is its own web service:
//
//   - SignatureCertChainUrl: https, host s3.amazonaws.com, a path starting
//     /echo.api/ (after its dots are worked out), port 443 if any.
//   - The certificates there (PEM, leaf first): each within its dates, the
//     leaf naming echo-api.amazon.com among its subject alternative names,
//     each issued and signed by the next, up to one that is (or is signed by)
//     a root CA this machine trusts (Node's own list, as for any https).
//   - Signature-256: the request's body, exactly as it came, signed with
//     the leaf's key (RSA, SHA-256).
//   - The request's timestamp at most 150 s from now (no replays).
//
// The certificates are fetched once per address and kept while valid.

const crypto = require('crypto');
const https = require('https');
const tls = require('tls');

const CERT_HOST = 's3.amazonaws.com';
const CERT_PATH = '/echo.api/';
const SAN = 'echo-api.amazon.com';
const MAX_SKEW_MS = 150 * 1000;
const MAX_CERT_BYTES = 64 * 1024;
const MAX_CACHED = 10;

class VerifyError extends Error {}

/** Whether a SignatureCertChainUrl is one of Amazon's. */
function certUrlOk(raw) {
  let u;
  try {
    u = new URL(String(raw || ''));
  } catch {
    return false;
  }
  return u.protocol === 'https:' && u.hostname.toLowerCase() === CERT_HOST && u.pathname.startsWith(CERT_PATH) && (u.port === '' || u.port === '443');
}

/** The PEM blocks of a certificate chain, in order. */
function splitPem(text) {
  return String(text || '').match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) || [];
}

/** Fetches a chain over https (at most MAX_CERT_BYTES, 5 s). */
function fetchCert(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 5000 }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new VerifyError(`Amazon's certificate could not be fetched (${res.statusCode}).`));
        return;
      }
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > MAX_CERT_BYTES) {
          req.destroy();
          reject(new VerifyError('Amazon\'s certificate is too large.'));
          return;
        }
        chunks.push(c);
      });
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new VerifyError('Amazon\'s certificate took too long.')));
    req.on('error', reject);
  });
}

const withinDates = (c, t) => new Date(c.validFrom).getTime() <= t && t <= new Date(c.validTo).getTime();
const signedBy = (c, issuer) => {
  try {
    return c.checkIssued(issuer) && c.verify(issuer.publicKey);
  } catch {
    return false;
  }
};

/**
 * The leaf certificate of a chain that passes (see the top); throws a
 * VerifyError otherwise. `roots`: X509Certificates trusted.
 */
function checkChain(pems, roots, t) {
  if (!pems.length) throw new VerifyError('Amazon\'s certificate chain is empty.');
  let certs;
  try {
    certs = pems.map((p) => new crypto.X509Certificate(p));
  } catch {
    throw new VerifyError('Amazon\'s certificate could not be read.');
  }
  const leaf = certs[0];
  const names = String(leaf.subjectAltName || '').split(/,\s*/);
  if (!names.includes(`DNS:${SAN}`)) throw new VerifyError(`The certificate is not for ${SAN}.`);
  // Up the chain until a certificate is a trusted root, or is signed by one:
  // Amazon's chain goes on past its own root (Amazon Root CA 1, cross-signed
  // by Starfield) to roots no longer in every list, as browsers find too.
  const anchored = (c) => roots.some((r) => r.fingerprint256 === c.fingerprint256) || roots.some((r) => withinDates(r, t) && signedBy(c, r));
  for (let i = 0; i < certs.length; i += 1) {
    if (!withinDates(certs[i], t)) throw new VerifyError('A certificate of Amazon\'s chain is out of date.');
    if (anchored(certs[i])) return leaf;
    if (i === certs.length - 1) break;
    if (!signedBy(certs[i], certs[i + 1])) throw new VerifyError('Amazon\'s certificate chain does not hold together.');
  }
  throw new VerifyError('Amazon\'s certificate chain does not lead to a trusted root.');
}

/**
 * opts: { fetch (url -> PEM text), roots (PEM texts; left out: Node's own),
 * now }. verify(headers, rawBody, body) resolves when the request is
 * Amazon's, else rejects with a VerifyError.
 */
function createVerifier({ fetch = fetchCert, roots = null, now = Date.now } = {}) {
  let trusted = null;
  const rootsNow = () => {
    if (!trusted) trusted = (roots || tls.rootCertificates).map((p) => new crypto.X509Certificate(p));
    return trusted;
  };
  const cache = new Map(); // url -> { leaf, until }

  async function leafOf(url) {
    const t = now();
    const had = cache.get(url);
    if (had && had.until > t) return had.leaf;
    const leaf = checkChain(splitPem(await fetch(url)), rootsNow(), t);
    if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value);
    cache.set(url, { leaf, until: new Date(leaf.validTo).getTime() });
    return leaf;
  }

  return async function verify(headers, rawBody, body) {
    const url = headers['signaturecertchainurl'];
    if (!certUrlOk(url)) throw new VerifyError('The request does not name one of Amazon\'s certificates.');
    const sig = String(headers['signature-256'] || '');
    if (!sig) throw new VerifyError('The request is not signed.');
    const stamp = new Date(String((body && body.request && body.request.timestamp) || '')).getTime();
    if (!Number.isFinite(stamp) || Math.abs(now() - stamp) > MAX_SKEW_MS) throw new VerifyError('The request is too old.');
    const leaf = await leafOf(String(url));
    let ok = false;
    try {
      ok = crypto.verify('sha256', rawBody, leaf.publicKey, Buffer.from(sig, 'base64'));
    } catch {
      ok = false;
    }
    if (!ok) throw new VerifyError('The request\'s signature does not match.');
  };
}

module.exports = {
  createVerifier, certUrlOk, splitPem, checkChain, VerifyError,
};

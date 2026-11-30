import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isAllowedOrigin } from './originPolicy.ts';

const allowed = ['http://localhost:5173', 'https://play.example.com'];

describe('origin policy', () => {
  it('allows a request with no origin, which is a non-browser client', () => {
    assert.equal(isAllowedOrigin(undefined, allowed, 'production'), true);
  });

  it('allows a configured origin in every environment', () => {
    assert.equal(isAllowedOrigin('https://play.example.com', allowed, 'production'), true);
    assert.equal(isAllowedOrigin('http://localhost:5173', allowed, 'production'), true);
  });

  it('refuses an unlisted origin outside local', () => {
    assert.equal(isAllowedOrigin('https://evil.example', allowed, 'production'), false);
    assert.equal(isAllowedOrigin('https://evil.example', allowed, 'staging'), false);
  });

  it('allows any loopback port locally, and only locally', () => {
    assert.equal(isAllowedOrigin('http://localhost:6000', allowed, 'local'), true);
    assert.equal(isAllowedOrigin('http://127.0.0.1:6001', allowed, 'local'), true);
    assert.equal(isAllowedOrigin('http://localhost:6000', allowed, 'production'), false);
  });

  it('refuses a malformed origin instead of throwing', () => {
    assert.equal(isAllowedOrigin('not a url', allowed, 'local'), false);
  });
});

describe('origin policy wildcards', () => {
  // Patch serves a release from `<project-id>-production.patchusercontent.com`,
  // and the id is Patch's, so the project cannot be named before it exists.
  const patch = ['https://*-production.patchusercontent.com'];

  it('allows the one label a release host occupies', () => {
    assert.equal(
      isAllowedOrigin('https://abc123-production.patchusercontent.com', patch, 'production'),
      true,
    );
  });

  it('refuses two labels through the wildcard', () => {
    assert.equal(
      isAllowedOrigin('https://a.b-production.patchusercontent.com', patch, 'production'),
      false,
    );
  });

  it('refuses another scheme, another port and a longer suffix', () => {
    assert.equal(
      isAllowedOrigin('http://abc123-production.patchusercontent.com', patch, 'production'),
      false,
    );
    assert.equal(
      isAllowedOrigin('https://abc123-production.patchusercontent.com:8443', patch, 'production'),
      false,
    );
    assert.equal(
      isAllowedOrigin('https://abc-production.patchusercontent.com.evil.test', patch, 'production'),
      false,
    );
  });

  it('matches a prefix wildcard on the scheme it names', () => {
    const prefixed = ['https://api-*.example.com'];
    assert.equal(isAllowedOrigin('https://api-eu.example.com', prefixed, 'production'), true);
    assert.equal(isAllowedOrigin('https://api.example.com', prefixed, 'production'), false);
  });
});

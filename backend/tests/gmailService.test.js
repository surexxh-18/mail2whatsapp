const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const gmailService = require('../services/gmailService');

const ENV_KEYS = ['MOCK_GMAIL', 'GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REDIRECT_URI'];

describe('gmailService (googleapis OAuth 2.0 + MOCK_GMAIL)', () => {
  let savedEnv = {};

  beforeEach(() => {
    savedEnv = {};
    for (const k of ENV_KEYS) {
      savedEnv[k] = process.env[k];
    }
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  });

  it('MOCK_GMAIL=true returns sample emails without touching Google API', async () => {
    process.env.MOCK_GMAIL = 'true';
    const emails = await gmailService.fetchNewEmails({ id: 1 });
    assert.equal(emails.length, 4);
    assert.ok(emails[0].messageId);
    assert.ok(emails[0].sender);
    assert.ok(emails[0].subject);
    assert.ok(emails[0].body);
    assert.ok(emails[0].receivedAt);
  });

  it('getAuthUrl requests gmail.readonly scope only and offline consent with signed state', async () => {
    process.env.MOCK_GMAIL = 'false';
    process.env.GMAIL_CLIENT_ID = 'client-123';
    process.env.GMAIL_CLIENT_SECRET = 'secret-456';

    let capturedOpts = null;
    const fakeOAuth = {
      generateAuthUrl: (opts) => {
        capturedOpts = opts;
        return `https://accounts.google.com/o/oauth2/v2/auth?state=${opts.state}`;
      }
    };

    const url = await gmailService.getAuthUrl(1, 'signed.state.token', { oauth2Client: fakeOAuth });
    assert.match(url, /state=signed\.state\.token/);
    assert.deepEqual(capturedOpts.scope, ['https://www.googleapis.com/auth/gmail.readonly']);
    assert.equal(capturedOpts.access_type, 'offline');
    assert.equal(capturedOpts.prompt, 'consent');
  });

  it('handleCallback exchanges code via OAuth2 client and fetches user profile email', async () => {
    process.env.MOCK_GMAIL = 'false';
    let savedCreds = null;

    const fakeOAuth = {
      getToken: async (code) => ({
        tokens: { refresh_token: `rt_${code}`, access_token: 'at_123' }
      }),
      setCredentials: (creds) => {
        savedCreds = creds;
      }
    };

    const fakeGmail = {
      users: {
        getProfile: async () => ({ data: { emailAddress: 'alice@gmail.com' } })
      }
    };

    const result = await gmailService.handleCallback('auth_code_xyz', {
      oauth2Client: fakeOAuth,
      gmailClient: fakeGmail
    });

    assert.equal(result.refreshToken, 'rt_auth_code_xyz');
    assert.equal(result.email, 'alice@gmail.com');
    assert.equal(savedCreds.refresh_token, 'rt_auth_code_xyz');
  });

  it('handleCallback throws helpful error if Google omits refresh_token', async () => {
    process.env.MOCK_GMAIL = 'false';
    const fakeOAuth = {
      getToken: async () => ({ tokens: { access_token: 'only_access' } })
    };

    await assert.rejects(
      () => gmailService.handleCallback('code_no_rt', { oauth2Client: fakeOAuth }),
      (err) => err.statusCode === 400 && /Reconnect Gmail/i.test(err.message)
    );
  });

  it('fetchNewEmails queries unread inbox after connectedAt, limits to 20, converts HTML to plain text', async () => {
    process.env.MOCK_GMAIL = 'false';
    const connectedAt = '2026-12-25T10:00:00.000Z';
    const beforeConnectedMs = String(new Date('2026-12-25T09:00:00.000Z').getTime());
    const afterConnectedMs = String(new Date('2026-12-25T10:05:00.000Z').getTime());

    let capturedListParams = null;

    const fakeOAuth = {
      setCredentials: () => {}
    };

    const fakeGmail = {
      users: {
        messages: {
          list: async (params) => {
            capturedListParams = params;
            return {
              data: {
                messages: [{ id: 'msg_old' }, { id: 'msg_new_html' }]
              }
            };
          },
          get: async ({ id }) => {
            if (id === 'msg_old') {
              return {
                data: {
                  id: 'msg_old',
                  internalDate: beforeConnectedMs,
                  payload: {
                    headers: [
                      { name: 'From', value: 'old@example.com' },
                      { name: 'Subject', value: 'Old email before connect' }
                    ],
                    mimeType: 'text/plain',
                    body: { data: Buffer.from('Should be skipped').toString('base64url') }
                  }
                }
              };
            }
            return {
              data: {
                id: 'msg_new_html',
                internalDate: afterConnectedMs,
                payload: {
                  headers: [
                    { name: 'From', value: 'Prof <prof@university.edu>' },
                    { name: 'Subject', value: 'Exam Update' }
                  ],
                  mimeType: 'multipart/alternative',
                  parts: [
                    {
                      mimeType: 'text/html',
                      body: {
                        data: Buffer.from(
                          '<style>body{color:red}</style><p>Hello <b>Class</b>,</p><p>Exam &amp; Viva at 10 AM.</p>'
                        ).toString('base64url')
                      }
                    }
                  ]
                }
              }
            };
          }
        }
      }
    };

    const emails = await gmailService.fetchNewEmails(
      { id: 1, refreshToken: 'rt_valid', connectedAt },
      { oauth2Client: fakeOAuth, gmailClient: fakeGmail }
    );

    assert.equal(capturedListParams.maxResults, 20);
    assert.match(capturedListParams.q, /^in:inbox is:unread after:\d+$/);
    assert.equal(emails.length, 1);
    assert.deepEqual(emails[0], {
      messageId: 'msg_new_html',
      sender: 'Prof <prof@university.edu>',
      subject: 'Exam Update',
      body: 'Hello Class ,\nExam & Viva at 10 AM.',
      receivedAt: '2026-12-25T10:05:00.000Z'
    });
  });

  it('fetchNewEmails throws "Reconnect Gmail" error when token is expired or revoked', async () => {
    process.env.MOCK_GMAIL = 'false';

    const fakeOAuth = { setCredentials: () => {} };
    const fakeGmail = {
      users: {
        messages: {
          list: async () => {
            const err = new Error('invalid_grant');
            err.response = { status: 400, data: { error: 'invalid_grant' } };
            throw err;
          }
        }
      }
    };

    await assert.rejects(
      () =>
        gmailService.fetchNewEmails(
          { id: 1, refreshToken: 'rt_revoked' },
          { oauth2Client: fakeOAuth, gmailClient: fakeGmail }
        ),
      (err) => err.statusCode === 401 && /Reconnect Gmail/i.test(err.message)
    );
  });
});

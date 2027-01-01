const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const spamFilter = require('../services/spamFilter');

describe('Phase 2 (Spam Filter): Rule-Based classify()', () => {
  const prefs = {
    preferredSenders: ['@university.edu', 'boss@company.com'],
    priorityKeywords: ['urgent', 'invoice', 'deadline'],
    spamKeywords: ['casino', 'promo code']
  };

  it('blocks default and user-configured spam keywords', async () => {
    const defaultSpam = await spamFilter.classify(
      { sender: 'scam@bad.com', subject: 'Verify your bank immediately', body: 'Click link' },
      prefs
    );
    assert.equal(defaultSpam.isSpam, true);
    assert.equal(defaultSpam.isPreferred, false);

    const userSpam = await spamFilter.classify(
      { sender: 'ads@shop.com', subject: 'Special promo code inside', body: 'Save today' },
      prefs
    );
    assert.equal(userSpam.isSpam, true);
    assert.equal(userSpam.isPreferred, false);
  });

  it('detects obvious spam patterns (IP links, suspicious TLDs/shorteners, !!!, ALL-CAPS)', async () => {
    const ipUrl = await spamFilter.classify(
      { sender: 'alert@mail.com', subject: 'Notice', body: 'Login at http://192.168.10.5/auth' },
      prefs
    );
    assert.equal(ipUrl.isSpam, true);
    assert.equal(ipUrl.isPreferred, false);

    const suspiciousTld = await spamFilter.classify(
      { sender: 'offer@mail.com', subject: 'Deal', body: 'Open https://fastdeal.xyz/offer' },
      prefs
    );
    assert.equal(suspiciousTld.isSpam, true);

    const shortener = await spamFilter.classify(
      { sender: 'offer@mail.com', subject: 'Deal', body: 'Visit https://bit.ly/3xyz' },
      prefs
    );
    assert.equal(shortener.isSpam, true);

    const bangs = await spamFilter.classify(
      { sender: 'sales@mail.com', subject: 'Huge discount!!!', body: 'Buy now' },
      prefs
    );
    assert.equal(bangs.isSpam, true);

    const allCaps = await spamFilter.classify(
      { sender: 'promo@mail.com', subject: 'CLAIM YOUR SPECIAL REWARD TODAY', body: 'Details' },
      prefs
    );
    assert.equal(allCaps.isSpam, true);
  });

  it('never sends spam even when sender or priority keyword also matches', async () => {
    const spoofedPreferred = await spamFilter.classify(
      {
        sender: 'Prof Smith <prof@university.edu>',
        subject: 'Urgent invoice for lottery cash prize',
        body: 'Claim free money now!'
      },
      prefs
    );
    assert.equal(spoofedPreferred.isSpam, true);
    assert.equal(spoofedPreferred.isPreferred, false);

    const preferredWithPattern = await spamFilter.classify(
      {
        sender: 'boss@company.com',
        subject: 'Urgent review!!!',
        body: 'Check http://10.0.0.99/reset'
      },
      prefs
    );
    assert.equal(preferredWithPattern.isSpam, true);
    assert.equal(preferredWithPattern.isPreferred, false);
  });

  it('matches preferred senders (including display name headers) and priority keywords', async () => {
    const bySender = await spamFilter.classify(
      {
        sender: 'Prof Smith <prof.smith@university.edu>',
        subject: 'Class schedule updated',
        body: 'Room 302'
      },
      prefs
    );
    assert.equal(bySender.isSpam, false);
    assert.equal(bySender.isPreferred, true);
    assert.match(bySender.reason, /Preferred sender matched/);

    const byKeyword = await spamFilter.classify(
      {
        sender: 'accounts@vendor.com',
        subject: 'URGENT: Exam fee',
        body: 'Please submit invoice #42'
      },
      prefs
    );
    assert.equal(byKeyword.isSpam, false);
    assert.equal(byKeyword.isPreferred, true);
    assert.match(byKeyword.reason, /Priority keyword matched/);
  });

  it('marks normal non-matching emails as not spam and not preferred', async () => {
    const normal = await spamFilter.classify(
      {
        sender: 'newsletter@nodejs.org',
        subject: 'Node.js Weekly Release Notes',
        body: 'Read the changelog on our official blog.'
      },
      prefs
    );
    assert.equal(normal.isSpam, false);
    assert.equal(normal.isPreferred, false);
  });
});

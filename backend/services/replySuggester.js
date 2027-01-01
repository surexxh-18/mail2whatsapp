function generateSuggestedReplies(email, { priority = 'MEDIUM', actionNeeded = '' } = {}) {
  const text = `${String(email?.subject || '')} ${String(email?.body || '')}`.toLowerCase();

  if (/\b(meeting|interview|zoom|google meet|teams|call|schedule|invite)\b/.test(text)) {
    return [
      "I'll join the meeting.",
      'Can we reschedule to another time slot?',
      'Thanks for the invite!'
    ];
  }

  if (/\b(otp|verification|verify|passcode|2fa)\b/.test(text) || actionNeeded === 'Verify Now') {
    return [
      'Verification completed, thank you.',
      'I did not request this — securing my account now.'
    ];
  }

  if (/\b(deadline|exam|assignment|submit|due|invoice|payment|offer)\b/.test(text)) {
    return [
      'Received, I will complete this before the deadline.',
      'Could you share any additional details needed?',
      'Thanks for the heads-up!'
    ];
  }

  if (priority === 'LOW' || /\b(fyi|newsletter|digest|roundup|weekly|monthly)\b/.test(text)) {
    return [
      'Thanks for sharing!',
      'Noted, thank you.'
    ];
  }

  if (priority === 'HIGH') {
    return [
      'Thanks, received. I will get back to you shortly.',
      'On it — sharing an update soon.',
      'Could you confirm the exact next steps?'
    ];
  }

  return [
    'Thanks, received. I will get back to you shortly.',
    'Got it, thank you for the update!'
  ];
}

module.exports = {
  generateSuggestedReplies
};
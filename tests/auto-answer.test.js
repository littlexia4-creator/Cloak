const { test } = require('node:test');
const assert = require('node:assert/strict');
const { voiceHarness } = require('./voice-harness.cjs');

const settle = () => new Promise(resolve => setImmediate(resolve));

async function recording(t, answerVoice) {
  let result;
  const h = voiceHarness({ answerVoice, transcribe: frame => frame.action === 'audio' ? result : [] });
  await h.controller.toggle();
  t.after(() => h.controller.toggle());
  async function feed(text, silenceMs = 320, source = 'system') {
    result = { segments: text ? [{ text, offsetMs: 0 }] : [], silenceMs };
    const context = h.contexts[source === 'system' ? 1 : 0];
    context.processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(1024) } });
    await settle();
  }
  return { ...h, feed };
}

test('default auto answer waits for a complete turn and sends one request after resumed speech', async t => {
  const h = await recording(t);
  assert.equal(h.get('voice-auto').checked, true);
  await h.feed('How would you design');
  await h.feed('', 1150);
  await h.feed('', 0);
  await h.feed('a distributed cache');
  await h.feed('', 1199);
  assert.equal(h.answers.length, 0);
  await h.feed('', 1200);
  await h.feed('', 2500);
  assert.equal(h.answers.length, 1);
  assert.deepEqual(Array.from(h.answers[0].messages, m => m.text), ['How would you design', 'a distributed cache']);
});

test('only interviewer questions and prompts trigger automatic answers', async t => {
  const h = await recording(t);
  await h.feed('What is a database?', 1200, 'microphone');
  for (const text of ['Okay?', 'We use Java.', 'How would you', 'Can you explain', '我知道怎么做。', 'How would you implement the', '好的。', '我们有三个团队。', '请问']) {
    await h.feed(text, 1200);
  }
  assert.equal(h.answers.length, 0);
  for (const text of ['Tell me about yourself.', 'Why use Redis', 'Your biggest challenge?', '请介绍一下你的项目。', '你如何处理并发', '还有其他方法吗？']) {
    await h.feed(text, 1200);
    assert.equal(h.answers.at(-1).messages.at(-1).text, text);
  }
  assert.equal(h.answers.length, 6);
});

test('follow-ups during a request are coalesced into one pending answer', async t => {
  const first = Promise.withResolvers();
  const h = await recording(t, () => first.promise);
  await h.feed('How does a queue work?', 1200);
  await h.feed('What about a stack?', 1200);
  await h.feed('Compare the two.', 1200);
  assert.equal(h.answers.length, 1);
  first.resolve('first answer');
  await settle();
  assert.equal(h.answers.length, 2);
  assert.equal(h.answers[1].messages.at(-1).text, 'Compare the two.');
});

test('unchecking auto answer cancels queued questions and manual answers still work', async t => {
  const first = Promise.withResolvers();
  const h = await recording(t, () => first.promise);
  await h.feed('What is DNS?', 1200);
  await h.feed('How does it work?', 1200);
  h.get('voice-auto').checked = false;
  h.get('voice-auto').events.change();
  first.resolve('first answer');
  await settle();
  await h.feed('Can you explain further?', 1200);
  assert.equal(h.answers.length, 1);
  await h.controller.answer('code');
  assert.equal(h.answers.length, 2);
  assert.equal(h.answers[1].mode, 'code');
});

test('manual answer, clear and system mute suppress delayed automatic requests', async t => {
  const h = await recording(t);
  await h.feed('How do you test it?');
  await h.controller.answer('interview');
  await h.feed('', 1500);
  await h.feed('What is a mock?');
  h.get('voice-clear').click();
  await h.feed('', 1500);
  await h.feed('How does this work?');
  h.get('voice-system').click();
  h.get('voice-system').click();
  await h.feed('', 1500);
  assert.equal(h.answers.length, 1);
});

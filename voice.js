// ASR often omits question marks, so also recognize spoken interview prompts.
function isInterviewQuestion(turn) {
  const text = turn.trim().toLowerCase();
  const words = text.replace(/[\s。.!！?？]+$/u, '');
  if (!words || /[,，:：;；…]$|\.\.\.$/u.test(text)) return false;
  const trailingConnector = /\b(?:and|or|because|if|the|a|an|to|of|for|with|about|could you|can you|would you|what is|what are|how do you|how did you)$|(?:然后|以及|比如|如果|或者|关于|请问|能不能|如何|怎么)$/u;
  if (trailingConnector.test(words)) return false;
  if (/^(?:(?:can|could|would) you )?(?:please )?(?:explain|describe|implement|design|compare|tell me)$/u.test(words)) return false;
  const clauses = words.split(/[。.!！?？,，;；]\s*/u);
  const last = clauses.at(-1).trim();
  if (/^(?:ok(?:ay)?|right|thanks?|thank you|hello|yes|no|嗯+|好[的吧]?|对|谢谢|明白了)$/u.test(last)) return false;
  if (/[?？]$/u.test(text)) return true;

  const question = /^(?:who|what|when|where|why|how|which|can|could|would|do|does|did|have|has|is|are|will|should)\b/u;
  const request = /^(?:tell me|walk me through|explain|describe|implement|design|write|compare|give me|show me|solve|find|calculate|discuss)\s+\S/u;
  const chinese = /(?:什么|怎么|如何|哪些|哪种|几个|多少|能否|能不能|是否|有没有|可不可以|区别是|[吗呢]$)|^(?:那|请|麻烦|你|再|简单)*(?:谈谈|说说|讲讲|介绍|解释|描述|设计|实现|写一个|分析|比较|举个例子|给出)/u;
  return clauses.some(clause => {
    const part = clause.trim().replace(/^(?:(?:so|now|please|and|then)\s+)+/u, '');
    if (/^(?:我|我们)(?:知道|理解|明白|了解)/u.test(part)) return false;
    return question.test(part) || request.test(part) || chinese.test(part);
  });
}

/* Voice recording is started only through a user action or shortcut. */
window.createVoiceController = ({ pocket, showPanel, language, responseLanguage, transcriptionLanguage = () => 'auto', programmingLanguage }) => {
  const get = id => document.getElementById(id);
  const strings = {
    en: { title: 'VOICE', answerLabel: 'Answer', start: 'Start voice (Ctrl+M)', stop: 'Stop voice (Ctrl+M)', mic: 'Microphone', system: 'System audio', on: 'on', off: 'off', auto: 'Auto answer', general: 'Answer (Ctrl+G)', code: 'Code (Ctrl+J)', clear: 'Clear conversation', starting: 'Starting audio…', listening: 'Listening. Transcripts appear after each audio segment.', stopping: 'Finishing transcription…', stopped: 'Voice stopped.', missingModel: 'Run npm run setup-sensevoice to install local speech recognition.', empty: 'No transcript yet.', answering: 'Generating answer…', ready: 'Answer ready.', noAudio: 'Could not start microphone or system audio.', unavailable: 'Stop and restart voice to enable this source.', backlog: 'Transcription is too slow. Voice was stopped to prevent losing audio.', candidate: 'Candidate', interviewer: 'Interviewer' },
    zh: { title: '语音', answerLabel: '答案', start: '开始语音 (Ctrl+M)', stop: '停止语音 (Ctrl+M)', mic: '麦克风', system: '系统声音', on: '开', off: '关', auto: '自动回答', general: '回答 (Ctrl+G)', code: '代码 (Ctrl+J)', clear: '清空对话', starting: '正在启动音频…', listening: '正在收听，音频分段识别后将显示文字。', stopping: '正在完成语音识别…', stopped: '语音已停止。', missingModel: '本地语音识别未安装，请先运行 npm run setup-sensevoice。', empty: '暂无识别文字。', answering: '正在生成答案…', ready: '答案已生成。', noAudio: '无法启动麦克风或系统声音。', unavailable: '请停止并重新启动语音以启用此音源。', backlog: '语音识别速度过慢，已停止收听以避免丢失音频。', candidate: '面试者', interviewer: '面试官' }
  };
  const t = key => strings[language() === 'zh' ? 'zh' : 'en'][key];
  const enabled = { microphone: true, system: true };
  let captures = [];
  let messages = [];
  let recording = false;
  let starting = false;
  let startingRun = 0;
  let stopping = false;
  let answering = false;
  let interviewerTurn = '';
  let queuedAnswer = null;
  let autoRevision = 0;
  let run = 0;
  let conversationRevision = 0;
  let answerRevision = 0;
  let lastFailure = '';
  let transcriptionFailureRevision = 0;

  function status(value) { get('voice-status').textContent = value; }
  function labels() {
    get('voice-title').textContent = t('title');
    get('voice-interviewer-label').textContent = t('interviewer');
    get('voice-candidate-label').textContent = t('candidate');
    get('voice-answer-label').textContent = t('answerLabel');
    get('voice-record').textContent = t(recording || (starting && startingRun === run) ? 'stop' : 'start');
    get('voice-record').disabled = stopping || (starting && startingRun !== run);
    get('show-voice').setAttribute('data-recording', String(recording));
    get('show-voice').setAttribute('aria-label', recording ? (language() === 'zh' ? '语音正在录制' : 'Voice recording') : (language() === 'zh' ? '语音' : 'Voice'));
    for (const source of ['microphone', 'system']) {
      const button = get(source === 'microphone' ? 'voice-mic' : 'voice-system');
      button.textContent = `${t(source === 'microphone' ? 'mic' : 'system')}: ${t(enabled[source] ? 'on' : 'off')}`;
      button.setAttribute('aria-pressed', String(enabled[source]));
    }
    get('voice-auto-label').textContent = t('auto');
    get('voice-general').textContent = t('general');
    get('voice-code').textContent = t('code');
    get('voice-clear').textContent = t('clear');
    get('voice-general').disabled = answering || (!recording && !messages.length);
    get('voice-code').disabled = answering || (!recording && !messages.length);
  }
  function renderTranscript() {
    for (const [source, id] of [['system', 'voice-interviewer'], ['microphone', 'voice-candidate']]) {
      const panel = get(id);
      const text = messages.filter(item => item.source === source).map(item => item.text).join('\n\n');
      if (panel.textContent === text) continue;
      const atBottom = panel.scrollHeight - panel.scrollTop <= panel.clientHeight + 2;
      panel.textContent = text;
      if (atBottom) panel.scrollTop = panel.scrollHeight;
    }
    labels();
  }
  function append(capture, segments, timestamp, revision) {
    if (!segments.length || revision !== conversationRevision) return;
    for (const { text, offsetMs } of segments) {
      messages.push({ source: capture.kind, text, timestamp: timestamp + offsetMs });
    }
    messages.sort((a, b) => a.timestamp - b.timestamp);
    messages = messages.slice(-20);
    renderTranscript();
  }

  function cancelAutoAnswer() {
    autoRevision++;
    interviewerTurn = '';
    queuedAnswer = null;
  }

  function considerAutoAnswer(segments, silenceMs) {
    if (!recording || !enabled.system || !get('voice-auto').checked) return;
    for (const segment of segments) interviewerTurn = (interviewerTurn + ' ' + segment.text).trim().slice(-4000);
    if (!interviewerTurn || !Number.isFinite(silenceMs) || silenceMs < 1200) return;
    const turn = interviewerTurn;
    interviewerTurn = '';
    if (!isInterviewQuestion(turn)) return;
    // Only one outstanding request. Coalesce follow-ups into the latest context.
    if (answering) queuedAnswer = messages.slice();
    else void answer('interview', false);
  }
  function sendFrame(capture, action, samples = new Float32Array(0)) {
    const { kind: source, sampleRate } = capture;
    if (action === 'audio' && capture.queuedSamples + samples.length > sampleRate * 10) {
      lastFailure = t('backlog'); status(lastFailure); void stop(false); return;
    }
    capture.queuedSamples += samples.length;
    // Audio callbacks can arrive in bursts. Use sample time to preserve utterance order.
    const duration = samples.length * 1000 / sampleRate;
    const timestamp = capture.nextFrameTime ?? (Date.now() - duration);
    capture.nextFrameTime = action === 'audio' ? timestamp + duration : undefined;
    const revision = conversationRevision;
    const autoAtCapture = autoRevision;
    const language = transcriptionLanguage();
    capture.chain = capture.chain.then(async () => {
      if (capture.failed) return;
      const { segments, silenceMs } = await pocket.transcribeVoice({ source, action, samples, sampleRate, language });
      append(capture, segments, timestamp, revision);
      if (source === 'system' && action === 'audio' && autoAtCapture === autoRevision) {
        considerAutoAnswer(segments, silenceMs);
      }
    }).catch(error => {
      capture.failed = true;
      transcriptionFailureRevision++;
      lastFailure = String(error?.message || error);
      status(lastFailure);
      if (recording) void stop(false);
    }).finally(() => { capture.queuedSamples -= samples.length; });
  }
  function makeCapture(kind, stream) {
    const audioTrack = stream.getAudioTracks()[0];
    if (!audioTrack) { stream.getTracks().forEach(track => track.stop()); throw new Error('No audio track was available.'); }
    const context = new AudioContext({ sampleRate: 16000 });
    const source = context.createMediaStreamSource(stream);
    const processor = context.createScriptProcessor(1024, 1, 1);
    const silent = context.createGain(); silent.gain.value = 0;
    const capture = { kind, stream, context, source, processor, silent, sampleRate: context.sampleRate, queuedSamples: 0, chain: Promise.resolve() };
    processor.onaudioprocess = event => {
      if (!recording || !enabled[kind]) return;
      const part = new Float32Array(event.inputBuffer.getChannelData(0));
      sendFrame(capture, 'audio', part);
    };
    audioTrack.enabled = enabled[kind];
    source.connect(processor); processor.connect(silent); silent.connect(context.destination);
    audioTrack.addEventListener('ended', () => { if (recording) status(`${t(kind === 'microphone' ? 'mic' : 'system')}: audio source stopped.`); });
    return capture;
  }
  async function acquire(kind) {
    if (kind === 'microphone') return navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    await pocket.armSystemAudio();
    try { return await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    finally { await pocket.disarmSystemAudio(); }
  }
  async function start() {
    if (starting || stopping || recording) return;
    showPanel();
    if (!enabled.microphone && !enabled.system) { status(t('noAudio')); return; }
    starting = true; lastFailure = ''; const currentRun = ++run; startingRun = currentRun; labels(); status(t('starting'));
    try {
      const engine = await pocket.localVoiceReady(transcriptionLanguage());
      if (!engine) { if (currentRun === run) status(t('missingModel')); starting = false; labels(); return; }
    } catch (error) { if (currentRun === run) status(String(error?.message || error)); starting = false; labels(); return; }
    if (currentRun !== run) { starting = false; labels(); return; }
    const errors = [];
    const started = [];
    for (const kind of ['microphone', 'system']) {
      if (!enabled[kind]) continue;
      let stream;
      try {
        stream = await acquire(kind);
        if (currentRun !== run) { stream.getTracks().forEach(track => track.stop()); break; }
        started.push(makeCapture(kind, stream));
      } catch (error) {
        stream?.getTracks().forEach(track => track.stop());
        if (currentRun !== run) break;
        errors.push(`${t(kind === 'microphone' ? 'mic' : 'system')}: ${error?.message || error}`);
        enabled[kind] = false;
      }
    }
    if (currentRun !== run) {
      for (const capture of started) { capture.stream.getTracks().forEach(track => track.stop()); await capture.context.close().catch(() => {}); }
      starting = false; labels(); return;
    }
    captures = started; recording = captures.length > 0; starting = false;
    status(errors.length ? errors.join(' · ') : (recording ? 'SenseVoice + Silero VAD' + ' | ' + t('listening') : t('noAudio')));
    labels();
  }
  async function stop(flushPending = true) {
    if (stopping) return;
    cancelAutoAnswer();
    ++run; recording = false; stopping = true; labels(); status(t('stopping'));
    await pocket.disarmSystemAudio().catch(() => {});
    const closing = captures; captures = [];
    for (const capture of closing) {
      capture.processor.onaudioprocess = null;
      if (flushPending) sendFrame(capture, 'flush');
      capture.processor.disconnect(); capture.source.disconnect(); capture.silent.disconnect();
      capture.stream.getTracks().forEach(track => track.stop());
      await capture.context.close().catch(() => {});
    }
    await Promise.all(closing.map(capture => capture.chain));
    stopping = false; labels(); status(lastFailure || t('stopped'));
  }
  async function toggle() { showPanel(); if (starting || recording) await stop(); else await start(); }
  async function answer(mode, openPanel = true, context = null) {
    if (openPanel) showPanel();
    if (answering) return;
    if (openPanel) cancelAutoAnswer();
    answering = true; const revision = ++answerRevision; labels(); status(t('answering'));
    const failureRevision = transcriptionFailureRevision;
    try {
      if (recording && openPanel) {
        for (const capture of captures) sendFrame(capture, 'flush');
        await Promise.all(captures.map(capture => capture.chain));
      }
      if (revision !== answerRevision) return;
      if (failureRevision !== transcriptionFailureRevision) { status(lastFailure); return; }
      if (!messages.length) { status(lastFailure || t('empty')); return; }
      const result = await pocket.answerVoice({ messages: context ?? messages.slice(), mode, programmingLanguage: programmingLanguage(), responseLanguage: responseLanguage() });
      if (revision === answerRevision) { get('voice-answer').textContent = result; status(t('ready')); }
    } catch (error) { if (revision === answerRevision) status(String(error?.message || error).replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '')); }
    finally {
      answering = false;
      labels();
      if (queuedAnswer) {
        const next = queuedAnswer;
        queuedAnswer = null;
        if (recording && enabled.system && get('voice-auto').checked) void answer('interview', false, next);
      }
    }
  }
  function toggleSource(kind) {
    if (recording && !enabled[kind] && !captures.some(capture => capture.kind === kind)) { status(t('unavailable')); return; }
    const capture = captures.find(item => item.kind === kind);
    if (capture && enabled[kind]) sendFrame(capture, 'flush');
    if (kind === 'system') cancelAutoAnswer();
    enabled[kind] = !enabled[kind];
    if (capture) {
      for (const track of capture.stream.getAudioTracks()) track.enabled = enabled[kind];
    }
    labels();
  }
  get('voice-auto').addEventListener('change', cancelAutoAnswer);
  get('voice-record').addEventListener('click', () => void toggle());
  get('voice-mic').addEventListener('click', () => toggleSource('microphone'));
  get('voice-system').addEventListener('click', () => toggleSource('system'));
  get('voice-general').addEventListener('click', () => void answer('interview'));
  get('voice-code').addEventListener('click', () => void answer('code'));
  get('voice-clear').addEventListener('click', () => {
    cancelAutoAnswer();
    conversationRevision++; answerRevision++; messages = [];
    for (const capture of captures) {
      sendFrame(capture, 'reset');
    }
    get('voice-answer').textContent = ''; renderTranscript();
  });
  labels();
  return { toggle, answer, languageChanged: labels };
};

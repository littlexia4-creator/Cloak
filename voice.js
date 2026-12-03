/* Voice recording is started only through a user action or shortcut. */
window.createVoiceController = ({ pocket, showPanel, language, responseLanguage, programmingLanguage }) => {
  const get = id => document.getElementById(id);
  const strings = {
    en: { title: 'VOICE', transcript: 'Conversation', answerLabel: 'Answer', start: 'Start voice (Ctrl+M)', stop: 'Stop voice (Ctrl+M)', mic: 'Microphone', system: 'System audio', on: 'on', off: 'off', auto: 'Auto answer', general: 'Answer (Ctrl+G)', code: 'Code (Ctrl+J)', clear: 'Clear conversation', starting: 'Starting audio…', listening: 'Listening. Transcripts appear after each audio segment.', stopping: 'Finishing transcription…', stopped: 'Voice stopped.', missingKey: 'Configure the DeepSeek key before starting voice.', empty: 'No transcript yet.', answering: 'Generating answer…', ready: 'Answer ready.', noAudio: 'Could not start microphone or system audio.', unavailable: 'Stop and restart voice to enable this source.', backlog: 'Transcription is too slow. Voice was stopped to prevent losing audio.', candidate: 'Candidate', interviewer: 'Interviewer' },
    zh: { title: '语音', transcript: '对话', answerLabel: '答案', start: '开始语音 (Ctrl+M)', stop: '停止语音 (Ctrl+M)', mic: '麦克风', system: '系统声音', on: '开', off: '关', auto: '自动回答', general: '回答 (Ctrl+G)', code: '代码 (Ctrl+J)', clear: '清空对话', starting: '正在启动音频…', listening: '正在收听，音频分段识别后将显示文字。', stopping: '正在完成语音识别…', stopped: '语音已停止。', missingKey: '请先配置 DeepSeek 密钥。', empty: '暂无识别文字。', answering: '正在生成答案…', ready: '答案已生成。', noAudio: '无法启动麦克风或系统声音。', unavailable: '请停止并重新启动语音以启用此音源。', backlog: '语音识别速度过慢，已停止收听以避免丢失音频。', candidate: '面试者', interviewer: '面试官' }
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
  let run = 0;
  let conversationRevision = 0;
  let answerRevision = 0;
  let lastFailure = '';
  let transcriptionFailureRevision = 0;

  function status(value) { get('voice-status').textContent = value; }
  function labels() {
    get('voice-title').textContent = t('title');
    get('voice-transcript-label').textContent = t('transcript');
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
    get('voice-transcript').textContent = messages.map(item => `${t(item.source === 'microphone' ? 'candidate' : 'interviewer')}: ${item.text}`).join('\n\n');
    get('voice-transcript').scrollTop = get('voice-transcript').scrollHeight;
    labels();
  }
  function flush(capture) {
    if (!capture.length) return;
    const samples = new Float32Array(capture.length);
    let offset = 0;
    for (const part of capture.parts) { samples.set(part, offset); offset += part.length; }
    capture.parts = []; capture.length = 0;
    let energy = 0;
    for (const sample of samples) energy += sample * sample;
    if (Math.sqrt(energy / samples.length) < 0.001) return;
    if (capture.pending >= 5 && !stopping) { lastFailure = t('backlog'); status(lastFailure); void stop(false); return; }
    capture.pending++;
    const timestamp = Date.now() - Math.round(samples.length / capture.sampleRate * 1000);
    const revision = conversationRevision;
    capture.chain = capture.chain.then(async () => {
      const text = await pocket.transcribeVoice({ samples, sampleRate: capture.sampleRate });
      if (text && revision === conversationRevision) {
        messages.push({ source: capture.kind, text, timestamp });
        messages.sort((a, b) => a.timestamp - b.timestamp);
        messages = messages.slice(-20);
        renderTranscript();
        if (capture.kind === 'system' && get('voice-auto').checked && !answering) void answer('interview', false);
      }
    }).catch(error => { transcriptionFailureRevision++; lastFailure = String(error?.message || error).replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, ''); status(lastFailure); })
      .finally(() => { capture.pending--; });
  }
  function makeCapture(kind, stream) {
    const audioTrack = stream.getAudioTracks()[0];
    if (!audioTrack) { stream.getTracks().forEach(track => track.stop()); throw new Error('No audio track was available.'); }
    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const processor = context.createScriptProcessor(4096, 1, 1);
    const silent = context.createGain(); silent.gain.value = 0;
    const capture = { kind, stream, context, source, processor, silent, sampleRate: context.sampleRate, parts: [], length: 0, pending: 0, chain: Promise.resolve() };
    processor.onaudioprocess = event => {
      if (!recording || !enabled[kind]) return;
      const part = new Float32Array(event.inputBuffer.getChannelData(0));
      capture.parts.push(part); capture.length += part.length;
      if (capture.length >= capture.sampleRate * 4) flush(capture);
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
      if (!(await pocket.configStatus())) { if (currentRun === run) status(t('missingKey')); starting = false; labels(); return; }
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
    status(errors.length ? errors.join(' · ') : (recording ? t('listening') : t('noAudio')));
    labels();
  }
  async function stop(flushPending = true) {
    if (stopping) return;
    ++run; recording = false; stopping = true; labels(); status(t('stopping'));
    await pocket.disarmSystemAudio().catch(() => {});
    const closing = captures; captures = [];
    for (const capture of closing) {
      capture.processor.onaudioprocess = null;
      if (flushPending) flush(capture); else { capture.parts = []; capture.length = 0; }
      capture.processor.disconnect(); capture.source.disconnect(); capture.silent.disconnect();
      capture.stream.getTracks().forEach(track => track.stop());
      await capture.context.close().catch(() => {});
    }
    await Promise.all(closing.map(capture => capture.chain));
    stopping = false; labels(); status(lastFailure || t('stopped'));
  }
  async function toggle() { showPanel(); if (starting || recording) await stop(); else await start(); }
  async function answer(mode, openPanel = true) {
    if (openPanel) showPanel();
    if (answering) return;
    answering = true; const revision = ++answerRevision; labels(); status(t('answering'));
    const failureRevision = transcriptionFailureRevision;
    try {
      if (recording && openPanel) {
        for (const capture of captures) flush(capture);
        await Promise.all(captures.map(capture => capture.chain));
      }
      if (revision !== answerRevision) return;
      if (failureRevision !== transcriptionFailureRevision) { status(lastFailure); return; }
      if (!messages.length) { status(lastFailure || t('empty')); return; }
      const result = await pocket.answerVoice({ messages: messages.slice(), mode, programmingLanguage: programmingLanguage(), responseLanguage: responseLanguage() });
      if (revision === answerRevision) { get('voice-answer').textContent = result; status(t('ready')); }
    } catch (error) { if (revision === answerRevision) status(String(error?.message || error).replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '')); }
    finally { answering = false; labels(); }
  }
  function toggleSource(kind) {
    if (recording && !enabled[kind] && !captures.some(capture => capture.kind === kind)) { status(t('unavailable')); return; }
    const capture = captures.find(item => item.kind === kind);
    if (capture && enabled[kind]) flush(capture);
    enabled[kind] = !enabled[kind];
    if (capture) {
      for (const track of capture.stream.getAudioTracks()) track.enabled = enabled[kind];
    }
    labels();
  }
  get('voice-record').addEventListener('click', () => void toggle());
  get('voice-mic').addEventListener('click', () => toggleSource('microphone'));
  get('voice-system').addEventListener('click', () => toggleSource('system'));
  get('voice-general').addEventListener('click', () => void answer('interview'));
  get('voice-code').addEventListener('click', () => void answer('code'));
  get('voice-clear').addEventListener('click', () => { conversationRevision++; answerRevision++; messages = []; get('voice-answer').textContent = ''; renderTranscript(); });
  labels();
  return { toggle, answer, languageChanged: () => { labels(); renderTranscript(); } };
};

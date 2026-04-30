(() => {
  'use strict';

  const micBtn = document.getElementById('micBtn');
  const recorderEl = document.querySelector('.recorder');
  const hint = document.getElementById('hint');
  const timer = document.getElementById('timer');
  const player = document.getElementById('player');
  const audioEl = document.getElementById('audio');
  const sendBtn = document.getElementById('sendBtn');
  const redoBtn = document.getElementById('redoBtn');
  const statusEl = document.getElementById('status');
  const downloadLink = document.getElementById('downloadLink');
  const canvas = document.getElementById('viz');

  let mediaRecorder = null;
  let mediaStream = null;
  let audioCtx = null;
  let analyser = null;
  let rafId = null;
  let chunks = [];
  let recordedBlob = null;
  let recordedFile = null;
  let recordedUrl = null;
  let timerId = null;
  let startTs = 0;
  let mimeType = '';
  let fileExt = 'm4a';

  const setStatus = (msg) => { statusEl.textContent = msg || ''; };

  const formatTime = (ms) => {
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r.toString().padStart(2, '0')}`;
  };

  const pickMime = () => {
    if (!('MediaRecorder' in window)) return null;
    const candidates = [
      { type: 'audio/mp4', ext: 'm4a' },
      { type: 'audio/mp4;codecs=mp4a.40.2', ext: 'm4a' },
      { type: 'audio/webm;codecs=opus', ext: 'webm' },
      { type: 'audio/webm', ext: 'webm' },
      { type: 'audio/ogg;codecs=opus', ext: 'ogg' },
    ];
    for (const c of candidates) {
      try { if (MediaRecorder.isTypeSupported(c.type)) return c; } catch (_) {}
    }
    return { type: '', ext: 'webm' };
  };

  const drawWaveform = () => {
    if (!analyser) return;
    const ctx2d = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = canvas.clientWidth || 320;
    const cssH = canvas.clientHeight || 180;
    if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
      canvas.width = cssW * dpr;
      canvas.height = cssH * dpr;
    }
    const w = canvas.width;
    const h = canvas.height;
    const buf = new Uint8Array(analyser.fftSize);

    const tick = () => {
      analyser.getByteTimeDomainData(buf);
      ctx2d.clearRect(0, 0, w, h);
      const grad = ctx2d.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, 'rgba(201, 169, 97, 0.0)');
      grad.addColorStop(0.5, 'rgba(232, 180, 120, 0.95)');
      grad.addColorStop(1, 'rgba(201, 169, 97, 0.0)');
      ctx2d.lineWidth = 2 * dpr;
      ctx2d.strokeStyle = grad;
      ctx2d.shadowColor = 'rgba(180, 20, 50, 0.55)';
      ctx2d.shadowBlur = 14 * dpr;
      ctx2d.beginPath();
      const slice = w / buf.length;
      for (let i = 0; i < buf.length; i++) {
        const v = buf[i] / 128.0;
        const y = (v * h) / 2;
        const x = i * slice;
        if (i === 0) ctx2d.moveTo(x, y); else ctx2d.lineTo(x, y);
      }
      ctx2d.lineTo(w, h / 2);
      ctx2d.stroke();
      rafId = requestAnimationFrame(tick);
    };
    tick();
  };

  const stopWaveform = () => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    if (canvas.getContext) {
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  const tickTimer = () => {
    timer.textContent = formatTime(Date.now() - startTs);
  };

  const cleanupStream = () => {
    if (mediaStream) {
      mediaStream.getTracks().forEach(t => t.stop());
      mediaStream = null;
    }
    if (audioCtx) {
      try { audioCtx.close(); } catch (_) {}
      audioCtx = null;
      analyser = null;
    }
  };

  const startRecording = async () => {
    setStatus('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('your browser can’t reach the microphone here. try safari or chrome on a phone.');
      return;
    }
    if (!('MediaRecorder' in window)) {
      setStatus('this browser doesn’t support recording. try safari on iOS or chrome.');
      return;
    }
    const picked = pickMime();
    if (!picked) {
      setStatus('this browser doesn’t support recording.');
      return;
    }
    mimeType = picked.type;
    fileExt = picked.ext;

    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
    } catch (err) {
      if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) {
        setStatus('mic permission denied. enable it in your browser settings to whisper.');
      } else if (err && err.name === 'NotFoundError') {
        setStatus('no microphone found on this device.');
      } else {
        setStatus('couldn’t open the microphone. try again?');
      }
      return;
    }

    try {
      mediaRecorder = mimeType
        ? new MediaRecorder(mediaStream, { mimeType })
        : new MediaRecorder(mediaStream);
    } catch (err) {
      try { mediaRecorder = new MediaRecorder(mediaStream); }
      catch (e2) {
        setStatus('recording isn’t supported here.');
        cleanupStream();
        return;
      }
    }

    chunks = [];
    mediaRecorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    mediaRecorder.onstop = () => {
      const finalType = mediaRecorder.mimeType || mimeType || 'audio/webm';
      const blob = new Blob(chunks, { type: finalType });
      const ext = finalType.includes('mp4') ? 'm4a'
        : finalType.includes('ogg') ? 'ogg'
        : finalType.includes('webm') ? 'webm'
        : fileExt;
      const ts = new Date().toISOString().replace(/[:.]/g, '-').replace(/Z$/, '');
      const filename = `whisper-${ts}.${ext}`;
      recordedBlob = blob;
      try {
        recordedFile = new File([blob], filename, { type: finalType });
      } catch (_) {
        recordedFile = blob;
        recordedFile.name = filename;
      }
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      recordedUrl = URL.createObjectURL(blob);
      audioEl.src = recordedUrl;
      downloadLink.href = recordedUrl;
      downloadLink.setAttribute('download', filename);
      player.classList.remove('hidden');
      cleanupStream();
      stopWaveform();
      hint.textContent = 'tap to whisper again';
    };

    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const src = audioCtx.createMediaStreamSource(mediaStream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
    } catch (_) {}

    try { mediaRecorder.start(250); } catch (e) {
      setStatus('couldn’t start recording.');
      cleanupStream();
      return;
    }
    recorderEl.classList.add('recording');
    micBtn.setAttribute('aria-label', 'tap to stop recording');
    hint.textContent = 'recording — tap to stop';
    startTs = Date.now();
    timer.textContent = '0:00';
    tickTimer();
    timerId = setInterval(tickTimer, 250);
    drawWaveform();
    player.classList.add('hidden');
  };

  const stopRecording = () => {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      try { mediaRecorder.stop(); } catch (_) {}
    }
    if (timerId) { clearInterval(timerId); timerId = null; }
    recorderEl.classList.remove('recording');
    micBtn.setAttribute('aria-label', 'press to begin recording');
  };

  micBtn.addEventListener('click', () => {
    if (recorderEl.classList.contains('recording')) stopRecording();
    else startRecording();
  });

  redoBtn.addEventListener('click', () => {
    player.classList.add('hidden');
    downloadLink.classList.add('hidden');
    setStatus('');
    timer.textContent = '0:00';
    hint.textContent = 'tap to whisper';
    if (recordedUrl) { URL.revokeObjectURL(recordedUrl); recordedUrl = null; }
    recordedBlob = null;
    recordedFile = null;
    audioEl.removeAttribute('src');
    audioEl.load?.();
  });

  const canShareFiles = (file) => {
    try { return !!(navigator.canShare && navigator.canShare({ files: [file] })); }
    catch (_) { return false; }
  };

  sendBtn.addEventListener('click', async () => {
    if (!recordedFile) return;
    const file = recordedFile;
    const payload = {
      files: [file],
      title: 'a whisper for you',
      text: 'for your ears only ♥'
    };
    if (navigator.share && canShareFiles(file)) {
      try {
        await navigator.share(payload);
        setStatus('whisper sent …');
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        setStatus('share cancelled or unavailable. try the download link below.');
        downloadLink.classList.remove('hidden');
      }
    } else {
      setStatus('your browser can’t share audio files directly. tap download, then attach in Messages.');
      downloadLink.classList.remove('hidden');
    }
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }
})();

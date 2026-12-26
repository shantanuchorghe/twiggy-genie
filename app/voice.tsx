'use client';
import { useEffect, useRef, useState } from 'react';
import { greeting } from '../lib/spoken';
import { Mic, Square, Volume2, VolumeX } from 'lucide-react';

const errors: Record<string, string> = {
  'not-allowed': 'Allow microphone access in site settings, then try again.',
  'audio-capture': 'Check that your microphone is connected and enabled in sound settings.',
  'no-speech': 'No speech detected. Check your mic and speak when Listening appears.',
};

export function useVoice(setDraft: (value: string) => void, notify: (value: string) => void, enabled: boolean) {
  const [prompt, setPrompt] = useState('Listening...');
  const capture = useRef<{ abort(): void; stop(): void } | null>(null);
  const [listening, setListening] = useState(false);
  const [spoken, setSpoken] = useState(false);
  const speechOn = useRef(false);
  const [speaking, setSpeaking] = useState(false);
  const playback = useRef<AbortController | null>(null);
  const context = useRef<AudioContext | null>(null);

  function stopSpeech() {
    playback.current?.abort();
    playback.current = null;
    setSpeaking(false);
  }
  function cancel() {
    stopSpeech();
    capture.current?.abort();
    capture.current = null;
    setListening(false);
  }
  useEffect(() => () => {
    capture.current?.abort();
    capture.current = null;
    playback.current?.abort();
    void context.current?.close();
    context.current = null;
  }, []);
  async function record() {
    const controller = new AbortController();
    const { signal } = controller;
    let stream: MediaStream | undefined;
    let recorder: MediaRecorder | undefined;
    let timer: number | undefined;
    function release() {
      window.clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
    }
    function stop() {
      if (recorder?.state === 'recording') {
        recorder.stop();
        release();
        setPrompt('Transcribing...');
      } else cancel();
    }
    capture.current = {
      abort() { controller.abort(); release(); },
      stop,
    };
    notify('');
    setListening(true);
    setPrompt('Opening microphone...');
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (signal.aborted) return release();
      const chunks: Blob[] = [];
      const mic = new MediaRecorder(stream, { audioBitsPerSecond: 64000 });
      recorder = mic;
      mic.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      mic.onerror = () => {
        if (signal.aborted) return;
        cancel();
        notify(errors['audio-capture']);
      };
      mic.onstop = async () => {
        release();
        if (signal.aborted) return;
        const body = new Blob(chunks, { type: chunks[0]?.type || mic.mimeType });
        if (!body.size) {
          cancel();
          notify(errors['no-speech']);
          return;
        }
        try {
          const response = await fetch('/api/transcribe', {
            method: 'POST', body, signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
          });
          const data = await response.json();
          if (signal.aborted) return;
          if (response.ok && data.text) setDraft(data.text);
          else notify(data.error || 'Transcription failed. Try again or type.');
        } catch {
          if (!signal.aborted) notify('Cannot reach Gemini. Try again or type your order.');
        } finally {
          if (!signal.aborted) cancel();
        }
      };
      mic.start();
      setPrompt('Listening... Tap stop');
      timer = window.setTimeout(stop, 15000);
    } catch (error) {
      if (signal.aborted) return;
      cancel();
      notify(errors[(error as Error).name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture']);
    }
  }
  function dictate() {
    stopSpeech();
    if (capture.current) return capture.current.stop();
    if (!enabled) return notify('Gemini voice is not configured. Type your order instead.');
    if (!window.isSecureContext) return notify('Open this site over HTTPS or localhost to use the microphone.');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
      return notify('This browser cannot record audio. Type your order instead.');
    void record();
  }
  async function speak(text: string) {
    stopSpeech();
    const controller = new AbortController();
    playback.current = controller;
    const { signal } = controller;
    setSpeaking(true);
    try {
      // Unlock audio in the speaker button gesture, before awaiting the network.
      const player = context.current ??= new AudioContext();
      await player.resume();
      const response = await fetch('/api/speech', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }), signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
      });
      if (response.status === 409) return notify('This reply changed. Review your cart again.');
      if (!response.ok) throw Error();
      const buffer = await player.decodeAudioData(await response.arrayBuffer());
      if (signal.aborted) return;
      const source = player.createBufferSource();
      source.buffer = buffer;
      source.connect(player.destination);
      source.start();
      signal.addEventListener('abort', () => source.stop(), { once: true });
    } catch {
      if (signal.aborted) return;
      notify('Gemini audio is unavailable. Read the reply in chat or try again.');
    } finally {
      if (!signal.aborted) setSpeaking(false);
    }
  }
  function controls(busy: boolean, last: string) {
    const label = !listening ? 'Dictate order' : prompt.startsWith('Listening') ? 'Stop listening' : 'Cancel dictation';
    return <>
      <button type="button" className="voice" disabled={busy} onClick={dictate}
        title={label} aria-label={label} aria-pressed={listening}>
        {listening ? <Square size={17}/> : <Mic size={19}/>}
      </button>
      <button type="button" className="voice" aria-label="Read replies aloud" title="Read replies aloud in Hindi with Gemini"
        aria-pressed={spoken} disabled={listening || (busy && !spoken)} onClick={() => {
          if (!enabled) return notify('Gemini voice is not configured.');
          notify('');
          if (spoken) stopSpeech();
          else void speak(last || greeting);
          speechOn.current = !spoken;
          setSpoken(!spoken);
        }}>{spoken ? <Volume2 size={19}/> : <VolumeX size={19}/>}</button>
    </>;
  }
  return { controls, listening, cancel, prompt, speaking, spoken,
    readReply: (text: string) => { if (speechOn.current) void speak(text); } };
}

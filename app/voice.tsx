'use client';
import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Volume2, VolumeX } from 'lucide-react';

type Recognition = {
  lang: string;
  start(): void;
  abort(): void;
  onresult(event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }): void;
  onerror(event: { error: string }): void;
  onend(): void;
};
type Engine = new () => Recognition;

export function useVoice(setDraft: (value: string) => void, notify: (value: string) => void) {
  const active = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [spoken, setSpoken] = useState(false);
  useEffect(() => () => {
    active.current?.abort();
    window.speechSynthesis?.cancel();
  }, []);
  function dictate() {
    if (active.current) { active.current.abort(); return; }
    const w = window as Window & { SpeechRecognition?: Engine; webkitSpeechRecognition?: Engine };
    const Speech = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Speech) return notify('Voice input needs a supported browser like Chrome. You can still type.');
    window.speechSynthesis?.cancel();
    notify('');
    try {
      const mic = new Speech();
      active.current = mic;
      mic.lang = 'en-IN';
      mic.onresult = e => setDraft(e.results[0][0].transcript.trim().slice(0, 500));
      mic.onerror = e => {
        if (e.error !== 'aborted') notify(e.error === 'not-allowed'
          ? 'Allow microphone access to dictate.' : 'Could not hear that. Try again or type.');
      };
      mic.onend = () => { active.current = null; setListening(false); };
      setListening(true);
      mic.start();
    } catch { setListening(false); active.current = null; notify('Microphone unavailable. Try typing instead.'); }
  }
  function speak(text: string) {
    if (!text || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const line = new SpeechSynthesisUtterance(text.replace(/₹/g, ' rupees '));
    line.lang = 'en-IN';
    window.speechSynthesis.speak(line);
  }
  function controls(busy: boolean, last: string) {
    const label = listening ? 'Stop listening' : 'Dictate order';
    return <>
      <button type="button" className="voice" disabled={busy} onClick={dictate}
        title={label} aria-label={label} aria-pressed={listening}>
        {listening ? <Square size={17}/> : <Mic size={19}/>}
      </button>
      <button type="button" className="voice" aria-label="Read replies aloud" title="Read replies aloud"
        aria-pressed={spoken} disabled={listening || busy} onClick={() => {
          if (!window.speechSynthesis) return notify('Spoken replies are unavailable in this browser.');
          if (spoken) window.speechSynthesis.cancel();
          else speak(last || 'Spoken replies on.');
          setSpoken(!spoken);
        }}>{spoken ? <Volume2 size={19}/> : <VolumeX size={19}/>}</button>
    </>;
  }
  return { controls, listening, readReply: (text: string) => { if (spoken) speak(text); } };
}

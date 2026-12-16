'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic } from 'lucide-react';
import { encodeVoice, voiceRate, voiceSeconds, waveAudio } from '@/lib/voice-note';
import { fetchJson } from '@/lib/client';
import s from './community.module.css';

type Preview = { samples: Uint8Array<ArrayBuffer>; url: string };

export function VoiceComposer({
  peer,
  onSent,
  demo,
}: {
  peer: string;
  onSent: (local?: Blob) => void;
  demo: boolean;
}) {
  const [phase, setPhase] = useState<
    'idle' | 'asking' | 'recording' | 'processing' | 'ready' | 'sending'
  >('idle');
  const [remaining, setRemaining] = useState(voiceSeconds);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      window.clearInterval(timer.current);
      const current = recorder.current;
      if (current) {
        current.onstop = null;
        if (current.state !== 'inactive') current.stop();
        current.stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );

  function stop() {
    const current = recorder.current;
    if (current && current.state !== 'inactive') {
      current.stop();
      current.stream.getTracks().forEach((track) => track.stop());
    }
    window.clearInterval(timer.current);
  }

  async function record() {
    setError('');
    setPhase('asking');
    let stream: MediaStream | undefined;
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
        throw new Error();
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1 },
        video: false,
      });
      if (!alive.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const current = new MediaRecorder(stream);
      recorder.current = current;
      const chunks: Blob[] = [];
      current.ondataavailable = (event) => chunks.push(event.data);
      current.onstop = async () => {
        window.clearInterval(timer.current);
        current.stream.getTracks().forEach((t) => t.stop());
        recorder.current = null;
        setPhase('processing');
        try {
          const context = new OfflineAudioContext(1, 1, voiceRate);
          const audio = await context.decodeAudioData(await new Blob(chunks).arrayBuffer());
          if (!alive.current) return;
          const samples = encodeVoice(audio.getChannelData(0));
          if (samples.length < voiceRate / 2) throw new Error();
          setPreview({
            samples,
            url: URL.createObjectURL(new Blob([waveAudio(samples)], { type: 'audio/wav' })),
          });
          setPhase('ready');
        } catch {
          if (alive.current) {
            setPhase('idle');
            setError('Could not play this recording. Try a longer note.');
          }
        }
      };
      current.start();
      setPhase('recording');
      setRemaining(voiceSeconds);
      const start = Date.now();
      timer.current = window.setInterval(() => {
        const left = voiceSeconds - Math.floor((Date.now() - start) / 1000);
        setRemaining(Math.max(0, left));
        if (left <= 0 || document.hidden) stop();
      }, 250);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      if (alive.current) {
        setPhase('idle');
        setError('Recording unavailable. Check microphone permission or use text.');
      }
    }
  }

  async function send() {
    if (!preview || phase !== 'ready') return;
    setError('');
    setPhase('sending');
    try {
      if (!demo)
        await fetchJson('/api/messages/voice?to=' + encodeURIComponent(peer), {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: preview.samples,
        });
      if (!alive.current) return;
      onSent(demo ? new Blob([waveAudio(preview.samples)], { type: 'audio/wav' }) : undefined);
      setPreview(null);
      setPhase('idle');
    } catch {
      if (alive.current) {
        setPhase('ready');
        setError('Voice note not sent. Try again.');
      }
    }
  }

  return (
    <div className={s.voice}>
      {phase === 'idle' && (
        <button type="button" className="button outline" onClick={record}>
          <Mic size={16} aria-hidden="true" />
          Record voice note
        </button>
      )}
      {phase === 'asking' && <span role="status">Waiting for microphone…</span>}
      {phase === 'processing' && <span role="status">Preparing preview…</span>}
      {phase === 'recording' && (
        <button type="button" className="button dark" onClick={stop}>
          Stop recording · {remaining}s left
        </button>
      )}
      {preview && (
        <>
          <audio aria-label="Preview voice note" controls src={preview.url} />
          <button
            type="button"
            className="button outline"
            disabled={phase === 'sending'}
            onClick={() => {
              setPreview(null);
              setPhase('idle');
              setError('');
            }}
          >
            Discard
          </button>
          <button
            type="button"
            className="button dark"
            disabled={phase === 'sending'}
            onClick={send}
          >
            {phase === 'sending' ? 'Sending…' : 'Send voice note'}
          </button>
        </>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}

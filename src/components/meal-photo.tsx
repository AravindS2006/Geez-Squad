'use client';
import { useState } from 'react';
import { fetchJson } from '@/lib/client';

export function MealPhoto({ onResult }: { onResult: (line: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function recognize() {
    if (!file || busy) return;
    setBusy(true);
    setMessage('Checking photo…');
    try {
      if (file.size > 12 * 1024 * 1024) throw new Error('Choose a photo smaller than 12 MB.');
      const image = await createImageBitmap(file);
      const scale = Math.min(1, 900 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      if (!context) {
        image.close();
        throw new Error('Photo processing unavailable.');
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      const body = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.8),
      );
      if (!body) throw new Error('Cannot read this image.');
      const { items } = await fetchJson<{ items: string[] }>('/api/nutrition/photo', {
        method: 'POST',
        headers: { 'Content-Type': 'image/jpeg', 'X-Meal-Consent': 'openai' },
        body,
      });
      if (items.length) onResult(items.join(', '));
      setMessage(
        items.length
          ? 'Check the suggested foods and portions below before adding. Some foods may be missing.'
          : 'No foods recognised. Type what you ate below.',
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Cannot analyse this photo.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>Identify food from a photo</summary>
      <p>
        Choose a photo of food only. Selecting Analyse sends a resized copy to OpenAI for estimates.
        Geez Squad does not save the photo. You can always type your meal instead.
      </p>
      <input
        aria-label="Meal photo"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={busy}
        onChange={(e) => {
          setFile(e.target.files?.[0] ?? null);
          setMessage('');
        }}
      />
      <button type="button" disabled={busy || !file} className="button outline" onClick={recognize}>
        Analyse with OpenAI
      </button>
      <p role="status">{message}</p>
    </details>
  );
}

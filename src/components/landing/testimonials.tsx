/**
 * Written testimonials the admin adds in Showcase → Testimonials, shown beside the member story
 * videos. Nothing shows until there is at least one: the page never invents reviews.
 */
import Image from 'next/image';
import { Quote } from 'lucide-react';
import type { Testimonial } from '@/lib/showcase';
import v from './videos.module.css';

export function Testimonials({ items }: { items: Testimonial[] }) {
  if (!items.length) return null;
  return (
    <ul className={v.quotes} aria-label="What members say">
      {items.map((item, index) => (
        <li key={item.id} className={v.quote} style={{ '--i': index } as React.CSSProperties}>
          <Quote className={v.quoteMark} size={28} aria-hidden="true" />
          {item.result && <span className={v.quoteResult}>{item.result}</span>}
          <blockquote>
            <p>{item.quote}</p>
          </blockquote>
          <footer className={v.quoteWho}>
            {item.photo ? (
              <span className={v.quotePhoto}>
                <Image src={item.photo} alt="" fill sizes="48px" unoptimized />
              </span>
            ) : (
              <span className={v.quotePhoto} aria-hidden="true">
                {item.name.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span>
              <strong>{item.name}</strong>
              <small>{[item.detail, item.program].filter(Boolean).join(' · ')}</small>
            </span>
          </footer>
        </li>
      ))}
    </ul>
  );
}

import { Barlow_Condensed } from 'next/font/google';
import c from './campaign.module.css';

export const headline = Barlow_Condensed({
  weight: '800',
  style: ['normal', 'italic'],
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-squad',
});

export function Wordmark() {
  return (
    <span className={c.wordmark}>
      <span>
        Geez <span>Squad</span>
      </span>
    </span>
  );
}

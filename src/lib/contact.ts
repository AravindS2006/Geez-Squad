/**
 * The studio's public contact details. These are the only phone number and email the site
 * shows for enquiries, demo bookings and support. Keep them in one place so the landing page,
 * the assistant and the app always agree.
 */
export const studioContact = {
  /** Display form. */
  phone: '+91 96000 64354',
  /** E.164 form for tel: links. */
  phoneE164: '+919600064354',
  /** wa.me form: country code and number, no "+" or spaces. */
  whatsapp: '919600064354',
  email: 'info@geezsquad.com',
} as const;

export function whatsappLink(text: string) {
  return `https://wa.me/${studioContact.whatsapp}?text=${encodeURIComponent(text)}`;
}

export function phoneLink() {
  return `tel:${studioContact.phoneE164}`;
}

export function mailLink(subject: string, body = '') {
  const query = new URLSearchParams({ subject, ...(body ? { body } : {}) });
  // URLSearchParams encodes spaces as "+", which mail clients show literally.
  return `mailto:${studioContact.email}?${query.toString().replace(/\+/g, '%20')}`;
}

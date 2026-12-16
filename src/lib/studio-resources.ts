import { z } from 'zod';
const id = z.string().min(1).max(100);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const cost = z.number().int().min(0).max(1000000000);
export const resourceMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const assetStates = ['Available', 'Under repair', 'Retired'] as const;
export const shiftStates = ['Scheduled', 'Present', 'Absent', 'On leave'] as const;
export const resourceCommand = z
  .discriminatedUnion('action', [
    z
      .object({
        action: z.literal('shift'),
        staffId: id,
        date: z.iso.date(),
        start: clock,
        finish: clock,
        status: z.enum(shiftStates),
      })
      .strict(),
    z
      .object({
        action: z.literal('pay'),
        staffId: id,
        month: resourceMonth,
        salaryPaise: cost,
        commissionPaise: cost,
        paid: z.boolean(),
      })
      .strict(),
    z
      .object({
        action: z.literal('asset'),
        tag: z.string().trim().min(1).max(40).toUpperCase(),
        label: z.string().trim().min(2).max(100),
        due: z.iso.date(),
        status: z.enum(assetStates),
      })
      .strict(),
    z
      .object({
        action: z.literal('service'),
        assetId: id,
        id: z.uuid(),
        date: z.iso.date(),
        note: z.string().trim().min(2).max(500),
        costPaise: cost,
        due: z.iso.date(),
        status: z.enum(assetStates),
      })
      .strict(),
  ])
  .superRefine((c, ctx) => {
    if (c.action === 'shift' && c.finish <= c.start)
      ctx.addIssue({ code: 'custom', message: 'Shift end must be later on the same day.' });
    if (c.action === 'service' && c.due <= c.date)
      ctx.addIssue({ code: 'custom', message: 'Choose the next service after this visit.' });
  });
export type Resources = {
  owner: boolean;
  staff: {
    id: string;
    name: string;
    status: string;
    days: { date: string; start: string; finish: string; status: string }[];
    pay?: { salaryPaise: number; commissionPaise: number; paidOn: string | null }[];
  }[];
  assets: {
    id: string;
    tag: string;
    label: string;
    status: string;
    due: string;
    services: { id: string; date: string; note: string; costPaise: number }[];
  }[];
};

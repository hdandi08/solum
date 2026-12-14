import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2?target=deno';

type ReviewChannel = 'delivery_confirmation' | 'founder_followup';

export const REVIEW_INVITATION_EVENT = 'trustpilot.review_invitation';

export function reviewInvitationKey(orderId: string): string {
  return `trustpilot-invitation:${orderId}`;
}

export async function reserveReviewInvitation(
  db: SupabaseClient,
  orderId: string,
  channel: ReviewChannel,
): Promise<boolean> {
  const { error } = await db.from('events').insert({
    stripe_event_id: reviewInvitationKey(orderId),
    event_type: REVIEW_INVITATION_EVENT,
    data: { channel, state: 'reserved' },
  });
  if (error && error.code !== '23505') throw Error('review_invitation_reservation_failed');
  return !error;
}

export async function recordReviewInvitation(
  db: SupabaseClient,
  orderId: string,
  channel: ReviewChannel,
  resendId?: string,
): Promise<void> {
  const { error } = await db.from('events')
    .update({ data: { channel, state: 'sent', ...(resendId && { resend_id: resendId }) } })
    .eq('stripe_event_id', reviewInvitationKey(orderId))
    .eq('data->>channel', channel);
  if (error) throw Error('review_invitation_record_failed');
}

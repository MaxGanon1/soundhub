// Referrals and the "invite a friend" contest: one shape for the desktop and the phone app.
export interface ContestWinner {
  place: number
  userId: string
  username: string
  displayName: string
  avatarData?: string
}

export interface ReferralState {
  contest: { startsAt: string; endsAt: string; drawn: boolean; participants: number; winners: ContestWinner[] } | null
  me: {
    invitedBy: string | null
    canSetInviter: boolean
    counted: number
    pending: number
    hasTicket: boolean
    telegram: string | null
  } | null
}

type Raw = Record<string, unknown>

export function mapReferralState(raw: unknown): ReferralState {
  const r = (raw ?? {}) as Raw
  const c = r.contest as Raw | null | undefined
  const m = r.me as Raw | null | undefined
  return {
    contest: c
      ? {
          startsAt: String(c.starts_at),
          endsAt: String(c.ends_at),
          drawn: Boolean(c.drawn),
          participants: Number(c.participants) || 0,
          winners: (Array.isArray(c.winners) ? (c.winners as Raw[]) : []).map((w) => ({
            place: Number(w.place),
            userId: String(w.user_id),
            username: String(w.username || ''),
            displayName: String(w.display_name || w.username || 'User'),
            avatarData: typeof w.avatar_data === 'string' ? w.avatar_data : undefined
          }))
        }
      : null,
    me: m
      ? {
          invitedBy: typeof m.invited_by === 'string' ? m.invited_by : null,
          canSetInviter: Boolean(m.can_set_inviter),
          counted: Number(m.counted) || 0,
          pending: Number(m.pending) || 0,
          hasTicket: Boolean(m.has_ticket),
          telegram: typeof m.telegram === 'string' ? m.telegram : null
        }
      : null
  }
}

export const inviteLink = (username: string): string =>
  `https://soundhubapp.com/?ref=${encodeURIComponent(username)}`

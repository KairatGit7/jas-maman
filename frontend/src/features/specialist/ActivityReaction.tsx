import '../../styles/activity-reactions.css'

export type Reaction = 'sprout' | 'reader' | 'maker' | 'cheer' | 'star'

export function ActivityReaction({ reaction }: { reaction: Reaction }) {
  return <span className="activity-reaction" data-reaction={reaction} aria-hidden="true">
    <span className="reaction-prop" />
    <span className="reaction-face">
      <span className="reaction-eyes" />
      <span className="reaction-mouth" />
    </span>
    <span className="reaction-detail" />
  </span>
}

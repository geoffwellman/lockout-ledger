// A player submission can carry a generic forum URL. It has no original post.
export const reportPlatform = (report) => report.isCommunity ? 'player' : report.platform;

export function reportByline(report) {
  const source = { forum: 'Google AI Forum', x: 'X', player: 'Player submission' }[reportPlatform(report)];
  return [source || 'Lockout report', report.date].filter(Boolean).join(' • ');
}

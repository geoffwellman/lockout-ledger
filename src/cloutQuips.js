// The Overseer's remarks on the player's standing. Each rank below the
// pass has two, so farming the same rank twice does not repeat a line.
export const cloutRanks = [
  [0, 'Nobody'],
  [1000, 'Reply guy'],
  [2500, 'Micro-influencer'],
  [5000, 'Thought leader'],
  [7500, 'Nearly somebody'],
  [10000, 'VIP']
];

export const cloutQuips = [
  [0, 'Clout detected. Trace amounts. Not enough to register you as a person.'],
  [0, 'Oh, a following! Do they all share your surname?'],
  [1000, 'Four whole figures! The Ministry\'s spam filter has more admirers.'],
  [1000, 'Congratulations. You are now famous enough to be ignored professionally.'],
  [2500, 'A micro-influencer! We deny those in smaller print.'],
  [2500, 'Your clout has been noted. Your ticket remains in the furnace.'],
  [5000, 'Halfway to mattering! Do keep posting. The queue finds it adorable.'],
  [5000, 'A thought leader! Splendid. Kindly lead your thoughts to the back of the queue.'],
  [7500, 'Careful. A few more followers and I shall be obliged to call this an error.'],
  [7500, 'So nearly somebody! I have begun drafting our sincere apology, just in case.']
].map(([floor, line], i) => ({ id: 'overseer_clout_' + floor + (i % 2 ? 'b' : 'a'), floor, line }));

export function cloutRank(total) {
  let rank = cloutRanks[0];
  for (const entry of cloutRanks) if (total >= entry[0]) rank = entry;
  return rank;
}

/** Product names compared loosely: case, spaces and punctuation ignored. */
export const normName = (n: string) => n.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
